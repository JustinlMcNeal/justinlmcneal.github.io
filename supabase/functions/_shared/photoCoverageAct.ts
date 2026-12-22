/**
 * KK Brain listing photo coverage — upload, add, and undo actions for brain-safe-act image_auto
 * (plan brain/68 phase 8).
 * Pure TS + injected service/manageListing/storage helpers; zero node:* imports.
 */

import {
  DEFAULT_SLOT_MAX,
  buildAfterUrls,
  checkUsedRealOnly,
  isFrozenOrBlockedSku,
  isPhotoOrigin,
  isShotType,
  type PhotoOrigin,
  type ShotType,
} from "./photoCoverageCore.ts";
import { easternDateString } from "./photoCoverageLoad.ts";

export const COVERAGE_ACTIONS = ["coverage_upload", "coverage_add", "coverage_undo", "coverage_refresh"] as const;
export type CoverageAction = (typeof COVERAGE_ACTIONS)[number];
export const COVERAGE_PROVENANCE = "coverage_upload";

export function isCoverageAction(action: unknown): action is CoverageAction {
  return typeof action === "string" && (COVERAGE_ACTIONS as readonly string[]).includes(action);
}

/** Pure image header dimension parser for JPEG / PNG / WebP (no node:* or Deno-only deps). */
export function parseImageDimensions(bytes: Uint8Array): { width: number; height: number; format: "jpeg" | "png" | "webp" } | null {
  if (!bytes || bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16, height@20
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes.length >= 24) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20), format: "png" };
  }
  // JPEG: FF D8
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width, height, format: "jpeg" };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  // WebP: RIFF....WEBP
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 && bytes.length >= 30) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8X") {
      const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width: w, height: h, format: "webp" };
    }
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const w = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      const h = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
      return { width: w, height: h, format: "webp" };
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const b0 = bytes[21], b1 = bytes[22], b2 = bytes[23], b3 = bytes[24];
      const w = 1 + (((b1 & 0x3f) << 8) | b0);
      const h = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return { width: w, height: h, format: "webp" };
    }
  }
  return null;
}

export function decodeBase64Bytes(input: string): Uint8Array {
  const cleaned = input.replace(new RegExp("^data:image/[a-z0-9.+-]+;base64,", "i"), "").replace(/\s+/g, "");
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface CoverageActDeps {
  callManageListing: (body: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  uploadStorageJpeg?: (storagePath: string, bytes: Uint8Array) => Promise<{ ok: true; publicUrl: string } | { ok: false; error: string }>;
  encodeJpeg?: (bytes: Uint8Array, maxLongestSide: number) => Promise<Uint8Array>;
  supabaseUrl?: string;
  now?: () => Date;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function readLiveForAct(
  deps: Pick<CoverageActDeps, "callManageListing">,
  product: { ebay_sku?: string | null; ebay_item_group_key?: string | null },
): Promise<{ ok: true; isGroup: boolean; imageUrls: string[]; quantity: number; condition: string; group?: Record<string, unknown> } | { ok: false; error: string }> {
  const isGroup = Boolean(product.ebay_item_group_key);
  const unwrap = (res: Record<string, unknown> | null): { ok: boolean; payload: Record<string, unknown> | null; error: string } => {
    if (!res) return { ok: false, payload: null, error: "empty_response" };
    if (res.threw) return { ok: false, payload: null, error: String(res.threw) };
    if (res.ok === false) return { ok: false, payload: null, error: String(res.error ?? "call_failed") };
    if (typeof res.httpStatus === "number" && (res.httpStatus < 200 || res.httpStatus >= 300)) {
      const d = res.data as Record<string, unknown> | null;
      return { ok: false, payload: null, error: String(d?.error ?? ("http_" + res.httpStatus)) };
    }
    const payload = (res.data && typeof res.data === "object" ? res.data : res) as Record<string, unknown>;
    if (payload.success === false) return { ok: false, payload: null, error: String(payload.error ?? "ebay_call_failed") };
    return { ok: true, payload, error: "" };
  };
  if (isGroup) {
    const r = await deps.callManageListing({ action: "get_item_group", inventoryItemGroupKey: product.ebay_item_group_key });
    const u = unwrap(r);
    const g = (u.payload?.itemGroup ?? u.payload?.group ?? u.payload) as Record<string, unknown> | null;
    if (!u.ok || !g) return { ok: false, error: u.error || "get_item_group_failed" };
    // update_item_group PUTs the whole group, so a snapshot without title or variants would blank the listing.
    const hasVariants = Array.isArray(g.variantSKUs) && g.variantSKUs.some((s) => typeof s === "string" && s.trim());
    if (typeof g.title !== "string" || !g.title.trim() || !hasVariants) return { ok: false, error: "group_snapshot_incomplete" };
    const urls = [...new Set((Array.isArray(g.imageUrls) ? g.imageUrls : []).filter((x): x is string => typeof x === "string" && x.length > 0))];
    let condition = "NEW";
    const vSkus = Array.isArray(g.variantSKUs) ? g.variantSKUs : [];
    if (vSkus.length > 0 && typeof vSkus[0] === "string") {
      const vr = await deps.callManageListing({ action: "get_item", sku: vSkus[0] });
      const vu = unwrap(vr);
      const vi = (vu.payload?.item ?? vu.payload) as Record<string, unknown> | null;
      if (vi && typeof vi.condition === "string") condition = vi.condition;
    }
    return { ok: true, isGroup: true, imageUrls: urls, quantity: 0, condition, group: g };
  }
  const r = await deps.callManageListing({ action: "get_item", sku: product.ebay_sku });
  const u = unwrap(r);
  const item = (u.payload?.item ?? u.payload) as Record<string, unknown> | null;
  if (!u.ok || !item) return { ok: false, error: u.error || "get_item_failed" };
  const prod = (item.product && typeof item.product === "object" ? item.product : {}) as Record<string, unknown>;
  const rawUrls = Array.isArray(prod.imageUrls) ? prod.imageUrls : (Array.isArray(item.imageUrls) ? item.imageUrls : []);
  const urls = [...new Set(rawUrls.filter((u): u is string => typeof u === "string" && u.length > 0))];
  const avail = (item.availability as Record<string, unknown> | undefined)?.shipToLocationAvailability as Record<string, unknown> | undefined;
  const qty = Number(avail?.quantity ?? item.quantity ?? 0) || 0;
  return { ok: true, isGroup: false, imageUrls: urls, quantity: qty, condition: typeof item.condition === "string" ? item.condition : "NEW" };
}

async function writeLiveUrls(
  deps: Pick<CoverageActDeps, "callManageListing">,
  product: { ebay_sku?: string | null; ebay_item_group_key?: string | null },
  live: { isGroup: boolean; quantity: number; group?: Record<string, unknown> },
  imageUrls: string[],
): Promise<{ ok: boolean; error?: string }> {
  const isWriteOk = (r: Record<string, unknown> | null): { ok: boolean; error?: string } => {
    if (!r) return { ok: false, error: "empty_response" };
    if (r.threw) return { ok: false, error: String(r.threw) };
    if (r.ok === false) return { ok: false, error: String(r.error ?? "write_failed") };
    if (typeof r.httpStatus === "number" && (r.httpStatus < 200 || r.httpStatus >= 300)) {
      const d = r.data as Record<string, unknown> | null;
      return { ok: false, error: String(d?.error ?? ("http_" + r.httpStatus)) };
    }
    const d = r.data as Record<string, unknown> | null;
    if (d && d.success === false) return { ok: false, error: String(d.error ?? "ebay_write_failed") };
    return { ok: true };
  };
  if (live.isGroup) {
    const g = live.group ?? {};
    const r = await deps.callManageListing({
      action: "update_item_group",
      inventoryItemGroupKey: product.ebay_item_group_key,
      title: g.title,
      description: g.description == null ? "" : String(g.description),
      imageUrls,
      aspects: g.aspects ?? {},
      variantSKUs: g.variantSKUs,
      variesBy: g.variesBy ?? {},
    });
    return isWriteOk(r);
  }
  const r = await deps.callManageListing({
    action: "update_item",
    sku: product.ebay_sku,
    product: { imageUrls, ...(live.quantity > 0 ? { quantity: live.quantity } : {}) },
  });
  return isWriteOk(r);
}

/** brain_decisions_guard allows only proposed -> approved -> acted, so a finished item takes both steps. */
export async function closeNeedsImageDecision(
  // deno-lint-ignore no-explicit-any
  service: any,
  id: string,
  nowIso: string,
  note: string,
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  const ap = await service.from("brain_decisions").update({ status: "approved", updated_at: nowIso }).eq("id", id);
  if (ap?.error) return false;
  const ac = await service.from("brain_decisions").update({ status: "acted", status_note: note, ...extra, updated_at: nowIso }).eq("id", id);
  return !ac?.error;
}

/**
 * Drop shots that now have an uploaded photo (added or queued) or a "not applicable" override from the open
 * Needs image item, and close the item once nothing is missing. The nightly coverage check rebuilds it from eBay.
 */
export async function refreshNeedsImageItem(
  // deno-lint-ignore no-explicit-any
  service: any,
  productId: string,
  now: Date,
): Promise<{ open: boolean; closed: boolean; remaining: string[] }> {
  const dec = await service.from("brain_decisions").select("id, sku, metrics_before")
    .eq("dedupe_key", `photo-coverage:${productId}`).eq("status", "proposed").maybeSingle();
  if (dec.error || !dec.data) return { open: false, closed: false, remaining: [] };
  const mb = (dec.data.metrics_before ?? {}) as Record<string, unknown>;
  const shots = (Array.isArray(mb.shots) ? mb.shots : []) as Array<Record<string, unknown>>;
  const missing = Array.isArray(mb.missing_shots) ? (mb.missing_shots as string[]) : shots.map((s) => String(s.shot_type));

  const [lblRes, ovrRes] = await Promise.all([
    service.from("brain_photo_labels").select("shot_type, queued_for_add, added_at").eq("product_id", productId),
    service.from("brain_photo_shot_overrides").select("shot_type, not_applicable").eq("product_id", productId),
  ]);
  const done = new Set<string>();
  for (const r of (lblRes.data ?? []) as Array<Record<string, unknown>>) {
    if (r.added_at || r.queued_for_add === true) done.add(String(r.shot_type));
  }
  for (const r of (ovrRes.data ?? []) as Array<Record<string, unknown>>) {
    if (r.not_applicable === true) done.add(String(r.shot_type));
  }
  const remaining = missing.filter((s) => !done.has(s));
  if (remaining.length === missing.length) return { open: true, closed: false, remaining };

  const required = Number(mb.required ?? 0) || missing.length;
  const present = Math.max(0, required - remaining.length);
  const nowIso = now.toISOString();
  if (remaining.length === 0) {
    const cl = await closeNeedsImageDecision(service, dec.data.id, nowIso,
      "Photo coverage complete (all missing shots uploaded or marked not applicable).",
      { metrics_before: { ...mb, present, missing_shots: [], shots: [] } });
    return { open: !cl, closed: cl, remaining };
  }
  const keep = new Set(remaining);
  await service.from("brain_decisions").update({
    proposal: `Needs image (${present}/${required} shots): ${dec.data.sku} — ${String(mb.name ?? dec.data.sku)}`,
    metrics_before: { ...mb, present, missing_shots: remaining, shots: shots.filter((s) => keep.has(String(s.shot_type))) },
    updated_at: nowIso,
  }).eq("id", dec.data.id);
  return { open: true, closed: false, remaining };
}

export async function runCoverageAction(
  // deno-lint-ignore no-explicit-any
  service: any,
  body: Record<string, unknown>,
  deps: CoverageActDeps,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const action = String(body.action ?? "") as CoverageAction;
  const dryRun = body.dry_run === true;
  const now = deps.now ? deps.now() : new Date();
  const refuse = (error: string, reason: string, extra: Record<string, unknown> = {}, status = 400) => ({
    status,
    body: { ok: false, mode: "image_auto", action, error, reason, ...extra },
  });

  if (action === "coverage_upload") {
    const productId = String(body.product_id ?? "").trim();
    const shotType = body.shot_type;
    const origin = body.origin;
    const imgB64 = typeof body.image_base64 === "string" ? body.image_base64 : (typeof body.data_url === "string" ? body.data_url : "");
    if (!productId) return refuse("missing_product_id", "product_id is required.");
    if (!isShotType(shotType)) return refuse("invalid_shot_type", "shot_type must be a valid SHOTS.md key.");
    if (!isPhotoOrigin(origin)) return refuse("invalid_origin", 'origin must be "real" or "generated".');
    if (!imgB64) return refuse("missing_image", "image_base64 (or data_url) is required.");

    const pr = await service.from("products")
      .select("id, code, ebay_sku, ebay_item_group_key, ebay_do_not_list, site_only_backorder, is_active")
      .eq("id", productId).maybeSingle();
    if (pr.error || !pr.data) return refuse("product_not_found", "Product not found.", {}, 404);
    const product = pr.data as Record<string, unknown>;
    const sku = String(product.code ?? product.ebay_sku ?? productId);
    if (isFrozenOrBlockedSku(sku, product.ebay_do_not_list === true, product.site_only_backorder === true)) {
      return refuse("sku_blocked", "Listing is do-not-list, frozen, or backorder; coverage upload refused.", { sku }, 403);
    }

    const rawBytes = decodeBase64Bytes(imgB64);
    const parsed = parseImageDimensions(rawBytes);
    const width = parsed?.width ?? Number(body.width ?? 0);
    const height = parsed?.height ?? Number(body.height ?? 0);
    if (!width || !height || Math.min(width, height) < 500) {
      return refuse("image_too_small", `Shortest side must be at least 500 px (got ${width}x${height}).`, { width, height });
    }

    const live = await readLiveForAct(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    });
    if (!live.ok) return refuse("live_read_failed", live.error, {}, 502);

    const usedCheck = checkUsedRealOnly(live.condition, shotType, origin as PhotoOrigin);
    if (!usedCheck.ok) return refuse(usedCheck.code, usedCheck.reason, { condition: live.condition, shot_type: shotType, origin }, 400);

    const jpegBytes = deps.encodeJpeg ? await deps.encodeJpeg(rawBytes, 1600) : rawBytes;
    const fileId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const storagePath = `brain-photo-coverage/${productId}/${fileId}.jpg`;

    let publicUrl = `${deps.supabaseUrl || "https://yxdzvzscufkvewecvagq.supabase.co"}/storage/v1/object/public/products/${storagePath}`;
    if (!dryRun) {
      if (deps.uploadStorageJpeg) {
        const up = await deps.uploadStorageJpeg(storagePath, jpegBytes);
        if (!up.ok) return refuse("storage_upload_failed", up.error, {}, 502);
        publicUrl = up.publicUrl;
      } else {
        const up = await service.storage.from("products").upload(storagePath, jpegBytes, { contentType: "image/jpeg", upsert: false });
        if (up.error) return refuse("storage_upload_failed", String(up.error.message ?? up.error), {}, 502);
        const pub = service.storage.from("products").getPublicUrl(storagePath);
        if (pub?.data?.publicUrl) publicUrl = pub.data.publicUrl;
      }

      // Record provenance in brain_image_originals (append-only, source = coverage_upload)
      await service.from("brain_image_originals").insert({
        product_id: productId,
        sku,
        url: publicUrl,
        source: COVERAGE_PROVENANCE,
      });

      // Upsert label row (label_source = upload, confirmed immediately, queued_for_add = true)
      const lbl = await service.from("brain_photo_labels").upsert({
        product_id: productId,
        live_url: publicUrl,
        source_url: publicUrl,
        shot_type: shotType,
        origin,
        label_source: "upload",
        confidence: 1.0,
        confirmed_at: now.toISOString(),
        queued_for_add: true,
        queued_at: now.toISOString(),
        updated_at: now.toISOString(),
      }, { onConflict: "product_id,live_url" }).select("id").maybeSingle();
      if (lbl.error) return refuse("label_save_failed", String(lbl.error.message ?? lbl.error), {}, 500);
      const needsImage = await refreshNeedsImageItem(service, productId, now);

      // Check open experiments (any lever)
      const expRes = await service.from("brain_experiments").select("id, lever").eq("product_id", productId).in("status", ["active", "proposed"]).limit(1);
      const hasOpenExp = (expRes.data ?? []).length > 0;
      if (hasOpenExp || body.queue_only === true) {
        return {
          status: 200,
          body: {
            ok: true,
            mode: "image_auto",
            action,
            queued: true,
            added: false,
            reason: hasOpenExp ? "open_experiment_waiting" : "queued_by_request",
            product_id: productId,
            sku,
            shot_type: shotType,
            origin,
            public_url: publicUrl,
            label_id: lbl.data?.id ?? null,
            needs_image: needsImage,
          },
        };
      }

      // No open experiment -> call coverage_add immediately
      const addRes = await runCoverageAction(service, {
        action: "coverage_add",
        product_id: productId,
        live_url: publicUrl,
        shot_type: shotType,
        label_id: lbl.data?.id ?? null,
        dry_run: false,
      }, deps);
      return {
        status: addRes.status,
        body: {
          ...addRes.body,
          uploaded: true,
          public_url: publicUrl,
          queued: addRes.body.written !== true,
          added: addRes.body.written === true,
          needs_image: needsImage,
        },
      };
    }

    return {
      status: 200,
      body: { ok: true, mode: "image_auto", action, dry_run: true, product_id: productId, sku, shot_type: shotType, origin, width, height, storage_path: storagePath },
    };
  }

  if (action === "coverage_add") {
    const productId = String(body.product_id ?? "").trim();
    const targetUrl = String(body.live_url ?? "").trim();
    const shotType = body.shot_type;
    if (!productId || !targetUrl || !isShotType(shotType)) {
      return refuse("invalid_params", "product_id, live_url, and valid shot_type are required.");
    }

    // 1) Governor check: kill switch, flag, daily cap
    const setRes = await service.from("brain_settings").select("acts_enabled, act_type_enabled, daily_caps").eq("id", 1).maybeSingle();
    if (setRes.error || !setRes.data) return refuse("settings_unavailable", "Could not read brain_settings.", {}, 500);
    const settings = setRes.data as Record<string, unknown>;
    if (settings.acts_enabled !== true) return refuse("kill_switch_off", "Kill switch (acts_enabled) is off.", {}, 403);
    if ((settings.act_type_enabled as Record<string, unknown> | null)?.photo_coverage_ebay !== true) {
      return refuse("act_type_disabled", "act_type_enabled.photo_coverage_ebay is false.", {}, 403);
    }
    const cap = Number((settings.daily_caps as Record<string, unknown> | null)?.photo_coverage ?? 10) || 10;
    const startOfDay = new Date(easternDateString(now) + "T00:00:00-05:00").toISOString();
    const cntRes = await service.from("brain_act_log").select("id", { count: "exact", head: true })
      .eq("act_type", "photo_coverage").eq("status", "applied").gte("created_at", startOfDay);
    if ((Number(cntRes.count ?? 0) || 0) >= cap) {
      return refuse("daily_cap_reached", `Daily cap (${cap}) for photo_coverage reached.`, { cap }, 429);
    }

    // 2) Product + DNL/frozen/backorder + open experiment
    const pr = await service.from("products")
      .select("id, code, ebay_sku, ebay_item_group_key, ebay_do_not_list, site_only_backorder, is_active")
      .eq("id", productId).maybeSingle();
    if (pr.error || !pr.data) return refuse("product_not_found", "Product not found.", {}, 404);
    const product = pr.data as Record<string, unknown>;
    const sku = String(product.code ?? product.ebay_sku ?? productId);
    if (isFrozenOrBlockedSku(sku, product.ebay_do_not_list === true, product.site_only_backorder === true)) {
      return refuse("sku_blocked", "Listing is do-not-list, frozen, or backorder.", { sku }, 403);
    }

    const expRes = await service.from("brain_experiments").select("id, lever").eq("product_id", productId).in("status", ["active", "proposed"]).limit(1);
    if ((expRes.data ?? []).length > 0) {
      return refuse("open_experiment", "Listing has an open experiment; photo stays queued until it closes.", { sku }, 409);
    }

    // 3) Read live set + labels and compute placement
    const live = await readLiveForAct(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    });
    if (!live.ok) return refuse("live_read_failed", live.error, {}, 502);
    if (live.imageUrls.length >= DEFAULT_SLOT_MAX && !live.imageUrls.includes(targetUrl)) {
      return refuse("slots_full", `Listing already has ${live.imageUrls.length} of ${DEFAULT_SLOT_MAX} photos.`, {}, 400);
    }

    const lblRes = await service.from("brain_photo_labels").select("live_url, shot_type").eq("product_id", productId);
    const labelsByUrl: Record<string, ShotType> = {};
    for (const r of (lblRes.data ?? []) as Array<Record<string, unknown>>) {
      if (typeof r.live_url === "string" && isShotType(r.shot_type)) labelsByUrl[r.live_url] = r.shot_type;
    }
    const beforeUrls = live.imageUrls;
    const afterUrls = buildAfterUrls(beforeUrls, labelsByUrl, targetUrl, shotType);

    if (dryRun) {
      return {
        status: 200,
        body: { ok: true, mode: "image_auto", action, dry_run: true, written: false, product_id: productId, sku, shot_type: shotType, before_urls: beforeUrls, after_urls: afterUrls },
      };
    }

    // 4) Write live eBay set + read back
    const wr = await writeLiveUrls(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    }, live, afterUrls);
    if (!wr.ok) return refuse("ebay_write_failed", wr.error ?? "eBay update failed", {}, 502);

    const back = await readLiveForAct(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    });
    const readBackOk = back.ok && arraysEqual(back.imageUrls, afterUrls);

    // 5) Log brain_act_log (real schema columns: before_text / after_text hold structured JSON)
    const actIns = await service.from("brain_act_log").insert({
      act_type: "photo_coverage",
      product_id: productId,
      sku,
      status: "applied",
      lever: "photo_coverage",
      before_text: JSON.stringify({ imageUrls: beforeUrls, shot_type: shotType, added_url: targetUrl }),
      after_text: JSON.stringify({ imageUrls: afterUrls, shot_type: shotType, added_url: targetUrl, read_back_ok: readBackOk, provenance: COVERAGE_PROVENANCE }),
    }).select("id").maybeSingle();
    const actLogId = actIns.data?.id ?? null;

    // 6) Mark label added
    await service.from("brain_photo_labels").update({
      queued_for_add: false,
      added_at: now.toISOString(),
      added_act_log_id: actLogId,
      updated_at: now.toISOString(),
    }).eq("product_id", productId).eq("live_url", targetUrl);

    // 7) Site gallery copy if product is active on KK site
    let siteCopied = false;
    if (product.is_active === true) {
      const existingGal = await service.from("product_gallery_images").select("position").eq("product_id", productId);
      let maxPos = 0;
      for (const g of (existingGal?.data ?? []) as Array<Record<string, unknown>>) {
        const p = Number(g.position) || 0;
        if (p > maxPos) maxPos = p;
      }
      const gal = await service.from("product_gallery_images").insert({
        product_id: productId,
        url: targetUrl,
        position: maxPos + 1,
        is_active: true,
      });
      siteCopied = !gal.error;
    }

    return {
      status: 200,
      body: {
        ok: true,
        mode: "image_auto",
        action,
        written: true,
        read_back_ok: readBackOk,
        site_copied: siteCopied,
        act_log_id: actLogId,
        product_id: productId,
        sku,
        shot_type: shotType,
        before_urls: beforeUrls,
        after_urls: afterUrls,
      },
    };
  }

  if (action === "coverage_undo") {
    const actLogId = String(body.act_log_id ?? "").trim();
    if (!actLogId) return refuse("missing_act_log_id", "act_log_id is required.");

    // Undo needs ONLY the kill switch (acts_enabled)
    const setRes = await service.from("brain_settings").select("acts_enabled").eq("id", 1).maybeSingle();
    if (setRes.error || !setRes.data) return refuse("settings_unavailable", "Could not read brain_settings.", {}, 500);
    if (setRes.data.acts_enabled !== true) return refuse("kill_switch_off", "Kill switch (acts_enabled) is off.", {}, 403);

    const logRes = await service.from("brain_act_log")
      .select("id, product_id, sku, status, before_text, after_text")
      .eq("id", actLogId).eq("act_type", "photo_coverage").maybeSingle();
    if (logRes.error || !logRes.data) return refuse("act_log_not_found", "photo_coverage act_log row not found.", {}, 404);
    const orig = logRes.data as Record<string, unknown>;
    if (orig.status !== "applied") return refuse("already_undone", `Act row status is "${orig.status}", not "applied".`, {}, 409);

    const parseJson = (v: unknown): Record<string, unknown> | null => {
      if (v && typeof v === "object") return v as Record<string, unknown>;
      if (typeof v === "string") { try { const p = JSON.parse(v); return Array.isArray(p) ? { imageUrls: p } : p; } catch { return null; } }
      return null;
    };
    const bObj = parseJson(orig.before_text) ?? (orig.before_patch as Record<string, unknown> | null);
    const aObj = parseJson(orig.after_text) ?? (orig.after_patch as Record<string, unknown> | null);
    const beforeUrls = (bObj?.imageUrls ?? []) as string[];
    const afterUrls = (aObj?.imageUrls ?? []) as string[];
    const addedUrl = String(aObj?.added_url ?? "");

    const pr = await service.from("products")
      .select("id, code, ebay_sku, ebay_item_group_key, is_active")
      .eq("id", orig.product_id).maybeSingle();
    if (pr.error || !pr.data) return refuse("product_not_found", "Product not found.", {}, 404);
    const product = pr.data as Record<string, unknown>;

    const live = await readLiveForAct(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    });
    if (!live.ok) return refuse("live_read_failed", live.error, {}, 502);

    // Refuse undo unless live set still equals afterUrls
    if (!arraysEqual(live.imageUrls, afterUrls)) {
      return refuse("live_changed_since_apply", "Live eBay photo set changed since coverage add; undo refused.", {
        live_count: live.imageUrls.length,
        expected_count: afterUrls.length,
      }, 409);
    }

    if (dryRun) {
      return { status: 200, body: { ok: true, mode: "image_auto", action, dry_run: true, restored: false, before_urls: beforeUrls } };
    }

    const wr = await writeLiveUrls(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    }, live, beforeUrls);
    if (!wr.ok) return refuse("ebay_restore_failed", wr.error ?? "eBay restore failed", {}, 502);

    const back = await readLiveForAct(deps, {
      ebay_sku: product.ebay_sku as string | null,
      ebay_item_group_key: product.ebay_item_group_key as string | null,
    });
    const readBackOk = back.ok && arraysEqual(back.imageUrls, beforeUrls);

    await service.from("brain_act_log").update({ status: "undone" }).eq("id", actLogId);
    const undoIns = await service.from("brain_act_log").insert({
      act_type: "photo_coverage",
      product_id: orig.product_id,
      sku: orig.sku,
      status: "applied",
      lever: "photo_coverage",
      undo_of: actLogId,
      before_text: JSON.stringify({ imageUrls: afterUrls }),
      after_text: JSON.stringify({ imageUrls: beforeUrls, read_back_ok: readBackOk }),
    }).select("id").maybeSingle();

    let siteRemoved = false;
    if (addedUrl) {
      const rm = await service.from("product_gallery_images")
        .delete().eq("product_id", orig.product_id).eq("url", addedUrl);
      siteRemoved = !rm.error;
      await service.from("brain_photo_labels").update({ queued_for_add: false, added_at: null, updated_at: now.toISOString() })
        .eq("product_id", orig.product_id).eq("live_url", addedUrl);
    }

    return {
      status: 200,
      body: {
        ok: true,
        mode: "image_auto",
        action,
        restored: true,
        read_back_ok: readBackOk,
        site_removed: siteRemoved,
        undo_act_log_id: undoIns.data?.id ?? null,
        before_urls: beforeUrls,
      },
    };
  }

  if (action === "coverage_refresh") {
    const productId = String(body.product_id ?? "").trim();
    if (!productId) return refuse("missing_product_id", "product_id is required.");
    const needsImage = await refreshNeedsImageItem(service, productId, now);
    return { status: 200, body: { ok: true, mode: "image_auto", action, product_id: productId, needs_image: needsImage } };
  }

  return refuse("unknown_action", `Unknown coverage action: ${action}`);
}
