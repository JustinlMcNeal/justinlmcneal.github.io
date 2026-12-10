# Brain 1.0 handoff

**Plan:** [`20-brain-1-0-close`](../plans/brain/20-brain-1-0-close/README.md) phase 8 · **Written:** 2026-12-09 (America/New_York) · audit [`brain-1-0-audit.md`](brain-1-0-audit.md) · runbook [`brain-1-0-runbook.md`](brain-1-0-runbook.md) · sweep [`brain-1-0-sweep.md`](brain-1-0-sweep.md) · contract [`ENDGAME.md`](../plans/brain/ENDGAME.md)

## Summary

What Brain 1.0 hands over: what it covers, what stays human, what plans 21–23 wait on, and where the drills and the runbook live. This file adds no cron, table, theme, function, or migration.

## What 1.0 covers

Brain 1.0 = **eBay + the KK site**, plans 05–20 (ENDGAME). One profit source of truth: Orders-page profit, settled `finance_status` `complete` or `estimated_no_ad_fee` only.

| Capability | Plans | Proof |
|---|---|---|
| Senses | 02, 03, 17; PROFIT-SOT | [audit](brain-1-0-audit.md) Senses row |
| Remembers | 05, 06 | [audit](brain-1-0-audit.md) Remembers row |
| Acts safely | 04, 09, 14, 15, 16 | [audit](brain-1-0-audit.md) Acts safely row |
| Learns | 07, 08 | [audit](brain-1-0-audit.md) Learns row (gap: no non-test outcome yet) |
| Operates | 12, 13, 18, 19 | [audit](brain-1-0-audit.md) Operates row (gaps: support drafts, non-test sourcing row) |
| Reaches Justin | 03, 10, 11 | [audit](brain-1-0-audit.md) Reaches Justin row |
| Governs itself | 09; USAGE; drills 9–11 | [audit](brain-1-0-audit.md) Governs itself row (drills pending) |

Open gaps stay listed in the audit. This handoff does not close them.

## What stays human

Brain proposes; Justin decides these. No auto-act, no standing go:

- [ ] Ending a listing (never auto-end).
- [ ] Spend of any kind, including supplier payment.
- [ ] Gate raises (written as sentences for Justin, never into settings).
- [ ] Do-not-list acts. Any SKU whose `products.ebay_do_not_list` is not exactly `false` is never created, relisted, or optimized onto eBay ([`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md)). Empty-on-error from `loadEbayDoNotListProductIds` is not clearance.
- [ ] Backorder / hack-order SKUs on marketplaces. They stay KK site only.
- [ ] Customer email or push, and live site promos or flags.

## What waits (plans 21–23)

Amazon, social, and TikTok are **not** in 1.0. Each waits on its gate (combined monthly Orders-page profit). Settled profit on 2026-12-09 was $11.18 for the last 30 days, below every gate.

| Plan | Channel | Waits on |
|---|---|---|
| [21 amazon-pod](../plans/brain/21-amazon-pod/) | Amazon | Plan 20 Done + **$150** gate; spend + marketplace (SP-API ~$40/mo, confirm in Seller Central first) |
| [22 social-creative-pod](../plans/brain/22-social-creative-pod/) | Social / creative | Plans 17 and 20 + **$200** gate; spend |
| [23 tiktok-shop](../plans/brain/23-tiktok-shop/) | TikTok Shop | Plan 21 stable + owner go |

Plan 24 (Brain 2.0) follows 21–23. This handoff does not start plan 21.

## Where things live

| What | Where |
|---|---|
| Capability proof | [`brain-1-0-audit.md`](brain-1-0-audit.md) |
| Daily / weekly / monthly checks | [`brain-1-0-runbook.md`](brain-1-0-runbook.md) |
| Crons, functions, secret names | [`brain-1-0-sweep.md`](brain-1-0-sweep.md) |
| Weekly Advisor task | [`brain-advisor.md`](brain-advisor.md) (Windows task "KK Advisor Weekly") |
| Kill-switch drill | Plan 20 phase 9 (gated); plan 09 `settings_update` + `scripts/supabase/brain-settings-check.sql` |
| Restore drill | Plan 20 phase 10 (gated); `scripts/brain/brain-backup-restore-drill.mjs` |
| Usage governor drill | Plan 20 phase 11 (gated); `usage_week_pct` via `settings_update` ([`USAGE.md`](../plans/brain/01-foundation/USAGE.md)) |
| 30-day window query | Plan 20 phase 12 (gated); `docs/ops/brain-1-0-window.sql` (SELECT only, written then) |

Drill outcomes are recorded in the plan 20 README when phases 9–11 run.

## Update log

### 2026-12-09

- [x] Phase 8: wrote the handoff. Links the audit and the runbook. No plan 21 work started.
