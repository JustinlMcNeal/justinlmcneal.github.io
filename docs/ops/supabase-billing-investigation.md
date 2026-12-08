# Why this project is on paid Supabase (investigation)

**Project:** `yxdzvzscufkvewecvagq` (Karry Kraze Website)  
**Org:** karrykrazellc's Org (`hqyuihimdwmlubijujxu`)  
**Also in org:** `KKNumbers` (`worvqswzdixjgwtjqtub`)  
**Investigated:** 2026-09-10 (read-only; no plan change)  
**Cleanup applied:** 2026-09-10 (leftover product files + cron/HTTP log purge)

## Summary

You almost certainly upgraded because of **backend ops limits**, not website visitor count. Auth MAUs are tiny (**2 users total**, **1 signed in last 30 days**).

Size meters that were over Free are now under those ceilings after cleanup. **Do not downgrade yet** — inventory admin still documented as saturating Free/micro connection pools, and egress/compute are unverified.

## Current Status

- [x] [DONE] Measured original usage (DB 538 MB, storage 1.23 GB)
- [x] [DONE] Converted live product/review images to WebP (prior session)
- [x] [DONE] Deleted 410 unreferenced leftover PNG/JPEG (+ quality-test) from `products` (~338 MB)
- [x] [DONE] Purged `cron.job_run_details` older than 14 days (390,750 rows) and `VACUUM FULL`
- [x] [DONE] `VACUUM FULL net._http_response` (reclaimed empty pages; no rows older than 14 days)
- [x] [DONE] Scheduled daily retention cron `purge-old-cron-http-logs-daily` (`15 3 * * *`)
- [x] [VERIFY] Live gallery sample URLs return 200 `image/webp`
- [ ] Free-tier downgrade — still deferred (compute / pool / egress / second project)

## Live usage snapshot (after 2026-09-10 cleanup)

| Meter | Original (morning) | After cleanup | Free-tier ballpark | Over Free? |
|-------|--------------------|---------------|--------------------|------------|
| Database size | **538 MB** | **68 MB** | ~500 MB | **No** |
| Storage (all buckets) | **1.23 GB** | **322 MB** (0.31 GB) | ~1 GB | **No** |
| Auth users / 30d sign-ins | 2 / 1 | 2 / 1 | 50k MAU | No |
| Edge functions in repo | 99 | 99 | Free has invocation caps | Risk under cron load |
| Active pg_cron jobs | 15 | 16 (added log retention) | — | Drives invocations |
| Approx cron→edge calls / month | ~**60k** lower bound | ~**60k** | Free often ~500k, but burns credits with compute | Secondary |

### Storage breakdown

| Bucket | Public | Objects now | Size now | Original size |
|--------|--------|-------------|----------|---------------|
| `products` | yes | 787 | **186.0 MB** | 1.10 GB |
| `social-media` | yes | 156 | 97.5 MB | 97.5 MB |
| `banners` | yes | 16 | 16.8 MB | 16.8 MB |
| `looks` | yes | 21 | 12.6 MB | 12.6 MB |
| `labels` | no | 78 | 8.6 MB | 8.6 MB |

`products` mime mix now: **649 WebP / 74.0 MB**, **47 PNG / 88.9 MB**, **91 JPEG / 23.2 MB**. Remaining PNG/JPEG are still referenced (gallery, Amazon drafts, social, etc.) so they were kept.

### Database

Total DB **68 MB** (was 538 MB). Public app tables are still small (largest `shippo_webhook_events` ~2.7 MB).

Log tables after purge:

| Relation | Before | After |
|----------|--------|-------|
| `cron.job_run_details` | 395 MB / ~419k rows | **16 MB** / ~28.7k rows (last 14 days) |
| `net._http_response` | 93 MB / 488 rows | **688 kB** / 488 rows (all were already <14 days; size was empty-page bloat) |

## Cleanup that landed

### 1. Unused leftover product files

- Script: [`scripts/supabase/purge-unused-product-images.mjs`](../../scripts/supabase/purge-unused-product-images.mjs)
- Dry-run then `--apply`
- Scanned gallery / product / variant / review / blacklist / social / Amazon JSON, plus a catch-all of other public text/jsonb columns
- Deleted **410** unreferenced PNG/JPEG (+ `_webp-quality-test`) totaling **338.13 MB**
- Kept **138** still-referenced PNG/JPEG (**112.04 MB**)
- `products` bucket **524.17 MB → 186.04 MB**

### 2. Cron / HTTP logs (14-day retain)

- Script: [`scripts/supabase/purge-cron-http-logs.mjs`](../../scripts/supabase/purge-cron-http-logs.mjs)
- Deleted **390,750** `cron.job_run_details` rows older than 14 days
- `VACUUM FULL` on both log tables so billed size actually dropped
- Database **539 MB → 68 MB**
- Daily job `purge-old-cron-http-logs-daily` at `15 3 * * *` deletes rows older than 14 days (no `VACUUM FULL` on the schedule)

## Ranked reasons you “had to” pay

1. **Database size over Free (~500 MB)** — was **538 MB**, now **68 MB**.
2. **Storage over Free (~1 GB)** — was **1.23 GB**, now **322 MB**.
3. **Compute / connection pool reliability** — still the live reason to stay on Pro. Documented in [`docs/pages/admin/inventory/implementation/057_supabase_pool_exhaustion_runbook.md`](../pages/admin/inventory/implementation/057_supabase_pool_exhaustion_runbook.md): inventory admin SQL saturated Free/micro pools and took the project Unhealthy. Independent of storefront visitors.
4. **Egress from public Storage URLs** — site + eBay/Amazon listing galleries pull `*.supabase.co/storage/...` directly. Egress GB not readable from SQL; check Dashboard → Usage.
5. **Dense crons + ~99 edge functions** — e.g. social posts every minute, SMS every 5m, sale-sync every 10m ≈ tens of thousands of invocations/month before organic traffic.

## What is *not* the driver

- Website Auth MAUs
- Realtime (barely used)
- Image transformation API (Pro feature unused in config)

## Before considering a Free downgrade (do not do yet)

Size ceilings are now under Free ballparks. You would still need all of:

1. Confirm egress stays under Free monthly cap with marketplace image traffic
2. Confirm inventory admin no longer exhausts Free pool (or accept Unhealthy risk)
3. Account for **both** projects in the org (`Karry Kraze Website` + `KKNumbers`) — org billing is shared
4. Optional further storage: convert remaining referenced PNG/JPEG, and/or WebP `social-media` / `banners` / `looks`

## Verification Steps

- [x] `products` bucket dropped after leftover delete (524 → 186 MB)
- [x] Database dropped after log purge + `VACUUM FULL` (539 → 68 MB)
- [x] `purge-old-cron-http-logs-daily` present and active
- [x] Sample live gallery URLs (KK-0001, KK_0064, KK_0066) return HTTP 200 `image/webp`
- [x] Re-ran [`scripts/supabase/inspect-supabase-usage.mjs`](../../scripts/supabase/inspect-supabase-usage.mjs)

## Re-check command

```bash
node scripts/supabase/inspect-supabase-usage.mjs
```

Dashboard (egress / compute credits / exact plan):  
https://supabase.com/dashboard/project/yxdzvzscufkvewecvagq/settings/billing  
https://supabase.com/dashboard/org/hqyuihimdwmlubijujxu/usage

## Update Log

### 2026-09-10

- [x] Documented original billing investigation (read-only)
- [x] Applied leftover product-file purge and 14-day cron/HTTP log purge
- [x] Recorded post-cleanup sizes and verification
