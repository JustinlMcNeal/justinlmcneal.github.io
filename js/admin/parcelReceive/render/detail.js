/**
 * Parcel receive page rendering (brain/31-parcel-automation phase 4). DOM only, no network.
 */

import { STATUS_LABELS, TRACKING_STATUSES, canReceive, chargedGrams, fmtGrams, fmtWhen, isoToLocal } from "../state/constants.js";

const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

export function importLabel(imp) {
  const name = imp.parcel_id || String(imp.id).slice(0, 8);
  return name + (imp.approved_at ? " - approved " + new Date(imp.approved_at).toLocaleDateString("en-US", { timeZone: "America/New_York" }) : "");
}

export function renderImportOptions(imports, selectedId) {
  const sel = $("prImportSelect");
  if (!sel) return;
  const first = el("option", "", imports.length ? "Pick a parcel" : "No approved parcels waiting");
  first.value = "";
  const opts = imports.map((imp) => {
    const o = el("option", "", importLabel(imp));
    o.value = imp.id;
    if (imp.id === selectedId) o.selected = true;
    return o;
  });
  sel.replaceChildren(first, ...opts);
}

export function renderStatusOptions() {
  const sel = $("prTrackStatus");
  if (!sel || sel.options.length) return;
  for (const s of TRACKING_STATUSES) {
    const o = el("option", "", STATUS_LABELS[s] || s);
    o.value = s;
    sel.append(o);
  }
}

export function showDetail(show) {
  $("prDetail")?.classList.toggle("hidden", !show);
}

export function renderMeta(imp, tracking) {
  const meta = $("prImportMeta");
  if (!meta) return;
  const bits = [importLabel(imp), "charged " + fmtGrams(chargedGrams(imp))];
  if (tracking && tracking.status) bits.push("tracking: " + (STATUS_LABELS[tracking.status] || tracking.status));
  meta.textContent = bits.join(" | ");
}

export function renderTracking(tracking, err) {
  const t = tracking || {};
  $("prTrackingNumber").value = t.tracking_number || "";
  $("prShipper").value = t.shipper && t.shipper !== "unknown" ? t.shipper : "";
  $("prTrackStatus").value = t.status || "unknown";
  $("prShippedAt").value = isoToLocal(t.shipped_at);
  $("prArrivedAt").value = isoToLocal(t.arrived_at);
  $("prTrackNote").value = t.note || "";
  $("prTrackingResult").textContent = err ? "Tracking table not ready yet: " + err : (t.updated_at ? "Last saved " + fmtWhen(t.updated_at) : "No tracking saved yet.");
}

/** One row per parcel_import_items.id with expected qty and a count box (prefilled from the latest receipt). */
export function renderItems(items, lastReceipt) {
  const root = $("prItems");
  if (!root) return;
  const prev = lastReceipt && lastReceipt.counts && typeof lastReceipt.counts === "object" ? lastReceipt.counts : {};
  if (!items.length) {
    root.replaceChildren(el("p", "text-xs sm:text-sm text-gray-500", "This import has no items."));
    return;
  }
  root.replaceChildren(...items.map((it) => {
    const row = el("div", "pr-item border-4 border-black bg-white p-3");
    const name = el("div", "font-black text-sm uppercase tracking-tight", it.source_item_name || "Item " + it.row_number);
    const exp = el("div", "text-[10px] font-black uppercase tracking-[.14em] text-gray-500", "Expected " + (it.quantity ?? 0));
    const input = el("input", "pr-count border-4 border-black px-3 py-2.5 text-lg font-black bg-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-kkpink focus-visible:outline-offset-2");
    input.type = "number";
    input.min = "0";
    input.step = "1";
    input.inputMode = "numeric";
    input.dataset.itemId = it.id;
    input.setAttribute("aria-label", "Count for " + (it.source_item_name || "item"));
    if (prev[it.id] !== undefined) input.value = String(prev[it.id]);
    const left = el("div");
    left.append(name, exp);
    row.append(left, input);
    return row;
  }));
}

export function readCounts() {
  const out = {};
  document.querySelectorAll("#prItems input[data-item-id]").forEach((i) => { out[i.dataset.itemId] = i.value.trim(); });
  return out;
}

export function renderReceipts(receipts, err) {
  const root = $("prReceipts");
  if (!root) return;
  if (err) { root.replaceChildren(el("p", "text-xs sm:text-sm text-gray-500", "Receipts table not ready yet: " + err)); return; }
  if (!receipts.length) { root.replaceChildren(el("p", "text-xs sm:text-sm text-gray-500", "No checklist saved yet. Receive stays off until one is saved.")); return; }
  root.replaceChildren(...receipts.map((r) => {
    const box = el("div", "border-4 border-black bg-white p-3");
    box.append(
      el("div", "text-[10px] font-black uppercase tracking-[.14em] text-gray-500", fmtWhen(r.created_at)),
      el("div", "font-black text-sm", "Counted " + (r.counted_units ?? "?") + " of " + (r.expected_units ?? "?") + " | short " + (r.shortfall_units ?? 0)),
      el("div", "text-xs", "Weight " + fmtGrams(r.actual_weight_grams) + " vs charged " + fmtGrams(r.charged_grams) + " (delta " + fmtGrams(r.weight_delta_grams) + ")"),
    );
    if (r.damage_note) box.append(el("div", "text-xs text-red-600 font-bold", "Damage: " + r.damage_note));
    return box;
  }));
}

export function renderCharged(imp) {
  const c = $("prChargedGrams");
  if (c) c.textContent = "Charged weight: " + fmtGrams(chargedGrams(imp));
}

export function renderReceive(imp, receipts) {
  const btn = $("prReceiveBtn");
  const hint = $("prReceiveHint");
  const ok = canReceive(imp, receipts);
  if (btn) btn.disabled = !ok;
  if (hint) {
    hint.textContent = imp && imp.inventory_received_at
      ? "Already received " + fmtWhen(imp.inventory_received_at) + "."
      : ok ? "Checklist saved. Tap Receive only when the counts are right." : "Save the checklist first. Receive stays off until a receipt exists.";
  }
}