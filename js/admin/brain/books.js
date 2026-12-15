/**
 * Brain books section (brain/36-books-and-tax phase 4).
 * Mounts inside the existing Tools tab of pages/admin/brain.html at [data-books-mount].
 * Read-only report: two labelled totals side by side. The Orders-page profit
 * (v_order_summary_plus.profit_cents, tools not included) stays the gate; the books total
 * from v_brain_true_pl carries report_label not_the_gate and is never a second profit figure.
 * Tax-year picker reads brain_tax_year(year); CSV export starts with the "Not tax advice" line.
 * Miles/rate fields call brain-ebay-pulse mileage_confirm / mileage_void with dry_run true only
 * (preview). Never inserts or deletes an expense from this screen. No bank connector, no filing.
 * Fails soft when the view or function is not applied yet.
 */

import { escHtml, getSb, isMissingRelation } from "./client.js";

const MOUNT_SEL = "[data-books-mount]";
const PULSE_FN = "brain-ebay-pulse";
const DISCLAIMER = "Not tax advice";
const BOOKS_LABEL = "not_the_gate";
const TRAILING_MONTHS = 12;
const FIRST_YEAR = 2024;

const PL_COLS = "month_start,report_label,orders,null_profit_orders,gate_profit_cents,books_overhead_cents,overhead_cents,mileage_cents,miles,unmapped_rows,books_total_cents";

const CARD = "rounded-xl border border-gray-200 p-3";
const BTN = "min-h-[44px] rounded-xl border border-gray-300 px-3 text-sm font-bold hover:bg-gray-50";
const INPUT = "min-h-[44px] w-full rounded-xl border border-gray-300 px-3 text-sm";

let lastTaxRows = [];
let lastTaxYear = null;

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Cents to "$1,234.56"; null stays a dash (null profit is unknown, not zero). */
export function money(cents) {
  if (cents === null || cents === undefined || cents === "") return "-";
  const n = Number(cents);
  if (!Number.isFinite(n)) return "-";
  const sign = n < 0 ? "-" : "";
  return sign + "$" + (Math.abs(n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** First day of the month TRAILING_MONTHS-1 months back (inclusive window). Pure. */
export function trailingStart(now = new Date(), months = TRAILING_MONTHS) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  return d.toISOString().slice(0, 7) + "-01";
}

/**
 * Sum the view rows into the two labelled totals. Gate is null when any month's gate is null
 * while that month had orders (unknown profit never becomes zero). Pure, exported for selftests.
 */
export function sumPl(rows) {
  const r = Array.isArray(rows) ? rows : [];
  let gate = 0, books = 0, overhead = 0, miles = 0, unmapped = 0, orders = 0, nullOrders = 0;
  let gateNull = false, booksNull = false;
  for (const row of r) {
    orders += num(row.orders);
    nullOrders += num(row.null_profit_orders);
    if (row.gate_profit_cents === null || row.gate_profit_cents === undefined) {
      if (num(row.orders) > 0) gateNull = true;
    } else gate += num(row.gate_profit_cents);
    if (row.books_total_cents === null || row.books_total_cents === undefined) booksNull = true;
    else books += num(row.books_total_cents);
    overhead += num(row.books_overhead_cents);
    miles += num(row.miles);
    unmapped += num(row.unmapped_rows);
  }
  return {
    months: r.length, orders, null_profit_orders: nullOrders, unmapped_rows: unmapped,
    gate_profit_cents: gateNull ? null : gate,
    books_overhead_cents: overhead,
    books_total_cents: booksNull ? null : books,
    miles,
    report_label: BOOKS_LABEL,
  };
}

function csvCell(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** CSV text for brain_tax_year rows. First line is always the disclaimer. Pure. */
export function taxCsv(rows, year) {
  const r = Array.isArray(rows) ? rows : [];
  const lines = [DISCLAIMER];
  lines.push(["tax_year", "report_label", "line_order", "line_type", "category", "row_count", "amount_cents", "amount_usd", "miles"].join(","));
  for (const row of r) {
    const cents = row.amount_cents;
    const usd = cents === null || cents === undefined ? "" : (num(cents) / 100).toFixed(2);
    lines.push([row.tax_year ?? year, row.report_label ?? BOOKS_LABEL, row.line_order, row.line_type, row.category, row.row_count, cents, usd, row.miles].map(csvCell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

/** Years offered in the picker, newest first. Pure. */
export function yearOptions(now = new Date()) {
  const out = [];
  for (let i = now.getFullYear(); i >= FIRST_YEAR; i--) out.push(i);
  return out;
}

/** Body for a mileage preview. dry_run is forced true; this screen never writes. Pure. */
export function mileageBody(mode, miles, rate) {
  const body = { mode, dry_run: true };
  if (mode === "mileage_confirm") {
    body.miles = Number(miles);
    if (rate !== "" && rate !== null && rate !== undefined) body.rate_cents = Number(rate);
  } else {
    body.is_test = true;
  }
  return body;
}

function skeleton(root) {
  const years = yearOptions().map((y) => '<option value="' + y + '">' + y + "</option>").join("");
  root.innerHTML =
    '<p class="text-xs text-gray-500 mb-2">Read-only books report. The gate is Orders-page profit; the books total is labelled <b>' + BOOKS_LABEL + "</b> and is not a second profit number. " + DISCLAIMER + ".</p>" +
    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2" data-books-totals><p class="text-xs text-gray-500">Loading totals...</p></div>' +
    '<div class="' + CARD + ' mt-3">' +
      '<div class="flex flex-wrap items-end gap-2">' +
        '<label class="text-xs font-bold">Tax year<select data-books-year class="' + INPUT + ' mt-1">' + years + "</select></label>" +
        '<button type="button" data-books-csv class="' + BTN + '">Download CSV</button>' +
      "</div>" +
      '<p class="text-xs text-gray-500 mt-1">' + DISCLAIMER + ". Never files anything.</p>" +
      '<div data-books-tax class="mt-2 text-sm"></div>' +
    "</div>" +
    '<div class="' + CARD + ' mt-3">' +
      '<h3 class="text-xs font-black uppercase tracking-wider mb-2">Mileage preview (dry run)</h3>' +
      '<div class="grid grid-cols-2 gap-2">' +
        '<label class="text-xs font-bold">Miles<input data-books-miles type="number" inputmode="decimal" min="0" step="0.1" class="' + INPUT + ' mt-1"></label>' +
        '<label class="text-xs font-bold">Rate (cents/mi)<input data-books-rate type="number" inputmode="decimal" min="0" step="0.1" placeholder="newest" class="' + INPUT + ' mt-1"></label>' +
      "</div>" +
      '<div class="flex flex-wrap gap-2 mt-2">' +
        '<button type="button" data-books-confirm class="' + BTN + '">Preview confirm</button>' +
        '<button type="button" data-books-void class="' + BTN + '">Preview void</button>' +
      "</div>" +
      '<p class="text-xs text-gray-500 mt-1">Preview only: dry_run is always true here, so no expense row is added or removed.</p>' +
      '<div data-books-mileage-out class="mt-2 text-sm"></div>' +
    "</div>";
}

function totalCard(title, sub, cents, extra) {
  return '<div class="' + CARD + '">' +
    '<div class="text-xs font-black uppercase tracking-wider">' + escHtml(title) + "</div>" +
    '<div class="text-2xl font-black mt-1">' + escHtml(money(cents)) + "</div>" +
    '<div class="text-xs text-gray-500">' + escHtml(sub) + "</div>" +
    (extra ? '<div class="text-xs text-gray-500 mt-1">' + escHtml(extra) + "</div>" : "") +
    "</div>";
}

async function loadTotals(root) {
  const box = root.querySelector("[data-books-totals]");
  const from = trailingStart();
  const { data, error } = await getSb().from("v_brain_true_pl").select(PL_COLS).gte("month_start", from).order("month_start", { ascending: true });
  if (error) {
    box.innerHTML = '<p class="text-xs text-gray-500">' + (isMissingRelation(error) ? "Books view not applied yet." : "Books totals unavailable: " + escHtml(error.message || "error")) + "</p>";
    return;
  }
  const s = sumPl(data);
  const win = "Last " + TRAILING_MONTHS + " months from " + from;
  box.innerHTML =
    totalCard("Orders-page profit (gate)", "Tools not included. " + win, s.gate_profit_cents, s.null_profit_orders ? s.null_profit_orders + " orders with unknown profit" : "") +
    totalCard("Books total (" + BOOKS_LABEL + ")", "Gate minus mapped overhead and mileage. " + win, s.books_total_cents,
      "Overhead " + money(s.books_overhead_cents) + " - " + s.miles.toFixed(1) + " mi" + (s.unmapped_rows ? " - " + s.unmapped_rows + " unmapped rows" : ""));
}

async function loadTax(root, year) {
  const out = root.querySelector("[data-books-tax]");
  out.textContent = "Loading " + year + "...";
  lastTaxRows = [];
  lastTaxYear = year;
  const { data, error } = await getSb().rpc("brain_tax_year", { year });
  if (error) {
    const missing = isMissingRelation(error) || /function/i.test(error.message || "");
    out.innerHTML = '<p class="text-xs text-gray-500">' + (missing ? "Tax-year function not applied yet." : "Tax year unavailable: " + escHtml(error.message || "error")) + "</p>";
    return;
  }
  lastTaxRows = Array.isArray(data) ? data : [];
  if (!lastTaxRows.length) { out.innerHTML = '<p class="text-xs text-gray-500">No rows for ' + year + ".</p>"; return; }
  out.innerHTML = '<p class="text-xs font-bold">' + DISCLAIMER + "</p>" + lastTaxRows.map((r) =>
    '<div class="flex justify-between gap-2 border-b border-gray-100 py-1"><span>' + escHtml(r.line_type) + (r.category ? " - " + escHtml(r.category) : "") +
    (r.miles !== null && r.miles !== undefined ? " - " + num(r.miles).toFixed(1) + " mi" : "") +
    '</span><span class="font-bold">' + escHtml(money(r.amount_cents)) + "</span></div>").join("");
}

function downloadCsv() {
  if (lastTaxYear === null) return;
  const blob = new Blob([taxCsv(lastTaxRows, lastTaxYear)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "kk-books-" + lastTaxYear + "-not-tax-advice.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function previewMileage(root, mode) {
  const out = root.querySelector("[data-books-mileage-out]");
  const miles = root.querySelector("[data-books-miles]").value;
  const rate = root.querySelector("[data-books-rate]").value;
  out.textContent = "Previewing...";
  try {
    const { data, error } = await getSb().functions.invoke(PULSE_FN, { body: mileageBody(mode, miles, rate) });
    let res = data;
    if (error && error.context && typeof error.context.json === "function") res = await error.context.json().catch(() => null);
    if (!res) { out.textContent = "Preview unavailable."; return; }
    if (res.ok === false) { out.textContent = "Not accepted: " + (res.error || "error") + (res.detail ? " (" + res.detail + ")" : ""); return; }
    const p = res.preview;
    out.innerHTML = p
      ? "Would log " + escHtml(p.miles) + " mi on " + escHtml(p.expense_date) + " at " + escHtml(p.mileage_rate) + " c/mi = <b>" + escHtml(money(p.amount_cents)) + "</b> (" + escHtml(p.rate_source) + "). Dry run, nothing written."
      : "Dry run OK, nothing written.";
  } catch (err) {
    console.debug("[brain] mileage preview failed:", err);
    out.textContent = "Preview unavailable.";
  }
}

async function init() {
  const root = document.querySelector(MOUNT_SEL);
  if (!root || root.dataset.booksReady) return;
  root.dataset.booksReady = "1";
  skeleton(root);
  const sel = root.querySelector("[data-books-year]");
  sel.addEventListener("change", () => loadTax(root, Number(sel.value)));
  root.querySelector("[data-books-csv]").addEventListener("click", downloadCsv);
  root.querySelector("[data-books-confirm]").addEventListener("click", () => previewMileage(root, "mileage_confirm"));
  root.querySelector("[data-books-void]").addEventListener("click", () => previewMileage(root, "mileage_void"));
  try { await loadTotals(root); } catch (err) { console.debug("[brain] books totals failed:", err); }
  try { await loadTax(root, Number(sel.value)); } catch (err) { console.debug("[brain] books tax failed:", err); }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
