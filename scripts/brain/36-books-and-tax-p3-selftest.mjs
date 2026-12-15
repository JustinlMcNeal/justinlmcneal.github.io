#!/usr/bin/env node
// KK Brain plan 36 phase 3 -- mileage module + mileage bell modes self-test.
// Run: node scripts/brain/36-books-and-tax-p3-selftest.mjs
// Pure: imports _shared/brainMileage.ts with a fake Supabase client and source-scans the pulse wiring.
// No network, no DB, no invoke, no expense insert.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const src = (...p) => readFileSync(join(FN, ...p), "utf8").replace(/\r\n/g, "\n");
const T = await import(pathToFileURL(join(FN, "_shared", "brainMileage.ts")).href);
const MOD = src("_shared", "brainMileage.ts");
const IDX = src("brain-ebay-pulse", "index.ts");
const UTIL = src("_shared", "brainPulseUtils.ts");
const CORE = src("_shared", "brainLogCore.ts");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { if ((await fn()) === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}

// Fake Supabase: records every op; handler(table, op, filters) returns { data, error }.
function fakeSb(handler) {
  const log = [];
  const sb = { log, from(table) {
    const q = { table, op: "select", filters: [], payload: null };
    const chain = new Proxy({}, { get(_t, k) {
      if (k === "then") { const r = handler(q); log.push({ ...q }); return (res, rej) => Promise.resolve(r).then(res, rej); }
      return (...args) => {
        if (["insert", "upsert", "delete", "update"].includes(k)) { q.op = k; q.payload = args[0]; }
        else if (k === "select" && q.op === "select") q.cols = args[0];
        else q.filters.push([k, ...args]);
        return chain;
      };
    } });
    return chain;
  } };
  return sb;
}
const DID = "11111111-2222-4333-8444-555555555555";
const EID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const okDeps = (calls) => ({ insertDecision: async (_sb, row) => { calls.push(row); return { id: DID, created: true }; } });
const writes = (sb) => sb.log.filter((l) => l.op !== "select");

// --- pure helpers
await check("modes list is exactly the three mileage modes", () => T.MILEAGE_MODES.join(",") === "mileage_prompt,mileage_confirm,mileage_void");
await check("isMileageMode rejects others", () => T.isMileageMode("mileage_void") && !T.isMileageMode("store") && !T.isMileageMode(null));
await check("miles must be > 0", () => T.parseMiles(0) === null && T.parseMiles(-3) === null && T.parseMiles("x") === null && T.parseMiles(true) === null);
await check("miles parses and caps", () => T.parseMiles("12.34") === 12.3 && T.parseMiles(9999) === null);
await check("rate is cents per mile > 0", () => T.parseRateCents(70) === 70 && T.parseRateCents(0) === null && T.parseRateCents(5000) === null);
await check("amount = round(miles * rate)", () => T.mileageAmountCents(12.3, 70) === 861);
await check("dry_run defaults true", () => T.mileageDryRun({}) === true && T.mileageDryRun({ dry_run: true }) && T.mileageDryRun({ dry_run: "false" }) && T.mileageDryRun({ dry_run: false }) === false);
await check("notes carry decision id + is_test", () => { const n = T.mileageNotes(DID, true); return n.includes("decision:" + DID) && n.split(/\s+/).includes("is_test"); });
await check("non-test notes have no is_test marker", () => !T.mileageNotes(DID, false).split(/\s+/).includes("is_test"));
await check("voidable only with marker + decision + is_test + Mileage", () =>
  T.isVoidableMileageRow({ category: "Mileage", notes: T.mileageNotes(DID, true) }, DID) &&
  !T.isVoidableMileageRow({ category: "Mileage", notes: T.mileageNotes(DID, false) }, DID) &&
  !T.isVoidableMileageRow({ category: "Fees", notes: T.mileageNotes(DID, true) }, DID) &&
  !T.isVoidableMileageRow({ category: "Mileage", notes: "hand typed is_test" }, DID) &&
  !T.isVoidableMileageRow({ category: "Mileage", notes: T.mileageNotes(EID, true) }, DID));
const labels = [
  { label_purchased_at: "2026-12-14T15:00:00Z", label_status: "purchased" },
  { label_purchased_at: "2026-12-14T16:00:00Z" },
  { label_purchased_at: "2026-12-13T15:00:00Z" },
  { label_purchased_at: "2026-12-12T15:00:00Z", label_status: "voided" },
  { label_purchased_at: "2026-12-12T03:00:00Z" }, // 22:00 ET on 12-11
];
await check("daysNeedingMileage groups by ET day, skips voided, skips days with Mileage", () => {
  const d = T.daysNeedingMileage(labels, ["2026-12-13"]);
  return JSON.stringify(d) === JSON.stringify([{ day: "2026-12-14", labels: 2 }, { day: "2026-12-11", labels: 1 }]);
});
await check("prompt rows: theme mileage, severity action, copy, lever mileage, proposed, light", () => {
  const r = T.mileagePromptRows("2026-12-14", 2);
  return r.bell.theme === "mileage" && r.bell.severity === "action" && r.bell.title === "Did you drop these?" &&
    r.decision.lever === "mileage" && r.decision.status === "proposed" && r.decision.usage_class === "light" &&
    r.bell.dedupe_key === r.decision.dedupe_key && r.bell.payload.propose_only === true;
});

// --- mileage_prompt
const promptSb = (lab, exp) => fakeSb((q) => q.table === "fulfillment_shipments" ? { data: lab, error: null }
  : q.table === "expenses" ? { data: exp, error: null }
  : q.table === "brain_notifications" ? { data: [{ dedupe_key: q.payload.dedupe_key }], error: null } : { data: null, error: { message: "unexpected " + q.table } });
await check("prompt with nothing found writes zero rows", async () => {
  const sb = promptSb([], []); const calls = [];
  const r = await T.runMileagePrompt(sb, { isCron: true, adminUserId: null, body: {}, dryRun: false, today: "2026-12-15" }, okDeps(calls));
  return r.http === 200 && r.body.written === 0 && calls.length === 0 && writes(sb).length === 0;
});
await check("prompt dry_run writes zero rows but lists days", async () => {
  const sb = promptSb(labels, [{ expense_date: "2026-12-13" }]); const calls = [];
  const r = await T.runMileagePrompt(sb, { isCron: true, adminUserId: null, body: { lookback_days: 5 }, dryRun: true, today: "2026-12-15" }, okDeps(calls));
  return r.body.written === 0 && calls.length === 0 && writes(sb).length === 0 && r.body.proposed.length === 2;
});
await check("prompt store: decision first, bell carries decision_id + dedupe_key", async () => {
  const sb = promptSb(labels, [{ expense_date: "2026-12-13" }]); const calls = [];
  const r = await T.runMileagePrompt(sb, { isCron: true, adminUserId: null, body: { lookback_days: 5 }, dryRun: false, today: "2026-12-15" }, okDeps(calls));
  const bells = writes(sb).filter((w) => w.table === "brain_notifications");
  return r.body.ok && r.body.written === 2 && calls.length === 2 && bells.length === 2 &&
    bells.every((b) => b.payload.decision_id === DID && b.payload.dedupe_key && b.op === "upsert") &&
    !writes(sb).some((w) => w.table === "expenses" || w.table === "brain_experiments");
});
await check("prompt: decision failure => no bell", async () => {
  const sb = promptSb(labels, []);
  const r = await T.runMileagePrompt(sb, { isCron: true, adminUserId: null, body: {}, dryRun: false, today: "2026-12-15" }, { insertDecision: async () => { throw new Error("db down"); } });
  return r.body.ok === false && writes(sb).length === 0;
});

await check("prompt default lookback (3 days) drops older days", async () => {
  const sb = promptSb(labels, [{ expense_date: "2026-12-13" }]);
  const r = await T.runMileagePrompt(sb, { isCron: true, adminUserId: null, body: {}, dryRun: true, today: "2026-12-15" }, okDeps([]));
  return r.body.proposed.length === 1 && r.body.proposed[0].day === "2026-12-14";
});

// --- mileage_confirm
const confSb = (rate) => fakeSb((q) => q.table === "expenses" && q.op === "select" ? { data: rate === null ? [] : [{ mileage_rate: rate, expense_date: "2026-11-01" }], error: null }
  : q.table === "expenses" && q.op === "insert" ? { data: { id: EID }, error: null } : { data: null, error: { message: "unexpected" } });
await check("confirm default is dry-run: zero writes, zero decisions", async () => {
  const sb = confSb(70); const calls = [];
  const r = await T.runMileageConfirm(sb, { isCron: false, adminUserId: "u1", body: { miles: 12 }, today: "2026-12-15" }, okDeps(calls));
  return r.http === 200 && r.body.dry_run === true && r.body.written === 0 && calls.length === 0 && writes(sb).length === 0 && r.body.preview.amount_cents === 840 && r.body.preview.rate_source === "newest_mileage_row";
});
await check("confirm rejects miles <= 0", async () => (await T.runMileageConfirm(confSb(70), { isCron: false, adminUserId: "u1", body: { miles: 0 } }, okDeps([]))).http === 400);
await check("confirm with no rate anywhere asks for typed rate", async () => (await T.runMileageConfirm(confSb(null), { isCron: false, adminUserId: "u1", body: { miles: 5 } }, okDeps([]))).body.error === "rate_required");
await check("confirm typed rate wins", async () => (await T.runMileageConfirm(confSb(70), { isCron: false, adminUserId: "u1", body: { miles: 10, rate_cents: 67 }, today: "2026-12-15" }, okDeps([]))).body.preview.amount_cents === 670);
await check("live confirm needs admin JWT (cron => 403, no writes)", async () => {
  const sb = confSb(70); const calls = [];
  const r = await T.runMileageConfirm(sb, { isCron: true, adminUserId: null, body: { miles: 5, dry_run: false } }, okDeps(calls));
  return r.http === 403 && calls.length === 0 && writes(sb).length === 0;
});
await check("live confirm: decision first (mileage/proposed/light), one Mileage row with decision id in notes", async () => {
  const sb = confSb(70); const calls = [];
  const r = await T.runMileageConfirm(sb, { isCron: false, adminUserId: "u1", body: { miles: 5, dry_run: false, is_test: true }, today: "2026-12-15" }, okDeps(calls));
  const ins = writes(sb).filter((w) => w.op === "insert");
  return r.body.written === 1 && calls.length === 1 && calls[0].lever === "mileage" && calls[0].status === "proposed" && calls[0].usage_class === "light" &&
    ins.length === 1 && ins[0].payload.category === "Mileage" && ins[0].payload.miles === 5 && ins[0].payload.mileage_rate === 70 &&
    T.isVoidableMileageRow(ins[0].payload, DID) && r.body.expense_id === EID;
});
await check("confirm that cannot log does not insert", async () => {
  const sb = confSb(70);
  const r = await T.runMileageConfirm(sb, { isCron: false, adminUserId: "u1", body: { miles: 5, dry_run: false } }, { insertDecision: async () => { throw new Error("x"); } });
  return r.body.ok === false && writes(sb).length === 0;
});

// --- mileage_void
const voidSb = (row) => fakeSb((q) => q.op === "select" ? { data: row, error: null } : q.op === "delete" ? { data: [{ id: EID }], error: null } : { data: null, error: { message: "unexpected" } });
const testRow = { id: EID, category: "Mileage", notes: T.mileageNotes(DID, true) };
await check("void default is dry-run: no delete", async () => {
  const sb = voidSb(testRow);
  const r = await T.runMileageVoid(sb, { isCron: false, adminUserId: "u1", body: { expense_id: EID, decision_id: DID, is_test: true } });
  return r.body.dry_run === true && r.body.would_delete === EID && writes(sb).length === 0;
});
await check("void refuses non-test / foreign rows", async () => {
  const a = await T.runMileageVoid(voidSb({ ...testRow, notes: T.mileageNotes(DID, false) }), { isCron: false, adminUserId: "u1", body: { expense_id: EID, decision_id: DID, is_test: true, dry_run: false } });
  const b = await T.runMileageVoid(voidSb({ ...testRow, category: "Boxes" }), { isCron: false, adminUserId: "u1", body: { expense_id: EID, decision_id: DID, is_test: true, dry_run: false } });
  const c = await T.runMileageVoid(voidSb(testRow), { isCron: false, adminUserId: "u1", body: { expense_id: EID, decision_id: DID, dry_run: false } });
  return a.http === 409 && b.http === 409 && c.body.error === "void_requires_is_test";
});
await check("live void deletes the one expense row only (never brain_decisions)", async () => {
  const sb = voidSb(testRow);
  const r = await T.runMileageVoid(sb, { isCron: false, adminUserId: "u1", body: { expense_id: EID, decision_id: DID, is_test: true, dry_run: false } });
  const w = writes(sb);
  return r.body.deleted === 1 && w.length === 1 && w[0].table === "expenses" && w[0].op === "delete";
});
await check("live void with cron => 403", async () => (await T.runMileageVoid(voidSb(testRow), { isCron: true, adminUserId: null, body: { expense_id: EID, decision_id: DID, is_test: true, dry_run: false } })).http === 403);

// --- source scans
const code = MOD.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
await check("module: no node:* / URL imports, no imports at all", () => !/^import /m.test(MOD));
await check("module: no plaid, no brain_experiments, no windowFor, no transition, no brain_decisions delete", () =>
  !/plaid/i.test(code) && !/brain_experiments/.test(code) && !/windowFor/.test(code) && !/transitionDecision/.test(code) && !/from\("brain_decisions"\)/.test(code));
await check("module: no marketplace calls", () => !/ebay|amazon|fetch\(/i.test(code));
await check("PulseItem theme union has mileage", () => /\| "mileage"\n\s*\| "other";/.test(UTIL));
await check("THEME_LEVERS.mileage -> mileage", () => /\n\s*mileage: "mileage",/.test(CORE));
await check("pulse imports brainMileage", () => /import \{ isMileageMode, runMileageMode, type MileageMode \} from "\.\.\/_shared\/brainMileage\.ts";/.test(IDX));
await check("pulse Mode union keeps existing modes and adds MileageMode", () => /"traffic_import" \| "review_quality" \| MileageMode \| SiteActMode \| TrialMode;/.test(IDX));
await check("mileage dispatch is before runAllSensors call", () => {
  const i = IDX.indexOf("if (isMileageMode(mode))"); const s = IDX.indexOf("await runAllSensors(");
  return i > 0 && (s < 0 || i < s);
});
await check("plan 32/35/44 modes still wired", () => ["season_scan", "season_upsert", "review_quality", "traffic_import"].every((m) => IDX.includes('body?.mode === "' + m + '"')));
await check("BELL_THEME_PAGES not edited in pulse", () => !/BELL_THEME_PAGES/.test(IDX));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
