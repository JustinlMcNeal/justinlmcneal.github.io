# Brain page — runbook

_Plan brain/10-brain-page, phase 12 (2026-12-07). Docs only: describes the code as built in phases 2–11. No queries changed._

## Open it

- URL: `/pages/admin/brain.html` (admin nav → **Brain**, right after Inventory in both desktop and mobile lists in `page_inserts/admin-nav.html`).
- Auth: `js/admin/brain/index.js` runs `requireAdmin`. If you're signed out it redirects to `/pages/admin/login.html?next=<path+search+hash>`, so you come back to the same tab after login.
- Scripts: `brain.html` loads only `js/admin/brain/index.js` + `pwa.js`. `index.js` lazy-imports each tab's module the first time you open that tab (`mount(panel)`).
- Phone: tabs wrap, buttons are ≥44px, and inputs are 16px below 640px (phase 11 click-through in README).

## Hash deep-links

`index.js` `TAB_IDS`: `#today` · `#decisions` · `#experiments` · `#scores` · `#revive` · `#acts` · `#gate` · `#usage`.
Any unknown hash (including Supabase auth hashes) falls back to `#today`. Clicking a tab rewrites the hash with `history.replaceState`, and `hashchange` switches tabs.

## Tabs — what each reads

| Tab | File | Source | Query shape | Writes? | Degrades to |
|---|---|---|---|---|---|
| Today | `today.js` | `brain_notifications` | ET `created_for_date` (`easternDateKey`), open first (`dismissed_at` nulls first), then `created_at` desc, `.limit(200)` | Dismiss sets `dismissed_at` only (no Confirm / preview) | `Waits on plan 03` (code; phase 1 map said 05) |
| Decisions | `decisions.js` | `v_brain_decisions_recent` (already `NOT is_test`), fallback to `brain_decisions` + `.eq('is_test', false)` | `ts` desc, `.limit(200)`, client-side status filter | No | `Waits on plan 05` |
| Experiments | `experiments.js` | `v_brain_experiments_active` (Plan 07) | `window_ends_at` asc nulls last, `.limit(200)` | No (no end-listing / revert control) | `Waits on plan 07` |
| Scores | `scores.js` | `v_brain_sku_scores_heat` (Plan 06) | `overall_score` asc nulls last, `.limit(500)`, exact `overall_/ebay_/site_/amazon_*` columns | No. `*_state = 'excluded'` is labeled, never gets an act button | `Waits on plan 06` |
| Revive | `revive.js` | `v_brain_revive_board` (Plan 08) | `updated_at` desc, `.limit(200)`. Uses `current_step/lever/status/outcome`, `next_action`, `tried_count`, `skipped_count`, `package` | No (no end-listing button; owner acts via the bell) | `Waits on plan 08` |
| Acts | `acts.js` | `brain_act_log` | `created_at` desc, `.limit(100)`, `previewed` hidden | Undo only when `status==='applied' && act_type!=='undo' && !undo_of` → `invokeSafeAct({ mode: "undo", act_log_id })` | `Waits on plan 04` |
| Gate | `gate.js` | `fetchOrderKpis` from `js/admin/lineItemsOrders/api.js` (same profit as Orders page; no fork) | Trailing 30 days inclusive, ET `YYYY-MM-DD` keys. Bars $100 / $150 / $200. eBay slice uses `platform: 'ebay'` | No | Plain error card (no plan wait) |
| Usage | `usage.js` | `brain_settings` id=1 | `.eq('id', 1).maybeSingle()`. Shows kill switch, act-type flags, daily caps, fail streak, usage %, heavy-paused, usage stale | Save posts **changed keys only** via `settings_update` | `Waits on plan 09` |

Shared helpers: `client.js` (`getSb` = `getSupabaseClient`, `escHtml`, `easternDateKey`, `isMissingRelation`, `invokeSafeAct`), and `empty.js` (`renderEmpty`, `renderWaits`).

**Degrade rule:** a missing relation (PostgREST `42P01`, detected by `isMissingRelation`) shows `Waits on plan NN`. Zero rows shows a friendly empty card, not a wait. All three optional views (06/07/08) were live at phase 1, so you'd only see a wait if a view gets dropped.

## Gate warnings (500 / 10k rows)

- Unfiltered `fetchOrderKpis` gets counts/revenue from `rpc_order_kpis`, but it **re-sums `profit_cents` from the newest 500 summary rows**. If `orders_count > 500`, Gate shows: profit undercounts (see PROFIT-SOT).
- The eBay slice (`platform: 'ebay'`) reads up to 10,000 rows, so Gate warns when that slice's `orders_count > 10000`.
- `applyDateRange` uses UTC day bounds on the ET date keys. Gate labels them as Orders-page dates. Tools and subscriptions are **not** subtracted.

## settings_update shape (Usage → brain-safe-act)

```json
{ "mode": "settings_update", "acts_enabled": true, "act_type_enabled": { "stock_sync": true }, "daily_caps": { "_global": 20, "stock_sync": null }, "fail_streak_limit": 3, "usage_week_pct": 42, "note": "optional ≤500 chars" }
```

- Send only the keys that changed. `act_type_enabled` and `daily_caps` are shallow-merged over the current row. A `daily_caps` value of `null` deletes that key. Caps are ints 0..10000. Act-type keys match `^[a-z0-9_]{1,64}$`.
- Passthrough keys: `mode`, `note`, `is_test`. Any other key → `invalid_settings_payload`. An unreadable row → `settings_unavailable`. It runs even when `acts_enabled` is false.
- Other refusals `invokeSafeAct` shows as plain text: `kill_switch_off`, `decision_log_failed`, `settings_write_failed`.
- Validation lives in `supabase/functions/_shared/brainGovernorCore.ts` (`validateAndMergeSettingsPatch`).

## Bell deep-links (`BELL_THEME_PAGES`, js/shared/adminNav.js)

| Theme | Opens |
|---|---|
| `health` | `/pages/admin/brain.html#usage` |
| `experiment` | `/pages/admin/brain.html#experiments` |
| `revive` | `/pages/admin/brain.html#revive` |

Other themes are unchanged: `stock_sync` → inventory; `multi_buy`, `listing_health`, `ads`, `soft_profit`, `velocity` → ebay-listings; `support` → lineItemsOrders.

## Safety notes

- The browser never calls eBay. Undo and settings saves go only through `brain-safe-act`.
- No tab ends listings or runs acts on its own. Revive / Scores show no act controls (respect `ebay_do_not_list`).
- Shipping is phase 13 (gated, Justin's go): push only `pages/admin/brain.html`, `js/admin/brain/*`, the Brain links in `page_inserts/admin-nav.html`, and the `BELL_THEME_PAGES` lines in `js/shared/adminNav.js`.
