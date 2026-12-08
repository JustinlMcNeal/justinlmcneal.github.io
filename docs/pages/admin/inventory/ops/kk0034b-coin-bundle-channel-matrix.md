# Ops: KK-0034B Challenge Coin Bundle — Channel Matrix

## Summary

Marketplace-only Bronze + Silver set for Funny Heads or Tails challenge coins. Website sells singles only.

Amazon was relisted under **`TOYS_AND_GAMES`** / `gag-and-practical-joke-toys` (novelty path) after the original `COLLECTIBLE_COINS` family hit gated issues 18971 / 100521.

## Locked catalog

| SKU | Role | Website | eBay | Amazon | Price | Stock model |
|-----|------|---------|------|--------|-------|-------------|
| KK-0034 | Bronze single | Yes | Separate listing (active) | Variation child (COLOR_NAME) via `-NOV` SKU | $9.99 | Own stock |
| KK-0025 | Silver single | Yes | Separate listing (active) | Variation child (COLOR_NAME) via `-NOV` SKU | $9.99 | Own stock |
| KK-0034B | Bronze + Silver set | **No** (`is_active=false`) | Separate listing **active** (`377389800386`, offer `222625153011`, qty = set capacity) | Standalone `KK-0034B-NOV` (not a variation child) | $17.99 | Virtual BOM |

## Inventory

- Virtual rules: KK-0034B → 1× Bronze + 1× Silver
- Available sets: `min(bronze_qty, silver_qty)` (currently **2** with bronze 3 / silver 2)
- Live deduction enabled for KK-0034B (global virtual bundle mode = live)
- Parent bundle on-hand stays **0** — never treat as Model A stock
- Returns: restock **components** via Phase 10G Bundle Preview → Returns / Restock

## Quantity note

- **Singles:** channel qty sync follows each variant’s real stock.
- **Bundle:** virtual BOM; parent stock is 0. Marketplace qty = `min(bronze, silver)` via `virtual_bundle_available`.
- **Auto sync (Phase 10AC):** sale hold/release, adjust, parcel receive, and component restock fan out to KK-0034B and push channel qty from `get_channel_sync_available_qty`.
- Candidate view includes this inactive marketplace-only SKU when eBay/Amazon-linked.

## Seller SKUs (Amazon — active novelty path)

Product type: **`TOYS_AND_GAMES`** · item type keyword: **`gag-and-practical-joke-toys`** · condition: **`new_new`**

| Role | Seller SKU | KK product | FBM qty target |
|------|------------|------------|----------------|
| Parent shell | `KK-0034-PARENT-NOV` | KK-0034 (parent draft) | — |
| Bronze child | `KK-0034-BRONZE-NOV` | KK-0034 / Bronze variant | 3 |
| Silver child | `KK-0025-SILVER-NOV` | KK-0025 / Silver variant | 2 |
| Bundle standalone | `KK-0034B-NOV` | KK-0034B | 2 |

## Abandoned Amazon SKUs (deleted)

Seller SKUs removed via `deleteListingsItem` (`amazon-delete-listing`, 2026-08-05). Local rows marked absent; mappings `legacy`. Do **not** recreate under `COLLECTIBLE_COINS`.

| Role | Old seller SKU | Old ASIN |
|------|----------------|----------|
| Parent | `KK-0034-PARENT` | `B0HCMP2FKF` |
| Bronze | `KK-0034-BRONZE` | `B0HCMMDZX7` |
| Silver | `KK-0025-SILVER` | `B0HCMKM7TP` |
| Bundle | `KK-0034B` | `B0HCMKP24G` |

## Scripts

- Audit: `node scripts/supabase/audit-kk0034-coin-bundle.mjs`
- Create SKU/BOM: `node scripts/supabase/setup-kk0034b-coin-bundle.mjs`
- Enable live: `node scripts/supabase/enable-kk0034b-bundle-live.mjs`
- Storefront hide check: `node scripts/supabase/verify-kk0034b-storefront-hidden.mjs`
- Novelty Amazon relist: `node scripts/supabase/relist-kk0034-novelty-amazon.mjs`
- Remap + qty: `node scripts/supabase/remap-sync-novelty-coins.mjs`
- Discover PT: `node scripts/supabase/discover-novelty-coin-product-type.mjs`
- Legacy collectible seed/submit (archived path): `seed-kk0034b-amazon-drafts-sql.mjs`, `submit-kk0034b-amazon-drafts.mjs`
- Push eBay bundle: `node scripts/supabase/push-kk0034b-ebay-listing.mjs`
- QA: `node scripts/supabase/qa-kk0034b-coin-bundle.mjs`
- Channel qty sync verify: `node scripts/verify-inventory-phase10aa-virtual-bundle-channel-sync.mjs`

## Follow-ups

- [x] Deploy cross-product parent support + submit Amazon family/bundle (`COLLECTIBLE_COINS`) — ACCEPTED (later gated; abandoned)
- [x] Relist under `TOYS_AND_GAMES` novelty path with `-NOV` SKUs — ACCEPTED
- [x] Remap `-NOV` listings; push FBM qty 3/2/2
- [x] Set marketplace qty to set capacity (not timed soft-launch)
- [x] Automate virtual-bundle channel qty sync (`min(components)`) — Phase 10AC
- [ ] Confirm buyable once Amazon assigns ASINs (verify queue / Seller Central)
- [ ] Optional: true `sell_on_website` channel flag (separate **M** todo)

## Copy

See [kk0034b-coin-bundle-listing-copy.md](./kk0034b-coin-bundle-listing-copy.md).
