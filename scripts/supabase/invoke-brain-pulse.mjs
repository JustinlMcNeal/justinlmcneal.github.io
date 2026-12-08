#!/usr/bin/env node
/**
 * Safe Edge Function caller for KK Brain autonomous phases (never prints secrets).
 * Reads SUPABASE_URL and CRON_SECRET from .env / .env.local.
 *
 * Usage:
 *   node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
 *   node scripts/supabase/invoke-brain-pulse.mjs --mode score --dry-run
 *   node scripts/supabase/invoke-brain-pulse.mjs --mode score
 *   node scripts/supabase/invoke-brain-pulse.mjs --mode store --dry-run [--omit-rows]
 *   node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --body '{"mode":"preview"}'
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

function loadEnv() {
  for (const name of [".env", ".env.local"]) {
    try {
      for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (m && !process.env[m[1]]) {
          process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
        }
      }
    } catch {
      // optional
    }
  }
}

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  if (i === -1 || i + 1 >= process.argv.length) return null;
  return process.argv[i + 1];
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

loadEnv();

const baseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
if (!baseUrl) {
  console.error("Missing SUPABASE_URL in .env / .env.local");
  process.exit(1);
}

const fn = argVal("--fn") || "brain-ebay-pulse";
if (!/^[a-z0-9-]+$/.test(fn)) {
  console.error(`Invalid function slug: ${fn}`);
  process.exit(2);
}
const endpoint = `${baseUrl}/functions/v1/${fn}`;

if (hasFlag("--unauth-check")) {
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "preview" }),
  });
  const text = await resp.text().catch(() => "");
  if (resp.status !== 401) {
    console.error(`FAIL: unauthenticated POST ${fn} returned HTTP ${resp.status} (expected 401): ${text.slice(0, 200)}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: unauthenticated POST ${fn} -> 401`);
  }
} else {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("Missing CRON_SECRET in .env / .env.local");
    process.exit(1);
  }

  const bodyArg = argVal("--body");
  const modeArg = argVal("--mode");
  if (!bodyArg && !modeArg) {
    console.error("Usage: invoke-brain-pulse.mjs (--unauth-check | --mode <score|store|preview> [--dry-run] | --body '<json>')");
    process.exit(2);
  }

  const payload = bodyArg ? JSON.parse(bodyArg) : { mode: modeArg, ...(hasFlag("--dry-run") ? { dry_run: true } : {}) };

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-cron-secret": cronSecret,
    },
    body: JSON.stringify(payload),
  });

  const raw = await resp.text();
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // leave null
  }

  const savePath = argVal("--save");
  if (savePath) {
    writeFileSync(resolve(ROOT, savePath), parsed ? JSON.stringify(parsed, null, 2) : raw, "utf8");
  }

  if (hasFlag("--omit-rows") && parsed && typeof parsed === "object") {
    const clone = { ...parsed };
    if (Array.isArray(clone.rows)) clone.rows = `[omitted ${clone.rows.length} rows]`;
    if (clone.package && typeof clone.package === "object") {
      clone.package = { ...clone.package, items: `[omitted ${clone.package.items?.length ?? 0} items]` };
    }
    console.log(JSON.stringify({ http_status: resp.status, ...clone }, null, 2));
  } else if (parsed) {
    console.log(JSON.stringify({ http_status: resp.status, ...parsed }, null, 2));
  } else {
    console.log(`HTTP ${resp.status}: ${raw}`);
  }

  if (!resp.ok || (parsed && parsed.ok === false)) {
    process.exitCode = 1;
  }
}
