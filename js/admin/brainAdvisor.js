/**
 * Brain Advisor reader (brain/18-advisor phase 5).
 * Lists published weekly Advisor digests and theme "advisor" bells. Read-only.
 * Mounts only when #brain-advisor or [data-brain-panel=advisor] is already on the page.
 * This file does not add that hook and never writes anything.
 */

import { getSb, escHtml, isMissingRelation } from "./brain/client.js";

const MOUNT_SELECTOR = "#brain-advisor, [data-brain-panel=advisor]";
const DIGEST_TABLE = "brain_advisor_digests";
const BELL_TABLE = "brain_notifications";
const THEME = "advisor";
const LIST_LIMIT = 8;

/** Find the existing mount point, or null (then nothing renders). */
export function findMount(doc = globalThis.document) {
  if (!doc || typeof doc.querySelector !== "function") return null;
  return doc.querySelector(MOUNT_SELECTOR);
}

/** Published digests, newest week first. Returns { rows, missing, error }. */
export async function loadDigests(sb = getSb()) {
  if (!sb?.from) return { rows: [], missing: false, error: "no_client" };
  const { data, error } = await sb
    .from(DIGEST_TABLE)
    .select("id, week_start, body, suggestions, usage_class, status, notification_id, created_at")
    .eq("status", "published")
    .order("week_start", { ascending: false })
    .limit(LIST_LIMIT);
  if (error) return { rows: [], missing: isMissingRelation(error), error: error.message || "read_failed" };
  return { rows: Array.isArray(data) ? data : [], missing: false, error: null };
}

/** Theme "advisor" bells, newest first. Returns { rows, error }. */
export async function loadBells(sb = getSb()) {
  if (!sb?.from) return { rows: [], error: "no_client" };
  const { data, error } = await sb
    .from(BELL_TABLE)
    .select("id, theme, severity, title, detail, payload, decision_id, created_at, dismissed_at")
    .eq("theme", THEME)
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (error) return { rows: [], error: error.message || "read_failed" };
  return { rows: Array.isArray(data) ? data : [], error: null };
}

function suggestionList(s) {
  const list = Array.isArray(s) ? s : [];
  if (!list.length) return "";
  const items = list.map((x) => {
    const text = typeof x === "string" ? x : (x && (x.text || x.title)) || "";
    return text ? "<li>" + escHtml(text) + "</li>" : "";
  }).join("");
  return items ? "<ul class=\"brain-advisor-suggestions\">" + items + "</ul>" : "";
}

/** HTML for the digest list (pure; safe to unit test). */
export function renderDigests(rows) {
  if (!rows || !rows.length) return "<p class=\"brain-advisor-empty\">No published Advisor digest yet.</p>";
  return rows.map((r) => {
    const test = r.is_test ? " (test)" : "";
    return "<article class=\"brain-advisor-digest\" data-digest-id=\"" + escHtml(r.id) + "\">"
      + "<h4>Week of " + escHtml(r.week_start) + test + "</h4>"
      + "<p>" + escHtml(r.body) + "</p>"
      + suggestionList(r.suggestions)
      + "</article>";
  }).join("");
}

/** HTML for the advisor bell list (pure). */
export function renderBells(rows) {
  if (!rows || !rows.length) return "";
  const items = rows.map((b) => {
    const test = b.payload && b.payload.is_test ? " [test]" : "";
    const done = b.dismissed_at ? " (dismissed)" : "";
    return "<li><b>" + escHtml(b.title) + "</b>" + escHtml(test + done)
      + (b.detail ? "<br><span>" + escHtml(b.detail) + "</span>" : "") + "</li>";
  }).join("");
  return "<h4>Advisor bells</h4><ul class=\"brain-advisor-bells\">" + items + "</ul>";
}

/** Render into an existing panel. Read-only. */
export async function mount(panel = findMount()) {
  if (!panel) return false;
  panel.innerHTML = "<p>Loading Advisor digests…</p>";
  try {
    const [digests, bells] = await Promise.all([loadDigests(), loadBells()]);
    if (digests.missing) {
      panel.innerHTML = "<p class=\"brain-advisor-empty\">Advisor digests are not set up yet.</p>";
      return true;
    }
    const err = digests.error || bells.error;
    panel.innerHTML = (err ? "<p class=\"brain-advisor-error\">Some Advisor data could not be read.</p>" : "")
      + renderDigests(digests.rows) + renderBells(bells.rows);
  } catch (e) {
    console.debug("[brain] advisor unavailable:", e);
    panel.innerHTML = "<p class=\"brain-advisor-error\">Advisor digests are unavailable right now.</p>";
  }
  return true;
}

/** Auto-mount only when the hook is already present. */
function autoMount() {
  const panel = findMount();
  if (panel) mount(panel);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoMount);
  else autoMount();
}
