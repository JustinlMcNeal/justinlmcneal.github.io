/**
 * "How scores work" panel for the Performance tab. Static copy; weights come from scoreChangeExplain.js
 * (which mirrors brainScoreCore.ts). Long form: docs/ops/brain-sku-score-guide.md.
 */

import { CROSS_WEIGHT, FACTORS, MIN_MARKER_POINTS } from "./scoreChangeExplain.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const MEASURES = {
  profit: "Real profit per unit over the last 90 days (settled orders, after fees, shipping and refunds). Few orders pull it toward 50 until there is enough evidence.",
  velocity: "Units sold per month (the better of the last 30 days or the 90-day average). About 3 sales a month already scores ~63; it flattens out near 100.",
  listing: "eBay listing completeness: 3+ photos, a 35+ character title, category, price, live listing and a volume promo. Once a listing has 50+ impressions, half of this becomes how well views turn into sales.",
  stock: "Days of stock left at the current sales pace. 30-180 days is ideal; under 7 days, sold out, or eBay showing more than you have pulls it down. Stock that never sells sits at 50.",
};

const PENALTIES = [
  ["Returns", "2+ refunded orders in 90 days takes off 5-15 points."],
  ["Losing money", "2+ orders that lost money on average caps the score at 35."],
  ["No sales", "No sales in 90 days (after the first 14 days listed) caps the score at 40."],
  ["New listing", "The first 14 days get a grace period: no sales-based caps yet."],
];

function li(label, text) {
  return '<li><span class="font-bold">' + esc(label) + ":</span> " + esc(text) + "</li>";
}

export function scoreGuideHtml(open = false) {
  const factors = FACTORS.map((f) => li(f.label + " (" + f.weight + "%)", MEASURES[f.key] || "")).join("");
  return (
    '<details data-score-guide class="mb-2 rounded border-2 border-black bg-white p-2 text-xs"' + (open ? " open" : "") + ">" +
      '<summary class="min-h-[32px] cursor-pointer select-none font-black uppercase">How scores work</summary>' +
      '<div class="mt-2 space-y-2 text-gray-700">' +
        "<p>Every night at 2 AM ET each product gets a 0-100 score per channel (eBay, Site) plus an Overall score. Higher is healthier. It only reads data; it never changes a listing.</p>" +
        '<p class="font-bold uppercase text-gray-500">What goes in</p>' +
        '<ul class="list-disc space-y-1 pl-4">' + factors + "</ul>" +
        "<p>Each part is scored 0-100, then blended by those weights. If a part has no data yet it is left out and the others are scaled up to fill its share.</p>" +
        '<p class="font-bold uppercase text-gray-500">Penalties and caps (applied after blending)</p>' +
        '<ul class="list-disc space-y-1 pl-4">' + PENALTIES.map(([a, b]) => li(a, b)).join("") + "</ul>" +
        '<p class="font-bold uppercase text-gray-500">Overall</p>' +
        "<p>With one channel, Overall equals that channel. With two or more, channels are weighted by how much profit each made, and the best channel adds a " + CROSS_WEIGHT + "% bonus.</p>" +
        '<p class="font-bold uppercase text-gray-500">Reading the chart</p>' +
        "<p>Green \u25b2 / red \u25bc markers on the score line mark days the score moved " + MIN_MARKER_POINTS + "+ points. Hover (or see Score moves under the chart) for the point change, which parts caused it, and any store changes made before that score. A change you make today shows up in tomorrow's score.</p>" +
      "</div>" +
    "</details>"
  );
}
