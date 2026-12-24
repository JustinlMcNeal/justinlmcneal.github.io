// Best Offer floor guard selftest (pure, no DB, no eBay). Run: node scripts/brain/best-offer-floor-guard-selftest.mjs
import { guardBestOfferOnPriceChange } from "../../supabase/functions/_shared/bestOfferFloorGuard.ts";
import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " :: " + JSON.stringify(detail) : "")); }
}
const money = (v) => ({ value: v, currency: "USD" });
const c = (t, k) => (t && t[k] ? Math.round(parseFloat(t[k].value) * 100) : null);

// 1) KK-0032 exact scenario
const kk = guardBestOfferOnPriceChange({
  existingPriceCents: 899,
  newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("7.99"), autoDeclinePrice: money("7.98") },
});
ok("KK-0032: adjusted", kk.adjusted === true, kk);
ok("KK-0032: stays enabled", kk.bestOfferTerms?.bestOfferEnabled === true, kk);
ok("KK-0032: auto-accept raised to 10.74 (< 11.13)", c(kk.bestOfferTerms, "autoAcceptPrice") === 1074, kk.bestOfferTerms);
ok("KK-0032: auto-decline raised to 10.24", c(kk.bestOfferTerms, "autoDeclinePrice") === 1024, kk.bestOfferTerms);
ok("KK-0032: accept < new price and decline < accept", c(kk.bestOfferTerms, "autoAcceptPrice") < 1113 && c(kk.bestOfferTerms, "autoDeclinePrice") < c(kk.bestOfferTerms, "autoAcceptPrice"), kk.bestOfferTerms);
console.log("KK-0032 result:", JSON.stringify(kk));

// 2) explicit caller terms untouched
const ex = guardBestOfferOnPriceChange({
  existingPriceCents: 899, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("7.99"), autoDeclinePrice: money("7.98") },
  explicitBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: "7.99" },
});
ok("explicit bestOfferTerms: untouched", ex.adjusted === false && ex.reason === "caller_supplied_best_offer_terms", ex);

// 3) disabled untouched
const dis = guardBestOfferOnPriceChange({ existingPriceCents: 899, newPriceCents: 1113, existingBestOfferTerms: { bestOfferEnabled: false } });
ok("bestOfferEnabled false: untouched", dis.adjusted === false, dis);
const none = guardBestOfferOnPriceChange({ existingPriceCents: 899, newPriceCents: 1113, existingBestOfferTerms: undefined });
ok("no bestOfferTerms: untouched", none.adjusted === false, none);

// 4) price unchanged
const same = guardBestOfferOnPriceChange({
  existingPriceCents: 1113, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("7.99"), autoDeclinePrice: money("7.98") },
});
ok("price unchanged: untouched", same.adjusted === false, same);

// 5) price lowered, thresholds still valid
const low = guardBestOfferOnPriceChange({
  existingPriceCents: 1200, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("10.75"), autoDeclinePrice: money("10.25") },
});
ok("price lowered, valid thresholds: untouched", low.adjusted === false, low);

// 6) price lowered, auto-accept >= new price -> clamp
const clamp = guardBestOfferOnPriceChange({
  existingPriceCents: 1200, newPriceCents: 1000,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("11.50"), autoDeclinePrice: money("10.50") },
});
ok("price lowered, accept >= new price: clamped", clamp.adjusted === true && c(clamp.bestOfferTerms, "autoAcceptPrice") === 965 && c(clamp.bestOfferTerms, "autoDeclinePrice") === 964 && c(clamp.bestOfferTerms, "autoDeclinePrice") < 1000, clamp);

// 7) raise, existing accept already above safe level and < new price: preserve accept
const keep = guardBestOfferOnPriceChange({
  existingPriceCents: 1000, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("11.00"), autoDeclinePrice: money("10.50") },
});
ok("raise, already-safe thresholds: untouched", keep.adjusted === false, keep);

// 8) only auto-accept set
const onlyA = guardBestOfferOnPriceChange({
  existingPriceCents: 899, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("8.50") },
});
ok("only auto-accept: raised, no decline added", onlyA.adjusted === true && c(onlyA.bestOfferTerms, "autoAcceptPrice") === 1074 && c(onlyA.bestOfferTerms, "autoDeclinePrice") === null, onlyA);

// 9) only auto-decline set
const onlyD = guardBestOfferOnPriceChange({
  existingPriceCents: 899, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoDeclinePrice: money("7.98") },
});
ok("only auto-decline: raised, no accept added", onlyD.adjusted === true && c(onlyD.bestOfferTerms, "autoDeclinePrice") === 1024 && c(onlyD.bestOfferTerms, "autoAcceptPrice") === null, onlyD);

// 10) neither set
const neither = guardBestOfferOnPriceChange({
  existingPriceCents: 899, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true },
});
ok("neither set: safe auto-decline added, no auto-accept", neither.adjusted === true && c(neither.bestOfferTerms, "autoDeclinePrice") === 1024 && c(neither.bestOfferTerms, "autoAcceptPrice") === null, neither);

// 11) minOfferFloorCents lifts thresholds
const fl = guardBestOfferOnPriceChange({
  existingPriceCents: 899, newPriceCents: 1113,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("7.99"), autoDeclinePrice: money("7.98") },
  minOfferFloorCents: 1090,
});
ok("minOfferFloorCents: accept lifted to floor, decline below accept", c(fl.bestOfferTerms, "autoAcceptPrice") === 1090 && c(fl.bestOfferTerms, "autoDeclinePrice") === 1089, fl);

// 12) tiny price stays valid
const tiny = guardBestOfferOnPriceChange({
  existingPriceCents: 3, newPriceCents: 4,
  existingBestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: money("0.02"), autoDeclinePrice: money("0.01") },
});
ok("tiny price: accept < price, decline < accept", !tiny.adjusted || (c(tiny.bestOfferTerms, "autoAcceptPrice") < 4 && (c(tiny.bestOfferTerms, "autoDeclinePrice") == null || c(tiny.bestOfferTerms, "autoDeclinePrice") < c(tiny.bestOfferTerms, "autoAcceptPrice"))), tiny);

// 13) wiring present in update_offer
const src = readFileSync(new URL("../../supabase/functions/ebay-manage-listing/index.ts", import.meta.url), "utf8");
ok("index.ts imports guard", src.includes('from "../_shared/bestOfferFloorGuard.ts"'));
ok("index.ts calls guard in update_offer", src.includes("guardBestOfferOnPriceChange({") && src.includes("appliedPriceUpdate && bestOfferTerms === undefined"));
ok("index.ts returns bestOfferAutoAdjusted", src.includes("bestOfferAutoAdjusted: bestOfferGuardApplied"));
// 14) regression: update_offer must declare minOfferFloorCents (dropped by 54c025e -> ReferenceError)
const uoStart = src.indexOf('if (action === "update_offer")');
const uoDecl = uoStart >= 0 ? src.slice(uoStart, src.indexOf(';', uoStart) + 1) : '';
ok('update_offer destructures minOfferFloorCents from body', /const \{[^}]*\bminOfferFloorCents\b[^}]*\} = body;/.test(uoDecl), uoDecl);

console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
