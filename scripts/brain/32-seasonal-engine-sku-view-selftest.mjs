// brain/32-seasonal-engine: v_brain_sku_in_season contract selftest (phase 10 bug fix).
// Static checks on the NOT APPLIED migration + readers. With --live (after phase 13 applies
// the view) also checks the live columns through brain-exec-sql.mjs --query (read only).
// Run: node scripts/brain/32-seasonal-engine-sku-view-selftest.mjs [--live]
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`ok   ${name}`); } else { fail++; console.log(`FAIL ${name}`); } };

const sql = read("supabase/migrations/20270219b_v_brain_season_open.sql");
const start = sql.indexOf("CREATE OR REPLACE VIEW public.v_brain_sku_in_season");
const view = start >= 0 ? sql.slice(start, sql.indexOf("COMMENT ON VIEW public.v_brain_sku_in_season", start)) : "";
ok("view v_brain_sku_in_season defined", start >= 0);
ok("view exposes sku (= products.code)", /p\.code\s+AS\s+sku\b/i.test(view));
ok("view keeps code alias for score", /\bp\.code\s*,/i.test(view));
ok("view exposes seasonal", /\bAS\s+seasonal\b/i.test(view));
ok("view exposes in_season", /\bAS\s+in_season\b/i.test(view));
ok("view lists off-season tagged SKUs (no is_open join filter)", !/o\.is_open/.test(view) && /FROM\s+public\.brain_sku_season_tags/i.test(view));
ok("one row per SKU (GROUP BY product_id, code)", /GROUP BY\s+tg\.product_id,\s*p\.code/i.test(view));
ok("security_invoker", /v_brain_sku_in_season\s+WITH\s*\(security_invoker\s*=\s*true\)/i.test(view));
ok("anon/public revoked", /REVOKE ALL ON TABLE public\.v_brain_sku_in_season FROM PUBLIC, anon;/.test(sql));

const revive = read("supabase/functions/_shared/brainRevive.ts");
ok("revive filters v_brain_sku_in_season on sku", /from\("v_brain_sku_in_season"\)[\s\S]{0,120}\.in\("sku"/.test(revive));
ok("revive reads seasonal / in_season", /r\.seasonal === true/.test(revive) && /r\.in_season === true/.test(revive));

const score = read("supabase/functions/_shared/brainScore.ts");
ok("score reads code only where in_season", /from\("v_brain_sku_in_season"\)\.select\("code"\)\.eq\("in_season", true\)/.test(score));

if (process.argv.includes("--live")) {
  const q = "select string_agg(column_name, ',' order by column_name) as cols from information_schema.columns where table_schema='public' and table_name='v_brain_sku_in_season'";
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/supabase/brain-exec-sql.mjs"), "--query", q], { cwd: ROOT, encoding: "utf8" });
  const out = `${r.stdout || ""}${r.stderr || ""}`;
  for (const c of ["sku", "code", "seasonal", "in_season"]) ok(`live view has ${c}`, new RegExp(`\\b${c}\\b`).test(out));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
