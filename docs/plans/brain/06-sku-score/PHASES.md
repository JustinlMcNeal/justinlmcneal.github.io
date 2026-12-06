# KK Brain SKU score — phases

**One-and-done.** Auto-chain stays off until promote. Gated phases 8, 9, 10, 11 are Auto with owner go. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to 3 chats. Edits to `brain-ebay-pulse` are `solo`.

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database and cron files |
| `F` | Edge function code |
| `U` | Admin UI (none here; heat list is plan 10) |
| `X` | Docs |
| `solo` | Shared files, live read, gates, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Re-check plan 05 is Done. Re-read SKU-SCORE.md, the sales view, v_ebay_order_profit, sensorListingHealth, and config.toml. Append Phase 1 findings. Mark indexes Active only if 05 Status starts with Done. Leave Auto-chain off | Findings name the real columns and the profit-proration gap; phase 1 Done only when 05 is Done | Invent a CTR table; add a function; call eBay Analytics |
| 2 | Score tables migration file | Not started | 1 | D | Write one migration for brain_sku_scores and brain_sku_score_history. Unique (sku, platform). Score nullable. why jsonb required. RLS copied from 20261117_brain_act_log.sql | File exists; platforms overall / ebay / site / amazon fit the columns; anon revoked | Apply it; edit brain-ebay-pulse |
| 3 | Score module | Not started | 2 | F | Add supabase/functions/_shared/brainScore.ts with the README starting weights, renormalize rule, single-line profit rule, do-not-list exclusion, and COEFFICIENTS_VERSION. Pure function: rows in, scores out. No HTTP | deno check passes; version string is in the file | Deploy; hard-code a live score; scrape |
| 4 | Coefficient tuning (read-only) | Not started | 3 | solo | Run SELECT-only queries for units, single-line profit, stock, and do-not-list. Record a before/after table in the README and bump COEFFICIENTS_VERSION if numbers change. If the DB cannot be read, leave this row Not started | README table quotes real query output, including null eBay scores for the do-not-list codes | INSERT or UPDATE; invent numbers; call eBay |
| 5 | Wire mode score | Not started | 4 | solo | Add mode score on brain-ebay-pulse. Cron secret or admin JWT. dry_run writes nothing. A real run upserts scores, appends history, and writes one light decision via brainLog.ts | deno check passes; store / preview / send still behave as before | Deploy; send email; one decision per SKU |
| 6 | Rank pulse items | Not started | 5 | F | In brain-ebay-pulse, sort actionable SKU items by overall score ascending before bell rows are built. Null scores stay in today's order after scored items | deno check passes; items with no score are not dropped | Edit brainPulseSensors.ts; deploy |
| 7 | Cron SQL file | Not started | 6 | D | Add scripts/supabase/brain-sku-score-cron.sql for job brain-sku-score-nightly at 02:00 America/New_York (UTC 6 and 7, ET-hour guard). Body mode score. Secret placeholder only. Comment the job as light | File exists; job name is unique; no real secret | Apply the cron; deploy |
| 8 | Apply migration (GATED) | Not started | 7 | solo | Auto applies the score migration on owner go | Tables live; authenticated non-admin select returns no rows | Deploy; run the score; marketplace calls |
| 9 | Deploy pulse (GATED) | Not started | 8 | solo | Auto deploys brain-ebay-pulse only. No new config.toml function | Unauthenticated POST returns 401; function count unchanged | Schedule cron yet; call eBay |
| 10 | Schedule cron (GATED) | Not started | 9 | solo | Auto schedules brain-sku-score-nightly from the SQL file. Confirm the row in cron.job | Job exists, active, schedule matches the file | Invoke a second marketplace API; print the secret |
| 11 | Live score evidence (GATED) | Not started | 10 | solo | Auto runs one mode score (or confirms the first cron run). Record row counts and one do-not-list why-JSON in the README | History rows exist; do-not-list eBay score is null; dry_run writes zero; one decision row for the run | Per-SKU decision flood; eBay writes |
| 12 | Runbook | Not started | 11 | X | Write docs/ops/brain-sku-score.md: weights version, light class, 70 percent throttle note, and where Pulse reads the score | File exists and is linked from this README | Change coefficients without a recorded run |
| 13 | Indexes + plan close (solo) | Not started | 12 | solo | Confirm rows 1-12 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row | All four Status values are Done (date) | Close if the cron or the live run is missing |

## Suggested three-chat sets

None. The pulse file and the live gates are solo. Run one phase at a time.

**Solo:** 1, 4, 5, 8, 9, 10, 11, 13

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
