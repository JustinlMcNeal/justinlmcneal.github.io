#!/usr/bin/env node
// KK Brain plan 42 seller-initiated offers -- pure rules + Negotiation client self-test (phase 2) + modes / tick / cron / runbook source checks (phase 3).
// Run: node scripts/brain/42-seller-initiated-offers-selftest.mjs
// Imports the pure policy and client (Node 24 type stripping). Mock fetch only: no network, no eBay call.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const POLICY_PATH = join(SH, "brainSellerOfferPolicy.ts");
const NEG_PATH = join(SH, "ebayNegotiation.ts");
const MIG_PATH = join(ROOT, "supabase", "migrations", "20270227_seller_initiated_offers.sql");
const SELF_SQL = join(ROOT, "scripts", "supabase", "brain-seller-offer-selftest.sql");
const CHECK_SQL = join(ROOT, "scripts", "supabase", "brain-seller-offer-check.sql");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const P = await import(pathToFileURL(POLICY_PATH).href);
const N = await import(pathToFileURL(NEG_PATH).href);
const CORE = await import(pathToFileURL(join(SH, "priceOfferOptimizeCore.ts")).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOW = Date.parse("2026-12-14T15:00:00Z");
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

// Purity
for (const [name, path, allowed] of [["policy", POLICY_PATH, /from "\.\/priceOfferOptimizeCore\.ts"/], ["negotiation", NEG_PATH, /from "\.\/brainSellerOfferPolicy\.ts"/]]) {
  const src = read(path);
  const imports = src.split("\n").filter((l) => /^\s*import\s/.test(l));
  await check(name + ": single relative import", () => imports.length === 1 && allowed.test(imports[0]));
  await check(name + ": no Deno, node:, URL imports, jsr, npm, model", () => !/Deno\.|from "node:|from "https?:|jsr:|npm:|require\(|openai|anthropic|xai/i.test(src));
}
await check("policy has no fetch", () => !/\bfetch\(/.test(read(POLICY_PATH)));

// Constants
await check("flags and cap key", () => P.ACT_FLAG === "ebay_seller_offer" && P.AUTO_FLAG === "seller_offer_auto" && P.CAP_KEY === "ebay_seller_offer");
await check("cap default 5 max 10", () => P.DAILY_CAP_DEFAULT === 5 && P.DAILY_CAP_MAX === 10);
await check("discounts 15/10/5, 4 days (EBAY_US v1.1.2), 4-day frequency, judge 3 days", () => eq([...P.DISCOUNT_STEPS], [15, 10, 5]) && P.OFFER_DURATION_DAYS === 4 && P.FREQUENCY_DAYS === 4 && P.JUDGE_AFTER_DAYS === 3);
await check("frozen coins", () => eq([...P.FROZEN_LISTING_IDS], []) && eq([...P.FROZEN_SKUS], ["KK-0025", "KK-0034", "KK-0034B", "KK-0054"]));

// Mode
const S = (o) => ({ acts_enabled: true, act_type_enabled: { ebay_seller_offer: true, seller_offer_auto: false }, daily_caps: { ebay_seller_offer: 5 }, ...o });
await check("mode confirm when act on, auto off", () => P.resolveMode(S({})) === "confirm");
await check("mode auto when both on", () => P.resolveMode(S({ act_type_enabled: { ebay_seller_offer: true, seller_offer_auto: true } })) === "auto");
await check("mode off: kill switch / act flag off / missing / unreadable", () =>
  P.resolveMode(S({ acts_enabled: false })) === "off" && P.resolveMode(S({ act_type_enabled: { seller_offer_auto: true } })) === "off" &&
  P.resolveMode(S({ act_type_enabled: null })) === "off" && P.resolveMode(null) === "off" && P.resolveMode(S({ acts_enabled: "true" })) === "off");
await check("cap: default 5, clamp 10, string ok", () => P.resolveDailyCap({}) === 5 && P.resolveDailyCap(S({ daily_caps: { ebay_seller_offer: 50 } })) === 10 && P.resolveDailyCap(S({ daily_caps: { ebay_seller_offer: "7" } })) === 7 && P.resolveDailyCap(S({ daily_caps: { ebay_seller_offer: -3 } })) === 0);

// Dates / keys
await check("eastern date (late UTC is prior ET day)", () => P.easternDate(Date.parse("2026-12-14T03:30:00Z")) === "2026-12-13" && P.easternDate(NOW) === "2026-12-14");
await check("idempotency key listing + eastern date", () => P.idempotencyKey(" 123 ", "2026-12-14") === "seller-offer:123:2026-12-14");
await check("health dedupe key", () => P.healthDedupeKey("2026-12-14") === "seller-offer-fail:2026-12-14");

// Floor / discount
const FL = { landedUsd: 3, labelUsd: 4.85, adPct: 0 };
const floor = CORE.hardFloorCents({ channel: "ebay", ...FL });
await check("floor is plan 54 hard floor", () => floor === Math.ceil(((2 + 0.4 + 4.85 + 3) / (1 - 0.1325)) * 100 - 1e-9));
await check("high price -> 15%", () => { const d = P.chooseDiscount(3000, FL); return d.ok && d.discountPct === 15 && d.offerPriceCents === 2550 && d.offerPriceCents >= floor; });
await check("mid price -> 10% (15% under floor)", () => { const p = Math.ceil(floor / 0.88); const d = P.chooseDiscount(p, FL); return d.ok && d.discountPct === 10 && d.offerPriceCents >= floor; });
await check("near-floor price -> 5%", () => { const p = Math.ceil(floor / 0.94); const d = P.chooseDiscount(p, FL); return d.ok && d.discountPct === 5; });
await check("at floor -> skip below_floor", () => { const d = P.chooseDiscount(floor, FL); return !d.ok && d.reason === "below_floor" && d.floorCents === floor; });
await check("missing landed / label refuses", () => P.chooseDiscount(3000, { landedUsd: null }).reason === "missing_cost" && P.chooseDiscount(3000, { landedUsd: 3 }).reason === "missing_cost");
await check("invalid price refuses", () => P.chooseDiscount(0, FL).reason === "invalid_price");
await check("markdown stacks: effective price must clear floor", () => { const d0 = P.chooseDiscount(3000, FL); const d1 = P.chooseDiscount(3000, FL, 20); return d0.discountPct === 15 && d1.ok && d1.offerPriceCents === Math.floor(3000 * 0.8 * (100 - d1.discountPct) / 100) && d1.offerPriceCents >= floor; });
await check("ad raises floor", () => CORE.hardFloorCents({ channel: "ebay", ...FL, adPct: 8 }) > floor);

// Eligibility
const C = { listingId: "400000000001", sku: "KK-0100", ebayEligible: true, listPriceCents: 3000, qty: 3, doNotList: false, backorder: false, siteOnly: false, openExperiment: false, lastOfferSentAt: null, openOfferUntil: null, floor: FL };
await check("base eligible", () => eq(P.offerSkipReasons(C, NOW), []));
const cases = [
  ["not eBay eligible", { ebayEligible: false }, "not_ebay_eligible"],
  ["DNL true", { doNotList: true }, "do_not_list"],
  ["DNL null fails closed", { doNotList: null }, "do_not_list"],
  ["backorder", { backorder: true }, "backorder"],
  ["backorder unknown fails closed", { backorder: undefined }, "backorder"],
  ["site only", { siteOnly: true }, "site_only"],
  ["qty 0", { qty: 0 }, "no_qty"],
  ["qty null", { qty: null }, "no_qty"],
  ["frozen adult sku", { sku: "kk-0034b" }, "frozen_coin"],
  ["open experiment", { openExperiment: true }, "open_experiment"],
  ["offer 3 days ago", { lastOfferSentAt: daysAgo(3) }, "recent_offer"],
  ["open offer", { openOfferUntil: new Date(NOW + 3600000).toISOString() }, "open_offer"],
];
for (const [n, patch, reason] of cases) await check("skip: " + n, () => P.offerSkipReasons({ ...C, ...patch }, NOW).includes(reason));
await check("skip: sellable elephant not frozen", () => !P.offerSkipReasons({ ...C, sku: "KK-0067", listingId: "377636106571" }, NOW).includes("frozen_coin"));
await check("offer 5 days ago ok", () => eq(P.offerSkipReasons({ ...C, lastOfferSentAt: daysAgo(5) }, NOW), []));

// Plan
const mk = (i, patch = {}) => ({ ...C, listingId: "40000000000" + i, sku: "KK-01" + i, ...patch });
await check("plan respects cap minus sent today", () => { const r = P.planOffers([mk(1), mk(2), mk(3), mk(4)], { nowMs: NOW, cap: 5, sentToday: 3, keysToday: new Set() }); return r.planned.length === 2 && r.skipped.filter((s) => s.reasons.includes("cap_reached")).length === 2; });
await check("plan cap never above 10", () => { const r = P.planOffers(Array.from({ length: 12 }, (_, i) => ({ ...C, listingId: "5" + String(i).padStart(11, "0"), sku: "KK-9" + i })), { nowMs: NOW, cap: 99, sentToday: 0, keysToday: new Set() }); return r.planned.length === 10; });
await check("plan skips same-day key (idempotent retry)", () => { const k = P.idempotencyKey(mk(1).listingId, P.easternDate(NOW)); const r = P.planOffers([mk(1)], { nowMs: NOW, cap: 5, sentToday: 0, keysToday: new Set([k]) }); return r.planned.length === 0 && r.skipped[0].reasons.includes("already_today"); });
await check("plan skips frozen, DNL, below floor; deterministic order", () => { const r = P.planOffers([mk(3), mk(1, { sku: "KK-0025" }), mk(2, { doNotList: true }), mk(4, { listPriceCents: floor })], { nowMs: NOW, cap: 5, sentToday: 0, keysToday: new Set() }); return r.planned.length === 1 && r.planned[0].listingId === mk(3).listingId && r.skipped.length === 3; });
await check("planned offer at/above floor with key", () => { const r = P.planOffers([mk(1)], { nowMs: NOW, cap: 5, sentToday: 0, keysToday: new Set() }); const p = r.planned[0]; return p.offerPriceCents >= p.floorCents && p.key === "seller-offer:" + p.listingId + ":2026-12-14"; });

// Message / body
await check("template message safe", () => P.messageIsSafe(P.OFFER_MESSAGE));
await check("unsafe messages rejected", () => !P.messageIsSafe("see www.x.com") && !P.messageIsSafe("email me a@b.co") && !P.messageIsSafe("call 555-123-4567") && !P.messageIsSafe("Karry Kraze deal") && !P.messageIsSafe("Disney pin"));
await check("send body shape", () => eq(P.buildSendBody("123", 10), { allowCounterOffer: true, message: P.OFFER_MESSAGE, offerDuration: { unit: "DAY", value: 4 }, offeredItems: [{ listingId: "123", discountPercentage: "10", quantity: 1 }] }));
await check("send body refuses bad discount / duration", () => { let n = 0; for (const f of [() => P.buildSendBody("1", 20), () => P.buildSendBody("1", 10, P.OFFER_MESSAGE, 2), () => P.buildSendBody("1", 10, "http://x")]) { try { f(); } catch { n++; } } return n === 3; });

// Retry
await check("retryable 429/5xx only", () => P.isRetryableStatus(429) && P.isRetryableStatus(503) && !P.isRetryableStatus(400) && !P.isRetryableStatus(404));
await check("backoff 1s, 2s; 2 extra attempts", () => P.backoffMs(1) === 1000 && P.backoffMs(2) === 2000 && P.RETRY_EXTRA === 2);
await check("judge due after 3 days", () => P.judgeDue(daysAgo(3.1), NOW) && !P.judgeDue(daysAgo(2.9), NOW) && !P.judgeDue(null, NOW));

// Negotiation client (mock fetch)
const res = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => (body == null ? "" : JSON.stringify(body)) });
const noSleep = async () => {};
await check("send: 429 then 200 -> ok, 2 attempts, offer ids only", async () => {
  const calls = []; const seq = [res(429, { errors: [{ message: "rate" }] }), res(200, { offers: [{ offerId: "o1", buyer: { maskedUsername: "x***y" } }] })];
  const r = await N.sendOfferToInterestedBuyers("tok", "123", 15, { fetchFn: async (u, i) => { calls.push({ u, i }); return seq.shift(); }, sleep: noSleep });
  const h = calls[0].i.headers; const b = JSON.parse(calls[0].i.body);
  return r.ok && r.attempts === 2 && eq(r.offerIds, ["o1"]) && !("buyer" in r) && calls[0].u.endsWith("/send_offer_to_interested_buyers") && h["X-EBAY-C-MARKETPLACE-ID"] === "EBAY_US" && b.offeredItems[0].listingId === "123" && b.offeredItems.length === 1;
});
await check("send: 503 x3 -> fail after 3 attempts", async () => { let n = 0; const r = await N.sendOfferToInterestedBuyers("tok", "1", 5, { fetchFn: async () => { n++; return res(503, null); }, sleep: noSleep }); return !r.ok && r.attempts === 3 && n === 3 && r.status === 503; });
await check("send: 400 -> no retry", async () => { let n = 0; const r = await N.sendOfferToInterestedBuyers("tok", "1", 5, { fetchFn: async () => { n++; return res(400, { errors: [{ message: "not eligible" }] }); }, sleep: noSleep }); return !r.ok && n === 1 && r.error === "not eligible"; });
await check("send: network error retried then fails", async () => { let n = 0; const r = await N.sendOfferToInterestedBuyers("tok", "1", 5, { fetchFn: async () => { n++; throw new Error("ECONNRESET"); }, sleep: noSleep }); return !r.ok && n === 3 && /ECONNRESET/.test(r.error); });
await check("find: pages and dedupes", async () => { const seq = [res(200, { total: 3, eligibleItems: [{ listingId: "1" }, { listingId: "2" }] }), res(200, { total: 3, eligibleItems: [{ listingId: "2" }] })]; const urls = []; const r = await N.findEligibleItems("tok", { fetchFn: async (u) => { urls.push(u); return seq.shift(); }, sleep: noSleep }); return r.ok && eq(r.listingIds, ["1", "2"]) && urls.length === 2 && /offset=2/.test(urls[1]); });
await check("find: 204 -> ok empty", async () => { const r = await N.findEligibleItems("tok", { fetchFn: async () => res(204, null), sleep: noSleep }); return r.ok && r.listingIds.length === 0; });
await check("find: 401 -> fail", async () => { const r = await N.findEligibleItems("tok", { fetchFn: async () => res(401, { errors: [{ message: "bad token" }] }), sleep: noSleep }); return !r.ok && r.status === 401; });

// Files
await check("migration exists, NOT APPLIED, table, RLS, seeds", () => { const m = read(MIG_PATH); return /NOT APPLIED/.test(m) && /brain_seller_offer_log/.test(m) && /ENABLE ROW LEVEL SECURITY/.test(m) && /REVOKE ALL ON TABLE public\.brain_seller_offer_log FROM PUBLIC, anon, authenticated/.test(m) && /'ebay_seller_offer', false/.test(m) && /'seller_offer_auto', false/.test(m) && /'ebay_seller_offer', 5/.test(m) && !/CREATE EXTENSION|cron\.schedule/i.test(m); });
await check("SQL selftest ends with passed exception", () => { const s = read(SELF_SQL).trimEnd(); return /RAISE EXCEPTION 'brain_seller_offer_selftest_passed';\s*END\s*\$selftest\$;$/.test(s); });
await check("check SQL is SELECT-only", () => { const s = read(CHECK_SQL).split("\n").filter((l) => !/^\s*--/.test(l)).join("\n").replace(/'[^']*'/g, "''"); return existsSync(CHECK_SQL) && !/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE|GRANT|REVOKE)\b/i.test(s); });

// Phase 3: modes, tick, cron, runbook (source checks; brainSellerOffer.ts imports Deno-only helpers, so no import)
const FN = join(ROOT, "supabase", "functions");
const SO_PATH = join(SH, "brainSellerOffer.ts");
const SA = existsSync(join(FN, "brain-safe-act", "index.ts")) ? read(join(FN, "brain-safe-act", "index.ts")) : "";
const PU = existsSync(join(FN, "brain-ebay-pulse", "index.ts")) ? read(join(FN, "brain-ebay-pulse", "index.ts")) : "";
const SO = existsSync(SO_PATH) ? read(SO_PATH) : "";
const CRON_SQL = join(ROOT, "supabase", "SETUP_SELLER_OFFER_TICK_CRON.sql");
const CRON_JS = join(ROOT, "scripts", "supabase", "schedule-seller-offer-tick-cron.mjs");
const RUNBOOK = join(ROOT, "docs", "ops", "seller-initiated-offers.md");
await check("p3 brainSellerOffer: no node:, no Deno globals", () => SO && !/from "node:|Deno\./.test(SO));
await check("p3 brainSellerOffer: exports the four modes", () => /SELLER_OFFER_AUTO_MODE = "seller_offer_auto"/.test(SO) && /SELLER_OFFER_PREVIEW_MODE = "seller_offer_preview"/.test(SO) && /SELLER_OFFER_CONFIRM_MODE = "seller_offer_confirm"/.test(SO) && /SELLER_OFFER_TICK_MODE = "seller_offer_tick"/.test(SO));
await check("p3 brainSellerOffer: uses policy planOffers + resolveMode + cap", () => /planOffers\(/.test(SO) && /resolveMode\(/.test(SO) && /resolveDailyCap\(/.test(SO));
await check("p3 brainSellerOffer: find_eligible first, dry_run sends nothing", () => SO.indexOf("findEligibleItems(") > 0 && /if \(dryRun\) return \{ status: 200/.test(SO));
await check("p3 brainSellerOffer: flag off => no send (non dry_run)", () => /state\.mode === "off" && !dryRun\) return/.test(SO) && /!state\.settingsReadable && !dryRun\) return/.test(SO));
await check("p3 brainSellerOffer: do-not-list fails closed", () => /doNotList: p\.ebay_do_not_list === false \? false/.test(SO));
await check("p3 brainSellerOffer: health dedupe seller-offer-fail", () => /healthDedupeKey\(day\)/.test(SO) && /issue_key: "seller-offer-fail"/.test(SO) && /ignoreDuplicates: true/.test(SO));
await check("p3 brainSellerOffer: confirm re-plans and refuses discount change", () => /discount_changed/.test(SO) && /no_longer_eligible/.test(SO) && /draft_not_open/.test(SO));
await check("p3 policy dedupe key", () => P.healthDedupeKey("2026-12-14") === "seller-offer-fail:2026-12-14");
await check("p3 safe-act: modes in type + parser", () => /"seller_offer_preview" \| "seller_offer_confirm" \| "seller_offer_auto"/.test(SA) && /body\?\.mode === "seller_offer_auto"\n\s*\? "seller_offer_auto"/.test(SA));
await check("p3 safe-act: seller_offer_auto only inside cron/service caller block", () => { const i = SA.indexOf("if (isListingCreateAutoCaller(req, supabaseServiceKey)) {"); const j = SA.indexOf("autoBody?.mode === SELLER_OFFER_AUTO_MODE"); const k = SA.indexOf('if (!authHeader) return refuse("unauthorized"'); return i > 0 && j > i && j < k; });
await check("p3 safe-act: unauthenticated / admin seller_offer_auto => 401", () => /if \(mode === "seller_offer_auto"\) \{[\s\S]{0,200}refuse\("unauthorized", "seller_offer_auto runs only from the cron secret or the service key\.", \{ mode \}, 401\)/.test(SA));
await check("p3 safe-act: preview/confirm after admin auth", () => { const a = SA.indexOf("const admin = await requireAdminJson("); const p = SA.indexOf('if (mode === "seller_offer_preview" || mode === "seller_offer_confirm")'); return a > 0 && p > a; });
await check("p3 pulse: seller_offer_tick mode, admin dry_run only, calls seller_offer_auto", () => /\| "seller_offer_tick" \|/.test(PU) && /if \(mode === "seller_offer_tick"\) \{\n\s*if \(adminUserId && !dryRun\)/.test(PU) && /mode: SELLER_OFFER_AUTO_MODE/.test(PU) && /x-cron-secret/.test(PU));
await check("p3 pulse: tick dispatches before runAllSensors", () => { const t = PU.indexOf('if (mode === "seller_offer_tick")'); const s = PU.lastIndexOf("runAllSensors("); return t > 0 && s > t; });
await check("p3 pulse: health only when not dry_run", () => /if \(failures\.length && !opts\.dryRun\)/.test(PU));
await check("p3 no new Edge function dir", () => !existsSync(join(FN, "brain-seller-offer")) && !existsSync(join(FN, "brain-seller-offer-tick")));
await check("p3 cron SQL: job, schedule, body, placeholder secret, timeout", () => { const c = read(CRON_SQL); return /'brain-seller-offer-tick'/.test(c) && /'\*\/15 \* \* \* \*'/.test(c) && /\{"mode":"seller_offer_tick"\}/.test(c) && /'x-cron-secret', '<CRON_SECRET>'/.test(c) && /timeout_milliseconds := 60000/.test(c) && /NOT RUN/.test(c); });
await check("p3 schedule script mirrors cron SQL, has --dry-run", () => { const c = read(CRON_JS); return /JOB_NAME = "brain-seller-offer-tick"/.test(c) && /SCHEDULE = "\*\/15 \* \* \* \*"/.test(c) && /seller_offer_tick/.test(c) && /TIMEOUT_MS = 60000/.test(c) && /--dry-run/.test(c) && !/price/i.test(c); });
await check("p3 runbook exists with switches and turn-off", () => { const c = read(RUNBOOK); return /seller_offer_auto/.test(c) && /daily_caps\.ebay_seller_offer/.test(c) && /brain-seller-offer-tick/.test(c) && /Turn it off/.test(c); });

// Phase 4: judge outcomes + tick health (pure policy; I/O source checks)
{
  const SENT = daysAgo(3.5);
  const sentMs = Date.parse(SENT);
  const at = (h) => new Date(sentMs + h * 3600000).toISOString();
  const row = { id: "r1", offer_price_cents: 1700, sent_at: SENT };
  const L = (o = {}) => ({ sessionId: "ebay_111", code: "KK-0100", orderDate: at(20), unitPriceCents: 1700, onlyThisProduct: true, profitCents: 412, ...o });
  const J = (lines, r = row, code = "KK-0100") => P.judgeOffer(r, code, lines, NOW);
  await check("p4 judge constants", () => P.JUDGE_AFTER_DAYS === 3 && P.NEAR_PRICE_PCT === 5 && P.NEAR_PRICE_MIN_CENTS === 50 && P.JUDGE_BATCH === 50);
  await check("p4 judge: not due under 3 days -> null", () => J([L()], { ...row, sent_at: daysAgo(2.9) }) === null && J([L()], { ...row, sent_at: null }) === null);
  await check("p4 judge: converted at offer price, settled profit recorded", () => eq(J([L()]), { id: "r1", outcome: "converted", order_id: "ebay_111", sale_price_cents: 1700, profit_cents: 412 }));
  await check("p4 judge: code match is case-insensitive", () => J([L({ code: "kk-0100" })]).outcome === "converted");
  await check("p4 judge: near offer price (<= offer + max($0.50, 5%)) converts", () => J([L({ unitPriceCents: 1785 })]).outcome === "converted" && J([L({ unitPriceCents: 1786 })]).outcome === "not_converted");
  await check("p4 judge: below offer price still converts", () => J([L({ unitPriceCents: 1500 })]).outcome === "converted");
  await check("p4 judge: no order -> not_converted with nulls", () => eq(J([]), { id: "r1", outcome: "not_converted", order_id: null, sale_price_cents: null, profit_cents: null }));
  await check("p4 judge: full-price order -> not_converted", () => J([L({ unitPriceCents: 2000 })]).outcome === "not_converted");
  await check("p4 judge: order before send or after 3-day window -> not_converted", () => J([L({ orderDate: at(-2) })]).outcome === "not_converted" && J([L({ orderDate: at(73) })]).outcome === "not_converted");
  await check("p4 judge: other product or non-eBay session -> not_converted", () => J([L({ code: "KK-0200" })]).outcome === "not_converted" && J([L({ sessionId: "cs_live_abc" })]).outcome === "not_converted");
  await check("p4 judge: missing code -> not_converted", () => J([L()], row, "").outcome === "not_converted");
  await check("p4 judge: multi-line order converts, profit null (no proration)", () => { const r = J([L({ onlyThisProduct: false })]); return r.outcome === "converted" && r.profit_cents === null; });
  await check("p4 judge: label pending (profit null) converts, profit null", () => { const r = J([L({ profitCents: null })]); return r.outcome === "converted" && r.profit_cents === null; });
  await check("p4 judge: earliest matching order wins", () => J([L({ sessionId: "ebay_222", orderDate: at(30), profitCents: 900 }), L({ sessionId: "ebay_111", orderDate: at(5) })]).order_id === "ebay_111");
  await check("p4 nearOfferPrice rejects bad input", () => !P.nearOfferPrice(null, 1700) && !P.nearOfferPrice(1700, null) && !P.nearOfferPrice(0, 1700) && P.nearOfferPrice(1749, 1000) === false && P.nearOfferPrice(1050, 1000));

  const T = P.collectTickFailures;
  await check("p4 health: clean tick -> no failures", () => { const r = T(200, { ok: true, results: [{ listing_id: "1", sent: true }], judge: { ok: true } }, null); return r.failures.length === 0 && r.reason === null; });
  await check("p4 health: auto call failed -> tick_failed", () => { const r = T(502, { ok: false, error: "find_eligible_failed" }, null); return r.reason === "tick_failed" && /502 find_eligible_failed/.test(r.failures[0]); });
  await check("p4 health: no response -> tick_failed", () => { const r = T(null, null, "timeout"); return r.reason === "tick_failed" && /no_response timeout/.test(r.failures[0]); });
  await check("p4 health: failed send -> send_failed with listing", () => { const r = T(200, { results: [{ listing_id: "123", sent: false, error: "http 500" }, { listing_id: "456", sent: true }] }, null); return r.reason === "send_failed" && eq(r.failedListings, ["123"]); });
  await check("p4 health: judge failure -> judge_failed", () => { const r = T(200, { results: [], judge: { ok: false, error: "line_items_unreadable: x" } }, null); return r.reason === "judge_failed" && /^judge line_items_unreadable/.test(r.failures[0]); });
  await check("p4 health: only on real ticks", () => P.shouldWriteHealth(["x"], false) === true && P.shouldWriteHealth(["x"], true) === false && P.shouldWriteHealth([], false) === false);
  await check("p4 health dedupe: one key per Eastern day", () => {
    const k = (iso) => P.healthDedupeKey(P.easternDate(Date.parse(iso)));
    return k("2026-12-14T05:30:00Z") === "seller-offer-fail:2026-12-14" && k("2026-12-15T04:30:00Z") === "seller-offer-fail:2026-12-14" && k("2026-12-15T05:30:00Z") === "seller-offer-fail:2026-12-15";
  });

  await check("p4 brainSellerOffer: judgeSellerOffers exported and called on every real path", () => /export async function judgeSellerOffers\(/.test(SO) && (SO.match(/judge: await judgeSellerOffers\(service, nowMs\)/g) || []).length >= 2 && /judge: dryRun \? null : await judgeSellerOffers\(service, nowMs\)/.test(SO) && /const judge = await judgeSellerOffers\(service, nowMs\);/.test(SO));
  await check("p4 brainSellerOffer: judge reads eBay orders + plan 47 profit, guarded update", () => /like\("stripe_checkout_session_id", "ebay_%"\)/.test(SO) && /from\("v_order_summary_plus"\)/.test(SO) && /\.is\("judged_at", null\)/.test(SO) && /lte\("sent_at", cutoff\)/.test(SO) && /judgeOffer\(/.test(SO));
  await check("p4 brainSellerOffer: dry_run never judges", () => { const i = SO.indexOf("if (dryRun) return { status: 200"); const j = SO.indexOf("const judge = await judgeSellerOffers(service, nowMs);"); return i > 0 && j > i; });
  await check("p4 pulse: tick uses collectTickFailures and reports judge", () => /collectTickFailures\(r\.http, r\.body, r\.error\)/.test(PU) && /judge: r\.body\?\.judge \?\? null/.test(PU) && /reason: tf\.reason \?\? "tick_failed"/.test(PU));
  await check("p4 runbook documents judge", () => /Judge outcomes \(phase 4\)/.test(read(RUNBOOK)));
}

// 2026-12-28 speed-up: per-item warm message, counter offers, 15-minute tick
await check("per-item message names the item and the discount, safe", () => { const m = P.buildOfferMessage("Cherry Bag Charm", 15, "377764412445"); return m.includes("Cherry Bag Charm") && m.includes("15% off") && P.messageIsSafe(m) && m !== P.OFFER_MESSAGE; });
await check("per-item message deterministic per listing, varies across listings", () => { const a = P.buildOfferMessage("Fuzzy Beanie", 10, "111"); const ids = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]; const set = new Set(ids.map((id) => P.buildOfferMessage("Fuzzy Beanie", 10, id).replace("Fuzzy Beanie", ""))); return a === P.buildOfferMessage("Fuzzy Beanie", 10, "111") && set.size >= 2; });
await check("item name cleaned: brands, links, contact, SKU codes stripped", () => { const c = P.cleanItemName("Disney Stitch Plush KK-0017 https://x.com call 555-123-4567 | Soft"); const m = P.buildOfferMessage("Sanrio Hello Kitty Karry Kraze Pouch", 5, "9"); return !/disney|stitch|KK-|http|555/i.test(c) && /Plush/.test(c) && /Soft/.test(c) && P.messageIsSafe(m) && !/sanrio|kitty|karry/i.test(m); });
await check("no usable name -> warm fallback message", () => P.buildOfferMessage("", 10, "1") === P.OFFER_MESSAGE && P.buildOfferMessage(null, 10, "1") === P.OFFER_MESSAGE && P.messageIsSafe(P.OFFER_MESSAGE));
await check("long item name trimmed to <= 60 chars", () => P.cleanItemName("Vintage Celtic Chain Bracelet ".repeat(6)).length <= 60);
await check("send body can turn counter offers off", () => P.buildSendBody("1", 10, P.OFFER_MESSAGE, 4, false).allowCounterOffer === false && P.ALLOW_COUNTER_OFFER === true);
await check("send: body sent with counter offers on and 4-day duration", async () => { let body = null; const r = await N.sendOfferToInterestedBuyers("tok", "5", 10, { message: P.buildOfferMessage("Fuzzy Beanie", 10, "5"), fetchFn: async (u, i) => { body = JSON.parse(i.body); return res(200, { offers: [{ offerId: "o9", allowCounterOffer: true, offerDuration: { unit: "DAY", value: 4 } }] }); }, sleep: noSleep }); return r.ok && body.allowCounterOffer === true && body.offerDuration.value === 4 && /Fuzzy Beanie/.test(body.message) && r.allowCounterOffer === true && r.counterFallback === false && r.offerDurationDays === 4; });
await check("send: counter-offer rejection -> one resend with counter offers off", async () => { const bodies = []; const seq = [res(400, { errors: [{ message: "Invalid value for allowCounterOffer", parameters: [{ name: "allowCounterOffer", value: "true" }] }] }), res(200, { offers: [{ offerId: "o2", allowCounterOffer: false }] })]; const r = await N.sendOfferToInterestedBuyers("tok", "5", 10, { fetchFn: async (u, i) => { bodies.push(JSON.parse(i.body)); return seq.shift(); }, sleep: noSleep }); return r.ok && bodies.length === 2 && bodies[0].allowCounterOffer === true && bodies[1].allowCounterOffer === false && r.counterFallback === true && r.allowCounterOffer === false; });
await check("send: non-counter 400 -> no counter fallback", async () => { let n = 0; const r = await N.sendOfferToInterestedBuyers("tok", "5", 10, { fetchFn: async () => { n++; return res(400, { errors: [{ message: "not eligible" }] }); }, sleep: noSleep }); return !r.ok && n === 1 && r.counterFallback === false; });
await check("orchestration builds per-item message from products.name", () => { const SO2 = read(join(SH, "brainSellerOffer.ts")); return /buildOfferMessage\(itemName, p\.discountPct, p\.listingId\)/.test(SO2) && /nameByListing/.test(SO2) && /code, name, ebay_sku/.test(SO2); });
await check("cron setup comment says every 15 minutes", () => /Every 15 minutes/.test(read(CRON_SQL)) && !/35 \*\/2/.test(read(CRON_JS)));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
