#!/usr/bin/env node
// KK Brain plan 32 phase 6 -- season proposal module self-test (no network, no DB, no Deno).
// Run: node scripts/brain/32-seasonal-engine-p6-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = join(ROOT, "supabase/functions/_shared/brainSeasonProposals.ts");
const SRC = readFileSync(FILE, "utf8");
const CODE = SRC.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
const M = await import(pathToFileURL(FILE).href);
let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log("ok  ", name); } catch (e) { fail++; console.log("FAIL", name, "--", e?.message ?? e); } }
const row = (slug, ws, we, extra = {}) => ({ slug, window_start: ws, window_end: we, lead_days: 35, themed_share_pct: 25, active: true, ...extra });
const XMAS = row("christmas", "2026-11-15", "2026-12-24", { event_on: "2026-12-25", name: "Christmas" });
const VAL = row("valentines", "2027-01-10", "2027-02-14", { event_on: "2027-02-14" });
const HALLO = row("halloween", "2026-10-01", "2026-10-31", { themed_share_pct: 80 });

check("pure: no Deno, no URL import, no node: import, no fetch", () => {
  assert.ok(!/\bDeno\b/.test(CODE), "Deno"); assert.ok(!/from\s+["']https?:/.test(SRC), "url import");
  assert.ok(!/from\s+["']node:/.test(SRC), "node import"); assert.ok(!/\bfetch\s*\(/.test(CODE), "fetch");
});
check("no act calls, promotions, experiments, or windowFor", () => {
  for (const bad of ["ebay-manage-listing", "ebay-manage-ads", "brain_experiments", "windowFor", "promotions", ".insert(", ".update(", ".rpc("])
    assert.ok(!CODE.includes(bad), bad);
});
check("no hardcoded experiment length", () => {
  assert.ok(!/experiment/i.test(CODE), "experiment mention in code");
  assert.ok(!/\b\d+\s*\*\s*86400000\b/.test(CODE), "day math");
});
check("plan 27 helper is called (brainPolicy.ts present)", () => {
  assert.ok(/from\s+["']\.\/brainPolicy\.ts["']/.test(SRC) && /evaluateRules\(/.test(CODE));
});
check("parcel in window: lever season, share clamped", () => {
  const r = M.buildSeasonParcel({ ...XMAS, themed_share_pct: 10 }, "2026-12-06");
  assert.ok(r.ok, r.reason); assert.equal(r.proposal.lever, "season"); assert.equal(r.proposal.decision.lever, "season");
  assert.equal(r.proposal.decision.status, "proposed"); assert.equal(r.proposal.decision.payload.themed_share_pct, 25);
  assert.equal(r.proposal.theme, "season_parcel"); assert.equal(r.proposal.apply, false);
});
check("parcel in lead", () => { const r = M.buildSeasonParcel(VAL, "2026-12-14"); assert.ok(r.ok); assert.equal(r.proposal.state, "in_lead"); });
check("parcel refused when closed", () => { assert.equal(M.buildSeasonParcel(VAL, "2027-06-01").ok, false); });
check("tilt targets plans 14 and 15; ad posture targets 16", () => {
  const t = M.buildSeasonTilt(XMAS, "2026-12-06", { titleText: "Cozy winter beanie gift" });
  assert.ok(t.ok, t.reason); assert.deepEqual(t.proposal.target_plans, [14, 15]); assert.equal(t.proposal.theme, "season_tilt");
  const a = M.buildSeasonAdPosture(XMAS, "2026-12-06"); assert.ok(a.ok, a.reason);
  assert.deepEqual(a.proposal.target_plans, [16]); assert.equal(a.proposal.kind, "ad_posture"); assert.equal(a.proposal.lever, "season");
});
check("tilt drops do-not-list and null-flag SKUs (fail closed)", () => {
  const t = M.buildSeasonTilt(XMAS, "2026-12-06", { skus: [{ code: "KK-0100", ebay_do_not_list: false }, { code: "KK-0025", ebay_do_not_list: true }, { code: "KK-0200", ebay_do_not_list: null }] });
  assert.ok(t.ok); assert.deepEqual(t.proposal.decision.payload.skus, ["KK-0100"]);
  const none = M.buildSeasonTilt(XMAS, "2026-12-06", { skus: [{ code: "KK-0025", ebay_do_not_list: true }] });
  assert.equal(none.ok, false);
});
check("refuse brand", () => { const r = M.buildSeasonTilt(XMAS, "2026-12-06", { titleText: "Disney Christmas beanie" }); assert.equal(r.ok, false); assert.match(r.reason, /^brand:/); });
check("refuse deny-list phrase", () => { assert.equal(M.checkSeasonText("Heads I Get Tails coin gift").ok, false); });
check("refuse medical", () => { const r = M.buildSeasonTilt(XMAS, "2026-12-06", { titleText: "Beanie that relieves headaches" }); assert.equal(r.ok, false); assert.match(r.reason, /^medical:/); });
check("refuse off-platform", () => {
  for (const s of ["email me at a@b.com", "visit www.example.com", "call 555-123-4567", "pay with venmo", "DM me for deals"])
    assert.equal(M.checkSeasonText(s).ok, false, s);
});
check("plan 27 rule rows block", () => {
  const rules = [{ id: "r1", channel: "ebay", kind: "wording", severity: "block", pattern: "\\mreplica\\M" }];
  assert.equal(M.checkSeasonText("replica gift", { policyRules: rules, channel: "ebay" }).ok, false);
  assert.equal(M.checkSeasonText("cozy gift", { policyRules: rules, channel: "ebay" }).ok, true);
});
check("stop only post-season: fire-sale (17) + stop-restock (13)", () => {
  const rs = M.buildSeasonStop(HALLO, "2026-11-05"); assert.equal(rs.length, 2); assert.ok(rs.every((r) => r.ok));
  assert.deepEqual(rs.map((r) => r.proposal.target_plans[0]).sort(), [13, 17]);
  assert.ok(rs.every((r) => r.proposal.theme === "season_stop" && r.proposal.lever === "season"));
  assert.equal(M.buildSeasonStop(HALLO, "2026-10-15")[0].ok, false);
});
check("aggregate: every payload lever season, unique dedupe keys", () => {
  const { proposals } = M.buildSeasonProposals([XMAS, VAL, HALLO], "2026-11-05");
  assert.ok(proposals.length >= 5);
  assert.ok(proposals.every((p) => p.lever === "season" && p.decision.lever === "season" && p.decision.status === "proposed"));
  assert.equal(new Set(proposals.map((p) => p.dedupe_key)).size, proposals.length);
  assert.ok(proposals.every((p) => !("experiment_days" in p) && !("experiment_days" in p.decision.payload)));
});
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
