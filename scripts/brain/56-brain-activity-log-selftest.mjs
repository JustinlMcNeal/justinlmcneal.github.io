#!/usr/bin/env node
// brain/56-brain-activity-log phase 2+7+9 selftest: copy map, plain-English before/after, view file shape.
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
ok(w.title === "Lowered stock on KK-3" && w.summary.startsWith("Qty 5 → 2. eBay showed 5") /* plan 58 p5: plain-English reason appended */ && w.chip === "ok", "qty write: " + w.title + " / " + w.summary);
const u = m.describe({ kind: "write", action_type: "ebay_price_act", status: "undone", source: "confirm", lever: "price", before_data: { price_cents: 1999 }, after_data: { price_cents: 1799 } });
ok(u.chip === "reverted" && u.summary === "Price $19.99 → $17.99", "undone price write");

const off = m.describe({ kind: "offer", status: "sent", sku: "KK-4", lever: "best_offer", source: "cron", before_data: { list_price_cents: 2000 }, after_data: { offer_price_cents: 1800, discount_pct: 10 } });
ok(off.actor === "Merch/Pricing (cron)" && /10% off/.test(off.summary), "offer line: " + off.summary);

const sp = m.describe({ kind: "write", action_type: "image_auto", status: "applied", lever: "listing", specialist: "Lens", source: "auto" });
ok(sp.actor === "Listings · Lens", "specialist shown when present");
ok(m.kindColor("nope") === "gray" && m.statusChip("zzz") === "info", "fallbacks");

// phase 7: plain-English Before/After (no JSON dumps)
const noJson = (lines) => lines.every((l) => !/[{}"]/.test(l.replace(/[“”]/g, "")));
const boSide = (acc, dec) => ({ price_cents: 1500, text: JSON.stringify({ lever: "best_offer", price_cents: 1500, best_offer: { enabled: true, auto_accept_cents: acc, auto_decline_cents: dec } }) });
const boRow = { kind: "write", action_type: "ebay_price_act", lever: "best_offer", status: "applied", sku: "KK-0013", source: "confirm", before_data: boSide(1200, 900), after_data: boSide(1000, 800), detail_raw: boSide(1000, 800).text };
const bo = m.beforeAfterLines(boRow);
ok(bo.mode === "diff" && bo.lines.includes("Auto-accept: $12.00 → $10.00") && bo.lines.includes("Auto-decline: $9.00 → $8.00"), "KK-0013 Best Offer diff: " + bo.lines.join(" | "));
ok(bo.lines.length === 2 && noJson(bo.lines), "Best Offer: only changed fields, no JSON");
const boD = m.describe(boRow);
ok(boD.summary === "Auto-accept: $12.00 → $10.00; Auto-decline: $9.00 → $8.00", "Best Offer summary: " + boD.summary);
const boOn = m.beforeAfterLines({ lever: "best_offer", before_data: { text: JSON.stringify({ best_offer: { enabled: false } }) }, after_data: { text: JSON.stringify({ best_offer: { enabled: true, auto_accept_cents: 1100 } }) } });
ok(boOn.lines.includes("Best Offer: off → on") && boOn.lines.includes("Auto-accept: $11.00"), "Best Offer turned on: " + boOn.lines.join(" | "));
const pr = m.beforeAfterLines({ lever: "ebay_price", before_data: { price_cents: 1999 }, after_data: { price_cents: 1799 } });
ok(pr.lines.join("|") === "Price: $19.99 → $17.99", "ebay_price diff: " + pr.lines.join("|"));
const ad = m.beforeAfterLines({ lever: "ebay_ads", before_data: { ad_pct: 0 }, after_data: { ad_pct: 5 } });
ok(ad.lines.join("|") === "Ad rate: no ad → 5%", "ebay_ads diff: " + ad.lines.join("|"));
const qt = m.beforeAfterLines({ lever: "qty", before_data: { qty: 5 }, after_data: { qty: 2 } });
ok(qt.lines.join("|") === "Stock qty: 5 → 2", "qty diff");
const lt = m.beforeAfterLines({ lever: "title", before_data: { text: "Old short title" }, after_data: { text: "New longer listing title text" } });
ok(lt.lines[0] === "Listing text: 15 chars → 29 chars" && lt.lines.some((l) => l.startsWith("Text after: “New longer")), "listing text length + snippet: " + lt.lines.join(" | "));
const un = m.beforeAfterLines({ before_data: { views_7d: 12, watch_count: 3, meta: { sold: 1 } }, after_data: { views_7d: 20, watch_count: 3, meta: { sold: 2 } } });
ok(un.lines.join("|") === "Views 7d: 12 → 20|Meta · sold: 1 → 2" && noJson(un.lines), "unknown shape -> human labels: " + un.lines.join("|"));
const one = m.beforeAfterLines({ after_data: { ebay_status: "ended", tried: 2 } });
ok(one.mode === "after" && one.lines.join("|") === "eBay status: ended|Tries: 2", "one-sided -> label lines");
ok(m.beforeAfterLines({}).mode === "none", "empty -> none");
const actSrc = readFileSync(join(ROOT, "js/admin/brain/activity.js"), "utf8");
ok(!/JSON\.stringify/.test(actSrc) && /beforeAfterLines/.test(actSrc), "activity.js expand uses beforeAfterLines, no JSON.stringify");

const sql = readFileSync(join(ROOT, "supabase/migrations/20270242_v_brain_activity.sql"), "utf8");
ok(/NOT APPLIED/.test(sql), "migration marked NOT APPLIED");
ok(/security_invoker\s*=\s*true/.test(sql), "security_invoker");
ok(/REVOKE ALL ON TABLE public\.v_brain_activity FROM PUBLIC, anon, authenticated/.test(sql), "revoke all");
ok(/GRANT SELECT ON TABLE public\.v_brain_activity TO authenticated/.test(sql) && /TO service_role/.test(sql), "grant select");
ok(!/buyer/i.test(sql.replace(/no buyer identity/gi, "")), "no buyer identity columns");
ok(!/\b(INSERT|UPDATE|DELETE|DROP)\b/.test(sql.replace(/--.*$/gm, "")), "no writers / drops");
for (const k of ["brain_decisions", "brain_decision_events", "brain_act_log", "brain_seller_offer_log", "brain_experiments", "v_brain_revive_board", "brain_notifications"])
  ok(sql.includes("public." + k), "source " + k);

// phase 8: SKU -> listing URL
ok(m.skuListingUrl({ sku: "KK-0013", platform: "ebay", link_url: "https://www.ebay.com/itm/111111111" }) === "https://www.ebay.com/itm/111111111", "link_url https wins");
ok(m.skuListingUrl({ sku: "KK-0013", platform: "ebay", before_data: { listing_id: "306123456789" } }) === "https://www.ebay.com/itm/306123456789", "ebay id from before_data");
ok(m.skuListingUrl({ sku: "KK-0013", platform: "eBay" }, { code: "KK-0013", ebay_listing_id: "306000000001", slug: "x" }) === "https://www.ebay.com/itm/306000000001", "ebay id from product lookup");
ok(m.skuListingUrl({ sku: "KK-1", platform: "kk_site" }, { slug: "cool-hat" }) === "/pages/product.html?slug=cool-hat", "kk product page");
ok(m.skuListingUrl({ sku: "KK-1", platform: "amazon", after_data: JSON.stringify({ asin: "B0ABCDEF12" }) }) === "https://www.amazon.com/dp/B0ABCDEF12", "amazon asin");
ok(m.skuListingUrl({ sku: "KK-1", platform: "tiktok", after_data: { tiktok_url: "https://shop.tiktok.com/view/product/1" } }) === "https://shop.tiktok.com/view/product/1", "tiktok url when known");
ok(m.skuListingUrl({ sku: "KK-1", platform: "ebay" }, { slug: "cool-hat" }) === "", "ebay row w/o id -> plain (no wrong channel)");
ok(m.skuListingUrl({ sku: "KK-1", platform: "ebay", link_url: "javascript:alert(1)", before_data: { listing_id: "abc" } }) === "", "bad link / bad id -> plain");
ok(m.skuListingUrl({ sku: "KK-1" }, { slug: "cool-hat" }) === "/pages/product.html?slug=cool-hat", "no platform falls back to KK");
const am = await import(pathToFileURL(join(ROOT, "js/admin/brain/activity.js")).href);
const h1 = am.rowHtml({ kind: "write", sku: "KK-9", platform: "ebay", before_data: { listing_id: "306123456789" } });
ok(/<a [^>]*href="https:\/\/www\.ebay\.com\/itm\/306123456789"[^>]*target="_blank" rel="noopener"[^>]*>KK-9<\/a>/.test(h1), "rowHtml SKU is the link");
ok(!/Open listing \/ offer/.test(h1), "no extra listing button when SKU links");
const h2 = am.rowHtml({ kind: "write", sku: "KK-9", platform: "ebay" });
ok(h2.includes("KK-9") && !/href="[^"]*itm/.test(h2), "unresolvable SKU plain text");

// phase 9: which rows get Approve/Deny
const hc = (r) => r.theme === "stock_sync" || (r.theme === "price_draft" && ["ebay_price","ebay_ads","best_offer"].includes((r.payload||{}).lever)) ||
  (r.theme === "listing_draft" && (r.payload||{}).kind === "text" && (r.payload||{}).propose_only !== true) ||
  (r.theme === "bundle_draft" && ["buy2_discount","new_pack"].includes((r.payload||{}).kind));
const nPrice = { id: "n1", theme: "price_draft", decision_id: "d1", payload: { lever: "ebay_price", product_id: "p1", target: { price_cents: 1299 } } };
const prop9 = { kind: "proposal", status: "proposed", decision_id: "d1" };
const notifs9 = { byId: { n1: nPrice }, byDecision: { d1: nPrice } };
ok(am.notifFor(prop9, notifs9) === nPrice, "proposal links bell row by decision_id");
ok(am.choiceFor(prop9, nPrice, hc)?.nid === "n1", "confirmable proposal gets buttons");
ok(am.choiceFor({ ...prop9, status: "approved" }, nPrice, hc) === null, "decided proposal no buttons");
ok(am.choiceFor(prop9, { ...nPrice, dismissed_at: "x" }, hc) === null, "dismissed bell row no buttons");
ok(am.choiceFor(prop9, { id: "h", theme: "bundle_listing_hold", payload: { propose_only: true } }, () => true) === null, "bundle hold never gets Approve");
ok(am.choiceFor(prop9, { id: "l", theme: "listing_draft", payload: { kind: "text", propose_only: true } }, hc) === null, "propose_only listing no buttons");
ok(am.choiceFor({ kind: "write", status: "applied" }, null, hc) === null, "write rows no buttons");
ok(am.previewBody(nPrice).mode === "price_preview" && am.previewBody(nPrice).price_cents === 1299, "price preview body mirrors bell");
ok(am.confirmBody(nPrice, { notification_id: "n2" }).notification_id === "n2", "confirm uses preview notification id");
ok(am.confirmBody({ id: "b", theme: "bundle_draft", payload: { kind: "new_pack" } }).mode === "bundle_confirm_create", "bundle create confirm mode");
ok(am.previewBody({ id: "s", theme: "price_draft", payload: { lever: "ebay_price" } }).error === "price_draft_incomplete", "incomplete price draft refused");
const h9 = am.rowHtml(prop9, null, { nid: "n1" }, { phase: "idle" });
ok(/data-act-approve="n1"/.test(h9) && /data-act-deny="n1"/.test(h9) && /min-h-\[44px\]/.test(h9), "row renders Approve/Deny 44px");
ok(!/data-act-approve/.test(am.rowHtml(prop9)), "no choice -> no buttons");

// phase 10: hold vs choice
const hold10 = { kind: "proposal", status: "proposed", lever: "new_bundle", decision_id: "d10",
  title_raw: "Fix the missing piece (real photos, stock, category, weight or price inputs); the 5:30 AM ET run retries.",
  before_data: { plan: "brain/53", reason: "missing real photos", is_test: false } };
const d10 = m.describe(hold10);
ok(/^Pack listing on hold/.test(d10.title) && !/Suggested/.test(d10.title), "bundle hold title reads on hold");
ok(/Needs fix: missing real photos/.test(d10.summary), "bundle hold summary names missing piece");
ok(d10.hold && /nothing to approve/.test(d10.hold.purpose) && d10.chip === "info", "bundle hold purpose + info chip");
ok(am.choiceFor(hold10, nPrice, () => true) === null, "bundle hold never gets Approve even with a confirmable bell row");
ok(!/data-act-approve/.test(am.rowHtml(hold10)) && /On hold, not a choice/.test(am.rowHtml(hold10)), "hold row expand explains purpose, no Approve");
ok(/^Pack listing on hold/.test(m.titleFor({ kind: "notice", lever: "other", title_raw: "Bundle pack PK-1 is on hold" })), "bundle hold notice retitled");
ok(/^Health note/.test(m.titleFor({ kind: "proposal", lever: "health", status: "proposed" })), "health note is info");
ok(/^On hold: .*info only/.test(m.titleFor({ kind: "proposal", lever: "price", before_data: { propose_only: true } })), "propose_only reads info only");
ok(m.holdInfo({ kind: "proposal", lever: "price", status: "proposed" }) === null && am.choiceFor(prop9, nPrice, hc)?.nid === "n1", "normal proposals still choosable");

if (fails) { console.error(fails + " failed"); process.exit(1); }
console.log("56-brain-activity-log selftest passed");
