/**
 * KK Brain plan 63 (activity choices) phase 3 -- pure choice / quiet / live-row / snooze / under-$2 rules.
 * No imports at all (no Deno, URL, network or node:). Used by brain-ebay-pulse (store + season + advisor split),
 * brain-safe-act choice_preview / choice_confirm / choice_deny (_shared/brainChoice.ts) and
 * scripts/brain/63-activity-choices-p3-selftest.mjs. js/admin/brain/activityChoiceKind.js mirrors choiceKindFor.
 *
 * Never applies a marketplace write. Approve on a choice either routes to an existing confirm path (under-$2 is a
 * price_draft bell -> price_preview / price_confirm) or records the approval + deep link (season tilt hand-off,
 * propose-end, fillable parcel, advisor item). Deny = dismiss + a 14-day snooze key.
 */

export const SNOOZE_DAYS = 14;
const DAY_MS = 86_400_000;
export const LIVE_HISTORY_MAX = 10;
export const UNDER_TWO_CENTS = 200;
export const UNDER_TWO_MAX_ROWS = 10;
/** Price raise caps for the under-$2 proposal (README "Under $2": inside caps/floor). */
export const UNDER_TWO_MAX_RAISE_PCT = 15;
export const UNDER_TWO_MAX_RAISE_CENTS = 300;

const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const up = (v: unknown): string => str(v).toUpperCase();
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

// ---------------------------------------------------------------------------
// Snooze keys (README "Deny learn"): sku|lever, season|<slug>, advisor|<item_key>, parcel|<import_id>.
// ---------------------------------------------------------------------------

export function snoozeKey(sku: unknown, lever: unknown): string | null {
  const s = up(sku), l = str(lever).toLowerCase();
  return s && l ? s + "|" + l : null;
}
export function seasonSnoozeKey(slug: unknown): string | null {
  const s = str(slug).toLowerCase();
  return s ? "season|" + s + "|tilt" : null;
}
export function advisorSnoozeKey(itemKey: unknown): string | null {
  const s = str(itemKey).toLowerCase();
  return s ? "advisor|" + s : null;
}
export function parcelSnoozeKey(importId: unknown): string | null {
  const s = str(importId).toLowerCase();
  return s ? "parcel|" + s : null;
}

export type BellLike = {
  id?: string | null;
  dedupe_key?: string | null;
  theme?: string | null;
  severity?: string | null;
  sku?: string | null;
  title?: string | null;
  detail?: string | null;
  propose?: string | null;
  payload?: Record<string, unknown> | null;
  decision_id?: string | null;
  dismissed_at?: string | null;
  acted_at?: string | null;
};

/** The snooze key a Deny on this bell writes (and writers check). Null = nothing to snooze. */
export function snoozeKeyForBell(b: BellLike | null | undefined): string | null {
  if (!b) return null;
  const p = obj(b.payload);
  if (str(p.snooze_key)) return str(p.snooze_key);
  const kind = choiceKindFor(b);
  if (kind === "season_tilt") return seasonSnoozeKey(p.season_slug);
  if (kind === "advisor_item") return advisorSnoozeKey(p.item_key);
  if (kind === "parcel_receive" || kind === "parcel_fillable") return parcelSnoozeKey(p.parcel_import_id || "restock");
  const lever = str(p.lever) || str(p.choice_lever) || str(b.theme);
  return snoozeKey(b.sku || p.sku || p.code, kind || lever);
}

export type SnoozeRow = { snooze_key?: string | null; until?: string | number | null };

/** True while a snooze for key has until in the future. Unknown/blank key -> false. */
export function isSnoozed(key: string | null | undefined, snoozes: readonly SnoozeRow[] | null | undefined, nowMs: number): boolean {
  const k = str(key);
  if (!k) return false;
  for (const s of snoozes || []) {
    if (str(s?.snooze_key) !== k) continue;
    const u = typeof s.until === "number" ? s.until : Date.parse(String(s.until ?? ""));
    if (Number.isFinite(u) && u > nowMs) return true;
  }
  return false;
}

export function buildSnoozeRow(i: { key: string; lever?: string | null; sku?: string | null; decisionId?: string | null; createdBy?: string | null; nowMs: number; note?: string | null }) {
  const k = str(i.key);
  if (!k) throw new Error("brain_choice: snooze key is required");
  return {
    snooze_key: k,
    lever: i.lever ?? null,
    sku: i.sku ? up(i.sku) : null,
    until: new Date(i.nowMs + SNOOZE_DAYS * DAY_MS).toISOString(),
    decision_id: i.decisionId ?? null,
    created_by: i.createdBy ?? null,
    note: i.note ?? "Denied by Justin on Activity",
    updated_at: new Date(i.nowMs).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Choice kinds (README choices). Everything else keeps its existing confirm (or none).
// ---------------------------------------------------------------------------

export type ChoiceKind = "under_2" | "season_tilt" | "propose_end" | "parcel_receive" | "parcel_fillable" | "advisor_item";
export const CHOICE_KINDS: readonly ChoiceKind[] = ["under_2", "season_tilt", "propose_end", "parcel_receive", "parcel_fillable", "advisor_item"];

export function choiceKindFor(b: BellLike | null | undefined): ChoiceKind | null {
  if (!b) return null;
  const p = obj(b.payload);
  const ck = str(p.choice_kind);
  if ((CHOICE_KINDS as readonly string[]).includes(ck)) return ck as ChoiceKind;
  if (p.status_event === true) return null;
  const t = str(b.theme);
  if (t === "season_tilt") return "season_tilt";
  if (t === "parcel_not_received") return "parcel_receive";
  if (t === "restock" && str(b.severity) === "action") return "parcel_fillable";
  if (t === "revive" && (str(p.kind) === "propose_end" || /propose[-_ ]?end/i.test(str(p.step) + " " + str(p.item_id)))) return "propose_end";
  if (t === "advisor" && str(p.item_key)) return "advisor_item";
  return null;
}

/** What Approve does for a kind. under_2 runs the existing price_draft preview/confirm; parcel_receive has no Approve. */
export function choiceApproveRoute(kind: ChoiceKind | null): "price_confirm" | "record" | "receive_link" | null {
  if (!kind) return null;
  if (kind === "under_2") return "price_confirm";
  if (kind === "parcel_receive") return "receive_link";
  return "record";
}

/** Deep link shown after Approve (or as Receive). Never an end/withdraw call; the person acts there. */
export function choiceDeepLink(kind: ChoiceKind | null, b: BellLike | null | undefined): string | null {
  const p = obj(b?.payload);
  if (kind === "propose_end") {
    const lid = str(p.listing_id || p.ebay_listing_id);
    return lid ? "https://www.ebay.com/sh/lst/active?q=" + encodeURIComponent(lid) : "https://www.ebay.com/sh/lst/active";
  }
  if (kind === "parcel_receive") {
    const id = str(p.parcel_import_id);
    return "/pages/admin/parcel-receive.html" + (id ? "?parcel_import_id=" + encodeURIComponent(id) : "");
  }
  if (kind === "parcel_fillable") return "/pages/admin/parcelImports.html#parcelPlanner";
  if (kind === "season_tilt") return "/pages/admin/seasons.html";
  if (kind === "advisor_item") return str(p.url).startsWith("/") && !str(p.url).startsWith("//") ? str(p.url) : "/pages/admin/brain.html#advisor";
  return null;
}

export type ChoicePlan =
  | { ok: false; reason: string }
  | {
    ok: true;
    kind: ChoiceKind;
    route: "record";
    decision_to: "approved";
    marketplace_write: false;
    spend: false;
    deep_link: string | null;
    preview: Record<string, unknown>;
    bell_patch: Record<string, unknown>;
  };

/**
 * Pure plan for choice_preview / choice_confirm on a "record" kind. The preview and confirm share this plan; confirm
 * only moves the decision to approved and stamps acted_at + payload.approved (no listing, ad, order or settings write).
 */
export function planChoiceApprove(b: BellLike | null | undefined, nowIso: string): ChoicePlan {
  if (!b || !str(b.id)) return { ok: false, reason: "notification_missing" };
  if (b.dismissed_at || b.acted_at) return { ok: false, reason: "already_handled" };
  const kind = choiceKindFor(b);
  if (!kind) return { ok: false, reason: "not_a_choice" };
  const route = choiceApproveRoute(kind);
  if (route === "price_confirm") return { ok: false, reason: "use_price_confirm" };
  if (route === "receive_link") return { ok: false, reason: "receive_in_parcel_import" };
  const p = obj(b.payload);
  const link = choiceDeepLink(kind, b);
  let preview: Record<string, unknown> = { kind, title: b.title ?? null };
  if (kind === "season_tilt") {
    const proposals = Array.isArray(p.proposals) ? p.proposals as Record<string, unknown>[] : [];
    preview = {
      kind, season_slug: p.season_slug ?? null, state: p.state ?? null,
      would_hand_off: proposals.map((x) => ({ kind: x?.kind ?? null, title: x?.title ?? null, target_plans: x?.target_plans ?? [] })),
      listings_written_by_this_step: 0,
      note: "Approve records the tilt and hands it to the existing plan 49 / 15 / 53 paths. Nothing is written to eBay here.",
    };
  } else if (kind === "propose_end") {
    preview = { kind, sku: b.sku ?? null, note: "Approve does not end the listing. End it yourself on eBay from the link.", auto_end: false };
  } else if (kind === "parcel_fillable") {
    preview = { kind, cash_usd: obj(p.totals).cash_usd ?? null, lines: Array.isArray(p.lines) ? p.lines.length : null, spend: false, note: "Approve marks the list approved. Order by hand in Parcel Planner; Brain never orders." };
  } else if (kind === "advisor_item") {
    const gate = p.gate_raise === true;
    preview = { kind, item_key: p.item_key ?? null, gate_raise: gate, note: gate ? "Gate raise: sentence only, nothing is written to settings." : "Approve marks it accepted and opens the owning page." };
  }
  return {
    ok: true, kind, route: "record", decision_to: "approved", marketplace_write: false, spend: false, deep_link: link, preview,
    bell_patch: { acted_at: nowIso, payload: { ...p, approved: { at: nowIso, kind, deep_link: link } } },
  };
}

// ---------------------------------------------------------------------------
// Quiet writers (README "Writers to quiet"): leftover Pulse notes for levers that are already automatic.
//   drop   -> not stored at all (fire-sale candidates, shop-wide multi-buy, shop-wide under-$2, ads-at-0 note)
//   status -> stored as a status/happened bell with NO proposed decision (revive routing, qty mismatch,
//             coupon counts, restock nothing-fillable)
// ---------------------------------------------------------------------------

export type QuietAction = "drop" | "status" | null;

export function quietActionFor(item: { id?: string | null; theme?: string | null; severity?: string | null } | null | undefined): QuietAction {
  if (!item) return null;
  const id = str(item.id), theme = str(item.theme);
  if (id.startsWith("site-fire-sale-")) return "drop";
  if (id === "multi-buy-low" || id === "multi-buy-ok" || id === "multi-buy-gap") return "drop";
  if (id === "soft-profit-batch") return "drop";
  if (id.startsWith("ads-oos-")) return "drop";
  if (theme === "revive" && !/propose[-_]?end/i.test(id)) return "status";
  if (id.startsWith("stock-over-live-") || id.startsWith("stock-oos-live-") || id === "stock-raise-summary") return "status";
  if (id === "site-coupon-usage") return "status";
  if (theme === "restock" && str(item.severity) !== "action") return "status";
  return null;
}

export type NotificationRowLike = BellLike & { dedupe_key: string; created_for_date?: string | null };

/** Split store rows: proposals (get a decision), status rows (bell only, status_event) and dropped ids. */
export function applyQuiet<T extends NotificationRowLike>(rows: readonly T[]): { proposals: T[]; status: T[]; dropped: string[] } {
  const proposals: T[] = [], status: T[] = [], dropped: string[] = [];
  for (const r of rows) {
    const p = obj(r.payload);
    const a = quietActionFor({ id: str(p.item_id) || r.dedupe_key, theme: r.theme, severity: r.severity });
    if (a === "drop") { dropped.push(r.dedupe_key); continue; }
    if (a === "status") {
      status.push({ ...r, payload: { ...p, status_event: true, propose_only: true, quiet: "auto_lever" } });
      continue;
    }
    proposals.push(r);
  }
  return { proposals, status, dropped };
}

// ---------------------------------------------------------------------------
// One live row per issue_key (README "One live row"): a later day updates the open row.
// ---------------------------------------------------------------------------

/** Issue key for a store row: payload.item_id (else the dedupe key minus a leading date). */
export function issueKeyForRow(r: { dedupe_key?: string | null; payload?: Record<string, unknown> | null }): string | null {
  const p = obj(r.payload);
  const id = str(p.issue_key) || str(p.item_id) || str(r.dedupe_key);
  const s = id.replace(/^\d{4}-\d{2}-\d{2}[^:]*:/, "").trim();
  return s || null;
}

export type LiveIssue = {
  issue_key: string;
  decision_id: string;
  notification_id?: string | null;
  title?: string | null;
  detail?: string | null;
  payload?: Record<string, unknown> | null;
  ts?: string | null;
};

export type LiveUpdate<T> = {
  row: T;
  issue_key: string;
  decision_id: string;
  notification_id: string | null;
  bell_patch: Record<string, unknown>;
  decision_patch: Record<string, unknown>;
};

/** Prior value entry kept in payload.history (newest first, capped). Expand shows it. */
export function historyEntry(prev: { title?: string | null; detail?: string | null; ts?: string | null; payload?: Record<string, unknown> | null }) {
  return { at: prev.ts ?? null, title: prev.title ?? null, detail: prev.detail ?? null };
}

/**
 * rows with a live open issue -> updates (same decision + bell, new title/detail/metrics/ts, history appended);
 * everything else -> inserts. Rows that only differ by date never mint a second live proposal.
 */
export function planLiveIssueWrites<T extends NotificationRowLike>(rows: readonly T[], live: ReadonlyMap<string, LiveIssue>, nowIso: string): { inserts: T[]; updates: LiveUpdate<T>[] } {
  const inserts: T[] = [], updates: LiveUpdate<T>[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const ik = issueKeyForRow(r);
    if (ik && seen.has(ik)) continue;
    if (ik) seen.add(ik);
    const cur = ik ? live.get(ik) : undefined;
    if (!ik || !cur) { inserts.push(r); continue; }
    const prevPayload = obj(cur.payload);
    const prevHist = Array.isArray(prevPayload.history) ? prevPayload.history as unknown[] : [];
    const changed = str(cur.title) !== str(r.title) || str(cur.detail) !== str(r.detail);
    const history = changed ? [historyEntry(cur), ...prevHist].slice(0, LIVE_HISTORY_MAX) : prevHist.slice(0, LIVE_HISTORY_MAX);
    const payload = { ...obj(r.payload), history, live_since: prevPayload.live_since ?? cur.ts ?? null, last_seen: nowIso };
    updates.push({
      row: r,
      issue_key: ik,
      decision_id: cur.decision_id,
      notification_id: cur.notification_id ?? null,
      bell_patch: { title: r.title ?? null, detail: r.detail ?? null, propose: r.propose ?? null, payload, created_for_date: r.created_for_date ?? null, created_at: nowIso },
      decision_patch: { ts: nowIso, proposal: r.title ?? null, rationale: r.detail ?? null, metrics_before: { severity: r.severity ?? null, item_id: ik, history_count: history.length } },
    });
  }
  return { inserts, updates };
}

/** Drop rows whose snooze key is live (writers skip snoozed keys). */
export function filterSnoozed<T extends NotificationRowLike>(rows: readonly T[], snoozes: readonly SnoozeRow[] | null | undefined, nowMs: number): { kept: T[]; snoozed: string[] } {
  const kept: T[] = [], snoozed: string[] = [];
  for (const r of rows) {
    if (isSnoozed(snoozeKeyForBell(r), snoozes, nowMs)) snoozed.push(r.dedupe_key);
    else kept.push(r);
  }
  return { kept, snoozed };
}

// ---------------------------------------------------------------------------
// Under $2 (README "Under $2"): one proposed row per weak SKU, confirm step, never auto-applied.
// ---------------------------------------------------------------------------

export type UnderTwoSku = {
  sku: string;
  product_id: string | null;
  orders: number;
  avg_profit_cents: number;
  price_cents: number | null;
  ad_pct: number | null;
  /** Break-even price at the CURRENT ad rate (brainPriceFloor minPriceForProfit, cents). */
  floor_cents: number | null;
  /** Price that would earn ~$2 at the current ad rate (cents). */
  bar_price_cents: number | null;
  do_not_list?: boolean | null;
  frozen?: boolean | null;
};

export type UnderTwoChoice = {
  lever: "ebay_ads" | "ebay_price";
  before: Record<string, number>;
  target: Record<string, number>;
  current_profit_cents: number;
  expected_profit_cents: number;
  floor_cents: number | null;
};

/** Cut ads first when an ad is on (cheapest, instant undo); else raise price inside caps and above the floor. */
export function underTwoChoice(s: UnderTwoSku): UnderTwoChoice | null {
  const cur = Math.round(s.avg_profit_cents);
  const price = num(s.price_cents);
  const ad = num(s.ad_pct);
  if (price === null || price <= 0) return null;
  if (ad !== null && ad > 0) {
    const gain = Math.round(price * ad / 100);
    return { lever: "ebay_ads", before: { ad_pct: ad }, target: { ad_pct: 0 }, current_profit_cents: cur, expected_profit_cents: cur + gain, floor_cents: num(s.floor_cents) };
  }
  const bar = num(s.bar_price_cents);
  const cap = Math.min(Math.round(price * (1 + UNDER_TWO_MAX_RAISE_PCT / 100)), price + UNDER_TWO_MAX_RAISE_CENTS);
  let target = bar !== null && bar > price ? Math.min(bar, cap) : null;
  if (target === null) return null;
  const floor = num(s.floor_cents);
  if (floor !== null && target < floor) return null;
  target = Math.ceil(target / 100) * 100 - 1; // .99 ending, never below the computed target - 1c
  if (target <= price) return null;
  if (target > cap) target = Math.floor((cap + 1) / 100) * 100 - 1; // stay inside the cap, keep the .99 ending
  if (target <= price || (floor !== null && target < floor)) return null;
  const keep = 1 - 0.1325; // eBay FVF share kept on the raise
  return { lever: "ebay_price", before: { price_cents: price }, target: { price_cents: target }, current_profit_cents: cur, expected_profit_cents: cur + Math.round((target - price) * keep), floor_cents: floor };
}

/** Pulse items (theme price_draft so the existing price_preview / price_confirm runs on Approve). */
export function buildUnderTwoItems(skus: readonly UnderTwoSku[], snoozes: readonly SnoozeRow[] | null | undefined, nowMs: number) {
  const out: Array<{ id: string; theme: "price_draft"; severity: "warn"; sku: string; title: string; detail: string; propose: string; proposeOnly: false; payload: Record<string, unknown> }> = [];
  const sorted = [...skus].filter((s) => s && str(s.sku) && s.avg_profit_cents < UNDER_TWO_CENTS)
    .sort((a, b) => a.avg_profit_cents - b.avg_profit_cents || up(a.sku).localeCompare(up(b.sku)));
  for (const s of sorted) {
    if (out.length >= UNDER_TWO_MAX_ROWS) break;
    if (s.do_not_list !== false || s.frozen === true || !str(s.product_id)) continue;
    const key = snoozeKey(s.sku, "under_2");
    if (isSnoozed(key, snoozes, nowMs)) continue;
    const c = underTwoChoice(s);
    if (!c) continue;
    // 2026-12-22 (Justin): under-$2 ad cuts are applied automatically by the nightly price_offer_optimize settle step
    // (runAdCutDrafts, after any open title/price test closes), so they no longer become manual Needs Me cards.
    if (c.lever === "ebay_ads") continue;
    const usd = (n: number) => (n < 0 ? "-$" : "$") + (Math.abs(n) / 100).toFixed(2);
    const change = c.lever === "ebay_ads" ? "cut ads " + c.before.ad_pct + "% -> 0%" : "raise price " + usd(c.before.price_cents) + " -> " + usd(c.target.price_cents);
    out.push({
      id: "under-2-" + up(s.sku),
      theme: "price_draft",
      severity: "warn",
      sku: up(s.sku),
      title: up(s.sku) + " earns " + usd(c.current_profit_cents) + " per eBay sale (under ~$2)",
      detail: s.orders + " finance-complete order(s) in 14d averaged " + usd(c.current_profit_cents) + ". Proposed: " + change + ", expected ~" + usd(c.expected_profit_cents) + " per sale.",
      propose: "Approve runs the normal price/ads preview, then Confirm applies it (kill switch, caps and floor re-checked). Deny snoozes " + up(s.sku) + " for 14 days.",
      proposeOnly: false,
      payload: {
        choice_kind: "under_2",
        lever: c.lever,
        product_id: s.product_id,
        sku: up(s.sku),
        before: c.before,
        target: c.target,
        current_profit_cents: c.current_profit_cents,
        expected_profit_cents: c.expected_profit_cents,
        floor_cents: c.floor_cents,
        orders_14d: s.orders,
        snooze_key: key,
        auto_apply: false,
        undo: c.lever === "ebay_ads" ? "Undo from the Acts tab puts the old ad rate back." : "Undo from the Acts tab puts the old price back.",
      },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Advisor digest split (README "Advisor"): one Needs-me row per suggestion.
// ---------------------------------------------------------------------------

export type AdvisorItem = { item_key: string; text: string; section: string | null; gate_raise: boolean; url: string | null };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);

/** suggestions jsonb (array of strings or {text|title|suggestion, section, key, url}) -> items. Body fallback: "- " lines. */
export function splitAdvisorSuggestions(suggestions: unknown, body?: unknown): AdvisorItem[] {
  const out: AdvisorItem[] = [];
  const seen = new Set<string>();
  const push = (text: string, section: string | null, key?: string, url?: string | null) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t) return;
    const sec = section ? section.trim().toLowerCase() : null;
    const k = key && str(key) ? slug(str(key)) : slug((sec ? sec + "-" : "") + t);
    if (!k || seen.has(k)) return;
    seen.add(k);
    const gate = /gate/i.test(sec || "") || /\bgate\b/i.test(t);
    out.push({ item_key: k, text: t.slice(0, 400), section: sec, gate_raise: gate, url: url && url.startsWith("/") && !url.startsWith("//") ? url : null });
  };
  if (Array.isArray(suggestions) && suggestions.length) {
    for (const s of suggestions) {
      if (typeof s === "string") push(s, null);
      else if (s && typeof s === "object") {
        const o = s as Record<string, unknown>;
        push(str(o.text || o.title || o.suggestion || o.summary), str(o.section) || null, str(o.key || o.item_key) || undefined, str(o.url) || null);
      }
    }
    return out;
  }
  let section: string | null = null;
  for (const line of String(body ?? "").split(/\r?\n/)) {
    const l = line.trim();
    const h = /^([A-Z][A-Z /&]+?)\s*(\(.*\))?$/.exec(l);
    if (h) { section = h[1].trim(); continue; }
    const m = /^-\s+(.+)$/.exec(l);
    if (m && section && /^(PROCESS|TOOLS|GATE RAISES|WHAT WORKED)/.test(section) && /\b(make|do|keep|consider|suggest|batch|hold|add|try|review)\b/i.test(m[1])) push(m[1], section);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Season: one live row per season slug (issue key season|<slug>), Deny snoozes it.
// ---------------------------------------------------------------------------

export function seasonIssueKey(slugValue: unknown): string | null {
  const s = str(slugValue).toLowerCase();
  return s ? "season|" + s : null;
}
