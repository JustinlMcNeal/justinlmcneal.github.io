/**
 * KK Brain image pipeline — image experiment window helper (brain/29-image-pipeline phase 8).
 *
 * Imports only the pure plan 07 core (./brainExperimentCore.ts), so Node 24 can
 * import this file directly (type stripping) and Deno edge functions can too.
 * No Deno, no URL imports, no node: imports. No network except the Supabase
 * client a caller passes into findOpenImageExperiment (structural type only).
 *
 * Locks (README + PHASES phase 8):
 * - Lever is canonicalLever('images' | 'image') === 'image'.
 * - Window days come only from windowFor('image'). Never hardcoded.
 * - One open (proposed / active) image experiment per SKU.
 * - brain_experiments missing -> blocked_no_experiments; never create the table.
 */

import { canonicalLever, type CanonicalLever, windowFor } from "./brainExperimentCore.ts";

/** Statuses that count as an open experiment (mirrors brainExperiment.ts OPEN_STATUSES). */
export const IMAGE_OPEN_STATUSES = ["proposed", "active"] as const;

/** Lever tokens that canonicalize to image (stored rows may carry either). */
export const IMAGE_LEVER_TOKENS = ["image", "images"] as const;

export type ImageExperimentRefusal =
  | "blocked_no_experiments"
  | "lever_not_image"
  | "window_unavailable"
  | "sku_missing"
  | "open_image_experiment_exists"
  | "open_lookup_failed";

/** Canonical lever for an image token; null when the token is not an image lever. */
export function imageLever(token: unknown = "image"): CanonicalLever | null {
  const l = canonicalLever(token);
  return l === "image" ? l : null;
}

/** Image window days, read only from windowFor('image'). Null if the core has none. */
export function imageWindowDays(): number | null {
  const d = windowFor(canonicalLever("image"));
  return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : null;
}

export interface OpenExperimentRow {
  id?: string | null;
  sku?: string | null;
  lever?: string | null;
  status?: string | null;
}

/** True when a row is an open image experiment for this SKU. */
export function isOpenImageExperiment(row: OpenExperimentRow | null | undefined, sku: string): boolean {
  if (!row || row.sku !== sku) return false;
  if (canonicalLever(row.lever) !== "image") return false;
  return (IMAGE_OPEN_STATUSES as readonly string[]).includes(String(row.status ?? ""));
}

export interface PlanImageExperimentInput {
  sku: string | null | undefined;
  /** Lever token from the caller (default 'image'; 'images' is accepted). */
  lever?: unknown;
  /** Caller says brain_experiments does not exist. */
  experimentsMissing?: boolean;
  /** Open-row lookup failed (not a missing table). Fails closed. */
  openLookupError?: boolean;
  /** Existing brain_experiments rows for this SKU (any lever/status). */
  existing?: readonly OpenExperimentRow[] | null;
  /** Start instant for window_ends_at (optional; omit for a proposed row). */
  startedAt?: string | number | Date | null;
}

export interface ImageExperimentPayload {
  sku: string;
  platform: "ebay";
  lever: "image";
  window_days: number;
  started_at: string | null;
  window_ends_at: string | null;
}

export type PlanImageExperimentResult =
  | { ok: true; payload: ImageExperimentPayload }
  | { ok: false; reason: ImageExperimentRefusal; open_experiment_id?: string | null };

const DAY_MS = 86_400_000;

/**
 * Pure plan for one image experiment row. Does not write anything: the caller
 * inserts the payload (through brainExperiment.ts) only when ok is true.
 */
export function planImageExperiment(input: PlanImageExperimentInput): PlanImageExperimentResult {
  if (input.experimentsMissing) return { ok: false, reason: "blocked_no_experiments" };
  const lever = imageLever(input.lever === undefined ? "image" : input.lever);
  if (lever !== "image") return { ok: false, reason: "lever_not_image" };
  const sku = typeof input.sku === "string" ? input.sku.trim() : "";
  if (!sku) return { ok: false, reason: "sku_missing" };
  if (input.openLookupError) return { ok: false, reason: "open_lookup_failed" };
  const open = (input.existing ?? []).find((r) => isOpenImageExperiment(r, sku));
  if (open) return { ok: false, reason: "open_image_experiment_exists", open_experiment_id: open.id ?? null };
  const days = imageWindowDays();
  if (days === null) return { ok: false, reason: "window_unavailable" };
  let started_at: string | null = null;
  let window_ends_at: string | null = null;
  if (input.startedAt !== undefined && input.startedAt !== null) {
    const t = input.startedAt instanceof Date
      ? input.startedAt.getTime()
      : typeof input.startedAt === "number"
        ? input.startedAt
        : Date.parse(input.startedAt);
    if (Number.isFinite(t)) {
      started_at = new Date(t).toISOString();
      window_ends_at = new Date(t + days * DAY_MS).toISOString();
    }
  }
  return { ok: true, payload: { sku, platform: "ebay", lever: "image", window_days: days, started_at, window_ends_at } };
}

/** PostgREST / Postgres codes for a missing relation. */
export function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = String(e.code ?? "");
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = String(e.message ?? "");
  return /brain_experiments/.test(msg) && /does not exist|could not find the table|schema cache/i.test(msg);
}

/** Minimal structural client: only what this helper reads. No supabase-js import. */
export interface ExperimentReadClient {
  from(table: string): {
    select(cols: string): {
      eq(col: string, val: unknown): {
        in(col: string, vals: readonly unknown[]): {
          in(col: string, vals: readonly unknown[]): PromiseLike<{ data: unknown; error: unknown }>;
        };
      };
    };
  };
}

/**
 * Read open image experiments for one SKU with the caller's client, then plan.
 * Missing table -> blocked_no_experiments (never creates it). Other errors fail closed.
 */
export async function planImageExperimentForSku(
  sb: ExperimentReadClient,
  sku: string,
  opts: { lever?: unknown; startedAt?: string | number | Date | null } = {},
): Promise<PlanImageExperimentResult> {
  const s = typeof sku === "string" ? sku.trim() : "";
  if (!s) return planImageExperiment({ sku: s, lever: opts.lever });
  let res: { data: unknown; error: unknown };
  try {
    res = await sb
      .from("brain_experiments")
      .select("id, sku, lever, status")
      .eq("sku", s)
      .in("lever", IMAGE_LEVER_TOKENS)
      .in("status", IMAGE_OPEN_STATUSES);
  } catch (err) {
    return planImageExperiment({ sku: s, lever: opts.lever, experimentsMissing: isMissingTableError(err), openLookupError: true });
  }
  if (res.error) {
    return planImageExperiment({
      sku: s,
      lever: opts.lever,
      experimentsMissing: isMissingTableError(res.error),
      openLookupError: true,
    });
  }
  const rows = Array.isArray(res.data) ? (res.data as OpenExperimentRow[]) : [];
  return planImageExperiment({ sku: s, lever: opts.lever, existing: rows, startedAt: opts.startedAt });
}
