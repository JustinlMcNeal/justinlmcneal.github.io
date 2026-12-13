# Later-channel packs: Amazon and TikTok Shop

## Summary

Plan 28 builds listing drafts for the KK site (always) and eBay (now). Amazon and TikTok Shop are **list-everywhere later**: this file is the pack for when those channels open. It is a document only. Plan 28 makes no Amazon or TikTok API call, adds no function, and does not scrape.

## Current Status

- [x] [DOCS] Pack written (plan 28 phase 4, 2026-12-13).
- [ ] [DEFERRED] Amazon pack enabled — waits on plan 21 (Amazon pod) Done.
- [ ] [DEFERRED] TikTok Shop pack enabled — waits on plan 23 (TikTok Shop) Done.

## Scope

- What a later channel draft would need, using the same intake as eBay ([`INTAKE.md`](INTAKE.md) when written).
- Which flags stay false and when they may change.
- Which channels are never in scope.

## Out of Scope

- Any Amazon or TikTok API client, SDK, or HTTP call in this plan.
- Editing any Amazon function or any shared Amazon auth helper.
- Scraping Amazon, TikTok, or eBay pages.
- New edge functions, crons, or migrations for these channels.

## Channel status

| Channel | Status in plan 28 | Coverage flag | Opens when |
|---|---|---|---|
| KK site | Always on (a sellable product counts as listed) | `site_listed` | Now |
| eBay | Draft, confirm, publish (gated phases 13, 14) | `ebay_status`, `ebay_blocked` | Now |
| Amazon | **Disabled** — pack only | `amazon_listed` = **false** | Plan 21 Done (Amazon pod: re-enable per `docs/ops/amazon-sp-api-pause.md`, ~$150 trailing 30-day profit gate) |
| TikTok Shop | **Disabled** — pack only | `tiktok_listed` = **false** | Plan 23 Done (after plan 21 Done or a written owner skip; official API only) |
| Etsy | **Never** — account is banned | none | Never |
| In-person / markets | **Never** a channel | none | Never |

`amazon_listed` and `tiktok_listed` are hard-coded false in `v_brain_listing_coverage` (phase 5). Only plans 21 and 23 may change that, in their own phases.

## Amazon pack (later)

- [ ] [DEFERRED] Same intake as eBay: SKU (`products.code`) required, landed cost required, image order per INTAKE.md, bundle qty only from `virtual_bundle` rules.
- [ ] [DEFERRED] Price check is `evaluatePriceFloor` only; Amazon fees come from plan 21, not copied here.
- [ ] [DEFERRED] Do-not-list SKUs: case-by-case per CHANNELS.md and DO-NOT-LIST.md; adult coins untested, so refuse by default.
- [ ] [DEFERRED] Backorder / hack-order SKUs: **never** on Amazon (`siteBackorderGuard` refuses).
- [ ] [DEFERRED] IP / trademark risk: no.
- [ ] [DEFERRED] Any write goes through plan 21's decision-log and act-log path with owner go.

## TikTok Shop pack (later)

- [ ] [DEFERRED] Same intake and price rules as Amazon.
- [ ] [DEFERRED] Official seller requirements and official API only (plan 23); no scraping, no unofficial tools.
- [ ] [DEFERRED] Do-not-list, IP-risk, and backorder SKUs are refused.
- [ ] [DEFERRED] Any write goes through plan 23's gated smoke with owner go.

## Never channels

- **Etsy:** account banned. Non-goal. No pack, no flag.
- **In-person / markets:** never a channel. No pack, no flag.

## Verification Steps

- [x] This file names no API client or client call.
- [x] `amazon_listed` and `tiktok_listed` are stated as false until plans 21 and 23.
- [x] Etsy banned and in-person never are stated.

## Links

[`README.md`](README.md) · [`PHASES.md`](PHASES.md) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · [`../21-amazon-pod/README.md`](../21-amazon-pod/README.md) · [`../23-tiktok-shop/README.md`](../23-tiktok-shop/README.md)
