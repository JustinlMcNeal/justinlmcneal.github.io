/**
 * Brain reviews section (brain/35-reviews-and-ugc phase 5).
 * Mounts inside the existing Tools tab of pages/admin/brain.html at [data-reviews-mount].
 * Read-only: selects v_brain_review_sentiment, v_brain_review_coupons and the open row of
 * brain_review_tests through the shared admin client. Never renders email, phone, name,
 * review text or coupon codes (the views do not carry them). Never invokes send-review-request.
 * Low-rating rows link to the reviews admin page. Fails soft when a view is not applied yet.
 */

import { escHtml, getSb, isMissingRelation } from "./client.js";

const MOUNT_SEL = "[data-reviews-mount]";
const REVIEWS_ADMIN = "/pages/admin/reviews.html";
const MAX_ROWS = 25;

const SENT_COLS = "product_code,reviews_total,avg_rating,low_count,low_count_90d,photo_count,last_low_at,sentiment";
const COUPON_COLS = "product_code,coupons_issued,coupons_redeemed,redemption_rate,coupons_redeemed_90d";
const TEST_COLS = "test_key,kind,status,delay_days,mto_delay_days,coupon_percent,started_at,note";

const CARD = "rounded-xl border border-gray-200 p-3";
const ROW = "flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3 min-h-[48px]";
const LINK_ROW = ROW + " border-red-300 bg-red-50 hover:bg-red-100";

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function shortDate(v) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(d);
}

/** Totals across sentiment + coupon rows. Pure, exported for selftests. */
export function summarize(sentRows, couponRows) {
  const s = Array.isArray(sentRows) ? sentRows : [];
  const c = Array.isArray(couponRows) ? couponRows : [];
  let reviews = 0, weighted = 0, low = 0, photos = 0;
  for (const r of s) {
    const n = num(r.reviews_total);
    reviews += n;
    weighted += n * num(r.avg_rating);
    low += num(r.low_count);
    photos += num(r.photo_count);
  }
  let issued = 0, redeemed = 0;
  for (const r of c) {
    issued += num(r.coupons_issued);
    redeemed += num(r.coupons_redeemed);
  }
  return {
    products: s.length,
    reviews,
    avg: reviews ? Math.round((weighted / reviews) * 100) / 100 : null,
    low,
    photos,
    lowSkus: s.filter((r) => r.sentiment === "low").length,
    issued,
    redeemed,
    redeemRate: issued ? Math.round((redeemed / issued) * 1000) / 10 : null,
  };
}

/** Low sentiment rows first, newest low first. Pure, exported for selftests. */
export function lowRows(sentRows) {
  return (Array.isArray(sentRows) ? sentRows : [])
    .filter((r) => r && r.sentiment === "low")
    .sort((a, b) => String(b.last_low_at || "").localeCompare(String(a.last_low_at || "")))
    .slice(0, MAX_ROWS);
}

async function selectSafe(sb, table, cols, build) {
  try {
    let q = sb.from(table).select(cols);
    if (build) q = build(q);
    const { data, error } = await q;
    if (error) return { rows: [], missing: isMissingRelation(error), error: error.message || "error" };
    return { rows: data || [], missing: false, error: null };
  } catch (e) {
    return { rows: [], missing: false, error: String(e?.message || e) };
  }
}

function stat(label, value) {
  return '<div class="' + CARD + ' text-center"><div class="text-2xl font-black">' + escHtml(value) +
    '</div><div class="text-sm text-gray-600">' + escHtml(label) + "</div></div>";
}

function renderSummary(sum) {
  return '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">' +
    stat("Reviews", sum.reviews) +
    stat("Avg rating", sum.avg == null ? "-" : sum.avg.toFixed(2)) +
    stat("Low SKUs", sum.lowSkus) +
    stat("Coupon redeemed", sum.redeemRate == null ? "-" : sum.redeemRate + "%") +
    "</div>";
}

function renderLow(rows) {
  if (!rows.length) return '<p class="text-base text-gray-600">No low ratings. Nothing to fix.</p>';
  return '<ul class="space-y-2">' + rows.map((r) => {
    const href = REVIEWS_ADMIN + "?product=" + encodeURIComponent(r.product_code || "");
    const when = shortDate(r.last_low_at);
    return '<li><a class="' + LINK_ROW + '" href="' + escHtml(href) + '">' +
      '<span class="text-base font-bold">' + escHtml(r.product_code || "?") + "</span>" +
      '<span class="text-base">' + escHtml(num(r.avg_rating).toFixed(1)) + "&#9733; · " +
      escHtml(num(r.low_count)) + " low" + (when ? " · " + escHtml(when) : "") + "</span></a></li>";
  }).join("") + "</ul>" +
    '<p class="text-sm text-gray-600 mt-2">Low rating means stop restock and find a better supplier. Ending a listing stays your call.</p>';
}

function renderCoupons(rows, sum) {
  if (!rows.length) return '<p class="text-base text-gray-600">No review coupons issued yet.</p>';
  const top = rows.slice().sort((a, b) => num(b.coupons_issued) - num(a.coupons_issued)).slice(0, 10);
  return '<p class="text-base mb-2">' + escHtml(sum.issued) + " issued · " + escHtml(sum.redeemed) + " redeemed</p>" +
    '<ul class="space-y-2">' + top.map((r) => '<li class="' + ROW + '"><span class="text-base font-bold">' +
      escHtml(r.product_code || "?") + '</span><span class="text-base">' + escHtml(num(r.coupons_redeemed)) + "/" +
      escHtml(num(r.coupons_issued)) + "</span></li>").join("") + "</ul>";
}

function renderTest(rows) {
  const t = rows[0];
  if (!t) return '<p class="text-base text-gray-600">No open timing test.</p>';
  const bits = [];
  if (t.delay_days != null) bits.push("delay " + t.delay_days + "d");
  if (t.mto_delay_days != null) bits.push("MTO " + t.mto_delay_days + "d");
  if (t.coupon_percent != null) bits.push("coupon " + t.coupon_percent + "%");
  return '<div class="' + CARD + '"><div class="text-base font-bold">' + escHtml(t.test_key) + " (" + escHtml(t.kind) + ")</div>" +
    '<div class="text-base">' + escHtml(bits.join(" · ") || "no settings") + "</div>" +
    '<div class="text-sm text-gray-600">Started ' + escHtml(shortDate(t.started_at)) + "</div></div>";
}

function block(title, inner) {
  return '<div class="mt-3"><h3 class="text-base font-black mb-2">' + escHtml(title) + "</h3>" + inner + "</div>";
}

/** Load and render into the mount. Safe to call again (refresh). */
export async function renderReviews(mount) {
  if (!mount) return;
  const sb = getSb();
  if (!sb) {
    mount.innerHTML = '<p class="text-base text-gray-500">Sign in as an admin to see reviews.</p>';
    return;
  }
  mount.innerHTML = '<p class="text-base text-gray-500">Loading reviews...</p>';
  const [sent, coupons, tests] = await Promise.all([
    selectSafe(sb, "v_brain_review_sentiment", SENT_COLS, (q) => q.limit(500)),
    selectSafe(sb, "v_brain_review_coupons", COUPON_COLS, (q) => q.limit(500)),
    selectSafe(sb, "brain_review_tests", TEST_COLS, (q) => q.eq("status", "open").limit(1)),
  ]);
  if (sent.missing && coupons.missing) {
    mount.innerHTML = '<p class="text-base text-gray-500">Review views are not live yet (plan 35 phase 6 applies them).</p>';
    return;
  }
  const sum = summarize(sent.rows, coupons.rows);
  const errs = [sent, coupons, tests].filter((r) => r.error && !r.missing).map((r) => r.error);
  mount.innerHTML =
    renderSummary(sum) +
    block("Low ratings", renderLow(lowRows(sent.rows))) +
    block("Review coupons", coupons.missing ? '<p class="text-base text-gray-500">Coupon view not live yet.</p>' : renderCoupons(coupons.rows, sum)) +
    block("Timing test", tests.missing ? '<p class="text-base text-gray-500">Test table not live yet.</p>' : renderTest(tests.rows)) +
    '<div class="mt-3 flex gap-2"><a class="flex-1 text-center rounded-xl border border-gray-300 font-bold text-base py-3" href="' +
    REVIEWS_ADMIN + '">Open reviews admin</a><button type="button" data-reviews-refresh class="flex-1 rounded-xl border border-gray-300 font-bold text-base py-3">Refresh</button></div>' +
    (errs.length ? '<p class="text-sm text-red-600 mt-2">Some data failed to load: ' + escHtml(errs[0]) + "</p>" : "");
  const btn = mount.querySelector("[data-reviews-refresh]");
  if (btn) btn.addEventListener("click", () => renderReviews(mount));
}

function boot() {
  const mount = document.querySelector(MOUNT_SEL);
  if (mount) renderReviews(mount);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}
