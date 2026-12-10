# KK Crew runbook (crew bots and mobile)

## Summary

Phase 14 of [`README.md`](README.md). How Smojo runs KK Crew day to day: routing, the scoreboard, phone confirm, push actions, offline retry, and away mode. Rules live in [`STANDING-ORDERS.md`](STANDING-ORDERS.md) and [`ROUTING.md`](ROUTING.md). The phone pass is in [`EVIDENCE.md`](EVIDENCE.md).

## Current Status

- [x] [DOCS] Phase 14 of brain/38-crew-bots-and-mobile wrote this file (2026-12-10, Smojo).
- [ ] [VERIFY] Full preview -> Confirm on the phone is still untested (no open confirm row during phase 13). Check it on the first stock_sync, text listing_draft, price_draft, or bundle_draft row.

## Scope

- Day-to-day operating steps for Smojo and Justin.
- Where each piece lives and what it never does.

## Out of Scope

- New bots, edge functions, crons, bell themes, or live flag changes.
- Marketplace writes outside the existing preview-then-confirm path.

## 1. How Smojo routes

- [x] Smojo is the only bot. It runs all seven departments ([`TEMPLATE-DECISION.md`](TEMPLATE-DECISION.md)).
- [x] Each request goes to **one** department, **one** plan, and **one** mode or bell theme from the [request routing table](ROUTING.md#request-routing).
- [x] Channel packs (eBay, Amazon, KK site) are not departments. An eBay title and an Amazon title both go to Listings.
- [x] Before acting, check that department's may act and never lists in [`STANDING-ORDERS.md`](STANDING-ORDERS.md). The shared never list always wins: no end-listing, no do-not-list SKU on eBay, no backorder SKU on marketplaces, no spend, no gate raise, no auto-sent buyer mail, no customer email or push.
- [x] Settings, kill switch, gates, away mode, and dispatch are Smojo's, not a department's.
- [x] Weekly digest is an Advisor dispatch task. No cron.

## 2. How to read the scoreboard

- Open `/pages/admin/brain.html#crew` (Crew tab). "What needs me" is first, then the scoreboard.
- Data comes from view `v_brain_dept_scoreboard` (security invoker, admin read only, anon denied).
- One row per department, in ORG.md order. Departments come from `brain_decisions.lever` via the [lever map](ROUTING.md#lever---department-map-scoreboard). Smojo levers (settings, kill_switch, chat, other, unknown) have no row.
- `is_test` decisions are left out, so away-mode smoke tests do not show.

| Column | Meaning |
|---|---|
| `total` | All non-test decisions for the department |
| `proposed` | Waiting on Justin |
| `approved` | Confirmed, act not finished |
| `acted` | Act ran |
| `reverted` | Undone |
| `inconclusive` | Outcome unclear in the learning loop |
| `dismissed` | Justin dismissed the bell row (plan 05 triggers) |
| `failed` | Act errored or was refused |
| `expired` | Proposal aged out |
| `last_decision_at` | Latest decision time |

Read it like this: many `proposed` means a confirm backlog. Rising `failed` or `reverted` is a cue for the Advisor digest, never a reason to raise a gate.

## 3. Phone confirm

- [x] "What needs me" lists open action bell rows. **Open** goes to `/pages/admin/brain.html?action=approve&notification_id=<id>` for rows with a confirm step (stock_sync, text listing_draft, known price_draft lever, bundle_draft buy2/new_pack). Other rows say **View** and open their admin page.
- [x] The bell (`js/shared/adminNav.js`) reads `action` and `notification_id`, clears them from the URL, opens the panel, and runs that row's read-only preview. It never confirms by itself.
- [x] Justin taps **Confirm** after reading the preview. Confirm, Dismiss, Act, and Undo are 44px targets with no hover.
- [x] `undo` only highlights the recent act and its Undo button. Nothing is undone until Justin taps it.
- [x] stock_sync keeps its existing confirm path.

## 4. Push actions

- [x] `send-push-notification` defaults to Open and Dismiss actions. Admin pushes only. Never a customer push from this plan.
- [x] In `sw.js` `notificationclick`: Dismiss closes. Approve or Undo opens the Brain page with `action` and `notification_id`, which lands on section 3. Anything else opens `data.url`.
- [x] The service worker never calls `brain-safe-act`. A push button never acts.

## 5. Offline retry (`kk-brain-retry`)

- [x] If a confirm gets no reply from `brain-safe-act` (network drop), the bell saves the notification id in localStorage key `kk-brain-retry`.
- [x] It retries on the browser `online` event and on the next bell load, again through `brain-safe-act`.
- [x] Success only counts on a 200 from `brain-safe-act`. A refusal is a reply and is not retried. A bundle create (no undo) is never queued.
- To clear a stuck retry, remove `kk-brain-retry` from localStorage in that browser. Do not edit `brain_decisions`.

## 6. Away mode

**Flag:** `brain_settings.away_mode` (boolean, default false).

**Toggle:** existing `settings_update` through `brain-safe-act`, for example `{ mode: 'settings_update', away_mode: true }` from the admin console or chat. The decision is logged before the write. If the log fails, nothing is written (`decision_log_failed`). Never raw-UPDATE the row. `settings_update` is never away-gated, so away can always be turned off. Smoke tests pass `is_test: true`.

While `away_mode` is on:

- [x] Price and ads acts refuse in `brain-safe-act` (`away_mode_price_refused`, `away_mode_ads_refused`). Proven in [`EVIDENCE.md`](EVIDENCE.md).
- [x] Light confirms such as `ebay_qty_lower` / `ebay_qty_undo` still work from the phone, only when their own flag is already on.
- [x] End-listing stays human, away or not.
- [x] Fail closed: if `away_mode` cannot be read (`away_mode_unreadable`) or settings are unreadable (`settings_unavailable`), price and ads refuse.
- [x] **Heavy dispatch stays paused.** Before dispatching Advisor deep dives, the chat model, or image generation, Smojo reads `away_mode` (read-only, `node scripts/supabase/brain-exec-sql.mjs`). If it is not exactly `false`, Smojo skips the heavy job and keeps only light ops (stock/OOS, support drafts, short alerts, active plan steps).
- [x] Escalation while away is the existing action bell. No new theme.

| Department | While away |
|---|---|
| Pulse/Analytics | Light pulse and health run; heavy analysis waits |
| Listings | Proposals queue; confirms wait unless a light confirm with its flag on |
| Merch/Pricing | Price and ads refuse; proposals may queue |
| Inventory/Parcel | `ebay_qty_lower` still works if its flag is on |
| Marketing | Image gen pauses; text proposals may queue |
| Support | Drafts queue; nothing sends |
| Advisor | Heavy work pauses |

## Verification Steps

- [x] Routing, scoreboard, phone confirm, push actions, `kk-brain-retry`, and away mode each have a section.
- [x] Standing orders and evidence are linked here and from the README.
- [x] No live flag changed in this phase.

## Final Status

- [x] Phase 14 Exit met: RUNBOOK.md exists and is linked from the README.
