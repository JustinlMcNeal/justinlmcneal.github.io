/** Shared empty / waits states for Brain tabs (brain/10-brain-page phase 2). */

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/**
 * Render a friendly empty state into panel. Every string is escaped.
 * @param {HTMLElement} panel
 * @param {{ title?: string, detail?: string, waitsOnPlan?: string|number }} [opts]
 *   waitsOnPlan -> "Waits on plan NN" (relation missing). Omit for a zero-rows empty.
 */
export function renderEmpty(panel, opts = {}) {
  if (!panel) return;
  const plan = opts.waitsOnPlan != null && opts.waitsOnPlan !== ""
    ? String(opts.waitsOnPlan).padStart(2, "0")
    : "";
  const title = opts.title || (plan ? `Waits on plan ${plan}` : "No items today");
  const detail = opts.detail || (plan ? "This tab lights up once that plan ships its table or view." : "");
  panel.innerHTML =
    '<div class="brain-empty rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">' +
    '<p class="text-sm font-bold text-gray-700">' + esc(title) + "</p>" +
    (detail ? '<p class="mt-1 text-xs text-gray-500">' + esc(detail) + "</p>" : "") +
    "</div>";
}

/** Shorthand for the missing-relation case. */
export function renderWaits(panel, planNumber, detail) {
  renderEmpty(panel, { waitsOnPlan: planNumber, detail });
}
