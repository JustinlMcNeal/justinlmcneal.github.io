/** Brain Decisions tab (brain/10-brain-page phase 4). Read-only list of brain decisions. */

import { getSb, escHtml, isMissingRelation } from "./client.js";
import { renderEmpty, renderWaits } from "./empty.js";

const LIMIT = 200;
const COLS_VIEW = "id, ts, actor, sku, platform, lever, status, rationale, usage_class, issue_key, repeat_days";
const COLS_TABLE = "id, ts, actor, sku, platform, lever, status, rationale, usage_class, issue_key";

function fmtTs(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }) + " ET";
}

/** Prefer v_brain_decisions_recent (already NOT is_test); fall back to brain_decisions + is_test = false. */
async function loadDecisions(sb) {
  const view = await sb
    .from("v_brain_decisions_recent")
    .select(COLS_VIEW)
    .order("ts", { ascending: false })
    .limit(LIMIT);
  if (!view.error) return { rows: view.data || [], error: null };
  if (!isMissingRelation(view.error)) return { rows: [], error: view.error };

  const table = await sb
    .from("brain_decisions")
    .select(COLS_TABLE)
    .eq("is_test", false)
    .order("ts", { ascending: false })
    .limit(LIMIT);
  if (!table.error) return { rows: table.data || [], error: null };
  return { rows: [], error: table.error };
}

function rowHtml(r) {
  const repeat = r.repeat_days != null && Number(r.repeat_days) > 0
    ? '<span class="ml-2 text-xs text-amber-700">repeat ' + escHtml(r.repeat_days) + "d</span>"
    : "";
  const meta = [r.sku, r.platform, r.actor].filter(Boolean).map(escHtml).join(" · ");
  return (
    '<li class="brain-decision rounded-xl border border-gray-200 bg-white p-3" data-status="' + escHtml(r.status) + '">' +
    '<div class="flex flex-wrap items-center gap-2">' +
    '<span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-700">' + escHtml(r.status || "unknown") + "</span>" +
    '<span class="text-sm font-semibold text-gray-900">' + escHtml(r.lever || "") + "</span>" +
    repeat +
    '<span class="ml-auto text-xs text-gray-500">' + escHtml(fmtTs(r.ts)) + "</span>" +
    "</div>" +
    (meta ? '<p class="mt-1 text-xs text-gray-600 break-words">' + meta + "</p>" : "") +
    (r.rationale ? '<p class="mt-1 text-sm text-gray-800 break-words">' + escHtml(r.rationale) + "</p>" : "") +
    "</li>"
  );
}

function renderList(listEl, rows, status) {
  const shown = status ? rows.filter((r) => String(r.status || "") === status) : rows;
  if (!shown.length) {
    renderEmpty(listEl, { title: status ? "No decisions with that status." : "No decisions yet." });
    return;
  }
  listEl.innerHTML = '<ul class="space-y-2">' + shown.map(rowHtml).join("") + "</ul>";
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading decisions…</p>';

  let sb;
  try {
    sb = getSb();
  } catch (err) {
    console.debug("[brain] decisions client unavailable:", err);
  }
  if (!sb) {
    renderEmpty(panel, { title: "Could not reach the database.", detail: "Refresh to try again." });
    return;
  }

  const { rows, error } = await loadDecisions(sb);
  if (error) {
    if (isMissingRelation(error)) {
      renderWaits(panel, 5);
      return;
    }
    console.debug("[brain] decisions load failed:", error);
    renderEmpty(panel, { title: "Could not load decisions.", detail: error.message || "Refresh to try again." });
    return;
  }
  if (!rows.length) {
    renderEmpty(panel, { title: "No decisions yet.", detail: "Brain decisions show here once Pulse or an act logs one." });
    return;
  }

  const statuses = [...new Set(rows.map((r) => String(r.status || "")).filter(Boolean))].sort();
  panel.innerHTML =
    '<div class="mb-3 flex flex-wrap items-center gap-2">' +
    '<label for="brainDecisionsStatus" class="text-sm font-semibold text-gray-700">Status</label>' +
    '<select id="brainDecisionsStatus" class="min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-base">' +
    '<option value="">All (' + rows.length + ")</option>" +
    statuses.map((s) => {
      const n = rows.filter((r) => String(r.status || "") === s).length;
      return '<option value="' + escHtml(s) + '">' + escHtml(s) + " (" + n + ")</option>";
    }).join("") +
    "</select>" +
    '<span class="text-xs text-gray-500">Newest ' + rows.length + " (max " + LIMIT + ")</span>" +
    "</div>" +
    '<div id="brainDecisionsList"></div>';

  const select = panel.querySelector("#brainDecisionsStatus");
  const listEl = panel.querySelector("#brainDecisionsList");
  renderList(listEl, rows, "");
  select?.addEventListener("change", () => renderList(listEl, rows, select.value));
}
