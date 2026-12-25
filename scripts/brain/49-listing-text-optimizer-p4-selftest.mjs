#!/usr/bin/env node
// KK Brain plan 49 listing text optimizer -- phase 4 self-test (listing_auto: draft, guards, auto write, restore).
// Run: node scripts/brain/49-listing-text-optimizer-p4-selftest.mjs
// Imports supabase/functions/_shared/listingTextOptimize.ts (Node 24 type stripping) against an in-memory
// Supabase mock, a mock eBay route and a mock model. No network, no eBay, no model, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MOD_PATH = join(ROOT, "supabase", "functions", "_shared", "listingTextOptimize.ts");
const SA_PATH = join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts");
const MOD_SRC = readFileSync(MOD_PATH, "utf8").replace(/\r\n/g, "\n");
const SA = readFileSync(SA_PATH, "utf8").replace(/\r\n/g, "\n");
const M = await import(pathToFileURL(MOD_PATH).href);
const C = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingTextOptimizeCore.ts")).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const DAY = 86400000;
const NOW = Date.parse("2026-12-14T09:00:00Z");

// ---------------------------------------------------------------------------
// In-memory Supabase mock
// ---------------------------------------------------------------------------
let idSeq = 0;
const uuid = () => { idSeq++; return "00000000-0000-4000-8000-" + String(idSeq).padStart(12, "0"); };
function makeDb(seed) {
  const t = {};
  for (const [k, v] of Object.entries(seed)) t[k] = v.map((r) => ({ ...r }));
  const unique = { brain_listing_text_trials: ["dedupe_key"], brain_decisions: ["dedupe_key"], brain_notifications: ["dedupe_key"], brain_listing_text_champions: ["product_id", "field"] };
  const failTables = new Set();
  function from(table) {
    if (!t[table]) t[table] = [];
    const st = { op: "select", filters: [], limit: null, range: null, head: false, count: false, single: null, payload: null, opts: null, returning: false };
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
      select(_c, o) { if (st.op === "select" && o?.head) { st.head = true; } if (st.op !== "select") st.returning = true; return q; },
      insert(p) { st.op = "insert"; st.payload = p; return q; },
      update(p) { st.op = "update"; st.payload = p; return q; },
      upsert(p, o) { st.op = "upsert"; st.payload = p; st.opts = o; return q; },
      eq(c, v) { st.filters.push((r) => r[c] === v); return q; },
      neq(c, v) { st.filters.push((r) => r[c] !== v); return q; },
      in(c, vs) { st.filters.push((r) => vs.includes(r[c])); return q; },
      is(c, v) { st.filters.push((r) => (r[c] ?? null) === v); return q; },
      not(c, op, v) { st.filters.push((r) => !((r[c] ?? null) === v)); return q; },
      gte(c, v) { st.filters.push((r) => String(r[c] ?? "") >= String(v)); return q; },
      lte(c, v) { st.filters.push((r) => String(r[c] ?? "") <= String(v)); return q; },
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
function seed(over = {}) {
  return {
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { ebay_listing_text_auto: true }, daily_caps: { ebay_listing_text_auto: 3 }, fail_streak_limit: 3, streak_reset_at: new Date(NOW - 30 * DAY).toISOString(), updated_by: null, usage_week_pct: 26.2, usage_entered_at: new Date(NOW - DAY).toISOString(), updated_at: new Date(NOW - DAY).toISOString(), away_mode: false, ...(over.settings || {}) }],
    products: [{ id: PID, code: "KK-0101", name: "Black Leather Card Wallet", ebay_sku: "KK-0101", ebay_status: "active", ebay_do_not_list: false, ebay_item_group_key: null, site_only_backorder: false, ...(over.product || {}) }],
    product_variants: [{ product_id: PID, title: "Black", option_name: "Color", option_value: "Black" }],
    v_inventory_channel_sync_candidates: [{ variant_id: "v1", product_id: PID, available_qty_nonneg: over.qty ?? 4 }],
    brain_experiments: over.experiments || [],
    brain_listing_text_trials: over.trials || [],
    brain_listing_text_champions: over.champions || [],
    brain_act_log: [], brain_decisions: [], brain_notifications: [], brain_metric_snapshots: [], brain_sku_scores: [], v_ebay_product_recent_sales: [],
  };
}

function makeEbay(init) {
  const s = { title: init.title, description: init.description ?? "<p>Black leather card wallet.</p>", qty: init.qty ?? 4, images: init.images ?? ["https://img.example/a.jpg"], calls: [], updates: [], failPlan: init.failPlan ? [...init.failPlan] : [], getFail: init.getFail ? [...init.getFail] : [], applyOnFail: init.applyOnFail === true, readbackLie: init.readbackLie === true };
  s.call = async (body) => {
    s.calls.push(body);
    if (body.action === "get_item") {
      const f = s.getFail.shift();
      if (f) return { httpStatus: f, data: { success: false, error: "HTTP " + f }, threw: null };
      const title = s.readbackLie && s.updates.length ? "Someone else wrote this" : s.title;
      return { httpStatus: 200, data: { success: true, item: { product: { title, description: s.description, aspects: { Color: ["Black"], Material: ["Leather"] } }, availability: { shipToLocationAvailability: { quantity: s.qty } } } }, threw: null };
    }
    if (body.action === "update_item") {
      s.updates.push(body);
      const f = s.failPlan.shift();
      if (f) {
        if (s.applyOnFail) { if (body.product.title !== undefined) s.title = body.product.title; }
        return { httpStatus: f, data: { success: false, error: "HTTP " + f }, threw: null };
      }
      if (body.product.title !== undefined) s.title = body.product.title;
      if (body.product.description !== undefined) s.description = body.product.description;
      return { httpStatus: 200, data: { success: true }, threw: null };
    }
    if (body.action === "get_item_group") {
      const title = s.readbackLie && s.updates.length ? "Someone else wrote this" : s.title;
      return { httpStatus: 200, data: { success: true, itemGroup: { title, description: s.description, imageUrls: s.images, aspects: { Material: ["Fuzzy"] }, variantSKUs: ["KK-0016-BLACK", "KK-0016-WHITE"], variesBy: { specifications: [{ name: "Color", values: ["Black", "White"] }] } } }, threw: null };
    }
    if (body.action === "update_item_group") {
      s.updates.push(body);
      if (body.title !== undefined) s.title = body.title;
      if (body.description !== undefined) s.description = body.description;
      return { httpStatus: 200, data: { success: true }, threw: null };
    }
    return { httpStatus: 0, data: null, threw: "ebay_action_not_allowed:" + body.action };
  };
  return s;
}

function modelFetch(text, opts = {}) {
  const f = async () => {
    f.calls++;
    if (opts.fail) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ text }) } }] }) };
  };
  f.calls = 0;
  return f;
}

function deps(db, ebay, extra = {}) {
  return { service: db, callManageListing: ebay.call, openaiKey: "test-key", fetchImpl: extra.fetchImpl ?? modelFetch("Black Leather Card Wallet Slim Minimalist Front Pocket Holder"), now: () => extra.now ?? NOW, sleep: async (ms) => { (extra.sleeps ?? []).push(ms); }, policyCheck: extra.policyCheck };
}
const LIVE_TITLE = "Card Wallet Black Leather";

// ---------------------------------------------------------------------------
// Static checks
// ---------------------------------------------------------------------------
await check("module: no node:, Deno, URL, jsr or npm imports", () => !/from "node:|Deno\.|from "https?:|jsr:|npm:|require\(/.test(MOD_SRC));
await check("module: only sibling .ts imports", () => MOD_SRC.split("\n").filter((l) => /^\s*import\s/.test(l) || /^\} from /.test(l)).every((l) => !/from "/.test(l) || /from "\.\/[A-Za-z]+\.ts";$/.test(l)));
await check("module: never ends, deletes or withdraws a listing", () => !/\b(withdraw|delete_item|delete_offer|end_listing)\b/.test(MOD_SRC));
await check("module: never touches price or ads in a write", () => !/price_cents|ebay_ads/.test(MOD_SRC));
await check("module: existing OpenAI chat path + model as ebay-ai-autofill", () => MOD_SRC.includes("https://api.openai.com/v1/chat/completions") && M.DRAFT_MODEL === "gpt-5-mini" && /response_format: \{ type: "json_object" \}/.test(MOD_SRC));
await check("module: comps and traffic marked absent in the brief", () => { const b = M.buildBrief({ lever: "ebay_title", sku: "S", product: { name: "N" }, live: { title: "t", description: "d", aspects: null } }); return b.comps.status === "absent" && b.traffic.status === "absent" && b.trailing_90d.status === "absent"; });
await check("module: health dedupe listing-text-optimize-fail:<eastern_date>", () => C.healthDedupeKey(NOW) === "listing-text-optimize-fail:2026-12-14" && /healthDedupeKey\(nowMs\)/.test(MOD_SRC));
await check("index: listing_auto runs only in the cron/service branch (before admin auth)", () => { const h = SA.slice(SA.indexOf("async function handle(req: Request)")); const a = h.indexOf("autoBody?.mode === LISTING_AUTO_MODE"); const r = h.indexOf("requireAdminJson("); return a > 0 && r > a && h.indexOf("isListingCreateAutoCaller(req, supabaseServiceKey)") < a; });
await check("index: admin JWT asking listing_auto gets 401", () => /if \(mode === "listing_auto"\) \{[\s\S]{0,200}refuse\("unauthorized"[\s\S]{0,120}401\)/.test(SA));
await check("index: listing_create_auto refusal text kept for other auto modes", () => /autoBody\?\.mode !== "listing_create_auto"/.test(SA) && /auto_caller_mode_refused/.test(SA));
await check("index: wrapper injects guarded callManageListing + policy guard + key", () => { const i = SA.indexOf("async function handleListingAuto("); const s = SA.slice(i, SA.indexOf("\n}\n", i)); return /callManageListing\(ctx, b, checkListingAutoEbayAction\)/.test(s) && /policyGuard\(service/.test(s) && /OPENAI_API_KEY/.test(s); });
await check("index: manual listing_confirm / preview / undo do not call listing_auto code", () => { for (const fn of ["handleListingPreview(", "handleListingConfirm(", "handleListingUndo("]) { const i = SA.indexOf("async function " + fn); const s = SA.slice(i, SA.indexOf("\n}\n", i)); if (/runListingAuto|listingTextOptimize|LISTING_AUTO_MODE/.test(s)) return false; } return true; });

// ---------------------------------------------------------------------------
// write: happy path
// ---------------------------------------------------------------------------
{
  const db = makeDb(seed());
  const eb = makeEbay({ title: LIVE_TITLE });
  const r = await M.runListingAuto(deps(db, eb), { mode: "listing_auto", product_id: PID });
  await check("write: ok, one field written, read back", () => r.body.ok === true && r.body.written === true && r.body.read_back === true && r.body.field === "ebay_title");
  await check("write: get_item before update_item; exactly one update", () => eb.calls[0].action === "get_item" && eb.updates.length === 1);
  await check("write: update carries ONE text field + the live quantity", () => { const p = eb.updates[0].product; return Object.keys(p).sort().join(",") === "quantity,title" && p.quantity === 4; });
  await check("write: trial live with before/after + written_at + experiment", () => { const t = db.t.brain_listing_text_trials[0]; return t.status === "live" && t.before_text === LIVE_TITLE && t.after_text === r.body.after_text && !!t.written_at && t.experiment_id === r.body.experiment_id && t.kind === "forward" && t.role === "initial"; });
  await check("write: act log applied with before/after (act_type ebay_listing_text_auto)", () => db.t.brain_act_log.length === 1 && db.t.brain_act_log[0].status === "applied" && db.t.brain_act_log[0].act_type === "ebay_listing_text_auto" && db.t.brain_act_log[0].before_text === LIVE_TITLE);
  await check("write: one title-lever experiment active with windowFor('title')", () => { const e = db.t.brain_experiments; return e.length === 1 && e[0].lever === "title" && e[0].status === "active" && e[0].window_days === r.body.window_days && r.body.window_days > 0; });
  await check("write: decision approved -> acted", () => db.t.brain_decisions.some((d) => d.actor === "listing-text-optimizer" && d.status === "acted"));
  await check("write: title <= 80", () => r.body.after_text.length <= 80);
}
await check("write: same SKU + lever + fingerprint already written -> idempotent, no second write", async () => {
  const text = "Black Leather Card Wallet Slim Minimalist Front Pocket Holder";
  const fp = C.fingerprint("ebay_title", text);
  const prior = { id: "t9", product_id: PID, sku: "KK-0101", field: "ebay_title", kind: "forward", role: "initial", status: "restored", is_test: true, before_text: LIVE_TITLE, after_text: text, after_fingerprint: fp, written_at: new Date(NOW - DAY).toISOString(), dedupe_key: C.writeDedupeKey("KK-0101", "ebay_title", fp) + ":test" };
  const db = makeDb(seed({ trials: [prior] }));
  const eb = makeEbay({ title: LIVE_TITLE });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID, is_test: true });
  return r.body.ok === true && r.body.idempotent === true && r.body.written === false && eb.updates.length === 0 && db.t.brain_listing_text_trials.length === 1;
});

// ---------------------------------------------------------------------------
// write: guards
// ---------------------------------------------------------------------------
async function refusedWith(code, seedOver, ebayInit = {}, body = {}, extra = {}) {
  const db = makeDb(seed(seedOver));
  const eb = makeEbay({ title: LIVE_TITLE, ...ebayInit });
  const r = await M.runListingAuto(deps(db, eb, extra), { mode: "listing_auto", product_id: PID, ...body });
  return { r, eb, db, ok: r.body.ok === false && r.body.error === code && eb.updates.length === 0 };
}
await check("guard: kill switch off refuses", async () => (await refusedWith("kill_switch_off", { settings: { acts_enabled: false } })).ok);
await check("guard: act_type_enabled.ebay_listing_text_auto false refuses", async () => (await refusedWith("act_type_disabled", { settings: { act_type_enabled: { ebay_listing_text_auto: false } } })).ok);
await check("guard: is_test smoke runs while the flag is false", async () => { const db = makeDb(seed({ settings: { act_type_enabled: { ebay_listing_text_auto: false } } })); const eb = makeEbay({ title: LIVE_TITLE }); const r = await M.runListingAuto(deps(db, eb), { product_id: PID, is_test: true }); return r.body.ok === true && r.body.written === true && db.t.brain_listing_text_trials[0].is_test === true && db.t.brain_experiments[0].is_test === true; });
await check("guard: is_test still blocked by kill switch", async () => (await refusedWith("kill_switch_off", { settings: { acts_enabled: false, act_type_enabled: {} } }, {}, { is_test: true })).ok);
await check("guard: daily cap missing refuses", async () => (await refusedWith("daily_cap_unconfigured", { settings: { daily_caps: {} } })).ok);
await check("guard: daily cap 0 refuses", async () => { const db = makeDb(seed({ settings: { daily_caps: { ebay_listing_text_auto: 0 } } })); const eb = makeEbay({ title: LIVE_TITLE }); const r = await M.runListingAuto(deps(db, eb), { product_id: PID }); return r.body.error === "daily_cap_reached" && eb.updates.length === 0; });
await check("guard: scaled daily cap reached refuses", async () => { const db = makeDb(seed()); for (let i = 0; i < 12; i++) db.t.brain_act_log.push({ id: "a" + i, act_type: "ebay_listing_text_auto", status: "applied", created_at: new Date(NOW).toISOString() }); const eb = makeEbay({ title: LIVE_TITLE }); const r = await M.runListingAuto(deps(db, eb), { product_id: PID }); return r.body.error === "daily_cap_reached" && eb.updates.length === 0; });
await check("guard: ebay_do_not_list true refuses", async () => (await refusedWith("do_not_list", { product: { ebay_do_not_list: true } })).ok);
await check("guard: ebay_do_not_list null fails closed", async () => (await refusedWith("do_not_list", { product: { ebay_do_not_list: null } })).ok);
await check("guard: deny code (KK-0025) fails closed even if flag false", async () => (await refusedWith("do_not_list", { product: { code: "KK-0025", ebay_do_not_list: false } })).ok);
await check("guard: products unreadable fails closed", async () => { const db = makeDb(seed()); db.failTables.add("products"); const eb = makeEbay({ title: LIVE_TITLE }); const r = await M.runListingAuto(deps(db, eb), { product_id: PID }); return r.body.ok === false && eb.updates.length === 0 && eb.calls.length === 0; });
await check("guard: site-only backorder refuses", async () => (await refusedWith("site_only_backorder", { product: { site_only_backorder: true } })).ok);
await check("guard: site-only backorder null fails closed", async () => (await refusedWith("site_only_backorder", { product: { site_only_backorder: null } })).ok);
await check("guard: variation group writes the group title and keeps group photos", async () => {
  const db = makeDb(seed({ product: { ebay_sku: null, ebay_item_group_key: "KK-0016-GROUP" } }));
  const eb = makeEbay({ title: LIVE_TITLE });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID });
  return r.body.ok === true && r.body.written === true && eb.calls.some((c) => c.action === "get_item_group") && eb.updates.length === 1 && eb.updates[0].action === "update_item_group" && eb.updates[0].title === r.body.after_text && eb.updates[0].imageUrls[0] === "https://img.example/a.jpg" && eb.updates[0].variantSKUs.length === 2;
});
await check("guard: no stock refuses", async () => (await refusedWith("no_stock", { qty: 0 })).ok);
await check("guard: open real experiment refuses", async () => (await refusedWith("open_experiment", { experiments: [{ id: "e0", sku: "KK-0101", status: "active", is_test: false }] })).ok);
await check("guard: trials table missing (migration not applied) refuses", async () => { const db = makeDb(seed()); db.failTables.add("brain_listing_text_trials"); const eb = makeEbay({ title: LIVE_TITLE }); const r = await M.runListingAuto(deps(db, eb), { product_id: PID }); return r.body.error === "trials_unavailable" && eb.updates.length === 0; });
await check("guard: 14-day churn refuses (restores do not count)", async () => {
  const fwd = { id: "t1", product_id: PID, sku: "KK-0101", field: "ebay_title", kind: "forward", status: "reverted", is_test: false, after_text: "x", written_at: new Date(NOW - 5 * DAY).toISOString(), dedupe_key: "k1" };
  const rst = { id: "t2", product_id: PID, sku: "KK-0101", field: "ebay_title", kind: "restore", status: "restored", is_test: false, after_text: LIVE_TITLE, written_at: new Date(NOW - 1 * DAY).toISOString(), dedupe_key: "k2" };
  const a = await refusedWith("churn_limit", { trials: [fwd, rst] });
  const b = await refusedWith("churn_limit", { trials: [{ ...rst }] });
  return a.ok && b.r.body.ok === true;
});
await check("guard: edited_elsewhere refuses (live differs from our recorded text)", async () => (await refusedWith("edited_elsewhere", { trials: [{ id: "t1", product_id: PID, sku: "KK-0101", field: "ebay_title", kind: "forward", status: "kept", is_test: false, after_text: "Our Old Title", written_at: new Date(NOW - 40 * DAY).toISOString(), dedupe_key: "k1" }] })).ok);
await check("guard: resting champion refuses that lever, description chosen instead", async () => {
  const champ = { id: "c1", product_id: PID, field: "ebay_title", champion_text: LIVE_TITLE, champion_fingerprint: C.fingerprint("ebay_title", LIVE_TITLE), profit_per_unit: 5, next_challenge_at: new Date(NOW + 5 * DAY).toISOString() };
  const db = makeDb(seed({ champions: [champ] }));
  const eb = makeEbay({ title: LIVE_TITLE });
  const r = await M.runListingAuto(deps(db, eb, { fetchImpl: modelFetch("<p>Slim black leather card wallet with front pocket slots.</p>") }), { product_id: PID });
  const forced = await M.runListingAuto(deps(makeDb(seed({ champions: [champ] })), makeEbay({ title: LIVE_TITLE })), { product_id: PID, lever: "ebay_title" });
  return r.body.lever === "ebay_description" && r.body.written === true && Object.keys(eb.updates[0].product).sort().join(",") === "description,quantity" && forced.body.error === "champion_resting";
});
await check("guard: due champion -> challenger role", async () => {
  const champ = { id: "c1", product_id: PID, field: "ebay_title", champion_text: LIVE_TITLE, champion_fingerprint: C.fingerprint("ebay_title", LIVE_TITLE), profit_per_unit: 5, next_challenge_at: new Date(NOW - DAY).toISOString() };
  const db = makeDb(seed({ champions: [champ] }));
  const r = await M.runListingAuto(deps(db, makeEbay({ title: LIVE_TITLE })), { product_id: PID });
  return r.body.role === "challenger" && db.t.brain_listing_text_trials[0].role === "challenger" && db.t.brain_listing_text_trials[0].champion_id === "c1";
});
await check("guard: get_item failure refuses before any draft or write", async () => { const f = modelFetch("x"); const x = await refusedWith("get_item_failed", {}, { getFail: [404] }, {}, { fetchImpl: f }); return x.ok && f.calls === 0; });
await check("guard: policy guard block refuses the write", async () => (await refusedWith("policy_blocked", {}, {}, {}, { policyCheck: async () => ({ ok: false, code: "policy_blocked", reason: "blocked" }) })).ok);
await check("guard: invalid product_id is 400", async () => (await M.runListingAuto(deps(makeDb(seed()), makeEbay({ title: "x" })), { product_id: "nope" })).status === 400);
await check("guard: lever outside title/description is 400", async () => (await M.runListingAuto(deps(makeDb(seed()), makeEbay({ title: "x" })), { product_id: PID, lever: "ebay_aspects" })).status === 400);

// ---------------------------------------------------------------------------
// draft: usage gate, model failure, validation
// ---------------------------------------------------------------------------
await check("draft: usage_week_pct null -> no draft, no model call", async () => { const f = modelFetch("x"); const x = await refusedWith("usage_gate", { settings: { usage_week_pct: null } }, {}, {}, { fetchImpl: f }); return x.ok && f.calls === 0; });
await check("draft: usage_week_pct 70 -> no draft", async () => { const f = modelFetch("x"); const x = await refusedWith("usage_gate", { settings: { usage_week_pct: 70 } }, {}, {}, { fetchImpl: f }); return x.ok && f.calls === 0; });
await check("draft: model failure skips the SKU (no template fallback), trial failed", async () => { const x = await refusedWith("model_failed", {}, {}, {}, { fetchImpl: modelFetch("", { fail: true }) }); return x.ok && x.db.t.brain_listing_text_trials[0]?.status === "failed" && x.r.body.draft_failed === true; });
await check("draft: model empty JSON skips the SKU", async () => (await refusedWith("model_failed", {}, {}, {}, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "not json" } }] }) }) })).ok);
await check("draft: IP/VeRO draft refused, trial refused", async () => { const x = await refusedWith("draft_refused", {}, {}, {}, { fetchImpl: modelFetch("Black Leather Disney Card Wallet") }); return x.ok && x.r.body.refusal_reason === "ip_risk" && x.db.t.brain_listing_text_trials[0].status === "refused"; });
await check("draft: invented count refused (never invent counts)", async () => { const x = await refusedWith("draft_refused", {}, {}, {}, { fetchImpl: modelFetch("Black Leather Card Wallet 3 Pack") }); return x.ok && x.r.body.refusal_reason === "inaccurate"; });
await check("draft: keyword stuffing refused", async () => (await refusedWith("draft_refused", {}, {}, {}, { fetchImpl: modelFetch("Wallet Black Wallet Leather Wallet Card") })).r.body.refusal_reason === "keyword_stuffing");
await check("draft: unchanged text refused", async () => (await refusedWith("draft_refused", {}, {}, {}, { fetchImpl: modelFetch(LIVE_TITLE) })).r.body.refusal_reason === "unchanged");
await check("draft: lost fingerprint refused", async () => {
  const lostText = "Black Leather Card Wallet Slim Front Pocket";
  const x = await refusedWith("draft_refused", { trials: [{ id: "t1", product_id: PID, sku: "KK-0101", field: "ebay_title", kind: "forward", status: "lost", is_test: false, after_text: lostText, after_fingerprint: C.fingerprint("ebay_title", lostText), written_at: null, dedupe_key: "k1" }] }, {}, {}, { fetchImpl: modelFetch(lostText) });
  return x.r.body.refusal_reason === "fingerprint_lost";
});
await check("draft: dry_run never calls the model or eBay write", async () => { const f = modelFetch("x"); const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE }); const r = await M.runListingAuto(deps(db, eb, { fetchImpl: f }), { product_id: PID, dry_run: true }); return r.body.ok && r.body.written === false && f.calls === 0 && eb.updates.length === 0 && db.t.brain_listing_text_trials.length === 0; });
await check("draft: provided after_text is validated the same way", async () => (await refusedWith("draft_refused", {}, {}, { after_text: "BEST Black Leather Card Wallet" })).ok);

// ---------------------------------------------------------------------------
// retry + read back + idempotent retry
// ---------------------------------------------------------------------------
await check("retry: 429 then success (2 more max, backoff from core), re-reads get_item before retry", async () => {
  const sleeps = []; const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE, failPlan: [429] });
  const r = await M.runListingAuto(deps(db, eb, { sleeps }), { product_id: PID });
  const iFirstPut = eb.calls.findIndex((c) => c.action === "update_item");
  return r.body.written === true && eb.updates.length === 2 && sleeps[0] === C.RETRY_BACKOFF_MS[0] && eb.calls[iFirstPut + 1].action === "get_item";
});
await check("retry: 5xx three times -> failed after 3 attempts, act row failed, decision failed", async () => {
  const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE, failPlan: [503, 502, 500] });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID });
  return r.body.error === "update_failed" && eb.updates.length === 3 && db.t.brain_act_log[0].status === "failed" && db.t.brain_listing_text_trials[0].status === "failed" && db.t.brain_decisions.some((d) => d.status === "failed");
});
await check("retry: 400 is not retried", async () => { const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE, failPlan: [400] }); const r = await M.runListingAuto(deps(db, eb), { product_id: PID }); return r.body.error === "update_failed" && eb.updates.length === 1; });
await check("retry: write landed despite 5xx -> re-read sees it, no second write", async () => {
  const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE, failPlan: [503], applyOnFail: true });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID });
  return r.body.written === true && r.body.already_live === true && eb.updates.length === 1;
});
await check("retry: a later call for a failed trial re-reads get_item and resumes (decision failed -> approved -> acted)", async () => {
  const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE, failPlan: [400] });
  await M.runListingAuto(deps(db, eb), { product_id: PID });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID });
  return r.body.written === true && db.t.brain_listing_text_trials.length === 1 && db.t.brain_listing_text_trials[0].status === "live" && db.t.brain_decisions.some((d) => d.actor === "listing-text-optimizer" && d.status === "acted");
});
await check("readback: mismatch -> trial readback_failed + one health note (dedupe by eastern date), no experiment", async () => {
  const db = makeDb(seed()); const eb = makeEbay({ title: LIVE_TITLE, readbackLie: true });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID });
  const n = db.t.brain_notifications;
  return r.body.read_back === false && db.t.brain_listing_text_trials[0].status === "readback_failed" && n.length === 1 && n[0].dedupe_key === "listing-text-optimize-fail:2026-12-14" && n[0].theme === "health" && db.t.brain_experiments.length === 0;
});
await check("health: a failed note insert never changes the result", async () => {
  const db = makeDb(seed()); db.failTables.add("brain_notifications"); const eb = makeEbay({ title: LIVE_TITLE, readbackLie: true });
  const r = await M.runListingAuto(deps(db, eb), { product_id: PID });
  return r.body.written === true && r.body.health && r.body.health.written === false;
});
await check("health: note carries no buyer names (only reason, SKUs, failures)", () => /payload: \{ item_id: HEALTH_FAIL_PREFIX, propose_only: true, plan: "brain\/49", reason: info\.reason, skus, failures \}/.test(MOD_SRC) && !/buyer/i.test(MOD_SRC.replace(/no buyer names|No buyer names/gi, "")));

// ---------------------------------------------------------------------------
// settle: restore / champion / rest
// ---------------------------------------------------------------------------
const AFTER = "Black Leather Card Wallet Slim Front Pocket";
function liveTrial(over = {}) {
  return { id: "22222222-2222-4222-8222-222222222222", product_id: PID, sku: "KK-0101", field: "ebay_title", kind: "forward", role: "initial", status: "live", is_test: false, before_text: LIVE_TITLE, after_text: AFTER, after_fingerprint: C.fingerprint("ebay_title", AFTER), experiment_id: "e1", act_log_id: "a1", written_at: new Date(NOW - 30 * DAY).toISOString(), dedupe_key: "kf", ...over };
}
function closedExp(outcome, over = {}) {
  const status = outcome === "keep" ? "kept" : outcome === "revert" ? "reverted" : outcome === "inconclusive" ? "inconclusive" : "cancelled";
  return { id: "e1", sku: "KK-0101", status, outcome: outcome === "cancelled" ? null : outcome, closed_reason: null, metrics_after: { profit_per_unit_cents: 600, window_units: 4 }, is_test: false, policy_flags: { plan: "brain/49" }, ...over };
}
async function settle(trial, exp, champs = [], ebayInit = {}, settingsOver = {}) {
  const db = makeDb(seed({ trials: [trial], experiments: [exp], champions: champs, settings: settingsOver }));
  db.t.brain_act_log.push({ id: "a1", act_type: "ebay_listing_text_auto", status: "applied", created_at: new Date(NOW - 30 * DAY).toISOString() });
  const eb = makeEbay({ title: AFTER, ...ebayInit });
  const r = await M.runListingAuto(deps(db, eb), { mode: "listing_auto", action: "settle" });
  return { r, db, eb };
}
await check("settle: revert restores before_text, marks auto_revert_executed, trial reverted", async () => {
  const { r, db, eb } = await settle(liveTrial(), closedExp("revert"));
  const t = db.t.brain_listing_text_trials;
  return r.body.items[0].result === "restored" && eb.title === LIVE_TITLE && eb.updates.length === 1 && t.find((x) => x.kind === "forward").status === "reverted" && t.find((x) => x.kind === "restore").status === "restored" && db.t.brain_experiments[0].policy_flags.auto_revert_executed === true && db.t.brain_act_log.find((a) => a.id === "a1").status === "undone" && db.t.brain_act_log.some((a) => a.act_type === "ebay_listing_text_auto_restore" && a.undo_of === "a1");
});
await check("settle: early harm (closed_reason early_harm_stop) restores", async () => { const { r, eb } = await settle(liveTrial(), closedExp("revert", { closed_reason: "early_harm_stop" })); return r.body.items[0].verdict === "early_harm" && r.body.items[0].result === "restored" && eb.title === LIVE_TITLE; });
await check("settle: restore skipped when live text no longer equals after_text (edited_elsewhere), lost recorded", async () => { const { r, db, eb } = await settle(liveTrial(), closedExp("revert"), [], { title: "Justin Edited This" }); return r.body.items[0].result === "edited_elsewhere" && eb.updates.length === 0 && db.t.brain_listing_text_trials[0].status === "reverted"; });
await check("settle: restore waits when kill switch is off (trial stays live)", async () => { const { r, db, eb } = await settle(liveTrial(), closedExp("revert"), [], {}, { acts_enabled: false }); return r.body.items[0].result === "kill_switch_off" && eb.updates.length === 0 && db.t.brain_listing_text_trials[0].status === "live"; });
await check("settle: keep -> champion (profit/unit) + next_challenge_at +14d", async () => {
  const { r, db, eb } = await settle(liveTrial(), closedExp("keep"));
  const c = db.t.brain_listing_text_champions[0];
  return r.body.items[0].result === "champion" && eb.updates.length === 0 && c.champion_text === AFTER && c.outcome === "keep" && c.profit_per_unit === 6 && Date.parse(c.next_challenge_at) === NOW + 14 * DAY && db.t.brain_listing_text_trials[0].status === "kept";
});
await check("settle: inconclusive -> keep live text, rest 14d", async () => { const { r, db, eb } = await settle(liveTrial(), closedExp("inconclusive")); const c = db.t.brain_listing_text_champions[0]; return r.body.items[0].result === "rest" && eb.updates.length === 0 && c.outcome === "inconclusive" && Date.parse(c.next_challenge_at) === NOW + 14 * DAY && db.t.brain_listing_text_trials[0].status === "inconclusive"; });
const CHAMP = { id: "c1", product_id: PID, sku: "KK-0101", field: "ebay_title", champion_text: LIVE_TITLE, champion_fingerprint: C.fingerprint("ebay_title", LIVE_TITLE), outcome: "keep", profit_per_unit: 8, challenges_lost: 0, next_challenge_at: new Date(NOW - 20 * DAY).toISOString() };
await check("settle: challenger keep with lower profit/unit loses -> restore champion, record lost, challenges_lost+1", async () => {
  const { r, db, eb } = await settle(liveTrial({ role: "challenger", champion_id: "c1" }), closedExp("keep"), [CHAMP]);
  const c = db.t.brain_listing_text_champions[0];
  return r.body.items[0].result === "restored" && eb.title === LIVE_TITLE && db.t.brain_listing_text_trials.find((x) => x.kind === "forward").status === "lost" && c.challenges_lost === 1 && Date.parse(c.next_challenge_at) === NOW + 14 * DAY && c.champion_text === LIVE_TITLE;
});
await check("settle: challenger revert -> restore champion text", async () => { const { r, eb } = await settle(liveTrial({ role: "challenger" }), closedExp("revert"), [CHAMP]); return r.body.items[0].result === "restored" && eb.title === LIVE_TITLE; });
await check("settle: challenger keep with higher profit/unit becomes champion", async () => { const { r, db } = await settle(liveTrial({ role: "challenger" }), closedExp("keep", { metrics_after: { profit_per_unit_cents: 900 } }), [CHAMP]); const c = db.t.brain_listing_text_champions[0]; return r.body.items[0].result === "champion" && c.champion_text === AFTER && c.profit_per_unit === 9; });
await check("settle: challenger with unknown profit fails toward the champion", async () => { const { r, eb } = await settle(liveTrial({ role: "challenger" }), closedExp("keep", { metrics_after: {} }), [CHAMP]); return r.body.items[0].result === "restored" && eb.title === LIVE_TITLE; });
await check("settle: still-active experiment is left alone", async () => { const { r, eb } = await settle(liveTrial(), { ...closedExp("keep"), status: "active", outcome: null }); return r.body.closed === 0 && eb.calls.length === 0; });
await check("settle: dry_run decides but writes nothing", async () => { const db = makeDb(seed({ trials: [liveTrial()], experiments: [closedExp("revert")] })); const eb = makeEbay({ title: AFTER }); const r = await M.runListingAuto(deps(db, eb), { action: "settle", dry_run: true }); return r.body.items[0].action === "restore" && eb.updates.length === 0 && db.t.brain_listing_text_trials.length === 1 && db.t.brain_listing_text_trials[0].status === "live"; });

// ---------------------------------------------------------------------------
// explicit restore (smoke cleanup)
// ---------------------------------------------------------------------------
await check("restore: puts before_text back, cancels the active test experiment", async () => {
  const db = makeDb(seed({ trials: [liveTrial({ is_test: true })], experiments: [{ ...closedExp("keep"), status: "active", outcome: null, is_test: true }] }));
  const eb = makeEbay({ title: AFTER });
  const r = await M.runListingAuto(deps(db, eb), { action: "restore", trial_id: "22222222-2222-4222-8222-222222222222" });
  return r.body.ok && r.body.restored === true && r.body.read_back === true && eb.title === LIVE_TITLE && db.t.brain_experiments[0].status === "cancelled" && db.t.brain_listing_text_trials.find((x) => x.kind === "forward").status === "restored";
});
await check("restore: refused when live text was changed by someone else", async () => {
  const db = makeDb(seed({ trials: [liveTrial()] })); const eb = makeEbay({ title: "Someone Else" });
  const r = await M.runListingAuto(deps(db, eb), { action: "restore", trial_id: "22222222-2222-4222-8222-222222222222" });
  return r.body.restored === false && r.body.skipped === "edited_elsewhere" && eb.updates.length === 0;
});
await check("restore: re-checks do-not-list (fail closed) before writing", async () => {
  const db = makeDb(seed({ trials: [liveTrial()], product: { ebay_do_not_list: null } })); const eb = makeEbay({ title: AFTER });
  const r = await M.runListingAuto(deps(db, eb), { action: "restore", trial_id: "22222222-2222-4222-8222-222222222222" });
  return r.body.ok === false && r.body.error === "do_not_list" && eb.updates.length === 0;
});
await check("entry: unknown action is 400", async () => (await M.runListingAuto(deps(makeDb(seed()), makeEbay({ title: "x" })), { action: "end_listing" })).status === 400);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
