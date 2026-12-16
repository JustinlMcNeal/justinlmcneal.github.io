// Plan brain/63-activity-choices phase 2 selftest: bucket pills filter the feed, confirmable rows
// show Approve/Deny with why / change / profit / undo, holds get Fix / Leave off (no Approve),
// same-lever batch is enabled and mixed levers disable it. Offline: fake Supabase + fake panel.
import { mount } from "../../js/admin/brain/activity.js";
import { batchState, profitText, choiceFactsHtml } from "../../js/admin/brain/activityChoices.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("ok   " + m); } else { fail++; console.log("FAIL " + m); } };

const ts = (h) => new Date(Date.now() - h * 3600000).toISOString();
const rows = [
  { activity_id: 1, ts: ts(1), kind: "proposal", lever: "price", status: "proposed", sku: "KK-0001", decision_id: 11, title_raw: "Raise KK-0001 price", rationale: "Profit under floor", is_noise: false, is_test: false },
  { activity_id: 2, ts: ts(2), kind: "proposal", lever: "ads", status: "proposed", sku: "KK-0002", decision_id: 12, title_raw: "Lower KK-0002 ad rate", is_noise: false, is_test: false },
  { activity_id: 3, ts: ts(3), kind: "proposal", lever: "price", status: "proposed", sku: "KK-0059", decision_id: 13, title_raw: "Experiment price on KK-0059: ebay_price: 9.99 -> 8.99", is_noise: false, is_test: false },
  { activity_id: 4, ts: ts(4), kind: "proposal", lever: "relaunch", status: "proposed", sku: "KK-0005", decision_id: 14, title_raw: "Fix the product KK-0005 before listing", is_noise: false, is_test: false },
  { activity_id: 5, ts: ts(5), kind: "write", lever: "qty", status: "applied", sku: "KK-0003", title_raw: "Qty lowered", is_noise: false, is_test: false },
  { activity_id: 6, ts: ts(6), kind: "proposal", lever: "visibility_hint", status: "proposed", sku: "KK-0004", decision_id: 16, title_raw: "Hint for plan 49", is_noise: false, is_test: false },
];
const notifs = [
  { id: "n1", theme: "price_draft", decision_id: 11, payload: { lever: "ebay_price", product_id: 1, target: { price_cents: 999 }, current: { price_cents: 899 }, current_profit: 0.5, expected_profit: 1.7 } },
  { id: "n2", theme: "price_draft", decision_id: 12, payload: { lever: "ebay_ads", product_id: 2, target: { ad_pct: 2 } } },
  { id: "n4", theme: "listing_create", decision_id: 14, payload: {} },
];
function builder(data) {
  const b = { select: () => b, eq: () => b, in: () => b, ilike: () => b, gte: () => b, lt: () => b, order: () => b, range: () => b, or: () => b,
    then: (res) => res({ data, error: null }) };
  return b;
}
const sb = { from: (t) => builder(t === "v_brain_activity" ? rows : t === "brain_notifications" ? notifs : []) };
let handler = null;
const panel = { innerHTML: "", addEventListener: (ev, fn) => { if (ev === "click") handler = fn; }, querySelector: () => null };
const el = (attrs) => ({ checked: false, getAttribute: (k) => attrs[k], closest(sel) { const m = /^\[(.+)\]$/.exec(sel); return m && m[1] in attrs ? this : null; } });
const click = (attrs) => handler({ target: el(attrs), preventDefault() {}, stopPropagation() {} });
const count = () => (panel.innerHTML.match(/kk-activity-row/g) || []).length;

await mount(panel, { sb, softRefresh: false, hasConfirm: (n) => n.theme === "price_draft" });
ok(count() === 6, "default feed shows all 6 rows in the window");
ok(/data-activity-buckets/.test(panel.innerHTML) && />Needs me/.test(panel.innerHTML) && />Blocked/.test(panel.innerHTML), "bucket pills render");
ok(/data-act-approve="n1"/.test(panel.innerHTML) && /data-act-deny="n2"/.test(panel.innerHTML), "confirmable rows show Approve/Deny");
ok(!/data-act-approve="n4"/.test(panel.innerHTML) && /data-act-leave="n4"/.test(panel.innerHTML) && /data-activity-fix/.test(panel.innerHTML), "hold gets Fix / Leave off, no Approve");
ok(/Expected profit change \+\$1\.20/.test(panel.innerHTML) && /\$8\.99 → \$9\.99/.test(panel.innerHTML), "facts show profit change and before → after");
ok(/<b>Undo:<\/b>/.test(panel.innerHTML) && /<b>Why:<\/b> Profit under floor/.test(panel.innerHTML), "facts show undo and why");
ok(/data-act-batch="n1"/.test(panel.innerHTML), "batch checkbox on confirmable rows");
for (const [b, n] of [["needs_me", 2], ["happened", 2], ["blocked", 1], ["notes", 1], ["all", 6]]) {
  click({ "data-activity-bucket": b });
  ok(count() === n, "bucket " + b + " shows " + n + " rows (got " + count() + ")");
}
click({ "data-act-batch": "n1", "data-lever": "price" });
ok(/Approve 1<\/button>/.test(panel.innerHTML) && !/data-act-batch-approve class="[^"]*" disabled/.test(panel.innerHTML), "single-lever batch enabled");
click({ "data-act-batch": "n2", "data-lever": "ads" });
ok(/Mixed levers/.test(panel.innerHTML) && /data-act-batch-approve class="[^"]*" disabled/.test(panel.innerHTML), "mixed-lever batch disabled");
click({ "data-act-batch-clear": "" });
ok(!/data-act-batch-approve/.test(panel.innerHTML), "clear empties the batch bar");
ok(batchState([{ nid: "a", lever: "price" }, { nid: "b", lever: "price" }]).ok === true, "batchState same lever ok");
ok(batchState([{ nid: "a", lever: "price" }, { nid: "b", lever: "ads" }]).ok === false, "batchState mixed refused");
ok(profitText({ expected_profit_delta_cents: -50 }) === "Expected profit change -$0.50", "profitText cents delta");
ok(/No automatic undo/.test(choiceFactsHtml({ lever: "season" }, null)), "no payload undo says no automatic undo");

console.log("\n63-activity-choices phase 2 selftest: " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
