/**
 * KK Crew scoreboard and "what needs me" (brain/38-crew-bots-and-mobile phase 7).
 * Phone-first, one column. Reads v_brain_dept_scoreboard (phase 5) for department counts and
 * today's open action-severity rows from brain_notifications for the needs-me list.
 * Read-only: never calls brain-safe-act, never writes, never calls a marketplace.
 * Phase 13 fix: Open links to /pages/admin/brain.html?action=approve&notification_id=<id>, which opens
 * the bell on that row and runs its read-only preview (adminNav deep link). Rows with no confirm step
 * (no safe-act lever) link to their admin page and are labelled "View".
 * Phase 9 wires this into pages/admin/brain.html (Crew tab); needs-me renders first.
 */

import { getSb, escHtml, easternDateKey, isMissingRelation } from "./client.js";
import { startSoftRefresh } from "./brainSoftRefresh.js";

const VIEW = "v_brain_dept_scoreboard";
const VIEW_COLUMNS = [
  "department", "sort_order", "total", "proposed", "approved", "acted",
  "reverted", "inconclusive", "dismissed", "failed", "expired", "last_decision_at",
].join(",");
const COUNT_KEYS = [
  { key: "proposed", label: "Proposed" },
  { key: "approved", label: "Approved" },
  { key: "acted", label: "Acted" },
  { key: "reverted", label: "Reverted" },
  { key: "inconclusive", label: "Unclear" },
  { key: "dismissed", label: "Dismissed" },
  { key: "failed", label: "Failed" },
  { key: "expired", label: "Expired" },
];

/** Page a needs-me row opens. Mirrors the bell: same-site payload.url first, then by theme. */
const THEME_PAGES = {
  stock_sync: "/pages/admin/inventory.html",
  multi_buy: "/pages/admin/ebay-listings.html",
  listing_health: "/pages/admin/ebay-listings.html",
  ads: "/pages/admin/ebay-listings.html",
  soft_profit: "/pages/admin/ebay-listings.html",
  revive: "/pages/admin/brain.html#revive",
  health: "/pages/admin/brain.html#usage",
  experiment: "/pages/admin/brain.html#experiments",
  velocity: "/pages/admin/ebay-listings.html",
  support: "/pages/admin/brain.html#support",
  restock: "/pages/admin/parcelImports.html#parcelPlanner",
  listing_draft: "/pages/admin/ebay-listings.html",
  bundle_draft: "/pages/admin/ebay-listings.html",
  price_draft: "/pages/admin/ebay-listings.html",
  site_profit: "/pages/admin/brain.html#site",
};
const FALLBACK_PAGE = "/pages/admin/brain.html#today";

/**
 * Mirrors the bell (adminNav renderSafeAct): only these rows have a preview/confirm step.
 * listing_draft needs payload.kind "text" (image-gap rows are proposals only);
 * price_draft needs a known lever; bundle_draft needs kind buy2_discount or new_pack.
 */
const PRICE_LEVERS = ["ebay_price", "ebay_ads", "best_offer"];
export function hasConfirmStep(row) {
  const p = row?.payload && typeof row.payload === "object" ? row.payload : {};
  if (row?.theme === "stock_sync") return true;
  if (row?.theme === "listing_draft") return p.kind === "text" && p.propose_only !== true && p.apply !== false;
  if (row?.theme === "price_draft") return PRICE_LEVERS.includes(p.lever);
  if (row?.theme === "bundle_draft") return p.kind === "buy2_discount" || p.kind === "new_pack";
  return false;
}

export function confirmHref(id) {
  return "/pages/admin/brain.html?action=approve&notification_id=" + encodeURIComponent(String(id));
}

export function needsMeHref(row) {
  const url = row?.payload && typeof row.payload.url === "string" ? row.payload.url : "";
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return THEME_PAGES[row?.theme] || FALLBACK_PAGE;
}

function fmtWhen(v) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(d) + " ET";
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function emptyCard(title, detail) {
  return (
    '<div class="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center">' +
      '<p class="text-sm font-bold text-gray-700">' + escHtml(title) + "</p>" +
      (detail ? '<p class="mt-1 text-xs text-gray-500">' + escHtml(detail) + "</p>" : "") +
    "</div>"
  );
}

function sectionHtml(id, title, sub) {
  return (
    '<section id="' + id + '" class="w-full">' +
      '<h2 class="text-base font-black text-gray-900">' + escHtml(title) + "</h2>" +
      (sub ? '<p class="mb-2 text-xs text-gray-500">' + escHtml(sub) + "</p>" : "") +
      '<div data-body class="flex flex-col gap-2">' +
        '<p class="text-sm text-gray-400">Loading…</p>' +
      "</div>" +
    "</section>"
  );
}

/* ── Needs me ─────────────────────────────────────────────────────── */

async function loadNeedsMe() {
  const sb = getSb();
  if (!sb) return { rows: [], missing: true };
  const { data, error } = await sb
    .from("brain_notifications")
    .select("id, theme, severity, sku, title, detail, payload, created_at")
    .eq("created_for_date", easternDateKey())
    .eq("severity", "action")
    .is("dismissed_at", null)
    .is("acted_at", null)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) {
    if (isMissingRelation(error)) return { rows: [], missing: true };
    throw error;
  }
  return { rows: Array.isArray(data) ? data : [], missing: false };
}

function needsMeRowHtml(r) {
  const canConfirm = hasConfirmStep(r);
  const href = canConfirm ? confirmHref(r.id) : needsMeHref(r);
  return (
    '<li class="rounded-xl border border-red-200 bg-white p-3">' +
      '<div class="flex flex-wrap items-center gap-2 text-xs">' +
        '<span class="inline-block h-2 w-2 rounded-full bg-red-600" aria-hidden="true"></span>' +
        '<span class="font-semibold uppercase tracking-wide text-gray-500">' + escHtml(r.theme || "item") + "</span>" +
        (r.sku ? '<span class="font-mono font-bold text-gray-800">' + escHtml(r.sku) + "</span>" : "") +
      "</div>" +
      '<p class="mt-1 text-sm font-bold text-gray-900 break-words">' + escHtml(r.title || "Needs a look") + "</p>" +
      (r.detail ? '<p class="mt-1 text-sm text-gray-600 break-words">' + escHtml(r.detail) + "</p>" : "") +
      '<a href="' + escHtml(href) + '" data-needs-me-open="' + escHtml(r.id) + '"' +
        ' class="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-black px-4 text-base font-bold text-white active:opacity-80">' +
        (canConfirm ? "Open" : "View") + "</a>" +
    "</li>"
  );
}

function renderNeedsMe(body, result) {
  if (result.missing) {
    body.innerHTML = emptyCard("Needs-me list is not available yet.", "The bell table is missing or you are not signed in.");
    return;
  }
  if (!result.rows.length) {
    body.innerHTML = emptyCard("Nothing needs you right now.", "Open action items from today's bell show here.");
    return;
  }
  body.innerHTML = '<ul class="flex flex-col gap-2">' + result.rows.map(needsMeRowHtml).join("") + "</ul>";
}

/* ── Department scoreboard ───────────────────────────────────────── */

async function loadScoreboard() {
  const sb = getSb();
  if (!sb) return { rows: [], missing: true };
  const { data, error } = await sb
    .from(VIEW)
    .select(VIEW_COLUMNS)
    .order("sort_order", { ascending: true });
  if (error) {
    if (isMissingRelation(error)) return { rows: [], missing: true };
    throw error;
  }
  return { rows: Array.isArray(data) ? data : [], missing: false };
}

function deptCardHtml(r) {
  const chips = COUNT_KEYS
    .filter((c) => num(r[c.key]) > 0)
    .map((c) =>
      '<span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">' +
        escHtml(c.label) + " " + escHtml(String(num(r[c.key]))) + "</span>")
    .join("");
  const when = fmtWhen(r.last_decision_at);
  return (
    '<li class="rounded-xl border border-gray-200 bg-white p-3">' +
      '<div class="flex items-baseline justify-between gap-2">' +
        '<span class="text-sm font-bold text-gray-900">' + escHtml(r.department || "-") + "</span>" +
        '<span class="text-lg font-black text-gray-900">' + escHtml(String(num(r.total))) + "</span>" +
      "</div>" +
      (chips ? '<div class="mt-2 flex flex-wrap gap-1">' + chips + "</div>"
        : '<p class="mt-1 text-xs text-gray-400">No decisions yet.</p>') +
      (when ? '<p class="mt-1 text-xs text-gray-400">Last: ' + escHtml(when) + "</p>" : "") +
    "</li>"
  );
}

function renderScoreboard(body, result) {
  if (result.missing) {
    body.innerHTML = emptyCard("Scoreboard waits on plan 38.", "The department view is not live yet (phase 12 applies it).");
    return;
  }
  if (!result.rows.length) {
    body.innerHTML = emptyCard("No department rows yet.", "");
    return;
  }
  body.innerHTML = '<ul class="flex flex-col gap-2">' + result.rows.map(deptCardHtml).join("") + "</ul>";
}

/* ── Mount ───────────────────────────────────────────────────────── */

async function fill(body, loader, renderer, label) {
  try {
    renderer(body, await loader());
  } catch (err) {
    console.error("[brain/crew]", label, err);
    body.innerHTML = emptyCard("Could not load " + label + ".", err?.message ? String(err.message) : "");
  }
}

/** Crew tab: needs-me first, then the department scoreboard. One column, thumb-sized controls. */
export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML =
    '<div class="mx-auto flex w-full max-w-xl flex-col gap-6">' +
      sectionHtml("crew-needs-me", "What needs me", "Today's open action items. Open opens the bell on that item and shows its preview; you tap Confirm there. View opens the item's admin page. Nothing acts from here.") +
      sectionHtml("crew-scoreboard", "Crew scoreboard", "Brain decisions per department (test rows excluded).") +
    "</div>";
  const needsBody = panel.querySelector("#crew-needs-me [data-body]");
  const boardBody = panel.querySelector("#crew-scoreboard [data-body]");
  await Promise.all([
    fill(needsBody, loadNeedsMe, renderNeedsMe, "needs-me"),
    fill(boardBody, loadScoreboard, renderScoreboard, "scoreboard"),
  ]);
  // Plan 56 phase 13: soft-refetch needs-me + scoreboard every 30s while #crew is open and visible. Reads only, no AI.
  if (typeof document !== "undefined") {
    startSoftRefresh(panel, () => Promise.all([
      fill(needsBody, loadNeedsMe, renderNeedsMe, "needs-me"),
      fill(boardBody, loadScoreboard, renderScoreboard, "scoreboard"),
    ]));
  }
}
