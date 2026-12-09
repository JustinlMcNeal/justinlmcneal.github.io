/**
 * KK Brain admin desk entry (brain/10-brain-page phase 2).
 * Owns auth, hash tabs, and lazy tab mounts. Tab modules (phases 3-10) only fill mount(panel).
 */

import { initAdminNav } from "/js/shared/adminNav.js";
import { requireAdmin } from "/js/shared/guard.js";
import { renderEmpty } from "./empty.js";

export const TAB_IDS = ['today', 'decisions', 'experiments', 'scores', 'revive', 'acts', 'gate', 'usage', 'chat', 'support', 'site'];
const DEFAULT_TAB = "today";

const LOADERS = {
  today: () => import("./today.js"),
  decisions: () => import("./decisions.js"),
  experiments: () => import("./experiments.js"),
  scores: () => import("./scores.js"),
  revive: () => import("./revive.js"),
  acts: () => import("./acts.js"),
  gate: () => import("./gate.js"),
  usage: () => import("./usage.js"),
  chat: () => import("./chat.js"), // plan 11 phase 7
  support: () => import("./support.js"), // plan 12 phase 7
  site: () => import("../brainSite.js"), // plan 17 phase 8
};

const mounted = new Set();

/** '#gate' -> 'gate'; anything unknown (incl. auth hashes) -> 'today'. */
export function tabFromHash(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  return TAB_IDS.includes(id) ? id : DEFAULT_TAB;
}

function buildLoginRedirect() {
  const next = `${location.pathname}${location.search}${location.hash}`;
  return `/pages/admin/login.html?next=${encodeURIComponent(next)}`;
}

async function mountTab(id, panel) {
  if (mounted.has(id)) return;
  mounted.add(id);
  try {
    const mod = await LOADERS[id]();
    await mod.mount(panel);
  } catch (err) {
    mounted.delete(id);
    console.error("[brain] tab mount failed", id, err);
    renderEmpty(panel, {
      title: "This tab could not load.",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

function selectTab(id) {
  for (const tabId of TAB_IDS) {
    const btn = document.getElementById(`tab-${tabId}`);
    const panel = document.querySelector(`[data-panel="${tabId}"]`);
    const on = tabId === id;
    if (btn) btn.setAttribute("aria-selected", on ? "true" : "false");
    if (panel) panel.classList.toggle("hidden", !on);
  }
  const panel = document.querySelector(`[data-panel="${id}"]`);
  if (panel) mountTab(id, panel);
}

function wireTabs() {
  for (const tabId of TAB_IDS) {
    const btn = document.getElementById(`tab-${tabId}`);
    if (!btn) continue;
    btn.addEventListener("click", () => {
      if (location.hash !== `#${tabId}`) history.replaceState(null, "", `#${tabId}`);
      selectTab(tabId);
    });
  }
  window.addEventListener("hashchange", () => selectTab(tabFromHash(location.hash)));
}

async function boot() {
  const check = await requireAdmin();
  if (!check.ok) {
    location.replace(buildLoginRedirect());
    return;
  }
  await initAdminNav("Brain");
  const status = document.getElementById("brainStatus");
  if (status) status.textContent = "Live Brain state. Read here; acts stay in the bell.";
  wireTabs();
  selectTab(tabFromHash(location.hash));
}

if (typeof document !== "undefined") {
  boot().catch((err) => {
    console.error("[brain] boot failed", err);
    const status = document.getElementById("brainStatus");
    if (status) status.textContent = "Brain page failed to load. Refresh to retry.";
  });
}
