#!/usr/bin/env node
// KK Brain plan 58 phase 2 -- autonomous revive + one bell item per SKU self-test.
// Run: node scripts/brain/58-autonomous-revive-qty-promos-p2-selftest.mjs
// Pure: imports _shared/brainReviveCore.ts + brainPulseUtils.ts (Node 24 type stripping) and reads
// sources as text. No network, no DB, no eBay calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const C = await import(pathToFileURL(join(SH, "brainReviveCore.ts")).href);
const U = await import(pathToFileURL(join(SH, "brainPulseUtils.ts")).href);
const RV = readFileSync(join(SH, "brainRevive.ts"), "utf8").replace(/\r\n/g, "\n");
const PU = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8").replace(/\r\n/g, "\n");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const ALL = { listing_text_auto: true, price_auto: true, ads_auto: true, best_offer_auto: true, image_auto: true, bundle_auto: true };
const NOW = Date.parse("2026-12-14T12:00:00Z");
const iso = (d) => new Date(NOW + d * 86400000).toISOString();
const ctx = (o = {}) => ({ sku: "KK-T58", ebay_price_cents: 2000, cpi: { cost_unknown: false, cpi_cents: 500, cpi_usd: 5, source: "variant_override" }, current_ad_rate: 0.03, bundle_rules: [], season: null, reviews: [], ...o });
const run = (o = {}) => C.resolveRelistAction({ sku: "KK-T58", now: NOW, sellable_qty: 3, sales: [], cycle_rows: [], flags: ALL, ...o, ctx: ctx(o.ctx) });

// Routing: every step lever goes straight to its optimizer when that optimizer's flag is on.
check("price -> plan 54 ebay_price", () => C.routeForLever("price", ALL).price_lever === "ebay_price");
check("ads -> plan 54 ebay_ads", () => C.routeForLever("ads", ALL).price_lever === "ebay_ads");
check("ship_offer -> plan 54 ebay_best_offer", () => C.routeForLever("ship_offer", ALL).price_lever === "ebay_best_offer");
check("title -> plan 49 listing_auto", () => C.routeForLever("title", ALL).route === "plan49_listing_auto");
check("images -> plan 51 image_auto when flag on", () => C.routeForLever("images", ALL).route === "plan51_image_auto");
check("bundle -> plan 53 pack mark when flag on", () => C.routeForLever("bundle", ALL).route === "plan53_bundle_mark");
check("each optimizer keeps its own flag (off => no route)", () => ["price", "ads", "ship_offer", "title", "images", "bundle"].every((l) => C.routeForLever(l, {}).route === "proposal_only"));
check("image off keeps image_apply_unavailable reason", () => C.routeForLever("images", {}).reason === "image_apply_unavailable");
check("bundle off reason bundle_auto_off", () => C.routeForLever("bundle", {}).reason === "bundle_auto_off");
check("season/supplier never auto-route", () => C.routeForLever("season", ALL).route === "proposal_only" && C.routeForLever("supplier", ALL).route === "proposal_only");

check("disposition: routed => handoff", () => C.reviveStepDisposition(C.routeForLever("price", ALL)).kind === "handoff");
check("disposition: flag off => optimizer_off (no proposal)", () => { const d = C.reviveStepDisposition(C.routeForLever("price", {})); return d.kind === "optimizer_off" && d.reason === "price_auto_off"; });

// Guards unchanged.
check("frozen adult coins skipped", () => ["KK-0025", "KK-0034"].every((s) => run({ sku: s }).action === "skip") && run({ sku: "KK-0067" }).action !== "skip");
check("upstream do-not-list exclusion skips", () => run({ excluded_reason: "ebay_do_not_list" }).action === "skip");
check("season hold still holds", () => run({ ctx: { season: { seasonal: true, in_season: false } } }).action === "hold");
check("image step with image_auto on starts via plan 51", () => {
  const a = run({ cycle_rows: [{ lever: "price", status: "kept", revive_step: "1", closed_at: iso(-15) }], ctx: { bundle_rules: [{ rule_type: "virtual_bundle", is_active: true }] } });
  return a.action === "start_step" && a.lever === "image" && a.route.route === "plan51_image_auto";
});
check("open image proposal with image_auto on is activated", () => { const a = run({ cycle_rows: [{ id: "e3", lever: "image", status: "proposed", revive_step: "3" }] }); return a.action === "start_step" && a.match_id === "e3"; });
check("propose_end only after an applied try", () => C.canProposeEnd({ tried_count: 0, owner_dismissed_count: 0 }) === false);

// Bell: one undated key per SKU.
check("bell key per SKU has no date", () => C.reviveSkuBellKey("KK-0001") === "revive-KK-0001" && !/\d{4}-\d{2}-\d{2}/.test(C.reviveSkuBellKey("KK-0001")));
check("smoke bell key isolated", () => C.reviveSkuBellKey("KK-0001", true) === "smoke-revive-KK-0001");
check("undatedBellKey strips date", () => C.undatedBellKey("2026-12-05:revive-KK-0001") === "revive-KK-0001" && C.undatedBellKey("revive-more") === "revive-more");
check("collapse keeps newest per SKU, dismisses older, ignores smoke", () => {
  const rows = [
    { id: "a1", dedupe_key: "2026-12-05:revive-KK-0001", sku: "KK-0001", created_at: "2026-12-05T12:00:00Z" },
    { id: "a2", dedupe_key: "2026-12-14:revive-KK-0001", sku: "KK-0001", created_at: "2026-12-14T12:00:00Z" },
    { id: "a3", dedupe_key: "2026-12-10:revive-step:KK-0001:2026-12-10:1:price:1", sku: "KK-0001", created_at: "2026-12-10T08:00:00Z" },
    { id: "m1", dedupe_key: "2026-12-05:revive-more", sku: null, created_at: "2026-12-05T12:00:00Z" },
    { id: "m2", dedupe_key: "2026-12-14:revive-more", sku: null, created_at: "2026-12-14T12:00:00Z" },
    { id: "b1", dedupe_key: "2026-12-11:revive-step:KK-0002:2026-12-11:1:price:1", sku: "KK-0002", created_at: "2026-12-11T08:00:00Z" },
    { id: "s1", dedupe_key: "smoke-revive-KK-0001", sku: "KK-0001", created_at: "2026-12-15T12:00:00Z" },
  ];
  const p = C.planReviveBellCollapse(rows);
  const keep = Object.fromEntries(p.keep.map((k) => [k.target_key, k.id]));
  return p.keep.length === 3 && keep["revive-KK-0001"] === "a2" && keep["revive-more"] === "m2" && keep["revive-KK-0002"] === "b1"
    && JSON.stringify([...p.dismiss].sort()) === JSON.stringify(["a1", "a3", "m1"]);
});
check("collapse is idempotent (second pass dismisses nothing)", () => C.planReviveBellCollapse([{ id: "a2", dedupe_key: "revive-KK-0001", sku: "KK-0001", created_at: "2026-12-14T12:00:00Z" }]).dismiss.length === 0);

check("pulse store: revive + fire-sale undated, others dated", () => {
  const items = [
    { id: "revive-KK-0001", theme: "revive", severity: "warn", sku: "KK-0001", title: "t", detail: "d", propose: "p", proposeOnly: true },
    { id: "stock-KK-0002", theme: "stock", severity: "action", sku: "KK-0002", title: "t", detail: "d", propose: "p", proposeOnly: true },
    { id: "site-fire-sale-KK-0070", theme: "site_profit", severity: "warn", sku: "KK-0070", title: "t", detail: "d", propose: "p", proposeOnly: true },
  ];
  const pkg = U.buildPulsePackage(items, new Date(NOW));
  const rows = U.buildNotificationRows(pkg, "2026-12-14");
  const by = Object.fromEntries(rows.map((r) => [r.sku, r.dedupe_key]));
  return by["KK-0001"] === "revive-KK-0001"
    && by["KK-0002"] === "2026-12-14:stock-KK-0002"
    && by["KK-0070"] === "site-fire-sale-KK-0070";
});

// Pass wiring (source checks).
const stepBlock = RV.slice(RV.indexOf('if (a.action === "propose_step")'), RV.indexOf('if (a.action === "propose_end")'));
check("step block logs approved handoff, never a proposed decision", () => /status: "approved"/.test(stepBlock) && !/status: "proposed",\n\s*sku: p\.code,\n\s*platform: "ebay",\n\s*proposal,/.test(stepBlock));
check("step block marks auto_handoff, propose_only false", () => /auto_handoff: true/.test(stepBlock) && /propose_only: false/.test(stepBlock) && !/propose_only: true/.test(stepBlock));
check("optimizer off => no write, counted", () => /disp\.kind === "optimizer_off"/.test(stepBlock) && /result\.optimizer_off \+= 1/.test(stepBlock) && stepBlock.indexOf("optimizer_off") < stepBlock.indexOf("insertDecision"));
check("step bell is info, no 'Dismiss to skip' ask", () => /severity: "info"/.test(stepBlock) && !/Dismiss to skip/.test(stepBlock));
check("routed step calls the optimizer handoff (non-dry)", () => /await callHandoff\(item, \{ sku: p\.code/.test(stepBlock) && /if \(dryRun\) continue;/.test(stepBlock));
check("propose_end stays a proposal", () => { const e = RV.slice(RV.indexOf('if (a.action === "propose_end")')); return /lever: "propose_end",\n\s*usage_class: "light",\n\s*status: "proposed"/.test(e) && /severity: "action"/.test(e); });
check("bell upsert updates the SKU row + supersedes others", () => /ignoreDuplicates: !live/.test(RV) && /dismissed_at: null/.test(RV) && /\.neq\("dedupe_key", k\.dedupe_key\)/.test(RV) && /reviveBellKey\(b\.decisionKey, b\.isTest, b\.today, b\.sku\)/.test(RV));
check("pass still filters do-not-list, backorder, frozen coins, season", () => /p\.ebay_do_not_list !== false/.test(RV) && /p\.site_only_backorder/.test(RV) && /isFrozenCoin\(p\.code\)/.test(RV) && /"season_hold"/.test(RV) && /v_brain_sku_in_season/.test(RV));
check("cap unchanged (REVIVE_NIGHTLY_CAP clamp, used >= cap)", () => /Math\.min\(REVIVE_NIGHTLY_CAP/.test(RV) && /used >= cap/.test(RV));
check("revive names no end/withdraw API", () => !/withdrawOffer|endItem|EndFixedPriceItem|deleteOffer|deleteInventoryItem|end_item/.test(RV));
check("pulse wires image + bundle flags from act_type_enabled", () => /image_auto: ate\.image_optimize_ebay === true/.test(PU) && /bundle_auto: ate\.bundle_listing_auto === true/.test(PU));
check("pulse routes plan51 -> image_auto, plan53 -> pack mark", () => /plan51_image_auto"\s*\? await callImageAuto/.test(PU) && /plan53_bundle_mark"\s*\? await queueReviveBundleMark/.test(PU));
check("bundle mark: dry run writes nothing, reuses open mark", () => { const f = PU.slice(PU.indexOf("async function queueReviveBundleMark")); return f.indexOf("if (dryRun)") > 0 && f.indexOf("if (dryRun)") < f.indexOf(".insert(") && /mark_exists/.test(f); });
check("do-not-list SKUs never named in revive code", () => !/KK-0025|KK-0034|KK-0054|KK-0033/.test(RV));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
