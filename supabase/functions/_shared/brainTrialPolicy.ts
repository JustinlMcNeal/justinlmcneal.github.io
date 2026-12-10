/**
 * KK Brain trial-SKU hard-no and channel-fit policy (brain/19-new-item-sourcing phase 5).
 *
 * Pure module: zero Deno, zero URL imports, zero node: imports, no network, no DB.
 * Callers pass in a products row they already read directly (with its error state).
 *
 * Rules:
 * - Branded / IP is refused unless the paste says the channel clearly allows it.
 * - Liquids and electronics are flagged, not killed. They stay "proposed" and are never
 *   auto-shortlisted; only an explicit owner shortlist can include them.
 * - eBay fit only when the caller's direct products read succeeded, the row exists, and
 *   ebay_do_not_list === false, and nothing matches a do-not-list name or code.
 *   Null flag, missing row, lookup error, or a name/code match => site-only.
 * - This module never uses the fail-open do-not-list helpers in ebayDoNotList.ts.
 * - Shortlist helper: at most 4 SKUs and at most about $50 total, else refuse.
 */

export const TRIAL_MAX_SKUS = 4;
export const TRIAL_CAP_USD = 50;

/** Doc list (DO-NOT-LIST.md). Extra guard only; the live column wins and this list is never clearance. */
export const DO_NOT_LIST_CODES: readonly string[] = Object.freeze([
  "KK-0025",
  "KK-0033",
  "KK-0034",
  "KK-0034B",
  "KK-0054",
]);

export const DO_NOT_LIST_NAME_PATTERNS: readonly RegExp[] = Object.freeze([
  /heads\s+i\s+get\s+tails?/i,
  /trader\s+joe/i,
]);

const BRAND_IP_PATTERNS: readonly RegExp[] = Object.freeze([
  /\b(trademark|trademarked|licensed|license[ds]?|logo|replica|dupe|knock-?off|inspired\s+by|official)\b/i,
  /\b(disney|marvel|pixar|star\s+wars|pok[eé]mon|nintendo|sanrio|hello\s+kitty|barbie|nike|adidas|gucci|louis\s+vuitton|chanel|apple|stanley|yeti|lego|harry\s+potter|nfl|nba|mlb|trader\s+joe)\b/i,
]);

const IP_ALLOWED_PATTERN = /\b(channel|marketplace|ebay|amazon|site|brand)\b[^.]{0,60}\bclearly\s+allow(s|ed)?\b|\bclearly\s+allow(s|ed)?\b[^.]{0,60}\b(channel|marketplace|ebay|amazon|site)\b/i;

const LIQUID_PATTERNS: readonly RegExp[] = Object.freeze([
  /\b(liquid|liquids|oil|oils|perfume|fragrance|lotion|serum|gel|spray|ink|paint|nail\s+polish|slime|fluid|cream|shampoo|soap\s+refill|aerosol)\b/i,
]);

const ELECTRONIC_PATTERNS: readonly RegExp[] = Object.freeze([
  /\b(battery|batteries|lithium|li-?ion|rechargeable|usb|electronic|electronics|led|bluetooth|charger|power\s+bank|wireless|plug|cable|speaker|earbuds?|headphones?)\b/i,
]);

export type TrialChannel = "ebay" | "site";

export interface TrialCandidateInput {
  working_name: string;
  source?: string | null;
  demand_note?: string | null;
  /** Free text Justin pasted (listing copy, supplier page notes, policy notes). */
  paste?: string | null;
  /** Channel Justin wants. "ebay" / "marketplace" ask for eBay; anything else is site. */
  channel_wanted?: string | null;
  /** Existing KK code the candidate maps to, if any. */
  product_code?: string | null;
  estimated_cost_usd?: number | null;
  /** True only when Justin himself shortlisted this row (liquids/electronics need it). */
  owner_shortlisted?: boolean | null;
}

export interface ProductsRow {
  code?: string | null;
  name?: string | null;
  ebay_do_not_list?: boolean | null;
}

/** Result of the caller's direct products read. error set or row missing => site-only. */
export interface ProductsRead {
  error?: unknown;
  row?: ProductsRow | null;
}

export interface ChannelFit {
  channel: TrialChannel;
  ebay_eligible: boolean;
  reason: string;
}

export interface TrialPolicyResult {
  status: "proposed" | "refused";
  refused: boolean;
  refuse_reasons: string[];
  hard_no_flags: string[];
  needs_owner_shortlist: boolean;
  auto_shortlist_ok: boolean;
  channel_fit: ChannelFit;
}

function text(...parts: Array<string | null | undefined>): string {
  return parts.map((p) => (p == null ? "" : String(p))).join(" \n ");
}

function anyMatch(patterns: readonly RegExp[], s: string): boolean {
  return patterns.some((re) => re.test(s));
}

export function normCode(code: unknown): string {
  return String(code == null ? "" : code).trim().toUpperCase();
}

/** True when a code or name hits the do-not-list doc. Never used as clearance. */
export function matchesDoNotList(code: unknown, name: unknown): boolean {
  const c = normCode(code);
  if (c && DO_NOT_LIST_CODES.includes(c)) return true;
  const n = String(name == null ? "" : name);
  return Boolean(n) && anyMatch(DO_NOT_LIST_NAME_PATTERNS, n);
}

export function wantsEbay(channel: unknown): boolean {
  const c = String(channel == null ? "" : channel).trim().toLowerCase();
  return c === "ebay" || c === "marketplace" || c === "marketplaces";
}

/** Branded / IP check. Returns a flag unless the paste says the channel clearly allows it. */
export function brandIpFlag(input: TrialCandidateInput): { hit: boolean; allowed: boolean } {
  const blob = text(input.working_name, input.paste, input.demand_note);
  const hit = anyMatch(BRAND_IP_PATTERNS, blob);
  const allowed = hit && IP_ALLOWED_PATTERN.test(String(input.paste == null ? "" : input.paste));
  return { hit, allowed };
}

export function isLiquid(input: TrialCandidateInput): boolean {
  return anyMatch(LIQUID_PATTERNS, text(input.working_name, input.paste));
}

export function isElectronic(input: TrialCandidateInput): boolean {
  return anyMatch(ELECTRONIC_PATTERNS, text(input.working_name, input.paste));
}

/**
 * Channel fit. Fails closed: eBay only on a successful direct read whose row has
 * ebay_do_not_list === false and no do-not-list name/code match anywhere.
 */
export function channelFit(input: TrialCandidateInput, read?: ProductsRead | null): ChannelFit {
  const site = (reason: string): ChannelFit => ({ channel: "site", ebay_eligible: false, reason });
  if (matchesDoNotList(input.product_code, input.working_name)) return site("do-not-list name or code match");
  if (!wantsEbay(input.channel_wanted)) return site("site channel requested");
  if (!read) return site("no products read");
  if (read.error != null && read.error !== false) return site("products lookup error");
  const row = read.row;
  if (!row) return site("products row missing");
  if (matchesDoNotList(row.code, row.name)) return site("do-not-list name or code match");
  if (row.ebay_do_not_list !== false) {
    return site(row.ebay_do_not_list === true ? "ebay_do_not_list is true" : "ebay_do_not_list is null or missing");
  }
  return { channel: "ebay", ebay_eligible: true, reason: "direct read ebay_do_not_list === false" };
}

/** Full hard-no + channel-fit evaluation for one pasted candidate. Pure. */
export function evaluateTrialCandidate(input: TrialCandidateInput, read?: ProductsRead | null): TrialPolicyResult {
  const flags: string[] = [];
  const refuse: string[] = [];
  if (!String(input.working_name == null ? "" : input.working_name).trim()) refuse.push("missing working_name");

  const ip = brandIpFlag(input);
  if (ip.hit && !ip.allowed) {
    flags.push("branded_ip");
    refuse.push("branded or IP without a clear channel allowance");
  } else if (ip.hit) {
    flags.push("branded_ip_allowed");
  }
  const liquid = isLiquid(input);
  const electronic = isElectronic(input);
  if (liquid) flags.push("liquid");
  if (electronic) flags.push("electronic");

  const fit = channelFit(input, read);
  if (wantsEbay(input.channel_wanted) && !fit.ebay_eligible) flags.push("ebay_blocked_site_only");

  const refused = refuse.length > 0;
  const needsOwner = liquid || electronic;
  return {
    status: refused ? "refused" : "proposed",
    refused,
    refuse_reasons: refuse,
    hard_no_flags: flags,
    needs_owner_shortlist: needsOwner,
    auto_shortlist_ok: !refused && !needsOwner,
    channel_fit: fit,
  };
}

export interface ShortlistRow {
  input: TrialCandidateInput;
  policy: TrialPolicyResult;
}

export type ShortlistResult =
  | { ok: true; count: number; total_usd: number; rows: ShortlistRow[] }
  | { ok: false; reason: string };

function cents(n: unknown): number | null {
  if (n == null || n === "") return null;
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v) || v < 0) return null;
  return Math.round(v * 100);
}

/**
 * Shortlist helper. Refuses when: more than 4 SKUs, total over $50, any cost missing,
 * any refused row, or a flagged liquid/electronic that Justin did not shortlist himself.
 */
export function shortlistTrial(
  rows: ShortlistRow[],
  opts: { maxSkus?: number; capUsd?: number } = {},
): ShortlistResult {
  const maxSkus = Math.min(opts.maxSkus ?? TRIAL_MAX_SKUS, TRIAL_MAX_SKUS);
  const capCents = Math.round(Math.min(opts.capUsd ?? TRIAL_CAP_USD, TRIAL_CAP_USD) * 100);
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, reason: "empty shortlist" };
  if (rows.length > maxSkus) return { ok: false, reason: "over " + maxSkus + " SKUs" };
  let total = 0;
  for (const r of rows) {
    if (!r || !r.policy || r.policy.refused) return { ok: false, reason: "refused row in shortlist" };
    if (r.policy.needs_owner_shortlist && r.input.owner_shortlisted !== true) {
      return { ok: false, reason: "flagged liquid/electronic needs owner shortlist" };
    }
    if (r.policy.channel_fit.channel === "ebay" && !r.policy.channel_fit.ebay_eligible) {
      return { ok: false, reason: "ebay row without clearance" };
    }
    const c = cents(r.input.estimated_cost_usd);
    if (c == null) return { ok: false, reason: "missing estimated_cost_usd" };
    total += c;
  }
  if (total > capCents) return { ok: false, reason: "over $" + capCents / 100 + " cap" };
  return { ok: true, count: rows.length, total_usd: total / 100, rows };
}
