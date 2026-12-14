/**
 * Parcel receive page actions (brain/31-parcel-automation phase 4).
 * Save tracking and save checklist call brain-ebay-pulse. Receive is a person's tap with a confirm dialog,
 * enabled only after a receipt exists; it calls the existing receive_parcel_import_inventory RPC.
 */

import { invokePulse, receiveImport } from "../api/parcelApi.js";
import { buildReceiptBody, buildTrackingBody, canReceive } from "../state/constants.js";
import { readCounts } from "../render/detail.js";

const $ = (id) => document.getElementById(id);

export async function onSaveTracking(ev, state, reload) {
  ev.preventDefault();
  const out = $("prTrackingResult");
  const btn = ev.target.querySelector('button[type="submit"]');
  if (!state.importId) { out.textContent = "Pick a parcel first."; return; }
  const body = buildTrackingBody(state.importId, {
    trackingNumber: $("prTrackingNumber").value,
    shipper: $("prShipper").value,
    status: $("prTrackStatus").value,
    shippedAt: $("prShippedAt").value,
    arrivedAt: $("prArrivedAt").value,
    note: $("prTrackNote").value,
  });
  btn.disabled = true;
  out.textContent = "Saving tracking...";
  const res = await invokePulse(body);
  btn.disabled = false;
  out.textContent = res.ok ? "Tracking saved." : res.message;
  if (res.ok) await reload();
}

export async function onSaveChecklist(ev, state, reload) {
  ev.preventDefault();
  const out = $("prChecklistResult");
  const btn = ev.target.querySelector('button[type="submit"]');
  if (!state.importId) { out.textContent = "Pick a parcel first."; return; }
  const counts = readCounts();
  const bad = Object.entries(counts).find(([, v]) => v !== "" && !(Number.isInteger(Number(v)) && Number(v) >= 0));
  if (bad) { out.textContent = "Counts must be whole numbers 0 or more."; return; }
  const body = buildReceiptBody(state.importId, counts, $("prActualWeight").value.trim(), $("prDamageNote").value);
  btn.disabled = true;
  out.textContent = "Saving checklist (no stock change)...";
  const res = await invokePulse(body);
  btn.disabled = false;
  if (!res.ok) { out.textContent = res.message; return; }
  const d = res.data || {};
  const sf = d.shortfall || {};
  out.textContent = (d.already_saved_today ? "Already saved today; kept the first one. " : "Checklist saved. ")
    + "Counted " + (sf.counted_units ?? "?") + " of " + (sf.expected_units ?? "?") + ", short " + (sf.shortfall_units ?? 0) + ". Stock not changed.";
  await reload();
}

export async function onReceive(state, reload) {
  const out = $("prReceiveResult");
  const btn = $("prReceiveBtn");
  if (!canReceive(state.imp, state.receipts)) { out.textContent = "Save the checklist first."; return; }
  const ok = window.confirm("Receive this parcel into inventory now? This adds stock from the import.");
  if (!ok) return;
  btn.disabled = true;
  out.textContent = "Receiving...";
  try {
    await receiveImport(state.importId);
    out.textContent = "Received. Stock was added by the existing receive action.";
  } catch (err) {
    out.textContent = "Receive failed: " + (err && err.message ? err.message : String(err));
  }
  await reload();
}