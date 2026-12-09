# brain/14-listing-acts — Evidence

## Phase 11 — Apply and deploy (2026-12-08)

Owner go: Justin in Grok Bot chat, 2026-12-08 22:18 ET ("Go phase 11"). Covers phase 11 only.

- Function count re-check: `supabase/config.toml` has 18 `[functions.*]` blocks; none added.
- Migration: `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270201_brain_act_log_text.sql` -> `APPLIED (rows=0)`. information_schema shows `before_text`, `after_text`, `lever` (text) on `public.brain_act_log`.
- RLS: `--audit-rls brain_act_log` -> RLS enabled, policies admin_select + service_role_all, anon denied, authenticated SELECT-only, non-admin 0 rows, REST anon 401 -> `RLS_AUDIT_PASSED`.
- Deploy: `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` -> deployed (CLI v2.72.4). brain-ebay-pulse not deployed.
- Probes (POST `mode: listing_preview`, synthetic SKU PROBE-NONE):
  - No auth -> **401** `{"ok":false,"error":"unauthorized","reason":"Sign in as admin first."}`
  - Forged unsigned `alg:none` JWT with `role: service_role` (Authorization + apikey) -> **401** same body.
- Not done (by design): no update_item, no listing ended, `ebay_listing_text` in brain_settings not enabled, no `supabase db push`.



## Phase 12 — Live smoke on one listing (in progress, 2026-12-08)

Owner go: Justin in Grok Bot chat, 2026-12-08 22:21 ET ("Go phase 12"). Covers phase 12 only: one listing, title lever, preview then one confirm and one undo clicked by Justin on the bell.

- Script: `node scripts/brain/14-listing-acts-p12-preview.mjs --product d4de4ca7-5de7-4f55-ba1d-249904ed745f` (short-lived admin JWT, signed out after; no tokens printed; never calls listing_confirm/listing_undo).
- settings_update (is_test): `act_type_enabled.ebay_listing_text=true`, `daily_caps.ebay_listing_text=1`; `ebay_qty_lower` flag and cap 10 preserved; acts_enabled stays true.
- SKU picked: **KK-0013** Cherry Bag Charm (eBay item 377245723509). ebay_do_not_list=false, no ebay_item_group_key, 1 variant (Color Red), listing active, no open experiment, not a coin / deny-list item.
- listing_preview (lever ebay_title, is_test true, DB-only, no eBay call) -> 200 ok. Template after_text: "Cherry Bag Charm Red". Live before-text is read by get_item inside listing_confirm.
  - notification_id `e101d478-0b69-4784-b97c-aeafeb27a663`, decision_id `860b27e5-a5ed-48fd-8c46-d06a5177282e`, previewed act_log_id `45cd7b30-d7c7-4a33-b2f3-f7bd86b7adcf`, cap used 0/1.
- WAITING ON OWNER: Justin clicks **Confirm change** on the listing_draft bell, checks the eBay title, then clicks **Undo**.
- Confirm act id: _pending_
- Undo act id: _pending_

