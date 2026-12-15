/**
 * @file adminNav.js – Karry Kraze Admin Navigation Loader
 * Loads the admin nav bar and handles logout
 */

import { getSupabaseClient } from "./supabaseClient.js";

const ADMIN_NAV_PATH = '/page_inserts/admin-nav.html';

/**
 * Initialize the admin navigation bar
 * @param {string} pageTitle - The title to display for the current page
 */
export async function initAdminNav(pageTitle = '') {
  const mount = document.getElementById('kkAdminNavMount');
  if (!mount) {
    console.warn('[adminNav] No #kkAdminNavMount found on page');
    return;
  }

  try {
    const res = await fetch(ADMIN_NAV_PATH);
    if (!res.ok) throw new Error(`Failed to load admin nav: ${res.status}`);
    
    const html = await res.text();
    mount.innerHTML = html;

    // Set page title
    const titleEl = document.getElementById('adminPageTitle');
    if (titleEl && pageTitle) {
      titleEl.textContent = pageTitle;
    }

    // Wire up mobile menu toggle
    wireMenuToggle();

    // Wire up logout buttons
    wireLogout();

    // Brain notifications bell (fails quietly if table missing / not admin)
    wireBell();

    // Highlight current page link
    highlightCurrentPage();

  } catch (err) {
    console.error('[adminNav] Error loading admin nav:', err);
  }
}

/**
 * Wire up mobile menu toggle
 */
function wireMenuToggle() {
  const toggle = document.getElementById('adminMenuToggle');
  const menu = document.getElementById('adminMobileMenu');
  
  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      menu.classList.toggle('hidden');
      // Rotate hamburger to X
      const isOpen = !menu.classList.contains('hidden');
      toggle.innerHTML = isOpen 
        ? `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`
        : `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/></svg>`;
    });
  }
}

/**
 * Wire up logout buttons
 */
function wireLogout() {
  const logoutBtns = document.querySelectorAll('#btnAdminLogout, #btnAdminLogoutMobile');
  
  logoutBtns.forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        const sb = getSupabaseClient();
        if (sb) {
          await sb.auth.signOut();
        }
        window.location.href = '/pages/admin/login.html';
      } catch (err) {
        console.error('[adminNav] Logout error:', err);
        window.location.href = '/pages/admin/login.html';
      }
    });
  });
}

// ── Brain notifications bell (brain/03-notifications phase 5) ──────────
// Reads today's open rows from public.brain_notifications (admin-only RLS).
// Dismiss sets dismissed_at; Act sets acted_at and opens the item's admin page.
// No other writes: never calls eBay, never sends anything.
// Safe acts (brain/04-safe-acts phase 5): stock_sync items get Confirm, which calls the
// brain-safe-act edge function (preview first, then confirm). "Recent acts" reads the last
// five brain_act_log rows (admin RLS) and offers Undo. The browser never calls eBay itself;
// every check and refusal lives in brain-safe-act. Fails quietly if the table/function is missing.
// Listing acts (brain/14-listing-acts phase 9): listing_draft text items show before/after, then
// Confirm change (listing_preview, then listing_confirm), then Undo (listing_undo) once applied.
// Image-gap items are proposals only: no Apply. The browser never calls eBay itself.
// Bundle acts (brain/15-bundles-engine phase 8): bundle_draft items show the profit math and Confirm.
// buy2_discount -> bundle_confirm_discount, then Undo (bundle_undo_discount) when the previous percent
// was stored. new_pack -> bundle_confirm_create: "No automatic undo" and no End control, ever.
// Every check and refusal lives in brain-safe-act; the browser never calls eBay itself.
// Price acts (brain/16-pricing-ads-acts phase 9): price_draft items show the profit floor and before/after for one
// lever (ebay_price, ebay_ads, best_offer), then Review change (price_preview, DB-only) and Confirm change
// (price_confirm), then Undo (price_undo) once applied. No Auto button, and the page never writes brain_settings.

const BELL_THEME_PAGES = {
  stock_sync: '/pages/admin/inventory.html',
  multi_buy: '/pages/admin/ebay-listings.html',
  listing_health: '/pages/admin/ebay-listings.html',
  ads: '/pages/admin/ebay-listings.html',
  soft_profit: '/pages/admin/ebay-listings.html',
  revive: '/pages/admin/brain.html#revive',
  health: '/pages/admin/brain.html#usage',
  experiment: '/pages/admin/brain.html#experiments',
  velocity: '/pages/admin/ebay-listings.html',
  support: '/pages/admin/brain.html#support',
  restock: '/pages/admin/parcelImports.html#parcelPlanner',
  listing_draft: '/pages/admin/ebay-listings.html',
  bundle_draft: '/pages/admin/ebay-listings.html',
  price_draft: '/pages/admin/ebay-listings.html',
  image_draft: '/pages/admin/image-approvals.html',
  site_profit: '/pages/admin/brain.html#site',
  site_coupon: '/pages/admin/brain.html#site',
  site_review: '/pages/admin/brain.html#site',
  site_cta: '/pages/admin/brain.html#site',
  qty_raise: '/pages/admin/qty-raise.html',
  season_parcel: '/pages/admin/seasons.html',
  season_tilt: '/pages/admin/seasons.html',
  season_stop: '/pages/admin/seasons.html',
};

const LISTING_THEME = 'listing_draft';
const LISTING_ACT_TYPE = 'ebay_listing_text';
const BUNDLE_THEME = 'bundle_draft';
const BUNDLE_DISCOUNT_ACT_TYPE = 'ebay_bundle_discount';
const BUNDLE_CREATE_ACT_TYPE = 'ebay_bundle_create';
const PRICE_THEME = 'price_draft';
const PRICE_ACT_TYPE = 'ebay_price_act';
const PRICE_LEVER_LABELS = { ebay_price: 'eBay price', ebay_ads: 'eBay ad rate', best_offer: 'Best Offer' };

/** Cents as dollars ('?' when missing). */
function priceCentsText(v) {
  if (v === null || v === undefined || v === '') return '?';
  const x = Number(v);
  return Number.isFinite(x) ? '$' + (x / 100).toFixed(2) : '?';
}

/** One side of a price act for its lever: snake_case (bell payload, act log text) or camelCase (confirm/undo result). */
function priceSideText(lever, side) {
  const s = side && typeof side === 'object' ? side : {};
  if (lever === 'ebay_ads') {
    const pct = Number(s.ad_pct ?? s.adPct ?? 0);
    return Number.isFinite(pct) && pct > 0 ? 'ad ' + pct + '%' : 'no ad';
  }
  if (lever === 'best_offer') {
    const b = s.best_offer ?? s.bestOffer;
    if (!b || typeof b !== 'object' || b.enabled !== true) return 'Best Offer off';
    const acc = b.auto_accept_cents ?? b.autoAcceptCents;
    const dec = b.auto_decline_cents ?? b.autoDeclineCents;
    return 'Best Offer on'
      + (acc !== null && acc !== undefined ? ' \u00b7 accept ' + priceCentsText(acc) : '')
      + (dec !== null && dec !== undefined ? ' \u00b7 decline ' + priceCentsText(dec) : '');
  }
  return priceCentsText(s.price_cents ?? s.priceCents);
}

/** Floor line from the draft's floor { profit, break_even, flags } (dollars). */
function priceFloorText(floor) {
  const f = floor && typeof floor === 'object' ? floor : null;
  if (!f) return 'Floor: not computed yet. Press Review change.';
  const profit = Number(f.profit);
  let t = 'Floor: ' + (Number.isFinite(profit) ? '$' + profit.toFixed(2) : '?') + ' profit per sale';
  const be = Number(f.break_even);
  if (f.break_even !== null && f.break_even !== undefined && Number.isFinite(be)) t += ' (break-even $' + be.toFixed(2) + ')';
  if (Array.isArray(f.flags) && f.flags.length) t += ' \u00b7 ' + f.flags.join(', ');
  return t + '.';
}

/** Bell payload kind for a bundle_draft row: 'discount' (buy2_discount), 'create' (new_pack), or 'unknown'. */
function bundleKind(row) {
  const p = row?.payload && typeof row.payload === 'object' ? row.payload : {};
  if (p.kind === 'buy2_discount') return 'discount';
  if (p.kind === 'new_pack') return 'create';
  return 'unknown';
}

/** Dollar amount for the bundle math line ('?' when missing). */
function bellMoney(v) {
  if (v === null || v === undefined || v === '') return '?';
  const x = Number(v);
  return Number.isFinite(x) ? '$' + x.toFixed(2) : '?';
}

/** Long descriptions are clipped for the bell only; the full text is what gets sent. */
function clipBellText(s, max = 600) {
  const t = String(s ?? '');
  return t.length > max ? t.slice(0, max) + '\u2026' : t;
}

/** Bell payload kind for a listing_draft row: 'text' or 'image_gap' (unknown counts as proposal only). */
function listingKind(row) {
  const p = row?.payload && typeof row.payload === 'object' ? row.payload : {};
  if (p.kind === 'text' && p.propose_only !== true && p.apply !== false) return 'text';
  return 'image_gap';
}

/** Today's date (YYYY-MM-DD) in America/New_York, matching created_for_date. */
function easternDateKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

/** Page an item's Act button opens: payload.url (same-site only) or a page by theme. */
function bellItemHref(row) {
  const url = row?.payload && typeof row.payload.url === 'string' ? row.payload.url : '';
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  return BELL_THEME_PAGES[row?.theme] || '/pages/admin/index.html';
}

function escapeBellText(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const SAFE_ACT_FN = 'brain-safe-act';

/** Plain words for brain-safe-act refusal codes (falls back to the function's own reason). */
const SAFE_ACT_ERRORS = {
  not_eligible: 'Not eligible for an automatic change.',
  nothing_to_lower: 'Nothing to lower: eBay already matches or is below sellable stock.',
  daily_cap_reached: "Today's limit of automatic changes is used up.",
  cap_lookup_failed: 'Safe acts are not switched on yet (act log unavailable).',
  do_not_list_lookup_failed: 'Could not check the do-not-list, so nothing was changed.',
  ebay_do_not_list: 'This product is on the eBay do-not-list.',
  not_stock_sync: 'Only stock items can be changed from here.',
  not_actionable_item: 'This item cannot be acted on automatically.',
  notification_dismissed: 'This item was dismissed.',
  notification_not_found: 'This item no longer exists.',
  product_not_found: 'Product not found.',
  ebay_not_connected: 'eBay is not connected, so nothing was changed.',
  act_failed: 'The eBay change failed.',
  live_switch_off: 'Live eBay changes are switched off.',
  internal_error: 'Unexpected error. Check Recent acts before trying again.',
  unauthorized: 'Sign in as an admin first.',
  forbidden: 'Admins only.',
  not_listing_draft: 'Only listing drafts can be changed from here.',
  listing_draft_incomplete: 'This draft is missing its product or new text.',
  no_undo: 'A new bundle listing has no automatic undo. Nothing was changed.',
  act_type_disabled: 'Bundle acts are switched off in Brain settings.',
  daily_cap_unconfigured: 'Bundle acts have no daily limit set yet, so nothing was changed.',
  live_percent_changed: 'The live buy-2 percent changed since this draft, so nothing was changed.',
  no_change: 'The live buy-2 percent already matches.',
  bundle_draft_incomplete: 'This bundle draft is missing its details.',
  price_draft_incomplete: 'This price draft is missing its product, lever, or new value.',
};

/** Price acts: brain-safe-act already returns a plain reason for every price refusal; use it first. */
function priceActMessage(res) {
  if (res && typeof res.reason === 'string' && res.reason.trim()) return res.reason.trim();
  return safeActMessage(res);
}

function safeActMessage(res) {
  if (!res && lastSafeActQueued) return 'Could not reach Brain. Saved; it retries when you are back online. Check Recent acts.';
  if (!res) return 'Safe acts are unavailable right now.';
  const plain = SAFE_ACT_ERRORS[res.error] || '';
  const reason = typeof res.reason === 'string' ? res.reason : '';
  if (plain && reason && reason !== plain) return plain + ' (' + reason + ')';
  return plain || reason || 'Safe acts are unavailable right now.';
}

/** POST to brain-safe-act once; returns the JSON body (refusals included) or null if unreachable. */
async function callSafeActOnce(body) {
  try {
    const sb = getSupabaseClient();
    if (!sb?.functions) return null;
    const { data, error } = await sb.functions.invoke(SAFE_ACT_FN, { body });
    if (!error) return data && typeof data === 'object' ? data : null;
    // Non-2xx: supabase-js puts the Response on error.context; read the refusal body if any.
    const ctx = error.context;
    if (ctx && typeof ctx.json === 'function') {
      const parsed = await ctx.json().catch(() => null);
      if (parsed && typeof parsed === 'object') return parsed;
      if (ctx.status === 401) return { ok: false, error: 'unauthorized' };
      if (ctx.status === 403) return { ok: false, error: 'forbidden' };
    }
    console.debug('[adminNav] safe act unavailable:', error.message || error);
    return null;
  } catch (err) {
    console.debug('[adminNav] safe act unavailable:', err);
    return null;
  }
}

// Offline retry (brain/38-crew-bots-and-mobile phase 10). A confirm that got no reply at all from
// brain-safe-act (offline, network drop) is saved by notification id in localStorage 'kk-brain-retry'
// and sent to brain-safe-act again on 'online'. A refusal is a reply, so it is never retried.
// Nothing counts as done without brain-safe-act's own answer. A bundle create (no undo) is never queued.
const RETRY_KEY = 'kk-brain-retry';
const RETRY_MODES = new Set(['confirm', 'listing_confirm', 'price_confirm', 'bundle_confirm_discount']);
let lastSafeActQueued = false;
let retryRunning = false;

function readRetryQueue() {
  try {
    const v = JSON.parse(localStorage.getItem(RETRY_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && x.notification_id && RETRY_MODES.has(x.mode)) : [];
  } catch {
    return [];
  }
}

function writeRetryQueue(q) {
  try {
    if (q.length) localStorage.setItem(RETRY_KEY, JSON.stringify(q.slice(-20)));
    else localStorage.removeItem(RETRY_KEY);
  } catch { /* storage blocked: retry just does not persist */ }
}

function queueSafeActRetry(body) {
  const q = readRetryQueue().filter((x) => String(x.notification_id) !== String(body.notification_id));
  q.push({ ...body, queued_at: new Date().toISOString() });
  writeRetryQueue(q);
}

/** POST to brain-safe-act; on no reply, a confirm is queued for the online retry. */
async function callSafeAct(body, opts = {}) {
  lastSafeActQueued = false;
  const res = await callSafeActOnce(body);
  if (!res && !opts.noQueue && body && body.notification_id && RETRY_MODES.has(body.mode)) {
    queueSafeActRetry(body);
    lastSafeActQueued = true;
  }
  return res;
}

/** Send queued confirms to brain-safe-act again. Returns how many got a reply (done or refused). */
async function retryQueuedSafeActs() {
  if (retryRunning || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  const queued = readRetryQueue();
  if (!queued.length) return 0;
  retryRunning = true;
  const settled = new Set();
  try {
    for (const item of queued) {
      const { queued_at, ...body } = item;
      const res = await callSafeActOnce(body);
      if (res) settled.add(String(item.notification_id));
    }
  } finally {
    // Keep anything still unanswered plus anything queued while this ran.
    writeRetryQueue(readRetryQueue().filter((x) => !settled.has(String(x.notification_id))));
    retryRunning = false;
  }
  return settled.size;
}

function formatQtyLines(lines, onlyActs = false) {
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((l) => !onlyActs || l.kind === 'act')
    .map((l) => {
      const sku = l.sku || l.variant_id || '?';
      const before = l.before_qty ?? '?';
      const after = l.after_qty ?? '?';
      return l.kind === 'act'
        ? sku + ': eBay ' + before + ' \u2192 ' + after
        : sku + ': ' + (l.reason || 'no change');
    });
}

function formatActTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(d) + ' ET';
}

async function wireBell() {
  const buttons = document.querySelectorAll('[data-kk-bell]');
  const panel = document.getElementById('adminBellPanel');
  const list = document.getElementById('adminBellList');
  const empty = document.getElementById('adminBellEmpty');
  const badges = [
    document.getElementById('adminBellBadge'),
    document.getElementById('adminBellBadgeMobile'),
  ].filter(Boolean);
  if (!buttons.length || !panel || !list) { window.kkBrainOpenConfirm = async () => false; return; }

  const hideBell = () => {
    buttons.forEach((b) => b.classList.add('hidden'));
    panel.classList.add('hidden');
  };

  let rows = [];
  // Per-item safe-act state: { phase: 'loading'|'preview'|'done'|'error', preview, msg }
  const actState = new Map();
  let recentActs = [];
  let recentMsg = '';
  let recentOk = false;

  // "Recent acts" lives in its own block after the list, built here so the nav HTML is untouched.
  const recentBox = document.createElement('div');
  recentBox.id = 'adminBellRecentActs';
  recentBox.className = 'hidden border-t border-black/20 px-3 py-2';
  (empty || list).after(recentBox);

  const renderListingAct = (r) => {
    const p = r.payload && typeof r.payload === 'object' ? r.payload : {};
    const st = actState.get(r.id);
    let body = '';
    if (listingKind(r) !== 'text') {
      const gaps = Array.isArray(p.gaps) ? p.gaps : [];
      const notes = Array.isArray(p.notes) ? p.notes : (typeof p.notes === 'string' ? [p.notes] : []);
      const gapLines = gaps.map((g) => (g && typeof g === 'object')
        ? String(g.code || 'gap') + (g.sku ? ' (' + g.sku + ')' : '')
        : String(g));
      body += gapLines.length
        ? '<ul class="mt-1 text-[11px] text-black/80">' + gapLines.map((t) => '<li>' + escapeBellText(t) + '</li>').join('') + '</ul>'
        : '';
      body += notes.length
        ? '<p class="mt-1 text-[11px] text-black/60 break-words">' + notes.map((t) => escapeBellText(t)).join(' ') + '</p>'
        : '';
      body += '<p class="mt-1 text-[10px] text-black/50">Proposal only. No Apply.</p>';
      return { body, btn: '' };
    }
    const field = st?.preview?.field || p.field || p.lever || 'text';
    const before = st?.done?.before_text ?? st?.preview?.before_text ?? p.before_text ?? null;
    const after = st?.done?.after_text ?? st?.preview?.after_text ?? p.after_text ?? '';
    const busy = st?.phase === 'loading';
    body += '<div class="mt-1 text-[11px] border border-black/10 rounded">'
      + '<p class="px-2 pt-1 text-[10px] font-bold uppercase tracking-wide text-black/50">eBay ' + escapeBellText(field) + '</p>'
      + '<p class="px-2 text-red-700 break-words whitespace-pre-wrap"><span class="font-semibold">Current:</span> '
      + (before === null || before === undefined
        ? '<span class="italic text-black/50">' + escapeBellText(st?.preview?.before_note || p.before_note || 'Current eBay text not read yet. Press Review change.') + '</span>'
        : escapeBellText(clipBellText(before)))
      + '</p>'
      + '<p class="px-2 pb-1 text-green-700 break-words whitespace-pre-wrap"><span class="font-semibold">New:</span> ' + escapeBellText(clipBellText(after)) + '</p>'
      + '</div>';
    if (st?.phase === 'preview' && st.preview?.cap) {
      body += '<p class="text-[10px] text-black/50">One field only. ' + escapeBellText(st.preview.cap.remaining) + ' of ' + escapeBellText(st.preview.cap.limit) + ' changes left today.</p>';
    }
    if (st?.msg) {
      const color = st.phase === 'done' || st.phase === 'undone' ? 'text-green-700' : st.phase === 'error' ? 'text-red-700' : 'text-black/60';
      body += '<p class="mt-1 text-[11px] ' + color + ' break-words">' + escapeBellText(st.msg) + '</p>';
    }
    let btn = '';
    if (st?.phase === 'preview' && st.preview?.notification_id) {
      btn = '<button type="button" data-bell-confirm class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation bg-red-600 text-white rounded hover:bg-red-700">Confirm change</button>';
    } else if (st?.phase === 'done' && st.done?.act_log_id) {
      btn = '<button type="button" data-bell-listing-undo class="text-xs px-3 py-2 min-h-[44px] touch-manipulation border border-black/30 rounded hover:border-black">Undo</button>';
    } else if (st?.phase !== 'done' && st?.phase !== 'undone') {
      btn = '<button type="button" data-bell-preview class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation border border-black rounded hover:bg-black hover:text-white"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Checking\u2026' : 'Review change') + '</button>';
    }
    return { body, btn };
  };

  const renderBundleAct = (r) => {
    const p = r.payload && typeof r.payload === 'object' ? r.payload : {};
    const st = actState.get(r.id);
    const kind = bundleKind(r);
    const m = p.math && typeof p.math === 'object' ? p.math : {};
    const busy = st?.phase === 'loading';
    let body = '<div class="mt-1 text-[11px] border border-black/10 rounded px-2 py-1">';
    if (kind === 'discount') {
      body += '<p><span class="font-semibold">' + escapeBellText((p.group_key || 'Group') + ' buy-2:') + '</span> '
        + escapeBellText((p.previous_percent ?? '?') + '% \u2192 ' + (p.proposed_percent ?? '?') + '%') + '</p>';
      if (Array.isArray(p.member_skus) && p.member_skus.length) {
        body += '<p class="text-black/60 break-words">Members: ' + escapeBellText(p.member_skus.join(', ')) + '</p>';
      }
    } else if (kind === 'create') {
      body += '<p><span class="font-semibold">New 2-pack:</span> ' + escapeBellText((p.sku || r.sku || '?') + 'B at ' + bellMoney(p.pack_price))
        + (p.channel_qty !== null && p.channel_qty !== undefined ? escapeBellText(' \u00b7 qty ' + p.channel_qty) : '') + '</p>';
    }
    body += '<p>' + escapeBellText('Bundle profit ' + bellMoney(m.bundleProfit) + ' vs two singles ' + bellMoney(m.singlesProfit) + ' (edge ' + bellMoney(m.edge) + ')') + '</p>';
    if (kind === 'create') {
      body += '<p class="font-semibold text-red-700">No automatic undo. Brain never ends this listing.</p>';
    } else if (kind === 'discount') {
      body += '<p class="text-[10px] text-black/50">' + escapeBellText('Undo puts ' + (p.previous_percent ?? '?') + '% back.') + '</p>';
    } else {
      body += '<p class="text-[10px] text-black/50">Proposal only. No Confirm.</p>';
    }
    if (p.is_test === true) body += '<p class="text-[10px] text-black/50">Test row.</p>';
    body += '</div>';
    if (st?.msg) {
      const color = st.phase === 'done' || st.phase === 'undone' ? 'text-green-700' : st.phase === 'error' ? 'text-red-700' : 'text-black/60';
      body += '<p class="mt-1 text-[11px] ' + color + ' break-words">' + escapeBellText(st.msg) + '</p>';
    }
    let btn = '';
    if (kind === 'unknown') return { body, btn };
    if (st?.phase === 'done') {
      // Undo only for a discount whose previous percent was stored (phase 6). A create never gets Undo or End.
      if (kind === 'discount' && st.done?.act_log_id && st.done?.previous_percent !== null && st.done?.previous_percent !== undefined) {
        btn = '<button type="button" data-bell-bundle-undo class="text-xs px-3 py-2 min-h-[44px] touch-manipulation border border-black/30 rounded hover:border-black">Undo</button>';
      }
    } else if (st?.phase !== 'undone') {
      const label = busy ? 'Working\u2026' : kind === 'create' ? 'Confirm create (no undo)' : 'Confirm change';
      btn = '<button type="button" data-bell-confirm class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation bg-red-600 text-white rounded hover:bg-red-700"' + (busy ? ' disabled' : '') + '>' + escapeBellText(label) + '</button>';
    }
    return { body, btn };
  };

  const renderPriceAct = (r) => {
    const p = r.payload && typeof r.payload === 'object' ? r.payload : {};
    const st = actState.get(r.id);
    const lever = typeof p.lever === 'string' ? p.lever : '';
    const known = Object.prototype.hasOwnProperty.call(PRICE_LEVER_LABELS, lever);
    const busy = st?.phase === 'loading';
    const prop = st?.preview?.proposal && typeof st.preview.proposal === 'object' ? st.preview.proposal : p;
    const before = st?.done?.before ?? prop.before;
    const after = st?.done?.after ?? prop.after;
    let body = '<div class="mt-1 text-[11px] border border-black/10 rounded px-2 py-1">'
      + '<p class="text-[10px] font-bold uppercase tracking-wide text-black/50">' + escapeBellText(known ? PRICE_LEVER_LABELS[lever] : 'Price draft') + '</p>'
      + '<p class="text-red-700"><span class="font-semibold">Before:</span> ' + escapeBellText(priceSideText(lever, before)) + '</p>'
      + '<p class="text-green-700"><span class="font-semibold">After:</span> ' + escapeBellText(priceSideText(lever, after)) + '</p>'
      + '<p class="text-black/70">' + escapeBellText(priceFloorText(prop.floor)) + '</p>';
    body += known
      ? '<p class="text-[10px] text-black/50">One lever, confirm each change. Undo puts the before value back.</p>'
      : '<p class="text-[10px] text-black/50">Proposal only. No Confirm.</p>';
    if (p.is_test === true) body += '<p class="text-[10px] text-black/50">Test row.</p>';
    body += '</div>';
    if (st?.phase === 'preview' && st.preview?.cap) {
      body += '<p class="text-[10px] text-black/50">' + escapeBellText(st.preview.cap.remaining) + ' of ' + escapeBellText(st.preview.cap.limit) + ' price acts left today.</p>';
    }
    if (st?.msg) {
      const color = st.phase === 'done' || st.phase === 'undone' ? 'text-green-700' : st.phase === 'error' ? 'text-red-700' : 'text-black/60';
      body += '<p class="mt-1 text-[11px] ' + color + ' break-words">' + escapeBellText(st.msg) + '</p>';
    }
    let btn = '';
    if (!known) return { body, btn };
    if (st?.phase === 'preview' && st.preview?.notification_id) {
      btn = '<button type="button" data-bell-confirm class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation bg-red-600 text-white rounded hover:bg-red-700">Confirm change</button>';
    } else if (st?.phase === 'done' && st.done?.act_log_id) {
      btn = '<button type="button" data-bell-price-undo class="text-xs px-3 py-2 min-h-[44px] touch-manipulation border border-black/30 rounded hover:border-black">Undo</button>';
    } else if (st?.phase !== 'done' && st?.phase !== 'undone') {
      btn = '<button type="button" data-bell-preview class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation border border-black rounded hover:bg-black hover:text-white"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Checking\u2026' : 'Review change') + '</button>';
    }
    return { body, btn };
  };

  const renderSafeAct = (r) => {
    if (r.theme === LISTING_THEME) return renderListingAct(r);
    if (r.theme === PRICE_THEME) return renderPriceAct(r);
    if (r.theme === BUNDLE_THEME) return renderBundleAct(r);
    if (r.theme !== 'stock_sync') return null;
    const st = actState.get(r.id);
    const busy = st?.phase === 'loading';
    let body = '';
    if (st?.phase === 'preview' && st.preview) {
      const p = st.preview;
      const shown = formatQtyLines(p.lines, p.can_confirm);
      body += shown.length
        ? '<ul class="mt-1 text-[11px] text-black/80">' + shown.map((t) => '<li>' + escapeBellText(t) + '</li>').join('') + '</ul>'
        : '';
      if (!p.can_confirm) {
        body += '<p class="mt-1 text-[11px] text-red-700 break-words">' + escapeBellText(safeActMessage(p.refusal || p)) + '</p>';
      } else if (p.cap) {
        body += '<p class="text-[10px] text-black/50">Lower-only. ' + escapeBellText(p.cap.remaining) + ' of ' + escapeBellText(p.cap.limit) + ' changes left today.</p>';
      }
    }
    if (st?.msg) {
      const color = st.phase === 'done' ? 'text-green-700' : st.phase === 'error' ? 'text-red-700' : 'text-black/60';
      body += '<p class="mt-1 text-[11px] ' + color + ' break-words">' + escapeBellText(st.msg) + '</p>';
    }
    let btn = '';
    if (st?.phase === 'preview' && st.preview?.can_confirm) {
      btn = '<button type="button" data-bell-confirm class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation bg-red-600 text-white rounded hover:bg-red-700">Confirm change</button>';
    } else if (st?.phase !== 'done') {
      btn = '<button type="button" data-bell-preview class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation border border-black rounded hover:bg-black hover:text-white"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Checking\u2026' : 'Confirm') + '</button>';
    }
    return { body, btn };
  };

  /** Listing text rows: "ebay_title: before → after", each text clipped to ~60 chars (escaped by caller). */
  const clipActText = (s, max = 60) => {
    const t = String(s ?? '');
    return t.length > max ? t.slice(0, max - 1) + '\u2026' : t;
  };
  const listingActLabel = (a) => {
    const lever = a.lever || 'text';
    const before = a.before_text == null || a.before_text === '' ? '(none)' : clipActText(a.before_text);
    const after = a.after_text == null || a.after_text === '' ? '(none)' : clipActText(a.after_text);
    return lever + ': ' + before + ' \u2192 ' + after;
  };
  const parseBundleActJson = (t) => {
    if (t && typeof t === 'object') return t;
    try { const o = JSON.parse(String(t ?? '')); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
  };
  const bundleGroupName = (key) => {
    const k = String(key ?? '').trim();
    return k ? k.charAt(0).toUpperCase() + k.slice(1) : '';
  };
  const bundlePct = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '?' : String(Number(v)));
  const bundleRowGroup = (a) => bundleGroupName(parseBundleActJson(a?.after_text).group_key || parseBundleActJson(a?.before_text).group_key);
  /** Bundle rows: discount shows the buy-2 percent change ("Charms buy-2: 10% \u2192 15%"); a create says it has no undo. */
  const bundleActLabel = (a) => (a.act_type === BUNDLE_CREATE_ACT_TYPE
    ? 'new 2-pack listing \u00b7 no undo'
    : (bundleRowGroup(a) ? bundleRowGroup(a) + ' ' : '') + 'buy-2: ' + bundlePct(a.before_qty ?? parseBundleActJson(a.before_text).percent) + '% \u2192 ' + bundlePct(a.after_qty ?? parseBundleActJson(a.after_text).percent) + '%');

  /** Price rows: "ebay_price: $12.00 \u2192 $13.50" from the act log's before/after JSON text. */
  const priceActLabel = (a) => {
    const lever = a.lever || 'ebay_price';
    return lever + ': ' + priceSideText(lever, parseBundleActJson(a.before_text)) + ' \u2192 ' + priceSideText(lever, parseBundleActJson(a.after_text));
  };

  const renderRecent = () => {
    if (!recentOk) { recentBox.classList.add('hidden'); return; }
    recentBox.classList.remove('hidden');
    const items = recentActs.map((a) => {
      const canUndo = a.status === 'applied' && a.act_type !== 'undo' && !a.undo_of
        && a.act_type !== BUNDLE_CREATE_ACT_TYPE
        && !(a.act_type === BUNDLE_DISCOUNT_ACT_TYPE && (a.before_qty === null || a.before_qty === undefined));
      const qty = a.act_type === LISTING_ACT_TYPE
        ? listingActLabel(a)
        : a.act_type === PRICE_ACT_TYPE
        ? priceActLabel(a)
        : a.act_type === BUNDLE_DISCOUNT_ACT_TYPE || a.act_type === BUNDLE_CREATE_ACT_TYPE
        ? bundleActLabel(a)
        : (a.before_qty ?? '?') + ' \u2192 ' + (a.after_qty ?? '?');
      return '<li class="py-1 flex items-start gap-2" data-act-id="' + escapeBellText(a.id) + '">'
        + '<div class="min-w-0 flex-1 text-[11px]">'
        + '<span class="font-semibold">' + escapeBellText(a.sku || '?') + '</span> '
        + '<span class="text-black/70">' + escapeBellText(qty) + '</span> '
        + '<span class="text-black/50">' + escapeBellText(a.undo_of ? 'undo' : a.status) + ' \u00b7 ' + escapeBellText(formatActTime(a.created_at)) + '</span>'
        + '</div>'
        + (canUndo ? '<button type="button" data-act-undo class="text-xs px-3 py-2 min-h-[44px] touch-manipulation border border-black/30 rounded hover:border-black">Undo</button>' : '')
        + '</li>';
    }).join('');
    recentBox.innerHTML = '<p class="text-[11px] font-bold uppercase tracking-wide text-black/60">Recent acts</p>'
      + (items ? '<ul class="divide-y divide-black/5">' + items + '</ul>' : '<p class="text-[11px] text-black/50">No acts yet.</p>')
      + (recentMsg ? '<p class="mt-1 text-[11px] text-black/70 break-words">' + escapeBellText(recentMsg) + '</p>' : '');
  };

  const loadRecentActs = async () => {
    try {
      const sb = getSupabaseClient();
      if (!sb) { recentOk = false; renderRecent(); return; }
      const { data, error } = await sb
        .from('brain_act_log')
        .select('id, notification_id, act_type, sku, before_qty, after_qty, status, undo_of, created_at, lever, before_text, after_text')
        .in('status', ['applied', 'undone', 'failed'])
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) {
        // Table not applied yet or RLS denies: hide the section quietly.
        console.debug('[adminNav] recent acts unavailable:', error.message);
        recentOk = false;
      } else {
        recentOk = true;
        recentActs = Array.isArray(data) ? data : [];
      }
    } catch (err) {
      console.debug('[adminNav] recent acts unavailable:', err);
      recentOk = false;
    }
    renderRecent();
  };

  const render = () => {
    const n = rows.length;
    badges.forEach((b) => {
      b.textContent = n > 9 ? '9+' : String(n);
      b.classList.toggle('hidden', n === 0);
    });
    if (empty) empty.classList.toggle('hidden', n !== 0);
    list.innerHTML = rows.map((r) => {
      const sa = renderSafeAct(r);
      const dot = r.severity === 'action' ? 'bg-red-600' : r.severity === 'warn' ? 'bg-amber-500' : 'bg-black/30';
      return '<li class="px-3 py-2" data-bell-id="' + escapeBellText(r.id) + '">'
        + '<div class="flex items-start gap-2">'
        + '<span class="mt-1 w-2 h-2 shrink-0 rounded-full ' + dot + '"></span>'
        + '<div class="min-w-0 flex-1">'
        + '<p class="text-xs font-semibold break-words">' + escapeBellText(r.title) + '</p>'
        + (r.sku ? '<p class="text-[11px] text-black/50">SKU ' + escapeBellText(r.sku) + '</p>' : '')
        + (r.detail ? '<p class="text-[11px] text-black/70 break-words">' + escapeBellText(r.detail) + '</p>' : '')
        + (r.propose ? '<p class="text-[11px] text-black/60 italic break-words">' + escapeBellText(r.propose) + '</p>' : '')
        + (sa ? sa.body : '')
        + '<div class="mt-1 flex flex-wrap gap-2">'
        + (sa ? sa.btn : '')
        + (r.theme === LISTING_THEME ? '' : '<button type="button" data-bell-act class="text-xs font-bold px-3 py-2 min-h-[44px] touch-manipulation bg-black text-white rounded hover:bg-black/80">Act</button>')
        + '<button type="button" data-bell-dismiss class="text-xs px-3 py-2 min-h-[44px] touch-manipulation border border-black/20 rounded hover:border-black/50">Dismiss</button>'
        + '</div>'
        + '</div>'
        + '</div>'
        + '</li>';
    }).join('');
  };


  const setOpen = (open) => {
    panel.classList.toggle('hidden', !open);
    buttons.forEach((b) => b.setAttribute('aria-expanded', open ? 'true' : 'false'));
    if (open) loadRecentActs();
  };

  const mark = async (id, field) => {
    const sb = getSupabaseClient();
    if (!sb) return false;
    const { error } = await sb
      .from('brain_notifications')
      .update({ [field]: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      console.warn('[adminNav] bell update failed:', error.message);
      return false;
    }
    return true;
  };

  const runPreview = async (row) => {
    actState.set(row.id, { phase: 'loading' });
    render();
    const res = await callSafeAct({ mode: 'preview', notification_id: row.id });
    if (res && res.ok && res.mode === 'preview') {
      actState.set(row.id, { phase: 'preview', preview: res });
    } else {
      actState.set(row.id, { phase: 'error', msg: safeActMessage(res) });
    }
    render();
  };

  const runConfirm = async (row) => {
    const prev = actState.get(row.id);
    actState.set(row.id, { phase: 'loading', preview: prev?.preview, msg: 'Changing eBay\u2026' });
    render();
    const res = await callSafeAct({ mode: 'confirm', notification_id: row.id });
    if (res && res.ok && res.mode === 'confirm') {
      const done = formatQtyLines((res.results || []).map((x) => ({ ...x, kind: x.status === 'applied' ? 'act' : 'skip' })), true);
      actState.set(row.id, { phase: 'done', msg: 'Done. ' + (done.join('; ') || (res.applied + ' change(s) applied.')) });
    } else {
      actState.set(row.id, { phase: 'error', msg: safeActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  const runListingPreview = async (row) => {
    const p = row.payload && typeof row.payload === 'object' ? row.payload : {};
    if (listingKind(row) !== 'text') return;
    if (!p.product_id || !p.lever || typeof p.after_text !== 'string' || !p.after_text) {
      actState.set(row.id, { phase: 'error', msg: safeActMessage({ error: 'listing_draft_incomplete' }) });
      render();
      return;
    }
    actState.set(row.id, { phase: 'loading' });
    render();
    const body = { mode: 'listing_preview', product_id: p.product_id, lever: p.lever, after_text: p.after_text };
    if (p.is_test === true) body.is_test = true;
    const res = await callSafeAct(body);
    if (res && res.ok && res.mode === 'listing_preview' && res.kind === 'text' && res.notification_id) {
      actState.set(row.id, { phase: 'preview', preview: res });
    } else {
      actState.set(row.id, { phase: 'error', msg: safeActMessage(res) });
    }
    render();
  };

  const runListingConfirm = async (row) => {
    const prev = actState.get(row.id);
    const notificationId = prev?.preview?.notification_id || row.id;
    actState.set(row.id, { phase: 'loading', preview: prev?.preview, msg: 'Changing the eBay text\u2026' });
    render();
    const res = await callSafeAct({ mode: 'listing_confirm', notification_id: notificationId });
    if (res && res.ok && res.mode === 'listing_confirm') {
      actState.set(row.id, {
        phase: 'done',
        preview: prev?.preview,
        done: res,
        msg: 'Done. eBay ' + (res.field || 'text') + ' changed on ' + (res.sku || row.sku || '?') + '.',
      });
    } else {
      actState.set(row.id, { phase: 'error', preview: prev?.preview, msg: safeActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  const runListingUndo = async (row) => {
    const prev = actState.get(row.id);
    const actLogId = prev?.done?.act_log_id;
    if (!actLogId) return;
    actState.set(row.id, { ...prev, phase: 'loading', msg: 'Putting the old text back\u2026' });
    render();
    const res = await callSafeAct({ mode: 'listing_undo', act_log_id: actLogId });
    if (res && res.ok && res.mode === 'listing_undo') {
      actState.set(row.id, { ...prev, phase: 'undone', msg: 'Undone. Old eBay ' + (res.field || 'text') + ' is back.' });
    } else {
      actState.set(row.id, { ...prev, phase: 'done', msg: 'Undo refused: ' + safeActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  const runPricePreview = async (row) => {
    const p = row.payload && typeof row.payload === 'object' ? row.payload : {};
    const t = p.target && typeof p.target === 'object' ? p.target : {};
    const lever = p.lever;
    const body = { mode: 'price_preview', product_id: p.product_id, lever };
    if (lever === 'ebay_price') body.price_cents = t.price_cents;
    else if (lever === 'ebay_ads') body.ad_pct = t.ad_pct;
    else if (lever === 'best_offer') body.best_offer = t.best_offer;
    const value = lever === 'ebay_price' ? body.price_cents : lever === 'ebay_ads' ? body.ad_pct : body.best_offer;
    if (!p.product_id || !Object.prototype.hasOwnProperty.call(PRICE_LEVER_LABELS, lever) || value === null || value === undefined || value === '') {
      actState.set(row.id, { phase: 'error', msg: safeActMessage({ error: 'price_draft_incomplete' }) });
      render();
      return;
    }
    if (p.current_best_offer && typeof p.current_best_offer === 'object') body.current_best_offer = p.current_best_offer;
    if (p.bundle_profit !== null && p.bundle_profit !== undefined && Number.isFinite(Number(p.bundle_profit))) body.bundle_profit = Number(p.bundle_profit);
    if (p.is_test === true) body.is_test = true;
    actState.set(row.id, { phase: 'loading' });
    render();
    const res = await callSafeAct(body);
    if (res && res.ok && res.mode === 'price_preview' && res.notification_id) {
      actState.set(row.id, { phase: 'preview', preview: res });
    } else {
      actState.set(row.id, { phase: 'error', msg: priceActMessage(res) });
    }
    render();
  };

  const runPriceConfirm = async (row) => {
    const prev = actState.get(row.id);
    const notificationId = prev?.preview?.notification_id || row.id;
    const lever = (row.payload || {}).lever;
    actState.set(row.id, { phase: 'loading', preview: prev?.preview, msg: 'Changing the ' + (PRICE_LEVER_LABELS[lever] || 'price') + '\u2026' });
    render();
    const res = await callSafeAct({ mode: 'price_confirm', notification_id: notificationId });
    if (res && res.ok && res.mode === 'price_confirm') {
      actState.set(row.id, {
        phase: 'done',
        preview: prev?.preview,
        done: res,
        msg: 'Done. ' + (PRICE_LEVER_LABELS[lever] || 'Price') + ' on ' + (res.sku || row.sku || '?') + ': '
          + priceSideText(lever, res.before) + ' \u2192 ' + priceSideText(lever, res.after) + '.',
      });
    } else {
      actState.set(row.id, { phase: 'error', preview: prev?.preview, msg: priceActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  const runPriceUndo = async (row) => {
    const prev = actState.get(row.id);
    const actLogId = prev?.done?.act_log_id;
    if (!actLogId) return;
    const lever = (row.payload || {}).lever;
    actState.set(row.id, { ...prev, phase: 'loading', msg: 'Putting the old value back\u2026' });
    render();
    const res = await callSafeAct({ mode: 'price_undo', act_log_id: actLogId });
    if (res && res.ok && res.mode === 'price_undo') {
      actState.set(row.id, { ...prev, phase: 'undone', msg: 'Undone. ' + (PRICE_LEVER_LABELS[lever] || 'Price') + ' is back to ' + priceSideText(lever, res.restored) + '.' });
    } else {
      actState.set(row.id, { ...prev, phase: 'done', msg: 'Undo refused: ' + priceActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  const runBundleConfirm = async (row) => {
    const kind = bundleKind(row);
    if (kind === 'unknown') return;
    const p = row.payload && typeof row.payload === 'object' ? row.payload : {};
    const mode = kind === 'create' ? 'bundle_confirm_create' : 'bundle_confirm_discount';
    actState.set(row.id, { phase: 'loading', msg: kind === 'create' ? 'Creating the 2-pack listing\u2026' : 'Changing the buy-2 percent\u2026' });
    render();
    const res = await callSafeAct({ mode, notification_id: row.id });
    if (res && res.ok && res.mode === mode) {
      const msg = kind === 'create'
        ? 'Done. New 2-pack listing ' + (res.listing_id || '?') + ' is up. No automatic undo.'
        : 'Done. ' + (bundleGroupName(p.group_key) || 'Buy-2') + ' buy-2: ' + bundlePct(res.previous_percent) + '% \u2192 ' + bundlePct(res.new_percent) + '%.';
      actState.set(row.id, { phase: 'done', done: res, msg });
    } else {
      actState.set(row.id, { phase: 'error', msg: safeActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  const runBundleUndo = async (row) => {
    const prev = actState.get(row.id);
    const actLogId = prev?.done?.act_log_id;
    if (bundleKind(row) !== 'discount' || !actLogId) return;
    actState.set(row.id, { ...prev, phase: 'loading', msg: 'Putting the old buy-2 percent back\u2026' });
    render();
    const res = await callSafeAct({ mode: 'bundle_undo_discount', act_log_id: actLogId });
    if (res && res.ok) {
      actState.set(row.id, { ...prev, phase: 'undone', msg: 'Undone. ' + (bundleGroupName((row.payload || {}).group_key) || 'Buy-2') + ' buy-2: ' + bundlePct(res.live_percent_before_undo) + '% \u2192 ' + bundlePct(res.restored_percent) + '%.' });
    } else {
      actState.set(row.id, { ...prev, phase: 'done', msg: 'Undo refused: ' + safeActMessage(res) });
    }
    render();
    loadRecentActs();
  };

  buttons.forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(panel.classList.contains('hidden'));
  }));
  document.getElementById('adminBellClose')?.addEventListener('click', () => setOpen(false));
  document.addEventListener('click', (e) => {
    if (!panel.classList.contains('hidden') && !panel.contains(e.target)) setOpen(false);
  });

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bell-act], [data-bell-dismiss], [data-bell-preview], [data-bell-confirm], [data-bell-listing-undo], [data-bell-bundle-undo], [data-bell-price-undo]');
    if (!btn) return;
    e.stopPropagation();
    const li = btn.closest('[data-bell-id]');
    const row = rows.find((r) => String(r.id) === li?.dataset.bellId);
    if (!row) return;
    if (row.theme === LISTING_THEME && (btn.hasAttribute('data-bell-preview') || btn.hasAttribute('data-bell-confirm') || btn.hasAttribute('data-bell-listing-undo'))) {
      if (listingKind(row) !== 'text') return; // image-gap rows are proposals only
      btn.disabled = true;
      if (btn.hasAttribute('data-bell-listing-undo')) await runListingUndo(row);
      else if (btn.hasAttribute('data-bell-confirm')) await runListingConfirm(row);
      else await runListingPreview(row);
      return;
    }
    if (row.theme === PRICE_THEME && (btn.hasAttribute('data-bell-preview') || btn.hasAttribute('data-bell-confirm') || btn.hasAttribute('data-bell-price-undo'))) {
      if (!Object.prototype.hasOwnProperty.call(PRICE_LEVER_LABELS, (row.payload || {}).lever)) return; // unknown lever: proposal only
      btn.disabled = true;
      if (btn.hasAttribute('data-bell-price-undo')) await runPriceUndo(row);
      else if (btn.hasAttribute('data-bell-confirm')) await runPriceConfirm(row);
      else await runPricePreview(row);
      return;
    }
    if (row.theme === BUNDLE_THEME && (btn.hasAttribute('data-bell-confirm') || btn.hasAttribute('data-bell-bundle-undo'))) {
      if (bundleKind(row) === 'unknown') return;
      if (btn.hasAttribute('data-bell-confirm') && bundleKind(row) === 'create'
        && !window.confirm('Create a new eBay 2-pack listing? There is no automatic undo.')) return;
      btn.disabled = true;
      if (btn.hasAttribute('data-bell-bundle-undo')) await runBundleUndo(row);
      else await runBundleConfirm(row);
      return;
    }
    if (btn.hasAttribute('data-bell-preview') || btn.hasAttribute('data-bell-confirm')) {
      if (row.theme !== 'stock_sync') return;
      btn.disabled = true;
      if (btn.hasAttribute('data-bell-confirm')) await runConfirm(row);
      else await runPreview(row);
      return;
    }
    const isAct = btn.hasAttribute('data-bell-act');
    btn.disabled = true;
    const ok = await mark(row.id, isAct ? 'acted_at' : 'dismissed_at');
    if (!ok) { btn.disabled = false; return; }
    rows = rows.filter((r) => r.id !== row.id);
    actState.delete(row.id);
    render();
    if (isAct) window.location.href = bellItemHref(row);
  });

  // Offline retry: send saved confirms again when the phone comes back online.
  const flushRetries = async () => {
    const n = await retryQueuedSafeActs();
    if (!n) return;
    recentMsg = n + ' saved change' + (n === 1 ? '' : 's') + ' sent to Brain again. See Recent acts.';
    await loadRecentActs();
  };
  window.addEventListener('online', () => { flushRetries(); });

  recentBox.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act-undo]');
    if (!btn) return;
    e.stopPropagation();
    const id = btn.closest('[data-act-id]')?.dataset.actId;
    if (!id) return;
    btn.disabled = true;
    btn.textContent = 'Undoing\u2026';
    const act = recentActs.find((a) => String(a.id) === String(id));
    if (act && act.act_type === BUNDLE_CREATE_ACT_TYPE) {
      recentMsg = 'A new bundle listing has no automatic undo.';
      await loadRecentActs();
      return;
    }
    if (act && act.act_type === BUNDLE_DISCOUNT_ACT_TYPE) {
      const res = await callSafeAct({ mode: 'bundle_undo_discount', act_log_id: id });
      recentMsg = res && res.ok
        ? 'Undone: ' + (bundleRowGroup(act) || act.sku || '') + ' buy-2: ' + bundlePct(res.live_percent_before_undo) + '% \u2192 ' + bundlePct(res.restored_percent) + '%.'
        : 'Undo refused: ' + safeActMessage(res);
      await loadRecentActs();
      return;
    }
    if (act && act.act_type === PRICE_ACT_TYPE) {
      const res = await callSafeAct({ mode: 'price_undo', act_log_id: id });
      const lever = act.lever || 'ebay_price';
      recentMsg = res && res.ok && res.mode === 'price_undo'
        ? 'Undone: ' + (res.sku || act.sku || '') + ' ' + lever + ' back to ' + priceSideText(lever, res.restored) + '.'
        : 'Undo refused: ' + priceActMessage(res);
      await loadRecentActs();
      return;
    }
    if (act && act.act_type === LISTING_ACT_TYPE) {
      const res = await callSafeAct({ mode: 'listing_undo', act_log_id: id });
      recentMsg = res && res.ok && res.mode === 'listing_undo'
        ? 'Undone: ' + (res.sku || act.sku || '') + ' old eBay ' + (res.field || 'text') + ' is back.'
        : 'Undo refused: ' + safeActMessage(res);
      await loadRecentActs();
      return;
    }
    const res = await callSafeAct({ mode: 'undo', act_log_id: id });
    recentMsg = res && res.ok && res.mode === 'undo'
      ? 'Undone: ' + (res.sku || '') + ' eBay ' + (res.from_qty ?? '?') + ' \u2192 ' + (res.restored_qty ?? '?') + '.'
      : 'Undo refused: ' + safeActMessage(res);
    await loadRecentActs();
  });

  try {
    const sb = getSupabaseClient();
    if (!sb) { hideBell(); return; }
    const { data, error } = await sb
      .from('brain_notifications')
      .select('id, theme, severity, sku, title, detail, propose, payload, created_for_date')
      .eq('created_for_date', easternDateKey())
      .is('dismissed_at', null)
      .is('acted_at', null)
      .order('created_at', { ascending: true })
      .limit(50);
    if (error) {
      // Table missing, RLS denies, or not signed in: stay quiet.
      console.debug('[adminNav] bell unavailable:', error.message);
      hideBell();
      return;
    }
    rows = Array.isArray(data) ? data : [];
    render();
    flushRetries();
  } catch (err) {
    console.debug('[adminNav] bell unavailable:', err);
    hideBell();
  }

  // Deep link (brain/38 phase 13 fix): /pages/admin/brain.html?action=approve|undo&notification_id=<id>
  // from the Crew "Open" link and the push Approve/Undo actions. Opens the bell and, for approve,
  // runs the same read-only preview the row's Review change / Confirm button runs. Never confirms,
  // never undoes. Params are removed from the URL so a reload does not repeat it.
  const deepLinkNote = document.createElement('p');
  deepLinkNote.id = 'adminBellDeepLinkNote';
  deepLinkNote.className = 'hidden px-3 py-2 text-xs font-semibold text-black/80 bg-amber-50 border-b border-black/10';
  list.before(deepLinkNote);
  const setDeepLinkNote = (text) => {
    deepLinkNote.textContent = text || '';
    deepLinkNote.classList.toggle('hidden', !text);
  };
  const cssId = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, '\\$&'));

  const openFromDeepLink = async (id, action) => {
    const nid = String(id || '');
    setOpen(true);
    if (!nid) { setDeepLinkNote('This link has no item id.'); return; }
    if (action === 'undo') {
      await loadRecentActs();
      const act = recentActs.find((a) => String(a.notification_id || '') === nid || String(a.id) === nid);
      if (!act) {
        setDeepLinkNote('No recent act found for this item, so there is nothing to undo here.');
        return;
      }
      setDeepLinkNote('Tap Undo on the highlighted recent act if you want to undo it. Nothing was undone.');
      const el = recentBox.querySelector('[data-act-id="' + cssId(act.id) + '"]');
      if (el) { el.classList.add('ring-2', 'ring-amber-400', 'rounded'); el.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    const row = rows.find((r) => String(r.id) === nid);
    if (!row) {
      setDeepLinkNote('That item is no longer open in today\u2019s bell (it may be acted, dismissed, or from another day).');
      return;
    }
    const li = list.querySelector('[data-bell-id="' + cssId(row.id) + '"]');
    if (li) { li.classList.add('ring-2', 'ring-amber-400'); li.scrollIntoView({ block: 'nearest' }); }
    const p = row.payload && typeof row.payload === 'object' ? row.payload : {};
    if (row.theme === 'stock_sync') {
      setDeepLinkNote('Preview only. Tap Confirm change if you want to apply it.');
      await runPreview(row);
    } else if (row.theme === LISTING_THEME && listingKind(row) === 'text') {
      setDeepLinkNote('Preview only. Tap Confirm change if you want to apply it.');
      await runListingPreview(row);
    } else if (row.theme === PRICE_THEME && Object.prototype.hasOwnProperty.call(PRICE_LEVER_LABELS, p.lever)) {
      setDeepLinkNote('Preview only. Tap Confirm change if you want to apply it.');
      await runPricePreview(row);
    } else if (row.theme === BUNDLE_THEME && bundleKind(row) !== 'unknown') {
      setDeepLinkNote('Review the bundle below. Tap Confirm yourself if you want to apply it.');
    } else {
      setDeepLinkNote('This item has no confirm step. Use Act or Dismiss on it.');
    }
  };
  window.kkBrainOpenConfirm = openFromDeepLink;

  try {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const nid = params.get('notification_id');
    if (action === 'approve' || action === 'undo') {
      params.delete('action');
      params.delete('notification_id');
      const qs = params.toString();
      history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
      await openFromDeepLink(nid, action);
    }
  } catch (err) {
    console.debug('[adminNav] deep link skipped:', err);
  }
}

/**
 * Highlight the current page in the nav
 */
function highlightCurrentPage() {
  const currentPath = window.location.pathname;
  const navLinks = document.querySelectorAll('#kkAdminNavMount nav a');
  
  navLinks.forEach(link => {
    const href = link.getAttribute('href');
    if (href && currentPath.endsWith(href.replace(/^\//, ''))) {
      link.classList.remove('text-white/60', 'text-white/80');
      link.classList.add('text-white', 'font-bold');
    }
  });
}
