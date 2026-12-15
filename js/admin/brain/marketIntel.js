/**
 * Brain market intel paste screen (brain/33-market-intel phase 4).
 * Phone-first: one column, 16px text. Paste a Seller Hub / Terapeak export you already downloaded
 * (or own-sales rows), Preview (dry_run, writes nothing), then Ingest. Posts brain-ebay-pulse
 * { mode: "comps_ingest" | "comps_void" } through the shared admin client (admin JWT).
 * Never fetches eBay pages, never calls Apify, never changes a price, title or listing.
 * Gap outputs are proposed decisions only (server side). Server strings are escaped before innerHTML.
 * Owns its own tab show/hide (index.js TAB_IDS does not list "market"), same pattern as the Crew tab.
 */

import { escHtml, getSb } from "./client.js";

const PULSE_FN = "brain-ebay-pulse";
const MAX_PASTE = 200000; // mirrors MAX_PASTE_CHARS in _shared/marketIntelCore.ts
const SOURCES = [
  ["seller_hub_export_paste", "Seller Hub export (paste)"],
  ["terapeak_export_paste", "Terapeak export (paste)"],
  ["own_sales", "Own sales rows"],
];
const SOURCE_IDS = SOURCES.map((s) => s[0]);
const TAB = "market";

const INPUT_CLASS = "w-full rounded-xl border border-gray-300 p-3 text-base";
const LABEL_CLASS = "block text-base font-bold mb-1";
const BTN_CLASS = "w-full rounded-xl font-bold text-base py-3";

const ERRORS = {
  paste_required: "Paste the export text first (header row plus data rows).",
  paste_too_long: "That paste is over 200,000 characters. Split it and try again.",
  source_not_allowed: "That source is not allowed (see POLICY.md).",
  source_not_pasteable: "That source cannot be pasted here.",
  no_valid_rows: "No usable rows found. Check the header has a Title or SKU column.",
  bad_request: "The request was not accepted.",
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
  import_insert_failed: "Could not save the import. Nothing was kept.",
  comps_insert_failed: "Could not save the rows; the batch was voided.",
  void_import_failed: "Could not void that import.",
  void_comps_failed: "Could not void the rows of that import.",
};

/** Build the comps_ingest body. Returns { ok, body } or { ok:false, message }. */
export function buildIngestBody(fields, dryRun) {
  const paste = String(fields?.paste ?? "").trim();
  if (!paste) return { ok: false, message: ERRORS.paste_required };
  if (paste.length > MAX_PASTE) return { ok: false, message: ERRORS.paste_too_long };
  const source = String(fields?.source ?? "").trim();
  if (!SOURCE_IDS.includes(source)) return { ok: false, message: ERRORS.source_not_allowed };
  const body = { mode: "comps_ingest", source, paste };
  const label = String(fields?.label ?? "").trim();
  if (label) body.label = label.slice(0, 120);
  if (fields?.is_test === true) body.is_test = true;
  if (dryRun) body.dry_run = true;
  return { ok: true, body };
}

/** Build the comps_void body. */
export function buildVoidBody(importId, reason) {
  const id = String(importId ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "Not a valid import id." };
  return { ok: true, body: { mode: "comps_void", import_id: id, reason: String(reason || "voided from phone screen").slice(0, 200) } };
}

function errMessage(res) {
  const code = res && res.error;
  return ERRORS[code] || (code ? "Refused: " + code : "Market intel is unavailable right now.");
}

/** POST to brain-ebay-pulse. Returns { ok, data, message }. Never retries. */
export async function invokePulse(body) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: errMessage(null) };
    const { data, error } = await sb.functions.invoke(PULSE_FN, { body });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok !== false && !res.error);
      return { ok, data: res, message: ok ? "Done." : errMessage(res) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") {
      res = await ctx.json().catch(() => null);
      if (!res && ctx.status === 401) res = { ok: false, error: "unauthorized" };
      if (!res && ctx.status === 403) res = { ok: false, error: "forbidden" };
    }
    return { ok: false, data: res, message: errMessage(res) };
  } catch (err) {
    console.debug("[brain] market intel unavailable:", err);
    return { ok: false, data: null, message: errMessage(null) };
  }
}

function money(cents) {
  return typeof cents === "number" ? "$" + (cents / 100).toFixed(2) : "-";
}

function previewHtml(data) {
  const rows = Array.isArray(data?.preview) ? data.preview : [];
  const errs = Array.isArray(data?.parse_errors) ? data.parse_errors : [];
  const items = rows.map((r) =>
    '<li class="border-b border-gray-100 py-2">' +
      '<div class="font-bold">' + escHtml(r.sku || "(no SKU)") + " · " + escHtml(money(r.price_cents)) + "</div>" +
      '<div class="text-gray-700">' + escHtml(r.title || "") + "</div>" +
      '<div class="text-gray-500">Sold ' + escHtml(r.sold_qty ?? "-") + (r.observed_on ? " · " + escHtml(r.observed_on) : "") + "</div>" +
    "</li>").join("");
  return (
    '<p class="font-bold">' + escHtml(data?.row_count ?? rows.length) + " rows read. Showing first " + rows.length + ". Nothing saved yet.</p>" +
    (errs.length ? '<p class="text-red-700">Skipped: ' + escHtml(errs.slice(0, 10).join(", ")) + "</p>" : "") +
    '<ul class="mt-2">' + items + "</ul>"
  );
}

function resultHtml(data) {
  const proposed = Array.isArray(data?.proposed) ? data.proposed.length : 0;
  const skipped = Array.isArray(data?.skipped) ? data.skipped.length : 0;
  return (
    '<p class="font-bold">Saved import ' + escHtml(data?.import_id || "") + ".</p>" +
    '<p>Rows: ' + escHtml(data?.row_count ?? data?.written ?? "-") + " · Gap proposals: " + proposed + " · Skipped: " + skipped + "</p>" +
    '<p class="text-gray-500">Proposals only. No price or listing was changed.</p>' +
    (data?.import_id ? '<button type="button" data-market-void="' + escHtml(data.import_id) + '" class="' + BTN_CLASS + ' mt-3 border border-red-300 text-red-700 bg-white">Void this import</button>' : "")
  );
}

function formHtml() {
  const opts = SOURCES.map(([id, label]) => '<option value="' + id + '">' + escHtml(label) + "</option>").join("");
  return (
    '<form data-market-form class="flex flex-col gap-4 text-base" novalidate>' +
      '<p class="text-base text-gray-700">Paste an export you already downloaded. Approved sources only; no scraping. Results are proposals, never automatic changes.</p>' +
      '<div><label for="marketSource" class="' + LABEL_CLASS + '">Source</label>' +
      '<select id="marketSource" name="source" class="' + INPUT_CLASS + '">' + opts + "</select></div>" +
      '<div><label for="marketPaste" class="' + LABEL_CLASS + '">Export text (CSV or TSV, header first)</label>' +
      '<textarea id="marketPaste" name="paste" rows="8" maxlength="' + MAX_PASTE + '" required class="' + INPUT_CLASS + '" placeholder="Title,SKU,Avg sold price,Total sold"></textarea></div>' +
      '<div><label for="marketLabel" class="' + LABEL_CLASS + '">Label (optional)</label>' +
      '<input id="marketLabel" name="label" type="text" maxlength="120" autocomplete="off" class="' + INPUT_CLASS + '"></div>' +
      '<label for="marketIsTest" class="flex items-center gap-3 text-base font-bold"><input id="marketIsTest" name="is_test" type="checkbox" checked class="h-6 w-6 rounded border-gray-300">This is a test</label>' +
      '<button type="button" data-market-preview class="' + BTN_CLASS + ' border border-gray-300 bg-white">Preview</button>' +
      '<button type="button" data-market-ingest disabled class="' + BTN_CLASS + ' bg-black text-white disabled:opacity-40">Ingest</button>' +
      '<p data-market-status role="status" aria-live="polite" class="text-base text-gray-700"></p>' +
      '<div data-market-out class="text-base"></div>' +
    "</form>"
  );
}

function setStatus(form, msg, isError) {
  const el = form.querySelector("[data-market-status]");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("text-red-700", Boolean(isError));
  el.classList.toggle("text-gray-700", !isError);
}

function readFields(form) {
  const fd = new FormData(form);
  return { source: fd.get("source"), paste: fd.get("paste"), label: fd.get("label"), is_test: Boolean(form.querySelector("#marketIsTest")?.checked) };
}

async function run(form, dryRun) {
  const out = form.querySelector("[data-market-out]");
  const ingestBtn = form.querySelector("[data-market-ingest]");
  const built = buildIngestBody(readFields(form), dryRun);
  if (!built.ok) return setStatus(form, built.message, true);
  for (const b of form.querySelectorAll("button")) b.disabled = true;
  setStatus(form, dryRun ? "Reading paste..." : "Saving...", false);
  const res = await invokePulse(built.body);
  for (const b of form.querySelectorAll("button")) b.disabled = false;
  if (!res.ok) {
    if (ingestBtn) ingestBtn.disabled = true;
    return setStatus(form, res.message, true);
  }
  if (dryRun) {
    if (out) out.innerHTML = previewHtml(res.data);
    if (ingestBtn) ingestBtn.disabled = false;
    return setStatus(form, "Preview ready. Check it, then tap Ingest.", false);
  }
  if (out) out.innerHTML = resultHtml(res.data);
  if (ingestBtn) ingestBtn.disabled = true;
  setStatus(form, "Ingested.", false);
}

async function onVoid(form, importId) {
  const built = buildVoidBody(importId);
  if (!built.ok) return setStatus(form, built.message, true);
  setStatus(form, "Voiding...", false);
  const res = await invokePulse(built.body);
  if (!res.ok) return setStatus(form, res.message, true);
  const out = form.querySelector("[data-market-out]");
  if (out) out.innerHTML = "";
  setStatus(form, "Import voided (" + (res.data?.comps_voided ?? 0) + " rows).", false);
}

/** Render the screen into a panel. Safe to call more than once. */
export function mount(root) {
  if (!root || root.dataset.marketMounted === "1") return;
  root.dataset.marketMounted = "1";
  root.innerHTML = '<div class="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-6"><h2 class="text-base font-black uppercase tracking-wider mb-3">Market intel</h2>' + formHtml() + "</div>";
  const form = root.querySelector("[data-market-form]");
  if (!form) return;
  form.addEventListener("submit", (e) => e.preventDefault());
  form.querySelector("[data-market-preview]")?.addEventListener("click", () => run(form, true));
  form.querySelector("[data-market-ingest]")?.addEventListener("click", () => run(form, false));
  form.querySelector("[name=paste]")?.addEventListener("input", () => {
    const b = form.querySelector("[data-market-ingest]");
    if (b) b.disabled = true;
  });
  form.addEventListener("click", (e) => {
    const btn = e.target instanceof Element ? e.target.closest("[data-market-void]") : null;
    if (btn) onVoid(form, btn.getAttribute("data-market-void"));
  });
}

/** Tab wiring: show/hide the Market panel; index.js handles the other tabs. */
function wireTab() {
  const btn = document.getElementById("tab-" + TAB);
  const panel = document.querySelector('[data-panel="' + TAB + '"]');
  const tabList = document.querySelector(".brain-tabs");
  if (!btn || !panel) return;
  const isHash = () => location.hash.replace(/^#/, "").toLowerCase() === TAB;
  const setSel = (b, on) => {
    const v = on ? "true" : "false";
    if (b.getAttribute("aria-selected") !== v) b.setAttribute("aria-selected", v);
  };
  const chrome = (on) => {
    document.getElementById("sourcing")?.classList.toggle("hidden", on);
    document.getElementById("policy")?.classList.toggle("hidden", on);
  };
  const show = () => {
    if (tabList) for (const b of tabList.querySelectorAll('[role="tab"]')) setSel(b, b === btn);
    for (const p of document.querySelectorAll(".brain-panel")) p.classList.toggle("hidden", p !== panel);
    chrome(true);
    mount(panel);
  };
  const hide = () => {
    setSel(btn, false);
    panel.classList.add("hidden");
    if (location.hash.replace(/^#/, "").toLowerCase() !== "crew") chrome(false);
  };
  btn.addEventListener("click", () => {
    if (!isHash()) history.replaceState(null, "", "#" + TAB);
    show();
  });
  window.addEventListener("hashchange", () => (isHash() ? show() : hide()));
  if (tabList) {
    new MutationObserver(() => (isHash() ? show() : hide()))
      .observe(tabList, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  }
  if (isHash()) show();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireTab);
  else wireTab();
}
