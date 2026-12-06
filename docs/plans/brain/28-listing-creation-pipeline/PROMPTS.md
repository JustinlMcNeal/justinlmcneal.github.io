# KK Brain listing creation pipeline — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/listing-creation-pipeline phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs, never apply migrations or deploy, never spend money, never commit or push to main, never print secrets or policy ids. Phases 12, 13, and 14 are gated: workers do not run them. Auto runs those with Justin's go.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/listing-creation-pipeline phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 28; CHANNELS.md; DO-NOT-LIST.md; supabase/functions/ebay-manage-listing/index.ts actions create_item, create_offer, publish, discard_draft, delete_item; supabase/functions/_shared/ebayRelistFromProduct.ts; supabase/functions/_shared/ebayListingPublishUtils.ts; confirm _shared/brainPolicy.ts exists; look for _shared/brainPriceFloor.ts; products columns code, unit_cost, weight_g, ebay_status, ebay_do_not_list, primary_image_url, catalog_image_url; product_gallery_images; inventory_bundle_rules.

Do: If plan 14, 15, or 27 is not Done, or brainPolicy.ts is missing, stop and leave this plan Not started. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Under "Phase 1 findings" record the undo action that removes a draft, the landed-cost columns, whether brainPriceFloor.ts exists, the bundle table name, and the function entry count.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: call eBay; edit ebay-manage-listing; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Channel and cap decision

```text
Do KK brain/listing-creation-pipeline phase 2.

Read: README; PHASES phase 2; plan 09 README for the act-type flag shape.

Do: Add a "Phase 2" note to the README: no new function; modes live on brain-safe-act; act type listing_create stays off until phase 13; preview makes no eBay call; publish is a separate mode; the site needs no new API; usage class light.

Exit when: that note is in the README; phase 2 is Done.
Do not: add a function block; deploy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Intake checklist

```text
Do KK brain/listing-creation-pipeline phase 3.

Read: README findings; DO-NOT-LIST.md; PHASES phase 3.

Do: Write INTAKE.md. Require products.code. Require landed cost from product_variants.unit_cost_override_cents or products.unit_cost. Image order: primary, catalog, then active gallery rows. Bundles only from the table phase 1 named. ebay_do_not_list refuses the eBay draft and may stay on the site. site_only_backorder refuses eBay and Amazon. A missing brainPriceFloor.ts refuses the price. Do not copy a fee percent into this file.

Exit when: INTAKE.md exists; phase 3 is Done.
Do not: invent a floor; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Later-channel packs

```text
Do KK brain/listing-creation-pipeline phase 4.

Read: CHANNELS.md; PHASES phase 4; plans 21 and 23 README goal lines only.

Do: Write PACKS.md. Amazon and TikTok are list-everywhere later, with no API call in this plan, disabled until those plans are open. State Etsy is banned and in-person sales are never a channel.

Exit when: PACKS.md names no client call; phase 4 is Done.
Do not: edit an amazon-* function; scrape; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Coverage view

```text
Do KK brain/listing-creation-pipeline phase 5.

Read: README findings; PHASES phase 5; products.ebay_status.

Do: One migration, next free prefix. Create v_brain_listing_coverage with security_invoker = true, one row per product code: site_listed, ebay_status, ebay_blocked, amazon_listed (true only if phase 1 named a real Amazon column, otherwise false), tiktok_listed false. Include do-not-list rows so the report can show them blocked. Revoke anon and public. Grant SELECT to authenticated and service_role.

Exit when: the file keeps tiktok false and has no anon grant; phase 5 is Done.
Do not: apply it; create a listing; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Draft builder

```text
Do KK brain/listing-creation-pipeline phase 6.

Read: INTAKE.md; PHASES phase 6; brainPolicy.ts; brainPriceFloor.ts if it exists.

Do: Add supabase/functions/_shared/brainListingDraft.ts. Require code and landed cost. Get the price only by calling brainPriceFloor.ts. If that file is missing, return price_refused. Call brainPolicy.ts and refuse an eBay draft on block. Attach bundle variants only from the table phase 1 named. Image order per INTAKE.md. No fetch to eBay and no read of EBAY_FULFILLMENT_POLICY_ID.

Exit when: deno check passes; a missing floor returns price_refused; phase 6 is Done.
Do not: call create_item; edit ebay-manage-listing; paste a fee percent into this file; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Preview mode

```text
Do KK brain/listing-creation-pipeline phase 7. SOLO.

Read: README; PHASES phase 7; brain-safe-act/index.ts; brainListingDraft.ts; brainLog.ts.

Do: Add mode listing_create_preview. Admin JWT. Database only: decision status proposed, lever listing_create, usage_class light, and one bell theme listing_create severity action with before/after in the payload. Refuse ebay_do_not_list for the eBay channel. Do not import an eBay client. Do not turn the act type on.

Exit when: deno check passes; preview has no eBay client import; phase 7 is Done.
Do not: deploy; call create_item; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Confirm and undo modes

```text
Do KK brain/listing-creation-pipeline phase 8. SOLO.

Read: README findings (undo action); PHASES phase 8; brain-safe-act/index.ts; ebay-manage-listing action names only.

Do: Add listing_create_confirm and listing_create_undo. Confirm re-checks the policy guard, kill switch, caps, landed cost, and the floor, then calls create_item and create_offer and does not call publish. Undo calls the draft-removing action phase 1 named (discard_draft or delete_item). Both write a decision. If settings cannot be read, refuse. For an ended listing whose relist action is ready_to_relist, confirm may call relist-ebay-from-product instead, and still refuses do-not-list and backorder.

Exit when: deno check passes; confirm does not call publish; phase 8 is Done.
Do not: deploy; invoke the function; call withdraw; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Publish mode

```text
Do KK brain/listing-creation-pipeline phase 9. SOLO.

Read: PHASES phase 9; brain-safe-act/index.ts; the confirm mode from phase 8.

Do: Add listing_create_publish. Refuse while the listing_create act-type flag is off. Re-check the guard, then call publish on the offer stored by confirm. Do not call withdraw. The decision note says undo after publish is a human withdraw.

Exit when: deno check passes; withdraw is not called from this mode; phase 9 is Done.
Do not: deploy; publish a listing; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Phone draft panel

```text
Do KK brain/listing-creation-pipeline phase 10.

Read: PHASES phase 10; the mode names from phases 7-9; pages/admin/products.html only to see the mount point, do not edit it.

Do: Add js/admin/products/listingDraft.js. Stack the controls, large Preview and Confirm buttons, show the coverage row (site, eBay, Amazon, TikTok). Call the safe-act modes. No hover-only control. Do not edit products.html in this phase.

Exit when: node --check passes; phase 10 is Done.
Do not: edit products.html; call eBay from the browser; push; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Mount on products page

```text
Do KK brain/listing-creation-pipeline phase 11. SOLO.

Read: PHASES phase 11; pages/admin/products.html; listingDraft.js.

Do: Add a script tag and one mount point for the draft panel. Do not restyle the catalog. Do not push. In the README, note that a later push of this HTML goes live on main.

Exit when: the mount exists and the rest of the catalog markup is unchanged; phase 11 is Done.
Do not: push to main; edit adminNav.js; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply and deploy (GATED: owner go)

```text
Do KK brain/listing-creation-pipeline phase 12. SOLO.

Read: README; PHASES phase 12; the coverage migration; brain-safe-act/index.ts.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Apply the coverage migration. Deploy brain-safe-act only. Confirm the function count did not rise. Record an unauthenticated 401. Push products.html only if this go says the page ships. Leave the listing_create flag off.

Exit when: the view is live; the function is deployed; the flag is still off; phase 12 is Done.
Do not: create a listing; turn the flag on in this phase.
Stop.
```

## Phase 13 - Draft smoke and undo (GATED: owner go)

```text
Do KK brain/listing-creation-pipeline phase 13. SOLO.

Read: INTAKE.md; PHASES phase 13; brainPriceFloor.ts.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. If brainPriceFloor.ts is missing, stop and leave the phase Not started. Justin picks one in-stock SKU that is not ebay_do_not_list and has landed cost. Turn the act type on for this smoke. Run preview, confirm, a read-back that the offer is a draft, undo, and a read-back that the draft is gone. Record the ids in EVIDENCE.md. Do not publish.

Exit when: EVIDENCE.md shows create and undo on that one SKU; phase 13 is Done.
Do not: publish; touch a second SKU; relist KK-0025, KK-0034, KK-0034B, KK-0054, or KK-0033.
Stop.
```

## Phase 14 - Publish one SKU (GATED: owner go)

```text
Do KK brain/listing-creation-pipeline phase 14. SOLO.

Read: EVIDENCE.md; PHASES phase 14.

Do: This phase is gated. Auto runs it with Justin's go. Workers do not run it. Justin picks one SKU. Run listing_create_publish once. Record the listing id and the decision id in EVIDENCE.md. Do not call withdraw.

Exit when: EVIDENCE.md has the listing id; phase 14 is Done.
Do not: publish a second SKU; withdraw; list a backorder SKU.
Stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/listing-creation-pipeline phase 15.

Read: README; EVIDENCE.md; INTAKE.md; PACKS.md.

Do: Write RUNBOOK.md with the phone steps for preview, confirm, undo, and publish. Include the coverage report, the refusals (missing cost, missing floor, do-not-list, backorder), and the rule that withdraw after publish is human. Link EVIDENCE.md and PACKS.md from the README.

Exit when: RUNBOOK.md exists and is linked; phase 15 is Done.
Do not: deploy; publish another SKU; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/listing-creation-pipeline phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done if the publish smoke was skipped; start another plan's code.
Stop.
```
