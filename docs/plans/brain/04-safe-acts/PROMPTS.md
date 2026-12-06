# KK Brain safe acts — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/safe-acts phase N`.
One phase per job. Auto-chained by `scripts/kk-crew-dispatch/next.ps1`. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: never call eBay or Amazon, never apply migrations or deploy, never commit or push to main, never print secrets. Phases 6 and 7 are not run by workers.

---

## Phase 1 — Promote + qty path findings

```text
Do KK brain/safe-acts phase 1. SOLO.

Read: this plan's README + PHASES phase 1; docs/plans/brain/02-ebay-pulse/SAFE-ACTS.md; supabase/functions/sync-ebay-inventory-quantity/index.ts; supabase/functions/_shared/inventoryEbaySyncUtils.ts, inventoryEbayVariationSyncUtils.ts, virtualBundleChannelQty.ts, ebayDoNotList.ts.

Do: Mark roadmap + docs/plans/README.md + docs/plans/brain/README.md rows Active for brain/04-safe-acts. Record in README "Phase 1 findings": how preview and run logging work; what audit rows already exist and whether they cover before/after; how virtual bundles (2-packs like KK-0059B/KK-0017B/KK-0016B) and variation listings are handled; the exact eligibility rules for a lower-only act; which of today's five OOS items (KK-0059B, KK-0012, KK-0017B, KK-0016B, KK-0035) would be eligible and why. Read only; do not change code.

Exit when: findings written; eligibility rules stated; indexes Active; phase 1 Done.
Do not: change code; call eBay; edit virtualBundleChannelQty.ts; do another phase yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 — Act-log table migration (file only)

```text
Do KK brain/safe-acts phase 2.

Read: README (decisions + Phase 1 findings) + PHASES phase 2; supabase/migrations/20261116_brain_notifications.sql for RLS style and the public.is_admin() pattern.

Do: Write ONE migration file in supabase/migrations/ (next free date prefix) creating public.brain_act_log with `create table if not exists`: id uuid pk, notification_id uuid, act_type text not null, product_id uuid, variant_id uuid, sku text, before_qty int, after_qty int, sync_run_id uuid, status text not null (previewed|applied|failed|undone), undo_of uuid, error text, created_at timestamptz default now(), created_by uuid. RLS on; admin select via COALESCE(public.is_admin(), false); service role all; revoke anon/public; grant authenticated SELECT only. Index on (created_at). Add a comment on the table. In the README, note that applying is Auto's job in phase 6.

Exit when: migration file exists and matches the notifications migration's RLS pattern; phase 2 Done.
Do not: apply it; touch other tables; do another phase yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Safe-act function: preview + confirm

```text
Do KK brain/safe-acts phase 3.

Read: README (decisions, constraints, Phase 1 findings) + PHASES phase 3; supabase/functions/sync-ebay-inventory-quantity/index.ts and _shared/inventoryEbaySyncUtils.ts (reuse, do not copy the eBay call); supabase/functions/brain-ebay-pulse/index.ts for auth and response style; the phase 2 migration; supabase/functions/_shared/ebayDoNotList.ts.

Do: Create supabase/functions/brain-safe-act/index.ts. Admin auth only (requireAdminJson), POST JSON. Input: { mode: "preview"|"confirm", notification_id }. Load the brain_notifications row; require theme stock_sync and an id starting `stock-oos-live-` or `stock-over-live-` (phase 9 emits both: 0 sellable, and some sellable but below the eBay qty); derive the product code from the id. Never trust payload numbers: recompute from v_inventory_channel_sync_candidates + get_channel_sync_available_qty (use available_qty_nonneg as the target; the listing must be ebay_listing_status 'active' with ebay_current_qty known, and ebay_sync_action 'update_qty', or a variation child with candidate state 'variation_update_qty'). Reality check by Auto 2026-12-05: Pulse's current stock sensor flags the wrong items (raw stock + stale ebay_status); real lower candidates on live were KK-0002 (2 SKUs), KK-0006, KK-0010 (sellable 0, eBay 1) and KK-0059 (sellable 3, eBay 4). KK-0012/KK-0035 are ended listings; KK-0059B/0017B/0016B have sellable stock. Return before/after for preview. For confirm: re-run all checks, then refuse unless ALL hold: target qty <= current eBay qty (lower-only); SKU is not do-not-list; eligibility rules from Phase 1 (virtual bundles, variation listings); fewer than 10 brain_act_log rows with status applied/undone today (America/New_York). Then call the existing qty sync path for that product and write a brain_act_log row with before/after and sync_run_id. Every refusal returns { ok:false, error, reason }. Add a config.toml entry (verify_jwt=false, like brain-ebay-pulse; auth is in code).

Exit when: code written; a local type check passes; every refusal path is covered; phase 3 Done.
Do not: deploy; call eBay; raise quantity; touch ads, prices or titles; do another phase yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Undo mode

```text
Do KK brain/safe-acts phase 4.

Read: README + PHASES phase 4; supabase/functions/brain-safe-act/index.ts (phase 3); the brain_act_log migration.

Do: Add mode:"undo" with input { mode:"undo", act_log_id }. Allow only if: the row is status applied; it is under 7 days old; current eBay qty still equals its after_qty (read it, do not assume); today's 10-write cap has room; the SKU is still not do-not-list. Restore before_qty through the same qty sync path, mark the original row undone, and insert a new row with undo_of. Refusals return reasons.

Exit when: code written; type check passes; refusals covered; phase 4 Done.
Do not: deploy; call eBay; do another phase yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 — Bell Confirm + Undo UI

```text
Do KK brain/safe-acts phase 5.

Read: README + PHASES phase 5; js/shared/adminNav.js (wireBell) + page_inserts/admin-nav.html; supabase/functions/brain-safe-act/index.ts for the request/response shapes.

Do: In the bell, stock_sync items get a Confirm button. Clicking calls brain-safe-act with mode:"preview" and shows before/after in the item; a second click on "Confirm change" calls mode:"confirm". Show any refusal reason in plain words. Add a small "Recent acts" section reading brain_act_log (last 5, admin RLS) with an Undo button calling mode:"undo". Keep Act and Dismiss working. Use the existing supabase client and Tailwind utilities; escape all text. Fail quietly if the table or function is missing.

Exit when: code written; node syntax check passes; nav HTML stays balanced; lineItemsOrders page unaffected; phase 5 Done.
Do not: commit or push; call eBay yourself; touch non-stock items; do another phase yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job (phase 6 is gated, so expect WAITING ON OWNER).
Then stop.
```

## Phase 6 — Apply + deploy + unlock (GATED: Auto, with Justin's go)

```text
Not dispatched to workers. Auto (Cursor) runs this with Justin's go: apply the brain_act_log migration to live, deploy brain-safe-act (--no-verify-jwt), confirm it returns 401 unauthenticated, flip SAFE-ACTS.md to Unlocked (qty-lower only, date, owner note), commit and push only the bell files. Record in README. Do not run a live act.
```

## Phase 7 — Live smoke on one real listing (GATED: Justin picks the listing)

```text
Not dispatched to workers. Auto and Justin run this: Justin picks one eligible OOS listing, previews and confirms from the bell, Auto verifies the eBay quantity through the API, then Undo is tested and verified. Record in EVIDENCE.md.
```

## Phase 9 — Fix stock + ads sensors (use sellable qty, not raw stock)

```text
Do KK brain/safe-acts phase 9.

Read: README (Phase 1 findings + live checks) + PHASES phase 9; supabase/functions/_shared/brainPulseSensors.ts (sensorStockSync, sensorAds); supabase/functions/_shared/brainPulseUtils.ts (buildNotificationRows); the view v_inventory_channel_sync_candidates columns: variant_id, product_id, internal_sku, on_hand_qty, reserved_qty, available_qty_nonneg, ebay_current_qty, ebay_listing_status, ebay_sync_action, issue_flags.

Problem (verified on live by Auto 2026-12-05): sensorStockSync sums raw product_variants.stock and trusts products.ebay_status, so it flags KK-0012/KK-0035 (listings ended, qty 0), KK-0059B/KK-0017B/KK-0016B (virtual 2-packs and variations with sellable stock) and misses the real cases KK-0002, KK-0006, KK-0010 (sellable 0, eBay qty 1) and KK-0059 (sellable 3, eBay 4). sensorAds has the same flaw ("promoted while stock 0").

Do: Rewrite sensorStockSync to read v_inventory_channel_sync_candidates joined to products (exclude ebay_do_not_list = true; fail closed on lookup error): for rows with ebay_listing_status 'active', ebay_current_qty not null and available_qty_nonneg < ebay_current_qty and ebay_sync_action in ('update_qty','variation_update_qty'), emit one item per product code with id `stock-oos-live-<code>` when every variant's available is 0, otherwise `stock-over-live-<code>`; severity action; detail shows sellable vs eBay qty per SKU; propose text says lower-only. Raise cases (available > ebay qty) become one info-level summary item, never actionable. Rewrite sensorAds the same way: only flag a promoted listing when its sellable qty is really 0 and the listing is active. Update buildNotificationRows only if needed so both id prefixes are stored.

Exit when: code written; local type check passes; a read-only SQL check of the same logic on live returns exactly the real candidates (KK-0002, KK-0006, KK-0010, KK-0059) and none of the five false positives; phase 9 Done.
Do not: deploy; call eBay; write to any table; touch notification code that is not required; do another phase yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 — Close

```text
Do KK brain/safe-acts phase 8. SOLO.

Read: README + PHASES + EVIDENCE.md.

Do: Confirm phases 1-7 Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md and docs/plans/roadmap.md only if phase 7 passed. Otherwise leave Active and list the open steps.

Exit when: indexes match reality; phase 8 Done.
Do not: mark Done with unverified live steps; do another phase yourself.
Stop.
```
