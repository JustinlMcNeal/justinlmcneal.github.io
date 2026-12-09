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



## Phase 12 — Live smoke on one listing (Done, 2026-12-08)

Owner go: Justin in Grok Bot chat, 2026-12-08 22:21 ET ("Go phase 12"). Covers phase 12 only: one listing, title lever, preview then one confirm and one undo clicked by Justin on the bell.

- Script: `node scripts/brain/14-listing-acts-p12-preview.mjs --product d4de4ca7-5de7-4f55-ba1d-249904ed745f` (short-lived admin JWT, signed out after; no tokens printed; never calls listing_confirm/listing_undo).
- settings_update (is_test): `act_type_enabled.ebay_listing_text=true`, `daily_caps.ebay_listing_text=1`; `ebay_qty_lower` flag and cap 10 preserved; acts_enabled stays true.
- SKU picked: **KK-0013** Cherry Bag Charm (eBay item 377245723509). ebay_do_not_list=false, no ebay_item_group_key, 1 variant (Color Red), listing active, no open experiment, not a coin / deny-list item.
- listing_preview (lever ebay_title, is_test true, DB-only, no eBay call) -> 200 ok. Template after_text: "Cherry Bag Charm Red". Live before-text is read by get_item inside listing_confirm.
  - notification_id `e101d478-0b69-4784-b97c-aeafeb27a663`, decision_id `860b27e5-a5ed-48fd-8c46-d06a5177282e`, previewed act_log_id `45cd7b30-d7c7-4a33-b2f3-f7bd86b7adcf`, cap used 0/1.
- WAITING ON OWNER: Justin clicks **Confirm change** on the listing_draft bell, checks the eBay title, then clicks **Undo**.
- Confirm act id: `a9f5708f-5f8a-4df6-803e-c3af4ab68b02` (applied 23:01 ET; before "Cherry Bag Charm Keychain - Red Glitter Resin Cherries & Pearl Heart" -> after "Cherry Bag Charm Red")
- Undo act id: `77319313-96ab-4197-9a86-c2df40095f11` (undo_of a9f5708f, applied 23:31 ET; before "Cherry Bag Charm Red" -> after "Cherry Bag Charm Keychain - Red Glitter Resin Cherries & Pearl Heart")
- Failed confirm attempt: `557beed7-3f33-4b92-820b-792fe46c534d` (22:45 ET, eBay 25718 empty description) -> fixed in **de645bd**.
- Undo routing fix (Brain Acts tab sent generic undo): **23abbbd**.
- Cap: `daily_caps.ebay_listing_text` 1 -> 2 (Justin approved 23:13 ET; undo counts toward the cap). Left at 2.

### Fresh preview after old-bell Act click (2026-12-08 22:43 ET)

- Old bell item `e101d478-0b69-4784-b97c-aeafeb27a663` **superseded**: Justin opened the live site before plan 14 was pushed, so the old bell only had Act / Dismiss. His Act click set `acted_at` (22:34 ET), which hid the item, and the owner-move trigger set decision `860b27e5-a5ed-48fd-8c46-d06a5177282e` to approved (owner_act_link). No listing_confirm, no eBay write; act `45cd7b30-d7c7-4a33-b2f3-f7bd86b7adcf` stayed previewed.
- Supersede (no deletes): set `dismissed_at` on e101d478 (22:42 ET) and appended `:superseded` to the dedupe_key on e101d478 and on decision 860b27e5, so listing_preview could write a new row instead of returning the hidden one. Decision 860b27e5 status left as approved; act 45cd7b30 left previewed.
- Deployed brain-safe-act (downloaded to a temp dir outside the repo) is byte-identical to commit 23e1709 for index.ts and the listing _shared modules; it has listing_preview / listing_confirm / listing_undo. No redeploy.
- Re-ran `scripts/brain/14-listing-acts-p12-preview.mjs` -> 200 ok, bell_created true. New notification `f96cb1f2-625f-4711-a019-d2f30ffdcf09` (acted_at null, dismissed_at null, created_for_date 2026-12-08), decision `d5c1965e-48ba-450e-bcd7-ebaad8fbbdea` (proposed), previewed act `cf25a3c1-895b-4507-8162-40fd3585c5e8`. after_text "Cherry Bag Charm Red". Settings unchanged (ebay_listing_text on, cap 1).
- Live adminNav.js = commit 23e1709. A listing_draft text item shows **Review change** first; **Confirm change** appears only after Review change succeeds in that page session; **Undo** appears on the item after confirm (and in Recent acts). The generic **Act** and **Dismiss** buttons still render beside them. Not fixed.
- WAITING ON OWNER: Justin on the live bell: Review change -> Confirm change -> Undo.

### Confirm failed on f96cb1f2 — diagnosis and fix (2026-12-08 22:52 ET)

- Justin pressed Review change -> Confirm change -> Undo on `f96cb1f2-625f-4711-a019-d2f30ffdcf09`. Act log after cf25a3c1: `557beed7-3f33-4b92-820b-792fe46c534d` status **failed**, before_text "Cherry Bag Charm Keychain - Red Glitter Resin Cherries & Pearl Heart", after_text "Cherry Bag Charm Red", error `update_failed: HTTP 500 Create inventory item failed (400) ... errorId 25718 Invalid value for description. The length should be between 1 and 4000 characters (description "")`. No undo row. Decision d5c1965e = failed. Bell f96cb1f2 still open (acted_at / dismissed_at null).
- Live eBay title (read-only get_item via ebay-manage-listing, service role): **"Cherry Bag Charm Keychain - Red Glitter Resin Cherries & Pearl Heart"** = original. eBay was not changed.
- Root cause: ebay-manage-listing `update_item` built `product.description = product.description ?? existing.description ?? ""`. The KK-0013 inventory item has no description (the listing text is on the offer `listingDescription`, 2853 chars), so the PUT sent description "" and eBay rejected it. Not a guard, settings, cap, or frontend issue.
- Fix: ebay-manage-listing omits product.description when neither the request nor the live inventory item has a non-empty one (same as ensureInventoryItemRequiredAspects). Deployed (v116, 22:51 ET); deployed source = local. No safety check loosened: the safe-act body is still exactly one text field + live qty.
- UX: listing_preview now does one read-only get_item and saves before_text into the bell payload and detail. Bell shows **Current** next to **New**. Generic **Act** hidden on listing_draft items; Dismiss kept.
- p7 selftest "preview is DB-only" updated to "writes DB-only; only eBay call is read-only get_item" (asserts no update_item). p4-p8 selftests pass.
- Re-ran p12 preview: reused f96cb1f2 (bell_created false); payload before_text now the original title. Decision d5c1965e failed -> approved is a legal move, so Justin can retry on the same item.

### Listing text daily cap raised 1 -> 2 (2026-12-08 23:13 ET)

- Justin approved (widget answer: "Yes, raise the listing edit cap to 2").
- Change: `brain_settings` (id 1) `daily_caps.ebay_listing_text` 1 -> **2** via `jsonb_set` through `node scripts/supabase/brain-exec-sql.mjs`. Only that key changed; `daily_caps.ebay_qty_lower` stays 10, `act_type_enabled` unchanged, `acts_enabled` true. Read-back: `{"ebay_qty_lower": 10, "ebay_listing_text": 2}`.
- Reason: undo counts toward the daily cap (plan 04: "Undo counts too"; plan 14 RUNBOOK: undo needs the cap to allow it). The applied confirm `a9f5708f-5f8a-4df6-803e-c3af4ab68b02` used 1/1, so Justin's Undo was refused with daily_cap_reached before any eBay call. Cap 2 leaves room for the one undo. No safety check changed.

### Undo refused "Only ebay_qty_lower acts can be undone" — routing fix (2026-12-08 23:28 ET)

- Justin pressed Undo on applied act `a9f5708f-5f8a-4df6-803e-c3af4ab68b02` (cap now 2) and got: "Only ebay_qty_lower acts can be undone (this row is ebay_listing_text)." That text is only produced by the generic qty `undo` mode (`brain-safe-act` handleUndo).
- Root cause: the bell's Recent acts (adminNav.js) does route listing acts to listing_undo, but the Brain page **Acts** tab (`js/admin/brain/acts.js`, loaded by brain/index.js) always sent `mode: "undo"`. That tab has its own Undo button per act row.
- Fix 1 (server, covers every caller): in brain-safe-act, mode `undo` first reads the row's act_type; if it is `ebay_listing_text` it hands off to `handleListingUndo` with the same body, so all listing_undo checks run (applied, not an undo, 7-day window, do-not-list, settings + cap, live text = applied text). Any other type, lookup error, or missing row falls through to the qty undo unchanged.
- Fix 2 (frontend): acts.js sends `listing_undo` for ebay_listing_text rows and asks "puts the old eBay text back" instead of "previous quantity".
- Deployed brain-safe-act; deployed source = local, includes the hand-off. p4-p8 selftests pass.
- Cap check: today only one counted listing row (a9f5708f applied); previewed/failed rows don't count; cap 2 -> 1 slot left for the undo.

### Undo succeeded — both directions verified (2026-12-08 23:33 ET)

- Justin pressed Undo on a9f5708f (Brain Acts tab). Undo row `77319313-96ab-4197-9a86-c2df40095f11`: status applied, undo_of a9f5708f, lever ebay_title, before_text "Cherry Bag Charm Red", after_text "Cherry Bag Charm Keychain - Red Glitter Resin Cherries & Pearl Heart".
- Original act a9f5708f status = **undone**. Experiment af34ea07 = **reverted** (outcome revert, closed_reason listing_undo). Decision d5c1965e = **reverted**.
- Live eBay title (read-only get_item): **"Cherry Bag Charm Keychain - Red Glitter Resin Cherries & Pearl Heart"** = original. Both directions verified on KK-0013.
- Leftover, no action: superseded decision 860b27e5 still "approved"; experiment decision 5224b671 still "proposed" (listing_undo closes the experiment row, not its decision row).
- Justin: "Worked but says ? To ?". The Acts list / undo message rendered qty (? → ?) for listing rows. Fix: Brain Acts tab (acts.js) and bell Recent acts (adminNav.js) show "ebay_title: before → after" for ebay_listing_text rows, each text clipped to ~60 chars and escaped; qty rows unchanged.
