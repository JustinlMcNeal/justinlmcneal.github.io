# SKU revive checklist (before propose-end)

**Rule:** Never auto-end. **Propose end** only after this checklist has recorded results (README lock).

## When to start

Listing looks “dead” on **30d** sell-through (use **90d** secondary for seasonal/slow SKUs before calling it dead). Also start if CTR/conv crash or soft-profit flags stack.

## Ordered experiments (one lever at a time)

Prefer this order unless data screams otherwise. Do **not** stack title+price+photo in the same window unless an explicit **full relaunch**.

| # | Lever | Window (working) | Pass signal (examples) |
|---|---|---|---|
| 1 | **Price** (within dynamic floors + soft bar + compete context) | ~14–21d | Sell-through up without negative contribution |
| 2 | **Bundle / multi-buy** (2-pack path; see ebay/01-bundles) | ~14–21d | Multi-buy rate or profit/unit clears |
| 3 | **Images** (vendor baseline → AI improve; heavy usage) | ~7–10d | CTR lift |
| 4 | **Title / specifics / desc** | ~10–14d | CTR / search impressions |
| 5 | **Ads** (any rate incl. 0%; never negative-profit sales) | ~14–21d | ROAS / contribution after ads |
| 6 | **Shipping / offer** (Best Offer rules later; free-ship tradeoffs) | ~14–21d | Conversion without killing margin |
| 7 | **Season / gift tilt** (if in window) | season | Velocity vs off-season baseline |
| 8 | **Supplier / quality** (if bad reviews) | after ping Justin | Prefer stop restock → better supplier before forever-kill |

Skip levers that don’t apply (e.g. already 0% ads with healthy CTR). Log skips.

## Result log shape (for humans / future bots)

```text
sku: KK-####
platform: ebay
started: YYYY-MM-DD
lever: price|bundle|images|title|ads|ship_offer|season|supplier
change: <what we did>
window_days: N
metrics_before: { sell_through, ctr, conv, profit_unit, ad_spend }
metrics_after:  { … }
outcome: improved | flat | worse | inconclusive
next: continue | next_lever | propose_end | keep_watching
```

**Inconclusive:** keep change + tag; only auto-revert on clear negative (profit/CTR crash). Don’t thrash.

## Propose-end package

When checklist exhausted (or quality unfixable):

- SKU + platform + revive log summary
- Stock left / restock recommendation (usually **stop restocking**)
- Site-only fire-sale option if economics work (KK site alone)
- Explicit: **human or trusted Pulse act** ends the listing — not silent auto-end

## Do not

- Relist anything with `ebay_do_not_list=true`
- End marketplace listings for site-only backorder/hack-order SKUs (they shouldn’t be there)
- Skip logging “we tried nothing”
