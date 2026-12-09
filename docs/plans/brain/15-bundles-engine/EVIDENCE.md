# KK Brain bundles engine — evidence

## Phase 10 — Apply and deploy (owner go)

- **Owner go:** Justin said "Go phase 10" in Grok Bot chat, 2026-12-09 ~7:55 AM ET. Covers phase 10 only.
- **Function count:** `[functions.*]` blocks in `supabase/config.toml` = **18** (unchanged; no new function).
- **Migration:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270202_brain_bundle_candidates.sql` → `APPLIED` (2026-12-09).
  - Check: `brain_bundle_candidates` exists, SECURITY INVOKER (prosecdef=false), anon execute = false, authenticated execute = true; returns 48 candidate rows.
  - No table created or altered, so no RLS audit needed.
- **Deploy:** `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` → "Deployed Functions on project yxdzvzscufkvewecvagq: brain-safe-act". brain-ebay-pulse not deployed.
- **401 probes** (POST `mode: bundle_preview`):
  - Unauthenticated → **401** `{"ok":false,"error":"unauthorized","reason":"Sign in as admin first."}`
  - Forged unsigned (`alg: none`) `service_role` JWT → **401** `{"ok":false,"error":"unauthorized","reason":"Sign in as admin first."}`
- **No eBay call.** No listing published, no discount changed, no `supabase db push`.


## Phase 11 — Live smoke, one act (owner go) — IN PROGRESS, WAITING ON OWNER

- **Owner go:** Justin said "Go phase 11" in Grok Bot chat, 2026-12-09 ~8:25 AM ET. Covers phase 11 only. Dispatched by cursor-auto (request 964f4da4).
- **Script:** `node scripts/brain/15-bundles-engine-p11-preview.mjs` (short-lived admin JWT, signed out after; no tokens printed; never calls bundle_confirm_discount / bundle_undo_discount / bundle_confirm_create). Exit 0.
- **Live before (read-only get_volume_discount, 2026-12-09 ~8:35 AM ET):**
  - Beanies `1116287599607@EBAY_US` "Beanies - buy 2+ save 10%": RUNNING, ORDER_DISCOUNT, one rule minQty 2 → **10%**.
  - Charms `1116296193607@EBAY_US` "Charms - buy 2+ save 10%": RUNNING, ORDER_DISCOUNT, one rule minQty 2 → **10%**. No qty-1 rule on either.
- **Settings (via brain-safe-act settings_update, is_test):** `act_type_enabled.ebay_bundle_discount` → **true**, `daily_caps.ebay_bundle_discount` → **2** (confirm + undo). Other keys unchanged: ebay_qty_lower true/10, ebay_listing_text true/2, acts_enabled true. `ebay_bundle_create` not enabled.
- **bundle_preview** (prefer discount, is_test true, DB-only) → 200 ok:
  - Target: **Charms** buy-2 **10% → 15%** (promotion `1116296193607@EBAY_US`; members KK-0008, KK_0066, KK-0013, KK-0059, KK-0023, KK_0064).
  - Math: bundle profit $7.85 vs two singles $6.04 (edge $1.81, bar $2 profit cleared). Ad rate 10%.
  - Beanies refused: `member_not_candidate:KK-0022`.
  - notification_id `c1689cae-ccda-44c6-9743-dbb4e2abe220`, decision_id `5a10e6ea-03a7-412f-98dd-23b55def75b9`, dedupe_key `2026-12-09-smoke:bundle_draft:discount:charms:10->15`.
- **Waiting on owner (RUNBOOK: workers never invoke confirm):** Justin clicks **Confirm** on the bundle_draft bell (admin bell, "Charms buy-2 10% → 15%"), then **Undo** on the resulting act right away. Then a worker reads back with get_volume_discount after each, records act ids + before/after percent here, and marks phase 11 Done.
- **Watch:** if eBay adds a qty-1 0% rule or re-numbers tiers on confirm, Undo immediately (Justin's bell click) and record it.
- No listing ended, no 2-pack created, no do-not-list or backorder SKU touched.


## 2026-12-09 - Charms 10% -> 15% failures and end-and-recreate fix

- Confirm #1 (bell c1689cae, decision 5a10e6ea): eBay 38257 "only one discount rule" -> fixed ORDER_DISCOUNT branch in update_volume_discount (ebay-manage-listing v117, commit 5b2e79b).
- Confirms #2/#3: eBay 38232 "cannot update the promotion discount for an active promotion". Three failures tripped the kill switch (governor decision c80b83ec). Nothing changed on eBay; Charms stayed RUNNING at 10%.
- Owner re-enabled acts (streak_reset_at 2026-12-09 16:40:16Z, audit decision 7f0f40d2) and lifted daily caps to 10000.
- Built replace_promotion_discount (end-and-recreate with restore). p6 selftest 44/0 incl. mocked eBay happy path, create-fail -> restore, verify-fail -> restore, restore_failed. p4 10/0, p5 15/0, p7 27/0, plan 14 p7 47/0, p8 30/0.
- Deployed ebay-manage-listing v118, brain-safe-act v11 (--no-verify-jwt). Read-only check after deploy: Charms 1116296193607@EBAY_US RUNNING ORDER_DISCOUNT, one rule buy 2 at 10%.
- Next: owner clicks Confirm on bell c1689cae, then Undo.

- **Owner Confirm + Undo (bell c1689cae), end-and-recreate, 2026-12-09 ~11:50-11:52 AM ET:**
  - Confirm act `21a1b14b-b1f0-4e2f-87a6-294dd9154e97` (11:50 AM ET): Charms buy-2 **10% -> 15%**, replace code `replaced`, promo `1116296193607@EBAY_US` -> `1116564052707@EBAY_US`. Steps: read, pause, create, verify RUNNING x2, delete old. Status now `undone`.
  - Undo act `3718e8bf-f35f-4ce9-9e0e-e8bb03e11d44` (11:52 AM ET, undo_of 21a1b14b): Charms buy-2 **15% -> 10%**, replace code `replaced`, promo `1116564052707@EBAY_US` -> `1116564059707@EBAY_US`. Status `applied`.
  - Decision 5a10e6ea -> `reverted`; experiment bfab3543 (bundle) -> `reverted`; bell c1689cae acted_at set.
  - **Live read-back (read-only, ~11:58 AM ET):** `1116564059707@EBAY_US` "Charms - buy 2+ save 10%", description "Mix & match charms: buy 2+, save 10%", RUNNING, ORDER_DISCOUNT, one rule minQty 2 -> **10%**, 6 listings. Old ids `1116296193607@EBAY_US` and `1116564052707@EBAY_US` -> 404 (38203). Promotion list (ORDER_DISCOUNT + VOLUME_DISCOUNT, all statuses): only one Charms promo. (Separate "Mix & match - buy 2+ save 10%" 1116382710707 is the Mix & match group, left alone.)
  - Settings: acts_enabled true; no failed acts since streak_reset_at 16:40:16Z; caps 10000; ebay_bundle_create off.
  - Display bug: the Undo message on the Brain Acts tab used qty fields (from_qty/restored_qty) -> "? -> ?". Fixed in acts.js + adminNav.js to "Charms buy-2: 15% -> 10%".
