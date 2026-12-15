// /js/shared/siteTraffic.js
// KK Brain plan 44: first-party page views via record_site_page_view (anon RPC).
// Stores path, product code, referrer host, and a random session key only.
// No email, name, phone, IP, or account id. Never blocks render; failures are ignored.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config/env.js";

const SID_KEY = "kk_site_sid";
const BOT_RE = /bot|crawl|spider|slurp|preview/i;
const PRODUCT_PATH_RE = /^\/pages\/product(\.html)?$/i;
const sent = new Set();

function isSkipped(path) {
  if (path.toLowerCase().startsWith("/pages/admin")) return true;
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  return BOT_RE.test(ua);
}

function getSessionKey() {
  try {
    let sid = localStorage.getItem(SID_KEY);
    if (!sid) {
      sid = (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
      localStorage.setItem(SID_KEY, sid);
    }
    return sid.slice(0, 80);
  } catch {
    return null;
  }
}

function getReferrerHost() {
  try {
    if (!document.referrer) return null;
    const host = new URL(document.referrer).hostname;
    if (!host || host === location.hostname) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

/** Record one page view. Safe to call any time; never throws. */
export function recordSiteView({ productCode = null } = {}) {
  try {
    const path = (location.pathname || "/").slice(0, 200);
    if (isSkipped(path)) return;
    const code = productCode ? String(productCode).trim().slice(0, 80) : null;
    const dedupe = path + "|" + (code || "");
    if (sent.has(dedupe)) return;
    const sid = getSessionKey();
    if (!sid) return;
    sent.add(dedupe);
    fetch(SUPABASE_URL + "/rest/v1/rpc/record_site_page_view", {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: "Bearer " + SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        p_session_key: sid,
        p_path: path,
        p_product_code: code,
        p_referrer_host: getReferrerHost(),
      }),
    }).catch(() => {});
  } catch {
    /* ignore: tracking must never affect the page */
  }
}

function autoRecord() {
  // Product pages record from js/product/index.js once product.code is known.
  if (PRODUCT_PATH_RE.test(location.pathname || "")) return;
  const run = () => setTimeout(() => recordSiteView(), 0);
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
}

autoRecord();
