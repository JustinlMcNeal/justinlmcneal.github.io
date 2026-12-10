# Profit SOT phone gate feed

Plan [brain/25-profit-sot-audit](README.md) phase 11. Module: [`js/admin/brain/profitSotFeed.js`](../../../../js/admin/brain/profitSotFeed.js).

## What it shows

| Block | Source column (`v_brain_gate_tracker`) |
|---|---|
| All / eBay / KK site profit | `profit_cents` per `slice` (`all`, `ebay`, `site`) |
| Distance to $100 / $150 / $200 | `distance_to_100_cents`, `distance_to_150_cents`, `distance_to_200_cents` (and `gate_*_cleared`) |
| Pending count | `pending_count` (null-profit orders, not in the sum) |
| Tools reminder | `tools_reminder` text, shown on every render |

Blocks are stacked, body text is at least 16px, and there is no hover-only control, so it reads one-handed on a phone.

## Exports

| Export | Use |
|---|---|
| `fetchGateTracker()` | Reads the view once. Returns `{ ok, rows, missing, error }`. |
| `gateFeedHtml(rows)` / `sliceBlockHtml(row)` | Pure render helpers. |
| `renderProfitSotFeed(el)` | Fetch and render into an element. |

## Rules for consumers

- **Plan 10 `gate.js`** (Brain Gate tab) imports this module and does not recompute profit.
- **Plan 18** (Advisor / phone surfaces) imports this module and does not recompute profit.
- Nobody subtracts tool costs from this number. Tools (Grok/Super, Higgsfield, Amazon API about $40/mo) stay outside it.
- The only profit figure is `v_order_summary_plus.profit_cents`, summed by the view. No second formula.
- Until phase 12 applies the view, the module shows a "not live yet" line instead of a number.
