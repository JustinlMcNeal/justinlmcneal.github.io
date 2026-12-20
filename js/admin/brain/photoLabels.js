/**
 * KK Brain — photo labels confirmation panel + Performance coverage badge
 * (plan brain/68 phase 11).
 */

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const SHOT_OPTIONS = [
  ["main", "Main hero"],
  ["angle_3_4", "Three-quarter angle"],
  ["side_angle", "Side / opposite angle"],
  ["back", "Back / reverse"],
  ["top_down", "Top-down flat lay"],
  ["detail_primary", "Primary detail close-up"],
  ["detail_hardware", "Hardware / secondary detail"],
  ["scale", "Scale / size reference"],
  ["included_items", "All included items"],
  ["lifestyle", "Lifestyle / in-use"],
  ["packaging", "Packaging / accessories"],
  ["infographic", "Feature infographic"],
  ["condition", "Condition / imperfection"],
];

/** Performance row pill: "Shots 6 of 8 · 9 of 24 slots". */
export function photoCoverageBadgeHtml(cov) {
  if (!cov || cov.required == null) return "";
  const text = "Shots " + cov.present + " of " + cov.required + " · " + cov.live_count + " of " + (cov.slot_max || 24) + " slots";
  const tone = cov.present >= cov.required ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900";
  return '<span class="hidden rounded border border-black px-1.5 py-0.5 text-[10px] font-bold ' + tone + ' md:inline-block" data-perf-cov title="' + esc(text) + '">' + esc(text) + "</span>";
}

/** Panel listing unconfirmed and unlabeled photos with thumbnail + shot-type dropdown. */
export function photoLabelsPanelHtml(items) {
  if (!Array.isArray(items) || !items.length) return "";
  const rows = items.map((it) => {
    const opts = SHOT_OPTIONS.map(([val, lbl]) =>
      '<option value="' + esc(val) + '"' + (it.shot_type === val ? " selected" : "") + ">" + esc(lbl) + "</option>"
    ).join("");
    return (
      '<li class="flex flex-wrap items-center gap-2 rounded border border-gray-200 bg-white p-1.5" data-pl-row data-pl-product="' + esc(it.product_id) + '" data-pl-url="' + esc(it.live_url) + '">' +
        '<img src="' + esc(it.live_url) + '" alt="' + esc(it.sku || "photo") + '" class="h-12 w-12 rounded border border-gray-300 object-cover">' +
        '<div class="min-w-0 flex-1">' +
          '<p class="truncate font-mono text-xs font-bold text-gray-900">' + esc(it.sku || it.product_id) + "</p>" +
          '<p class="text-[11px] text-gray-500">' + (it.shot_type ? "Unconfirmed (" + Math.round((Number(it.confidence) || 0) * 100) + "%)" : "Unlabeled") + "</p>" +
        "</div>" +
        '<select data-pl-shot class="rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-semibold">' + opts + "</select>" +
        '<button type="button" data-pl-save class="rounded border-2 border-black bg-black px-2 py-1 text-xs font-bold uppercase text-white hover:bg-kkpink hover:text-black">Confirm</button>' +
      "</li>"
    );
  }).join("");

  return (
    '<details class="mb-3 rounded-lg border-2 border-black bg-gray-50 p-2" data-pl-panel>' +
      '<summary class="cursor-pointer text-xs font-black uppercase tracking-wide text-black">Photo labels to confirm (' + items.length + ")</summary>" +
      '<ul class="mt-2 space-y-1.5">' + rows + "</ul>" +
    "</details>"
  );
}

/** Save an owner-confirmed shot label (label_source = owner, confirmed_at = now). */
export async function savePhotoLabel(sb, { product_id, live_url, shot_type, origin = "real" }) {
  const now = new Date().toISOString();
  const { data, error } = await sb.from("brain_photo_labels").upsert({
    product_id,
    live_url,
    shot_type,
    origin,
    label_source: "owner",
    confidence: 1.0,
    confirmed_at: now,
    updated_at: now,
  }, { onConflict: "product_id,live_url" });
  return { ok: !error, data, error };
}

export function bindPhotoLabelsHandlers(panel, sb) {
  if (!panel || panel.dataset.plBound) return;
  panel.dataset.plBound = "1";
  panel.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-pl-save]");
    if (!btn) return;
    const li = btn.closest("[data-pl-row]");
    const sel = li?.querySelector("[data-pl-shot]");
    if (!li || !sel) return;
    btn.disabled = true;
    const res = await savePhotoLabel(sb, {
      product_id: li.dataset.plProduct,
      live_url: li.dataset.plUrl,
      shot_type: sel.value,
    });
    if (res.ok) {
      li.classList.add("opacity-50");
      btn.textContent = "Saved";
    } else {
      btn.disabled = false;
      btn.textContent = "Retry";
    }
  });
}
