/**
 * KK brain/38-crew-bots-and-mobile phase 11 self-test (away enforcement).
 *
 * Run from the repo root: node scripts/brain/38-crew-bots-and-mobile-p11-selftest.mjs
 * Pure module + source scan. Imports only the pure governor core (no Deno, no URL
 * imports; Node 24 strips the types). Never touches the database or eBay.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(ROOT, "supabase/functions/_shared/brainGovernorCore.ts");
const GOV = join(ROOT, "supabase/functions/_shared/brainGovernor.ts");
const ACT = join(ROOT, "supabase/functions/brain-safe-act/index.ts");
const PULSE = join(ROOT, "supabase/functions/brain-ebay-pulse/index.ts");
const FUNCS = join(ROOT, "supabase/functions");
const README = join(ROOT, "docs/plans/brain/38-crew-bots-and-mobile/README.md");
const MIGRATION = join(ROOT, "supabase/migrations/20270225b_brain_settings_away_mode.sql");

let passed = 0;
let failed = 0;

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log("ok   " + name);
  } else {
    failed++;
    console.log("FAIL " + name + (detail ? " -- " + detail : ""));
  }
}

function read(p) {
  return readFileSync(p, "utf8");
}

// ---------------------------------------------------------------
// (a)-(d) pure decision table from the governor core
// ---------------------------------------------------------------

const coreSrc = read(CORE);
check("core has no import statements (pure)", !/^\s*import\s/m.test(coreSrc));
check("core has no URL or Deno use", !/https?:\/\/[^\s"']+\.(ts|js)|from\s+"https?:|Deno\./.test(coreSrc));

const core = await import(pathToFileURL(CORE).href);
const {
  AWAY_CODES,
  applyAwayModeRead,
  checkActGate,
  checkAwayGate,
  isAwayMode,
  parseGovernorSettings,
  validateAndMergeSettingsPatch,
} = core;

check("AWAY_CODES lists the three away codes",
  Array.isArray(AWAY_CODES) &&
    ["away_mode_price_refused", "away_mode_ads_refused", "away_mode_unreadable"].every((c) => AWAY_CODES.includes(c)));

const NOW = new Date("2026-12-09T12:00:00Z");
const baseRow = (extra = {}) => ({
  id: 1,
  acts_enabled: true,
  act_type_enabled: { ebay_qty_lower: true, ebay_price_act: true },
  daily_caps: { ebay_qty_lower: 5, ebay_price_act: 5 },
  fail_streak_limit: 3,
  streak_reset_at: "2026-12-01T00:00:00Z",
  usage_week_pct: 10,
  usage_entered_at: "2026-12-08T00:00:00Z",
  updated_at: null,
  updated_by: null,
  ...extra,
});

// Unreadable settings: fail closed.
const unread = parseGovernorSettings(null, null, NOW);
check("missing row -> away_mode true, unknown", unread.away_mode === true && unread.awayModeKnown === false);
check("missing row -> isAwayMode true", isAwayMode(unread) === true);
check("missing row -> price act refused settings_unavailable",
  checkAwayGate(unread, "price_preview", "ebay_price").ok === false &&
    checkAwayGate(unread, "price_preview", "ebay_price").code === "settings_unavailable");
check("read error -> unreadable, price refused",
  checkAwayGate(parseGovernorSettings(null, { message: "boom" }, NOW), "price_confirm").ok === false);
check("missing row -> ebay_qty_lower still refused by its own gate (settings_unavailable)",
  checkActGate(unread, "ebay_qty_lower", { used: 0 }).ok === false);
check("isAwayMode(null) fails closed", isAwayMode(null) === true);

// Row readable but away_mode column absent (migration not applied yet).
const noCol = parseGovernorSettings(baseRow(), null, NOW);
check("row without away_mode -> readable, away unknown", noCol.settingsReadable === true && noCol.awayModeKnown === false && noCol.away_mode === true);
const noColGate = checkAwayGate(noCol, "price_confirm", null);
check("away column missing -> price refused away_mode_unreadable", !noColGate.ok && noColGate.code === "away_mode_unreadable");
check("away column missing -> ads refused away_mode_unreadable", (() => { const g = checkAwayGate(noCol, "price_preview", "ebay_ads"); return !g.ok && g.code === "away_mode_unreadable"; })());
check("away column missing -> ebay_qty_lower passes away gate", checkAwayGate(noCol, "ebay_qty_lower").ok === true);
check("away column missing -> ebay_qty_lower act gate still ok (flag on)", checkActGate(noCol, "ebay_qty_lower", { used: 0 }).ok === true);

// Separate column read merged in.
const mergedErr = applyAwayModeRead(noCol, null, { message: "column brain_settings.away_mode does not exist" });
check("away read error -> away true, unknown", mergedErr.away_mode === true && mergedErr.awayModeKnown === false && mergedErr.settingsReadable === true);
const mergedOff = applyAwayModeRead(noCol, { away_mode: false }, null);
check("away read false -> away off, known", mergedOff.away_mode === false && mergedOff.awayModeKnown === true && mergedOff.settings.away_mode === false);
const mergedJunk = applyAwayModeRead(noCol, { away_mode: "no" }, null);
check("away read non-boolean -> fail closed", mergedJunk.away_mode === true && mergedJunk.awayModeKnown === false);
check("applyAwayModeRead keeps unreadable state unreadable", applyAwayModeRead(unread, { away_mode: false }).settingsReadable === false);

// Away on.
const awayOn = parseGovernorSettings(baseRow({ away_mode: true }), null, NOW);
check("away on -> known true", awayOn.away_mode === true && awayOn.awayModeKnown === true);
for (const m of ["price_preview", "price_confirm", "price_undo", "price_auto"]) {
  const g = checkAwayGate(awayOn, m, "ebay_price");
  check("away on -> " + m + " refused away_mode_price_refused", !g.ok && g.code === "away_mode_price_refused");
}
for (const [m, lever] of [["price_preview", "ebay_ads"], ["price_confirm", "ebay_ads"], ["ads_set_rate", null], ["ebay_ads_update", null]]) {
  const g = checkAwayGate(awayOn, m, lever);
  check("away on -> " + m + "/" + lever + " refused away_mode_ads_refused", !g.ok && g.code === "away_mode_ads_refused");
}
check("away on -> ebay_qty_lower passes away gate", checkAwayGate(awayOn, "ebay_qty_lower").ok === true);
check("away on -> ebay_qty_undo passes away gate", checkAwayGate(awayOn, "ebay_qty_undo").ok === true);
check("away on -> settings_update passes away gate (toggle off must work)", checkAwayGate(awayOn, "settings_update").ok === true);
check("away on + flag on -> ebay_qty_lower act gate ok", checkActGate(awayOn, "ebay_qty_lower", { used: 0 }).ok === true);
const awayFlagOff = parseGovernorSettings(baseRow({ away_mode: true, act_type_enabled: { ebay_qty_lower: false } }), null, NOW);
const flagOffGate = checkActGate(awayFlagOff, "ebay_qty_lower", { used: 0 });
check("away on + flag off -> ebay_qty_lower still refused act_type_disabled", !flagOffGate.ok && flagOffGate.code === "act_type_disabled");
const awayKill = parseGovernorSettings(baseRow({ away_mode: true, acts_enabled: false }), null, NOW);
check("away on + kill switch off -> ebay_qty_lower refused kill_switch_off", checkActGate(awayKill, "ebay_qty_lower", { used: 0 }).code === "kill_switch_off");

// Away off.
const awayOff = parseGovernorSettings(baseRow({ away_mode: false }), null, NOW);
check("away off -> price passes away gate", checkAwayGate(awayOff, "price_confirm", "ebay_price").ok === true);
check("away off -> ads passes away gate", checkAwayGate(awayOff, "price_confirm", "ebay_ads").ok === true);
check("away off -> isAwayMode false", isAwayMode(awayOff) === false);

// settings_update patch accepts the toggle.
const p1 = validateAndMergeSettingsPatch(awayOff.settings, { mode: "settings_update", away_mode: true, is_test: true });
check("settings_update accepts away_mode boolean", p1.ok === true && p1.update.away_mode === true && p1.changedKeys.includes("away_mode") && p1.isTest === true);
const p2 = validateAndMergeSettingsPatch(awayOff.settings, { mode: "settings_update", away_mode: "yes" });
check("settings_update rejects non-boolean away_mode", p2.ok === false && p2.code === "invalid_settings_payload");
check("settings_update on unreadable settings refuses", validateAndMergeSettingsPatch(null, { away_mode: false }).ok === false);

// ---------------------------------------------------------------
// Source scan: governor + brain-safe-act
// ---------------------------------------------------------------

const govSrc = read(GOV);
check("governor re-exports checkAwayGate / isAwayMode / AWAY_CODES",
  /export\s*\{[^}]*\bcheckAwayGate\b[^}]*\}\s*from\s*"\.\/brainGovernorCore\.ts"/s.test(govSrc) &&
    /export\s*\{[^}]*\bisAwayMode\b[^}]*\}/s.test(govSrc) && /export\s*\{[^}]*\bAWAY_CODES\b[^}]*\}/s.test(govSrc));
check("governor exports loadAwayMode (away_mode)", /export async function loadAwayMode\(/.test(govSrc) && /away_mode: state\.away_mode/.test(govSrc));
check("governor reads away_mode on its own select", /select\("away_mode"\)/.test(govSrc));
check("governor main select does not include away_mode (missing column cannot blank the row)",
  !/const SETTINGS_COLUMNS =\s*\n?\s*"[^"]*away_mode/.test(govSrc));
check("loadGovernorState merges away mode", /return await withAwayMode\(sb, state\)/.test(govSrc));

const actSrc = read(ACT);
check("brain-safe-act imports checkAwayGate from brainGovernor.ts",
  /import\s*\{[^}]*\bcheckAwayGate\b[^}]*\}\s*from\s*"\.\.\/_shared\/brainGovernor\.ts"/s.test(actSrc));
check("brain-safe-act has awayGate helper", /async function awayGate\(/.test(actSrc));
const priceGateIdx = actSrc.indexOf('if (mode === "price_preview" || mode === "price_confirm" || mode === "price_auto" || mode === "price_undo") {');
const pricePreviewIdx = actSrc.indexOf('if (mode === "price_preview") {');
check("price/ads modes run the away gate before dispatch", priceGateIdx > 0 && pricePreviewIdx > priceGateIdx &&
  actSrc.slice(priceGateIdx, pricePreviewIdx).includes("awayGate("));
const undoPriceIdx = actSrc.indexOf("undoTypeRow?.act_type === PRICE_ACT_TYPE");
const undoPriceSlice = undoPriceIdx > 0 ? actSrc.slice(undoPriceIdx, actSrc.indexOf("handlePriceUndo(", undoPriceIdx)) : "";
check("undo routed to price_undo runs the away gate first", undoPriceSlice.includes('awayGate(undoService, "price_undo"'));
check("ebay_qty_lower path does not call the away gate", !/awayGate\([^)]*ebay_qty/.test(actSrc));

// (d) settings_update: decision before write, refuse when the log write fails, no raw UPDATE.
const suStart = actSrc.indexOf("async function handleSettingsUpdate(");
const suEnd = actSrc.indexOf("\nfunction ", suStart + 10);
const su = suStart > 0 ? actSrc.slice(suStart, suEnd > 0 ? suEnd : undefined) : "";
const insIdx = su.indexOf("insertDecision(");
const updIdx = su.indexOf(".update(rowUpdate)");
check("settings_update inserts the decision before the brain_settings update", insIdx > 0 && updIdx > insIdx);
check("settings_update refuses decision_log_failed before writing",
  /catch \(e\)[\s\S]*?return refuse\(\s*"decision_log_failed"/.test(su.slice(insIdx, updIdx)));
check("settings_update handles away_mode toggle", su.includes('"away_mode" in patch.update') && su.includes('", away_mode"'));
const settingsUpdates = actSrc.match(/\.from\("brain_settings"\)\s*\.update\(/g) ?? [];
check("only one brain_settings UPDATE in brain-safe-act (inside settings_update)", settingsUpdates.length === 1 && updIdx > 0);
check("no raw away_mode UPDATE anywhere in brain-safe-act", !/update\(\s*\{[^}]*away_mode/.test(actSrc));

// ---------------------------------------------------------------
// (e) no node: imports anywhere under supabase/functions
// ---------------------------------------------------------------

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}
const nodeHits = walk(FUNCS).filter((p) => /(from\s*|import\s*\(\s*|require\s*\(\s*)["']node:/.test(read(p)));
check("no node: imports under supabase/functions", nodeHits.length === 0, nodeHits.map((p) => relative(ROOT, p)).join(", "));

// ---------------------------------------------------------------
// (f) brain-ebay-pulse untouched by this phase
// ---------------------------------------------------------------

const pulseSrc = read(PULSE);
check("brain-ebay-pulse has no away gate code", !/away_mode|checkAwayGate|isAwayMode/.test(pulseSrc));
let pulseDiff = "";
try {
  pulseDiff = execFileSync("git", ["diff", "--", "supabase/functions/brain-ebay-pulse"], { cwd: ROOT, encoding: "utf8" });
} catch (e) {
  pulseDiff = "GIT_ERROR " + e.message;
}
check("git diff on brain-ebay-pulse carries no away changes", !pulseDiff.startsWith("GIT_ERROR") && !/^[+-].*away/im.test(pulseDiff));

// ---------------------------------------------------------------
// Migration + README
// ---------------------------------------------------------------

check("migration 20270225b exists with away_mode boolean not null default false",
  existsSync(MIGRATION) && /away_mode\s+boolean\s+NOT NULL\s+DEFAULT\s+false/i.test(read(MIGRATION)));

const readme = read(README);
const p9 = readme.indexOf("## Phase 9 notes");
const p11 = readme.indexOf("## Phase 11 notes");
check("README has ## Phase 11 notes after ## Phase 9 notes", p9 >= 0 && p11 > p9);
const p11Body = p11 >= 0 ? readme.slice(p11, readme.indexOf("\n## ", p11 + 5) > 0 ? readme.indexOf("\n## ", p11 + 5) : undefined) : "";
for (const code of ["away_mode_price_refused", "away_mode_ads_refused", "away_mode_unreadable", "settings_unavailable"]) {
  check("README Phase 11 table lists " + code, new RegExp("\\|\\s*`" + code + "`\\s*\\|").test(p11Body));
}

console.log("");
console.log("38-crew-bots-and-mobile p11 selftest: " + passed + " passed, " + failed + " failed");
process.exit(failed === 0 ? 0 : 1);
