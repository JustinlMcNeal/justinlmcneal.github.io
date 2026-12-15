/**
 * Brain Activity tab (brain/56-brain-activity-log phase 3).
 * One read-only timeline from v_brain_activity: proposals, Justin approve/deny,
 * writes, offers, experiments, revive items, notices. Filters, color by action
 * type, status chips, expand for plain-English before/after (phase 7) + rationale + links. 50 per page.
 * Phase 8: SKU in the meta line links to the channel listing when resolvable.
 * Phase 9: confirmable proposals get Approve / Deny on the row, reusing the bell's brain-safe-act
 * preview/confirm modes and bell dismiss. No other writes. Copy comes from activityCopy.js (pure).
 * Phase 13: soft-refetch page 1 every 30s while #activity is open and the browser tab is visible
 * (brainSoftRefresh.js); keeps filters, open rows and scroll. Supabase reads only, no AI.
 */

import { describe, beforeAfterLines, parseMaybeJson, skuListingUrl, holdInfo } from "./activityCopy.js";
import { thumbsHtml } from "./activityThumbs.js";
import { renderEmpty, renderWaits } from "./empty.js";
import { startSoftRefresh } from "./brainSoftRefresh.js";
import { ACTIVITY_FOCUS_EVENT, focusFilters, takeActivityFocus } from "./brainJump.js";

export const PAGE = 50;
export const VIEW = "v_brain_activity";
const COLS = "activity_id, ts, kind, action_type, lever, status, sku, platform, department, specialist, " +
  "source, actor_raw, title_raw, detail_raw, rationale, before_data, after_data, decision_id, ref_id, " +
  "link_url, is_noise, needs_attention, is_test";

export const KINDS = ["proposal", "approval", "write", "offer", "experiment", "revive", "notice"];
export const DEPARTMENTS = ["Inventory/Parcel", "Listings", "Merch/Pricing", "Marketing", "Support",
  "Advisor", "Pulse/Analytics", "Smojo"];
export const SOURCES = ["auto", "confirm", "cron", "justin"];
/** Status chip -> raw statuses (mirrors activityCopy STATUS_CHIP). */
export const STATUS_GROUPS = {
  ok: ["applied", "acted", "sent", "active", "approved"],
  failed: ["failed"],
  reverted: ["undone", "reverted"],
  denied: ["dismissed", "cancelled", "denied"],
  pending: ["proposed", "previewed", "inconclusive"],
};

const KIND_LABEL = {
  proposal: "Proposal", approval: "Approve/deny", write: "Write", offer: "Offer",
  experiment: "Experiment", revive: "Revive", notice: "Notice",
};
const COLOR_CLASS = {
  amber: "border-l-amber-500", violet: "border-l-violet-500", green: "border-l-emerald-600",
  blue: "border-l-sky-600", teal: "border-l-teal-600", orange: "border-l-orange-500", gray: "border-l-gray-400",
};
const DOT_CLASS = {
  amber: "bg-amber-500", violet: "bg-violet-500", green: "bg-emerald-600",
  blue: "bg-sky-600", teal: "bg-teal-600", orange: "bg-orange-500", gray: "bg-gray-400",
};
const CHIP_CLASS = {
  ok: "bg-emerald-100 text-emerald-800", failed: "bg-red-100 text-red-800",
  reverted: "bg-orange-100 text-orange-800", denied: "bg-gray-200 text-gray-700",
  pending: "bg-amber-100 text-amber-800", info: "bg-gray-100 text-gray-700",
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

/** YYYY-MM-DD in America/New_York, offset by days. */
export function etDateKey(d = new Date(), addDays = 0) {
  const t = new Date(d.getTime() + addDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(t);
}

/** Owner default: last 7 days, hide noise and test rows, all statuses. */
export function defaultFilters(now = new Date()) {
  return {
    kind: "", department: "", status: "", source: "", sku: "",
    from: etDateKey(now, -7), to: "", noise: false, test: false, attention: false,
  };
}

/** ET midnight of a YYYY-MM-DD as ISO (approximate ET offset is fine for a filter). */
function etStartIso(key) {
  const d = new Date(key + "T00:00:00-05:00");
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Apply filters to a PostgREST query builder. Exported for the offline selftest. */
export function applyFilters(q, f) {
  let x = q;
  if (f.kind) x = x.eq("kind", f.kind);
  if (f.department) x = x.eq("department", f.department);
  if (f.source) x = x.eq("source", f.source);
  if (f.status && STATUS_GROUPS[f.status]) x = x.in("status", STATUS_GROUPS[f.status]);
  const sku = String(f.sku || "").trim().replace(/[%,()]/g, "");
  if (sku) x = x.ilike("sku", "%" + sku + "%");
  const from = f.from ? etStartIso(f.from) : null;
  if (from) x = x.gte("ts", from);
  if (f.to) {
    const end = new Date(f.to + "T00:00:00-05:00");
    if (!Number.isNaN(end.getTime())) x = x.lt("ts", new Date(end.getTime() + 86400000).toISOString());
  }
  if (!f.noise) x = x.eq("is_noise", false);
  if (!f.test) x = x.eq("is_test", false);
  if (f.attention) x = x.eq("needs_attention", true);
  return x;
}

/** Phase 8: cheap read of products by SKU (code) for slug / eBay id. Best-effort; {} on any error. */
export async function loadProducts(sb, rows) {
  const skus = [...new Set((rows || []).map((r) => String(r?.sku || "").trim()).filter(Boolean))];
  if (!skus.length) return {};
  try {
    const { data, error } = await sb.from("products").select("code, slug, ebay_listing_id").in("code", skus);
    if (error || !Array.isArray(data)) return {};
    const map = {};
    for (const p of data) if (p?.code) map[p.code] = p;
    return map;
  } catch {
    return {};
  }
}

/** One page of rows. Asks for PAGE+1 to know if there is more. */
export async function loadPage(sb, f, offset = 0) {
  const q = applyFilters(sb.from(VIEW).select(COLS), f)
    .order("ts", { ascending: false })
    .range(offset, offset + PAGE);
  const { data, error } = await q;
  if (error) return { rows: [], more: false, error };
  const rows = Array.isArray(data) ? data : [];
  return { rows: rows.slice(0, PAGE), more: rows.length > PAGE, error: null };
}

function fmtTs(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }) + " ET";
}

/** Plain-English Before/After (phase 7): escaped field lines, never a JSON dump. */
function changeBlock(row) {
  const { mode, lines } = beforeAfterLines(row);
  if (!lines.length) return "";
  const head = mode === "diff" ? "What changed" : mode === "before" ? "Before" : "Details";
  return '<div><p class="text-[11px] font-bold uppercase text-gray-500">' + esc(head) + "</p>" +
    '<ul class="mt-0.5 space-y-0.5 rounded bg-gray-50 p-2 text-xs text-gray-800">' +
    lines.map((l) => '<li class="break-words">' + esc(l) + "</li>").join("") + "</ul></div>";
}

function safeUrl(u) {
  return /^https:\/\//i.test(String(u || "")) ? String(u) : "";
}

/** One feed line + expand. Every string escaped. */
export function rowHtml(row, product, choice, cs, noChoice) {
  const d = describe(row);
  const kind = String(row.kind || "");
  const skuUrl = row.sku ? skuListingUrl(row, product) : "";
  const skuHtml = row.sku ? (skuUrl
    ? '<a class="underline text-sky-700" href="' + esc(skuUrl) + '" target="_blank" rel="noopener" title="Open listing">' + esc(row.sku) + "</a>"
    : esc(row.sku)) : "";
  const meta = [esc(fmtTs(row.ts)), esc(d.actor), skuHtml, esc(row.platform), esc(row.source)].filter(Boolean).join(" · ");
  const link = safeUrl(row.link_url);
  const links = [
    link && link !== skuUrl ? '<a class="underline text-sky-700" href="' + esc(link) + '" target="_blank" rel="noopener">Open listing / offer</a>' : "",
    row.decision_id ? '<span class="text-gray-600">Decision ' + esc(row.decision_id) + "</span>" : "",
  ].filter(Boolean).join(" · ");
  const raw = [row.lever ? "lever " + row.lever : "", row.action_type ? "type " + row.action_type : "",
    row.status ? "status " + row.status : "", row.actor_raw ? "actor " + row.actor_raw : ""].filter(Boolean).join(" · ");
  return (
    '<li class="kk-activity-row rounded-lg border border-gray-200 border-l-4 ' + (COLOR_CLASS[d.color] || COLOR_CLASS.gray) +
    ' bg-white" data-kind="' + esc(kind) + '" data-chip="' + esc(d.chip) + '">' +
    '<details><summary class="cursor-pointer list-none p-2.5">' +
    '<div class="flex items-start gap-2">' +
    '<span class="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ' + (DOT_CLASS[d.color] || DOT_CLASS.gray) + '" title="' + esc(KIND_LABEL[kind] || kind) + '"></span>' +
    '<div class="min-w-0 flex-1">' +
    '<p class="text-sm font-semibold text-gray-900 break-words">' + esc(d.title) + "</p>" +
    (d.summary ? '<p class="text-xs text-gray-700 break-words">' + esc(d.summary) + "</p>" : "") +
    '<p class="mt-0.5 text-[11px] text-gray-500 break-words">' + meta + "</p>" +
    choiceHtml(choice, cs) +
    (choice ? "" : noChoiceHtml(noChoice)) +
    "</div>" +
    '<span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ' + (CHIP_CLASS[d.chip] || CHIP_CLASS.info) + '">' + esc(d.chip) + "</span>" +
    "</div></summary>" +
    '<div class="space-y-2 border-t border-gray-100 p-2.5">' +
    '<p class="text-[11px] text-gray-600 break-words">' + esc(KIND_LABEL[kind] || kind) + " · " + esc(d.department) +
    (d.specialist ? " · " + esc(d.specialist) : "") + (row.needs_attention ? " · needs attention" : "") + "</p>" +
    (d.hold ? '<p class="text-xs text-gray-800 break-words"><b>On hold, not a choice:</b> ' + esc(d.hold.purpose) + "</p>" : "") +
    (row.rationale ? '<p class="text-xs text-gray-800 break-words"><b>Why:</b> ' + esc(row.rationale) + "</p>" : "") +
    (row.detail_raw && row.detail_raw !== d.summary && !parseMaybeJson(row.detail_raw) ? '<p class="text-xs text-gray-700 break-words">' + esc(row.detail_raw) + "</p>" : "") +
    changeBlock(row) + thumbsHtml(row) +
    (links ? '<p class="text-xs">' + links + "</p>" : "") +
    (raw ? '<p class="text-[10px] text-gray-400 break-words">' + esc(raw) + "</p>" : "") +
    "</div></details></li>"
  );
}

/* ── Phase 9: inline Approve / Deny ───────────────────────────────────
 * Reuses the bell: same brain_notifications row, same brain-safe-act preview/confirm modes
 * (adminNav run*Preview / run*Confirm), same dismiss (dismissed_at). No second approval system.
 * Which rows: open bell item with a confirm step (crewMobile hasConfirmStep). Never propose_only holds. */

/** Linked bell row: notice rows carry the notification id as ref_id; proposals link by decision_id. */
export function notifFor(row, notifs) {
  if (!row || !notifs) return null;
  if (row.kind === "notice" && row.ref_id != null) return notifs.byId[String(row.ref_id)] || null;
  if (row.kind === "proposal" && row.decision_id != null) return notifs.byDecision[String(row.decision_id)] || null;
  return null;
}

/** { nid, theme } when the row gets Approve/Deny, else null. hasConfirm = crewMobile hasConfirmStep. */
export function choiceFor(row, notif, hasConfirm) {
  if (!row || !notif || typeof hasConfirm !== "function") return null;
  if (holdInfo(row)) return null; // phase 10: holds / info rows are never a choice
  if (notif.dismissed_at || notif.acted_at) return null;
  if (row.kind === "proposal" && String(row.status || "").toLowerCase() !== "proposed") return null;
  const p = notif.payload && typeof notif.payload === "object" ? notif.payload : {};
  if (p.propose_only === true || p.apply === false || notif.theme === "bundle_listing_hold") return null;
  if (!hasConfirm(notif)) return null;
  return { nid: String(notif.id), theme: String(notif.theme || "") };
}

/**
 * Plain-English reason an open proposal row has no Approve/Deny, else "".
 * notifsLoaded = the bell read finished (false while unknown, so no wrong chip).
 */
export function noChoiceReason(row, notif, hasConfirm, notifsLoaded = true) {
  if (!row || row.kind !== "proposal" || String(row.status || "").toLowerCase() !== "proposed") return "";
  if (choiceFor(row, notif, hasConfirm)) return "";
  if (row.is_test === true) return "Test row, nothing to approve";
  if (!notifsLoaded) return "Couldn't check the bell for an approval, reload the page";
  if (/^Experiment /.test(String(row.title_raw || ""))) return "Experiment record, nothing to approve";
  const hold = holdInfo(row);
  if (hold && !notif) return hold.type === "bundle_hold" ? "On hold until fixed, nothing to approve" : "Info only, nothing to approve";
  if (!notif) return row.decision_id == null ? "Info only, nothing to approve" : "No open approval item in the bell, nothing to approve";
  const p = notif.payload && typeof notif.payload === "object" ? notif.payload : {};
  if (p.kind === "bundle_listing_hold" || p.kind === "listing_create_hold" || notif.theme === "bundle_listing_hold") return "On hold until fixed, nothing to approve";
  if (p.propose_only === true || p.apply === false) return "Info only, nothing to approve";
  if (typeof hasConfirm === "function" && !hasConfirm(notif)) return "Info only, nothing to approve";
  return "Info only, nothing to approve";
}

export function noChoiceHtml(reason) {
  if (!reason) return "";
  return '<p class="mt-1.5"><span class="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600" data-activity-no-choice>' + esc(reason) + "</span></p>";
}
/** Bell preview body (mirrors adminNav). null = theme has no preview (bundle); {error} = incomplete draft. */
export function previewBody(n) {
  const p = n?.payload && typeof n.payload === "object" ? n.payload : {};
  if (n?.theme === "stock_sync") return { mode: "preview", notification_id: n.id };
  if (n?.theme === "listing_draft") {
    if (!p.product_id || !p.lever || typeof p.after_text !== "string" || !p.after_text) return { error: "listing_draft_incomplete" };
    const b = { mode: "listing_preview", product_id: p.product_id, lever: p.lever, after_text: p.after_text };
    if (p.is_test === true) b.is_test = true;
    return b;
  }
  if (n?.theme === "price_draft") {
    const t = p.target && typeof p.target === "object" ? p.target : {};
    const b = { mode: "price_preview", product_id: p.product_id, lever: p.lever };
    if (p.lever === "ebay_price") b.price_cents = t.price_cents;
    else if (p.lever === "ebay_ads") b.ad_pct = t.ad_pct;
    else if (p.lever === "best_offer") b.best_offer = t.best_offer;
    const v = p.lever === "ebay_price" ? b.price_cents : p.lever === "ebay_ads" ? b.ad_pct : b.best_offer;
    if (!p.product_id || v === null || v === undefined || v === "") return { error: "price_draft_incomplete" };
    if (p.current_best_offer && typeof p.current_best_offer === "object") b.current_best_offer = p.current_best_offer;
    if (p.bundle_profit !== null && p.bundle_profit !== undefined && Number.isFinite(Number(p.bundle_profit))) b.bundle_profit = Number(p.bundle_profit);
    if (p.is_test === true) b.is_test = true;
    return b;
  }
  return null;
}

/** True when a preview response is the one the bell accepts for that theme. */
export function previewOk(n, res) {
  if (!res || !res.ok) return false;
  if (n?.theme === "stock_sync") return res.mode === "preview";
  if (n?.theme === "listing_draft") return res.mode === "listing_preview" && res.kind === "text" && Boolean(res.notification_id);
  if (n?.theme === "price_draft") return res.mode === "price_preview" && Boolean(res.notification_id);
  return false;
}

/** Bell confirm body. Listing/price confirm the notification id the preview returned. */
export function confirmBody(n, preview) {
  const id = (preview && preview.notification_id) || n?.id;
  if (n?.theme === "stock_sync") return { mode: "confirm", notification_id: n.id };
  if (n?.theme === "listing_draft") return { mode: "listing_confirm", notification_id: id };
  if (n?.theme === "price_draft") return { mode: "price_confirm", notification_id: id };
  if (n?.theme === "bundle_draft") {
    const k = n.payload && n.payload.kind;
    if (k === "new_pack") return { mode: "bundle_confirm_create", notification_id: n.id };
    if (k === "buy2_discount") return { mode: "bundle_confirm_discount", notification_id: n.id };
  }
  return null;
}

/** One cheap read: bell rows linked to this page (notice ref_id or open proposal decision_id). */
export async function loadNotifs(sb, rows) {
  const out = { byId: {}, byDecision: {} };
  const ids = [...new Set((rows || []).filter((r) => r?.kind === "notice" && r.ref_id != null).map((r) => String(r.ref_id)))];
  const dids = [...new Set((rows || []).filter((r) => r?.kind === "proposal" && r.decision_id != null &&
    String(r.status || "").toLowerCase() === "proposed").map((r) => String(r.decision_id)))];
  const clean = (a) => a.filter((v) => /^[A-Za-z0-9-]+$/.test(v));
  const parts = [];
  if (clean(ids).length) parts.push("id.in.(" + clean(ids).join(",") + ")");
  if (clean(dids).length) parts.push("decision_id.in.(" + clean(dids).join(",") + ")");
  if (!parts.length) return out;
  try {
    const { data, error } = await sb.from("brain_notifications")
      .select("id, theme, sku, payload, decision_id, dismissed_at, acted_at").or(parts.join(","));
    if (error || !Array.isArray(data)) { out.failed = true; return out; }
    for (const n of data) {
      if (!n || n.id == null) continue;
      out.byId[String(n.id)] = n;
      if (n.decision_id != null && !n.dismissed_at && !n.acted_at) out.byDecision[String(n.decision_id)] = n;
    }
  } catch { out.failed = true; /* buttons just do not show */ }
  return out;
}

const BTN = "inline-flex min-h-[44px] min-w-[88px] items-center justify-center rounded-lg px-3 text-sm font-bold active:opacity-80 disabled:opacity-50";

/** Approve/Deny strip for the summary line. cs = { phase, msg }. */
export function choiceHtml(choice, cs) {
  if (!choice) return "";
  const st = cs || { phase: "idle" };
  const busy = st.phase === "loading";
  const done = st.phase === "done";
  const msgCls = st.phase === "error" ? "text-red-700" : done ? "text-emerald-700" : "text-gray-700";
  return '<div class="mt-2 flex flex-wrap items-center gap-2" data-activity-choice="' + esc(choice.nid) + '">' +
    (done ? "" :
      '<button type="button" data-act-approve="' + esc(choice.nid) + '" class="' + BTN + ' bg-black text-white"' + (busy ? " disabled" : "") + ">" +
        (st.phase === "preview" ? "Confirm change" : "Approve") + "</button>" +
      '<button type="button" data-act-deny="' + esc(choice.nid) + '" class="' + BTN + ' border border-gray-300 bg-white text-gray-800"' + (busy ? " disabled" : "") + ">Deny</button>") +
    (st.msg ? '<p class="w-full text-xs ' + msgCls + ' break-words">' + esc(st.msg) + "</p>" : "") +
    "</div>";
}

function opt(value, label, cur) {
  return '<option value="' + esc(value) + '"' + (String(cur) === String(value) ? " selected" : "") + ">" + esc(label) + "</option>";
}

function selectHtml(name, label, values, cur, labels = {}) {
  return '<label class="flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500">' + esc(label) +
    '<select data-filter="' + name + '" class="mt-0.5 w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-normal normal-case text-gray-900">' +
    opt("", "All", cur) + values.map((v) => opt(v, labels[v] || v, cur)).join("") + "</select></label>";
}

function checkHtml(name, label, on) {
  return '<label class="inline-flex items-center gap-1.5 text-xs text-gray-700">' +
    '<input type="checkbox" data-filter="' + name + '"' + (on ? " checked" : "") + "> " + esc(label) + "</label>";
}

export function filtersHtml(f) {
  return '<form data-activity-filters class="mb-3 rounded-xl border border-gray-200 bg-gray-50 p-2" onsubmit="return false">' +
    '<div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">' +
    selectHtml("kind", "Type", KINDS, f.kind, KIND_LABEL) +
    selectHtml("department", "Department", DEPARTMENTS, f.department) +
    selectHtml("status", "Status", Object.keys(STATUS_GROUPS), f.status) +
    selectHtml("source", "Source", SOURCES, f.source) +
    '<label class="flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500">SKU' +
    '<input data-filter="sku" type="search" value="' + esc(f.sku) + '" placeholder="any" class="mt-0.5 w-full rounded border border-gray-300 px-1.5 py-1 text-xs font-normal normal-case"></label>' +
    '<label class="flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500">From' +
    '<input data-filter="from" type="date" value="' + esc(f.from) + '" class="mt-0.5 w-full rounded border border-gray-300 px-1.5 py-1 text-xs font-normal"></label>' +
    '<label class="flex min-w-0 flex-col text-[11px] font-bold uppercase text-gray-500">To' +
    '<input data-filter="to" type="date" value="' + esc(f.to) + '" class="mt-0.5 w-full rounded border border-gray-300 px-1.5 py-1 text-xs font-normal"></label>' +
    '<div class="flex flex-col justify-end gap-1">' +
    checkHtml("attention", "Needs attention", f.attention) + checkHtml("noise", "Show noise", f.noise) +
    checkHtml("test", "Show test rows", f.test) + "</div>" +
    "</div>" +
    '<div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">' +
    KINDS.map((k) => '<span class="inline-flex items-center gap-1"><span class="inline-block h-2 w-2 rounded-full ' +
      DOT_CLASS[describe({ kind: k }).color] + '"></span>' + esc(KIND_LABEL[k]) + "</span>").join("") +
    '<button type="button" data-activity-reset class="ml-auto rounded border border-gray-300 bg-white px-2 py-0.5 text-xs font-bold text-gray-700">Reset</button>' +
    "</div></form>";
}

/**
 * Mount the Activity tab into panel.
 * @param {HTMLElement} panel
 * @param {{ sb?: object, now?: Date }} [opts] sb injectable for offline tests.
 */
export async function mount(panel, opts = {}) {
  if (!panel) return;
  let sb = opts.sb;
  if (!sb) {
    const client = await import("./client.js");
    sb = client.getSb();
  }
  const state = { f: defaultFilters(opts.now), rows: [], more: false, offset: 0, loading: false, seq: 0, products: {},
    notifs: { byId: {}, byDecision: {} }, choice: new Map(), hasConfirm: undefined };

  function paint(body) {
    panel.innerHTML = filtersHtml(state.f) + '<div data-activity-body>' + body + "</div>";
  }

  function listHtml() {
    if (!state.rows.length) {
      return '<div class="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">' +
        '<p class="text-sm font-bold text-gray-700">Nothing matches these filters.</p>' +
        '<p class="mt-1 text-xs text-gray-500">Widen the dates, or turn on noise / test rows.</p></div>';
    }
    return '<ul class="space-y-1.5">' + state.rows.map((r) => {
      const nt = notifFor(r, state.notifs);
      const ch = state.hasConfirm ? choiceFor(r, nt, state.hasConfirm) : null;
      const why = ch ? "" : noChoiceReason(r, nt, state.hasConfirm, state.notifsLoaded !== false);
      return rowHtml(r, state.products[r.sku], ch, ch ? state.choice.get(ch.nid) : null, why);
    }).join("") + "</ul>" +
      (state.more ? '<div class="mt-3 text-center"><button type="button" data-activity-more class="rounded border-2 border-black bg-white px-4 py-1.5 text-xs font-black uppercase">Load 50 more</button></div>' : "");
  }

  async function load(append) {
    const seq = ++state.seq;
    state.loading = true;
    if (!append) paint('<p class="text-xs text-gray-500">Loading activity…</p>');
    const offset = append ? state.offset : 0;
    let res;
    try {
      res = await loadPage(sb, state.f, offset);
    } catch (err) {
      res = { rows: [], more: false, error: err };
    }
    if (seq !== state.seq) return;
    state.loading = false;
    if (res.error) {
      const e = res.error;
      const msg = (e.code + " " + e.message + " " + (e.details || "")).toLowerCase();
      if (String(e.code) === "42P01" || String(e.code) === "PGRST205" || msg.includes("does not exist") || msg.includes("schema cache")) {
        const box = { innerHTML: "" };
        renderWaits(box, 56, "Activity reads v_brain_activity, which plan 56 phase 5 applies.");
        paint(box.innerHTML);
      } else {
        const box = { innerHTML: "" };
        renderEmpty(box, { title: "Activity could not load.", detail: e.message || String(e) });
        paint(box.innerHTML);
      }
      return;
    }
    const [prods, notifs] = await Promise.all([loadProducts(sb, res.rows), loadNotifs(sb, res.rows), getHasConfirm()]);
    if (seq !== state.seq) return;
    if (!append) state.choice = new Map();
    state.notifs = append
      ? { byId: { ...state.notifs.byId, ...notifs.byId }, byDecision: { ...state.notifs.byDecision, ...notifs.byDecision } }
      : notifs;
    state.products = append ? { ...state.products, ...prods } : prods;
    state.notifsLoaded = state.notifs.failed !== true;
    state.rows = append ? state.rows.concat(res.rows) : res.rows;
    state.offset = offset + res.rows.length;
    state.more = res.more;
    paint(listHtml());
  }

  async function getHasConfirm() {
    if (state.hasConfirm !== undefined) return state.hasConfirm;
    if (opts.hasConfirm) { state.hasConfirm = opts.hasConfirm; return state.hasConfirm; }
    try { state.hasConfirm = (await import("./crewMobile.js")).hasConfirmStep; } catch { state.hasConfirm = null; }
    return state.hasConfirm;
  }

  async function safeAct(body) {
    if (opts.invokeSafeAct) return opts.invokeSafeAct(body);
    const c = await import("./client.js");
    return c.invokeSafeAct(body);
  }

  async function actMsg(res) {
    try { return (await import("./client.js")).safeActMessage(res); } catch { return "Safe acts are unavailable right now."; }
  }

  function setChoice(nid, cs) {
    state.choice.set(nid, cs);
    const box = panel.querySelector ? panel.querySelector('[data-activity-choice="' + String(nid).replace(/["\\]/g, "") + '"]') : null;
    if (box && box.outerHTML !== undefined) box.outerHTML = choiceHtml({ nid }, cs);
    else paint(listHtml());
  }

  async function approve(nid) {
    const n = state.notifs.byId[nid];
    const cs = state.choice.get(nid) || { phase: "idle" };
    if (!n || cs.phase === "loading" || cs.phase === "done") return;
    if (cs.phase !== "preview") {
      const pb = previewBody(n);
      if (pb && pb.error) { setChoice(nid, { phase: "error", msg: await actMsg({ ok: false, error: pb.error }) }); return; }
      if (pb) {
        setChoice(nid, { phase: "loading", msg: "Checking the change (preview, nothing applied)…" });
        const r = await safeAct(pb);
        if (previewOk(n, r && r.data)) setChoice(nid, { phase: "preview", preview: r.data, msg: "Preview passed. Nothing changed yet. Tap Confirm change to apply." });
        else setChoice(nid, { phase: "error", msg: (r && r.message) || "Preview failed." });
        return;
      }
      setChoice(nid, { phase: "preview", msg: "Tap Confirm change to apply." });
      return;
    }
    const body = confirmBody(n, cs.preview);
    if (!body) return;
    if (body.mode === "bundle_confirm_create" && typeof window !== "undefined" && window.confirm &&
      !window.confirm("Create a new eBay 2-pack listing? There is no automatic undo.")) return;
    setChoice(nid, { phase: "loading", preview: cs.preview, msg: "Applying…" });
    const r = await safeAct(body);
    if (r && r.ok && r.data && r.data.mode === body.mode) {
      setChoice(nid, { phase: "done", msg: "Approved and applied." });
      setTimeout(() => load(false), 1200);
    } else {
      setChoice(nid, { phase: "error", preview: cs.preview, msg: (r && r.message) || "Confirm failed." });
    }
  }

  async function deny(nid) {
    const cs = state.choice.get(nid) || { phase: "idle" };
    if (cs.phase === "loading" || cs.phase === "done") return;
    setChoice(nid, { phase: "loading", msg: "Denying…" });
    let ok = false;
    try {
      const { error } = await sb.from("brain_notifications").update({ dismissed_at: new Date().toISOString() }).eq("id", nid);
      ok = !error;
    } catch { ok = false; }
    if (ok) { setChoice(nid, { phase: "done", msg: "Denied (dismissed in the bell)." }); setTimeout(() => load(false), 1200); }
    else setChoice(nid, { phase: "error", msg: "Deny failed. Try Dismiss in the bell." });
  }

  function readInput(el) {
    const name = el?.dataset?.filter;
    if (!name || !(name in state.f)) return false;
    state.f[name] = el.type === "checkbox" ? Boolean(el.checked) : String(el.value ?? "");
    return true;
  }

  function rowKey(r) {
    return [r.kind, r.ts, r.decision_id, r.sku, r.action_type, r.status].join("|");
  }

  /** Phase 13: quiet re-read of page 1. Skips while loading, after "Load more", mid-choice, or while typing a filter. */
  async function soft() {
    if (state.loading || state.offset > PAGE) return;
    for (const cs of state.choice.values()) if (cs && (cs.phase === "loading" || cs.phase === "preview")) return;
    const ae = typeof document !== "undefined" ? document.activeElement : null;
    if (ae && panel.contains && panel.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName || "")) return;
    const seq = ++state.seq;
    let res;
    try { res = await loadPage(sb, state.f, 0); } catch { return; }
    if (seq !== state.seq || !res || res.error) return;
    const [prods, notifs] = await Promise.all([loadProducts(sb, res.rows), loadNotifs(sb, res.rows), getHasConfirm()]);
    if (seq !== state.seq) return;
    const open = new Set();
    const rowsEls = () => (panel.querySelectorAll ? Array.from(panel.querySelectorAll("li.kk-activity-row")) : []);
    rowsEls().forEach((li, i) => { const d = li.querySelector("details"); if (d && d.open && state.rows[i]) open.add(rowKey(state.rows[i])); });
    const y = typeof window !== "undefined" ? window.scrollY : 0;
    state.notifs = notifs;
    state.products = prods;
    state.notifsLoaded = notifs.failed !== true;
    state.rows = res.rows;
    state.offset = res.rows.length;
    state.more = res.more;
    paint(listHtml());
    if (open.size) rowsEls().forEach((li, i) => { const r = state.rows[i]; const d = li.querySelector("details"); if (r && d && open.has(rowKey(r))) d.open = true; });
    if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, y);
  }

  panel.addEventListener("change", (e) => {
    if (readInput(e.target)) load(false);
  });
  panel.addEventListener("click", (e) => {
    const t = e.target;
    const pick = (attr) => (t?.closest ? t.closest("[" + attr + "]") : null);
    const ap = pick("data-act-approve");
    const dn = pick("data-act-deny");
    if (ap || dn) {
      e.preventDefault();
      e.stopPropagation();
      if (ap) approve(ap.getAttribute("data-act-approve"));
      else deny(dn.getAttribute("data-act-deny"));
      return;
    }
    const more = t?.closest ? t.closest("[data-activity-more]") : (t?.dataset && "activityMore" in t.dataset ? t : null);
    if (more && !state.loading) { load(true); return; }
    const reset = t?.closest ? t.closest("[data-activity-reset]") : (t?.dataset && "activityReset" in t.dataset ? t : null);
    if (reset) { state.f = defaultFilters(opts.now); load(false); }
  });

  // Plan 57 phase 4: Performance chart markers deep-link here (SKU + day).
  const jump = takeActivityFocus();
  if (jump) state.f = focusFilters(state.f, jump);
  if (typeof window !== "undefined") window.addEventListener(ACTIVITY_FOCUS_EVENT, () => {
    const j = takeActivityFocus();
    if (j) { state.f = focusFilters(defaultFilters(opts.now), j); load(false); }
  });
  await load(false);
  if (typeof document !== "undefined" && opts.softRefresh !== false) startSoftRefresh(panel, soft);
}
