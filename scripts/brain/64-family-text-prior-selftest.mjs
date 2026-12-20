#!/usr/bin/env node
// KK Brain plan 64 family listing learning -- phase 5 selftest (text optimizer prior).
// Module: supabase/functions/_shared/familyListingLearningText.ts, wired into listingTextOptimize.ts (plan 49).
// Run: node scripts/brain/64-family-text-prior-selftest.mjs
// Pure + in-memory fake service. No network, no eBay, no model, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const SRC = readFileSync(join(SH, "familyListingLearningText.ts"), "utf8");
const OPT = readFileSync(join(SH, "listingTextOptimize.ts"), "utf8").replace(/\r\n/g, "\n");
const T = await import(pathToFileURL(join(SH, "familyListingLearningText.ts")).href);
const C = await import(pathToFileURL(join(SH, "familyListingLearningCore.ts")).href);
const W = await import(pathToFileURL(join(SH, "familyListingLearningClose.ts")).href);

let failed = 0, passed = 0;
const results = [];
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; results.push("ok   " + name); }
  catch (e) { failed++; results.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };
const TODAY = "2026-12-20";

// A real family from the locked map with at least 3 write-eligible members.
const FAM = Object.keys(C.DEFAULT_FAMILY_MAP).find((f) => C.DEFAULT_FAMILY_MAP[f].filter((s) => !C.isFrozenTeacher(s) && !C.isDnlSku(s)).length >= 3);
const MEM = C.DEFAULT_FAMILY_MAP[FAM].filter((s) => !C.isFrozenTeacher(s) && !C.isDnlSku(s));
const TEACHER = MEM[0], SIB = MEM[1], SIB2 = MEM[2];
const FROZEN = C.FAMILY_FROZEN_SKUS[0];

const pattern = (over = {}) => ({
  id: "pat-1", family_key: FAM, lever: "title", pattern_key: "title:front_load_color", strength: "target_keep", status: "active", teacher_sku: TEACHER,
  pattern: { change_kind: "front_load_color", slots: ["color", "product", "season:Winter"], seasonal: [{ token: "Winter", ends: "2027-02-28" }], teacher_change_text: "title: Navy Cuffed Knit Beanie Winter" },
  ...over,
});
const target = (over = {}) => ({ sku: SIB, stock: 3, ebay_do_not_list: false, backorder: false, is_variation_group: false, ...over });
const LIVE = "Knit Cuffed Beanie Hat Burgundy Warm Soft";
const FACTS = { color: "Burgundy", product: "Cuffed Knit Beanie" };
const SIBT = ["Navy Cuffed Knit Beanie Winter", "Grey Ribbed Knit Beanie Hat"];
const plan = (over = {}) => T.planFamilyText({
  target: target(over.target), lever: "ebay_title", patterns: [pattern()], refusals: [], probes: [], cap_remaining: 1,
  live_title: LIVE, facts: FACTS, sibling_titles: SIBT, today: TODAY, ...over, ...(over.target ? { target: target(over.target) } : {}),
});

await check("fixture: real family with 3+ eligible members", () => !!FAM && MEM.length >= 3);
await check("purity: only ./ imports; no Deno, node:, URL imports, fetch", () =>
  !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC) && !/from "(?!\.\/)[^"]*"/.test(SRC));

// ---- sibling keep -> applied adapted change with a family-watch row ----
await check("sibling of a target_keep teacher gets apply_watch", () => { const p = plan(); eq(p.mode, "apply_watch"); eq(p.pattern_id, "pat-1"); eq(p.teacher_sku, TEACHER); });
await check("adapted title built from this SKU's own facts (not a copy)", () => {
  const p = plan();
  if (!p.adapted_title) throw new Error("no adapted title: " + p.adapt_reason);
  if (!/Burgundy/.test(p.adapted_title)) throw new Error("lost own color: " + p.adapted_title);
  if (C.isCloneTitle(p.adapted_title, [...SIBT, "Navy Cuffed Knit Beanie Winter"])) throw new Error("clone");
});
await check("family-watch flags: harm-only, rules_version 2, pattern key", () => {
  const f = T.familyPolicyFlags(plan());
  eq([f.family_watch, f.family_harm_only, f.rules_version, f.family_pattern_key, f.family_key], [true, true, 2, "title:front_load_color", FAM]);
});
await check("close writer sees the watch row as family_watch (phase 4 contract)", () =>
  W.isFamilyWatch({ id: "e", sku: SIB, lever: "title", outcome: null, policy_flags: T.familyPolicyFlags(plan()) }) === true &&
  W.patternKeyFor({ id: "e", sku: SIB, lever: "title", outcome: null, policy_flags: T.familyPolicyFlags(plan()) }) === "title:front_load_color");
await check("transfer row: target_keep, active, receiver is the sibling", () => {
  const r = T.familyTransferRow(plan(), { receiver_sku: SIB, experiment_id: "exp-9", before_text: LIVE, after_text: "Burgundy Cuffed Knit Beanie Winter", is_test: false });
  eq([r.prior_strength, r.status, r.receiver_sku, r.teacher_sku, r.experiment_id, r.lever], ["target_keep", "active", SIB, TEACHER, "exp-9", "title"]);
});
await check("description lever: apply_watch with hint, model drafts (no adapted title)", () => {
  const p = T.planFamilyText({ target: target(), lever: "ebay_description", patterns: [pattern({ lever: "description", pattern_key: "description:bullets" })], refusals: [], probes: [], cap_remaining: 1, live_title: LIVE, sibling_titles: SIBT, today: TODAY });
  eq([p.mode, p.adapted_title, p.hint.kind, p.hint.lever], ["apply_watch", null, "proven_pattern", "description"]);
});

// ---- weak prior shapes a normal experiment draft ----
await check("weak observational prior -> weak_prior hint, no family_watch", () => {
  const p = plan({ patterns: [pattern({ strength: "observational" })] });
  eq([p.mode, p.hint.kind], ["weak_prior", "weak_prior"]);
  const f = T.familyPolicyFlags(p);
  eq([f.family_watch, f.family_prior], [undefined, "weak"]);
});
await check("proven pattern wins over a weak prior", () => eq(plan({ patterns: [pattern({ id: "w", strength: "observational" }), pattern()] }).mode, "apply_watch"));

// ---- family revert refuses; neutral / inconclusive ignored ----
await check("family refusal with the same key refuses the pattern", () => eq([plan({ refusals: [{ family_key: FAM, lever: "title", pattern_key: "title:front_load_color", active: true }] }).mode, plan({ refusals: [{ family_key: FAM, lever: "title", pattern_key: "title:front_load_color", active: true }] }).reason], ["none", "family_refusal"]));
await check("lifted refusal no longer blocks", () => eq(plan({ refusals: [{ family_key: FAM, lever: "title", pattern_key: "title:front_load_color", active: false }] }).mode, "apply_watch"));
await check("demoted pattern (sibling harm) is never applied", () => eq(plan({ patterns: [pattern({ status: "demoted" })] }).reason, "pattern_demoted"));
await check("real revert close writes a refusal row (phase 4) that phase 5 honors", () => {
  const op = W.planFamilyClose({ id: "11111111-1111-1111-1111-111111111111", sku: TEACHER, lever: "title", outcome: "revert", closed_reason: "revert", policy_flags: { family_pattern_key: "title:front_load_color" } }, "2026-12-20T12:00:00Z");
  if (op.op !== "refusal") throw new Error("op " + op.op);
  eq(plan({ refusals: [op.row] }).mode, "none");
});
for (const oc of ["neutral_keep", "inconclusive", "not_enough_traffic", "neutral_revert"]) {
  await check(oc + " close teaches nothing -> sibling sees no pattern", () => {
    const op = W.planFamilyClose({ id: "22222222-2222-2222-2222-222222222222", sku: TEACHER, lever: "title", outcome: oc, closed_reason: oc }, "2026-12-20T12:00:00Z");
    eq(op.op, "none");
    eq(plan({ patterns: [] }).mode, "none");
  });
}
await check("teacher does not receive its own pattern", () => eq(plan({ target: { sku: TEACHER } }).mode, "none"));
await check("other family's pattern ignored", () => eq(plan({ patterns: [pattern({ family_key: "zz_other" })] }).reason, "no_pattern"));

// ---- protected / frozen / holds ----
await check("frozen coin skipped for writes (hold, locked)", () => {
  const p = T.planFamilyText({ target: target({ sku: FROZEN }), lever: "ebay_title", patterns: [pattern({ family_key: C.familyOf(FROZEN) })], refusals: [], probes: [], cap_remaining: 1, live_title: LIVE, facts: FACTS, sibling_titles: [], today: TODAY });
  eq([p.mode, p.reason, p.locked], ["hold", "protected_frozen_coin", true]);
});
await check("DNL / backorder / IP risk / 0 stock held", () => {
  eq(plan({ target: { ebay_do_not_list: true } }).reason, "protected_do_not_list");
  eq(plan({ target: { backorder: true } }).reason, "protected_backorder");
  eq(plan({ target: { ip_risk: true } }).reason, "protected_ip_risk");
  eq(plan({ target: { stock: 0 } }).reason, "protected_zero_stock");
});
await check("variation group listing is eligible (one listing)", () => eq(plan({ target: { is_variation_group: true } }).mode, "apply_watch"));
await check("family probe freeze: sibling with open experiment on the lever", () => eq(plan({ probes: [{ sku: SIB2, lever: "title", family: FAM }] }).reason, "family_probe_freeze"));
await check("cause-first and near-duplicate hold are locked", () => {
  const a = plan({ target: { cause_hold: "category" } }), b = plan({ near_duplicate_hold: true });
  eq([a.mode, a.locked, b.reason, b.locked], ["hold", true, "near_duplicate_hold", true]);
});
await check("excluded / teach-only member never written", () => eq(plan({ member_excluded: true }).reason, "family_member_excluded"));
await check("shared nightly cap exhausted -> hold", () => eq(plan({ cap_remaining: 0 }).reason, "nightly_cap"));

// ---- clone refusal + seasonal ----
await check("clone of a sibling live title refused", () => eq(T.familyCloneRefusal({ lever: "ebay_title", text: "grey ribbed knit beanie hat", sibling_titles: SIBT }), "clone_of_sibling_title"));
await check("copy of the teacher text refused", () => eq(T.familyCloneRefusal({ lever: "ebay_title", text: "Navy Cuffed Knit Beanie Winter", sibling_titles: [], teacher_example: "Navy Cuffed Knit Beanie Winter" }), "clone_of_sibling_title"));
await check("own distinct title passes clone check", () => eq(T.familyCloneRefusal({ lever: "ebay_title", text: "Burgundy Cuffed Knit Beanie Winter", sibling_titles: SIBT, teacher_example: "Navy Cuffed Knit Beanie Winter" }), null));
await check("adaptation that would clone a sibling yields no adapted title", () => {
  const p = plan({ facts: { color: "Grey", product: "Ribbed Knit Beanie Hat" }, live_title: "Grey Ribbed Knit Beanie Hat Soft", sibling_titles: ["Grey Ribbed Knit Beanie Hat"] });
  eq([p.mode, p.adapted_title], ["apply_watch", null]);
});
await check("expired seasonal keyword dropped from hint and adapted title", () => {
  const p = plan({ today: "2027-03-05" });
  eq(p.hint.seasonal_keywords, []);
  if (p.adapted_title && /winter/i.test(p.adapted_title)) throw new Error("kept expired: " + p.adapted_title);
  eq(T.dropExpiredSeasonal("Burgundy Winter Beanie, Warm", [{ token: "Winter", ends: "2027-02-28" }], "2027-03-05"), "Burgundy Beanie, Warm");
  eq(T.dropExpiredSeasonal("Burgundy Winter Beanie", [{ token: "Winter", ends: "2027-02-28" }], TODAY), "Burgundy Winter Beanie");
});

// ---- loader (fake service) ----
function fakeService(tables) {
  return {
    from(t) {
      const res = tables[t] ?? { data: [], error: null };
      const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
        maybeSingle: () => Promise.resolve(Array.isArray(res.data) ? { data: res.data[0] ?? null, error: res.error } : res),
        then: (ok, bad) => Promise.resolve(res).then(ok, bad) };
      return q;
    },
  };
}
const missing = { data: null, error: { message: "relation \"public.brain_family_patterns\" does not exist" } };
await check("loader: tables not applied -> null (plan 49 unchanged)", async () => eq(await T.loadFamilyTextContext(fakeService({ brain_family_patterns: missing }), { sku: SIB, lever: "ebay_title", target: target() }), null));
await check("loader: other read error -> fails closed with error", async () => {
  const r = await T.loadFamilyTextContext(fakeService({ brain_family_refusals: { data: null, error: { message: "permission denied" } } }), { sku: SIB, lever: "ebay_title", target: target() });
  if (!r || !r.error) throw new Error("expected error");
});
await check("loader: reads patterns, probes (not family-watch rows), sibling titles", async () => {
  const r = await T.loadFamilyTextContext(fakeService({
    brain_family_patterns: { data: [pattern()], error: null },
    brain_family_members: { data: [{ sku: SIB, role: "eligible", near_duplicate_of: null }], error: null },
    brain_experiments: { data: [{ sku: SIB2, lever: "title", status: "active", policy_flags: { family_watch: true } }], error: null },
    brain_listing_text_trials: { data: [{ sku: SIB2, field: "ebay_title", status: "live", before_text: "Old Grey Hat", after_text: "Grey Ribbed Knit Beanie Hat" }], error: null },
  }), { sku: SIB, lever: "ebay_title", target: target() });
  eq([r.patterns.length, r.probes.length, r.sibling_titles.length, r.near_duplicate_hold, r.member_excluded], [1, 0, 2, false, false]);
});
await check("loader: sibling normal experiment is a probe -> freeze", async () => {
  const r = await T.loadFamilyTextContext(fakeService({ brain_experiments: { data: [{ sku: SIB2, lever: "title", status: "active", policy_flags: {} }], error: null } }), { sku: SIB, lever: "ebay_title", target: target() });
  eq(r.probes.length, 1);
  eq(plan({ probes: r.probes }).reason, "family_probe_freeze");
});
await check("loader: no family -> null", async () => eq(await T.loadFamilyTextContext(fakeService({}), { sku: "KK-NOPE-9999", lever: "ebay_title", target: target({ sku: "KK-NOPE-9999" }) }), null));

// ---- plan 49 wiring (source) ----
await check("wiring: plan 49 imports the family text module", () => /from "\.\/familyListingLearningText\.ts";/.test(OPT));
await check("wiring: family hold refuses before draft/write", () => OPT.indexOf('refusal("family_hold"') > 0 && OPT.indexOf('refusal("family_hold"') < OPT.indexOf("draftOneField(deps, brief"));
await check("wiring: brief carries family_prior; draft rules forbid copying it", () => /brief\.family_prior = fam\.hint/.test(OPT) && /Never copy family_prior\.teacher_example/.test(OPT));
await check("wiring: adapted title used as the change for a proven title pattern", () => /model = "family_pattern"/.test(OPT));
await check("wiring: clone refusal runs before the write", () => OPT.indexOf('refusal("family_clone"') > 0 && OPT.indexOf('refusal("family_clone"') < OPT.indexOf("writeListingField(deps, { sku, lever, afterText, quantity: live.quantity"));
await check("wiring: start gate skipped only for apply_watch (amendment)", () => /if \(fam\.mode !== "apply_watch"\) \{\n\s+const sg = await startGateForWrite/.test(OPT));
await check("wiring: decision + experiment policy_flags carry family flags", () => (OPT.match(/\.\.\.familyPolicyFlags\(fam\)/g) ?? []).length === 2);
await check("wiring: transfer row logged after the family-watch experiment", () => /brain_family_transfers"\)\.insert\(familyTransferRow\(fam/.test(OPT));
await check("wiring: missing tables / read errors handled (null = unchanged, error = refuse)", () => /refusal\("family_unreadable"/.test(OPT));
await check("wiring: no price / ads / offer lever added", () => !/familyListingLearningText[\s\S]*(ebay_price|best_offer|promoted)/.test(SRC));

for (const r of results) console.log(r);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
