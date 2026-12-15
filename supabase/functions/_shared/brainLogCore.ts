/**
 * KK Brain decision log — pure core (brain/05-decision-log phase 5).
 *
 * No imports on purpose: Deno edge functions import this through
 * brainLog.ts, and `node scripts/brain/brain-log-selftest.mjs` imports it
 * directly (Node 24 strips the types). Keep it to erasable TypeScript only
 * (no enums, no namespaces, no parameter properties).
 *
 * Mirrors the plan README locks: Status, Legal moves, Metrics, Helper,
 * Idempotency, Issue key, Test data. The DB guard trigger
 * (20261209_brain_decisions_triggers.sql) is the real enforcer; this is the
 * early, readable check so callers get a clear error before a round trip.
 */

export const STATUSES = [
  "proposed",
  "approved",
  "acted",
  "reverted",
  "inconclusive",
  "dismissed",
  "failed",
  "expired",
] as const;

export type DecisionStatus = (typeof STATUSES)[number];

/** dismissed, expired, inconclusive are terminal (empty move list). */
export const LEGAL_MOVES: Readonly<Record<DecisionStatus, readonly DecisionStatus[]>> = Object.freeze({
  proposed: Object.freeze(["approved", "dismissed", "expired"] as DecisionStatus[]),
  approved: Object.freeze(["acted", "failed", "inconclusive"] as DecisionStatus[]),
  acted: Object.freeze(["reverted", "inconclusive"] as DecisionStatus[]),
  failed: Object.freeze(["approved", "inconclusive"] as DecisionStatus[]),
  reverted: Object.freeze(["approved"] as DecisionStatus[]),
  inconclusive: Object.freeze([] as DecisionStatus[]),
  dismissed: Object.freeze([] as DecisionStatus[]),
  expired: Object.freeze([] as DecisionStatus[]),
});

export const USAGE_CLASSES = ["light", "heavy"] as const;
export type UsageClass = (typeof USAGE_CLASSES)[number];

export function isStatus(s: unknown): s is DecisionStatus {
  return typeof s === "string" && (STATUSES as readonly string[]).includes(s);
}

export function isUsageClass(u: unknown): u is UsageClass {
  return typeof u === "string" && (USAGE_CLASSES as readonly string[]).includes(u);
}

/** True only for a known `from` and a known `to` listed in LEGAL_MOVES[from]. */
export function canMove(from: unknown, to: unknown): boolean {
  if (!isStatus(from) || !isStatus(to)) return false;
  return LEGAL_MOVES[from].includes(to);
}

/** Throws a clear error for an unknown status or an illegal move. */
export function assertMove(from: unknown, to: unknown): void {
  if (!isStatus(from)) throw new Error(`brain_log: unknown status "${String(from)}"`);
  if (!isStatus(to)) throw new Error(`brain_log: unknown status "${String(to)}"`);
  if (!canMove(from, to)) {
    throw new Error(`brain_log: illegal status move ${from} -> ${to}`);
  }
}

// ---------------------------------------------------------------
// Lever map — mirrors 20261210_brain_decisions_backfill.sql Step 1.
// ---------------------------------------------------------------

export const THEME_LEVERS: Readonly<Record<string, string>> = Object.freeze({
  stock_sync: "qty",
  multi_buy: "promo",
  listing_health: "listing",
  ads: "ads",
  soft_profit: "price",
  velocity: "price",
  revive: "relist",
  support: "support",
  gates: "gates",
  experiment: "learning",
  health: "health", // brain/09 phase 7: heartbeat missed/failed 7 AM ET pulse (light ops)
  restock: "restock_parcel", // brain/13 phase 6: parcel order-list proposal (store buildProposalRow)
  listing_draft: "title", // brain/14 phase 7: listing text draft bell (plan 07 canonicalLever title)
  bundle_draft: "bundle", // brain/15 phase 6: bundle / buy-2 discount draft bell (plan 07 canonicalLever bundle)
  price_draft: "price", // brain/16 phase 6: price / ad / Best Offer draft bell (decision stamps ebay_price / ebay_ads / best_offer)
  site_profit: "price", // brain/17 phase 3: site profit / fire-sale / backorder ping (store buildProposalRow)
  site_coupon: "promo", // brain/17 phase 3: site coupon usage / direct15 note
  site_review: "support", // brain/17 phase 3: site review backlog / low ratings
  site_cta: "promo", // brain/17 phase 3: 15% CTA scan copy notes (rotation stays propose-only)
  advisor: "advisor", // brain/18 phase 5: weekly Advisor digest bell (not a plan 07 canonical lever; no experiment)
  policy_warning: "policy", // brain/27 phase 6: policy guard warn / paste bell (not a canonical lever; no experiment)
  image_draft: "image", // brain/29 phase 7: image gap scan draft bell (propose only; no Apply, no upload)
  qty_raise: "qty", // brain/30 phase 6: eBay qty raise / relist proposal bell (stamps the decision only; no experiment)
  parcel_not_received: "restock_parcel", // brain/30 phase 6: approved parcel not received (propose only; no Confirm)
  listing_create: "relaunch", // brain/28 phase 7: listing create preview bell (decision lever relaunch; no experiment, no canonicalLever)
  season_parcel: "season", // brain/32 phase 8: seasonal themed parcel share proposal (no experiment window)
  season_tilt: "season", // brain/32 phase 8: seasonal title / bundle / ad posture proposal (propose only)
  season_stop: "season", // brain/32 phase 8: post-season fire-sale / stop-restock note (propose only)
  quality: "supplier", // brain/35 phase 3: low site rating -> stop restock + find a better supplier (propose only)
  mileage: "mileage", // brain/36 phase 3: "Did you drop these?" mileage bell (propose only; confirm/void dry-run default)
});

/** Pulse theme -> decision lever. Anything unknown (or missing) -> "other". */
export function leverForTheme(theme: unknown): string {
  if (typeof theme !== "string") return "other";
  return Object.prototype.hasOwnProperty.call(THEME_LEVERS, theme) ? THEME_LEVERS[theme] : "other";
}

/**
 * Issue key = the pulse item id with no date, so the same condition on
 * different days groups together. Accepts a bare item id
 * ("stock-over-live-KK-0002") or a bell dedupe_key
 * ("2026-12-07:stock-over-live-KK-0002", "2026-12-07-smoke:..."): a leading
 * "YYYY-MM-DD[...]:" prefix is stripped. Empty -> null.
 */
export function issueKeyFromItemId(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const trimmed = id.trim();
  if (!trimmed) return null;
  const stripped = trimmed.replace(/^\d{4}-\d{2}-\d{2}[^:]*:/, "").trim();
  return stripped || null;
}

/** Bell keys containing "smoke" are synthetic (README Test data lock). */
export function isTestKey(dedupeKey: unknown): boolean {
  return typeof dedupeKey === "string" && /smoke/i.test(dedupeKey);
}

// ---------------------------------------------------------------
// Row shapes
// ---------------------------------------------------------------

/** Columns a writer may set on insert (id/ts/updated_at come from the DB). */
export type DecisionInsert = {
  actor: string;
  lever: string;
  usage_class: UsageClass;
  status?: DecisionStatus;
  sku?: string | null;
  platform?: string | null;
  proposal?: string | null;
  rationale?: string | null;
  status_note?: string | null;
  metrics_before?: Record<string, unknown>;
  metrics_after?: Record<string, unknown>;
  policy_flags?: Record<string, unknown>;
  notification_id?: string | null;
  dedupe_key?: string | null;
  issue_key?: string | null;
  is_test?: boolean;
  ts?: string;
};

/**
 * Throws unless the row has actor, lever, usage_class (light|heavy) and, if
 * given, a known status. New decisions must start at `proposed` or
 * `approved` (an act with no bell proposal); anything else must be reached
 * through transitionDecision so the guard writes the event.
 */
export function validateDecisionInsert(row: unknown): DecisionInsert {
  if (!row || typeof row !== "object") throw new Error("brain_log: decision row must be an object");
  const r = row as Record<string, unknown>;
  if (typeof r.actor !== "string" || !r.actor.trim()) throw new Error("brain_log: actor is required");
  if (typeof r.lever !== "string" || !r.lever.trim()) throw new Error("brain_log: lever is required");
  if (r.usage_class === undefined || r.usage_class === null || r.usage_class === "") {
    throw new Error("brain_log: usage_class is required (light or heavy)");
  }
  if (!isUsageClass(r.usage_class)) {
    throw new Error(`brain_log: usage_class must be light or heavy, got "${String(r.usage_class)}"`);
  }
  if (r.status !== undefined) {
    if (!isStatus(r.status)) throw new Error(`brain_log: unknown status "${String(r.status)}"`);
    if (r.status !== "proposed" && r.status !== "approved") {
      throw new Error(`brain_log: a new decision must start at proposed or approved, got "${r.status}"`);
    }
  }
  return r as unknown as DecisionInsert;
}

/** The bell row fields this module reads (brain_notifications). */
export type NotificationLike = {
  id?: string | null;
  dedupe_key: string;
  theme?: string | null;
  severity?: string | null;
  sku?: string | null;
  title?: string | null;
  detail?: string | null;
  payload?: Record<string, unknown> | null;
};

/**
 * Pulse/bell row -> proposed decision insert. Mirrors the backfill:
 * proposal = title, rationale = detail, platform ebay, usage_class light,
 * metrics_before = {severity, item_id} only (sensors emit text, not
 * numbers; never invent metrics), dedupe_key = the bell key,
 * issue_key = payload.item_id (else the key minus its date),
 * is_test from the key. Same input -> same output.
 */
export function buildProposalRow(notificationRow: NotificationLike, actor: string): DecisionInsert {
  if (!notificationRow || typeof notificationRow !== "object") {
    throw new Error("brain_log: notification row is required");
  }
  const dedupeKey = typeof notificationRow.dedupe_key === "string" ? notificationRow.dedupe_key.trim() : "";
  if (!dedupeKey) throw new Error("brain_log: notification dedupe_key is required");
  const payload = notificationRow.payload && typeof notificationRow.payload === "object"
    ? notificationRow.payload
    : {};
  const rawItemId = typeof payload.item_id === "string" && payload.item_id.trim()
    ? payload.item_id.trim()
    : null;
  const itemId = rawItemId ?? issueKeyFromItemId(dedupeKey);
  const row: DecisionInsert = {
    actor,
    lever: leverForTheme(notificationRow.theme),
    usage_class: "light",
    status: "proposed",
    sku: notificationRow.sku ?? null,
    platform: "ebay",
    proposal: notificationRow.title ?? null,
    rationale: notificationRow.detail ?? null,
    metrics_before: { severity: notificationRow.severity ?? null, item_id: itemId },
    notification_id: notificationRow.id ?? null,
    dedupe_key: dedupeKey,
    issue_key: issueKeyFromItemId(itemId),
    is_test: isTestKey(dedupeKey),
  };
  return validateDecisionInsert(row);
}

// ---------------------------------------------------------------
// Act metrics (README Metrics lock)
// ---------------------------------------------------------------

export const VERIFY_SOURCES = ["recheck", "patch_ok"] as const;
export type VerifySource = (typeof VERIFY_SOURCES)[number];

export type ActBefore = { ebay_qty?: unknown; sellable_qty?: unknown };
export type ActAfter = { ebay_qty?: unknown; verify_source?: unknown; read_at?: unknown };

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Act before/after -> {metrics_before: {ebay_qty, sellable_qty},
 * metrics_after: {ebay_qty, verify_source?, read_at}}. Only these keys;
 * unknown numbers become null (never invented).
 * verify_source is recheck or patch_ok (README lock, Justin 12:46 PM ET).
 * Omit it when the post-write read failed and the PATCH also errored
 * (status inconclusive). A mismatch is status failed with
 * verify_source=recheck — not a verify_source value of false.
 */
export function buildActMetrics(before: ActBefore | null | undefined, after: ActAfter | null | undefined): {
  metrics_before: { ebay_qty: number | null; sellable_qty: number | null };
  metrics_after: { ebay_qty: number | null; verify_source?: VerifySource; read_at: string | null };
} {
  const b = before ?? {};
  const a = after ?? {};
  const raw = a.verify_source;
  let source: VerifySource | undefined;
  if (raw !== undefined && raw !== null && raw !== "") {
    if (typeof raw !== "string" || !(VERIFY_SOURCES as readonly string[]).includes(raw)) {
      throw new Error(`brain_log: verify_source must be recheck or patch_ok, got "${String(a.verify_source)}"`);
    }
    source = raw as VerifySource;
  }
  let readAt: string | null = null;
  if (a.read_at instanceof Date) readAt = a.read_at.toISOString();
  else if (typeof a.read_at === "string" && a.read_at.trim()) readAt = a.read_at.trim();
  const metrics_after: { ebay_qty: number | null; verify_source?: VerifySource; read_at: string | null } = {
    ebay_qty: numOrNull(a.ebay_qty),
    read_at: readAt,
  };
  if (source) metrics_after.verify_source = source;
  return {
    metrics_before: { ebay_qty: numOrNull(b.ebay_qty), sellable_qty: numOrNull(b.sellable_qty) },
    metrics_after,
  };
}
