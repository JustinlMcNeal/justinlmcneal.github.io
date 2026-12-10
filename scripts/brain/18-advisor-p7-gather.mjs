// brain/18-advisor phase 7: read-only advisor packet gather (no writes).
import { execFileSync } from "node:child_process";
import { loadAdvisorInputs, DECISION_COLUMNS, SCORE_COLUMNS, EXPERIMENT_COLUMNS, SETTINGS_COLUMNS, ORDER_COLUMNS, EBAY_FINANCE_COLUMNS, AMAZON_FINANCE_COLUMNS } from "../../supabase/functions/_shared/brainAdvisorInputs.ts";

function q(sql) {
  try {
    const out = execFileSync(process.execPath, ["scripts/supabase/brain-exec-sql.mjs", "--query", sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const i = out.indexOf("[");
    return { data: JSON.parse(out.slice(i)), error: null };
  } catch (e) {
    return { data: null, error: { message: String(e.stderr || e.message).slice(0, 300) } };
  }
}
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const inList = (ids) => ids.map(lit).join(",");
const reader = {
  async decisionsSince(s) { return q("select " + DECISION_COLUMNS + " from public.brain_decisions where ts >= " + lit(s)); },
  async skuScores() { return q("select " + SCORE_COLUMNS + " from public.brain_sku_scores"); },
  async experimentsSince(s) { return q("select " + EXPERIMENT_COLUMNS + " from public.brain_experiments where updated_at >= " + lit(s) + " or closed_at is null"); },
  async settings() { const r = q("select " + SETTINGS_COLUMNS + " from public.brain_settings where id = 1"); return r.error ? r : { data: r.data[0] ?? null, error: null }; },
  async ordersSince(s) { return q("select " + ORDER_COLUMNS + " from public.v_order_summary_plus where order_date >= " + lit(s)); },
  async ebayFinance(ids) { return q("select " + EBAY_FINANCE_COLUMNS + " from public.v_ebay_order_profit where stripe_checkout_session_id in (" + inList(ids) + ")"); },
  async amazonFinance(ids) { return q("select " + AMAZON_FINANCE_COLUMNS + " from public.v_amazon_order_profit where stripe_checkout_session_id in (" + inList(ids) + ")"); },
};
try {
  const p = await loadAdvisorInputs(reader);
  console.log(JSON.stringify(p, null, 1));
} catch (e) {
  console.error("GATHER_FAILED", e.name, e.message);
  process.exit(2);
}
