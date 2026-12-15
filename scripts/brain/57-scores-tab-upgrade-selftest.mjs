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
ok(newCalls.every((v) => ["v_brain_sku_scores_heat", "products", "v_brain_experiments_active"].includes(v)), "only cheap Supabase reads (no AI)");
st.ctl = { busy: () => true };
ok((await softRefresh(panel, st)) === false, "skipped while Approve/Deny in flight");
st.ctl = { busy: () => false, track() {}, state: () => null };
scoreRows = [];
ok((await softRefresh(panel, st)) === false && st.rows.length === 6, "empty/failed read keeps last good rows");

console.log("57 scores-tab-upgrade selftest: " + n + " checks passed");
