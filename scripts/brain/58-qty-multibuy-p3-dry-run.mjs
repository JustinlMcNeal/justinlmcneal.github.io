#!/usr/bin/env node
// KK Brain plan 58 phase 3 -- qty lower + multi-buy DRY RUN against live data (read-only; writes nothing, no eBay calls).
// Run: node scripts/brain/58-qty-multibuy-p3-dry-run.mjs   Never prints keys.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) {
  let txt = ""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim(); }
}
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const SH = join(ROOT, "supabase/functions/_shared");
const M = await import(pathToFileURL(join(SH, "brainQtyMultiBuyCore.ts")).href);
const RC = await import(pathToFileURL(join(SH, "brainReviveCore.ts")).href);
const EX = await import(pathToFileURL(join(SH, "brainExperiment.ts")).href);
const must = (r, what) => { if (r.error) throw new Error(what + ": " + r.error.message); return r.data ?? []; };
const counts = async () => ({
  acts: (await sb.from("brain_act_log").select("id", { count: "exact", head: true })).count,
  exps: (await sb.from("brain_experiments").select("id", { count: "exact", head: true })).count,
});
const before = await counts();
const products = must(await sb.from("products").select("*").eq("ebay_status", "active").limit(500), "products");
const byId = new Map(products.map((p) => [p.id, p]));
const ch = must(await sb.from("v_inventory_channel_sync_candidates").select("variant_id,product_id,internal_sku,available_qty_nonneg,ebay_current_qty,ebay_listing_status,ebay_sync_action").limit(5000), "channel");
// ---- qty lower
const qrows = ch.filter((r) => byId.has(r.product_id) && /active/i.test(String(r.ebay_listing_status ?? "active"))).map((r) => { const p = byId.get(r.product_id);
  return { sku: r.internal_sku || r.variant_id, product_code: p.code, sellable: r.available_qty_nonneg, ebay_qty: r.ebay_current_qty, sync_action: r.ebay_sync_action, ebay_do_not_list: p.ebay_do_not_list, site_only_backorder: p.site_only_backorder === true }; });
const q = M.planQtyLowers(qrows);
// ---- multi-buy
const elig = products.filter((p) => p.ebay_do_not_list === false);
const sellable = await EX.loadSellableByProductId(sb, elig.map((p) => p.id));
const pos = new Map(must(await sb.from("v_brain_market_price_position").select("*"), "pos").map((r) => [r.sku, r]));
const dem = new Map(must(await sb.from("v_brain_market_own_demand").select("*"), "demand").map((r) => [r.sku, r]));
const exps = must(await sb.from("brain_experiments").select("sku,status,lever,is_test").in("status", ["proposed", "active"]), "exps");
const openExp = new Set(exps.filter((e) => !e.is_test).map((e) => e.sku));
const bells = must(await sb.from("brain_notifications").select("sku").eq("theme", "revive").is("dismissed_at", null), "bells");
const openRev = new Set(bells.map((b) => b.sku).filter(Boolean));
const vars = must(await sb.from("product_variants").select("product_id,unit_cost_override_cents").in("product_id", elig.map((p) => p.id)), "variants");
const ovr = new Map(); for (const v of vars) { const o = Number(v.unit_cost_override_cents); if (o > 0) ovr.set(v.product_id, Math.max(ovr.get(v.product_id) ?? 0, o)); }
const byCode = new Map(products.map((p) => [p.code, p]));
const groupActs = must(await sb.from("brain_act_log").select("status,undo_of,after_text,before_text,created_at").eq("act_type", "ebay_bundle_discount").in("status", ["applied", "undone"]).limit(2000), "bundle discount acts");
const groupCov = M.groupDiscountCoverage(groupActs);
const plans = elig.map((p) => {
  const cpi = RC.landedCpi({ unit_cost_usd: p.unit_cost, unit_cost_override_cents: ovr.get(p.id) ?? null, weight_g: p.weight_g });
  const ps = pos.get(p.code), dm = dem.get(p.code);
  return M.pickMultiBuy({ sku: p.code, ebay_do_not_list: p.ebay_do_not_list, site_only_backorder: p.site_only_backorder === true, is_variation: false, /* variation listings (ebay_item_group_key) are tried; API rejection at apply time becomes multi_variation_skip */
    ebay_price_cents: p.ebay_price_cents, cpi_usd: cpi.cost_unknown ? null : cpi.cpi_usd, weight_g: p.weight_g, ad_rate_pct: p.ebay_ad_rate_pct ?? 0,
    sellable: sellable.get(p.id) ?? 0, sold_30d: dm?.ebay_units_30d ?? 0, sold_90d: dm?.ebay_units_90d ?? ps?.own_units_90d ?? null, watchers: null,
    comp_median_cents: ps?.comp_median_cents ?? null, comp_count: ps?.comp_count ?? 0, has_volume_promo: !!p.ebay_volume_promo_id || M.coveredByGroupDiscount(groupCov, p.id, p.ebay_listing_id),
    open_experiment: openExp.has(p.code), open_revive: openRev.has(p.code), open_price_lever: false });
});
const tally = (st) => plans.filter((x) => x.status === st);
const skipReasons = {}; for (const s of tally("skip")) skipReasons[s.reason] = (skipReasons[s.reason] ?? 0) + 1;
const after = await counts();
const out = {
  qty_lower: { eligible_rows: qrows.length, planned: q.lowers.map((l) => ({ sku: l.sku, ebay_qty: l.ebay_qty, sellable: l.sellable, route: l.route })), skips: q.skips.filter((s) => s.reason !== "qty_unknown"), qty_unknown_rows: q.skips.filter((s) => s.reason === "qty_unknown").length },
  multi_buy: {
    products_scanned: plans.length, planned: tally("plan").map((x) => ({ sku: x.sku, tier: "buy " + x.tier, pct: x.pct, unit_price_cents: x.unit_price_cents, unit_profit_usd: x.unit_profit_usd, floor_ok: x.floor_ok, variation_group: !!byCode.get(x.sku)?.ebay_item_group_key, data: x.data })),
    control_group: tally("control").map((x) => x.sku), skip_reasons: skipReasons, skips: tally("skip").map((x) => ({ sku: x.sku, reason: x.reason })),
  },
  acts_before_after: [before.acts, after.acts], experiments_before_after: [before.exps, after.exps],
};
console.log(JSON.stringify(out, null, 1));
const eligible = tally("plan").length + tally("control").length;
console.log(`SUMMARY qty_lowers=${q.lowers.length} multi_buy_planned=${tally("plan").length} control=${tally("control").length} (${eligible ? Math.round(100 * tally("control").length / eligible) : 0}% of eligible) skipped=${tally("skip").length}`);
const ok = before.acts === after.acts && before.exps === after.exps && tally("plan").every((x) => x.floor_ok && x.pct >= 5 && x.pct <= 10) && q.lowers.every((l) => l.target < l.ebay_qty && l.target <= l.sellable);
console.log(ok ? "DRY RUN OK" : "DRY RUN CHECK FAILED");
process.exit(ok ? 0 : 1);


