#!/usr/bin/env node
// KK Brain plan 61 phase 2 -- visibility triage module + view/table source-scan self-test.
// Run: node scripts/brain/61-ebay-visibility-triage-p2-selftest.mjs
// Pure: imports _shared/visibilityTriage.ts; reads the migrations as text. No network, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const MIG = join(ROOT, "supabase", "migrations");
const rd = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const T = await import(pathToFileURL(join(FN, "_shared", "visibilityTriage.ts")).href);
const MOD = rd(join(FN, "_shared", "visibilityTriage.ts"));
const code = (s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const VIEW = code(rd(join(MIG, "20270246_v_brain_visibility_triage.sql")));
const TBL = code(rd(join(MIG, "20270246b_brain_visibility_findings.sql")));

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " -- " + (e && e.message)); }
}
const BENCH = 0.01;

// --- refusals
check("frozen adult coin KK-0025 refused", () => { const r = T.triageOne({ sku: "KK-0025", impressions_30d: 929, views_30d: 4 }, BENCH); return r.verdict === "refuse" && /frozen/.test(r.reason) && r.cause === null; });
check("frozen adult pack refused; sellable coins not frozen", () => T.triageOne({ sku: "KK-0034B", impressions_30d: 10 }, BENCH).verdict === "refuse" && ["KK-0067", "KK-0069", "KK-0067-0069B"].every((s) => T.triageOne({ sku: s, impressions_30d: 10, views_30d: 1 }, BENCH).verdict !== "refuse"));
check("do-not-list refused", () => T.triageOne({ sku: "KK-0025", ebay_do_not_list: true, impressions_30d: 900 }, BENCH).verdict === "refuse");
check("backorder refused", () => T.triageOne({ sku: "KK-0500", site_only_backorder: true, impressions_30d: 900 }, BENCH).verdict === "refuse");
check("missing sku refused", () => T.triageOne({ impressions_30d: 10 }, BENCH).verdict === "refuse");
check("refused rows never in queue", () => { const q = T.rankQueue([{ sku: "KK-0025", impressions_30d: 5000 }, { sku: "KK-0017", impressions_30d: 1863, views_30d: 3 }]); return q.queue.length === 1 && q.queue[0].sku === "KK-0017" && q.refused.length === 1; });

// --- zero impressions
check("zero-impression listing: cohort B, ctr null, lost 0, not NaN", () => { const r = T.triageOne({ sku: "KK-0099", impressions_30d: 0, views_30d: 0 }, BENCH); return r.verdict === "rank" && r.cohort === "B" && r.ctr === null && r.lost_clicks === 0; });
check("null / junk impressions treated as 0", () => T.cohortOf(null) === "B" && T.cohortOf("abc") === "B" && T.ctrOf({ impressions_30d: null }) === null);
check("all-zero set gives bench 0 and no NaN", () => { const q = T.rankQueue([{ sku: "KK-1", impressions_30d: 0 }, { sku: "KK-2" }]); return q.bench === 0 && q.queue.every((x) => x.lost_clicks === 0); });

// --- cohorts + bench + lost clicks
check("cohort edges 49/50/499/500", () => ["B", "M", "M", "A"].join() === [49, 50, 499, 500].map(T.cohortOf).join());
check("best quartile ignores < 100 imp and blocked", () => { const b = T.bestQuartileCtr([{ sku: "a", impressions_30d: 100, views_30d: 1 }, { sku: "b", impressions_30d: 100, views_30d: 2 }, { sku: "c", impressions_30d: 100, views_30d: 3 }, { sku: "d", impressions_30d: 100, views_30d: 4 }, { sku: "e", impressions_30d: 10, views_30d: 9 }, { sku: "KK-0025", impressions_30d: 1000, views_30d: 900 }]); return Math.abs(b - 0.0325) < 1e-9; });
check("lost clicks = round(imp * bench) - views, floor 0", () => T.lostClicks({ impressions_30d: 1863, views_30d: 3 }, BENCH) === 16 && T.lostClicks({ impressions_30d: 100, views_30d: 9 }, BENCH) === 0);
check("queue sorted by lost clicks desc", () => { const q = T.rankQueue([{ sku: "KK-0072", impressions_30d: 543, views_30d: 1 }, { sku: "KK-0017", impressions_30d: 1863, views_30d: 3 }, { sku: "KK-0016", impressions_30d: 1359, views_30d: 2 }, { sku: "KK-0001", impressions_30d: 1625, views_30d: 9 }, { sku: "X", impressions_30d: 200, views_30d: 4 }]); return q.queue[0].sku === "KK-0017" && q.queue[1].sku === "KK-0016"; });
check("limit caps queue", () => T.rankQueue([{ sku: "a", impressions_30d: 9 }, { sku: "b", impressions_30d: 8 }], { limit: 1 }).queue.length === 1);

// --- cause rules (phase 1)
check("cohort A low CTR -> title_front / 49", () => { const r = T.triageOne({ sku: "KK-0017", impressions_30d: 1863, views_30d: 3 }, BENCH); return r.cause === "title_front" && r.owner === "49"; });
check("low_image_count flag -> photo / 51", () => { const r = T.triageOne({ sku: "KK-0059B", impressions_30d: 856, views_30d: 1, issue_flags: ["low_image_count"] }, BENCH); return r.cause === "photo" && r.owner === "51"; });
check("price_high -> price / 54", () => T.triageOne({ sku: "KK-0013", impressions_30d: 600, views_30d: 6, price_high: true }, BENCH).owner === "54");
check("cohort B category suspect -> category / 61", () => { const r = T.triageOne({ sku: "KK-0018", impressions_30d: 3 }, BENCH); return r.cause === "category" && r.owner === "61"; });
check("cohort B belts -> aspects / 61", () => { const r = T.triageOne({ sku: "KK-0031", impressions_30d: 3 }, BENCH); return r.cause === "aspects" && r.owner === "61"; });
check("missing_required_aspects -> aspects", () => T.triageOne({ sku: "KK-0777", impressions_30d: 3, missing_required_aspects: 2 }, BENCH).cause === "aspects");
check("eBay qty 0 vs site stock -> stock / 48", () => { const r = T.triageOne({ sku: "KK-0022", impressions_30d: 3, ebay_qty: 0, site_stock: 1 }, BENCH); return r.cause === "stock" && r.owner === "48"; });
check("out of stock -> stock / none", () => T.triageOne({ sku: "KK-0035", impressions_30d: 3, ebay_qty: 0, site_stock: 0 }, BENCH).owner === "none");
check("new / duplicate -> other / none", () => T.triageOne({ sku: "KK-1053", impressions_30d: 0, is_new: true }, BENCH).owner === "none" && T.triageOne({ sku: "KK-1012", impressions_30d: 3, is_duplicate: true }, BENCH).owner === "none");
check("good CTR in A -> other / none", () => T.triageOne({ sku: "KK_0066", impressions_30d: 634, views_30d: 4 }, 0.0063).cause === "other");
check("owners only from allowed set", () => { const all = T.rankQueue([{ sku: "a", impressions_30d: 900, views_30d: 1 }, { sku: "KK-0018", impressions_30d: 1 }, { sku: "c", impressions_30d: 2, gallery_image_count: 1 }]).queue; return all.every((r) => ["49", "51", "54", "61", "48", "none"].includes(r.owner)); });
check("never writes a listing", () => T.triageOne({ sku: "KK-0017", impressions_30d: 900 }, BENCH).writes_listing === false);
check("window needs >= 7 traffic days", () => T.windowOk(2) === false && T.windowOk(7) === true);

// --- module purity
check("module has no IO / imports / fetch", () => !/\bimport\b|fetch\(|Deno\.|createClient|\.from\(|node:/.test(MOD));

// --- view source scan
check("view is security_invoker", () => /CREATE OR REPLACE VIEW public\.v_brain_visibility_triage\s+WITH \(security_invoker = true\)/.test(VIEW));
check("view revokes PUBLIC and anon", () => /REVOKE ALL ON TABLE public\.v_brain_visibility_triage FROM PUBLIC, anon/.test(VIEW));
check("view grants SELECT to authenticated (admin RLS) and service_role", () => /GRANT SELECT ON TABLE public\.v_brain_visibility_triage TO service_role/.test(VIEW) && /GRANT SELECT ON TABLE public\.v_brain_visibility_triage TO authenticated/.test(VIEW));
check("view never grants anon", () => !/GRANT[^;]*TO[^;]*\banon\b/.test(VIEW));
check("view has required columns", () => ["impressions_30d", "views_30d", "ctr_30d", "units_30d", "price_cents", "cohort", "best_quartile_ctr", "lost_clicks", "rank_lost", "traffic_days", "window_ok"].every((c) => VIEW.includes(c)));
check("view excludes do-not-list, blocks backorder + frozen", () => /NOT coalesce\(p\.ebay_do_not_list, false\)/.test(VIEW) && /site_only_backorder/.test(VIEW) && /'KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054'/.test(VIEW));
check("view cohort thresholds 500 / 50", () => />= 500 THEN 'A'/.test(VIEW) && /< 50\s+THEN 'B'/.test(VIEW));
check("view is read-only", () => !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i.test(VIEW));

// --- table source scan
check("table RLS on, anon revoked", () => /ENABLE ROW LEVEL SECURITY/.test(TBL) && /REVOKE ALL ON TABLE public\.brain_visibility_findings FROM PUBLIC, anon/.test(TBL) && !/GRANT[^;]*TO[^;]*\banon\b/.test(TBL));
check("table admin read + service_role write policies", () => /FOR SELECT TO authenticated USING \(COALESCE\(public\.is_admin\(\), false\)\)/.test(TBL) && /FOR ALL TO service_role/.test(TBL) && !/FOR (INSERT|UPDATE|DELETE|ALL) TO authenticated/.test(TBL));
check("table one open finding per listing and cause", () => /UNIQUE INDEX[^;]*\(sku, cause\)\s+WHERE status = 'open'/.test(TBL));
check("table cause/owner checks match module", () => ["category", "aspects", "title_front", "price", "photo", "policy", "stock", "other"].every((c) => TBL.includes("'" + c + "'")) && ["'49'", "'51'", "'54'", "'61'", "'48'", "'none'"].every((o) => TBL.includes(o)));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
