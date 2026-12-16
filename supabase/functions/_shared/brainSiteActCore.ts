/**
 * KK Brain site pod (brain/17-site-pod phase 7): site fire-sale + site-only backorder flag acts.
 *
 * Admin-only modes on brain-ebay-pulse, dispatched BEFORE runAllSensors:
 *   - site_fire_sale_preview  read-only: soft bar check, existing fire sales, gate verdict, row it would insert
 *   - site_fire_sale_confirm  one product-scoped promotions row (percentage, default 20% / 14 days) only when
 *                             the ~$2 soft bar still clears, then a decision row (approved -> acted)
 *   - site_fire_sale_undo     promotions.is_active = false, decision acted -> reverted
 *   - site_backorder_flag     products.site_only_backorder on/off; on refuses while an eBay or Amazon listing
 *                             is live (ending a listing is human)
 *
 * Admin JWT only: cron-secret and service-key callers are refused. Writes fail closed when brain_settings
 * (kill switch / act_type_enabled / daily_caps) cannot be read. No Stripe, no eBay or Amazon calls, no email
 * or push, no eBay markdown columns, never creates direct15, never ends a listing.
 * Pure module: zero Deno, zero URL imports, zero node: imports. The client and log/governor helpers are injected.
 */

import type { DecisionInsert, DecisionStatus } from "./brainLogCore.ts";
import { checkActGate, easternDayStartIso, type GovernorState, hasGlobalCap } from "./brainGovernorCore.ts";
import { FIRE_SALE_DEFAULT_DAYS, FIRE_SALE_DEFAULT_PCT, fireSaleProfitCents, SITE_SOFT_PROFIT_CENTS } from "./brainSiteSensors.ts";
import { conservativeLabelUsd, conservativeLandedUsd } from "./brainPriceFloor.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

export const SITE_ACT_MODES = [
  "site_fire_sale_preview",
  "site_fire_sale_confirm",
  "site_fire_sale_undo",
  "site_backorder_flag",
] as const;
export type SiteActMode = (typeof SITE_ACT_MODES)[number];

/** brain_settings act_type_enabled / daily_caps keys (Justin enables these; missing => refused). */
export const SITE_FIRE_SALE_ACT = "site_fire_sale";
export const SITE_BACKORDER_ACT = "site_backorder_flag";
export const FIRE_SALE_CODE_PREFIX = "FIRE-";
export const FIRE_SALE_PCT_MIN = 5;
export const FIRE_SALE_PCT_MAX = 50;
export const FIRE_SALE_DAYS_MIN = 1;
export const FIRE_SALE_DAYS_MAX = 30;
export const SITE_ACT_ACTOR = "site_pod";
export const FIRE_SALE_LEVER = "promo";
export const BACKORDER_FLAG_LEVER = "qty";
export const ENDING_IS_HUMAN =
  "Ending a marketplace listing is human: end it yourself in eBay / Amazon, then flag the SKU again.";

export function isSiteActMode(m: unknown): m is SiteActMode {
  return typeof m === "string" && (SITE_ACT_MODES as readonly string[]).includes(m);
}

export type SiteActDeps = {
  loadGovernorState: (sb: Sb, now?: Date) => Promise<GovernorState>;
  insertDecision: (sb: Sb, input: DecisionInsert) => Promise<{ id: string; created: boolean }>;
  transitionDecision: (
    sb: Sb,
    id: string,
    to: DecisionStatus,
    note: string | null,
    extra?: { metrics_after?: Record<string, unknown>; metrics_before?: Record<string, unknown> },
  ) => Promise<unknown>;
};

export type SiteActContext = {
  isCron: boolean;
  adminUserId: string | null;
  body: Record<string, unknown>;
  deps: SiteActDeps;
  now?: Date;
};

export type SiteActResult = { http: number; body: Record<string, unknown> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[A-Za-z0-9_-]{1,40}$/;

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function done(mode: SiteActMode, http: number, body: Record<string, unknown>): SiteActResult {
  return { http, body: { ok: http >= 200 && http < 300, mode, ...body } };
}

function refuse(mode: SiteActMode, http: number, error: string, message: string, extra: Record<string, unknown> = {}): SiteActResult {
  return { http, body: { ok: false, mode, error, message, ...extra, written: 0 } };
}

/** Cron secret, service key (no user id), or a missing user => refused. */
export function siteActAuthRefusal(isCron: boolean, adminUserId: string | null | undefined): string | null {
  if (isCron) return "site_act_requires_admin_jwt";
  if (!adminUserId || !String(adminUserId).trim()) return "site_act_requires_admin_jwt";
  return null;
}

export type ProductRef = { id?: string; code?: string };

export function parseProductRef(body: Record<string, unknown>): ProductRef | null {
  const id = typeof body.product_id === "string" ? body.product_id.trim() : "";
  if (id) return UUID_RE.test(id) ? { id } : null;
  const code = typeof body.product_code === "string" ? body.product_code.trim() : "";
  if (code) return CODE_RE.test(code) ? { code } : null;
  return null;
}

function parseIntIn(v: unknown, dflt: number, min: number, max: number): number | null {
  if (v === undefined || v === null || v === "") return dflt;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function parsePct(v: unknown): number | null {
  return parseIntIn(v, FIRE_SALE_DEFAULT_PCT, FIRE_SALE_PCT_MIN, FIRE_SALE_PCT_MAX);
}

export function parseDays(v: unknown): number | null {
  return parseIntIn(v, FIRE_SALE_DEFAULT_DAYS, FIRE_SALE_DAYS_MIN, FIRE_SALE_DAYS_MAX);
}

export function fireSaleCode(productCode: unknown, now: Date): string {
  const base = String(productCode ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16) || "SKU";
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, "");
  const tail = now.getTime().toString(36).slice(-4).toUpperCase();
  return FIRE_SALE_CODE_PREFIX + base + "-" + stamp + "-" + tail;
}

export type ProductRow = {
  id: string;
  code?: string | null;
  name?: string | null;
  price?: unknown;
  unit_cost?: unknown;
  weight_g?: unknown;
  is_active?: boolean | null;
  product_variants?: { stock?: unknown; is_active?: boolean | null; unit_cost_override_cents?: unknown; weight_g_override?: unknown }[] | null;
};

export function activeSiteStock(p: ProductRow): number {
  let s = 0;
  for (const v of p.product_variants || []) {
    if (v?.is_active === false) continue;
    const n = num(v?.stock);
    if (n != null && n > 0) s += n;
  }
  return s;
}

/** The one promotions row a confirm writes. Product scope only; never direct15, never Stripe. */
export function buildFireSalePromotion(input: {
  product: ProductRow;
  pct: number;
  days: number;
  now: Date;
  adminUserId: string | null;
}): Record<string, unknown> {
  const { product, pct, days, now } = input;
  const end = new Date(now.getTime() + days * 86400000);
  const label = String(product.code || product.name || product.id);
  return {
    name: "Fire sale " + pct + "% - " + label,
    code: fireSaleCode(product.code || product.id, now),
    description: "Site-only fire sale: " + pct + "% off for " + days + " days (Brain site pod, Justin confirmed).",
    type: "percentage",
    value: pct,
    scope_type: "product",
    scope_data: [product.id],
    min_order_amount: 0,
    usage_limit: null,
    start_date: now.toISOString(),
    end_date: end.toISOString(),
    is_active: true,
    is_public: true,
    // Plan 58 phase 5: auto-applied (no code typed) so the grid / cart show the drop; FIRE- code stays the tag.
    requires_code: false,
    created_by: input.adminUserId && UUID_RE.test(input.adminUserId) ? input.adminUserId : null,
  };
}

export type FireSaleCheck = {
  clears: boolean;
  reason: "ok" | "product_inactive" | "no_site_stock" | "profit_unknown" | "soft_bar_not_cleared";
  profit_after_cents: number | null;
  soft_bar_cents: number;
  stock: number;
  message: string;
};

/** $2 bar after the discount (price - landed CPI - card fee - label), plus active product with site stock. */
export function evaluateFireSale(product: ProductRow, pct: number): FireSaleCheck {
  const stock = activeSiteStock(product);
  const labelUsd = conservativeLabelUsd(product.weight_g);
  const profit = labelUsd == null ? null : fireSaleProfitCents(product.price, conservativeLandedUsd(product, product.product_variants), pct, labelUsd);
  const base = { profit_after_cents: profit, soft_bar_cents: SITE_SOFT_PROFIT_CENTS, stock };
  if (product.is_active === false) return { ...base, clears: false, reason: "product_inactive", message: "Product is inactive on the site." };
  if (stock <= 0) return { ...base, clears: false, reason: "no_site_stock", message: "No active site stock to sell." };
  if (profit == null) {
    return { ...base, clears: false, reason: "profit_unknown", message: "Price, unit_cost, or label is missing, so the $2 bar cannot be checked." };
  }
  if (profit < SITE_SOFT_PROFIT_CENTS) {
    return {
      ...base,
      clears: false,
      reason: "soft_bar_not_cleared",
      message: "After " + pct + "% off this nets ~" + (profit / 100).toFixed(2) + " USD per sale, under the ~$2 soft bar.",
    };
  }
  return { ...base, clears: true, reason: "ok", message: "Clears the ~$2 soft bar after " + pct + "% off." };
}

export type FlagOnCheck = {
  ok: boolean;
  reason: "ok" | "marketplace_read_failed" | "ebay_listing_active" | "amazon_listing_active";
  message: string;
};

/** Flag-on refuses while eBay or Amazon is live (or unreadable). It never ends a listing. */
export function decideFlagOn(input: {
  ebayReadOk: boolean;
  ebayStatus: unknown;
  amazonRows: { amazon_listing_id?: unknown }[] | null;
}): FlagOnCheck {
  if (!input.ebayReadOk || input.amazonRows === null) {
    return { ok: false, reason: "marketplace_read_failed", message: "Could not confirm eBay / Amazon listing state, so the flag was not set." };
  }
  if (String(input.ebayStatus ?? "").toLowerCase() === "active") {
    return { ok: false, reason: "ebay_listing_active", message: "eBay listing is active. " + ENDING_IS_HUMAN };
  }
  const live = input.amazonRows.filter((r) => String(r?.amazon_listing_id ?? "").trim() !== "");
  if (live.length > 0) {
    return { ok: false, reason: "amazon_listing_active", message: "Amazon listing exists (" + live.length + "). " + ENDING_IS_HUMAN };
  }
  return { ok: true, reason: "ok", message: "No live eBay or Amazon listing." };
}

/** Today's (ET) site acts of this type from brain_decisions; null on any read error (gate refuses). */
async function countSiteActsToday(sb: Sb, actType: string, state: GovernorState, now: Date): Promise<{ used: number; globalUsed: number | null } | null> {
  const start = easternDayStartIso(now);
  try {
    const r = await sb
      .from("brain_decisions")
      .select("id", { count: "exact", head: true })
      .contains("policy_flags", { site_act: actType })
      .in("status", ["acted", "reverted"])
      .gte("ts", start);
    if (r.error) return null;
    const used = Number(r.count ?? 0);
    if (!hasGlobalCap(state)) return { used, globalUsed: null };
    const g = await sb
      .from("brain_act_log")
      .select("id", { count: "exact", head: true })
      .in("status", ["applied", "undone"])
      .gte("created_at", start);
    if (g.error) return null;
    return { used, globalUsed: Number(g.count ?? 0) + used };
  } catch {
    return null;
  }
}

async function loadState(sb: Sb, deps: SiteActDeps, now: Date): Promise<GovernorState | null> {
  try {
    return await deps.loadGovernorState(sb, now);
  } catch {
    return null;
  }
}

async function gateFor(sb: Sb, deps: SiteActDeps, actType: string, now: Date) {
  const state = await loadState(sb, deps, now);
  const counts = state && state.settingsReadable ? await countSiteActsToday(sb, actType, state, now) : null;
  return checkActGate(state, actType, counts);
}

const FIRE_PRODUCT_COLS = "id, code, name, price, unit_cost, weight_g, is_active, product_variants(stock, is_active, unit_cost_override_cents, weight_g_override)";
const FLAG_PRODUCT_COLS = "id, code, name, ebay_status, site_only_backorder";

async function loadProduct(sb: Sb, ref: ProductRef, cols: string): Promise<{ ok: true; row: Record<string, unknown> | null } | { ok: false; error: string }> {
  try {
    let q = sb.from("products").select(cols);
    q = ref.id ? q.eq("id", ref.id) : q.eq("code", ref.code);
    const { data, error } = await q.maybeSingle();
    if (error) return { ok: false, error: errText(error) };
    return { ok: true, row: (data as Record<string, unknown> | null) ?? null };
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
}

async function activeFireSalesFor(sb: Sb, productId: string): Promise<{ ok: true; rows: Record<string, unknown>[] } | { ok: false; error: string }> {
  try {
    const { data, error } = await sb
      .from("promotions")
      .select("id, code, scope_data, is_active, start_date, end_date")
      .eq("is_active", true)
      .ilike("code", FIRE_SALE_CODE_PREFIX + "%")
      .limit(500);
    if (error) return { ok: false, error: errText(error) };
    const rows = ((data as Record<string, unknown>[] | null) || []).filter((r) => Array.isArray(r.scope_data) && (r.scope_data as unknown[]).includes(productId));
    return { ok: true, rows };
  } catch (e) {
    return { ok: false, error: errText(e) };
  }
}

function gateBody(g: ReturnType<typeof checkActGate>): Record<string, unknown> {
  return g.ok ? { ok: true, remaining: g.remaining, cap: g.cap, used: g.used } : { ok: false, code: g.code, message: g.message };
}

async function fireSale(sb: Sb, mode: SiteActMode, ctx: SiteActContext, now: Date): Promise<SiteActResult> {
  const ref = parseProductRef(ctx.body);
  if (!ref) return refuse(mode, 400, "invalid_product", "Send product_id (uuid) or product_code.");
  const pct = parsePct(ctx.body.pct);
  const days = parseDays(ctx.body.days);
  if (pct == null) return refuse(mode, 400, "invalid_pct", "pct must be a whole number " + FIRE_SALE_PCT_MIN + "-" + FIRE_SALE_PCT_MAX + ".");
  if (days == null) return refuse(mode, 400, "invalid_days", "days must be a whole number " + FIRE_SALE_DAYS_MIN + "-" + FIRE_SALE_DAYS_MAX + ".");

  const loaded = await loadProduct(sb, ref, FIRE_PRODUCT_COLS);
  if (!loaded.ok) return refuse(mode, 500, "product_read_failed", loaded.error);
  if (!loaded.row) return refuse(mode, 404, "product_not_found", "No product for that id / code.");
  const product = loaded.row as unknown as ProductRow;
  const check = evaluateFireSale(product, pct);
  const active = await activeFireSalesFor(sb, product.id);
  const productOut = { id: product.id, code: product.code ?? null, name: product.name ?? null, price: product.price ?? null, unit_cost: product.unit_cost ?? null };

  if (mode === "site_fire_sale_preview") {
    const gate = await gateFor(sb, ctx.deps, SITE_FIRE_SALE_ACT, now);
    return done(mode, 200, {
      preview_only: true,
      product: productOut,
      pct,
      days,
      check,
      active_fire_sales: active.ok ? active.rows.map((r) => ({ id: r.id, code: r.code, end_date: r.end_date })) : null,
      active_read_error: active.ok ? null : active.error,
      gate: gateBody(gate),
      would_insert: check.clears ? buildFireSalePromotion({ product, pct, days, now, adminUserId: ctx.adminUserId }) : null,
      written: 0,
    });
  }

  // confirm
  const gate = await gateFor(sb, ctx.deps, SITE_FIRE_SALE_ACT, now);
  if (!gate.ok) return refuse(mode, 409, gate.code, gate.message, { gate: gateBody(gate) });
  if (!check.clears) return refuse(mode, 409, check.reason, check.message, { check, product: productOut });
  if (!active.ok) return refuse(mode, 500, "promotions_read_failed", active.error);
  if (active.rows.length > 0) {
    return refuse(mode, 409, "fire_sale_already_active", "This SKU already has an active fire sale. Undo it first.", {
      active_fire_sales: active.rows.map((r) => ({ id: r.id, code: r.code })),
    });
  }

  const promo = buildFireSalePromotion({ product, pct, days, now, adminUserId: ctx.adminUserId });
  let promoId = "";
  try {
    const { data, error } = await sb.from("promotions").insert(promo).select("id, code").single();
    if (error || !data) return refuse(mode, 500, "promotion_insert_failed", errText(error));
    promoId = String((data as { id: unknown }).id);
  } catch (e) {
    return refuse(mode, 500, "promotion_insert_failed", errText(e));
  }

  const isTest = ctx.body.is_test === true;
  const decision: DecisionInsert = {
    actor: SITE_ACT_ACTOR,
    lever: FIRE_SALE_LEVER,
    usage_class: "light",
    status: "approved",
    sku: product.code ? String(product.code) : null,
    platform: "site",
    proposal: "Site-only fire sale " + pct + "% for " + days + " days on " + String(product.code || product.id) + " (promotions " + String(promo.code) + ").",
    rationale: check.message + " Justin confirmed in the Brain Site panel.",
    metrics_before: { price: product.price ?? null, unit_cost: product.unit_cost ?? null, profit_after_cents: check.profit_after_cents, stock: check.stock },
    policy_flags: {
      site_act: SITE_FIRE_SALE_ACT,
      promotion_id: promoId,
      promotion_code: promo.code,
      pct,
      days,
      soft_bar_cents: SITE_SOFT_PROFIT_CENTS,
      admin_user_id: ctx.adminUserId,
      ...(isTest ? { is_test: true } : {}),
    },
    dedupe_key: "site_fire_sale:" + product.id + ":" + String(promo.code),
    is_test: isTest,
  };
  let decisionId = "";
  try {
    decisionId = (await ctx.deps.insertDecision(sb, decision)).id;
  } catch (e) {
    // Roll back: no promotion without a decision row.
    let rolledBack = false;
    try {
      const r = await sb.from("promotions").update({ is_active: false, updated_at: now.toISOString() }).eq("id", promoId).select("id");
      rolledBack = !r.error;
    } catch { /* reported below */ }
    return { http: 500, body: { ok: false, mode, error: "decision_failed", message: errText(e), promotion_id: promoId, rolled_back: rolledBack, written: 1 } };
  }
  let transitionError: string | null = null;
  try {
    await ctx.deps.transitionDecision(sb, decisionId, "acted", "site fire sale live: promotions " + promoId, {
      metrics_after: { promotion_id: promoId, promotion_code: promo.code, start_date: promo.start_date, end_date: promo.end_date },
    });
  } catch (e) {
    transitionError = errText(e);
  }
  return done(mode, 200, {
    product: productOut,
    promotion_id: promoId,
    promotion_code: promo.code,
    pct,
    days,
    start_date: promo.start_date,
    end_date: promo.end_date,
    decision_id: decisionId,
    transition_error: transitionError,
    written: 2,
  });
}

async function fireSaleUndo(sb: Sb, mode: SiteActMode, ctx: SiteActContext, now: Date): Promise<SiteActResult> {
  const pid = typeof ctx.body.promotion_id === "string" ? ctx.body.promotion_id.trim() : "";
  if (!UUID_RE.test(pid)) return refuse(mode, 400, "invalid_promotion", "Send promotion_id (uuid).");
  const state = await loadState(sb, ctx.deps, now);
  if (!state || !state.settingsReadable) {
    return refuse(mode, 409, "settings_unavailable", "Brain settings are unreadable, so every act is refused" + (state?.error ? " (" + state.error + ")" : "") + ".");
  }
  let promo: Record<string, unknown> | null = null;
  try {
    const { data, error } = await sb.from("promotions").select("id, code, is_active").eq("id", pid).maybeSingle();
    if (error) return refuse(mode, 500, "promotion_read_failed", errText(error));
    promo = (data as Record<string, unknown> | null) ?? null;
  } catch (e) {
    return refuse(mode, 500, "promotion_read_failed", errText(e));
  }
  if (!promo) return refuse(mode, 404, "promotion_not_found", "No promotion with that id.");
  if (!String(promo.code ?? "").toUpperCase().startsWith(FIRE_SALE_CODE_PREFIX)) {
    return refuse(mode, 409, "not_site_fire_sale", "Only Brain site fire-sale promotions (" + FIRE_SALE_CODE_PREFIX + "*) can be undone here.");
  }
  if (promo.is_active === false) return done(mode, 200, { promotion_id: pid, already_inactive: true, written: 0 });
  try {
    const r = await sb.from("promotions").update({ is_active: false, updated_at: now.toISOString() }).eq("id", pid).select("id, is_active");
    if (r.error) return refuse(mode, 500, "promotion_update_failed", errText(r.error));
  } catch (e) {
    return refuse(mode, 500, "promotion_update_failed", errText(e));
  }
  const reverted: string[] = [];
  let decisionError: string | null = null;
  try {
    const { data, error } = await sb.from("brain_decisions").select("id, status").contains("policy_flags", { promotion_id: pid }).limit(5);
    if (error) decisionError = errText(error);
    for (const d of ((data as { id: string; status: string }[] | null) || [])) {
      if (d.status !== "acted") continue;
      try {
        await ctx.deps.transitionDecision(sb, d.id, "reverted", "site fire sale undone: promotions " + pid + " is_active false", {
          metrics_after: { promotion_id: pid, is_active: false, undone_at: now.toISOString() },
        });
        reverted.push(d.id);
      } catch (e) {
        decisionError = errText(e);
      }
    }
  } catch (e) {
    decisionError = errText(e);
  }
  return done(mode, 200, { promotion_id: pid, is_active: false, decisions_reverted: reverted, decision_error: decisionError, written: 1 });
}

async function backorderFlag(sb: Sb, mode: SiteActMode, ctx: SiteActContext, now: Date): Promise<SiteActResult> {
  const ref = parseProductRef(ctx.body);
  if (!ref) return refuse(mode, 400, "invalid_product", "Send product_id (uuid) or product_code.");
  if (typeof ctx.body.on !== "boolean") return refuse(mode, 400, "invalid_on", "Send on: true (flag) or on: false (clear).");
  const on = ctx.body.on;

  if (on) {
    const gate = await gateFor(sb, ctx.deps, SITE_BACKORDER_ACT, now);
    if (!gate.ok) return refuse(mode, 409, gate.code, gate.message, { gate: gateBody(gate) });
  } else {
    const state = await loadState(sb, ctx.deps, now);
    if (!state || !state.settingsReadable) {
      return refuse(mode, 409, "settings_unavailable", "Brain settings are unreadable, so every act is refused" + (state?.error ? " (" + state.error + ")" : "") + ".");
    }
  }

  const loaded = await loadProduct(sb, ref, FLAG_PRODUCT_COLS);
  if (!loaded.ok) {
    return refuse(mode, 409, "flag_unreadable", "site_only_backorder could not be read (column not applied yet?), so nothing was changed: " + loaded.error);
  }
  if (!loaded.row) return refuse(mode, 404, "product_not_found", "No product for that id / code.");
  const p = loaded.row;
  const productId = String(p.id);
  const current = p.site_only_backorder;
  if (typeof current !== "boolean") return refuse(mode, 409, "flag_unreadable", "site_only_backorder is not readable for this SKU, so nothing was changed.");
  const productOut = { id: productId, code: p.code ?? null, name: p.name ?? null };
  if (current === on) return done(mode, 200, { product: productOut, site_only_backorder: on, no_change: true, written: 0 });

  if (on) {
    let amazonRows: { amazon_listing_id?: unknown }[] | null = null;
    try {
      const { data, error } = await sb
        .from("v_inventory_channel_sync_candidates")
        .select("product_id, amazon_listing_id, amazon_sync_action")
        .eq("product_id", productId)
        .limit(500);
      amazonRows = error ? null : ((data as { amazon_listing_id?: unknown }[] | null) || []);
    } catch {
      amazonRows = null;
    }
    const mk = decideFlagOn({ ebayReadOk: true, ebayStatus: p.ebay_status, amazonRows });
    if (!mk.ok) return refuse(mode, 409, mk.reason, mk.message, { product: productOut, ending_is_human: true });
  }

  try {
    const r = await sb.from("products").update({ site_only_backorder: on }).eq("id", productId).select("id, site_only_backorder");
    if (r.error) return refuse(mode, 500, "flag_update_failed", errText(r.error));
  } catch (e) {
    return refuse(mode, 500, "flag_update_failed", errText(e));
  }

  const isTest = ctx.body.is_test === true;
  const decision: DecisionInsert = {
    actor: SITE_ACT_ACTOR,
    lever: BACKORDER_FLAG_LEVER,
    usage_class: "light",
    status: "approved",
    sku: p.code ? String(p.code) : null,
    platform: "site",
    proposal: (on ? "Flag " : "Clear ") + String(p.code || productId) + " site-only backorder (hack-order SKUs stay KK site only).",
    rationale: on ? "Justin flagged it; no live eBay or Amazon listing. Marketplace relist and qty raises are now refused." : "Justin cleared the flag.",
    metrics_before: { site_only_backorder: current, ebay_status: p.ebay_status ?? null },
    policy_flags: { site_act: SITE_BACKORDER_ACT, product_id: productId, on, admin_user_id: ctx.adminUserId, ...(isTest ? { is_test: true } : {}) },
    dedupe_key: "site_backorder_flag:" + productId + ":" + (on ? "on" : "off") + ":" + now.toISOString(),
    is_test: isTest,
  };
  let decisionId = "";
  try {
    decisionId = (await ctx.deps.insertDecision(sb, decision)).id;
  } catch (e) {
    let rolledBack = false;
    try {
      const r = await sb.from("products").update({ site_only_backorder: current }).eq("id", productId).select("id");
      rolledBack = !r.error;
    } catch { /* reported below */ }
    return { http: 500, body: { ok: false, mode, error: "decision_failed", message: errText(e), product: productOut, rolled_back: rolledBack, written: 1 } };
  }
  let transitionError: string | null = null;
  try {
    await ctx.deps.transitionDecision(sb, decisionId, "acted", "site_only_backorder " + (on ? "on" : "off") + " for " + productId, {
      metrics_after: { site_only_backorder: on },
    });
  } catch (e) {
    transitionError = errText(e);
  }
  return done(mode, 200, { product: productOut, site_only_backorder: on, decision_id: decisionId, transition_error: transitionError, written: 2 });
}

/** Entry point for brain-ebay-pulse. Never throws. */
export async function runSiteAct(sb: Sb, mode: SiteActMode, ctx: SiteActContext): Promise<SiteActResult> {
  const authErr = siteActAuthRefusal(ctx.isCron, ctx.adminUserId);
  if (authErr) return refuse(mode, 403, authErr, "Site acts need a signed-in admin (cron and service key are refused).");
  const now = ctx.now ?? new Date();
  try {
    if (mode === "site_fire_sale_preview" || mode === "site_fire_sale_confirm") return await fireSale(sb, mode, ctx, now);
    if (mode === "site_fire_sale_undo") return await fireSaleUndo(sb, mode, ctx, now);
    if (mode === "site_backorder_flag") return await backorderFlag(sb, mode, ctx, now);
    return refuse(mode, 400, "unknown_site_mode", "Unknown site act mode.");
  } catch (e) {
    return refuse(mode, 500, "site_act_failed", errText(e));
  }
}
