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
 * Plan 63 phase 2: bucket pills, Needs-me facts, Fix / Leave off, same-lever batch (activityChoices.js); bell helpers in activityBell.js.
 */

import { describe, beforeAfterLines, parseMaybeJson, skuListingUrl, holdInfo } from "./activityCopy.js?v=20261220ds";
import { thumbsHtml } from "./activityThumbs.js";
import { renderEmpty, renderWaits } from "./empty.js";
import { startSoftRefresh } from "./brainSoftRefresh.js";
import { ACTIVITY_FOCUS_EVENT, focusFilters, takeActivityFocus } from "./brainJump.js";
import { activityBucket, filterByBucket, BUCKET_LABELS } from "./activityBucket.js";
import { bucketCounts, bucketPillsHtml, choiceFactsHtml, batchLever, batchBarHtml, batchState, holdChoice, holdChoiceHtml, selectHtml, checkHtml } from "./activityChoices.js";
import { notifFor, choiceFor, noChoiceReason, noChoiceHtml, previewBody, previewOk, confirmBody, loadNotifs, choiceHtml } from "./activityBell.js";
export { notifFor, choiceFor, noChoiceReason, noChoiceHtml, previewBody, previewOk, confirmBody, loadNotifs, choiceHtml };
import { afterConfirmBody, denyBody, denyMsgFor, doneMsgFor } from "./activityChoiceKind.js";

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
export function rowHtml(row, product, choice, cs, noChoice, extra = "") {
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
    (extra || "") + choiceHtml(choice, cs) +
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
    notifs: { byId: {}, byDecision: {} }, choice: new Map(), hasConfirm: undefined,
    bucket: "", batch: new Map(), batching: false, batchMsg: "", holds: new Set(), autoFill: 0 };

  function paint(body) {
    panel.innerHTML = filtersHtml(state.f) + bucketPillsHtml(state.bucket, bucketCounts(state.rows)) + barHtml() +
      '<div data-activity-body>' + body + "</div>";
  }

  function barHtml() {
    return batchBarHtml([...state.batch].map(([nid, lever]) => ({ nid, lever })), state.batching, state.batchMsg);
  }

  function paintBar() {
    const el = panel.querySelector ? panel.querySelector("[data-activity-batchbar]") : null;
    if (el && el.outerHTML !== undefined) el.outerHTML = barHtml(); else paint(listHtml());
  }

  /** Bucket filter is client-side: pull up to 5 more pages while the filtered list is short. */
  function fill() {
    if (state.bucket && state.more && !state.loading && state.autoFill < 5 && filterByBucket(state.rows, state.bucket).length < 15) { state.autoFill++; load(true); }
  }

  function listHtml() {
    const vis = filterByBucket(state.rows, state.bucket);
    const more = state.more ? '<div class="mt-3 text-center"><button type="button" data-activity-more class="min-h-[44px] rounded border-2 border-black bg-white px-4 py-1.5 text-xs font-black uppercase">Load 50 more</button></div>' : "";
    if (!vis.length) {
      const lbl = state.bucket ? BUCKET_LABELS[state.bucket] || state.bucket : "";
      return '<div class="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">' +
        '<p class="text-sm font-bold text-gray-700">' + (state.rows.length && lbl ? "Nothing under " + lbl + " in the rows loaded so far." : "Nothing matches these filters.") + "</p>" +
        '<p class="mt-1 text-xs text-gray-500">Widen the dates, or turn on noise / test rows.</p></div>' + more;
    }
    state.holds = new Set();
    return '<ul class="space-y-1.5">' + vis.map((r) => {
      const nt = notifFor(r, state.notifs);
      const ch = state.hasConfirm ? choiceFor(r, nt, state.hasConfirm) : null;
      const hc = ch ? null : holdChoice(r, nt);
      if (hc && hc.nid) state.holds.add(hc.nid);
      if (ch) { ch.lever = batchLever(r, nt); ch.checked = state.batch.has(ch.nid); }
      const why = ch || hc ? "" : noChoiceReason(r, nt, state.hasConfirm, state.notifsLoaded !== false);
      const extra = (ch || activityBucket(r) === "needs_me" ? choiceFactsHtml(r, nt) : "") +
        (hc ? holdChoiceHtml(hc, hc.nid ? state.choice.get(hc.nid) : null) : "");
      return rowHtml(r, state.products[r.sku], ch, ch ? state.choice.get(ch.nid) : null, why, extra);
    }).join("") + "</ul>" + more;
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
    if (!append) state.autoFill = 0;
    paint(listHtml());
    fill();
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
    if (box && box.outerHTML !== undefined) box.outerHTML = state.holds.has(nid) ? holdChoiceHtml({ nid }, cs) : choiceHtml({ nid }, cs);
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
      const ac = afterConfirmBody(n, body.mode); if (ac) await safeAct(ac); // plan 63: close the under-$2 row
      setChoice(nid, { phase: "done", msg: doneMsgFor(r.data) });
      if (!state.batching) setTimeout(() => load(false), 1200);
    } else {
      setChoice(nid, { phase: "error", preview: cs.preview, msg: (r && r.message) || "Confirm failed." });
    }
  }

  async function deny(nid, doneMsg) {
    const cs = state.choice.get(nid) || { phase: "idle" };
    if (cs.phase === "loading" || cs.phase === "done") return;
    setChoice(nid, { phase: "loading", msg: "Denying…" });
    // plan 63: choice_deny = dismiss + 14-day snooze; older deploys fall back to the plain bell dismiss.
    const r = await safeAct(denyBody({ id: nid })).catch(() => null);
    let ok = !!(r && r.ok && r.data && r.data.ok);
    if (!ok) try { ok = !(await sb.from("brain_notifications").update({ dismissed_at: new Date().toISOString() }).eq("id", nid)).error; } catch { ok = false; }
    if (ok) { setChoice(nid, { phase: "done", msg: doneMsg || (r && r.data ? denyMsgFor(r.data) : "Denied (dismissed in the bell).") }); if (!state.batching) setTimeout(() => load(false), 1200); }
    else setChoice(nid, { phase: "error", msg: "Deny failed. Try Dismiss in the bell." });
  }

  /** Same-lever batch: runs each row through the normal approve (preview, then confirm) or deny. */
  async function runBatch(kind) {
    const sel = [...state.batch].map(([nid, lever]) => ({ nid, lever }));
    if (state.batching || !batchState(sel).ok) return;
    if (kind === "approve" && typeof window !== "undefined" && window.confirm &&
      !window.confirm("Approve " + sel.length + " " + sel[0].lever + " changes? Each one still runs its own preview first.")) return;
    state.batching = true;
    state.batchMsg = (kind === "approve" ? "Approving " : "Denying ") + sel.length + "…";
    paintBar();
    let ok = 0;
    for (const s of sel) {
      if (kind === "deny") await deny(s.nid);
      else { await approve(s.nid); if (state.choice.get(s.nid)?.phase === "preview") await approve(s.nid); }
      if (state.choice.get(s.nid)?.phase === "done") ok++;
    }
    state.batching = false;
    state.batch = new Map();
    state.batchMsg = ok + " of " + sel.length + (kind === "approve" ? " approved." : " denied.");
    paintBar();
    setTimeout(() => load(false), 1200);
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
    if (state.loading || state.batching || state.offset > PAGE) return;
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
    const bk = pick("data-activity-bucket");
    if (bk) { const v = bk.getAttribute("data-activity-bucket"); state.bucket = v === "all" ? "" : v; state.autoFill = 0; paint(listHtml()); fill(); return; }
    const lab = t?.closest ? t.closest("label") : null;
    const bx = pick("data-act-batch") || (lab && lab.querySelector ? lab.querySelector("[data-act-batch]") : null);
    if (bx) { // summary would toggle the row; set the box ourselves
      e.preventDefault(); e.stopPropagation();
      const nid = bx.getAttribute("data-act-batch"), on = !state.batch.has(nid);
      if (on) state.batch.set(nid, bx.getAttribute("data-lever") || ""); else state.batch.delete(nid);
      state.batchMsg = ""; setTimeout(() => { bx.checked = on; }, 0); paintBar(); return;
    }
    if (pick("data-act-batch-approve")) { runBatch("approve"); return; }
    if (pick("data-act-batch-deny")) { runBatch("deny"); return; }
    if (pick("data-act-batch-clear")) { state.batch = new Map(); state.batchMsg = ""; paint(listHtml()); return; }
    const lv = pick("data-act-leave");
    if (lv) { e.preventDefault(); e.stopPropagation(); deny(lv.getAttribute("data-act-leave"), "Left off (dismissed in the bell)."); return; }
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
    if (reset) { state.f = defaultFilters(opts.now); state.bucket = ""; load(false); }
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
