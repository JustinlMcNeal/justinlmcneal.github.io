// KK Brain image pipeline -- truth rules (brain/29-image-pipeline phase 5).
// Pure module: no imports, no network, no Deno. Callers (brain-safe-act image modes, phase 11)
// pass in the job's URL sets, its note, and the product's ebay_do_not_list lookup result.
// Truth: never change color, count, or size; no brand logos; keep every original URL.

export const IMAGE_SET_MAX_URLS = 24;

export type ImageRuleRefusal =
  | "after_urls_empty"
  | "after_urls_invalid"
  | "after_urls_over_24"
  | "before_urls_missing_original"
  | "note_recolor_or_resize"
  | "note_brand_or_logo"
  | "do_not_list_true"
  | "do_not_list_unknown"
  | "do_not_list_lookup_error";

export interface ImageRulesInput {
  /** Proposed set to send as imageUrls. */
  afterUrls: unknown;
  /** Snapshot of the listing's current set kept for undo (brain_image_jobs.before_urls). */
  beforeUrls: unknown;
  /** Original URLs (brain_image_originals / vendor baseline). Each must be in beforeUrls. */
  originalUrls?: unknown;
  /** Free-text job note a person wrote. */
  note?: string | null;
  /** products.ebay_do_not_list as read directly. Only exact false clears. */
  ebayDoNotList: unknown;
  /** Any lookup error for that read. Truthy refuses. */
  doNotListError?: unknown;
}

export interface ImageRulesResult {
  ok: boolean;
  refusals: ImageRuleRefusal[];
}

const RECOLOR_RESIZE: RegExp[] = [
  /\bre-?colou?r(s|ed|ing)?\b/i,
  /\b(change|changing|swap|switch|alter|adjust|different|new|another)\s+(the\s+|its\s+|it'?s\s+)?colou?rs?\b/i,
  /\bcolou?rs?\s+(change|swap|shift)\b/i,
  /\bmake\s+(it|them|this|the\s+\w+)\s+(red|blue|green|black|white|pink|purple|yellow|orange|gold|silver|brown|gr[ae]y)\b/i,
  /\bre-?siz(e|ed|es|ing)\b/i,
  /\b(change|changing|alter|adjust|different)\s+(the\s+|its\s+|it'?s\s+)?(size|dimensions?|proportions?)\b/i,
  /\bmake\s+(it|them|this|the\s+\w+)\s+(look\s+)?(bigger|smaller|larger|taller|shorter|wider|thinner)\b/i,
  /\b(enlarge|shrink)\b/i,
];

const BRAND_LOGO: RegExp[] = [
  /\blogos?\b/i,
  /\bbrand(s|ed|ing)?\b/i,
  /\btrademark(s|ed)?\b/i,
  /\bwatermark(s|ed)?\b/i,
  /[\u2122\u00AE]/,
];

function isNonBlankString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export function noteAsksRecolorOrResize(note: string | null | undefined): boolean {
  if (!isNonBlankString(note)) return false;
  return RECOLOR_RESIZE.some((re) => re.test(note));
}

export function noteHasBrandOrLogo(note: string | null | undefined): boolean {
  if (!isNonBlankString(note)) return false;
  return BRAND_LOGO.some((re) => re.test(note));
}

/** Fail closed: only an exact boolean false with no lookup error is clear. */
export function doNotListRefusal(value: unknown, error?: unknown): ImageRuleRefusal | null {
  if (error) return "do_not_list_lookup_error";
  if (value === true) return "do_not_list_true";
  if (value !== false) return "do_not_list_unknown";
  return null;
}

export function checkImageJobRules(input: ImageRulesInput): ImageRulesResult {
  const refusals: ImageRuleRefusal[] = [];
  const push = (r: ImageRuleRefusal) => { if (!refusals.includes(r)) refusals.push(r); };

  const dnl = doNotListRefusal(input?.ebayDoNotList, input?.doNotListError);
  if (dnl) push(dnl);

  const after = input?.afterUrls;
  if (!Array.isArray(after) || after.length === 0) {
    push("after_urls_empty");
  } else {
    if (!after.every(isNonBlankString)) push("after_urls_invalid");
    if (after.length > IMAGE_SET_MAX_URLS) push("after_urls_over_24");
  }

  const before = Array.isArray(input?.beforeUrls) ? (input.beforeUrls as unknown[]) : null;
  const originals = input?.originalUrls;
  if (originals !== undefined && originals !== null) {
    if (!Array.isArray(originals) || !before) {
      push("before_urls_missing_original");
    } else {
      const have = new Set(before.filter(isNonBlankString).map((u) => u.trim()));
      for (const o of originals) {
        if (!isNonBlankString(o) || !have.has(o.trim())) { push("before_urls_missing_original"); break; }
      }
    }
  } else if (!before || before.length === 0 || !before.every(isNonBlankString)) {
    push("before_urls_missing_original");
  }

  if (noteAsksRecolorOrResize(input?.note)) push("note_recolor_or_resize");
  if (noteHasBrandOrLogo(input?.note)) push("note_brand_or_logo");

  return { ok: refusals.length === 0, refusals };
}
