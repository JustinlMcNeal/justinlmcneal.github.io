# KK Crew bots and mobile — evidence

## Phase 13 — Phone evidence (2026-12-10 ~12:04 AM ET, run by Justin in Edge, signed in as admin)

| Check | Result |
|---|---|
| Crew tab at phone width | Loads with "What needs me" first. Justin: works. |
| Deep-link fix `5944efe` | `/pages/admin/brain.html?action=approve&notification_id=f5a85056-1304-4a12-aa08-5a12071c1ba7` opens the bell on that row. |
| Full preview -> Confirm path | **Untested.** No open row today has a confirm step (today's action rows are velocity and health). Verify when the first stock_sync, text listing_draft, price_draft, or bundle_draft row appears. |
| Away mode on (console `invokeSafeAct` `{mode:'settings_update', away_mode:true, is_test:true}`) | ok, "Done." Decision `114cf5f1-e92c-4be3-b57f-3a157965f08d` (admin, is_test true, 12:04:12 AM ET): away_mode false -> **true**. |
| Price preview while away (`{mode:'price_preview', sku:'KK-0001', is_test:true}`) | Refused: ok false, error `away_mode_price_refused`, away_mode true. Message: "Away mode is on, so price acts wait until you turn it off." No marketplace call. |
| Away mode off (`{mode:'settings_update', away_mode:false}`) | ok, "Done." Decision `9535ad4b-da2d-45ef-8810-219d4cb0c61f` (admin, is_test true, 12:04:16 AM ET): away_mode true -> **false**. |
| ebay_qty_lower | Not affected, per the code (away mode refuses price and ads acts only). |

Read-only re-check (~12:05 AM ET): `brain_settings.away_mode` = **false**, `acts_enabled` = true (updated_at 12:04:16 AM ET).

Other settings decision in the window: `934dc7d7-1e08-41c6-b939-2528b0ab0c40` (12:00 AM ET, fail_streak_limit) did not change away_mode.