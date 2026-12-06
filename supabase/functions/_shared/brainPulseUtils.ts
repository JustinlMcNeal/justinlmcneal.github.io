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
    | "other";
  severity: PulseSeverity;
  sku?: string;
  title: string;
  detail: string;
  propose: string;
  /** If true, never auto-act — email only */
  proposeOnly: boolean;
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
