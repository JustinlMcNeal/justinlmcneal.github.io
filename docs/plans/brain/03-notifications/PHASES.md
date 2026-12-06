# KK Brain notifications — phases

**One phase per chat.** Parallel letters only where Depends are met and files differ. Max 3 chats in a wave.

| Parallel | Meaning |
|---|---|
| `P` | Prep / docs |
| `D` | Database |
| `F` | Function (edge) |
| `U` | Admin UI |
| `solo` | Shared indexes, locks, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Check existing schema + bell placement | Done (2026-12-05) | — | P | Confirm no `brain_notifications` table exists; find the admin header where a bell fits; record in this folder's `README.md` | Notes written in this folder | Create tables |
| 2 | Table + RLS migration | Done (2026-12-05) | 1 | D | Add `brain_notifications` (dedupe key, `theme`, `sku`, `payload` jsonb, `created_for_date`, `dismissed_at`, `acted_at`); RLS admin-only; migration file in repo, applied only after owner OK | Migration file exists; applied to live only after Justin approves | Apply to live without approval |
| 3 | Daily build function | Done (2026-12-05) | 2 | F | Extend `brain-ebay-pulse` (or add `brain-notify-build`) to write today's items with dedupe; skip do-not-list; cap revive at 5 + "more" line; empty day writes nothing | Dry-run returns rows that would be written; no duplicates on re-run | Send email; write to eBay |
| 4 | pg_cron schedule at 7:00 AM ET | Done (2026-12-05) | 3 | solo | Schedule with `x-cron-secret`; record the cron job SQL in repo; verify one run | Schedule SQL in repo and documented; Auto applies it live and logs one successful run in README | Schedule before the function is deployed |
| 5 | Admin bell UI | Done (2026-12-05) | 2 | U | Badge + list in admin header; dismiss and "act" buttons (act = open the item's page, no writes) | Bell shows today's items; dismiss persists | Auto-send to buyers; eBay writes |
| 6 | Close | Blocked (2026-12-05): waiting on first real 7 AM ET cron run (2026-12-06) + bell browser check; see `EVIDENCE.md` | 3,4,5 | solo | Status Done on plan + roadmap + brain index; evidence in `EVIDENCE.md` | All phases Done; `EVIDENCE.md` filled | Leave Active |

## Suggested waves

- Wave 1: phase 1 (solo, quick).
- Wave 2: phase 2 (solo: migration needs review).
- Wave 3: phase 3 (solo).
- Wave 4: phases 4 and 5 can run in separate chats after 3 (4 needs the function, 5 needs the table only).
