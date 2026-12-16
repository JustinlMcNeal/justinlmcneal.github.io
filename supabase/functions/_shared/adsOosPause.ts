/**
 * Live ads hygiene: remove Promoted Listings when every color's channel sellable sums to 0.
 * Does not start an experiment and does not count toward the price/ads optimizer write caps.
 * brain/63-activity-choices phase 3: restoreAdsAfterRestock puts the stored prior rate back (plan 54 ads write:
 * ebay-manage-ads set_listing_ad; undo = remove_listing_ad) once sellable returns. Protected coin campaigns are
 * never touched; gated on acts_enabled, away_mode off and act_type_enabled.ebay_ads_optimize_auto.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import {
  ADS_OOS_PAUSE_ACTOR,
  ADS_OOS_PAUSE_CAP,
  ADS_RESTORE_ACTOR,
  adsOosPauseDedupeKey,
  adsRestoreDedupeKey,
  decideAdsOosPause,
  decideAdsRestore,
  pendingRestores,
  sumKnownSellable,
} from "./adsOosPauseCore.ts";
import { isProtectedCoinListing } from "./priceOfferOptimizeCore.ts";
import { easternDate } from "./saleChannelSyncCore.ts";

export type AdsOosPauseRun = {
  scanned: number;
  paused: number;
  skipped: number;
  failed: number;
  deferred: number;
  preview: boolean;
  gate: string | null;
  results: Array<Record<string, unknown>>;
};

type ProductAdRow = {
  id: string;
  code: string | null;
  ebay_listing_id: string | null;
  ebay_ad_rate_pct: number | string | null;
  ebay_do_not_list: boolean | null;
  ebay_sku?: string | null;
};

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

async function logPause(
  sb: SupabaseClient,
  code: string,
  listingId: string,
  rate: number,
  sellable: number,
  etDate: string,
  outcome: "acted" | "failed",
  note: string,
): Promise<void> {
  const dedupe = adsOosPauseDedupeKey(code, etDate);
  const { id, created } = await insertDecision(sb, {
    actor: ADS_OOS_PAUSE_ACTOR,
    lever: "ads",
    usage_class: "light",
    status: "approved",
    sku: code,
    platform: "ebay",
    dedupe_key: dedupe,
    issue_key: `ads-oos-${code}`,
    proposal: `Remove the Promoted Listings ad on ${code} while sellable qty is 0.`,
    rationale: `Ad rate ${rate}% with listing-level sellable ${sellable}. Hygiene pause; the ${rate}% rate comes back automatically when stock returns.`,
    metrics_before: { ad_rate_pct: rate, sellable, listing_id: listingId, experiment: false },
    policy_flags: { hygiene: true, restore_rate: true, experiment: false, undo: "Restore puts the old rate back when stock returns." },
  });
  if (!created) {
    const { data } = await sb.from("brain_decisions").select("status").eq("id", id).maybeSingle();
    const status = String((data as { status?: unknown } | null)?.status || "");
    if (status === "acted" || status === "failed" || status === "dismissed") return;
    if (status !== "approved") return;
  }
  await transitionDecision(sb, id, outcome, note, {
    metrics_after: { ad_rate_pct: outcome === "acted" ? 0 : rate, sellable, listing_id: listingId },
  });
}

async function removeListingAd(
  supabaseUrl: string,
  serviceKey: string,
  listingId: string,
  productCode: string,
): Promise<{ ok: boolean; detail: string }> {
  const resp = await fetch(`${supabaseUrl}/functions/v1/ebay-manage-ads`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "remove_listing_ad",
      listingId,
      productCode,
    }),
  });
  const data = await resp.json().catch(() => null) as Record<string, unknown> | null;
  if (!resp.ok) {
    return { ok: false, detail: String(data?.error || data?.message || `http_${resp.status}`) };
  }
  if (data && data.success === false) {
    return { ok: false, detail: String(data.error || data.reason || "remove_failed") };
  }
  return { ok: true, detail: data?.removed === false ? String(data.reason || "ad_not_found") : "removed" };
}

/** Scan advertised products and pause ads at listing-level sellable 0. Preview skips writes. */
export async function pauseAdsAtZeroSellable(
  sb: SupabaseClient,
  opts: { preview: boolean; supabaseUrl: string; serviceKey: string },
): Promise<AdsOosPauseRun> {
  const out: AdsOosPauseRun = {
    scanned: 0,
    paused: 0,
    skipped: 0,
    failed: 0,
    deferred: 0,
    preview: opts.preview,
    gate: null,
    results: [],
  };

  const { data: settings, error: setErr } = await sb
    .from("brain_settings")
    .select("acts_enabled, away_mode")
    .eq("id", 1)
    .maybeSingle();
  if (setErr) {
    out.gate = "settings_unreadable";
    return out;
  }
  const actsEnabled = (settings as { acts_enabled?: unknown } | null)?.acts_enabled === true;
  const awayMode = (settings as { away_mode?: unknown } | null)?.away_mode;
  if (!actsEnabled) {
    out.gate = "kill_switch_off";
    return out;
  }
  if (awayMode !== false) {
    out.gate = "away_mode";
    return out;
  }

  const { data: products, error: pErr } = await sb
    .from("products")
    .select("id, code, ebay_listing_id, ebay_ad_rate_pct, ebay_do_not_list, ebay_sku")
    .gt("ebay_ad_rate_pct", 0)
    .limit(500);
  if (pErr) throw new Error(`ads_oos_pause:products:${pErr.message}`);

  const rows = ((products || []) as ProductAdRow[]).filter((p) => p.code);
  const productIds = rows.map((p) => String(p.id));
  const qtyByProduct = new Map<string, Array<number | null>>();
  if (productIds.length) {
    const { data: cand, error: cErr } = await sb
      .from("v_inventory_channel_sync_candidates")
      .select("product_id, available_qty_nonneg")
      .in("product_id", productIds)
      .limit(5000);
    if (cErr) throw new Error(`ads_oos_pause:candidates:${cErr.message}`);
    for (const row of (cand || []) as Array<{ product_id?: unknown; available_qty_nonneg?: unknown }>) {
      const pid = String(row.product_id || "");
      if (!pid) continue;
      const list = qtyByProduct.get(pid) || [];
      const n = row.available_qty_nonneg;
      list.push(n == null || n === "" ? null : Number(n));
      qtyByProduct.set(pid, list);
    }
  }

  const etDate = easternDate();
  let pausesThisRun = 0;

  for (const p of rows) {
    out.scanned++;
    const code = String(p.code);
    const listingId = String(p.ebay_listing_id || "").trim();
    const rate = p.ebay_ad_rate_pct == null ? null : Number(p.ebay_ad_rate_pct);
    const summed = sumKnownSellable(qtyByProduct.get(String(p.id)) || []);
    const decision = decideAdsOosPause({
      code,
      listingId,
      adRatePct: rate,
      doNotList: p.ebay_do_not_list,
      protectedCoin: isProtectedCoinListing(listingId, code, p.ebay_sku),
      sellableKnown: summed.known,
      sellable: summed.sellable,
      actsEnabled,
      awayMode: awayMode === false ? false : true,
    });

    if (decision.action !== "pause") {
      out.skipped++;
      out.results.push({ code, action: "skip", reason: decision.reason, sellable: summed.known ? summed.sellable : null });
      continue;
    }

    if (pausesThisRun >= ADS_OOS_PAUSE_CAP) {
      out.deferred++;
      out.results.push({ code, action: "deferred", reason: "run_cap", listingId });
      continue;
    }

    if (opts.preview) {
      out.results.push({ code, action: "preview", reason: decision.reason, listingId, rate, sellable: summed.sellable });
      continue;
    }

    pausesThisRun++;
    try {
      const removed = await removeListingAd(opts.supabaseUrl, opts.serviceKey, listingId, code);
      if (!removed.ok) {
        out.failed++;
        out.results.push({ code, action: "failed", reason: removed.detail, listingId });
        try {
          await logPause(sb, code, listingId, Number(rate), summed.sellable, etDate, "failed", removed.detail);
        } catch (logErr) {
          console.warn("[ads-oos-pause] log failed:", errMsg(logErr));
        }
        continue;
      }
      out.paused++;
      out.results.push({ code, action: "paused", reason: removed.detail, listingId, rateBefore: rate });
      try {
        await logPause(sb, code, listingId, Number(rate), summed.sellable, etDate, "acted", removed.detail);
      } catch (logErr) {
        console.warn("[ads-oos-pause] log failed:", errMsg(logErr));
      }
    } catch (e) {
      out.failed++;
      out.results.push({ code, action: "failed", reason: errMsg(e), listingId });
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// brain/63 phase 3: restore the prior rate when sellable returns.
// ---------------------------------------------------------------------------

export type AdsRestoreRun = { scanned: number; restored: number; skipped: number; failed: number; deferred: number; preview: boolean; gate: string | null; results: Array<Record<string, unknown>> };

async function setListingAd(supabaseUrl: string, serviceKey: string, listingId: string, productCode: string, ratePct: number): Promise<{ ok: boolean; detail: string }> {
  const resp = await fetch(`${supabaseUrl}/functions/v1/ebay-manage-ads`, {
    method: "POST",
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set_listing_ad", listingId, productCode, bidPercentage: ratePct }),
  });
  const data = await resp.json().catch(() => null) as Record<string, unknown> | null;
  if (!resp.ok) return { ok: false, detail: String(data?.error || data?.message || `http_${resp.status}`) };
  if (data && data.success === false) return { ok: false, detail: String(data.error || data.reason || "set_failed") };
  return { ok: true, detail: "set" };
}

/** Put the stored prior ad rate back on SKUs whose listing-level sellable is > 0 again. Preview writes nothing. */
export async function restoreAdsAfterRestock(
  sb: SupabaseClient,
  opts: { preview: boolean; supabaseUrl: string; serviceKey: string },
): Promise<AdsRestoreRun> {
  const out: AdsRestoreRun = { scanned: 0, restored: 0, skipped: 0, failed: 0, deferred: 0, preview: opts.preview, gate: null, results: [] };
  const { data: settings, error: setErr } = await sb.from("brain_settings").select("acts_enabled, away_mode, act_type_enabled").eq("id", 1).maybeSingle();
  if (setErr || !settings) { out.gate = "settings_unreadable"; return out; }
  const st = settings as { acts_enabled?: unknown; away_mode?: unknown; act_type_enabled?: Record<string, unknown> | null };
  const actsEnabled = st.acts_enabled === true;
  const awayMode = st.away_mode === false ? false : true;
  const adsAutoOn = (st.act_type_enabled || {})["ebay_ads_optimize_auto"] === true;
  if (!actsEnabled) { out.gate = "kill_switch_off"; return out; }
  if (awayMode) { out.gate = "away_mode"; return out; }
  if (!adsAutoOn) { out.gate = "ads_auto_off"; return out; }

  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data: decs, error: dErr } = await sb.from("brain_decisions").select("id, actor, sku, status, ts, metrics_before")
    .in("actor", [ADS_OOS_PAUSE_ACTOR, ADS_RESTORE_ACTOR]).gte("ts", since).limit(2000);
  if (dErr) throw new Error(`ads_oos_restore:decisions:${dErr.message}`);
  const pending = pendingRestores((decs || []) as Array<Record<string, unknown>>);
  if (!pending.length) return out;

  const { data: products, error: pErr } = await sb.from("products")
    .select("id, code, ebay_listing_id, ebay_ad_rate_pct, ebay_do_not_list, ebay_sku").in("code", pending.map((p) => p.code));
  if (pErr) throw new Error(`ads_oos_restore:products:${pErr.message}`);
  const byCode = new Map(((products || []) as ProductAdRow[]).map((p) => [String(p.code || "").toUpperCase(), p]));
  const ids = [...byCode.values()].map((p) => String(p.id));
  const qtyByProduct = new Map<string, Array<number | null>>();
  if (ids.length) {
    const { data: cand, error: cErr } = await sb.from("v_inventory_channel_sync_candidates").select("product_id, available_qty_nonneg").in("product_id", ids).limit(5000);
    if (cErr) throw new Error(`ads_oos_restore:candidates:${cErr.message}`);
    for (const row of (cand || []) as Array<{ product_id?: unknown; available_qty_nonneg?: unknown }>) {
      const pid = String(row.product_id || "");
      if (!pid) continue;
      const list = qtyByProduct.get(pid) || [];
      list.push(row.available_qty_nonneg == null || row.available_qty_nonneg === "" ? null : Number(row.available_qty_nonneg));
      qtyByProduct.set(pid, list);
    }
  }

  let writes = 0;
  for (const pr of pending) {
    out.scanned++;
    const p = byCode.get(pr.code);
    const listingId = String(p?.ebay_listing_id || pr.listing_id || "").trim();
    const summed = sumKnownSellable(p ? qtyByProduct.get(String(p.id)) || [] : []);
    const d = decideAdsRestore({
      code: pr.code, listingId, priorRatePct: pr.prior_rate_pct,
      currentRatePct: p?.ebay_ad_rate_pct == null ? null : Number(p.ebay_ad_rate_pct),
      doNotList: p ? p.ebay_do_not_list : null,
      protectedCoin: isProtectedCoinListing(listingId, pr.code, p?.ebay_sku),
      sellableKnown: summed.known, sellable: summed.sellable, actsEnabled, awayMode, adsAutoOn,
    });
    if (d.action !== "restore") { out.skipped++; out.results.push({ code: pr.code, action: "skip", reason: d.reason }); continue; }
    if (writes >= ADS_OOS_PAUSE_CAP) { out.deferred++; out.results.push({ code: pr.code, action: "deferred", reason: "run_cap" }); continue; }
    if (opts.preview) { out.results.push({ code: pr.code, action: "preview", rate: d.ratePct, sellable: summed.sellable }); continue; }
    writes++;
    const dedupe = adsRestoreDedupeKey(pr.code, pr.decision_id);
    let decisionId: string | null = null;
    try {
      const dec = await insertDecision(sb, {
        actor: ADS_RESTORE_ACTOR, lever: "ads", usage_class: "light", status: "approved", sku: pr.code, platform: "ebay",
        dedupe_key: dedupe, issue_key: `ads-oos-${pr.code}`,
        proposal: `Put the ${d.ratePct}% Promoted Listings rate back on ${pr.code}: sellable qty is ${summed.sellable} again.`,
        rationale: `Paused at sellable 0 (decision ${pr.decision_id}). Restoring the stored rate; undo removes the ad again.`,
        metrics_before: { ad_rate_pct: 0, sellable: summed.sellable, listing_id: listingId, pause_decision_id: pr.decision_id },
        policy_flags: { hygiene: true, restore_of: pr.decision_id, undo: "remove_listing_ad", experiment: false },
      });
      if (!dec.created) { out.skipped++; out.results.push({ code: pr.code, action: "skip", reason: "already_restored" }); continue; }
      decisionId = dec.id;
    } catch (e) {
      out.failed++; out.results.push({ code: pr.code, action: "failed", reason: "decision_failed: " + errMsg(e) }); continue;
    }
    try {
      const r = await setListingAd(opts.supabaseUrl, opts.serviceKey, listingId, pr.code, d.ratePct as number);
      await transitionDecision(sb, decisionId, r.ok ? "acted" : "failed", r.detail, { metrics_after: { ad_rate_pct: r.ok ? d.ratePct : 0, sellable: summed.sellable, listing_id: listingId } });
      if (r.ok) { out.restored++; out.results.push({ code: pr.code, action: "restored", rate: d.ratePct }); }
      else { out.failed++; out.results.push({ code: pr.code, action: "failed", reason: r.detail }); }
    } catch (e) {
      out.failed++; out.results.push({ code: pr.code, action: "failed", reason: errMsg(e) });
    }
  }
  return out;
}
