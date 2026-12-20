#!/usr/bin/env node
// KK Brain plan 54 price, ads, and Best Offer optimizer -- pure rules self-test (phase 3).
// Run: node scripts/brain/54-price-ads-offer-optimizer-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay calls, no model.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimizeCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOW = Date.parse("2026-12-14T11:15:00Z");
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

// Purity
const imports = SRC.split("\n").filter((l) => /^\s*import\s/.test(l));
check("only import is ./brainPriceFloor.ts", () => imports.length === 1 && /from "\.\/brainPriceFloor\.ts"/.test(imports[0]));
check("no Deno, node:, URL imports, fetch, jsr, npm, model", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(|openai|anthropic|xai/i.test(SRC));

// Constants
check("levers", () => eq(C.LEVERS, ["ebay_price", "ebay_ads", "ebay_best_offer", "site_price"]));
check("daily caps price3 ads2 offer2 site2, nightly 3", () => eq(C.DAILY_CAPS, { ebay_price: 3, ebay_ads: 2, ebay_best_offer: 2, site_price: 2 }) && C.NIGHTLY_WRITE_CAP === 3);
check("flags (amazon separate)", () => C.LEVER_FLAG.site_price === "site_price_optimize_auto" && C.AMAZON_FLAG === "amazon_price_optimize_auto" && !Object.values(C.LEVER_FLAG).includes("amazon_price_optimize_auto"));
check("experiment levers", () => C.EXPERIMENT_LEVER.ebay_best_offer.lever === "ship_offer" && C.EXPERIMENT_LEVER.site_price.platform === "site" && C.EXPERIMENT_LEVER.ebay_ads.lever === "ads");
check("protected ids", () => eq([...C.PROTECTED_CAMPAIGN_IDS], []) && eq([...C.PROTECTED_PROMOTION_IDS], ["1616568917307", "1616568972607"]));

// Floor
const FL = { channel: "ebay", landedUsd: 3, labelUsd: 4.85, adPct: 0 };
check("min margin max($2, 10% landed)", () => C.minMarginUsd(3) === 2 && C.minMarginUsd(25) === 2.5);
check("hard floor eBay = (margin+0.40+label+landed)/(1-0.1325-ad)", () => C.hardFloorCents(FL) === Math.ceil(((2 + 0.4 + 4.85 + 3) / (1 - 0.1325)) * 100 - 1e-9));
check("ad raises floor", () => C.hardFloorCents({ ...FL, adPct: 8 }) > C.hardFloorCents(FL));
check("floor leaves >= min margin at floor price", () => { const f = C.hardFloorCents(FL); const p = f / 100; return p * (1 - 0.1325) - 0.4 - 4.85 - 3 >= 2 - 0.005; });
check("missing landed refuses", () => C.hardFloorCents({ ...FL, landedUsd: null }) === null && C.checkFloor(2000, { ...FL, landedUsd: null }).reason === "missing_landed");
check("missing label (no weight) refuses", () => C.hardFloorCents({ channel: "ebay", landedUsd: 3 }) === null && C.checkFloor(2000, { channel: "ebay", landedUsd: 3 }).reason === "missing_label");
check("weight estimate used when label missing", () => C.hardFloorCents({ channel: "ebay", landedUsd: 3, weightG: 100 }) === C.hardFloorCents(FL));
check("below floor refused, at floor ok", () => { const f = C.hardFloorCents(FL); return !C.checkFloor(f - 1, FL).ok && C.checkFloor(f, FL).ok; });
check("site floor has no eBay FVF", () => C.hardFloorCents({ ...FL, channel: "site" }) < C.hardFloorCents(FL));

// Eligibility
const base = { sku: "KK-0100", channel: "ebay", active: true, priceCents: 1999, qty: 3, doNotList: false, backorder: false, siteOnly: false, listingId: "123", openExperiment: false, lastTextChangeAt: null, lastLeverChangeAt: {}, campaignIds: [], promotionIds: [] };
check("eligible base", () => C.eligibility(base, true, NOW).eligible);
check("flag off", () => C.eligibility(base, false, NOW).reasons.includes("flag_off"));
check("DNL true skipped", () => C.eligibility({ ...base, doNotList: true }, true, NOW).reasons.includes("do_not_list"));
check("DNL null fails closed", () => C.eligibility({ ...base, doNotList: null }, true, NOW).reasons.includes("do_not_list"));
check("backorder skipped", () => C.eligibility({ ...base, backorder: true }, true, NOW).reasons.includes("backorder"));
check("site-only skipped on eBay", () => C.eligibility({ ...base, siteOnly: true }, true, NOW).reasons.includes("backorder"));
check("backorder skipped on site", () => C.eligibility({ ...base, channel: "site", backorder: true, doNotList: true }, true, NOW).reasons.includes("backorder"));
check("site ignores DNL", () => C.eligibility({ ...base, channel: "site", doNotList: true, listingId: null }, true, NOW).eligible);
check("no listing/offer id", () => C.eligibility({ ...base, listingId: null, offerId: null }, true, NOW).reasons.includes("no_listing"));
check("no stock", () => C.eligibility({ ...base, qty: 0 }, true, NOW).reasons.includes("no_stock"));
check("coordination: open experiment (plan 49 title) skipped", () => C.eligibility({ ...base, openExperiment: true }, true, NOW).reasons.includes("open_experiment"));
check("coordination: unknown experiment state fails closed", () => C.eligibility({ ...base, openExperiment: null }, true, NOW).reasons.includes("open_experiment"));
check("coordination: text change 3 days ago skipped", () => C.eligibility({ ...base, lastTextChangeAt: daysAgo(3) }, true, NOW).reasons.includes("recent_text_change"));
check("text change 8 days ago ok", () => C.eligibility({ ...base, lastTextChangeAt: daysAgo(8) }, true, NOW).eligible);
check("adult coin SKU skipped", () => C.eligibility({ ...base, sku: "KK-0025" }, true, NOW).reasons.includes("protected_promo"));
check("sellable coin listing not skipped", () => !C.eligibility({ ...base, listingId: "377636106571", sku: "KK-0067" }, true, NOW).reasons.includes("protected_promo"));
check("protected promotion skipped", () => C.eligibility({ ...base, promotionIds: ["1616568972607"] }, true, NOW).reasons.includes("protected_promo"));
check("other campaign ok", () => C.eligibility({ ...base, campaignIds: ["999"] }, true, NOW).eligible);

// Churn
check("churn: price changed 5 days ago", () => C.leverInChurn({ ...base, lastLeverChangeAt: { ebay_price: daysAgo(5) } }, "ebay_price", NOW));
check("churn: 15 days ago clear", () => !C.leverInChurn({ ...base, lastLeverChangeAt: { ebay_price: daysAgo(15) } }, "ebay_price", NOW));
check("churn is per lever", () => !C.leverInChurn({ ...base, lastLeverChangeAt: { ebay_price: daysAgo(5) } }, "ebay_ads", NOW));
check("unparseable timestamp fails closed", () => C.leverInChurn({ ...base, lastLeverChangeAt: { ebay_ads: "garbage" } }, "ebay_ads", NOW));

// Ranking
check("rank: score, then ppu, then due champions; resting champions dropped", () => {
  const list = [
    { ...base, sku: "A", score: 50, profitPerUnit90: 5 }, { ...base, sku: "B", score: 10, profitPerUnit90: 9 },
    { ...base, sku: "C", score: 10, profitPerUnit90: 1 }, { ...base, sku: "D", score: 1, champion: true, nextChallengeAt: daysAgo(1) },
    { ...base, sku: "E", score: 0, champion: true, nextChallengeAt: daysAgo(-3) },
  ];
  return eq(C.rankCandidates(list, NOW).map((x) => x.sku), ["C", "B", "A", "D"]);
});

// Caps
check("nightly cap 3", () => !C.capAllows("ebay_price", { writesTonight: 3, perLeverToday: {} }));
check("lever daily cap", () => !C.capAllows("ebay_ads", { writesTonight: 1, perLeverToday: { ebay_ads: 2 } }) && C.capAllows("ebay_price", { writesTonight: 1, perLeverToday: { ebay_price: 2 } }));

// Price
const PF = { channel: "ebay", landedUsd: 3, labelUsd: 4.85, adPct: 0 };
check("price hold: no units or thin profit", () => { const t = C.priceTarget({ channel: "ebay", priceCents: 2000, units90: 0, profitPerUnit90: 0, floor: PF }); return t.action === "hold" && t.reason === "thin_profit"; });
check("price hold when profit under $2 even with a lower sold price", () => { const t = C.priceTarget({ channel: "ebay", priceCents: 2000, units90: 2, profitPerUnit90: 1.5, recentSoldCents: 1500, floor: PF }); return t.action === "hold" && t.reason === "thin_profit"; });
check("price raise toward sold price, capped at 10%", () => { const t = C.priceTarget({ channel: "ebay", priceCents: 2000, units90: 4, profitPerUnit90: 4, recentSoldCents: 2600, floor: PF }); return t.action === "raise" && t.newPriceCents === 2200; });
check("price raise small distance", () => C.priceTarget({ channel: "ebay", priceCents: 2000, units90: 4, profitPerUnit90: 4, recentSoldCents: 2050, floor: PF }).newPriceCents === 2050);
check("under-floor price raises toward floor", () => { const f = C.hardFloorCents(PF); const t = C.priceTarget({ channel: "ebay", priceCents: f - 20, units90: 0, profitPerUnit90: 0, floor: PF }); return t.action === "raise" && t.reason === "under_floor" && t.newPriceCents === f; });
check("price at floor holds when profit is thin", () => { const f = C.hardFloorCents(PF); const t = C.priceTarget({ channel: "ebay", priceCents: f, units90: 0, profitPerUnit90: 0, floor: PF }); return t.action === "hold" && t.reason === "thin_profit"; });
check("price missing landed holds", () => C.priceTarget({ channel: "ebay", priceCents: 2000, units90: 0, profitPerUnit90: 0, floor: { ...PF, landedUsd: null } }).reason === "floor_refused");
check("move cap <= 10% always", () => { for (const p of [199, 999, 2000, 5555]) { const t = C.priceTarget({ channel: "ebay", priceCents: p, units90: 4, profitPerUnit90: 4, recentSoldCents: 1, floor: { ...PF, landedUsd: 0, labelUsd: 0 } }); if (Math.abs(t.newPriceCents - p) > Math.max(1, Math.floor(p * 0.1))) return false; } return true; });

// Ads
const AF = { landedUsd: 3, labelUsd: 4.85 };
const ad = (o) => C.adDecision({ currentPct: 6, priceCents: 2500, profitPerUnit90: 5, adCost90Usd: 1, advertisedProfit90Usd: 10, trafficEvidence: true, exposureSumPct: 246, exposureBaselinePct: 246, floor: AF, ...o });
check("ad lower when ppu < $2", () => { const d = ad({ profitPerUnit90: 1 }); return d.action === "set" && d.newPct === 4 && d.route === "set_listing_ad"; });
check("ad lower when ad cost > advertised profit", () => ad({ adCost90Usd: 20, advertisedProfit90Usd: 10 }).newPct === 4);
check("ad lower below 2 -> remove_listing_ad rate 0", () => { const d = ad({ currentPct: 3, profitPerUnit90: 1 }); return d.action === "remove" && d.newPct === 0 && d.route === "remove_listing_ad"; });
check("ad 13% existing is lowered, never raised", () => ad({ currentPct: 13, profitPerUnit90: 1 }).newPct === 11 && ad({ currentPct: 13 }).action === "hold");
check("ad raise +2 within cap", () => { const d = ad({ currentPct: 6 }); return d.action === "set" && d.newPct === 8; });
check("ad cap: 9% not raised above 10", () => ad({ currentPct: 9 }).action === "hold" && ad({ currentPct: 8 }).newPct === 10);
check("ad raise needs traffic evidence", () => ad({ trafficEvidence: false }).reason === "no_traffic_evidence");
check("ad exposure cap holds", () => ad({ exposureSumPct: 270, exposureBaselinePct: 246 }).reason === "exposure_cap" && ad({ exposureSumPct: 268, exposureBaselinePct: 246 }).action === "set");
check("ad no baseline fails closed", () => ad({ exposureBaselinePct: null }).reason === "no_exposure_baseline");
check("ad raise refused when floor fails at new rate", () => ad({ priceCents: 1100 }).reason === "floor_at_new_rate");
check("ad adult coin never changed", () => ad({ sku: "KK-0034", profitPerUnit90: 0 }).reason === "protected_promo");
check("ad sellable coin can change", () => ad({ sku: "KK-0069", profitPerUnit90: 0 }).reason !== "protected_promo");
check("never a 0 bid on set_listing_ad", () => !C.validAdWrite("set_listing_ad", 0) && C.validAdWrite("remove_listing_ad", 0) && C.validAdWrite("set_listing_ad", 4));

// Best Offer
check("offer terms at/above floor and below list", () => { const f = C.hardFloorCents(PF); const t = C.bestOfferTerms(2500, PF); return t.ok && t.autoAcceptCents >= f && t.autoAcceptCents < 2500 && t.autoDeclineCents === f && t.autoDeclineCents < t.autoAcceptCents && C.offerTermsValid(t, 2500, f); });
check("offer floor too close refuses", () => { const f = C.hardFloorCents(PF); return C.bestOfferTerms(f, PF).reason === "floor_too_close"; });
check("offer terms below floor invalid", () => !C.offerTermsValid({ autoAcceptCents: 900, autoDeclineCents: 800 }, 2500, 1100));

// Lever choice
const ctx = (o) => ({ flags: { ebay_price: true, ebay_ads: true, ebay_best_offer: true, site_price: true }, caps: { writesTonight: 0, perLeverToday: {} }, awayMode: false, nowMs: NOW, ...o });
const PT = { action: "lower", newPriceCents: 1900, floorCents: 1200, reason: "x" };
check("lever: ad lower first", () => C.chooseLever(base, ctx({ adDecision: { action: "set", newPct: 4, route: "set_listing_ad", reason: "lower" }, priceTarget: PT })) === "ebay_ads");
check("lever: price next", () => C.chooseLever(base, ctx({ adDecision: null, priceTarget: PT })) === "ebay_price");
check("lever: price in churn -> best offer", () => C.chooseLever({ ...base, lastLeverChangeAt: { ebay_price: daysAgo(2) } }, ctx({ priceTarget: PT, bestOfferOk: false })) === "ebay_best_offer");
check("lever: flag off -> null", () => C.chooseLever(base, ctx({ flags: {}, priceTarget: PT })) === null);
check("lever: away mode allows only best offer", () => C.chooseLever(base, ctx({ awayMode: true, priceTarget: PT, bestOfferOk: false })) === "ebay_best_offer" && C.chooseLever(base, ctx({ awayMode: true, priceTarget: PT })) === null);
check("lever: protected adult coin never price or ads", () => C.chooseLever({ ...base, sku: "KK-0025" }, ctx({ priceTarget: PT, adDecision: { action: "set", newPct: 4, route: "set_listing_ad", reason: "lower" } })) === null);
check("lever: site uses site_price only", () => C.chooseLever({ ...base, channel: "site" }, ctx({ priceTarget: PT })) === "site_price");
check("lever: cap reached -> null", () => C.chooseLever(base, ctx({ caps: { writesTonight: 3, perLeverToday: {} }, priceTarget: PT })) === null);

// Channel separation
check("eBay price never writes products.price", () => !C.channelSeparated("ebay_price", { price: 19.99 }) && !C.channelSeparated("ebay_price", { ebay_price_cents: 1999, price: 19.99 }) && C.channelSeparated("ebay_price", { ebay_price_cents: 1999 }));
check("site price never writes ebay_price_cents", () => !C.channelSeparated("site_price", { ebay_price_cents: 1999 }) && C.channelSeparated("site_price", { price: 19.99 }));
check("empty patch refused", () => !C.channelSeparated("ebay_ads", {}));

// Fingerprints and lost values
check("fingerprint stable and normalized", () => C.writeFingerprint(" kk-0100 ", "ebay_price", 1999) === C.writeFingerprint("KK-0100", "ebay_price", 1999.0) && C.writeFingerprint("KK-0100", "ebay_ads", 4) === "KK-0100|ebay_ads|4.00");
check("duplicate write detected", () => C.isDuplicateWrite("KK-0100|ebay_price|1999", ["x", "KK-0100|ebay_price|1999"]) && !C.isDuplicateWrite("KK-0100|ebay_price|1998", ["KK-0100|ebay_price|1999"]));
check("lost value refused", () => C.isLostValue([{ lever: "ebay_price", value: 1899 }], "ebay_price", 1899) && !C.isLostValue([{ lever: "ebay_price", value: 1899 }], "ebay_ads", 1899));
check("offer fingerprint", () => C.writeFingerprint("A", "ebay_best_offer", { enabled: true, autoAcceptCents: 2200, autoDeclineCents: 1500 }) === "A|ebay_best_offer|1/2200/1500");

// Judge, restore, champion
check("judge keep when above baseline", () => C.judge({ baselinePpu: 2, trialPpu: 3, settledUnits: 2, windowClosed: true }) === "keep");
check("judge restore when profit falls", () => C.judge({ baselinePpu: 3, trialPpu: 2, settledUnits: 2, windowClosed: true }) === "restore");
check("judge restore on negative even mid-window", () => C.judge({ baselinePpu: 1, trialPpu: -0.5, settledUnits: 1, windowClosed: false }) === "restore");
check("judge restore on revert / early harm", () => C.judge({ baselinePpu: 1, trialPpu: 5, settledUnits: 3, windowClosed: false, revert: true }) === "restore" && C.judge({ baselinePpu: 1, trialPpu: null, settledUnits: 0, windowClosed: false, earlyHarm: true }) === "restore");
check("judge pending mid-window", () => C.judge({ baselinePpu: 1, trialPpu: 2, settledUnits: 1, windowClosed: false }) === "pending");
check("judge no settled sales at close restores", () => C.judge({ baselinePpu: 1, trialPpu: null, settledUnits: 0, windowClosed: true }) === "restore");
check("restore only if live equals written", () => C.canRestore("ebay_price", 1900, 1900) && !C.canRestore("ebay_price", 1950, 1900));
check("champion keep rests 14 days", () => { const o = C.championOutcome(false, "keep", NOW); return o.champion === "new" && o.nextChallengeAt === new Date(NOW + 14 * 86400000).toISOString(); });
check("challenger loses -> restore champion, record lost", () => { const o = C.championOutcome(true, "restore", NOW); return o.restoreTo === "champion" && o.recordLost && o.champion === "keep_old"; });
check("first trial loses -> restore previous, record lost", () => { const o = C.championOutcome(false, "restore", NOW); return o.restoreTo === "previous" && o.recordLost; });

// Retry and health
check("retry 429/5xx up to 2 more with backoff", () => C.retryDelayMs(1, 429) === 1000 && C.retryDelayMs(2, 503) === 2000 && C.retryDelayMs(3, 503) === null);
check("no retry on 4xx", () => C.retryDelayMs(1, 400) === null && C.retryDelayMs(1, 401) === null);
check("health dedupe key", () => C.healthDedupeKey("2026-12-14") === "price-optimize-fail:2026-12-14");


// Post-close hardening: coin listings protected by listing id / SKU; promotion ids normalized; shared campaign not blanket-protected
check("coin: adult SKUs protected, sellable coins are not", () => C.SHARED_COIN_CAMPAIGN_ID === "168415840017" && eq([...C.PROTECTED_COIN_SKUS], ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"]) && C.PROTECTED_COIN_LISTING_IDS.length === 0);
check("coin: adult SKU KK-0025 refused", () => C.eligibility({ ...base, sku: "KK-0025" }, true, NOW).reasons.includes("protected_promo"));
check("coin: adult pack KK-0034B refused", () => C.isProtectedCoinListing(null, "kk-0034b"));
check("coin: elephant SKU not protected", () => !C.eligibility({ ...base, sku: "KK-0067" }, true, NOW).reasons.includes("protected_promo"));
check("coin: lucky set SKU not protected", () => !C.isProtectedCoinListing(null, "kk-0067-0069b"));
check("coin: other listing not protected", () => !C.isProtectedCoinListing("377730091138", "KK-0031") && !C.isProtectedCoinListing("377636106571", "KK-0067"));
check("coin: shared campaign id alone does not protect other listings", () => !C.isProtected({ campaignIds: ["168415840017"], promotionIds: [], listingId: "377730091138", sku: "KK-0031" }));
check("coin: nonexistent old campaign ids protect nothing", () => !C.isProtected({ campaignIds: ["4743005716017"], promotionIds: [] }));
check("promo: bare id normalizes to @EBAY_US", () => C.normalizePromotionId("1616568917307") === "1616568917307@EBAY_US" && C.normalizePromotionId("1616568917307@EBAY_US") === "1616568917307@EBAY_US");
check("promo: bare protected promotion still matches", () => C.isProtected({ promotionIds: ["1616568972607"] }) && C.isProtected({ promotionIds: ["1616568917307@EBAY_US"] }));
check("promo: unrelated promotion not protected", () => !C.isProtected({ promotionIds: ["9999@EBAY_US"] }));

// Plan 67 phase 4 (old 9): settle reads the new closed_reason values (closePlan in priceOfferOptimize.ts).
const P67 = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimize.ts")).href);
const cp = (o) => P67.closePlan({ verdict: "keep", isChallenger: false, trialPpu: 3, championPpu: null, nowMs: NOW, ...o });
check("plan 67 target_keep -> champion", () => cp({ closedReason: "target_keep" }).action === "champion" && cp({ closedReason: "target_keep", isChallenger: true, trialPpu: 1, championPpu: 9 }).action === "champion");
check("plan 67 neutral_keep -> stays live, not champion, not lost", () => { const r = cp({ closedReason: "neutral_keep" }); return r.action === "stay" && r.recordLost === false; });
check("plan 67 neutral_revert -> restored (previous, or champion for a challenger), not lost", () => { const r = cp({ verdict: "revert", closedReason: "neutral_revert" }); const c = cp({ verdict: "revert", isChallenger: true, closedReason: "neutral_revert" }); return r.action === "restore" && r.restoreTo === "previous" && r.recordLost === false && c.action === "restore" && c.restoreTo === "champion" && c.recordLost === false; });
check("plan 67 not_enough_traffic -> neither (stay)", () => { const r = cp({ verdict: "inconclusive", closedReason: "not_enough_traffic" }); return r.action === "stay" && r.recordLost === false; });
check("plan 67 v1 reasons unchanged + retry-against-winner still works", () => cp({ closedReason: "window_keep" }).action === "champion" && cp({ verdict: "revert", closedReason: "window_harm" }).recordLost === true && cp({ isChallenger: true, trialPpu: 5, championPpu: 4 }).action === "champion" && cp({ isChallenger: true, trialPpu: 2, championPpu: 4 }).action === "restore" && C.dataStopSettle("sample_below_floor") === null);
check("plan 67 settle wiring: price settle passes closed_reason and handles stay", () => { const src = readFileSync(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimize.ts"), "utf8"); return src.includes("readbackFails, e.closed_reason)") && src.includes('plan.action === "stay"') && src.includes('plan.recordLost === false ? "restored"'); });

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("brain_price_ads_offer_optimizer_core_selftest_passed");
