// KK Brain plan 35 (reviews-and-ugc) phase 2 -- pure review-request timing.
// Decides send vs wait from the order date, now, and delay_days (defaults 7, MTO 14).
// No I/O, no Supabase client, no node:* imports. Used by send-review-request (phase 4).

export const DEFAULT_DELAY_DAYS = 7;
export const DEFAULT_MTO_DELAY_DAYS = 14;
export const MAX_DELAY_DAYS = 365;
const DAY_MS = 86_400_000;

export interface ReviewTimingInput {
  orderDate: string | number | Date | null | undefined;
  now?: string | number | Date;
  delayDays?: unknown;
  mtoDelayDays?: unknown;
  isMto?: boolean;
}

export interface ReviewTimingDecision {
  action: "send" | "wait";
  delay_days: number;
  due_at: string | null;
  wait_ms: number;
  reason: "due" | "not_yet_due" | "bad_order_date";
}

/** Clamp a delay to an integer 0..365; anything unusable falls back to the default. */
export function normalizeDelay(value: unknown, fallback: number): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return fallback;
  return Math.min(MAX_DELAY_DAYS, Math.floor(n));
}

function toMs(v: string | number | Date | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const ms = v instanceof Date ? v.getTime() : typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

export function decideReviewTiming(input: ReviewTimingInput): ReviewTimingDecision {
  const delay = input.isMto
    ? normalizeDelay(input.mtoDelayDays, DEFAULT_MTO_DELAY_DAYS)
    : normalizeDelay(input.delayDays, DEFAULT_DELAY_DAYS);
  const orderMs = toMs(input.orderDate);
  const nowMs = toMs(input.now ?? Date.now()) ?? Date.now();
  // Unknown order date: wait (fail closed, never send early).
  if (orderMs === null) return { action: "wait", delay_days: delay, due_at: null, wait_ms: 0, reason: "bad_order_date" };
  const dueMs = orderMs + delay * DAY_MS;
  if (nowMs >= dueMs) return { action: "send", delay_days: delay, due_at: new Date(dueMs).toISOString(), wait_ms: 0, reason: "due" };
  return { action: "wait", delay_days: delay, due_at: new Date(dueMs).toISOString(), wait_ms: dueMs - nowMs, reason: "not_yet_due" };
}
