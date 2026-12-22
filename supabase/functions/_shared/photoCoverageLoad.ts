/**
 * KK Brain listing photo coverage — loader, nightly coverage check, and queued adds
 * (plan brain/68 phases 7 & 9).
 * No node:* imports (Deno Edge compatible + Node 24 native TS compatible).
 */

import {
  DEFAULT_SLOT_MAX,
  MAX_OPEN_NEEDS_IMAGE,
  computeCoverage,
  isFrozenOrBlockedSku,
  rankNeedsImageCandidates,
  shouldCloseNeedsImage,
  type CoverageResult,
  type NeedsImageCandidate,
  type PhotoLabelRow,
  type ShotOverrideRow,
  type ShotType,
} from "./photoCoverageCore.ts";
import { buildShotPrompt, type BuiltShotPrompt } from "./photoCoveragePromptCore.ts";

export const PHOTO_COVERAGE_CHECK_MODE = "photo_coverage_check";

export interface LiveListingSnapshot {
  ok: boolean;
  imageUrls: string[];
  condition: string | null;
  title: string | null;
  aspects: Record<string, string | string[]> | null;
  error?: string;
}

export interface CoverageLoadDeps {
  callManageListing: (body: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  callCoverageAdd?: (body: Record<string, unknown>) => Promise<{ http: number; body: Record<string, unknown> | null }>;
  now?: () => Date;
}

export function easternDateString(d: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export async function fetchLiveListingForCoverage(
  deps: Pick<CoverageLoadDeps, "callManageListing">,
  product: { ebay_sku?: string | null; ebay_item_group_key?: string | null },
  prefetchedItems?: Map<string, Record<string, unknown>>,
): Promise<LiveListingSnapshot> {
  const isGroup = Boolean(product.ebay_item_group_key);
  try {
    if (isGroup) {
      const r = await deps.callManageListing({
        action: "get_item_group",
        inventoryItemGroupKey: product.ebay_item_group_key,
      });
      const g = (r?.itemGroup ?? r?.group ?? r?.data ?? r) as Record<string, unknown> | null;
      if (!g || r?.ok === false) {
        return { ok: false, imageUrls: [], condition: null, title: null, aspects: null, error: String(r?.error ?? "get_item_group_failed") };
      }
      const rawUrls = Array.isArray(g.imageUrls) ? g.imageUrls : [];
      const imageUrls = [...new Set(rawUrls.filter((u): u is string => typeof u === "string" && u.trim().length > 0))];
      let condition: string | null = "NEW";
      const vSkus = Array.isArray(g.variantSKUs) ? g.variantSKUs : [];
      if (vSkus.length > 0 && typeof vSkus[0] === "string") {
        const pre = prefetchedItems?.get(vSkus[0]);
        if (pre && typeof pre.condition === "string") {
          condition = pre.condition;
        } else if (!prefetchedItems || prefetchedItems.size === 0) {
          const vr = await deps.callManageListing({ action: "get_item", sku: vSkus[0] });
          const vi = (vr?.item ?? vr?.data ?? vr) as Record<string, unknown> | null;
          if (vi && typeof vi.condition === "string") condition = vi.condition;
        }
      }
      return {
        ok: true,
        imageUrls,
        condition,
        title: typeof g.title === "string" ? g.title : null,
        aspects: (g.aspects && typeof g.aspects === "object" ? g.aspects : null) as Record<string, string | string[]> | null,
      };
    }

    const preItem = product.ebay_sku ? prefetchedItems?.get(product.ebay_sku) : undefined;
    const r = preItem ? null : await deps.callManageListing({ action: "get_item", sku: product.ebay_sku });
    const item = (preItem ?? r?.item ?? r?.data ?? r) as Record<string, unknown> | null;
    if (!item || r?.ok === false) {
      return { ok: false, imageUrls: [], condition: null, title: null, aspects: null, error: String(r?.error ?? "get_item_failed") };
    }
    const prod = (item.product && typeof item.product === "object" ? item.product : {}) as Record<string, unknown>;
    const rawUrls = Array.isArray(prod.imageUrls) ? prod.imageUrls : (Array.isArray(item.imageUrls) ? item.imageUrls : []);
    const imageUrls = [...new Set(rawUrls.filter((u): u is string => typeof u === "string" && u.trim().length > 0))];
    return {
      ok: true,
      imageUrls,
      condition: typeof item.condition === "string" ? item.condition : "NEW",
      title: typeof prod.title === "string" ? prod.title : null,
      aspects: (prod.aspects && typeof prod.aspects === "object" ? prod.aspects : null) as Record<string, string | string[]> | null,
    };
  } catch (e) {
    return { ok: false, imageUrls: [], condition: null, title: null, aspects: null, error: String((e as Error)?.message ?? e) };
  }
}

export interface CoverageItemPreview {
  product_id: string;
  sku: string;
  name: string;
  impressions_30d: number;
  dedupe_key: string;
  coverage: CoverageResult;
  shots: BuiltShotPrompt[];
}

export async function runPhotoCoverageCheck(
  // deno-lint-ignore no-explicit-any
  service: any,
  opts: { dryRun: boolean; checkedOn?: string },
  deps: CoverageLoadDeps,
): Promise<{ http: number; body: Record<string, unknown> }> {
  const now = deps.now ? deps.now() : new Date();
  const checkedOn = opts.checkedOn || easternDateString(now);

  // 1) Load active eBay products
  const pr = await service
    .from("products")
    .select("id, code, name, ebay_sku, ebay_listing_id, ebay_item_group_key, ebay_category_id, ebay_do_not_list, site_only_backorder, is_active")
    .eq("ebay_status", "active");
  if (pr.error) {
    return { http: 500, body: { ok: false, mode: PHOTO_COVERAGE_CHECK_MODE, error: "products_read_failed", detail: String(pr.error.message ?? pr.error) } };
  }
  const products = (pr.data ?? []) as Array<Record<string, unknown>>;
  const productIds = products.map((p) => String(p.id));
  const listingIds = products.map((p) => p.ebay_listing_id).filter((v): v is string => typeof v === "string" && v.length > 0);

  // 2) Load labels, overrides, 30d impressions, active snoozes, and open photo-coverage decisions
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400_000).toISOString().slice(0, 10);
  const [lblRes, ovrRes, trfRes, snzRes, decRes] = await Promise.all([
    productIds.length
      ? service.from("brain_photo_labels").select("product_id, live_url, phash, shot_type, origin, confirmed_at, queued_for_add, added_at").in("product_id", productIds)
      : Promise.resolve({ data: [], error: null }),
    productIds.length
      ? service.from("brain_photo_shot_overrides").select("product_id, shot_type, not_applicable").in("product_id", productIds)
      : Promise.resolve({ data: [], error: null }),
    listingIds.length
      ? service.from("brain_ebay_listing_traffic").select("listing_id, impressions").in("listing_id", listingIds).gte("metric_date", thirtyDaysAgo)
      : Promise.resolve({ data: [], error: null }),
    service.from("brain_choice_snoozes").select("snooze_key, sku, until").eq("lever", "photo_coverage").gt("until", now.toISOString()),
    service.from("brain_decisions").select("id, dedupe_key, sku, status").eq("lever", "photo_coverage").eq("status", "proposed"),
  ]);

  const labelsByProd = new Map<string, PhotoLabelRow[]>();
  const queuedByProd = new Map<string, number>();
  for (const r of (lblRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(r.product_id);
    const list = labelsByProd.get(pid) ?? [];
    list.push({
      live_url: String(r.live_url),
      phash: typeof r.phash === "string" ? r.phash : null,
      shot_type: r.shot_type as ShotType,
      origin: (r.origin === "generated" ? "generated" : "real"),
      confirmed_at: typeof r.confirmed_at === "string" ? r.confirmed_at : null,
      queued_for_add: r.queued_for_add === true,
    });
    labelsByProd.set(pid, list);
    if (r.queued_for_add === true && !r.added_at) {
      queuedByProd.set(pid, (queuedByProd.get(pid) ?? 0) + 1);
    }
  }

  const overridesByProd = new Map<string, ShotOverrideRow[]>();
  for (const r of (ovrRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(r.product_id);
    const list = overridesByProd.get(pid) ?? [];
    list.push({ shot_type: r.shot_type as ShotType, not_applicable: r.not_applicable === true });
    overridesByProd.set(pid, list);
  }

  const impByListing = new Map<string, number>();
  for (const r of (trfRes.data ?? []) as Array<Record<string, unknown>>) {
    const lid = String(r.listing_id);
    impByListing.set(lid, (impByListing.get(lid) ?? 0) + (Number(r.impressions) || 0));
  }

  const snoozedSkus = new Set<string>();
  const snoozedKeys = new Set<string>();
  for (const r of (snzRes.data ?? []) as Array<Record<string, unknown>>) {
    if (typeof r.sku === "string") snoozedSkus.add(r.sku.toUpperCase());
    if (typeof r.snooze_key === "string") snoozedKeys.add(r.snooze_key);
  }

  const openDecisionsByDedupe = new Map<string, { id: string; sku: string }>();
  for (const r of (decRes.data ?? []) as Array<Record<string, unknown>>) {
    if (typeof r.dedupe_key === "string") {
      openDecisionsByDedupe.set(r.dedupe_key, { id: String(r.id), sku: String(r.sku ?? "") });
    }
  }

  // 3) Prefetch inventory items in 1-2 bulk list_items calls to avoid Edge rate limits (70 -> ~24 calls)
  const prefetchedItems = new Map<string, Record<string, unknown>>();
  try {
    for (let offset = 0; offset < 500; offset += 100) {
      const lr = await deps.callManageListing({ action: "list_items", limit: 100, offset });
      const items = Array.isArray(lr?.inventoryItems) ? (lr.inventoryItems as Array<Record<string, unknown>>) : null;
      if (!items) break;
      for (const it of items) {
        if (typeof it.sku === "string" && it.sku) prefetchedItems.set(it.sku, it);
      }
      const total = typeof lr?.total === "number" ? lr.total : items.length;
      if (offset + items.length >= total || items.length < 100) break;
    }
  } catch {
    // Fallback to per-item get_item calls when list_items is unavailable
  }

  // Read live eBay sets (concurrency 3) and compute coverage
  const coverageRows: Array<Record<string, unknown>> = [];
  const candidates: Array<NeedsImageCandidate & { name: string; live: LiveListingSnapshot; labels: PhotoLabelRow[] }> = [];
  const fetchErrors: Array<{ sku: string; error: string }> = [];
  const coverageByProd = new Map<string, CoverageResult>();

  const callWithRetry = async (body: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
    const r = await deps.callManageListing(body);
    const errStr = typeof r?.error === "string" ? r.error : "";
    if (/rate limit exceeded/i.test(errStr)) {
      const m = errStr.match(/Retry after\s+(\d+)ms/i);
      const waitMs = Math.min(Math.max(Number(m?.[1] ?? 5000) + 500, 1000), 62000);
      await new Promise((res) => setTimeout(res, waitMs));
      return await deps.callManageListing(body);
    }
    return r;
  };
  const retryDeps = { callManageListing: callWithRetry };

  for (let i = 0; i < products.length; i += 3) {
    const batch = products.slice(i, i + 3);
    const lives = await Promise.all(
      batch.map((p) =>
        fetchLiveListingForCoverage(retryDeps, {
          ebay_sku: typeof p.ebay_sku === "string" ? p.ebay_sku : null,
          ebay_item_group_key: typeof p.ebay_item_group_key === "string" ? p.ebay_item_group_key : null,
        }, prefetchedItems),
      ),
    );

    batch.forEach((p, j) => {
      const pid = String(p.id);
      const sku = String(p.code ?? p.ebay_sku ?? pid);
      const live = lives[j];
      if (!live.ok) {
        fetchErrors.push({ sku, error: live.error ?? "live_fetch_failed" });
        return;
      }
      const labels = labelsByProd.get(pid) ?? [];
      const overrides = overridesByProd.get(pid) ?? [];
      const queued = queuedByProd.get(pid) ?? 0;
      const cov = computeCoverage({
        product_id: pid,
        category_id: p.ebay_category_id as string | null,
        condition: live.condition,
        live_urls: live.imageUrls,
        labels,
        overrides,
        slot_max: DEFAULT_SLOT_MAX,
        queued,
      });
      coverageByProd.set(pid, cov);
      coverageRows.push({
        product_id: pid,
        checked_on: checkedOn,
        product_type: cov.product_type,
        live_count: cov.live_count,
        slot_max: cov.slot_max,
        required: cov.required,
        present: cov.present,
        missing: cov.missing,
        unlabeled: cov.unlabeled,
        score: cov.score,
        queued: cov.queued,
        updated_at: now.toISOString(),
      });

      const dedupeKey = `photo-coverage:${pid}`;
      const imp30d = typeof p.ebay_listing_id === "string" ? (impByListing.get(p.ebay_listing_id) ?? 0) : 0;
      candidates.push({
        product_id: pid,
        sku,
        name: String(p.name ?? sku),
        impressions_30d: imp30d,
        coverage: cov,
        ebay_do_not_list: p.ebay_do_not_list === true,
        site_only_backorder: p.site_only_backorder === true,
        snoozed: snoozedSkus.has(sku.toUpperCase()) || snoozedKeys.has(dedupeKey),
        live,
        labels,
      });
    });
  }

  // 4) Rank top 5 Needs image items and build item-specific prompts
  const ranked = rankNeedsImageCandidates(candidates, MAX_OPEN_NEEDS_IMAGE) as typeof candidates;
  const itemsToOpen: CoverageItemPreview[] = ranked.map((c) => {
    const shots = c.coverage.missing.map((shotType) =>
      buildShotPrompt(
        shotType,
        {
          title: c.live.title || c.name,
          product_type: c.coverage.product_type,
          aspects: c.live.aspects,
          condition: c.live.condition,
        },
        c.live.imageUrls,
        c.labels,
      ),
    );
    return {
      product_id: c.product_id,
      sku: c.sku,
      name: c.name,
      impressions_30d: c.impressions_30d,
      dedupe_key: `photo-coverage:${c.product_id}`,
      coverage: c.coverage,
      shots,
    };
  });

  // Decisions to close: open photo-coverage:<pid> whose listing now has complete coverage (missing = 0)
  // OR is no longer in top-5 active eligible set when complete.
  const topDedupeKeys = new Set(itemsToOpen.map((i) => i.dedupe_key));
  const toCloseIds: string[] = [];
  let remainingOpenCount = 0;
  for (const [dedupeKey, dec] of openDecisionsByDedupe.entries()) {
    const pid = dedupeKey.replace(/^photo-coverage:/, "");
    const cov = coverageByProd.get(pid);
    if (cov && shouldCloseNeedsImage(cov)) {
      toCloseIds.push(dec.id);
    } else if (!topDedupeKeys.has(dedupeKey)) {
      remainingOpenCount++;
    }
  }
  // Cap total open photo_coverage decisions at MAX_OPEN_NEEDS_IMAGE (5): keep existing top-5 + fill remaining slots only.
  const allowedNewSlots = Math.max(0, MAX_OPEN_NEEDS_IMAGE - remainingOpenCount);
  const itemsToUpsert = itemsToOpen.filter((item) => openDecisionsByDedupe.has(item.dedupe_key)).concat(
    itemsToOpen.filter((item) => !openDecisionsByDedupe.has(item.dedupe_key)).slice(0, allowedNewSlots)
  ).slice(0, MAX_OPEN_NEEDS_IMAGE);

  let coverageWritten = 0;
  let decisionsUpserted = 0;
  let decisionsClosed = 0;

  if (!opts.dryRun) {
    if (coverageRows.length > 0) {
      const up = await service.from("brain_photo_coverage").upsert(coverageRows, { onConflict: "product_id,checked_on" });
      if (up.error) {
        return { http: 500, body: { ok: false, mode: PHOTO_COVERAGE_CHECK_MODE, error: "coverage_upsert_failed", detail: String(up.error.message ?? up.error) } };
      }
      coverageWritten = coverageRows.length;
    }

    for (const id of toCloseIds) {
      // brain_decisions_guard allows only proposed -> approved -> acted.
      const ap = await service.from("brain_decisions").update({ status: "approved", updated_at: now.toISOString() }).eq("id", id);
      if (ap.error) continue;
      const cl = await service.from("brain_decisions").update({
        status: "acted",
        status_note: "Photo coverage complete (all required shots present or marked not applicable).",
        updated_at: now.toISOString(),
      }).eq("id", id);
      if (!cl.error) decisionsClosed++;
    }

    for (const item of itemsToUpsert) {
      const proposal = `Needs image (${item.coverage.present}/${item.coverage.required} shots): ${item.sku} — ${item.name}`;
      const rationale = `Missing ${item.coverage.missing.length} required shot(s) (${item.coverage.missing.join(", ")}). ${item.impressions_30d} 30d impressions; ${item.coverage.free_slots} of ${item.coverage.slot_max} photo slots free.`;
      const payload = {
        kind: "photo_coverage",
        product_id: item.product_id,
        sku: item.sku,
        name: item.name,
        product_type: item.coverage.product_type,
        impressions_30d: item.impressions_30d,
        live_count: item.coverage.live_count,
        slot_max: item.coverage.slot_max,
        free_slots: item.coverage.free_slots,
        required: item.coverage.required,
        present: item.coverage.present,
        unlabeled: item.coverage.unlabeled,
        score: item.coverage.score,
        missing_shots: item.coverage.missing,
        shots: item.shots,
      };
      const existing = openDecisionsByDedupe.get(item.dedupe_key);
      if (existing) {
        const u = await service.from("brain_decisions").update({
          proposal,
          rationale,
          metrics_before: payload,
          updated_at: now.toISOString(),
        }).eq("id", existing.id);
        if (!u.error) decisionsUpserted++;
      } else {
        const ins = await service.from("brain_decisions").upsert({
          actor: "brain",
          sku: item.sku,
          platform: "ebay",
          lever: "photo_coverage",
          proposal,
          rationale,
          status: "proposed",
          metrics_before: payload,
          dedupe_key: item.dedupe_key,
          issue_key: item.dedupe_key,
          usage_class: "light",
          is_test: false,
          updated_at: now.toISOString(),
        }, { onConflict: "dedupe_key" });
        if (!ins.error) decisionsUpserted++;
      }
    }
  }

  return {
    http: 200,
    body: {
      ok: true,
      mode: PHOTO_COVERAGE_CHECK_MODE,
      dry_run: opts.dryRun,
      checked_on: checkedOn,
      active_listings: products.length,
      checked_listings: coverageRows.length,
      fetch_errors: fetchErrors,
      coverage_written: coverageWritten,
      decisions_upserted: decisionsUpserted,
      decisions_closed: decisionsClosed,
      needs_image_count: itemsToOpen.length,
      needs_image_items: itemsToOpen,
      coverage_summary: coverageRows.map((r) => ({
        product_id: r.product_id,
        product_type: r.product_type,
        live_count: r.live_count,
        present: r.present,
        required: r.required,
        missing: r.missing,
        unlabeled: r.unlabeled,
        score: r.score,
      })),
    },
  };
}

/**
 * Plan 68 phase 9 — apply queued coverage uploads at night (4:30 AM ET run),
 * only for listings with NO open experiment, under flag, kill switch, and daily cap.
 */
export async function runPhotoCoverageQueuedAdds(
  // deno-lint-ignore no-explicit-any
  service: any,
  opts: { dryRun: boolean },
  deps: Required<Pick<CoverageLoadDeps, "callCoverageAdd">> & { now?: () => Date },
): Promise<{
  ok: boolean;
  dry_run: boolean;
  queued_found: number;
  applied: number;
  skipped_open_experiment: number;
  skipped_cap: number;
  skipped_flag: boolean;
  failures: string[];
}> {
  const now = deps.now ? deps.now() : new Date();
  const etDate = easternDateString(now);
  const failures: string[] = [];

  try {
    const [setRes, qRes, expRes] = await Promise.all([
      service.from("brain_settings").select("acts_enabled, act_type_enabled, daily_caps").eq("id", 1).maybeSingle(),
      service.from("brain_photo_labels").select("id, product_id, live_url, shot_type, origin, queued_at").eq("queued_for_add", true).is("added_at", null).order("queued_at", { ascending: true }),
      service.from("brain_experiments").select("product_id, status").in("status", ["active", "proposed"]),
    ]);
    if (setRes.error) throw new Error("settings_read_failed: " + String(setRes.error.message ?? setRes.error));
    if (qRes.error) throw new Error("queued_read_failed: " + String(qRes.error.message ?? qRes.error));

    const settings = setRes.data as Record<string, unknown> | null;
    const queued = (qRes.data ?? []) as Array<Record<string, unknown>>;
    const actsEnabled = settings?.acts_enabled === true;
    const flagOn = (settings?.act_type_enabled as Record<string, unknown> | null)?.photo_coverage_ebay === true;
    const cap = Number((settings?.daily_caps as Record<string, unknown> | null)?.photo_coverage ?? 10) || 10;

    if (!actsEnabled || !flagOn) {
      return { ok: true, dry_run: opts.dryRun, queued_found: queued.length, applied: 0, skipped_open_experiment: 0, skipped_cap: 0, skipped_flag: true, failures };
    }

    // Count today's photo_coverage writes
    const startOfDay = new Date(etDate + "T00:00:00-05:00").toISOString();
    const cntRes = await service.from("brain_act_log").select("id", { count: "exact", head: true })
      .eq("act_type", "photo_coverage").eq("status", "applied").gte("created_at", startOfDay);
    let usedToday = Number(cntRes.count ?? 0) || 0;

    const openExpProds = new Set<string>();
    for (const e of (expRes.data ?? []) as Array<Record<string, unknown>>) {
      if (e.product_id) openExpProds.add(String(e.product_id));
    }

    let applied = 0;
    let skippedOpen = 0;
    let skippedCap = 0;

    for (const row of queued) {
      const pid = String(row.product_id);
      if (openExpProds.has(pid)) {
        skippedOpen++;
        continue;
      }
      if (usedToday >= cap) {
        skippedCap++;
        continue;
      }
      const r = await deps.callCoverageAdd({
        action: "coverage_add",
        product_id: pid,
        label_id: row.id,
        live_url: row.live_url,
        shot_type: row.shot_type,
        dry_run: opts.dryRun,
      });
      if (r.http === 200 && r.body?.ok === true) {
        if (!opts.dryRun && r.body?.written === true) {
          applied++;
          usedToday++;
        } else if (opts.dryRun) {
          applied++;
          usedToday++;
        }
      } else {
        failures.push(`label ${row.id}: ${String(r.body?.error ?? r.http)}`);
      }
    }

    if (failures.length > 0 && !opts.dryRun) {
      const dedupeKey = `photo-coverage-fail:${etDate}`;
      await service.from("brain_decisions").upsert({
        actor: "brain",
        sku: null,
        platform: "ebay",
        lever: "health",
        proposal: `Photo coverage queued adds had ${failures.length} failure(s) on ${etDate}`,
        rationale: failures.slice(0, 5).join("; "),
        status: "proposed",
        dedupe_key: dedupeKey,
        issue_key: dedupeKey,
        usage_class: "light",
        is_test: false,
      }, { onConflict: "dedupe_key" }).catch(() => {});
    }

    return {
      ok: failures.length === 0,
      dry_run: opts.dryRun,
      queued_found: queued.length,
      applied,
      skipped_open_experiment: skippedOpen,
      skipped_cap: skippedCap,
      skipped_flag: false,
      failures,
    };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    failures.push(msg);
    if (!opts.dryRun) {
      const dedupeKey = `photo-coverage-fail:${etDate}`;
      await service.from("brain_decisions").insert({
        actor: "brain",
        sku: null,
        platform: "ebay",
        lever: "health",
        proposal: `Photo coverage queued adds failed on ${etDate}`,
        rationale: msg.slice(0, 300),
        status: "proposed",
        dedupe_key: dedupeKey,
        issue_key: dedupeKey,
        usage_class: "light",
        is_test: false,
      }).catch(() => {});
    }
    return { ok: false, dry_run: opts.dryRun, queued_found: 0, applied: 0, skipped_open_experiment: 0, skipped_cap: 0, skipped_flag: false, failures };
  }
}
