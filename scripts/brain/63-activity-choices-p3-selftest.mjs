#!/usr/bin/env node
// KK Brain plan 63 (activity choices) phase 3 self-test: writers, quiet sensors, autofill, ads pause/restore,
// under-$2 rows, choice paths and 14-day snooze. Run: node scripts/brain/63-activity-choices-p3-selftest.mjs
// Node 24 runs the pure .ts cores natively. No network, no DB, no deploy. Exits 1 on any failure.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const SH = join(FN, "_shared");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

const C = await import(pathToFileURL(join(SH, "brainChoiceCore.ts")).href);
const H = await import(pathToFileURL(join(SH, "holdAutofillCore.ts")).href);
const A = await import(pathToFileURL(join(SH, "adsOosPauseCore.ts")).href);
const L = await import(pathToFileURL(join(SH, "listingCreateAfterReceiveCore.ts")).href);
const B = await import(pathToFileURL(join(SH, "bundleListingCreateCore.ts")).href);
const F = await import(pathToFileURL(join(SH, "brainPriceFloor.ts")).href);
const K = await import(pathToFileURL(join(ROOT, "js", "admin", "brain", "activityChoiceKind.js")).href);

let failed = 0, passed = 0;
const groups = {};
function check(group, name, fn) {
  groups[group] = groups[group] || { pass: 0, fail: 0 };
  try {
    const r = fn();
    if (r === false) throw new Error("assertion false");
    passed++; groups[group].pass++; console.log("ok   [" + group + "] " + name);
  } catch (e) {
    failed++; groups[group].fail++; console.log("FAIL [" + group + "] " + name + ": " + (e && e.message ? e.message : e));
  }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || "") + " got " + JSON.stringify(a) + " want " + JSON.stringify(b)); return true; };
const NOW = Date.parse("2026-12-16T23:00:00Z");
const DAY = 86_400_000;

// ---------------------------------------------------------------- no second live proposal (one live row per issue)
const row = (day, title) => ({
  dedupe_key: day + ":under-2-KK-0020", theme: "price_draft", severity: "warn", sku: "KK-0020", title, detail: "d " + day,
  payload: { item_id: "under-2-KK-0020", snooze_key: "KK-0020|under_2" }, created_for_date: day,
});
check("live-row", "issue key strips the date", () => eq(C.issueKeyForRow(row("2026-12-16", "t")), "under-2-KK-0020"));
check("live-row", "first pass inserts", () => {
  const p = C.planLiveIssueWrites([row("2026-12-15", "a")], new Map(), new Date(NOW).toISOString());
  return eq([p.inserts.length, p.updates.length], [1, 0]);
});
check("live-row", "next day's sensor pass updates the open row, inserts no second live proposal", () => {
  const live = new Map([["under-2-KK-0020", { issue_key: "under-2-KK-0020", decision_id: "d1", notification_id: "n1", title: "a", detail: "d 2026-12-15", payload: {}, ts: "2026-12-15T12:00:00Z" }]]);
  const p = C.planLiveIssueWrites([row("2026-12-16", "b")], live, new Date(NOW).toISOString());
  eq([p.inserts.length, p.updates.length], [0, 1]);
  eq(p.updates[0].decision_id, "d1"); eq(p.updates[0].notification_id, "n1");
  eq(p.updates[0].bell_patch.title, "b");
  eq(p.updates[0].bell_patch.payload.history[0].title, "a", "history keeps prior value");
  return eq(p.updates[0].decision_patch.ts, new Date(NOW).toISOString());
});
check("live-row", "same issue twice in one pass -> one row", () => {
  const p = C.planLiveIssueWrites([row("2026-12-16", "a"), row("2026-12-16", "a")], new Map(), "x");
  return eq(p.inserts.length, 1);
});
check("live-row", "history capped at 10", () => {
  const hist = Array.from({ length: 12 }, (_, i) => ({ title: "h" + i }));
  const live = new Map([["under-2-KK-0020", { issue_key: "under-2-KK-0020", decision_id: "d1", notification_id: "n1", title: "old", detail: "x", payload: { history: hist } }]]);
  return eq(C.planLiveIssueWrites([row("2026-12-16", "new")], live, "x").updates[0].bell_patch.payload.history.length, 10);
});
check("live-row", "pulse store writes proposals only for inserts and applies live updates (no delete)", () => {
  const s = read("supabase/functions/brain-ebay-pulse/index.ts");
  if (!/logStoreProposals\(service, proposalRows\)/.test(s)) throw new Error("store proposals not limited to inserts");
  if (!/applyLiveUpdates\(service, choice\.plan\.updates\)/.test(s)) throw new Error("live updates not applied");
  const c = read("supabase/functions/_shared/brainChoice.ts");
  return !/\.delete\(/.test(c) && !/\.delete\(/.test(read("supabase/functions/_shared/brainChoiceCore.ts"));
});
check("live-row", "listing-create, pack, season and parcel holds refresh the open row", () => {
  return /refreshOpenBell\(service, \{\s*theme: LISTING_CREATE_THEME/.test(read("supabase/functions/brain-safe-act/index.ts")) &&
    /payload->>item_id", i\.packKey/.test(read("supabase/functions/_shared/bundleListingCreate.ts")) &&
    /payload->>season_slug", b\.slug/.test(read("supabase/functions/_shared/brainSeasonMode.ts")) &&
    /refreshOpenBell\(service, \{\s*theme: PARCEL_NOT_RECEIVED_THEME/.test(read("supabase/functions/brain-ebay-pulse/index.ts"));
});

// ---------------------------------------------------------------- quiet writers for already-auto levers
const bell = (id, theme, severity = "warn") => ({ dedupe_key: "2026-12-16:" + id, theme, severity, payload: { item_id: id } });
check("quiet", "fire-sale candidate, shop-wide multi-buy, shop-wide under-$2, ads-at-0 note are dropped", () => {
  const r = C.applyQuiet([bell("site-fire-sale-KK-0001", "site_profit"), bell("multi-buy-low", "multi_buy"), bell("multi-buy-ok", "multi_buy", "info"), bell("soft-profit-batch", "soft_profit"), bell("ads-oos-KK-0009", "ads", "action")]);
  return eq([r.proposals.length, r.status.length, r.dropped.length], [0, 0, 5]);
});
check("quiet", "revive-quiet, qty mismatch, coupon counts, nothing-fillable become status rows (no proposal)", () => {
  const r = C.applyQuiet([bell("revive-KK-0003", "revive"), bell("stock-over-live-KK-0002", "stock_sync", "action"), bell("stock-raise-summary", "stock_sync", "info"), bell("site-coupon-usage", "site_coupon"), bell("restock-parcel", "restock", "warn")]);
  eq([r.proposals.length, r.status.length], [0, 5]);
  return r.status.every((s) => s.payload.status_event === true && s.payload.propose_only === true);
});
check("quiet", "real choices pass through (per-SKU under-$2, season tilt, fillable parcel, propose-end)", () => {
  const r = C.applyQuiet([bell("under-2-KK-0020", "price_draft"), bell("season-tilt", "season_tilt"), bell("restock-parcel", "restock", "action"), bell("revive-propose-end:KK-1:c", "revive", "action")]);
  return eq(r.proposals.length, 4);
});
check("quiet", "shop-wide soft-profit note no longer emitted by the sensor", () => !/id: "soft-profit-batch"/.test(read("supabase/functions/_shared/brainPulseSensors.ts")));

// ---------------------------------------------------------------- autofill
check("autofill", "KK-0029 weight uses product grams (no guess)", () => {
  const w = H.fillWeight({ productWeightG: 85, variantWeightsG: [10], peerWeightsG: [500, 600] });
  return eq([w.value, w.guess], [85, null]);
});
check("autofill", "missing weight uses the HEAVIER peer weight (>=2 peers), logged as a guess", () => {
  const w = H.fillWeight({ productWeightG: null, variantWeightsG: [], peerWeightsG: [40, 120, 90] });
  return eq([w.value, w.guess.source, w.guess.peers], [120, "peer_weight_heaviest", 3]);
});
check("autofill", "one peer is not enough -> hold stays", () => eq(H.fillWeight({ productWeightG: 0, peerWeightsG: [50] }), null));
check("autofill", "missing cost uses the HIGHER peer cost", () => {
  const c = H.fillLandedCost({ knownUsd: null, peerCostsUsd: [1.1, 2.4, 1.8] });
  return eq([c.value, c.guess.source], [2.4, "peer_cost_highest"]);
});
check("autofill", "real cost always wins over peers (never invents a cheaper cost)", () => eq(H.fillLandedCost({ knownUsd: 0.5, peerCostsUsd: [3, 4] }).value, 0.5));
check("autofill", "cheaper guess refused: floor fails after the (higher) cost guess -> floor_refused hold", () => {
  const priceCents = 499;
  const plan = H.planHoldAutofill({
    code: "KK-0045", name: "Cute keychain", ebayStatus: "", doNotList: false, realPhotos: 3, stock: 4,
    productWeightG: 30, knownLandedUsd: null, peerCostsUsd: [1.5, 4.2],
    floorOkAfterFill: (landed, w) => F.evaluatePriceFloor({ priceCents, adPct: 0, landed, weightG: w }).refused !== true,
  });
  return eq([plan.action, plan.reason, plan.guesses[0].value], ["hold", "floor_refused", 4.2]);
});
check("autofill", "floor clears with the conservative guess -> fill with every guess logged", () => {
  const plan = H.planHoldAutofill({
    code: "KK-0045", name: "Cute keychain", doNotList: false, realPhotos: 3, stock: 4, productWeightG: 30,
    knownLandedUsd: null, peerCostsUsd: [1.5, 2.0],
    aspects: { Type: ["Keychain"] }, missingAspects: ["Theme"], peerAspects: [{ Theme: ["Animals"] }, { Theme: ["Animals"] }, { Theme: ["Cartoon"] }],
    floorOkAfterFill: (landed, w) => F.evaluatePriceFloor({ priceCents: 1299, adPct: 0, landed, weightG: w }).refused !== true,
  });
  eq(plan.action, "fill");
  eq(plan.aspects.Theme, ["Animals"]);
  return /landed_cost_usd=2 \(peer_cost_highest, 2 peers\)/.test(H.guessSummary(plan.guesses));
});
check("autofill", "Brand is never guessed (no invented Unbranded)", () => {
  const s = H.fillSpecifics({ aspects: {}, missing: ["Brand"], peerAspects: [{ Brand: ["Unbranded"] }, { Brand: ["Unbranded"] }] });
  return eq(s.stillMissing, ["Brand"]);
});
check("autofill", "DNL refused: KK-0005 refuses do_not_list even though its cost could be guessed", () => {
  const plan = H.planHoldAutofill({ code: "KK-0005", name: "x", doNotList: true, realPhotos: 3, stock: 5, productWeightG: 20, knownLandedUsd: null, peerCostsUsd: [1, 2] });
  return eq([plan.action, plan.reason], ["refuse", "do_not_list"]);
});
check("autofill", "every DO-NOT-LIST SKU refuses (KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033, KK-0005)", () => {
  for (const code of ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033", "KK-0005"]) {
    const p = H.planHoldAutofill({ code, doNotList: true, realPhotos: 3, stock: 5 });
    if (p.action !== "refuse") throw new Error(code + " not refused");
  }
  return true;
});
check("autofill", "null do-not-list flag fails closed", () => eq(H.refusalFor({ code: "KK-1", doNotList: null, realPhotos: 1, stock: 1 }), "do_not_list"));
check("autofill", "frozen coins / Lucky Set, backorder, IP, no photo, 0 stock refuse", () => {
  eq(H.refusalFor({ code: "KK-0025", doNotList: false, realPhotos: 1, stock: 1 }), "frozen_coin");
  eq(H.refusalFor({ code: "KK-9", name: "Heads I Get Tail coin", doNotList: false, realPhotos: 1, stock: 1 }), "frozen_coin");
  eq(H.refusalFor({ code: "KK-0067", name: "Lucky Set coin", doNotList: false, realPhotos: 1, stock: 1 }), null);
  eq(H.refusalFor({ code: "KK-9", doNotList: false, backorder: true, realPhotos: 1, stock: 1 }), "backorder");
  eq(H.refusalFor({ code: "KK-9", doNotList: false, ipRisk: true, realPhotos: 1, stock: 1 }), "ip_risk");
  eq(H.refusalFor({ code: "KK-9", doNotList: false, realPhotos: 0, stock: 1 }), "no_real_photo");
  return eq(H.refusalFor({ code: "KK-0035", doNotList: false, realPhotos: 2, stock: 0 }), "no_stock");
});
check("autofill", "listing already active -> skip create", () => eq(H.planHoldAutofill({ code: "KK-0009", ebayStatus: "active", doNotList: false, realPhotos: 1, stock: 3 }).action, "skip"));
check("autofill", "plan 52 gate refuses do_not_list before a missing cost", () => {
  const g = L.evaluateGate({ name: "Thing", weight_g: 20, landedCost: null, photoUrls: ["https://x/real.jpg"], ebay_do_not_list: true });
  return eq(g.reason, "do_not_list");
});
check("autofill", "safe-act listing_create_auto refuses before autofill and threads guesses to preview/confirm", () => {
  const s = read("supabase/functions/brain-safe-act/index.ts");
  return /if \(refusal\) return await skip\("refused_" \+ refusal/.test(s) && /handleListingCreatePreview\(service, previewBody, autofill\)/.test(s) &&
    /withAutofill\(product, auto\?\.autofill\)/.test(s) && /autofill_guesses/.test(s);
});
check("autofill", "same-item pack with 3 variants is not held as variation_pack_needed (variation pack path)", () => {
  return eq(B.variantPackReason("KK-0022", 3), null) && eq(B.variantPackReason("KK-0022", 3, "same_2pack"), null);
});
check("autofill", "mixed pack with 3 variants still holds with the true reason (variation_pack_needed)", () => {
  const r = B.variantPackReason("KK-0022", 3, "mixed");
  return eq(r.reason, "variation_pack_needed") && /3 active variants/.test(r.detail);
});
check("autofill", "pack qty 0 while members have stock -> pack_qty_unsynced; truly empty -> no_stock; never lists at 0", () => {
  eq(B.packStockHold(null, 3).reason, "pack_qty_unsynced");
  eq(B.packStockHold(0, 0).reason, "no_stock");
  return eq(B.packStockHold(2, 3), null);
});

// ---------------------------------------------------------------- ads pause at 0 + restore
const restoreBase = { code: "KK-0020", listingId: "L1", priorRatePct: 6, currentRatePct: null, doNotList: false, protectedCoin: false, sellableKnown: true, sellable: 4, actsEnabled: true, awayMode: false, adsAutoOn: true };
check("ads", "pause at sellable 0", () => eq(A.decideAdsOosPause({ code: "KK-0020", listingId: "L1", adRatePct: 6, doNotList: false, protectedCoin: false, sellableKnown: true, sellable: 0, actsEnabled: true, awayMode: false }).action, "pause"));
check("ads", "restore the prior rate when sellable returns", () => eq([A.decideAdsRestore(restoreBase).action, A.decideAdsRestore(restoreBase).ratePct], ["restore", 6]));
check("ads", "restore never above the cap", () => eq(A.decideAdsRestore({ ...restoreBase, priorRatePct: 30 }).ratePct, A.ADS_RESTORE_MAX_PCT));
check("ads", "still 0 sellable -> no restore", () => eq(A.decideAdsRestore({ ...restoreBase, sellable: 0 }).reason, "still_zero"));
check("ads", "protected coin campaign skipped (pause and restore)", () => {
  eq(A.decideAdsOosPause({ code: "KK-0067", listingId: "L", adRatePct: 5, doNotList: false, protectedCoin: true, sellableKnown: true, sellable: 0, actsEnabled: true, awayMode: false }).reason, "protected_coin");
  return eq(A.decideAdsRestore({ ...restoreBase, protectedCoin: true }).reason, "protected_coin");
});
check("ads", "kill switch / away / ads flag off / DNL / already promoted skip", () => {
  eq(A.decideAdsRestore({ ...restoreBase, actsEnabled: false }).reason, "kill_switch_off");
  eq(A.decideAdsRestore({ ...restoreBase, awayMode: true }).reason, "away_mode");
  eq(A.decideAdsRestore({ ...restoreBase, adsAutoOn: false }).reason, "ads_auto_off");
  eq(A.decideAdsRestore({ ...restoreBase, doNotList: null }).reason, "do_not_list");
  return eq(A.decideAdsRestore({ ...restoreBase, currentRatePct: 4 }).reason, "already_promoted");
});
check("ads", "pendingRestores: latest acted pause without a newer restore", () => {
  const rows = [
    { id: "p1", actor: "ads-oos-pause", sku: "KK-0020", status: "acted", ts: "2026-12-10T10:00:00Z", metrics_before: { ad_rate_pct: 6, listing_id: "L1" } },
    { id: "p2", actor: "ads-oos-pause", sku: "KK-0030", status: "acted", ts: "2026-12-10T10:00:00Z", metrics_before: { ad_rate_pct: 4 } },
    { id: "r2", actor: "ads-oos-restore", sku: "KK-0030", status: "acted", ts: "2026-12-12T10:00:00Z", metrics_before: {} },
    { id: "p3", actor: "ads-oos-pause", sku: "KK-0040", status: "failed", ts: "2026-12-10T10:00:00Z", metrics_before: { ad_rate_pct: 4 } },
  ];
  const p = A.pendingRestores(rows);
  return eq(p.map((x) => [x.code, x.prior_rate_pct, x.decision_id]), [["KK-0020", 6, "p1"]]);
});
check("ads", "restore reuses the plan 54 ads write (set_listing_ad) and runs in the sale-sync worker", () => {
  const s = read("supabase/functions/_shared/adsOosPause.ts");
  const w = read("supabase/functions/process-sale-channel-sync-queue/index.ts");
  return /action: "set_listing_ad"/.test(s) && /restore_rate: true/.test(s) && /restoreAdsAfterRestock\(serviceClient/.test(w) && /isProtectedCoinListing\(listingId, pr\.code/.test(s);
});

// ---------------------------------------------------------------- qty raise: plan 48 only (no third writer)
check("qty-raise", "plan 48 raise guard: DNL fails closed, never above sellable, daily cap", () => {
  const o = read("supabase/functions/_shared/saleChannelSyncOrchestrator.ts");
  const c = read("supabase/functions/_shared/saleChannelSyncCore.ts");
  return /ebayDoNotList: p\.ebay_do_not_list !== false/.test(o) && /Math\.min\(clampQty\(requestedQty\), clampQty\(currentSellable\)\)/.test(c) && /sale_sync_raise/.test(o);
});
check("qty-raise", "no new raise writer in this phase's files", () => {
  for (const f of ["_shared/brainChoice.ts", "_shared/brainChoiceCore.ts", "_shared/holdAutofillCore.ts", "_shared/adsOosPause.ts"]) {
    if (/set_quantity|sale_sync_raise|ebay_qty_raise/.test(readFileSync(join(FN, f), "utf8"))) throw new Error(f);
  }
  return true;
});

// ---------------------------------------------------------------- under-$2: one proposed row per weak SKU
const weak = (sku, extra = {}) => ({ sku, product_id: "p-" + sku, orders: 2, avg_profit_cents: 120, price_cents: 999, ad_pct: 0, floor_cents: 700, bar_price_cents: 1120, do_not_list: false, frozen: false, ...extra });
check("under-2", "row shape: price_draft with product_id, lever, target, floor, current/expected profit, confirm step, no auto-apply", () => {
  const [it] = C.buildUnderTwoItems([weak("KK-0020")], [], NOW);
  eq([it.theme, it.proposeOnly, it.payload.choice_kind, it.payload.lever, it.payload.auto_apply], ["price_draft", false, "under_2", "ebay_price", false]);
  eq([it.payload.before.price_cents, it.payload.target.price_cents, it.payload.floor_cents, it.payload.current_profit_cents], [999, 1099, 700, 120]);
  if (!(it.payload.expected_profit_cents > it.payload.current_profit_cents)) throw new Error("expected profit not higher");
  return eq(it.payload.snooze_key, "KK-0020|under_2");
});
check("under-2", "ad on -> no manual card (nightly auto ad cut handles it); choice itself is still cut ads to 0", () => {
  const items = C.buildUnderTwoItems([weak("KK-0021", { ad_pct: 8 })], [], NOW);
  const c = C.underTwoChoice(weak("KK-0021", { ad_pct: 8 }));
  eq([c.lever, c.target.ad_pct, c.expected_profit_cents], ["ebay_ads", 0, 120 + 80]);
  return eq(items.length, 0);
});
check("under-2", "price raise stays inside the caps (+15% / +$3)", () => {
  const [it] = C.buildUnderTwoItems([weak("KK-0022", { price_cents: 1000, bar_price_cents: 2000 })], [], NOW);
  return it.payload.target.price_cents <= 1150;
});
check("under-2", "one row per weak SKU; DNL / frozen / no product skipped; healthy SKU none", () => {
  const items = C.buildUnderTwoItems([weak("KK-0020"), weak("KK-0005", { do_not_list: true }), weak("KK-0067", { frozen: true }), weak("KK-0023", { avg_profit_cents: 350 }), weak("KK-0024", { product_id: null })], [], NOW);
  return eq(items.map((i) => i.sku), ["KK-0020"]);
});
check("under-2", "bell has a confirm step in the client (price_draft + PRICE_LEVERS) and is not propose_only", () => {
  const cm = read("js/admin/brain/crewMobile.js");
  return /theme === "price_draft"\) return PRICE_LEVERS\.includes\(p\.lever\)/.test(cm);
});
check("under-2", "choice_confirm never applies under-$2 itself (routes to price_confirm)", () => {
  const plan = C.planChoiceApprove({ id: "n", theme: "price_draft", payload: { choice_kind: "under_2" } }, "x");
  return eq([plan.ok, plan.reason], [false, "use_price_confirm"]);
});
check("under-2", "sensor emits per-SKU rows (buildUnderTwoItems) instead of the shop-wide batch", () => /buildUnderTwoItems\(skus/.test(read("supabase/functions/_shared/brainPulseSensors.ts")));

// ---------------------------------------------------------------- choices: season, propose-end, parcel, advisor
const seasonBell = { id: "n1", theme: "season_tilt", severity: "info", payload: { season_slug: "christmas", apply: false, choice_kind: "season_tilt", proposals: [{ kind: "title_tilt", title: "Tilt titles", target_plans: ["49"] }] } };
check("choices", "season tilt: dry Approve preview hands off, writes 0 listings, no marketplace write", () => {
  const p = C.planChoiceApprove(seasonBell, "2026-12-16T23:00:00Z");
  return eq([p.ok, p.kind, p.marketplace_write, p.preview.listings_written_by_this_step, p.decision_to], [true, "season_tilt", false, 0, "approved"]);
});
check("choices", "season Deny writes a season snooze key only (no listing path)", () => {
  eq(C.snoozeKeyForBell(seasonBell), "season|christmas|tilt");
  const s = read("supabase/functions/_shared/brainChoice.ts");
  const deny = s.slice(s.indexOf("if (mode === CHOICE_DENY_MODE)"), s.indexOf("const route = choiceApproveRoute"));
  return !/ebay-manage|set_quantity|update_offer|functions\/v1/.test(deny) && /dismissed_at: nowIso/.test(deny) && /SNOOZE_TABLE\)\.upsert/.test(deny);
});
check("choices", "propose-end: Approve = accepted + eBay link, never auto-end", () => {
  const p = C.planChoiceApprove({ id: "n2", theme: "revive", payload: { choice_kind: "propose_end", listing_id: "1234" } }, "x");
  return eq([p.ok, p.preview.auto_end, p.deep_link], [true, false, "https://www.ebay.com/sh/lst/active?q=1234"]);
});
check("choices", "unreceived parcel: Receive deep link + Deny, no Approve", () => {
  const b = { id: "n3", theme: "parcel_not_received", payload: { propose_only: true, apply: false, parcel_import_id: "abc" } };
  eq(C.choiceKindFor(b), "parcel_receive");
  eq(C.planChoiceApprove(b, "x").reason, "receive_in_parcel_import");
  return eq(C.choiceDeepLink("parcel_receive", b), "/pages/admin/parcel-receive.html?parcel_import_id=abc");
});
check("choices", "fillable parcel: Approve/Deny before spend (approve records only, spend false)", () => {
  const p = C.planChoiceApprove({ id: "n4", theme: "restock", severity: "action", payload: { totals: { cash_usd: 80 }, lines: [1, 2] } }, "x");
  return eq([p.kind, p.spend, p.marketplace_write], ["parcel_fillable", false, false]);
});
check("choices", "nothing-fillable restock is not a choice", () => eq(C.choiceKindFor({ theme: "restock", severity: "warn" }), null));
check("choices", "advisor digest splits into one item per suggestion; gate raises never auto-apply", () => {
  const items = C.splitAdvisorSuggestions(null, "PROCESS\n- Do a weekly sweep: approve or dismiss.\n- 34 decisions are still proposed.\nGATE RAISES (sentences only)\n- Suggest holding all gated spend until profit clears $100.\nTOOLS\n- No new tools.");
  eq(items.length, 2);
  const gate = items.find((i) => i.gate_raise);
  const p = C.planChoiceApprove({ id: "n5", theme: "advisor", payload: { choice_kind: "advisor_item", item_key: gate.item_key, gate_raise: true } }, "x");
  return eq([p.ok, p.preview.gate_raise, p.marketplace_write], [true, true, false]);
});
check("choices", "advisor suggestions array form", () => eq(C.splitAdvisorSuggestions([{ text: "Batch relist approvals", section: "process" }, "Keep DNL skip on"], "").length, 2));
check("choices", "client mirror matches the server choiceKindFor on fixtures", () => {
  const fx = [seasonBell, { theme: "parcel_not_received", payload: {} }, { theme: "restock", severity: "action" }, { theme: "restock", severity: "warn" },
    { theme: "revive", payload: { item_id: "revive-propose-end:KK-1:c" } }, { theme: "revive", payload: { item_id: "revive-KK-1" } },
    { theme: "advisor", payload: { item_key: "x" } }, { theme: "advisor", payload: {} }, { theme: "price_draft", payload: { choice_kind: "under_2" } },
    { theme: "season_tilt", payload: { status_event: true } }];
  for (const b of fx) if (C.choiceKindFor(b) !== K.choiceKindFor(b)) throw new Error(JSON.stringify(b));
  return eq(K.choiceDeepLink("propose_end", { payload: { listing_id: "9" } }), C.choiceDeepLink("propose_end", { payload: { listing_id: "9" } }));
});
check("choices", "client routes record choices to choice_preview / choice_confirm and Deny to choice_deny", () => {
  const bellJs = read("js/admin/brain/activityBell.js");
  return /mode: "choice_preview"/.test(bellJs) && /mode: "choice_confirm"/.test(bellJs) && /data-act-receive/.test(bellJs) &&
    eq(K.denyBody({ id: "n9" }), { mode: "choice_deny", notification_id: "n9" }) && /denyBody\(\{ id: nid \}\)/.test(read("js/admin/brain/activity.js"));
});
check("choices", "choice modes are admin-user only in brain-safe-act (after requireAdminJson)", () => {
  const s = read("supabase/functions/brain-safe-act/index.ts");
  const iAdmin = s.indexOf("if (!admin.userId)"), iChoice = s.indexOf("CHOICE_MODES.includes(body.mode)");
  return iAdmin > 0 && iChoice > iAdmin;
});

// ---------------------------------------------------------------- snooze (14 days)
check("snooze", "Deny row: until = now + 14 days, key sku|lever", () => {
  const r = C.buildSnoozeRow({ key: C.snoozeKey("kk-0020", "under_2"), lever: "under_2", sku: "kk-0020", decisionId: "d", createdBy: "u", nowMs: NOW });
  return eq([r.snooze_key, r.sku, r.until], ["KK-0020|under_2", "KK-0020", new Date(NOW + 14 * DAY).toISOString()]);
});
check("snooze", "snooze hides a repeat proposal", () => {
  const sz = [{ snooze_key: "KK-0020|under_2", until: new Date(NOW + 13 * DAY).toISOString() }];
  eq(C.buildUnderTwoItems([weak("KK-0020")], sz, NOW).length, 0);
  return eq(C.filterSnoozed([row("2026-12-16", "a")], sz, NOW).kept.length, 0);
});
check("snooze", "expiry allows a new proposal", () => {
  const sz = [{ snooze_key: "KK-0020|under_2", until: new Date(NOW - 1000).toISOString() }];
  eq(C.buildUnderTwoItems([weak("KK-0020")], sz, NOW).length, 1);
  return eq(C.filterSnoozed([row("2026-12-16", "a")], sz, NOW).kept.length, 1);
});
check("snooze", "season / advisor / parcel keys", () => {
  eq(C.seasonSnoozeKey("Christmas"), "season|christmas|tilt");
  eq(C.advisorSnoozeKey("process-weekly"), "advisor|process-weekly");
  return eq(C.snoozeKeyForBell({ theme: "parcel_not_received", payload: { parcel_import_id: "ABC" } }), "parcel|abc");
});
check("snooze", "writers skip snoozed keys (pulse store, season scan, propose-end, parcel gap, hold bells)", () => {
  const pulse = read("supabase/functions/brain-ebay-pulse/index.ts");
  return /filterSnoozed\(quiet\.proposals, snz\.rows, nowMs\)/.test(pulse) && /reason: "snoozed"/.test(pulse) &&
    /isSnoozed\(seasonSnoozeKey\(b\.slug\)/.test(read("supabase/functions/_shared/brainSeasonMode.ts")) &&
    /snoozeKey\(p\.code, "propose_end"\)/.test(read("supabase/functions/_shared/brainRevive.ts")) &&
    /brain_choice_snoozes/.test(read("supabase/functions/_shared/bundleListingCreate.ts")) &&
    /"\|" \+ LISTING_CREATE_THEME/.test(read("supabase/functions/brain-safe-act/index.ts"));
});
check("snooze", "snooze reads fail open (migration 20270250 not applied yet)", () => /return \{ rows: \[\], error: error\.message \}/.test(read("supabase/functions/_shared/brainChoice.ts")));

// ---------------------------------------------------------------- hard rules
const EDITED = ["_shared/brainChoiceCore.ts", "_shared/brainChoice.ts", "_shared/holdAutofillCore.ts", "_shared/adsOosPauseCore.ts", "_shared/adsOosPause.ts",
  "_shared/brainPulseSensors.ts", "_shared/brainSeasonMode.ts", "_shared/brainRevive.ts", "_shared/brainQtyRaiseScan.ts", "_shared/bundleListingCreate.ts",
  "_shared/bundleListingCreateCore.ts", "_shared/listingCreateAfterReceiveCore.ts", "brain-ebay-pulse/index.ts", "brain-safe-act/index.ts", "process-sale-channel-sync-queue/index.ts"];
check("rules", "no node: imports in edited supabase/functions files", () => {
  for (const f of EDITED) if (/from\s+["']node:/.test(readFileSync(join(FN, f), "utf8"))) throw new Error(f);
  return true;
});
check("rules", "pure cores have no imports at all", () => {
  for (const f of ["_shared/brainChoiceCore.ts", "_shared/holdAutofillCore.ts"]) if (/^\s*import\s/m.test(readFileSync(join(FN, f), "utf8"))) throw new Error(f);
  return true;
});
check("rules", "no new Edge function directory", () => {
  const dirs = readdirSync(FN, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name);
  return !dirs.some((d) => /choice|snooze|activity/i.test(d));
});
check("rules", "snooze SQL is still NOT APPLIED", () => /NOT APPLIED/.test(read("supabase/migrations/20270250_brain_activity_choices.sql")));
check("rules", "activity.js stays at or under 500 lines", () => read("js/admin/brain/activity.js").split("\n").length <= 501);

console.log("\nGroups: " + Object.entries(groups).map(([g, v]) => g + " " + v.pass + "/" + (v.pass + v.fail)).join(", "));
console.log((failed ? "FAILED " : "PASSED ") + passed + "/" + (passed + failed));
process.exit(failed ? 1 : 0);
