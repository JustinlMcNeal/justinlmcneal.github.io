#!/usr/bin/env node
// KK Brain plan 50 revive relist -- pure revive rules self-test (phase 3).
// Run: node scripts/brain/50-revive-relist-selftest.mjs
// Imports _shared/brainReviveCore.ts directly (Node 24 type stripping). No network, no DB, no eBay calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "brainReviveCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const NOW = Date.parse("2026-12-14T12:00:00Z");
const iso = (d) => new Date(NOW + d * 86400000).toISOString();
const ALL = { listing_text_auto: true, price_auto: true, ads_auto: true, best_offer_auto: true };
const ctx = (o = {}) => ({ sku: "KK-T50", ebay_price_cents: 2000, cpi: { cost_unknown: false, cpi_cents: 500, cpi_usd: 5, source: "variant_override" }, current_ad_rate: 0.03, bundle_rules: [{ rule_type: "virtual_bundle", is_active: true }], season: null, reviews: [], ...o });
const run = (o = {}) => C.resolveRelistAction({ sku: "KK-T50", now: NOW, sellable_qty: 3, sales: [], cycle_rows: [], ctx: ctx(o.ctx), flags: ALL, ...o, ctx: ctx(o.ctx) });

check("frozen adult coins are never selected", () => ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"].every((s) => C.isFrozenCoin(s) && run({ sku: s }).action === "skip" && run({ sku: s }).reason === "frozen_coin") && !C.isFrozenCoin("KK-0067") && !C.isFrozenCoin("KK-0069") && !C.isFrozenCoin("KK-0067-0069B"));
check("non-coin is not frozen", () => !C.isFrozenCoin("KK-0068"));
check("upstream exclusion (do-not-list/backorder) skips", () => run({ excluded_reason: "ebay_do_not_list" }).action === "skip");

check("season hold before step 1 (out of season)", () => { const a = run({ ctx: { season: { seasonal: true, in_season: false } } }); return a.action === "hold" && a.next_action === "keep_watching" && a.reason === "off_season"; });
check("season unknown for seasonal SKU also holds", () => run({ ctx: { season: { seasonal: true, in_season: null } } }).action === "hold");
check("in-season seasonal SKU proceeds to price step", () => { const a = run({ ctx: { season: { seasonal: true, in_season: true } } }); return a.action === "start_step" && a.lever === "price"; });

check("checklist order kept, season removed", () => JSON.stringify(C.relistChecklist().map((s) => s.lever)) === JSON.stringify(["price", "bundle", "image", "title", "ads", "ship_offer", "supplier"]));
check("first step is price via plan 54", () => { const a = run(); return a.action === "start_step" && a.step === 1 && a.route.route === "plan54_price_auto_apply" && a.route.price_lever === "ebay_price"; });
check("price flag off keeps proposal", () => { const a = run({ flags: { listing_text_auto: true } }); return a.action === "start_step" && a.route.route === "proposal_only" && a.route.reason === "price_auto_off"; });
check("title routes to plan 49 when flag on", () => C.routeForLever("title", ALL).route === "plan49_listing_auto" && C.routeForLever("title", {}).route === "proposal_only");
check("ads and best offer route to plan 54", () => C.routeForLever("ads", ALL).price_lever === "ebay_ads" && C.routeForLever("best_offer", ALL).price_lever === "ebay_best_offer");
check("bundle and image stay proposals", () => C.routeForLever("bundle", ALL).route === "proposal_only" && C.routeForLever("images", ALL).reason === "image_apply_unavailable");

check("waiting proposal is not a try", () => C.countAppliedTries([{ lever: "price", status: "proposed" }]) === 0);
check("applied statuses count; cancelled/expired/skipped do not", () => C.countAppliedTries([
  { lever: "price", status: "active" }, { lever: "title", status: "kept" }, { lever: "ads", status: "reverted" }, { lever: "ship_offer", status: "inconclusive" },
  { lever: "bundle", status: "cancelled" }, { lever: "image", status: "skipped" }, { lever: "price", status: "expired" },
]) === 4);
check("not-applied flag excludes a row", () => !C.isAppliedTry({ status: "reverted", policy_flags: { applied: false } }));

check("open proposal of matching lever is activated through optimizer", () => { const a = run({ cycle_rows: [{ id: "e1", lever: "price", status: "proposed", revive_step: "1", started_at: iso(-2) }] }); return a.action === "start_step" && a.match_id === "e1"; });
check("open active experiment waits", () => run({ cycle_rows: [{ id: "e1", lever: "price", status: "active", revive_step: "1", started_at: iso(-2) }] }).action === "wait");
check("open proposal with flag off waits (no try)", () => { const a = run({ flags: {}, cycle_rows: [{ id: "e1", lever: "price", status: "proposed", revive_step: "1" }] }); return a.action === "wait" && a.reason === "proposal_waiting" && a.tried_count === 0; });
check("gate: different lever open blocks", () => C.openExperimentGate([{ lever: "title", status: "proposed" }], "price").blocked);
check("gate: two open rows block", () => C.openExperimentGate([{ lever: "price", status: "proposed" }, { lever: "price", status: "proposed" }], "price").blocked);
check("gate: relaunch row blocks", () => C.openExperimentGate([{ lever: "price", status: "proposed", relaunch_week: true }], "price").reason === "open_relaunch_week");

check("graduation on non-cancelled sale", () => run({ sales: [{ sold_at: iso(-3) }] }).action === "graduate");
check("cancelled sale does not graduate", () => run({ sales: [{ sold_at: iso(-3), refund_status: "full" }] }).action !== "graduate");
check("keep with no sale waits 14 days", () => { const a = run({ cycle_rows: [{ lever: "price", status: "kept", revive_step: "1", closed_at: iso(-5) }] }); return a.action === "wait" && a.reason === "keep_no_sale_wait"; });
check("after 14 days, keep continues to next lever", () => { const a = run({ cycle_rows: [{ lever: "price", status: "kept", revive_step: "1", closed_at: iso(-15) }] }); return a.action === "start_step" && a.lever === "image" && a.route.route === "proposal_only" && a.tried_count === 1; });

check("image proposal ages out as image_apply_unavailable, not a try", () => {
  const a = run({ cycle_rows: [{ lever: "price", status: "reverted", revive_step: "1", closed_at: iso(-20) }, { lever: "image", status: "cancelled", closed_reason: "aged_out", revive_step: "3", closed_at: iso(-1) }] });
  return a.action === "start_step" && a.lever === "title" && a.tried_count === 1 && a.skips.some((s) => s.reason === "image_apply_unavailable");
});

const exhausted = (lastPriceStatus) => [
  { lever: "price", status: lastPriceStatus, revive_step: "1", closed_at: iso(-60) },
  { lever: "image", status: "cancelled", closed_reason: "aged_out", revive_step: "3", closed_at: iso(-50) },
  { lever: "title", status: "cancelled", closed_reason: "owner_dismissed", revive_step: "4", closed_at: iso(-40) },
  { lever: "ads", status: "skipped", closed_reason: "no_margin", revive_step: "5", closed_at: iso(-30) },
  { lever: "ship_offer", status: "skipped", closed_reason: "x", revive_step: "6", closed_at: iso(-20) },
];
check("propose_end needs at least one applied try", () => run({ cycle_rows: exhausted("reverted") }).action === "propose_end");
check("no applied try -> keep watching, never propose_end", () => { const a = run({ cycle_rows: exhausted("skipped") }); return a.action === "keep_watching" && a.reason === "no_applied_try"; });
check("revive core names no end/withdraw API", () => !/withdrawOffer|endItem|EndFixedPriceItem|deleteOffer|deleteInventoryItem/.test(SRC));

check("idempotent action key per SKU per lever per pass", () => C.reviveActionKey("KK-1", "images", "2026-12-14") === "revive:KK-1:image:2026-12-14" && C.reviveActionKey("KK-1", "image", "2026-12-14") === C.reviveActionKey("KK-1", "images", "2026-12-14"));
check("rank worst score first, SKU tie-break, cap 5", () => {
  const r = C.rankReviveCandidates([{ sku: "B", ebay_score: 10 }, { sku: "A", ebay_score: 10 }, { sku: "C", ebay_score: 2 }, { sku: "D" }, { sku: "E", ebay_score: 50 }, { sku: "F", ebay_score: 1 }]);
  return JSON.stringify(r.map((x) => x.sku)) === JSON.stringify(["F", "C", "A", "B", "E"]);
});
check("stockout waits", () => run({ sellable_qty: 0 }).action === "wait");

// ---- Phase 4: revive pass wiring (source checks; no network) ----
const RV = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainRevive.ts"), "utf8");
const PU = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
const CA = readFileSync(join(ROOT, "js", "admin", "brain", "crewAutomations.js"), "utf8");
check("pass skips frozen coins", () => /isFrozenCoin\(p\.code\)/.test(RV) && /"frozen_coin"/.test(RV));
check("pass holds seasonal SKU before step 1", () => /seasonHold\(/.test(RV) && /"season_hold"/.test(RV));
check("pass routes steps via routeForLever with flags", () => (RV.match(/routeForLever\(/g) || []).length >= 2);
check("matching proposal uses plan 45 gate", () => /openExperimentGate\(/.test(RV));
check("handoffs share cap and action key", () => /reviveActionKey\(/.test(RV) && /used >= cap/.test(RV));
check("dry run never calls handoff", () => /if \(dryRun\) continue;\r?\n\s*await callHandoff/.test(RV));
check("smoke runs never hand off", () => /const handoff = isTest \? null/.test(RV));
check("health dedupe revive-fail:<date>", () => /"revive-fail:" \+ easternDateKey\(now\)/.test(RV));
check("revive pass names no end/withdraw API", () => !/withdrawOffer|endItem|EndFixedPriceItem|deleteOffer|deleteInventoryItem|end_item/.test(RV));
check("pulse passes flags + handoff, cap 5", () => /runRevivePass\(service, \{ dryRun, includeTest, cap: 5, flags: reviveFlags, handoff: reviveHandoff \}\)/.test(PU));
check("pulse title -> listing_auto, others -> price_auto_apply", () => /plan49_listing_auto"\s*\? await callListingAuto/.test(PU) && /callPriceAutoApply\(supabaseUrl, supabaseServiceKey, cronSecret, \{ \.\.\.body, channel: "ebay", lever: h\.route\.price_lever \}/.test(PU));
check("pulse flags need kill switch on", () => /acts_enabled === true/.test(PU) && /ebay_listing_text_auto === true/.test(PU) && /ebay_best_offer_optimize_auto === true/.test(PU));
check("pulse writes revive health on failure", () => /writeReviveFailHealth\(service/.test(PU) && /revive_health: reviveHealth/.test(PU));
check("crew catalog lists plan 50", () => /plan: "08, 50"/.test(CA));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
