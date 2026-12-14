/**
 * Brain Experiments tab (brain/10-brain-page phase 5, brain/45-experiment-review phase 4).
 * Reads v_brain_experiments_active (open real rows, Eastern day counts) and
 * v_brain_experiments_history (closed real rows with closed_reason).
 * Read-only: no end-listing or revert control.
 */

import { getSb, escHtml, isMissingRelation } from "./client.js";
import { renderEmpty } from "./empty.js";

const VIEW = "v_brain_experiments_active";
const HISTORY_VIEW = "v_brain_experiments_history";
const COLUMNS = [
  "id", "sku", "platform", "lever", "hypothesis", "change_text", "status", "outcome",
  "started_at", "window_days", "window_ends_at", "days_in", "days_left", "is_due",
  "harm", "harm_reason", "next_action", "revive_step", "package", "proposal_age_days",
].join(",");
const HISTORY_COLUMNS = [
  "id", "sku", "platform", "lever", "change_text", "status", "outcome", "closed_reason",
  "started_at", "closed_at", "revert_pending",
].join(",");
const HISTORY_LIMIT = 30;

/** Plain words for the closed_reason codes the review writes. Unknown codes show as-is. */
const REASON_TEXT = {
  sample_below_floor: "too few sales after one extension",
  no_clear_signal: "no clear signal",
  window_keep_from_zero_baseline: "kept: sold from a zero baseline",
  stockout_in_window: "stockout during the window",
  decision_dismissed: "proposal dismissed",
  decision_expired: "proposal expired",
  owner_manual_undo: "undone by owner",
};

function fmtDate(v) {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric",
  }).format(d);
}

function badge(text, tone) {
  const tones = {
    gray: "bg-gray-100 text-gray-700",
    green: "bg-green-100 text-green-800",
    amber: "bg-amber-100 text-amber-800",
    red: "bg-red-100 text-red-800",
    blue: "bg-blue-100 text-blue-800",
  };
  return '<span class="inline-block rounded-full px-2 py-0.5 text-xs font-semibold ' +
    (tones[tone] || tones.gray) + '">' + escHtml(text) + "</span>";
}

function harmText(harm) {
  if (harm === true) return "harm";
  if (harm === false || harm == null) return "";
  return String(harm);
}

function reasonText(code) {
  if (!code) return "";
  return REASON_TEXT[code] || String(code).replace(/_/g, " ");
}

function outcomeTone(outcome) {
  if (outcome === "keep") return "green";
  if (outcome === "revert") return "red";
  return "gray";
}

function headBadges(r) {
  return (
    '<span class="font-mono text-sm font-bold text-gray-900">' + escHtml(r.sku || "-") + "</span>" +
    (r.platform ? badge(r.platform, "blue") : "") +
    (r.lever ? badge(r.lever, "gray") : "")
  );
}

function activeRowHtml(r) {
  const harm = harmText(r.harm);
  const days = r.days_left != null
    ? escHtml(String(r.days_left)) + "d left"
    : (r.days_in != null ? "day " + escHtml(String(r.days_in)) : "");
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        headBadges(r) +
        (r.is_due ? badge("due", "amber") : "") +
        (harm ? badge(harm, "red") : "") +
      "</div>" +
      (r.hypothesis ? '<p class="mt-1 text-sm text-gray-700">' + escHtml(r.hypothesis) + "</p>" : "") +
      (r.change_text ? '<p class="mt-1 text-xs text-gray-500">Change: ' + escHtml(r.change_text) + "</p>" : "") +
      (r.harm_reason ? '<p class="mt-1 text-xs text-red-700">' + escHtml(r.harm_reason) + "</p>" : "") +
      '<p class="mt-1 text-xs text-gray-500">' +
        "Started " + escHtml(fmtDate(r.started_at)) +
        " &middot; ends " + escHtml(fmtDate(r.window_ends_at)) +
        (days ? " &middot; " + days : "") +
        (r.next_action ? " &middot; next: " + escHtml(r.next_action) : "") +
      "</p>" +
    "</li>"
  );
}

function proposedRowHtml(r) {
  const age = r.proposal_age_days != null
    ? "waiting " + escHtml(String(r.proposal_age_days)) + "d"
    : "waiting";
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        headBadges(r) +
        badge(age, Number(r.proposal_age_days) >= 14 ? "amber" : "gray") +
      "</div>" +
      (r.hypothesis ? '<p class="mt-1 text-sm text-gray-700">' + escHtml(r.hypothesis) + "</p>" : "") +
      (r.change_text ? '<p class="mt-1 text-xs text-gray-500">Change: ' + escHtml(r.change_text) + "</p>" : "") +
      '<p class="mt-1 text-xs text-gray-500">Starts when a matching ' + escHtml(r.lever || "") +
        " change is confirmed.</p>" +
    "</li>"
  );
}

function historyRowHtml(r) {
  const why = reasonText(r.closed_reason);
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        headBadges(r) +
        badge(r.outcome || r.status || "closed", outcomeTone(r.outcome)) +
        (r.revert_pending ? badge("revert pending", "amber") : "") +
      "</div>" +
      (r.change_text ? '<p class="mt-1 text-xs text-gray-500">Change: ' + escHtml(r.change_text) + "</p>" : "") +
      '<p class="mt-1 text-xs text-gray-500">' +
        "Closed " + escHtml(fmtDate(r.closed_at)) +
        (r.started_at ? " &middot; started " + escHtml(fmtDate(r.started_at)) : "") +
        (why ? " &middot; why: " + escHtml(why) : "") +
      "</p>" +
    "</li>"
  );
}

function section(title, count, itemsHtml, emptyText) {
  return (
    '<section class="mb-4">' +
      '<h3 class="mb-2 text-sm font-semibold text-gray-900">' + escHtml(title) +
        ' <span class="text-xs font-normal text-gray-500">(' + escHtml(String(count)) + ")</span></h3>" +
      (count
        ? '<ul class="space-y-2">' + itemsHtml + "</ul>"
        : '<p class="text-xs text-gray-500">' + escHtml(emptyText) + "</p>") +
    "</section>"
  );
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading experiments...</p>';
  const sb = getSb();
  const [openRes, histRes] = await Promise.all([
    sb.from(VIEW)
      .select(COLUMNS)
      .order("window_ends_at", { ascending: true, nullsFirst: false })
      .limit(200),
    sb.from(HISTORY_VIEW)
      .select(HISTORY_COLUMNS)
      .in("status", ["kept", "reverted", "inconclusive"])
      .order("closed_at", { ascending: false, nullsFirst: false })
      .limit(HISTORY_LIMIT),
  ]);

  if (openRes.error) {
    // Runtime degrade: view missing -> Waits on plan 07, even if phase 1 saw it live.
    if (isMissingRelation(openRes.error)) {
      renderEmpty(panel, { waitsOnPlan: 7 });
      return;
    }
    console.error("[brain] experiments load failed", openRes.error);
    renderEmpty(panel, { title: "Experiments could not load.", detail: openRes.error.message || "Refresh to retry." });
    return;
  }
  if (histRes.error) console.error("[brain] experiment history load failed", histRes.error);

  const rows = Array.isArray(openRes.data) ? openRes.data : [];
  const active = rows.filter((r) => r.status === "active");
  const proposed = rows
    .filter((r) => r.status === "proposed")
    .sort((a, b) => (Number(b.proposal_age_days) || 0) - (Number(a.proposal_age_days) || 0));
  const history = Array.isArray(histRes.data) ? histRes.data : [];

  if (!rows.length && !history.length) {
    renderEmpty(panel, { title: "No experiments yet", detail: "Nothing is being tested or waiting right now." });
    return;
  }

  panel.innerHTML =
    '<p class="mb-3 text-xs text-gray-500">Read-only. Days count on Eastern dates.</p>' +
    section("Active", active.length, active.map(activeRowHtml).join(""), "Nothing is being tested right now.") +
    section("Waiting proposals", proposed.length, proposed.map(proposedRowHtml).join(""), "No proposals waiting.") +
    section("Recent results", history.length, history.map(historyRowHtml).join(""),
      histRes.error ? "Results could not load." : "No closed experiments yet.");
}
