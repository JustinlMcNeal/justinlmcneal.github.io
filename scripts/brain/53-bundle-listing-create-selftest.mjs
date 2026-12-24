#!/usr/bin/env node
// KK Brain plan 53 bundle listing create -- pure pack rules (phase 3) + shell/publish/nightly helpers (phase 4) self-test.
// Run: node scripts/brain/53-bundle-listing-create-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SHARED = join(ROOT, "supabase", "functions", "_shared");
const CORE_PATH = join(SHARED, "bundleListingCreateCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);
const P54 = await import(pathToFileURL(join(SHARED, "priceOfferOptimizeCore.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Purity
const imports = SRC.split("\n").filter((l) => /^\s*import\s/.test(l));
check("only sibling pure imports", () => imports.length === 3 && imports.every((l) => /from "\.\/(brainPriceFloor|priceOfferOptimizeCore|listingCreateAfterReceiveCore)\.ts";$/.test(l)));
check("no Deno, node:, URL imports, fetch, jsr or npm", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));

// Constants
check("frozen coins", () => eq(C.FROZEN_COIN_CODES, ["KK-0067", "KK-0069", "KK-0067-0069B"]));
check("locked packs", () => eq(C.LOCKED_PACK_CODES, ["KK-0016B", "KK-0017B", "KK-0059B"]));
check("cap 2, bar $2", () => C.NIGHTLY_PACK_CAP === 2 && C.PROFIT_BAR_USD === 2);
check("mode/act/flag/theme", () => C.BUNDLE_LISTING_MODE === "bundle_listing_create" && C.BUNDLE_LISTING_ACT === "bundle_create_auto" && C.BUNDLE_LISTING_FLAG === "bundle_listing_auto" && C.BUNDLE_LISTING_THEME === "bundle_draft");

// Who / when
check("profit check needs live single", () => eq(C.canStart({ source: "profit_check", singleLive: false, singleSales: 3 }), { ok: false, reason: "single_not_live" }));
check("profit check needs a sale", () => eq(C.canStart({ source: "profit_check", singleLive: true, singleSales: 0 }), { ok: false, reason: "no_sale" }));
check("profit check with sale ok", () => C.canStart({ source: "profit_check", singleLive: true, singleSales: 1 }).ok === true);
check("team mark needs live single", () => C.canStart({ source: "team_mark", singleLive: false }).ok === false);
check("team mark live ok without sale", () => C.canStart({ source: "team_mark", singleLive: true, singleSales: 0 }).ok === true);
check("active pack skipped", () => C.canStart({ source: "team_mark", singleLive: true, packActive: true }).reason === "pack_already_active");
check("bad source", () => C.canStart({ source: "receive", singleLive: true }).reason === "bad_source");

// Kind
check("same 2-pack default", () => eq(C.chooseKind({ source: "profit_check", singleCode: "kk-0040" }), { ok: true, kind: "same_2pack", members: [{ code: "KK-0040", qty: 2 }] }));
check("mixed not chosen when thin", () => C.chooseKind({ source: "profit_check", singleCode: "KK-0040", mixedWith: ["KK-0041"], mixedProfitUsd: 3 }).kind === "same_2pack");
check("mixed when clearly worth", () => C.chooseKind({ source: "profit_check", singleCode: "KK-0040", mixedWith: ["KK-0041"], mixedProfitUsd: 4 }).kind === "mixed");
check("mixed when marked", () => eq(C.chooseKind({ source: "team_mark", markedKind: "mixed", singleCode: "KK-0040", mixedWith: ["KK-0041", "KK-0041"] }).members, [{ code: "KK-0040", qty: 1 }, { code: "KK-0041", qty: 1 }]));
check("no combination explosion", () => C.chooseKind({ source: "team_mark", markedKind: "mixed", singleCode: "KK-0040", mixedWith: ["KK-0041", "KK-0042", "KK-0043"] }).ok === false);
check("marked mixed without others refused", () => C.chooseKind({ source: "team_mark", markedKind: "mixed", singleCode: "KK-0040" }).ok === false);

// Shell code
check("shell code <single>B", () => C.shellCodeFor("KK-0040") === "KK-0040B");
check("locked pack codes never reused", () => ["KK-0016", "KK-0017", "KK-0059"].every((c) => C.shellCodeFor(c) === null));
check("taken code not reused", () => C.shellCodeFor("KK-0040", ["kk-0040b"]) === null);
check("pack of a pack refused", () => C.shellCodeFor("KK-0040B") === null);

// Floor
const unit = { code: "KK-0040", qty: 2, landedUsd: 3, weightG: 100, singlePriceCents: 1200 };
const oneFloor = P54.hardFloorCents({ channel: "ebay", landedUsd: 3, weightG: 100, adPct: 0 });
check("summed floor = per-unit floor x qty", () => oneFloor > 0 && C.summedFloorCents([unit], "ebay") === oneFloor * 2);
check("mixed floor sums members", () => C.summedFloorCents([{ ...unit, qty: 1 }, { code: "KK-0041", qty: 1, landedUsd: 3, weightG: 100 }], "ebay") === oneFloor * 2);
check("floor unknown cost refuses", () => C.summedFloorCents([{ ...unit, landedUsd: null }], "ebay") === null);
check("floor bad qty refuses", () => C.summedFloorCents([{ ...unit, qty: 0 }], "ebay") === null);
check("worth: price at floor refused", () => C.checkWorth({ packPriceCents: oneFloor * 2, members: [unit] }).reason === "below_floor");
check("worth: unknown cost refused", () => C.checkWorth({ packPriceCents: 4000, members: [{ ...unit, landedUsd: null }] }).reason === "floor_unknown");
const good = C.checkWorth({ packPriceCents: 4000, members: [unit] });
check("worth: good pack passes", () => good.ok === true && good.packProfitUsd >= 2 && good.packProfitUsd >= good.singlesProfitUsd && good.floorCents === oneFloor * 2);
check("worth: loses to singles refused", () => C.checkWorth({ packPriceCents: 4000, members: [{ ...unit, singlePriceCents: 3000 }] }).reason === "not_worth_selling");
check("worth: unknown single price refused", () => C.checkWorth({ packPriceCents: 4000, members: [{ ...unit, singlePriceCents: null }] }).reason === "not_worth_selling");

// Guards
const okMember = { code: "KK-0040", name: "Koi fish keychain", ebayDoNotList: false, backorder: false };
const guard = (over = {}, m = {}) => C.checkGuards({ packCode: "KK-0040B", packTitle: "Koi fish keychain 2-pack", packDoNotList: false, members: [{ ...okMember, ...m }], ...over });
check("guards: clean pack ok", () => guard().ok === true);
check("guards: frozen coin member", () => guard({ packCode: "KK-0067B" }, { code: "KK-0067" }).reason === "frozen_coin");
check("guards: koi coin member", () => guard({}, { code: "KK-0069" }).reason === "frozen_coin");
check("guards: lucky set pack", () => guard({ packCode: "KK-0067-0069B" }).reason === "frozen_coin");
check("guards: locked pack", () => guard({ packCode: "KK-0016B" }).reason === "locked_pack");
check("guards: DNL member refused", () => guard({}, { ebayDoNotList: true }).reason === "do_not_list");
check("guards: DNL unknown fails closed", () => guard({}, { ebayDoNotList: null }).reason === "do_not_list");
check("guards: DNL pack refused", () => guard({ packDoNotList: true }).reason === "do_not_list");
check("guards: backorder refused", () => guard({}, { backorder: true }).reason === "backorder");
check("guards: hack order refused", () => guard({}, { hackOrder: true }).reason === "backorder");
check("guards: open experiment refused", () => guard({}, { openExperiment: true }).reason === "open_experiment");
check("guards: licensed member name", () => guard({}, { name: "Labubu plush keychain" }).reason === "ip_risk");
check("guards: licensed pack title", () => guard({ packTitle: "Hello Kitty charm 2-pack" }).reason === "ip_risk");
check("guards: licensed specific", () => guard({ specifics: ["Pokemon"] }).reason === "ip_risk");
check("guards: no members", () => C.checkGuards({ packCode: "KK-0040B", packDoNotList: false, members: [] }).ok === false);

// Photos, stock, fields
check("real photos only", () => eq(C.packPhotos(["https://x.test/a.jpg", "https://x.test/ai-generated/b.jpg", "http://x.test/c.jpg", "https://x.test/a.jpg"]), ["https://x.test/a.jpg"]));
check("qty from plan 48", () => C.packQty({ data: 3 }) === 3 && C.packQty({ data: [2] }) === 2);
check("qty null/error/0 holds", () => C.packQty({ data: null }) === null && C.packQty({ error: { m: 1 } }) === null && C.packQty({ data: 0 }) === null && C.packQty(null) === null);
const fields = { title: "Koi fish keychain 2-pack", categoryId: "1234", priceCents: 4000, weightG: 200, condition: "NEW" };
check("hold: no photos", () => C.holdReason({ photos: [], qty: 2, fields }).reason === "no_real_photos");
check("hold: no stock", () => C.holdReason({ photos: ["https://x.test/a.jpg"], qty: null, fields }).reason === "no_stock");
check("hold: missing field", () => eq(C.holdReason({ photos: ["https://x.test/a.jpg"], qty: 2, fields: { ...fields, categoryId: "" } }), { hold: true, reason: "missing_required_field", detail: "categoryId" }));
check("no hold when complete", () => C.holdReason({ photos: ["https://x.test/a.jpg"], qty: 2, fields }).hold === false);

// Cap and dedupe
check("cap", () => C.capRemaining(0) === 2 && C.capRemaining(1) === 1 && C.capRemaining(2) === 0 && C.capRemaining(5) === 0);
const ms = Date.UTC(2026, 11, 15, 3, 0, 0); // 10 PM ET Dec 14
check("eastern date", () => C.easternDate(ms) === "2026-12-14");
check("bell dedupe key", () => C.holdBellDedupeKey("KK-0040B", ms) === "bundle-listing-create-hold:KK-0040B:2026-12-14");
check("health dedupe key", () => C.healthDedupeKey(ms) === "bundle-listing-create-fail:2026-12-14");

// One-shot decision
const base = { start: { source: "profit_check", singleLive: true, singleSales: 2 }, guards: { packCode: "KK-0040B", packTitle: "Koi fish keychain 2-pack", packDoNotList: false, members: [okMember] }, worth: { packPriceCents: 4000, members: [unit] }, photos: ["https://x.test/a.jpg"], qty: { data: 2 }, fields, createdTonight: 0 };
check("decide: publish", () => { const d = C.decidePack(base); return d.action === "publish" && d.qty === 2 && d.floorCents === oneFloor * 2; });
check("decide: coin refused", () => C.decidePack({ ...base, guards: { ...base.guards, members: [{ ...okMember, code: "KK-0067" }] } }).reason === "frozen_coin");
check("decide: floor refused", () => C.decidePack({ ...base, worth: { ...base.worth, packPriceCents: 500 } }).reason === "below_floor");
check("decide: DNL refused", () => C.decidePack({ ...base, guards: { ...base.guards, members: [{ ...okMember, ebayDoNotList: true }] } }).action === "refuse");
check("decide: backorder refused", () => C.decidePack({ ...base, guards: { ...base.guards, members: [{ ...okMember, backorder: true }] } }).reason === "backorder");
check("decide: licensed refused", () => C.decidePack({ ...base, guards: { ...base.guards, packTitle: "Labubu 2-pack" } }).reason === "ip_risk");
check("decide: no stock held", () => C.decidePack({ ...base, qty: { data: 0 } }).action === "hold");
check("decide: cap skip", () => C.decidePack({ ...base, createdTonight: 2 }).reason === "cap_reached");
check("decide: not live skip", () => C.decidePack({ ...base, start: { ...base.start, singleLive: false } }).action === "skip");

// ---------- Phase 4: shell, publish, holds, nightly (bundleListingCreate.ts) ----------
const RUN_PATH = join(SHARED, "bundleListingCreate.ts");
const RUN_SRC = readFileSync(RUN_PATH, "utf8").replace(/\r\n/g, "\n");
const R = await import(pathToFileURL(RUN_PATH).href);
const runImports = RUN_SRC.split("\n").filter((l) => /^\s*import\s/.test(l) || /^\} from "/.test(l));
check("p4: only the pure core is imported", () => runImports.length >= 2 && runImports.every((l) => /^import \{$|from "\.\/bundleListingCreateCore\.ts";$/.test(l) || /from "\.\/brainPriceFloor\.ts";/.test(l) || /from "\.\/brainPaidLabel\.ts";/.test(l) || /from "\.\/listingDiagnosisMultiBuyPackConsumer\.ts";/.test(l)));
check("p4: no Deno, node:, URL, jsr or npm imports", () => !/Deno\.|from "node:|from "https?:|jsr:|npm:|require\(/.test(RUN_SRC));
check("p4: never ends or withdraws a listing", () => !/end_item|withdraw|EndItem|end_listing/i.test(RUN_SRC.replace(/^\/\/.*$/gm, "")));
check("p4: cron constants", () => R.CRON_JOB_NAME === "brain-bundle-listing-create-daily" && R.CRON_SCHEDULE === "30 9,10 * * *" && R.NIGHTLY_RUN_HOUR_ET === 5 && R.CRON_TIMEOUT_MS === 120000);
check("p4: modes", () => R.BUNDLE_CREATE_AUTO_MODE === "bundle_create_auto" && R.PULSE_MODE === "bundle_listing_create");
check("p4: 5 AM ET hour guard (winter 10:30 UTC runs, 09:30 skips)", () => R.shouldRunAtHour(Date.parse("2026-12-15T10:30:00Z")) && !R.shouldRunAtHour(Date.parse("2026-12-15T09:30:00Z")));
check("p4: 5 AM ET hour guard (summer 09:30 UTC runs)", () => R.shouldRunAtHour(Date.parse("2026-07-15T09:30:00Z")) && !R.shouldRunAtHour(Date.parse("2026-07-15T10:30:00Z")));
check("p4: dry_run / force skip the hour guard", () => R.shouldRunAtHour(Date.parse("2026-12-15T15:00:00Z"), { dryRun: true }) && R.shouldRunAtHour(Date.parse("2026-12-15T15:00:00Z"), { force: true }));
check("p4: pack price 90% to x.99", () => R.packPriceCents([{ code: "KK-0100", qty: 2, landedUsd: 3, singlePriceCents: 1299 }]) === 2299);
check("p4: pack price unknown single -> null", () => R.packPriceCents([{ code: "KK-0100", qty: 2, landedUsd: 3, singlePriceCents: null }]) === null);
check("p4: pack title <= 80", () => R.packTitle("same_2pack", ["x".repeat(30) + " " + "y".repeat(60)]).length <= 80 && R.packTitle("same_2pack", ["Cat Keychain"]) === "2-Pack Cat Keychain");
check("p4: mixed code frozen coin -> null", () => R.mixedPackCode("KK-0067", ["KK-0069"]) === null);
check("p4: mixed code", () => R.mixedPackCode("KK-0012", ["KK-0034"]) === "KK-0012-0034B");
check("p4: bundle rules sum repeated members", () => { const r = R.buildBundleRules("pv", [{ productId: "p", variantId: "v1", qty: 2 }]); return r.length === 1 && r[0].component_qty === 2 && r[0].rule_type === "virtual_bundle" && r[0].is_active === true; });
check("p4: shell inactive until publish, DNL false", () => { const s = R.buildShellProduct({ packCode: "KK-0100B", title: "2-Pack Cat", priceCents: 2299, landedUsdSum: 6, weightGSum: 100, ebayCategoryId: "123", categoryId: null, photos: ["https://x/a.jpg"] }); return s.is_active === false && s.ebay_do_not_list === false && s.price === 22.99 && s.code === "KK-0100B" && !!s.slug; });
check("p4: shell variant stock 0", () => { const v = R.buildShellVariant("p", "KK-0100B", "same_2pack", 6); return v.stock === 0 && v.sku === "KK-0100B" && v.unit_cost_override_cents === 600; });
check("p4: gate kill switch", () => R.bundleGate({ acts_enabled: false }, { isTest: false }).code === "kill_switch_off");
check("p4: gate flag off", () => R.bundleGate({ acts_enabled: true, act_type_enabled: { bundle_listing_auto: false }, daily_caps: { bundle_listing_auto: 2 } }, { isTest: false }).code === "act_type_disabled");
check("p4: gate is_test skips flag only", () => R.bundleGate({ acts_enabled: true, act_type_enabled: {}, daily_caps: { bundle_listing_auto: 2 } }, { isTest: true }).ok === true);
check("p4: gate cap never above 2", () => R.bundleGate({ acts_enabled: true, act_type_enabled: { bundle_listing_auto: true }, daily_caps: { bundle_listing_auto: 9 } }, { isTest: false }).cap === 2);
check("p4: gate unreadable", () => R.bundleGate(null, { isTest: false }).code === "settings_unavailable");
check("p4: classify publish", () => R.classifyPublish({ http: 200, body: { outcome: "published" } }).outcome === "published" && R.classifyPublish({ http: 200, body: { outcome: "held", reason: "no_category" } }).outcome === "held" && R.classifyPublish({ http: 500, body: null }).outcome === "error");
check("p4: mark status", () => R.markStatusFor({ action: "refuse", reason: "frozen_coin" }) === "refused" && R.markStatusFor({ action: "skip", reason: "cap_reached" }) === null && R.markStatusFor({ action: "hold", reason: "no_stock" }) === "held");
check("p4: dedupe keys", () => C.healthDedupeKey(Date.parse("2026-12-15T10:30:00Z")) === "bundle-listing-create-fail:2026-12-15");

// Fake service: flag off -> refused before any candidate read or publish.
function fakeService(settings) {
  const calls = [];
  const chain = (table) => { const q = { _t: table }; for (const m of ["select", "eq", "in", "gte", "order", "limit", "update", "insert", "upsert"]) q[m] = () => q; q.maybeSingle = async () => (table === "brain_settings" ? { data: settings, error: null } : { data: null, error: null }); q.then = (res) => res({ data: [], error: null }); return q; };
  return { calls, from: (t) => { calls.push(t); return chain(t); }, rpc: async () => ({ data: null, error: null }) };
}
{
  const svc = fakeService({ acts_enabled: true, act_type_enabled: { bundle_listing_auto: false }, daily_caps: { bundle_listing_auto: 2 } });
  let published = 0;
  const r = await R.runBundleCreateAuto(svc, {}, { publish: async () => { published++; return { http: 200, body: { outcome: "published" } }; } });
  check("p4: run refuses when flag off (no reads past settings, no publish)", () => r.body.ok === false && r.body.error === "act_type_disabled" && published === 0 && svc.calls.length === 1);
  const svc2 = fakeService({ acts_enabled: true, act_type_enabled: { bundle_listing_auto: true }, daily_caps: { bundle_listing_auto: 2 } });
  const r2 = await R.runBundleCreateAuto(svc2, { dry_run: true }, { publish: async () => { published++; return { http: 200, body: {} }; } });
  check("p4: dry run with no candidates writes nothing", () => r2.body.ok === true && r2.body.published === 0 && published === 0 && !svc2.calls.includes("brain_notifications"));
}

// Revive queued pack marks bypass only the diagnosed pack-lever routing (Justin 2026-12-23).
{
  const PC_PATH = join(SHARED, "listingDiagnosisMultiBuyPackConsumer.ts");
  const PC = await import(pathToFileURL(PC_PATH).href);
  const reviveMark = { last_result: { step: "queued", by: "revive", plan: "brain/58" } };
  check("revive mark detected from last_result.by; team / profit-check marks are not", () =>
    R.isReviveQueuedMark(reviveMark) === true && R.isReviveQueuedMark({ last_result: { step: "queued" } }) === false && R.isReviveQueuedMark({ last_result: null }) === false);
  const dRow = (sku, cause, lever, x = {}) => ({ sku, cause, lever, rank: 1, review_status: "confirmed", reviewed_lever: null, reviewed_rank: null, ebay_item_group_key: null, evidence: {}, ...x });
  const prods = ["KK-0010", "KK-0028", "KK-0030", "KK-0040"].map((code, i) => ({ id: "p" + i, code, ebay_sku: code, ebay_do_not_list: false, site_only_backorder: false }));
  const rows = [
    dRow("KK-0010", "healthy", null),
    dRow("KK-0028", "visibility_first", "category"),
    dRow("KK-0030", "label_cost", "pack", { evidence: { open_experiment: { lever: "title" } } }),
    dRow("KK-0040", "healthy", null),
  ];
  const cands = prods.map((p) => ({ product_id: p.id, sku: p.code, kind: "pack" }));
  const g = PC.gateMultiBuyPackWrites(cands, rows, prods);
  const skip = (code) => g.skipBy[code];
  const diag = { held: g.held };
  check("revive marks for KK-0010 (healthy) and KK-0028 (category) bypass the pack-lever skip", () =>
    String(skip("KK-0010")).startsWith("lever_") && String(skip("KK-0028")).startsWith("lever_")
    && R.reviveMarkBypassesDiagnosis({ reviveQueued: true }, diag, skip("KK-0010"))
    && R.reviveMarkBypassesDiagnosis({ reviveQueued: true }, diag, skip("KK-0028")));
  check("non-Revive mark with the same lever skip does not bypass", () =>
    !R.reviveMarkBypassesDiagnosis({ reviveQueued: false }, diag, skip("KK-0040")) && !R.reviveMarkBypassesDiagnosis({}, diag, skip("KK-0040")));
  check("revive mark still blocked by another open experiment", () =>
    skip("KK-0030") === "open_experiment" && !R.reviveMarkBypassesDiagnosis({ reviveQueued: true }, diag, skip("KK-0030")));
  const dnl = PC.gateMultiBuyPackWrites([{ product_id: "p0", sku: "KK-0010", kind: "pack" }], rows, prods.map((p) => p.code === "KK-0010" ? { ...p, ebay_do_not_list: true } : p));
  check("revive mark still blocked by ebay_do_not_list (protected)", () =>
    dnl.skipBy["KK-0010"] === "protected" && !R.reviveMarkBypassesDiagnosis({ reviveQueued: true }, { held: dnl.held }, dnl.skipBy["KK-0010"]));
  const held = PC.gateMultiBuyPackWrites(cands, [], prods);
  check("revive mark does not bypass a diagnosis hold (no diagnosis today)", () =>
    !!held.held && !R.reviveMarkBypassesDiagnosis({ reviveQueued: true }, { held: held.held }, "diagnosis_hold"));
  check("runner wires the bypass and still runs processCandidate guards (do-not-list, stock, floor)", () =>
    /reviveMarkBypassesDiagnosis\(c, diagnosis, diagnosis\.skipById\.get\(c\.singleProductId\)\)/.test(RUN_SRC)
    && /reviveQueued: isReviveQueuedMark\(m\)/.test(RUN_SRC)
    && /decidePack\(/.test(RUN_SRC) && /no_stock/.test(RUN_SRC));
  // Safety guards after the bypass: do-not-list and an unrelated open experiment still refuse the pack.
  const guardBase = { packCode: "KK-0010B", packTitle: "KK item 2 pack", packDoNotList: false, members: [{ code: "KK-0010", name: "KK item", ebayDoNotList: false, backorder: false, hackOrder: false, openExperiment: false }] };
  check("guards: do-not-list member refused", () => C.checkGuards({ ...guardBase, members: [{ ...guardBase.members[0], ebayDoNotList: true }] }).reason === "do_not_list");
  check("guards: open experiment on member refused", () => C.checkGuards({ ...guardBase, members: [{ ...guardBase.members[0], openExperiment: true }] }).reason === "open_experiment");
  check("guards: clean member passes", () => C.checkGuards(guardBase).ok === true);
}
// Wiring (text checks; Deno files are not executed here).
const SAFE_SRC = readFileSync(join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts"), "utf8");
const PULSE_SRC = readFileSync(join(ROOT, "supabase", "functions", "brain-ebay-pulse", "index.ts"), "utf8");
check("p4: safe-act wires bundle_create_auto for cron/service callers", () => /autoBody\?\.mode === BUNDLE_CREATE_AUTO_MODE/.test(SAFE_SRC) && /runBundleCreateAuto\(/.test(SAFE_SRC));
check("p4: safe-act admin bundle_create_auto -> 401", () => /bundle_create_auto runs only from the cron secret or the service key\.", \{ mode: "bundle_create_auto" \}, 401\)/.test(SAFE_SRC));
check("p4: pack go-live bypass only via internal option", () => /bundleOpts\?\.bundlePack === true/.test(SAFE_SRC) && !/b\.bundle_pack|body\.bundle_pack/.test(SAFE_SRC));
check("p4: pulse mode bundle_listing_create", () => /mode === "bundle_listing_create"/.test(PULSE_SRC) && /runBundleListingCreatePulse\(/.test(PULSE_SRC));
const SCHED = readFileSync(join(ROOT, "scripts", "supabase", "schedule-bundle-listing-create-cron.mjs"), "utf8");
const CRON_SQL = readFileSync(join(ROOT, "supabase", "SETUP_BUNDLE_LISTING_CREATE_CRON.sql"), "utf8");
for (const [n, s] of [["schedule script", SCHED], ["cron SQL", CRON_SQL]]) {
  check("p4: " + n + " job, schedule, body, header, timeout", () => s.includes("brain-bundle-listing-create-daily") && s.includes("30 9,10 * * *") && s.includes("bundle_listing_create") && s.includes("x-cron-secret") && s.includes("120000"));
}
check("p4: runbook exists", () => readFileSync(join(ROOT, "docs", "ops", "bundle-listing-create.md"), "utf8").includes("bundle_create_auto"));

// Specifics gap fix (2026-12-14)
{
  const D = await import(pathToFileURL(join(SHARED, "brainListingCreateDraft.ts")).href);
  const single = { Brand: ["Unbranded"], Type: ["Bag Charm / Keychain"], Department: ["Women"], Color: ["Red, Gold, White"], Material: ["Resin"], MPN: ["KK-0013"] };
  const cat = ["Brand", "Type", "Color", "Department", "Material", "MPN"];
  check("specifics: pack copies the single's live specifics and sets MPN to the pack code", () => {
    const r = C.packAspectsFromSingle({ singleAspects: single, categoryAspectNames: cat, packCode: "KK-0013B", kind: "same_2pack", memberNames: ["Cherry Bag Charm"], memberQtyTotal: 2 });
    return r.ok && r.aspects.Type[0] === "Bag Charm / Keychain" && r.aspects.Color[0] === "Red, Gold, White" && r.aspects.Department[0] === "Women" && r.aspects.Brand[0] === "Unbranded" && r.aspects.MPN[0] === "KK-0013B" && r.added.length === 0;
  });
  check("specifics: bundle aspects set only when the category lists them", () => {
    const r = C.packAspectsFromSingle({ singleAspects: single, categoryAspectNames: [...cat, "Number in Pack", "Bundle Description"], packCode: "KK-0013B", kind: "same_2pack", memberNames: ["Cherry Bag Charm"], memberQtyTotal: 2 });
    const s = C.packAspectsFromSingle({ singleAspects: single, categoryAspectNames: [...cat, "Set Includes"], packCode: "KK-X", kind: "mixed", memberNames: ["Cherry Bag Charm", "Pearl Keychain"], memberQtyTotal: 2 });
    return r.ok && r.aspects["Number in Pack"][0] === "2" && r.aspects["Bundle Description"][0] === "2 x Cherry Bag Charm" && !("Set Includes" in r.aspects) && s.ok && s.aspects["Set Includes"][0] === "Cherry Bag Charm, Pearl Keychain";
  });
  check("specifics: never adds a Brand the single did not have; no single specifics -> not ok", () => {
    const r = C.packAspectsFromSingle({ singleAspects: { Type: ["Keychain"], Color: ["Red"], Department: ["Women"] }, categoryAspectNames: cat, packCode: "KK-0013B", kind: "same_2pack", memberNames: ["Cherry Bag Charm"], memberQtyTotal: 2 });
    const none = C.packAspectsFromSingle({ singleAspects: null, categoryAspectNames: cat, packCode: "KK-0013B", kind: "same_2pack", memberNames: [], memberQtyTotal: 2 });
    return r.ok && !("Brand" in r.aspects) && none.ok === false;
  });
  check("specifics: stored ebay_aspect rows fill required aspects in buildListingAspects", () => {
    const rows = C.packAspectSectionRows("pid", { Brand: ["Unbranded"], Type: ["Bag Charm / Keychain"], Department: ["Women"], Color: ["Red, Gold, White"] });
    const a = D.buildListingAspects({ name: "2-Pack Cherry Bag Charm" }, rows, null);
    return rows.every((r) => r.section === "ebay_aspect") && a.Type[0] === "Bag Charm / Keychain" && a.Department[0] === "Women" && a.Color[0] === "Red, Gold, White" && a.Brand[0] === "Unbranded";
  });
  check("specifics: products without ebay_aspect rows keep the default aspects", () => {
    const a = D.buildListingAspects({ name: "Cherry Bag Charm" }, [], null);
    // 546a6a0 defaults: Department "Unisex Adults", charm Type "Keychain", Color "Multicolor" when no pack rows exist.
    return a.Brand[0] === "Unbranded" && a.Department?.[0] === "Unisex Adults" && a.Department.length === 1 && a.Color?.[0] === "Multicolor";
  });
}
check("qty guard: dry-run estimate gives 0 packs when the single has no stock (KK-0035 case)", () => C.estimatePackQtyFromMembers([{ available: 0, qty: 2 }]) === 0);
check("qty guard: dry-run estimate uses the limiting member and holds on unreadable qty", () => C.estimatePackQtyFromMembers([{ available: 5, qty: 2 }, { available: 1, qty: 1 }]) === 1 && C.estimatePackQtyFromMembers([{ available: null, qty: 2 }]) === null);
check("qty guard: decidePack holds no_stock when plan 48 packs are 0", () => C.packQty({ data: 0 }) === null && C.packQty({ data: 1 }) === 1);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
