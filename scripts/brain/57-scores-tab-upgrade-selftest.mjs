// Offline selftest for plan brain/57-scores-tab-upgrade phase 5 (Performance tab).
// Run: node scripts/brain/57-scores-tab-upgrade-selftest.mjs
// Covers worst-first, excluded hidden, chip windows, marker shapes, multi-change day combine,
// disabled Walmart/TikTok, and the 30s soft refresh (keeps view + open row; paused when hidden). No network.
import assert from "node:assert/strict";
import { DEFAULT_VIEW, filterSortRows, hiddenCount, platformAvailability } from "../../js/admin/brain/performanceRows.js";
import { controlsHtml } from "../../js/admin/brain/performanceRender.js";
import { WINDOWS, SHAPES, windowStart, changeType, markerShape, groupMarkers } from "../../js/admin/brain/performanceChartData.js";
import { SOFT_REFRESH_MS, panelActive, startSoftRefresh } from "../../js/admin/brain/brainSoftRefresh.js";
import { registerHooks } from "node:module";

// client.js imports the browser Supabase client by absolute path (CDN). Stub it offline; tests pass a fake sb.
const STUB = "data:text/javascript," + encodeURIComponent("export function getSupabaseClient() { throw new Error('offline selftest'); }");
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "/js/shared/supabaseClient.js") return { url: STUB, shortCircuit: true };
    return next(spec, ctx);
  },
});
const { mount, softRefresh } = await import("../../js/admin/brain/scores.js");

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// worst first + excluded hidden
const rows = [
  { sku: "KK-B", overall_score: 70, overall_state: "ok" },
  { sku: "KK-A", overall_score: 20, overall_state: "weak" },
  { sku: "KK-C", overall_score: 45, overall_state: "ok" },
  { sku: "KK-X", overall_score: 10, overall_state: "excluded", overall_excluded_reason: "do not list" },
  { sku: "KK-U", overall_score: null, overall_state: null },
];
const worst = filterSortRows(rows, DEFAULT_VIEW).map((r) => r.sku);
ok(DEFAULT_VIEW.sort === "worst" && worst.join() === "KK-A,KK-C,KK-B", "default worst first, excluded/unscored hidden");
ok(hiddenCount(rows, "overall") === 2, "2 hidden by default");
const all = filterSortRows(rows, { ...DEFAULT_VIEW, showExcluded: true }).map((r) => r.sku);
ok(all.length === 5 && all.at(-1) === "KK-U", "Show excluded reveals all; unscored sinks");
ok(filterSortRows(rows, { ...DEFAULT_VIEW, sort: "best" })[0].sku === "KK-B", "best first");
ok(filterSortRows(rows, { ...DEFAULT_VIEW, sort: "sku" })[0].sku === "KK-A", "SKU A-Z");

// platforms: Walmart/TikTok disabled, Amazon only when scored
const av = platformAvailability(rows);
ok(av.overall && av.ebay && av.site, "core platforms on");
ok(!av.walmart && !av.tiktok && !av.amazon, "Walmart/TikTok/Amazon off when unscored");
ok(platformAvailability([{ sku: "x", amazon_score: 50 }]).amazon === true, "Amazon on when scored");
const ctl = controlsHtml(DEFAULT_VIEW, av);
ok(/data-focus="walmart"[^>]*disabled/.test(ctl) && /data-focus="tiktok"[^>]*disabled/.test(ctl), "Walmart/TikTok chips disabled");

// chip windows
const now = new Date("2026-12-14T20:00:00Z");
ok(WINDOWS.map((w) => w.key).join() === "30,90,all", "chips 30/90/All");
ok(windowStart("30", now) === "2026-11-15", "30d window start");
ok(windowStart("90", now) === "2026-09-16", "90d window start");
ok(windowStart("all", now) === null, "All = no start");

// marker shapes
ok(changeType({ lever: "price" }) === "price" && markerShape(["price"]) === SHAPES.price, "price star");
ok(changeType({ lever: "title" }) === "listing" && markerShape(["listing"]) === "triangle", "title triangle");
ok(changeType({ action_type: "image_swap" }) === "photo" && markerShape(["photo"]) === "diamond", "photo diamond");
ok(changeType({ lever: "promo" }) === "promo" && markerShape(["promo"]) === "square", "promo square");
ok(changeType({ lever: "qty" }) === "qty" && markerShape(["qty"]) === "circle", "qty circle");
ok(changeType({ lever: "unknown_thing" }) === null, "unknown lever not a marker");

// multi-change day combine
const acts = [
  { kind: "write", status: "applied", lever: "price", ts: "2026-12-10T15:00:00Z" },
  { kind: "write", status: "applied", lever: "title", ts: "2026-12-10T18:00:00Z" },
  { kind: "write", status: "applied", lever: "price", ts: "2026-12-12T15:00:00Z" },
  { kind: "write", status: "failed", lever: "price", ts: "2026-12-13T15:00:00Z" },
  { kind: "proposal", status: "proposed", lever: "price", ts: "2026-12-13T16:00:00Z" },
];
const mk = groupMarkers(acts, "2026-11-15");
ok(mk.length === 2, "failed/proposed rows skipped");
ok(mk[0].day === "2026-12-10" && mk[0].shape === "hexagon" && mk[0].items.length === 2, "same day combined into one hexagon");
ok(mk[1].shape === "star", "single change keeps its shape");
ok(groupMarkers(acts, "2026-12-11").length === 1, "window filters markers");

// soft refresh helper
const fakeDoc = (vis) => ({ visibilityState: vis, addEventListener() {}, removeEventListener() {} });
const fakeEl = (hidden) => ({ isConnected: true, classList: { contains: (c) => c === "hidden" && hidden } });
ok(SOFT_REFRESH_MS === 30000, "30s");
ok(panelActive(fakeEl(false), fakeDoc("visible")), "active when shown + visible");
ok(!panelActive(fakeEl(false), fakeDoc("hidden")), "paused when browser tab hidden");
ok(!panelActive(fakeEl(true), fakeDoc("visible")), "paused when another Brain tab is open");
let runs = 0;
const h = startSoftRefresh(fakeEl(true), async () => { runs++; }, { doc: fakeDoc("visible") });
ok((await h.tick(true)) === false && runs === 0, "no fetch when panel hidden");
h.stop();

// mount + softRefresh with a fake Supabase (no DOM, no timers)
function fakeSb(byView) {
  const calls = [];
  return {
    calls,
    from(view) {
      const q = { view, ops: [] };
      calls.push(q);
      const b = new Proxy({}, {
        get(_, k) {
          if (k === "then") return (res, rej) => Promise.resolve({ data: byView(view, q), error: null }).then(res, rej);
          return (...a) => { q.ops.push([k, ...a]); return b; };
        },
      });
      return b;
    },
  };
}
let scoreRows = rows.slice();
const sb = fakeSb((view) => {
  if (view === "v_brain_sku_scores_heat") return scoreRows;
  if (view === "products") return [{ code: "KK-A", primary_image_url: "https://x.test/a.jpg" }];
  return [];
});
const panel = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
const st = await mount(panel, { sb, softRefresh: false });
ok(st && st.rows.length === 5 && st.soft === null, "mount returns state; no timer when softRefresh false");
ok(st.thumbs.get("KK-A") === "https://x.test/a.jpg", "thumb loaded");
st.view.sort = "sku"; st.view.q = "KK"; st.view.showExcluded = true; st.openSku = null; st.chartWin = "90";
const before = sb.calls.length;
scoreRows = [...rows, { sku: "KK-NEW", overall_score: 5, overall_state: "weak" }];
ok((await softRefresh(panel, st)) === true, "soft refresh replaced rows");
ok(st.rows.length === 6, "new row picked up");
ok(st.view.sort === "sku" && st.view.q === "KK" && st.view.showExcluded && st.chartWin === "90", "filters + chart window kept");
const newCalls = sb.calls.slice(before).map((c) => c.view);
ok(newCalls.includes("v_brain_sku_scores_heat") && newCalls.includes("v_brain_experiments_active"), "re-reads scores + testing");
const prodCall = sb.calls.slice(before).find((c) => c.view === "products");
ok(prodCall && JSON.stringify(prodCall.ops.find((o) => o[0] === "in")[2]) === '["KK-NEW"]', "thumbs only for unseen SKUs");
ok(newCalls.every((v) => ["v_brain_sku_scores_heat", "products", "v_brain_experiments_active", "brain_listing_diagnoses", "brain_photo_coverage"].includes(v)), "only cheap Supabase reads (no AI)");
st.ctl = { busy: () => true };
ok((await softRefresh(panel, st)) === false, "skipped while Approve/Deny in flight");
st.ctl = { busy: () => false, track() {}, state: () => null };
scoreRows = [];
ok((await softRefresh(panel, st)) === false && st.rows.length === 6, "empty/failed read keeps last good rows");


// 2026-12-15 regression (live ReferenceError: changesHtml is not defined): render the chart block and the
// expand body on sample data, and scan the Performance modules for calls to undeclared identifiers.
{
  const { readFileSync } = await import("node:fs");
  const here = new URL(".", import.meta.url);
  const { chartHtml } = await import("../../js/admin/brain/performanceChart.js");
  const { expandHtml } = await import("../../js/admin/brain/performanceExpand.js");
  const now = new Date("2026-12-15T15:00:00Z");
  const chart = {
    sku: "KK-0001",
    history: [{ platform: "overall", score_date: "2026-12-10", score: 40 }, { platform: "overall", score_date: "2026-12-14", score: 45 }],
    lines: [{ order_date: "2026-12-13T15:00:00Z", quantity: 2 }],
    changes: [{ kind: "write", status: "applied", lever: "price", action_type: "ebay_price", ts: "2026-12-13T15:00:00Z", sku: "KK-0001", title_raw: "Price change" }],
  };
  const rendered = chartHtml(chart, "overall", "30", now);
  ok(rendered.includes("<svg") && rendered.includes(">Changes<"), "chartHtml renders the svg and the Changes section");
  for (const d of [undefined, { sku: "KK-0001", failed: true }, { sku: "KK-0001", history: [], lines: [], changes: [] }]) {
    ok(typeof chartHtml(d, "overall", "30", now) === "string", "chartHtml renders loading/failed/empty states");
  }
  const expand = { sku: "KK-0001", experiments: [{ sku: "KK-0001", platform: "ebay", lever: "title", status: "active", started_at: "2026-12-12T14:00:00Z", window_days: 14, days_in: 4, days_left: 10, metrics_before: { baseline_units_per_day: 0.5, score_ebay: 40 } }], proposals: [] };
  const ex = expandHtml(expand, () => null, chart);
  ok(ex.includes("Open experiments") && ex.includes("data-perf-progress") && ex.includes("day 4 of 14"), "expandHtml renders experiments with the day progress strip");
  ok(typeof expandHtml(expand, () => null, undefined) === "string" && typeof expandHtml(null) === "string", "expandHtml renders while chart data loads");
  const { experimentChangeSummary, testingBySku } = await import("../../js/admin/brain/performanceRows.js");
  ok(experimentChangeSummary({ change_text: "ebay_price: $14.99 -> $14.25" }) === "ebay_price: $14.99 -> $14.25", "change_text wins");
  ok(experimentChangeSummary({ before_patch: { price_cents: 1499 }, after_patch: { price_cents: 1425 } }) === "$14.99 \u2192 $14.25", "price patch formats money");
  ok(experimentChangeSummary({ status: "proposed", policy_flags: { propose_only: true } }).includes("no live change"), "propose_only says not live");
  const priceExp = expandHtml({ sku: "KK-0015", experiments: [{ sku: "KK-0015", platform: "ebay", lever: "price", status: "active", change_text: "ebay_price: $14.99 -> $14.25", window_days: 21, days_in: 1, days_left: 20 }], proposals: [] });
  ok(priceExp.includes("ebay_price: $14.99 -&gt; $14.25") && priceExp.includes("Testing price"), "expand shows before/after change_text");
  const holdExp = expandHtml({ sku: "KK_0064", experiments: [{ sku: "KK_0064", platform: "ebay", lever: "price", status: "proposed", policy_flags: { propose_only: true, revive: true } }], proposals: [] });
  ok(holdExp.includes("Proposed price") && holdExp.includes("no live change"), "expand distinguishes proposed revive slot");
  const cue = testingBySku([{ sku: "KK-0015", lever: "price", status: "active", change_text: "ebay_price: $14.99 -> $14.25", days_left: 20 }]);
  ok(cue.get("KK-0015")?.change === "ebay_price: $14.99 -> $14.25", "testing cue carries change summary");

  const BUILTIN = new Set(("if for while switch catch return typeof function await import new in of do else try finally throw void delete instanceof yield async " +
    "Math Number String Boolean Array Object JSON Date Map Set WeakMap Promise RegExp Error TypeError Intl isNaN isFinite parseInt parseFloat " +
    "encodeURIComponent decodeURIComponent setTimeout clearTimeout setInterval console structuredClone Symbol BigInt").split(" "));
  const undefinedCalls = (src) => {
    let s = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1 ");
    s = s.replace(/`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');
    const decl = new Set();
    const add = (n) => { n = String(n || "").trim().replace(/^\.\.\./, "").split("=")[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(n)) decl.add(n); };
    for (const m of s.matchAll(/\b(?:function\s*\*?\s*|class\s+)([A-Za-z_$][\w$]*)/g)) decl.add(m[1]);
    for (const m of s.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) decl.add(m[1]);
    for (const m of s.matchAll(/\b(?:const|let|var)\s*[\{\[]([^}\]]*)[\}\]]/g)) for (const p of m[1].split(",")) add(p.split(":").pop());
    for (const m of s.matchAll(/import\s+([\s\S]*?)\s+from/g)) for (const p of m[1].replace(/[\{\}\*]/g, " ").split(/,|\s+as\s+|\s+/)) add(p);
    for (const m of s.matchAll(/\(([^()]*)\)\s*=>/g)) for (const p of m[1].split(",")) add(p);
    for (const m of s.matchAll(/([A-Za-z_$][\w$]*)\s*=>/g)) decl.add(m[1]);
    for (const m of s.matchAll(/function[^(]*\(([^)]*)\)/g)) for (const p of m[1].split(",")) for (const q of p.replace(/[\{\}\[\]]/g, ",").split(",")) add(q.split(":").pop());
    for (const m of s.matchAll(/catch\s*\(\s*([A-Za-z_$][\w$]*)/g)) decl.add(m[1]);
    const bad = new Set();
    for (const m of s.matchAll(/(^|[^\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) if (!decl.has(m[2]) && !BUILTIN.has(m[2])) bad.add(m[2]);
    return [...bad];
  };
  for (const f of ["performanceChart.js", "performanceExpand.js", "performanceProgress.js", "performanceChartData.js", "scores.js"]) {
    const bad = undefinedCalls(readFileSync(new URL("../../js/admin/brain/" + f, here), "utf8"));
    ok(bad.length === 0, f + " has no calls to undeclared identifiers" + (bad.length ? ": " + bad.join(", ") : ""));
  }
}

console.log("57 scores-tab-upgrade selftest: " + n + " checks passed");
