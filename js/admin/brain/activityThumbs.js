// Phase 11 (brain/56): before / after photo thumbnails for image acts in the Activity expand.
// Stacks on phone, side by side from sm. Broken URL shows alt text (no crash). Never generates images.
import { imageThumbs } from "./activityCopy.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

function strip(label, urls) {
  if (!urls.length) return "";
  return '<div class="min-w-0 flex-1"><p class="text-[11px] font-bold uppercase text-gray-500">' + esc(label) + " (" + urls.length + ")</p>" +
    '<div class="mt-0.5 flex flex-wrap gap-1">' + urls.map((u, i) =>
      '<a href="' + esc(u) + '" target="_blank" rel="noopener"><img src="' + esc(u) + '" alt="' + esc(label + " " + (i + 1)) +
      '" loading="lazy" referrerpolicy="no-referrer" class="h-16 w-16 rounded border border-gray-200 bg-gray-50 object-cover text-[9px] text-gray-500"></a>').join("") +
    "</div></div>";
}

/** Expand block: Before photos / After photos thumbs + format note. '' when no https image URLs. */
export function thumbsHtml(row) {
  const t = imageThumbs(row);
  if (!t.before.length && !t.after.length) return "";
  return '<div class="kk-activity-thumbs"><div class="flex flex-col gap-2 sm:flex-row">' +
    strip("Before photos", t.before) + strip("After photos", t.after) + "</div>" +
    (t.note ? '<p class="mt-1 text-xs text-gray-700">' + esc(t.note) + "</p>" : "") + "</div>";
}
