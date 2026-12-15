// KK Brain plan 61 (ebay-visibility-triage) phase 3 -- pulse mode:"visibility" + read-only rank probe.
// Same auth as score (enforced by brain-ebay-pulse before dispatch). Dispatches BEFORE runAllSensors.
// Reads v_brain_visibility_triage + brain_visibility_findings, ranks via _shared/visibilityTriage.ts and returns
// the ranked queue plus at most 10 propose-only visibility_fix decision rows (deduped per listing and cause).
// Hand-offs to plans 49 (title), 51 (photo), 54 (price) are hint rows only; their code is not touched here.
// Rank probe: official eBay Browse API item_summary/search (app token), one call per listing per ET day,
// daily cap, no page scraping. Positions are stored in plan 33 brain_market_comps (source ebay_api_own,
// raw.kind visibility_rank_probe, no keywords/price so plan 33 comp views are not skewed).
// dry_run writes nothing; the probe only reads eBay on dry_run when dry_run_read:true.
// Never writes a listing, price, quantity, ad or bell. No IO imports: deps are injected for the selftest.
import { normSku, rankQueue, type TriageResult, type TriageRow } from "./visibilityTriage.ts";

export const VISIBILITY_MODE = "visibility";
export const VISIBILITY_ACTOR = "brain-ebay-pulse:visibility";
export const VISIBILITY_VIEW = "v_brain_visibility_triage";
export const VISIBILITY_FINDINGS = "brain_visibility_findings";
export const VISIBILITY_DECISION_MAX = 10;
export const PROBE_DAILY_CAP = 60;
export const PROBE_SEARCH_LIMIT = 200;
export const PROBE_KIND = "visibility_rank_probe";
export const PROBE_SOURCE = "ebay_api_own";
export const NEW_LISTING_DAYS = 14;
const PROPOSE_CAUSES = ["category", "aspects", "title_front", "price", "photo", "policy"];
const HINT_OWNERS = ["49", "51", "54"];
const STOP = new Set(["the", "a", "an", "and", "or", "for", "with", "of", "to", "in", "on", "by", "kk", "new", "set", "pack", "pcs", "x"]);

export const VIEW_COLS = "sku, product_name, listing_id, category_id, price_cents, impressions_30d, views_30d, ctr_30d, units_30d, cohort, best_quartile_ctr, lost_clicks, rank_lost, gallery_image_count, site_stock, issue_flags, traffic_days, window_ok, product_created_at, blocked_reason, blocked";

export interface VisViewRow {
  sku: string | null; product_name?: string | null; listing_id?: string | null; category_id?: string | null;
  price_cents?: number | null; impressions_30d?: number | null; views_30d?: number | null; ctr_30d?: number | null;
  units_30d?: number | null; cohort?: string | null; lost_clicks?: number | null; rank_lost?: number | null;
  gallery_image_count?: number | null; site_stock?: number | null; issue_flags?: string[] | string | null;
  traffic_days?: number | null; window_ok?: boolean | null; product_created_at?: string | null;
  blocked_reason?: string | null; blocked?: boolean | null;
}
export interface FindingRow { sku: string; cause: string; owner?: string | null; status?: string | null; }
export interface ProbeResult { sku: string; listing_id: string; keyword: string; position: number | null; total: number | null; status: "ok" | "error"; detail?: string; }

export function etDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Primary keyword: first 4 meaningful words of our product name (no brand guessing). */
export function primaryKeyword(name: unknown): string {
  const words = String(name ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
  return words.slice(0, 4).join(" ");
}

export function buildProbeUrl(apiBase: string, keyword: string, limit = PROBE_SEARCH_LIMIT): string {
  return apiBase.replace(/\/+$/, "") + "/buy/browse/v1/item_summary/search?q=" + encodeURIComponent(keyword) + "&limit=" + Math.min(Math.max(limit, 1), 200);
}

/** 1-based position of our listing in a Browse search page, or null when absent. */
export function positionInResults(parsed: unknown, listingId: string): { position: number | null; total: number | null } {
  const p = (parsed && typeof parsed === "object") ? parsed as Record<string, unknown> : {};
  const items = Array.isArray(p.itemSummaries) ? p.itemSummaries as Record<string, unknown>[] : [];
  const total = typeof p.total === "number" ? p.total : null;
  const id = String(listingId);
  const idx = items.findIndex((it) => String(it?.legacyItemId ?? "") === id || String(it?.itemId ?? "").split("|")[1] === id);
  return { position: idx >= 0 ? idx + 1 : null, total };
}

export function toTriageRow(v: VisViewRow, findings: FindingRow[], now: Date = new Date()): TriageRow {
  const sku = normSku(v.sku);
  const open = findings.filter((f) => normSku(f.sku) === sku && (f.status === "open" || f.status == null));
  const created = v.product_created_at ? Date.parse(v.product_created_at) : NaN;
  return {
    sku,
    impressions_30d: v.impressions_30d ?? 0,
    views_30d: v.views_30d ?? 0,
    site_only_backorder: v.blocked_reason === "backorder",
    ebay_do_not_list: v.blocked_reason === "do_not_list",
    gallery_image_count: v.gallery_image_count ?? null,
    issue_flags: v.issue_flags ?? null,
    site_stock: v.site_stock ?? null,
    is_new: Number.isFinite(created) ? (now.getTime() - created) < NEW_LISTING_DAYS * 86400000 : false,
    category_suspect: open.some((f) => f.cause === "category"),
    missing_required_aspects: open.some((f) => f.cause === "aspects") ? 1 : 0,
  };
}

export function decisionKey(sku: string, cause: string): string {
  return "visibility_fix:" + normSku(sku) + ":" + cause;
}

export interface VisDecision {
  actor: string; lever: string; usage_class: "light"; status: "proposed"; sku: string; platform: "ebay";
  proposal: string; rationale: string; dedupe_key: string; issue_key: string;
  metrics_before: Record<string, unknown>; policy_flags: Record<string, unknown>;
}

export function buildVisibilityDecision(t: TriageResult, v: VisViewRow | undefined, position: number | null): VisDecision {
  const sku = String(t.sku);
  const cause = String(t.cause);
  const hint = HINT_OWNERS.includes(String(t.owner));
  return {
    actor: VISIBILITY_ACTOR,
    lever: hint ? "visibility_hint" : cause,
    usage_class: "light",
    status: "proposed",
    sku,
    platform: "ebay",
    proposal: (hint ? "Hint for plan " + t.owner + ": " : "Visibility fix: ") + cause + " on " + sku,
    rationale: t.reason + "; lost clicks " + t.lost_clicks + (position != null ? "; search position " + position : ""),
    dedupe_key: decisionKey(sku, cause),
    issue_key: "visibility:" + normSku(sku),
    metrics_before: { cohort: t.cohort, ctr: t.ctr, lost_clicks: t.lost_clicks, impressions_30d: v?.impressions_30d ?? null, views_30d: v?.views_30d ?? null, listing_id: v?.listing_id ?? null, rank_position: position },
    policy_flags: { propose_only: true, listing_write: false, owner: t.owner, hint_for: hint ? t.owner : null, bell: false },
  };
}

/** Propose-only rows: max 10, one per listing+cause, skip open keys, skip stock/other/no-owner causes. */
export function selectVisibilityDecisions(queue: TriageResult[], viewBySku: Map<string, VisViewRow>, positions: Map<string, number | null>, existingKeys: string[], max = VISIBILITY_DECISION_MAX): { decisions: VisDecision[]; skipped: { sku: string; reason: string }[] } {
  const seen = new Set(existingKeys);
  const decisions: VisDecision[] = [];
  const skipped: { sku: string; reason: string }[] = [];
  for (const t of queue) {
    const sku = String(t.sku);
    if (t.verdict !== "rank" || !t.cause || !PROPOSE_CAUSES.includes(t.cause) || !t.owner || t.owner === "none") { skipped.push({ sku, reason: "no_fix_cause" }); continue; }
    const key = decisionKey(sku, t.cause);
    if (seen.has(key)) { skipped.push({ sku, reason: "duplicate" }); continue; }
    if (decisions.length >= max) { skipped.push({ sku, reason: "cap" }); continue; }
    seen.add(key);
    decisions.push(buildVisibilityDecision(t, viewBySku.get(normSku(sku)), positions.get(normSku(sku)) ?? null));
  }
  return { decisions, skipped };
}

// deno-lint-ignore no-explicit-any
type Sb = any;
export interface VisibilityDeps {
  dryRun: boolean;
  probe?: boolean;
  dryRunRead?: boolean;
  insertDecision: (sb: Sb, d: VisDecision) => Promise<{ id: string | null; created?: boolean }>;
  getAppToken?: () => Promise<string>;
  fetchFn?: (url: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  apiBase?: string;
  now?: Date;
}

const short = (s: unknown, n = 200) => String(s instanceof Error ? s.message : s ?? "").replace(/Bearer\s+\S+/gi, "Bearer ***").slice(0, n);

export async function runVisibility(service: Sb, deps: VisibilityDeps): Promise<{ http: number; body: Record<string, unknown> }> {
  const now = deps.now ?? new Date();
  const etDate = etDateKey(now);
  const base = { mode: VISIBILITY_MODE, dry_run: deps.dryRun, et_date: etDate, cap: VISIBILITY_DECISION_MAX };
  const fail = (error: string, detail: unknown) => ({ http: 500, body: { ok: false, ...base, error, detail: short(detail), written: 0 } });

  const [viewRead, findRead] = await Promise.all([
    service.from(VISIBILITY_VIEW).select(VIEW_COLS),
    service.from(VISIBILITY_FINDINGS).select("sku, cause, owner, status").in("status", ["open", "handed_off"]),
  ]);
  if (viewRead.error) return fail("visibility_view_read_failed", viewRead.error.message);
  if (findRead.error) return fail("visibility_findings_read_failed", findRead.error.message);
  const viewRows = (viewRead.data || []) as VisViewRow[];
  const findings = (findRead.data || []) as FindingRow[];
  const viewBySku = new Map(viewRows.map((v) => [normSku(v.sku), v] as [string, VisViewRow]));
  const ranked = rankQueue(viewRows.map((v) => toTriageRow(v, findings, now)));

  // --- rank probe (read-only, official Browse API, one call per listing per ET day, capped)
  const positions = new Map<string, number | null>();
  const probe: Record<string, unknown> = { requested: deps.probe === true, called: 0, skipped_today: 0, results: [] as ProbeResult[] };
  if (deps.probe === true) {
    const doCall = !deps.dryRun || deps.dryRunRead === true;
    const todayRead = await service.from("brain_market_comps").select("sku, raw").eq("source", PROBE_SOURCE).eq("observed_on", etDate).is("voided_at", null);
    if (todayRead.error) return fail("probe_today_read_failed", todayRead.error.message);
    const done = new Set<string>();
    for (const r of (todayRead.data || []) as { sku: string | null; raw: Record<string, unknown> | null }[]) {
      if (r?.raw?.kind === PROBE_KIND && r.sku) { done.add(normSku(r.sku)); positions.set(normSku(r.sku), typeof r.raw.position === "number" ? r.raw.position : null); }
    }
    const todo = ranked.queue.filter((t) => !done.has(normSku(t.sku))).slice(0, Math.max(PROBE_DAILY_CAP - done.size, 0));
    probe.skipped_today = done.size;
    probe.planned = todo.length;
    const results: ProbeResult[] = [];
    if (doCall && todo.length) {
      if (!deps.getAppToken || !deps.fetchFn || !deps.apiBase) return fail("probe_deps_missing", "token/fetch/apiBase");
      let token = "";
      try { token = await deps.getAppToken(); } catch (e) { return fail("probe_token_failed", e); }
      for (const t of todo) {
        const v = viewBySku.get(normSku(t.sku));
        const listingId = String(v?.listing_id ?? "");
        const keyword = primaryKeyword(v?.product_name);
        if (!/^\d+$/.test(listingId) || !keyword) { results.push({ sku: String(t.sku), listing_id: listingId, keyword, position: null, total: null, status: "error", detail: "no_listing_or_keyword" }); continue; }
        try {
          const res = await deps.fetchFn(buildProbeUrl(deps.apiBase, keyword), { headers: { Authorization: "Bearer " + token, Accept: "application/json", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US" } });
          probe.called = Number(probe.called) + 1;
          const text = await res.text();
          if (!res.ok) { results.push({ sku: String(t.sku), listing_id: listingId, keyword, position: null, total: null, status: "error", detail: "http " + res.status + ": " + short(text, 160) }); continue; }
          let parsed: unknown = null;
          try { parsed = JSON.parse(text); } catch { /* keep null */ }
          const pos = positionInResults(parsed, listingId);
          positions.set(normSku(t.sku), pos.position);
          results.push({ sku: String(t.sku), listing_id: listingId, keyword, position: pos.position, total: pos.total, status: "ok" });
        } catch (e) {
          results.push({ sku: String(t.sku), listing_id: listingId, keyword, position: null, total: null, status: "error", detail: short(e, 160) });
        }
      }
    }
    probe.results = results;
    const okRows = results.filter((r) => r.status === "ok");
    if (!deps.dryRun && okRows.length) {
      const imp = await service.from("brain_market_imports").insert({ source: PROBE_SOURCE, label: PROBE_KIND + " " + etDate, row_count: okRows.length, note: "plan 61 rank probe (Browse API search, read-only)" }).select("id").single();
      if (imp.error || !imp.data?.id) return fail("probe_import_failed", imp.error?.message ?? "no id");
      const rows = okRows.map((r) => ({ import_id: imp.data.id, source: PROBE_SOURCE, sku: r.sku, observed_on: etDate, raw: { kind: PROBE_KIND, keyword: r.keyword, position: r.position, total: r.total, listing_id: r.listing_id, searched_limit: PROBE_SEARCH_LIMIT } }));
      const ins = await service.from("brain_market_comps").insert(rows);
      if (ins.error) return fail("probe_store_failed", ins.error.message);
      probe.stored = rows.length;
    }
  }

  const queue = ranked.queue.map((t) => ({ ...t, listing_id: viewBySku.get(normSku(t.sku))?.listing_id ?? null, rank_position: positions.get(normSku(t.sku)) ?? null }));

  // --- propose-only decisions, deduped against open visibility rows
  const existRead = await service.from("brain_decisions").select("dedupe_key").eq("actor", VISIBILITY_ACTOR).in("status", ["proposed", "approved"]);
  if (existRead.error) return fail("visibility_decisions_read_failed", existRead.error.message);
  const existing = ((existRead.data || []) as { dedupe_key: string }[]).map((r) => r.dedupe_key);
  const sel = selectVisibilityDecisions(ranked.queue, viewBySku, positions, existing);

  let written = 0;
  const proposed: { sku: string; cause: string; decision_id: string | null; hint_for: unknown }[] = [];
  const skipped = [...sel.skipped];
  if (!deps.dryRun) {
    for (const d of sel.decisions) {
      try {
        const r = await deps.insertDecision(service, d);
        proposed.push({ sku: d.sku, cause: d.dedupe_key.split(":")[2], decision_id: r.id, hint_for: d.policy_flags.hint_for });
        written++;
      } catch (e) {
        skipped.push({ sku: d.sku, reason: "decision_failed: " + short(e, 120) });
      }
    }
  } else {
    for (const d of sel.decisions) proposed.push({ sku: d.sku, cause: d.dedupe_key.split(":")[2], decision_id: null, hint_for: d.policy_flags.hint_for });
  }

  const first = viewRows[0];
  return {
    http: 200,
    body: {
      ok: true, ...base,
      traffic_days: first?.traffic_days ?? 0, window_ok: first?.window_ok ?? false,
      bench_ctr: ranked.bench, listings: viewRows.length, refused: ranked.refused.map((r) => ({ sku: r.sku, reason: r.reason })),
      queue, probe, proposed, skipped, written, listing_write: false, bell: false,
    },
  };
}
