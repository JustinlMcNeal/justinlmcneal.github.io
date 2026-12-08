/**
 * Brain push prefs (brain/11-push-and-chat phase 7).
 * Mounted inside the Usage tab by usage.js. Lists/toggles brain_push_prefs themes through
 * send-push-notification { mode:"prefs" } (admin JWT; the function upserts as service_role because
 * the table has zero authenticated write grants). Optional email_fallback toggle via brain-safe-act
 * settings_update. Never sends a push.
 */

import { getSb, escHtml, isMissingRelation, invokeSafeAct } from "./client.js";

const PUSH_FN = "send-push-notification";

const THEME_LABELS = {
  stock_sync: "Stock sync",
  multi_buy: "Multi-buy",
  listing_health: "Listing health",
  ads: "Ads",
  soft_profit: "Soft profit",
  revive: "Revive",
  velocity: "Velocity",
  support: "Support",
  health: "Health",
  experiment: "Experiments",
};

const PREFS_ERRORS = {
  prefs_unavailable: "Push settings could not be read.",
  prefs_write_failed: "Push setting could not be saved.",
  "unknown theme": "That theme is not recognised.",
  "prefs mode requires a signed-in admin": "Admins only.",
  "unknown mode": "Push settings are not deployed yet.",
};

/** POST to send-push-notification with a prefs body. Returns { ok, data, message }. Never sends a push. */
export async function invokePrefs(body) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: "Push settings are unavailable right now." };
    const { data, error } = await sb.functions.invoke(PUSH_FN, { body: { ...body, mode: "prefs" } });
    if (!error) {
      const ok = Boolean(data && data.success === true && !data.error);
      return { ok, data, message: ok ? "Saved." : (PREFS_ERRORS[data?.error] || "Push settings are unavailable right now.") };
    }
    let res = null;
    const ctx = error.context;
    if (ctx && typeof ctx.json === "function") res = await ctx.json().catch(() => null);
    const status = ctx?.status;
    const msg = PREFS_ERRORS[res?.error] ||
      (status === 401 ? "Sign in as an admin first." : status === 403 ? "Admins only." : "Push settings are unavailable right now.");
    return { ok: false, data: res, message: msg };
  } catch (err) {
    console.debug("[brain] push prefs unavailable:", err);
    return { ok: false, data: null, message: "Push settings are unavailable right now." };
  }
}

const DEVICE_ERRORS = {
  unauthorized: "Sign in as an admin first.",
  forbidden: "Admins only.",
  "admin device modes require a signed-in admin": "Admins only.",
  "invalid endpoint": "This browser gave an unusable push address. Try again.",
  "invalid subscription keys": "This browser gave unusable push keys. Try again.",
  register_failed: "Could not save this device. Try again.",
  device_status_failed: "Could not read this device's status.",
  "unknown mode": "Device registration is not deployed yet.",
};

/** POST an admin-device body ({ mode:"register_admin_device"|"admin_device_status", subscription }). Never sends a push. */
async function invokeDevice(body) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: "Device registration is unavailable right now." };
    const { data, error } = await sb.functions.invoke(PUSH_FN, { body });
    if (!error) {
      const ok = Boolean(data && data.success === true && !data.error);
      return { ok, data, message: ok ? "OK" : (DEVICE_ERRORS[data?.error] || "Device registration is unavailable right now.") };
    }
    let res = null;
    const ctx = error.context;
    if (ctx && typeof ctx.json === "function") res = await ctx.json().catch(() => null);
    const status = ctx?.status;
    const message = DEVICE_ERRORS[res?.error] ||
      (status === 401 ? "Sign in as an admin first." : status === 403 ? "Admins only." : "Device registration is unavailable right now.");
    return { ok: false, data: res, message };
  } catch (err) {
    console.debug("[brain] device registration unavailable:", err);
    return { ok: false, data: null, message: "Device registration is unavailable right now." };
  }
}

function pushSupported() {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

const IOS_HINT = "On iPhone, push only works inside the home-screen app: Share, Add to Home Screen, then open Brain from that icon and tap Register here.";

/** Refresh the "This device" status line + button label. */
async function refreshDevice(container) {
  const statusEl = container.querySelector("[data-device-status]");
  const hintEl = container.querySelector("[data-device-hint]");
  const btn = container.querySelector("[data-device-register]");
  const set = (t) => { if (statusEl) statusEl.textContent = t; };
  if (!pushSupported()) {
    set("Push is not available in this browser.");
    if (hintEl) { hintEl.textContent = IOS_HINT; hintEl.hidden = false; }
    if (btn) btn.disabled = true;
    return;
  }
  if (hintEl) hintEl.hidden = true;
  if (btn) btn.disabled = false;
  const perm = Notification.permission;
  if (perm === "denied") { set("Notifications are blocked for this site. Allow them in the browser's site settings, then tap Register."); return; }
  let endpoint = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    endpoint = sub?.endpoint || null;
  } catch { /* status only */ }
  if (!endpoint) {
    set(perm === "granted" ? "Allowed, but this browser is not subscribed yet. Tap Register." : "Not registered. Tap Register and choose Allow.");
    return;
  }
  const res = await invokeDevice({ mode: "admin_device_status", subscription: { endpoint } });
  if (!res.ok) { set("Status unavailable: " + res.message); return; }
  const n = Number(res.data?.admin_active_count ?? 0);
  set((res.data?.registered ? "Registered as an admin push device." : "This device is not registered as an admin device yet. Tap Register.") +
    " Active admin devices: " + n + ".");
  if (btn) btn.textContent = res.data?.registered ? "Re-register this device" : "Register this device";
}

/** Permission prompt, subscribe with the site VAPID key (pwa.js), then register server-side. Returns { ok, message }. */
async function registerDevice() {
  if (!pushSupported()) return { ok: false, message: IOS_HINT };
  let perm = Notification.permission;
  if (perm !== "granted") perm = await Notification.requestPermission();
  if (perm !== "granted") {
    return { ok: false, message: perm === "denied"
      ? "Notifications are blocked for this site. Allow them in the browser's site settings, then tap Register again."
      : "Permission was dismissed. Tap Register again and choose Allow." };
  }
  let sub = null;
  try {
    const pwa = await import("/js/shared/pwa.js");
    sub = await pwa.subscribeToPush();
  } catch (err) {
    console.debug("[brain] push subscribe failed:", err);
  }
  const json = sub && typeof sub.toJSON === "function" ? sub.toJSON() : null;
  if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) {
    return { ok: false, message: "This browser could not create a push subscription. Reload the page and try again." };
  }
  const res = await invokeDevice({
    mode: "register_admin_device",
    subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
  });
  return res.ok
    ? { ok: true, message: "Registered. This device is now an admin push device." }
    : { ok: false, message: res.message };
}

function themeRows(prefs, themes) {
  const byTheme = new Map((prefs || []).map((p) => [p.theme, p.enabled === true]));
  const all = Array.from(new Set([...(themes || []), ...byTheme.keys()]));
  if (!all.length) return '<p class="text-xs text-gray-500">No push themes yet.</p>';
  return all.sort().map((t) =>
    '<label class="flex min-h-[44px] items-center gap-3 rounded-lg border border-gray-200 px-3">' +
    '<input type="checkbox" data-push-theme="' + escHtml(t) + '" class="h-5 w-5"' + (byTheme.get(t) === true ? " checked" : "") + ">" +
    '<span class="text-sm">' + escHtml(THEME_LABELS[t] || t) + "</span>" +
    (byTheme.has(t) ? "" : '<span class="text-[10px] text-gray-400">(no row = off)</span>') +
    "</label>").join("");
}

function emailRow(state) {
  if (state === "missing") {
    return '<p class="text-xs text-gray-500">Email fallback switch appears after plan 11 applies its migration.</p>';
  }
  if (state === "error") return '<p class="text-xs text-gray-500">Email fallback setting could not be read.</p>';
  return '<label class="flex min-h-[44px] items-center gap-3">' +
    '<input type="checkbox" data-push-email-fallback class="h-5 w-5"' + (state === true ? " checked" : "") + ">" +
    '<span class="text-sm font-semibold">Pulse email fallback on</span></label>' +
    '<p class="text-xs text-gray-600">Off = Pulse send mode skips email. Leave on until a live admin push proves out.</p>';
}

async function loadEmailFallback(sb) {
  try {
    const { data, error } = await sb.from("brain_settings").select("email_fallback").eq("id", 1).limit(1).maybeSingle();
    if (error) {
      const msg = String(error.message || "").toLowerCase();
      if (isMissingRelation(error) || String(error.code || "") === "42703" || msg.includes("email_fallback")) return "missing";
      return "error";
    }
    return data ? data.email_fallback === true : "error";
  } catch {
    return "error";
  }
}

/**
 * Fill container with push prefs. Safe to call again after the host re-renders.
 * @param {HTMLElement} container
 */
export async function mount(container) {
  if (!container) return;
  container.innerHTML =
    '<section data-push-device class="mb-3 rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-900">This device</h3>' +
    '<p data-device-status class="mt-1 text-xs text-gray-600">Checking this device\u2026</p>' +
    '<p data-device-hint hidden class="mt-1 text-xs text-amber-700"></p>' +
    '<button type="button" data-device-register class="mt-2 min-h-[44px] rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-50">Register this device</button>' +
    '<p data-device-msg class="mt-2 text-xs text-gray-600"></p>' +
    "</section>" +
    '<section class="rounded-xl border border-gray-200 bg-white p-4">' +
    '<h3 class="text-sm font-bold text-gray-900">Push alerts</h3>' +
    '<p class="text-xs text-gray-600">Only action items push to admin devices, one digest per Pulse run. Off = that theme stays on the bell only.</p>' +
    '<div data-push-list class="mt-2 grid gap-2 sm:grid-cols-2"><p class="text-xs text-gray-500">Loading push settings\u2026</p></div>' +
    '<div data-push-email class="mt-3"></div>' +
    '<p data-push-msg class="mt-2 text-xs text-gray-600"></p>' +
    "</section>";

  refreshDevice(container).catch(() => {});
  const list = container.querySelector("[data-push-list]");
  const emailBox = container.querySelector("[data-push-email]");
  const msg = (t) => { const el = container.querySelector("[data-push-msg]"); if (el) el.textContent = t; };

  const sb = (() => { try { return getSb(); } catch { return null; } })();
  const [prefsRes, emailState] = await Promise.all([
    invokePrefs({}),
    sb ? loadEmailFallback(sb) : Promise.resolve("error"),
  ]);

  if (list) {
    list.innerHTML = prefsRes.ok
      ? themeRows(prefsRes.data?.prefs, prefsRes.data?.themes)
      : '<p class="text-xs text-gray-500">' + escHtml(prefsRes.message) + "</p>";
  }
  if (emailBox) emailBox.innerHTML = emailRow(emailState);

  if (container.dataset.pushBound === "1") return;
  container.dataset.pushBound = "1";
  container.addEventListener("click", async (e) => {
    const btn = e.target instanceof Element ? e.target.closest("[data-device-register]") : null;
    if (!btn) return;
    const out = container.querySelector("[data-device-msg]");
    btn.disabled = true;
    if (out) out.textContent = "Registering\u2026";
    const res = await registerDevice();
    btn.disabled = false;
    if (out) out.textContent = res.message;
    await refreshDevice(container);
  });
  container.addEventListener("change", async (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement)) return;
    const theme = el.getAttribute("data-push-theme");
    if (theme) {
      const want = el.checked;
      el.disabled = true;
      const res = await invokePrefs({ theme, enabled: want });
      el.disabled = false;
      if (!res.ok) { el.checked = !want; msg("Not saved: " + res.message); return; }
      msg((THEME_LABELS[theme] || theme) + " push " + (want ? "on" : "off") + ".");
      return;
    }
    if (el.hasAttribute("data-push-email-fallback")) {
      const want = el.checked;
      if (!window.confirm("Turn Pulse email fallback " + (want ? "on" : "off") + "?")) { el.checked = !want; return; }
      el.disabled = true;
      const res = await invokeSafeAct({ mode: "settings_update", email_fallback: want });
      el.disabled = false;
      if (!res.ok) { el.checked = !want; msg("Not saved: " + res.message); return; }
      msg("Email fallback " + (want ? "on" : "off") + ".");
    }
  });
}
