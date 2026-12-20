/**
 * Performance tab HTML (brain/57-scores-tab-upgrade phase 2).
 * Controls bar (platform focus, sort, SKU search, Show excluded) and dense collapsed rows:
 * thumb + SKU/name + primary score + delta + optional testing cue. Read-only.
 */

import { PLATFORMS, SORTS, focusScore } from "./performanceRows.js?v=20261220diag";
import { photoCoverageBadgeHtml } from "./photoLabels.js?v=20261220p68";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const CHIP = "min-h-[36px] rounded border-2 border-black px-2.5 py-1 text-xs font-bold uppercase";

export function scoreTone(score, state) {
  if (state === "excluded") return "bg-gray-100 text-gray-500";
  if (score == null) return "bg-gray-50 text-gray-500";
  if (score < 40) return "bg-red-100 text-red-800";
  if (score < 60) return "bg-amber-100 text-amber-800";
  if (score < 80) return "bg-lime-100 text-lime-800";
  return "bg-green-100 text-green-800";
}

function fmtDelta(n) {
  if (n == null) return "";
  if (n === 0) return "\u00b10";
  return (n > 0 ? "+" : "") + n.toFixed(0);
}

export function controlsHtml(view, avail) {
  const chips = PLATFORMS.map((p) => {
    const on = view.focus === p.key;
    const enabled = !!avail[p.key];
    const title = enabled ? "" : (p.pod ? p.label + " is not scored yet" : "No " + p.label + " scores yet");
    return '<button type="button" data-focus="' + esc(p.key) + '" aria-pressed="' + (on ? "true" : "false") + '"' +
      (enabled ? "" : ' disabled aria-disabled="true" title="' + esc(title) + '"') +
      ' class="' + CHIP + " " + (on ? "bg-black text-white" : "bg-white text-black") +
      (enabled ? " hover:bg-kkpeach" : " cursor-not-allowed opacity-40") + '">' + esc(p.label) + "</button>";
  }).join("");
  const sorts = SORTS.map((s) =>
    '<option value="' + esc(s.key) + '"' + (view.sort === s.key ? " selected" : "") + ">" + esc(s.label) + "</option>").join("");
  return (
    '<div class="kk-perf-controls mb-2 space-y-2">' +
      '<div class="flex flex-wrap gap-1.5" role="group" aria-label="Platform focus">' + chips + "</div>" +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<input type="search" data-perf="q" value="' + esc(view.q) + '" placeholder="Search SKU or name" aria-label="Search SKU" ' +
          'class="min-h-[36px] min-w-0 flex-1 basis-40 rounded border-2 border-black px-2 text-sm focus:border-kkpink focus:outline-none">' +
        '<select data-perf="sort" aria-label="Sort" class="min-h-[36px] rounded border-2 border-black bg-white px-1.5 text-xs font-bold uppercase">' + sorts + "</select>" +
        '<label class="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold uppercase">' +
          '<input type="checkbox" data-perf="excluded"' + (view.showExcluded ? " checked" : "") + ' class="h-4 w-4 accent-black">Show excluded</label>' +
      "</div>" +
    "</div>" +
    '<p data-perf="count" class="mb-2 text-xs text-gray-500"></p>' +
    '<ul data-perf="list" class="space-y-1.5"></ul>'
  );
}

function thumbHtml(url, sku) {
  const box = "h-10 w-10 shrink-0 rounded border-2 border-black bg-gray-50";
  if (!url) {
    return '<span class="' + box + ' flex items-center justify-center text-[9px] font-bold uppercase text-gray-400" aria-hidden="true">No img</span>';
  }
  return '<img src="' + esc(url) + '" alt="' + esc(sku || "") + '" loading="lazy" referrerpolicy="no-referrer" ' +
    'class="' + box + ' object-cover text-[8px] text-gray-400">';
}

function testingHtml(t) {
  if (!t) return "";
  const proposed = t.status === "proposed" || /no live change|not applied/i.test(String(t.change || ""));
  const verb = proposed ? "proposed" : "testing";
  const head = verb + (t.lever ? " " + t.lever : "");
  const bits = [head];
  if (t.change) bits.push(t.change);
  if (!proposed && t.daysLeft != null) bits.push(Math.max(0, t.daysLeft) + "d");
  const text = bits.join(" \u00b7 ");
  const short = head + (t.change && t.change.length <= 28
    ? " \u00b7 " + t.change
    : (!proposed && t.daysLeft != null ? " \u00b7 " + Math.max(0, t.daysLeft) + "d" : ""));
  return '<span class="hidden max-w-[14rem] truncate rounded-full border border-black bg-kkpeach px-2 py-0.5 text-[10px] font-bold uppercase sm:inline-block" title="' +
    esc(text) + '">' + esc(short) + "</span>" +
    '<span class="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-kkpink sm:hidden" title="' + esc(text) + '" aria-label="' + esc(text) + '"></span>';
}

/**
 * Today's diagnosis cue (brain/66 phase 16): cause -> lever, rank, review state.
 * cue = { active, state: ok|empty|unapplied|error, d }. Only active eBay listings show a cue.
 */
export function diagnosisHtml(cue) {
  if (!cue || !cue.active) return "";
  const box = "max-w-[9rem] truncate rounded border border-black px-1.5 py-0.5 text-[10px] font-bold uppercase sm:max-w-[16rem]";
  if (cue.state === "unapplied" || cue.state === "error") {
    const why = cue.state === "unapplied" ? "Diagnosis table not applied yet" : "Diagnosis could not load";
    return '<span class="' + box + ' border-dashed bg-gray-50 text-gray-400" data-perf-diag="na" title="' + esc(why) + '">diag n/a</span>';
  }
  const d = cue.d;
  if (!d) {
    return '<span class="' + box + ' border-dashed bg-gray-50 text-gray-500" data-perf-diag="missing" title="No diagnosis today for this active eBay listing (listing writes hold)">no diagnosis</span>';
  }
  const head = (d.cause || "-") + (d.lever ? " \u2192 " + d.lever : "");
  const full = [head, d.rank != null ? "rank " + d.rank : "", d.review + (d.by ? " (" + d.by + ")" : ""),
    d.reason || "", d.hold ? "hold: " + d.hold : ""].filter(Boolean).join(" \u00b7 ");
  const tone = d.cause === "healthy" ? "bg-green-50 text-green-800" : (d.lever ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-700");
  return '<span class="flex min-w-0 shrink flex-col items-end gap-0.5" data-perf-diag="ok" title="' + esc(full) + '">' +
    '<span class="' + box + " " + tone + '">' + (d.rank != null ? "#" + esc(d.rank) + " " : "") + esc(head) + "</span>" +
    '<span class="text-[10px] text-gray-500">' + esc(d.review) + "</span></span>";
}

/** Dense collapsed row. `detail` = optional read-only body (hidden until the row is opened). */
export function rowHtml(r, view, thumb, testing, detail, diag, cov) {
  const f = focusScore(r, view.focus);
  const excluded = f.state === "excluded";
  const scoreText = excluded ? "Excl" : (f.score == null ? "-" : f.score.toFixed(0));
  const d = excluded ? "" : fmtDelta(f.delta);
  const dTone = f.delta > 0 ? "text-green-700" : (f.delta < 0 ? "text-red-700" : "text-gray-500");
  return (
    '<li class="kk-perf-row overflow-hidden rounded border-2 border-black bg-white" data-sku="' + esc(r.sku) + '">' +
      '<button type="button" data-perf-toggle aria-expanded="false" class="flex min-h-[48px] w-full items-center gap-2 p-1.5 text-left hover:bg-gray-50">' +
        thumbHtml(thumb, r.sku) +
        '<span class="min-w-0 flex-1">' +
          '<span class="block truncate font-mono text-xs font-bold text-gray-900">' + esc(r.sku || "-") + "</span>" +
          '<span class="block truncate text-xs text-gray-600"' + (r.product_name ? ' title="' + esc(r.product_name) + '"' : "") + ">" +
            esc(r.product_name || (excluded && f.excludedReason ? f.excludedReason : "")) + "</span>" +
        "</span>" +
        photoCoverageBadgeHtml(cov) +
        diagnosisHtml(diag) +
        testingHtml(testing) +
        '<span class="flex w-12 shrink-0 flex-col items-end">' +
          '<span class="rounded px-1.5 py-0.5 text-sm font-black leading-tight ' + scoreTone(f.score, f.state) + '">' + esc(scoreText) + "</span>" +
          (d ? '<span class="font-mono text-[11px] ' + dTone + '" title="7-day change">' + esc(d) + "</span>" : "") +
        "</span>" +
      "</button>" +
      (detail ? '<div data-perf-detail class="hidden border-t-2 border-black p-2">' + detail + "</div>" : "") +
    "</li>"
  );
}
