/**
 * Season calendar editor (brain/32-seasonal-engine phase 11).
 * Phone page: list brain_seasons rows, edit event_on, window dates and themed share (25-50), Save.
 * Reads brain_seasons (authenticated SELECT only). Save POSTs mode season_upsert to brain-ebay-pulse
 * as the signed-in admin; the browser never updates the table directly. Never calls a marketplace.
 * Mounts into [data-seasons-mount] on pages/admin/seasons.html and pages/admin/brain.html (Tools tab).
 */

import { getSb, escHtml, isMissingRelation } from "/js/admin/brain/client.js";

const PULSE_FN = "brain-ebay-pulse";
const UPSERT_MODE = "season_upsert";
const SEASON_COLS = "slug, name, event_on, lead_days, post_season_days, window_start, window_end, themed_share_pct, active";
const SHARE_MIN = 25;
const SHARE_MAX = 50;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Plain words for season_upsert refusal codes. */
export const SEASON_ERRORS = {
  admin_only: "Sign in as an admin first.",
  bad_slug: "That season id is not valid.",
  bad_event_on: "Event date must be a date or blank.",
  bad_window_start: "Window start must be a date or blank.",
  bad_window_end: "Window end must be a date or blank.",
  share_out_of_range: "Themed share must be 25 to 50.",
  nothing_to_save: "Nothing changed.",
  window_start_after_end: "Window start is after window end.",
  season_read_failed: "Could not read the season, so nothing changed.",
  season_not_found: "No season with that id.",
  decision_failed: "Could not write the decision log, so nothing changed.",
  season_update_failed: "The season row did not save.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
};

export function seasonMessage(res) {
  if (!res) return "Season save is unavailable right now.";
  const plain = SEASON_ERRORS[res.error] || "";
  const msg = typeof res.detail === "string" ? res.detail : typeof res.message === "string" ? res.message : "";
  if (plain && msg && msg !== plain) return plain + " (" + msg + ")";
  return plain || msg || (res.ok ? "Saved." : "Season save is unavailable right now.");
}

/** Validate a form patch before it leaves the phone. Returns { ok, patch } or { ok:false, error }. */
export function buildPatch(row, form) {
  const patch = {};
  for (const k of ["event_on", "window_start", "window_end"]) {
    const v = String(form[k] ?? "").trim();
    if (v && !DATE_RE.test(v)) return { ok: false, error: "bad_" + k };
    const next = v || null;
    if ((row[k] || null) !== next) patch[k] = next;
  }
  const share = Number(form.themed_share_pct);
  if (!Number.isInteger(share) || share < SHARE_MIN || share > SHARE_MAX) return { ok: false, error: "share_out_of_range" };
  if (Number(row.themed_share_pct) !== share) patch.themed_share_pct = share;
  const ws = "window_start" in patch ? patch.window_start : row.window_start;
  const we = "window_end" in patch ? patch.window_end : row.window_end;
  if (ws && we && ws > we) return { ok: false, error: "window_start_after_end" };
  if (!Object.keys(patch).length) return { ok: false, error: "nothing_to_save" };
  return { ok: true, patch };
}

/** POST { mode: season_upsert, slug, season: patch } to brain-ebay-pulse. Never retries. */
export async function saveSeason(slug, patch) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: seasonMessage(null) };
    const { data, error } = await sb.functions.invoke(PULSE_FN, { body: { mode: UPSERT_MODE, slug, season: patch } });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok !== false && !res.error);
      return { ok, data: res, message: seasonMessage(res) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") {
      res = await ctx.json().catch(() => null);
      if (!res && ctx.status === 401) res = { ok: false, error: "unauthorized" };
      if (!res && ctx.status === 403) res = { ok: false, error: "forbidden" };
    }
    return { ok: false, data: res, message: seasonMessage(res) };
  } catch (err) {
    console.debug("[brain] season save unavailable:", err);
    return { ok: false, data: null, message: seasonMessage(null) };
  }
}

async function loadSeasons() {
  const sb = getSb();
  if (!sb) return { rows: [], note: "Supabase is not ready." };
  const { data, error } = await sb.from("brain_seasons").select(SEASON_COLS).order("window_start", { ascending: true, nullsFirst: false });
  if (error) {
    if (isMissingRelation(error)) return { rows: [], note: "Season table is not applied yet (plan 32 phase 13)." };
    return { rows: [], note: "Could not read seasons: " + (error.message || "error") };
  }
  return { rows: data || [], note: "" };
}

const LABEL = "block text-[10px] font-black uppercase tracking-[.14em] text-gray-500";
const INPUT = "w-full border-4 border-black px-3 py-2.5 text-base bg-white min-h-[48px] focus-visible:outline focus-visible:outline-4 focus-visible:outline-kkpink focus-visible:outline-offset-2";
const SAVE = "season-save w-full border-4 border-black bg-black text-white font-black uppercase tracking-[.12em] text-base min-h-[60px] hover:bg-gray-900 disabled:opacity-40";

function field(slug, key, label, type, value, extra = "") {
  const id = "season-" + slug + "-" + key;
  return '<div><label for="' + id + '" class="' + LABEL + '">' + label + "</label>" +
    '<input id="' + id + '" data-key="' + key + '" type="' + type + '" value="' + escHtml(value ?? "") + '" class="' + INPUT + '" ' + extra + "></div>";
}

function cardHtml(row) {
  const slug = escHtml(row.slug);
  const status = row.active ? "Active" : "Inactive";
  return '<form class="season-card bg-white border-4 border-black p-3 sm:p-4" data-slug="' + slug + '">' +
    '<div class="flex flex-wrap items-center justify-between gap-2 mb-3">' +
    '<div><div class="text-[10px] font-black uppercase tracking-[.14em] text-gray-500">' + slug + "</div>" +
    '<h3 class="font-black text-lg sm:text-2xl uppercase tracking-tighter">' + escHtml(row.name || row.slug) + "</h3></div>" +
    '<span class="border-2 border-black px-2 py-1 text-[10px] font-black uppercase tracking-[.14em]">' + status + "</span></div>" +
    '<div class="season-grid">' +
    field(slug, "event_on", "Event date", "date", row.event_on) +
    field(slug, "window_start", "Window start", "date", row.window_start) +
    field(slug, "window_end", "Window end", "date", row.window_end) +
    field(slug, "themed_share_pct", "Themed share % (25-50)", "number", row.themed_share_pct, 'min="25" max="50" step="1" inputmode="numeric"') +
    "</div>" +
    '<p class="text-xs text-gray-500 mt-2">Lead ' + escHtml(row.lead_days ?? 35) + " days before the window. Post-season " + escHtml(row.post_season_days ?? 14) + " days.</p>" +
    '<button type="submit" class="' + SAVE + ' mt-3">Save</button>' +
    '<p class="season-result text-sm font-bold mt-2" aria-live="polite"></p></form>';
}

function readForm(form) {
  const out = {};
  for (const el of form.querySelectorAll("input[data-key]")) out[el.dataset.key] = el.value;
  return out;
}

function shellHtml() {
  return '<div class="space-y-4" data-seasons-root>' +
    '<p class="text-xs sm:text-sm text-gray-600">Season rows drive themed parcel share and season proposals. Save goes through the brain (season_upsert) and logs a decision. Nothing here touches eBay or Amazon.</p>' +
    '<button type="button" data-seasons-refresh class="border-4 border-black bg-white text-black px-4 font-black uppercase tracking-[.12em] text-xs min-h-[44px] hover:bg-gray-50">Refresh</button>' +
    '<p data-seasons-note class="text-xs font-bold text-gray-600"></p>' +
    '<div data-seasons-list class="flex flex-col gap-4"></div></div>';
}

function ensureStyle() {
  if (document.getElementById("kkSeasonStyle")) return;
  const s = document.createElement("style");
  s.id = "kkSeasonStyle";
  s.textContent = ".season-grid{display:grid;grid-template-columns:1fr;gap:.75rem}" +
    "@media (min-width:640px){.season-grid{grid-template-columns:1fr 1fr}}";
  document.head.appendChild(s);
}

async function render(mount) {
  const list = mount.querySelector("[data-seasons-list]");
  const note = mount.querySelector("[data-seasons-note]");
  note.textContent = "Loading seasons...";
  const { rows, note: msg } = await loadSeasons();
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  note.textContent = msg || (rows.length ? rows.length + " seasons." : "No seasons yet.");
  list.innerHTML = rows.map(cardHtml).join("");
  for (const form of list.querySelectorAll("form.season-card")) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const row = bySlug.get(form.dataset.slug);
      const out = form.querySelector(".season-result");
      const btn = form.querySelector("button[type=submit]");
      if (!row) { out.textContent = SEASON_ERRORS.season_not_found; return; }
      const v = buildPatch(row, readForm(form));
      if (!v.ok) { out.textContent = SEASON_ERRORS[v.error] || v.error; return; }
      btn.disabled = true;
      out.textContent = "Saving...";
      const res = await saveSeason(row.slug, v.patch);
      btn.disabled = false;
      if (res.ok && res.data?.season) bySlug.set(row.slug, res.data.season);
      out.textContent = res.ok ? "Saved. Decision " + (res.data?.decision_id || "logged") + "." : res.message;
    });
  }
}

export async function mountSeasons(mount) {
  if (!mount || mount.dataset.seasonsReady) return;
  mount.dataset.seasonsReady = "1";
  ensureStyle();
  mount.innerHTML = shellHtml();
  mount.querySelector("[data-seasons-refresh]").addEventListener("click", () => render(mount));
  await render(mount);
}

async function boot() {
  const mounts = [...document.querySelectorAll("[data-seasons-mount]")];
  if (!mounts.length) return;
  if (document.body?.dataset.seasonsPage === "1") {
    const [{ requireAdmin }, { initAdminNav }] = await Promise.all([
      import("/js/shared/guard.js"),
      import("/js/shared/adminNav.js"),
    ]);
    const check = await requireAdmin();
    if (!check?.ok) { location.replace("/pages/admin/login.html"); return; }
    await initAdminNav("Seasons");
  }
  for (const m of mounts) await mountSeasons(m);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}
