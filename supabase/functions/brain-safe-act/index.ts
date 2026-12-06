// brain-safe-act — KK Brain safe acts from the admin bell (brain/04-safe-acts phase 3).
// Admin-only (requireAdminJson, signed-in admin user; no cron, no service-role callers). POST JSON:
//   { mode: "preview", notification_id }  DB-only: recompute sellable qty for a stock_sync bell item
//                                          and return before/after per SKU. No eBay calls.
//   { mode: "confirm", notification_id }  re-run every check, then lower eBay qty through the existing
//                                          sync-ebay-inventory-quantity function (one variant per call)
//                                          and write one brain_act_log row per SKU.
//   { mode: "undo", act_log_id }          (phase 4) restore before_qty for one applied act: only if the row
//                                          is applied, under 7 days old, live eBay qty still equals its
//                                          after_qty, the daily cap has room and the SKU is not do-not-list.
//                                          Marks the original row undone and logs a new row with undo_of.
// v1 is lower-only: never raises eBay qty except an undo back to a logged before_qty; never touches
// price, ads or titles.
// Every refusal returns { ok:false, error, reason }. Lookup errors fail closed.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersJson, json, requireAdminJson } from "../_shared/amazonAuthUtils.ts";
import { easternDateKey } from "../_shared/brainPulseUtils.ts";
import { createServiceClient, EBAY_API, getAccessToken } from "../_shared/ebayUtils.ts";
import { ebayInventoryFetch, isActiveOffer } from "../_shared/inventoryEbayCacheUtils.ts";
import {
  createInventorySyncRun,
  type EbayQuantityPatchItem,
  finalizeInventorySyncRun,
  loadEbaySyncCandidates,
  logInventorySyncResult,
  processEbayQuantityPatches,
} from "../_shared/inventoryEbaySyncUtils.ts";
import {
  loadEbayVariationChildCandidate,
  validateVariationChildCandidateForQty,
} from "../_shared/ebayVariationChildCandidateLoaders.ts";

const LOG_PREFIX = "[brain-safe-act]";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACT_TYPE = "ebay_qty_lower";
const UNDO_ACT_TYPE = "ebay_qty_undo";
const UNDO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const DAILY_CAP = 10;
const ITEM_ID_PREFIXES = ["stock-oos-live-", "stock-over-live-"];
const PRODUCT_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SYNC_FN = "sync-ebay-inventory-quantity";
const INV_API = `${EBAY_API}/sell/inventory/v1`;

type Mode = "preview" | "confirm" | "undo";
type Route = "update_qty" | "variation_child_update_qty";
/** act = lower needed and allowed; blocked = lower needed but a rule refuses it; skip = nothing to lower. */
type LineKind = "act" | "blocked" | "skip";

type ChannelRow = {
  variant_id: string;
  product_id: string;
  internal_sku: string | null;
  ebay_sku: string | null;
  ebay_cache_sku: string | null;
  ebay_current_qty: number | null;
  ebay_listing_status: string | null;
  ebay_sync_action: string | null;
  available_qty_nonneg: number | null;
  ebay_item_group_key: string | null;
  product_active_variant_count: number | null;
};

type Line = {
  variantId: string;
  sku: string | null;
  kind: LineKind;
  reason: string;
  route: Route | null;
  /** eBay qty from the cache (preview). Confirm re-reads the live offer before writing. */
  beforeQty: number | null;
  /** Sellable qty from admin stock (available_qty_nonneg). */
  afterQty: number | null;
  offerId: string | null;
  virtualBundle: boolean;
};

type ActOutcome = {
  variantId: string;
  sku: string | null;
  status: "applied" | "no_op" | "failed" | "not_attempted";
  beforeQty: number | null;
  afterQty: number | null;
  syncRunId: string | null;
  reason: string;
  logged: boolean;
};

const CHANNEL_COLUMNS = [
  "variant_id",
  "product_id",
  "internal_sku",
  "ebay_sku",
  "ebay_cache_sku",
  "ebay_current_qty",
  "ebay_listing_status",
  "ebay_sync_action",
  "available_qty_nonneg",
  "ebay_item_group_key",
  "product_active_variant_count",
].join(",");

function refuse(error: string, reason: string, extra: Record<string, unknown> = {}, status = 200): Response {
  return json({ ok: false, error, reason, ...extra }, status);
}

function asInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Start of today in America/New_York as an ISO instant (cap window). Falls back to the earlier offset. */
function easternDayStartIso(now: Date = new Date()): string {
  const key = easternDateKey(now);
  const [y, m, d] = key.split("-").map(Number);
  for (const offsetHours of [4, 5]) {
    const candidate = new Date(Date.UTC(y, m - 1, d, offsetHours));
    if (
      easternDateKey(candidate) === key &&
      easternDateKey(new Date(candidate.getTime() - 1)) !== key
    ) {
      return candidate.toISOString();
    }
  }
  return new Date(Date.UTC(y, m - 1, d, 4)).toISOString();
}

/** Bell item id from dedupe_key `<created_for_date>:<item id>`. */
function itemIdFromDedupeKey(dedupeKey: string): string {
  const idx = dedupeKey.indexOf(":");
  return idx >= 0 ? dedupeKey.slice(idx + 1) : dedupeKey;
}

// deno-lint-ignore no-explicit-any
async function countActsToday(service: any): Promise<{ used: number } | { error: string }> {
  const { count, error } = await service
    .from("brain_act_log")
    .select("id", { count: "exact", head: true })
    .in("status", ["applied", "undone"])
    .gte("created_at", easternDayStartIso());
  if (error) return { error: error.message };
  return { used: Number(count ?? 0) };
}

/**
 * Recompute every SKU of the product from admin stock (never the notification payload) and
 * classify it. Throws on any lookup error so the caller can fail closed.
 */
async function buildLines(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
): Promise<Line[]> {
  const { data: rowsData, error: rowsErr } = await service
    .from("v_inventory_channel_sync_candidates")
    .select(CHANNEL_COLUMNS)
    .eq("product_id", productId);
  if (rowsErr) throw new Error(`channel_rows_lookup_failed: ${rowsErr.message}`);
  const rows = (rowsData || []) as ChannelRow[];
  if (!rows.length) return [];

  // Virtual bundles (phase 1 rule 6): a bundle variant with an active virtual_bundle rule is
  // allowed only when live deduction is on (then the view's qty is the derived 2-pack qty).
  const variantIds = rows.map((r) => String(r.variant_id));
  const { data: ruleData, error: ruleErr } = await service
    .from("inventory_bundle_rules")
    .select("bundle_variant_id")
    .in("bundle_variant_id", variantIds)
    .eq("rule_type", "virtual_bundle")
    .eq("is_active", true);
  if (ruleErr) throw new Error(`bundle_rule_lookup_failed: ${ruleErr.message}`);
  const bundleVariantIds = new Set<string>(
    (ruleData || []).map((r: { bundle_variant_id: string }) => String(r.bundle_variant_id)),
  );
  const liveDeduction = new Map<string, boolean>();
  for (const id of bundleVariantIds) {
    const { data, error } = await service.rpc("is_bundle_live_deduction_enabled", {
      p_bundle_variant_id: id,
    });
    if (error) throw new Error(`bundle_live_deduction_lookup_failed: ${error.message}`);
    liveDeduction.set(id, data === true);
  }

  const lines: Line[] = [];
  for (const row of rows) {
    const variantId = String(row.variant_id);
    const sku = row.ebay_cache_sku || row.ebay_sku || row.internal_sku || null;
    const virtualBundle = bundleVariantIds.has(variantId);
    const status = String(row.ebay_listing_status || "").toLowerCase();
    const cacheQty = asInt(row.ebay_current_qty);
    const afterRaw = asInt(row.available_qty_nonneg);
    const afterQty = afterRaw === null ? null : Math.max(0, afterRaw);
    const base: Line = {
      variantId,
      sku,
      kind: "skip",
      reason: "",
      route: null,
      beforeQty: cacheQty,
      afterQty,
      offerId: null,
      virtualBundle,
    };

    if (status !== "active") {
      lines.push({ ...base, reason: `listing_not_active (${status || "unknown"})` });
      continue;
    }
    if (afterQty === null) {
      lines.push({ ...base, kind: "blocked", reason: "sellable_qty_unknown" });
      continue;
    }

    const isVariationGroup = Boolean(row.ebay_item_group_key) &&
      Number(row.product_active_variant_count || 0) > 1;

    if (isVariationGroup) {
      // Multi-variant listing → variation child path only when candidate state is variation_update_qty.
      const candidate = await loadEbayVariationChildCandidate({
        supabase: service,
        productId,
        variantId,
      }); // throws database_error on lookup failure
      const childQty = candidate ? asInt(candidate.ebay_child_qty) : null;
      const line: Line = {
        ...base,
        route: "variation_child_update_qty",
        beforeQty: childQty,
        sku: candidate?.cache_ebay_sku || candidate?.expected_ebay_sku || sku,
        offerId: candidate?.child_offer_id || null,
      };
      if (childQty === null) {
        lines.push({ ...line, reason: "ebay_qty_unknown (refresh eBay cache first)" });
        continue;
      }
      if (afterQty === childQty) {
        lines.push({ ...line, reason: "already_matched" });
        continue;
      }
      if (afterQty > childQty) {
        lines.push({ ...line, reason: "raise_not_allowed (restock sync is propose-only)" });
        continue;
      }
      if (virtualBundle && !liveDeduction.get(variantId)) {
        lines.push({ ...line, kind: "blocked", reason: "virtual_bundle_live_deduction_off" });
        continue;
      }
      const validation = validateVariationChildCandidateForQty(candidate);
      if (!validation.ok || validation.state !== "variation_update_qty") {
        lines.push({
          ...line,
          kind: "blocked",
          reason: `variation_state_${validation.state} (${validation.reason})`,
        });
        continue;
      }
      if (!line.offerId) {
        lines.push({ ...line, kind: "blocked", reason: "missing_child_offer_id" });
        continue;
      }
      lines.push({ ...line, kind: "act", reason: "lower_eligible" });
      continue;
    }

    if (cacheQty === null) {
      lines.push({ ...base, reason: "ebay_qty_unknown (refresh eBay cache first)" });
      continue;
    }
    if (afterQty === cacheQty) {
      lines.push({ ...base, reason: "already_matched" });
      continue;
    }
    if (afterQty > cacheQty) {
      lines.push({ ...base, reason: "raise_not_allowed (restock sync is propose-only)" });
      continue;
    }
    if (virtualBundle && !liveDeduction.get(variantId)) {
      lines.push({ ...base, kind: "blocked", reason: "virtual_bundle_live_deduction_off" });
      continue;
    }
    if (Number(row.product_active_variant_count || 0) > 1) {
      // Several active variants but no item group: they share one product-level listing/offer,
      // so a per-variant push is ambiguous. Propose-only.
      lines.push({ ...base, kind: "blocked", reason: "multi_variant_without_item_group" });
      continue;
    }
    if (row.ebay_sync_action !== "update_qty") {
      lines.push({ ...base, kind: "blocked", reason: `sync_action_${row.ebay_sync_action || "unknown"}` });
      continue;
    }
    // Reuse the qty sync's own eligibility (offer + listing id, not ended, not a group).
    const eligible = await loadEbaySyncCandidates(service, { variantIds: [variantId], limit: 1 });
    const match = eligible.find((c) => String(c.variant_id) === variantId);
    if (!match) {
      lines.push({ ...base, route: "update_qty", kind: "blocked", reason: "not_eligible_for_qty_sync (missing offer/listing id)" });
      continue;
    }
    lines.push({
      ...base,
      route: "update_qty",
      kind: "act",
      reason: "lower_eligible",
      sku: String(match.ebay_sku || match.internal_sku || sku || ""),
      offerId: match.ebay_offer_id ? String(match.ebay_offer_id) : null,
    });
  }
  return lines;
}

/** Read-only live offer GET: returns verified live qty, or a failure reason. */
async function readLiveOfferQty(
  accessToken: string,
  offerId: string,
): Promise<{ ok: true; qty: number } | { ok: false; reason: string }> {
  let res: { ok: boolean; status: number; data: unknown };
  try {
    res = await ebayInventoryFetch(accessToken, "GET", `${INV_API}/offer/${encodeURIComponent(offerId)}`);
  } catch (e) {
    return { ok: false, reason: `live_offer_lookup_error: ${errMsg(e)}` };
  }
  if (!res.ok) return { ok: false, reason: `live_offer_lookup_failed_${res.status}` };
  const offer = res.data;
  if (typeof offer !== "object" || offer === null || Array.isArray(offer)) {
    return { ok: false, reason: "live_offer_invalid_payload" };
  }
  const record = offer as Record<string, unknown>;
  if (!isActiveOffer(record)) return { ok: false, reason: "live_offer_not_active" };
  const qty = asInt(record.availableQuantity);
  if (qty === null) return { ok: false, reason: "live_qty_unknown" };
  return { ok: true, qty: Math.max(0, qty) };
}

// ---------------------------------------------------------------- undo (phase 4)

type ActLogRow = {
  id: string;
  notification_id: string | null;
  act_type: string;
  product_id: string | null;
  variant_id: string | null;
  sku: string | null;
  before_qty: number | null;
  after_qty: number | null;
  status: string;
  undo_of: string | null;
  created_at: string;
};

type UndoTarget =
  | { ok: true; route: Route; sku: string; offerId: string; listingId: string | null }
  | { ok: false; error: string; reason: string };

/** Find the live offer for the logged SKU, through the same view/loader the act used. Throws on lookup errors. */
async function resolveUndoTarget(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
  variantId: string,
  loggedSku: string,
): Promise<UndoTarget> {
  const { data: row, error } = await service
    .from("v_inventory_channel_sync_candidates")
    .select(
      "variant_id,product_id,internal_sku,ebay_sku,ebay_cache_sku,ebay_offer_id,ebay_listing_id,ebay_listing_status,ebay_item_group_key,product_active_variant_count",
    )
    .eq("product_id", productId)
    .eq("variant_id", variantId)
    .maybeSingle();
  if (error) throw new Error(`channel_row_lookup_failed: ${error.message}`);
  if (!row) return { ok: false, error: "variant_not_found", reason: "That variant no longer has eBay channel data." };
  const status = String(row.ebay_listing_status || "").toLowerCase();
  if (status !== "active") {
    return { ok: false, error: "listing_not_active", reason: `eBay listing is ${status || "unknown"}, not active.` };
  }

  const isVariationGroup = Boolean(row.ebay_item_group_key) && Number(row.product_active_variant_count || 0) > 1;
  if (isVariationGroup) {
    const candidate = await loadEbayVariationChildCandidate({ supabase: service, productId, variantId });
    if (!candidate) {
      return { ok: false, error: "variation_candidate_missing", reason: "No variation child row for this variant." };
    }
    const sku = candidate.cache_ebay_sku || candidate.expected_ebay_sku || "";
    if (sku !== loggedSku) {
      return { ok: false, error: "sku_changed", reason: `eBay SKU is now ${sku || "(none)"}, act logged ${loggedSku}.` };
    }
    if (!candidate.child_offer_id) {
      return { ok: false, error: "missing_offer_id", reason: "Variation child has no offer id." };
    }
    return {
      ok: true,
      route: "variation_child_update_qty",
      sku,
      offerId: candidate.child_offer_id,
      listingId: candidate.parent_ebay_listing_id,
    };
  }
  if (Number(row.product_active_variant_count || 0) > 1) {
    return { ok: false, error: "multi_variant_without_item_group", reason: "Several variants share one listing; undo by hand." };
  }

  const skus = [row.ebay_sku, row.ebay_cache_sku, row.internal_sku].map((v) => String(v || "").trim()).filter(Boolean);
  if (!skus.includes(loggedSku)) {
    return { ok: false, error: "sku_changed", reason: `eBay SKU is now ${skus[0] || "(none)"}, act logged ${loggedSku}.` };
  }
  let offerId = String(row.ebay_offer_id || "").trim();
  let listingId = String(row.ebay_listing_id || "").trim() || null;
  if (!offerId) {
    // Same fallback the qty sync uses: offerId from the eBay cache payload.
    const { data: cacheRows, error: cacheErr } = await service
      .from("ebay_listing_inventory_cache")
      .select("ebay_sku, ebay_item_id, raw_payload_json")
      .eq("product_id", productId)
      .eq("ebay_sku", loggedSku)
      .limit(1);
    if (cacheErr) throw new Error(`cache_offer_lookup_failed: ${cacheErr.message}`);
    const cache = (cacheRows || [])[0];
    const payload = cache && typeof cache.raw_payload_json === "object" && cache.raw_payload_json
      ? cache.raw_payload_json as Record<string, unknown>
      : {};
    offerId = typeof payload.offerId === "string" ? payload.offerId.trim() : "";
    if (!listingId && cache?.ebay_item_id) listingId = String(cache.ebay_item_id);
  }
  if (!offerId) return { ok: false, error: "missing_offer_id", reason: "No eBay offer id for this SKU." };
  return { ok: true, route: "update_qty", sku: loggedSku, offerId, listingId };
}

async function handleUndo(
  // deno-lint-ignore no-explicit-any
  service: any,
  actLogId: string,
  userId: string,
): Promise<Response> {
  // 1) The act row: applied lower act, not itself an undo.
  const { data: rowData, error: rowErr } = await service
    .from("brain_act_log")
    .select("id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, status, undo_of, created_at")
    .eq("id", actLogId)
    .maybeSingle();
  if (rowErr) return refuse("act_lookup_failed", rowErr.message, {}, 500);
  if (!rowData) return refuse("act_not_found", "That act log row does not exist.", {}, 404);
  const act = rowData as ActLogRow;
  if (act.act_type !== ACT_TYPE || act.undo_of) {
    return refuse("not_undoable", `Only ${ACT_TYPE} acts can be undone (this row is ${act.act_type}${act.undo_of ? ", an undo" : ""}).`);
  }
  if (act.status === "undone") return refuse("already_undone", "This act was already undone.");
  if (act.status !== "applied") return refuse("not_applied", `Only applied acts can be undone (status is ${act.status}).`);

  // 2) Age: under 7 days.
  const createdMs = Date.parse(String(act.created_at || ""));
  if (!Number.isFinite(createdMs)) return refuse("act_date_unknown", "Could not read when this act ran; refusing.");
  if (Date.now() - createdMs >= UNDO_WINDOW_MS) {
    return refuse("undo_window_expired", "Acts can only be undone within 7 days.");
  }

  const beforeQty = asInt(act.before_qty);
  const afterQty = asInt(act.after_qty);
  const productId = String(act.product_id || "");
  const variantId = String(act.variant_id || "");
  const loggedSku = String(act.sku || "").trim();
  if (beforeQty === null || afterQty === null || beforeQty < 0 || afterQty < 0) {
    return refuse("act_qty_unknown", "The act row has no usable before/after qty.");
  }
  if (beforeQty <= afterQty) {
    return refuse("nothing_to_restore", `Logged before qty ${beforeQty} is not above after qty ${afterQty}.`);
  }
  if (!UUID_RE.test(productId) || !UUID_RE.test(variantId) || !loggedSku) {
    return refuse("act_row_incomplete", "The act row is missing product, variant or SKU.");
  }

  // 3) Not already undone by a racing request.
  const { data: priorUndos, error: priorErr } = await service
    .from("brain_act_log")
    .select("id")
    .eq("undo_of", actLogId)
    .eq("status", "applied")
    .limit(1);
  if (priorErr) return refuse("undo_lookup_failed", priorErr.message, {}, 500);
  if (priorUndos && priorUndos.length) return refuse("already_undone", "An undo for this act is already logged.");

  // 4) Do-not-list, fail closed.
  const { data: product, error: prodErr } = await service
    .from("products")
    .select("id, code, ebay_do_not_list")
    .eq("id", productId)
    .maybeSingle();
  if (prodErr) {
    return refuse("do_not_list_lookup_failed", "Could not verify ebay_do_not_list; refusing.", { detail: prodErr.message }, 500);
  }
  if (!product) return refuse("product_not_found", "The product for this act no longer exists.");
  if (product.ebay_do_not_list === true) {
    return refuse("do_not_list", `${product.code} is now flagged ebay_do_not_list; no eBay acts.`);
  }
  if (product.ebay_do_not_list !== false) {
    return refuse("do_not_list_unknown", `ebay_do_not_list for ${product.code} is not readable; refusing.`);
  }

  // 5) Daily cap (an undo is one write).
  const capRes = await countActsToday(service);
  if ("error" in capRes) {
    return refuse("cap_lookup_failed", "Could not read today's act count from brain_act_log; refusing.", {
      detail: capRes.error,
    }, 500);
  }
  const cap = { used: capRes.used, limit: DAILY_CAP, remaining: Math.max(0, DAILY_CAP - capRes.used) };
  if (cap.used + 1 > DAILY_CAP) {
    return refuse("daily_cap_reached", `${cap.used}/${DAILY_CAP} act writes used today; undo needs 1.`, { cap });
  }

  // 6) Live offer for the same SKU.
  let target: UndoTarget;
  try {
    target = await resolveUndoTarget(service, productId, variantId, loggedSku);
  } catch (e) {
    return refuse("target_lookup_failed", "Could not resolve the eBay offer; refusing.", { detail: errMsg(e) }, 500);
  }
  if (!target.ok) return refuse(target.error, target.reason, { cap });

  if (Deno.env.get("EBAY_ENABLE_LIVE_QUANTITY_PATCH") !== "true") {
    return refuse("live_patch_disabled", "EBAY_ENABLE_LIVE_QUANTITY_PATCH is off; nothing written.", { cap });
  }

  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuse("ebay_not_connected", "Could not get an eBay token; nothing written.", { detail: errMsg(e), cap }, 503);
  }

  // 7) Live eBay qty must still equal the act's after_qty (read it, never assume).
  const live = await readLiveOfferQty(accessToken, target.offerId);
  if (!live.ok) return refuse("live_qty_unreadable", live.reason, { cap });
  if (live.qty !== afterQty) {
    return refuse(
      "live_qty_changed",
      `Live eBay qty is ${live.qty}, not the act's after qty ${afterQty} (sold or changed since); undo by hand.`,
      { cap },
    );
  }

  // 8) Restore through the shared qty sync path (same patch + cache update + sync run logging).
  const now = new Date().toISOString();
  const run = await createInventorySyncRun(service, {
    channel: "ebay",
    mode: "push",
    requestedBy: userId,
    candidateCount: 1,
    notes: `brain-safe-act undo of ${actLogId}`,
    triggerSource: "brain_safe_act_undo",
    triggerReferenceType: "brain_act_log",
    triggerReferenceId: actLogId,
  });
  const runId = run?.id ? String(run.id) : null;
  const item: EbayQuantityPatchItem = {
    variantId,
    productId,
    ebaySku: target.sku,
    offerId: target.offerId,
    listingId: target.listingId,
    targetQty: beforeQty,
    previousQty: live.qty,
  };
  let patchStatus: "success" | "failed" | "skipped" = "failed";
  let patchError = "";
  let responseRef: string | null = null;
  try {
    const { results, summary } = await processEbayQuantityPatches({
      client: service,
      accessToken,
      items: [item],
      preview: false,
      now,
    });
    const r = results[0];
    patchStatus = r?.status ?? "failed";
    patchError = r?.error || (r ? "" : "no_patch_result");
    responseRef = r?.responseRef ?? null;
    if (runId) {
      if (r) {
        await logInventorySyncResult(service, {
          runId,
          variantId,
          productId,
          sellerSku: target.sku,
          marketplaceId: "EBAY_US",
          ebayOfferId: target.offerId,
          ebayListingId: target.listingId,
          previousQty: live.qty,
          targetQty: beforeQty,
          status: r.status,
          action: "set_quantity",
          errorCode: r.errorCode ?? null,
          errorMessage: r.error ?? null,
          responseRef: r.responseRef ?? null,
        });
      }
      await finalizeInventorySyncRun(service, runId, summary, now);
    }
  } catch (e) {
    patchStatus = "failed";
    patchError = `patch_error: ${errMsg(e)}`;
    if (runId) await finalizeInventorySyncRun(service, runId, { succeeded: 0, failed: 1, skipped: 0 }, now);
  }

  const restored = patchStatus === "success";
  const { data: undoRow, error: undoLogErr } = await service
    .from("brain_act_log")
    .insert({
      notification_id: act.notification_id,
      act_type: UNDO_ACT_TYPE,
      product_id: productId,
      variant_id: variantId,
      sku: target.sku,
      before_qty: live.qty,
      after_qty: restored ? beforeQty : live.qty,
      sync_run_id: runId && UUID_RE.test(runId) ? runId : null,
      status: restored ? "applied" : "failed",
      undo_of: actLogId,
      error: restored ? null : (patchError || `patch_${patchStatus}`),
      created_by: userId,
    })
    .select("id")
    .maybeSingle();
  if (undoLogErr) console.error(LOG_PREFIX, "undo_log_insert_failed", actLogId, undoLogErr.message);

  if (!restored) {
    console.warn(`${LOG_PREFIX} undo ${actLogId} failed: ${patchError || patchStatus}`);
    return refuse("undo_failed", `eBay qty was not restored: ${patchError || patchStatus}.`, {
      act_log_id: actLogId,
      undo_log_id: undoRow?.id ?? null,
      logged: !undoLogErr,
      sync_run_id: runId,
      cap,
    });
  }

  const { data: marked, error: markErr } = await service
    .from("brain_act_log")
    .update({ status: "undone" })
    .eq("id", actLogId)
    .eq("status", "applied")
    .select("id");
  if (markErr) console.error(LOG_PREFIX, "undo_mark_failed", actLogId, markErr.message);

  console.log(`${LOG_PREFIX} undo ${actLogId} ${target.sku} ${live.qty}->${beforeQty}`);
  return json({
    ok: true,
    mode: "undo",
    act_log_id: actLogId,
    undo_log_id: undoRow?.id ?? null,
    sku: target.sku,
    route: target.route,
    from_qty: live.qty,
    restored_qty: beforeQty,
    sync_run_id: runId,
    response_ref: responseRef,
    logged: !undoLogErr,
    original_marked_undone: !markErr && Array.isArray(marked) && marked.length > 0,
    cap: { ...cap, used: cap.used + 1, remaining: Math.max(0, cap.remaining - 1) },
  });
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeadersJson });
  }
  if (req.method !== "POST") {
    return refuse("method_not_allowed", "Use POST with a JSON body.", {}, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return refuse("server_misconfigured", "Supabase env vars are missing on the function.", {}, 500);
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader) return refuse("unauthorized", "Sign in as admin first.", {}, 401);
  const admin = await requireAdminJson(createClient, supabaseUrl, supabaseAnonKey, authHeader, LOG_PREFIX);
  if (!admin.ok) {
    return admin.response.status === 401
      ? refuse("unauthorized", "Sign in as admin first.", {}, 401)
      : refuse("forbidden", "Admin access required.", {}, 403);
  }
  if (!admin.userId) {
    // Safe acts need Justin's own click (no cron / service-role / bulk callers).
    return refuse("admin_user_required", "Safe acts run only from a signed-in admin user, not a service key.", {}, 403);
  }

  // deno-lint-ignore no-explicit-any
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return refuse("invalid_json", "Body must be JSON: { mode, notification_id } or { mode: \"undo\", act_log_id }.", {}, 400);
  }
  const mode: Mode | null = body?.mode === "preview"
    ? "preview"
    : body?.mode === "confirm"
    ? "confirm"
    : body?.mode === "undo"
    ? "undo"
    : null;
  if (!mode) return refuse("invalid_mode", 'mode must be "preview", "confirm" or "undo".', {}, 400);
  if (mode === "undo") {
    const actLogId = typeof body?.act_log_id === "string" ? body.act_log_id.trim() : "";
    if (!UUID_RE.test(actLogId)) {
      return refuse("invalid_act_log_id", "act_log_id must be a brain_act_log uuid.", {}, 400);
    }
    return await handleUndo(createClient(supabaseUrl, supabaseServiceKey), actLogId, admin.userId);
  }
  const notificationId = typeof body?.notification_id === "string" ? body.notification_id.trim() : "";
  if (!UUID_RE.test(notificationId)) {
    return refuse("invalid_notification_id", "notification_id must be a bell item uuid.", {}, 400);
  }

  const service = createClient(supabaseUrl, supabaseServiceKey);

  // 1) Bell item: stock_sync with a stock-oos-live-/stock-over-live- id only.
  const { data: note, error: noteErr } = await service
    .from("brain_notifications")
    .select("id, dedupe_key, theme, dismissed_at, acted_at, created_for_date")
    .eq("id", notificationId)
    .maybeSingle();
  if (noteErr) return refuse("notification_lookup_failed", noteErr.message, {}, 500);
  if (!note) return refuse("notification_not_found", "That bell item no longer exists.", {}, 404);
  if (note.theme !== "stock_sync") {
    return refuse("not_stock_sync", "Only stock_sync bell items can be acted on.");
  }
  if (note.dismissed_at) {
    return refuse("notification_dismissed", "This bell item was dismissed.");
  }
  const itemId = itemIdFromDedupeKey(String(note.dedupe_key || ""));
  const prefix = ITEM_ID_PREFIXES.find((p) => itemId.startsWith(p));
  if (!prefix) {
    return refuse("not_actionable_item", `Item ${itemId || "(none)"} is not a stock-oos-live / stock-over-live item.`);
  }
  const productCode = itemId.slice(prefix.length);
  if (!PRODUCT_CODE_RE.test(productCode)) {
    return refuse("invalid_product_code", `Could not read a product code from ${itemId}.`);
  }

  // 2) Product + do-not-list, checked here directly and fail closed (the shared helper fails open).
  const { data: products, error: prodErr } = await service
    .from("products")
    .select("id, code, ebay_do_not_list")
    .eq("code", productCode)
    .limit(2);
  if (prodErr) {
    return refuse("do_not_list_lookup_failed", `Could not verify ebay_do_not_list for ${productCode}; refusing.`, {
      detail: prodErr.message,
    }, 500);
  }
  if (!products || products.length === 0) {
    return refuse("product_not_found", `No product with code ${productCode}.`);
  }
  if (products.length > 1) {
    return refuse("product_code_ambiguous", `More than one product has code ${productCode}.`);
  }
  const product = products[0] as { id: string; code: string; ebay_do_not_list: unknown };
  if (product.ebay_do_not_list === true) {
    return refuse("do_not_list", `${productCode} is flagged ebay_do_not_list; no eBay acts.`);
  }
  if (product.ebay_do_not_list !== false) {
    return refuse("do_not_list_unknown", `ebay_do_not_list for ${productCode} is not readable; refusing.`);
  }
  const productId = String(product.id);

  // 3) Recompute from admin stock (view + get_channel_sync_available_qty), never the payload.
  let lines: Line[];
  try {
    lines = await buildLines(service, productId);
  } catch (e) {
    const msg = errMsg(e);
    console.error(LOG_PREFIX, "recompute_failed", msg);
    return refuse("recompute_failed", "Could not recompute sellable vs eBay qty; refusing.", { detail: msg }, 500);
  }
  if (!lines.length) {
    return refuse("no_channel_rows", `No active variants with channel data for ${productCode}.`);
  }
  const acts = lines.filter((l) => l.kind === "act");
  const blocked = lines.filter((l) => l.kind === "blocked");

  // 4) Daily cap from brain_act_log (applied + undone today, America/New_York).
  const capRes = await countActsToday(service);
  if ("error" in capRes) {
    return refuse("cap_lookup_failed", "Could not read today's act count from brain_act_log; refusing.", {
      detail: capRes.error,
    }, 500);
  }
  const cap = { used: capRes.used, limit: DAILY_CAP, remaining: Math.max(0, DAILY_CAP - capRes.used) };

  const summary = {
    notification_id: notificationId,
    item_id: itemId,
    product_code: productCode,
    product_id: productId,
    lines: lines.map((l) => ({
      variant_id: l.variantId,
      sku: l.sku,
      kind: l.kind,
      route: l.route,
      before_qty: l.beforeQty,
      after_qty: l.afterQty,
      virtual_bundle: l.virtualBundle,
      reason: l.reason,
    })),
    cap,
  };

  let refusal: { error: string; reason: string } | null = null;
  if (blocked.length) {
    refusal = {
      error: "not_eligible",
      reason: blocked.map((l) => `${l.sku || l.variantId}: ${l.reason}`).join("; "),
    };
  } else if (!acts.length) {
    refusal = {
      error: "nothing_to_lower",
      reason: lines.map((l) => `${l.sku || l.variantId}: ${l.reason}`).join("; "),
    };
  } else if (cap.used + acts.length > DAILY_CAP) {
    refusal = {
      error: "daily_cap_reached",
      reason: `${cap.used}/${DAILY_CAP} act writes used today; this act needs ${acts.length}.`,
    };
  }

  if (mode === "preview") {
    // Best-effort audit of the preview (cap counts applied/undone only).
    if (!refusal) {
      const { error: logErr } = await service.from("brain_act_log").insert(acts.map((l) => ({
        notification_id: notificationId,
        act_type: ACT_TYPE,
        product_id: productId,
        variant_id: l.variantId,
        sku: l.sku,
        before_qty: l.beforeQty,
        after_qty: l.afterQty,
        status: "previewed",
        created_by: admin.userId,
      })));
      if (logErr) console.warn(LOG_PREFIX, "preview_log_failed", logErr.message);
    }
    return json({
      ok: true,
      mode: "preview",
      can_confirm: !refusal,
      refusal,
      ...summary,
      note: "Preview reads admin stock and the eBay qty cache only. Confirm re-checks and reads the live eBay qty before writing.",
    });
  }

  // ---- confirm ----
  if (refusal) return refuse(refusal.error, refusal.reason, summary);

  let accessToken: string;
  try {
    accessToken = await getAccessToken(createServiceClient());
  } catch (e) {
    return refuse("ebay_not_connected", "Could not get an eBay token; nothing written.", { detail: errMsg(e), ...summary }, 503);
  }

  const syncContext = {
    triggerSource: "brain_safe_act",
    triggerReferenceType: "brain_notification",
    triggerReferenceId: notificationId,
  };
  const outcomes: ActOutcome[] = [];
  let stop = false;

  const logAct = async (
    l: Line,
    status: "applied" | "failed",
    beforeQty: number | null,
    afterQty: number | null,
    syncRunId: string | null,
    error: string | null,
  ): Promise<boolean> => {
    const { error: logErr } = await service.from("brain_act_log").insert({
      notification_id: notificationId,
      act_type: ACT_TYPE,
      product_id: productId,
      variant_id: l.variantId,
      sku: l.sku,
      before_qty: beforeQty,
      after_qty: afterQty,
      sync_run_id: syncRunId && UUID_RE.test(syncRunId) ? syncRunId : null,
      status,
      error,
      created_by: admin.userId,
    });
    if (logErr) console.error(LOG_PREFIX, "act_log_insert_failed", l.variantId, logErr.message);
    return !logErr;
  };

  for (const l of acts) {
    if (stop) {
      outcomes.push({
        variantId: l.variantId,
        sku: l.sku,
        status: "not_attempted",
        beforeQty: l.beforeQty,
        afterQty: l.afterQty,
        syncRunId: null,
        reason: "stopped_after_earlier_failure",
        logged: false,
      });
      continue;
    }
    const target = l.afterQty as number;

    // Lower-only against the LIVE eBay qty, not the cache (phase 1 rule 8).
    const live = l.offerId ? await readLiveOfferQty(accessToken, l.offerId) : { ok: false as const, reason: "missing_offer_id" };
    if (!live.ok) {
      const logged = await logAct(l, "failed", l.beforeQty, target, null, live.reason);
      outcomes.push({ variantId: l.variantId, sku: l.sku, status: "failed", beforeQty: l.beforeQty, afterQty: target, syncRunId: null, reason: live.reason, logged });
      stop = true;
      continue;
    }
    if (live.qty <= target) {
      const reason = `no_op: live eBay qty ${live.qty} already at or below sellable ${target}`;
      const logged = await logAct(l, "failed", live.qty, live.qty, null, reason);
      outcomes.push({ variantId: l.variantId, sku: l.sku, status: "no_op", beforeQty: live.qty, afterQty: live.qty, syncRunId: null, reason, logged });
      continue;
    }

    // Existing qty sync path: one variant per call (never productIds, which can push siblings).
    const syncBody = l.route === "variation_child_update_qty"
      ? { mode: "variation_child_update_qty", productId, variantId: l.variantId, quantity: target, preview: false, syncContext }
      : { mode: "update_qty", variantIds: [l.variantId], limit: 1, preview: false, syncContext };

    // deno-lint-ignore no-explicit-any
    let data: any = null;
    let httpStatus = 0;
    try {
      const resp = await fetch(`${supabaseUrl}/functions/v1/${SYNC_FN}`, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          apikey: supabaseAnonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(syncBody),
      });
      httpStatus = resp.status;
      data = await resp.json().catch(() => null);
    } catch (e) {
      const reason = `sync_call_failed: ${errMsg(e)}`;
      const logged = await logAct(l, "failed", live.qty, target, null, reason);
      outcomes.push({ variantId: l.variantId, sku: l.sku, status: "failed", beforeQty: live.qty, afterQty: target, syncRunId: null, reason, logged });
      stop = true;
      continue;
    }

    const runId = typeof data?.runId === "string" ? data.runId : null;
    let status: "applied" | "no_op" | "failed" = "failed";
    let reason = "";
    let afterQty: number | null = target;

    if (l.route === "variation_child_update_qty") {
      const s = String(data?.status || "");
      if (s === "success" && !String(data?.responseRef || "").startsWith("live_already_matched")) {
        status = "applied";
        reason = "lowered";
      } else if (s === "success" || s === "skipped") {
        status = "no_op";
        reason = `no_op: ${data?.message || "eBay child qty already matched"}`;
        afterQty = live.qty;
      } else if (s === "dry_run") {
        reason = "dry_run: live eBay qty patch is disabled (EBAY_ENABLE_LIVE_QUANTITY_PATCH)";
      } else {
        reason = `${s || `http_${httpStatus}`}: ${data?.error || data?.errorCode || data?.message || "variation sync did not apply"}`;
      }
    } else if (data?.error === "live_patch_disabled") {
      reason = "live_patch_disabled: EBAY_ENABLE_LIVE_QUANTITY_PATCH is off";
    } else if (!data || data.ok !== true) {
      reason = `sync_failed_http_${httpStatus}: ${data?.error || data?.message || "no response"}`;
    } else if (data.preview === true) {
      reason = "dry_run: sync ran as preview";
    } else {
      // deno-lint-ignore no-explicit-any
      const r = (Array.isArray(data.results) ? data.results : []).find((x: any) => String(x?.variantId) === l.variantId);
      if (!r) {
        reason = `no_sync_result: ${data.message || "variant was not an eligible update_qty candidate"}`;
      } else if (r.status === "success" && !String(r.responseRef || "").startsWith("live_already_matched") && r.responseRef !== "preview") {
        status = "applied";
        reason = "lowered";
        const pushed = asInt(r.targetQty);
        if (pushed !== null && pushed !== target) {
          afterQty = pushed;
          reason = `lowered (sellable changed during act: pushed ${pushed}, checked ${target})`;
        }
      } else if (r.status === "success" || r.status === "skipped") {
        status = "no_op";
        reason = `no_op: ${r.responseRef || r.error || "already matched"}`;
        afterQty = live.qty;
      } else {
        reason = `failed: ${r.error || r.errorCode || "eBay update failed"}`;
      }
    }

    const logged = await logAct(
      l,
      status === "applied" ? "applied" : "failed",
      live.qty,
      afterQty,
      runId,
      status === "applied" ? null : reason,
    );
    outcomes.push({ variantId: l.variantId, sku: l.sku, status, beforeQty: live.qty, afterQty, syncRunId: runId, reason, logged });
    if (status === "failed") stop = true;
  }

  const applied = outcomes.filter((o) => o.status === "applied").length;
  const failed = outcomes.filter((o) => o.status === "failed" || o.status === "not_attempted").length;

  if (applied > 0 && !note.acted_at) {
    const { error: actedErr } = await service
      .from("brain_notifications")
      .update({ acted_at: new Date().toISOString() })
      .eq("id", notificationId)
      .is("acted_at", null);
    if (actedErr) console.warn(LOG_PREFIX, "acted_at_update_failed", actedErr.message);
  }

  console.log(`${LOG_PREFIX} confirm ${productCode} applied=${applied} failed=${failed} lines=${outcomes.length}`);

  const results = outcomes.map((o) => ({
    variant_id: o.variantId,
    sku: o.sku,
    status: o.status,
    before_qty: o.beforeQty,
    after_qty: o.afterQty,
    sync_run_id: o.syncRunId,
    reason: o.reason,
    logged: o.logged,
  }));

  if (failed > 0) {
    return json({
      ok: false,
      mode: "confirm",
      error: "act_failed",
      reason: outcomes.filter((o) => o.status === "failed").map((o) => `${o.sku || o.variantId}: ${o.reason}`).join("; "),
      applied,
      results,
      ...summary,
      cap: { ...cap, used: cap.used + applied, remaining: Math.max(0, cap.remaining - applied) },
    });
  }

  return json({
    ok: true,
    mode: "confirm",
    applied,
    results,
    ...summary,
    cap: { ...cap, used: cap.used + applied, remaining: Math.max(0, cap.remaining - applied) },
  });
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    console.error(LOG_PREFIX, "unhandled", errMsg(e));
    return refuse("internal_error", "Unexpected error; check brain_act_log before retrying.", { detail: errMsg(e) }, 500);
  }
});

