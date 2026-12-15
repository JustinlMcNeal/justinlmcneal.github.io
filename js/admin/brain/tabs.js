/**
 * Brain desk tab ids + hash routing (brain/56-brain-activity-log phase 3).
 * Pure module: no DOM, no network, so it can be selftested offline.
 * Activity replaced Today / Decisions / Experiments / Revive / Acts; their
 * old hashes land on #activity. Crew and Market own their own wiring in brain.html.
 * Tools (plan 56 phase 6) holds Find supplier alts + Policy notice; #sourcing and
 * #policy land on #tools and scroll to that section.
 */

export const TAB_IDS = ["activity", "performance", "gate", "usage", "chat", "support", "site", "traffic", "tools"];
export const DEFAULT_TAB = "activity";
export const RETIRED_TABS = ["today", "decisions", "experiments", "revive", "acts"];
/** Old floating-section hashes that now live inside the Tools tab. */
export const TOOL_SECTIONS = ["sourcing", "policy"];
/** Renamed tabs: old hash -> new tab id (plan 57 phase 2: Scores is now Performance). */
export const TAB_ALIASES = Object.freeze({ scores: "performance" });

/** '#gate' -> 'gate'; retired, unknown or auth hashes -> 'activity'. */
export function tabFromHash(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  if (TOOL_SECTIONS.includes(id)) return "tools";
  if (TAB_ALIASES[id]) return TAB_ALIASES[id];
  return TAB_IDS.includes(id) ? id : DEFAULT_TAB;
}

/** '#sourcing' -> 'sourcing' (a section inside #tools); anything else -> null. */
export function toolSectionFromHash(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  return TOOL_SECTIONS.includes(id) ? id : null;
}

/** True when the hash names a retired tab and should be rewritten to #activity. */
export function isRetiredHash(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  return RETIRED_TABS.includes(id);
}

/** '#scores' -> 'performance' (renamed tab, rewrite the hash); anything else -> null. */
export function aliasTarget(hash) {
  const id = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(TAB_ALIASES, id) ? TAB_ALIASES[id] : null;
}
