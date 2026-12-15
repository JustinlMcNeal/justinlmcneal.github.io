/** KK Brain eBay Pulse — email + actionable gate (propose-first). */

export type PulseSeverity = "info" | "warn" | "action";

export type PulseItem = {
  id: string;
  theme:
    | "stock_sync"
    | "multi_buy"
    | "listing_health"
    | "ads"
    | "soft_profit"
    | "revive"
    | "velocity"
    | "support"
    | "gates"
    | "experiment"
    | "health"
    | "restock"
    | "listing_draft"
    | "bundle_draft"
    | "price_draft"
    | "site_profit"
    | "site_coupon"
    | "site_review"
    | "site_cta"
    | "advisor"
    | "policy_warning"
    | "image_draft"
    | "qty_raise"
    | "parcel_not_received"
    | "listing_create"
    | "season_parcel"
    | "season_tilt"
    | "season_stop"
    | "quality"
    | "mileage"
    | "other";
  severity: PulseSeverity;
  sku?: string;
  title: string;
  detail: string;
  propose: string;
  /** If true, never auto-act — email only */
  proposeOnly: boolean;
  /** brain/13-restock-parcel phase 6: optional extra bell payload (e.g. restock lines/caps/url). Merged before score meta. */
  payload?: Record<string, unknown>;
};

export type PulsePackage = {
  generatedAtIso: string;
  timezone: "America/New_York";
  items: PulseItem[];
  actionable: boolean;
};

export function buildPulsePackage(items: PulseItem[], now = new Date()): PulsePackage {
  const cleaned = items.filter((i) => i && i.title && i.propose);
  return {
    generatedAtIso: now.toISOString(),
    timezone: "America/New_York",
    items: cleaned,
    // Info-only items (e.g. "CTR not wired") never justify an email on their own.
    actionable: cleaned.some((i) => i.severity !== "info"),
  };
}

/** Phase 5 — skip send when nothing to do. */
export function shouldSendPulse(pkg: PulsePackage): boolean {
  return pkg.actionable && pkg.items.length > 0;
}

function easternStamp(d: Date): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

export function formatPulseText(pkg: PulsePackage): string {
  const when = easternStamp(new Date(pkg.generatedAtIso));
  const lines = [
    `KK Brain — eBay Pulse (${when} ET)`,
    `Items: ${pkg.items.length}`,
    "",
  ];
  for (const [i, item] of pkg.items.entries()) {
    lines.push(`${i + 1}. [${item.severity}/${item.theme}] ${item.title}`);
    if (item.sku) lines.push(`   SKU: ${item.sku}`);
    lines.push(`   ${item.detail}`);
    lines.push(`   Propose: ${item.propose}`);
    lines.push("");
  }
  lines.push("Mode: propose-first. Price/end stay propose-only until unlocked.");
  lines.push("Do-not-list SKUs are never relisted/optimized onto eBay.");
  return lines.join("\n");
}

export function formatPulseHtml(pkg: PulsePackage): string {
  const when = easternStamp(new Date(pkg.generatedAtIso));
  const rows = pkg.items
    .map((item) => {
      const sku = item.sku ? `<div><b>SKU:</b> ${escapeHtml(item.sku)}</div>` : "";
      return `<li style="margin-bottom:12px">
        <div><b>[${escapeHtml(item.severity)}/${escapeHtml(item.theme)}]</b> ${escapeHtml(item.title)}</div>
        ${sku}
        <div>${escapeHtml(item.detail)}</div>
        <div><b>Propose:</b> ${escapeHtml(item.propose)}</div>
      </li>`;
    })
    .join("");
  return `<!doctype html><html><body style="font-family:sans-serif">
    <h2>KK Brain — eBay Pulse</h2>
    <p>${escapeHtml(when)} ET · ${pkg.items.length} item(s)</p>
    <ol>${rows}</ol>
    <p style="color:#555">Propose-first. Price/end propose-only until unlocked. Honor ebay_do_not_list.</p>
  </body></html>`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function pulseEmailConfigured(): boolean {
  return Boolean(
    Deno.env.get("RESEND_API_KEY")?.trim() &&
      (Deno.env.get("BRAIN_PULSE_EMAIL_TO")?.trim() || "mcneal.justin99@gmail.com"),
  );
}

export function pulseEmailTo(): string {
  return Deno.env.get("BRAIN_PULSE_EMAIL_TO")?.trim() || "mcneal.justin99@gmail.com";
}

export async function sendPulseEmail(subject: string, text: string, html: string): Promise<void> {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!apiKey) throw new Error("email_not_configured");

  const from = Deno.env.get("BRAIN_PULSE_EMAIL_FROM")?.trim() ||
    Deno.env.get("RETURNS_RESTOCK_DIGEST_EMAIL_FROM")?.trim() ||
    Deno.env.get("AMAZON_VERIFY_ALERT_EMAIL_FROM")?.trim() ||
    // No verified domain yet: Resend's shared sender only delivers to the Resend account owner's email.
    "KK Brain <onboarding@resend.dev>";

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [pulseEmailTo()], subject, text, html }),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`email_send_failed:${resp.status}:${body.slice(0, 200)}`);
  }
}

// ---------------------------------------------------------------
// brain/03-notifications phase 3 — admin bell rows (public.brain_notifications).
// Built from the same Pulse package as the (parked) email. Propose-only:
// storing a row never triggers an eBay write or an email.
// ---------------------------------------------------------------

export type BrainNotificationRow = {
  dedupe_key: string;
  theme: PulseItem["theme"];
  severity: PulseSeverity;
  sku: string | null;
  title: string;
  detail: string | null;
  propose: string | null;
  payload: Record<string, unknown>;
  created_for_date: string;
};

/** YYYY-MM-DD in America/New_York — the bell's "today". */
export function easternDateKey(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Info items are skipped, except the revive cap's "more" line, which PHASES keeps
 * next to the (max 5) revive items. It is only stored when revive items are stored.
 */
const NOTIFY_KEEP_INFO_IDS = new Set(["revive-more"]);

/** brain/06-sku-score phase 8 — per-SKU score meta (structurally matches brainScore.ts PulseSkuScores). */
export type PulseScoreMeta = {
  score: number | null;
  state: string;
  top_drag: string | null;
  coefficients_version: string | null;
};

/** Optional score context for bell payloads. Omit it (2-arg calls) and payloads stay unchanged. */
export type PulseScoreContext = {
  status?: string;
  meta: Map<string, PulseScoreMeta>;
  staleWarn: boolean;
  coefficients_version: string | null;
};

function scorePayload(sku: string | undefined, ctx: PulseScoreContext | null | undefined): Record<string, unknown> {
  if (!ctx || !sku) return {};
  const m = ctx.meta instanceof Map ? ctx.meta.get(sku) : undefined;
  const unavailable = ctx.status === "missing" || ctx.status === "error";
  return {
    sku_score: m?.score ?? null,
    score_state: m?.state ?? (unavailable ? "unavailable" : "unscored"),
    score_top_drag: m?.top_drag ?? null,
    score_stale: Boolean(ctx.staleWarn),
    coefficients_version: m?.coefficients_version ?? ctx.coefficients_version ?? null,
  };
}

/**
 * Rows for the bell. Empty or non-actionable day => [] (writes nothing).
 * dedupe_key = `${created_for_date}:${item.id}`; duplicate ids in one run collapse to one row.
 * Do-not-list SKUs are already excluded by the sensors.
 * brain/06-sku-score phase 8: optional scoreCtx stamps sku_score/score_state/score_top_drag/
 * score_stale/coefficients_version onto SKU rows' payload (item_id is always kept).
 */
export function buildNotificationRows(
  pkg: PulsePackage,
  createdForDate: string = easternDateKey(new Date(pkg.generatedAtIso)),
  scoreCtx?: PulseScoreContext | null,
): BrainNotificationRow[] {
  if (!shouldSendPulse(pkg)) return [];
  const actionable = pkg.items.filter((i) => i.severity !== "info");
  if (actionable.length === 0) return [];
  const hasRevive = actionable.some((i) => i.theme === "revive");

  const rows: BrainNotificationRow[] = [];
  const seen = new Set<string>();
  for (const item of pkg.items) {
    if (item.severity === "info") {
      if (!(hasRevive && NOTIFY_KEEP_INFO_IDS.has(item.id))) continue;
    }
    // Plan 58: revive rows keep one undated key per SKU ('revive-KK-0001', 'revive-more').
    // Site fire-sale same idea: one open info proposal per SKU, not a new dated copy every night.
    const undated =
      item.theme === "revive" || String(item.id || "").startsWith("site-fire-sale-");
    const dedupe_key = undated ? item.id : `${createdForDate}:${item.id}`;
    if (seen.has(dedupe_key)) continue;
    seen.add(dedupe_key);
    rows.push({
      dedupe_key,
      theme: item.theme,
      severity: item.severity,
      sku: item.sku ?? null,
      title: item.title,
      detail: item.detail || null,
      propose: item.propose || null,
      payload: {
        source: "brain-ebay-pulse",
        item_id: item.id,
        propose_only: item.proposeOnly,
        generated_at: pkg.generatedAtIso,
        ...(item.payload || {}),
        ...scorePayload(item.sku, scoreCtx),
      },
      created_for_date: createdForDate,
    });
  }
  return rows;
}
