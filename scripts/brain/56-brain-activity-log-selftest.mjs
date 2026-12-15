#!/usr/bin/env node
// brain/56-brain-activity-log phase 2 selftest: copy map + view file shape.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const m = await import(pathToFileURL(join(ROOT, "js/admin/brain/activityCopy.js")).href);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error("FAIL", msg); } else console.log("ok  ", msg); };

ok(m.departmentForLever("qty") === "Inventory/Parcel", "qty -> Inventory/Parcel");
ok(m.departmentForLever("relist") === "Listings", "relist -> Listings");
ok(m.departmentForLever("ebay_ads") === "Merch/Pricing", "ebay_ads -> Merch/Pricing");
ok(m.departmentForLever("chat") === "Smojo", "chat -> Smojo");
ok(m.departmentForLever("weird") === "Pulse/Analytics", "unknown -> Pulse/Analytics");

const prop = m.describe({ kind: "proposal", lever: "relist", status: "proposed", sku: "KK-1", source: "auto" });
ok(/relist \/ revive checklist for KK-1/.test(prop.title), "revive proposal title plain: " + prop.title);
ok(prop.actor === "Listings" && prop.chip === "pending" && prop.color === "amber", "proposal actor/chip/color");

const appr = m.describe({ kind: "approval", lever: "price", status: "approved", sku: "KK-2", source: "justin" });
ok(appr.title === "Justin approved the price proposal KK-2" && appr.actor === "Justin", "Justin approve: " + appr.title);
const deny = m.describe({ kind: "approval", lever: "price", status: "dismissed", source: "justin" });
ok(/^Justin denied/.test(deny.title) && deny.chip === "denied", "Justin deny");

const w = m.describe({ kind: "write", action_type: "ebay_qty_lower", lever: "qty", status: "applied", sku: "KK-3", source: "auto", before_data: { qty: 5 }, after_data: { qty: 2 } });
ok(w.title === "Lowered stock on KK-3" && w.summary === "Qty 5 → 2" && w.chip === "ok", "qty write: " + w.title + " / " + w.summary);
const u = m.describe({ kind: "write", action_type: "ebay_price_act", status: "undone", source: "confirm", lever: "price", before_data: { price_cents: 1999 }, after_data: { price_cents: 1799 } });
ok(u.chip === "reverted" && u.summary === "Price $19.99 → $17.99", "undone price write");

const off = m.describe({ kind: "offer", status: "sent", sku: "KK-4", lever: "best_offer", source: "cron", before_data: { list_price_cents: 2000 }, after_data: { offer_price_cents: 1800, discount_pct: 10 } });
ok(off.actor === "Merch/Pricing (cron)" && /10% off/.test(off.summary), "offer line: " + off.summary);

const sp = m.describe({ kind: "write", action_type: "image_auto", status: "applied", lever: "listing", specialist: "Lens", source: "auto" });
ok(sp.actor === "Listings · Lens", "specialist shown when present");
ok(m.kindColor("nope") === "gray" && m.statusChip("zzz") === "info", "fallbacks");

const sql = readFileSync(join(ROOT, "supabase/migrations/20270242_v_brain_activity.sql"), "utf8");
ok(/NOT APPLIED/.test(sql), "migration marked NOT APPLIED");
ok(/security_invoker\s*=\s*true/.test(sql), "security_invoker");
ok(/REVOKE ALL ON TABLE public\.v_brain_activity FROM PUBLIC, anon, authenticated/.test(sql), "revoke all");
ok(/GRANT SELECT ON TABLE public\.v_brain_activity TO authenticated/.test(sql) && /TO service_role/.test(sql), "grant select");
ok(!/buyer/i.test(sql.replace(/no buyer identity/gi, "")), "no buyer identity columns");
ok(!/\b(INSERT|UPDATE|DELETE|DROP)\b/.test(sql.replace(/--.*$/gm, "")), "no writers / drops");
for (const k of ["brain_decisions", "brain_decision_events", "brain_act_log", "brain_seller_offer_log", "brain_experiments", "v_brain_revive_board", "brain_notifications"])
  ok(sql.includes("public." + k), "source " + k);

if (fails) { console.error(fails + " failed"); process.exit(1); }
console.log("56-brain-activity-log selftest passed");
