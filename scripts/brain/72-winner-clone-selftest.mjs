// KK Brain plan 72 phase 3 selftest: winnerCloneCore (clone proposals + anti-patterns). Pure, no DB.
import { isCloneTeacher, planCloneProposals, planAntipatterns } from "../../supabase/functions/_shared/winnerCloneCore.ts";

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " :: " + detail : "")); }
}
const DAY = 86400000;
const NOW = "2026-12-22T12:00:00Z";
const iso = (daysAgo) => new Date(Date.parse(NOW) - daysAgo * DAY).toISOString();

const heroTeacher = (over = {}) => ({
  id: "t1", sku: "KK-0016", lever: "image", outcome: "keep", closed_reason: "target_keep", status: "kept", is_test: false,
  change_text: "hero main image swap", policy_flags: { edit: "crop", family_change_kind: "main_image_swap", family_pattern_key: "photo:main_image_swap" },
  family_key: "beanie", ebay_category_id: "45237", smoothed_search_ctr: 0.05, closed_at: iso(3), ...over,
});
const titleTeacher = (over = {}) => ({
  id: "t2", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep", status: "kept", is_test: false,
  change_text: "title: brand first", policy_flags: { family_pattern_key: "title:brand_first" },
  family_key: "beanie", ebay_category_id: "45237", smoothed_search_ctr: 0.05, live_title: "Karry Kraze Knit Beanie Winter Warm Hat Black", closed_at: iso(3), ...over,
});
const sib = (sku, ctr, over = {}) => ({ sku, family_key: "beanie", ebay_category_id: "45237", smoothed_search_ctr: ctr, priority_score: 10, live_title: "Beanie " + sku + " soft", ...over });
const teacherRow = sib("KK-0016", 0.05);
const run = (t, fam, cat = [], pats = [], refs = [], anti = [], demand = null, cfg = { now: NOW }) =>
  planCloneProposals(t, fam, cat, pats, refs, anti, demand, cfg);
const skus = (r) => r.proposals.map((p) => p.receiver_sku);
const skipReason = (r, sku) => (r.skipped.find((s) => s.sku === sku) || {}).reason;

// 1 hero-photo keep with 2 weaker siblings
{
  const fam = [teacherRow, sib("KK-0017", 0.03, { priority_score: 5 }), sib("KK-0022", 0.02, { priority_score: 20 }), sib("KK-0035", 0.06)];
  const r = run(heroTeacher(), fam);
  ok("hero keep with 2 weaker siblings -> 2 family proposals", r.teacher_ok && r.proposals.length === 2 && r.proposals.every((p) => p.scope === "family" && p.lever === "photo" && p.proposal_only === false), JSON.stringify(r));
  ok("hero keep ranked by priority_score (KK-0022 before KK-0017)", JSON.stringify(skus(r)) === JSON.stringify(["KK-0022", "KK-0017"]), JSON.stringify(skus(r)));
  ok("sibling at/above teacher and median not proposed", !skus(r).includes("KK-0035"));
}
// 2 description keep is no teacher
{
  const d = heroTeacher({ lever: "description", change_text: "description: new", policy_flags: {} });
  ok("description keep is not a teacher", isCloneTeacher(d) === false);
  ok("description keep -> no proposals", run(d, [teacherRow, sib("KK-0017", 0.01)]).proposals.length === 0);
  const dUnderTitle = heroTeacher({ lever: "title", change_text: "description: new text", policy_flags: { listing_lever: "ebay_description" } });
  ok("description stored under title is not a teacher", isCloneTeacher(dUnderTitle) === false);
  const gallery = heroTeacher({ change_text: "append gallery photo", policy_flags: { edit: "append" } });
  ok("gallery append is not a search-card teacher", isCloneTeacher(gallery) === false);
}
// 3 frozen coin teacher
{
  const f = heroTeacher({ sku: "KK-0067", family_key: "coin" });
  ok("frozen coin teacher refused", isCloneTeacher(f) === false && run(f, []).proposals.length === 0);
  ok("test keep is not a teacher", isCloneTeacher(heroTeacher({ is_test: true })) === false);
  ok("open (not closed) keep is not a teacher", isCloneTeacher(heroTeacher({ status: "active", closed_at: null })) === false);
  ok("neutral_keep is not a teacher", isCloneTeacher(heroTeacher({ closed_reason: "neutral_keep" })) === false);
  ok("title keep is a teacher", isCloneTeacher(titleTeacher()) === true);
}
// 4 refused pattern
{
  const fam = [teacherRow, sib("KK-0017", 0.01)];
  const r = run(heroTeacher(), fam, [], [], [{ family_key: "beanie", lever: "photo", pattern_key: "photo:main_image_swap", active: true }]);
  ok("refused pattern -> no proposals", r.proposals.length === 0 && r.reason === "pattern_refused", JSON.stringify(r));
  const lifted = run(heroTeacher(), fam, [], [], [{ family_key: "beanie", lever: "photo", pattern_key: "photo:main_image_swap", active: false }]);
  ok("lifted refusal does not block", lifted.proposals.length === 1);
  const dem = run(heroTeacher(), fam, [], [{ family_key: "beanie", lever: "photo", pattern_key: "photo:main_image_swap", status: "demoted" }]);
  ok("demoted pattern -> no proposals", dem.proposals.length === 0 && dem.reason === "pattern_demoted", JSON.stringify(dem));
}
// 5 receiver with open experiment
{
  const r = run(heroTeacher(), [teacherRow, sib("KK-0017", 0.01, { open_experiment: true }), sib("KK-0022", 0.01), sib("KK-0035", 0.06)]);
  ok("receiver with open experiment skipped", !skus(r).includes("KK-0017") && skipReason(r, "KK-0017") === "open_experiment" && skus(r).includes("KK-0022"), JSON.stringify(r));
}
// 6 exhausted receiver
{
  const r = run(heroTeacher(), [teacherRow, sib("KK-0017", 0.01, { ctr_exhausted: true, ctr_exhausted_targets: ["hero"] }), sib("KK-0022", 0.01), sib("KK-0035", 0.06)]);
  ok("exhausted receiver skipped", !skus(r).includes("KK-0017") && skipReason(r, "KK-0017") === "ctr_exhausted" && skus(r).includes("KK-0022"), JSON.stringify(r));
  const other = run(heroTeacher(), [teacherRow, sib("KK-0017", 0.01, { ctr_exhausted_targets: ["title"] })]);
  ok("exhausted on other target does not block hero", skus(other).includes("KK-0017"));
}
// holds
{
  const r = run(heroTeacher(), [teacherRow, sib("KK-0017", 0.01, { ebay_do_not_list: true }), sib("KK-0022", 0.01, { backorder: true }), sib("KK-0035", 0.01, { near_duplicate_hold: true }), sib("KK-1013", 0.01, { days_since_lever_change: 5 }), sib("KK-1012", 0.01), sib("KK-0040", 0.06), sib("KK-0041", 0.06), sib("KK-0042", 0.06), sib("KK-0043", 0.07)]);
  ok("do-not-list / backorder / near-duplicate / 14-day churn holds", JSON.stringify(skus(r)) === JSON.stringify(["KK-1012"]), JSON.stringify(r));
}
// 7 category-only receiver proposal-only
{
  const cat = [{ sku: "KK-0001", family_key: "earflap_beanie", ebay_category_id: "45237", smoothed_search_ctr: 0.01, priority_score: 50 }];
  const r = run(heroTeacher(), [teacherRow, sib("KK-0017", 0.02), sib("KK-0035", 0.06)], cat);
  const c = r.proposals.find((p) => p.receiver_sku === "KK-0001");
  ok("category-only receiver proposed with proposal_only flag", !!c && c.scope === "category" && c.proposal_only === true, JSON.stringify(r.proposals));
  ok("family scope listed before category scope", r.proposals[0].receiver_sku === "KK-0017" && r.proposals[0].scope === "family", JSON.stringify(skus(r)));
}
// 8 cap of 3
{
  const fam = [teacherRow, sib("KK-0017", 0.01, { priority_score: 1 }), sib("KK-0022", 0.01, { priority_score: 2 }), sib("KK-0035", 0.01, { priority_score: 3 }), sib("KK-1013", 0.01, { priority_score: 4 }), sib("KK-0040", 0.06), sib("KK-0041", 0.06), sib("KK-0042", 0.07)];
  const r = run(heroTeacher(), fam);
  ok("cap of 3 receivers per win", r.proposals.length === 3 && JSON.stringify(skus(r)) === JSON.stringify(["KK-1013", "KK-0035", "KK-0022"]), JSON.stringify(skus(r)));
}
// 9 clone-like title refused
{
  const r = run(titleTeacher(), [sib("KK-0016", 0.05, { live_title: titleTeacher().live_title }), sib("KK-0017", 0.01, { proposed_title: "Karry Kraze Knit Beanie Winter Warm Hat Black" }), sib("KK-0022", 0.01, { proposed_title: "KK-0022 Beanie Blue Pom" }), sib("KK-0035", 0.06)]);
  ok("clone-like title (similarity >= 0.9) refused", !skus(r).includes("KK-0017") && skipReason(r, "KK-0017") === "clone_like_title" && skus(r).includes("KK-0022"), JSON.stringify(r));
}
// 10 deterministic order
{
  const fam = [teacherRow, sib("KK-0035", 0.01), sib("KK-0017", 0.01), sib("KK-0022", 0.01), sib("KK-0040", 0.06), sib("KK-0041", 0.07)];
  const a = skus(run(heroTeacher(), fam));
  const b = skus(run(heroTeacher(), [...fam].reverse()));
  ok("deterministic order: equal scores tie-break by sku, input order independent", JSON.stringify(a) === JSON.stringify(["KK-0017", "KK-0022", "KK-0035"]) && JSON.stringify(a) === JSON.stringify(b), JSON.stringify([a, b]));
}
// 11 crowded below equal-priority high_demand
{
  const fam = [teacherRow, sib("KK-0017", 0.01, { priority_score: 10 }), sib("KK-0022", 0.01, { priority_score: 10 }), sib("KK-0035", 0.06)];
  const r = run(heroTeacher(), fam, [], [], [], [], { "KK-0017": "crowded", "KK_0022": "high_demand" });
  ok("crowded receiver ranked below equal-priority high_demand", JSON.stringify(skus(r)) === JSON.stringify(["KK-0022", "KK-0017"]), JSON.stringify(r.proposals.map((p) => [p.receiver_sku, p.growth_rank_score])));
  ok("growth_rank_score = priority x weight", r.proposals.length === 2 && r.proposals[0].growth_rank_score === 15 && r.proposals[1].growth_rank_score === 5);
}
// 12 missing tier neutral
{
  const fam = [teacherRow, sib("KK-0017", 0.01, { priority_score: 10 }), sib("KK-0022", 0.01, { priority_score: 10 }), sib("KK-0035", 0.06)];
  const r = run(heroTeacher(), fam, [], [], [], [], { "KK-0022": "balanced" });
  const miss = r.proposals.find((p) => p.receiver_sku === "KK-0017");
  ok("missing tier = neutral weight 1.0", !!miss && miss.demand_weight === 1 && miss.growth_rank_score === 10, JSON.stringify(r.proposals));
  const stale = run(heroTeacher(), fam, [], [], [], [], [{ sku: "KK-0017", demand_tier: "high_demand", stale: true }]);
  ok("stale tier = neutral", (stale.proposals.find((p) => p.receiver_sku === "KK-0017") || {}).demand_weight === 1);
}
// 13 anti-patterned pattern filtered / expired ignored
{
  const fam = [teacherRow, sib("KK-0017", 0.01), sib("KK-0035", 0.06)];
  const ap = { scope: "family", family_key: "beanie", lever: "photo", pattern_key: "photo:main_image_swap", active: true, expires_at: iso(-100) };
  const r = run(heroTeacher(), fam, [], [], [], [ap]);
  ok("anti-patterned pattern filtered", r.proposals.length === 0 && skipReason(r, "KK-0017") === "antipattern", JSON.stringify(r));
  const catAp = run(heroTeacher(), fam, [], [], [], [{ scope: "category", ebay_category_id: "45237", lever: "photo", pattern_key: "photo:main_image_swap", expires_at: iso(-100) }]);
  ok("category anti-pattern filtered", catAp.proposals.length === 0);
  const exp = run(heroTeacher(), fam, [], [], [], [{ ...ap, expires_at: iso(1) }]);
  ok("expired anti-pattern ignored", exp.proposals.length === 1, JSON.stringify(exp));
}

// ---- anti-patterns ----
const rev = (id, daysAgo, over = {}) => ({
  id, sku: "KK-0017", lever: "title", status: "reverted", outcome: "revert", is_test: false, closed_at: iso(daysAgo),
  family_key: "beanie", ebay_category_id: "45237", policy_flags: { family_pattern_key: "title:brand_first" }, ...over,
});
const cfg = { now: NOW };
{
  const rows = planAntipatterns([rev("a", 30), rev("b", 5, { sku: "KK-0022" })], [], cfg);
  const famRow = rows.find((x) => x.scope === "family");
  const catRow = rows.find((x) => x.scope === "category");
  ok("two reverts in 90 days recorded (family + category)", rows.length === 2 && !!famRow && !!catRow && famRow.family_key === "beanie" && catRow.ebay_category_id === "45237", JSON.stringify(rows));
  ok("anti-pattern carries lever, pattern_key, experiment ids, expires_at = last revert + 180d",
    !!famRow && famRow.lever === "title" && famRow.pattern_key === "title:brand_first" && JSON.stringify(famRow.experiment_ids) === JSON.stringify(["a", "b"]) && famRow.expires_at === new Date(Date.parse(iso(5)) + 180 * DAY).toISOString(), JSON.stringify(famRow));
  const again = planAntipatterns([rev("a", 30), rev("b", 5, { sku: "KK-0022" })], rows, cfg);
  ok("idempotent on re-run", again.length === 2 && JSON.stringify(again) === JSON.stringify(rows), JSON.stringify(again));
}
{
  const rows = planAntipatterns([rev("a", 125), rev("b", 5)], [], cfg);
  ok("two reverts 120 days apart not recorded", rows.length === 0, JSON.stringify(rows));
  const edge = planAntipatterns([rev("a", 95), rev("b", 5)], [], cfg);
  ok("two reverts exactly 90 days apart recorded", edge.length === 2, JSON.stringify(edge));
  const over = planAntipatterns([rev("a", 96), rev("b", 5)], [], cfg);
  ok("two reverts 91 days apart not recorded", over.length === 0, JSON.stringify(over));
}
{
  const rows = planAntipatterns([rev("a", 30, { is_test: true }), rev("b", 5, { is_test: true }), rev("c", 10)], [], cfg);
  ok("is_test=true reverts ignored", rows.length === 0, JSON.stringify(rows));
}
{
  const rows = planAntipatterns([rev("a", 5)], [], cfg);
  ok("one revert not recorded", rows.length === 0, JSON.stringify(rows));
}
{
  const diffFam = planAntipatterns([rev("a", 30, { family_key: "beanie", ebay_category_id: "1" }), rev("b", 5, { family_key: "bag", ebay_category_id: "2" })], [], cfg);
  ok("reverts in different family and category not recorded", diffFam.length === 0);
  const sameCat = planAntipatterns([rev("a", 30, { family_key: "beanie" }), rev("b", 5, { family_key: "bag" })], [], cfg);
  ok("same category, different families -> category anti-pattern only", sameCat.length === 1 && sameCat[0].scope === "category", JSON.stringify(sameCat));
  const photo = (id, d, style) => rev(id, d, { lever: "image", change_text: "hero swap", policy_flags: { family_pattern_key: "photo:" + style, family_change_kind: style, edit: "crop" } });
  const ph = planAntipatterns([photo("p1", 20, "main_image_swap"), photo("p2", 2, "main_image_swap")], [], cfg);
  ok("hero-photo style reverts recorded as photo anti-pattern", ph.length === 2 && ph.every((x) => x.lever === "photo"), JSON.stringify(ph));
  const undef = planAntipatterns([rev("u1", 20, { lever: "image", change_text: "hero crop", policy_flags: { family_pattern_key: "photo:mystery", edit: "crop" } }), rev("u2", 2, { lever: "image", change_text: "hero crop", policy_flags: { family_pattern_key: "photo:mystery", edit: "crop" } })], [], cfg);
  ok("undefined photo style not recorded", undef.length === 0, JSON.stringify(undef));
  const desc = planAntipatterns([rev("d1", 20, { lever: "description" }), rev("d2", 2, { lever: "description" })], [], cfg);
  ok("description reverts never anti-patterns", desc.length === 0);
}

console.log("\n72-winner-clone-selftest: " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
