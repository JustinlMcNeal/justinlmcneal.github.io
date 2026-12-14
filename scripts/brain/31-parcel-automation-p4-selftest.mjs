#!/usr/bin/env node
// KK Brain plan 31 parcel automation -- phase 4 self-test (pulse modes, phone page, bell link, cron files, runbook).
// Run: node scripts/brain/31-parcel-automation-p4-selftest.mjs
// Offline: a mock Supabase client only. No network, no DB, no deploy, no receive.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const SH = "supabase/functions/_shared/";
const CORE = await import(pathToFileURL(join(ROOT, SH + "brainParcelInboundCore.ts")).href);
const RUN = await import(pathToFileURL(join(ROOT, SH + "brainParcelInbound.ts")).href);
const PAGE = await import(pathToFileURL(join(ROOT, "js/admin/parcelReceive/state/constants.js")).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const IMP = "11111111-1111-4111-8111-111111111111";
const ITEM_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ITEM_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOW = new Date("2026-12-14T12:30:00Z"); // 7:30 AM EST
const OFF_HOUR = new Date("2026-12-14T11:30:00Z"); // 6:30 AM EST
const ago = (d) => new Date(NOW.getTime() - d * 86400000).toISOString();

function mockDb(reads = {}, opts = {}) {
  const writes = [];
  const db = {
    writes,
    from(table) {
      const q = { table, op: "select", filters: [] };
      const b = {
        select() { return b; }, eq(k, v) { q.filters.push([k, v]); return b; }, in() { return b; }, is() { return b; },
        order() { return b; }, limit() { return b; }, maybeSingle() { q.single = true; return b; },
        insert(row) { q.op = "insert"; q.row = row; return b; }, update(row) { q.op = "update"; q.row = row; return b; },
        upsert(row, o) { q.op = "upsert"; q.row = row; q.opts = o; return b; },
        rpc() { throw new Error("rpc not allowed"); },
        then(res, rej) { return Promise.resolve(resolve(q)).then(res, rej); },
      };
      return b;
    },
    rpc(name) { writes.push({ table: "rpc:" + name }); return Promise.resolve({ data: null, error: null }); },
  };
  function resolve(q) {
    if (q.op !== "select") {
      writes.push({ table: q.table, op: q.op, row: q.row, opts: q.opts });
      if (opts.upsertEmpty && opts.upsertEmpty.includes(q.table)) return { data: [], error: null };
      return { data: [{ id: "row-" + writes.length, dedupe_key: q.row && q.row.dedupe_key, ...q.row }], error: null };
    }
    const r = reads[q.table];
    const v = typeof r === "function" ? r(q) : r;
    if (v) return v;
    return { data: q.single ? null : [], error: null };
  }
  return db;
}

const lateReads = (extra = {}) => ({
  brain_parcel_tracking: { data: [{ parcel_import_id: IMP, tracking_number: "EE123", shipper: "EMS", status: "in_transit", shipped_at: ago(20), arrived_at: null }], error: null },
  parcel_imports: { data: [{ id: IMP, parcel_id: "PX-1", status: "approved", voided_at: null, inventory_received_at: null }], error: null },
  v_brain_parcel_receive_gap: { data: [], error: null },
  ...extra,
});
const ctx = (o = {}) => ({ isCron: false, adminUserId: "admin-1", dryRun: false, body: {}, now: NOW, ...o });
const tables = (db) => db.writes.map((w) => w.table);

// ---------- core ----------
await check("modes list", () => CORE.isParcelMode("parcel_inbound") && CORE.isParcelMode("parcel_tracking_save") && CORE.isParcelMode("parcel_receipt_save") && !CORE.isParcelMode("parcel_receive"));
await check("eastern hour 7 at 12:30Z Dec and 11:30Z Jul", () => CORE.easternHour(NOW) === 7 && CORE.easternHour(new Date("2026-07-14T11:30:00Z")) === 7);
await check("cron off-hour does not run; admin always runs; force runs", () =>
  !CORE.shouldRunInbound({ isCron: true, now: OFF_HOUR }) && CORE.shouldRunInbound({ isCron: true, now: NOW })
  && CORE.shouldRunInbound({ isCron: false, now: OFF_HOUR }) && CORE.shouldRunInbound({ isCron: true, force: true, now: OFF_HOUR }));
await check("tracking validate: bad status refused", () => !CORE.validateTrackingInput({ parcel_import_id: IMP, status: "lost" }).ok);
await check("tracking validate: bad uuid refused", () => !CORE.validateTrackingInput({ parcel_import_id: "x", status: "in_transit" }).ok);
await check("tracking validate: arrived before shipped refused", () => !CORE.validateTrackingInput({ parcel_import_id: IMP, status: "delivered", shipped_at: ago(1), arrived_at: ago(3) }).ok);
await check("tracking validate: shipper lowercased, blanks null", () => {
  const v = CORE.validateTrackingInput({ parcel_import_id: IMP, status: "in_transit", shipper: " DHL ", tracking_number: " " });
  return v.ok && v.row.shipper === "dhl" && v.row.tracking_number === null;
});
await check("late bell links to page via payload.url", () => {
  const r = CORE.buildLateRows({ parcel_import_id: IMP, parcel_id: "PX-1", tracking_number: null, shipper: "ems", status: "in_transit", shipped_at: ago(20), expected_door_at: ago(13), door_days: 7, door_basis: "baseline_7d", days_late: 13, bell_dedupe_key: "parcel-late:" + IMP + ":2026-12-14" }, "2026-12-14");
  return r.bell.theme === "parcel_late" && r.bell.payload.url === "/pages/admin/parcel-receive.html?import=" + IMP && r.decision.dedupe_key === r.bell.dedupe_key;
});
await check("health rows dedupe parcel-inbound-fail:<ET date>", () => CORE.buildInboundHealthRows(["x"], NOW).bell.dedupe_key === "parcel-inbound-fail:2026-12-14");

// ---------- parcel_inbound ----------
await check("inbound dry_run: would_write 1, zero writes", async () => {
  const db = mockDb(lateReads());
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx({ dryRun: true }));
  return r.http === 200 && r.body.late.would_write === 1 && db.writes.length === 0;
});
await check("inbound real: one decision + one parcel_late bell, no parcel_not_received", async () => {
  const db = mockDb(lateReads());
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx());
  const bells = db.writes.filter((w) => w.table === "brain_notifications");
  return r.http === 200 && r.body.written === 1 && bells.length === 1 && bells[0].row.theme === "parcel_late"
    && bells[0].opts.onConflict === "dedupe_key" && bells[0].opts.ignoreDuplicates === true
    && tables(db).filter((t) => t === "brain_decisions").length === 1
    && !db.writes.some((w) => w.row && w.row.theme === "parcel_not_received");
});
await check("inbound: bell already today => zero writes", async () => {
  const db = mockDb(lateReads({ brain_notifications: { data: [{ dedupe_key: "parcel-late:" + IMP + ":2026-12-14" }], error: null } }));
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx());
  return r.http === 200 && db.writes.length === 0;
});
await check("inbound: delivered / received / voided parcels are not late", async () => {
  const db = mockDb(lateReads({
    brain_parcel_tracking: { data: [{ parcel_import_id: IMP, shipper: "ems", status: "delivered", shipped_at: ago(20), arrived_at: ago(10) }], error: null },
  }));
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx());
  const db2 = mockDb(lateReads({ parcel_imports: { data: [{ id: IMP, status: "approved", voided_at: null, inventory_received_at: ago(1) }], error: null } }));
  const r2 = await RUN.runParcelMode(db2, "parcel_inbound", ctx());
  const db3 = mockDb(lateReads({ parcel_imports: { data: [{ id: IMP, status: "approved", voided_at: ago(1), inventory_received_at: null }], error: null } }));
  const r3 = await RUN.runParcelMode(db3, "parcel_inbound", ctx());
  return r.body.late.candidates === 0 && r2.body.late.candidates === 0 && r3.body.late.candidates === 0 && db.writes.length + db2.writes.length + db3.writes.length === 0;
});
await check("inbound: query error => zero late bells, one health decision + bell", async () => {
  const db = mockDb(lateReads({ brain_parcel_tracking: { data: null, error: { message: "relation missing" } } }));
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx());
  const bells = db.writes.filter((w) => w.table === "brain_notifications");
  return r.http === 500 && bells.length === 1 && bells[0].row.theme === "health" && bells[0].row.dedupe_key === "parcel-inbound-fail:2026-12-14"
    && db.writes.filter((w) => w.table === "brain_decisions").length === 1 && !bells.some((b) => b.row.theme === "parcel_late");
});
await check("inbound: receive-gap read error => health, counted as failure", async () => {
  const db = mockDb(lateReads({ v_brain_parcel_receive_gap: { data: null, error: { message: "boom" } } }));
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx());
  return r.http === 500 && db.writes.some((w) => w.row && w.row.dedupe_key === "parcel-inbound-fail:2026-12-14");
});
await check("inbound: error + dry_run => zero writes", async () => {
  const db = mockDb(lateReads({ brain_parcel_tracking: { data: null, error: { message: "x" } } }));
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx({ dryRun: true }));
  return r.http === 500 && db.writes.length === 0 && r.body.health && r.body.health.would_write === true;
});
await check("inbound: receive gap counted only", async () => {
  const db = mockDb(lateReads({ brain_parcel_tracking: { data: [], error: null }, v_brain_parcel_receive_gap: { data: [{ parcel_import_id: IMP }], error: null } }));
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx());
  return r.http === 200 && r.body.receive_gap.delivered_not_received === 1 && db.writes.length === 0;
});
await check("inbound: cron off-hour skipped, zero reads/writes", async () => {
  const db = mockDb(lateReads());
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx({ isCron: true, adminUserId: null, now: OFF_HOUR }));
  return r.http === 200 && r.body.skipped === "not_eastern_run_hour" && db.writes.length === 0;
});
await check("inbound: cron in 7 AM ET hour runs", async () => {
  const db = mockDb(lateReads());
  const r = await RUN.runParcelMode(db, "parcel_inbound", ctx({ isCron: true, adminUserId: null }));
  return r.http === 200 && r.body.written === 1;
});

// ---------- parcel_tracking_save ----------
const trackBody = { parcel_import_id: IMP, status: "in_transit", shipper: "EMS", tracking_number: "EE1", shipped_at: ago(3) };
const impRead = { parcel_imports: { data: { id: IMP, status: "approved", voided_at: null, inventory_received_at: null, actual_charged_weight_grams: null, xls_charged_weight_grams: 1000 }, error: null } };
await check("tracking_save: cron refused 403, zero writes", async () => {
  const db = mockDb(impRead);
  const r = await RUN.runParcelMode(db, "parcel_tracking_save", ctx({ isCron: true, adminUserId: null, body: trackBody }));
  return r.http === 403 && db.writes.length === 0;
});
await check("tracking_save: upsert by parcel_import_id", async () => {
  const db = mockDb(impRead);
  const r = await RUN.runParcelMode(db, "parcel_tracking_save", ctx({ body: trackBody }));
  return r.http === 200 && db.writes.length === 1 && db.writes[0].table === "brain_parcel_tracking" && db.writes[0].opts.onConflict === "parcel_import_id" && db.writes[0].row.shipper === "ems";
});
await check("tracking_save: bad status 400, dry_run zero writes, voided 409", async () => {
  const db = mockDb(impRead);
  const a = await RUN.runParcelMode(db, "parcel_tracking_save", ctx({ body: { ...trackBody, status: "lost" } }));
  const b = await RUN.runParcelMode(db, "parcel_tracking_save", ctx({ dryRun: true, body: trackBody }));
  const db2 = mockDb({ parcel_imports: { data: { id: IMP, status: "approved", voided_at: ago(1) }, error: null } });
  const c = await RUN.runParcelMode(db2, "parcel_tracking_save", ctx({ body: trackBody }));
  return a.http === 400 && b.http === 200 && c.http === 409 && db.writes.length === 0 && db2.writes.length === 0;
});

// ---------- parcel_receipt_save ----------
const rcptReads = { ...impRead, parcel_import_items: { data: [{ id: ITEM_A, quantity: 3 }, { id: ITEM_B, quantity: 2 }], error: null } };
const rcptBody = { parcel_import_id: IMP, counts: { [ITEM_A]: 3, [ITEM_B]: 1 }, actual_weight_grams: 1100, damage_note: "one crushed box" };
await check("receipt_save: appends one row (dedupe per import per day), charged grams COALESCE, delta, no stock write", async () => {
  const db = mockDb(rcptReads);
  const r = await RUN.runParcelMode(db, "parcel_receipt_save", ctx({ body: rcptBody }));
  const w = db.writes[0];
  return r.http === 200 && db.writes.length === 1 && w.table === "brain_parcel_receipts" && w.opts.onConflict === "dedupe_key" && w.opts.ignoreDuplicates === true
    && w.row.dedupe_key === "parcel-receipt:" + IMP + ":2026-12-14" && w.row.charged_grams === 1000 && w.row.weight_delta_grams === 100
    && w.row.shortfall_units === 1 && w.row.counts[ITEM_A] === 3 && r.body.stock_changed === false;
});
await check("receipt_save: second save same day => already_saved_today", async () => {
  const db = mockDb(rcptReads, { upsertEmpty: ["brain_parcel_receipts"] });
  const r = await RUN.runParcelMode(db, "parcel_receipt_save", ctx({ body: rcptBody }));
  return r.http === 200 && r.body.already_saved_today === true && r.body.written === 0;
});
await check("receipt_save: cron 403, dry_run zero writes, bad count 400", async () => {
  const db = mockDb(rcptReads);
  const a = await RUN.runParcelMode(db, "parcel_receipt_save", ctx({ isCron: true, adminUserId: null, body: rcptBody }));
  const b = await RUN.runParcelMode(db, "parcel_receipt_save", ctx({ dryRun: true, body: rcptBody }));
  const c = await RUN.runParcelMode(db, "parcel_receipt_save", ctx({ body: { ...rcptBody, counts: { [ITEM_A]: -1 } } }));
  return a.http === 403 && b.http === 200 && b.body.row.charged_grams === 1000 && c.http === 400 && db.writes.length === 0;
});

// ---------- page helpers ----------
await check("page canReceive needs a receipt and an unreceived approved import", () => {
  const imp = { id: IMP, status: "approved", voided_at: null, inventory_received_at: null };
  return !PAGE.canReceive(imp, []) && PAGE.canReceive(imp, [{ parcel_import_id: IMP }])
    && !PAGE.canReceive({ ...imp, inventory_received_at: ago(1) }, [{ parcel_import_id: IMP }]);
});
await check("page bodies use the two save modes", () => {
  const t = PAGE.buildTrackingBody(IMP, { status: "in_transit", shipper: "EMS" });
  const r = PAGE.buildReceiptBody(IMP, { [ITEM_A]: "2", [ITEM_B]: "" }, "", "");
  return t.mode === "parcel_tracking_save" && t.shipper === "ems" && r.mode === "parcel_receipt_save" && r.counts[ITEM_A] === 2 && !(ITEM_B in r.counts) && r.actual_weight_grams === null;
});
await check("page charged grams COALESCE(actual, xls)", () => PAGE.chargedGrams({ actual_charged_weight_grams: 900, xls_charged_weight_grams: 1000 }) === 900 && PAGE.chargedGrams({ xls_charged_weight_grams: 1000 }) === 1000);

// ---------- static ----------
const PULSE = rd("supabase/functions/brain-ebay-pulse/index.ts");
const RUN_SRC = rd(SH + "brainParcelInbound.ts");
const CORE_SRC = rd(SH + "brainParcelInboundCore.ts");
const HTML = rd("pages/admin/parcel-receive.html");
const JS_FILES = ["index.js", "state/constants.js", "api/parcelApi.js", "render/detail.js", "ui/actions.js"].map((f) => "js/admin/parcelReceive/" + f);
const JS_ALL = JS_FILES.map(rd).join("\n");
const SQL = rd("supabase/SETUP_PARCEL_INBOUND_CRON.sql");
const SCHED = rd("scripts/supabase/schedule-parcel-inbound-cron.mjs");
await check("pulse imports and dispatches parcel modes", () => /from "\.\.\/_shared\/brainParcelInbound\.ts"/.test(PULSE) && /isParcelMode\(mode\)/.test(PULSE) && /isParcelMode\(body\?\.mode\)/.test(PULSE) && /\| ParcelMode \|/.test(PULSE));
await check("parcel dispatch sits before runAllSensors call", () => PULSE.indexOf("if (isParcelMode(mode))") > 0 && PULSE.indexOf("if (isParcelMode(mode))") < PULSE.lastIndexOf("runAllSensors("));
await check("no node: / npm: imports in new function files", () => !/from "node:|from "npm:|require\(/.test(RUN_SRC + CORE_SRC));
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
await check("functions never call the receive RPC or write parcel_not_received (code, not comments)", () => !/receive_parcel_import_inventory|\.rpc\(/.test(code(RUN_SRC + CORE_SRC)) && !/PARCEL_NOT_RECEIVED_THEME|parcel_not_received/.test(code(RUN_SRC + CORE_SRC)));
await check("functions never write stock / channel tables", () => !/from\("(products|product_variants|inventory|inventory_[a-z_]+|sale_channel[a-z_]*|ebay_[a-z_]+|amazon_[a-z_]+)"\)/.test(RUN_SRC));
await check("no new Edge function dir", () => !existsSync(join(ROOT, "supabase/functions/brain-parcel-inbound")) && !existsSync(join(ROOT, "supabase/functions/parcel-inbound")));
await check("page: one module script, Receive button disabled by default", () => /src="\/js\/admin\/parcelReceive\/index\.js"/.test(HTML) && /id="prReceiveBtn" disabled/.test(HTML));
await check("page JS: receive only via existing wrapper in api, behind canReceive + confirm", () =>
  /receiveParcelImportInventory/.test(rd("js/admin/parcelReceive/api/parcelApi.js")) && !/\.rpc\(/.test(JS_ALL)
  && /canReceive\(state\.imp, state\.receipts\)/.test(rd("js/admin/parcelReceive/ui/actions.js")) && /window\.confirm\(/.test(rd("js/admin/parcelReceive/ui/actions.js")));
await check("page JS files under 500 lines", () => JS_FILES.every((f) => rd(f).split("\n").length <= 500));
await check("cron SQL: job, schedule, body, placeholder secret, timeout", () => /'brain-parcel-inbound-daily'/.test(SQL) && /'30 11,12 \* \* \*'/.test(SQL) && /'\{"mode":"parcel_inbound"\}'::jsonb/.test(SQL) && /'x-cron-secret', '<CRON_SECRET>'/.test(SQL) && /timeout_milliseconds := 60000/.test(SQL));
await check("schedule script matches", () => /JOB_NAME = "brain-parcel-inbound-daily"/.test(SCHED) && /SCHEDULE = "30 11,12 \* \* \*"/.test(SCHED) && /BODY = '\{"mode":"parcel_inbound"\}'/.test(SCHED) && /TIMEOUT_MS = 60000/.test(SCHED) && /--dry-run/.test(SCHED));
await check("RUNBOOK exists with Baestao parked note", () => /## Baestao \(parked\)/.test(rd("docs/plans/brain/31-parcel-automation/RUNBOOK.md")));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);