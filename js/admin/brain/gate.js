/** Brain Gate tab (brain/10-brain-page phase 9). Trailing-30-day profit vs the $100 / $150 / $200 bars.
 *  Profit comes only from fetchOrderKpis (Orders page). No second profit formula here. */

import { fetchOrderKpis } from "/js/admin/lineItemsOrders/api.js";
import { escHtml, easternDateKey } from "./client.js";
import { renderEmpty } from "./empty.js";

const BARS_CENTS = [10000, 15000, 20000];
const WINDOW_DAYS = 30;
const UNFILTERED_PROFIT_ROWS = 500; // fetchOrderKpis re-sums profit from the newest 500 rows
const PLATFORM_ROWS = 10000; // platform path reads up to 10k rows

/** Trailing 30 inclusive America/New_York calendar days as YYYY-MM-DD (en-CA). */
export function trailingWindow(now = new Date()) {
  const dateTo = easternDateKey(now);
  const [y, m, d] = dateTo.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d - (WINDOW_DAYS - 1), 12));
  const dateFrom = start.toISOString().slice(0, 10);
  return { dateFrom, dateTo };
}

function money(cents) {
  const n = Number(cents || 0) / 100;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function barsHtml(profitCents) {
  const p = Number(profitCents || 0);
  return BARS_CENTS.map((bar) => {
    const pct = Math.max(0, Math.min(100, Math.round((p / bar) * 100)));
    const hit = p >= bar;
    return (
      '<div class="brain-gate-bar">' +
      '<div class="flex items-center justify-between text-sm">' +
      '<span class="font-semibold text-gray-800">' + escHtml(money(bar)) + "</span>" +
      '<span class="' + (hit ? "text-green-700 font-bold" : "text-gray-500") + '">' +
      escHtml(hit ? "Cleared" : pct + "%") + "</span>" +
      "</div>" +
      '<div class="mt-1 h-3 w-full rounded-full bg-gray-200 overflow-hidden">' +
      '<div class="h-3 rounded-full ' + (hit ? "bg-green-500" : "bg-amber-400") + '" style="width:' + pct + '%"></div>' +
      "</div></div>"
    );
  }).join("");
}

function warnHtml(text) {
  return '<p class="brain-gate-warn mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">' + escHtml(text) + "</p>";
}

function cardHtml(title, k, warn) {
  return (
    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-700">' + escHtml(title) + "</h3>" +
    '<p class="mt-1 text-2xl font-black text-gray-900">' + escHtml(money(k.profit_cents)) + " profit</p>" +
    '<p class="text-xs text-gray-500">' + escHtml(Number(k.orders_count || 0) + " orders · " + money(k.revenue_cents) + " revenue") + "</p>" +
    '<div class="mt-3 space-y-3">' + barsHtml(k.profit_cents) + "</div>" +
    (warn ? warnHtml(warn) : "") +
    "</section>"
  );
}

async function safeKpis(filters) {
  try {
    return { k: await fetchOrderKpis(filters), error: null };
  } catch (err) {
    console.debug("[brain] gate kpis failed:", err);
    return { k: null, error: err };
  }
}

export async function mount(panel) {
  if (!panel) return;
  const { dateFrom, dateTo } = trailingWindow();
  panel.innerHTML = '<p class="text-sm text-gray-500">Loading profit…</p>';

  const all = await safeKpis({ dateFrom, dateTo });
  if (all.error || !all.k) {
    renderEmpty(panel, { title: "Could not load profit.", detail: all.error?.message || "Refresh to try again." });
    return;
  }

  const allWarn = Number(all.k.orders_count || 0) > UNFILTERED_PROFIT_ROWS
    ? "More than 500 orders in this window. The Orders page sums profit from the newest 500 rows only, so this number undercounts (see PROFIT-SOT)."
    : "";

  panel.innerHTML =
    '<div class="mb-3">' +
    '<p class="text-sm text-gray-700">Trailing ' + WINDOW_DAYS + " days: <strong>" + escHtml(dateFrom) + "</strong> to <strong>" + escHtml(dateTo) + "</strong> (Orders-page dates).</p>" +
    '<p class="text-xs text-gray-500">Same profit as the Orders page. Tools and subscriptions are not subtracted from this number.</p>' +
    "</div>" +
    '<div class="grid gap-3 md:grid-cols-2">' +
    cardHtml("All channels", all.k, allWarn) +
    '<div id="brainGateEbay"><button type="button" id="brainGateEbayBtn" class="min-h-[44px] w-full rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800">Show eBay slice</button></div>' +
    "</div>";

  const slot = panel.querySelector("#brainGateEbay");
  panel.querySelector("#brainGateEbayBtn")?.addEventListener("click", async () => {
    slot.innerHTML = '<p class="text-sm text-gray-500">Loading eBay slice…</p>';
    const eb = await safeKpis({ dateFrom, dateTo, platform: "ebay" });
    if (eb.error || !eb.k) {
      renderEmpty(slot, { title: "Could not load the eBay slice.", detail: eb.error?.message || "Refresh to try again." });
      return;
    }
    const ebWarn = Number(eb.k.orders_count || 0) > PLATFORM_ROWS
      ? "More than 10,000 eBay orders in this window. The slice reads 10,000 rows max, so profit undercounts."
      : "";
    slot.innerHTML = cardHtml("eBay only", eb.k, ebWarn);
  });
}
