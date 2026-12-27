/** Incoming parcels tab (plan 73). Tracking, ETA, provisional cost. Never receives stock. */

import {
  fetchApprovedImports,
  fetchFinalCpiLines,
  fetchImportMappings,
  fetchImportReceivedAt,
  fetchIncomingLines,
  fetchIncomingParcels,
  mirrorTrackingToPlan31,
  savePlanActuals,
  updateIncomingParcel,
} from "../api/incomingParcelsApi.js";
import { estimateVsActual, etaFor, matchImportToIncoming, nextStatuses, provisionalLanded } from "../utils/incomingParcelMath.js";

const CARD = "bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-6";
const BTN = "inline-flex items-center justify-center border-2 border-black bg-white text-black px-3 py-2 text-[10px] font-black uppercase tracking-[.12em] min-h-[40px] hover:bg-gray-50";
const INPUT = "border-2 border-gray-300 rounded-lg px-2 py-1.5 text-xs w-full";

let parcels = [];
let linesByParcel = new Map();

function escapeHtml(str) {
  return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function historyOf(all) {
  return all
    .filter((p) => p.shipped_at && p.ordered_at)
    .map((p) => ({ ordered_at: p.ordered_at, shipped_at: p.shipped_at }));
}

async function loadAll() {
  parcels = await fetchIncomingParcels();
  linesByParcel = new Map();
  for (const p of parcels) {
    const lines = await fetchIncomingLines(p.id);
    if (p.parcel_import_id) {
      const receivedAt = await fetchImportReceivedAt(p.parcel_import_id).catch(() => null);
      if (receivedAt && p.status !== "received" && p.status !== "cancelled") {
        await updateIncomingParcel(p.id, { status: "received" });
        p.status = "received";
      }
      const cpi = await fetchFinalCpiLines(p.parcel_import_id).catch(() => []);
      const deltas = estimateVsActual(lines, cpi);
      for (const d of deltas) {
        const line = lines.find((l) => l.product_id === d.product_id);
        if (line && d.actual != null) line.actual_landed_usd = d.actual;
      }
      await savePlanActuals(lines.filter((l) => l.actual_landed_usd != null).map((l) => ({ id: l.id, actual_landed_usd: l.actual_landed_usd }))).catch(() => {});
    }
    linesByParcel.set(p.id, lines);
  }
}

function lineRows(parcel, lines) {
  const landed = provisionalLanded(lines, {});
  return lines
    .map((l, i) => {
      const est = l.provisional_landed_usd ?? landed.rows[i]?.landedUsd;
      const actual = l.actual_landed_usd;
      const delta = actual != null && est != null ? Number(actual) - Number(est) : null;
      const sell = Number(l.target_price_usd);
      const margin = sell > 0 && est != null ? sell - Number(est) : null;
      return `<tr>
        <td class="px-2 py-1">${escapeHtml(l.products?.code || "")} ${escapeHtml(l.title || "")}</td>
        <td class="px-2 py-1 text-right font-mono">${l.qty}</td>
        <td class="px-2 py-1 text-right font-mono">${Number(l.unit_price_cny || 0).toFixed(2)}</td>
        <td class="px-2 py-1 text-right font-mono">${est != null ? "$" + Number(est).toFixed(2) : "—"}</td>
        <td class="px-2 py-1 text-right font-mono">${margin != null ? "$" + margin.toFixed(2) : "—"}</td>
        <td class="px-2 py-1 text-right font-mono">${actual != null ? "$" + Number(actual).toFixed(2) : "—"}</td>
        <td class="px-2 py-1 text-right font-mono">${delta != null ? "$" + delta.toFixed(2) : "—"}</td>
      </tr>`;
    })
    .join("");
}

function cardHtml(parcel, hist) {
  const lines = linesByParcel.get(parcel.id) || [];
  const eta = etaFor(parcel, hist, 7, { warehouse_days_default: 7 });
  const next = nextStatuses(parcel.status);
  const receiveHref = parcel.parcel_import_id
    ? `/pages/admin/parcel-receive.html?parcel_import_id=${encodeURIComponent(parcel.parcel_import_id)}`
    : "/pages/admin/parcel-receive.html";
  return `<article class="${CARD}" data-incoming-id="${parcel.id}">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 class="text-base font-black tracking-tight">${escapeHtml(parcel.name)}</h3>
        <p class="text-[10px] text-gray-500">Ordered ${escapeHtml(String(parcel.ordered_at || "").slice(0, 10))} · ETA ${escapeHtml(eta.eta_date || "—")} (${escapeHtml(eta.label)})</p>
      </div>
      <label class="text-[10px] font-black uppercase">Status
        <select data-incoming-field="status" class="${INPUT} mt-1">
          ${[parcel.status, ...next].map((s) => `<option value="${s}" ${s === parcel.status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </label>
    </div>
    <div class="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
      <label class="text-[10px] font-black uppercase">Tracking<input data-incoming-field="tracking_number" value="${escapeHtml(parcel.tracking_number || "")}" class="${INPUT} mt-1" /></label>
      <label class="text-[10px] font-black uppercase">Shipper<input data-incoming-field="shipper" value="${escapeHtml(parcel.shipper || "")}" class="${INPUT} mt-1" /></label>
      <label class="text-[10px] font-black uppercase">Shipped<input type="date" data-incoming-field="shipped_at" value="${escapeHtml(String(parcel.shipped_at || "").slice(0, 10))}" class="${INPUT} mt-1" /></label>
      <label class="text-[10px] font-black uppercase">Delivered<input type="date" data-incoming-field="delivered_at" value="${escapeHtml(String(parcel.delivered_at || "").slice(0, 10))}" class="${INPUT} mt-1" /></label>
    </div>
    <div class="mt-3 overflow-x-auto"><table class="w-full text-xs">
      <thead><tr class="text-[9px] font-black uppercase text-gray-500 text-left"><th class="px-2 py-1">Item</th><th class="px-2 py-1 text-right">Qty</th><th class="px-2 py-1 text-right">¥</th><th class="px-2 py-1 text-right">Prov $/u</th><th class="px-2 py-1 text-right">Margin</th><th class="px-2 py-1 text-right">Actual</th><th class="px-2 py-1 text-right">Delta</th></tr></thead>
      <tbody>${lineRows(parcel, lines) || `<tr><td colspan="7" class="px-2 py-3 text-gray-400">No ordered lines on this parcel.</td></tr>`}</tbody>
    </table></div>
    <div class="mt-3 flex flex-wrap gap-2">
      <button type="button" data-incoming-action="save" class="${BTN}">Save tracking</button>
      <button type="button" data-incoming-action="link" class="${BTN}">Link import</button>
      <button type="button" data-incoming-action="unlink" class="${BTN}">Unlink import</button>
      <a href="${receiveHref}" class="${BTN}">Receive checklist</a>
    </div>
    <p class="mt-2 text-[10px] text-gray-500">${parcel.parcel_import_id ? "Linked import " + escapeHtml(parcel.parcel_import_id) : "No import linked yet."}</p>
  </article>`;
}

function render(root) {
  const open = parcels.filter((p) => p.status !== "received" && p.status !== "cancelled");
  const histRows = parcels.filter((p) => p.status === "received" || p.status === "cancelled");
  const hist = historyOf(parcels);
  root.innerHTML = `
    <div class="space-y-4">
      <article class="${CARD}">
        <h2 class="text-lg font-black tracking-tight">Incoming parcels</h2>
        <p class="text-xs text-gray-500 mt-1">Track parcels after Mark ordered. Receiving stock stays a person's tap on the checklist.</p>
      </article>
      ${open.map((p) => cardHtml(p, hist)).join("") || `<p class="text-xs text-gray-400">No open incoming parcels.</p>`}
      <details class="${CARD}"><summary class="cursor-pointer text-sm font-black uppercase tracking-[.12em]">History (${histRows.length})</summary>
        <div class="mt-3 space-y-3">${histRows.map((p) => cardHtml(p, hist)).join("") || "<p class='text-xs text-gray-400'>None yet.</p>"}</div>
      </details>
    </div>`;
}

async function saveCard(card) {
  const id = card.dataset.incomingId;
  const parcel = parcels.find((p) => p.id === id);
  if (!parcel) return;
  const val = (name) => card.querySelector(`[data-incoming-field="${name}"]`)?.value?.trim() || null;
  const patch = {
    status: val("status") || parcel.status,
    tracking_number: val("tracking_number"),
    shipper: val("shipper"),
    shipped_at: val("shipped_at") ? val("shipped_at") + "T00:00:00Z" : null,
    delivered_at: val("delivered_at") ? val("delivered_at") + "T00:00:00Z" : null,
  };
  const eta = etaFor({ ...parcel, ...patch }, historyOf(parcels), 7, {});
  patch.eta_date = eta.eta_date;
  await updateIncomingParcel(id, patch);
  Object.assign(parcel, patch);
  if (parcel.parcel_import_id) await mirrorTrackingToPlan31(parcel);
}

async function linkImport(card) {
  const id = card.dataset.incomingId;
  const parcel = parcels.find((p) => p.id === id);
  const lines = linesByParcel.get(id) || [];
  const imports = await fetchApprovedImports();
  const open = [{ id, lines, product_ids: lines.map((l) => l.product_id).filter(Boolean) }];
  let suggested = null;
  for (const imp of imports) {
    const maps = await fetchImportMappings(imp.id);
    const hit = matchImportToIncoming(maps, open);
    if (hit.parcel_id === id && hit.overlap > 0) {
      suggested = imp;
      break;
    }
  }
  const label = suggested ? `${suggested.parcel_id} (${suggested.id})` : "";
  const typed = window.prompt("Link parcel import id" + (label ? ". Suggested: " + label : ""), suggested?.id || "");
  if (!typed) return;
  if (suggested && typed !== suggested.id && !window.confirm("That is not the suggested import. Link anyway?")) return;
  await updateIncomingParcel(id, { parcel_import_id: typed });
  parcel.parcel_import_id = typed;
  await mirrorTrackingToPlan31(parcel);
}

export async function initIncomingParcels({ authed }) {
  const root = document.getElementById("parcelIncomingRoot");
  if (!root) return;
  if (!authed) {
    root.innerHTML = `<p class="text-xs text-gray-500">Log in as admin to see incoming parcels.</p>`;
    return;
  }
  root.innerHTML = `<p class="text-xs text-gray-500">Loading incoming parcels…</p>`;
  try {
    await loadAll();
    render(root);
  } catch (err) {
    root.innerHTML = `<p class="text-xs text-red-600">${escapeHtml(err.message || "Incoming parcels unavailable until the plan 73 migration is applied.")}</p>`;
    return;
  }
  root.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-incoming-action]");
    if (!btn) return;
    const card = btn.closest("[data-incoming-id]");
    try {
      if (btn.dataset.incomingAction === "save") await saveCard(card);
      if (btn.dataset.incomingAction === "link") await linkImport(card);
      if (btn.dataset.incomingAction === "unlink") {
        await updateIncomingParcel(card.dataset.incomingId, { parcel_import_id: null });
      }
      await loadAll();
      render(root);
    } catch (err) {
      window.alert(err.message || "Incoming update failed");
    }
  });
}
