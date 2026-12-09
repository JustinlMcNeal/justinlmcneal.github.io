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
};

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
};

function safeActMessage(res) {
  if (!res) return 'Safe acts are unavailable right now.';
  const plain = SAFE_ACT_ERRORS[res.error] || '';
  const reason = typeof res.reason === 'string' ? res.reason : '';
  if (plain && reason && reason !== plain) return plain + ' (' + reason + ')';
  return plain || reason || 'Safe acts are unavailable right now.';
}

/** POST to brain-safe-act; returns the JSON body (refusals included) or null if unreachable. */
async function callSafeAct(body) {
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
  if (!buttons.length || !panel || !list) return;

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

  const renderSafeAct = (r) => {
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
      btn = '<button type="button" data-bell-confirm class="text-[11px] font-bold px-2 py-0.5 bg-red-600 text-white rounded hover:bg-red-700">Confirm change</button>';
    } else if (st?.phase !== 'done') {
      btn = '<button type="button" data-bell-preview class="text-[11px] font-bold px-2 py-0.5 border border-black rounded hover:bg-black hover:text-white"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Checking\u2026' : 'Confirm') + '</button>';
    }
    return { body, btn };
  };

  const renderRecent = () => {
    if (!recentOk) { recentBox.classList.add('hidden'); return; }
    recentBox.classList.remove('hidden');
    const items = recentActs.map((a) => {
      const canUndo = a.status === 'applied' && a.act_type !== 'undo' && !a.undo_of;
      const qty = (a.before_qty ?? '?') + ' \u2192 ' + (a.after_qty ?? '?');
      return '<li class="py-1 flex items-start gap-2" data-act-id="' + escapeBellText(a.id) + '">'
        + '<div class="min-w-0 flex-1 text-[11px]">'
        + '<span class="font-semibold">' + escapeBellText(a.sku || '?') + '</span> '
        + '<span class="text-black/70">' + escapeBellText(qty) + '</span> '
        + '<span class="text-black/50">' + escapeBellText(a.undo_of ? 'undo' : a.status) + ' \u00b7 ' + escapeBellText(formatActTime(a.created_at)) + '</span>'
        + '</div>'
        + (canUndo ? '<button type="button" data-act-undo class="text-[11px] px-2 py-0.5 border border-black/30 rounded hover:border-black">Undo</button>' : '')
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
        .select('id, act_type, sku, before_qty, after_qty, status, undo_of, created_at')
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
        + '<button type="button" data-bell-act class="text-[11px] font-bold px-2 py-0.5 bg-black text-white rounded hover:bg-black/80">Act</button>'
        + '<button type="button" data-bell-dismiss class="text-[11px] px-2 py-0.5 border border-black/20 rounded hover:border-black/50">Dismiss</button>'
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

  buttons.forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(panel.classList.contains('hidden'));
  }));
  document.getElementById('adminBellClose')?.addEventListener('click', () => setOpen(false));
  document.addEventListener('click', (e) => {
    if (!panel.classList.contains('hidden') && !panel.contains(e.target)) setOpen(false);
  });

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bell-act], [data-bell-dismiss], [data-bell-preview], [data-bell-confirm]');
    if (!btn) return;
    e.stopPropagation();
    const li = btn.closest('[data-bell-id]');
    const row = rows.find((r) => String(r.id) === li?.dataset.bellId);
    if (!row) return;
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

  recentBox.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act-undo]');
    if (!btn) return;
    e.stopPropagation();
    const id = btn.closest('[data-act-id]')?.dataset.actId;
    if (!id) return;
    btn.disabled = true;
    btn.textContent = 'Undoing\u2026';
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
  } catch (err) {
    console.debug('[adminNav] bell unavailable:', err);
    hideBell();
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
