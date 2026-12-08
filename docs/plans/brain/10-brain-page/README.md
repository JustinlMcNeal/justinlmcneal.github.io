# KK Brain — admin Brain page

**Goal:** Ship one admin desk at `pages/admin/brain.html` with eight tabs (Today, Decisions, Experiments, Scores, Revive, Acts, Gate, Usage) so Justin can read live Brain state and flip seatbelts without opening raw tables.

**Done when:** A signed-in admin opens `/pages/admin/brain.html` from desktop and mobile nav; each tab renders live rows or a clear `Waits on plan NN` empty state; Gate shows trailing-30-day Orders-page profit vs `$100` / `$150` / `$200` with the PROFIT-SOT 500-row warning when it applies; Usage reads `brain_settings` and saves only through `settings_update`; hash deep-links work; the page is on `main`.

**Status:** Done (2026-12-08)

**Auto-chain:** off

**Auto-run-gated:** off

**Gated phases:** 13

Phase 13 is the git push of the page (`WAITING ON OWNER`). Workers write files only. No migration, no Edge deploy, no marketplace write, no web push (Plan 11). `Auto-run-gated` stays **off** because this gate pushes `main`.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · dashboard notes [`../01-foundation/DASHBOARD-BRAINSTORM.md`](../01-foundation/DASHBOARD-BRAINSTORM.md) · decisions [`../05-decision-log/README.md`](../05-decision-log/README.md) · scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · experiments [`../07-learning-loop/README.md`](../07-learning-loop/README.md) · revive [`../08-revive-workflow/README.md`](../08-revive-workflow/README.md) · seatbelts [`../09-trust-and-seatbelts/README.md`](../09-trust-and-seatbelts/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

The bell in `js/shared/adminNav.js` is an inbox, not a desk. Decisions, scores, experiments, revive state, act history, gate progress, health, and the kill switch have no admin surface. `pages/admin/reviews.html` is the shell pattern (`#kkAdminNavMount`, Tailwind, viewport, manifest). Nav markup lives in `page_inserts/admin-nav.html`; `initAdminNav` fetches it and highlights the current link.

## What the 2026-12-07 audit fixed

| Gap in the first draft | Fix in this version |
|---|---|
| PROMPTS chained via `next.ps1 -Send` only (parallel tab waves race on `PHASES.md`). | Every phase uses `mark-phase.ps1 -Chain` (or `Blocked` without `-Chain`). |
| How-to-execute omitted Smojo one-command promote; Auto-chain stayed off forever so dispatch never advanced. | Promote sets `**Auto-chain:** on`; close sets it off. `Auto-run-gated` stays **off** (phase 13 pushes `main` → `WAITING ON OWNER`). |
| ENDGAME “Depends 05–09” vs promote gate 05+09 looked contradictory. | Documented: full desk is logically 05–09; **promote gate is 05+09**; tabs for 06/07/08 degrade at runtime. |
| Live `BELL_THEME_PAGES` still sends `revive` to eBay listings and has no `health`/`experiment`. | Phase 2 still retargets those three themes to Brain hashes (Plan 09 owns typing `health` in Pulse/`THEME_LEVERS`). |

## Not this plan

- Creating `brain_decisions`, scores, experiments, revive views, or `brain_settings` (Plans 05–09).
- Web push, in-app chat, or retiring email (Plan 11).
- Buyer-message drafts (Plan 12).
- A second profit formula. Gate imports `fetchOrderKpis` only.
- Editing bell Confirm / Undo behavior in `adminNav.js` (`BELL_THEME_PAGES` deep-links only).
- Marketplace writes. Acts may render Undo; this plan never clicks it against live data while building.
- Applying migrations or deploying Edge Functions.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | ENDGAME lists 05–09 as the full desk. **Promote gate:** Phase 1 promotes only when **05 and 09** Status start with `Done`. Tabs for 06 / 07 / 08 ship anyway and degrade to `Waits on plan NN` when their view/table is missing (PostgREST `42P01` / empty). Usage is not useful for live ops until 09 ships — that is why 09 is a hard promote gate. |
| Page + modules | `pages/admin/brain.html` loads **only** `js/admin/brain/index.js` + `/js/shared/pwa.js` (reviews pattern). `index.js` owns auth, tabs, hash, and imports tab modules. Shared: `empty.js`, `client.js` (`getSb` = thin alias over `getSupabaseClient`). Tab phases never edit `brain.html`, `index.js`, `admin-nav.html`, `empty.js`, or `client.js`. |
| Auth | `const check = await requireAdmin()` from `js/shared/guard.js`; if `!check.ok` → `location.replace('/pages/admin/login.html?next=' + encodeURIComponent(pathname+search+hash))` (Inventory/Customers pattern). |
| Nav | Add Brain in desktop bar and `#adminMobileMenu` without removing links. Place after Inventory (before eBay). |
| Bell deep-links | Phase 2 may edit **only** `BELL_THEME_PAGES` in `adminNav.js`: `health → /pages/admin/brain.html#usage`, `experiment → …#experiments`, `revive → …#revive`. No Confirm/Undo changes. Until Plan 09 types `health` in Pulse, health bells may be rare; map entry still lands correctly when they appear. |
| Hash tabs | `#today` `#decisions` `#experiments` `#scores` `#revive` `#acts` `#gate` `#usage`. Default `#today`. |
| Today | `brain_notifications` for America/New_York `created_for_date`. Open first (`dismissed_at` null). Dismiss sets `dismissed_at` only (admin UPDATE RLS; Plan 05 trigger moves the decision). **No** Confirm/preview on this desk — bell keeps marketplace acts. |
| Decisions | Prefer `v_brain_decisions_recent` (already `NOT is_test`). Fallback: `brain_decisions` + `.eq('is_test', false)`. Columns as available: `id, ts, actor, sku, platform, lever, status, rationale, usage_class, issue_key, repeat_days`. Client-side status filter. |
| Experiments | `v_brain_experiments_active` (Plan 07). Display columns phase 1 records (expect `sku, platform, lever, status, outcome, window_ends_at, harm` at minimum). No end-listing control. |
| Scores | `v_brain_sku_scores_heat` exact columns from `20261219_brain_sku_scores.sql`: `sku, product_name, ebay_status, overall_score/state/confidence/delta_7d/top_drag/excluded_reason`, same for `ebay_` / `site_` / `amazon_`, plus `is_virtual_bundle, coefficients_version, computed_at`. Order `overall_score ASC NULLS LAST` (PostgREST `nullsFirst: false`). `*_state = 'excluded'` labeled — never an act button. |
| Revive | `v_brain_revive_board` (Plan 08) — **not** a separate table. Columns per 08 lock. No end-listing button. |
| Acts | `brain_act_log` newest first; hide `previewed`. Undo button only when `status === 'applied' && act_type !== 'undo' && !undo_of` (same as bell Recent acts). Posts `{ mode: "undo", act_log_id }` via `client.js`. Building never invokes undo live. |
| Gate | Import `fetchOrderKpis` from `js/admin/lineItemsOrders/api.js` (that module already owns a second `createClient` — same dual-client pattern as Orders + adminNav; do **not** fork profit math). Trailing 30 inclusive ET calendar days as `YYYY-MM-DD` (`en-CA`) into `dateFrom`/`dateTo`. Bars: `$100` / `$150` / `$200` on `profit_cents`. Tools not subtracted. Unfiltered: warn when `orders_count > 500`. eBay slice: `platform: "ebay"`; warn if count `> 10000`. |
| Usage | Admin `SELECT` `brain_settings` (`id = 1`). Save via `settings_update` with **only changed keys** (shallow merge — never POST a full wiped `act_type_enabled`/`daily_caps` object). Show heavy-paused when `usage_week_pct` is null or `>= 70`; `usageStale` when `usage_entered_at` null or `> 7d`. Building never saves live. |
| Degrade vs empty | `client.js` exports `isMissingRelation(err)` (PostgREST/`42P01` / “does not exist”). Missing → `Waits on plan NN`. Zero rows → friendly empty (“No items today”), not the waits message. Runtime degrade even if phase 1 thought the view existed. |
| Lists | Every list uses explicit `.limit()` (≤ 500). Escape every DB string. Operator: Edge. Phone: 44px targets, 16px inputs, no horizontal trap. |
| Profit / stock / DNL | Orders-page profit is the only profit SOT. Admin stock is stock SOT. Do-not-list SKUs never get an act button here. |

## Downstream contract (Plans 11, 12, 17, 18, 38)

- Stable route `/pages/admin/brain.html` + hash tabs above.
- Nav link present on desktop + mobile.
- Usage tab is the owner UI for `settings_update` (Plan 11/39 may extend flags without wiping).
- Bell themes `health` / `experiment` / `revive` land on this page.

## Constraints & Security callouts

- Workers do not push, deploy, apply SQL, call eBay/Amazon/TikTok, spend, or send push/email.
- Tab phases (3–10) edit only their own `js/admin/brain/<tab>.js`.
- Do not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- This plan owns `page_inserts/admin-nav.html` Brain links and `BELL_THEME_PAGES` deep-links — do not run beside another nav / `adminNav.js` edit.
- `**Auto-run-gated:** off` — phase 13 pushes `main` and waits for Justin's hand dispatch (`WAITING ON OWNER`).

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Drop a desktop nav link to make room? | No — add Brain; keep every current link |
| Hide tabs whose plans are not Done? | No — show tab + `Waits on plan NN` |
| Retarget bell `revive` theme to Brain? | Yes — `#revive` (with `health` + `experiment`) |

## Shared files

Adds `pages/admin/brain.html`, `js/admin/brain/*`. Edits `page_inserts/admin-nav.html` (Brain links) and `js/shared/adminNav.js` (`BELL_THEME_PAGES` only). Does not edit Orders KPI math, `brain-safe-act`, or Pulse.

## Parallel chats

```text
OK:   Wave 3 (A): 3+4+5; Wave 4 (B): 6+7+8; Wave 5 (C): 9+10 — up to 3, disjoint tab files
NOT:  solo beside anything; two chats editing brain.html, index.js, admin-nav.html, or adminNav.js
```

## How to execute

1. Wait until plans **05** and **09** Status start with `Done`. Leave Auto-chain off until promoted.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 10-brain-page"`. Smojo verifies 05+09 are `Done` and no conflicting nav/`adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/brain-page phase N` (one phase per chat; Waves 3–5 update `PHASES.md` atomically via `mark-phase.ps1`).
4. Phases 1–12 write the page, tabs, mobile pass, and runbook. Phase 13 stops at `WAITING ON OWNER` for Justin's go to commit/push the allowlisted files.
5. After push, mark phase 13 Done with `-Chain` so phase 14 sets Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` here, plus `Done (YYYY-MM-DD)` in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#10-brain-page`](../INSPIRATION.md#10-brain-page). Sources: [`../inspiration/`](../inspiration/).


## Phase 1 findings

_Recorded 2026-12-07 (read-only: migrations + live `information_schema.columns` via `brain-exec-sql.mjs`, plus code reads). No code, SQL, or deploy changes._

**Promote gate:** Plan 05 Status = `Done (2026-12-07 …)`, Plan 09 Status = `Done (2026-12-07)` → gate met. This README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row all read **Active**; `**Auto-chain:** on`, `**Auto-run-gated:** off`.

**Live columns (public schema):**

- `brain_notifications`: id, dedupe_key, theme, severity, sku, title, detail, propose, payload, created_for_date, created_at, dismissed_at, acted_at, decision_id
- `brain_decisions`: id, ts, actor, sku, platform, lever, proposal, rationale, status, status_note, metrics_before, metrics_after, policy_flags, usage_class, notification_id, dedupe_key, issue_key, is_test, decided_at, decided_by, updated_at
- `v_brain_decisions_recent` (exists, 20261208): all `brain_decisions` columns + `repeat_days`
- `v_brain_decisions_open` (exists, 20261208): all `brain_decisions` columns + `days_open`
- `brain_act_log`: id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, sync_run_id, status, undo_of, error, created_at, created_by, decision_id
- `brain_settings` (20261222): id, acts_enabled, act_type_enabled, daily_caps, fail_streak_limit, streak_reset_at, usage_week_pct, usage_entered_at, updated_at, updated_by

**Optional-plan views — all three exist live** (tabs still keep the runtime `isMissingRelation` degrade):

- `v_brain_sku_scores_heat` (20261219_brain_sku_scores.sql): sku, product_id, product_name, ebay_status, overall_score, overall_state, overall_confidence, overall_delta_7d, overall_top_drag, overall_excluded_reason, ebay_score, ebay_state, ebay_confidence, ebay_delta_7d, ebay_top_drag, ebay_excluded_reason, site_score, site_state, site_confidence, site_delta_7d, site_top_drag, site_excluded_reason, amazon_score, amazon_state, amazon_confidence, amazon_delta_7d, amazon_top_drag, amazon_excluded_reason, is_virtual_bundle, coefficients_version, computed_at. (Note: `product_id` is present in addition to the README lock list.)
- `v_brain_experiments_active` (20261220): id, sku, platform, lever, hypothesis, change_text, change_fingerprint, before_patch, after_patch, status, outcome, status_note, closed_reason, baseline_snapshot_id, after_snapshot_id, decision_id, act_log_id, started_at, window_days, window_ends_at, closed_at, stretch_days, stretch_reason, settlement_grace_until, metrics_before, metrics_after, harm, harm_reason, contamination_reason, revert_eligible, reverted_on_channel_at, is_test, relaunch_week, package, revive_step, skips, next_action, policy_flags, created_at, updated_at, days_in, days_left, is_due
- `v_brain_revive_board` (20261221): sku, product_name, platform, ebay_status, ebay_do_not_list, revive_cycle_key, current_step, current_lever, current_status, current_outcome, next_action, tried_count, skipped_count, skips, package, relaunch_week, decision_id, started_at, window_ends_at, updated_at. Revive tab must hide any act control when `ebay_do_not_list` is true (none planned anyway).

**Degrade map (runtime, if relation missing):** Scores → `Waits on plan 06`; Experiments → `Waits on plan 07`; Revive → `Waits on plan 08`; Usage → `Waits on plan 09`; Today/Decisions → `Waits on plan 05`; Acts → `Waits on plan 04` (brain_act_log). Zero rows → friendly empty, not waits.

**`fetchOrderKpis` (js/admin/lineItemsOrders/api.js:794, not edited):**

- Unfiltered / `platform` empty or `all`: counts/revenue from `rpc_order_kpis(p_q, p_status, p_date_from, p_date_to)`, but `profit_cents` is **re-summed client-side from the newest 500 summary rows** (`.limit(500)`). → Gate must warn when `orders_count > 500` (profit undercounts).
- Platform path (`platform: 'ebay'`): reads summary rows `.limit(10000)` + exact head count. → warn when slice `orders_count > 10000`.
- `dateFrom`/`dateTo` are `YYYY-MM-DD` strings; `applyDateRange` turns them into `gte order_date ${dateFrom}T00:00:00Z` / `lte ${dateTo}T23:59:59Z` (**UTC day bounds**, not ET). Gate passes ET `en-CA` keys per lock and should label the window "Orders-page dates" — do not fork the math.
- Returns: orders_count, revenue_cents, profit_cents, unfulfilled_count, refunded_count, refunded_cents.

**`settings_update` payload (brain-safe-act → `validateAndMergeSettingsPatch` in `_shared/brainGovernorCore.ts`):** body `{ mode: "settings_update", ...patch }`. Patch keys: `acts_enabled` (bool), `act_type_enabled` (object of `^[a-z0-9_]{1,64}$` → bool, shallow-merged over current), `daily_caps` (object; key `_global` or flag key → int 0..10000, `null` deletes the key; shallow-merged), `fail_streak_limit`, `usage_week_pct`. Passthrough: `mode`, `note` (≤500 chars), `is_test`. Any other key → `invalid_settings_payload`; unreadable row → `settings_unavailable`. Runs even when `acts_enabled` is false. Send changed keys only.

**Current `BELL_THEME_PAGES` (js/shared/adminNav.js:101):** stock_sync → inventory.html; multi_buy, listing_health, ads, soft_profit, **revive**, velocity → ebay-listings.html; support → lineItemsOrders.html. No `health` / `experiment` entries yet — phase 2 retargets revive and adds health/experiment.


## Phase 11 click-through (2026-12-07)

- **brain.html check:** viewport `width=device-width, initial-scale=1.0`, `/manifest.json`, theme-color and icons match `reviews.html`. Tabs use `flex-wrap`, `<640px` sets buttons to 44px min-height and inputs/selects to 16px. No edit to brain.html or any tab file was needed.
- **How:** Headless Microsoft Edge on DESKTOP-OBNQ0IS against a local static server. A throwaway harness (since deleted) mounted each of the eight tab modules in turn, without the admin guard and with the anon client, at 1280px and at a 390px frame.
- **Tabs clicked:** Today, Decisions, Experiments, Scores, Revive, Acts, Gate, Usage. Every tab mounted and showed its plain error/empty card ("Could not load … permission denied …"). That is the graceful no-data path for a signed-out client. All three optional views exist live (Phase 1), so a `Waits on plan NN` degrade can't come up against live data. That branch stays in code via `isMissingRelation`.
- **Phone width (390px):** no horizontal overflow on any tab. The tab bar wraps to 3 rows (3/4/1) and every tab button is 44px tall. **Desktop (1280px):** a single row of 38px tabs, no overflow.
- **Signed-out:** `/pages/admin/brain.html#gate` redirects to Admin Login (with `next`).
- **Not done:** live signed-in data rows were not exercised (no admin session in headless Edge). Nothing was saved, no Undo was clicked, nothing was pushed. Justin can eyeball signed-in rows on his phone after phase 13.
