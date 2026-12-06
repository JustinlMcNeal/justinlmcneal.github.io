# KK Brain — admin Brain page

**Goal:** Give Justin one admin page, `pages/admin/brain.html`, with a tab for today, decisions, experiments, SKU scores, revive, acts, gate progress, and usage/settings.

**Done when:** A signed-in admin can open `/pages/admin/brain.html` from the nav on desktop and on a phone-width screen; each tab renders live rows or a clear "waits on plan NN" empty state; the Gate tab shows trailing-30-day Orders-page profit against $100 / $150 / $200; Usage can read the kill switch and the manual usage number; the page is on main.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 13

Phase 13 is the git push of the page. Workers write files only. No migration, no marketplace write, no web push (that is plan 11).

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · profit [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · dashboard notes [`../01-foundation/DASHBOARD-BRAINSTORM.md`](../01-foundation/DASHBOARD-BRAINSTORM.md) · settings plan [`../09-trust-and-seatbelts/README.md`](../09-trust-and-seatbelts/README.md)

## Why

The bell in `js/shared/adminNav.js` is an inbox, not a desk. Decisions, scores, experiments, revive state, act history, gate progress, and the kill switch have no admin surface. `pages/admin/reviews.html` is the pattern: `#kkAdminNavMount`, Tailwind, viewport, manifest. The nav markup lives in `page_inserts/admin-nav.html` (desktop list and `#adminMobileMenu`). `initAdminNav` in `adminNav.js` fetches that HTML and already highlights the current link.

## Not this plan

- Creating `brain_decisions`, scores, experiments, revive state, or `brain_settings` (plans 05-09).
- Web push, in-app chat, or retiring email (plan 11).
- Buyer-message drafts (plan 12).
- A second profit formula. The Gate tab calls the Orders page helper.
- Editing the bell's Confirm / Undo behavior inside `adminNav.js`.
- Marketplace writes. The Acts tab may offer Undo, and this plan never clicks it.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | ENDGAME says 05-09. Phase 1 refuses to promote unless 05 and 09 are Done. Tabs for 06, 07, and 08 still ship if those tables are missing: they show "Waits on plan NN" and do not throw. |
| Page | `pages/admin/brain.html`. One JS file per tab under `js/admin/brain/` so tab phases do not share a file. |
| Nav | Add a Brain link in both the desktop bar and the mobile menu. Remove nothing. Do not edit `adminNav.js` (it loads the HTML). |
| Today | `brain_notifications` for the America/New_York date. Dismiss stays the admin update policy already on that table. |
| Decisions | Read `brain_decisions` with the columns plan 05 actually created. Phase 1 writes those names down. |
| Experiments / scores / revive | Read the tables if phase 1 finds them. Otherwise degrade. No end-listing control. |
| Acts | Read `brain_act_log`. Undo calls the existing `brain-safe-act` `mode:"undo"`. Building the button is not permission to send a live undo. |
| Gate | `fetchOrderKpis` in `js/admin/lineItemsOrders/api.js`, view `v_order_summary_plus`, trailing 30 days. Unfiltered profit re-sums the latest 500 rows; the tab must show that warning when the cap hits. Tools (Grok, Higgsfield, Amazon API) are not inside this number. Bars: $100, $150, $200 combined monthly profit. |
| Usage / settings | Read `brain_settings`. Writes go through the plan 09 `settings_update` mode, which logs a decision. Show heavy-paused when `usage_week_pct` is null or >= 70. |
| Operator | Edge. Layout works at phone width (PWA): viewport, 44px targets, no horizontal trap. |
| Profit / stock / do-not-list | Orders-page profit stays the only profit SOT. Admin stock stays the stock SOT. Do-not-list SKUs are never given an act button on this page. |

## Constraints

- Workers do not push, deploy, apply SQL, or call eBay, Amazon, or TikTok.
- Tab phases must not edit `brain.html` or `admin-nav.html` (phase 2 owns both; phase 11 may fix responsive CSS in `brain.html` only).
- Do not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- This plan is the one that touches `page_inserts/admin-nav.html`. Do not run it beside another nav edit.
- Escape every string that came from the database.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| The desktop nav is already full. Drop a link to make room? | No. Add Brain in both menus and keep every current link |
| Hide tabs whose plans are not Done? | No. Show the tab with an empty state that names the plan |

## Shared files

This plan edits `page_inserts/admin-nav.html` and adds `pages/admin/brain.html` plus `js/admin/brain/*.js`. It does not edit `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   Phases 3-10, same letter U, after phase 2, up to 3 at a time (different JS files)
NOT:  solo beside anything; two chats editing brain.html or admin-nav.html
```

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/brain-page phase N` — one phase per chat.
3. Phases 3-10 can run three at a time after phase 2.
4. Phase 13 waits for Justin's go (push).
5. Close sets Status Done (date) here, in both plan indexes, and on the roadmap row.
