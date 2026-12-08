/** Brain Today tab (brain/10-brain-page phase 3). Reads today's brain_notifications; Dismiss only. */

import { getSb, escHtml, easternDateKey, isMissingRelation } from "./client.js";
import { renderEmpty, renderWaits } from "./empty.js";

const COLUMNS = "id, theme, severity, sku, title, detail, created_for_date, created_at, dismissed_at, acted_at";
const LIMIT = 200;

const SEVERITY_CLASS = {
  high: "bg-red-100 text-red-700",
  critical: "bg-red-100 text-red-700",
  medium: "bg-amber-100 text-amber-700",
  warn: "bg-amber-100 text-amber-700",
  low: "bg-gray-100 text-gray-600",
  info: "bg-gray-100 text-gray-600",
};

function fmtTime(ts) {
  if (!ts) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", hour: "numeric", minute: "2-digit",
    }).format(new Date(ts)) + " ET";
  } catch {
    return "";
  }
}

function rowHtml(n) {
  const open = !n.dismissed_at;
  const sev = String(n.severity || "").toLowerCase();
  const sevClass = SEVERITY_CLASS[sev] || "bg-gray-100 text-gray-600";
  const state = !open ? "Dismissed" : n.acted_at ? "Acted" : "Open";
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-4' + (open ? "" : " opacity-60") + '" data-id="' + escHtml(n.id) + '">' +
      '<div class="flex flex-wrap items-center gap-2 text-xs">' +
        '<span class="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">' + escHtml(n.theme || "item") + "</span>" +
        (n.severity ? '<span class="rounded-full px-2 py-0.5 font-semibold ' + sevClass + '">' + escHtml(n.severity) + "</span>" : "") +
        (n.sku ? '<span class="font-mono text-gray-600">' + escHtml(n.sku) + "</span>" : "") +
        '<span class="ml-auto text-gray-400">' + escHtml(state) + (n.created_at ? " · " + escHtml(fmtTime(n.created_at)) : "") + "</span>" +
      "</div>" +
      '<p class="mt-2 text-sm font-bold text-gray-900">' + escHtml(n.title) + "</p>" +
      (n.detail ? '<p class="mt-1 whitespace-pre-line text-sm text-gray-600">' + escHtml(n.detail) + "</p>" : "") +
      (open
        ? '<div class="mt-3"><button type="button" data-dismiss="' + escHtml(n.id) + '" class="min-h-[44px] rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50">Dismiss</button>' +
          '<span class="ml-2 text-xs text-red-600" data-err></span></div>'
        : "") +
    "</li>"
  );
}

async function load(panel) {
  const sb = getSb();
  const today = easternDateKey();
  const { data, error } = await sb
    .from("brain_notifications")
    .select(COLUMNS)
    .eq("created_for_date", today)
    .order("dismissed_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: false })
    .limit(LIMIT);

  if (error) {
    if (isMissingRelation(error)) {
      renderWaits(panel, 3, "The Brain inbox table is not live yet.");
      return;
    }
    renderEmpty(panel, { title: "Could not load today's items.", detail: error.message || "Refresh to retry." });
    return;
  }

  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) {
    renderEmpty(panel, { title: "No items today", detail: "Nothing from the Brain for " + today + " (ET) yet." });
    return;
  }

  const openCount = rows.filter((r) => !r.dismissed_at).length;
  panel.innerHTML =
    '<p class="mb-3 text-xs text-gray-500">' + escHtml(today) + " (ET) · " + openCount + " open of " + rows.length +
    ". Acts stay in the bell.</p>" +
    '<ul class="space-y-3">' + rows.map(rowHtml).join("") + "</ul>";

  panel.querySelectorAll("button[data-dismiss]").forEach((btn) => {
    btn.addEventListener("click", () => dismiss(panel, btn));
  });
}

async function dismiss(panel, btn) {
  const id = btn.getAttribute("data-dismiss");
  if (!id) return;
  const errEl = btn.parentElement?.querySelector("[data-err]");
  btn.disabled = true;
  btn.textContent = "Dismissing…";
  const { error } = await getSb()
    .from("brain_notifications")
    .update({ dismissed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    btn.disabled = false;
    btn.textContent = "Dismiss";
    if (errEl) errEl.textContent = "Could not dismiss. Try again.";
    return;
  }
  await load(panel);
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading today…</p>';
  await load(panel);
}
