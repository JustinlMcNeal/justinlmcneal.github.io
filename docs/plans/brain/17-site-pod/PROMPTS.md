# KK Brain site pod — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/site-pod phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/17-site-pod-pN-selftest.mjs`.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/site-pod phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 17; CHANNELS, MARKETING-CONTEXT, PROFIT-SOT, FISCAL; js/admin/lineItemsOrders/api.js (ebay_api_ and amazon_ prefixes); supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_order_summary_plus); 20251221_create_promotions.sql; 20260226_create_reviews.sql; 20260517_b_cta_label_links_scans.sql; 20260420_phase7_analytics_daily.sql; js/shared/kkAvailableStock.js; brainPulseUtils.ts theme union; brainLogCore.ts THEME_LEVERS; pages/admin/brain.html; plans 06, 09, and 10 README status lines; supabase/config.toml.

Do: If plan 06, 09, or 10 Status does not start with Done, or `_shared/brainLog.ts` / brain_settings / pages/admin/brain.html are missing, stop and leave Not started. Otherwise mark brain/17-site-pod Active on the plan README, both indexes, and the roadmap; set **Auto-chain:** on and leave **Auto-run-gated:** off. Write "Phase 1 findings": profit filter, the product cost column you actually found, products.id type, whether promotions.code direct15 exists in repo seed data, that site_only_backorder is absent, KK_BACKORDER_WEEKS versus the 4-6 week lock, the function-cap evidence (100, from plans 02 and 04), [functions.*] count, prefix 20270204 free. Name the eBay and Amazon files a later guard must call, beside ebay_do_not_list.

Exit when: findings are in the README; Active only if 06+09+10 Done; phase 1 Done.
Do not: change code; call a marketplace; apply SQL; create a function; promote if deps missing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. Confirm reserved migration prefix 20270204 is unused before writing SQL.
```

## Phase 2 — Site sensor module

```text
Do KK brain/site-pod phase 2.

Read: README findings + PHASES phase 2; brainPulseSensors.ts for the PulseItem shape; the tables named in findings.

Do: Add supabase/functions/_shared/brainSiteSensors.ts with runSiteSensors. Light, read-only, proposeOnly true. site_profit uses v_order_summary_plus.profit_cents and the session-id filter from findings (analytics_daily website units may be detail only). site_coupon reads promotions.usage_count and notes if direct15 is missing. site_review counts pending reviews and ratings at or below 2. site_cta summarizes cta_label_scans for 30 days by order_source and label_type and proposes a 15% copy rotation plus a packing-insert note. Fire-sale candidates propose only when the findings cost column still clears about $2 after the default 20% / 14 days. Backorder parcel pings return no items if the column is not there, and they do not throw. Do not insertDecision from this module.

Exit when: the file exports runSiteSensors; `node scripts/brain/17-site-pod-p2-selftest.mjs` exits 0; phase 2 Done.
Do not: deploy; write rows; edit brain-ebay-pulse or brainPulseSensors.ts; create direct15.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 3 — Wire site sensors into Pulse

```text
Do KK brain/site-pod phase 3. SOLO.

Read: README + PHASES phase 3; brainPulseUtils.ts; brainPulseSensors.ts runAllSensors; brainLogCore.ts THEME_LEVERS; brainSiteSensors.ts.

Do: Add themes site_profit, site_coupon, site_review, and site_cta to the PulseItem union. Add THEME_LEVERS.site_profit = "price", site_coupon = "promo", site_review = "support", site_cta = "promo" in brainLogCore.ts. Call runSiteSensors from runAllSensors. Leave existing eBay sensors as they are. Do not insertDecision from the sensor (store buildProposalRow stamps levers via THEME_LEVERS).

Exit when: `node scripts/brain/17-site-pod-p3-selftest.mjs` exits 0 on edited files; phase 3 Done.
Do not: deploy; send email; change stock or ads logic.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 4 — Backorder flag migration file

```text
Do KK brain/site-pod phase 4.

Read: README findings + PHASES phase 4; a recent products alter migration for style.

Do: Write supabase/migrations/20270204_site_only_backorder.sql (NOT APPLIED). ADD COLUMN products.site_only_backorder boolean not null default false and a comment that marketplace relist and qty raises must refuse it. Do not create a table.

Exit when: the file exists and a search finds site_only_backorder; phase 4 Done.
Do not: apply it; add another flag.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 — Backorder guard helper

```text
Do KK brain/site-pod phase 5.

Read: README + PHASES phase 5; ebayDoNotList.ts for fail-closed style.

Do: Add supabase/functions/_shared/siteBackorderGuard.ts. If the flag read errors, refuse. If true, refuse relist and refuse a qty raise. A lower toward 0 is allowed. Do not end listings.

Exit when: `node scripts/brain/17-site-pod-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: wire callers yet; call eBay or Amazon.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Wire guard into relist and qty

```text
Do KK brain/site-pod phase 6. SOLO.

Read: README findings (file names) + PHASES phase 6; siteBackorderGuard.ts; ebayRelistFromProduct.ts and the qty push files phase 1 named.

Do: Call the guard next to existing do-not-list refuses on the eBay relist path, the eBay qty push, and the Amazon qty or listing push. Skip a file phase 1 did not name, and say so in the README.

Exit when: the named paths call the helper; `node scripts/brain/17-site-pod-p6-selftest.mjs` exits 0; phase 6 Done.
Do not: deploy; end a listing; edit virtualBundleChannelQty.ts.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 — Fire-sale and flag modes

```text
Do KK brain/site-pod phase 7. SOLO.

Read: README + PHASES phase 7; brain-ebay-pulse/index.ts (existing before-runAllSensors mode branches); plan 05 brainLog helper; plan 09 settings / governor; promotions columns from findings.

Do: Add admin-only modes site_fire_sale_preview, site_fire_sale_confirm, site_fire_sale_undo, and site_backorder_flag on brain-ebay-pulse. Each mode must branch BEFORE runAllSensors (same pattern as support/restock/heartbeat). Preview is read-only. Confirm inserts one promotions row (percentage, scope product, default 20 percent, 14 days) only when the soft bar still clears, then writes a decision row. Undo sets that row is_active false. Flag-on refuses when an eBay or Amazon listing is active and tells Justin ending is human. If the kill switch or caps cannot be read, refuse. Keep modes preview, send, and store. Do not edit brain-safe-act.

Exit when: `node scripts/brain/17-site-pod-p7-selftest.mjs` exits 0; a missing admin JWT is refused; phase 7 Done.
Do not: deploy; create direct15; call Stripe; send email or push; set ebay markdown columns.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 — Brain Site panel + backorder copy

```text
Do KK brain/site-pod phase 8.

Read: README + PHASES phase 8; pages/admin/brain.html from plan 10; js/shared/adminNav.js BELL_THEME_PAGES; js/shared/kkAvailableStock.js; the mode names from phase 7.

Do: Add js/admin/brainSite.js and a Site mount on brain.html. Buttons call preview, then confirm, undo, and the flag mode. Show refusal text. Escape inserted text. Add BELL_THEME_PAGES.site_profit / site_coupon / site_review / site_cta → Brain Site panel (do not change stock_sync Confirm). Update KK_BACKORDER_WEEKS to the locked 4-6 weeks string and clear any remaining storefront/admin "3-4 week" backorder copy (rg to prove).

Exit when: node --check passes; brain.html contains the Site mount; rg finds no remaining 3-4 week backorder copy; phase 8 Done.
Do not: commit; push; call live APIs.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 — Apply, redeploy, push copy (GATED)

```text
Do KK brain/site-pod phase 9. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this phase (includes push to main for storefront copy).

Read: README + PHASES phase 9; the migration from phase 4; the functions phase 6 and phase 7 changed; supabase/config.toml.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270204_site_only_backorder.sql` (use the real phase-4 filename; never `supabase db push`).
2. Redeploy `brain-ebay-pulse` and any already-deployed function phase 6 changed: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (never `functions download` in repo root).
3. Unauthenticated POST against pulse → 401; record in EVIDENCE.md / README. Confirm `[functions.*]` count did not rise.
4. With explicit owner go for git: commit and push **only** the phase 8 backorder copy change so the live site shows 4-6 weeks. Do not bundle unrelated dirty files.
Do not: run a fire sale; create a new function; print secrets.

Exit when: information_schema shows site_only_backorder; 401 confirmed; count unchanged; live site shows 4-6 weeks; phase 9 Done.
On hard failure: `mark-phase.ps1 -Plan brain/17-site-pod -Phase 9 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 10 — Live site smoke (GATED)

```text
Do KK brain/site-pod phase 10. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go (standing go does NOT cover a live promotion write).

Read: README + PHASES phase 10; site_fire_sale_* / site_backorder_flag mode shapes.

Do: Justin picks one site SKU. Run site_fire_sale_preview → site_fire_sale_confirm → site_fire_sale_undo. Record the promotion id. Flag one SKU that has no active eBay or Amazon listing via site_backorder_flag, then clear the flag. Confirm marketplace qty for both SKUs did not change. Prefer payload.is_test true on synthetic rows; do not DELETE brain_decisions. Write EVIDENCE.md.

Exit when: the README / EVIDENCE records both ids and the undo; phase 10 Done.
Do not: touch a second listing; end a listing; send SMS.
On hard failure: Blocked without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 — Site runbook

```text
Do KK brain/site-pod phase 11.

Read: README + PHASES phase 11.

Do: Write docs/ops/brain-site-pod.md covering sensors, the flag, fire sale, CTA propose-only, SMS left off, and 4-6 week backorder copy. Link it from the README.

Exit when: the file exists and the README links it; phase 11 Done.
Do not: change runtime code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 — Indexes + plan close (solo)

```text
Do KK brain/site-pod phase 12. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated unchanged.

Exit when: those four say Done (date); phase 12 Done.
Do not: start plan 18 or 19 code; mark Done without the smoke.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 12 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
