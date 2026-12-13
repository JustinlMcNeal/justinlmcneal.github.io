# KK Brain — restock raise acts · phone script

**Plan:** [`brain/30-restock-raise-acts`](README.md) · phase 10

**Page:** `/pages/admin/qty-raise.html` (title "Raise eBay qty")

**Buttons:** **Confirm raise** and **Undo**

One hand, one listing. Phase 13 (one-listing raise smoke) follows this script exactly.

## Before you start

- `act_type_enabled.ebay_qty_raise` must be `true` for Confirm and Undo to work. With it off, Confirm refuses `act_type_disabled`. That refusal is the first smoke check.
- `ebay_relist` stays `false`. An ended listing only shows a relist proposal, never Confirm.
- Lowering is **not** here. Theme `stock_sync` is still the plan 04 lower Confirm on the bell. This page never lowers, and the old lower Confirm never raises (`raise_not_allowed`).

## Steps

| # | Do | You see |
|---|---|---|
| 1 | Open the admin bell. Tap the `qty_raise` item ("Raise eBay qty"). | The bell opens `/pages/admin/qty-raise.html` (`BELL_THEME_PAGES.qty_raise`). |
| 2 | Find the raise card for that listing. | SKU, status, **Before (eBay)** qty, **After (sellable)** qty. |
| 3 | Read before and after. After must be higher than before and never above admin sellable. | If the card shows a refusal or a relist proposal, stop. Do not Confirm. |
| 4 | Tap **Confirm raise**. | "Raised X → Y. Undo puts it back." The **Undo** button appears. Write down the act id and both qtys. |
| 5 | Check live eBay qty equals the after qty. | Live qty = after. |
| 6 | Tap **Undo**. | Status `undone`; live qty is back to the before qty. Write down the undo act id. |
| 7 | **Only after Undo succeeds**, turn `ebay_qty_raise` off: `brain-safe-act` `settings_update` with `act_type_enabled.ebay_qty_raise = false`. | Flag off. A new Confirm refuses `act_type_disabled`. |

**Order matters:** undo **before** flag off. Undo counts in the `ebay_qty_raise` family, so turning the flag off first would block the undo.

## If something refuses

| Code | Meaning | Do |
|---|---|---|
| `already_matched` | eBay already at or above sellable (for example a plan 48 sale sync). | Nothing to raise. Stop. |
| `do_not_list` / `do_not_list_unknown` / `do_not_list_lookup_failed` | Not cleared for eBay. | Stop. Never raise these. |
| `site_backorder_refused` | Site-only backorder SKU. | Stop. KK site only. |
| `ended_relist_proposal` | Listing is ended. | Proposal only. No relist from this plan. |
| `live_qty_changed` | eBay qty moved since the raise. | Undo by hand on eBay. |
| `undo_window_expired` | Raise is 7+ days old. | Fix by hand. |

Full list: [README refusal codes](README.md#refusal-codes-phase-6-locks-the-same-set-in-code).

## Evidence (phase 13)

Record in `EVIDENCE.md`: listing SKU, before qty, after qty, raise act id, undo act id, live qty after each step, flag-off time. No tokens. Do not print `EBAY_ENABLE_LIVE_QUANTITY_PATCH`.
