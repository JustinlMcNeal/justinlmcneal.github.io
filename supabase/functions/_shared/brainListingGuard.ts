/**
 * KK Brain listing acts -- listing guard (brain/14-listing-acts phase 4).
 *
 * Pure module: no Deno, no URL imports, no node: imports, no eBay client, no network.
 * The only I/O is loadListingGuardRow, which reads products through an injected
 * Supabase-style client. Every check FAILS CLOSED:
 *   - proceed only when products.ebay_do_not_list === false (null, missing, or a
 *     lookup error refuses);
 *   - never treat loadEbayDoNotListProductIds() empty-on-error as clearance
 *     (this module does not use that helper at all);
 *   - refuse deny-list wording from docs/plans/brain/01-foundation/DO-NOT-LIST.md;
 *   - exactly one lever: ebay_title | ebay_description | ebay_aspects;
 *   - refuse end/delete listing actions and update_item_group.
 */

export const LISTING_LEVERS = ["ebay_title", "ebay_description", "ebay_aspects"] as const;
export type ListingLever = (typeof LISTING_LEVERS)[number];

/** eBay actions this plan may ever request (listing manage function). */
export const ALLOWED_EBAY_ACTIONS = ["get_item", "update_item"] as const;

/** Actions that end, delete, or wipe a listing/group. Always refused. */
export const FORBIDDEN_EBAY_ACTIONS = [
  "withdraw",
  "withdraw_group",
  "delete_item",
  "delete_offer",
  "delete_item_group",
  "update_item_group",
] as const;

/** Product codes on the eBay do-not-list (DO-NOT-LIST.md, DB 2026-12-05). Belt and braces only; the DB flag is the source of truth. */
export const DENY_LIST_CODES = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0033"] as const;

/** Normalized deny-list phrases from DO-NOT-LIST.md (adult coin wording, Trader Joe's). */
export const DENY_PHRASES = [
  "heads i get tail",
  "trader joe",
  "traderjoe",
] as const;

export type GuardResult = { ok: true } | { ok: false; reason: string };

export type GuardProductRow = {
  id?: string | null;
  code?: string | null;
  ebay_do_not_list?: boolean | null;
  ebay_item_group_key?: string | null;
};

export type GuardLookup = {
  row: GuardProductRow | null | undefined;
  error?: unknown;
};

const ok = (): GuardResult => ({ ok: true });
const refuse = (reason: string): GuardResult => ({ ok: false, reason });

/** Lowercase, fold curly quotes/accents-ish punctuation, collapse non-alphanumerics to single spaces. */
export function normalizeForDenyList(text: unknown): string {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B\u0060\u00B4']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Returns the first deny-list phrase found in text, or null. */
export function findDenyPhrase(text: unknown): string | null {
  const norm = normalizeForDenyList(text);
  if (!norm) return null;
  const squashed = norm.replace(/ /g, "");
  for (const phrase of DENY_PHRASES) {
    if (norm.includes(phrase)) return phrase;
    if (squashed.includes(phrase.replace(/ /g, ""))) return phrase;
  }
  return null;
}

/** Flatten a text/aspects value into one string for the deny-list scan. */
export function flattenLeverValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(flattenLeverValue).join(" ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => k + " " + flattenLeverValue(v))
      .join(" ");
  }
  return String(value);
}

export function checkDenyWording(value: unknown): GuardResult {
  const hit = findDenyPhrase(flattenLeverValue(value));
  return hit ? refuse("deny_list_wording:" + hit) : ok();
}

/** Exactly one lever, and it must be a known listing text lever. */
export function checkLever(lever: unknown): GuardResult {
  if (Array.isArray(lever)) {
    if (lever.length !== 1) return refuse("lever_must_be_exactly_one");
    return checkLever(lever[0]);
  }
  if (typeof lever !== "string" || !lever) return refuse("lever_missing");
  if (!(LISTING_LEVERS as readonly string[]).includes(lever)) return refuse("lever_not_allowed:" + lever);
  return ok();
}

/** Only get_item / update_item; end/delete/group actions always refused. */
export function checkEbayAction(action: unknown): GuardResult {
  const a = String(action ?? "").trim();
  if (!a) return refuse("ebay_action_missing");
  if ((FORBIDDEN_EBAY_ACTIONS as readonly string[]).includes(a)) return refuse("ebay_action_forbidden:" + a);
  if (!(ALLOWED_EBAY_ACTIONS as readonly string[]).includes(a)) return refuse("ebay_action_not_allowed:" + a);
  return ok();
}

/** Fail closed: proceed only when the row was read without error and ebay_do_not_list === false. */
export function checkDoNotList(lookup: GuardLookup | null | undefined): GuardResult {
  if (!lookup) return refuse("do_not_list_lookup_missing");
  if (lookup.error) return refuse("do_not_list_lookup_error");
  const row = lookup.row;
  if (!row) return refuse("product_not_found");
  const code = String(row.code ?? "").trim().toUpperCase();
  if (code && (DENY_LIST_CODES as readonly string[]).includes(code)) return refuse("do_not_list_code:" + code);
  if (row.ebay_do_not_list === true) return refuse("ebay_do_not_list");
  if (row.ebay_do_not_list !== false) return refuse("do_not_list_unknown");
  return ok();
}

/** v1 refuses variation-group listings (group title/description live on the group). */
export function checkNotGrouped(row: GuardProductRow | null | undefined): GuardResult {
  if (!row) return refuse("product_not_found");
  const key = String(row.ebay_item_group_key ?? "").trim();
  if (key) return refuse("variation_group_not_supported");
  return ok();
}

export type ListingGuardInput = {
  lookup: GuardLookup | null | undefined;
  lever: unknown;
  ebayAction?: unknown;
  value?: unknown;
};

/** Full guard: do-not-list, group, lever, action, wording. First refusal wins. */
export function guardListingAct(input: ListingGuardInput): GuardResult {
  if (!input) return refuse("guard_input_missing");
  const steps: GuardResult[] = [
    checkDoNotList(input.lookup),
    checkNotGrouped(input.lookup?.row),
    checkLever(input.lever),
    checkEbayAction(input.ebayAction ?? "update_item"),
    checkDenyWording(input.value),
  ];
  for (const s of steps) if (!s.ok) return s;
  return ok();
}

/**
 * Read the guard row straight from products (never via loadEbayDoNotListProductIds,
 * which returns an empty set on error). Any thrown error or client error becomes
 * { row: null, error } so checkDoNotList refuses.
 */
export async function loadListingGuardRow(
  // deno-lint-ignore no-explicit-any
  client: any,
  productId: string,
): Promise<GuardLookup> {
  const id = String(productId ?? "").trim();
  if (!id) return { row: null, error: "product_id_missing" };
  try {
    const { data, error } = await client
      .from("products")
      .select("id, code, ebay_do_not_list, ebay_item_group_key")
      .eq("id", id)
      .maybeSingle();
    if (error) return { row: null, error };
    return { row: data ?? null };
  } catch (e) {
    return { row: null, error: e ?? "lookup_threw" };
  }
}
