#!/usr/bin/env node
// KK Brain plan 65 true $2 profit floor -- pure helper + price/score rules.
// Run: node scripts/brain/65-true-profit-floor-selftest.mjs
// Imports shared TS via Node type stripping. No network, no eBay, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FLOOR_PATH = join(ROOT, "supabase", "functions", "_shared", "brainPriceFloor.ts");
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimizeCore.ts");
const EXP_PATH = join(ROOT, "supabase", "functions", "_shared", "brainExperimentCore.ts");
const FLOOR_SRC = readFileSync(FLOOR_PATH, "utf8").replace(/\r\n/g, "\n");
const CORE_SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const F = await import(pathToFileURL(FLOOR_PATH).href);
const C = await import(pathToFileURL(CORE_PATH).href);
const O = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimize.ts")).href);
const E = await import(pathToFileURL(EXP_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

check("floor helper stays pure", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(FLOOR_SRC));
check("core import is still only brainPriceFloor", () => {
  const imports = CORE_SRC.split("\n").filter((l) => /^\s*import\s/.test(l));
  return imports.length === 1 && /from "\.\/brainPriceFloor\.ts"/.test(imports[0]);
});

check("product CPI yogurt default 1.91", () => Math.abs(F.orderLineCpiUsd(1.32, null, 10) - 1.91) < 0.02);
check("Yellow override CPI is 3.29", () => F.orderLineCpiUsd(1.32, 329, 10) === 3.29);
check("conservative landed uses max variant override", () => {
  const landed = F.conservativeLandedUsd({ unit_cost: 1.32, weight_g: 10 }, [
    { unit_cost_override_cents: null, is_active: true },
    { unit_cost_override_cents: 329, is_active: true },
    { unit_cost_override_cents: 156, is_active: true },
  ]);
  return landed === 3.29;
});
check("missing cost refuses", () => F.conservativeLandedUsd({ unit_cost: null, weight_g: 10 }, []) === null);
check("paid label beats cheaper weight estimate", () => F.conservativeLabelUsd(10, 5.97, null) === 5.97);
check("last paid label beats a cheaper paid average", () => F.conservativeLabelUsd(60, 6.53, 8.62) === 8.62);
check("estimate used when no paid label", () => F.conservativeLabelUsd(10, null, null) === 4.85);
check("zero paid label ignored", () => F.conservativeLabelUsd(10, 0, 0) === 4.85);
check("missing label refuses", () => F.conservativeLabelUsd(null, null, null) === null && F.conservativeLabelUsd(0, null, null) === null);

const YELLOW = { channel: "ebay", landedUsd: 3.29, labelUsd: 5.97, adPct: 10, weightG: 10 };
const CHEAP = { channel: "ebay", landedUsd: 1.91, labelUsd: 4.85, adPct: 10, weightG: 10 };
check("min margin is max($2, 10% landed)", () => C.minMarginUsd(3.29) === 2 && C.minMarginUsd(25) === 2.5);
check("KK-0059 Yellow $12.35 fails the conservative floor", () => {
  const fl = C.checkFloor(1235, YELLOW);
  return fl.ok === false && fl.reason === "below_floor" && fl.floorCents > 1235;
});
check("cheap product CPI stack is not allowed to pass Yellow", () => {
  const cheapOk = C.checkFloor(1235, CHEAP).ok;
  const conservative = C.checkFloor(1235, YELLOW).ok;
  return cheapOk === true && conservative === false;
});
check("missing label refuses", () => C.hardFloorCents({ channel: "ebay", landedUsd: 3.29, adPct: 10 }) === null);
check("site floor still uses site fees and the $2 bar", () => {
  const site = C.hardFloorCents({ channel: "site", landedUsd: 3.29, labelUsd: 5.97, weightG: 10 });
  const ebay = C.hardFloorCents(YELLOW);
  return site != null && ebay != null && site < ebay && C.minMarginUsd(3.29) === 2;
});

check("capped under-floor raise may still sit under the floor", () => {
  const floor = { landedUsd: 4.71, labelUsd: 6.21, weightG: 210 };
  const raise = O.validateTarget({ lever: "ebay_price", value: 1538, live: 1399, livePriceCents: 1399, liveAdPct: 10, floor });
  const lower = O.validateTarget({ lever: "ebay_price", value: 1300, live: 1399, livePriceCents: 1399, liveAdPct: 10, floor });
  return raise.ok === true && raise.reason === "raise" && lower.ok === false && lower.code === "below_floor";
});
check("under-floor price raises toward the floor", () => {
  const t = C.priceTarget({ channel: "ebay", priceCents: 1235, units90: 1, profitPerUnit90: 5.57, floor: YELLOW });
  return t.action === "raise" && t.reason === "under_floor" && t.newPriceCents > 1235 && t.newPriceCents - 1235 <= Math.max(1, Math.floor(1235 * 0.1));
});
check("thin profit holds price", () => {
  const floor = C.hardFloorCents({ channel: "ebay", landedUsd: 3, labelUsd: 4.85, adPct: 0 });
  const t = C.priceTarget({ channel: "ebay", priceCents: floor + 50, units90: 0, profitPerUnit90: 1.2, floor: { channel: "ebay", landedUsd: 3, labelUsd: 4.85, adPct: 0 } });
  return t.action === "hold" && t.reason === "thin_profit";
});
check("zero units does not lower a healthy price", () => {
  const t = C.priceTarget({ channel: "ebay", priceCents: 2500, units90: 0, profitPerUnit90: 4, floor: { channel: "ebay", landedUsd: 3, labelUsd: 4.85, adPct: 0 } });
  return t.action === "hold";
});
check("Best Offer refuse below floor", () => {
  const f = C.hardFloorCents(YELLOW);
  return C.bestOfferTerms(1235, YELLOW).ok === false || (f != null && 1235 < f);
});

check("complete with label $0 is not settled for scoring", () => E.ebayLabelKnown("complete", 0) === false && E.ebayLabelKnown("complete", null) === false);
check("complete with a paid label is settled", () => E.ebayLabelKnown("complete", 597) === true);
check("pending finance stays unsettled even with a label", () => E.ebayLabelKnown("pending", 597) === false);
check("keep cannot fire on negative labeled profit per unit", () => C.judge({ baselinePpu: -1, trialPpu: -0.2, settledUnits: 2, windowClosed: true }) === "restore");
check("ads still lower when profit per unit is under $2", () => {
  const d = C.adDecision({ currentPct: 6, priceCents: 2500, profitPerUnit90: 1, adCost90Usd: 1, advertisedProfit90Usd: 10, trafficEvidence: true, exposureSumPct: 246, exposureBaselinePct: 246, floor: { landedUsd: 3, labelUsd: 4.85 } });
  return d.action === "set" && d.newPct === 4;
});

// Phase 3: price and ads rules (strict).
const HEALTHY = { channel: "ebay", landedUsd: 3, labelUsd: 4.85, adPct: 0 };
check("p3 under-floor step = min(10% of price, distance to floor)", () => {
  const f = C.hardFloorCents(YELLOW);
  const far = C.priceTarget({ channel: "ebay", priceCents: 1235, units90: 0, profitPerUnit90: null, floor: YELLOW });
  const near = C.priceTarget({ channel: "ebay", priceCents: f - 5, units90: 0, profitPerUnit90: -1, floor: YELLOW });
  return far.action === "raise" && far.newPriceCents === 1235 + Math.min(123, f - 1235)
    && near.action === "raise" && near.newPriceCents === f;
});
check("p3 thin profit with sold-below evidence does not lower", () => {
  const f = C.hardFloorCents(HEALTHY);
  const t = C.priceTarget({ channel: "ebay", priceCents: f + 300, units90: 3, profitPerUnit90: 1.5, recentSoldCents: f + 100, floor: HEALTHY });
  return t.action === "hold" && t.reason === "thin_profit";
});
check("p3 zero units with thin or missing profit never lowers", () => {
  const f = C.hardFloorCents(HEALTHY);
  const a = C.priceTarget({ channel: "ebay", priceCents: f + 400, units90: 0, profitPerUnit90: 0.5, floor: HEALTHY });
  const b = C.priceTarget({ channel: "ebay", priceCents: f + 400, units90: 0, profitPerUnit90: null, floor: HEALTHY });
  return a.action === "hold" && b.action === "hold";
});
check("p3 above-floor raise needs sold-price evidence", () => {
  const t = C.priceTarget({ channel: "ebay", priceCents: 2500, units90: 2, profitPerUnit90: 4, floor: HEALTHY });
  return t.action === "hold" && t.reason === "no_signal";
});
check("p3 sold-above raise clamped to 10%", () => {
  const t = C.priceTarget({ channel: "ebay", priceCents: 2500, units90: 2, profitPerUnit90: 4, recentSoldCents: 4000, floor: HEALTHY });
  return t.action === "raise" && t.newPriceCents === 2750;
});
check("p3 Best Offer refuses when list price is under the floor", () => {
  const o = C.bestOfferTerms(1235, YELLOW);
  return o.ok === false && o.enabled === false && o.autoAcceptCents === null && o.reason === "floor_too_close";
});
check("p3 Best Offer accept/decline at or above floor", () => {
  const f = C.hardFloorCents({ ...HEALTHY, adPct: 0 });
  const o = C.bestOfferTerms(2500, HEALTHY);
  return o.ok && o.autoDeclineCents >= f && o.autoAcceptCents >= f && o.autoAcceptCents < 2500
    && C.offerTermsValid({ autoAcceptCents: f - 1, autoDeclineCents: null }, 2500, f) === false
    && C.offerTermsValid({ autoAcceptCents: 2400, autoDeclineCents: f - 1 }, 2500, f) === false;
});
check("p3 ads lower to off when profit thin at low rate", () => {
  const d = C.adDecision({ currentPct: 2, priceCents: 2500, profitPerUnit90: 0.5, trafficEvidence: true, exposureSumPct: 10, exposureBaselinePct: 10, floor: { landedUsd: 3, labelUsd: 4.85 } });
  return d.action === "remove" && d.newPct === 0;
});
// Phase 4: label-known eBay scoring (loader maps complete + label $0 -> label_pending).
const EXP_SRC = readFileSync(EXP_PATH.replace("brainExperimentCore.ts", "brainExperiment.ts"), "utf8");
check("loader reads label cost and marks unlabeled rows pending", () =>
  /shippo_label_cost_cents/.test(EXP_SRC) && /ebayLabelKnown\(/.test(EXP_SRC) && /"label_pending"/.test(EXP_SRC));
check("paid-label loader reads average and last paid", () => {
  const src = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainPaidLabel.ts"), "utf8");
  return /v_brain_label_cost/.test(src) && /v_ebay_order_profit/.test(src) && /loadPaidLabelBySku/.test(src)
    && /from "node:/.test(src) === false;
});
check("floor callers load last paid labels", () => {
  const files = ["priceOfferOptimize.ts", "brainSellerOffer.ts", "bundleListingCreate.ts", "brainQtyMultiBuyAuto.ts"];
  const pulse = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
  return files.every((f) => /loadPaidLabelBySku/.test(readFileSync(join(ROOT, "supabase", "functions", "_shared", f), "utf8")))
    && /loadPaidLabelBySku/.test(pulse);
});
check("ebayProfitWindow scores via loadWindowOrders", () => {
  const src = readFileSync(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimize.ts"), "utf8");
  const i = src.indexOf("export async function ebayProfitWindow");
  return i >= 0 && /loadWindowOrders\(/.test(src.slice(i, i + 600));
});
const T0 = Date.parse("2026-12-01T00:00:00Z"), DAY = 86400000;
const ord = (id, dayOff, fs, profit, units = 1) => ({ order_id: id, ordered_at: T0 + dayOff * DAY, finance_status: fs, product_codes: ["KK-0059"], units, profit_cents: profit });
const J = (orders, extra = {}) => E.judgeExperiment({ sku: "KK-0059", started_at: T0, window_ends_at: T0 + 14 * DAY, now: T0 + 20 * DAY, baseline_units_per_day: 0.1, baseline_profit_per_unit_cents: 300, orders, thin_extended: true, ...extra });
check("unlabeled complete order ignored in profit window", () => {
  const bl = E.baselineFromOrders ? E.baselineFromOrders("KK-0059", [ord("a", 2, "label_pending", 557)], T0, T0 + 14 * DAY) : null;
  const j = J([ord("a", 2, "label_pending", 557)]);
  return j.metrics_after.window_units === 0 && j.metrics_after.unsettled_orders === 1 && (!bl || bl.baseline_units === 0);
});
check("one unlabeled sale is not a win (even with CTR lift)", () => {
  const j = J([ord("a", 2, "label_pending", 557)], { ctr: { ctr_before: 0.01, ctr_after: 0.05, impressions_after: 100000 } });
  return j.outcome !== "keep";
});
check("labeled loss is not kept", () => {
  const j = J([ord("a", 2, "complete", -40), ord("b", 3, "complete", -40), ord("c", 4, "complete", -40)]);
  return j.outcome !== "keep" && E.keepBlockedByLabel(-40, 0) === true;
});
check("labeled positive sales can still keep", () => {
  const j = J([ord("a", 2, "complete", 400), ord("b", 3, "complete", 400), ord("c", 4, "complete", 400)]);
  return j.outcome === "keep";
});

// ---- Phase 5: floor callers use the conservative helper ----
const SH = (n) => join(ROOT, "supabase", "functions", "_shared", n);
const rd = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const LCD = await import(pathToFileURL(SH("brainListingCreateDraft.ts")).href);
const BLC = await import(pathToFileURL(SH("bundleListingCreateCore.ts")).href);
const SS = await import(pathToFileURL(SH("brainSiteSensors.ts")).href);
const SAFE_SRC = rd(join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts"));
const POO_SRC = rd(SH("priceOfferOptimize.ts"));
check("p5 channel brief: no product-only landedFromProduct; loadConservativeFloor feeds the floor", () =>
  !/landedFromProduct/.test(POO_SRC) && /const floorLoad = await loadConservativeFloor\(service, product\)/.test(POO_SRC));
check("p5 brain-safe-act price preview/confirm + 4 listing-create sites pass conservative landed/label", () =>
  (SAFE_SRC.match(/loadConservativeFloor\(service, product/g) || []).length >= 6 && (SAFE_SRC.match(/landed: floor(Pass)?Load\.landedUsd/g) || []).length >= 4);
check("p5 seller offer / multi-buy / bundle loaders use conservative landed + label", () =>
  ["brainSellerOffer.ts", "brainQtyMultiBuyAuto.ts", "bundleListingCreate.ts"].every((f) => { const s = rd(SH(f)); return /conservativeLandedUsd\(/.test(s) && /conservativeLabelUsd\(/.test(s); }));
const draftBase = { product: { code: "KK-0059", unit_cost: 1.32, weight_g: 10, ebay_do_not_list: false, primary_image_url: "https://x/y.jpg" }, priceCents: 1235, adRate: 0.10, policy: { allowed: true, blocks: [], warns: [] }, backorderBlocked: false };
check("p5 listing draft: Yellow landed 3.29 + label 5.97 refuses $12.35", () => LCD.buildListingDraft({ ...draftBase, landed: 3.29, label: 5.97 }).refusals.includes("floor_refused"));
check("p5 listing draft: same inputs clear at $15.20", () => !LCD.buildListingDraft({ ...draftBase, priceCents: 1520, landed: 3.29, label: 5.97 }).refusals.includes("floor_refused"));
check("p5 listing draft: explicit null landed refuses (missing cost)", () => LCD.buildListingDraft({ ...draftBase, priceCents: 3000, landed: null }).refusals.includes("missing_landed_cost"));
check("p5 bundle pack label is max(estimate, paid) and bar is max($2, 10% landed)", () => {
  const m = (code) => ({ code, qty: 1, landedUsd: 1, labelUsd: 4.85, weightG: 50, singlePriceCents: 1000 });
  // A $1.00 paid pack label never undercuts the $4.85 weight estimate: pack profit 14.44, not 18.29.
  const w = BLC.checkWorth({ packPriceCents: 2500, members: [m("A"), m("B")], packLabelUsd: 1.00, adPct: 0 });
  return w.ok === true && Math.abs(w.packProfitUsd - 14.44) < 0.02 && /Math\.max\(PROFIT_BAR_USD, minMarginUsd\(/.test(rd(SH("bundleListingCreateCore.ts")));
});
check("p5 site fire sale uses landed CPI (supplier ship) and label", () => {
  const bare = SS.fireSaleProfitCents(10, 2, 20, 0);
  const landed = SS.fireSaleProfitCents(10, F.conservativeLandedUsd({ unit_cost: 2, weight_g: 100 }, []), 20, F.conservativeLabelUsd(100));
  return landed < bare - 485 && /conservativeLandedUsd\(p, p\.product_variants\)/.test(rd(SH("brainSiteSensors.ts"))) && /conservativeLandedUsd\(product, product\.product_variants\)/.test(rd(SH("brainSiteActCore.ts")));
});
check("p5 adult coins still refused, sellable coins allowed", () => C.isProtectedCoinListing(null, "KK-0025") && C.isProtectedCoinListing(null, "KK-0054") && !C.isProtectedCoinListing(null, "KK-0067") && !C.isProtectedCoinListing(null, "KK-0069"));
console.log((failed ? "FAILED " : "ok ") + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
