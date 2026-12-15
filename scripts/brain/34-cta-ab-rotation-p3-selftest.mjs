#!/usr/bin/env node
// KK Brain plan 34 phase 3 -- CTA proposal module + cta_propose / cta_close wiring self-test.
// Run: node scripts/brain/34-cta-ab-rotation-p3-selftest.mjs
// Pure: imports _shared/brainCtaProposal.ts (Node 24 strips types) with a fake Supabase client. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD = join(ROOT, "supabase", "functions", "_shared", "brainCtaProposal.ts");
const PULSE = join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts");
const m = await import(pathToFileURL(MOD).href);
const modSrc = readFileSync(MOD, "utf8");
const pulse = readFileSync(PULSE, "utf8").replace(/\r\n/g, "\n");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

function fakeSb(openRows = []) {
  const log = [];
  const sb = {
    log,
    from(table) {
      const q = { table, op: "select", payload: null, filters: [] };
      const api = {
        select() { return api; },
        in(c, v) { q.filters.push(["in", c, v]); return api; },
        eq(c, v) { q.filters.push(["eq", c, v]); return api; },
        limit() { return api; },
        insert(row) { q.op = "insert"; q.payload = row; log.push(q); return api; },
        update(patch) { q.op = "update"; q.payload = patch; log.push(q); return api; },
        maybeSingle() { return Promise.resolve({ data: { id: "t1", test_key: q.payload?.test_key, status: "proposed" }, error: null }); },
        then(res, rej) {
          if (q.op === "select") return Promise.resolve({ data: openRows, error: null }).then(res, rej);
          return Promise.resolve({ data: [{ id: "t1" }], error: null }).then(res, rej);
        },
      };
      return api;
    },
  };
  return sb;
}
function deps() {
  const calls = { ins: [], tr: [] };
  return { calls, insertDecision: async (_sb, row) => { calls.ins.push(row); return { id: "d1", created: true }; }, transitionDecision: async (_sb, id, to, note) => { calls.tr.push([id, to, note]); return {}; } };
}
const ADMIN = { isCron: false, adminUserId: "00000000-0000-4000-8000-000000000001" };
const NOW = new Date("2026-12-15T12:00:00Z");

// --- pure module ---
await check("no URL / node: imports in module", () => !/^\s*import\s/m.test(modSrc) && !/node:/.test(modSrc.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")));
await check("levers are offer/insert_copy/qr_placement", () => JSON.stringify(m.CTA_LEVERS) === JSON.stringify(["offer", "insert_copy", "qr_placement"]));
await check("decision lever cta_offer", () => m.CTA_DECISION_LEVER === "cta_offer");
await check("auth: cron refused", () => m.ctaAuthRefusal(true, "u") === "cta_requires_admin_jwt");
await check("auth: no user refused", () => m.ctaAuthRefusal(false, null) === "cta_requires_admin_jwt");
await check("auth: admin ok", () => m.ctaAuthRefusal(false, "u") === null);
await check("valid proposal defaults 28d direct15", () => { const v = m.validateCtaProposal({ mode: "cta_propose", lever: "insert_copy", challenger_label: "Thanks card v2" }, 0); return v.ok && v.value.window_days === 28 && v.value.coupon_code === "direct15"; });
await check("refuse second open test", () => m.validateCtaProposal({ lever: "offer" }, 1).error === "open_test_exists");
await check("refuse bad lever", () => m.validateCtaProposal({ lever: "price" }, 0).error === "lever_invalid");
await check("refuse labelPrint.js", () => m.validateCtaProposal({ lever: "offer", notes: "edit labelPrint.js QR" }, 0).error === "live_surface_refused");
await check("refuse promotions", () => m.validateCtaProposal({ lever: "offer", challenger_label: "update promotions value 20" }, 0).error === "live_surface_refused");
await check("refuse packing-label.png", () => m.validateCtaProposal({ lever: "insert_copy", notes: "swap imgs/packing-label.png" }, 0).error === "live_surface_refused");
await check("refuse new live coupon", () => m.validateCtaProposal({ lever: "offer", coupon_code: "direct20" }, 0).error === "new_live_coupon_refused");
await check("direct15 case-insensitive ok", () => m.validateCtaProposal({ lever: "offer", coupon_code: "DIRECT15" }, 0).ok);
await check("refuse unknown field (promotion_id)", () => m.validateCtaProposal({ lever: "offer", promotion_id: 3 }, 0).error === "unknown_field:promotion_id");
await check("refuse window out of range", () => m.validateCtaProposal({ lever: "offer", window_days: 3 }, 0).error === "window_days_invalid");
await check("decision row proposed + propose_only", () => { const v = m.validateCtaProposal({ lever: "offer", is_test: true }, 0); const d = m.buildCtaDecision(v.value, "k"); return d.status === "proposed" && d.lever === "cta_offer" && d.usage_class === "light" && d.is_test === true && d.policy_flags.propose_only === true; });
await check("test row proposed, control direct15", () => { const v = m.validateCtaProposal({ lever: "qr_placement" }, 0); const r = m.buildCtaTestRow(v.value, "k", "d"); return r.status === "proposed" && r.coupon_code === "direct15" && r.control_label === "direct15" && r.decision_id === "d"; });
await check("close proposed -> cancelled + dismissed", () => { const p = m.planCtaClose({}, { id: "t", status: "proposed", decision_id: "d", test_key: "k" }, NOW.toISOString()); return p.ok && p.value.test_patch.status === "cancelled" && p.value.decision_moves[0].to === "dismissed"; });
await check("close active needs outcome", () => m.planCtaClose({}, { id: "t", status: "active", decision_id: "d", test_key: "k" }, "x").error === "outcome_invalid");
await check("close active inconclusive -> approved, inconclusive", () => { const p = m.planCtaClose({ outcome: "inconclusive" }, { id: "t", status: "active", decision_id: "d", test_key: "k" }, "x"); return p.ok && p.value.test_patch.outcome === "inconclusive" && p.value.decision_moves.map((x) => x.to).join() === "approved,inconclusive"; });
await check("close none open", () => m.planCtaClose({}, null, "x").error === "no_open_test");

// --- runner with fake client ---
await check("run: cron 403, zero writes", async () => { const sb = fakeSb(); const d = deps(); const r = await m.runCtaMode(sb, "cta_propose", { isCron: true, adminUserId: null, body: { lever: "offer" } }, d); return r.http === 403 && sb.log.length === 0 && d.calls.ins.length === 0; });
await check("run: dry_run writes zero", async () => { const sb = fakeSb(); const d = deps(); const r = await m.runCtaMode(sb, "cta_propose", { ...ADMIN, body: { lever: "offer", dry_run: true }, now: NOW, suffix: "abc123" }, d); return r.http === 200 && r.body.written === 0 && sb.log.length === 0 && d.calls.ins.length === 0 && r.body.test_key === "cta-offer-2026-12-15-abc123"; });
await check("run: propose writes decision then test row only", async () => { const sb = fakeSb(); const d = deps(); const r = await m.runCtaMode(sb, "cta_propose", { ...ADMIN, body: { lever: "offer", is_test: true }, now: NOW, suffix: "abc" }, d); return r.http === 200 && r.body.written === 2 && d.calls.ins.length === 1 && sb.log.length === 1 && sb.log[0].table === "brain_cta_tests" && sb.log[0].op === "insert" && sb.log[0].payload.decision_id === "d1"; });
await check("run: second open refused 409", async () => { const sb = fakeSb([{ id: "t0", status: "proposed", decision_id: null, test_key: "k0" }]); const d = deps(); const r = await m.runCtaMode(sb, "cta_propose", { ...ADMIN, body: { lever: "insert_copy" } }, d); return r.http === 409 && sb.log.length === 0; });
await check("run: close proposed", async () => { const sb = fakeSb([{ id: "t0", status: "proposed", decision_id: "d0", test_key: "k0" }]); const d = deps(); const r = await m.runCtaMode(sb, "cta_close", { ...ADMIN, body: {} , now: NOW }, d); return r.http === 200 && r.body.status === "cancelled" && d.calls.tr[0][1] === "dismissed" && sb.log.every((q) => q.table === "brain_cta_tests"); });
await check("run: never touches promotions", async () => { const sb = fakeSb(); await m.runCtaMode(sb, "cta_propose", { ...ADMIN, body: { lever: "offer" } }, deps()); return sb.log.every((q) => q.table !== "promotions"); });
await check("module never names a write to promotions", () => !/from\(\s*["']promotions/.test(modSrc));

// --- pulse wiring ---
await check("pulse imports module", () => pulse.includes('from "../_shared/brainCtaProposal.ts"'));
await check("pulse Mode includes CtaMode", () => /\| TrialMode \| CtaMode;/.test(pulse));
await check("pulse parses cta modes", () => pulse.includes(": isCtaMode(body?.mode)\n      ? body.mode"));
const iCta = pulse.indexOf("if (isCtaMode(mode))");
const iSensors = pulse.search(/await runAllSensors\(/);
await check("cta branch before runAllSensors", () => iCta > 0 && iSensors > iCta);
await check("cta branch passes isCron + adminUserId", () => pulse.includes("runCtaMode(service, mode, { isCron, adminUserId, body: reqBody }, { insertDecision, transitionDecision })"));
await check("plan 32/44/35/36 modes intact", () => ["review_quality", "isMileageMode(mode)", "price_offer_optimize", "seller_offer_tick", "analytics_compare"].every((k) => pulse.includes(k)));
await check("pulse never imports labelPrint / print files", () => !/import[^;]*(labelPrint|packing-label)/.test(pulse));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
