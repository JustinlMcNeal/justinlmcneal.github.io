/**
 * Brain soft-refresh (brain/56-brain-activity-log phase 13).
 * Re-runs a cheap Supabase/admin read every 30s while its tab panel is shown and the browser tab is visible.
 * Paused when document.visibilityState is hidden or the panel has the hidden class (another Brain tab).
 * Zero AI / Grok / dispatch. No full-page reload.
 */

export const SOFT_REFRESH_MS = 30000;

/** True when the panel is the open Brain tab and the browser tab is visible. */
export function panelActive(panel, doc = globalThis.document) {
  if (!panel || !doc) return false;
  if (doc.visibilityState === "hidden") return false;
  if (panel.isConnected === false) return false;
  return !(panel.classList && panel.classList.contains("hidden"));
}

/**
 * Start a soft-refresh timer for one panel. refresh() must be a read-only async function.
 * Returns { stop, tick }. tick(true) forces a run when the panel is active (selftest hook).
 */
export function startSoftRefresh(panel, refresh, opts = {}) {
  const ms = Math.max(Number(opts.ms) || SOFT_REFRESH_MS, 10000);
  const doc = opts.doc ?? globalThis.document;
  let last = Date.now();
  let busy = false;
  let timer = null;
  async function tick(force) {
    if (busy || !panelActive(panel, doc)) return false;
    if (!force && Date.now() - last < ms - 1000) return false;
    busy = true;
    last = Date.now();
    try {
      await refresh();
    } catch (err) {
      console.warn("[brain/soft-refresh]", err);
    } finally {
      busy = false;
    }
    return true;
  }
  const onVis = () => { if (doc && doc.visibilityState === "visible") tick(false); };
  if (typeof setInterval === "function") timer = setInterval(() => { tick(false); }, ms);
  if (doc && doc.addEventListener) doc.addEventListener("visibilitychange", onVis);
  return {
    tick,
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      if (doc && doc.removeEventListener) doc.removeEventListener("visibilitychange", onVis);
    },
  };
}
