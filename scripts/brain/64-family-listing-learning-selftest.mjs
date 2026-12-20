#!/usr/bin/env node
// KK Brain plan 64 family listing learning -- phase 3 selftest.
// Pure rules in supabase/functions/_shared/familyListingLearningCore.ts.
// Run: node scripts/brain/64-family-listing-learning-selftest.mjs
// No network, no eBay, no model, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "familyListingLearningCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8");
const F = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
const results = [];
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; results.push("ok   " + name); }
  catch (e) { failed++; results.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg ? msg + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

// ---- purity ----
check("no imports, no node:, no Deno, no fetch", () => {
  if (/^\s*import\s/m.test(SRC)) throw new Error("has import");
  const code = SRC.replace(/\/\/.*$/gm, "");
  if (/node:|Deno\.|fetch\(|createClient|https?:\/\//.test(code)) throw new Error("impure token");
});

// ---- membership ----
check("family membership tight types", () => {
  eq(F.familyOf("KK-0017"), "beanie");
  eq(F.familyOf("kk_0064"), "charm_keychain");
  eq(F.familyOf("KK-0017B"), "beanie_pack");
  eq(F.familyOf("KK-0001"), "earflap_beanie");
  eq(F.familyOf("KK-9999"), null);
  eq(F.sameFamily("KK-0017", "KK-0017B"), false, "pack is own family");
  eq(F.sameFamily("KK-0016", "KK-0022"), true);
  eq(F.siblingsOf("KK-0016").includes("KK-0016"), false);
  eq(F.siblingsOf("KK-0016").length, 5);
});

// ---- teaching signal ----
const exp = (o) => ({ sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep", ...o });
check("keep: target_keep writes a family pattern", () => {
  const s = F.teachingSignal(exp({}));
  eq(s.kind, "pattern"); eq(s.family, "beanie"); eq(s.lever, "title");
});
check("revert: harm revert writes a family refusal", () => {
  eq(F.teachingSignal(exp({ outcome: "revert", closed_reason: "window_harm" })).kind, "refusal");
});
check("revert on family-watch row demotes the pattern", () => {
  const s = F.teachingSignal(exp({ outcome: "revert", closed_reason: "early_harm", family_watch: true, pattern_id: "p1" }));
  eq(s.kind, "demote"); eq(s.pattern_id, "p1");
});
check("inconclusive / neutral / not_enough_traffic never teach", () => {
  eq(F.teachingSignal(exp({ outcome: "inconclusive", closed_reason: null })).kind, "none");
  eq(F.teachingSignal(exp({ outcome: "inconclusive", closed_reason: "not_enough_traffic" })).kind, "none");
  eq(F.teachingSignal(exp({ closed_reason: "neutral_keep" })).kind, "none");
  eq(F.teachingSignal(exp({ outcome: "revert", closed_reason: "neutral_revert" })).kind, "none");
  eq(F.teachingSignal(exp({ outcome: "keep", closed_reason: null })).kind, "none", "plain keep without target");
});
check("cancelled / is_test / out-of-scope lever never teach", () => {
  eq(F.teachingSignal(exp({ is_test: true })).kind, "none");
  eq(F.teachingSignal(exp({ status: "cancelled" })).kind, "none");
  eq(F.teachingSignal(exp({ lever: "price" })).kind, "none");
  eq(F.teachingSignal(exp({ lever: "ads" })).kind, "none");
});
check("frozen coin cannot teach a keep; DNL never teaches", () => {
  const s = F.teachingSignal(exp({ sku: "KK-0069" }));
  eq(s.kind, "none"); eq(s.reason, "frozen_cannot_teach_keep");
  eq(F.teachingSignal(exp({ sku: "KK-0025" })).kind, "none");
});

// ---- observational priors ----
const L = (sku, imp, ctr, extra) => ({ sku, impressions_30d: imp, ctr_30d: ctr, stock: 3, ...extra });
check("observational prior needs 200 imp and CTR >= 200+ family median", () => {
  const fam = [L("KK-0016", 500, 0.02), L("KK-0017", 300, 0.01), L("KK-0022", 100, 0.09)];
  const p = F.observationalPrior(fam[0], fam);
  if (!p || p.weak !== true) throw new Error("expected weak prior");
  eq(F.observationalPrior(fam[1], fam), null, "below median");
  eq(F.observationalPrior(fam[2], fam), null, "under 200");
});
check("observational prior refused with < 2 big listings; frozen may teach weak", () => {
  eq(F.observationalPrior(L("KK-0016", 500, 0.05), [L("KK-0016", 500, 0.05), L("KK-0017", 50, 0.01)]), null);
  const coins = [L("KK-0067", 400, 0.03), L("KK-0069", 250, 0.02)];
  if (!F.observationalPrior(coins[0], coins)) throw new Error("frozen should give weak prior");
});

// ---- probe pick + freeze ----
check("probe pick: highest-impression eligible listing, none if probe open", () => {
  const ls = [L("KK-0016", 100, 0.01), L("KK-0017", 900, 0.01, { stock: 0 }), L("KK-0022", 400, 0.01), L("KK-0035", 800, 0.01, { cause_hold: "category" })];
  eq(F.pickProbe("beanie", "title", ls, []), "KK-0022");
  eq(F.pickProbe("beanie", "title", ls, [{ sku: "KK-0016", lever: "title" }]), null);
  eq(F.pickProbe("beanie", "photos", ls, [{ sku: "KK-0016", lever: "title" }]), "KK-0022", "other lever free");
  eq(F.pickProbe("beanie", "price", ls, []), null);
});
check("sibling freeze on probing lever only", () => {
  const probes = [{ sku: "KK-0016", lever: "title" }];
  eq(F.probeFrozen("KK-0022", "title", probes), true);
  eq(F.probeFrozen("KK-0016", "title", probes), false, "prober itself");
  eq(F.probeFrozen("KK-0022", "description", probes), false);
  eq(F.probeFrozen("KK-0016B", "title", probes), false, "pack family");
});
check("in-season families rank first", () => {
  eq(F.rankFamilies(["bag", "charm_keychain", "beanie"], ["beanie"]).join(","), "beanie,bag,charm_keychain");
});

// ---- transfer decision ----
const pat = { id: "p1", family: "beanie", lever: "title", source_sku: "KK-0016", status: "active", key: "design-first" };
check("keep transfers as apply under family watch (v2), not a keep test", () => {
  const d = F.transferDecision({ target: L("KK-0022", 40, 0), pattern: pat, cap_remaining: 2 });
  eq(d.action, "apply_watch"); eq(d.rules_version, 2); eq(d.family_watch, true); eq(d.pattern_id, "p1");
});
check("revert refusal blocks the pattern on siblings", () => {
  const d = F.transferDecision({ target: L("KK-0022", 400, 0), pattern: pat, refusals: [{ family: "beanie", lever: "title", key: "design-first" }], cap_remaining: 2 });
  eq(d.reason, "family_refusal");
  const other = F.transferDecision({ target: L("KK-0022", 400, 0), pattern: pat, refusals: [{ family: "beanie", lever: "description" }], cap_remaining: 2 });
  eq(other.action, "apply_watch", "other lever refusal does not block");
});
check("demoted and weak patterns do not transfer", () => {
  eq(F.transferDecision({ target: L("KK-0022", 400, 0), pattern: { ...pat, status: "demoted" }, cap_remaining: 2 }).reason, "pattern_demoted");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0), pattern: { ...pat, status: "weak" }, cap_remaining: 2 }).reason, "weak_prior_draft_only");
});
check("protected-SKU refuse: frozen, DNL, backorder, IP-risk, 0 stock", () => {
  const coin = { ...pat, family: "coin", source_sku: "KK-0067" };
  eq(F.transferDecision({ target: L("KK-0069", 400, 0), pattern: coin, cap_remaining: 2 }).reason, "protected_frozen_coin");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0, { ebay_do_not_list: true }), pattern: pat, cap_remaining: 2 }).reason, "protected_do_not_list");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0, { backorder: true }), pattern: pat, cap_remaining: 2 }).reason, "protected_backorder");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0, { ip_risk: true }), pattern: pat, cap_remaining: 2 }).reason, "protected_ip_risk");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0, { stock: 0 }), pattern: pat, cap_remaining: 2 }).reason, "protected_zero_stock");
});
check("cause-first and near-duplicate holds block as locked", () => {
  const c = F.transferDecision({ target: L("KK-0022", 400, 0, { cause_hold: "aspects" }), pattern: pat, cap_remaining: 2 });
  eq(c.reason, "cause_first_aspects"); eq(c.locked, true);
  eq(F.nearDuplicateHold("KK-1012", { "KK-1012": 10, "KK-0017": 300 }), true);
  eq(F.nearDuplicateHold("KK-0017", { "KK-1012": 10, "KK-0017": 300 }), false);
  eq(F.nearDuplicateHold("KK-0017", { "KK-1012": 10, "KK-0017": 300 }, { "KK-1012": true }), true, "owner canonical wins");
  const n = F.transferDecision({ target: L("KK-1012", 10, 0), pattern: pat, cap_remaining: 2, near_duplicate_hold: true });
  eq(n.reason, "near_duplicate_hold"); eq(n.locked, true);
});
check("freeze, other family, teacher, open experiment skip", () => {
  eq(F.transferDecision({ target: L("KK-0022", 400, 0), pattern: pat, probes: [{ sku: "KK-0035", lever: "title" }], cap_remaining: 2 }).reason, "family_probe_freeze");
  eq(F.transferDecision({ target: L("KK-0016B", 400, 0), pattern: pat, cap_remaining: 2 }).reason, "other_family");
  eq(F.transferDecision({ target: L("KK-0016", 400, 0), pattern: pat, cap_remaining: 2 }).reason, "is_teacher");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0, { open_lever_experiments: ["title"] }), pattern: pat, cap_remaining: 2 }).reason, "open_experiment_on_lever");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0), pattern: { ...pat, lever: "price" }, cap_remaining: 2 }).reason, "lever_out_of_scope");
});
check("transfer cap shared across a batch", () => {
  const out = F.planTransfers({ pattern: pat, targets: ["KK-0017", "KK-0022", "KK-0035", "KK-1013"].map((s) => L(s, 100, 0)), cap_remaining: 2 });
  eq(out.filter((d) => d.action === "apply_watch").length, 2);
  eq(out[2].reason, "nightly_cap"); eq(out[3].reason, "nightly_cap");
  eq(F.transferDecision({ target: L("KK-0022", 400, 0), pattern: pat, cap_remaining: 0 }).reason, "nightly_cap");
});
check("variation group listing is eligible as one listing", () => {
  eq(F.transferDecision({ target: L("KK-0022", 400, 0, { is_variation_group: true }), pattern: pat, cap_remaining: 1 }).action, "apply_watch");
});
check("thin family: single or all-protected family has no transfer targets", () => {
  eq(F.thinFamily("pin", [L("KK-0032", 300, 0.02)]), true);
  eq(F.thinFamily("coin", [L("KK-0067", 300, 0.02), L("KK-0069", 300, 0.02)]), true, "frozen coins");
  eq(F.thinFamily("beanie", [L("KK-0016", 1, 0), L("KK-0022", 1, 0)]), false);
  eq(F.pickProbe("coin", "title", [L("KK-0067", 300, 0.02), L("KK-0069", 300, 0.02)], []), null);
});

// ---- adaptation ----
const tp = { slots: ["design", "product", "season:Christmas", "color", "feature"], seasonal: [{ token: "Christmas", ends: "2026-12-26" }] };
const sib = ["Snowflake Knit Beanie Christmas Red Cuffed Winter Hat"];
const base = { pattern: tp, live_title: "Black beanie hat", distinguishing: ["Skull"], sibling_titles: sib, today: "2026-12-20" };
check("SKU-true adaptation uses own facts and keeps distinguishing token", () => {
  const r = F.adaptTitle({ ...base, facts: { design: "Skull", product: "Knit Beanie", color: "Black", feature: "Cuffed Winter Hat" } });
  if (!r.ok) throw new Error(r.reason);
  if (!/Skull/.test(r.title) || /Snowflake/.test(r.title)) throw new Error(r.title);
  if (r.title.length > 80) throw new Error("too long");
});
check("seasonal keyword expires after season, shape stays", () => {
  const r = F.adaptTitle({ ...base, today: "2027-01-05", facts: { design: "Skull", product: "Knit Beanie", color: "Black" } });
  if (!r.ok || /Christmas/.test(r.title)) throw new Error(JSON.stringify(r));
});
check("clone-title refused: sibling exact or near-exact title", () => {
  const r = F.adaptTitle({ ...base, distinguishing: ["Snowflake"], facts: { design: "Snowflake", product: "Knit Beanie", color: "Red", feature: "Cuffed Winter Hat" } });
  eq(r.ok, false); eq(r.reason, "clone_of_sibling");
  eq(F.isCloneTitle("snowflake knit beanie christmas red cuffed winter hat!", sib), true);
  eq(F.isCloneTitle("Skull Knit Beanie Black", sib), false);
});
check("distinguishing-token check and live title required", () => {
  eq(F.adaptTitle({ ...base, facts: { product: "Knit Beanie", color: "Black" } }).reason, "lost_distinguishing_token");
  eq(F.adaptTitle({ ...base, distinguishing: [], facts: { design: "Skull" } }).reason, "no_distinguishing_token");
  eq(F.adaptTitle({ ...base, live_title: "", facts: { design: "Skull" } }).reason, "no_live_title");
  eq(F.hasDistinguishingToken("Skull Knit Beanie", ["skull"]), true);
});

for (const r of results) console.log(r);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
