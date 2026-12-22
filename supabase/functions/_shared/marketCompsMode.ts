// KK Brain eBay market comps - collector mode (brain/71-ebay-market-comps phase 5).
// Same auth as visibility (enforced by brain-ebay-pulse before dispatch). Dispatches BEFORE runAllSensors.
// Layer 1: official eBay Browse API item_summary/search (app token), US/FIXED_PRICE/NEW/category_ids/excludeSellers,
// capped per ET day, writing brain_market_active_snapshots (Top-10, teardown, mobile phrases, junk counts).
// Layer 2: capped sold-comps lookup (CompSniper -> Soldgraph) deduped by query_key so siblings share one lookup,
// ordered by README priority, governed by decideLookup + runSoldLookup under the monthly cap.
// dry_run writes nothing and makes no third-party call; dry_run_read allows read-only Browse GETs only (0 writes, 0 sold calls).
// Never writes a listing, price, title, quantity, ad, or bell. No Deno/node imports: deps are injected for selftests.

import {
  DEFAULT_COMPS_CFG,
  appliedFilters,
  buildBrowseUrl,
  buildQuery,
  eligibleForComps,
  parseSummaries,
  summarize,
  type BrowseFilters,
  type CompsCfg,
} from "./marketActiveCompsCore.ts";
import {
  DEFAULT_SOLD_CFG,
  PROVIDER_ORDER,
  decideLookup,
  normalizeQueryKey as soldNormalizeQueryKey,
  planLookups,
  redact,
  runSoldLookup,
  type CacheRow,
  type FetchLike,
  type FetchResponseLike,
  type LedgerRow,
  type LedgerStatus,
  type LookupListing,
  type ProviderId,
  type SleepLike,
  type SoldCfg,
  type SoldProvider,
} from "./marketSoldCompsCore.ts";

export const MARKET_COMPS_MODE = "market_comps";
export const MARKET_COMPS_ACTOR = "brain-ebay-pulse:market_comps";

// deno-lint-ignore no-explicit-any
type Sb = any;

export interface HttpResponseLike {
  ok?: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  text?: () => Promise<string>;
  json?: () => Promise<unknown>;
}

export interface MarketCompsDeps {
  dryRun: boolean;
  dryRunRead?: boolean;
  getAppToken?: () => Promise<string>;
  fetchFn?: (url: string, init?: Record<string, unknown>) => Promise<HttpResponseLike>;
  apiBase?: string;
  providerKeys?: Partial<Record<ProviderId, string>>;
  sellerUsername?: string | null;
  now?: Date;
  sleep?: SleepLike;
  providers?: Partial<Record<ProviderId, SoldProvider>>;
}

interface ConfigRow {
  browse_daily_cap?: number | null;
  sold_monthly_cap?: number | null;
  cache_days?: number | null;
  thin_market_min?: number | null;
  top10_min_rows?: number | null;
  top10_phrase_min_titles?: number | null;
  ebay_seller_username?: string | null;
  default_condition?: string | null;
  our_free_shipping?: boolean | null;
}

interface ProductRow {
  id: string;
  code: string | null;
  name: string | null;
  ebay_listing_id: string | null;
  ebay_status: string | null;
  is_active?: boolean | null;
  ebay_category_id: string | null;
  ebay_price_cents: number | null;
  ebay_do_not_list: boolean | null;
  site_only_backorder: boolean | null;
}

interface FamilyRow {
  sku: string;
  family_key: string | null;
  is_pack: boolean | null;
}

interface PhotoRow {
  product_id: string;
  live_count: number | null;
  checked_on: string | null;
}

interface DiagRow {
  sku: string;
  cause: string | null;
  lever: string | null;
  reviewed_lever: string | null;
  diag_date: string | null;
}

interface ExistingSnapRow {
  sku: string;
  market_query: string | null;
  top10_median_landed_cents: number | null;
  landed_p75_cents: number | null;
}

interface EligibleItem {
  product_id: string;
  sku: string;
  name: string;
  ebay_listing_id: string;
  ebay_category_id: string | null;
  our_landed_cents: number | null;
  our_photo_count: number | null;
  family_key: string | null;
  is_pack: boolean;
  query: string;
  market_query: string;
  query_key: string;
}

export function etDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const normSku = (s: unknown): string => String(s ?? "").trim().toUpperCase();

function shortErr(e: unknown, secrets: (string | undefined | null)[] = [], max = 200): string {
  const raw = String(e instanceof Error ? e.message : e ?? "").replace(/Bearer\s+\S+/gi, "Bearer ***");
  return redact(raw, secrets).slice(0, max);
}

async function readJsonBody(res: HttpResponseLike): Promise<{ parsed: unknown; text: string }> {
  if (typeof res.text === "function") {
    const text = await res.text();
    try { return { parsed: JSON.parse(text), text }; } catch { return { parsed: null, text }; }
  }
  if (typeof res.json === "function") {
    const parsed = await res.json();
    return { parsed, text: "" };
  }
  return { parsed: null, text: "" };
}

function toSoldFetch(fetchFn: NonNullable<MarketCompsDeps["fetchFn"]>): FetchLike {
  return async (url, init): Promise<FetchResponseLike> => {
    const r = await fetchFn(url, init as Record<string, unknown> | undefined);
    return {
      status: r.status,
      headers: r.headers,
      json: async () => {
        if (typeof r.json === "function") return await r.json();
        if (typeof r.text === "function") {
          const t = await r.text();
          try { return JSON.parse(t); } catch { return null; }
        }
        return null;
      },
    };
  };
}

/** README priority order: (1) low_conversion or price > top10_median (else p75); (2) price/best_offer lever; (3) uncached. */
export function soldLookupPriority(
  diag: DiagRow | undefined,
  ourLandedCents: number | null,
  snap: { top10_median_landed_cents: number | null; landed_p75_cents: number | null } | undefined,
  hasFreshCache: boolean,
): number | null {
  const bench = snap?.top10_median_landed_cents ?? snap?.landed_p75_cents ?? null;
  const overBench = ourLandedCents != null && bench != null && ourLandedCents > bench;
  if (diag?.cause === "low_conversion" || overBench) return 1;
  const lever = String(diag?.reviewed_lever ?? diag?.lever ?? "").trim().toLowerCase();
  if (lever === "price" || lever === "best_offer") return 2;
  if (!hasFreshCache) return 3;
  return null;
}

export async function runMarketComps(service: Sb, deps: MarketCompsDeps): Promise<{ http: number; body: Record<string, unknown> }> {
  const now = deps.now ?? new Date();
  const etDate = etDateKey(now);
  const etMonth = etDate.slice(0, 7);
  const utcMonth = now.toISOString().slice(0, 7);
  const monthKeys = etMonth === utcMonth ? [etMonth] : [etMonth, utcMonth];
  const secrets = Object.values(deps.providerKeys ?? {});
  const base = {
    mode: MARKET_COMPS_MODE,
    dry_run: deps.dryRun,
    dry_run_read: deps.dryRunRead === true,
    et_date: etDate,
    month_key: etMonth,
  };
  const fail = (error: string, detail: unknown) => ({
    http: 500,
    body: { ok: false, ...base, error, detail: shortErr(detail, secrets), snapshots_written: 0, sold_written: 0 },
  });

  // 1. Load config, active products, family/photo/diagnosis context, today's snapshots, sold cache, and monthly ledger.
  const [cfgRead, prodRead, famRead, photoRead, diagRead, snapRead, cacheRead, ledgerRead] = await Promise.all([
    service.from("brain_market_comps_config").select("*").eq("id", 1).maybeSingle(),
    service
      .from("products")
      .select("id, code, name, ebay_listing_id, ebay_status, is_active, ebay_category_id, ebay_price_cents, ebay_do_not_list, site_only_backorder")
      .eq("ebay_status", "active"),
    service.from("brain_family_members").select("sku, family_key, is_pack"),
    service.from("brain_photo_coverage").select("product_id, live_count, checked_on").order("checked_on", { ascending: false }),
    service.from("brain_listing_diagnoses").select("sku, cause, lever, reviewed_lever, diag_date").order("diag_date", { ascending: false }),
    service
      .from("brain_market_active_snapshots")
      .select("sku, market_query, top10_median_landed_cents, landed_p75_cents")
      .eq("et_date", etDate),
    service
      .from("brain_market_sold_cache")
      .select("provider, query_key, family_key, first_sku, window_days, sold_count, sold_median_landed_cents, sold_p25_landed_cents, sold_p75_landed_cents, best_offer_share, fetched_at, expires_at"),
    service
      .from("brain_market_provider_calls")
      .select("provider, month_key, claimed_at, status, sku, query_key, http_status")
      .in("month_key", monthKeys),
  ]);

  if (cfgRead.error) return fail("config_read_failed", cfgRead.error.message);
  if (prodRead.error) return fail("products_read_failed", prodRead.error.message);
  if (famRead.error) return fail("family_read_failed", famRead.error.message);
  if (photoRead.error) return fail("photo_read_failed", photoRead.error.message);
  if (diagRead.error) return fail("diagnoses_read_failed", diagRead.error.message);
  if (snapRead.error) return fail("snapshots_read_failed", snapRead.error.message);
  if (cacheRead.error) return fail("sold_cache_read_failed", cacheRead.error.message);
  if (ledgerRead.error) return fail("provider_calls_read_failed", ledgerRead.error.message);

  const cfgRow = (cfgRead.data ?? {}) as ConfigRow;
  const browseDailyCap = Math.max(0, Number(cfgRow.browse_daily_cap ?? 40));
  const soldMonthlyCap = Math.max(0, Number(cfgRow.sold_monthly_cap ?? 80));
  const cacheDays = Math.max(1, Number(cfgRow.cache_days ?? 30));
  const defaultCondition = String(cfgRow.default_condition ?? "NEW").trim().toUpperCase() || "NEW";
  const sellerUsername = String(deps.sellerUsername ?? cfgRow.ebay_seller_username ?? "").trim() || null;
  const ourFreeShipping = typeof cfgRow.our_free_shipping === "boolean" ? cfgRow.our_free_shipping : null;

  const compsCfg: CompsCfg = {
    ...DEFAULT_COMPS_CFG,
    thin_market_min: Math.max(0, Number(cfgRow.thin_market_min ?? DEFAULT_COMPS_CFG.thin_market_min)),
    top10_min_rows: Math.max(5, Math.min(10, Number(cfgRow.top10_min_rows ?? DEFAULT_COMPS_CFG.top10_min_rows))),
    top10_phrase_min_titles: Math.max(1, Number(cfgRow.top10_phrase_min_titles ?? DEFAULT_COMPS_CFG.top10_phrase_min_titles)),
  };
  const soldCfg: Partial<SoldCfg> = {
    ...DEFAULT_SOLD_CFG,
    sold_monthly_cap: soldMonthlyCap,
    cache_days: cacheDays,
  };

  // Index family, latest photo count, latest diagnosis, and today's existing snapshots.
  const famBySku = new Map<string, FamilyRow>();
  for (const f of (famRead.data ?? []) as FamilyRow[]) {
    const k = normSku(f.sku);
    if (k && !famBySku.has(k)) famBySku.set(k, f);
  }
  const photoByProd = new Map<string, number>();
  for (const p of (photoRead.data ?? []) as PhotoRow[]) {
    if (p.product_id && !photoByProd.has(p.product_id) && typeof p.live_count === "number") {
      photoByProd.set(p.product_id, p.live_count);
    }
  }
  const diagBySku = new Map<string, DiagRow>();
  for (const d of (diagRead.data ?? []) as DiagRow[]) {
    const k = normSku(d.sku);
    if (k && !diagBySku.has(k)) diagBySku.set(k, d);
  }
  const snapBySku = new Map<string, { top10_median_landed_cents: number | null; landed_p75_cents: number | null }>();
  const doneToday = new Set<string>();
  for (const s of (snapRead.data ?? []) as ExistingSnapRow[]) {
    const k = normSku(s.sku);
    if (!k) continue;
    doneToday.add(k);
    snapBySku.set(k, {
      top10_median_landed_cents: s.top10_median_landed_cents ?? null,
      landed_p75_cents: s.landed_p75_cents ?? null,
    });
  }

  // 2. Select eligible active listings (never query do-not-list, frozen, backorder, or missing listing id).
  const eligible: EligibleItem[] = [];
  const skippedBlocked: { sku: string; reason: string }[] = [];
  for (const p of (prodRead.data ?? []) as ProductRow[]) {
    const sku = normSku(p.code);
    const chk = eligibleForComps({
      sku,
      ebay_listing_id: p.ebay_listing_id,
      ebay_do_not_list: p.ebay_do_not_list,
      site_only_backorder: p.site_only_backorder,
    });
    if (!chk.eligible) {
      skippedBlocked.push({ sku: sku || String(p.id ?? ""), reason: chk.reason ?? "ineligible" });
      continue;
    }
    const fam = famBySku.get(sku);
    const familyKey = fam?.family_key ? String(fam.family_key).trim() : null;
    const isPack = fam?.is_pack === true;
    const built = buildQuery({ name: p.name, family_key: familyKey });
    // Align market_query with marketSoldCompsCore.normalizeQueryKey so v_brain_market_comps_context joins cleanly.
    const alignedKey = soldNormalizeQueryKey({ query: built.market_query, family_key: familyKey }).query_key || built.query_key;
    if (!built.query || !alignedKey) {
      skippedBlocked.push({ sku, reason: "no_query" });
      continue;
    }
    eligible.push({
      product_id: p.id,
      sku,
      name: String(p.name ?? ""),
      ebay_listing_id: String(p.ebay_listing_id ?? "").trim(),
      ebay_category_id: p.ebay_category_id ? String(p.ebay_category_id).trim() : null,
      our_landed_cents: typeof p.ebay_price_cents === "number" && Number.isFinite(p.ebay_price_cents) ? Math.round(p.ebay_price_cents) : null,
      our_photo_count: photoByProd.get(p.id) ?? null,
      family_key: familyKey,
      is_pack: isPack,
      query: built.query,
      market_query: alignedKey,
      query_key: alignedKey,
    });
  }
  eligible.sort((a, b) => a.sku.localeCompare(b.sku));

  // 3. Layer 1: Browse searches under daily cap.
  const remainingBrowse = Math.max(0, browseDailyCap - doneToday.size);
  const notDone = eligible.filter((item) => !doneToday.has(item.sku));
  const todoBrowse = notDone.slice(0, remainingBrowse);
  const skippedCap = notDone.slice(remainingBrowse).map((i) => i.sku);

  const plannedSearches = todoBrowse.map((item) => {
    const filters: BrowseFilters = {
      itemLocationCountry: "US",
      buyingOptions: "FIXED_PRICE",
      conditions: defaultCondition,
      categoryId: item.ebay_category_id,
      excludeSeller: sellerUsername,
    };
    return {
      sku: item.sku,
      listing_id: item.ebay_listing_id,
      query: item.query,
      market_query: item.market_query,
      query_key: item.query_key,
      family_key: item.family_key,
      category_id: item.ebay_category_id,
      filters: appliedFilters(filters),
      _filters: filters,
      _item: item,
    };
  });

  const doBrowse = !deps.dryRun || deps.dryRunRead === true;
  let browseCalled = 0;
  let browseOk = 0;
  let snapshotsWritten = 0;
  const browseErrors: { sku: string; detail: string }[] = [];

  if (doBrowse && plannedSearches.length > 0) {
    if (!deps.getAppToken || !deps.fetchFn || !deps.apiBase) {
      return fail("browse_deps_missing", "getAppToken/fetchFn/apiBase required");
    }
    let token = "";
    try {
      token = await deps.getAppToken();
    } catch (e) {
      return fail("browse_token_failed", e);
    }

    for (const plan of plannedSearches) {
      const item = plan._item;
      try {
        const url = buildBrowseUrl(deps.apiBase, item.query, plan._filters);
        const res = await deps.fetchFn(url, {
          headers: {
            Authorization: "Bearer " + token,
            Accept: "application/json",
            "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
          },
        });
        browseCalled++;
        const ok = typeof res.ok === "boolean" ? res.ok : res.status >= 200 && res.status < 300;
        const { parsed, text } = await readJsonBody(res);
        if (!ok) {
          browseErrors.push({ sku: item.sku, detail: "http " + res.status + ": " + shortErr(text, secrets, 140) });
          continue;
        }
        const parsedSums = parseSummaries(parsed, sellerUsername);
        const sum = summarize(parsedSums.rows, item.name, compsCfg, {
          ownIsPack: item.is_pack,
          ownSeller: sellerUsername,
        });
        const snapRow = {
          product_id: item.product_id,
          listing_id: item.ebay_listing_id,
          sku: item.sku,
          query: item.query,
          market_query: item.market_query,
          family_key: item.family_key,
          et_date: etDate,
          active_count: sum.active_count,
          raw_count: parsedSums.raw_count,
          junk_excluded_count: sum.junk_excluded_count,
          api_total: parsedSums.api_total,
          landed_p25_cents: sum.landed_p25_cents,
          landed_median_cents: sum.landed_median_cents,
          landed_p75_cents: sum.landed_p75_cents,
          top10_n: sum.top10_n,
          top10_median_landed_cents: sum.top10_median_landed_cents,
          free_ship_pct: sum.free_ship_pct,
          top_keywords: sum.top_keywords,
          top10_mobile_phrases: sum.top10_mobile_phrases,
          top10_free_shipping_pct: sum.top10_free_shipping_pct,
          top10_avg_photo_count: sum.top10_avg_photo_count,
          top10_top_rated_pct: sum.top10_top_rated_pct,
          teardown: {
            top10_n: sum.top10_n,
            top10_free_shipping_pct: sum.top10_free_shipping_pct,
            top10_avg_photo_count: sum.top10_avg_photo_count,
            top10_top_rated_pct: sum.top10_top_rated_pct,
            our_photo_count: item.our_photo_count,
            our_free_shipping: ourFreeShipping,
            own_excluded_count: parsedSums.own_excluded_count + sum.own_excluded_count,
            junk_terms: sum.junk_terms,
            outliers_trimmed: sum.outliers_trimmed,
          },
          filters: plan.filters,
          our_landed_cents: item.our_landed_cents,
          our_photo_count: item.our_photo_count,
          our_free_shipping: ourFreeShipping,
          sample_size: sum.sample_size,
          thin_market: sum.thin_market,
          summary: {
            raw_count: parsedSums.raw_count,
            dropped_count: parsedSums.dropped_count,
            active_count: sum.active_count,
            junk_excluded_count: sum.junk_excluded_count,
            outliers_trimmed: sum.outliers_trimmed,
            top10_n: sum.top10_n,
          },
        };
        snapBySku.set(item.sku, {
          top10_median_landed_cents: sum.top10_median_landed_cents,
          landed_p75_cents: sum.landed_p75_cents,
        });
        browseOk++;
        if (!deps.dryRun) {
          const up = await service.from("brain_market_active_snapshots").upsert(snapRow, { onConflict: "sku,et_date" });
          if (up?.error) {
            browseErrors.push({ sku: item.sku, detail: "snapshot_upsert: " + shortErr(up.error.message, secrets, 140) });
          } else {
            snapshotsWritten++;
          }
        }
      } catch (e) {
        browseErrors.push({ sku: item.sku, detail: shortErr(e, secrets, 160) });
      }
    }
  }

  // 4. Layer 2: Sold-lookup plan (README priority order, deduped by query_key so siblings share one lookup).
  let cacheRows: CacheRow[] = ((cacheRead.data ?? []) as Record<string, unknown>[]).map((r) => ({
    provider: r.provider as ProviderId,
    query_key: String(r.query_key ?? ""),
    family_key: r.family_key ? String(r.family_key) : null,
    first_sku: r.first_sku ? String(r.first_sku) : null,
    window_days: Number(r.window_days ?? 90),
    sold_count: Number(r.sold_count ?? 0),
    sold_median_landed_cents: r.sold_median_landed_cents != null ? Number(r.sold_median_landed_cents) : null,
    sold_p25_landed_cents: r.sold_p25_landed_cents != null ? Number(r.sold_p25_landed_cents) : null,
    sold_p75_landed_cents: r.sold_p75_landed_cents != null ? Number(r.sold_p75_landed_cents) : null,
    best_offer_share: r.best_offer_share != null ? Number(r.best_offer_share) : null,
    fetched_at: String(r.fetched_at ?? now.toISOString()),
    expires_at: String(r.expires_at ?? now.toISOString()),
  }));

  let ledgerRows: LedgerRow[] = ((ledgerRead.data ?? []) as Record<string, unknown>[]).map((r) => ({
    provider: r.provider as ProviderId,
    month_key: String(r.month_key ?? etMonth),
    claimed_at: String(r.claimed_at ?? now.toISOString()),
    status: (r.status === "ok" || r.status === "failed" || r.status === "quota_exceeded" ? r.status : "claimed") as LedgerStatus,
    sku: r.sku ? String(r.sku) : null,
    query_key: String(r.query_key ?? ""),
    http_status: r.http_status != null ? Number(r.http_status) : null,
  }));

  const freshCacheKeys = new Set(
    cacheRows.filter((c) => Date.parse(c.expires_at) > now.getTime()).map((c) => c.query_key),
  );

  const candidates: LookupListing[] = [];
  for (const item of eligible) {
    const pri = soldLookupPriority(
      diagBySku.get(item.sku),
      item.our_landed_cents,
      snapBySku.get(item.sku),
      freshCacheKeys.has(item.query_key),
    );
    if (pri == null) continue;
    candidates.push({
      sku: item.sku,
      query: item.market_query,
      family_key: item.family_key,
      priority: pri,
    });
  }

  const planned = planLookups(candidates);
  const keys = deps.providerKeys ?? {};
  const hasKey: Partial<Record<ProviderId, boolean>> = {};
  for (const p of PROVIDER_ORDER) hasKey[p] = Boolean(keys[p]);

  let soldCalled = 0;
  let soldCacheHits = 0;
  let soldSkippedNoKey = 0;
  let soldSkippedCap = 0;
  let soldWritten = 0;
  const soldErrors: { query_key: string; detail: string }[] = [];
  const plannedSoldLookups: Record<string, unknown>[] = [];

  for (const item of planned) {
    const decision = decideLookup(item.query_key, cacheRows, ledgerRows, soldCfg, now, hasKey);
    plannedSoldLookups.push({
      query_key: item.query_key,
      family_key: item.family_key,
      first_sku: item.first_sku,
      skus: item.skus,
      priority: item.priority,
      decision: decision.action,
      provider: decision.provider,
    });

    if (decision.action === "use_cache") {
      soldCacheHits++;
      continue;
    }
    if (decision.action === "skip:no_key") {
      soldSkippedNoKey++;
      continue;
    }
    if (decision.action === "skip:cap") {
      soldSkippedCap++;
      continue;
    }
    // dry_run NEVER calls a third-party provider and NEVER writes to DB.
    if (deps.dryRun) continue;

    if (!deps.fetchFn) {
      soldErrors.push({ query_key: item.query_key, detail: "fetchFn_missing" });
      continue;
    }

    const prevLedgerLen = ledgerRows.length;
    try {
      const res = await runSoldLookup({
        query_key: item.query_key,
        family_key: item.family_key,
        sku: item.first_sku,
        cache: cacheRows,
        ledger: ledgerRows,
        cfg: soldCfg,
        now,
        keys,
        fetch: toSoldFetch(deps.fetchFn),
        sleep: deps.sleep,
        providers: deps.providers,
      });
      cacheRows = res.cache;
      ledgerRows = res.ledger;
      soldCalled += res.calls;

      const addedLedger = ledgerRows.slice(prevLedgerLen);
      for (const lr of addedLedger) {
        const ins = await service.from("brain_market_provider_calls").insert({
          provider: lr.provider,
          month_key: lr.month_key,
          claimed_at: lr.claimed_at,
          status: lr.status,
          sku: lr.sku,
          query_key: lr.query_key,
          http_status: lr.http_status,
        });
        if (ins?.error) {
          soldErrors.push({ query_key: item.query_key, detail: "ledger_insert: " + shortErr(ins.error.message, secrets, 140) });
        }
      }

      if (res.row && !res.from_cache) {
        const up = await service.from("brain_market_sold_cache").upsert(
          {
            provider: res.row.provider,
            query_key: res.row.query_key,
            family_key: res.row.family_key,
            first_sku: res.row.first_sku,
            window_days: res.row.window_days,
            sold_count: res.row.sold_count,
            sold_median_landed_cents: res.row.sold_median_landed_cents,
            sold_p25_landed_cents: res.row.sold_p25_landed_cents,
            sold_p75_landed_cents: res.row.sold_p75_landed_cents,
            best_offer_share: res.row.best_offer_share,
            fetched_at: res.row.fetched_at,
            expires_at: res.row.expires_at,
          },
          { onConflict: "provider,query_key" },
        );
        if (up?.error) {
          soldErrors.push({ query_key: item.query_key, detail: "sold_cache_upsert: " + shortErr(up.error.message, secrets, 140) });
        } else {
          soldWritten++;
        }
      } else if (res.last_error) {
        soldErrors.push({ query_key: item.query_key, detail: res.last_error });
      }
    } catch (e) {
      soldErrors.push({ query_key: item.query_key, detail: shortErr(e, secrets, 160) });
    }
  }

  return {
    http: 200,
    body: {
      ok: true,
      ...base,
      browse_daily_cap: browseDailyCap,
      sold_monthly_cap: soldMonthlyCap,
      eligible_count: eligible.length,
      already_done_today: doneToday.size,
      skipped_blocked: skippedBlocked,
      skipped_cap: skippedCap,
      planned_searches: plannedSearches.map(({ _filters: _f, _item: _i, ...pub }) => pub),
      browse_called: browseCalled,
      browse_ok: browseOk,
      browse_errors: browseErrors,
      snapshots_written: snapshotsWritten,
      planned_sold_lookups: plannedSoldLookups,
      sold_called: soldCalled,
      sold_cache_hits: soldCacheHits,
      sold_skipped_no_key: soldSkippedNoKey,
      sold_skipped_cap: soldSkippedCap,
      sold_errors: soldErrors,
      sold_written: soldWritten,
      listing_write: false,
      marketplace_writes: 0,
    },
  };
}
