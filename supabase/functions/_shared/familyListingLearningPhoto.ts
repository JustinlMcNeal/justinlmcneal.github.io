// KK Brain plan 64 family listing learning -- phase 6 (photo optimizer prior).
// Plan 51 / 62 photo optimizer may prefer a family photo-style prior using THIS SKU's own real photos
// (README Amendment 2026-12-20: photo priors are main-image swap and unused-real append only;
// brighten-only and secondary-photo reorder are retired by plan 67 and never transfer).
//   proven (plan 67 target_keep) pattern -> applied to this sibling as an adapted edit under a family-watch
//                                           row (harm-only, rules_version 2), no keep test
//   weak observational prior             -> only prefers the edit for this listing's own normal experiment
//   refusal / demoted / retired kind     -> ignored
//   frozen coin, DNL, backorder, IP risk, 0 stock, cause-first, near-duplicate, probe freeze -> no write
// Real-photo-only: every URL an edit uses must be in this SKU's own real-photo pool, never a sibling's or
// teacher's photo, never a generated image. Variation groups are one listing (one pool, one gallery).
// No Deno, no node:, no network imports. Pure.

import {
  type ActiveProbe, DEFAULT_FAMILY_MAP, type FamilyListing, type FamilyMap, type FamilyPattern,
  type FamilyRefusal, familyOf, normSku, probeFrozen, protectedReason, transferDecision,
} from "./familyListingLearningCore.ts";

export const PHOTO_PRIOR_KINDS = ["main_image_swap", "unused_real_append"] as const;
export type PhotoPriorKind = typeof PHOTO_PRIOR_KINDS[number];
export const PROVENANCE_REAL = "real_item_photo";
export const DB_PHOTO_LEVER = "photo"; // family tables; the core uses "photos"

/** One brain_family_patterns row as read (photo columns only). */
export interface StoredPhotoPattern {
  id: string;
  family_key: string;
  lever: string; // "photo"
  pattern_key: string;
  photo_prior_kind: string | null;
  strength: string; // target_keep | observational
  status: string; // active | demoted
  teacher_sku: string;
}
export interface StoredPhotoRefusal { family_key: string; lever: string; pattern_key: string | null; active?: boolean | null }

/** This listing's own gallery. Group listings pass the one group gallery and the group's pool. */
export interface OwnPhotos {
  urls: readonly string[]; // live gallery order
  real_pool: readonly string[]; // this SKU's own real item photos (provenance real_item_photo)
  provenance?: Readonly<Record<string, string>>; // url -> provenance; missing = trusted from real_pool
}

export type PhotoEdit = { op: "reorder"; params: { order: number[] } } | { op: "append"; params: { url: string } };

export type FamilyPhotoPlan =
  | { mode: "none"; reason: string; family: string | null }
  | { mode: "hold"; reason: string; locked: boolean; family: string }
  | {
    mode: "apply_watch" | "weak_prior"; family: string; pattern_id: string; pattern_key: string; teacher_sku: string;
    kind: PhotoPriorKind; edit: PhotoEdit; source_url: string; rules_version?: 2; family_watch?: true;
  };

const norm = (u: unknown) => String(u ?? "").trim().split("?")[0].replace(/\/+$/, "").toLowerCase();

export function isPhotoPriorKind(k: unknown): k is PhotoPriorKind {
  return typeof k === "string" && (PHOTO_PRIOR_KINDS as readonly string[]).includes(k);
}

/** True when the URL is this SKU's own real photo and not a sibling's / generated image. */
export function isOwnRealPhoto(url: unknown, own: OwnPhotos, siblingUrls: readonly string[] = []): boolean {
  const n = norm(url);
  if (!n) return false;
  if (siblingUrls.some((s) => norm(s) === n)) return false;
  if (!own.real_pool.some((p) => norm(p) === n)) return false;
  const prov = own.provenance ? Object.entries(own.provenance).find(([k]) => norm(k) === n)?.[1] : undefined;
  return prov === undefined || prov === PROVENANCE_REAL;
}

/** Adapt a family photo kind to this listing's own real photos. null = cannot without breaking real-photo rules. */
export function adaptPhotoEdit(kind: PhotoPriorKind, own: OwnPhotos, siblingUrls: readonly string[] = []):
  { ok: true; edit: PhotoEdit; source_url: string } | { ok: false; reason: string } {
  const urls = own.urls.map(String);
  if (urls.some((u) => !isOwnRealPhoto(u, own, siblingUrls))) return { ok: false, reason: "gallery_not_all_own_real" };
  if (kind === "main_image_swap") {
    if (urls.length < 2) return { ok: false, reason: "too_few_photos" };
    const order = urls.map((_, i) => i);
    order[0] = 1; order[1] = 0;
    return { ok: true, edit: { op: "reorder", params: { order } }, source_url: urls[1] };
  }
  const inSet = new Set(urls.map(norm));
  const pick = own.real_pool.find((p) => !inSet.has(norm(p)) && isOwnRealPhoto(p, own, siblingUrls));
  if (!pick) return { ok: false, reason: "no_unused_own_real" };
  return { ok: true, edit: { op: "append", params: { url: String(pick) } }, source_url: String(pick) };
}

/**
 * Pure: which family photo prior (if any) this listing should prefer on its own optimizer turn.
 * cap_remaining is the shared nightly optimizer budget (plan 51 cap), never a separate family cap.
 */
export function planFamilyPhoto(input: {
  target: FamilyListing;
  patterns: readonly StoredPhotoPattern[];
  refusals: readonly StoredPhotoRefusal[];
  probes: readonly ActiveProbe[];
  own: OwnPhotos;
  sibling_urls?: readonly string[];
  near_duplicate_hold?: boolean;
  cap_remaining: number;
  map?: FamilyMap;
}): FamilyPhotoPlan {
  const map = input.map ?? DEFAULT_FAMILY_MAP;
  const sku = normSku(input.target.sku);
  const family = familyOf(sku, map);
  if (!family) return { mode: "none", reason: "no_family", family: null };
  const pr = protectedReason(input.target);
  if (pr) return { mode: "hold", reason: "protected_" + pr, locked: true, family };
  if (input.target.cause_hold) return { mode: "hold", reason: "cause_first_" + input.target.cause_hold, locked: true, family };
  if (input.near_duplicate_hold) return { mode: "hold", reason: "near_duplicate_hold", locked: true, family };
  if (probeFrozen(sku, "photos", input.probes, map)) return { mode: "hold", reason: "family_probe_freeze", locked: false, family };

  const refusals: FamilyRefusal[] = input.refusals
    .filter((r) => r.active !== false)
    .map((r) => ({ family: r.family_key, lever: r.lever === DB_PHOTO_LEVER ? "photos" : r.lever, key: r.pattern_key ?? null }));
  const refused = (p: StoredPhotoPattern) => refusals.some((r) => r.family === p.family_key && r.lever === "photos" && (r.key == null || r.key === p.pattern_key));
  const usable = input.patterns.filter((p) =>
    p.family_key === family && (p.lever === DB_PHOTO_LEVER || p.lever === "photos") && p.status === "active" &&
    isPhotoPriorKind(p.photo_prior_kind) && !refused(p) && normSku(p.teacher_sku) !== sku);
  const sib = input.sibling_urls ?? [];
  let lastReason = usable.length ? "no_adaptable_prior" : "no_photo_prior";

  for (const p of usable.filter((x) => x.strength === "target_keep")) {
    const fp: FamilyPattern = { id: p.id, family: p.family_key, lever: "photos", source_sku: p.teacher_sku, status: "active", key: p.pattern_key };
    const d = transferDecision({ target: input.target, pattern: fp, refusals, probes: input.probes, cap_remaining: input.cap_remaining, near_duplicate_hold: input.near_duplicate_hold, map });
    if (d.action === "skip") {
      if (d.locked || d.reason === "nightly_cap" || d.reason.startsWith("protected_") || d.reason === "family_probe_freeze") {
        return { mode: "hold", reason: d.reason, locked: !!d.locked, family };
      }
      lastReason = d.reason; continue;
    }
    const a = adaptPhotoEdit(p.photo_prior_kind as PhotoPriorKind, input.own, sib);
    if (!a.ok) { lastReason = "real_photo_refuse_" + a.reason; continue; }
    return { mode: "apply_watch", family, pattern_id: p.id, pattern_key: p.pattern_key, teacher_sku: normSku(p.teacher_sku),
      kind: p.photo_prior_kind as PhotoPriorKind, edit: a.edit, source_url: a.source_url, rules_version: 2, family_watch: true };
  }
  for (const p of usable.filter((x) => x.strength === "observational")) {
    if ((input.target.open_lever_experiments ?? []).includes("photos")) { lastReason = "open_experiment_on_lever"; break; }
    const a = adaptPhotoEdit(p.photo_prior_kind as PhotoPriorKind, input.own, sib);
    if (!a.ok) { lastReason = "real_photo_refuse_" + a.reason; continue; }
    return { mode: "weak_prior", family, pattern_id: p.id, pattern_key: p.pattern_key, teacher_sku: normSku(p.teacher_sku),
      kind: p.photo_prior_kind as PhotoPriorKind, edit: a.edit, source_url: a.source_url };
  }
  return { mode: "none", reason: lastReason, family };
}
