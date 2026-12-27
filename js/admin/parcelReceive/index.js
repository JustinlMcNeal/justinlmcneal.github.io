/**
 * Parcel receive page entry (brain/31-parcel-automation phase 4).
 * Phone checklist: save tracking, save counts / weight / damage, then Receive (disabled until a receipt exists).
 * Saves go through brain-ebay-pulse modes; Receive is the existing receive_parcel_import_inventory RPC on a
 * person's tap only. No worker ever calls it. Never touches eBay / Amazon / channel quantities.
 */

import { initAdminNav } from "/js/shared/adminNav.js";
import { requireAdmin } from "/js/shared/guard.js";
import { loadImportDetail, loadOpenImports } from "./api/parcelApi.js";
import { UUID_RE } from "./state/constants.js";
import {
  renderCharged, renderImportOptions, renderItems, renderMeta, renderReceipts, renderReceive,
  renderStatusOptions, renderTracking, showDetail,
} from "./render/detail.js";
import { onReceive, onSaveChecklist, onSaveTracking } from "./ui/actions.js";

const state = { importId: null, imp: null, receipts: [], imports: [] };

function setStatus(text) {
  const el = document.getElementById("prStatus");
  if (el) el.textContent = text;
}

function loginRedirect() {
  const next = location.pathname + location.search + location.hash;
  return "/pages/admin/login.html?next=" + encodeURIComponent(next);
}

async function loadDetail() {
  if (!state.importId) { showDetail(false); return; }
  const d = await loadImportDetail(state.importId);
  if (!d.imp) { setStatus("That parcel import was not found."); showDetail(false); return; }
  state.imp = d.imp;
  state.receipts = d.receipts;
  showDetail(true);
  renderMeta(d.imp, d.tracking);
  renderTracking(d.tracking, d.trackingError);
  renderItems(d.items, d.receipts[0] || null);
  renderCharged(d.imp);
  renderReceipts(d.receipts, d.receiptsError);
  renderReceive(d.imp, d.receipts);
}

async function loadAll() {
  setStatus("Loading...");
  state.imports = await loadOpenImports();
  const ids = new Set(state.imports.map((i) => i.id));
  // A bell link (?import=<id>) may point at an import that is already received; still show it.
  if (state.importId && !ids.has(state.importId)) state.imports.unshift({ id: state.importId, parcel_id: null, approved_at: null });
  renderImportOptions(state.imports, state.importId);
  await loadDetail();
  setStatus(state.imports.length ? state.imports.length + " parcel" + (state.imports.length === 1 ? "" : "s") + " to receive." : "No approved parcels waiting.");
}

function onPick(ev) {
  const v = ev.target.value;
  state.importId = UUID_RE.test(v) ? v : null;
  const url = new URL(location.href);
  if (state.importId) url.searchParams.set("import", state.importId); else url.searchParams.delete("import");
  history.replaceState(null, "", url.toString());
  loadDetail().catch((err) => setStatus("Could not load parcel: " + err.message));
}

async function boot() {
  const check = await requireAdmin();
  if (!check.ok) { location.replace(loginRedirect()); return; }
  await initAdminNav("Parcel receive");
  renderStatusOptions();
  const params = new URLSearchParams(location.search);
  const q = params.get("import") || params.get("parcel_import_id");
  state.importId = q && UUID_RE.test(q) ? q : null;
  const reload = () => loadAll().catch((err) => setStatus("Reload failed: " + err.message));
  document.getElementById("prRefresh")?.addEventListener("click", reload);
  document.getElementById("prImportSelect")?.addEventListener("change", onPick);
  document.getElementById("prTrackingForm")?.addEventListener("submit", (ev) => onSaveTracking(ev, state, reload));
  document.getElementById("prChecklistForm")?.addEventListener("submit", (ev) => onSaveChecklist(ev, state, reload));
  document.getElementById("prReceiveBtn")?.addEventListener("click", () => onReceive(state, reload));
  await loadAll();
}

if (typeof document !== "undefined") {
  boot().catch((err) => {
    console.error("[parcel-receive] boot failed", err);
    setStatus("Page failed to load. Refresh to retry.");
  });
}