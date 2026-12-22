/**
 * KK Brain Activity — Needs image detail panel (plan brain/68 phase 10).
 * Renders per-shot prompts (copy button), reference photo thumbnails (open/download),
 * upload control with real/generated choice (calls brain-safe-act coverage_upload),
 * "Not applicable" override button, and queued / added status with Undo (coverage_undo).
 */

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

function parseObj(v) {
  if (v && typeof v === "object") return v;
  if (typeof v !== "string" || !/^\s*\{/.test(v)) return null;
  try { return JSON.parse(v); } catch { return null; }
}

export function isPhotoCoverageRow(row) {
  if (!row) return false;
  const b = parseObj(row.before_data);
  return String(row.lever || "").toLowerCase() === "photo_coverage" || b?.kind === "photo_coverage";
}

export function photoCoverageDetailHtml(row, stateMap = {}) {
  if (!isPhotoCoverageRow(row)) return "";
  const b = parseObj(row.before_data) || {};
  const productId = b.product_id || "";
  const shots = Array.isArray(b.shots) ? b.shots : [];
  if (!shots.length) {
    return '<div class="rounded border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-900" data-pc-panel>All required shots are covered.</div>';
  }

  const head =
    '<div class="flex flex-wrap items-center justify-between gap-2 text-xs">' +
      '<span class="font-bold uppercase tracking-wide text-gray-900">Missing required shots (<span data-pc-count>' + esc(b.present ?? 0) + "</span> of " + esc(b.required ?? shots.length) + ")</span>" +
      '<span class="font-mono text-[11px] text-gray-600">' + esc(b.live_count ?? 0) + " of " + esc(b.slot_max ?? 24) + " slots</span>" +
    "</div>";

  const cards = shots.map((sh) => {
    const stKey = productId + "::" + sh.shot_type;
    const st = stateMap[stKey] || {};
    const refs = Array.isArray(sh.reference_urls) ? sh.reference_urls : [];
    const refHtml = refs.length
      ? '<div class="flex flex-wrap items-center gap-2">' +
          '<span class="text-[11px] font-bold uppercase text-gray-500">Refs:</span>' +
          refs.map((u, idx) =>
            '<a href="' + esc(u) + '" target="_blank" rel="noopener" download class="inline-flex items-center gap-1 rounded border border-gray-300 bg-white p-0.5 text-[11px] hover:border-black" title="Open / download reference photo">' +
              '<img src="' + esc(u) + '" alt="Ref ' + (idx + 1) + '" class="h-10 w-10 rounded object-cover">' +
              '<span class="px-1 font-semibold text-gray-700">' + esc((sh.reference_labels && sh.reference_labels[idx]) || ("ref " + (idx + 1))) + "</span>" +
            "</a>"
          ).join("") +
        "</div>"
      : "";

    let statusHtml = "";
    if (st.status === "queued") {
      statusHtml = '<p class="rounded bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900" data-pc-status="queued">Queued — will add automatically after the open experiment closes.</p>';
    } else if (st.status === "added") {
      statusHtml = '<div class="flex flex-wrap items-center gap-2 rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900" data-pc-status="added">' +
        '<span>Added to live eBay listing</span>' +
        (st.act_log_id
          ? '<button type="button" data-pc-undo="' + esc(st.act_log_id) + '" data-pc-key="' + esc(stKey) + '" class="rounded border border-black bg-white px-2 py-0.5 text-[11px] font-bold uppercase text-black hover:bg-kkpeach">Undo</button>'
          : "") +
      "</div>";
    } else if (st.status === "not_applicable") {
      statusHtml = '<p class="rounded bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700" data-pc-status="not_applicable">Marked not applicable — will not ask again.</p>';
    } else if (st.status === "undone") {
      statusHtml = '<p class="rounded bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-900" data-pc-status="undone">Undone — before photo set restored.</p>';
    } else if (st.error) {
      statusHtml = '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800" data-pc-status="error">' + esc(st.error) + "</p>";
    }

    return (
      '<div class="space-y-2 rounded-lg border-2 border-black bg-white p-2.5" data-pc-shot="' + esc(sh.shot_type) + '" data-pc-product="' + esc(productId) + '">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<span class="text-xs font-black uppercase tracking-wide text-black">' + esc(sh.shot_label || sh.shot_type) + "</span>" +
          '<button type="button" data-pc-na data-pc-product="' + esc(productId) + '" data-pc-shot="' + esc(sh.shot_type) + '" class="rounded border border-gray-400 bg-gray-50 px-2 py-0.5 text-[11px] font-bold uppercase text-gray-700 hover:border-black">Not applicable</button>' +
        "</div>" +
        (sh.what_to_upload ? '<p class="text-xs text-gray-700">' + esc(sh.what_to_upload) + "</p>" : "") +
        '<div class="space-y-1">' +
          '<div class="flex items-center justify-between">' +
            '<span class="text-[11px] font-bold uppercase text-gray-500">Item-specific prompt</span>' +
            '<button type="button" data-pc-copy class="rounded border border-black bg-kkpeach px-2 py-0.5 text-[11px] font-bold uppercase text-black hover:bg-kkpink">Copy prompt</button>' +
          "</div>" +
          '<textarea readonly rows="3" data-pc-prompt class="w-full rounded border border-gray-300 bg-gray-50 p-1.5 font-mono text-[11px] text-gray-800">' + esc(sh.prompt || "") + "</textarea>" +
        "</div>" +
        refHtml +
        '<div class="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2">' +
          '<label data-pc-drop class="flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed border-gray-400 bg-gray-50 px-3 py-3 text-center text-xs text-gray-600 transition hover:border-black">' +
            '<span class="font-bold text-gray-800">Drag &amp; drop a photo here</span>' +
            '<span>or click to choose a file</span>' +
            '<span data-pc-filename class="font-mono text-[11px] font-semibold text-black"></span>' +
            '<input type="file" accept="image/*" data-pc-file class="sr-only">' +
          "</label>" +
          '<select data-pc-origin class="rounded border border-gray-300 bg-white px-1.5 py-1 text-xs font-semibold">' +
            '<option value="real">Real photo</option>' +
            '<option value="generated">Generated</option>' +
          "</select>" +
          '<button type="button" data-pc-upload class="rounded border-2 border-black bg-black px-2.5 py-1 text-xs font-bold uppercase text-white hover:bg-kkpink hover:text-black">Upload &amp; add</button>' +
        "</div>" +
        '<div data-pc-msg>' + statusHtml + "</div>" +
      "</div>"
    );
  }).join("");

  return '<div class="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-2" data-pc-panel data-pc-required="' + esc(b.required ?? shots.length) + '">' + head + cards + "</div>";
}

/** brain-safe-act result; on a non-2xx, supabase-js leaves data null and keeps the JSON body on error.context. */
async function invokeSafeAct(sb, body) {
  const { data, error } = await sb.functions.invoke("brain-safe-act", { body });
  if (!error) return { data, failed: !data?.ok, reason: data?.reason || data?.error || "" };
  let detail = null;
  try { detail = await error.context?.json?.(); } catch { detail = null; }
  return { data: detail, failed: true, reason: detail?.reason || detail?.error || error.message || "Request failed" };
}

const DONE_HTML = '<div class="rounded border border-emerald-300 bg-emerald-50 p-2 text-xs font-semibold text-emerald-900" data-pc-done>All missing shots are done — nothing more needed here. This moves to Happened on refresh.</div>';

/** Remove a finished shot card after a short confirmation; when none are left, the item is complete. */
function finishShot(card, note, needsImage) {
  const panel = card.closest("[data-pc-panel]");
  const msg = card.querySelector("[data-pc-msg]");
  if (msg) msg.innerHTML = note;
  card.querySelectorAll("button, input, select").forEach((el) => { el.disabled = true; });
  setTimeout(() => {
    card.remove();
    const left = panel ? panel.querySelectorAll("[data-pc-shot]").length : 0;
    const count = panel?.querySelector("[data-pc-count]");
    if (count && panel.dataset.pcRequired) {
      count.textContent = String(Math.max(0, Number(panel.dataset.pcRequired) - left));
    }
    if (panel && (left === 0 || needsImage?.closed)) panel.innerHTML = DONE_HTML;
  }, 1500);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("file_read_failed"));
    reader.readAsDataURL(file);
  });
}

const DROP_ON = ["border-black", "bg-kkpeach"];

function showPicked(zone) {
  const input = zone?.querySelector("[data-pc-file]");
  const label = zone?.querySelector("[data-pc-filename]");
  if (label) label.textContent = input?.files?.[0] ? "Selected: " + input.files[0].name : "";
}

function bindDropZones(panel) {
  // Dropping an image anywhere else in the panel must not make the browser open the file.
  panel.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    const zone = ev.target.closest("[data-pc-drop]");
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = zone ? "copy" : "none";
    if (zone) zone.classList.add(...DROP_ON);
  });
  panel.addEventListener("dragleave", (ev) => {
    const zone = ev.target.closest("[data-pc-drop]");
    if (zone && !zone.contains(ev.relatedTarget)) zone.classList.remove(...DROP_ON);
  });
  panel.addEventListener("drop", (ev) => {
    ev.preventDefault();
    const zone = ev.target.closest("[data-pc-drop]");
    if (!zone) return;
    zone.classList.remove(...DROP_ON);
    const file = [...(ev.dataTransfer?.files || [])].find((f) => f.type.startsWith("image/"));
    const msg = zone.closest("[data-pc-shot]")?.querySelector("[data-pc-msg]");
    if (!file) {
      if (msg) msg.innerHTML = '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">That is not an image file.</p>';
      return;
    }
    const dt = new DataTransfer();
    dt.items.add(file);
    zone.querySelector("[data-pc-file]").files = dt.files;
    if (msg) msg.innerHTML = "";
    showPicked(zone);
  });
  panel.addEventListener("change", (ev) => {
    if (ev.target.matches?.("[data-pc-file]")) showPicked(ev.target.closest("[data-pc-drop]"));
  });
}

export function bindPhotoCoverageHandlers(panel, sb) {
  if (!panel?.dataset || panel.dataset.pcBound) return;
  panel.dataset.pcBound = "1";
  bindDropZones(panel);
  panel.addEventListener("click", async (ev) => {
    const copyBtn = ev.target.closest("[data-pc-copy]");
    if (copyBtn) {
      const card = copyBtn.closest("[data-pc-shot]");
      const ta = card?.querySelector("[data-pc-prompt]");
      if (ta && navigator.clipboard) {
        await navigator.clipboard.writeText(ta.value).catch(() => {});
        const orig = copyBtn.textContent;
        copyBtn.textContent = "Copied!";
        setTimeout(() => { copyBtn.textContent = orig; }, 1200);
      }
      return;
    }

    const naBtn = ev.target.closest("[data-pc-na]");
    if (naBtn) {
      const productId = naBtn.dataset.pcProduct;
      const shotType = naBtn.dataset.pcShot;
      const card = naBtn.closest("[data-pc-shot]");
      const msg = card?.querySelector("[data-pc-msg]");
      naBtn.disabled = true;
      const { error } = await sb.from("brain_photo_shot_overrides").upsert({
        product_id: productId,
        shot_type: shotType,
        not_applicable: true,
        set_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "product_id,shot_type" });
      if (error) {
        if (msg) msg.innerHTML = '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">' + esc(error.message || "Failed") + "</p>";
        naBtn.disabled = false;
        return;
      }
      const { data } = await invokeSafeAct(sb, { mode: "image_auto", action: "coverage_refresh", product_id: productId });
      finishShot(card, '<p class="rounded bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700" data-pc-status="not_applicable">Marked not applicable — will not ask again.</p>', data?.needs_image);
      return;
    }

    const upBtn = ev.target.closest("[data-pc-upload]");
    if (upBtn) {
      const card = upBtn.closest("[data-pc-shot]");
      const fileInput = card?.querySelector("[data-pc-file]");
      const originSel = card?.querySelector("[data-pc-origin]");
      const msg = card?.querySelector("[data-pc-msg]");
      const file = fileInput?.files?.[0];
      if (!file) {
        if (msg) msg.innerHTML = '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">Pick an image file first.</p>';
        return;
      }
      upBtn.disabled = true;
      if (msg) msg.innerHTML = '<p class="text-xs text-gray-500">Uploading…</p>';
      try {
        const dataUrl = await fileToBase64(file);
        const { data, failed, reason } = await invokeSafeAct(sb, {
          mode: "image_auto",
          action: "coverage_upload",
          product_id: card.dataset.pcProduct,
          shot_type: card.dataset.pcShot,
          origin: originSel?.value || "real",
          data_url: dataUrl,
        });
        if (failed) {
          if (msg) msg.innerHTML = '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">' + esc(reason || "Upload refused") + "</p>";
        } else if (data.added) {
          finishShot(card, '<p class="rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900" data-pc-status="added">Added to live eBay listing ✓</p>', data.needs_image);
        } else {
          finishShot(card, '<p class="rounded bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900" data-pc-status="queued">Saved — will add automatically after the open experiment closes.</p>', data.needs_image);
        }
      } catch (e) {
        if (msg) msg.innerHTML = '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">' + esc(e.message || e) + "</p>";
      } finally {
        if (!card.querySelector("[data-pc-status]")) upBtn.disabled = false;
      }
      return;
    }

    const undoBtn = ev.target.closest("[data-pc-undo]");
    if (undoBtn) {
      const card = undoBtn.closest("[data-pc-shot]");
      const msg = card?.querySelector("[data-pc-msg]");
      undoBtn.disabled = true;
      const { failed, reason } = await invokeSafeAct(sb, { mode: "image_auto", action: "coverage_undo", act_log_id: undoBtn.dataset.pcUndo });
      if (msg) {
        msg.innerHTML = failed
          ? '<p class="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">' + esc(reason || "Undo refused") + "</p>"
          : '<p class="rounded bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-900" data-pc-status="undone">Undone — before photo set restored.</p>';
      }
    }
  });
}
