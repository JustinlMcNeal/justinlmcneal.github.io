// KK Brain support drafts — pure template core (brain/12-support-drafts phase 3).
// Erasable TypeScript only: no enum / namespace / parameter properties.
// No runtime globals, zero URL, zero node:* imports — Node 24 runs this file directly.
// No network, no DB, no secrets. Never invents refunds, tracking, or buyer email.

export type TemplateName = "general" | "where_is_order" | "shipping_eta" | "refund_no_promise";

export const TEMPLATE_NAMES: readonly TemplateName[] = [
  "general",
  "where_is_order",
  "shipping_eta",
  "refund_no_promise",
];

/** Fields a draft may use. Only Phase-1 safe columns (orders_raw / line_items_raw / v_order_summary_plus). */
export type OrderContext = {
  first_name?: string | null;
  kk_order_id?: string | null;
  order_date?: string | null;
  total_items?: number | null;
  product_name?: string | null;
  variant_title?: string | null;
  variant_sku?: string | null;
  quantity?: number | null;
  fulfillment_status?: string | null;
};

export type SupportDraft = {
  template: TemplateName;
  draft_text: string;
  hand_off: boolean;
};

const HAND_OFF_PATTERNS: readonly RegExp[] = [
  /charge\s*-?\s*back/i,
  /\battorney\b/i,
  /\blawyer\b/i,
  /\blawsuit\b/i,
  /\bsue\b/i,
  /\blegal action\b/i,
  /\bdispute\b/i,
  /\bpaypal claim\b/i,
  /\bbbb\b/i,
  /\breport (you|this seller)\b/i,
  /\bnegative feedback\b/i,
  /\bscam(mer|med)?\b/i,
  /\bfraud\b/i,
];

const REFUND_PATTERNS: readonly RegExp[] = [
  /\brefund/i,
  /\bmoney back\b/i,
  /\breturn(ing|ed)?\b/i,
  /\bcancel/i,
  /\bdamaged\b/i,
  /\bbroken\b/i,
  /\bwrong item\b/i,
  /\bnot as described\b/i,
];

const WHERE_PATTERNS: readonly RegExp[] = [
  /\bwhere('?s| is)? (my|the) (order|package|item|stuff)\b/i,
  /\btracking\b/i,
  /\bhasn'?t (arrived|shipped|come)\b/i,
  /\bnot (arrived|received|here)\b/i,
  /\bnever (arrived|received|got)\b/i,
  /\bdid(n'?t| not) (get|receive)\b/i,
  /\bstill waiting\b/i,
  /\bstatus of my order\b/i,
];

const ETA_PATTERNS: readonly RegExp[] = [
  /\bwhen will\b/i,
  /\bhow long\b/i,
  /\bship(s|ping)? (time|date|out)\b/i,
  /\bwhen (does|do|did) (it|you) ship\b/i,
  /\beta\b/i,
  /\bdelivery (date|time|estimate)\b/i,
  /\barrive by\b/i,
  /\bget it by\b/i,
];

function anyMatch(text: string, patterns: readonly RegExp[]): boolean {
  for (const p of patterns) if (p.test(text)) return true;
  return false;
}

/** True when the message needs Justin personally (threats, chargebacks, legal). Never auto-send. */
export function handOffCue(buyerText: string | null | undefined): boolean {
  const t = String(buyerText ?? "");
  return anyMatch(t, HAND_OFF_PATTERNS);
}

/** Heuristic template pick. Refund/return beats tracking beats ETA; everything else is general. */
export function pickTemplate(buyerText: string | null | undefined): TemplateName {
  const t = String(buyerText ?? "");
  if (!t.trim()) return "general";
  if (anyMatch(t, REFUND_PATTERNS)) return "refund_no_promise";
  if (anyMatch(t, WHERE_PATTERNS)) return "where_is_order";
  if (anyMatch(t, ETA_PATTERNS)) return "shipping_eta";
  return "general";
}

/** Make a value safe to drop into a reply: no markup, no template braces, no control chars, short. */
export function sanitizeFiller(value: unknown, maxLen = 80): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  s = s.replace(/[\u0000-\u001f\u007f]/g, " ");
  s = s.replace(/[<>{}\[\]`\\@]/g, "");
  s = s.replace(/\s+/g, " ").trim();
  if (s.length > maxLen) s = s.slice(0, maxLen).trim();
  return s;
}

function greeting(ctx: OrderContext): string {
  const name = sanitizeFiller(ctx.first_name, 40);
  return name ? "Hi " + name + "," : "Hi there,";
}

function orderRef(ctx: OrderContext): string {
  const id = sanitizeFiller(ctx.kk_order_id, 40);
  return id ? " (order " + id + ")" : "";
}

function itemRef(ctx: OrderContext): string {
  const p = sanitizeFiller(ctx.product_name, 60);
  const v = sanitizeFiller(ctx.variant_title, 40);
  if (!p) return "your order";
  return v ? "your " + p + " (" + v + ")" : "your " + p;
}

function shippedHint(ctx: OrderContext): string {
  const st = sanitizeFiller(ctx.fulfillment_status, 30).toUpperCase();
  if (st === "FULFILLED" || st === "SHIPPED") {
    return "Our records show it has shipped, so the tracking on your eBay order page should have the latest scan.";
  }
  if (st === "IN_PROGRESS" || st === "NOT_STARTED" || st === "UNFULFILLED") {
    return "Our records show it has not shipped yet. I'm checking on it now and will update you as soon as it moves.";
  }
  return "I'm pulling up the details now and will follow up with an update shortly.";
}

const SIGN_OFF = "Thanks for shopping with Karry Kraze!\nJustin";

/** Fill one template from order_context fields only. Single pass — fillers are never re-expanded. */
export function fillTemplate(name: TemplateName, ctx: OrderContext | null | undefined): string {
  const c: OrderContext = ctx ?? {};
  const hi = greeting(c);
  const ref = orderRef(c);
  const item = itemRef(c);
  let body: string;
  switch (name) {
    case "where_is_order":
      body = "Thanks for reaching out about " + item + ref + ". " + shippedHint(c);
      break;
    case "shipping_eta":
      body = "Thanks for the question about " + item + ref + ". " + shippedHint(c) +
        " Once it's moving, eBay's tracking gives the best delivery estimate.";
      break;
    case "refund_no_promise":
      body = "Sorry to hear there's an issue with " + item + ref + ". I want to make this right. " +
        "I'm reviewing your order now and will get back to you with the options available. " +
        "If you can, please reply with a photo or a few details so I can look into it faster.";
      break;
    case "general":
    default:
      body = "Thanks for your message about " + item + ref + ". I'm looking into it and will get back to you shortly.";
      break;
  }
  return hi + "\n\n" + body + "\n\n" + SIGN_OFF;
}

/** Pick + fill + hand-off flag. Never sends; caller stores this as a draft only. */
export function buildDraft(buyerText: string | null | undefined, ctx: OrderContext | null | undefined): SupportDraft {
  const template = pickTemplate(buyerText);
  return { template, draft_text: fillTemplate(template, ctx), hand_off: handOffCue(buyerText) };
}

/** Phrases a draft must never contain (refund promises, invented tracking/email). */
export const FORBIDDEN_PROMISES: readonly RegExp[] = [
  /\b(we|i)('ll|'ve| will| have)? (issued|issue|process(ed)?|send|sent) (you )?(a |your )?(full |partial )?refund\b/i,
  /\brefund (has been|was|is being) (issued|processed|sent)\b/i,
  /\byou('ll| will) (get|receive) (a |your )?refund\b/i,
  /\bguarantee(d)?\b/i,
  /@/,
];

export function violatesPromiseRules(draftText: string): boolean {
  return anyMatch(draftText, FORBIDDEN_PROMISES);
}
