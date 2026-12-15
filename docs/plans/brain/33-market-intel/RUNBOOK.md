# KK Brain market intel — runbook

**Plan:** [`README.md`](README.md) · sources [`POLICY.md`](POLICY.md) · phases [`PHASES.md`](PHASES.md)

## What it is

A phone paste screen on the Brain page (**Market** tab, `pages/admin/brain.html#market`) that stores comps from approved sources and writes title-keyword and price-position gaps as **proposed decisions only**. Nothing here changes a price, title, ad or listing, and nothing fetches eBay pages or calls Apify.

| Piece | Where |
|---|---|
| Screen | `js/admin/brain/marketIntel.js` (owns the Market tab show/hide) |
| Server | `brain-ebay-pulse` modes `comps_ingest` and `comps_void` (admin JWT or service key; cron gets 403) |
| Core | `supabase/functions/_shared/marketIntelCore.ts` (parse, source allowlist, proposals) |
| Tables | `brain_market_imports`, `brain_market_comps` (admin read, service write) |
| Offline check | `node scripts/brain/33-market-intel-selftest.mjs` |

## Paste a comps export (phone)

1. Download the export yourself in Seller Hub or Terapeak (never scrape the pages).
2. Open the Brain page, tap **Market**.
3. Pick the source, paste the CSV/TSV text (header row first; needs a Title or SKU column).
4. Leave **This is a test** on for trial runs. Test batches are left out of the views.
5. Tap **Preview**. It runs `dry_run` and writes nothing. Check the rows and skipped lines.
6. Tap **Ingest**. The result shows the import id, row count and gap proposals.
7. Review proposals in the **Decisions** tab. Accept or ignore them by hand.

## Undo

Tap **Void this import** right after ingest, or POST `{ "mode": "comps_void", "import_id": "<uuid>" }` to `brain-ebay-pulse` as an admin. Void marks rows `voided_at`; it never deletes.

## Rules that never move

- Allowed sources only (see `POLICY.md`): own orders and analytics, official eBay APIs already authorized for our account, or a pasted export Justin downloaded.
- No proposal targets frozen coins KK-0067, KK-0069 or KK-0067-0069B, or any DO-NOT-LIST or backorder SKU.
- One proposal per SKU per Eastern day.

## Troubleshooting

| Message | Fix |
|---|---|
| Sign in as an admin first / Admins only | Sign in with the admin account and reload. |
| No usable rows found | Header must include a Title or SKU column; first line is the header. |
| Over 200,000 characters | Split the export into smaller pastes (max 500 rows each). |
| Market intel is unavailable | Phase 5 (apply + deploy) may not be live yet; check `EVIDENCE.md`. |
