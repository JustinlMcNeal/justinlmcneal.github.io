// Offline selftest for plan brain/56 phase 3: Activity tab mount + hash redirects.
// Run: node scripts/brain/56-brain-activity-log-ui-selftest.mjs
import assert from "node:assert/strict";
import { TAB_IDS, tabFromHash, isRetiredHash, DEFAULT_TAB } from "../../js/admin/brain/tabs.js";
import { mount, PAGE, defaultFilters } from "../../js/admin/brain/activity.js";

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// hash routing
ok(DEFAULT_TAB === "activity", "default is activity");
for (const h of ["#today", "#decisions", "#experiments", "#revive", "#acts"]) {
  ok(isRetiredHash(h) && tabFromHash(h) === "activity", "retired " + h + " -> activity");
}
for (const h of ["#performance", "#gate", "#usage", "#chat", "#support", "#site"]) ok(tabFromHash(h) === h.slice(1), "kept " + h);
ok(tabFromHash("#scores") === "performance", "#scores -> performance (plan 57)");
ok(tabFromHash("") === "activity" && tabFromHash("#access_token=x") === "activity", "unknown -> activity");
ok(!TAB_IDS.some((t) => ["today", "decisions", "experiments", "revive", "acts"].includes(t)), "retired not in TAB_IDS");

// fake supabase
function fakeSb(rowsFn, err) {
  const calls = [];
  return {
    calls,
    from(view) {
      const q = { view, ops: [] };
      calls.push(q);
      const b = new Proxy({}, {
        get(_, k) {
          if (k === "then") return (res, rej) => Promise.resolve(err ? { data: null, error: err } : { data: rowsFn(q), error: null }).then(res, rej);
          return (...a) => { q.ops.push([k, ...a]); return b; };
        },
      });
      return b;
    },
  };
}
const viewCalls = (x) => x.calls.filter((c) => c.view === "v_brain_activity");
function fakePanel() {
  const h = {};
  return { innerHTML: "", addEventListener: (t, f) => { h[t] = f; }, fire: (t, target) => h[t]({ target }) };
}
const row = (i, extra = {}) => ({ activity_id: "decision:" + i, ts: "2026-12-14T15:00:00Z", kind: "proposal", lever: "relist",
  status: "proposed", sku: "KK-" + i, source: "auto", is_noise: false, is_test: false, needs_attention: true, ...extra });
const tick = () => new Promise((r) => setTimeout(r, 0));

const sb = fakeSb((q) => Array.from({ length: PAGE + 1 }, (_, i) => row(i, i === 0 ? { sku: "<script>x<\/script>" } : {})));
const panel = fakePanel();
await mount(panel, { sb, now: new Date("2026-12-14T20:00:00Z") });
ok(sb.calls[0].view === "v_brain_activity", "reads view");
ok(sb.calls.some((c) => c.view === "products" && c.ops.some((o) => o[0] === "in" && o[1] === "code")), "phase 8 product lookup by SKU");
const ops = sb.calls[0].ops;
ok(ops.some((o) => o[0] === "eq" && o[1] === "is_noise" && o[2] === false), "hides noise by default");
ok(ops.some((o) => o[0] === "eq" && o[1] === "is_test" && o[2] === false), "hides test by default");
ok(ops.some((o) => o[0] === "gte" && o[1] === "ts"), "7-day window");
ok(ops.some((o) => o[0] === "range" && o[1] === 0 && o[2] === PAGE), "page of 50 (+1 probe)");
ok(defaultFilters(new Date("2026-12-14T20:00:00Z")).from === "2026-12-07", "default from = 7 days back");
ok((panel.innerHTML.match(/kk-activity-row/g) || []).length === PAGE, "renders 50 rows");
ok(panel.innerHTML.includes("data-activity-more"), "load more shown");
ok(panel.innerHTML.includes("Suggested a relist / revive checklist"), "plain-English title");
ok(!panel.innerHTML.includes("<script>x"), "escapes sku");
ok(panel.innerHTML.includes('data-filter="attention"') && panel.innerHTML.includes('data-filter="source"'), "filters rendered");

// filter change -> new query with kind + needs_attention
panel.fire("change", { dataset: { filter: "kind" }, type: "select-one", value: "write" });
await tick();
panel.fire("change", { dataset: { filter: "attention" }, type: "checkbox", checked: true });
await tick();
const last = viewCalls(sb).at(-1).ops;
ok(last.some((o) => o[0] === "eq" && o[1] === "kind" && o[2] === "write"), "type filter");
ok(last.some((o) => o[0] === "eq" && o[1] === "needs_attention" && o[2] === true), "needs attention filter");

// load more -> offset 50
panel.fire("click", { dataset: { activityMore: "" } });
await tick();
ok(viewCalls(sb).at(-1).ops.some((o) => o[0] === "range" && o[1] === PAGE), "load more offset");

// missing view -> waits on plan 56
const p2 = fakePanel();
await mount(p2, { sb: fakeSb(() => [], { code: "PGRST205", message: "Could not find the table v_brain_activity in the schema cache" }) });
ok(p2.innerHTML.includes("Waits on plan 56"), "missing view card");

// other error -> error card
const p3 = fakePanel();
await mount(p3, { sb: fakeSb(() => [], { code: "42501", message: "permission denied" }) });
ok(p3.innerHTML.includes("Activity could not load"), "error card");

// empty
const p4 = fakePanel();
await mount(p4, { sb: fakeSb(() => []) });
ok(p4.innerHTML.includes("Nothing matches"), "empty card");

console.log("56 phase 3 UI selftest ok:", n, "checks");
