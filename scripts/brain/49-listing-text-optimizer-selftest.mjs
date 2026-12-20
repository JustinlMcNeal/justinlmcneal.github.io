#!/usr/bin/env node
// KK Brain plan 49 listing text optimizer -- pure core self-test (phase 3).
// Run: node scripts/brain/49-listing-text-optimizer-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay or model calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "listingTextOptimizeCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOW = Date.parse("2026-12-14T09:00:00Z");
const DAY = 86400000;

// Purity
check("only sibling .ts imports", () => SRC.split("\n").filter((l) => /^\s*import\s/.test(l)).every((l) => /from "\.\/[A-Za-z]+\.ts";$/.test(l)));
check("no Deno, node:, URL imports, fetch, jsr or npm", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));
check("no eBay or model calls", () => !/openai|api\.ebay|chat\/completions|supabase\.from|\.rpc\(/i.test(SRC));

// Constants
check("constants", () => C.TITLE_MAX === 80 && C.MAX_WRITES_PER_NIGHT === 3 && C.DEFAULT_DAILY_CAP === 3 && C.MAX_DAILY_CAP === 5 && C.CHURN_DAYS === 14 && C.REST_DAYS === 14 && C.ACT_TYPE === "ebay_listing_text_auto");

// Fingerprints
check("fingerprint ignores case, spacing, punctuation", () => C.fingerprint("ebay_title", "Koi Fish Lucky Coin") === C.fingerprint("ebay_title", "  koi fish, lucky COIN!! "));
check("fingerprint differs by lever and text", () => C.fingerprint("ebay_title", "a b") !== C.fingerprint("ebay_description", "a b") && C.fingerprint("ebay_title", "a b") !== C.fingerprint("ebay_title", "a c"));
check("sameText strips html", () => C.sameText("<p>Hello  World</p>", "hello world"));

// Title trim
const LONG = "Lucky Koi Fish Brass Pocket Token Good Fortune Gift Charm Wallet Keepsake Feng Shui Decor Extra Words";
check("trimTitle <= 80 on word boundary", () => { const t = C.trimTitle(LONG); return t.length <= 80 && LONG.startsWith(t) && LONG[t.length] === " "; });
check("trimTitle strips URLs", () => !/http|www/.test(C.trimTitle("Nice tote https://x.com/a bag www.foo.com")));
check("trimTitle keeps short", () => C.trimTitle("Short title") === "Short title");

// Eligibility
const base = { sku: "KK-0069", code: "KK-0069", ebay_status: "ACTIVE", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, sellable_qty: 4, has_open_experiment: false, trials: [], live_title: "Koi Coin", recorded_title: null };
check("eligible base", () => C.checkEligibility(base, NOW).ok === true);
check("DNL true refused", () => C.checkEligibility({ ...base, ebay_do_not_list: true }, NOW).reason === "ebay_do_not_list");
check("DNL null fails closed", () => C.checkEligibility({ ...base, ebay_do_not_list: null }, NOW).reason === "do_not_list_unknown");
check("deny code refused even if flag false", () => C.checkEligibility({ ...base, code: "KK-0025" }, NOW).reason === "do_not_list_code");
check("backorder refused", () => C.checkEligibility({ ...base, site_only_backorder: true }, NOW).reason === "site_only_backorder");
check("variation group stays eligible", () => C.checkEligibility({ ...base, ebay_item_group_key: "G1" }, NOW).ok === true);
check("no stock refused", () => C.checkEligibility({ ...base, sellable_qty: 0 }, NOW).reason === "no_stock");
check("inactive refused", () => C.checkEligibility({ ...base, ebay_status: "ended" }, NOW).reason === "not_active");
check("open experiment refused", () => C.checkEligibility({ ...base, has_open_experiment: true }, NOW).reason === "open_experiment");

// Churn
check("churn: forward 5 days ago refused", () => C.checkEligibility({ ...base, trials: [{ kind: "forward", written_at: NOW - 5 * DAY }] }, NOW).reason === "churn_limit");
check("churn: restore does not count", () => C.checkEligibility({ ...base, trials: [{ kind: "restore", written_at: NOW - 1 * DAY }, { kind: "forward", written_at: NOW - 20 * DAY }] }, NOW).ok);
check("churn: 14 days exactly passes", () => !C.withinChurnLimit([{ kind: "forward", written_at: new Date(NOW - 14 * DAY).toISOString() }], NOW));
check("edited_elsewhere refused", () => C.checkEligibility({ ...base, recorded_title: "Our title", live_title: "Someone changed it" }, NOW).reason === "edited_elsewhere");
check("edited_elsewhere passes when equal", () => !C.isEditedElsewhere({ recorded_title: "Our  Title", live_title: "our title" }));
check("champion resting refused", () => C.checkEligibility({ ...base, has_champion: true, next_challenge_at: NOW + DAY }, NOW).reason === "champion_resting");
check("champion due eligible", () => C.checkEligibility({ ...base, has_champion: true, next_challenge_at: NOW - DAY }, NOW).ok);

// Ranking and cap
const ranked = C.rankCandidates([
  { sku: "A", ebay_score: 70, profit_per_unit_90d: 1 },
  { sku: "B", ebay_score: 40, profit_per_unit_90d: 5 },
  { sku: "C", ebay_score: 40, profit_per_unit_90d: 2 },
  { sku: "D", has_champion: true, next_challenge_at: NOW - DAY, ebay_score: 10 },
  { sku: "E", ebay_score: null },
], 10);
check("rank: score asc, then profit asc, nulls last, champions after", () => eq(ranked.map((c) => c.sku), ["C", "B", "A", "E", "D"]));
check("rank limit 3", () => C.rankCandidates([{ sku: "1" }, { sku: "2" }, { sku: "3" }, { sku: "4" }]).length === 3);
check("cap clamp", () => C.clampDailyCap(null) === 3 && C.clampDailyCap(99) === 5 && C.clampDailyCap(-2) === 0 && C.clampDailyCap("4") === 4);
check("write budget", () => C.writeBudget(5, 0) === 3 && C.writeBudget(3, 2) === 1 && C.writeBudget(3, 5) === 0 && C.writeBudget(1, 0) === 1);
check("usage gate", () => C.draftsAllowed(26.2) && !C.draftsAllowed(70) && !C.draftsAllowed(null) && !C.draftsAllowed("x"));

// Lever choice
check("lever: title first", () => C.chooseLever({}) === "ebay_title");
check("lever: description when title champion resting", () => C.chooseLever({ titleChampion: true }) === "ebay_description");
check("lever: title when champion challenge due", () => C.chooseLever({ titleChampion: true, titleChallengeDue: true }) === "ebay_title");
check("lever: description when title refused", () => C.chooseLever({ titleDraftRefused: true }) === "ebay_description");
check("lever: none when both resting", () => C.chooseLever({ titleChampion: true, descriptionChampion: true }) === null);

// Validation
const facts = ["Lucky Koi Fish Coin", "Color: Gold", "Material: Brass", "KK-0069", "Feng Shui good luck token"];
const v = (draft, extra = {}) => C.validateDraft({ lever: "ebay_title", draft, liveText: "Koi Coin", facts, ...extra });
check("valid title passes", () => { const r = v("Lucky Koi Fish Gold Brass Coin Feng Shui Good Luck Token Gift"); return r.ok && r.text.length <= 80 && r.fingerprint.startsWith("ebay_title:"); });
check("long title trimmed to 80", () => { const r = v("Lucky Koi Fish Gold Brass Coin Feng Shui Good Luck Token Gift Wallet Pocket Charm Keepsake Present Idea"); return r.ok && r.text.length <= 80; });
check("empty refused", () => v("   ").reason === "empty");
check("unchanged refused", () => v("koi coin").reason === "unchanged");
check("deny phrase refused", () => v("Heads I Get Tails Gold Coin").reason === "deny_list_wording");
check("IP: licensed character refused", () => v("Pikachu Gold Brass Coin").reason === "ip_risk");
check("IP: genuine Apple refused", () => v("Genuine Apple Gold Brass Charm").reason === "ip_risk");
check("IP: car brand refused", () => v("Toyota Gold Brass Keychain Coin").reason === "ip_risk");
check("IP: military coin refused", () => v("Army Gold Brass Challenge Coin").reason === "ip_risk");
check("IP: replica US coin refused", () => v("Morgan Silver Dollar Replica Coin Gold").reason === "ip_risk");
check("stuffing refused", () => v("Koi Coin Koi Token Koi Charm Gold").reason === "keyword_stuffing");
check("stuffing ok at two", () => v("Koi Coin Gold Koi Brass Token").ok);
check("description stuffing refused", () => C.validateDraft({ lever: "ebay_description", draft: "<p>" + Array(8).fill("lucky koi").join(" ") + " gold brass coin</p>", liveText: "old", facts }).reason === "keyword_stuffing");
check("ALL CAPS refused", () => v("LUCKY Koi Gold Brass Coin").reason === "all_caps");
check("short acronym ok", () => v("Koi Gold Brass Coin XL Gift").reason !== "all_caps");
check("promo refused", () => v("Best Koi Gold Brass Coin").reason === "promotional_claim" && v("L@@K Koi Gold Coin").reason === "promotional_claim");
check("free shipping refused unless true", () => v("Koi Gold Brass Coin Free Shipping").reason === "promotional_claim" && v("Koi Gold Brass Coin Free Shipping", { freeShipping: true }).ok);
check("contact: email refused", () => v("Koi Coin Gold mail me@shop.com").reason === "contact_info");
check("contact: phone refused", () => v("Koi Gold Coin call 555-123-4567").reason === "contact_info");
check("HTML in title refused", () => v("<b>Koi</b> Gold Coin").reason === "html_in_title");
check("description URL stripped not refused", () => { const r = C.validateDraft({ lever: "ebay_description", draft: "<p>Lucky koi gold brass coin. https://evil.example/x</p><script>x()<\/script>", liveText: "old", facts }); return r.ok && !/https|script/i.test(r.text); });
check("accuracy: wrong color refused", () => v("Lucky Koi Silver Brass Coin").detail === "attr:silver");
check("accuracy: wrong material refused", () => v("Lucky Koi Gold Sterling Coin").detail === "attr:sterling");
check("accuracy: invented count refused", () => v("Lucky Koi Gold Brass Coin 3 Pack").reason === "inaccurate");
check("accuracy: real count ok", () => C.validateDraft({ lever: "ebay_title", draft: "Lucky Koi Gold Brass Coin 2 Pack", liveText: "x", facts: [...facts, "2-pack set"] }).ok);
check("lost fingerprint refused", () => { const fp = C.fingerprint("ebay_title", "Lucky Koi Gold Brass Coin"); return v("lucky koi gold brass coin!", { lostFingerprints: [fp] }).reason === "fingerprint_lost"; });
check("same as champion refused", () => { const fp = C.fingerprint("ebay_title", "Lucky Koi Gold Brass Coin"); return v("Lucky Koi Gold Brass Coin", { championFingerprint: fp }).reason === "same_as_champion"; });

// Champion / challenger
const close = (o) => C.decideOnClose({ liveText: "NEW", afterText: "NEW", beforeText: "OLD", nowMs: NOW, ...o });
check("first: revert restores before", () => { const r = close({ verdict: "revert", isChallenger: false }); return r.action === "restore" && r.restoreText === "OLD" && r.recordLost && r.autoRevert; });
check("first: early harm restores", () => close({ verdict: "early_harm", isChallenger: false }).action === "restore");
check("first: revert skipped when edited elsewhere", () => close({ verdict: "revert", isChallenger: false, liveText: "PERSON EDIT" }).action === "skip_restore");
check("first: keep becomes champion, 14-day rest", () => { const r = close({ verdict: "keep", isChallenger: false, trialProfitPerUnit: 4.2 }); return r.action === "champion" && r.championText === "NEW" && r.profitPerUnit === 4.2 && r.nextChallengeAtMs === NOW + 14 * DAY; });
check("first: inconclusive rests 14 days", () => { const r = close({ verdict: "inconclusive", isChallenger: false }); return r.action === "rest" && r.nextChallengeAtMs === NOW + 14 * DAY; });
check("challenger: revert restores champion", () => { const r = close({ verdict: "revert", isChallenger: true, championText: "CHAMP" }); return r.action === "restore" && r.restoreText === "CHAMP"; });
check("challenger: keep but lower profit loses", () => { const r = close({ verdict: "keep", isChallenger: true, championText: "CHAMP", trialProfitPerUnit: 3, championProfitPerUnit: 4 }); return r.action === "restore" && r.restoreText === "CHAMP" && r.recordLost; });
check("challenger: inconclusive lower loses", () => close({ verdict: "inconclusive", isChallenger: true, championText: "CHAMP", trialProfitPerUnit: 1, championProfitPerUnit: 2 }).action === "restore");
check("challenger: keep higher becomes champion", () => { const r = close({ verdict: "keep", isChallenger: true, championText: "CHAMP", trialProfitPerUnit: 5, championProfitPerUnit: 4 }); return r.action === "champion" && r.championText === "NEW"; });
check("challenger: inconclusive not lower rests", () => close({ verdict: "inconclusive", isChallenger: true, championText: "CHAMP", trialProfitPerUnit: 4, championProfitPerUnit: 4 }).action === "rest");
check("challenger: unknown profit fails to champion", () => close({ verdict: "keep", isChallenger: true, championText: "CHAMP", trialProfitPerUnit: null, championProfitPerUnit: 4 }).action === "restore");
check("championDue", () => C.championDue(NOW - 1, NOW) && !C.championDue(NOW + 1, NOW) && !C.championDue(null, NOW));

// Retry, keys, health
check("retry 429/5xx/network twice with backoff", () => C.retryDelayMs(429, 0) === 2000 && C.retryDelayMs(503, 1) === 5000 && C.retryDelayMs(0, 0) === 2000 && C.retryDelayMs(500, 2) === null);
check("no retry on 4xx", () => C.retryDelayMs(400, 0) === null && C.retryDelayMs(401, 0) === null);
check("write dedupe key", () => C.writeDedupeKey("KK-1", "ebay_title", "ebay_title:abc") === "listing-text:KK-1:ebay_title:ebay_title:abc");
check("health key uses eastern date", () => C.healthDedupeKey(Date.parse("2026-12-14T03:00:00Z")) === "listing-text-optimize-fail:2026-12-13");
check("health triggers", () => C.shouldRaiseHealth({ runFailed: true }) && C.shouldRaiseHealth({ readbackFailed: true }) && C.shouldRaiseHealth({ draftFailures: 3 }) && !C.shouldRaiseHealth({ draftFailures: 2 }));
check("eastern hour guard (DST and standard)", () => C.isEasternHour(Date.parse("2026-12-14T09:00:00Z")) && !C.isEasternHour(Date.parse("2026-12-14T08:00:00Z")) && C.isEasternHour(Date.parse("2026-07-14T08:00:00Z")));

// Post-close hardening: added-brand rule
check("brand: adds iPhone refused", () => String(v("Lucky Koi Fish Gold Brass Coin for iPhone Case").reason) === "ip_risk");
check("brand: adds Apple refused", () => v("Lucky Koi Fish Gold Brass Coin Apple Gift").reason === "ip_risk");
check("brand: adds AirTag refused", () => v("Lucky Koi Fish Gold Brass Coin AirTag Holder").reason === "ip_risk");
check("brand: adds AirPods refused", () => v("Lucky Koi Fish Gold Brass Coin AirPods Case").reason === "ip_risk");
check("brand: adds car brand refused", () => v("Lucky Koi Fish Gold Brass Coin BMW Keychain").reason === "ip_risk");
check("brand: adds licensed character refused", () => v("Lucky Koi Fish Gold Brass Coin Pokemon Gift").reason === "ip_risk");
check("brand: genuine + brand refused even if brand was live", () => C.validateDraft({ lever: "ebay_title", draft: "Genuine iPhone Koi Coin Gold Brass", liveText: "iPhone Koi Coin", liveTitle: "iPhone Koi Coin", facts: [...facts, "iPhone"] }).detail === "claim_with_brand:iphone" || C.findAddedBrand("Genuine iPhone Koi Coin", "iPhone Koi Coin") === "claim_with_brand:iphone");
check("brand: authentic + brand refused", () => C.findAddedBrand("Authentic Apple Koi Coin", "Apple Koi Coin") === "claim_with_brand:apple");
check("brand: original + brand refused", () => C.findAddedBrand("Original BMW Koi Coin", "BMW Koi Coin") === "claim_with_brand:car:bmw");
check("brand: term already in live title allowed", () => C.findAddedBrand("iPhone Koi Coin Gold Brass Lucky", "iPhone Koi Coin") === null);
check("brand: no brand passes", () => C.findAddedBrand("Lucky Koi Fish Gold Brass Coin", "Koi Coin") === null);
check("brand: description adding brand refused", () => C.validateDraft({ lever: "ebay_description", draft: "<p>Lucky koi gold brass coin, fits AirPods.</p>", liveText: "old", liveTitle: "Koi Coin", facts }).reason === "ip_risk");
check("brand: description checked against live title, not live description", () => C.findAddedBrand("<p>Lucky koi brass coin fits AirPods</p>", "Koi Coin AirPods case") === null);
// Plan 67 phase 4 (old 9): settle reads the new closed_reason values.
check("plan 67 target_keep -> champion", () => { const r = close({ verdict: "keep", isChallenger: false, closedReason: "target_keep", trialProfitPerUnit: 4 }); return r.action === "champion" && r.championText === "NEW"; });
check("plan 67 target_keep challenger -> champion (data judge already compared)", () => close({ verdict: "keep", isChallenger: true, closedReason: "target_keep", championText: "CHAMP", trialProfitPerUnit: 1, championProfitPerUnit: 9 }).action === "champion");
check("plan 67 neutral_keep -> stays live, not champion, not lost", () => { const r = close({ verdict: "keep", isChallenger: false, closedReason: "neutral_keep" }); const c = close({ verdict: "keep", isChallenger: true, closedReason: "neutral_keep", championText: "CHAMP", trialProfitPerUnit: 1, championProfitPerUnit: 9 }); return r.action === "stay" && r.recordLost === false && c.action === "stay" && c.recordLost === false; });
check("plan 67 neutral_revert -> restored to previous / champion, not lost", () => { const r = close({ verdict: "revert", isChallenger: false, closedReason: "neutral_revert" }); const c = close({ verdict: "revert", isChallenger: true, closedReason: "neutral_revert", championText: "CHAMP" }); return r.action === "restore" && r.restoreText === "OLD" && r.recordLost === false && c.action === "restore" && c.restoreText === "CHAMP" && c.recordLost === false; });
check("plan 67 not_enough_traffic -> neither (stay, not champion, not lost)", () => { const r = close({ verdict: "inconclusive", isChallenger: false, closedReason: "not_enough_traffic" }); return r.action === "stay" && r.recordLost === false; });
check("plan 67 v1 reasons unchanged (window_keep keep -> champion, sample_below_floor inconclusive -> rest)", () => close({ verdict: "keep", isChallenger: false, closedReason: "window_keep" }).action === "champion" && close({ verdict: "inconclusive", isChallenger: false, closedReason: "sample_below_floor" }).action === "rest" && C.dataStopSettle("window_harm") === null);
check("plan 67 retry-against-winner still works (v1 challenger keep with higher profit becomes champion)", () => close({ verdict: "keep", isChallenger: true, championText: "CHAMP", trialProfitPerUnit: 5, championProfitPerUnit: 4 }).action === "champion");
check("plan 67 settle wiring: text settle passes closed_reason and never marks stay / neutral restore as lost", () => { const src = readFileSync(join(ROOT, "supabase", "functions", "_shared", "listingTextOptimize.ts"), "utf8"); return src.includes("closedReason: e.closed_reason") && src.includes('outcome.action === "stay"') && src.includes('outcome.recordLost === false ? "restored"'); });

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
