#!/usr/bin/env node
// KK Brain restock raise acts -- unreceived parcel mismatch self-test (brain/30-restock-raise-acts phase 5).
// Run: node scripts/brain/30-restock-raise-acts-p5-selftest.mjs
// Imports the pure module _shared/brainParcelReceiveGap.ts (Node 24 type stripping). No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainParcelReceiveGap.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = strip(readFileSync(FILE, "utf8"));
const R = await import(pathToFileURL(FILE).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Source locks
check("PARCEL_RECEIVE_GAP_DAYS is 2", () => R.PARCEL_RECEIVE_GAP_DAYS === 2);
check("theme + lever", () => R.PARCEL_NOT_RECEIVED_THEME === "parcel_not_received" && R.PARCEL_NOT_RECEIVED_LEVER === "restock_parcel");
check("view name", () => R.PARCEL_RECEIVE_GAP_VIEW === "v_brain_parcel_receive_gap");
check("no imports at all", () => !/^\s*import\s/m.test(SRC));
check("no node: / URL / Deno / fetch", () => !/node:|https?:\/\/|\bDeno\b|\bfetch\s*\(/.test(SRC));
check("no receive RPC / rpc / insert / update", () => !/receive_parcel_import_inventory|\.rpc\s*\(|\.insert\s*\(|\.update\s*\(|\.upsert\s*\(/.test(SRC));
check("no carrier / Baestao / order calls", () => !/baestao|carrier|tracking|17track|ship24|aftership|place_?order|purchase/i.test(SRC.replace(/\/\/.*$/gm, "")));
check("no windowFor", () => !/windowFor/.test(SRC));
check("day count only in named export", () => { const m = SRC.match(/\b2\b/g) || []; return /PARCEL_RECEIVE_GAP_DAYS\s*=\s*2\s*;/.test(SRC) && m.length === 1; });

const NOW = "2026-12-13T17:00:00Z";
const ago = (d, h = 0) => new Date(Date.parse(NOW) - d * 86400000 - h * 3600000).toISOString();
const imp = (o) => ({ id: "imp-1", parcel_id: "P100", status: "approved", approved_at: ago(3), inventory_received_at: null, ...o });
const fb = (rows, extra = {}) => R.selectParcelReceiveGaps({ viewExists: false, imports: { rows }, now: NOW, ...extra });

check("approved 3d, not received -> flagged", () => { const r = fb([imp()]); return r.source === "approved_rule" && r.gaps.length === 1 && r.gaps[0].rule === "approved_not_received" && r.gaps[0].days_waiting === 3; });
check("approved 1d -> not yet", () => fb([imp({ approved_at: ago(1) })]).gaps.length === 0);
check("exactly 2d -> not yet (older than)", () => fb([imp({ approved_at: ago(2) })]).gaps.length === 0);
check("2d + 1h -> flagged", () => fb([imp({ approved_at: ago(2, 1) })]).gaps.length === 1);
check("received -> skip", () => fb([imp({ inventory_received_at: ago(1) })]).gaps.length === 0);
for (const s of ["draft", "needs_review", "ready_to_approve", "voided", "error", "received", null, "APPROVED "])
  check("status " + JSON.stringify(s) + " -> skip unless exact approved", () => fb([imp({ status: s })]).gaps.length === (s === "APPROVED " ? 0 : 0));
check("null approved_at -> skip", () => fb([imp({ approved_at: null })]).gaps.length === 0);
check("garbage approved_at -> skip", () => fb([imp({ approved_at: "not a date" })]).gaps.length === 0);
check("missing id -> skip", () => fb([imp({ id: null })]).gaps.length === 0);
check("dupe ids collapse", () => fb([imp(), imp()]).gaps.length === 1);
check("gapDays override honored", () => fb([imp({ approved_at: ago(4) })], { gapDays: 5 }).gaps.length === 0);
check("bad gapDays falls back to named export", () => fb([imp({ approved_at: ago(3) })], { gapDays: -1 }).gaps.length === 1);

// Errors return no rows
check("imports error -> no rows", () => { const r = R.selectParcelReceiveGaps({ viewExists: false, imports: { rows: [imp()], error: { message: "x" } }, now: NOW }); return r.gaps.length === 0 && r.error === "imports_read_error"; });
check("imports rows null -> no rows", () => R.selectParcelReceiveGaps({ viewExists: false, imports: { rows: null }, now: NOW }).gaps.length === 0);
check("view existence unknown -> no rows", () => { const r = R.selectParcelReceiveGaps({ viewExists: null, imports: { rows: [imp()] }, now: NOW }); return r.gaps.length === 0 && r.source === "none"; });
check("bad now -> no rows", () => R.selectParcelReceiveGaps({ viewExists: false, imports: { rows: [imp()] }, now: "nope" }).gaps.length === 0);

// View preferred
const vrow = (o) => ({ parcel_import_id: "imp-9", parcel_id: "P900", delivered_at: ago(1), inventory_received_at: null, ...o });
check("view exists -> uses view, ignores imports", () => { const r = R.selectParcelReceiveGaps({ viewExists: true, view: { rows: [vrow()] }, imports: { rows: [imp()] }, now: NOW }); return r.source === "view" && r.gaps.length === 1 && r.gaps[0].parcel_import_id === "imp-9" && r.gaps[0].rule === "delivered_not_received"; });
check("view row already received -> skip", () => R.selectParcelReceiveGaps({ viewExists: true, view: { rows: [vrow({ inventory_received_at: ago(0) })] }, now: NOW }).gaps.length === 0);
check("view id fallback to id", () => R.selectParcelReceiveGaps({ viewExists: true, view: { rows: [vrow({ parcel_import_id: null, id: "imp-7" })] }, now: NOW }).gaps[0].parcel_import_id === "imp-7");
check("view error -> no rows (no fallback)", () => { const r = R.selectParcelReceiveGaps({ viewExists: true, view: { rows: [vrow()], error: { message: "x" } }, imports: { rows: [imp()] }, now: NOW }); return r.gaps.length === 0 && r.error === "view_read_error"; });

// Payload
const g = fb([imp()]).gaps[0];
const p = R.buildParcelReceiveGapPayload(g, "2026-12-13");
check("payload propose-only, no confirm", () => p.propose_only === true && p.can_confirm === false);
check("payload theme + lever", () => p.theme === "parcel_not_received" && p.lever === "restock_parcel");
check("dedupe per parcel per day", () => p.dedupe_key === "parcel_not_received:imp-1:2026-12-13" && p.issue_key === "parcel_not_received:imp-1");
check("payload carries gap_days from export", () => p.data.gap_days === R.PARCEL_RECEIVE_GAP_DAYS);
check("payload title names parcel", () => /P100/.test(p.title));
check("build does not mutate gap", () => { const s = JSON.stringify(g); R.buildParcelReceiveGapPayload(g, "2026-12-13"); return JSON.stringify(g) === s; });
check("select does not mutate rows", () => { const rows = [imp()]; const s = JSON.stringify(rows); fb(rows); return JSON.stringify(rows) === s; });

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("P5_SELFTEST_PASSED");
