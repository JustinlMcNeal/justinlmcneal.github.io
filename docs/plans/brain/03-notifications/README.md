# KK Brain — web-app notifications

**Status:** Active (planning / interview). No phases yet.

Why: eBay Pulse email delivery is parked (owner decision 2026-12-05). Notifications replace email as the way Brain items reach Justin.

## Interview answers (2026-12-05)

| Question | Answer |
|---|---|
| Surface | **Admin site bell/badge**: shown when Justin opens admin. No browser push or phone app in v1. |
| Sources | **eBay Pulse items only** for v1. Not returns digest or Amazon alerts yet. |
| Cadence | **Once a day** at a set time (Eastern), like the old email plan. |

## Open questions (not answered yet)

1. Daily send time (Eastern)?
2. Should an empty day show nothing, or a "nothing to do" line?
3. Keep items until acted on, or auto-clear after N days?
4. Who sees them: Justin only, or future admins too?
5. Where does the data live: a new table for notification items, or reuse Pulse output stored per run?
6. Does Pulse run on a schedule (pg_cron), or does the admin bell trigger a fresh preview?

## Constraints (from the brain plan)

- Propose-first: notifications never trigger writes to eBay.
- Do-not-list SKUs stay out (`products.ebay_do_not_list`).
- Revive capped at 5 items plus a "more" line (Pulse sensor cap).
- Parked Pulse email must not be re-enabled from this plan.
