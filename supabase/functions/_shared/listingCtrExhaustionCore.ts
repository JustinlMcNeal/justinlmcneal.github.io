/**
 * KK Brain smart CTR — per-listing CTR exhaustion cap (search-card changes only)
 * (brain/70-smart-ctr-and-nonblocking-multibuy phase 4, Pillar 2).
 *
 * Pure: zero I/O. Only import is the pure plan 67 changeKind(). Never uses
 * canonicalLever / LEVER_ALIASES (they fold description and aspects into title).
 *
 * Counts only a hero-photo change or a true title change, classified from the
 * RAW stored lever / change_text / policy_flags.listing_lever / policy_flags.edit
 * through changeKind() and then an explicit SEARCH_CARD_KINDS check.
 * changeKind() never reads policy_flags, so gallery edits (reorder / brighten /
 * append / unused_real_append) and description / aspects stored under "title"
 * are filtered here as well.
 */

import { changeKind } from "./brainExperimentStopCore.ts";

export type SearchCardKind = "hero_photo" | "title";
export const SEARCH_CARD_KINDS: ReadonlySet<SearchCardKind> = new Set<SearchCardKind>(["hero_photo", "title"]);

export interface CtrExhaustionConfig {
  ctr_exhaust_window_days: number;
  ctr_exhaust_max_fails: number;
}
export const DEFAULT_EXHAUSTION_CONFIG: CtrExhaustionConfig = { ctr_exhaust_window_days: 90, ctr_exhaust_max_fails: 2 };

export interface ExhaustionExperimentRow {
  id?: string | null;
  sku?: string | null;
  lever?: unknown;
  change_text?: unknown;
  change_kind?: unknown;
  platform?: unknown;
  policy_flags?: Record<string, unknown> | null;
  status?: string | null;
  outcome?: string | null;
  is_test?: boolean | null;
  closed_at?: string | null;
  ended_at?: string | null;
}

export interface CtrExhaustionResult {
  exhausted: boolean;
  reasons: string[];
  failed_levers: SearchCardKind[];
  failed_targets: string[];
  experiment_ids: string[];
}

const FAILED_STATUSES = new Set(["reverted", "inconclusive"]);
const IGNORED_STATUSES = new Set(["cancelled", "canceled", "skipped"]);
const GALLERY_RX = /\b(brighten|reorder|append|unused_real_append|gallery|retired_photo)\b/;
const HERO_RX = /\b(crop|hero|swap|main|main_image|primary)\b/;
const TITLE_LEVERS = new Set(["title", "ebay_title"]);
const IMAGE_LEVERS = new Set(["image", "images"]);
const NON_TITLE_RX = /^(description|ebay_description|aspects|ebay_aspects|specifics|item_specifics|category|ebay_category)\b/;

function tok(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
}
function txt(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}
function flag(row: ExhaustionExperimentRow, key: string): string {
  const pf = row.policy_flags;
  return pf && typeof pf === "object" ? tok((pf as Record<string, unknown>)[key]) : "";
}
function msOf(t: unknown): number {
  if (t instanceof Date) return t.getTime();
  if (typeof t === "number") return t;
  return typeof t === "string" ? Date.parse(t) : NaN;
}

/** Search-card kind of one experiment row, or null when it is not a search-card change. */
export function searchCardKind(row: ExhaustionExperimentRow): SearchCardKind | null {
  const rawLever = tok(row.lever);
  const listingLever = flag(row, "listing_lever");
  const edit = flag(row, "edit");
  const text = txt(row.change_text);
  const hint = tok(row.change_kind);
  const kind = changeKind({ lever: row.lever, change_text: row.change_text, change_kind: row.change_kind, platform: row.platform });

  let card: SearchCardKind | null = null;
  if (kind === "title" && TITLE_LEVERS.has(rawLever)) {
    if (listingLever && !TITLE_LEVERS.has(listingLever)) return null;
    if (edit && NON_TITLE_RX.test(edit)) return null;
    if (NON_TITLE_RX.test(text) || NON_TITLE_RX.test(hint)) return null;
    card = "title";
  } else if (kind === "image" && IMAGE_LEVERS.has(rawLever)) {
    if (listingLever && !IMAGE_LEVERS.has(listingLever) && !HERO_RX.test(listingLever)) return null;
    const all = [hint, edit, text.replace(/[\s-]+/g, "_")].join(" ");
    if (GALLERY_RX.test(all) && !HERO_RX.test(edit || hint)) return null;
    if (!HERO_RX.test(all)) return null;
    card = "hero_photo";
  }
  return card && SEARCH_CARD_KINDS.has(card) ? card : null;
}

export function isSearchCardChange(row: ExhaustionExperimentRow): boolean {
  return searchCardKind(row) !== null;
}

function isFailed(row: ExhaustionExperimentRow): boolean {
  const status = tok(row.status);
  if (IGNORED_STATUSES.has(status)) return false;
  return FAILED_STATUSES.has(status);
}

export function ctrExhaustion(
  closedExperiments: readonly ExhaustionExperimentRow[],
  now: string | number | Date,
  cfg: Partial<CtrExhaustionConfig> = DEFAULT_EXHAUSTION_CONFIG,
): CtrExhaustionResult {
  const windowDays = Number.isFinite(cfg.ctr_exhaust_window_days) ? Number(cfg.ctr_exhaust_window_days) : DEFAULT_EXHAUSTION_CONFIG.ctr_exhaust_window_days;
  const maxFails = Number.isFinite(cfg.ctr_exhaust_max_fails) ? Number(cfg.ctr_exhaust_max_fails) : DEFAULT_EXHAUSTION_CONFIG.ctr_exhaust_max_fails;
  const nowMs = msOf(now);
  const fromMs = nowMs - windowDays * 86400000;

  const counted: { id: string; kind: SearchCardKind }[] = [];
  for (const row of closedExperiments ?? []) {
    if (!row || row.is_test === true) continue;
    if (!isFailed(row)) continue;
    const at = msOf(row.closed_at ?? row.ended_at ?? null);
    if (!Number.isFinite(at) || at < fromMs || at > nowMs) continue;
    const kind = searchCardKind(row);
    if (!kind) continue;
    counted.push({ id: String(row.id ?? ""), kind });
  }

  const levers = [...new Set(counted.map((c) => c.kind))].sort() as SearchCardKind[];
  const hero = counted.some((c) => c.kind === "hero_photo");
  const title = counted.some((c) => c.kind === "title");
  const reasons: string[] = [];
  if (counted.length >= maxFails) reasons.push("max_fails:" + counted.length + ">=" + maxFails + " in " + windowDays + "d");
  if (hero && title) reasons.push("hero_and_title_failed");
  return {
    exhausted: reasons.length > 0,
    reasons,
    failed_levers: levers,
    failed_targets: levers.map((k) => (k === "hero_photo" ? "hero" : "title")),
    experiment_ids: counted.map((c) => c.id).filter((s) => s.length > 0),
  };
}
