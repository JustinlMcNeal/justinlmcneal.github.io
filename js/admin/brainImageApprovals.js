/**
 * Image approvals page (brain/29-image-pipeline phase 9).
 * Lists brain_image_jobs the admin can read and shows before/after.
 * Approve and Reject call brain-safe-act mode "image_decide" only.
 * Never calls eBay, never applies an image set (that is image_confirm, phase 11).
 */

import { initAdminNav } from "/js/shared/adminNav.js";
import { requireAdmin } from "/js/shared/guard.js";
import { getSb, escHtml, isMissingRelation, invokeSafeAct } from "/js/admin/brain/client.js";

const JOB_COLUMNS =
  "id, product_id, sku, role, status, before_urls, after_urls, tool, cost_cents, note, decision_id, created_at";
const MAX_JOBS = 50;
const DECIDE_MODE = "image_decide";

/** jsonb URL list -> clean string array (max 24, matching the eBay slice). */
export function urlList(value) {
  let list = value;
  if (typeof list === "string") {
    try { list = JSON.parse(list); } catch { list = []; }
  }
  if (!Array.isArray(list)) return [];
  return list.filter((u) => typeof u === "string" && u.trim()).slice(0, 24);
}

/** Body for brain-safe-act. Only image_decide; decision is approved or rejected. */
export function buildDecideBody(jobId, approve) {
  return { mode: DECIDE_MODE, job_id: String(jobId), decision: approve ? "approved" : "rejected" };
}

function setStatus(text) {
  const el = document.getElementById("imgStatus");
  if (el) el.textContent = text;
}

function buildLoginRedirect() {
  const next = `${location.pathname}${location.search}${location.hash}`;
  return `/pages/admin/login.html?next=${encodeURIComponent(next)}`;
}

function fillStrip(strip, urls) {
  if (!urls.length) {
    strip.innerHTML = '<p class="col-span-3 border-2 border-dashed border-black p-3 text-xs font-black uppercase tracking-[.14em] text-gray-500">No images</p>';
    return;
  }
  strip.innerHTML = urls
    .map((u, i) => `<a href="${escHtml(u)}" target="_blank" rel="noopener"><img src="${escHtml(u)}" alt="Image ${i + 1}" loading="lazy"></a>`)
    .join("");
}

function renderEmptyState(root, title, detail) {
  root.innerHTML = `
    <div class="bg-white border-4 border-dashed border-black p-6 text-center">
      <div class="font-black uppercase tracking-tighter text-lg">${escHtml(title)}</div>
      <p class="text-xs sm:text-sm text-gray-500 mt-1">${escHtml(detail)}</p>
    </div>`;
}

async function decide(card, job, approve) {
  const buttons = card.querySelectorAll("button[data-action]");
  const result = card.querySelector('[data-field="result"]');
  buttons.forEach((b) => { b.disabled = true; });
  result.textContent = approve ? "Approving…" : "Rejecting…";
  const res = await invokeSafeAct(buildDecideBody(job.id, approve));
  if (res.ok) {
    const next = approve ? "approved" : "rejected";
    card.querySelector('[data-field="status"]').textContent = next;
    result.textContent = approve ? "Approved. Nothing sent to eBay." : "Rejected.";
    return;
  }
  result.textContent = res.message;
  buttons.forEach((b) => { b.disabled = false; });
}

function renderJob(tpl, job) {
  const card = tpl.content.firstElementChild.cloneNode(true);
  const before = urlList(job.before_urls);
  const after = urlList(job.after_urls);
  const when = job.created_at ? new Date(job.created_at).toLocaleString("en-US", { timeZone: "America/New_York" }) : "";
  card.querySelector('[data-field="sku"]').textContent = job.sku || "Unknown SKU";
  card.querySelector('[data-field="meta"]').textContent = [job.role || "no role", job.tool || "manual", when].filter(Boolean).join(" · ");
  card.querySelector('[data-field="status"]').textContent = job.status || "proposed";
  card.querySelector('[data-field="note"]').textContent = job.note || "";
  card.querySelector('[data-field="beforeLabel"]').textContent = `Before (${before.length})`;
  card.querySelector('[data-field="afterLabel"]').textContent = `After (${after.length})`;
  fillStrip(card.querySelector('[data-field="before"]'), before);
  fillStrip(card.querySelector('[data-field="after"]'), after);
  const open = (job.status || "proposed") === "proposed";
  card.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.disabled = !open;
    btn.addEventListener("click", () => decide(card, job, btn.dataset.action === "approve"));
  });
  return card;
}

async function loadJobs() {
  const root = document.getElementById("imgJobs");
  const tpl = document.getElementById("imgJobTemplate");
  const filter = document.getElementById("imgFilter")?.value || "proposed";
  if (!root || !tpl) return;
  setStatus("Loading image jobs…");
  let query = getSb().from("brain_image_jobs").select(JOB_COLUMNS).order("created_at", { ascending: false }).limit(MAX_JOBS);
  if (filter !== "all") query = query.eq("status", filter);
  const { data, error } = await query;
  if (error) {
    if (isMissingRelation(error)) {
      renderEmptyState(root, "Image jobs are not set up yet.", "The staging tables arrive with the image pipeline rollout.");
      setStatus("Not set up yet.");
      return;
    }
    console.error("[image-approvals] load failed", error);
    renderEmptyState(root, "Could not load image jobs.", error.message || "Refresh to retry.");
    setStatus("Load failed.");
    return;
  }
  const jobs = Array.isArray(data) ? data : [];
  if (!jobs.length) {
    renderEmptyState(root, "Nothing to review.", "No image jobs match this filter.");
    setStatus("No jobs.");
    return;
  }
  root.replaceChildren(...jobs.map((job) => renderJob(tpl, job)));
  setStatus(`${jobs.length} job${jobs.length === 1 ? "" : "s"}.`);
}

async function boot() {
  const check = await requireAdmin();
  if (!check.ok) {
    location.replace(buildLoginRedirect());
    return;
  }
  await initAdminNav("Image approvals");
  document.getElementById("imgRefresh")?.addEventListener("click", () => loadJobs());
  document.getElementById("imgFilter")?.addEventListener("change", () => loadJobs());
  await loadJobs();
}

if (typeof document !== "undefined") {
  boot().catch((err) => {
    console.error("[image-approvals] boot failed", err);
    setStatus("Page failed to load. Refresh to retry.");
  });
}
