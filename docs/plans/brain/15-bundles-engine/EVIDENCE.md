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
