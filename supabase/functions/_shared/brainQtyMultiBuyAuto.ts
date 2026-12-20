// KK Brain plan 58 follow-up (2026-12-14): nightly autonomous eBay qty lower + multi-buy, hooked into pulse `evaluate`
// after the plan 58 fire-sale pass (fail-open). Planning uses the pure core brainQtyMultiBuyCore.ts.
//
// Qty lower (flag ebay_qty_lower_auto, needs acts_enabled + ebay_qty_lower): when eBay qty > sellable, lower to sellable
// through the plan 48 qty path (processEbayQuantityPatches / variation child sync) with lowerOnly, so the live eBay qty
// is re-read and a raise is impossible. Logged as ebay_qty_lower with undo text + a plan 45 experiment.
// Multi-buy (flag ebay_multibuy_auto, needs acts_enabled + ebay_bundle_discount): per-SKU data pick, 20% control holdback,
// never under the plan 54 floor, one active change per SKU, skips coins / do-not-list / backorder / multi-variation and
// listings already covered by a volume or group discount. Applies create_volume_discount through ebay-manage-listing
// (same path as the p6 live proof). Logged as ebay_bundle_discount lever multi_buy with undo + a plan 45 experiment.
// deno-lint-ignore-file no-explicit-any
import { loadGovernorState } from "./brainGovernor.ts";
import { loadSellableByProductId, startGateForWrite } from "./brainExperiment.ts";
import { v2ActivationFields } from "./brainExperimentStopReview.ts";
import { conservativeLabelUsd, conservativeLandedUsd } from "./brainPriceFloor.ts";
import { loadPaidLabelBySku, paidLabelForSku } from "./brainPaidLabel.ts";
import { isFrozenCoin } from "./brainReviveCore.ts";
import {
  coveredByGroupDiscount, groupDiscountCoverage, pickMultiBuy, planQtyLowers, volumeTiers,
  type MultiBuyPlan, type QtyRow,
} from "./brainQtyMultiBuyCore.ts";
import {
  candidatesToEbayPatchItems, loadEbaySyncCandidates, processEbayQuantityPatches,
} from "./inventoryEbaySyncUtils.ts";
import { syncEbayVariationChildQuantity } from "./inventoryEbayVariationSyncUtils.ts";
import { getAccessToken } from "./ebayUtils.ts";
// brain/66-listing-diagnosis-agent phase 12: multi-buy writes run only for the reviewed multi_buy lever (qty lower untouched).
import { diagnosisEasternDate, gateMultiBuyPackWrites, loadMultiBuyPackDiagnoses } from "./listingDiagnosisMultiBuyPackConsumer.ts";

export const QTY_LOWER_AUTO_FLAG = "ebay_qty_lower_auto";
export const MULTIBUY_AUTO_FLAG = "ebay_multibuy_auto";
export const MULTI_BUY_WINDOW_DAYS = 21;
export const QTY_LOWER_WINDOW_DAYS = 7;

type Sb = any;
const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as any).message) : String(e));
const up = (s: unknown) => String(s ?? "").trim().toUpperCase();

export function qtyLowerAutoOn(state: any): boolean {
  const s = state && state.settingsReadable ? state.settings : null;
  const ate = s?.act_type_enabled ?? {};
  return !!s && s.acts_enabled === true && ate.ebay_qty_lower === true && ate[QTY_LOWER_AUTO_FLAG] === true;
}
export function multiBuyAutoOn(state: any): boolean {
  const s = state && state.settingsReadable ? state.settings : null;
  const ate = s?.act_type_enabled ?? {};
  return !!s && s.acts_enabled === true && ate.ebay_bundle_discount === true && ate[MULTIBUY_AUTO_FLAG] === true;
}

export type QtyAutoResult = {
  enabled: boolean; live_patch_enabled: boolean; scanned: number;
  planned: Array<{ sku: string; product_code: string; variant_id: string; ebay_qty: number; target: number; route: string }>;
  skipped: Array<{ sku: string; reason: string }>;
  written: Array<{ sku: string; before: number | null; after: number; act_log_id: string | null; experiment_id: string | null }>;
  errors: string[];
};
export type MultiBuyAutoResult = {
  enabled: boolean; scanned: number;
  planned: Array<{ sku: string; tier: number; pct: number; unit_price_cents: number | null }>;
  control_group: string[];
  skip_reasons: Record<string, number>;
  written: Array<{ sku: string; promotion_id: string | null; tier: number; pct: number; act_log_id: string | null; experiment_id: string | null }>;
  errors: string[];
  /** Plan 66 phase 12: diagnosis gate result (held = no multi-buy write tonight). */
  diagnosis?: { diag_date: string; held: { reason: string; missing: string[] } | null; allowed: string[]; skipped: Record<string, number> };
};
export type QtyMultiBuyAutoResult = { ok: boolean; dry_run: boolean; qty_lower: QtyAutoResult; multi_buy: MultiBuyAutoResult; errors: string[] };

async function rows(q: any, what: string): Promise<any[]> {
  const r = await q;
  if (r.error) throw new Error(what + ": " + errText(r.error));
  return r.data ?? [];
}

async function logExperiment(sb: Sb, row: Record<string, unknown>): Promise<string | null> {
  const r = await sb.from("brain_experiments").insert(row).select("id").single();
  if (r.error) throw new Error("experiment_insert_failed: " + errText(r.error));
  return r.data?.id ? String(r.data.id) : null;
}

export async function runQtyMultiBuyAuto(sb: Sb, opts: {
  dryRun: boolean; now?: Date; supabaseUrl: string; serviceKey: string; cronSecret?: string | null;
}): Promise<QtyMultiBuyAutoResult> {
  const now = opts.now ?? new Date();
  const out: QtyMultiBuyAutoResult = {
    ok: false, dry_run: opts.dryRun,
    qty_lower: { enabled: false, live_patch_enabled: false, scanned: 0, planned: [], skipped: [], written: [], errors: [] },
    multi_buy: { enabled: false, scanned: 0, planned: [], control_group: [], skip_reasons: {}, written: [], errors: [] },
    errors: [],
  };
  let state: any = null;
  try { state = await loadGovernorState(sb, now); } catch (e) { out.errors.push("settings: " + errText(e)); }
  out.qty_lower.enabled = qtyLowerAutoOn(state);
  out.multi_buy.enabled = multiBuyAutoOn(state);
  // deno-lint-ignore no-explicit-any
  const livePatch = (globalThis as any).Deno?.env?.get?.("EBAY_ENABLE_LIVE_QUANTITY_PATCH") === "true";
  out.qty_lower.live_patch_enabled = livePatch;

  let products: any[] = [];
  try {
    products = await rows(sb.from("products").select("*").eq("ebay_status", "active").limit(500), "products");
  } catch (e) { out.errors.push(errText(e)); return out; }
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const qtyLoweredCodes = new Set<string>();

  // ---------------- qty lower ----------------
  const Q = out.qty_lower;
  try {
    const ch = await rows(sb.from("v_inventory_channel_sync_candidates")
      .select("variant_id,product_id,internal_sku,available_qty_nonneg,ebay_current_qty,ebay_listing_status,ebay_sync_action").limit(5000), "channel");
    const cand = ch.filter((r: any) => byId.has(String(r.product_id)) && /active/i.test(String(r.ebay_listing_status ?? "active")));
    Q.scanned = cand.length;
    const meta = new Map<string, any>();
    const qrows: QtyRow[] = cand.map((r: any) => {
      const p = byId.get(String(r.product_id));
      const sku = String(r.internal_sku || r.variant_id);
      meta.set(sku + "|" + String(r.variant_id), { ...r, product: p });
      return { sku, product_code: String(p.code), sellable: r.available_qty_nonneg, ebay_qty: r.ebay_current_qty, sync_action: r.ebay_sync_action,
        ebay_do_not_list: p.ebay_do_not_list, site_only_backorder: p.site_only_backorder === true };
    });
    const plan = planQtyLowers(qrows);
    Q.skipped = plan.skips.filter((s) => s.reason !== "qty_unknown");
    const variantFor = new Map<string, any[]>();
    for (const r of cand) { const k = String(r.internal_sku || r.variant_id); variantFor.set(k, [...(variantFor.get(k) ?? []), r]); }
    for (const l of plan.lowers) {
      const r = (variantFor.get(l.sku) ?? [])[0];
      if (!r) { Q.skipped.push({ sku: l.sku, reason: "variant_not_found" }); continue; }
      if (isFrozenCoin(l.product_code) || isFrozenCoin(l.sku)) { Q.skipped.push({ sku: l.sku, reason: "frozen_coin" }); continue; }
      if (!(l.target < l.ebay_qty)) continue; // belt and braces: never raise
      Q.planned.push({ sku: l.sku, product_code: l.product_code, variant_id: String(r.variant_id), ebay_qty: l.ebay_qty, target: l.target, route: l.route });
    }
    if (!opts.dryRun && Q.enabled && Q.planned.length) {
      if (!livePatch) { Q.errors.push("live_patch_disabled"); }
      else {
        const token = await getAccessToken(sb);
        for (const l of Q.planned) {
          const r = (variantFor.get(l.sku) ?? [])[0];
          const p = byId.get(String(r.product_id));
          try {
            let status = "failed"; let before: number | null = l.ebay_qty; let why: string | null = null;
            if (l.route === "variation_update_qty") {
              const res = await syncEbayVariationChildQuantity({ supabase: sb, liveEnabled: true,
                request: { productId: String(r.product_id), variantId: l.variant_id, quantity: l.target, preview: false, lowerOnly: true,
                  syncContext: { triggerSource: "brain_qty_lower_auto" } as any } });
              status = res.status === "success" ? "success" : "skipped_or_failed";
              before = res.previousQty ?? before; why = res.errorCode ?? res.status;
            } else {
              const c = await loadEbaySyncCandidates(sb, { variantIds: [l.variant_id], limit: 1 });
              const items = candidatesToEbayPatchItems(c.filter((x: any) => String(x.variant_id) === l.variant_id)).map((it: any) => ({ ...it, targetQty: l.target }));
              if (!items.length) { Q.skipped.push({ sku: l.sku, reason: "not_eligible_for_qty_sync" }); continue; }
              const pr = await processEbayQuantityPatches({ client: sb, accessToken: token, items, preview: false, now: new Date().toISOString(), lowerOnly: true });
              const one = pr.results[0];
              status = one?.status ?? "failed"; before = one?.previousQty ?? before; why = one?.error ?? null;
            }
            if (status !== "success") { Q.skipped.push({ sku: l.sku, reason: "not_written:" + String(why ?? status) }); continue; }
            if (before !== null && !(l.target < before)) { Q.skipped.push({ sku: l.sku, reason: "no_op_live_already_lower" }); continue; }
            qtyLoweredCodes.add(up(l.product_code));
            const undo = "Set eBay qty back to " + String(before) + " (ebay_qty_undo) if the recount shows more stock.";
            const ins = await sb.from("brain_act_log").insert({
              act_type: "ebay_qty_lower", product_id: p.id, variant_id: l.variant_id, sku: l.sku, before_qty: before, after_qty: l.target,
              status: "applied", lever: "qty_lower",
              before_text: JSON.stringify({ qty: before }),
              after_text: JSON.stringify({ qty: l.target, sellable: l.target, plan: "brain/58", source: "qty_lower_auto", route: l.route, undo,
                reason: "eBay qty " + String(before) + " > sellable " + l.target + "; lowered to sellable (never raises)." }),
            }).select("id").single();
            if (ins.error) Q.errors.push(l.sku + ": act_log_failed " + errText(ins.error));
            const actId = ins.data?.id ? String(ins.data.id) : null;
            let expId: string | null = null;
            try {
              expId = await logExperiment(sb, { sku: l.product_code, platform: "ebay", lever: "qty_lower",
                hypothesis: "Lowering eBay qty to sellable prevents overselling without losing sales",
                change_text: "qty_lower: " + String(before) + " -> " + l.target, change_fingerprint: l.sku + "|qty_lower|" + String(before) + "|" + l.target,
                before_patch: { qty: before }, after_patch: { qty: l.target }, status: "active", act_log_id: actId,
                started_at: now.toISOString(), window_days: QTY_LOWER_WINDOW_DAYS,
                window_ends_at: new Date(now.getTime() + QTY_LOWER_WINDOW_DAYS * 86400000).toISOString(),
                policy_flags: { plan: "brain/58", source: "qty_lower_auto", channel: "ebay", undo }, is_test: false });
            } catch (e) { Q.errors.push(l.sku + ": " + errText(e)); }
            Q.written.push({ sku: l.sku, before, after: l.target, act_log_id: actId, experiment_id: expId });
          } catch (e) { Q.errors.push(l.sku + ": " + errText(e)); }
        }
      }
    }
  } catch (e) { Q.errors.push(errText(e)); }

  // ---------------- multi-buy ----------------
  const M = out.multi_buy;
  try {
    const elig = products.filter((p) => p.ebay_do_not_list === false);
    const ids = elig.map((p) => p.id);
    const sellable = ids.length ? await loadSellableByProductId(sb, ids) : new Map<string, number>();
    const pos = new Map((await rows(sb.from("v_brain_market_price_position").select("*"), "pos")).map((r: any) => [r.sku, r]));
    const dem = new Map((await rows(sb.from("v_brain_market_own_demand").select("*"), "demand")).map((r: any) => [r.sku, r]));
    const exps = await rows(sb.from("brain_experiments").select("sku,status,lever,is_test").in("status", ["proposed", "active"]), "exps");
    const openExp = new Set(exps.filter((e: any) => !e.is_test).map((e: any) => up(e.sku)));
    const bells = await rows(sb.from("brain_notifications").select("sku").eq("theme", "revive").is("dismissed_at", null), "bells");
    const openRev = new Set(bells.map((b: any) => up(b.sku)).filter(Boolean));
    const variantsByProduct = new Map<string, Array<{ is_active?: boolean | null; unit_cost_override_cents?: unknown; weight_g_override?: unknown }>>();
    if (ids.length) for (const v of await rows(sb.from("product_variants").select("product_id,is_active,unit_cost_override_cents,weight_g_override").in("product_id", ids), "variants")) {
      const pid = String(v.product_id);
      const list = variantsByProduct.get(pid) ?? [];
      list.push(v);
      variantsByProduct.set(pid, list);
    }
    const labelKeys = elig.flatMap((p) => [String(p.code ?? ""), String(p.ebay_sku ?? "")]).filter(Boolean);
    const paidLabels = await loadPaidLabelBySku(sb, labelKeys);
    if (paidLabels.error) throw new Error(paidLabels.error);
    const groupActs = await rows(sb.from("brain_act_log").select("status,undo_of,after_text,before_text,created_at")
      .eq("act_type", "ebay_bundle_discount").in("status", ["applied", "undone"]).limit(2000), "bundle discount acts");
    const cov = groupDiscountCoverage(groupActs);
    const plans: Array<{ p: any; plan: MultiBuyPlan }> = elig.map((p) => {
      const landed = conservativeLandedUsd(p, variantsByProduct.get(String(p.id)) ?? []);
      const paid = paidLabelForSku(paidLabels.bySku, p.code, p.ebay_sku);
      const ps: any = pos.get(p.code), dm: any = dem.get(p.code);
      const isVar = !!p.ebay_item_group_key;
      const plan = pickMultiBuy({ sku: p.code, ebay_do_not_list: p.ebay_do_not_list, site_only_backorder: p.site_only_backorder === true, is_variation: isVar,
        ebay_price_cents: p.ebay_price_cents, cpi_usd: landed, label_usd: conservativeLabelUsd(p.weight_g, paid.avgUsd, paid.lastUsd), weight_g: p.weight_g, ad_rate_pct: p.ebay_ad_rate_pct ?? 0,
        sellable: sellable.get(p.id) ?? 0, sold_30d: dm?.ebay_units_30d ?? 0, sold_90d: dm?.ebay_units_90d ?? ps?.own_units_90d ?? null, watchers: null,
        comp_median_cents: ps?.comp_median_cents ?? null, comp_count: ps?.comp_count ?? 0,
        has_volume_promo: !!p.ebay_volume_promo_id || coveredByGroupDiscount(cov, p.id, p.ebay_listing_id),
        open_experiment: openExp.has(up(p.code)) || qtyLoweredCodes.has(up(p.code)), open_revive: openRev.has(up(p.code)), open_price_lever: false });
      if (!p.ebay_listing_id && plan.status === "plan") return { p, plan: { ...plan, status: "skip" as const, reason: "no_listing_id" } };
      return { p, plan };
    });
    M.scanned = plans.length;
    // Plan 66 phase 12: only the reviewed multi_buy lever may write. Missing diagnosis holds every multi-buy write.
    // Floor, start gate, one change per SKU and the 20% control stay as-is (this only narrows the plan list).
    {
      const diagDate = diagnosisEasternDate(now.getTime());
      const diagRows = await loadMultiBuyPackDiagnoses(sb, diagDate);
      const cands = plans.filter((x) => x.plan.status === "plan").map((x) => ({ sku: x.p.code, product_id: x.p.id, kind: "multi_buy" }));
      const g = gateMultiBuyPackWrites(cands, diagRows, products);
      const allowed = new Set(g.writes.map((w) => String(w.product_id)));
      M.diagnosis = { diag_date: diagDate, held: g.held, allowed: g.writes.map((w) => String(w.sku)), skipped: g.skipped };
      for (let i = 0; i < plans.length; i++) {
        const x = plans[i];
        if (x.plan.status !== "plan" || allowed.has(String(x.p.id))) continue;
        const why = g.held ? "diagnosis_hold" : "diagnosis_" + (g.skipBy[up(x.p.code)] ?? g.skipBy[String(x.p.code ?? "").trim()] ?? "skip");
        plans[i] = { p: x.p, plan: { ...x.plan, status: "skip" as const, reason: why } };
      }
    }
    for (const { plan } of plans) {
      if (plan.status === "plan") M.planned.push({ sku: plan.sku, tier: plan.tier ?? 2, pct: plan.pct ?? 0, unit_price_cents: plan.unit_price_cents ?? null });
      else if (plan.status === "control") M.control_group.push(plan.sku);
      else M.skip_reasons[plan.reason] = (M.skip_reasons[plan.reason] ?? 0) + 1;
    }
    if (!opts.dryRun && M.enabled) {
      const headers: Record<string, string> = { "content-type": "application/json", authorization: "Bearer " + opts.serviceKey };
      if (opts.cronSecret) headers["x-cron-secret"] = opts.cronSecret;
      for (const { p, plan } of plans) {
        if (plan.status !== "plan" || plan.floor_ok !== true) continue;
        // Plan 67 start gate (money): refuse before the volume discount is created; log visibility_first.
        {
          const sg = await startGateForWrite(sb, { sku: p.code, lever: "multi_buy", platform: "ebay", source: "multi_buy_auto" });
          if (!sg.allowed) { M.skip_reasons.visibility_first = (M.skip_reasons.visibility_first ?? 0) + 1; continue; }
        }        const tiers = volumeTiers(plan);
        try {
          const res = await fetch(opts.supabaseUrl + "/functions/v1/ebay-manage-listing", { method: "POST", headers,
            body: JSON.stringify({ action: "create_volume_discount", listingId: p.ebay_listing_id, productCode: p.code, tiers }) });
          const data: any = await res.json().catch(() => ({}));
          if (!res.ok || data?.success === false) {
            const msg = JSON.stringify(data).slice(0, 200);
            M.errors.push(p.code + ": create_volume_discount_failed " + res.status + " " + msg);
            continue;
          }
          const promoId = data?.promotionId ? String(data.promotionId) : null;
          const tier = plan.tier ?? 2, pct = plan.pct ?? 0;
          const label = "buy " + tier + " save " + pct + "%";
          const undo = "end the promotion (or update_volume_discount to prior tiers)";
          const ins = await sb.from("brain_act_log").insert({
            act_type: "ebay_bundle_discount", product_id: p.id, sku: p.code, status: "applied", lever: "multi_buy",
            before_text: JSON.stringify({ promotion_id: null, percent: 0 }),
            after_text: JSON.stringify({ promotion_id: promoId, percent: pct, tier, tiers, plan: "brain/58", source: "multi_buy_auto", undo,
              reason: "Multi-buy " + label + " on " + p.code + ": per-unit price after discount clears the plan 54 floor.", data: plan.data }),
          }).select("id").single();
          if (ins.error) M.errors.push(p.code + ": act_log_failed " + errText(ins.error));
          const actId = ins.data?.id ? String(ins.data.id) : null;
          let expId: string | null = null;
          try {
            expId = await logExperiment(sb, { sku: p.code, platform: "ebay", lever: "multi_buy",
              hypothesis: "Buy " + tier + " save " + pct + "% lifts units/order without breaking the plan 54 floor",
              change_text: "multi_buy: none -> " + label, change_fingerprint: p.code + "|multi_buy|" + tier + "|" + pct,
              before_patch: { multi_buy: null }, after_patch: { tier, pct, promotion_id: promoId }, status: "active", act_log_id: actId,
              started_at: now.toISOString(), window_days: MULTI_BUY_WINDOW_DAYS,
              window_ends_at: new Date(now.getTime() + MULTI_BUY_WINDOW_DAYS * 86400000).toISOString(),
              policy_flags: { plan: "brain/58", source: "multi_buy_auto", channel: "ebay", fingerprint: p.code + "|multi_buy|" + tier + "|" + pct, undo }, is_test: false,
                ...(v2ActivationFields({ lever: "multi_buy", platform: "ebay" }, now.toISOString()) ?? {}) });
          } catch (e) { M.errors.push(p.code + ": " + errText(e)); }
          M.written.push({ sku: p.code, promotion_id: promoId, tier, pct, act_log_id: actId, experiment_id: expId });
        } catch (e) { M.errors.push(p.code + ": " + errText(e)); }
      }
    }
  } catch (e) { M.errors.push(errText(e)); }
  out.ok = out.errors.length === 0 && Q.errors.length === 0 && M.errors.length === 0;
  return out;
}