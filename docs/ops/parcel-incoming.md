# Incoming parcels

Plan: [`docs/plans/brain/73-crew-parcel-draft-and-incoming`](../plans/brain/73-crew-parcel-draft-and-incoming/README.md)

The **Incoming** tab is in Parcel Imports, after Plan Next Parcel: `/pages/admin/parcelImports.html#parcelIncoming`.

## What a card shows

Name, ordered date, status, tracking and shipper, ETA, lines (item, qty, ¥, provisional $/unit, expected margin), import link, and a receive-checklist link to `parcel-receive.html`.

## Mark ordered

Select plan rows, name the parcel (default "Parcel YYYY-MM-DD"), and create or pick an open incoming parcel. Those rows become `ordered`, with `incoming_parcel_id` and `ordered_at`.

The 3 rows ordered 2026-12-22 were attached on 2026-12-27 to **Parcel 2026-12-10**, the plan's default name. No tracking number was recorded.

## Statuses

`ordered` → `at_warehouse` → `shipped` → `delivered` → `received`, or `cancelled`. Justin sets them. `received` is set automatically when the linked import has `inventory_received_at`.

## Tracking and ETA

Tracking lives on the incoming parcel. When an import is linked, tracking is mirrored to plan 31 `brain_parcel_tracking` through `parcel_tracking_save`.

Before shipping, ETA is `ordered_at` plus median order-to-warehouse-ship days (history once 3 parcels exist; otherwise `warehouse_days_default` 7) plus plan 31 door days. After `shipped`, ETA uses plan 31 door time. The date is labeled as an estimate.

## Provisional cost

Provisional landed cost is (¥ unit × qty + seller freight) / FX, plus the charged-weight share of estimated shipping. It is saved as `provisional_landed_usd`. After CPI approval, the card can show estimate vs actual in `actual_landed_usd`. This does not write `products.unit_cost`.

## Link to an import

When a Baestao export is uploaded, the page can offer to link it to an open incoming parcel by matching product mappings. Justin confirms the link.

## Turn the crew draft off

`update brain_parcel_draft_config set auto_draft_enabled = false where id = 1;`