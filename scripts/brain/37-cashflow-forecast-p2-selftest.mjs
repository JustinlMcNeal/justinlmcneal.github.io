#!/usr/bin/env node
// KK Brain plan 37 phase 2 -- cashflow afford module + migration source-scan self-test.
// Run: node scripts/brain/37-cashflow-forecast-p2-selftest.mjs
// Pure: imports _shared/cashflowAfford.ts; reads migration files as text. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const MIG = join(ROOT, "supabase", "migrations");
const rd = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const T = await import(pathToFileURL(join(FN, "_shared", "cashflowAfford.ts")).href);
const MOD = rd(join(FN, "_shared", "cashflowAfford.ts"));
const VIEW = rd(join(MIG, "20270224_v_brain_cashflow_30d.sql"));
const SET = rd(join(MIG, "20270224b_brain_settings_cash_alerts.sql"));
const code = (s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}

// --- safe cap
check("$0 profit => empty cap", () => T.safeParcelCapCents(0) === 0);
check("null / negative / junk profit => empty cap", () => T.safeParcelCapCents(null) === 0 && T.safeParcelCapCents(-500) === 0 && T.safeParcelCapCents("x") === 0 && T.safeParcelCapCents(true) === 0);
check("cap = 50% of profit (3121 -> 1560)", () => T.safeParcelCapCents(3121) === 1560);
check("cap maxes at $500", () => T.safeParcelCapCents(500000) === 50000 && T.safeParcelCapCents("100000") === 50000);

// --- afford
check("$0 profit refuses any parcel", () => { const a = T.affordAnswer({ trailing_profit_cents: 0 }, 1000, "parcel"); return a.verdict === "refuse" && a.cap_cents === 0 && a.shortfall_cents === 1000 && a.read_only === true; });
check("parcel over cap refuses with shortfall", () => { const a = T.affordAnswer({ trailing_profit_cents: 3121 }, 50000, "parcel"); return a.verdict === "refuse" && a.cap_cents === 1560 && a.shortfall_cents === 48440 && /over the safe cap/.test(a.reason); });
check("$500 parcel over $500 cap boundary allows at exactly cap", () => T.affordAnswer({ trailing_profit_cents: 200000 }, 50000).verdict === "allow" && T.affordAnswer({ trailing_profit_cents: 200000 }, 50001).verdict === "refuse");
check("parcel under cap allows", () => { const a = T.affordAnswer({ trailing_profit_cents: 40000 }, 15000); return a.verdict === "allow" && a.shortfall_cents === 0; });
check("tool answer says not in gate", () => /not in the gate/.test(T.affordAnswer({ trailing_profit_cents: 40000 }, 1000, "tool").reason));
check("invalid amount refuses", () => T.affordAnswer({ trailing_profit_cents: 40000 }, 0).verdict === "refuse" && T.affordAnswer({ trailing_profit_cents: 40000 }, "abc").verdict === "refuse");
check("answer carries not-a-bank label", () => /not cash in the bank/.test(T.affordAnswer({ trailing_profit_cents: 1 }, 1).label));

// --- coverage + gates
check("coverage null when run rate <= 0", () => T.coverageDays({ trailing_profit_cents: 0 }) === null && T.coverageDays({ trailing_profit_cents: -10 }) === null && T.coverageDays({}) === null);
check("coverage floors at 0 when cash out > profit", () => T.coverageDays({ trailing_profit_cents: 3121, planned_parcel_cents: 14000, tools_cents_30d: 1200 }) === 0);
check("coverage = (profit - out) / run rate", () => T.coverageDays({ trailing_profit_cents: 30000, planned_parcel_cents: 10000, tools_cents_30d: 0 }) === 20);
check("gate distances $100/$150/$200", () => { const g = T.gateDistances(3121); return g.length === 3 && g[0].gap_cents === 6879 && g[1].gap_cents === 11879 && g[2].gap_cents === 16879 && !g[0].met; });
check("gate what-if moves gaps", () => { const g = T.gateWhatIf(3121, 7000); return g[0].met && g[0].gap_cents === 0 && g[1].gap_cents === 4879; });
check("summary has all fields", () => { const s = T.forecastSummary({ trailing_profit_cents: 3121, planned_parcel_cents: 14000, tools_cents_30d: 1200 }); return s.safe_parcel_cap_cents === 1560 && s.cash_out_cents === 15200 && s.gates.length === 3; });

// --- module purity
check("module has no IO / imports / fetch", () => !/\bimport\b|fetch\(|Deno\.|createClient|\.from\(|node:/.test(MOD));

// --- view migration source-scan
const V = code(VIEW);
check("view is security_invoker", () => /CREATE OR REPLACE VIEW public\.v_brain_cashflow_30d\s+WITH \(security_invoker = true\)/.test(V));
check("view revokes anon + public", () => /REVOKE ALL ON TABLE public\.v_brain_cashflow_30d FROM PUBLIC, anon;/.test(V));
check("view grants select to authenticated + service_role only", () => /GRANT SELECT ON TABLE public\.v_brain_cashflow_30d TO authenticated, service_role;/.test(V) && !/GRANT (INSERT|UPDATE|DELETE|ALL)/i.test(V));
check("view has admin-or-service guard", () => /COALESCE\(public\.is_admin\(\), false\)/.test(V));
check("view cash in = profit_cents on order_date 30d", () => /SUM\(o\.profit_cents\)/.test(V) && /order_date >= now\(\) - interval '30 days'/.test(V));
check("view planned parcel from parcel_plan_items status planned", () => /parcel_plan_items/.test(V) && /status = 'planned'/.test(V));
for (const c of ["trailing_profit_cents", "run_rate_cents_per_day", "cash_out_cents", "planned_parcel_cents", "coverage_days", "safe_parcel_cap_cents", "gate_100_gap_cents", "gate_150_gap_cents", "gate_200_gap_cents", "report_label"])
  check("view column " + c, () => new RegExp("AS " + c + "\\b").test(V));
check("view cap = least(50000, 50%)", () => /LEAST\(50000::bigint, FLOOR\(b\.trailing_profit_cents \* 0\.5\)/.test(V));
check("view never reads personal_expenses / fee_ad_cents / true_pl", () => !/personal_expenses|fee_ad_cents|v_brain_true_pl/.test(V));
check("view is read-only (no DML)", () => !/\b(INSERT INTO|UPDATE public|DELETE FROM)\b/i.test(V));

// --- settings migration
const S = code(SET);
check("settings adds cash_alerts_enabled default false", () => /ADD COLUMN IF NOT EXISTS cash_alerts_enabled boolean NOT NULL DEFAULT false/.test(S));
check("settings adds alert_runway_days default 30", () => /ADD COLUMN IF NOT EXISTS alert_runway_days integer NOT NULL DEFAULT 30/.test(S));
check("settings never sets flag true or grants update", () => !/cash_alerts_enabled\s*=\s*true|DEFAULT true|GRANT/i.test(S) && !/\bUPDATE\b/i.test(S));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
