#!/usr/bin/env node
// KK Brain plan 58 phase 5 -- automatic fire-sale DRY RUN against live data (read-only; writes nothing).
// Runs the real runAutoFireSales loader + planner with dryRun:true, then lists candidates with their data.
// Run: node scripts/brain/58-fire-sale-p5-dry-run.mjs   Never prints keys.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) {
  let txt = ""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim(); }
}
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const SH = join(ROOT, "supabase/functions/_shared");
const F = await import(pathToFileURL(join(SH, "brainFireSaleAutoCore.ts")).href);
const S = await import(pathToFileURL(join(SH, "brainSiteActCore.ts")).href);
const G = await import(pathToFileURL(join(SH, "brainGovernorCore.ts")).href);
const must = (r, what) => { if (r.error) throw new Error(what + ": " + r.error.message); return r.data ?? []; };
const cnt = async (t) => (await sb.from(t).select("id", { count: "exact", head: true })).count;
const counts = async () => ({ promotions: await cnt("promotions"), brain_act_log: await cnt("brain_act_log"), brain_decisions: await cnt("brain_decisions") });
const now = new Date();
const before = await counts();
const deps = {
  loadGovernorState: async (c, n) => { const r = await c.from("brain_settings").select("*").limit(1).maybeSingle(); return G.parseGovernorSettings(r.data, r.error, n); },
  insertDecision: async () => { throw new Error("dry run must not write decisions"); },
  transitionDecision: async () => { throw new Error("dry run must not write decisions"); },
};
const res = await F.runAutoFireSales(sb, deps, { dryRun: true, now });
if (!res.ok) { console.error(JSON.stringify(res.errors)); process.exit(1); }
// Enrich: per-product data behind each verdict.
const products = must(await sb.from("products").select("id, code, name, price, unit_cost, is_active, category_id, product_variants(stock, is_active)").eq("is_active", true).limit(2000), "products");
const since90 = new Date(now.getTime() - 90 * 86400000).toISOString(), since30 = now.getTime() - 30 * 86400000;
const li = must(await sb.from("line_items_raw").select("product_id, quantity, order_date, stripe_checkout_session_id").gte("order_date", since90).limit(20000), "line_items");
const s30 = new Map(), a90 = new Map();
for (const r of li) { const k = String(r.product_id ?? "").toUpperCase(), q = Number(r.quantity) > 0 ? Number(r.quantity) : 1; a90.set(k, (a90.get(k) ?? 0) + q); if (Date.parse(r.order_date) >= since30 && !/^(ebay_api_|amazon_)/.test(String(r.stripe_checkout_session_id ?? ""))) s30.set(k, (s30.get(k) ?? 0) + q); }
const promos = must(await sb.from("promotions").select("id, name, code, scope_type, scope_data, is_active, start_date, end_date, requires_code, created_at").eq("is_active", true).or("requires_code.eq.false,scope_type.eq.product,code.ilike.FIRE-*").limit(5000), "promotions");
const verdict = new Map([...res.plan.picks.map((p) => [p.code, "FIRE"]), ...res.plan.skips.map((s) => [s.code, s.reason + (s.detail ? " (" + s.detail + ")" : "")])]);
const rows = products.map((p) => { const k = String(p.code).toUpperCase(); const stock = S.activeSiteStock(p);
  return { code: p.code, stock, site_30d: s30.get(k) ?? 0, all_90d: a90.get(k) ?? 0, price: p.price, profit_after_20: S.evaluateFireSale(p, 20).profit_after_cents,
    live_promos: F.stackingPromos(promos, p, now).map((x) => x.name || x.code).join("; ") || "-", verdict: verdict.get(String(p.code || p.id)) ?? "?" }; })
  .sort((a, b) => (a.verdict === "FIRE" ? -1 : 0) - (b.verdict === "FIRE" ? -1 : 0) || b.stock - a.stock);
const after = await counts();
const tally = {}; for (const s of res.plan.skips) tally[s.reason] = (tally[s.reason] ?? 0) + 1;
console.log(JSON.stringify({ ran_at_et: now.toLocaleString("en-US", { timeZone: "America/New_York" }) + " ET", gate: res.gate, auto_enabled: res.enabled, scanned: res.scanned,
  active_brain_fire_sales: res.plan.active_brain_fire_sales, slots: res.plan.slots, would_fire: res.plan.picks.map((p) => ({ code: p.code, stock: p.stock, cover_days: p.cover_days, profit_after_cents: p.profit_after_cents, reason: p.reason })),
  skip_tally: tally, rows_written: res.rows_written, counts_before: before, counts_after: after, unchanged: JSON.stringify(before) === JSON.stringify(after) }, null, 1));
console.log("\ncode | stock | site_30d | all_90d | price | profit_after_20c | live_promos | verdict");
for (const r of rows.filter((r) => r.stock > 0)) console.log([r.code, r.stock, r.site_30d, r.all_90d, r.price, r.profit_after_20, r.live_promos, r.verdict].join(" | "));
console.log("(" + rows.filter((r) => r.stock <= 0).length + " active products with 0 site stock omitted)");
console.log(JSON.stringify(before) === JSON.stringify(after) && res.rows_written === 0 ? "DRY RUN OK" : "DRY RUN COUNTS CHANGED");
