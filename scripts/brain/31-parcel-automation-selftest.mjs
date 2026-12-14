#!/usr/bin/env node
// KK Brain plan 31 parcel automation -- pure ETA and receive checklist self-test (phase 3).
// Run: node scripts/brain/31-parcel-automation-selftest.mjs
// Imports the pure modules (Node 24 type stripping). No network, no DB, no receive.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const ETA_PATH = join(SH, "brainParcelEta.ts");
const RCV_PATH = join(SH, "brainParcelReceive.ts");
const ETA_SRC = readFileSync(ETA_PATH, "utf8").replace(/\r\n/g, "\n");
const RCV_SRC = readFileSync(RCV_PATH, "utf8").replace(/\r\n/g, "\n");
const E = await import(pathToFileURL(ETA_PATH).href);
const R = await import(pathToFileURL(RCV_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOW = Date.parse("2026-12-14T17:00:00Z"); // 12:00 PM ET
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

// Purity
const imp = (s) => s.split("\n").filter((l) => /^\s*import\s/.test(l));
const DIRTY = /Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(|createClient|\.rpc\(|\.from\(|\.insert\(|\.update\(|\.upsert\(/;
check("eta has no imports", () => imp(ETA_SRC).length === 0);
check("receive imports only ./brainParcelEta.ts", () => { const i = imp(RCV_SRC); return i.length === 1 && /from "\.\/brainParcelEta\.ts"/.test(i[0]); });
check("eta pure (no Deno/node/URL/fetch/DB)", () => !DIRTY.test(ETA_SRC));
check("receive pure (no Deno/node/URL/fetch/DB/rpc)", () => !DIRTY.test(RCV_SRC));
check("receive never names the receive RPC", () => !/receive_parcel_import_inventory/.test(RCV_SRC + ETA_SRC));

// Constants
check("baseline 7, min 3, theme parcel_late", () => E.BASELINE_DOOR_DAYS === 7 && E.MIN_DELIVERED_FOR_MEDIAN === 3 && E.PARCEL_LATE_THEME === "parcel_late");
check("statuses match migration CHECK", () => eq([...E.PARCEL_TRACKING_STATUSES], ["label_created", "in_transit", "delivered", "exception", "unknown"]));
check("late statuses", () => eq([...E.PARCEL_LATE_STATUSES], ["label_created", "in_transit"]));

// Normalizers
check("shipper lower/trim, blank -> unknown", () => E.normalizeShipper("  YunExpress ") === "yunexpress" && E.normalizeShipper("") === "unknown" && E.normalizeShipper(null) === "unknown");
check("status junk -> unknown", () => E.normalizeStatus("IN_TRANSIT") === "in_transit" && E.normalizeStatus("lost") === "unknown");

// Eastern day
check("eastern day crosses UTC midnight", () => E.easternDay("2026-12-15T03:30:00Z") === "2026-12-14" && E.easternDay("2026-12-15T05:30:00Z") === "2026-12-15");
check("late dedupe key", () => E.lateBellDedupeKey("imp-1", NOW) === "parcel-late:imp-1:2026-12-14");
check("health dedupe key", () => E.inboundFailDedupeKey(NOW) === "parcel-inbound-fail:2026-12-14");

// Door time
const del = (sh, ship, door) => ({ shipper: sh, status: "delivered", shipped_at: daysAgo(ship), arrived_at: daysAgo(ship - door) });
check("median odd", () => E.median([5, 1, 3]) === 3);
check("median even", () => E.median([1, 2, 3, 4]) === 2.5);
check("median empty null", () => E.median([]) === null);
check("< 3 delivered -> baseline 7", () => eq(E.doorTimeFor("yun", [del("yun", 30, 10), del("yun", 30, 12)]), { doorDays: 7, basis: "baseline_7d", deliveredCount: 2 }));
check(">= 3 delivered -> shipper median", () => eq(E.doorTimeFor("YUN", [del("yun", 30, 10), del("yun", 30, 12), del("yun", 40, 11), del("dhl", 30, 3)]), { doorDays: 11, basis: "shipper_median", deliveredCount: 3 }));
check("other shippers ignored", () => E.doorTimeFor("dhl", [del("yun", 30, 10), del("yun", 30, 12), del("yun", 40, 11)]).basis === "baseline_7d");
check("reversed or missing dates ignored", () => E.doorTimeFor("yun", [del("yun", 30, 10), del("yun", 30, 12), { shipper: "yun", status: "delivered", shipped_at: daysAgo(5), arrived_at: daysAgo(6) }, { shipper: "yun", status: "delivered", shipped_at: null, arrived_at: daysAgo(1) }]).basis === "baseline_7d");
check("non-delivered rows ignored", () => E.rowDoorDays({ status: "in_transit", shipped_at: daysAgo(9), arrived_at: daysAgo(1) }) === null);
check("expected door = shipped + days", () => E.expectedDoorAt("2026-12-01T00:00:00Z", 7) === "2026-12-08T00:00:00.000Z");
check("expected door null without shipped", () => E.expectedDoorAt(null, 7) === null);

// Late rule
const base = { doorDays: 7, basis: "baseline_7d", deliveredCount: 0 };
check("in_transit past door is late", () => E.isLate({ status: "in_transit", shipped_at: daysAgo(8) }, base, NOW) === true);
check("label_created past door is late", () => E.isLate({ status: "label_created", shipped_at: daysAgo(8) }, base, NOW) === true);
check("in_transit before door not late", () => E.isLate({ status: "in_transit", shipped_at: daysAgo(6) }, base, NOW) === false);
check("delivered never late", () => E.isLate({ status: "delivered", shipped_at: daysAgo(30) }, base, NOW) === false);
check("exception/unknown never late", () => !E.isLate({ status: "exception", shipped_at: daysAgo(30) }, base, NOW) && !E.isLate({ status: "unknown", shipped_at: daysAgo(30) }, base, NOW));
check("received never late", () => E.isLate({ status: "in_transit", shipped_at: daysAgo(30), inventory_received_at: daysAgo(1) }, base, NOW) === false);
check("no shipped_at never late", () => E.isLate({ status: "in_transit", shipped_at: null }, base, NOW) === false);

// Scan
const rows = [
  { parcel_import_id: "a", parcel_id: "P-A", shipper: "yun", status: "in_transit", shipped_at: daysAgo(9), tracking_number: "YT1" },
  { parcel_import_id: "a", parcel_id: "P-A", shipper: "yun", status: "in_transit", shipped_at: daysAgo(9) },
  { parcel_import_id: "b", shipper: "yun", status: "in_transit", shipped_at: daysAgo(3) },
  { parcel_import_id: "c", shipper: "yun", status: "delivered", shipped_at: daysAgo(20), arrived_at: daysAgo(10) },
  { parcel_import_id: "", shipper: "yun", status: "in_transit", shipped_at: daysAgo(30) },
];
const sc = E.scanLate({ rows, now: NOW });
check("scan ok, one late per import", () => sc.ok && sc.late.length === 1 && sc.late[0].parcel_import_id === "a");
check("scan late fields", () => { const l = sc.late[0]; return l.days_late === 2 && l.door_basis === "baseline_7d" && l.bell_dedupe_key === "parcel-late:a:2026-12-14" && l.tracking_number === "YT1"; });
check("scan uses shipper median", () => {
  const hist = [del("dhl", 30, 2), del("dhl", 30, 3), del("dhl", 30, 4)];
  const r = E.scanLate({ rows: [{ parcel_import_id: "d", shipper: "dhl", status: "in_transit", shipped_at: daysAgo(4) }], history: hist, now: NOW });
  return r.late.length === 1 && r.late[0].door_basis === "shipper_median" && r.late[0].door_days === 3;
});
check("read error -> zero late", () => { const r = E.scanLate({ rows, error: { message: "boom" }, now: NOW }); return !r.ok && r.late.length === 0 && r.error === "boom"; });
check("null rows -> zero late", () => { const r = E.scanLate({ rows: null, now: NOW }); return r.ok && r.late.length === 0; });
check("bad now -> zero late", () => { const r = E.scanLate({ rows, now: "nope" }); return !r.ok && r.late.length === 0; });

// Charged grams + delta
check("charged = actual_charged first", () => R.chargedGrams({ actual_charged_weight_grams: 950, xls_charged_weight_grams: 1000 }) === 950);
check("charged falls back to xls", () => R.chargedGrams({ actual_charged_weight_grams: null, xls_charged_weight_grams: "1000" }) === 1000);
check("charged null when both missing", () => R.chargedGrams({}) === null && R.chargedGrams(null) === null);
check("delta actual - charged", () => R.weightDelta(980.456, 950) === 30.46 && R.weightDelta(null, 950) === null);

// Shortfall
const items = [{ id: "i1", quantity: 5 }, { id: "i2", quantity: "3" }, { id: "i3", quantity: 2 }];
const sf = R.countShortfall(items, { i1: 5, i2: 1, i3: 4 });
check("shortfall totals", () => sf.ok && sf.expected_units === 10 && sf.counted_units === 10 && sf.shortfall_units === 2 && sf.over_units === 2);
check("shortfall lines", () => eq(sf.lines.find((l) => l.item_id === "i2"), { item_id: "i2", expected: 3, counted: 1, short: 2, over: 0 }));
check("missing count = 0 counted", () => R.countShortfall(items, { i1: 5 }).shortfall_units === 5);
check("negative / fractional rejected", () => !R.countShortfall(items, { i1: -1 }).ok && !R.countShortfall(items, { i1: 1.5 }).ok);
check("unknown item id rejected", () => { const r = R.countShortfall(items, { zz: 1 }); return !r.ok && eq(r.unknown_item_ids, ["zz"]); });
check("no items rejected", () => !R.countShortfall([], {}).ok);

// Receipt
const rc = R.buildReceipt({ parcel_import_id: "imp-1", items, counts: { i1: 5, i2: 3, i3: 1 }, weights: { xls_charged_weight_grams: 1000 }, actual_weight_grams: "1012.3", damage_note: "  one dented box  ", saved_by: "u1", now: NOW });
check("receipt ok", () => rc.ok && rc.row !== null);
check("receipt row matches table columns", () => eq(Object.keys(rc.row).sort(), ["actual_weight_grams", "charged_grams", "counted_units", "counts", "damage_note", "dedupe_key", "expected_units", "parcel_import_id", "receipt_day", "saved_by", "shortfall_units", "weight_delta_grams"]));
check("receipt values", () => rc.row.shortfall_units === 1 && rc.row.charged_grams === 1000 && rc.row.weight_delta_grams === 12.3 && rc.row.damage_note === "one dented box" && rc.row.receipt_day === "2026-12-14");
check("receipt dedupe per import per eastern day", () => rc.row.dedupe_key === "parcel-receipt:imp-1:2026-12-14" && R.receiptDedupeKey("imp-1", NOW) === rc.row.dedupe_key);
check("receipt counts normalized", () => eq(rc.row.counts, { i1: 5, i2: 3, i3: 1 }));
check("receipt requires import id", () => !R.buildReceipt({ parcel_import_id: "", items, counts: {}, now: NOW }).ok);
check("receipt bad weight rejected", () => !R.buildReceipt({ parcel_import_id: "x", items, counts: {}, actual_weight_grams: -5, now: NOW }).ok);
check("receipt no weight -> null delta", () => { const r = R.buildReceipt({ parcel_import_id: "x", items, counts: {}, now: NOW }); return r.ok && r.row.actual_weight_grams === null && r.row.weight_delta_grams === null && r.row.charged_grams === null; });

// Receive gate (button only; module never receives)
check("canReceive false without receipt", () => R.canReceive("imp-1", []) === false && R.canReceive("imp-1", null) === false);
check("canReceive true with receipt", () => R.canReceive("imp-1", [{ parcel_import_id: "imp-1" }]) === true);
check("canReceive ignores other imports", () => R.canReceive("imp-1", [{ parcel_import_id: "imp-2" }]) === false);
check("canReceive false once received", () => R.canReceive("imp-1", [{ parcel_import_id: "imp-1" }], daysAgo(1)) === false);
check("no receive function exported", () => !Object.keys(R).some((k) => /^receive|Inventory$/i.test(k)));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
