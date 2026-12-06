# KK Brain — web-app notifications

**Status:** Active (planning / interview). No phases yet.

Why: eBay Pulse email delivery is parked (owner decision 2026-12-05). Notifications replace email as the way Brain items reach Justin.

## Interview answers (2026-12-05)

| Question | Answer |
|---|---|
| Surface | **Admin site bell/badge**: shown when Justin opens admin. No browser push or phone app in v1. |
| Sources | **eBay Pulse items only** for v1. Not returns digest or Amazon alerts yet. |
| Cadence | **Once a day** at a set time (Eastern), like the old email plan. |
| Daily time | **7:00 AM ET** (items are ready by then). |
| Empty day | **Nothing shown**: no badge, no all-clear line. |
| Build | **Scheduled job each morning**, stored, then shown in the bell. Not built on open. |
| Clear | An item leaves the bell **when dismissed or acted on**. No auto-clear. |

## Open questions (not answered yet)

1. Who sees them: Justin only, or future admins too?
2. Where does the data live: a new table for notification items, or reuse Pulse output stored per run?
3. Which job runs the 7:00 AM build: pg_cron or an external trigger?

## Constraints (from the brain plan)

- Propose-first: notifications never trigger writes to eBay.
- Do-not-list SKUs stay out (`products.ebay_do_not_list`).
- Revive capped at 5 items plus a "more" line (Pulse sensor cap).
- Parked Pulse email must not be re-enabled from this plan.
