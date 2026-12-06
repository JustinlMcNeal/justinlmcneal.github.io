# eBay Pulse v1 — evidence

## 2026-12-05 — preview shape (dry)

Implemented:

- `brainPulseUtils.shouldSendPulse` — empty items → no send
- `brain-ebay-pulse` preview returns `{ actionable, item_count, package, text_preview }`
- Sensors emit propose-only items; do-not-list filtered on product queries

**Live send:** not claimed in this pass (needs deployed function + `RESEND_API_KEY`). Preview/dry path is the smoke for v1 close; first production send should be pasted here after deploy.

## Sample package shape

```json
{
  "actionable": true,
  "timezone": "America/New_York",
  "items": [
    {
      "theme": "stock_sync",
      "severity": "action",
      "sku": "KK-####",
      "title": "Admin stock 0 while eBay still active",
      "propose": "Propose qty sync / OOS end-or-hide…",
      "proposeOnly": true
    }
  ]
}
```
