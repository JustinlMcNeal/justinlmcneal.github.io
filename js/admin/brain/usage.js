/** Brain Usage tab (brain/10-brain-page phase 10). brain_settings id=1 + settings_update (changed keys only). */

import { getSb, escHtml, isMissingRelation, invokeSafeAct } from "./client.js";
import { renderEmpty, renderWaits } from "./empty.js";
import { mount as mountPushPrefs } from "./push-prefs.js"; // plan 11 phase 7

const COLS = "id, acts_enabled, act_type_enabled, daily_caps, fail_streak_limit, streak_reset_at, usage_week_pct, usage_entered_at, updated_at, updated_by";
const HEAVY_USAGE_LIMIT_PCT = 70; // mirrors brainGovernorCore.ts
const USAGE_STALE_DAYS = 7;
const FAIL_STREAK_MIN = 1;
const FAIL_STREAK_MAX = 20;
const DAILY_CAP_MAX = 10000;
const GLOBAL_CAP_KEY = "_global";
const KEY_RE = /^[a-z0-9_]{1,64}$/;

function fmtTs(ts) {
  if (!ts) return "never";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  }) + " ET";
}

function asMap(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

/** Same rules as the governor: heavy paused when pct null or >= 70; stale when entered_at null or > 7d. */
export function usageFlags(row, now = new Date()) {
  const raw = row?.usage_week_pct;
  const pct = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  const pctOk = pct !== null && Number.isFinite(pct);
  const heavyPaused = !pctOk || pct >= HEAVY_USAGE_LIMIT_PCT;
  const t = row?.usage_entered_at ? new Date(row.usage_entered_at).getTime() : NaN;
  const usageStale = !Number.isFinite(t) || now.getTime() - t > USAGE_STALE_DAYS * 24 * 3600 * 1000;
  return { pct: pctOk ? pct : null, heavyPaused, usageStale };
}

/**
 * Build a settings_update patch with ONLY changed keys. Maps are shallow-merged
 * server-side, so act_type_enabled / daily_caps carry only the changed entries
 * (null in daily_caps deletes that key). Returns { patch, errors }.
 */
export function buildPatch(orig, form) {
  const patch = {};
  const errors = [];

  if (typeof form.acts_enabled === "boolean" && form.acts_enabled !== (orig.acts_enabled === true)) {
    patch.acts_enabled = form.acts_enabled;
  }

  const oFlags = asMap(orig.act_type_enabled);
  const flagDiff = {};
  for (const [k, v] of Object.entries(form.act_type_enabled || {})) {
    if (!KEY_RE.test(k)) { errors.push("Bad flag name: " + k); continue; }
    if (v !== (oFlags[k] === true)) flagDiff[k] = v;
  }
  if (Object.keys(flagDiff).length) patch.act_type_enabled = flagDiff;

  const oCaps = asMap(orig.daily_caps);
  const capDiff = {};
  for (const [k, raw] of Object.entries(form.daily_caps || {})) {
    if (k !== GLOBAL_CAP_KEY && !KEY_RE.test(k)) { errors.push("Bad cap name: " + k); continue; }
    const s = String(raw ?? "").trim();
    const had = Object.prototype.hasOwnProperty.call(oCaps, k);
    if (s === "") { if (had) capDiff[k] = null; continue; }
    const n = Number(s);
    if (!Number.isInteger(n) || n < 0 || n > DAILY_CAP_MAX) { errors.push("Cap " + k + " must be a whole number 0.." + DAILY_CAP_MAX); continue; }
    if (!had || Number(oCaps[k]) !== n) capDiff[k] = n;
  }
  if (Object.keys(capDiff).length) patch.daily_caps = capDiff;

  if (form.fail_streak_limit !== undefined) {
    const s = String(form.fail_streak_limit).trim();
    const n = Number(s);
    if (s === "" || !Number.isInteger(n) || n < FAIL_STREAK_MIN || n > FAIL_STREAK_MAX) {
      errors.push("Fail streak limit must be a whole number " + FAIL_STREAK_MIN + ".." + FAIL_STREAK_MAX);
    } else if (n !== Number(orig.fail_streak_limit)) {
      patch.fail_streak_limit = n;
    }
  }

  if (form.usage_week_pct !== undefined) {
    const s = String(form.usage_week_pct).trim();
    const o = orig.usage_week_pct === null || orig.usage_week_pct === undefined ? null : Number(orig.usage_week_pct);
    if (s === "") {
      if (o !== null) patch.usage_week_pct = null;
    } else {
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0 || n > 100) errors.push("Weekly usage must be blank or 0..100");
      else if (o === null || Math.round(n * 100) / 100 !== Math.round(o * 100) / 100) patch.usage_week_pct = n;
    }
  }

  return { patch, errors };
}

function pill(on, yes, no) {
  return '<span class="rounded-full px-2 py-0.5 text-xs font-bold ' +
    (on ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800") + '">' + escHtml(on ? yes : no) + "</span>";
}

function render(row) {
  const flags = asMap(row.act_type_enabled);
  const caps = asMap(row.daily_caps);
  const capKeys = Array.from(new Set([GLOBAL_CAP_KEY, ...Object.keys(flags), ...Object.keys(caps)]));
  const u = usageFlags(row);

  const flagRows = Object.keys(flags).length
    ? Object.keys(flags).sort().map((k) =>
      '<label class="flex min-h-[44px] items-center gap-3 rounded-lg border border-gray-200 px-3">' +
      '<input type="checkbox" data-flag="' + escHtml(k) + '" class="h-5 w-5"' + (flags[k] === true ? " checked" : "") + ">" +
      '<span class="text-sm break-all">' + escHtml(k) + "</span></label>").join("")
    : '<p class="text-xs text-gray-500">No act types configured yet.</p>';

  const capRows = capKeys.sort().map((k) =>
    '<label class="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-gray-200 px-3">' +
    '<span class="text-sm break-all">' + escHtml(k === GLOBAL_CAP_KEY ? "_global (all acts)" : k) + "</span>" +
    '<input type="number" inputmode="numeric" min="0" max="' + DAILY_CAP_MAX + '" step="1" data-cap="' + escHtml(k) + '" value="' +
    escHtml(caps[k] ?? "") + '" placeholder="unset" class="w-28 rounded border border-gray-300 px-2 py-1 text-base">' +
    "</label>").join("");

  return (
    '<div class="space-y-4">' +
    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-900">Usage governor</h3>' +
    '<div class="mt-2 flex flex-wrap items-center gap-2">' +
    pill(u.heavyPaused, "Heavy work paused", "Heavy work allowed") +
    pill(u.usageStale, "Usage stale", "Usage fresh") +
    "</div>" +
    '<p class="mt-2 text-xs text-gray-600">Weekly usage: ' + escHtml(u.pct === null ? "not entered" : u.pct + "%") +
    " \u00b7 entered " + escHtml(fmtTs(row.usage_entered_at)) + ". Heavy work pauses at " + HEAVY_USAGE_LIMIT_PCT +
    "% or when blank; stale after " + USAGE_STALE_DAYS + " days.</p>" +
    '<label class="mt-3 flex min-h-[44px] items-center justify-between gap-3">' +
    '<span class="text-sm">Weekly usage % (blank = unknown)</span>' +
    '<input type="number" inputmode="decimal" min="0" max="100" step="0.01" data-field="usage_week_pct" value="' +
    escHtml(row.usage_week_pct ?? "") + '" class="w-28 rounded border border-gray-300 px-2 py-1 text-base"></label>' +
    "</section>" +

    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-900">Kill switch</h3>' +
    '<label class="mt-2 flex min-h-[44px] items-center gap-3">' +
    '<input type="checkbox" data-field="acts_enabled" class="h-5 w-5"' + (row.acts_enabled === true ? " checked" : "") + ">" +
    '<span class="text-sm font-semibold">Safe acts enabled</span></label>' +
    '<p class="text-xs text-gray-600">Off = every act refuses with kill_switch_off.</p>' +
    '<label class="mt-3 flex min-h-[44px] items-center justify-between gap-3">' +
    '<span class="text-sm">Fail streak limit (' + FAIL_STREAK_MIN + "\u2013" + FAIL_STREAK_MAX + ")</span>" +
    '<input type="number" inputmode="numeric" min="' + FAIL_STREAK_MIN + '" max="' + FAIL_STREAK_MAX + '" step="1" data-field="fail_streak_limit" value="' +
    escHtml(row.fail_streak_limit ?? "") + '" class="w-28 rounded border border-gray-300 px-2 py-1 text-base"></label>' +
    '<p class="text-xs text-gray-500">Streak counted since ' + escHtml(fmtTs(row.streak_reset_at)) + ".</p>" +
    "</section>" +

    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-900">Act types</h3>' +
    '<div class="mt-2 grid gap-2 sm:grid-cols-2">' + flagRows + "</div>" +
    "</section>" +

    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-900">Daily caps</h3>' +
    '<p class="text-xs text-gray-600">Blank = no cap set, which makes that type refuse. 0..' + DAILY_CAP_MAX + ".</p>" +
    '<div class="mt-2 grid gap-2 sm:grid-cols-2">' + capRows + "</div>" +
    "</section>" +

    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<label class="block text-sm">Note (optional)' +
    '<input type="text" maxlength="500" data-field="note" class="mt-1 w-full rounded border border-gray-300 px-2 py-2 text-base"></label>' +
    '<div class="mt-3 flex flex-wrap items-center gap-3">' +
    '<button type="button" data-usage-save class="min-h-[44px] rounded-lg bg-black px-5 text-sm font-semibold text-white">Save changes</button>' +
    '<span data-usage-msg class="text-xs text-gray-600"></span></div>' +
    '<p class="mt-2 text-xs text-gray-500">Only changed keys are sent (settings_update). Last updated ' +
    escHtml(fmtTs(row.updated_at)) + (row.updated_by ? " by " + escHtml(row.updated_by) : "") + ".</p>" +
    "</section>" +
    "</div>"
  );
}

function readForm(panel) {
  const q = (sel) => panel.querySelector(sel);
  const form = { act_type_enabled: {}, daily_caps: {} };
  const ae = q('[data-field="acts_enabled"]');
  if (ae) form.acts_enabled = ae.checked;
  const fs = q('[data-field="fail_streak_limit"]');
  if (fs) form.fail_streak_limit = fs.value;
  const up = q('[data-field="usage_week_pct"]');
  if (up) form.usage_week_pct = up.value;
  panel.querySelectorAll("[data-flag]").forEach((el) => { form.act_type_enabled[el.getAttribute("data-flag")] = el.checked; });
  panel.querySelectorAll("[data-cap]").forEach((el) => { form.daily_caps[el.getAttribute("data-cap")] = el.value; });
  return form;
}

/** Plan 11 phase 7: push prefs subsection below the settings form (re-mounted after each render). */
function mountPrefsSection(panel) {
  const box = document.createElement("div");
  box.className = "mt-4";
  box.setAttribute("data-push-prefs", "");
  panel.appendChild(box);
  mountPushPrefs(box).catch((err) => console.debug("[brain] push prefs mount failed:", err));
}

async function loadSettings(sb) {
  const { data, error } = await sb.from("brain_settings").select(COLS).eq("id", 1).limit(1).maybeSingle();
  return { row: data || null, error };
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading settings\u2026</p>';

  let sb;
  try { sb = getSb(); } catch (err) { console.debug("[brain] usage client unavailable:", err); }
  if (!sb) {
    renderEmpty(panel, { title: "Could not reach the database.", detail: "Refresh to try again." });
    return;
  }

  const { row, error } = await loadSettings(sb);
  if (error) {
    if (isMissingRelation(error)) { renderWaits(panel, 9); return; }
    console.debug("[brain] usage load failed:", error);
    renderEmpty(panel, { title: "Could not load Brain settings.", detail: error.message || "Refresh to try again." });
    return;
  }
  if (!row) {
    renderEmpty(panel, { title: "No settings row yet.", detail: "brain_settings id = 1 is missing, so every act refuses." });
    return;
  }

  let orig = row;
  panel.innerHTML = render(orig); mountPrefsSection(panel);

  if (panel.dataset.usageBound === "1") return;
  panel.dataset.usageBound = "1";
  panel.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-usage-save]");
    if (!btn || btn.disabled) return;
    const msgEl = panel.querySelector("[data-usage-msg]");
    const { patch, errors } = buildPatch(orig, readForm(panel));
    if (errors.length) { if (msgEl) msgEl.textContent = errors.join(" "); return; }
    const keys = Object.keys(patch);
    if (!keys.length) { if (msgEl) msgEl.textContent = "Nothing changed."; return; }
    if (!window.confirm("Save these Brain settings: " + keys.join(", ") + "?")) return;
    const noteEl = panel.querySelector('[data-field="note"]');
    const body = { mode: "settings_update", ...patch };
    const note = noteEl ? noteEl.value.trim().slice(0, 500) : "";
    if (note) body.note = note;
    btn.disabled = true;
    btn.textContent = "Saving\u2026";
    const res = await invokeSafeAct(body);
    btn.disabled = false;
    btn.textContent = "Save changes";
    if (!res.ok) { if (msgEl) msgEl.textContent = "Not saved: " + res.message; return; }
    const fresh = await loadSettings(sb);
    if (fresh.row) { orig = fresh.row; panel.innerHTML = render(orig); mountPrefsSection(panel); }
    const m = panel.querySelector("[data-usage-msg]");
    if (m) m.textContent = "Saved: " + keys.join(", ") + ".";
  });
}
