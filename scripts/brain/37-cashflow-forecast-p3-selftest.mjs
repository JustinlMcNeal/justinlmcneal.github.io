#!/usr/bin/env node
// KK Brain plan 37 phase 3 -- pulse mode:"cashflow" self-test (pure, fake client, plus source scan).
// Run: node scripts/brain/37-cashflow-forecast-p3-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD = join(ROOT, "supabase", "functions", "_shared", "brainCashflowMode.ts");
const PULSE = join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts");
const m = await import(pathToFileURL(MOD).href);
const modSrc = readFileSync(MOD, "utf8");
const pulse = readFileSync(PULSE, "utf8").replace(/\r\n/g, "\n");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

function fakeSb(row, err = null) {
  const log = [];
  return {
    log,
    from(table) {
      const api = {
        select() { log.push({ table, op: "select" }); return api; },
        limit() { return api; },
        maybeSingle: async () => ({ data: row, error: err }),
        insert() { log.push({ table, op: "insert" }); return api; },
        update() { log.push({ table, op: "update" }); return api; },
        upsert() { log.push({ table, op: "upsert" }); return api; },
        delete() { log.push({ table, op: "delete" }); return api; },
      };
      return api;
    },
  };
}
const writes = (sb) => sb.log.filter((q) => q.op !== "select").length;
const ROW = { trailing_profit_cents: 40000, planned_parcel_cents: 12000, tools_cents_30d: 3000, cash_alerts_enabled: true };

await check("isCashflowMode", () => m.isCashflowMode("cashflow") && !m.isCashflowMode("score") && !m.isCashflowMode(undefined));
await check("reads only the view, zero writes", async () => { const sb = fakeSb(ROW); const r = await m.runCashflowMode(sb, { body: {} }); return r.http === 200 && r.body.written === 0 && writes(sb) === 0 && sb.log.every((q) => q.table === "v_brain_cashflow_30d"); });
await check("forecast numbers", async () => { const r = await m.runCashflowMode(fakeSb(ROW), { body: {} }); const f = r.body.forecast; return f.safe_parcel_cap_cents === 20000 && f.cash_out_cents === 15000 && f.coverage_days === 18 && r.body.afford === null; });
await check("afford allow under cap", async () => { const r = await m.runCashflowMode(fakeSb(ROW), { body: { amount_cents: 15000 } }); return r.body.afford.verdict === "allow" && r.body.afford.read_only === true; });
await check("afford refuse over soft cap", async () => { const r = await m.runCashflowMode(fakeSb(ROW), { body: { amount_cents: 50000, kind: "parcel" } }); return r.body.afford.verdict === "refuse" && r.body.afford.shortfall_cents === 30000; });
await check("$0 profit empty cap refuses", async () => { const r = await m.runCashflowMode(fakeSb({ trailing_profit_cents: 0 }), { body: { amount_cents: 100 } }); return r.body.afford.verdict === "refuse" && r.body.afford.cap_cents === 0; });
await check("missing view row => cap 0, still 200, zero writes", async () => { const sb = fakeSb(null); const r = await m.runCashflowMode(sb, { body: { amount_cents: 500, dry_run: true } }); return r.http === 200 && r.body.view_found === false && r.body.afford.verdict === "refuse" && r.body.dry_run === true && writes(sb) === 0; });
await check("view error => 500 written 0", async () => { const r = await m.runCashflowMode(fakeSb(null, { message: "boom" }), { body: {} }); return r.http === 500 && r.body.written === 0; });
await check("alerts flag true still writes zero", async () => { const sb = fakeSb({ ...ROW, cash_alerts_enabled: true }); await m.runCashflowMode(sb, { body: { amount_cents: 999999 } }); return writes(sb) === 0; });
await check("label not a bank balance", async () => { const r = await m.runCashflowMode(fakeSb(ROW), { body: {} }); return /not cash in the bank/i.test(r.body.label); });

// source scan: module
await check("module: no insert/update/upsert/delete/rpc/fetch", () => !/\.(insert|update|upsert|delete|rpc)\(|fetch\(/.test(modSrc));
await check("module: no node:* import", () => !/from\s+["']node:/.test(modSrc));
await check("module: no bell/decision tables", () => !/brain_bells|brain_decisions|insertDecision/.test(modSrc));

// source scan: pulse wiring
await check("pulse imports runner", () => pulse.includes('import { isCashflowMode, runCashflowMode, type CashflowMode } from "../_shared/brainCashflowMode.ts";'));
await check("pulse Mode union has CashflowMode", () => /type Mode = [^;]*\| CashflowMode;/.test(pulse));
await check("pulse parser maps cashflow", () => pulse.includes(": isCashflowMode(body?.mode)\n      ? body.mode"));
const iDisp = pulse.indexOf("if (isCashflowMode(mode))");
const iSens = pulse.indexOf("await runAllSensors(");
const iAuth = pulse.indexOf('error: "unauthorized"');
await check("pulse dispatch after auth, before runAllSensors", () => iDisp > 0 && iAuth > 0 && iAuth < iDisp && (iSens < 0 || iDisp < iSens));
await check("pulse dispatch block writes nothing", () => { const blk = pulse.slice(iDisp, pulse.indexOf("\n  }\n", iDisp)); return !/insert|update\(|upsert|transitionDecision|bell/i.test(blk); });
await check("other plan modes intact (32/44/35/36/34)", () => ["isCtaMode(mode)", "review_quality", "isMileageMode", "isParcelMode", "isTrialMode", "isSiteActMode"].every((k) => pulse.includes(k)));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
