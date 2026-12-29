/**
 * KK Brain plan 54 -- price, ads and Best Offer optimizer, nightly pick + run rules
 * (brain/54-price-ads-offer-optimizer phase 5).
 *
 * Pure module used by brain-ebay-pulse mode "price_offer_optimize". No Deno, no node: imports, no URL imports,
 * no network, no eBay calls. Only the sibling pure core is imported. brain-safe-act price_auto_apply re-checks
 * every guard (live offer read, protected coin promos, floor, flags, caps, away mode) before any write.
 *   - shouldRunAtHour: 6 AM ET guard for the "15 10,11 * * *" cron (dry_run and force skip it).
 *   - nightlyGate: kill switch, away mode, per-lever flags and per-lever daily caps -> open levers tonight.
 *   - buildPriceNightlyCandidates: DB-side pre-filter + rank per channel (eBay and site).
 *   - leverForCall: null (let price_auto_apply choose) or one explicit open lever.
 *   - classifyApplyResult: one price_auto_apply response -> written / refused / closes a lever / stop / failure.
 *   - nightlyHealthReason: one health note per run (run failure or read-back failure).
 */

import {
  checkFloor,
  eligibility,
  healthDedupeKey,
  LEVER_CHANNEL,
  LEVER_FLAG,
  leverInChurn,
  LEVERS,
  rankCandidates,
  type Candidate,
  type Channel,
  type Lever,
} from "./priceOfferOptimizeCore.ts";
import { liveOptimizerCap, moneyLeverDailyCap, moneyNightlyCap } from "./optimizerDailyCap.ts";

export const PULSE_MODE = "price_offer_optimize";
export const CRON_JOB_NAME = "brain-price-offer-optimize-daily";
export const CRON_SCHEDULE = "15 10,11 * * *";
export const NIGHTLY_RUN_HOUR_ET = 6;
/** price_auto_apply write calls per run (writes stay at NIGHTLY_WRITE_CAP; refusals use the rest). */
export const NIGHTLY_MAX_CALLS = 24;
export const NIGHTLY_CANDIDATE_POOL = 36;
export const NIGHTLY_CALL_TIMEOUT_MS = 60_000;
/** Cron timeout is 300000 ms; leave headroom for settle, judge_site and the reply. */
export const NIGHTLY_RUN_BUDGET_MS = 270_000;
export const NIGHTLY_MIN_CALL_MS = 20_000;
/** eBay lever order (same as the core chooseLever): ads lower, price, Best Offer, ads raise. */
export const EBAY_LEVER_ORDER: readonly Lever[] = ["ebay_ads", "ebay_price", "ebay_best_offer"];

/** Seatbelt refusals: nothing else tonight would pass either, so the forward loop stops. */
export const STOP_CODES = ["settings_unavailable", "kill_switch_off", "nightly_cap_reached", "trials_unavailable", "champions_unavailable"] as const;
/** Refusals that close only the lever that was tried (other levers may still run). */
export const LEVER_CLOSE_CODES = [
  "daily_cap_reached",
  "daily_cap_unconfigured",
  "act_type_disabled",
  "away_mode_price_refused",
  "away_mode_ads_refused",
  "away_mode_unreadable",
] as const;

/** Trial statuses that mean a forward value went live (same list as priceOfferOptimize.ts). */
const WRITTEN_STATUSES = ["written", "readback_failed", "live", "kept", "reverted", "lost", "inconclusive", "restored"];

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function isLever(v: unknown): v is Lever {
  return typeof v === "string" && (LEVERS as readonly string[]).includes(v);
}

// ---------- Time ----------

export function easternDate(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}
export function easternHour(nowMs: number): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(nowMs)));
}
/** The cron fires at 10:15 and 11:15 UTC; only the one that is 6 AM ET runs. dry_run and force skip the guard. */
export function shouldRunAtHour(nowMs: number, opts: { dryRun?: boolean; force?: boolean } = {}): boolean {
  if (opts.dryRun || opts.force) return true;
  return easternHour(nowMs) === NIGHTLY_RUN_HOUR_ET;
}
export function nightlyHealthKey(nowMs: number): string {
  return healthDedupeKey(easternDate(nowMs));
}

// ---------- Gate ----------

export interface GateSettings {
  settingsReadable?: boolean;
  acts_enabled?: boolean | null;
  /** true only when away mode was read and is off. */
  awayKnownOff?: boolean;
  act_type_enabled?: Record<string, unknown> | null;
  daily_caps?: Record<string, unknown> | null;
}
export interface NightlyTrial {
  product_id: string;
  sku?: string | null;
  channel?: string | null;
  lever?: string | null;
  kind?: string | null;
  status?: string | null;
  is_test?: boolean | null;
  written_at?: string | null;
}
export interface NightlyGate {
  ok: boolean;
  code: string | null;
  away: boolean;
  writesTonight: number;
  nightlyCap: number;
  budget: number;
  perLeverToday: Partial<Record<Lever, number>>;
  leverCaps: Partial<Record<Lever, number>>;
  open: Lever[];
  closed: Partial<Record<Lever, string>>;
}

/** Start of the Eastern day containing nowMs, as epoch ms (DST safe: probes the offset at that day). */
export function easternDayStartMs(nowMs: number): number {
  const day = easternDate(nowMs);
  for (const off of [4, 5]) {
    const t = Date.parse(day + "T" + String(off).padStart(2, "0") + ":00:00Z");
    if (easternDate(t) === day && easternHour(t) === 0) return t;
  }
  return Date.parse(day + "T05:00:00Z");
}

function writtenToday(t: NightlyTrial, dayStartMs: number): boolean {
  if (t.is_test === true || str(t.kind) !== "forward" || !WRITTEN_STATUSES.includes(str(t.status))) return false;
  const w = t.written_at ? Date.parse(t.written_at) : NaN;
  return Number.isFinite(w) && w >= dayStartMs;
}

/**
 * Levers open tonight. Kill switch off or unreadable settings close everything (restores still run inside
 * price_auto_apply settle). Away mode (or unknown) closes price, ads and site price; Best Offer stays open.
 * Missing flag = off. Lever cap = daily_caps.<flag> when valid, else the plan default; nightly cap 3.
 */
export function nightlyGate(s: GateSettings | null, trials: readonly NightlyTrial[], nowMs: number, activeListings: unknown = 0): NightlyGate {
  const dayStart = easternDayStartMs(nowMs);
  const today = trials.filter((t) => writtenToday(t, dayStart));
  const perLeverToday: Partial<Record<Lever, number>> = {};
  for (const t of today) if (isLever(t.lever)) perLeverToday[t.lever] = (perLeverToday[t.lever] ?? 0) + 1;
  const nightlyCap = liveOptimizerCap(s?.daily_caps?.["price_offer_optimize_nightly"], moneyNightlyCap(activeListings));
  const writesTonight = today.length;
  const away = !(s?.awayKnownOff === true);
  const leverCaps: Partial<Record<Lever, number>> = {};
  const closed: Partial<Record<Lever, string>> = {};
  const open: Lever[] = [];
  const base = { away, writesTonight, nightlyCap, perLeverToday, leverCaps };
  if (!s || s.settingsReadable !== true) {
    for (const l of LEVERS) closed[l] = "settings_unavailable";
    return { ok: false, code: "settings_unavailable", ...base, budget: 0, open, closed };
  }
  if (s.acts_enabled !== true) {
    for (const l of LEVERS) closed[l] = "kill_switch_off";
    return { ok: false, code: "kill_switch_off", ...base, budget: 0, open, closed };
  }
  for (const l of LEVERS) {
    const flag = LEVER_FLAG[l];
    const cap = liveOptimizerCap(s.daily_caps?.[flag], moneyLeverDailyCap(activeListings));
    leverCaps[l] = cap;
    if (s.act_type_enabled?.[flag] !== true) closed[l] = "flag_off";
    else if (away && l !== "ebay_best_offer") closed[l] = "away_mode";
    else if ((perLeverToday[l] ?? 0) >= cap) closed[l] = "daily_cap_reached";
    else open.push(l);
  }
  const budget = Math.max(0, nightlyCap - writesTonight);
  if (budget === 0) return { ok: false, code: "nightly_cap_reached", ...base, budget, open: [], closed };
  if (!open.length) return { ok: false, code: "no_lever_open", ...base, budget, open, closed };
  return { ok: true, code: null, ...base, budget, open, closed };
}

// ---------- Candidates ----------

export interface NightlyProduct {
  id: string;
  code?: string | null;
  ebay_sku?: string | null;
  ebay_status?: string | null;
  ebay_listing_id?: string | null;
  ebay_offer_id?: string | null;
  ebay_price_cents?: number | null;
  ebay_ad_rate_pct?: number | null;
  ebay_do_not_list?: boolean | null;
  site_only_backorder?: boolean | null;
  price?: number | string | null;
  is_active?: boolean | null;
  unit_cost?: number | string | null;
  weight_g?: number | string | null;
  landedUsd?: number | null;
  labelUsd?: number | null;
  standardEnvelope?: boolean | null;
  envelopePaidUsd?: number | null;
}
export interface NightlyChampion {
  product_id: string;
  lever?: string | null;
  next_challenge_at?: string | null;
}
export interface NightlyInput {
  products: readonly NightlyProduct[];
  /** eBay sellable qty per product id. */
  sellable: ReadonlyMap<string, number>;
  /** Site stock per product id (active variants). */
  siteStock: ReadonlyMap<string, number>;
  /** SKUs (code or ebay_sku) with an open real experiment (any lever, incl. plan 49 title). */
  openExperimentSkus: ReadonlySet<string>;
  /** Latest plan 49 forward text write per product id (ISO). */
  lastTextChangeAt: ReadonlyMap<string, string | null>;
  trials: readonly NightlyTrial[];
  champions: readonly NightlyChampion[];
  /** eBay score per SKU; missing = unknown (ranks last). */
  scores: ReadonlyMap<string, number | null>;
  /** Trailing 90-day settled profit per unit (USD) per channel key "ebay:<sku>" / "site:<code>"; missing = unknown. */
  profitPerUnit: ReadonlyMap<string, number | null>;
}
export interface NightlyPick {
  product_id: string;
  sku: string;
  channel: Channel;
  /** null = price_auto_apply chooses with the core order; else one explicit open lever. */
  lever: Lever | null;
  role: "initial" | "challenger";
  score: number | null;
  profit_per_unit_90d: number | null;
}

export function channelLevers(channel: Channel): Lever[] {
  return channel === "site" ? ["site_price"] : [...EBAY_LEVER_ORDER];
}

/**
 * Lever for one call: the open, non-churned levers of the channel. All of the channel's non-churned levers open
 * => null (price_auto_apply runs the core order with live data). Some closed => the first open one in order.
 * None => skip.
 */
export function leverForCall(c: Pick<Candidate, "channel" | "lastLeverChangeAt"> & { sku?: string }, open: readonly Lever[], nowMs: number): { lever: Lever | null; skip: string | null } {
  const free = channelLevers(c.channel).filter((l) => !leverInChurn(c as Candidate, l, nowMs));
  if (!free.length) return { lever: null, skip: "lever_churn" };
  const usable = free.filter((l) => open.includes(l));
  if (!usable.length) return { lever: null, skip: "no_lever_open" };
  if (usable.length === free.length && c.channel === "ebay") return { lever: null, skip: null };
  return { lever: usable[0], skip: null };
}

function lastChangeByLever(trials: readonly NightlyTrial[], productId: string): Partial<Record<Lever, string | null>> {
  const out: Partial<Record<Lever, string | null>> = {};
  for (const t of trials) {
    if (t.product_id !== productId || t.is_test === true || str(t.kind) !== "forward" || !WRITTEN_STATUSES.includes(str(t.status))) continue;
    if (!isLever(t.lever) || !t.written_at) continue;
    const prev = out[t.lever];
    if (!prev || t.written_at > prev) out[t.lever] = t.written_at;
  }
  return out;
}

/**
 * Pre-filter and rank per channel with the core rules. eBay: do-not-list fails closed (only false passes),
 * site-only backorder (or unreadable) skipped, active listing or offer id, sellable stock, no open real
 * experiment, no text change in 7 days, a free lever (14-day churn), resting champions dropped. Site: active,
 * price above 0, stock above 0, not backorder, same experiment and churn rules. A channel is considered only
 * when one of its levers is open. Protected coin promos are re-checked live by price_auto_apply.
 */
export function buildPriceNightlyCandidates(
  input: NightlyInput,
  open: readonly Lever[],
  nowMs: number,
  limit: number = NIGHTLY_CANDIDATE_POOL,
): { picks: NightlyPick[]; skipped: Record<string, number>; considered: number } {
  const skipped: Record<string, number> = {};
  const skip = (r: string) => {
    skipped[r] = (skipped[r] ?? 0) + 1;
  };
  const channels: Channel[] = (["ebay", "site"] as Channel[]).filter((ch) => open.some((l) => LEVER_CHANNEL[l] === ch));
  const eligible: Array<Candidate & { _pick: NightlyPick }> = [];
  let considered = 0;
  for (const ch of channels) {
    for (const p of input.products) {
      const id = str(p.id);
      const code = str(p.code);
      const ebaySku = str(p.ebay_sku);
      if (!id) continue;
      if (ch === "ebay" && (!(ebaySku || code) || str(p.ebay_status) !== "active")) continue;
      if (ch === "site" && (!code || p.is_active !== true)) continue;
      considered++;
      const sku = ch === "ebay" ? (code || ebaySku) : code;
      if (p.site_only_backorder !== false) {
        skip(p.site_only_backorder === true ? "backorder" : "backorder_unknown");
        continue;
      }
      const priceCents = ch === "ebay"
        ? num(p.ebay_price_cents)
        : (() => { const n = num(p.price); return n === null ? null : Math.round(n * 100); })();
      const champs = input.champions.filter((c) => c.product_id === id && isLever(c.lever) && LEVER_CHANNEL[c.lever as Lever] === ch);
      const lastLeverChangeAt = lastChangeByLever(input.trials, id);
      const cand: Candidate = {
        sku,
        channel: ch,
        active: true,
        priceCents,
        qty: ch === "ebay" ? (input.sellable.get(id) ?? 0) : (input.siteStock.get(id) ?? 0),
        doNotList: ch === "ebay" ? (p.ebay_do_not_list ?? null) : false,
        backorder: false,
        siteOnly: false,
        listingId: str(p.ebay_listing_id) || null,
        offerId: str(p.ebay_offer_id) || null,
        openExperiment: input.openExperimentSkus.has(code) || (!!ebaySku && input.openExperimentSkus.has(ebaySku)),
        lastTextChangeAt: input.lastTextChangeAt.get(id) ?? null,
        lastLeverChangeAt,
        campaignIds: [],
        promotionIds: [],
        adPct: num(p.ebay_ad_rate_pct),
        underFloor: false,
        score: ch === "ebay" ? (input.scores.get(sku) ?? (ebaySku ? input.scores.get(ebaySku) ?? null : null)) : null,
        profitPerUnit90: input.profitPerUnit.get(ch + ":" + sku) ?? null,
      };
      const e = eligibility(cand, true, nowMs);
      if (!e.eligible) {
        skip(e.reasons[0]);
        continue;
      }
      const fl = checkFloor(priceCents ?? 0, {
        channel: ch,
        landedUsd: p.landedUsd ?? null,
        labelUsd: p.labelUsd ?? null,
        standardEnvelope: p.standardEnvelope ?? null,
        envelopePaidUsd: p.envelopePaidUsd ?? null,
        weightG: num(p.weight_g),
        adPct: ch === "ebay" ? (num(p.ebay_ad_rate_pct) ?? 0) : 0,
      });
      if (fl.floorCents == null) {
        skip("floor_unreachable");
        continue;
      }
      cand.underFloor = fl.ok === false;
      const lv = leverForCall(cand, open, nowMs);
      if (lv.skip) {
        skip(lv.skip);
        continue;
      }
      // Champion: every free open lever of the channel already has a champion (rest until the earliest challenge).
      const free = channelLevers(ch).filter((l) => open.includes(l) && !leverInChurn(cand, l, nowMs));
      const champOn = free.length > 0 && free.every((l) => champs.some((c) => c.lever === l));
      const nextChallengeAt = champOn
        ? champs.filter((c) => free.includes(c.lever as Lever)).map((c) => str(c.next_challenge_at)).filter(Boolean).sort()[0] ?? null
        : null;
      const ranked: Candidate & { _pick: NightlyPick } = {
        ...cand,
        champion: champOn,
        nextChallengeAt,
        _pick: { product_id: id, sku, channel: ch, lever: lv.lever, role: champOn ? "challenger" : "initial", score: num(cand.score), profit_per_unit_90d: num(cand.profitPerUnit90) },
      };
      if (champOn && !(nextChallengeAt && Date.parse(nextChallengeAt) <= nowMs)) {
        skip("champion_resting");
        continue;
      }
      eligible.push(ranked);
    }
  }
  const ranked = rankCandidates(eligible, nowMs).slice(0, Math.max(0, limit));
  return { picks: ranked.map((r) => r._pick), skipped, considered };
}

// ---------- Results ----------

export type ApplyKind = "written" | "readback_failed" | "preview" | "idempotent" | "refused" | "lever_closed" | "stop" | "auth_failed" | "failed";

/** Classify one brain-safe-act price_auto_apply write response (http null = network error or timeout). */
export function classifyApplyResult(http: number | null, body: Record<string, unknown> | null): { kind: ApplyKind; code: string | null; lever: Lever | null } {
  const code = body ? (str(body.error) || null) : null;
  const lever = body && isLever(body.lever) ? body.lever : null;
  if (http === 401 || http === 403) return { kind: "auth_failed", code: code ?? "http_" + http, lever };
  if (http === null || !body) return { kind: "failed", code: code ?? "no_response", lever };
  if (http >= 500) return { kind: "failed", code: code ?? "http_" + http, lever };
  if (body.ok === true && body.written === true) return { kind: body.read_back === false ? "readback_failed" : "written", code: null, lever };
  if (body.ok === true && body.idempotent === true) return { kind: "idempotent", code: null, lever };
  if (body.ok === true && body.dry_run === true) return { kind: "preview", code: null, lever };
  if (code && (STOP_CODES as readonly string[]).includes(code)) return { kind: "stop", code, lever };
  if (code && (LEVER_CLOSE_CODES as readonly string[]).includes(code)) return { kind: "lever_closed", code, lever };
  if (http >= 400) return { kind: "failed", code: code ?? "http_" + http, lever };
  return { kind: "refused", code, lever };
}

/** True when a settle / judge_site response is healthy (HTTP 200 and ok not false). */
export function settleOk(http: number | null, body: Record<string, unknown> | null): boolean {
  return http === 200 && !!body && body.ok !== false;
}

/** One health note per run: run failure or a read-back failure after a write. Null = none. */
export function nightlyHealthReason(s: { runFailures: readonly string[]; readbackFailedSkus: readonly string[] }): string | null {
  if (s.runFailures.length) return "nightly run failed: " + s.runFailures.slice(0, 5).join(", ");
  if (s.readbackFailedSkus.length) return "read-back after write did not match";
  return null;
}

/** Remaining nightly write budget after this run's writes. */
export function writesLeft(gate: Pick<NightlyGate, "budget">, writtenThisRun: number): number {
  return Math.max(0, Math.floor(gate.budget) - writtenThisRun);
}
