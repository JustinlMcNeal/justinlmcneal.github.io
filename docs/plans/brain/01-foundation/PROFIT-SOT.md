# Orders-page profit — what it is (for Brain gates)

**Source UI:** Admin Line Items / Orders KPI (revenue + profit).  
**Code:** `js/admin/lineItemsOrders/api.js` → `v_order_summary_plus.profit_cents` (+ eBay/Amazon finance views).

## Per-order profit (intent)

| Channel | Rough formula |
|---|---|
| **eBay** (finance complete) | Finance **earnings** (FVF + per-order fees already netted) − **landed CPI** − **Shippo label** − refunds. If ad fee not yet captured → profit shown as **estimated / null** for that order |
| **Amazon** | `amazon_net_profit_cents` from Amazon finance view when present |
| **KK / fallback** | `total_paid` − refunds − landed CPI − label (with refund-reason variants) |

**Includes:** product landed CPI, outbound label, marketplace fees (when finance synced), refunds.  
**Does not include (as overhead):** Grok/$100 tools, Higgsfield, Amazon API sub, general ads not on the order, warehouse time, returns shipping beyond the refund path, etc.

So the Orders number is **order-level contribution**, not full P&amp;L. Fine as a **gate proxy** if you know tool costs are extra — or subtract fixed tools manually when checking the $100 gate.

## KPI quirks to know

- Unfiltered profit path currently **re-sums `profit_cents` from the latest 500 orders** in the list query (see `fetchOrderKpis`) — long history months can be **understated** if you have &gt;500 orders in range. Platform-filtered path uses up to 10k rows.
- eBay rows waiting on ad-fee sync may be missing from “true” profit until finance is complete.

**Owner confirm:** Is this contribution figure OK for fiscal gates, or do we need a “profit after tools” adjustment later?
