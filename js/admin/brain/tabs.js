/**
 * Brain desk tab ids + hash routing (brain/56-brain-activity-log phase 3).
 * Pure module: no DOM, no network, so it can be selftested offline.
 * Activity replaced Today / Decisions / Experiments / Revive / Acts; their
 * old hashes land on #activity. Crew and Market own their own wiring in brain.html.
 */

export const TAB_IDS = ["activity", "scores", "gate", "usage", "chat", "support", "site"];
export const DEFAULT_TAB = "activity";
export const RETIRED_TABS = ["today", "decisions", "experiments", "revive", "acts"];

/** '#gate' -> 'gate'; retired, unknown or auth hashes -> 'activity'. */
export function tabFromHash(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  return TAB_IDS.includes(id) ? id : DEFAULT_TAB;
}

/** True when the hash names a retired tab and should be rewritten to #activity. */
export function isRetiredHash(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  return RETIRED_TABS.includes(id);
}
