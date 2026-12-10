#!/usr/bin/env node
// KK Brain profit SOT audit -- profit_drift mode self-test (brain/25-profit-sot-audit phase 8).
// Run: node scripts/brain/25-profit-sot-audit-p8-selftest.mjs
// Imports only the pure core (Node 24 type stripping) and source-scans brain-ebay-pulse/index.ts
// (never imports the Deno edge file). No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const CORE_FILE = join(FN, "_shared", "brainProfitDriftCore.ts");
const PULSE_FILE = join(FN, "brain-ebay-pulse", "index.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const CORE_SRC = readFileSync(CORE_FILE, "utf8");
const CORE = strip(CORE_SRC);
const PULSE = strip(readFileSync(PULSE_FILE, "utf8"));
const README = readFileSync(join(ROOT, "docs", "plans", "brain", "25-profit-sot-audit", "README.md"), "utf8");
const C = await import(pathToFileURL(CORE_FILE).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Pure core
check("core: no imports at all", () => !/^\s*import\s/m.test(CORE));
check("core: no node: / https: / Deno / fetch", () => !/node:|https?:\/\/|\bDeno\b|\bfetch\(/.test(CORE));
check("dedupe key format", () => C.profitDriftDedupeKey("2026-12-09") === "2026-12-09:profit-drift");
check("dedupe key rejects bad date", () => { try { C.profitDriftDedupeKey("12/09/2026"); return false; } catch { return true; } });
check("window 30, tolerances 1 / 100", () => C.PROFIT_DRIFT_WINDOW_DAYS === 30 && C.PROFIT_DRIFT_SESSION_TOLERANCE_CENTS === 1 && C.PROFIT_DRIFT_TOTAL_TOLERANCE_CENTS === 100);

const row = (id, c) => ({ stripe_checkout_session_id: id, profit_cents: c });
const base = [row("ebay_api_1", 1200), row("cs_live_a", 800), row("ebay_api_2", null)];
check("clean: identical => not broken", () => { const r = C.compareProfitDrift(base, base); return !r.broken && r.sessions_off === 0 && r.pending_count === 1 && r.parts_total_cents === 2000 && r.total_diff_cents === 0; });
check("clean: empty => not broken", () => C.compareProfitDrift([], []).broken === false);
check("1 cent off is within tolerance", () => !C.compareProfitDrift([row("a", 101)], [row("a", 100)]).broken);
check("2 cents off breaks", () => { const r = C.compareProfitDrift([row("a", 102)], [row("a", 100)]); return r.broken && r.sessions_off === 1 && r.max_session_diff_cents === 2; });
check("null vs number breaks", () => C.compareProfitDrift([row("a", null)], [row("a", 100)]).broken);
check("missing session breaks", () => { const r = C.compareProfitDrift([row("a", 1)], [row("a", 1), row("b", 2)]); return r.broken && r.sessions_missing_in_parts === 1; });
check("extra parts session breaks", () => { const r = C.compareProfitDrift([row("a", 1), row("z", 2)], [row("a", 1)]); return r.broken && r.sessions_missing_in_summary === 1; });
check("numeric strings accepted", () => !C.compareProfitDrift([row("a", "100")], [row("a", 100)]).broken);
check("total > 100 cents breaks even if each session within 1", () => {
  const p = [], s = [];
  for (let i = 0; i < 120; i++) { p.push(row("s" + i, 101)); s.push(row("s" + i, 100)); }
  const r = C.compareProfitDrift(p, s); return r.broken && r.sessions_off === 0 && r.total_diff_cents === 120;
});
check("result has counts and cents only (no ids)", () => { const r = C.compareProfitDrift(base, [row("ebay_api_1", 999)]); return !JSON.stringify(r).includes("ebay_api_") && !JSON.stringify(r).includes("cs_live_"); });

// Pulse source scan
const modeLine = (PULSE.match(/^type Mode = [^;]+;/m) || [""])[0];
for (const m of ["preview", "send", "store", "score", "evaluate", "heartbeat", "chat", "support", "restock", "profit_drift"]) {
  check("mode union keeps " + m, () => modeLine.includes('"' + m + '"'));
}
check("body parse maps profit_drift", () => /body\?\.mode === "profit_drift"\s*\?\s*"profit_drift"/.test(PULSE));
const branchIdx = PULSE.indexOf('if (mode === "profit_drift")');
const sensorsIdx = PULSE.indexOf("await runAllSensors(service)");
check("profit_drift branch before runAllSensors", () => branchIdx > 0 && sensorsIdx > branchIdx);
check("auth gate runs before the branch (same as store)", () => { const a = PULSE.indexOf("requireAdminJson("); return a > 0 && a < branchIdx; });
const storeIdx = PULSE.indexOf('if (mode === "store")');
const storeBlock = PULSE.slice(storeIdx, PULSE.indexOf("const text = formatPulseText(pkg)"));
check("store calls the same helper (3 exits)", () => (storeBlock.match(/runProfitDriftForStore\(service/g) || []).length === 3);
check("store wrapper calls runProfitDrift", () => /async function runProfitDriftForStore[\s\S]*?runProfitDrift\(service/.test(PULSE));
const helper = PULSE.slice(PULSE.indexOf("async function runProfitDrift("), PULSE.indexOf("async function runProfitDriftForStore"));
check("helper reads both views", () => helper.includes("v_brain_order_profit_parts") && helper.includes("v_order_summary_plus"));
check("helper uses compareProfitDrift + dedupe helper", () => helper.includes("compareProfitDrift(") && helper.includes("profitDriftDedupeKey("));
check("clean or dry-run returns before writes", () => { const g = helper.indexOf("opts.dryRun || !drift.broken"); return g > 0 && g < helper.indexOf("insertDecision("); });
check("decision: lever health / proposed / light", () => /insertDecision\(service, \{[\s\S]*?lever: "health"[\s\S]*?usage_class: "light"[\s\S]*?status: "proposed"/.test(helper));
check("decision before bell", () => helper.indexOf("insertDecision(") < helper.indexOf('.from("brain_notifications")'));
check("bell: theme health, severity action, dedupe on conflict", () => /theme: "health"/.test(helper) && /severity: "action"/.test(helper) && /onConflict: "dedupe_key", ignoreDuplicates: true/.test(helper));
check("one bell per run (single upsert)", () => (helper.match(/\.upsert\(/g) || []).length === 1);
check("paged reads, no 500 cap", () => /\.range\(from/.test(PULSE) && !/readProfitWindow[\s\S]{0,800}\.limit\(500\)/.test(PULSE));
check("no acts_enabled write anywhere in helper", () => !/acts_enabled/.test(helper));
check("no marketplace call in helper", () => !/getAccessToken|api\.ebay|fetch\(/.test(helper));
check("THEME_LEVERS / PulseItem not redefined in pulse", () => !/THEME_LEVERS\s*=|BELL_THEME_PAGES\s*=|type PulseItem\s*=/.test(PULSE));
check("no node: import under supabase/functions (pulse + core)", () => !/from\s+"node:/.test(PULSE) && !/from\s+"node:/.test(CORE_SRC));
check("README names the dedupe key", () => README.includes("YYYY-MM-DD:profit-drift"));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
