/**
 * KK Brain plan 58 phase 5: automatic site fire sales on the one promo store (public.promotions).
 *
 * Merge (Justin, 2026-12-14 t197u): `promotions` is the single source of truth, pages/admin/promotions.html
 * stays the manual page, and Brain fire sales write the same table tagged `FIRE-` (code prefix, plus
 * campaign_tag = 'brain_fire_sale' once migration 20270243 is applied) and show read-only on that page.
 *
 * Rules (hard): at most 2 live Brain fire sales; 20% off for 14 days; product scope, site only; the product has
 * 0 site sales in 30 days and plenty of stock (>= 5 units and >= 60 days of cover at the 90-day all-channel
 * rate); never stacked (no other live auto promo at any scope, and no other live product-scoped promo, covers
 * the product); clears the ~$2 plan 17 soft bar after the discount; skips frozen coins, products with an open
 * experiment, and products that had a Brain fire sale in the last 60 days. Rows are auto-applied
 * (requires_code = false) so the grid / cart actually show the price drop.
 *
 * Logging + undo: one brain_decisions row per fire sale (actor site_pod, approved -> acted, policy_flags.site_act
 * = site_fire_sale, auto = true), the same shape as the plan 17 confirm, so the existing admin
 * `site_fire_sale_undo` mode (is_active = false, decision -> reverted) undoes it. Never deletes a promo row.
 *
 * Runs only when acts_enabled, act_type_enabled.site_fire_sale and act_type_enabled.site_fire_sale_auto are all
 * true (fail closed) and the site_fire_sale daily cap allows it. No Stripe, no eBay/Amazon, no email/SMS/push.
 * Pure module: zero Deno, zero URL imports, zero node: imports. Client + log/governor helpers are injected.
 */

import type { DecisionInsert } from "./brainLogCore.ts";
import { checkActGate, easternDayStartIso, type GovernorState, hasGlobalCap } from "./brainGovernorCore.ts";
import { isFrozenCoin } from "./brainReviveCore.ts";
import { isSiteSession, SITE_SOFT_PROFIT_CENTS } from "./brainSiteSensors.ts";
import {
  activeSiteStock,
  buildFireSalePromotion,
  evaluateFireSale,
  FIRE_SALE_CODE_PREFIX,
  FIRE_SALE_LEVER,
  type ProductRow,
  SITE_ACT_ACTOR,
  SITE_FIRE_SALE_ACT,
  type SiteActDeps,
} from "./brainSiteActCore.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

export const AUTO_FIRE_MAX_ACTIVE = 2;
export const AUTO_FIRE_PCT = 20;
export const AUTO_FIRE_DAYS = 14;
export const AUTO_FIRE_MIN_STOCK = 5;
export const AUTO_FIRE_MIN_COVER_DAYS = 60;
export const AUTO_FIRE_COOLDOWN_DAYS = 60;
export const AUTO_FIRE_SALES_WINDOW_DAYS = 30;
export const AUTO_FIRE_COVER_WINDOW_DAYS = 90;
export const FIRE_CAMPAIGN_TAG = "brain_fire_sale";
export const AUTO_FIRE_FLAG = "site_fire_sale_auto";

const DAY_MS = 86400000;

export type PromoRow = {
  id?: string | null;
  name?: string | null;
  code?: string | null;
  scope_type?: string | null;
  scope_data?: unknown;
  is_active?: boolean | null;
  start_date?: string | null;
  end_date?: string | null;
  requires_code?: boolean | null;
  created_at?: string | null;
  campaign_tag?: string | null;
};

export type FireProduct = ProductRow & { category_id?: string | null };

export type FireCandidate = {
  product: FireProduct;
  site_units_30d: number;
  units_90d: number;
  open_experiment: boolean;
  last_fire_at: string | null;
};

export type FirePick = {
  product_id: string;
  code: string;
  name: string | null;
  stock: number;
  site_units_30d: number;
  units_90d: number;
  cover_days: number | null;
  price: number | null;
  profit_after_cents: number | null;
  reason: string;
};

export type FireSkip = { code: string; reason: string; detail?: string };

export type FirePlan = {
  active_brain_fire_sales: number;
  active_ids: string[];
  slots: number;
  picks: FirePick[];
  skips: FireSkip[];
};

const upper = (v: unknown) => String(v ?? "").trim().toUpperCase();
const tMs = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
};

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

/** Brain-made fire sale: FIRE- code or name prefix, or the campaign tag. */
export function isBrainFireSale(p: PromoRow | null | undefined): boolean {
  if (!p) return false;
  if (p.campaign_tag === FIRE_CAMPAIGN_TAG) return true;
  return upper(p.code).startsWith(FIRE_SALE_CODE_PREFIX) || upper(p.name).startsWith(FIRE_SALE_CODE_PREFIX);
}

/** is_active and inside its date window right now. */
export function isLiveNow(p: PromoRow, now: Date): boolean {
  if (p.is_active !== true) return false;
  const s = tMs(p.start_date), e = tMs(p.end_date), n = now.getTime();
  if (s !== null && s > n) return false;
  if (e !== null && e <= n) return false;
  return true;
}

/** Auto-applied (no code typed): explicit requires_code wins, else no code => auto (promoUtils rule). */
export function isAutoPromo(p: PromoRow): boolean {
  if (typeof p.requires_code === "boolean") return !p.requires_code;
  return String(p.code ?? "").trim() === "";
}

function scopeIds(p: PromoRow): string[] {
  return Array.isArray(p.scope_data) ? (p.scope_data as unknown[]).map((x) => String(x)) : [];
}

export function promoCoversProduct(p: PromoRow, product: { id: string; category_id?: string | null }): boolean {
  const st = String(p.scope_type ?? "").toLowerCase();
  if (st === "all") return true;
  if (st === "product") return scopeIds(p).includes(String(product.id));
  if (st === "category") return !!product.category_id && scopeIds(p).includes(String(product.category_id));
  return false;
}

/**
 * Live promos a fire sale would stack with: any auto promo covering the product (any scope) or any
 * product-scoped promo on it (code or not). Site-wide / category coupon codes (SMS, VIP) do not block;
 * coupon + auto stacking at checkout is existing behavior (AUDIT.md conflict 2).
 */
export function stackingPromos(promos: PromoRow[], product: { id: string; category_id?: string | null }, now: Date): PromoRow[] {
  return promos.filter((p) => {
    if (!isLiveNow(p, now) || !promoCoversProduct(p, product)) return false;
    return isAutoPromo(p) || String(p.scope_type ?? "").toLowerCase() === "product";
  });
}

/** Days of cover at the 90-day all-channel rate; null = no sales in 90 days (unbounded cover). */
export function coverDays(stock: number, units90: number): number | null {
  if (!(units90 > 0)) return null;
  return Math.round((stock / (units90 / AUTO_FIRE_COVER_WINDOW_DAYS)) * 10) / 10;
}

function usd(cents: number): string {
  return "$" + (cents / 100).toFixed(2);
}

export function fireReasonText(p: { code: string; stock: number; cover_days: number | null; profit_after_cents: number | null }): string {
  return AUTO_FIRE_PCT + "% off " + p.code + " on the site for " + AUTO_FIRE_DAYS + " days: no site sales in " +
    AUTO_FIRE_SALES_WINDOW_DAYS + " days, " + p.stock + " in stock (" +
    (p.cover_days === null ? "no sales in 90 days" : p.cover_days + " days of cover") + ")" +
    (p.profit_after_cents !== null ? ", still nets ~" + usd(p.profit_after_cents) + " per sale" : "") + ".";
}

/** Pure planner: which products get an automatic fire sale this pass (at most the open slots). */
export function planAutoFireSales(input: { candidates: FireCandidate[]; promos: PromoRow[]; now: Date; maxActive?: number }): FirePlan {
  const { candidates, promos, now } = input;
  const maxActive = input.maxActive ?? AUTO_FIRE_MAX_ACTIVE;
  const active = promos.filter((p) => isBrainFireSale(p) && isLiveNow(p, now));
  const slots = Math.max(0, maxActive - active.length);
  const eligible: FirePick[] = [];
  const skips: FireSkip[] = [];
  for (const c of candidates) {
    const p = c.product;
    const code = String(p.code || p.id);
    const skip = (reason: string, detail?: string) => skips.push(detail ? { code, reason, detail } : { code, reason });
    if (p.is_active === false) { skip("product_inactive"); continue; }
    if (isFrozenCoin(code)) { skip("frozen_coin"); continue; }
    if (c.site_units_30d > 0) { skip("site_sales_30d", c.site_units_30d + " site units in 30 days"); continue; }
    const stock = activeSiteStock(p);
    if (stock < AUTO_FIRE_MIN_STOCK) { skip("stock_below_min", "stock " + stock + " < " + AUTO_FIRE_MIN_STOCK); continue; }
    const cover = coverDays(stock, c.units_90d);
    if (cover !== null && cover < AUTO_FIRE_MIN_COVER_DAYS) { skip("cover_too_short", cover + " days < " + AUTO_FIRE_MIN_COVER_DAYS); continue; }
    const check = evaluateFireSale(p, AUTO_FIRE_PCT);
    if (!check.clears) { skip(check.reason, check.message); continue; }
    const stack = stackingPromos(promos, p, now);
    if (stack.some(isBrainFireSale)) { skip("fire_sale_already_active"); continue; }
    if (stack.length) { skip("stacked_promo", stack.map((s) => String(s.name || s.code || s.id)).slice(0, 3).join(", ")); continue; }
    const last = tMs(c.last_fire_at);
    if (last !== null && now.getTime() - last < AUTO_FIRE_COOLDOWN_DAYS * DAY_MS) { skip("fire_sale_cooldown", "last " + String(c.last_fire_at).slice(0, 10)); continue; }
    if (c.open_experiment) { skip("open_experiment"); continue; }
    const pick: FirePick = {
      product_id: String(p.id),
      code,
      name: p.name ?? null,
      stock,
      site_units_30d: c.site_units_30d,
      units_90d: c.units_90d,
      cover_days: cover,
      price: p.price == null ? null : Number(p.price),
      profit_after_cents: check.profit_after_cents,
      reason: "",
    };
    pick.reason = fireReasonText(pick);
    eligible.push(pick);
  }
  // Most stuck stock first, then the most profit left after the discount, then code (deterministic).
  eligible.sort((a, b) => b.stock - a.stock || (b.profit_after_cents ?? 0) - (a.profit_after_cents ?? 0) || a.code.localeCompare(b.code));
  const picks = eligible.slice(0, slots);
  for (const e of eligible.slice(slots)) skips.push({ code: e.code, reason: "over_cap", detail: "eligible; cap " + maxActive + " active" });
  return { active_brain_fire_sales: active.length, active_ids: active.map((a) => String(a.id ?? "")), slots, picks, skips };
}

/** The promotions row an automatic fire sale writes (product scope, 20% / 14 days, auto-applied). */
export function buildAutoFireSaleRow(product: FireProduct, now: Date, opts: { campaignCols: boolean }): Record<string, unknown> {
  const row = buildFireSalePromotion({ product, pct: AUTO_FIRE_PCT, days: AUTO_FIRE_DAYS, now, adminUserId: null });
  row.description = "Brain auto fire sale: " + AUTO_FIRE_PCT + "% off for " + AUTO_FIRE_DAYS +
    " days (no site sales in " + AUTO_FIRE_SALES_WINDOW_DAYS + " days, plenty of stock). Read-only here; undo in the Brain.";
  row.requires_code = false;
  if (opts.campaignCols) {
    row.campaign_tag = FIRE_CAMPAIGN_TAG;
    row.campaign_id = null; // plan 59 campaigns fill this later
  }
  return row;
}

export function autoFireDecision(pick: FirePick, promo: Record<string, unknown>, promoId: string, isTest: boolean): DecisionInsert {
  return {
    actor: SITE_ACT_ACTOR,
    lever: FIRE_SALE_LEVER,
    usage_class: "light",
    status: "approved",
    sku: pick.code,
    platform: "site",
    proposal: "Site-only fire sale " + AUTO_FIRE_PCT + "% for " + AUTO_FIRE_DAYS + " days on " + pick.code + " (promotions " + String(promo.code) + ").",
    rationale: "Automatic (plan 58): " + pick.reason,
    metrics_before: {
      price: pick.price,
      profit_after_cents: pick.profit_after_cents,
      stock: pick.stock,
      site_units_30d: pick.site_units_30d,
      units_90d: pick.units_90d,
      cover_days: pick.cover_days,
      site_act: SITE_FIRE_SALE_ACT,
    },
    policy_flags: {
      site_act: SITE_FIRE_SALE_ACT,
      auto: true,
      plan: "brain/58",
      promotion_id: promoId,
      promotion_code: promo.code,
      pct: AUTO_FIRE_PCT,
      days: AUTO_FIRE_DAYS,
      soft_bar_cents: SITE_SOFT_PROFIT_CENTS,
      campaign_tag: FIRE_CAMPAIGN_TAG,
      campaign_id: null,
      ...(isTest ? { is_test: true } : {}),
    },
    dedupe_key: "site_fire_sale:" + pick.product_id + ":" + String(promo.code),
    is_test: isTest,
  };
}

/** Column-missing error (campaign_tag / campaign_id before migration 20270243). */
export function isMissingCampaignCol(e: unknown): boolean {
  const code = e && typeof e === "object" && "code" in e ? String((e as { code?: unknown }).code) : "";
  const msg = errText(e).toLowerCase();
  return (code === "42703" || code === "PGRST204" || /column/.test(msg)) && /campaign_(tag|id)/.test(msg);
}

/** Auto flag gate: kill switch + site_fire_sale + site_fire_sale_auto must all be on (fail closed). */
export function autoFlagOn(state: GovernorState | null | undefined): boolean {
  const s = state && state.settingsReadable ? state.settings : null;
  // deno-lint-ignore no-explicit-any
  const ate = (s as any)?.act_type_enabled ?? {};
  return !!s && s.acts_enabled === true && ate[SITE_FIRE_SALE_ACT] === true && ate[AUTO_FIRE_FLAG] === true;
}

export type AutoFireResult = {
  ok: boolean;
  dry_run: boolean;
  enabled: boolean;
  gate: Record<string, unknown>;
  plan: FirePlan | null;
  scanned: number;
  written: { promotion_id: string; promotion_code: unknown; sku: string; decision_id: string | null; campaign_cols: boolean }[];
  errors: string[];
  rows_written: number;
};

async function countToday(sb: Sb, state: GovernorState, now: Date): Promise<{ used: number; globalUsed: number | null } | null> {
  const start = easternDayStartIso(now);
  try {
    const r = await sb.from("brain_decisions").select("id", { count: "exact", head: true })
      .contains("policy_flags", { site_act: SITE_FIRE_SALE_ACT }).in("status", ["acted", "reverted"]).gte("ts", start);
    if (r.error) return null;
    const used = Number(r.count ?? 0);
    if (!hasGlobalCap(state)) return { used, globalUsed: null };
    const g = await sb.from("brain_act_log").select("id", { count: "exact", head: true })
      .in("status", ["applied", "undone"]).gte("created_at", start);
    if (g.error) return null;
    return { used, globalUsed: Number(g.count ?? 0) + used };
  } catch {
    return null;
  }
}

const PRODUCT_COLS = "id, code, name, price, unit_cost, weight_g, is_active, category_id, product_variants(stock, is_active, unit_cost_override_cents, weight_g_override)";
const PROMO_COLS = "id, name, code, scope_type, scope_data, is_active, start_date, end_date, requires_code, created_at";

/** Loads live data, plans, and (not dryRun, gate open) writes up to the open slots. Never throws. */
export async function runAutoFireSales(sb: Sb, deps: SiteActDeps, opts: { dryRun: boolean; now?: Date; isTest?: boolean }): Promise<AutoFireResult> {
  const now = opts.now ?? new Date();
  const out: AutoFireResult = { ok: false, dry_run: opts.dryRun, enabled: false, gate: {}, plan: null, scanned: 0, written: [], errors: [], rows_written: 0 };
  try {
    let state: GovernorState | null = null;
    try { state = await deps.loadGovernorState(sb, now); } catch (e) { out.errors.push("settings: " + errText(e)); }
    const counts = state && state.settingsReadable ? await countToday(sb, state, now) : null;
    const gate = checkActGate(state, SITE_FIRE_SALE_ACT, counts);
    out.enabled = autoFlagOn(state);
    out.gate = gate.ok ? { ok: true, remaining: gate.remaining, cap: gate.cap, used: gate.used, auto_flag: out.enabled } : { ok: false, code: gate.code, message: gate.message, auto_flag: out.enabled };

    const pr = await sb.from("products").select(PRODUCT_COLS).eq("is_active", true).limit(2000);
    if (pr.error) throw new Error("products: " + errText(pr.error));
    const products = (pr.data || []) as FireProduct[];
    out.scanned = products.length;

    const since90 = new Date(now.getTime() - AUTO_FIRE_COVER_WINDOW_DAYS * DAY_MS).toISOString();
    const since30 = now.getTime() - AUTO_FIRE_SALES_WINDOW_DAYS * DAY_MS;
    const li = await sb.from("line_items_raw").select("product_id, quantity, order_date, stripe_checkout_session_id").gte("order_date", since90).limit(20000);
    if (li.error) throw new Error("line_items_raw: " + errText(li.error));
    const site30 = new Map<string, number>(), all90 = new Map<string, number>();
    for (const r of (li.data || []) as Record<string, unknown>[]) {
      const k = upper(r.product_id);
      const q = Number(r.quantity) > 0 ? Number(r.quantity) : 1;
      const t = tMs(r.order_date);
      if (t === null || t < now.getTime() - AUTO_FIRE_COVER_WINDOW_DAYS * DAY_MS) continue;
      all90.set(k, (all90.get(k) ?? 0) + q);
      if (t >= since30 && isSiteSession(r.stripe_checkout_session_id)) site30.set(k, (site30.get(k) ?? 0) + q);
    }

    const pm = await sb.from("promotions").select(PROMO_COLS).eq("is_active", true).or("requires_code.eq.false,scope_type.eq.product,code.ilike." + FIRE_SALE_CODE_PREFIX + "*").limit(5000);
    if (pm.error) throw new Error("promotions: " + errText(pm.error));
    const promos = (pm.data || []) as PromoRow[];
    const sinceCool = new Date(now.getTime() - AUTO_FIRE_COOLDOWN_DAYS * DAY_MS).toISOString();
    const recent = await sb.from("promotions").select("id, code, name, scope_data, created_at").ilike("code", FIRE_SALE_CODE_PREFIX + "%").gte("created_at", sinceCool).limit(500);
    if (recent.error) throw new Error("recent fire sales: " + errText(recent.error));
    const lastFire = new Map<string, string>();
    for (const r of (recent.data || []) as PromoRow[]) {
      if (!isBrainFireSale(r)) continue;
      for (const id of scopeIds(r)) { const prev = lastFire.get(id); if (!prev || String(r.created_at) > prev) lastFire.set(id, String(r.created_at)); }
    }

    const ex = await sb.from("brain_experiments").select("sku, status, is_test").in("status", ["proposed", "active"]).limit(2000);
    if (ex.error) throw new Error("experiments: " + errText(ex.error));
    const openExp = new Set(((ex.data || []) as Record<string, unknown>[]).filter((e) => e.is_test !== true).map((e) => upper(e.sku)));

    const candidates: FireCandidate[] = products.map((p) => ({
      product: p,
      site_units_30d: site30.get(upper(p.code)) ?? 0,
      units_90d: all90.get(upper(p.code)) ?? 0,
      open_experiment: openExp.has(upper(p.code)),
      last_fire_at: lastFire.get(String(p.id)) ?? null,
    }));
    const plan = planAutoFireSales({ candidates, promos, now });
    out.plan = plan;
    if (opts.dryRun || !gate.ok || !out.enabled) { out.ok = true; return out; }

    const byId = new Map(products.map((p) => [String(p.id), p]));
    let campaignCols = true;
    const isTest = opts.isTest === true;
    for (const pick of plan.picks.slice(0, gate.remaining)) {
      const product = byId.get(pick.product_id)!;
      let promo = buildAutoFireSaleRow(product, now, { campaignCols });
      let ins = await sb.from("promotions").insert(promo).select("id, code").single();
      if (ins.error && campaignCols && isMissingCampaignCol(ins.error)) {
        campaignCols = false; // migration 20270243 not applied yet: FIRE- code is the tag
        promo = buildAutoFireSaleRow(product, now, { campaignCols });
        ins = await sb.from("promotions").insert(promo).select("id, code").single();
      }
      if (ins.error || !ins.data) { out.errors.push(pick.code + ": promotion_insert_failed " + errText(ins.error)); continue; }
      const promoId = String(ins.data.id);
      out.rows_written += 1;
      let decisionId: string | null = null;
      try {
        decisionId = (await deps.insertDecision(sb, autoFireDecision(pick, promo, promoId, isTest))).id;
        out.rows_written += 1;
      } catch (e) {
        // No promotion without a decision row: switch it off (never delete).
        const r = await sb.from("promotions").update({ is_active: false, updated_at: now.toISOString() }).eq("id", promoId).select("id");
        out.errors.push(pick.code + ": decision_failed " + errText(e) + (r.error ? " (rollback failed)" : " (rolled back)"));
        continue;
      }
      try {
        await deps.transitionDecision(sb, decisionId, "acted", "auto site fire sale live: promotions " + promoId, {
          metrics_after: { promotion_id: promoId, promotion_code: promo.code, start_date: promo.start_date, end_date: promo.end_date },
        });
      } catch (e) {
        out.errors.push(pick.code + ": transition_failed " + errText(e));
      }
      out.written.push({ promotion_id: promoId, promotion_code: promo.code, sku: pick.code, decision_id: decisionId, campaign_cols: campaignCols });
    }
    out.ok = out.errors.length === 0;
    return out;
  } catch (e) {
    out.errors.push(errText(e));
    return out;
  }
}
