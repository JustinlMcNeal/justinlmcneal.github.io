/**
 * Performance tab expand (brain/57-scores-tab-upgrade phase 3).
 * For one SKU: open experiments (window, ends-at, days left) and pending proposals in plain English.
 * Approve / Deny reuse the Activity/bell paths only: activity.js choiceFor / noChoiceReason / previewBody /
 * previewOk / confirmBody / choiceHtml, client invokeSafeAct (brain-safe-act), and Deny = bell dismiss
 * (brain_notifications.dismissed_at). No new act path. propose_only rows and holds never get Approve.
 */

import { invokeSafeAct as clientSafeAct, safeActMessage } from "./client.js";
import { describe } from "./activityCopy.js";
import { experimentChangeSummary } from "./performanceRows.js?v=20261216e";
import { progressHtml } from "./performanceProgress.js?v=20261215s";
import { activeProgressLine, closedResultLine, activityHoldReason } from "./experimentDataCopy.js?v=20261220ds"; // plan 67 phase 4
import {
  choiceFor, choiceHtml, confirmBody, loadNotifs, noChoiceHtml, noChoiceReason, notifFor, previewBody, previewOk,
} from "./activity.js";

const EXP_COLS = "sku, platform, lever, status, started_at, window_days, window_ends_at, days_in, days_left, " +
  "metrics_before, change_text, before_patch, after_patch, hypothesis, policy_flags";
const ACT_COLS = "activity_id, ts, kind, action_type, lever, status, sku, platform, department, specialist, " +
  "source, actor_raw, title_raw, detail_raw, rationale, before_data, after_data, decision_id, ref_id, " +
  "link_url, is_noise, needs_attention, is_test";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Empty slot placed at the top of each row's hidden detail; filled when the row opens. */
export const EXPAND_SLOT = '<div data-perf-expand class="contents"></div>';

function fmtEt(v) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }) + " ET";
}

function numOrNull(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

let confirmFn;
async function getHasConfirm() {
  if (confirmFn !== undefined) return confirmFn;
  try { confirmFn = (await import("./crewMobile.js")).hasConfirmStep; } catch { confirmFn = null; }
  return confirmFn;
}

/**
 * Pick the expand lines from v_brain_activity rows for one SKU (pure).
 * Open proposals always show (with a choice or the plain reason there is none).
 * Bell notices show only when they carry a real Approve/Deny. One line per bell item.
 */
export function pickProposals(rows, notifs, hasConfirm, notifsLoaded = true) {
  const out = [];
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const kind = String(row?.kind || "");
    const status = String(row?.status || "").toLowerCase();
    if (kind === "proposal" && status !== "proposed") continue;
    if (kind !== "proposal" && kind !== "notice") continue;
    const notif = notifFor(row, notifs);
    const choice = hasConfirm ? choiceFor(row, notif, hasConfirm) : null;
    if (kind === "notice" && !choice) continue;
    if (choice) {
      if (seen.has(choice.nid)) continue;
      seen.add(choice.nid);
    }
    out.push({ row, notif, choice, why: choice ? "" : noChoiceReason(row, notif, hasConfirm, notifsLoaded) });
  }
  return out;
}

/** Experiments + proposals for one SKU. Errors become per-section messages, never a throw. */
export async function loadExpand(sb, sku) {
  const out = { sku, experiments: [], expError: "", proposals: [], propError: "", closed: [] };
  const [exp, act, hasConfirm] = await Promise.all([
    sb.from("v_brain_experiments_active").select("*").eq("sku", sku)
      .order("window_ends_at", { ascending: true, nullsFirst: false }).limit(20)
      .then((r) => r, (e) => ({ data: null, error: e })),
    sb.from("v_brain_activity").select(ACT_COLS).eq("sku", sku).in("kind", ["proposal", "notice"])
      .not("is_test", "is", true).order("ts", { ascending: false }).limit(40)
      .then((r) => r, (e) => ({ data: null, error: e })),
    getHasConfirm(),
  ]);
  if (exp.error) out.expError = "Couldn't load experiments right now.";
  else out.experiments = Array.isArray(exp.data) ? exp.data : [];
  if (act.error) { out.propError = "Couldn't load proposals right now."; return out; }
  const rows = Array.isArray(act.data) ? act.data : [];
  const notifs = await loadNotifs(sb, rows);
  // Plan 67: recent closed experiments for the plain-language result line (read-only; errors leave it empty).
  const hist = await sb.from("brain_experiments").select("*").eq("sku", sku).eq("is_test", false)
    .in("status", ["kept", "reverted", "inconclusive"]).order("closed_at", { ascending: false }).limit(3)
    .then((r) => r, () => ({ data: null, error: true }));
  out.closed = !hist.error && Array.isArray(hist.data) ? hist.data.filter((x) => closedResultLine(x)) : [];
  out.proposals = pickProposals(rows, notifs, hasConfirm, notifs.failed !== true);
  return out;
}

function expLine(x, chart) {
  const lever = String(x?.lever || "").replace(/_/g, " ").trim() || "a change";
  const status = String(x?.status || "").toLowerCase();
  const proposed = status === "proposed";
  const change = experimentChangeSummary(x);
  const inDays = numOrNull(x?.days_in);
  const winDays = numOrNull(x?.window_days);
  const left = numOrNull(x?.days_left);
  const win = winDays != null
    ? (inDays != null ? "day " + inDays + " of " + winDays : winDays + "-day window")
    : (inDays != null ? "day " + inDays : "");
  const v2 = !proposed ? activeProgressLine(x) : ""; // plan 67: "23 of 40 clicks · day 9 (min 7, cap 30)"
  const bits = v2 ? ["active", v2] : [
    proposed ? "proposed (not live)" : "active",
    win,
    !proposed && left != null ? Math.max(0, left) + "d left" : "",
    !proposed && x?.window_ends_at ? "ends " + fmtEt(x.window_ends_at) : "",
  ];
  const title = (proposed ? "Proposed " : "Testing ") + lever + (x?.platform ? " on " + x.platform : "");
  return '<li class="rounded border border-gray-200 bg-white p-2 text-xs">' +
    '<p class="font-semibold text-gray-900 break-words">' + esc(title) + "</p>" +
    (change ? '<p class="mt-0.5 font-medium text-gray-800 break-words">' + esc(change) + "</p>" : "") +
    '<p class="text-gray-600 break-words">' + esc(bits.filter(Boolean).join(" \u00b7 ") || "Window not set") + "</p>" +
    (x?.hypothesis ? '<p class="text-[11px] text-gray-500 break-words">' + esc(x.hypothesis) + "</p>" : "") +
    (x?.started_at ? '<p class="text-[11px] text-gray-500">Started ' + esc(fmtEt(x.started_at)) + "</p>" : "") +
    progressHtml(x, chart) +
    "</li>";
}

function propLine(p, cs) {
  const d = describe(p.row);
  const hold67 = activityHoldReason(p.row);
  const meta = [fmtEt(p.row.ts), d.actor, p.row.platform].filter(Boolean).join(" \u00b7 ");
  return '<li class="rounded border border-gray-200 bg-white p-2">' +
    '<p class="text-sm font-semibold text-gray-900 break-words">' + esc(d.title) + "</p>" +
    (d.summary ? '<p class="text-xs text-gray-700 break-words">' + esc(d.summary) + "</p>" : "") +
    (hold67 && !String(d.summary || '').includes(hold67) ? '<p class="text-xs text-amber-700 break-words">' + esc(hold67) + '</p>' : '') +
    (p.row.rationale ? '<p class="text-xs text-gray-600 break-words"><b>Why:</b> ' + esc(p.row.rationale) + "</p>" : "") +
    (meta ? '<p class="mt-0.5 text-[11px] text-gray-500 break-words">' + esc(meta) + "</p>" : "") +
    (p.choice ? choiceHtml(p.choice, cs) : noChoiceHtml(p.why)) +
    "</li>";
}

function section(title, body) {
  return '<div class="min-w-0"><p class="text-[11px] font-bold uppercase text-gray-500">' + esc(title) + "</p>" + body + "</div>";
}

function emptyLine(text) {
  return '<p class="mt-0.5 rounded bg-gray-50 p-2 text-xs text-gray-500">' + esc(text) + "</p>";
}

/** Expand body. getCs(nid) = current Approve/Deny state for that bell item. */
export function expandHtml(data, getCs = () => null, chart = undefined) {
  if (!data) return '<p class="text-xs text-gray-500">Loading experiments and proposals\u2026</p>';
  const exps = data.expError ? emptyLine(data.expError)
    : data.experiments.length ? '<ul class="mt-0.5 space-y-1">' + data.experiments.map((x) => expLine(x, chart)).join("") + "</ul>"
      : emptyLine("No open experiments for this SKU.");
  const props = data.propError ? emptyLine(data.propError)
    : data.proposals.length ? '<ul class="mt-0.5 space-y-1">' + data.proposals.map((p) => propLine(p, p.choice ? getCs(p.choice.nid) : null)).join("") + "</ul>"
      : emptyLine("No pending proposals for this SKU.");
  const closed = data.closed && data.closed.length
    ? section('Recent results', '<ul class="mt-0.5 space-y-1">' + data.closed.map((x) =>
      '<li class="rounded border border-gray-200 bg-white p-2 text-xs text-gray-800 break-words">' +
      esc((String(x.lever || '').replace(/_/g, ' ') + ': ').replace(/^: /, '') + closedResultLine(x)) + '</li>').join('') + '</ul>')
    : "";
  return section("Open experiments", exps) + closed + section("Pending proposals", props);
}

/**
 * Approve / Deny for expand lines. Same flow as the Activity tab (preview, then Confirm change; Deny dismisses
 * the bell item). onDone(sku) runs after a success so the row can refresh.
 */
export function choiceController(sb, panel, onDone, deps = {}) {
  const safeAct = deps.invokeSafeAct || clientSafeAct;
  const notifs = new Map();
  const choice = new Map();

  function track(data) {
    for (const p of data?.proposals || []) if (p.choice && p.notif) notifs.set(p.choice.nid, { ...p.notif, sku: p.notif.sku || data.sku });
  }

  function set(nid, cs) {
    choice.set(nid, cs);
    const box = panel.querySelector('[data-activity-choice="' + String(nid).replace(/["\\]/g, "") + '"]');
    if (box) box.outerHTML = choiceHtml({ nid }, cs);
  }

  function finish(nid, msg) {
    set(nid, { phase: "done", msg });
    const sku = notifs.get(nid)?.sku || null;
    setTimeout(() => { choice.delete(nid); onDone(sku); }, 1200);
  }

  async function approve(nid) {
    const n = notifs.get(nid);
    const cs = choice.get(nid) || { phase: "idle" };
    if (!n || cs.phase === "loading" || cs.phase === "done") return;
    if (cs.phase !== "preview") {
      const pb = previewBody(n);
      if (pb && pb.error) { set(nid, { phase: "error", msg: safeActMessage({ ok: false, error: pb.error }) }); return; }
      if (pb) {
        set(nid, { phase: "loading", msg: "Checking the change (preview, nothing applied)\u2026" });
        const r = await safeAct(pb);
        if (previewOk(n, r && r.data)) set(nid, { phase: "preview", preview: r.data, msg: "Preview passed. Nothing changed yet. Tap Confirm change to apply." });
        else set(nid, { phase: "error", msg: (r && r.message) || "Preview failed." });
        return;
      }
      set(nid, { phase: "preview", msg: "Tap Confirm change to apply." });
      return;
    }
    const body = confirmBody(n, cs.preview);
    if (!body) return;
    if (body.mode === "bundle_confirm_create" && typeof window !== "undefined" && window.confirm &&
      !window.confirm("Create a new eBay 2-pack listing? There is no automatic undo.")) return;
    set(nid, { phase: "loading", preview: cs.preview, msg: "Applying\u2026" });
    const r = await safeAct(body);
    if (r && r.ok && r.data && r.data.mode === body.mode) finish(nid, "Approved and applied.");
    else set(nid, { phase: "error", preview: cs.preview, msg: (r && r.message) || "Confirm failed." });
  }

  async function deny(nid) {
    const cs = choice.get(nid) || { phase: "idle" };
    if (!notifs.has(nid) || cs.phase === "loading" || cs.phase === "done") return;
    set(nid, { phase: "loading", msg: "Denying\u2026" });
    let ok = false;
    try {
      const { error } = await sb.from("brain_notifications").update({ dismissed_at: new Date().toISOString() }).eq("id", nid);
      ok = !error;
    } catch { ok = false; }
    if (ok) finish(nid, "Denied (dismissed in the bell).");
    else set(nid, { phase: "error", msg: "Deny failed. Try Dismiss in the bell." });
  }

  /** True when the click was an Approve/Deny button (handled here). */
  function onClick(e) {
    const t = e.target;
    const ap = t?.closest ? t.closest("[data-act-approve]") : null;
    const dn = t?.closest ? t.closest("[data-act-deny]") : null;
    if (!ap && !dn) return false;
    e.preventDefault();
    e.stopPropagation();
    if (ap) approve(ap.getAttribute("data-act-approve"));
    else deny(dn.getAttribute("data-act-deny"));
    return true;
  }

  /** True while a choice is mid-flight (soft refresh should wait). */
  function busy() {
    for (const cs of choice.values()) if (cs && (cs.phase === "loading" || cs.phase === "preview")) return true;
    return false;
  }

  return { track, onClick, busy, state: (nid) => choice.get(nid) || null };
}
