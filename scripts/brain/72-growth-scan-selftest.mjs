#!/usr/bin/env node
// KK Brain plan 72 phase 6 selftest: growth_scan wiring (proposals only). Fixture sources + in-memory IO.
// No DB, no network, no eBay. Run: node scripts/brain/72-growth-scan-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const G = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "growthScanMode.ts")).href);
const D = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisMode.ts")).href);

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name + (detail ? " :: " + detail : "")); } };

const NOW = new Date("2026-12-22T12:00:00Z");
const DAY = 86400000;
const iso = (d) => new Date(NOW.getTime() - d * DAY).toISOString();
const day = (d) => iso(d).slice(0, 10);
const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

// Every listing: in stock, costs known, not protected unless stated.
const prod = (code, lid, over = {}) => ({
  id: uuid(1000 + lid.length + code.length + code.charCodeAt(3)), code, name: "Karry Kraze Item " + code, ebay_status: "active",
  ebay_listing_id: lid, ebay_category_id: "900", ebay_do_not_list: false, site_only_backorder: false,
  ebay_price_cents: 2500, ebay_ad_rate_pct: 0, ebay_ad_id: null, unit_cost: 5, weight_g: 100, ...over,
});
const dg = (sku, smoothed, over = {}) => ({ diag_date: "2026-12-22", sku, priority_score: 10, lever: null, evidence: { smoothed_search_ctr: smoothed, exhaustion: { exhausted: false, failed_levers: [] } }, ...over });
const rankRows = (sku, lid, ranks) => ranks.map((r, i) => ({ sku, observed_on: day(i), is_test: false, voided_at: null, raw: { kind: "visibility_rank_probe", position: r, listing_id: lid, keyword: "k" } }));

function fixture() {
  const products = [
    // clone: teacher + 2 weaker siblings (family beanie)
    prod("KK-0101", "L101", { ebay_category_id: "45237", name: "Karry Kraze Knit Beanie Winter Warm Hat Black" }),
    prod("KK-0102", "L102", { ebay_category_id: "45237", name: "Soft Beanie Grey Ribbed" }),
    prod("KK-0103", "L103", { ebay_category_id: "45237", name: "Cozy Beanie Navy Fold" }),
    // aspect fill
    prod("KK-0201", "L201", { ebay_category_id: "777" }),
    // ad boost winner (rank 8), low-stock winner, organic top-3 winner
    prod("KK-0301", "L301", { ebay_ad_rate_pct: 4 }),
    prod("KK-0302", "L302", { ebay_ad_rate_pct: 4 }),
    prod("KK-0303", "L303", { ebay_ad_rate_pct: 4 }),
    // margin recovery, ad taper, fresh relist
    prod("KK-0401", "L401", { ebay_price_cents: 2000, unit_cost: 2 }),
    prod("KK-0501", "L501", { ebay_ad_rate_pct: 6 }),
    prod("KK-0601", "L601"),
    // protected look-alikes: do-not-list, backorder, frozen
    prod("KK-0025", "L025", { ebay_category_id: "45237", ebay_do_not_list: true, ebay_ad_rate_pct: 4 }),
    prod("KK-0701", "L701", { ebay_category_id: "45237", site_only_backorder: true, ebay_ad_rate_pct: 4 }),
    prod("KK-0067", "L067", { ebay_category_id: "45237", ebay_ad_rate_pct: 4 }),
    // anti-pattern family
    prod("KK-0801", "L801", { ebay_category_id: "555" }),
    prod("KK-0802", "L802", { ebay_category_id: "555" }),
  ];
  const fam = (sku, family_key) => ({ sku, family_key, role: "sibling", near_duplicate_of: null });
  const family_members = [
    fam("KK-0101", "beanie"), fam("KK-0102", "beanie"), fam("KK-0103", "beanie"),
    fam("KK-0025", "beanie"), fam("KK-0701", "beanie"), fam("KK-0067", "beanie"),
    fam("KK-0801", "scarf"), fam("KK-0802", "scarf"),
  ];
  const qty = { "KK-0302": 2 };
  const cover = products.map((p) => ({ product_id: p.id, sku: p.code, available: qty[p.code] ?? 10, days_of_cover: 60 }));
  const velocity = products.map((p) => ({
    product_id: p.id, sku: p.code, units_30d: 3, ebay_units_30d: p.code === "KK-0601" ? 0 : 3, units_per_day_30d: 0.1,
    ebay_last_sold_at: p.code === "KK-0601" ? iso(75) : iso(2),
  }));
  const search_ctr = products.map((p) => ({ listing_id: p.ebay_listing_id, product_code: p.code, ebay_category_id: p.ebay_category_id, search_impressions_30d: p.code === "KK-0601" ? 10 : 800, search_views_30d: 20, search_ctr_30d: 0.02, usable: true }));
  const winnerCtr = new Set(["KK-0301", "KK-0302", "KK-0303", "KK-0401", "KK-0025", "KK-0701", "KK-0067"]);
  const diagnoses = products.map((p) => dg(p.code, p.code === "KK-0101" ? 0.05 : winnerCtr.has(p.code) ? 0.03 : 0.005,
    p.code === "KK-0101" ? { priority_score: 10 } : {}));
  for (const d of diagnoses) if (d.sku === "KK-0102") d.priority_score = 5;
  for (const d of diagnoses) if (d.sku === "KK-0103") d.priority_score = 20;

  const teacher = {
    id: uuid(1), sku: "KK-0101", lever: "image", outcome: "keep", closed_reason: "target_keep", status: "kept", is_test: false,
    change_text: "hero main image swap", policy_flags: { edit: "crop", family_change_kind: "main_image_swap", family_pattern_key: "photo:main_image_swap" },
    closed_at: iso(3), created_at: iso(10), started_at: iso(10),
  };
  const revert = (n, sku, d) => ({
    id: uuid(n), sku, lever: "title", outcome: "revert", status: "reverted", is_test: false,
    change_text: "title: brand first", policy_flags: { family_pattern_key: "title:brand_first" },
    closed_at: iso(d), created_at: iso(d + 7), started_at: iso(d + 7),
  });
  const experiments = [teacher, revert(2, "KK-0801", 20), revert(3, "KK-0802", 10)];

  const ranks = [
    ...rankRows("KK-0301", "L301", [8]),
    ...rankRows("KK-0302", "L302", [8]),
    ...rankRows("KK-0303", "L303", [2]),
    ...rankRows("KK-0501", "L501", Array(16).fill(2)),
    ...rankRows("KK_0301", "L301", []),
  ];
  const market = [
    { sku: "KK-0401", top10_median_landed: 2600, our_landed_cents: 2000, priced_below_market: true, thin_market: false, comps_age_days: 0, demand_tier: null },
    { sku: "KK-0601", top10_median_landed: 2000, our_landed_cents: 2500, thin_market: false, comps_age_days: 0, demand_tier: "high_demand", sell_through_rate: 0.6 },
  ];
  return {
    config: {
      clone_max_receivers_per_win: 3, clone_category_scope: true, winner_min_sales_30d: 2,
      winner_ad_enabled: false, winner_ad_max_rate_pct: "8.00", winner_ad_raise_points: "2.00", winner_ad_max_listings: 3,
      aspect_fill_daily_cap: 3, min_ad_boost_stock: 3, min_ad_boost_days_of_stock: 14, velocity_window_days: 30,
      ad_boost_organic_skip_top: 3, ad_boost_rank_max: 25, rank_max_age_days: 7,
      demand_weight_high: "1.5", demand_weight_balanced: "1.0", demand_weight_crowded: "0.5",
      margin_recovery_enabled: false, margin_recovery_step_min_pct: "5.00", margin_recovery_step_max_pct: "10.00",
      ad_taper_enabled: false, ad_taper_top_rank: 3, ad_taper_hold_days: 14, ad_taper_step_points: "2.00",
      antipattern_min_reverts: 2, antipattern_window_days: 90, antipattern_ttl_days: 180,
      fresh_relist_enabled: false, fresh_relist_min_stock: 3, fresh_relist_zero_sales_days: 60, fresh_relist_stalled_impressions: 25,
    },
    products, variants: [], label_cost: [], cover, velocity, search_ctr,
    benchmarks: [{ basis: "store", group_key: "store", p75_search_ctr: 0.016, pooled_search_ctr: 0.01, meets_min: true }],
    diagnoses, family_members, family_patterns: [], family_refusals: [], experiments, market,
    market_config: { max_comps_age_days: 7 }, ranks,
    taxonomy: [{ category_id: "777", aspects: [
      { name: "Brand", required: true, usage: "RECOMMENDED", mode: "FREE_TEXT", values: [] },
      { name: "Color", required: false, usage: "RECOMMENDED", mode: "SELECTION_ONLY", values: ["Black", "Silver", "Gold"] },
      { name: "Style", required: false, usage: "OPTIONAL", mode: "FREE_TEXT", values: [] },
      { name: "Occasion", required: false, mode: "FREE_TEXT", values: [] },
    ] }],
    price_offer_config: { ad_exposure_baseline_pct: "215.00", protected_campaign_ids: [] },
    antipatterns: [],
    growth_proposals: [{ kind: "ad_boost", ebay_listing_id: "L501", sku: "KK-0501", status: "applied", dry_run: false }],
    listing_aspects: { L201: { Brand: "Karry Kraze" } },
    product_facts: { "KK-0201": { Color: "Black" } },
  };
}

function memIo(src) {
  const proposals = [], antipatterns = [], writes = [];
  return {
    proposals, antipatterns, writes,
    async loadSources() { return structuredClone(src); },
    async loadOpenProposals(dry) { return proposals.filter((p) => p.dry_run === dry); },
    async insertProposals(rows) { writes.push("brain_growth_proposals"); proposals.push(...rows.map((r) => ({ ...r, status: "proposed" }))); return rows.length; },
    async insertAntipatterns(rows) { writes.push("brain_growth_antipatterns"); antipatterns.push(...rows); return rows.length; },
  };
}

const PROTECTED = ["KK-0025", "KK-0701", "KK-0067"];

// ---- dry run (default) ----
const src = fixture();
const io = memIo(src);
const res = await G.runGrowthScan(io, { dryRun: true, now: NOW });
const body = res.body;
ok("dry run returns 200 ok", res.http === 200 && body.ok === true, JSON.stringify(body).slice(0, 400));
const kinds = [...new Set(body.proposals.map((p) => p.kind))].sort();
console.log("FIXTURE KINDS: " + JSON.stringify(kinds));
for (const p of body.proposals) console.log("  proposal " + p.kind + " " + p.sku + " dry_run=" + p.dry_run + " pattern=" + p.pattern_key);
console.log("ANTI-PATTERNS NEW: " + JSON.stringify(body.antipatterns_new.map((a) => ({ scope: a.scope, family_key: a.family_key, ebay_category_id: a.ebay_category_id, lever: a.lever, pattern_key: a.pattern_key, reverted_count: a.reverted_count }))));
const expectKinds = ["ad_boost", "ad_taper", "aspect_fill", "clone", "fresh_relist", "margin_recovery_price"];
ok("dry run lists all six proposal kinds", JSON.stringify(kinds) === JSON.stringify(expectKinds), JSON.stringify(kinds));
const of = (k) => body.proposals.filter((p) => p.kind === k).map((p) => p.sku);
ok("clone proposals for weaker beanie siblings", of("clone").includes("KK-0102") && of("clone").includes("KK-0103"), JSON.stringify(of("clone")));
ok("aspect_fill for KK-0201", of("aspect_fill").includes("KK-0201"), JSON.stringify(of("aspect_fill")));
ok("ad_boost for winner KK-0301", of("ad_boost").includes("KK-0301"), JSON.stringify(body.boost_evaluations));
ok("margin_recovery_price for KK-0401", of("margin_recovery_price").includes("KK-0401"), JSON.stringify(body.skipped.margin_recovery_price?.filter((s) => s.sku === "KK-0401")));
ok("ad_taper for boosted KK-0501", of("ad_taper").includes("KK-0501"), JSON.stringify(body.skipped.ad_taper));
ok("fresh_relist for KK-0601", of("fresh_relist").includes("KK-0601"), JSON.stringify(body.skipped.fresh_relist?.filter((s) => s.sku === "KK-0601")));
ok("anti-pattern recorded after two reverts", body.antipatterns_new.some((a) => a.pattern_key.includes("brand_first") && a.reverted_count >= 2), JSON.stringify(body.antipatterns_new));
ok("anti-pattern rows carry first/last reverted + expires", body.antipatterns_new.every((a) => a.first_reverted_at && a.last_reverted_at && a.expires_at && a.experiment_ids.length >= 2));

const lowStock = body.boost_evaluations.find((b) => b.sku === "KK-0302");
ok("boost skipped for low stock (qty 2)", !of("ad_boost").includes("KK-0302") && lowStock && lowStock.reasons.some((r) => r.startsWith("stock_guard")), JSON.stringify(lowStock));
const top3 = body.boost_evaluations.find((b) => b.sku === "KK-0303");
ok("boost skipped for organic top 3 (rank 2)", !of("ad_boost").includes("KK-0303") && top3 && top3.reasons.some((r) => r.includes("organic_top3")), JSON.stringify(top3));

const protInProposals = body.proposals.filter((p) => PROTECTED.includes(p.sku));
ok("DNL / backorder / frozen never present in any kind", protInProposals.length === 0, JSON.stringify(protInProposals));
ok("dry run writes only dry_run rows", io.proposals.length > 0 && io.proposals.every((p) => p.dry_run === true) && body.written === io.proposals.length, "written=" + body.written);
ok("dry run evaluates kinds although all *_enabled flags are false", body.kinds_flag_off.length === 0 && ["ad_boost", "margin_recovery_price", "ad_taper", "fresh_relist"].every((k) => kinds.includes(k)));
ok("writes touch only growth proposals + antipatterns", io.writes.every((w) => w === "brain_growth_proposals" || w === "brain_growth_antipatterns"), JSON.stringify(io.writes));
ok("zero eBay calls / marketplace / listing writes", body.ebay_calls === 0 && body.marketplace_writes === 0 && body.listing_writes === 0);
ok("aspect_fill skipped (not guessed) when listing specifics unknown", body.aspects_unknown.includes("KK-0301") && !body.aspects_unknown.includes("KK-0201"), JSON.stringify(body.aspects_unknown));

// re-run is idempotent for open proposals
const again = await G.runGrowthScan(io, { dryRun: true, now: NOW });
ok("re-run does not duplicate open dry_run proposals", again.body.written === 0, "written=" + again.body.written);

// default dry_run when option omitted
const ioD = memIo(fixture());
const resD = await G.runGrowthScan(ioD, { now: NOW });
ok("dry_run defaults to true", resD.body.dry_run === true && ioD.proposals.every((p) => p.dry_run === true));

// ---- real run with all flags off: no real rows for flagged kinds ----
const ioR = memIo(fixture());
const resR = await G.runGrowthScan(ioR, { dryRun: false, now: NOW });
const realKinds = [...new Set(ioR.proposals.map((p) => p.kind))].sort();
ok("real run writes dry_run=false rows only", ioR.proposals.every((p) => p.dry_run === false));
ok("real run with flags off writes no ad_boost / margin / taper / fresh_relist", !realKinds.some((k) => ["ad_boost", "margin_recovery_price", "ad_taper", "fresh_relist"].includes(k)), JSON.stringify(realKinds));
ok("real run still writes proposal-only clone + aspect_fill (no flag column)", realKinds.includes("clone") && realKinds.includes("aspect_fill"), JSON.stringify(realKinds));
ok("real run reports flag-off kinds", JSON.stringify([...resR.body.kinds_flag_off].sort()) === JSON.stringify(["ad_boost", "ad_taper", "fresh_relist", "margin_recovery_price"]), JSON.stringify(resR.body.kinds_flag_off));

// ---- real run with flags on ----
const fxOn = fixture();
Object.assign(fxOn.config, { winner_ad_enabled: true, margin_recovery_enabled: true, ad_taper_enabled: true, fresh_relist_enabled: true });
const ioOn = memIo(fxOn);
await G.runGrowthScan(ioOn, { dryRun: false, now: NOW });
const onKinds = [...new Set(ioOn.proposals.map((p) => p.kind))].sort();
ok("real run with flags on writes all six kinds as real rows", JSON.stringify(onKinds) === JSON.stringify(expectKinds) && ioOn.proposals.every((p) => p.dry_run === false), JSON.stringify(onKinds));
ok("real run: protected never present", !ioOn.proposals.some((p) => PROTECTED.includes(p.sku)));

// ---- diagnosis evidence flags ----
const rows = [
  { sku: "KK-0102", ebay_listing_id: "L102", cause: "low_ctr", lever: "title", rank: 1, rules_version: 3, evidence: { flags: [] } },
  { sku: "KK-0801", ebay_listing_id: "L801", cause: "low_ctr", lever: "title", rank: 2, rules_version: 3, evidence: { flags: [] } },
  { sku: "KK-0301", ebay_listing_id: "L301", cause: "healthy", lever: null, rank: 3, rules_version: 3, evidence: { flags: [] } },
];
const ctx = {
  proposals: [
    ...io.proposals.map((p) => ({ ...p })),
  ],
  antipatterns: io.antipatterns.map((a) => ({ ...a })),
  family_members: src.family_members,
  listing_categories: { KK_0801: "555" },
};
G.attachGrowthFlags(rows, ctx);
const g = (sku) => rows.find((r) => r.sku === sku).evidence.growth;
ok("diagnosis flag winner_clone on clone receiver", g("KK-0102")?.winner_clone === true, JSON.stringify(g("KK-0102")));
ok("diagnosis flag proven_converter on ad_boost listing", g("KK-0301")?.proven_converter === true, JSON.stringify(g("KK-0301")));
const scarfAnti = io.antipatterns.find((a) => a.family_key === "scarf" || a.ebay_category_id === "555");
ok("diagnosis flag antipattern_hit with anti-pattern context", !!scarfAnti && g("KK-0801")?.antipattern_hit === true && g("KK-0801").antipatterns.length > 0, JSON.stringify(g("KK-0801")));
ok("diagnosis flags include all seven keys", rows.every((r) => G.GROWTH_EVIDENCE_FLAGS.every((f) => typeof r.evidence.growth[f] === "boolean")));
ok("diagnosis cause / lever / rank / rules_version unchanged", rows[0].cause === "low_ctr" && rows[0].lever === "title" && rows[0].rank === 1 && rows[0].rules_version === 3);
const untouched = [{ sku: "X", ebay_listing_id: "Y", evidence: { a: 1 } }];
G.attachGrowthFlags(untouched, null);
ok("diagnosis unchanged when growth tables unavailable", !("growth" in untouched[0].evidence));
ok("diagnosis mode wires attachGrowthFlags", readFileSync(join(ROOT, "supabase", "functions", "_shared", "listingDiagnosisMode.ts"), "utf8").includes("attachGrowthFlags(built.rows, src.growth)"));
ok("diagnosis RULES_VERSION stays 3", D.RULES_VERSION === 3);

// ---- static guards ----
const modeSrc = readFileSync(join(ROOT, "supabase", "functions", "_shared", "growthScanMode.ts"), "utf8");
ok("growthScanMode has no node:* imports, fetch, or Deno eBay calls", !/from\s+["']node:/.test(modeSrc) && !/\bfetch\s*\(/.test(modeSrc) && !/ebay\.com|api\.ebay/.test(modeSrc));
const pulse = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
ok("pulse registers growth_scan with dry_run default", pulse.includes("mode === GROWTH_SCAN_MODE") && pulse.includes("reqBody.dry_run !== false"));
const tax = readFileSync(join(ROOT, "supabase", "functions", "ebay-taxonomy", "index.ts"), "utf8");
ok("ebay-taxonomy keeps aspectUsage on fresh fetch", tax.includes("aspectUsage"));
ok("ebay-taxonomy cached rows read missing usage as null", tax.includes("cachedAspects"));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
