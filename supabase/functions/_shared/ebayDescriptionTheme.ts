// Karry Kraze eBay description theme (2026-12-23).
// Pure, zero-dependency: no Deno, no URL imports, no node: imports, no I/O.
// Renders eBay-safe inline-CSS HTML in the Karry Kraze neobrutalist site style
// (css/theme/base.css tokens: black borders, 0.14em tracked uppercase labels, system sans).
// Only sections with real data render. Every text input is HTML-escaped.
// Links: only a verified https://www.ebay.com/ store/seller URL is ever rendered (runtime guard).
// Never emits <script>, <iframe>, <style>, event handlers, or off-eBay URLs.

export const KK_THEME_MARKER = 'data-kk-theme="v1"';

/** Verified 2026-12-23 via eBay Trading API GetStore (URL) and GetItem 377759779542. */
export const KK_EBAY_STORE_URL = "https://www.ebay.com/str/karrykrazee";

export const KK_PALETTE = {
  paper: "#fafafa",
  white: "#ffffff",
  black: "#000000",
  pink: "#f58f86",
  blush: "#fff7fb",
  yellow: "#f6d05f",
  mint: "#9fd6c2",
} as const;

const FONT = "font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;";
const P = KK_PALETTE;

export interface ThemeColor {
  name: string;
  /** 1:1 sampled leather hex from the real product photo, e.g. "#3a2a22". Invalid/missing -> plain pill. */
  hex?: string | null;
  note?: string | null;
}

export interface ThemeHighlight {
  lead?: string | null;
  text: string;
}

export interface ThemeSpec {
  label: string;
  value: string;
}

export interface ThemeVolumeTier {
  minQty: number;
  pctOff: number;
}

export interface KarryKrazeDescriptionInput {
  headline: string;
  intro?: string | null;
  /** Default true. */
  trustStrip?: boolean;
  highlightsTitle?: string | null;
  highlights?: Array<ThemeHighlight | string> | null;
  specs?: ThemeSpec[] | null;
  colorsTitle?: string | null;
  colors?: Array<ThemeColor | string> | null;
  colorsNote?: string | null;
  volumeTiers?: ThemeVolumeTier[] | null;
  care?: string[] | null;
  /** Plain legacy/model description (HTML or text) shown as "About this item" paragraphs/bullets. */
  bodyHtml?: string | null;
  /** Only rendered when it passes isAllowedEbayUrl(). */
  storeUrl?: string | null;
}

export function escapeHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function txt(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : typeof v === "number" ? String(v) : "";
}

/** https on ebay.com / www.ebay.com, store (/str/) or seller (/usr/) path only. */
export function isAllowedEbayUrl(url: unknown): boolean {
  const s = txt(url);
  const m = /^https:\/\/(www\.)?ebay\.com\/(str|usr)\/[A-Za-z0-9._-]+\/?$/.exec(s);
  return !!m;
}

export function normalizeHex(hex: unknown): string | null {
  const s = txt(hex).toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  return null;
}

export function isKarryKrazeThemed(html: unknown): boolean {
  return typeof html === "string" && html.includes(KK_THEME_MARKER);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&mdash;/gi, "\u2014")
    .replace(/&ndash;/gi, "\u2013")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

export interface LegacyBlock {
  kind: "heading" | "bullet" | "para";
  text: string;
}

/** Legacy/plain/simple-HTML description -> text blocks (tags dropped, entities decoded, URLs removed). */
export function legacyDescriptionBlocks(html: unknown): LegacyBlock[] {
  let s = typeof html === "string" ? html : "";
  if (!s.trim()) return [];
  s = s
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*(script|style|iframe|object|embed|noscript)[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<\s*(script|style|iframe|object|embed|noscript)[^>]*>/gi, " ");
  const blocks: LegacyBlock[] = [];
  const parts = s.split(/(<\/?\s*(?:p|div|ul|ol|li|h[1-6]|br|tr|table|section|header|footer)\b[^>]*>)/i);
  let kind: LegacyBlock["kind"] = "para";
  let buf = "";
  const flush = () => {
    const t = decodeEntities(buf.replace(/<[^>]*>/g, " "))
      .replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (t) blocks.push({ kind, text: t });
    buf = "";
  };
  for (const part of parts) {
    const tag = /^<\s*(\/?)\s*([a-z0-9]+)/i.exec(part);
    if (tag && /^(p|div|ul|ol|li|h[1-6]|br|tr|table|section|header|footer)$/i.test(tag[2])) {
      flush();
      const name = tag[2].toLowerCase();
      if (!tag[1] && name === "li") kind = "bullet";
      else if (!tag[1] && /^h[1-6]$/.test(name)) kind = "heading";
      else if (tag[1] || name === "br") kind = "para";
      else kind = "para";
      continue;
    }
    buf += part;
  }
  flush();
  return blocks;
}

function card(headerBg: string | null, headerText: string, body: string, shadow: string = P.black, headerTag = ""): string {
  const head = headerBg
    ? '<div style="background:' + headerBg + ";border-bottom:4px solid " + P.black + ";padding:10px 16px;font-size:13px;font-weight:900;letter-spacing:0.14em;text-transform:uppercase;color:" + P.black + ';">' + headerText + "</div>"
    : "";
  return '<div ' + headerTag + 'style="background:' + P.white + ";border:4px solid " + P.black + ";box-shadow:8px 8px 0 " + shadow + ';margin:0 8px 24px 0;">' + head + body + "</div>";
}

function listHtml(items: string[]): string {
  return '<ul style="margin:0;padding:16px 16px 8px 34px;font-size:15px;line-height:1.45;font-weight:700;color:' + P.black + ';">' +
    items.map((x) => '<li style="margin:0 0 8px 0;">' + x + "</li>").join("") + "</ul>";
}

/** Render the full Karry Kraze themed eBay description. */
export function renderKarryKrazeEbayDescription(input: KarryKrazeDescriptionInput): string {
  const headline = txt(input?.headline) || "Item";
  const out: string[] = [];

  // 1. Header card
  const intro = txt(input?.intro);
  out.push(
    '<div style="background:' + P.white + ";border:4px solid " + P.black + ";box-shadow:8px 8px 0 " + P.black + ';margin:0 8px 24px 0;">' +
      '<div style="background:' + P.pink + ";border-bottom:4px solid " + P.black + ';padding:10px 16px;"><span style="display:inline-block;background:' + P.black + ";color:" + P.white + ';font-size:12px;font-weight:900;letter-spacing:0.14em;text-transform:uppercase;padding:4px 10px;">Karry Kraze</span></div>' +
      '<div style="padding:18px 16px;font-size:26px;line-height:1.1;font-weight:900;color:#000000;">' +
      '<h2>' + escapeHtml(headline) + "</h2>" +
      (intro ? '<p style="margin:0;font-size:16px;line-height:1.45;font-weight:700;color:' + P.black + ';">' + escapeHtml(intro) + "</p>" : "") +
      "</div></div>",
  );

  // 2. Trust strip
  if (input?.trustStrip !== false) {
    const badge = (t: string, bg: string) =>
      '<span style="display:inline-block;border:3px solid ' + P.black + ";background:" + bg + ";padding:4px 10px;margin:3px 6px 3px 0;font-size:12px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;color:" + P.black + ';">' + t + "</span>";
    out.push('<div style="margin:0 8px 24px 0;padding:0;">' + badge("Ships from USA", P.mint) + badge("Real Product Photos", P.yellow) + badge("Brand New", P.blush) + "</div>");
  }

  // Legacy body ("About this item")
  const legacy = legacyDescriptionBlocks(input?.bodyHtml);
  if (legacy.length) {
    const body = '<div style="padding:14px 16px;font-size:15px;line-height:1.45;font-weight:700;color:' + P.black + ';">' +
      legacy.map((b) => b.kind === "bullet"
        ? '<div style="margin:0 0 6px 14px;">&bull; ' + escapeHtml(b.text) + "</div>"
        : b.kind === "heading"
        ? '<div style="margin:8px 0 4px 0;font-weight:900;">' + escapeHtml(b.text) + "</div>"
        : '<p style="margin:0 0 8px 0;">' + escapeHtml(b.text) + "</p>").join("") + "</div>";
    out.push(card(P.blush, "About this item", body));
  }

  // 3. Highlights
  const highlights = (Array.isArray(input?.highlights) ? input!.highlights! : [])
    .map((h) => (typeof h === "string" ? { lead: "", text: txt(h) } : { lead: txt(h?.lead), text: txt(h?.text) }))
    .filter((h) => h.text || h.lead);
  if (highlights.length) {
    out.push(card(P.blush, escapeHtml(txt(input?.highlightsTitle) || "Highlights"), listHtml(highlights.map((h) =>
      (h.lead ? '<span style="color:' + P.black + ';font-weight:900;">' + escapeHtml(h.lead) + "</span>" + (h.text ? " &mdash; " : "") : "") + escapeHtml(h.text)))));
  }

  // 4. Specs & What's Included grid
  const specs = (Array.isArray(input?.specs) ? input!.specs! : [])
    .map((s) => ({ label: txt(s?.label), value: txt(s?.value) }))
    .filter((s) => s.label && s.value);
  if (specs.length) {
    const cell = "border:3px solid " + P.black + ";padding:8px 10px;font-size:14px;line-height:1.35;color:" + P.black + ";background:" + P.white + ";vertical-align:top;";
    const rows = specs.map((s) =>
      '<tr><td style="' + cell + 'width:38%;font-weight:900;background:' + P.paper + ';">' + escapeHtml(s.label) + '</td><td style="' + cell + 'font-weight:700;">' + escapeHtml(s.value) + "</td></tr>").join("");
    out.push(card(P.yellow, "Specs &amp; What&#39;s Included",
      '<div style="padding:16px;"><table role="presentation" style="width:100%;border-collapse:collapse;background:' + P.white + ';color:' + P.black + ';">' + rows + "</table></div>"));
  }

  // 5. Choose your color (1:1 swatches)
  const colors = (Array.isArray(input?.colors) ? input!.colors! : [])
    .map((c) => (typeof c === "string" ? { name: txt(c), hex: null as string | null, note: "" } : { name: txt(c?.name), hex: normalizeHex(c?.hex), note: txt(c?.note) }))
    .filter((c) => c.name);
  if (colors.length) {
    const items = colors.map((c) => {
      const swatch = c.hex
        ? '<span data-kk-swatch="' + c.hex + '" style="display:inline-block;width:28px;height:28px;border:4px solid ' + P.black + ";background:" + c.hex + ';vertical-align:middle;margin:0 10px 0 0;"></span>'
        : "";
      return '<div style="display:inline-block;vertical-align:top;border:3px solid ' + P.black + ";background:" + P.white + ';padding:8px 12px;margin:0 8px 8px 0;color:' + P.black + ';">' +
        swatch + '<span style="display:inline-block;vertical-align:middle;font-size:14px;font-weight:900;color:' + P.black + ';">' + escapeHtml(c.name) +
        (c.note ? '<br><span style="font-size:12px;font-weight:700;">' + escapeHtml(c.note) + "</span>" : "") + "</span></div>";
    }).join("");
    const note = txt(input?.colorsNote) || "Pick your color from the menu above.";
    const names = colors.map((c) => c.name).join(", ");
    out.push(card(P.yellow, "Choose your color",
      '<div style="padding:16px;">' + items +
      '<h3>Available colors</h3><p>' +
      escapeHtml(names) + ". " + escapeHtml(note) + "</p></div>", P.black, 'data-kk-colors="' + colors.length + '" '));
  }

  // 6. Multi-buy / volume savings
  const tiers = (Array.isArray(input?.volumeTiers) ? input!.volumeTiers! : [])
    .map((t) => ({ minQty: Math.floor(Number(t?.minQty)), pctOff: Number(t?.pctOff) }))
    .filter((t) => Number.isFinite(t.minQty) && t.minQty >= 2 && Number.isFinite(t.pctOff) && t.pctOff > 0 && t.pctOff < 100)
    .sort((a, b) => a.minQty - b.minQty);
  if (tiers.length) {
    const pills = tiers.map((t, i) => {
      const last = i === tiers.length - 1;
      const label = "Buy " + t.minQty + (last ? "+" : "") + ": " + (Math.round(t.pctOff * 10) / 10) + "% off";
      return '<span style="display:inline-block;border:3px solid ' + P.black + ";background:" + P.white + ";padding:6px 12px;margin:0 6px 6px 0;font-size:15px;font-weight:900;color:" + P.black + ';">' + label + "</span>";
    }).join("");
    out.push(card(P.mint, "Multi-Buy Savings",
      '<div style="padding:16px;background:' + P.yellow + ';">' + pills +
      '<p style="margin:6px 0 0 0;font-size:13px;line-height:1.4;font-weight:700;color:' + P.black + ';">Mix and match eligible options. The discount is applied automatically in your cart.</p></div>', P.mint));
  }

  // 7. Care, shipping & condition
  const care = (Array.isArray(input?.care) ? input!.care! : []).map(txt).filter(Boolean);
  out.push(card(P.mint, "Care, shipping &amp; condition", listHtml([
    ...care.map((c) => '<span style="font-weight:900;">Care:</span> ' + escapeHtml(c)),
    '<h3>Condition</h3><p>New.</p>',
    '<span style="font-weight:900;">Shipping:</span> Ships from the United States. Handling time and shipping options are shown in the shipping section of this listing.',
    "Thank you for shopping with Karry Kraze!",
  ]), P.mint));

  // 8. eBay store link (ebay.com only, runtime guard)
  if (isAllowedEbayUrl(input?.storeUrl)) {
    const href = txt(input!.storeUrl);
    out.push('<div style="margin:0 8px 24px 0;text-align:center;"><a href="' + escapeHtml(href) + '" target="_blank" rel="noopener" style="display:inline-block;background:' + P.pink + ";border:4px solid " + P.black + ";box-shadow:6px 6px 0 " + P.black + ";padding:12px 20px;font-size:15px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;color:" + P.black + ';text-decoration:none;">Browse More Karry Kraze on eBay</a></div>');
  }

  return '<div ' + KK_THEME_MARKER + ' style="' + FONT + "max-width:760px;margin:0 auto;padding:12px 8px 20px 8px;background:" + P.paper + ";color:" + P.black + ';">\n' +
    out.join("\n") + "\n</div>";
}

/**
 * Wrap any legacy/plain/model description in the Karry Kraze theme. Already-themed HTML is returned unchanged.
 * headline defaults to the first heading of the legacy text, else fallbackHeadline.
 */
export function wrapLegacyDescriptionInTheme(
  legacy: unknown,
  opts?: { headline?: string | null; fallbackHeadline?: string | null; colors?: Array<ThemeColor | string> | null; volumeTiers?: ThemeVolumeTier[] | null; storeUrl?: string | null },
): string {
  const s = typeof legacy === "string" ? legacy : "";
  if (isKarryKrazeThemed(s)) return s;
  const blocks = legacyDescriptionBlocks(s);
  let headline = txt(opts?.headline);
  let body = blocks;
  if (!headline && blocks.length && blocks[0].kind === "heading") {
    headline = blocks[0].text;
    body = blocks.slice(1);
  }
  if (!headline) headline = txt(opts?.fallbackHeadline) || (blocks.length ? blocks[0].text : "Item");
  const bodyHtml = body.map((b) => (b.kind === "bullet" ? "<li>" : "<p>") + escapeHtml(b.text) + (b.kind === "bullet" ? "</li>" : "</p>")).join("");
  return renderKarryKrazeEbayDescription({
    headline,
    bodyHtml,
    colors: opts?.colors ?? null,
    volumeTiers: opts?.volumeTiers ?? null,
    storeUrl: opts?.storeUrl === undefined ? KK_EBAY_STORE_URL : opts.storeUrl,
  });
}
