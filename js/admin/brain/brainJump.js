/**
 * Brain cross-tab jump (brain/57-scores-tab-upgrade phase 4).
 * Performance -> Activity deep-link: remembers { sku, day } and switches to #activity.
 * activity.js takes the pending focus on mount, or on the event when it is already mounted.
 */

export const ACTIVITY_FOCUS_EVENT = "kk-brain-activity-focus";

let pending = null;

/** Activity filters narrowed to one SKU (and one ET day when given). Pure. */
export function focusFilters(base, focus) {
  const f = { ...(base || {}) };
  if (!focus) return f;
  f.sku = String(focus.sku || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(focus.day || ""))) { f.from = focus.day; f.to = focus.day; }
  return f;
}

/** One-shot read of the pending focus. */
export function takeActivityFocus() {
  const p = pending;
  pending = null;
  return p;
}

/** Remember the focus, tell a mounted Activity tab, then switch to it. */
export function jumpToActivity(focus) {
  pending = { sku: String(focus?.sku || ""), day: String(focus?.day || "") };
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ACTIVITY_FOCUS_EVENT));
  if (location.hash !== "#activity") location.hash = "#activity";
  if (window.scrollTo) window.scrollTo(0, 0);
}
