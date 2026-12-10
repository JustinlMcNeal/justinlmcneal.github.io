#!/usr/bin/env node
// KK Brain Advisor -- theme wire + reader self-test (brain/18-advisor phase 5).
// Run: node scripts/brain/18-advisor-p5-selftest.mjs
// Source scan only: does not import any edge file that uses Deno. No network, no DB. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");

const PULSE = strip(readFileSync(join(SH, "brainPulseUtils.ts"), "utf8"));
const CORE = strip(readFileSync(join(SH, "brainLogCore.ts"), "utf8"));
const ADV_RAW = read("js/admin/brainAdvisor.js");
const ADV = strip(ADV_RAW);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

check("PulseItem theme union has advisor", () => {
  const m = PULSE.match(/theme:\s*((?:\|\s*"[a-z_]+"\s*)+);/);
  if (!m) throw new Error("theme union not found");
  if (!/"advisor"/.test(m[1])) throw new Error("advisor missing from union");
});
check("THEME_LEVERS.advisor = \"advisor\" in brainLogCore.ts", () => {
  const m = CORE.match(/THEME_LEVERS[^=]*=\s*Object\.freeze\(\{([\s\S]*?)\}\)/);
  if (!m) throw new Error("THEME_LEVERS not found");
  if (!/\badvisor\s*:\s*"advisor"/.test(m[1])) throw new Error("advisor lever missing");
});
check("THEME_LEVERS not defined in brainPulseUtils.ts", () => !/THEME_LEVERS\s*[:=]/.test(PULSE));
check("no node: imports in edited edge files", () => !/from\s+["']node:/.test(PULSE + CORE));
check("reader reads published brain_advisor_digests", () =>
  /brain_advisor_digests/.test(ADV) && /\.eq\("status",\s*"published"\)/.test(ADV));
check("reader reads brain_notifications theme advisor", () =>
  /brain_notifications/.test(ADV) && /\.eq\("theme",\s*THEME\)/.test(ADV) && /THEME\s*=\s*"advisor"/.test(ADV));
check("mount selector is #brain-advisor / [data-brain-panel=advisor] only", () =>
  /#brain-advisor,\s*\[data-brain-panel=advisor\]/.test(ADV));
check("reader never creates its mount hook", () => !/createElement|appendChild|insertAdjacent|\.append\(|\.prepend\(/.test(ADV));
check("reader is read-only (no insert/update/delete/upsert/rpc/invoke)", () =>
  !/\.(insert|update|delete|upsert|rpc)\(|functions\.invoke/.test(ADV));
check("no brain_experiments / windowFor in reader", () => !/brain_experiments|windowFor/.test(ADV));
check("no hardcoded 14 or 21 in reader", () => !/\b(14|21)\b/.test(ADV));
check("no BELL_THEME_PAGES key added", () => !/BELL_THEME_PAGES/.test(ADV_RAW));
check("no hardcoded 14 or 21 on advisor lines in edge edits", () => {
  const lines = (PULSE + "\n" + CORE).split("\n").filter((l) => /advisor/.test(l));
  return !lines.some((l) => /\b(14|21)\b/.test(l));
});
check("reader under 500 lines", () => ADV_RAW.split("\n").length <= 500);
check("brain.html and adminNav.js unchanged vs HEAD", () => {
  const out = execSync("git status --porcelain -- pages/admin/brain.html js/shared/adminNav.js", { cwd: ROOT, encoding: "utf8" });
  if (out.trim()) throw new Error("changed: " + out.trim());
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
