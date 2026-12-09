#!/usr/bin/env node
// KK Brain site pod -- fire-sale + backorder-flag modes self-test (brain/17-site-pod phase 7).
// Run: node scripts/brain/17-site-pod-p7-selftest.mjs
// Imports the pure module supabase/functions/_shared/brainSiteActCore.ts with a fake client and fake
// log/governor deps; source-scans brain-ebay-pulse/index.ts (never imports it: it uses Deno).
// No network, no DB, no secrets. Exits 1 on failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as c from "../../supabase/functions/_shared/brainSiteActCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN = join(ROOT, "supabase", "functions");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
const raw = (rel) => readFileSync(join(FN, rel), "utf8");

let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// ---------- fake supabase client ----------
function fakeDb(seed, opts = {}) {
  const tables = structuredClone(seed);
  const log = { inserts: [], updates: [] };
  let n = 0;
  function from(table) {
    const st = { op: "select", filters: [], payload: null, head: false, limitN: null };
    const run = async (single) => {
      const rows = (tables[table] ||= []);
      const match = () => rows.filter((r) => st.filters.every((f) => f(r)));
      if (st.op === "insert") {
        if (opts.failInsert?.[table]) return { data: null, error: { message: opts.failInsert[table] } };
        const row = { id: "00000000-0000-4000-8000-" + String(++n).padStart(12, "0"), ...st.payload };
        rows.push(row); log.inserts.push({ table, row });
        return { data: single ? row : [row], error: null };
      }
      if (st.op === "update") {
        const m = match();
        for (const r of m) Object.assign(r, st.payload);
        log.updates.push({ table, payload: st.payload, count: m.length });
        return { data: single ? (m[0] ?? null) : m, error: null };
      }
      if (opts.failSelect?.[table]) return { data: null, error: { message: opts.failSelect[table] } };
      let m = match();
      if (st.head) return { data: null, count: m.length, error: null };
      if (st.limitN != null) m = m.slice(0, st.limitN);
      if (single === "maybe") return { data: m[0] ?? null, error: null };
      if (single === "one") return m[0] ? { data: m[0], error: null } : { data: null, error: { message: "no rows" } };
      return { data: m, error: null };
    };
    const b = {
      select(_cols, o) { if (o?.head) st.head = true; return b; },
      insert(p) { st.op = "insert"; st.payload = p; return b; },
      update(p) { st.op = "update"; st.payload = p; return b; },
      eq(col, v) { st.filters.push((r) => r[col] === v); return b; },
      in(col, vs) { st.filters.push((r) => vs.includes(r[col])); return b; },
      ilike(col, pat) { const pre = pat.replace(/%$/, "").toLowerCase(); st.filters.push((r) => String(r[col] ?? "").toLowerCase().startsWith(pre)); return b; },
      contains(col, obj) { st.filters.push((r) => Object.entries(obj).every(([k, x]) => (r[col] || {})[k] === x)); return b; },
      gte() { return b; },
      order() { return b; },
      limit(k) { st.limitN = k; return b; },
      maybeSingle() { return run("maybe"); },
      single() { return run("one"); },
      then(res, rej) { return run(null).then(res, rej); },
    };
    return b;
  }
  return { from, tables, log };
}

const okState = (over = {}) => ({
  settingsReadable: true,
  actsAllowed: true,
  settings: {
    acts_enabled: true,
    act_type_enabled: { site_fire_sale: true, site_backorder_flag: true },
    daily_caps: { site_fire_sale: 3, site_backorder_flag: 5 },
    ...over,
  },
});
function deps(state, db) {
  const calls = { insert: [], transition: [] };
  return {
    calls,
    d: {
      loadGovernorState: async () => { if (state instanceof Error) throw state; return state; },
      insertDecision: async (sb, row) => {
        const id = "dec-" + (calls.insert.length + 1);
        (db.tables.brain_decisions ||= []).push({ id, ...row });
        calls.insert.push(row);
        return { id, created: true };
      },
      transitionDecision: async (sb, id, to, note) => {
        const r = db.tables.brain_decisions.find((x) => x.id === id);
        r.status = to;
        calls.transition.push({ id, to, note });
        return { id, to };
      },
    },
  };
}

const PID = "11111111-1111-4111-8111-111111111111";
const PID2 = "22222222-2222-4222-8222-222222222222";
const seed = () => ({
  products: [
    { id: PID, code: "KK-0100", name: "Good margin", price: 20, unit_cost: 4, is_active: true, ebay_status: "ended", site_only_backorder: false, product_variants: [{ stock: 5, is_active: true }] },
    { id: PID2, code: "KK-0200", name: "Thin margin", price: 6, unit_cost: 4, is_active: true, ebay_status: "active", site_only_backorder: false, product_variants: [{ stock: 5, is_active: true }] },
  ],
  promotions: [],
  brain_decisions: [],
  brain_act_log: [],
  v_inventory_channel_sync_candidates: [],
});
const NOW = new Date("2026-12-09T23:30:00Z");
const ctxFor = (db, state, body, over = {}) => {
  const dp = deps(state, db);
  return { dp, ctx: { isCron: false, adminUserId: "33333333-3333-4333-8333-333333333333", body, deps: dp.d, now: NOW, ...over } };
};
const writes = (db) => db.log.inserts.length + db.log.updates.length;

// ---------- pure helpers ----------
await check("modes list + isSiteActMode", () => {
  assert.deepEqual([...c.SITE_ACT_MODES], ["site_fire_sale_preview", "site_fire_sale_confirm", "site_fire_sale_undo", "site_backorder_flag"]);
  for (const m of c.SITE_ACT_MODES) assert.ok(c.isSiteActMode(m));
  for (const m of ["preview", "send", "store", "support", "", null, "site_fire_sale"]) assert.ok(!c.isSiteActMode(m));
});

await check("defaults 20% / 14 days; bounds refuse", () => {
  assert.equal(c.parsePct(undefined), 20);
  assert.equal(c.parseDays(undefined), 14);
  assert.equal(c.parsePct(90), null);
  assert.equal(c.parseDays(0), null);
  assert.equal(c.parsePct(12.5), null);
});

await check("buildFireSalePromotion = one product-scoped percentage row", () => {
  const p = c.buildFireSalePromotion({ product: { id: PID, code: "KK-0100" }, pct: 20, days: 14, now: NOW, adminUserId: null });
  assert.equal(p.type, "percentage");
  assert.equal(p.scope_type, "product");
  assert.deepEqual(p.scope_data, [PID]);
  assert.equal(p.value, 20);
  assert.equal(p.is_active, true);
  assert.ok(String(p.code).startsWith("FIRE-KK0100-20261209-"));
  assert.notEqual(String(p.code).toLowerCase(), "direct15");
  assert.equal(new Date(p.end_date).getTime() - new Date(p.start_date).getTime(), 14 * 86400000);
});

await check("decideFlagOn refuses live eBay / Amazon / unreadable; says ending is human", () => {
  const e = c.decideFlagOn({ ebayReadOk: true, ebayStatus: "active", amazonRows: [] });
  assert.equal(e.reason, "ebay_listing_active"); assert.match(e.message, /human/i);
  assert.equal(c.decideFlagOn({ ebayReadOk: true, ebayStatus: "ended", amazonRows: [{ amazon_listing_id: "X1" }] }).reason, "amazon_listing_active");
  assert.equal(c.decideFlagOn({ ebayReadOk: true, ebayStatus: "ended", amazonRows: null }).reason, "marketplace_read_failed");
  assert.equal(c.decideFlagOn({ ebayReadOk: false, ebayStatus: null, amazonRows: [] }).reason, "marketplace_read_failed");
  assert.ok(c.decideFlagOn({ ebayReadOk: true, ebayStatus: "ended", amazonRows: [{ amazon_listing_id: null }] }).ok);
});

// ---------- auth ----------
await check("missing admin JWT is refused (cron, service key, null user) with zero writes", async () => {
  for (const mode of c.SITE_ACT_MODES) {
    for (const over of [{ isCron: true }, { adminUserId: null }, { adminUserId: "" }]) {
      const db = fakeDb(seed());
      const { ctx } = ctxFor(db, okState(), { product_id: PID, on: true, promotion_id: PID }, over);
      const r = await c.runSiteAct(db, mode, ctx);
      assert.equal(r.http, 403, mode);
      assert.equal(r.body.error, "site_act_requires_admin_jwt");
      assert.equal(writes(db), 0);
    }
  }
});

// ---------- fire sale ----------
await check("preview is read-only", async () => {
  const db = fakeDb(seed());
  const { ctx, dp } = ctxFor(db, okState(), { product_id: PID });
  const r = await c.runSiteAct(db, "site_fire_sale_preview", ctx);
  assert.equal(r.http, 200); assert.equal(r.body.written, 0); assert.equal(r.body.check.clears, true);
  assert.ok(r.body.would_insert);
  assert.equal(writes(db), 0); assert.equal(dp.calls.insert.length, 0);
});

await check("confirm refuses when settings unreadable / throw / kill switch off / type disabled / no cap", async () => {
  const cases = [
    [{ settingsReadable: false, settings: null, error: "x" }, "settings_unavailable"],
    [new Error("boom"), "settings_unavailable"],
    [okState({ acts_enabled: false }), "kill_switch_off"],
    [okState({ act_type_enabled: {} }), "act_type_disabled"],
    [okState({ daily_caps: {} }), "daily_cap_unconfigured"],
  ];
  for (const [state, code] of cases) {
    const db = fakeDb(seed());
    const { ctx, dp } = ctxFor(db, state, { product_id: PID });
    const r = await c.runSiteAct(db, "site_fire_sale_confirm", ctx);
    assert.equal(r.body.ok, false); assert.equal(r.body.error, code);
    assert.equal(writes(db), 0); assert.equal(dp.calls.insert.length, 0);
  }
});

await check("confirm refuses when the ~$2 soft bar does not clear", async () => {
  const db = fakeDb(seed());
  const { ctx } = ctxFor(db, okState(), { product_id: PID2 });
  const r = await c.runSiteAct(db, "site_fire_sale_confirm", ctx);
  assert.equal(r.body.error, "soft_bar_not_cleared"); assert.equal(writes(db), 0);
});

let confirmedPromoId = "";
let confirmDb = null;
await check("confirm inserts one promotions row, then a decision approved -> acted", async () => {
  const db = fakeDb(seed());
  const { ctx, dp } = ctxFor(db, okState(), { product_id: PID });
  const r = await c.runSiteAct(db, "site_fire_sale_confirm", ctx);
  assert.equal(r.http, 200, JSON.stringify(r.body));
  const promos = db.log.inserts.filter((i) => i.table === "promotions");
  assert.equal(promos.length, 1);
  assert.equal(promos[0].row.type, "percentage"); assert.equal(promos[0].row.scope_type, "product");
  assert.deepEqual(promos[0].row.scope_data, [PID]); assert.equal(promos[0].row.value, 20);
  assert.equal(dp.calls.insert.length, 1);
  const d = dp.calls.insert[0];
  assert.equal(d.status, "approved"); assert.equal(d.lever, "promo"); assert.equal(d.usage_class, "light");
  assert.equal(d.policy_flags.site_act, "site_fire_sale"); assert.equal(d.policy_flags.promotion_id, r.body.promotion_id);
  assert.ok(d.dedupe_key);
  assert.deepEqual(dp.calls.transition.map((t) => t.to), ["acted"]);
  assert.equal(db.log.updates.length, 0);
  confirmedPromoId = r.body.promotion_id; confirmDb = db;
  // second confirm on the same SKU refuses (already active)
  const again = await c.runSiteAct(db, "site_fire_sale_confirm", ctxFor(db, okState(), { product_id: PID }).ctx);
  assert.equal(again.body.error, "fire_sale_already_active");
});

await check("confirm rolls the promotion back when the decision write fails", async () => {
  const db = fakeDb(seed());
  const { ctx } = ctxFor(db, okState(), { product_id: PID });
  ctx.deps = { ...ctx.deps, insertDecision: async () => { throw new Error("log down"); } };
  const r = await c.runSiteAct(db, "site_fire_sale_confirm", ctx);
  assert.equal(r.body.error, "decision_failed"); assert.equal(r.body.rolled_back, true);
  assert.equal(db.tables.promotions[0].is_active, false);
});

await check("undo sets is_active false and reverts the decision", async () => {
  const db = confirmDb;
  const { ctx, dp } = ctxFor(db, okState(), { promotion_id: confirmedPromoId });
  const r = await c.runSiteAct(db, "site_fire_sale_undo", ctx);
  assert.equal(r.http, 200, JSON.stringify(r.body));
  assert.equal(db.tables.promotions.find((p) => p.id === confirmedPromoId).is_active, false);
  assert.deepEqual(dp.calls.transition.map((t) => t.to), ["reverted"]);
  const again = await c.runSiteAct(db, "site_fire_sale_undo", ctxFor(db, okState(), { promotion_id: confirmedPromoId }).ctx);
  assert.equal(again.body.already_inactive, true); assert.equal(again.body.written, 0);
});

await check("undo refuses non-fire-sale promotions and unreadable settings", async () => {
  const s = seed();
  s.promotions.push({ id: PID2, code: "direct15", is_active: true });
  const db = fakeDb(s);
  const r = await c.runSiteAct(db, "site_fire_sale_undo", ctxFor(db, okState(), { promotion_id: PID2 }).ctx);
  assert.equal(r.body.error, "not_site_fire_sale"); assert.equal(writes(db), 0);
  const r2 = await c.runSiteAct(db, "site_fire_sale_undo", ctxFor(db, { settingsReadable: false, settings: null }, { promotion_id: PID2 }).ctx);
  assert.equal(r2.body.error, "settings_unavailable");
});

// ---------- backorder flag ----------
await check("flag-on refuses while eBay is active (ending is human), zero writes", async () => {
  const db = fakeDb(seed());
  const r = await c.runSiteAct(db, "site_backorder_flag", ctxFor(db, okState(), { product_id: PID2, on: true }).ctx);
  assert.equal(r.body.error, "ebay_listing_active"); assert.equal(r.body.ending_is_human, true);
  assert.match(r.body.message, /human/i); assert.equal(writes(db), 0);
});

await check("flag-on refuses while Amazon has a listing, and when Amazon read fails", async () => {
  const s = seed(); s.v_inventory_channel_sync_candidates.push({ product_id: PID, amazon_listing_id: "AMZ1" });
  const db = fakeDb(s);
  const r = await c.runSiteAct(db, "site_backorder_flag", ctxFor(db, okState(), { product_id: PID, on: true }).ctx);
  assert.equal(r.body.error, "amazon_listing_active"); assert.equal(writes(db), 0);
  const db2 = fakeDb(seed(), { failSelect: { v_inventory_channel_sync_candidates: "nope" } });
  const r2 = await c.runSiteAct(db2, "site_backorder_flag", ctxFor(db2, okState(), { product_id: PID, on: true }).ctx);
  assert.equal(r2.body.error, "marketplace_read_failed"); assert.equal(writes(db2), 0);
});

await check("flag fails closed when site_only_backorder cannot be read (column not applied)", async () => {
  const db = fakeDb(seed(), { failSelect: { products: "column products.site_only_backorder does not exist" } });
  const r = await c.runSiteAct(db, "site_backorder_flag", ctxFor(db, okState(), { product_id: PID, on: true }).ctx);
  assert.equal(r.body.error, "flag_unreadable"); assert.equal(writes(db), 0);
});

await check("flag-on refuses when kill switch off; flag on/off writes flag + decision", async () => {
  const db0 = fakeDb(seed());
  const r0 = await c.runSiteAct(db0, "site_backorder_flag", ctxFor(db0, okState({ acts_enabled: false }), { product_id: PID, on: true }).ctx);
  assert.equal(r0.body.error, "kill_switch_off"); assert.equal(writes(db0), 0);
  const db = fakeDb(seed());
  const a = ctxFor(db, okState(), { product_id: PID, on: true });
  const r = await c.runSiteAct(db, "site_backorder_flag", a.ctx);
  assert.equal(r.http, 200, JSON.stringify(r.body));
  assert.equal(db.tables.products[0].site_only_backorder, true);
  assert.equal(a.dp.calls.insert[0].lever, "qty"); assert.equal(a.dp.calls.insert[0].status, "approved");
  assert.deepEqual(a.dp.calls.transition.map((t) => t.to), ["acted"]);
  const same = await c.runSiteAct(db, "site_backorder_flag", ctxFor(db, okState(), { product_id: PID, on: true }).ctx);
  assert.equal(same.body.no_change, true); assert.equal(same.body.written, 0);
  const off = await c.runSiteAct(db, "site_backorder_flag", ctxFor(db, okState({ acts_enabled: false }), { product_id: PID, on: false }).ctx);
  assert.equal(off.http, 200); assert.equal(db.tables.products[0].site_only_backorder, false);
});

// ---------- source scans ----------
const core = raw("_shared/brainSiteActCore.ts");
const coreCode = strip(core);
const idxRaw = raw("brain-ebay-pulse/index.ts");
const idx = strip(idxRaw);

await check("core is pure: zero Deno, zero URL imports, zero node: imports", () => {
  assert.ok(!/\bDeno\./.test(coreCode), "Deno");
  assert.ok(!/from\s+["']https?:/.test(core), "url import");
  assert.ok(!/from\s+["']node:/.test(core), "node import");
  for (const m of core.matchAll(/from\s+["'](\.\/[^"']+)["']/g)) {
    const dep = strip(readFileSync(join(FN, "_shared", m[1].slice(2)), "utf8"));
    assert.ok(!/\bDeno\./.test(dep) && !/from\s+["'](https?|node):/.test(dep), "impure dep " + m[1]);
  }
});

await check("core: no Stripe, no fetch, no eBay markdown, no direct15 create, no ending, no email/push", () => {
  assert.ok(!/stripe/i.test(coreCode), "stripe");
  assert.ok(!/\bfetch\s*\(/.test(coreCode), "fetch");
  assert.ok(!/markdown/i.test(coreCode), "markdown");
  assert.ok(!/direct15/i.test(coreCode), "direct15");
  assert.ok(!/send-push|sendPulseEmail|send-email|EndItem|withdraw/i.test(coreCode), "send/end");
  assert.ok(!/\.delete\s*\(/.test(coreCode), "delete");
});

await check("brain-ebay-pulse: site modes branch BEFORE runAllSensors and every other mode", () => {
  assert.match(idx, /from\s+["']\.\.\/_shared\/brainSiteActCore\.ts["']/);
  const branch = idx.indexOf("if (isSiteActMode(mode))");
  assert.ok(branch > 0, "branch missing");
  assert.ok(branch < idx.indexOf("runAllSensors(service)"), "after runAllSensors");
  for (const m of ['if (mode === "support")', 'if (mode === "chat")', 'if (mode === "heartbeat")', 'if (mode === "restock")', 'if (mode === "score")', 'if (mode === "evaluate")', 'if (mode === "store")']) {
    assert.ok(branch < idx.indexOf(m), "after " + m);
  }
  assert.ok(idx.indexOf("adminUserId = admin.userId") < branch, "auth must run first");
  assert.match(idx, /runSiteAct\(service, mode, \{[\s\S]*?isCron,[\s\S]*?adminUserId,[\s\S]*?transitionDecision/);
  assert.match(idx, /isSiteActMode\(body\?\.mode\)/);
  assert.match(idx, /\| "restock" \| SiteActMode;/);
});

await check("brain-ebay-pulse keeps preview / send / store", () => {
  assert.match(idx, /body\?\.mode === "send"/);
  assert.match(idx, /body\?\.mode === "store"/);
  assert.match(idx, /let mode: Mode = "preview"/);
  assert.match(idx, /mode === "store"/);
  assert.match(idx, /mode === "preview" \|\| !confirm/);
});

await check("no node: import anywhere under supabase/functions", () => {
  let out = "";
  try {
    out = execFileSync("git", ["grep", "-l", "-E", "from [\"']node:", "--", "supabase/functions"], { cwd: ROOT, encoding: "utf8" }).trim();
  } catch (e) {
    if (e && e.status === 1) out = ""; else throw e;
  }
  assert.equal(out, "", out);
});

await check("brain-safe-act untouched and no new function dir", () => {
  const diff = execFileSync("git", ["status", "--porcelain", "--", "supabase/functions"], { cwd: ROOT, encoding: "utf8" });
  assert.ok(!/brain-safe-act/.test(diff), "brain-safe-act changed");
  const newDirs = diff.split(/\r?\n/).filter((l) => /^\?\? supabase\/functions\/[^_][^/]*\/$/.test(l));
  assert.deepEqual(newDirs, []);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
