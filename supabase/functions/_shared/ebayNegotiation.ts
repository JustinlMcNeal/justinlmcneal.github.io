// KK Brain seller-initiated offers -- eBay Negotiation API client (brain/42-seller-initiated-offers phase 2).
// No Deno, no node: imports. Caller passes the OAuth access token (ebayUtils.getAccessToken).
// fetch is injectable for offline tests. Never returns buyer data: only listing ids, offer ids and status.
// GET  /sell/negotiation/v1/find_eligible_items
// POST /sell/negotiation/v1/send_offer_to_interested_buyers   (one listing per call)

import { ALLOW_COUNTER_OFFER, backoffMs, buildSendBody, isRetryableStatus, OFFER_DURATION_DAYS, OFFER_MESSAGE, RETRY_EXTRA } from "./brainSellerOfferPolicy.ts";

export const NEGOTIATION_API = "https://api.ebay.com/sell/negotiation/v1";
export const MARKETPLACE_ID = "EBAY_US";

type FetchFn = (url: string, init?: Record<string, unknown>) => Promise<{ status: number; ok: boolean; text(): Promise<string> }>;

export interface NegOptions { fetchFn?: FetchFn; sleep?: (ms: number) => Promise<void>; }

function headers(token: string): Record<string, string> {
  return { Authorization: "Bearer " + token, "X-EBAY-C-MARKETPLACE-ID": MARKETPLACE_ID, "Content-Type": "application/json", Accept: "application/json" };
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function call(url: string, init: Record<string, unknown>, opts: NegOptions): Promise<{ status: number; ok: boolean; body: any; attempts: number; error: string | null }> {
  const f: FetchFn = opts.fetchFn ?? ((u, i) => (globalThis as any).fetch(u, i));
  const sleep = opts.sleep ?? defaultSleep;
  let attempts = 0;
  let last = { status: 0, ok: false, body: null as any, error: "no_attempt" as string | null };
  for (let a = 0; a <= RETRY_EXTRA; a++) {
    if (a > 0) await sleep(backoffMs(a));
    attempts++;
    try {
      const res = await f(url, init);
      const txt = await res.text();
      let body: any = null;
      try { body = txt ? JSON.parse(txt) : null; } catch { body = null; }
      const errMsg = res.ok ? null : ((body?.errors?.[0]?.message as string) || ("http_" + res.status)).slice(0, 300);
      last = { status: res.status, ok: res.ok, body, error: errMsg };
      if (res.ok || !isRetryableStatus(res.status)) break;
    } catch (e) {
      last = { status: 0, ok: false, body: null, error: String((e as Error)?.message ?? e).slice(0, 300) };
    }
  }
  return { ...last, attempts };
}

export interface EligibleResult { ok: boolean; status: number; listingIds: string[]; error: string | null; }

/** All listing ids eBay says have interested buyers (paged, max 10 pages of 200). */
export async function findEligibleItems(token: string, opts: NegOptions = {}): Promise<EligibleResult> {
  const ids: string[] = [];
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const r = await call(NEGOTIATION_API + "/find_eligible_items?limit=200&offset=" + offset, { method: "GET", headers: headers(token) }, opts);
    if (!r.ok) {
      // eBay returns 204 / empty when nothing is eligible.
      if (r.status === 204) break;
      return { ok: false, status: r.status, listingIds: ids, error: r.error };
    }
    const items: any[] = Array.isArray(r.body?.eligibleItems) ? r.body.eligibleItems : [];
    for (const it of items) if (it?.listingId) ids.push(String(it.listingId));
    const total = Number(r.body?.total ?? 0);
    offset += items.length;
    if (!items.length || offset >= total) break;
  }
  return { ok: true, status: 200, listingIds: [...new Set(ids)], error: null };
}

export interface SendResult { ok: boolean; status: number; offerIds: string[]; attempts: number; error: string | null; allowCounterOffer: boolean; counterFallback: boolean; offerDurationDays: number | null; }

/** eBay refused the request because of allowCounterOffer (only then do we retry with counter offers off). */
export function isCounterOfferRejection(status: number, body: any, error: string | null): boolean {
  if (status < 400 || status >= 500 || status === 429) return false;
  const errs: any[] = Array.isArray(body?.errors) ? body.errors : [];
  const text = [error ?? "", ...errs.flatMap((e) => [String(e?.message ?? ""), String(e?.longMessage ?? ""), ...(Array.isArray(e?.parameters) ? e.parameters.map((x: any) => String(x?.name ?? "") + " " + String(x?.value ?? "")) : [])])].join(" ");
  return /counter/i.test(text);
}

/** Send one offer for one listing. Returns offer ids only (no buyer data). Counter offers on by default; if eBay rejects allowCounterOffer, resend once with it off. */
export async function sendOfferToInterestedBuyers(token: string, listingId: string, discountPct: number, opts: NegOptions & { message?: string; durationDays?: number; allowCounterOffer?: boolean } = {}): Promise<SendResult> {
  const durationDays = opts.durationDays ?? OFFER_DURATION_DAYS;
  let allow = opts.allowCounterOffer ?? ALLOW_COUNTER_OFFER;
  const post = (a: boolean) => {
    const body = buildSendBody(listingId, discountPct, opts.message ?? OFFER_MESSAGE, durationDays, a);
    return call(NEGOTIATION_API + "/send_offer_to_interested_buyers", { method: "POST", headers: headers(token), body: JSON.stringify(body) }, opts);
  };
  let r = await post(allow);
  let attempts = r.attempts;
  let counterFallback = false;
  if (!r.ok && allow && isCounterOfferRejection(r.status, r.body, r.error)) {
    allow = false;
    counterFallback = true;
    r = await post(false);
    attempts += r.attempts;
  }
  const offers: any[] = Array.isArray(r.body?.offers) ? r.body.offers : [];
  const offerIds = offers.map((o) => o?.offerId).filter(Boolean).map(String);
  const echoed = offers[0]?.allowCounterOffer;
  const dur = Number(offers[0]?.offerDuration?.value);
  return { ok: r.ok, status: r.status, offerIds, attempts, error: r.error, allowCounterOffer: typeof echoed === "boolean" ? echoed : allow, counterFallback, offerDurationDays: Number.isFinite(dur) && dur > 0 ? dur : null };
}
