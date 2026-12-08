/**
 * Brain Revive tab (brain/10-brain-page phase 7).
 * Reads v_brain_revive_board (Plan 08 read-only view). Read-only: no end-listing or act control.
 */

import { getSb, escHtml, isMissingRelation } from "./client.js";
import { renderEmpty } from "./empty.js";

const VIEW = "v_brain_revive_board";
const COLUMNS = [
  "sku", "product_name", "platform", "ebay_status", "ebay_do_not_list", "revive_cycle_key",
  "current_step", "current_lever", "current_status", "current_outcome", "next_action",
  "tried_count", "skipped_count", "skips", "package", "relaunch_week", "decision_id",
  "started_at", "window_ends_at", "updated_at",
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

function nextTone(next) {
  if (next === "continue") return "green";
  if (next === "propose_end") return "red";
  if (next === "ping_justin" || next === "keep_watching") return "amber";
  return "gray";
}

function pkgText(pkg) {
  if (pkg == null || pkg === "") return "";
  if (typeof pkg === "string") return pkg;
  try { return JSON.stringify(pkg); } catch { return String(pkg); }
}

function rowHtml(r) {
  const pkg = pkgText(r.package);
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<span class="font-mono text-sm font-bold text-gray-900">' + escHtml(r.sku || "-") + "</span>" +
        (r.platform ? badge(r.platform, "blue") : "") +
        (r.current_step != null ? badge("step " + r.current_step, "gray") : "") +
        (r.current_lever ? badge(r.current_lever, "gray") : "") +
        (r.current_status ? badge(r.current_status, "gray") : "") +
        (r.current_outcome ? badge(r.current_outcome, r.current_outcome === "kept" ? "green" : "gray") : "") +
        (r.next_action ? badge("next: " + r.next_action, nextTone(r.next_action)) : "") +
        (r.ebay_do_not_list ? badge("do not list", "red") : "") +
      "</div>" +
      (r.product_name ? '<p class="mt-1 text-sm text-gray-700">' + escHtml(r.product_name) + "</p>" : "") +
      '<p class="mt-1 text-xs text-gray-500">' +
        "Tried " + escHtml(String(r.tried_count ?? 0)) +
        " &middot; skipped " + escHtml(String(r.skipped_count ?? 0)) +
        (r.ebay_status ? " &middot; eBay " + escHtml(r.ebay_status) : "") +
        (r.revive_cycle_key ? " &middot; cycle " + escHtml(r.revive_cycle_key) : "") +
        (r.relaunch_week ? " &middot; relaunch " + escHtml(r.relaunch_week) : "") +
      "</p>" +
      '<p class="mt-1 text-xs text-gray-500">' +
        "Started " + escHtml(fmtDate(r.started_at)) +
        " &middot; window ends " + escHtml(fmtDate(r.window_ends_at)) +
        " &middot; updated " + escHtml(fmtDate(r.updated_at)) +
      "</p>" +
      (pkg ? '<p class="mt-1 break-words text-xs text-gray-500">Package: ' + escHtml(pkg) + "</p>" : "") +
    "</li>"
  );
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading revive board...</p>';
  const sb = getSb();
  const { data, error } = await sb
    .from(VIEW)
    .select(COLUMNS)
    .order("updated_at", { ascending: false, nullsFirst: false })
    .limit(200);

  if (error) {
    // Runtime degrade: view missing -> Waits on plan 08.
    if (isMissingRelation(error)) {
      renderEmpty(panel, { waitsOnPlan: 8 });
      return;
    }
    console.error("[brain] revive load failed", error);
    renderEmpty(panel, { title: "Revive board could not load.", detail: error.message || "Refresh to retry." });
    return;
  }

  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) {
    renderEmpty(panel, { title: "No SKUs in revive", detail: "Nothing is on the revive checklist right now." });
    return;
  }

  // Read-only board: no end-listing or act buttons (Plan 08 only proposes; owner acts via bell).
  panel.innerHTML =
    '<p class="mb-2 text-xs text-gray-500">' + escHtml(String(rows.length)) +
      " SKU" + (rows.length === 1 ? "" : "s") + " on the revive board. Read-only here.</p>" +
    '<ul class="space-y-2">' + rows.map(rowHtml).join("") + "</ul>";
}
