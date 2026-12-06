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

const BELL_THEME_PAGES = {
  stock_sync: '/pages/admin/inventory.html',
  multi_buy: '/pages/admin/ebay-listings.html',
  listing_health: '/pages/admin/ebay-listings.html',
  ads: '/pages/admin/ebay-listings.html',
  soft_profit: '/pages/admin/ebay-listings.html',
  revive: '/pages/admin/ebay-listings.html',
  velocity: '/pages/admin/ebay-listings.html',
  support: '/pages/admin/lineItemsOrders.html',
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

  const render = () => {
    const n = rows.length;
    badges.forEach((b) => {
      b.textContent = n > 9 ? '9+' : String(n);
      b.classList.toggle('hidden', n === 0);
    });
    if (empty) empty.classList.toggle('hidden', n !== 0);
    list.innerHTML = rows.map((r) => `
      <li class="px-3 py-2" data-bell-id="${escapeBellText(r.id)}">
        <div class="flex items-start gap-2">
          <span class="mt-1 w-2 h-2 shrink-0 rounded-full ${r.severity === 'action' ? 'bg-red-600' : r.severity === 'warn' ? 'bg-amber-500' : 'bg-black/30'}"></span>
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold break-words">${escapeBellText(r.title)}</p>
            ${r.sku ? `<p class="text-[11px] text-black/50">SKU ${escapeBellText(r.sku)}</p>` : ''}
            ${r.detail ? `<p class="text-[11px] text-black/70 break-words">${escapeBellText(r.detail)}</p>` : ''}
            ${r.propose ? `<p class="text-[11px] text-black/60 italic break-words">${escapeBellText(r.propose)}</p>` : ''}
            <div class="mt-1 flex gap-2">
              <button type="button" data-bell-act class="text-[11px] font-bold px-2 py-0.5 bg-black text-white rounded hover:bg-black/80">Act</button>
              <button type="button" data-bell-dismiss class="text-[11px] px-2 py-0.5 border border-black/20 rounded hover:border-black/50">Dismiss</button>
            </div>
          </div>
        </div>
      </li>`).join('');
  };

  const setOpen = (open) => {
    panel.classList.toggle('hidden', !open);
    buttons.forEach((b) => b.setAttribute('aria-expanded', open ? 'true' : 'false'));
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

  buttons.forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(panel.classList.contains('hidden'));
  }));
  document.getElementById('adminBellClose')?.addEventListener('click', () => setOpen(false));
  document.addEventListener('click', (e) => {
    if (!panel.classList.contains('hidden') && !panel.contains(e.target)) setOpen(false);
  });

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bell-act], [data-bell-dismiss]');
    if (!btn) return;
    e.stopPropagation();
    const li = btn.closest('[data-bell-id]');
    const row = rows.find((r) => String(r.id) === li?.dataset.bellId);
    if (!row) return;
    const isAct = btn.hasAttribute('data-bell-act');
    btn.disabled = true;
    const ok = await mark(row.id, isAct ? 'acted_at' : 'dismissed_at');
    if (!ok) { btn.disabled = false; return; }
    rows = rows.filter((r) => r.id !== row.id);
    render();
    if (isAct) window.location.href = bellItemHref(row);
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
