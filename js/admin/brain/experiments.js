/**
 * Brain Experiments tab (brain/10-brain-page phase 5).
 * Reads v_brain_experiments_active (Plan 07). Read-only: no end-listing or revert control.
 */

import { getSb, escHtml, isMissingRelation } from "./client.js";
import { renderEmpty } from "./empty.js";

const VIEW = "v_brain_experiments_active";
const COLUMNS = [
  "id", "sku", "platform", "lever", "hypothesis", "change_text", "status", "outcome",
  "started_at", "window_days", "window_ends_at", "days_in", "days_left", "is_due",
  "harm", "harm_reason", "next_action", "revive_step", "package",
].join(",");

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

function rowHtml(r) {
  const harm = harmText(r.harm);
  const days = r.days_left != null
    ? escHtml(String(r.days_left)) + "d left"
    : (r.days_in != null ? "day " + escHtml(String(r.days_in)) : "");
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<span class="font-mono text-sm font-bold text-gray-900">' + escHtml(r.sku || "-") + "</span>" +
        (r.platform ? badge(r.platform, "blue") : "") +
        (r.lever ? badge(r.lever, "gray") : "") +
        (r.status ? badge(r.status, "gray") : "") +
        (r.outcome ? badge(r.outcome, r.outcome === "win" ? "green" : "gray") : "") +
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

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading experiments...</p>';
  const sb = getSb();
  const { data, error } = await sb
    .from(VIEW)
    .select(COLUMNS)
    .order("window_ends_at", { ascending: true, nullsFirst: false })
    .limit(200);

  if (error) {
    // Runtime degrade: view missing -> Waits on plan 07, even if phase 1 saw it live.
    if (isMissingRelation(error)) {
      renderEmpty(panel, { waitsOnPlan: 7 });
      return;
    }
    console.error("[brain] experiments load failed", error);
    renderEmpty(panel, { title: "Experiments could not load.", detail: error.message || "Refresh to retry." });
    return;
  }

  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) {
    renderEmpty(panel, { title: "No active experiments", detail: "Nothing is being tested right now." });
    return;
  }

  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">' + escHtml(String(rows.length)) +
      " active experiment" + (rows.length === 1 ? "" : "s") + ". Read-only here.</p>" +
    '<ul class="space-y-2">' + rows.map(rowHtml).join("") + "</ul>";
}
