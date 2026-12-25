/**
 * KK Brain plan 63 (activity choices) phase 3 -- conservative hold autofill for listing create (plan 52) and
 * bundle packs (plan 53). Pure: no imports (no Deno, URL, network or node:).
 *
 * README "Holds autofill" lock:
 *   - refuse (never hold, never list): do-not-list, IP risk, frozen coins, backorder, no real photo, 0 stock
 *   - weight: product weight_g > 0, else the heaviest variant weight > 0, else the HEAVIER weight among similar live
 *     SKUs (same internal category, live, not do-not-list; at least 2 peers), else leave the hold
 *   - landed cost: the real cost when known, else the HIGHER landed cost among similar live SKUs (>= 2 peers), never cheaper
 *   - specifics: product fields + variant options first, then the most common value on our live listings in the
 *     same category (>= 2 peers agree). Brand / MPN / UPC are never guessed (no invented "Unbranded")
 *   - after any fill the price must still clear the plan 54 floor (caller recomputes; floorOk false -> hold)
 *   - every guess is returned in `guesses` so the caller logs it on the decision / Activity
 */

export const FROZEN_COIN_CODES: readonly string[] = ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"];
export const FROZEN_NAME_RE = /heads i get tail/i;
export const MIN_PEERS = 2;
export const NEVER_GUESS_ASPECTS: readonly string[] = ["brand", "mpn", "upc", "ean", "isbn", "manufacturer part number"];

const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export type Guess = { field: string; value: unknown; source: string; peers?: number };

export type RefuseReason = "do_not_list" | "ip_risk" | "frozen_coin" | "backorder" | "no_real_photo" | "no_stock";
/** Gate reasons that are a refusal (no Fix / Leave off bell), not a hold. */
export const REFUSAL_REASONS: readonly string[] = ["do_not_list", "ip_risk", "frozen_coin", "backorder", "no_real_photo", "no_stock"];
export function isRefusalReason(reason: unknown): boolean {
  return REFUSAL_REASONS.includes(str(reason));
}

export function isFrozenCoin(code: unknown, name?: unknown): boolean {
  return FROZEN_COIN_CODES.includes(str(code).toUpperCase()) || FROZEN_NAME_RE.test(str(name));
}

/** First refusal in lock order, else null. doNotList fails closed (only exactly false is clear). */
export function refusalFor(i: {
  code?: unknown; name?: unknown; doNotList?: boolean | null; ipRisk?: boolean | null; backorder?: boolean | null;
  realPhotos?: number | null; stock?: number | null;
}): RefuseReason | null {
  if (i.doNotList !== false) return "do_not_list";
  if (isFrozenCoin(i.code, i.name)) return "frozen_coin";
  if (i.backorder === true) return "backorder";
  if (i.ipRisk === true) return "ip_risk";
  if (!(num(i.realPhotos) !== null && (num(i.realPhotos) as number) > 0)) return "no_real_photo";
  if (!(num(i.stock) !== null && (num(i.stock) as number) > 0)) return "no_stock";
  return null;
}

/** Weight in grams + whether it was a guess. Null = still missing (keep the hold). */
export function fillWeight(i: { productWeightG?: unknown; variantWeightsG?: readonly unknown[] | null; peerWeightsG?: readonly unknown[] | null }): { value: number; guess: Guess | null } | null {
  const pw = num(i.productWeightG);
  if (pw !== null && pw > 0) return { value: pw, guess: null };
  const vw = (i.variantWeightsG || []).map(num).filter((n): n is number => n !== null && n > 0);
  if (vw.length) { const v = Math.max(...vw); return { value: v, guess: { field: "weight_g", value: v, source: "variant_weight_heaviest" } }; }
  const peers = (i.peerWeightsG || []).map(num).filter((n): n is number => n !== null && n > 0);
  if (peers.length < MIN_PEERS) return null;
  const v = Math.max(...peers);
  return { value: v, guess: { field: "weight_g", value: v, source: "peer_weight_heaviest", peers: peers.length } };
}

/** Landed cost USD + guess. Real cost wins; else the HIGHER peer cost (never cheaper). Null = still missing. */
export function fillLandedCost(i: { knownUsd?: unknown; peerCostsUsd?: readonly unknown[] | null }): { value: number; guess: Guess | null } | null {
  const k = num(i.knownUsd);
  if (k !== null && k >= 0) return { value: k, guess: null };
  const peers = (i.peerCostsUsd || []).map(num).filter((n): n is number => n !== null && n > 0);
  if (peers.length < MIN_PEERS) return null;
  const v = Math.max(...peers);
  return { value: v, guess: { field: "landed_cost_usd", value: v, source: "peer_cost_highest", peers: peers.length } };
}

/** Most common value per aspect among peers (needs >= MIN_PEERS agreeing). */
export function peerAspectMode(peerAspects: readonly Record<string, unknown>[] | null | undefined): Record<string, { value: string; count: number }> {
  const counts = new Map<string, Map<string, number>>();
  for (const a of peerAspects || []) {
    if (!a || typeof a !== "object") continue;
    for (const [name, raw] of Object.entries(a)) {
      const vals = Array.isArray(raw) ? raw : [raw];
      const v = str(vals[0]);
      if (!v) continue;
      const m = counts.get(name) || new Map<string, number>();
      m.set(v, (m.get(v) || 0) + 1);
      counts.set(name, m);
    }
  }
  const out: Record<string, { value: string; count: number }> = {};
  for (const [name, m] of counts) {
    let best: [string, number] | null = null;
    for (const e of m) if (!best || e[1] > best[1] || (e[1] === best[1] && e[0] < best[0])) best = e;
    if (best && best[1] >= MIN_PEERS) out[name] = { value: best[0], count: best[1] };
  }
  return out;
}

/** Fill missing required aspects: product/variant facts first, then the peer mode. Never Brand/MPN/UPC. */
export function fillSpecifics(i: {
  aspects: Record<string, unknown>;
  missing: readonly string[];
  productFacts?: Record<string, unknown> | null;
  variantOptions?: Record<string, unknown> | null;
  peerAspects?: readonly Record<string, unknown>[] | null;
}): { aspects: Record<string, unknown>; guesses: Guess[]; stillMissing: string[] } {
  const aspects: Record<string, unknown> = { ...i.aspects };
  const guesses: Guess[] = [];
  const stillMissing: string[] = [];
  const mode = peerAspectMode(i.peerAspects);
  const lookup = (src: Record<string, unknown> | null | undefined, name: string): string => {
    if (!src) return "";
    const want = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const [k, v] of Object.entries(src)) if (k.toLowerCase().replace(/[^a-z0-9]/g, "") === want && str(v)) return str(v);
    return "";
  };
  for (const name of i.missing) {
    if (NEVER_GUESS_ASPECTS.includes(name.toLowerCase())) { stillMissing.push(name); continue; }
    const fact = lookup(i.productFacts, name) || lookup(i.variantOptions, name);
    if (fact) { aspects[name] = [fact]; guesses.push({ field: "aspect:" + name, value: fact, source: "product_fact" }); continue; }
    const m = mode[name];
    if (m) { aspects[name] = [m.value]; guesses.push({ field: "aspect:" + name, value: m.value, source: "peer_most_common", peers: m.count }); continue; }
    stillMissing.push(name);
  }
  return { aspects, guesses, stillMissing };
}

export type AutofillPlan =
  | { action: "refuse"; reason: RefuseReason }
  | { action: "skip"; reason: "listing_active" }
  | { action: "hold"; reason: "missing_weight" | "missing_landed_cost" | "missing_specifics" | "floor_refused"; detail: string; guesses: Guess[] }
  | { action: "fill"; weightG: number; landedUsd: number; aspects: Record<string, unknown>; guesses: Guess[] };

/**
 * One-shot plan. floorOkAfterFill(landedUsd, weightG) lets the caller recompute the plan 54 floor with the filled
 * values (a cheaper or lighter guess is never used to pass the floor: guesses are always the conservative side).
 */
export function planHoldAutofill(i: {
  code?: unknown; name?: unknown; ebayStatus?: unknown;
  doNotList?: boolean | null; ipRisk?: boolean | null; backorder?: boolean | null; realPhotos?: number | null; stock?: number | null;
  productWeightG?: unknown; variantWeightsG?: readonly unknown[] | null; peerWeightsG?: readonly unknown[] | null;
  knownLandedUsd?: unknown; peerCostsUsd?: readonly unknown[] | null;
  aspects?: Record<string, unknown> | null; missingAspects?: readonly string[] | null;
  productFacts?: Record<string, unknown> | null; variantOptions?: Record<string, unknown> | null; peerAspects?: readonly Record<string, unknown>[] | null;
  floorOkAfterFill?: ((landedUsd: number, weightG: number) => boolean) | null;
}): AutofillPlan {
  if (str(i.ebayStatus).toLowerCase() === "active") return { action: "skip", reason: "listing_active" };
  const refuse = refusalFor({ code: i.code, name: i.name, doNotList: i.doNotList, ipRisk: i.ipRisk, backorder: i.backorder, realPhotos: i.realPhotos, stock: i.stock });
  if (refuse) return { action: "refuse", reason: refuse };
  const guesses: Guess[] = [];
  const w = fillWeight({ productWeightG: i.productWeightG, variantWeightsG: i.variantWeightsG, peerWeightsG: i.peerWeightsG });
  if (!w) return { action: "hold", reason: "missing_weight", detail: "no product, variant or 2+ peer weight", guesses };
  if (w.guess) guesses.push(w.guess);
  const c = fillLandedCost({ knownUsd: i.knownLandedUsd, peerCostsUsd: i.peerCostsUsd });
  if (!c) return { action: "hold", reason: "missing_landed_cost", detail: "no cost record and fewer than 2 peers", guesses };
  if (c.guess) guesses.push(c.guess);
  const s = fillSpecifics({ aspects: i.aspects || {}, missing: i.missingAspects || [], productFacts: i.productFacts, variantOptions: i.variantOptions, peerAspects: i.peerAspects });
  guesses.push(...s.guesses);
  if (s.stillMissing.length) return { action: "hold", reason: "missing_specifics", detail: s.stillMissing.join(","), guesses };
  if (typeof i.floorOkAfterFill === "function" && i.floorOkAfterFill(c.value, w.value) !== true) {
    return { action: "hold", reason: "floor_refused", detail: c.guess ? "price_floor_after_cost_guess" : "price_floor", guesses };
  }
  return { action: "fill", weightG: w.value, landedUsd: c.value, aspects: s.aspects, guesses };
}

/** One-line Activity log text for the guesses (empty when nothing was guessed). */
export function guessSummary(guesses: readonly Guess[]): string {
  return guesses.map((g) => g.field + "=" + String(g.value) + " (" + g.source + (g.peers ? ", " + g.peers + " peers" : "") + ")").join("; ");
}
