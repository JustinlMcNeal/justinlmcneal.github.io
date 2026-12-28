/**
 * KK Brain admin desk entry (brain/10-brain-page phase 2; Activity default since brain/56 phase 3).
 * Owns auth, hash tabs, and lazy tab mounts. Tab modules only fill mount(panel).
 * Retired tabs (today, decisions, experiments, revive, acts) redirect to #activity;
 * their modules stay on disk for rollback (see plan 56 RUNBOOK).
 */

import { initAdminNav } from "/js/shared/adminNav.js";
import { requireAdmin } from "/js/shared/guard.js";
import { renderEmpty } from "./empty.js";
import { TAB_IDS, tabFromHash, isRetiredHash, toolSectionFromHash, aliasTarget } from "./tabs.js";

export { TAB_IDS, tabFromHash };

const LOADERS = {
  activity: () => import("./activity.js?v=20261221nd"), // plan 56 phase 3
  performance: () => import("./scores.js?v=20261220ds"), // plan 57; experiment change details 2026-12-16
  gate: () => import("./gate.js"),
  usage: () => import("./usage.js"),
  chat: () => import("./chat.js"), // plan 11 phase 7
  support: () => import("./support.js"), // plan 12 phase 7
  site: () => import("../brainSite.js"), // plan 17 phase 8
  traffic: () => import("./traffic.js?v=20261228today"), // plan 44 phase 7; Today + Last 7 days 2026-12-28
  // tools: static panel (plan 56 phase 6); brainSourcing.js + policyPaste.js self-mount.
};

let pendingSection = null;

const mounted = new Set();

function buildLoginRedirect() {
  const next = location.pathname + location.search + location.hash;
  return "/pages/admin/login.html?next=" + encodeURIComponent(next);
}

async function mountTab(id, panel) {
  if (!LOADERS[id] || mounted.has(id)) return;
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
    const btn = document.getElementById("tab-" + tabId);
    const panel = document.querySelector('[data-panel="' + tabId + '"]');
    const on = tabId === id;
    if (btn) btn.setAttribute("aria-selected", on ? "true" : "false");
    if (panel) panel.classList.toggle("hidden", !on);
  }
  const panel = document.querySelector('[data-panel="' + id + '"]');
  if (panel) mountTab(id, panel);
  if (pendingSection) {
    document.getElementById(pendingSection)?.scrollIntoView({ block: "start" });
    pendingSection = null;
  }
}

/** Rewrite retired tab hashes to #activity; #scores to #performance; #sourcing / #policy to #tools (then scroll there). */
function redirectRetired() {
  if (isRetiredHash(location.hash)) history.replaceState(null, "", "#activity");
  const alias = aliasTarget(location.hash); // #scores -> #performance (plan 57)
  if (alias) history.replaceState(null, "", "#" + alias);
  const section = toolSectionFromHash(location.hash);
  if (section) {
    pendingSection = section;
    history.replaceState(null, "", "#tools");
  }
}

function wireTabs() {
  for (const tabId of TAB_IDS) {
    const btn = document.getElementById("tab-" + tabId);
    if (!btn) continue;
    btn.addEventListener("click", () => {
      if (location.hash !== "#" + tabId) history.replaceState(null, "", "#" + tabId);
      selectTab(tabId);
    });
  }
  window.addEventListener("hashchange", () => {
    redirectRetired();
    selectTab(tabFromHash(location.hash));
  });
}

async function boot() {
  redirectRetired();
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
