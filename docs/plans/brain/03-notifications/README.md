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

## Decisions (2026-12-05)

| Question | Decision |
|---|---|
| Who sees them | **Justin only.** No admin roles in v1. |
| Where data lives | **New table** `brain_notifications`: one row per item per day, with a dedupe key, `dismissed_at`, `acted_at`. Pulse output is stored there by the daily job, not re-read from email. |
| What runs the 7:00 AM build | **pg_cron** calls `brain-ebay-pulse` with `x-cron-secret` (same pattern as `amazon-sync-listings-cron`). `CRON_SECRET` already exists on the project. |

## Open questions

None for v1. Next: write `PHASES.md` (see [`PHASES.md`](PHASES.md)).

## Constraints (from the brain plan)

- Propose-first: notifications never trigger writes to eBay.
- Do-not-list SKUs stay out (`products.ebay_do_not_list`).
- Revive capped at 5 items plus a "more" line (Pulse sensor cap).
- Parked Pulse email must not be re-enabled from this plan.
