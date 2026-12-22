#!/usr/bin/env node
// KK Brain plan 71 eBay market comps -- active comps pure core self-test (phase 3).
// Run: node scripts/brain/71-active-comps-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no DB, no eBay.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "marketActiveCompsCore.ts");
const CORE = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const item = (title, price, o = {}) => ({
  itemId: o.id ?? "v1|" + Math.random().toString(36).slice(2) + "|0",
  title,
  price: { value: String(price), currency: o.currency ?? "USD" },
  seller: { username: o.seller ?? "other_seller" },
  ...(o.ship === undefined ? { shippingOptions: [{ shippingCost: { value: "0.00", currency: "USD" } }] } : o.ship === null ? {} : { shippingOptions: o.ship.map((s) => ({ shippingCost: { value: String(s), currency: "USD" } })) }),
  ...(o.image === false ? {} : { image: { imageUrl: "https://i.ebayimg.com/x.jpg" } }),
  ...(o.add !== undefined ? { additionalImages: Array.from({ length: o.add }, () => ({ imageUrl: "https://i.ebayimg.com/y.jpg" })) } : {}),
  ...(o.trp !== undefined ? { topRatedBuyingExperience: o.trp } : {}),
});
const OWN = "karrykrazee";
const parse = (items, total) => C.parseSummaries({ itemSummaries: items, total }, OWN);

// --- purity
check("module has no I/O (no fetch, Deno, node:, supabase client, http imports)", () =>
  !/\bfetch\s*\(|\bDeno\.|from\s+["']node:|createClient|from\s+["']https?:|XMLHttpRequest|readFile/.test(CORE));
check("only import is the pure marketIntelCore titleKeywords", () => {
  const imps = CORE.match(/^import .*$/gm) ?? [];
  return imps.length === 1 && /titleKeywords.*\.\/marketIntelCore\.ts/.test(imps[0]);
});

// --- URL
const url = C.buildBrowseUrl("https://api.ebay.com/", "cat ear headband", { itemLocationCountry: "US", buyingOptions: "FIXED_PRICE", conditions: "NEW", categoryId: 45220, excludeSeller: OWN }, 50);
check("URL is only the official Browse search path (no scrape host)", () => {
  const u = new URL(url);
  return u.host === "api.ebay.com" && u.pathname === "/buy/browse/v1/item_summary/search" && !/ebay\.com\/sch|\/itm\/|scrape|apify|compsniper|soldgraph/i.test(url);
});
check("URL carries phase 1 filters + category_ids + no sort (Best Match)", () => {
  const u = new URL(url);
  const f = u.searchParams.get("filter");
  return f.includes("itemLocationCountry:US") && f.includes("buyingOptions:{FIXED_PRICE}") && f.includes("conditions:{NEW}") &&
    f.includes("excludeSellers:{karrykrazee}") && u.searchParams.get("category_ids") === "45220" && !u.searchParams.has("sort") &&
    u.searchParams.get("q") === "cat ear headband" && u.searchParams.get("limit") === "50";
});
check("limit clamped to 1..200", () => new URL(C.buildBrowseUrl("https://x", "q", {}, 999)).searchParams.get("limit") === "200" && new URL(C.buildBrowseUrl("https://x", "q", {}, 0)).searchParams.get("limit") === "50");
check("price filter adds priceCurrency:USD", () => new URL(C.buildBrowseUrl("https://x", "q", { priceMinCents: 500, priceMaxCents: 2599 })).searchParams.get("filter") === "price:[5.00..25.99],priceCurrency:USD");
check("unsafe seller name not injected", () => !C.buildBrowseUrl("https://x", "q", { excludeSeller: "a},{b" }).includes("excludeSellers"));
check("appliedFilters records server vs client side", () => { const a = C.appliedFilters({ itemLocationCountry: "US", excludeSeller: OWN, categoryId: 1 }); return a.itemLocationCountry === "US" && a.category_ids === "1" && a.excludeSellers === "server+client" && a.client_side.includes("junk_terms"); });

// --- query
check("buildQuery: first words, stop words dropped", () => C.buildQuery({ name: "The Cute Cat Ear Headband for Women" }).query === "cute cat ear headband women");
check("buildQuery: family siblings share one query_key", () => {
  const a = C.buildQuery({ name: "Pink Cat Ear Headband", family_key: "cat_ear" });
  const b = C.buildQuery({ name: "Black Cat Ear Headband", family_key: "cat_ear" });
  return a.query_key === b.query_key && a.query_key === "cat ear headband" && a.query !== b.query;
});
check("buildQuery: no family keeps color in market query", () => C.buildQuery({ name: "Pink Cat Ear Headband" }).market_query === "pink cat ear headband");

// --- parse
check("own seller excluded (case-insensitive)", () => { const p = parse([item("A", 10, { seller: "KarryKrazee" }), item("B", 12)]); return p.rows.length === 1 && p.own_excluded_count === 1 && p.rows[0].title === "B"; });
check("free vs paid shipping: landed = price + lowest shipping", () => {
  const p = parse([item("free", 10), item("paid", 10, { ship: [5.5, 3.25] }), item("unknown", 10, { ship: null })]);
  const [f, pd, u] = p.rows;
  return f.landed_cents === 1000 && f.free_shipping === true && pd.ship_cents === 325 && pd.landed_cents === 1325 && pd.free_shipping === false && u.ship_cents === null && u.free_shipping === null && u.landed_cents === 1000;
});
check("non-USD and missing price dropped; Best Match rank kept", () => {
  const p = parse([item("eur", 10, { currency: "EUR" }), { title: "noprice", seller: { username: "x" } }, item("ok", 9)], 1234);
  return p.rows.length === 1 && p.rows[0].rank === 3 && p.dropped_count === 2 && p.raw_count === 3 && p.api_total === 1234;
});
check("empty result", () => { const p = parse([]); const s = C.summarize(p.rows, "Cat Ear Headband"); return p.rows.length === 0 && s.active_count === 0 && s.landed_median_cents === null && s.top10_median_landed_cents === null && s.thin_market === true && eq(s.top10_mobile_phrases, []); });
check("malformed payload does not throw", () => {
  const ps = [null, undefined, 42, "x", { itemSummaries: "nope" }, { itemSummaries: [null, 5, { price: "bad" }] }].map((x) => C.parseSummaries(x, OWN));
  return ps.every((p) => Array.isArray(p.rows) && p.rows.length === 0) && ps[5].dropped_count === 3;
});

// --- junk
const OWN_TITLE = "Cat Ear Headband Fluffy";
for (const t of ["Lot of 10 Cat Ear Headbands", "Cat Ear Headband Bundle", "Wholesale Cat Ear Headband", "Cat Ear Headband For Parts", "Broken Cat Ear Headband", "Cat Ear Headband Case Only", "Replacement Cat Ear Headband Band", "Cat Ear Headband Sold As Is", "bulk cat ears"]) {
  check("junk dropped: " + t, () => C.isJunkComp(t, OWN_TITLE) === true);
}
check("clean title not junk (no false hit on 'lotion' / 'bulky')", () => !C.isJunkComp("Cat Ear Headband Lotion Bulky Soft", OWN_TITLE));
check("term kept when our own title has it", () => !C.isJunkComp("Phone Case Only Black", "Glitter Phone Case Only") && C.isJunkComp("Phone Case Only Black", "Glitter Phone Case"));
check("lot terms exempt for our pack (is_pack or 2-Pack title)", () => !C.isJunkComp("Bundle of 2 Cat Ear Headbands", "Cat Ear Headband", { ownIsPack: true }) && !C.isJunkComp("Lot of 2 Cat Ears", "Cat Ear Headband 2-Pack") && C.isJunkComp("Broken Cat Ears", "Cat Ear Headband 2-Pack"));
check("junk removed before stats and counted", () => {
  const p = parse([item("Lot of 5 Cat Ear Headband", 2), item("Cat Ear Headband A", 10), item("Broken Cat Ear Headband", 1), item("Cat Ear Headband B", 12), item("Cat Ear Headband C", 14)]);
  const s = C.summarize(p.rows, OWN_TITLE);
  return s.junk_excluded_count === 2 && s.junk_terms.lot === 1 && s.junk_terms.broken === 1 && s.active_count === 3 && s.landed_median_cents === 1200 && s.raw_count === 5;
});

// --- thin / trim / stats
const clean = (n, base = 10) => Array.from({ length: n }, (_, i) => item("Cat Ear Headband " + String.fromCharCode(65 + i), base + i));
check("4 clean comps = thin_market", () => C.summarize(parse(clean(4)).rows, OWN_TITLE).thin_market === true);
check("5 clean comps = not thin", () => C.summarize(parse(clean(5)).rows, OWN_TITLE).thin_market === false);
check("outlier trimmed from percentiles (after junk filter)", () => {
  const s = C.summarize(parse([...clean(8), item("Cat Ear Headband Gold Plated", 400)]).rows, OWN_TITLE);
  return s.outliers_trimmed === 1 && s.active_count === 9 && s.sample_size === 8 && s.landed_p75_cents < 2000 && s.landed_median_cents === 1350;
});
check("p25/median/p75 interpolated", () => { const s = C.summarize(parse(clean(5)).rows, OWN_TITLE); return s.landed_p25_cents === 1100 && s.landed_median_cents === 1200 && s.landed_p75_cents === 1300; });
check("free_ship_pct over rows with known shipping", () => { const s = C.summarize(parse([item("Cat Ear A", 10), item("Cat Ear B", 10, { ship: [4] }), item("Cat Ear C", 10, { ship: null })]).rows, OWN_TITLE); return s.free_ship_pct === 50; });
check("summarize drops own seller defensively", () => { const rows = parse(clean(5)).rows; rows.push({ ...rows[0], rank: 0, seller: OWN, landed_cents: 1 }); const s = C.summarize(rows, OWN_TITLE, undefined, { ownSeller: OWN }); return s.own_excluded_count === 1 && s.active_count === 5; });
check("top keywords from titleKeywords over clean titles", () => { const s = C.summarize(parse(clean(5)).rows, OWN_TITLE); return s.top_keywords.slice(0, 3).every((w) => ["cat", "ear", "headband"].includes(w)); });

// --- Top-10
check("Top-10 = first 10 clean non-own rows in order; own and junk use no slots", () => {
  const items = [item("Mine Cat Ear", 1, { seller: OWN }), item("Lot of Cat Ears", 1), ...clean(12, 10)];
  const s = C.summarize(parse(items).rows, OWN_TITLE);
  // clean prices 10..21 -> first 10 = 10..19 -> median 14.5
  return s.top10_n === 10 && s.top10_median_landed_cents === 1450 && s.active_count === 12;
});
check("Top-10 respects Best Match rank, not price order", () => {
  const items = [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 1, 2, 3].map((p, i) => item("Cat Ear Headband " + i, p));
  return C.summarize(parse(items).rows, OWN_TITLE).top10_median_landed_cents === 3450;
});
check("top10_median_landed null with fewer than 5 rows", () => { const s = C.summarize(parse(clean(4)).rows, OWN_TITLE); return s.top10_n === 4 && s.top10_median_landed_cents === null; });
check("top10_median_landed set at exactly 5 rows", () => C.summarize(parse(clean(5)).rows, OWN_TITLE).top10_median_landed_cents === 1200);

// --- teardown
check("teardown stats on fixture", () => {
  const items = [
    item("Cat Ear A", 10, { add: 4, trp: true }), item("Cat Ear B", 10, { add: 2, trp: false, ship: [3] }),
    item("Cat Ear C", 10, { add: 0, trp: true }), item("Cat Ear D", 10, { add: 6, trp: false }),
  ];
  const s = C.summarize(parse(items).rows, OWN_TITLE);
  // photos: 5,3,1,7 -> 4 ; trp 2/4 ; free 3/4
  return s.top10_avg_photo_count === 4 && s.top10_top_rated_pct === 50 && s.top10_free_shipping_pct === 75;
});
check("teardown null (not 0) when additionalImages / topRated absent", () => {
  const s = C.summarize(parse(clean(6)).rows, OWN_TITLE);
  return s.top10_avg_photo_count === null && s.top10_top_rated_pct === null && s.top10_free_shipping_pct === 100;
});
check("photo_count null when additionalImages absent; 1 + n when present", () => { const p = parse([item("a", 1), item("b", 1, { add: 3 })]); return p.rows[0].photo_count === null && p.rows[1].photo_count === 4 && p.rows[0].top_rated === null; });

// --- phrases
check("bigram / trigram extraction with 3-of-10 threshold", () => {
  const ph = C.mobilePhrases(["Fluffy Cat Ear Headband Pink", "Cat Ear Headband for Women", "Plush Cat Ear Headband", "Bunny Ears Fluffy Cat"]);
  const m = Object.fromEntries(ph.map((p) => [p.phrase, p.titles_seen]));
  return m["cat ear headband"] === 3 && m["cat ear"] === 3 && m["ear headband"] === 3 && !("fluffy cat" in m) && ph[0].phrase === "cat ear headband";
});
check("punctuation and stop words ignored", () => {
  const ph = C.mobilePhrases(["Cat-Ear, Headband!", "cat ear / headband", "The Cat and Ear Headband"]);
  return ph.some((p) => p.phrase === "cat ear headband" && p.titles_seen === 3) && !ph.some((p) => /\band\b|\bthe\b/.test(p.phrase));
});
check("phrases capped at 8", () => {
  const t = "alpha bravo charlie delta echo foxtrot golf hotel india juliet";
  return C.mobilePhrases([t, t, t]).length === 8;
});
const pad = (n) => "x".repeat(n);
// phrase "cat ear" ends exactly at char 40 vs 41
const t40 = pad(32) + " cat ear";        // 32 + 1 + 7 = 40 chars
const t41 = pad(33) + " cat ear";        // 41 chars
const t41b = pad(32) + " cat ears";      // "ears" cut at fold -> partial word must not count
check("fixture lengths 40 / 41", () => t40.length === 40 && t41.length === 41 && t41b.length === 41);
check("in_first_40 true at 40 characters", () => C.mobilePhrases([t40, t40, t40]).find((p) => p.phrase === "cat ear").in_first_40 === 3);
check("in_first_40 false at 41 characters", () => C.mobilePhrases([t41, t41, t41]).find((p) => p.phrase === "cat ear").in_first_40 === 0);
check("word cut at the fold does not count", () => C.foldText(t41b, 40) === pad(32) + " cat " && C.mobilePhrases([t41b, t41b, t41b]).find((p) => p.phrase === "cat ears").in_first_40 === 0);
check("summarize phrases use Top-10 clean titles only", () => {
  const items = [...Array.from({ length: 10 }, (_, i) => item("Plush Cat Ear Headband " + i, 10)), ...Array.from({ length: 5 }, (_, i) => item("Velvet Bow Clip " + i, 10))];
  const s = C.summarize(parse(items).rows, OWN_TITLE);
  return s.top10_mobile_phrases.some((p) => p.phrase === "plush cat ear" && p.titles_seen === 10) && !s.top10_mobile_phrases.some((p) => p.phrase.includes("velvet"));
});

// --- eligibility
check("eligible listing", () => eq(C.eligibleForComps({ sku: "KK-0100", ebay_listing_id: "1234" }), { eligible: true, reason: null }));
check("do-not-list skipped", () => C.eligibleForComps({ sku: "KK-0005", ebay_listing_id: "1", ebay_do_not_list: true }).reason === "do_not_list");
check("backorder skipped", () => C.eligibleForComps({ sku: "KK-0200", ebay_listing_id: "1", site_only_backorder: true }).reason === "backorder" && C.eligibleForComps({ sku: "KK-0200", ebay_listing_id: "1", blocked_reason: "backorder" }).reason === "backorder");
check("frozen coins skipped (incl. KK-0067 / KK-0069 / KK-0067-0069B)", () => ["KK-0025", "kk-0034", "KK-0034B", "KK-0054", "KK-0067", "KK-0069", "KK-0067-0069B"].every((s) => C.eligibleForComps({ sku: s, ebay_listing_id: "1" }).reason === "frozen_coin"));
check("no listing id skipped", () => C.eligibleForComps({ sku: "KK-0100" }).reason === "no_listing_id" && C.eligibleForComps({}).reason === "no_sku");

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
