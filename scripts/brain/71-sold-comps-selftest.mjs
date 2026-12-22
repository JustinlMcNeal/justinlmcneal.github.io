#!/usr/bin/env node
// Plan brain/71-ebay-market-comps phase 4 selftest: sold-comps adapter core (fake fetch, no network, fake keys only).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeQueryKey, planLookups, decideLookup, runSoldLookup, mapHttpError, errorAction, monthKey,
  compSniperProvider, soldGraphProvider,
} from "../../supabase/functions/_shared/marketSoldCompsCore.ts";

globalThis.fetch = () => { throw new Error("real network forbidden in selftest"); };

let pass = 0, fail = 0;
const allLogs = [];
async function check(name, fn) {
  try { await fn(); pass++; console.log("ok   " + name); } catch (e) { fail++; console.log("FAIL " + name + " :: " + e.message); }
}
const FAKE_CS = "fake-cs-key-ZZ9";
const FAKE_SG = "fake-sg-key-QQ7";
const KEYS = { compsniper: FAKE_CS, soldgraph: FAKE_SG };
const NOW = new Date("2026-12-21T12:00:00Z");
const MK = monthKey(NOW);

function res(status, body, headers = {}) {
  return { status, headers: { get: (n) => headers[n.toLowerCase()] ?? null }, json: async () => { if (body === "BAD") throw new Error("bad json"); return body; } };
}
function fakeFetch(handler) {
  const f = async (url, init) => { f.calls.push({ url, init }); return handler(url, init, f.calls.length); };
  f.calls = [];
  return f;
}
const csOk = (n = 12) => res(200, { totalItems: n, summary: { median: 19.99, p25: 15.5, p75: 24 } });
const fill = (provider, n, status = "ok") => Array.from({ length: n }, (_, i) => ({ provider, month_key: MK, claimed_at: NOW.toISOString(), status, sku: "X" + i, query_key: "q" + i, http_status: 200 }));
async function run(o) { const r = await runSoldLookup({ cache: [], ledger: [], now: NOW, keys: KEYS, ...o }); allLogs.push(...r.log, JSON.stringify(r.ledger), JSON.stringify(r.cache)); return r; }

await check("cache hit makes no call", async () => {
  const f = fakeFetch(() => csOk());
  const cache = [{ provider: "compsniper", query_key: "heads tails coin", family_key: "f1", first_sku: "KK-1", window_days: 90, sold_count: 5, median_cents: 1000, p25_cents: 900, p75_cents: 1100, best_offer_share: null, fetched_at: "2026-12-10T00:00:00Z", expires_at: "2027-01-09T00:00:00Z" }];
  const r = await run({ query_key: "heads tails coin", cache, fetch: f });
  assert.equal(f.calls.length, 0); assert.equal(r.from_cache, true); assert.equal(r.sold_source, "compsniper"); assert.equal(r.ledger.length, 0);
});

await check("two siblings, same normalized query: one call + one ledger claim; other query its own call", async () => {
  const a = normalizeQueryKey({ query: "Heads Tails Coin - Gold", family_key: "coin-ht" });
  const b = normalizeQueryKey({ query: "heads tails coin silver", family_key: "coin-ht" });
  const c = normalizeQueryKey({ query: "Lucky Cat Keychain", family_key: null });
  assert.equal(a.query_key, "heads tails coin"); assert.equal(a.query_key, b.query_key); assert.equal(a.family_key, "coin-ht");
  const f = fakeFetch(() => csOk());
  let st = { cache: [], ledger: [] };
  for (const [k, sku] of [[a, "KK-A"], [b, "KK-B"], [c, "KK-C"]]) {
    const r = await run({ query_key: k.query_key, family_key: k.family_key, sku, cache: st.cache, ledger: st.ledger, fetch: f });
    st = { cache: r.cache, ledger: r.ledger };
  }
  assert.equal(f.calls.length, 2); assert.equal(st.ledger.length, 2);
  assert.equal(st.ledger.filter((l) => l.query_key === "heads tails coin").length, 1);
  assert.equal(st.cache.find((x) => x.query_key === "heads tails coin").first_sku, "KK-A");
});

await check("no family_key keeps variant tokens", () => {
  assert.equal(normalizeQueryKey({ query: "Heads Tails Coin Gold" }).query_key, "heads tails coin gold");
});

await check("lookup set from many listings is deduped by query_key (best priority wins)", () => {
  const ls = [
    { sku: "1", query: "Heads Tails Coin Gold", family_key: "f", priority: 3 },
    { sku: "2", query: "Heads Tails Coin Silver", family_key: "f", priority: 1 },
    { sku: "3", query: "heads, tails coin black", family_key: "f", priority: 2 },
    { sku: "4", query: "Lucky Cat Keychain", priority: 2 },
    { sku: "5", query: "lucky cat keychain", priority: 3 },
  ];
  const p = planLookups(ls);
  assert.equal(p.length, 2);
  assert.equal(p[0].query_key, "heads tails coin"); assert.equal(p[0].priority, 1); assert.deepEqual(p[0].skus, ["1", "2", "3"]); assert.equal(p[0].first_sku, "1");
  assert.deepEqual(p[1].skus, ["4", "5"]);
});

await check("expired cache calls and refreshes the row (30-day TTL)", async () => {
  const f = fakeFetch(() => csOk(7));
  const cache = [{ provider: "compsniper", query_key: "q", family_key: null, first_sku: null, window_days: 90, sold_count: 1, median_cents: 1, p25_cents: 1, p75_cents: 1, best_offer_share: null, fetched_at: "2026-11-01T00:00:00Z", expires_at: "2026-12-01T00:00:00Z" }];
  const r = await run({ query_key: "q", cache, fetch: f });
  assert.equal(f.calls.length, 1); assert.equal(r.cache.length, 1); assert.equal(r.cache[0].sold_count, 7);
  assert.equal(r.cache[0].median_cents, 1999); assert.equal(r.cache[0].p25_cents, 1550);
  assert.equal(Date.parse(r.cache[0].expires_at) - NOW.getTime(), 30 * 86400000);
});

await check("zero-sold answer is cached and then reused", async () => {
  const f = fakeFetch(() => res(200, { totalItems: 0, summary: { median: null } }));
  const r1 = await run({ query_key: "rare thing", fetch: f });
  assert.equal(r1.row.sold_count, 0); assert.equal(r1.row.median_cents, null);
  const r2 = await run({ query_key: "rare thing", cache: r1.cache, ledger: r1.ledger, fetch: f });
  assert.equal(r2.from_cache, true); assert.equal(f.calls.length, 1);
});

await check("cap 80 refuses CompSniper, falls to Soldgraph, then to none", async () => {
  const d1 = decideLookup("q", [], fill("compsniper", 79), {}, NOW, { compsniper: true, soldgraph: true });
  assert.equal(d1.action, "call:compsniper");
  const d2 = decideLookup("q", [], fill("compsniper", 80), {}, NOW, { compsniper: true, soldgraph: true });
  assert.equal(d2.action, "call:soldgraph");
  const f = fakeFetch(() => csOk());
  const r = await run({ query_key: "q", ledger: [...fill("compsniper", 80), ...fill("soldgraph", 80)], fetch: f });
  assert.equal(r.sold_source, "none"); assert.equal(f.calls.length, 0); assert.ok(r.log.some((l) => l.includes("skip:cap")));
  const failedOnly = decideLookup("q", [], fill("compsniper", 80, "failed"), {}, NOW, { compsniper: true });
  assert.equal(failedOnly.action, "call:compsniper", "failed claims do not count toward the cap");
  const lastMonth = fill("compsniper", 80).map((x) => ({ ...x, month_key: "2026-11" }));
  assert.equal(decideLookup("q", [], lastMonth, {}, NOW, { compsniper: true }).action, "call:compsniper");
});

await check("missing key skips with no call", async () => {
  const f = fakeFetch(() => csOk());
  const r = await run({ query_key: "q", keys: {}, fetch: f });
  assert.equal(r.sold_source, "none"); assert.equal(f.calls.length, 0); assert.equal(r.ledger.length, 0);
  assert.equal(decideLookup("q", [], [], {}, NOW, {}).action, "skip:no_key");
  const r2 = await run({ query_key: "q", keys: { soldgraph: FAKE_SG }, fetch: fakeFetch(() => res(200, { status: "complete", summary: { median: 5, p25: 4, p75: 6, count: 3 } })) });
  assert.equal(r2.sold_source, "soldgraph");
});

await check("quota_exceeded closes the provider for the month (no retry) and falls through", async () => {
  const f = fakeFetch((url) => url.includes("compsniper") ? res(429, { error: { code: "quota_exceeded" } }) : res(200, { status: "complete", summary: { median: 8, p25: 7, p75: 9, count: 4 } }));
  const r = await run({ query_key: "q", fetch: f });
  assert.equal(f.calls.filter((c) => c.url.includes("compsniper")).length, 1);
  assert.equal(r.sold_source, "soldgraph");
  assert.equal(r.ledger[0].status, "quota_exceeded"); assert.equal(r.ledger[1].status, "ok");
  assert.equal(decideLookup("q2", [], r.ledger, {}, NOW, { compsniper: true }).action, "skip:cap");
  assert.equal(mapHttpError(402, {}), "quota_exceeded"); assert.equal(errorAction("quota_exceeded"), "close_provider");
});

await check("rate_limited: one bounded retry after Retry-After, never a loop", async () => {
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  const f1 = fakeFetch((u, i, n) => n === 1 ? res(429, { error: "rate_limited" }, { "retry-after": "2" }) : csOk());
  const r1 = await run({ query_key: "q", fetch: f1, sleep });
  assert.equal(r1.sold_source, "compsniper"); assert.equal(f1.calls.length, 2); assert.equal(sleeps.length, 1);
  assert.ok(sleeps[0] >= 2000 && sleeps[0] <= 10250);
  const f2 = fakeFetch(() => res(429, { error: "rate_limited" }, { "retry-after": "999" }));
  const r2 = await run({ query_key: "q", fetch: f2, sleep });
  assert.equal(f2.calls.length, 2); assert.equal(r2.sold_source, "none"); assert.equal(r2.ledger[0].status, "failed");
  assert.ok(sleeps[1] <= 10250, "retry wait is capped");
});

await check("Soldgraph 202 + poll_url flow (polls free, one claim)", async () => {
  const f = fakeFetch((url, init, n) => {
    if (n === 1) return res(202, { status: "pending", poll_url: "/v1/jobs/abc" });
    if (n === 2) return res(202, { status: "pending", poll_url: "/v1/jobs/abc" });
    return res(200, { status: "complete", items: [{ price: 10, shipping: 2 }, { price: 20, shipping: 0 }, { price: 14 }] });
  });
  const r = await run({ query_key: "q", keys: { soldgraph: FAKE_SG }, fetch: f });
  assert.equal(r.sold_source, "soldgraph"); assert.equal(f.calls.length, 3); assert.equal(r.ledger.length, 1);
  assert.ok(f.calls[1].url.startsWith("https://api.soldgraph.com/v1/jobs/abc?wait=20"));
  assert.equal(r.row.sold_count, 3); assert.equal(r.row.median_cents, 1400); assert.equal(r.row.p25_cents, 1300); assert.equal(r.row.p75_cents, 1700);
  const fT = fakeFetch(() => res(202, { status: "pending", poll_url: "/v1/jobs/x" }));
  const t = await soldGraphProvider.fetchSoldComps("q", { fetch: fT, apiKey: FAKE_SG, pollMaxTries: 3 });
  assert.equal(t.ok, false); assert.equal(t.error, "timeout"); assert.equal(fT.calls.length, 4);
  const fF = fakeFetch((u, i, n) => n === 1 ? res(202, { status: "pending", poll_url: "/v1/jobs/y" }) : res(200, { status: "failed" }));
  const ff = await soldGraphProvider.fetchSoldComps("q", { fetch: fF, apiKey: FAKE_SG });
  assert.equal(ff.error, "provider_failed");
});

await check("malformed response skips, writes no cache, claim marked failed", async () => {
  for (const bad of ["BAD", { hello: 1 }, { summary: { median: "x" } }, { items: [{ title: "no price" }] }]) {
    const f = fakeFetch(() => res(200, bad));
    const r = await run({ query_key: "q", keys: { compsniper: FAKE_CS }, fetch: f });
    assert.equal(r.sold_source, "none"); assert.equal(r.cache.length, 0); assert.equal(r.ledger[0].status, "failed"); assert.equal(r.last_error, "malformed");
  }
  const f = fakeFetch(() => res(401, {}));
  const r = await run({ query_key: "q", keys: { compsniper: FAKE_CS }, fetch: f });
  assert.equal(r.last_error, "auth"); assert.equal(f.calls.length, 1);
});

await check("CompSniper request shape: sold=true, count=240, Bearer key in header not URL", async () => {
  const f = fakeFetch(() => csOk());
  await compSniperProvider.fetchSoldComps("heads tails coin", { fetch: f, apiKey: FAKE_CS });
  const c = f.calls[0];
  assert.ok(c.url.startsWith("https://api.compsniper.com/v1/scrape?keyword=heads%20tails%20coin&sold=true"));
  assert.ok(c.url.includes("count=240")); assert.ok(!c.url.includes(FAKE_CS));
  assert.equal(c.init.headers.Authorization, "Bearer " + FAKE_CS);
});

await check("live CompSniper /v1/scrape shape (items[].soldPrice/shippingPrice strings, totalItems) -> median/p25/p75 + DB column aliases", async () => {
  // Shape per compsniper.com/docs/api-reference "Response envelope": no summary object, prices are strings.
  const prices = ["10.00", "12.99", "9.50", "15.00", "$20.00"];
  const ship = ["4.00", "0.00", null, "2.50", "1.00"];
  const body = { keyword: "ribbed knit earflap beanie", page: 1, totalItems: 17, totalResults: "17", hasNextPage: false,
    autoSelectedCategory: { id: "45238", name: "Hats" },
    items: prices.map((p, i) => ({ itemId: "25612345678" + i, title: "beanie " + i, listingType: "sold", endedAt: "2026-12-01", soldPrice: p, soldCurrency: "USD", shippingPrice: ship[i], shippingCurrency: "USD", shippingType: ship[i] === "0.00" ? "free" : "flat", totalPrice: null })) };
  const f = fakeFetch(() => res(200, body));
  const r = await run({ query_key: "ribbed knit earflap beanie", keys: { compsniper: FAKE_CS }, fetch: f });
  assert.equal(r.sold_source, "compsniper"); assert.equal(r.row.sold_count, 17);
  // landed: 1400, 1299, 950, 1750, 2100 -> sorted 950, 1299, 1400, 1750, 2100
  assert.equal(r.row.median_cents, 1400); assert.equal(r.row.p25_cents, 1299); assert.equal(r.row.p75_cents, 1750);
  // marketCompsMode upserts res.row.sold_*_landed_cents
  assert.equal(r.row.sold_median_landed_cents, 1400); assert.equal(r.row.sold_p25_landed_cents, 1299); assert.equal(r.row.sold_p75_landed_cents, 1750);
  const up = { sold_median_landed_cents: r.row.sold_median_landed_cents, sold_p25_landed_cents: r.row.sold_p25_landed_cents, sold_p75_landed_cents: r.row.sold_p75_landed_cents };
  assert.ok(Object.values(up).every((v) => typeof v === "number"));
});

await check("summary-shaped answer also carries DB column aliases", async () => {
  const f = fakeFetch(() => csOk(7));
  const r = await run({ query_key: "q2", fetch: f });
  assert.equal(r.row.sold_median_landed_cents, 1999); assert.equal(r.row.sold_p25_landed_cents, 1550); assert.equal(r.row.sold_p75_landed_cents, 2400);
});
await check("module is pure: no node:* import, no global fetch, no Deno/env reads", () => {
  const src = readFileSync(new URL("../../supabase/functions/_shared/marketSoldCompsCore.ts", import.meta.url), "utf8");
  assert.ok(!/from\s+["']node:/.test(src)); assert.ok(!/globalThis\.fetch|Deno\.|process\.env/.test(src));
  assert.ok(!/(^|[^.\w])fetch\(/m.test(src), "only injected opts.fetch / input.fetch may be called");
});

await check("no key value ever appears in a logged string or stored row", () => {
  const blob = allLogs.join("\n");
  assert.ok(allLogs.length > 10);
  assert.ok(!blob.includes(FAKE_CS) && !blob.includes(FAKE_SG));
});

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
