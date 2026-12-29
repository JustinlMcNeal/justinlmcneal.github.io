#!/usr/bin/env node
// KK Brain plan 54 price / ads / offer optimizer -- phase 4 self-test (price_auto_apply: guards, one-lever write,
// read-back, experiment, retries, variations, restores, champions, site judge).
// Run: node scripts/brain/54-price-ads-offer-optimizer-p4-selftest.mjs
// Static/structural checks on brain-safe-act/index.ts + pure/mock checks of supabase/functions/_shared/priceOfferOptimize.ts
// (Node 24 type stripping) against an in-memory Supabase mock and a mock eBay route. No network, no eBay, no DB.

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as nodeModule from "node:module";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SHARED = join(ROOT, "supabase", "functions", "_shared");
const MOD_PATH = join(SHARED, "priceOfferOptimize.ts");
const SA_PATH = join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts");
const MOD_SRC = readFileSync(MOD_PATH, "utf8").replace(/\r\n/g, "\n");
const SA = readFileSync(SA_PATH, "utf8").replace(/\r\n/g, "\n");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function eq(a, b, what = "") { if (a !== b) throw new Error((what ? what + ": " : "") + JSON.stringify(a) + " !== " + JSON.stringify(b)); return true; }

// ---------------------------------------------------------------------------
// Syntax (type strip) of every edited / new TS file
// ---------------------------------------------------------------------------
const strip = nodeModule.stripTypeScriptTypes;
for (const f of [MOD_PATH, SA_PATH, join(SHARED, "priceOfferOptimizeCore.ts")]) {
  await check("syntax: " + f.split(/[\\/]/).slice(-2).join("/") + " type-strips and parses", () => {
    if (typeof strip !== "function") throw new Error("node:module stripTypeScriptTypes missing (Node 24 needed)");
    const js = strip(readFileSync(f, "utf8"), { mode: "strip" });
    const dir = mkdtempSync(join(tmpdir(), "kk54p4-"));
    try {
      const out = join(dir, "x.mjs");
      writeFileSync(out, js);
      const r = spawnSync(process.execPath, ["--check", out], { encoding: "utf8" });
      if (r.status !== 0) throw new Error((r.stderr || r.stdout || "").slice(0, 400));
    } finally { rmSync(dir, { recursive: true, force: true }); }
    return true;
  });
}

const M = await import(pathToFileURL(MOD_PATH).href);
const C = await import(pathToFileURL(join(SHARED, "priceOfferOptimizeCore.ts")).href);

// ---------------------------------------------------------------------------
// Static: module hygiene
// ---------------------------------------------------------------------------
const importLines = MOD_SRC.split("\n").filter((l) => /^\s*(import|export)\b.*\bfrom\s+["']/.test(l) || /^\s*\}\s*from\s+["']/.test(l));
await check("module: no node:* / Deno / URL imports; only sibling .ts imports", () => {
  if (/from\s+["']node:/.test(MOD_SRC) || /\bDeno\./.test(MOD_SRC) || /from\s+["']https?:/.test(MOD_SRC)) throw new Error("forbidden import / API");
  const froms = [...MOD_SRC.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
  if (!froms.length || froms.some((p) => !/^\.\/[A-Za-z0-9]+\.ts$/.test(p))) throw new Error("bad import: " + froms.join(", "));
  return importLines.length > 0;
});
await check("module: no direct fetch, no eBay endpoints, no campaign / listing lifecycle calls", () => {
  if (/\bfetch\s*\(/.test(MOD_SRC)) throw new Error("fetch in module");
  for (const bad of ["withdraw", "end_listing", "delete_listing", "publish_offer", "create_campaign", "bulk_create", "update_bid", "relist", "get_listing_ad"]) {
    if (new RegExp("[\"']" + bad).test(MOD_SRC)) throw new Error(bad);
  }
  return true;
});
await check("module: eBay writes only update_offer / set_listing_ad / remove_listing_ad via injected callPriceWrite", () => {
  const actions = [...MOD_SRC.matchAll(/action:\s*"([a-z_]+)"/g)].map((m) => m[1]);
  const allowed = new Set(["update_offer", "set_listing_ad", "remove_listing_ad", "write", "settle", "judge_site", "restore", "rest", "champion", "stay"]); // plan 67: neutral_keep / not_enough_traffic settle action
  const bad = actions.filter((a) => !allowed.has(a));
  if (bad.length) throw new Error(bad.join(","));
  return /deps\.callPriceWrite\(/.test(MOD_SRC);
});
await check("module: site write touches products.price only (never ebay_price_cents); eBay path never writes products.price", () => {
  const i = MOD_SRC.indexOf("export async function writeLever(");
  const body = MOD_SRC.slice(i, MOD_SRC.indexOf("\n}\n", i));
  if (!/channelSeparated\(lever, channelPatch\(lever, target\)\)/.test(body)) throw new Error("channelSeparated check missing");
  const updates = [...MOD_SRC.matchAll(/from\("products"\)\.update\(([^)]*)\)/g)].map((m) => m[1]);
  return updates.length === 1 && updates[0] === "patch" && /if \(lever === "site_price"\) return \{ price:/.test(MOD_SRC);
});
await check("module: protected coin campaigns + promotions built in", () => {
  for (const id of ["4743005716017", "4742943564017", "4813202156017", "1616568917307", "1616568972607"]) {
    if (!MOD_SRC.includes(id) && !readFileSync(join(SHARED, "priceOfferOptimizeCore.ts"), "utf8").includes(id)) throw new Error(id);
  }
  return /PROTECTED_CAMPAIGN_IDS/.test(MOD_SRC) && /PROTECTED_PROMOTION_IDS/.test(MOD_SRC);
});
await check("module: guards present (DNL, backorder, protected, open experiment, text change, churn, gate, floor, lost, idempotent)", () => {
  for (const s of ["checkDoNotList(", "site_only_backorder !== false", "isProtectedListing(", "brain_experiments", "brain_listing_text_trials", "leverInChurn(", "loadForwardGate(", "checkFloor", "isLostValue(", "idempotent: true", "retryDelayMs(", "awayRefusal(", "canRestore(", "championOutcome(", "judge("]) {
    if (!MOD_SRC.includes(s) && !(s === "checkFloor" && /floor/.test(MOD_SRC))) throw new Error(s);
  }
  return true;
});

// ---------------------------------------------------------------------------
// Static: brain-safe-act wiring
// ---------------------------------------------------------------------------
const fnBody = (name) => {
  let i = SA.indexOf("async function " + name + "(");
  if (i < 0) i = SA.indexOf("function " + name + "(");
  if (i < 0) return null;
  return SA.slice(i, SA.indexOf("\n}\n", i) + 2);
};
await check("index: imports runPriceAutoApply + PRICE_AUTO_APPLY_MODE from ../_shared/priceOfferOptimize.ts", () =>
  /import \{[^}]*PRICE_AUTO_APPLY_MODE[^}]*runPriceAutoApply[^}]*\} from "\.\.\/_shared\/priceOfferOptimize\.ts";/.test(SA));
await check("index: Mode type + body parse include price_auto_apply; invalid_mode message lists it", () =>
  /\| "price_auto_apply"/.test(SA) && /body\?\.mode === "price_auto_apply"\s*\?\s*"price_auto_apply"/.test(SA) && /or "price_auto_apply"(,|\.')/.test(SA));
await check("index: admin (JWT) path refuses price_auto_apply with 401", () =>
  /if \(mode === "price_auto_apply"\) \{\s*(\/\/[^\n]*\n\s*)*return refuse\("unauthorized", "price_auto_apply runs only from the cron secret or the service key\.", \{ mode \}, 401\);/.test(SA));
await check("index: auto-caller branch routes price_auto_apply (cron secret / exact service key) before the listing_create_auto refusal", () => {
  const i = SA.indexOf("autoBody?.mode === PRICE_AUTO_APPLY_MODE");
  const j = SA.indexOf('autoBody?.mode !== "listing_create_auto"');
  const k = SA.indexOf("isListingCreateAutoCaller(req");
  const adm = SA.indexOf("requireAdminJson(", k);
  return i > 0 && j > i && k > 0 && k < i && (adm < 0 || adm > i) && /may run only listing_create_auto, listing_auto(, price_auto_apply| or price_auto_apply)[,.]/.test(SA);
});
await check("index: price_auto_apply returns before any admin JWT check (auto branch returns handlePriceAutoApply)", () =>
  /if \(autoBody\?\.mode === PRICE_AUTO_APPLY_MODE\) \{\s*(\/\/[^\n]*\n\s*)*return await handlePriceAutoApply\(createClient\(supabaseUrl, supabaseServiceKey\), autoBody,/.test(SA));
await check("index: isListingCreateAutoCaller unchanged (cron secret or exact service key only)", () => {
  const b = fnBody("isListingCreateAutoCaller");
  return !!b && createHash("sha256").update(b).digest("hex").slice(0, 16) === "905f8653e7e8ac20";
});
await check("index: handlePriceAutoApply injects callPriceWrite, read-only offer GET, protected reader, policyGuard, tripAfterWriteFailures", () => {
  const b = fnBody("handlePriceAutoApply");
  if (!b) throw new Error("handlePriceAutoApply missing");
  for (const s of ["runPriceAutoApply(", "callPriceWrite(ctx", "readLiveOffer", "readProtected", "policyGuard(", "tripAfterWriteFailures("]) if (!b.includes(s)) throw new Error(s);
  if (/ebayInventoryFetch\([^)]*"(POST|PUT|DELETE)"/.test(b) || /method:\s*"(POST|PUT|DELETE)"/.test(b)) throw new Error("non-GET eBay call in wrapper");
  return /"GET"/.test(b);
});
await check("index: manual price path untouched (preview / confirm / undo / price_auto / callPriceWrite / listing_auto hashes)", () => {
  const want = { handlePricePreview: "265dbfd9804bfaba" /* 2026-12-29 Standard Envelope label rule: passes standardEnvelope/envelopePaidUsd to the draft */, handlePriceConfirm: "18192c8456c9c3f2" /* 2026-12-29 Standard Envelope label rule */ /* plan 45 matching-proposal activation; plan 65 conservative floor */, handlePriceUndo: "6bdb91d8e03e5be5", handlePriceAuto: "0203dae0a0ac797c", callPriceWrite: "836f72e298670dfb", handleListingAuto: "e9bd7b38695a7992" };
  for (const [n, h] of Object.entries(want)) {
    const b = fnBody(n);
    if (!b) throw new Error(n + " missing");
    const got = createHash("sha256").update(b).digest("hex").slice(0, 16);
    if (got !== h) throw new Error(n + " changed (" + got + ")");
    if (/runPriceAutoApply|PRICE_AUTO_APPLY_MODE|priceOfferOptimize/.test(b)) throw new Error(n + " references the new module");
  }
  return true;
});
await check("index: header comment documents brain/54 phase 4 price_auto_apply", () => /brain\/54[^\n]*phase 4/i.test(SA.slice(0, 20000)) && /price_auto_apply/.test(SA.slice(0, 20000)));
await check("index: no node:* imports added", () => !/from\s+["']node:/.test(SA));

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
await check("pure: value json round trips + channel patch separation", () => {
  eq(M.valueFromJson("ebay_price", M.valueJson("ebay_price", 1999)), 1999);
  eq(M.valueFromJson("ebay_ads", M.valueJson("ebay_ads", 0)), 0);
  const bo = M.valueFromJson("ebay_best_offer", M.valueJson("ebay_best_offer", { enabled: true, autoAcceptCents: 1800, autoDeclineCents: 1600 }));
  eq(bo.autoAcceptCents, 1800); eq(bo.autoDeclineCents, 1600);
  eq(JSON.stringify(M.channelPatch("site_price", 2500)), JSON.stringify({ price: 25 }));
  eq(JSON.stringify(M.channelPatch("ebay_price", 2500)), JSON.stringify({ ebay_price_cents: 2500 }));
  return C.channelSeparated("site_price", M.channelPatch("site_price", 2500)) && C.channelSeparated("ebay_price", M.channelPatch("ebay_price", 2500))
    && !C.channelSeparated("ebay_price", { price: 25 }) && !C.channelSeparated("site_price", { ebay_price_cents: 2500 });
});
await check("pure: parseLiveOffer reads price, Best Offer terms, qty, status", () => {
  const o = M.parseLiveOffer("OF1", { status: "PUBLISHED", availableQuantity: 3, pricingSummary: { price: { value: "19.99" } }, listingPolicies: { bestOfferTerms: { bestOfferEnabled: true, autoAcceptPrice: { value: "17.00" }, autoDeclinePrice: { value: "15.00" } } }, listing: { listingId: "L1", listingStatus: "ACTIVE" } });
  return o.ok && o.priceCents === 1999 && o.bestOffer.enabled && o.bestOffer.autoAcceptCents === 1700 && o.qty === 3 && o.active && M.parseLiveOffer("x", null).ok === false;
});
await check("pure: buildLeverCall shapes (price/BO update_offer, ads set/remove, never a 0 bid, site none)", () => {
  const p = { code: "KK-0101", ebay_offer_id: "OF1", ebay_listing_id: "L1" };
  const a = M.buildLeverCall("ebay_price", 1900, p), b = M.buildLeverCall("ebay_ads", 0, p), c = M.buildLeverCall("ebay_ads", 3, p);
  const d = M.buildLeverCall("ebay_best_offer", { enabled: true, autoAcceptCents: 1700, autoDeclineCents: 1500 }, p);
  return a.action === "update_offer" && a.body.priceCents === 1900 && b.action === "remove_listing_ad" && b.body.bidPercentage === undefined
    && c.action === "set_listing_ad" && c.body.bidPercentage === 3 && d.body.bestOfferTerms.autoAcceptPrice === "17.00" && M.buildLeverCall("site_price", 2000, p) === null;
});
await check("pure: closePlan (keep -> champion, challenger loses -> restore champion + lost, revert -> previous, inconclusive -> rest)", () => {
  const now = Date.parse("2026-12-14T15:00:00Z");
  const k = M.closePlan({ verdict: "keep", isChallenger: false, trialPpu: 3, championPpu: null, nowMs: now });
  const l = M.closePlan({ verdict: "keep", isChallenger: true, trialPpu: 2, championPpu: 3, nowMs: now });
  const w = M.closePlan({ verdict: "keep", isChallenger: true, trialPpu: 4, championPpu: 3, nowMs: now });
  const r = M.closePlan({ verdict: "revert", isChallenger: false, trialPpu: 1, championPpu: null, nowMs: now });
  const i = M.closePlan({ verdict: "inconclusive", isChallenger: false, trialPpu: null, championPpu: null, nowMs: now });
  return k.action === "champion" && l.action === "restore" && l.restoreTo === "champion" && l.recordLost && w.action === "champion"
    && r.action === "restore" && r.restoreTo === "previous" && i.action === "rest";
});
await check("pure: siteVerdict (pending, keep, early harm, inconclusive on no sales)", () =>
  M.siteVerdict({ baselinePpu: 3, trialPpu: null, settledUnits: 0, windowClosed: false }) === "pending"
  && M.siteVerdict({ baselinePpu: 3, trialPpu: -1, settledUnits: 2, windowClosed: false }) === "early_harm"
  && M.siteVerdict({ baselinePpu: null, trialPpu: null, settledUnits: 0, windowClosed: true }) === "inconclusive"
  && ["keep", "revert", "pending"].includes(M.siteVerdict({ baselinePpu: 2, trialPpu: 5, settledUnits: 6, windowClosed: true })));
await check("pure: verdictOf maps experiment outcomes", () =>
  M.verdictOf({ outcome: "keep" }) === "keep" && M.verdictOf({ outcome: "revert", closed_reason: "early_harm" }) === "early_harm"
  && M.verdictOf({ outcome: "revert" }) === "revert" && M.verdictOf({ status: "cancelled" }) === "cancelled" && M.verdictOf({}) === null);

// ---------------------------------------------------------------------------
// In-memory Supabase mock
// ---------------------------------------------------------------------------
const DAY = 86400000;
const NOW = Date.parse("2026-12-14T15:00:00Z");
let idSeq = 0;
const uuid = () => { idSeq++; return "00000000-0000-4000-8000-" + String(idSeq).padStart(12, "0"); };
function makeDb(seed) {
  const t = {};
  for (const [k, v] of Object.entries(seed)) t[k] = v.map((r) => ({ ...r }));
  const unique = { brain_price_offer_trials: ["dedupe_key"], brain_decisions: ["dedupe_key"], brain_notifications: ["dedupe_key"], brain_price_offer_champions: ["product_id", "lever"], brain_experiments: ["dedupe_key"] };
  const failTables = new Set();
  function from(table) {
    if (!t[table]) t[table] = [];
    const st = { op: "select", filters: [], limit: null, range: null, head: false, single: null, payload: null, opts: null };
    const rows = () => t[table];
    const match = (r) => st.filters.every((f) => f(r));
    function exec() {
      if (failTables.has(table)) return { data: null, error: { message: table + " unavailable" } };
      if (st.op === "select") {
        let out = rows().filter(match);
        if (st.range) out = out.slice(st.range[0], st.range[1] + 1);
        if (st.limit !== null) out = out.slice(0, st.limit);
        if (st.head) return { data: null, error: null, count: out.length };
        return finish(out.map((r) => ({ ...r })));
      }
      if (st.op === "insert") {
        const list = (Array.isArray(st.payload) ? st.payload : [st.payload]).map((r) => ({ id: uuid(), created_at: new Date(NOW).toISOString(), ...r }));
        for (const r of list) {
          const u = unique[table];
          if (u && u.every((k) => r[k] != null) && rows().some((x) => u.every((k) => x[k] === r[k]))) return { data: null, error: { code: "23505", message: "duplicate" } };
        }
        rows().push(...list);
        return finish(list.map((r) => ({ ...r })));
      }
      if (st.op === "update") {
        const hit = rows().filter(match);
        for (const r of hit) Object.assign(r, st.payload);
        return finish(hit.map((r) => ({ ...r })));
      }
      if (st.op === "upsert") {
        const r = { ...st.payload };
        const keys = String(st.opts?.onConflict || "id").split(",").map((s) => s.trim());
        const ex = rows().find((x) => keys.every((k) => x[k] === r[k]));
        if (ex) {
          if (st.opts?.ignoreDuplicates) return finish([]);
          Object.assign(ex, r);
          return finish([{ ...ex }]);
        }
        const row = { id: uuid(), created_at: new Date(NOW).toISOString(), ...r };
        rows().push(row);
        return finish([{ ...row }]);
      }
      return { data: null, error: { message: "bad op" } };
    }
    function finish(list) {
      if (st.single === "maybe") return { data: list[0] ?? null, error: null };
      if (st.single === "one") return list.length ? { data: list[0], error: null } : { data: null, error: { message: "no rows" } };
      return { data: list, error: null };
    }
    const q = {
      select(_c, o) { if (st.op === "select" && o?.head) st.head = true; return q; },
      insert(p) { st.op = "insert"; st.payload = p; return q; },
      update(p) { st.op = "update"; st.payload = p; return q; },
      upsert(p, o) { st.op = "upsert"; st.payload = p; st.opts = o; return q; },
      eq(c, v) { st.filters.push((r) => r[c] === v); return q; },
      neq(c, v) { st.filters.push((r) => r[c] !== v); return q; },
      in(c, vs) { st.filters.push((r) => vs.includes(r[c])); return q; },
      is(c, v) { st.filters.push((r) => (r[c] ?? null) === v); return q; },
      not(c, _op, v) { st.filters.push((r) => !((r[c] ?? null) === v)); return q; },
      gte(c, v) { st.filters.push((r) => r[c] != null && String(r[c]) >= String(v)); return q; },
      lte(c, v) { st.filters.push((r) => r[c] != null && String(r[c]) <= String(v)); return q; },
      gt(c, v) { st.filters.push((r) => r[c] != null && String(r[c]) > String(v)); return q; },
      lt(c, v) { st.filters.push((r) => r[c] != null && String(r[c]) < String(v)); return q; },
      order() { return q; },
      limit(n) { st.limit = n; return q; },
      range(a, b) { st.range = [a, b]; return q; },
      maybeSingle() { st.single = "maybe"; return Promise.resolve(exec()); },
      single() { st.single = "one"; return Promise.resolve(exec()); },
      then(res, rej) { return Promise.resolve(exec()).then(res, rej); },
    };
    return q;
  }
  return { from, t, failTables };
}

const PID = "11111111-1111-4111-8111-111111111111";
const SPID = "22222222-2222-4222-8222-222222222222";
const FLAGS = { ebay_price_optimize_auto: true, ebay_ads_optimize_auto: true, ebay_best_offer_optimize_auto: true, site_price_optimize_auto: true };
const CAPS = { ebay_price_optimize_auto: 3, ebay_ads_optimize_auto: 2, ebay_best_offer_optimize_auto: 2, site_price_optimize_auto: 2, price_offer_optimize_nightly: 3 };
const iso = (ms) => new Date(ms).toISOString();
function seed(over = {}) {
  return {
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { ...FLAGS, ...(over.flags || {}) }, daily_caps: { ...CAPS }, fail_streak_limit: 3, streak_reset_at: iso(NOW - 30 * DAY), updated_by: null, usage_week_pct: 26.2, usage_entered_at: iso(NOW - DAY), updated_at: iso(NOW - DAY), away_mode: false, ...(over.settings || {}) }],
    products: [
      { id: PID, code: "KK-0101", name: "Black Leather Card Wallet", ebay_sku: "KK-0101", ebay_offer_id: "OF1", ebay_listing_id: "L1", ebay_status: "active", ebay_price_cents: 2000, ebay_ad_rate_pct: 4, ebay_do_not_list: false, ebay_item_group_key: null, site_only_backorder: false, unit_cost: 3, weight_g: 100, price: 25, is_active: true, ...(over.product || {}) },
      { id: SPID, code: "KK-0202", name: "Site Keychain", ebay_sku: null, ebay_offer_id: null, ebay_listing_id: null, ebay_status: null, ebay_price_cents: 1500, ebay_ad_rate_pct: null, ebay_do_not_list: false, ebay_item_group_key: null, site_only_backorder: false, unit_cost: 3, weight_g: 100, price: 25, is_active: true, ...(over.siteProduct || {}) },
    ],
    product_variants: [{ product_id: PID, stock: 4, is_active: true }, { product_id: SPID, stock: 6, is_active: true }],
    v_inventory_channel_sync_candidates: [{ variant_id: "v1", product_id: PID, available_qty_nonneg: 4 }, { variant_id: "v2", product_id: SPID, available_qty_nonneg: 6 }],
    ebay_listing_inventory_cache: over.cache || [],
    brain_experiments: over.experiments || [],
    brain_listing_text_trials: over.textTrials || [],
    brain_price_offer_trials: over.trials || [],
    brain_price_offer_champions: over.champions || [],
    brain_price_offer_config: over.config || [{ id: 1, ad_exposure_baseline_pct: null, protected_campaign_ids: [], protected_promotion_ids: [] }],
    brain_act_log: over.acts || [], brain_decisions: [], brain_notifications: [], brain_metric_snapshots: [], brain_sku_scores: [], v_ebay_product_recent_sales: [],
    v_order_summary_plus: over.siteOrders || [], line_items_raw: over.siteLines || [],
  };
}

// Mock eBay: offers keyed by id; writes update the offer (and products.ebay_price_cents / ebay_ad_rate_pct like the real routes).
function makeEbay(db, init = {}) {
  const usd = (c) => (c / 100).toFixed(2);
  const offers = { OF1: { price: init.price ?? 2000, bo: init.bo ?? { enabled: false, acc: null, dec: null } }, ...(init.offers || {}) };
  const s = { offers, calls: [], reads: 0, failPlan: [...(init.failPlan || [])], getFail: [...(init.getFail || [])], applyOnFail: init.applyOnFail === true, readbackLie: init.readbackLie === true, qty: init.qty ?? 4 };
  const apply = (c) => {
    if (c.action === "update_offer") {
      const o = s.offers[c.body.offerId];
      if (!o) return;
      if (c.body.priceCents !== undefined) { o.price = c.body.priceCents; const p = db.t.products.find((r) => r.code === c.body.sku); if (p) p.ebay_price_cents = c.body.priceCents; }
      if (c.body.bestOfferTerms) {
        const b = c.body.bestOfferTerms;
        o.bo = { enabled: b.bestOfferEnabled === true, acc: b.autoAcceptPrice ? Math.round(Number(b.autoAcceptPrice) * 100) : null, dec: b.autoDeclinePrice ? Math.round(Number(b.autoDeclinePrice) * 100) : null };
      }
    } else if (c.action === "set_listing_ad" || c.action === "remove_listing_ad") {
      const p = db.t.products.find((r) => r.ebay_listing_id === c.body.listingId);
      if (p) p.ebay_ad_rate_pct = c.action === "set_listing_ad" ? c.body.bidPercentage : null;
    }
  };
  s.callPriceWrite = async (c) => {
    s.calls.push(c);
    if (!["update_offer", "set_listing_ad", "remove_listing_ad"].includes(c.action)) throw new Error("route not allowed: " + c.action);
    const f = s.failPlan.shift();
    if (f) { if (s.applyOnFail) apply(c); return { httpStatus: f, data: { success: false, error: "HTTP " + f }, threw: null }; }
    apply(c);
    return { httpStatus: 200, data: { success: true }, threw: null };
  };
  s.readLiveOffer = async (id) => {
    s.reads++;
    const f = s.getFail.shift();
    if (f) return { httpStatus: f, data: null, threw: null };
    const o = s.offers[id];
    if (!o) return { httpStatus: 404, data: null, threw: null };
    const price = s.readbackLie && s.calls.length ? o.price + 1 : o.price;
    return { httpStatus: 200, threw: null, data: { offerId: id, status: o.status ?? "PUBLISHED", availableQuantity: o.qty ?? s.qty, pricingSummary: { price: { value: usd(price), currency: "USD" } }, listingPolicies: { bestOfferTerms: { bestOfferEnabled: o.bo.enabled, ...(o.bo.acc ? { autoAcceptPrice: { value: usd(o.bo.acc) } } : {}), ...(o.bo.dec ? { autoDeclinePrice: { value: usd(o.bo.dec) } } : {}) } }, listing: { listingId: "L1", listingStatus: o.listingStatus ?? "ACTIVE" } } };
  };
  return s;
}

function setup(over = {}, ebayInit = {}, depOver = {}) {
  const db = makeDb(seed(over));
  const eb = makeEbay(db, ebayInit);
  const sleeps = [];
  const deps = {
    service: db, callPriceWrite: eb.callPriceWrite, readLiveOffer: eb.readLiveOffer,
    readProtected: async () => ({ ok: true, listingIds: [], inventoryRefs: [] }),
    now: () => NOW, sleep: async (ms) => { sleeps.push(ms); },
    ...depOver,
  };
  return { db, eb, deps, sleeps };
}
const run = (deps, body) => M.runPriceAutoApply(deps, body);
const W = (o = {}) => ({ action: "write", product_id: PID, ...o });

// ---------------------------------------------------------------------------
// Write path
// ---------------------------------------------------------------------------
await check("write: eBay price happy path -> one update_offer, read back, trial live, act log, experiment price/ebay, decision acted, site price untouched", async () => {
  const { db, eb, deps } = setup();
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  if (r.status !== 200 || r.body.written !== true) throw new Error(JSON.stringify(r.body).slice(0, 400));
  eq(eb.calls.length, 1, "calls"); eq(eb.calls[0].action, "update_offer"); eq(eb.calls[0].body.priceCents, 1900);
  eq(eb.offers.OF1.price, 1900); eq(r.body.read_back, true); eq(r.body.other_channel_untouched, true);
  const trial = db.t.brain_price_offer_trials.find((x) => x.kind === "forward");
  eq(trial.status, "live"); eq(trial.lever, "ebay_price"); eq(trial.channel, "ebay"); eq(trial.price_before_cents, 2000); eq(trial.price_after_cents, 1900);
  if (!(trial.min_margin_cents >= 100 && trial.price_after_cents - trial.floor_cents >= trial.min_margin_cents)) throw new Error("floor columns violate DB check");
  const act = db.t.brain_act_log.find((x) => x.status === "applied");
  eq(act.act_type, "ebay_price_optimize_auto"); eq(act.before_price_cents, 2000); eq(act.after_price_cents, 1900);
  const ex = db.t.brain_experiments[0];
  eq(ex.lever, "price"); eq(ex.platform, "ebay"); eq(ex.status, "active"); eq(trial.experiment_id, ex.id);
  eq(db.t.brain_decisions[0].status, "acted");
  eq(db.t.products[0].price, 25, "site price");
  return true;
});
await check("write: dry_run plans only (no rows, no eBay write)", async () => {
  const { db, eb, deps } = setup();
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900, dry_run: true }));
  return r.status === 200 && r.body.written === false && eb.calls.length === 0 && db.t.brain_price_offer_trials.length === 0 && db.t.brain_act_log.length === 0;
});
await check("write: auto target holds when 90-day profit is unknown or thin", async () => {
  const { eb, deps } = setup();
  const r = await run(deps, W({ lever: "ebay_price" }));
  return r.body.written !== true && eb.calls.length === 0 && ["hold", "thin_profit", "no_lever_open"].includes(r.body.error);
});
await check("gate: lever flag off refuses (act_type_disabled); is_test smoke runs while flags are false", async () => {
  const off = { ebay_price_optimize_auto: false };
  const a = setup({ flags: off });
  const r1 = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const b = setup({ flags: off });
  const r2 = await run(b.deps, W({ lever: "ebay_price", price_cents: 1900, is_test: true }));
  return r1.body.written === false && r1.body.error === "act_type_disabled" && a.eb.calls.length === 0
    && r2.body.written === true && r2.body.cap.flag_bypassed_for_test === true && b.db.t.brain_price_offer_trials[0].is_test === true && b.db.t.brain_experiments[0].is_test === true;
});
await check("gate: kill switch off refuses even for is_test", async () => {
  const { eb, deps } = setup({ settings: { acts_enabled: false } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900, is_test: true }));
  return r.body.error === "kill_switch_off" && eb.calls.length === 0;
});
await check("gate: away mode refuses price, ads and site price; Best Offer still runs", async () => {
  const s = { away_mode: true };
  const a = setup({ settings: s }); const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const b = setup({ settings: s }); const rb = await run(b.deps, W({ lever: "ebay_ads", ad_pct: 2 }));
  const c = setup({ settings: s }); const rc = await run(c.deps, W({ product_id: SPID, lever: "site_price", price_cents: 2400 }));
  const d = setup({ settings: s }); const rd = await run(d.deps, W({ lever: "ebay_best_offer" }));
  if (rd.body.written !== true) throw new Error("BO: " + JSON.stringify(rd.body).slice(0, 300));
  return ra.body.error === "away_mode_price_refused" && rb.body.error === "away_mode_ads_refused" && rc.body.error === "away_mode_price_refused"
    && a.eb.calls.length + b.eb.calls.length + c.eb.calls.length === 0 && c.db.t.products[1].price === 25 && d.eb.calls.length === 1 && d.eb.offers.OF1.bo.enabled === true;
});
await check("guard: do-not-list true / null refuses (fail closed)", async () => {
  const a = setup({ product: { ebay_do_not_list: true } }); const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const b = setup({ product: { ebay_do_not_list: null } }); const rb = await run(b.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return ra.body.error === "do_not_list" && rb.body.error === "do_not_list" && a.eb.calls.length + b.eb.calls.length === 0;
});
await check("guard: backorder true / unreadable refuses (eBay and site)", async () => {
  const a = setup({ product: { site_only_backorder: true } }); const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const b = setup({ siteProduct: { site_only_backorder: null } }); const rb = await run(b.deps, W({ product_id: SPID, lever: "site_price", price_cents: 2400 }));
  return ra.body.error === "backorder" && rb.body.error === "backorder" && b.db.t.products[1].price === 25;
});
await check("guard: protected coin campaign / promotion listing refuses; unreadable or missing reader refuses", async () => {
  const a = setup({}, {}, { readProtected: async () => ({ ok: true, listingIds: ["L1"], inventoryRefs: [] }) });
  const ra = await run(a.deps, W({ lever: "ebay_ads", ad_pct: 2 }));
  const b = setup({}, {}, { readProtected: async () => ({ ok: true, listingIds: [], inventoryRefs: ["kk-0101"] }) });
  const rb = await run(b.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const c = setup({}, {}, { readProtected: async () => ({ ok: false, error: "HTTP 500" }) });
  const rc = await run(c.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const d = setup({}, {}, { readProtected: undefined });
  const rd = await run(d.deps, W({ lever: "ebay_best_offer" }));
  return ra.body.error === "protected_promo" && rb.body.error === "protected_promo" && rc.body.error === "protected_unknown" && rd.body.error === "protected_unknown"
    && a.eb.calls.length + b.eb.calls.length + c.eb.calls.length + d.eb.calls.length === 0;
});
await check("hardening: coin listings refused by listing id / SKU even when protected reads return nothing", async () => {
  for (const [code, lid] of [["KK-0025", ""], ["KK-0034", ""], ["KK-0034B", ""], ["KK-0054", ""]]) {
    for (const lever of ["ebay_price", "ebay_ads", "ebay_best_offer"]) {
      const s = setup({ product: { code, ebay_sku: code, ebay_listing_id: lid } }, {}, { readProtected: async () => ({ ok: true, listingIds: [], inventoryRefs: [] }) });
      const r = await run(s.deps, W({ lever, ...(lever === "ebay_price" ? { price_cents: 1900 } : {}), ...(lever === "ebay_ads" ? { ad_pct: 2 } : {}) }));
      if (r.body.error !== "protected_promo" && r.body.error !== "do_not_list") throw new Error(code + " " + lever + " -> " + JSON.stringify(r.body.error));
      if (s.eb.calls.length !== 0) throw new Error(code + " wrote");
    }
  }
});
await check("hardening: source fails closed on 404 and normalizes promotion ids", () => {
  const src = readFileSync(join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts"), "utf8");
  const i = src.indexOf("const readProtected = async");
  const block = src.slice(i, i + 3500);
  if (/status === 404\) (break|continue)/.test(block)) throw new Error("404 still ignored");
  if (!/not found \(HTTP 404\)/.test(block)) throw new Error("404 not refused");
  if (!/@EBAY_US/.test(block)) throw new Error("promotion id not normalized");
  const mod = readFileSync(join(ROOT, "supabase", "functions", "_shared", "priceOfferOptimize.ts"), "utf8");
  if (!/isProtectedCoinListing\(/.test(mod) || !/NONEXISTENT_CAMPAIGN_IDS/.test(mod)) throw new Error("module guards missing");
  if (!/protected promotion \/ campaign read failed or not found/.test(mod)) throw new Error("health note missing");
});
await check("guard: open experiment (incl plan 49 title test) refuses", async () => {
  const { eb, deps } = setup({ experiments: [{ id: uuid(), sku: "KK-0101", lever: "title", platform: "ebay", status: "active", is_test: false }] });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error === "open_experiment" && eb.calls.length === 0;
});
await check("guard: text change in last 7 days refuses; 8 days ago is fine", async () => {
  const a = setup({ textTrials: [{ id: uuid(), product_id: PID, kind: "forward", is_test: false, written_at: iso(NOW - 5 * DAY) }] });
  const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const b = setup({ textTrials: [{ id: uuid(), product_id: PID, kind: "forward", is_test: false, written_at: iso(NOW - 8 * DAY) }] });
  const rb = await run(b.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return ra.body.error === "recent_text_change" && rb.body.written === true;
});
await check("guard: 14-day lever churn (optimizer trial or plan 16 manual act) refuses; other levers still open", async () => {
  const tr = { id: uuid(), product_id: PID, sku: "KK-0101", channel: "ebay", lever: "ebay_price", kind: "forward", role: "initial", status: "kept", is_test: false, after_value: { price_cents: 2100 }, after_fingerprint: "x", written_at: iso(NOW - 3 * DAY), dedupe_key: "d1", created_at: iso(NOW - 3 * DAY) };
  const a = setup({ trials: [tr] }); const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const b = setup({ acts: [{ id: uuid(), act_type: "ebay_price_act", product_id: PID, lever: "ebay_price", status: "applied", created_at: iso(NOW - 3 * DAY) }] });
  const rb = await run(b.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const c = setup({ trials: [tr] }); const rc = await run(c.deps, W({ lever: "ebay_best_offer" }));
  return ra.body.error === "lever_churn" && rb.body.error === "lever_churn" && rc.body.written === true;
});
await check("gate: lever daily cap reached refuses; nightly cap (12 non-test forward writes today) refuses", async () => {
  const acts = Array.from({ length: 8 }, () => ({ id: uuid(), act_type: "ebay_price_optimize_auto", product_id: "x", status: "applied", created_at: iso(NOW - 3600000) }));
  const a = setup({ acts }); const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const trials = Array.from({ length: 12 }, (_, k) => ({ id: uuid(), product_id: "p" + k, sku: "S" + k, channel: "ebay", lever: "ebay_ads", kind: "forward", status: "live", is_test: false, written_at: iso(NOW - 3600000), dedupe_key: "n" + k, created_at: iso(NOW) }));
  const b = setup({ trials }); const rb = await run(b.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return ra.body.error === "daily_cap_reached" && rb.body.error === "nightly_cap_reached" && a.eb.calls.length + b.eb.calls.length === 0;
});
await check("floor: below the hard floor refuses; move > 10% refuses; missing landed cost refuses", async () => {
  const a = setup({}, { price: 1400 }); const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1300 }));
  const b = setup(); const rb = await run(b.deps, W({ lever: "ebay_price", price_cents: 1700 }));
  const c = setup({ product: { unit_cost: null } }); const rc = await run(c.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return ra.body.error === "below_floor" && rb.body.error === "move_cap" && /^floor_refused/.test(String(rc.body.error)) && a.eb.calls.length + b.eb.calls.length + c.eb.calls.length === 0;
});
await check("ads: 1% refused (never 0 bid / <2), raise without exposure baseline refused, +3 points refused, remove (0) -> remove_listing_ad", async () => {
  const a = setup(); const ra = await run(a.deps, W({ lever: "ebay_ads", ad_pct: 1 }));
  const b = setup(); const rb = await run(b.deps, W({ lever: "ebay_ads", ad_pct: 5 }));
  const c = setup({ config: [{ id: 1, ad_exposure_baseline_pct: 40, protected_campaign_ids: [], protected_promotion_ids: [] }] }); const rc = await run(c.deps, W({ lever: "ebay_ads", ad_pct: 7 }));
  const d = setup(); const rd = await run(d.deps, W({ lever: "ebay_ads", ad_pct: 0 }));
  if (rd.body.written !== true) throw new Error(JSON.stringify(rd.body).slice(0, 300));
  return ra.body.error === "ad_rate_invalid" && rb.body.error === "no_exposure_baseline" && rc.body.error === "ad_raise_step"
    && d.eb.calls.length === 1 && d.eb.calls[0].action === "remove_listing_ad" && d.db.t.brain_experiments[0].lever === "ads" && d.db.t.products[0].price === 25;
});
await check("ads: raise within baseline + step -> set_listing_ad bidPercentage, live from products (no get_listing_ad)", async () => {
  const { db, eb, deps } = setup({ config: [{ id: 1, ad_exposure_baseline_pct: 40, protected_campaign_ids: [], protected_promotion_ids: [] }] });
  const r = await run(deps, W({ lever: "ebay_ads", ad_pct: 6 }));
  if (r.body.written !== true) throw new Error(JSON.stringify(r.body).slice(0, 300));
  return eb.calls.length === 1 && eb.calls[0].action === "set_listing_ad" && eb.calls[0].body.bidPercentage === 6 && db.t.products[0].ebay_ad_rate_pct === 6 && r.body.read_back === true;
});
await check("best offer: auto terms at/above floor and below list -> update_offer bestOfferTerms; experiment lever ship_offer", async () => {
  const { db, eb, deps } = setup();
  const r = await run(deps, W({ lever: "ebay_best_offer" }));
  if (r.body.written !== true) throw new Error(JSON.stringify(r.body).slice(0, 300));
  const t = eb.calls[0].body.bestOfferTerms;
  const tr = db.t.brain_price_offer_trials[0];
  return t.bestOfferEnabled === true && tr.bo_auto_accept_cents < 2000 && tr.bo_auto_decline_cents < tr.bo_auto_accept_cents && tr.bo_auto_decline_cents >= tr.floor_cents
    && db.t.brain_experiments[0].lever === "ship_offer" && eb.calls[0].body.priceCents === undefined;
});
await check("site price: one guarded products.price write, no eBay call, ebay_price_cents untouched, experiment platform site", async () => {
  const { db, eb, deps } = setup();
  const r = await run(deps, W({ product_id: SPID, lever: "site_price", price_cents: 2400 }));
  if (r.body.written !== true) throw new Error(JSON.stringify(r.body).slice(0, 300));
  const ex = db.t.brain_experiments[0];
  return eb.calls.length === 0 && eb.reads === 0 && db.t.products[1].price === 24 && db.t.products[1].ebay_price_cents === 1500 && r.body.other_channel_untouched === true
    && ex.platform === "site" && ex.lever === "price" && db.t.brain_act_log.find((x) => x.status === "applied").act_type === "site_price_optimize_auto";
});
await check("channel: an eBay lever on a site request / Amazon lever is refused (400)", async () => {
  const { deps } = setup();
  const r = await run(deps, W({ lever: "amazon_price", price_cents: 1900 }));
  return r.status === 400 && r.body.error === "lever_not_allowed";
});
await check("idempotent: same SKU + lever + value already written -> no second write", async () => {
  const { db, eb, deps } = setup();
  const r1 = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  eb.offers.OF1.price = 2000; // pretend the value moved back; the fingerprint was still written once
  db.t.brain_experiments.forEach((e) => { e.status = "kept"; });
  db.t.brain_price_offer_trials.forEach((t) => { t.written_at = iso(NOW - 20 * DAY); });
  const r2 = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r1.body.written === true && r2.body.written === false && r2.body.idempotent === true && eb.calls.length === 1;
});
await check("lost value is never retried", async () => {
  const fp = C.writeFingerprint("KK-0101", "ebay_price", 1900);
  const tr = { id: uuid(), product_id: PID, sku: "KK-0101", channel: "ebay", lever: "ebay_price", kind: "forward", role: "initial", status: "reverted", is_test: false, after_value: { price_cents: 1900 }, after_fingerprint: fp, written_at: iso(NOW - 30 * DAY), dedupe_key: "lost1", created_at: iso(NOW - 30 * DAY) };
  const { eb, deps } = setup({ trials: [tr] });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error === "lost_value" && eb.calls.length === 0;
});
await check("retry: 503 twice then OK -> 3 attempts, backoff sleeps, live re-read before each retry", async () => {
  const { eb, deps, sleeps } = setup({}, { failPlan: [503, 503] });
  const before = eb.reads;
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written === true && r.body.attempts === 3 && eb.calls.length === 3 && sleeps.length === 2 && sleeps[1] > sleeps[0] && eb.reads > before + 2;
});
await check("retry: 429 that actually applied -> re-read shows target, no second write", async () => {
  const { eb, deps } = setup({}, { failPlan: [429], applyOnFail: true });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written === true && r.body.already_live === true && eb.calls.length === 1;
});
await check("retry: 503 x3 -> write_failed, failed act log, trial failed, decision failed, kill-switch hook called", async () => {
  let tripped = 0;
  const { db, eb, deps } = setup({}, { failPlan: [503, 503, 503] }, { onWriteFailure: async () => { tripped++; return false; } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error === "write_failed" && eb.calls.length === 3 && db.t.brain_act_log.some((x) => x.status === "failed") && db.t.brain_price_offer_trials[0].status === "failed"
    && db.t.brain_decisions[0].status === "failed" && tripped === 1 && eb.offers.OF1.price === 2000;
});
await check("retry: 400 is not retried", async () => {
  const { eb, deps } = setup({}, { failPlan: [400] });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error === "write_failed" && eb.calls.length === 1;
});
await check("retry of an unfinished trial re-reads first (already live -> no write)", async () => {
  const fp = C.writeFingerprint("KK-0101", "ebay_price", 1900);
  const tr = { id: uuid(), product_id: PID, sku: "KK-0101", channel: "ebay", lever: "ebay_price", kind: "forward", role: "initial", status: "failed", is_test: false, before_value: { price_cents: 2000 }, after_value: { price_cents: 1900 }, after_fingerprint: fp, written_at: null, dedupe_key: "price-auto:" + fp, attempt_count: 3, created_at: iso(NOW - 3600000) };
  const { eb, deps } = setup({ trials: [tr] });
  eb.offers.OF1.price = 2000;
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written === true && eb.calls.length === 1 && r.body.attempts === 4;
});
await check("read-back mismatch -> readback_failed + one health note (price-optimize-fail:<ET date>)", async () => {
  const { db, deps } = setup({}, { readbackLie: true });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const n = db.t.brain_notifications.concat(db.t.brain_decisions).filter((x) => String(x.dedupe_key || "").startsWith("price-optimize-fail:"));
  return r.body.written === true && r.body.read_back === false && db.t.brain_price_offer_trials[0].status === "readback_failed" && n.length >= 1 && db.t.brain_experiments.length === 0
    && C.healthDedupeKey("2026-12-14") === "price-optimize-fail:2026-12-14";
});
await check("variations: same live price on every variant -> one update_offer per variant", async () => {
  const cache = [{ product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BLK", listing_status: "active", raw_payload_json: { offerId: "OF1" } }, { product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BRN", listing_status: "active", raw_payload_json: { offerId: "OF2" } }];
  const { eb, deps } = setup({ cache }, { offers: { OF2: { price: 2000, bo: { enabled: false, acc: null, dec: null } } } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written === true && r.body.fan_out === "all" && eb.calls.length === 2 && eb.offers.OF1.price === 1900 && eb.offers.OF2.price === 1900 && eb.calls[1].body.expectedSku === "KK-0101-BRN";
});
await check("variations: differing variant prices -> only the picked offer", async () => {
  const cache = [{ product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BLK", listing_status: "active", raw_payload_json: { offerId: "OF1" } }, { product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BRN", listing_status: "active", raw_payload_json: { offerId: "OF2" } }];
  const { eb, deps } = setup({ cache }, { offers: { OF2: { price: 2400, bo: { enabled: false, acc: null, dec: null } } } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written === true && r.body.fan_out === "picked" && eb.calls.length === 1 && eb.calls[0].body.offerId === "OF1" && eb.offers.OF2.price === 2400;
});
await check("variations: unresolved variant (no offer id) -> skip, no write", async () => {
  const cache = [{ product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BLK", listing_status: "active", raw_payload_json: { offerId: "OF1" } }, { product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BRN", listing_status: "active", raw_payload_json: {} }];
  const { eb, deps } = setup({ cache });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error === "variation_unresolved" && eb.calls.length === 0;
});
await check("best offer: variant listing (Inventory Item Group key) -> skipped cleanly, no eBay write", async () => {
  const { eb, deps } = setup({ product: { ebay_item_group_key: "KK-0101-GROUP" } });
  const r = await run(deps, W({ lever: "ebay_best_offer" }));
  return r.body.error === "best_offer_unsupported_variation" && eb.calls.length === 0;
});
await check("best offer: several variant offers on one listing -> skipped cleanly, no eBay write", async () => {
  const cache = [{ product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BLK", listing_status: "active", raw_payload_json: { offerId: "OF1" } }, { product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BRN", listing_status: "active", raw_payload_json: { offerId: "OF2" } }];
  const { eb, deps } = setup({ cache }, { offers: { OF2: { price: 2000, bo: { enabled: false, acc: null, dec: null } } } });
  const r = await run(deps, W({ lever: "ebay_best_offer" }));
  return r.body.error === "best_offer_unsupported_variation" && eb.calls.length === 0;
});
await check("best offer: single (non-group) listing still writes bestOfferTerms", async () => {
  const { eb, deps } = setup();
  const r = await run(deps, W({ lever: "ebay_best_offer" }));
  return r.body.written === true && eb.calls.length === 1 && eb.calls[0].body.bestOfferTerms?.bestOfferEnabled === true;
});
await check("price: variant listing with group key is not affected by the Best Offer skip", async () => {
  const { eb, deps } = setup({ product: { ebay_item_group_key: "KK-0101-GROUP" } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error !== "best_offer_unsupported_variation";
});
await check("price: stored child offer out of stock still writes when another variant is live", async () => {
  const cache = [{ product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BLK", listing_status: "active", raw_payload_json: { offerId: "OF1" } }, { product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BRN", listing_status: "active", raw_payload_json: { offerId: "OF2" } }];
  const { eb, deps } = setup({ cache, product: { ebay_item_group_key: "KK-0101-GROUP", ebay_sku: null } }, { offers: { OF1: { price: 2000, qty: 0, listingStatus: "OUT_OF_STOCK", bo: { enabled: false, acc: null, dec: null } }, OF2: { price: 2000, qty: 5, listingStatus: "ACTIVE", bo: { enabled: false, acc: null, dec: null } } } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written === true && eb.calls.length === 2 && eb.offers.OF1.price === 1900 && eb.offers.OF2.price === 1900;
});
await check("price: every variant out of stock stays inactive and no_stock", async () => {
  const cache = [{ product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BLK", listing_status: "active", raw_payload_json: { offerId: "OF1" } }, { product_id: PID, ebay_item_id: "L1", ebay_sku: "KK-0101-BRN", listing_status: "active", raw_payload_json: { offerId: "OF2" } }];
  const { eb, deps } = setup({ cache, product: { ebay_item_group_key: "KK-0101-GROUP", ebay_sku: null } }, { offers: { OF1: { price: 2000, qty: 0, listingStatus: "OUT_OF_STOCK", bo: { enabled: false, acc: null, dec: null } }, OF2: { price: 2000, qty: 0, listingStatus: "OUT_OF_STOCK", bo: { enabled: false, acc: null, dec: null } } } });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.written !== true && String(r.body.reason || r.body.error || "").includes("inactive") && eb.calls.length === 0;
});
await check("ads auth: ebay-manage-ads trusts exact service key / verified service_role JWT / cron secret, not unsigned claims", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../../supabase/functions/ebay-manage-ads/index.ts", import.meta.url), "utf8");
  const gate = src.slice(src.indexOf("const trustedCaller"), src.indexOf("const supabase = createServiceClient();", src.indexOf("const trustedCaller")));
  return src.includes('import { isServiceRoleBearer } from "../_shared/amazonAuthUtils.ts";')
    && src.includes("const trustedCaller = isCronSecretCaller(req) || await isVerifiedServiceRole(authHeader);")
    && src.includes("if (!trustedCaller) {")
    && !gate.includes("decodeJwtRole");
});
await check("policy guard refusal (plan 27) blocks the write", async () => {
  const { eb, deps } = setup({}, {}, { policyCheck: async () => ({ ok: false, code: "policy_blocked", reason: "blocked" }) });
  const r = await run(deps, W({ lever: "ebay_price", price_cents: 1900 }));
  return r.body.error === "policy_blocked" && eb.calls.length === 0;
});
await check("entry: invalid action -> 400; bad product id -> 400; thrown error -> 500 + health note", async () => {
  const { db, deps } = setup();
  const a = await run(deps, { action: "nuke" });
  const b = await run(deps, { action: "write", product_id: "nope" });
  const thrower = { ...deps, service: { from: (t) => { if (t === "products") throw new Error("boom"); return db.from(t); } } };
  const c = await run(thrower, W({ lever: "ebay_price", price_cents: 1900 }));
  return a.status === 400 && a.body.error === "invalid_action" && b.status === 400 && c.status === 500 && c.body.error === "price_auto_apply_failed";
});

// ---------------------------------------------------------------------------
// Settle / restore / champions / site judge
// ---------------------------------------------------------------------------
async function writtenTrial(over = {}, ebayInit = {}, body = W({ lever: "ebay_price", price_cents: 1900 })) {
  const s = setup(over, ebayInit);
  const r = await run(s.deps, body);
  if (r.body.written !== true) throw new Error("setup write: " + JSON.stringify(r.body).slice(0, 300));
  const trial = s.db.t.brain_price_offer_trials.find((x) => x.kind === "forward");
  const ex = s.db.t.brain_experiments.find((x) => x.id === trial.experiment_id);
  return { ...s, trial, ex };
}
await check("settle: revert -> restore previous value (live == written), restore trial + act log, experiment marked", async () => {
  const s = await writtenTrial();
  Object.assign(s.ex, { status: "reverted", outcome: "revert", metrics_after: { profit_per_unit_cents: 50 } });
  const r = await run(s.deps, { action: "settle" });
  const restore = s.db.t.brain_price_offer_trials.find((x) => x.kind === "restore");
  return r.body.ok === true && r.body.items[0].result === "restored" && s.eb.offers.OF1.price === 2000 && restore.status === "restored" && s.trial.status === "reverted"
    && s.db.t.brain_act_log.some((x) => x.act_type === "price_offer_optimize_restore" && x.status === "applied") && s.ex.policy_flags.auto_revert_executed === true;
});
await check("settle: edited elsewhere (live != written) -> no write, skipped", async () => {
  const s = await writtenTrial();
  Object.assign(s.ex, { status: "reverted", outcome: "revert", metrics_after: {} });
  s.eb.offers.OF1.price = 2150;
  const n = s.eb.calls.length;
  const r = await run(s.deps, { action: "settle" });
  return r.body.items[0].result === "edited_elsewhere" && s.eb.calls.length === n && s.eb.offers.OF1.price === 2150;
});
await check("settle: early harm -> restore; kill switch off -> waits; away mode -> price restore waits", async () => {
  const a = await writtenTrial();
  Object.assign(a.ex, { status: "reverted", outcome: "revert", closed_reason: "early_harm", metrics_after: {} });
  const ra = await run(a.deps, { action: "settle" });
  const b = await writtenTrial();
  Object.assign(b.ex, { status: "reverted", outcome: "revert", metrics_after: {} });
  b.db.t.brain_settings[0].acts_enabled = false;
  const rb = await run(b.deps, { action: "settle" });
  const c = await writtenTrial();
  Object.assign(c.ex, { status: "reverted", outcome: "revert", metrics_after: {} });
  c.db.t.brain_settings[0].away_mode = true;
  const rc = await run(c.deps, { action: "settle" });
  return ra.body.items[0].verdict === "early_harm" && ra.body.items[0].result === "restored"
    && rb.body.items[0].result === "kill_switch_off" && b.eb.offers.OF1.price === 1900 && b.trial.status === "live"
    && rc.body.items[0].result === "away_mode_price_refused" && c.eb.offers.OF1.price === 1900;
});
await check("settle: Best Offer restore still runs in away mode", async () => {
  const s = await writtenTrial({}, {}, W({ lever: "ebay_best_offer" }));
  Object.assign(s.ex, { status: "reverted", outcome: "revert", metrics_after: {} });
  s.db.t.brain_settings[0].away_mode = true;
  const r = await run(s.deps, { action: "settle" });
  return r.body.items[0].result === "restored" && s.eb.offers.OF1.bo.enabled === false;
});
await check("settle: keep -> champion row (rests 14 days); inconclusive -> rest", async () => {
  const a = await writtenTrial();
  Object.assign(a.ex, { status: "kept", outcome: "keep", metrics_after: { profit_per_unit_cents: 420, window_units: 5 } });
  const ra = await run(a.deps, { action: "settle" });
  const ch = a.db.t.brain_price_offer_champions[0];
  const b = await writtenTrial();
  Object.assign(b.ex, { status: "inconclusive", outcome: "inconclusive", metrics_after: {} });
  const rb = await run(b.deps, { action: "settle" });
  return ra.body.items[0].result === "champion" && ch.lever === "ebay_price" && ch.profit_per_unit === 4.2 && Date.parse(ch.next_challenge_at) - NOW === 14 * DAY && a.trial.status === "kept"
    && rb.body.items[0].result === "rest" && b.trial.status === "inconclusive" && b.eb.offers.OF1.price === 1900;
});
await check("challenger: resting champion blocks a write; a due challenger that loses restores the champion (lost, challenges_lost + 1)", async () => {
  const champ = { id: uuid(), product_id: PID, sku: "KK-0101", channel: "ebay", lever: "ebay_price", champion_value: { price_cents: 2000 }, champion_fingerprint: C.writeFingerprint("KK-0101", "ebay_price", 2000), profit_per_unit: 5, next_challenge_at: iso(NOW + 3 * DAY), challenges_lost: 0 };
  const a = setup({ champions: [champ] });
  const ra = await run(a.deps, W({ lever: "ebay_price", price_cents: 1900 }));
  const s = await writtenTrial({ champions: [{ ...champ, next_challenge_at: iso(NOW - DAY) }] });
  if (s.trial.role !== "challenger") throw new Error("role " + s.trial.role);
  Object.assign(s.ex, { status: "kept", outcome: "keep", metrics_after: { profit_per_unit_cents: 300 } });
  const r = await run(s.deps, { action: "settle" });
  const ch = s.db.t.brain_price_offer_champions[0];
  return ra.body.error === "champion_resting" && r.body.items[0].result === "restored" && s.trial.status === "lost" && ch.challenges_lost === 1 && s.eb.offers.OF1.price === 2000;
});
await check("judge_site: site orders after the window -> verdict on site profit, experiment closed by the judge", async () => {
  const s = await writtenTrial({}, {}, W({ product_id: SPID, lever: "site_price", price_cents: 2400 }));
  s.trial.written_at = iso(NOW - 30 * DAY);
  s.trial.profit_per_unit_before = 1;
  s.db.t.v_order_summary_plus.push(...[1, 2, 3, 4, 5, 6].map((k) => ({ stripe_checkout_session_id: "cs_live_" + k, profit_cents: 600, order_date: iso(NOW - (25 - k) * DAY) })));
  s.db.t.line_items_raw.push(...[1, 2, 3, 4, 5, 6].map((k) => ({ stripe_checkout_session_id: "cs_live_" + k, product_id: "KK-0202", quantity: 1 })));
  s.db.t.v_order_summary_plus.push({ stripe_checkout_session_id: "ebay_123", profit_cents: -900, order_date: iso(NOW - 10 * DAY) });
  const r = await run(s.deps, { action: "judge_site" });
  const it = r.body.items[0];
  return r.body.ok === true && it.trial_ppu === 6 && ["champion", "restored"].includes(it.result) && ["kept", "reverted"].includes(s.ex.status) && s.ex.metrics_after.source === "site_orders";
});
await check("judge_site: negative settled site profit early -> early harm restore of the site price", async () => {
  const s = await writtenTrial({}, {}, W({ product_id: SPID, lever: "site_price", price_cents: 2400 }));
  s.trial.written_at = iso(NOW - 3 * DAY);
  s.db.t.v_order_summary_plus.push({ stripe_checkout_session_id: "cs_live_x", profit_cents: -200, order_date: iso(NOW - DAY) });
  s.db.t.line_items_raw.push({ stripe_checkout_session_id: "cs_live_x", product_id: "KK-0202", quantity: 1 });
  const r = await run(s.deps, { action: "judge_site" });
  return r.body.items[0].verdict === "early_harm" && r.body.items[0].result === "restored" && s.db.t.products[1].price === 25 && s.ex.status === "reverted" && s.eb.calls.length === 0;
});
await check("judge_site: open window with no settled sale -> pending (no change)", async () => {
  const s = await writtenTrial({}, {}, W({ product_id: SPID, lever: "site_price", price_cents: 2400 }));
  const r = await run(s.deps, { action: "judge_site" });
  return r.body.items[0].verdict === "pending" && s.db.t.products[1].price === 24 && s.ex.status === "active";
});
await check("restore (explicit): puts the before value back, trial restored, experiment cancelled", async () => {
  const s = await writtenTrial({ flags: { ebay_price_optimize_auto: false } }, {}, W({ lever: "ebay_price", price_cents: 1900, is_test: true }));
  const r = await run(s.deps, { action: "restore", trial_id: s.trial.id });
  return r.body.ok === true && r.body.restored === true && s.eb.offers.OF1.price === 2000 && s.trial.status === "restored" && s.ex.status === "cancelled";
});
await check("restore (explicit): bad id 400; live value changed elsewhere -> skipped, no write", async () => {
  const s = await writtenTrial();
  const a = await run(s.deps, { action: "restore", trial_id: "x" });
  s.eb.offers.OF1.price = 2222;
  const n = s.eb.calls.length;
  const b = await run(s.deps, { action: "restore", trial_id: s.trial.id });
  return a.status === 400 && b.body.restored === false && b.body.skipped === "edited_elsewhere" && s.eb.calls.length === n;
});

// ---------------------------------------------------------------------------
// Auto ad cuts (2026-12-22): open "remove ad" drafts + under-$2 ad cuts applied in the nightly settle step
// ---------------------------------------------------------------------------
const adBell = (id, over = {}, pOver = {}) => ({ id, theme: "price_draft", sku: "KK-0101", decision_id: "dec-" + id, dismissed_at: null, acted_at: null, payload: { lever: "ebay_ads", product_id: PID, target: { ad_pct: 0 }, kind: "price_change", ...pOver }, ...over });
await check("ad cuts: adCutRequest accepts ad drafts and under_2 ad cuts to 0 only", () => {
  eq(M.adCutRequest(adBell("a")).kind, "ad_draft");
  eq(M.adCutRequest(adBell("b", {}, { kind: undefined, choice_kind: "under_2" })).kind, "under_2");
  eq(M.adCutRequest(adBell("c", {}, { target: { ad_pct: 4 } })), null, "lower not remove");
  eq(M.adCutRequest(adBell("d", {}, { lever: "ebay_price" })), null, "price lever");
  eq(M.adCutRequest(adBell("e", { dismissed_at: "x" })), null, "dismissed");
  return eq(M.adCutRequest(adBell("f", {}, { is_test: true })), null, "test");
});
await check("ad cuts: settle dry_run plans the removal and closes nothing", async () => {
  const s = setup();
  s.db.t.brain_notifications = [adBell("n1")];
  s.db.t.brain_decisions = [{ id: "dec-n1", status: "proposed" }];
  const r = await run(s.deps, { action: "settle", dry_run: true });
  const ac = r.body.ad_cuts;
  if (!ac) throw new Error("no ad_cuts " + JSON.stringify(r.body).slice(0, 300));
  eq(ac.open_cards, 1, "open"); eq(ac.would_apply, 1, JSON.stringify(ac));
  eq(s.eb.calls.length, 0, "no eBay call");
  return eq(s.db.t.brain_notifications[0].acted_at, null, "bell stays open");
});
await check("ad cuts: settle applies removal via price_auto_apply, closes bell, decision proposed -> acted", async () => {
  const s = setup();
  s.db.t.brain_notifications = [adBell("n1"), adBell("n2", {}, { kind: undefined, choice_kind: "under_2" })];
  s.db.t.brain_decisions = [{ id: "dec-n1", status: "proposed" }, { id: "dec-n2", status: "proposed" }];
  const r = await run(s.deps, { action: "settle" });
  const ac = r.body.ad_cuts;
  eq(ac.applied, 1, JSON.stringify(ac)); eq(ac.closed_cards, 2, "closed");
  eq(s.eb.calls.length, 1, "one eBay call"); eq(s.eb.calls[0].action, "remove_listing_ad");
  if (!s.db.t.brain_notifications.every((n) => n.acted_at)) throw new Error("bells not closed");
  return eq(s.db.t.brain_decisions.filter((d) => String(d.id).startsWith("dec-n")).map((d) => d.status).join(), "acted,acted");
});
await check("ad cuts: open experiment (e.g. title test) -> refused, card stays open, no eBay call", async () => {
  const s = setup({ experiments: [{ id: "e1", sku: "KK-0101", lever: "title", status: "active", is_test: false }] });
  s.db.t.brain_notifications = [adBell("n1")];
  const r = await run(s.deps, { action: "settle" });
  const ac = r.body.ad_cuts;
  eq(ac.applied, 0, JSON.stringify(ac)); eq(ac.items[0].result, "refused"); eq(ac.items[0].code, "open_experiment");
  eq(s.eb.calls.length, 0, "no eBay call");
  return eq(s.db.t.brain_notifications[0].acted_at, null, "bell stays open");
});
await check("ad cuts: active under_2 Deny snooze skips the SKU", async () => {
  const s = setup();
  s.db.t.brain_notifications = [adBell("n1")];
  s.db.t.brain_choice_snoozes = [{ snooze_key: "KK-0101|under_2", until: new Date(NOW + 5 * DAY).toISOString() }];
  const r = await run(s.deps, { action: "settle" });
  eq(r.body.ad_cuts.items[0].result, "snoozed", JSON.stringify(r.body.ad_cuts));
  return eq(s.eb.calls.length, 0, "no eBay call");
});
await check("ad cuts: do-not-list refused, card stays open", async () => {
  const s = setup({ product: { ebay_do_not_list: true } });
  s.db.t.brain_notifications = [adBell("n1")];
  const r = await run(s.deps, { action: "settle" });
  eq(r.body.ad_cuts.applied, 0, JSON.stringify(r.body.ad_cuts));
  eq(s.eb.calls.length, 0, "no eBay call");
  return eq(s.db.t.brain_notifications[0].acted_at, null, "bell stays open");
});


await check("ad cuts: ad removal (10% -> 0%) bypasses visibility_first while ad raise still gets visibility_first", async () => {
  const lowTraffic = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(NOW - (i + 1) * DAY).toISOString().slice(0, 10);
    return { listing_id: "377000000001", product_code: "KK-0101", metric_date: d, impressions: 2, views: 0, search_impressions: 1, search_views: 0, transactions: 0 };
  });
  const s1 = setup({ config: [{ id: 1, ad_exposure_baseline_pct: 40, protected_campaign_ids: [], protected_promotion_ids: [] }] });
  s1.db.t.brain_ebay_listing_traffic = lowTraffic;
  const raiseRes = await run(s1.deps, W({ lever: "ebay_ads", ad_pct: 6, dry_run: true }));
  eq(raiseRes.body.ok, false, "ad raise must be refused");
  eq(raiseRes.body.error, "visibility_first", "ad raise refused by visibility_first: " + JSON.stringify(raiseRes.body));

  const s2 = setup();
  s2.db.t.brain_ebay_listing_traffic = lowTraffic;
  s2.db.t.brain_notifications = [adBell("n_vf")];
  s2.db.t.brain_decisions = [{ id: "dec-n_vf", status: "proposed" }];
  const cutRes = await run(s2.deps, { action: "settle" });
  eq(cutRes.body.ad_cuts.applied, 1, "ad removal bypasses visibility_first: " + JSON.stringify(cutRes.body.ad_cuts));
  eq(s2.eb.calls.length, 1, "one eBay remove_listing_ad call");
  return eq(s2.eb.calls[0].action, "remove_listing_ad");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
