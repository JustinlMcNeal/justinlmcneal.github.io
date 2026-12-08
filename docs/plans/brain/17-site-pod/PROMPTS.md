# KK Brain site pod — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/site-pod phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/17-site-pod-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/site-pod phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 17; CHANNELS, MARKETING-CONTEXT, PROFIT-SOT, FISCAL; js/admin/lineItemsOrders/api.js (ebay_api_ and amazon_ prefixes); supabase/migrations/20260822_update_order_summary_landed_cpi.sql (v_order_summary_plus); 20251221_create_promotions.sql; 20260226_create_reviews.sql; 20260517_b_cta_label_links_scans.sql; 20260420_phase7_analytics_daily.sql; js/shared/kkAvailableStock.js; brainPulseUtils.ts theme union; plans 06 and 10 README status lines.

Do: If 06 or 10 is not Done, write the blocker and stop without going Active. If both are Done, mark this plan Active on its README and the brain index row. Write "Phase 1 findings": profit filter, the product cost column you actually found, products.id type, whether promotions.code direct15 exists in repo seed data, that site_only_backorder is absent, KK_BACKORDER_WEEKS versus the 4-6 week lock, and the function-cap evidence (100, from plans 02 and 04). Name the eBay and Amazon files a later guard must call, beside ebay_do_not_list.

Exit when: findings are in the README; Active only if 06 and 10 are Done; phase 1 Done.
Do not: change code; call a marketplace; apply SQL; create a function.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Site sensor module

```text
Do KK brain/site-pod phase 2.

Read: README findings + PHASES phase 2; brainPulseSensors.ts for the PulseItem shape; the tables named in findings.

Do: Add supabase/functions/_shared/brainSiteSensors.ts with runSiteSensors. Light, read-only, proposeOnly true. site_profit uses v_order_summary_plus.profit_cents and the session-id filter from findings (analytics_daily website units may be detail only). site_coupon reads promotions.usage_count and notes if direct15 is missing. site_review counts pending reviews and ratings at or below 2. site_cta summarizes cta_label_scans for 30 days by order_source and label_type and proposes a 15% copy rotation plus a packing-insert note. Fire-sale candidates propose only when the findings cost column still clears about $2 after the default 20% / 14 days. Backorder parcel pings return no items if the column is not there, and they do not throw.

Exit when: the file exports runSiteSensors; `node scripts/brain/17-site-pod-p2-selftest.mjs` exits 0; phase 2 Done.
Do not: deploy; write rows; edit brain-ebay-pulse or brainPulseSensors.ts; create direct15.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 3 - Wire site sensors into Pulse

```text
Do KK brain/site-pod phase 3. SOLO.

Read: README + PHASES phase 3; brainPulseUtils.ts; brainPulseSensors.ts runAllSensors; brainSiteSensors.ts.

Do: Add themes site_profit, site_coupon, site_review, and site_cta to the PulseItem union. Call runSiteSensors from runAllSensors. Leave existing eBay sensors as they are.

Exit when: `node scripts/brain/17-site-pod-p3-selftest.mjs` exits 0 on both edited files; phase 3 Done.
Do not: deploy; send email; change stock or ads logic.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 4 - Backorder flag migration file

```text
Do KK brain/site-pod phase 4.

Read: README findings + PHASES phase 4; a recent products alter migration for style.

Do: Add one migration file that adds products.site_only_backorder boolean not null default false and a comment that marketplace relist and qty raises must refuse it. Do not create a table.

Exit when: the file exists and a search finds site_only_backorder; phase 4 Done.
Do not: apply it; add another flag.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Backorder guard helper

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

## Phase 6 - Wire guard into relist and qty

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

## Phase 7 - Fire-sale and flag modes

```text
Do KK brain/site-pod phase 7. SOLO.

Read: README + PHASES phase 7; brain-ebay-pulse/index.ts; plan 05 brainLog helper if present; plan 09 settings names if present; promotions columns from findings.

Do: Add admin-only modes site_fire_sale_preview, site_fire_sale_confirm, site_fire_sale_undo, and site_backorder_flag. Preview is read-only. Confirm inserts one promotions row (percentage, scope product, default 20 percent, 14 days) only when the soft bar still clears, then writes a decision row. Undo sets that row is_active false. Flag-on refuses when an eBay or Amazon listing is active and tells Justin ending is human. If the kill switch or caps cannot be read, refuse. Cron and mode send stay unchanged.

Exit when: `node scripts/brain/17-site-pod-p7-selftest.mjs` exits 0; a missing admin JWT is refused; phase 7 Done.
Do not: deploy; create direct15; call Stripe; send email or push; set ebay markdown columns.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Brain Site panel

```text
Do KK brain/site-pod phase 8.

Read: README + PHASES phase 8; pages/admin/brain.html from plan 10; the mode names from phase 7.

Do: Add js/admin/brainSite.js and a Site mount on brain.html. Buttons call preview, then confirm, undo, and the flag mode. Show refusal text. Escape inserted text.

Exit when: node --check passes; brain.html contains the Site mount; phase 8 Done.
Do not: edit adminNav.js; commit; call live APIs.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Apply column and redeploy (GATED)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/site-pod phase 9. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 9; the migration from phase 4; the functions phase 6 and phase 7 changed.

Do: Apply the column. Redeploy brain-ebay-pulse and any already-deployed function phase 6 changed. Confirm an unauthenticated POST returns 401. Confirm the deployed function count did not rise. Record the count in the README.

Exit when: information_schema shows site_only_backorder; 401 is confirmed; count is unchanged; phase 9 Done.
Do not: run a fire sale; create a new function; print secrets.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 9 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Live site smoke (GATED)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/site-pod phase 10. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 10.

Do: Justin picks one site SKU. Preview, confirm, and undo one fire sale. Record the promotion id. Flag one SKU that has no active eBay or Amazon listing, then clear the flag. Confirm marketplace qty for both SKUs did not change.

Exit when: the README records both ids and the undo; phase 10 Done.
Do not: touch a second listing; end a listing; send SMS.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Site runbook

```text
Do KK brain/site-pod phase 11.

Read: README + PHASES phase 11.

Do: Write docs/ops/brain-site-pod.md covering sensors, the flag, fire sale, CTA propose-only, and SMS left off. Link it from the README.

Exit when: the file exists and the README links it; phase 11 Done.
Do not: change runtime code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Indexes + plan close (solo)

```text
Do KK brain/site-pod phase 12. SOLO.

Read: README + PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done. Set Status Done (date) on this README, the top plans index, the brain index, and the roadmap row.

Exit when: those four say Done; phase 12 Done.
Do not: start plan 18 or 19 code.
Then stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/17-site-pod -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
