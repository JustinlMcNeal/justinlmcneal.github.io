# KK Brain listing creation pipeline — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/listing-creation-pipeline phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block, after owner go. Phases 13 and 14 are live eBay writes from the phone panel (admin JWT). Do not call `brain-safe-act` with `invoke-brain-pulse.mjs`. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/28-listing-creation-pipeline-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/listing-creation-pipeline phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 28; plans 14, 15, 16, 17, and 27 status lines; CHANNELS.md; DO-NOT-LIST.md; supabase/functions/ebay-manage-listing/index.ts actions create_item, create_offer, publish, discard_draft; supabase/functions/_shared/ebayRelistFromProduct.ts (relist_action ready_to_relist); supabase/functions/_shared/brainPriceFloor.ts (evaluatePriceFloor); supabase/functions/_shared/ebayDoNotList.ts. Confirm _shared/brainPolicy.ts and _shared/siteBackorderGuard.ts exist.

Do: If plan 14, 15, 16, 17, or 27 Status does not start with Done, or brainPolicy.ts, evaluatePriceFloor, or siteBackorderGuard.ts is missing, stop and leave this plan Not started. Do not create those files. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Set Auto-chain on and leave Auto-run-gated off. Under "Phase 1 findings" record: undo action discard_draft refuses ebay_status active; landed cost is product_variants.unit_cost_override_cents else products.unit_cost; relist_action ready_to_relist; loadEbayDoNotListProductIds returns an empty set on error; the function entry count; that no supabase/migrations/20270215* file exists. brainPolicy.ts must export checkBrainPolicy (plan 27).

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: call eBay; edit ebay-manage-listing; copy 0.1325 or 0.40; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Channel and cap decision

```text
Do KK brain/listing-creation-pipeline phase 2.

Read: README; PHASES phase 2; plan 09 README for the act-type flag shape.

Do: Add a "Phase 2" note to the README: no new function; modes live on brain-safe-act; act type listing_create stays false until phase 13 and returns to false after phase 14; preview makes no eBay call; publish is a separate mode; the site needs no new API; usage class light. Decision lever is relaunch. Do not call windowFor.

Exit when: that note is in the README; phase 2 is Done.
Do not: add a function block; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Intake checklist

```text
Do KK brain/listing-creation-pipeline phase 3.

Read: README findings; DO-NOT-LIST.md; PHASES phase 3.

Do: Write INTAKE.md. Require products.code. Require landed cost from product_variants.unit_cost_override_cents or products.unit_cost. Image order: primary, catalog, then active gallery rows. Bundles only from inventory_bundle_rules where rule_type = 'virtual_bundle'; zero rows means the single SKU. ebay_do_not_list must be exactly false or the eBay draft is refused; the SKU may stay on the site. siteBackorderGuard refuses eBay on a true flag or a read error. Price only through evaluatePriceFloor. Do not copy a fee percent into this file. Name KK-0025, KK-0034, KK-0034B, KK-0054, and KK-0033 as refused for eBay.

Exit when: INTAKE.md exists; phase 3 is Done.
Do not: invent a floor; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Later-channel packs

```text
Do KK brain/listing-creation-pipeline phase 4.

Read: CHANNELS.md; PHASES phase 4; plans 21 and 23 README goal lines only.

Do: Write PACKS.md. Amazon and TikTok are list-everywhere later, with no API call in this plan. amazon_listed and tiktok_listed stay false until those plans are open. State Etsy is banned and in-person sales are never a channel.

Exit when: PACKS.md names no client call; phase 4 is Done.
Do not: edit an amazon-* function; scrape; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Coverage view

```text
Do KK brain/listing-creation-pipeline phase 5.

Read: README findings; PHASES phase 5; products.ebay_status.

Do: Write supabase/migrations/20270215_v_brain_listing_coverage.sql. Create v_brain_listing_coverage with security_invoker = true, one row per product code: site_listed, ebay_status, ebay_blocked (true unless ebay_do_not_list is exactly false), amazon_listed false, tiktok_listed false. Include do-not-list rows so the report can show them blocked. Revoke anon and public. Grant SELECT to authenticated and service_role. Add sold_30d and the plan 06 overall score so the report ranks site best-sellers missing from eBay first (findings name the sources).

Exit when: the file keeps amazon_listed and tiktok_listed false and has no anon grant; phase 5 is Done.
Do not: apply it; create a listing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Draft builder

```text
Do KK brain/listing-creation-pipeline phase 6.

Read: INTAKE.md; PHASES phase 6; brainPolicy.ts; brainPriceFloor.ts; siteBackorderGuard.ts.

Do: Add supabase/functions/_shared/brainListingCreateDraft.ts. Require code and landed cost. Get the price only by calling evaluatePriceFloor. A refused result blocks the draft. Take the policy result and a backorderBlocked boolean from the caller. A policy block or backorderBlocked true refuses the eBay draft. Do not import siteBackorderGuard.ts (brain-safe-act calls it). Attach bundle variants only where rule_type = 'virtual_bundle'. Image order per INTAKE.md. No fetch to eBay and no read of EBAY_FULFILLMENT_POLICY_ID. Do not paste 0.1325 or 0.40 into this file. Do not import ebayDoNotList.ts.

Exit when: `node scripts/brain/28-listing-creation-pipeline-p6-selftest.mjs` exits 0; a refused floor blocks the draft; phase 6 is Done.
Do not: call create_item; edit ebay-manage-listing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Preview mode

```text
Do KK brain/listing-creation-pipeline phase 7. SOLO.

Read: README; PHASES phase 7; brain-safe-act/index.ts; brainListingCreateDraft.ts; brainLog.ts; brainPulseUtils.ts PulseItem theme union; brainLogCore.ts THEME_LEVERS.

Do: Add mode listing_create_preview. Admin JWT. Database only: decision status proposed, lever relaunch, usage_class light, and one bell theme listing_create severity action with decision_id, dedupe_key, and before/after in the payload. Add listing_create to PulseItem["theme"] and THEME_LEVERS.listing_create = "relaunch" in brainLogCore.ts. Do not pass listing_create to canonicalLever. Do not call windowFor. Do not insert a brain_experiments row. Call siteBackorderGuard in this mode and pass backorderBlocked into the builder. A true flag or a read error refuses the draft. Refuse unless ebay_do_not_list is exactly false. Do not import an eBay client. Do not import siteBackorderGuard into brainListingCreateDraft.ts. Do not turn the act type on. Do not edit adminNav.js.

Exit when: `node scripts/brain/28-listing-creation-pipeline-p7-selftest.mjs` exits 0; preview has no eBay client import; phase 7 is Done.
Do not: deploy; call create_item; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the safe-act source. It does not import the edge file.
```

## Phase 8 - Confirm and undo modes

```text
Do KK brain/listing-creation-pipeline phase 8. SOLO.

Read: README findings; PHASES phase 8; brain-safe-act/index.ts; ebay-manage-listing action names only.

Do: Add listing_create_confirm and listing_create_undo. Confirm re-checks brainPolicy, siteBackorderGuard, the kill switch, caps, landed cost, and evaluatePriceFloor, then calls create_item and create_offer and does not call publish. Undo calls discard_draft only. Both write a decision lever relaunch. If settings cannot be read, refuse. For an ended listing whose relist_action is ready_to_relist, confirm may call relist-ebay-from-product instead, and still refuses do-not-list and backorder. Do not call withdraw or delete_item. Add listing_create_confirm and listing_create_publish to AWAY_PRICE_ACTS in brainGovernorCore.ts (that constant only) and run awayGate first; away on or unreadable refuses. Preview and listing_create_undo stay allowed. Add a node self-test for it.

Exit when: `node scripts/brain/28-listing-creation-pipeline-p8-selftest.mjs` exits 0; confirm does not call publish; phase 8 is Done.
Do not: deploy; invoke the function; call withdraw; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the safe-act source. It does not import the edge file.
```

## Phase 9 - Publish mode

```text
Do KK brain/listing-creation-pipeline phase 9. SOLO.

Read: PHASES phase 9; brain-safe-act/index.ts; the confirm mode from phase 8.

Do: Add listing_create_publish. Refuse while act_type_enabled.listing_create is not exactly true. Re-check the guard, then call publish on the offer stored by confirm. Do not call withdraw. The decision note says undo after publish is a human withdraw. Lever stays relaunch. Do not open an experiment and do not call windowFor. Publish is covered by the same away gate (phase 8).

Exit when: `node scripts/brain/28-listing-creation-pipeline-p9-selftest.mjs` exits 0; withdraw is not called from this mode; phase 9 is Done.
Do not: deploy; publish a listing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

The self-test reads the safe-act source. It does not import the edge file.
```

## Phase 10 - Phone draft panel

```text
Do KK brain/listing-creation-pipeline phase 10.

Read: PHASES phase 10; the mode names from phases 7-9. Read pages/admin/products.html only to see where a later mount will go. Do not edit it.

Do: Add js/admin/products/listingDraft.js. Stack the controls, large Preview and Confirm buttons, show the coverage row (site, eBay, Amazon false, TikTok false). Call the safe-act modes. No hover-only control. Do not edit products.html in this phase.

Exit when: node --check passes; phase 10 is Done.
Do not: edit products.html; call eBay from the browser; push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Mount on products page

```text
Do KK brain/listing-creation-pipeline phase 11. SOLO.

Read: PHASES phase 11; pages/admin/products.html; listingDraft.js.

Do: Add a script tag and one mount point for the draft panel. Do not restyle the catalog. Do not push. In the README, note that a push of this HTML goes live on main and this plan does not push it.

Exit when: the mount exists and the rest of the catalog markup is unchanged; phase 11 is Done.
Do not: push to main; edit adminNav.js; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply and deploy (GATED)

```text
Do KK brain/listing-creation-pipeline phase 12. SOLO.
Auto-run-gated: off — wait for Justin's go in this chat before any command. Standing go does not cover this phase. Do not push.

Read: README; PHASES phase 12; supabase/migrations/20270215_v_brain_listing_coverage.sql; brain-safe-act/index.ts.

Do:
1. Confirm supabase/config.toml gained no new function block.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270215_v_brain_listing_coverage.sql
3. node scripts/supabase/brain-exec-sql.mjs --query "select c.relname, c.reloptions from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'v_brain_listing_coverage'"
   Require security_invoker=true.
4. node scripts/supabase/brain-exec-sql.mjs --query "select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'v_brain_listing_coverage' order by 1"
   Require anon absent. Require authenticated and service_role have SELECT.
5. supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
6. node scripts/supabase/invoke-brain-pulse.mjs --fn brain-safe-act --unauth-check
7. node scripts/supabase/brain-exec-sql.mjs --query "select act_type_enabled->'listing_create' as listing_create from public.brain_settings where id = 1"
   Require the key absent or false.
Record the 401 and the grant rows in the README. Do not push products.html.

Exit when: the view is live; the function is deployed; the flag is still false; phase 12 is Done.
Do not: create a listing; set the flag true; supabase db push; functions download; push to main.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Draft smoke and undo (GATED)

```text
Do KK brain/listing-creation-pipeline phase 13. SOLO.
Auto-run-gated: off — wait for Justin's explicit go. Standing go does not cover a live eBay draft. The phone panel uses Justin's admin session. Do not call brain-safe-act with invoke-brain-pulse.mjs.

Read: INTAKE.md; PHASES phase 13.

Do:
1. Justin names one in-stock SKU with landed cost. Refuse KK-0025, KK-0034, KK-0034B, KK-0054, and KK-0033.
2. node scripts/supabase/brain-exec-sql.mjs --query "select code, ebay_do_not_list, ebay_status from public.products where code = '<sku>'"
   Proceed only when ebay_do_not_list is exactly false.
3. node scripts/supabase/brain-exec-sql.mjs --query "update public.brain_settings set act_type_enabled = jsonb_set(act_type_enabled, '{listing_create}', 'true'::jsonb, true) where id = 1 returning act_type_enabled->'listing_create'"
4. From the phone panel: listing_create_preview, then listing_create_confirm (create_item and create_offer, no publish). Read back that the offer is a draft.
5. From the phone panel: listing_create_undo (discard_draft). Read back that the draft is gone and ebay_status is not active.
6. Write the decision ids and the offer id in EVIDENCE.md.

Exit when: EVIDENCE.md shows create and undo on that one SKU; phase 13 is Done.
Do not: publish; touch a second SKU; call withdraw; call delete_item.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Publish one SKU (GATED)

```text
Do KK brain/listing-creation-pipeline phase 14. SOLO.
Auto-run-gated: off — wait for Justin's explicit go. Standing go does not cover a live publish. Phone panel, admin JWT. Do not call brain-safe-act with invoke-brain-pulse.mjs.

Read: EVIDENCE.md; PHASES phase 14.

Do:
1. Justin names one SKU. Same refusals as phase 13, including backorder.
2. From the phone panel run listing_create_confirm, then listing_create_publish once.
3. Record the listing id and the decision id in EVIDENCE.md.
4. node scripts/supabase/brain-exec-sql.mjs --query "update public.brain_settings set act_type_enabled = jsonb_set(act_type_enabled, '{listing_create}', 'false'::jsonb, true) where id = 1 returning act_type_enabled->'listing_create'"
   Require false.
Do not call withdraw.

Exit when: EVIDENCE.md has the listing id and the flag is false; phase 14 is Done.
Do not: publish a second SKU; withdraw; list a backorder SKU.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/listing-creation-pipeline phase 15.

Read: README; EVIDENCE.md; INTAKE.md; PACKS.md.

Do: Write RUNBOOK.md with the phone steps for preview, confirm, undo (discard_draft), and publish. Include the coverage report, the refusals (missing cost, refused floor, do-not-list, backorder), the rule that withdraw after publish is human, and that listing_create ends false. Link EVIDENCE.md and PACKS.md from the README.

Exit when: RUNBOOK.md exists and is linked; phase 15 is Done.
Do not: deploy; publish another SKU; push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/listing-creation-pipeline phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done if the publish smoke was skipped; start another plan's code; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/28-listing-creation-pipeline -Phase 16 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
