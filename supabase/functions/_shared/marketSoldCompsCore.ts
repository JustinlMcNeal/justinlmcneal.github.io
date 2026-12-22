// Plan brain/71-ebay-market-comps phase 4: sold-comps adapter core.
// Pure module: no I/O of its own, no node:* imports, no global fetch. fetch, sleep, and keys are injected.
// Provider request shapes follow the plan README phase 1 findings (c) CompSniper and (d) Soldgraph.
// Phase 7 (gated) re-checks param names against live docs before the first real call.

export type ProviderId = "compsniper" | "soldgraph";
export const PROVIDER_ORDER: ProviderId[] = ["compsniper", "soldgraph"];

export const DEFAULT_SOLD_CFG = {
  sold_monthly_cap: 80,      // per provider, below the 100 free requests
  cache_days: 30,            // terms allow 30-day summary caching (phase 1 c/d)
  poll_max_tries: 5,         // Soldgraph 202 / poll_url, polling is free
  max_retry_after_ms: 10000, // one bounded retry for rate_limited only
};
export type SoldCfg = typeof DEFAULT_SOLD_CFG;

export type SoldSummary = {
  provider: ProviderId;
  window_days: number;
  sold_count: number;
  median_cents: number | null;
  p25_cents: number | null;
  p75_cents: number | null;
  best_offer_share: number | null;
};

export type SoldErrorCode =
  | "quota_exceeded" | "rate_limited" | "auth" | "malformed" | "timeout" | "provider_failed" | "http_error" | "network";

export type SoldResult =
  | { ok: true; summary: SoldSummary; http_status: number }
  | { ok: false; error: SoldErrorCode; http_status: number | null; retry_after_ms: number | null };

export type FetchResponseLike = { status: number; headers?: { get(name: string): string | null }; json(): Promise<unknown> };
export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string> }) => Promise<FetchResponseLike>;
export type SleepLike = (ms: number) => Promise<void>;

export type FetchOpts = { fetch: FetchLike; apiKey: string; sleep?: SleepLike; pollMaxTries?: number };

export interface SoldProvider {
  id: ProviderId;
  window_days: number;
  fetchSoldComps(query: string, opts: FetchOpts): Promise<SoldResult>;
}

// ---------- helpers ----------

const num = (v: unknown): number | null => {
  // CompSniper sends prices as strings ("1245.00"); also accept "$1,245.00".
  const n = typeof v === "string" ? (/[0-9]/.test(v) ? Number(v.replace(/[^0-9.\-]/g, "")) : NaN) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const cents = (v: unknown): number | null => {
  if (v && typeof v === "object" && "value" in (v as Record<string, unknown>)) v = (v as Record<string, unknown>).value;
  const n = num(v);
  return n === null || n < 0 ? null : Math.round(n * 100);
};

export function percentileCents(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo));
}

function retryAfterMs(res: FetchResponseLike | null, body: unknown): number | null {
  const h = res?.headers?.get("retry-after") ?? null;
  const fromBody = body && typeof body === "object" ? num((body as Record<string, unknown>).retry_after) : null;
  const s = h !== null ? num(h) : fromBody;
  return s === null ? null : Math.max(0, Math.round(s * 1000));
}

/** Map an HTTP status + body to a SoldErrorCode (null = not an error). */
export function mapHttpError(status: number, body: unknown): SoldErrorCode | null {
  if (status >= 200 && status < 300) return null;
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const errObj = (b.error && typeof b.error === "object" ? b.error : {}) as Record<string, unknown>;
  const code = String(b.code ?? errObj.code ?? (typeof b.error === "string" ? b.error : "") ?? "").toLowerCase();
  if (code === "quota_exceeded" || status === 402) return "quota_exceeded";
  if (status === 429) return code === "quota_exceeded" ? "quota_exceeded" : "rate_limited";
  if (status === 401 || status === 403) return "auth";
  return "http_error";
}

/** What the lookup loop does with an error. */
export function errorAction(e: SoldErrorCode): "close_provider" | "retry_once" | "skip" {
  if (e === "quota_exceeded") return "close_provider";
  if (e === "rate_limited") return "retry_once";
  return "skip";
}

async function safeJson(res: FetchResponseLike): Promise<{ ok: boolean; body: unknown }> {
  try { return { ok: true, body: await res.json() }; } catch { return { ok: false, body: null }; }
}

/** Summary from either a provider summary object or a raw item list (price + shipping = landed). */
export function summarizeSold(provider: ProviderId, window_days: number, body: unknown): SoldSummary | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const s = (b.summary && typeof b.summary === "object" ? b.summary : null) as Record<string, unknown> | null;
  const items = Array.isArray(b.items) ? b.items : Array.isArray(b.results) ? b.results : null;
  const countRaw = num(b.totalItems ?? b.total ?? b.sold_count ?? b.count ?? s?.count ?? s?.totalItems);
  const boShare = num(s?.best_offer_share ?? s?.bestOfferShare ?? b.best_offer_share);
  if (s && (num(s.median) !== null || countRaw === 0)) {
    return {
      provider, window_days,
      sold_count: countRaw ?? (items ? items.length : 0),
      median_cents: cents(s.median), p25_cents: cents(s.p25), p75_cents: cents(s.p75),
      best_offer_share: boShare,
    };
  }
  if (items) {
    const landed: number[] = [];
    for (const it of items) {
      if (!it || typeof it !== "object") continue;
      const r = it as Record<string, unknown>;
      const p = cents(r.price ?? r.sold_price ?? r.soldPrice);
      if (p === null) continue;
      landed.push(p + (cents(r.shippingPrice ?? r.shipping ?? r.shipping_cost ?? r.shippingCost) ?? 0));
    }
    if (items.length > 0 && landed.length === 0) return null;
    landed.sort((x, y) => x - y);
    return {
      provider, window_days, sold_count: countRaw ?? landed.length,
      median_cents: percentileCents(landed, 0.5), p25_cents: percentileCents(landed, 0.25), p75_cents: percentileCents(landed, 0.75),
      best_offer_share: boShare,
    };
  }
  if (countRaw === 0) return { provider, window_days, sold_count: 0, median_cents: null, p25_cents: null, p75_cents: null, best_offer_share: null };
  return null;
}

// ---------- adapters ----------

export const COMPSNIPER_BASE = "https://api.compsniper.com";
export const SOLDGRAPH_BASE = "https://api.soldgraph.com";

/** CompSniper: GET /v1/scrape?sold=true, count=240 is 1 request, Bearer key, ~90-day sold window. */
export const compSniperProvider: SoldProvider = {
  id: "compsniper",
  window_days: 90,
  async fetchSoldComps(query, opts) {
    const url = COMPSNIPER_BASE + "/v1/scrape?keyword=" + encodeURIComponent(query) + "&sold=true&ebaySite=ebay.com&count=240";
    let res: FetchResponseLike;
    try { res = await opts.fetch(url, { method: "GET", headers: { Authorization: "Bearer " + opts.apiKey, Accept: "application/json" } }); }
    catch { return { ok: false, error: "network", http_status: null, retry_after_ms: null }; }
    const j = await safeJson(res);
    const err = mapHttpError(res.status, j.body);
    if (err) return { ok: false, error: err, http_status: res.status, retry_after_ms: retryAfterMs(res, j.body) };
    const summary = j.ok ? summarizeSold("compsniper", 90, j.body) : null;
    if (!summary) return { ok: false, error: "malformed", http_status: res.status, retry_after_ms: null };
    return { ok: true, summary, http_status: res.status };
  },
};

/** Soldgraph: GET /v1/ebay/sold count=200 is 1 request; 202 + poll_url, polling is free; ~90-day window. */
export const soldGraphProvider: SoldProvider = {
  id: "soldgraph",
  window_days: 90,
  async fetchSoldComps(query, opts) {
    const headers = { Authorization: "Bearer " + opts.apiKey, Accept: "application/json" };
    const url = SOLDGRAPH_BASE + "/v1/ebay/sold?q=" + encodeURIComponent(query) + "&count=200";
    const tries = Math.max(0, opts.pollMaxTries ?? DEFAULT_SOLD_CFG.poll_max_tries);
    let res: FetchResponseLike;
    try { res = await opts.fetch(url, { method: "GET", headers }); }
    catch { return { ok: false, error: "network", http_status: null, retry_after_ms: null }; }
    let j = await safeJson(res);
    for (let i = 0; ; i++) {
      const err = mapHttpError(res.status, j.body);
      if (err) return { ok: false, error: err, http_status: res.status, retry_after_ms: retryAfterMs(res, j.body) };
      if (!j.ok || !j.body || typeof j.body !== "object") return { ok: false, error: "malformed", http_status: res.status, retry_after_ms: null };
      const b = j.body as Record<string, unknown>;
      const status = String(b.status ?? (res.status === 202 ? "pending" : "complete")).toLowerCase();
      if (status === "failed") return { ok: false, error: "provider_failed", http_status: res.status, retry_after_ms: null };
      if (status === "complete" || status === "completed" || status === "done") {
        const summary = summarizeSold("soldgraph", 90, b.result && typeof b.result === "object" ? b.result : b);
        if (!summary) return { ok: false, error: "malformed", http_status: res.status, retry_after_ms: null };
        return { ok: true, summary, http_status: res.status };
      }
      const poll = typeof b.poll_url === "string" ? b.poll_url : null;
      if (!poll || !poll.startsWith("/")) return { ok: false, error: "malformed", http_status: res.status, retry_after_ms: null };
      if (i >= tries) return { ok: false, error: "timeout", http_status: res.status, retry_after_ms: null };
      const pollUrl = SOLDGRAPH_BASE + poll + (poll.includes("?") ? "&" : "?") + "wait=20";
      try { res = await opts.fetch(pollUrl, { method: "GET", headers }); }
      catch { return { ok: false, error: "network", http_status: null, retry_after_ms: null }; }
      j = await safeJson(res);
    }
  },
};

export const PROVIDERS: Record<ProviderId, SoldProvider> = { compsniper: compSniperProvider, soldgraph: soldGraphProvider };

// ---------- query key ----------

export const DEFAULT_VARIANT_TOKENS = [
  "black", "white", "red", "blue", "green", "yellow", "pink", "purple", "orange", "brown", "gray", "grey",
  "gold", "silver", "rose", "navy", "beige", "tan", "clear", "multicolor", "teal", "cream",
  "xs", "s", "m", "l", "xl", "xxl", "2xl", "3xl", "small", "medium", "large", "mini",
];
const STOP = new Set(["the", "a", "an", "and", "for", "with", "of", "new", "nwt", "free", "shipping", "fast"]);

/** Shared market query for siblings. Variant tokens are stripped only when a family_key is known. */
export function normalizeQueryKey(input: { query: string; family_key?: string | null; variant_tokens?: string[] }): { query_key: string; family_key: string | null } {
  const family_key = input.family_key ? String(input.family_key) : null;
  const variants = new Set((input.variant_tokens ?? DEFAULT_VARIANT_TOKENS).map((t) => t.toLowerCase()));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of String(input.query ?? "").toLowerCase().replace(/[^a-z0-9\s]+/g, " ").split(/\s+/)) {
    if (!raw || STOP.has(raw) || seen.has(raw)) continue;
    if (family_key && variants.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
  }
  return { query_key: out.join(" "), family_key };
}

export type LookupListing = { sku: string; query: string; family_key?: string | null; priority: number };
export type PlannedLookup = { query_key: string; family_key: string | null; first_sku: string; skus: string[]; priority: number };

/** One lookup per distinct query_key; a key takes the best (lowest) priority of its listings. */
export function planLookups(listings: LookupListing[], variant_tokens?: string[]): PlannedLookup[] {
  const map = new Map<string, PlannedLookup>();
  for (const l of listings) {
    const k = normalizeQueryKey({ query: l.query, family_key: l.family_key, variant_tokens });
    if (!k.query_key) continue;
    const cur = map.get(k.query_key);
    if (!cur) map.set(k.query_key, { query_key: k.query_key, family_key: k.family_key, first_sku: l.sku, skus: [l.sku], priority: l.priority });
    else { cur.skus.push(l.sku); cur.priority = Math.min(cur.priority, l.priority); if (!cur.family_key) cur.family_key = k.family_key; }
  }
  return [...map.values()].sort((a, b) => a.priority - b.priority || a.query_key.localeCompare(b.query_key));
}

// ---------- decide ----------

export type CacheRow = SoldSummary & {
  // DB column names of brain_market_sold_cache (marketCompsMode writes these keys).
  sold_median_landed_cents: number | null; sold_p25_landed_cents: number | null; sold_p75_landed_cents: number | null;
  query_key: string; family_key: string | null; first_sku: string | null; fetched_at: string; expires_at: string;
};
export type LedgerStatus = "claimed" | "ok" | "failed" | "quota_exceeded";
export type LedgerRow = {
  provider: ProviderId; month_key: string; claimed_at: string; status: LedgerStatus;
  sku: string | null; query_key: string; http_status: number | null;
};
export type Decision =
  | { action: "use_cache"; provider: ProviderId; row: CacheRow }
  | { action: "call:compsniper" | "call:soldgraph"; provider: ProviderId }
  | { action: "skip:no_key" | "skip:cap"; provider: null };

export const monthKey = (now: Date): string => now.toISOString().slice(0, 7);

export function claimsThisMonth(ledger: LedgerRow[], provider: ProviderId, now: Date): number {
  const mk = monthKey(now);
  return ledger.filter((r) => r.provider === provider && r.month_key === mk && r.status !== "failed").length;
}
export function providerClosed(ledger: LedgerRow[], provider: ProviderId, now: Date): boolean {
  const mk = monthKey(now);
  return ledger.some((r) => r.provider === provider && r.month_key === mk && r.status === "quota_exceeded");
}

/** Fresh cache (incl. zero-sold) wins; else first provider with a key, not closed, under cap; else skip. */
export function decideLookup(
  query_key: string, cache: CacheRow[], ledger: LedgerRow[], cfg: Partial<SoldCfg>, now: Date,
  hasKey: Partial<Record<ProviderId, boolean>>,
): Decision {
  const c = { ...DEFAULT_SOLD_CFG, ...cfg };
  const fresh = cache
    .filter((r) => r.query_key === query_key && Date.parse(r.expires_at) > now.getTime())
    .sort((a, b) => Date.parse(b.fetched_at) - Date.parse(a.fetched_at))[0];
  if (fresh) return { action: "use_cache", provider: fresh.provider, row: fresh };
  let anyKey = false;
  for (const p of PROVIDER_ORDER) {
    if (!hasKey[p]) continue;
    anyKey = true;
    if (providerClosed(ledger, p, now)) continue;
    if (claimsThisMonth(ledger, p, now) >= c.sold_monthly_cap) continue;
    return { action: ("call:" + p) as "call:compsniper" | "call:soldgraph", provider: p };
  }
  return anyKey ? { action: "skip:cap", provider: null } : { action: "skip:no_key", provider: null };
}

// ---------- run one lookup (state in, state out; fetch injected) ----------

export function redact(s: string, secrets: (string | undefined | null)[]): string {
  let out = s;
  for (const k of secrets) if (k && k.length >= 4) out = out.split(k).join("[redacted]");
  return out;
}

export type RunLookupInput = {
  query_key: string; family_key?: string | null; sku?: string | null;
  cache: CacheRow[]; ledger: LedgerRow[]; cfg?: Partial<SoldCfg>; now: Date;
  keys: Partial<Record<ProviderId, string>>;
  fetch: FetchLike; sleep?: SleepLike;
  providers?: Partial<Record<ProviderId, SoldProvider>>;
};
export type RunLookupResult = {
  sold_source: ProviderId | "none"; from_cache: boolean; row: CacheRow | null;
  cache: CacheRow[]; ledger: LedgerRow[]; calls: number; log: string[]; last_error: SoldErrorCode | null;
};

/** Claim before call; quota_exceeded closes the provider and falls through; rate_limited gets one bounded retry. */
export async function runSoldLookup(input: RunLookupInput): Promise<RunLookupResult> {
  const cfg = { ...DEFAULT_SOLD_CFG, ...(input.cfg ?? {}) };
  const cache = [...input.cache];
  const ledger = [...input.ledger];
  const secrets = Object.values(input.keys);
  const log: string[] = [];
  const say = (m: string) => log.push(redact(m, secrets));
  const sleep = input.sleep ?? (async () => {});
  const provs = { ...PROVIDERS, ...(input.providers ?? {}) };
  const hasKey: Partial<Record<ProviderId, boolean>> = {};
  for (const p of PROVIDER_ORDER) hasKey[p] = !!input.keys[p];
  let calls = 0;
  let last_error: SoldErrorCode | null = null;

  for (let guard = 0; guard < PROVIDER_ORDER.length + 1; guard++) {
    const d = decideLookup(input.query_key, cache, ledger, cfg, input.now, hasKey);
    if (d.action === "use_cache") {
      say("sold " + input.query_key + ": cache " + d.provider);
      return { sold_source: d.provider, from_cache: true, row: d.row, cache, ledger, calls, log, last_error };
    }
    if (d.action === "skip:no_key" || d.action === "skip:cap") {
      say("sold " + input.query_key + ": " + d.action);
      return { sold_source: "none", from_cache: false, row: null, cache, ledger, calls, log, last_error: last_error ?? null };
    }
    const p = d.provider;
    const claim: LedgerRow = {
      provider: p, month_key: monthKey(input.now), claimed_at: input.now.toISOString(), status: "claimed",
      sku: input.sku ?? null, query_key: input.query_key, http_status: null,
    };
    ledger.push(claim);
    let res: SoldResult = { ok: false, error: "network", http_status: null, retry_after_ms: null };
    for (let attempt = 0; attempt < 2; attempt++) {
      calls++;
      try { res = await provs[p].fetchSoldComps(input.query_key, { fetch: input.fetch, apiKey: input.keys[p] as string, sleep, pollMaxTries: cfg.poll_max_tries }); }
      catch { res = { ok: false, error: "network", http_status: null, retry_after_ms: null }; }
      if (!res.ok && errorAction(res.error) === "retry_once" && attempt === 0) {
        const wait = Math.min(cfg.max_retry_after_ms, res.retry_after_ms ?? 1000) + Math.floor(Math.random() * 250);
        say("sold " + input.query_key + ": " + p + " rate_limited, retry once after " + Math.min(cfg.max_retry_after_ms + 250, wait) + "ms");
        await sleep(Math.min(cfg.max_retry_after_ms + 250, wait));
        continue;
      }
      break;
    }
    claim.http_status = res.http_status;
    if (res.ok) {
      claim.status = "ok";
      const fetched = input.now.toISOString();
      const row: CacheRow = {
        ...res.summary,
        sold_median_landed_cents: res.summary.median_cents, sold_p25_landed_cents: res.summary.p25_cents, sold_p75_landed_cents: res.summary.p75_cents,
        query_key: input.query_key, family_key: input.family_key ?? null, first_sku: input.sku ?? null,
        fetched_at: fetched, expires_at: new Date(input.now.getTime() + cfg.cache_days * 86400000).toISOString(),
      };
      const i = cache.findIndex((r) => r.provider === p && r.query_key === input.query_key);
      if (i >= 0) cache[i] = row; else cache.push(row);
      say("sold " + input.query_key + ": " + p + " ok, sold_count " + row.sold_count);
      return { sold_source: p, from_cache: false, row, cache, ledger, calls, log, last_error: null };
    }
    last_error = res.error;
    if (errorAction(res.error) === "close_provider") {
      claim.status = "quota_exceeded";
      say("sold " + input.query_key + ": " + p + " quota_exceeded, provider closed for " + claim.month_key);
      continue;
    }
    claim.status = "failed";
    say("sold " + input.query_key + ": " + p + " " + res.error + ", skip (sold_source none)");
    return { sold_source: "none", from_cache: false, row: null, cache, ledger, calls, log, last_error };
  }
  return { sold_source: "none", from_cache: false, row: null, cache, ledger, calls, log, last_error };
}
