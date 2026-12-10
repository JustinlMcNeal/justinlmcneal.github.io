# KK Brain site pod — EVIDENCE

## Phase 10 — Live site smoke (GATED) — 2026-12-09

- **Owner go:** Justin "GO YOU PICK" (2026-12-09 18:57 ET) for one site fire sale + undo and one `site_only_backorder` flag set + clear.
- **Runner:** `node scripts/brain/17-site-pod-p10-smoke.mjs` (`--check-only` = read-only prechecks). Admin JWT via a magic-link session for the admin user; calls `brain-ebay-pulse` site modes with `is_test: true`. No secrets printed. No marketplace calls.
- **Run time:** ~19:04 ET 2026-12-09.

### Prechecks (read-only)

| SKU | site stock | ebay_do_not_list | eBay / Amazon listing | site_only_backorder | active product promo |
|---|---|---|---|---|---|
| KK-0099 Brass D Ring (4.99, cost 0.27) | 7 | false | not_listed / none | false | none |
| KK-1013 Bunny Chunky Beanie (6 variants) | 1 | false | not_listed / none | false | — |

### Fire sale — KK-0099 (20% off, 14 days)

| Step | Result |
|---|---|
| `site_fire_sale_preview` | 200; check clears (profit after ~3.30 USD vs 2.00 soft bar); gate ok (cap 10000, used 0) |
| `site_fire_sale_confirm` | 200; **promotion id `42a4f67c-b8fd-49d7-8ff9-f1aec727370f`** code `FIRE-KK0099-20261210-OB9N`; decision `cca49490-51cd-42bc-b4eb-c5af90ba7ab7` (is_test) |
| Read-back after confirm | is_active **true**, type percentage, value 20.00, scope_type product, scope_data [KK-0099 id] |
| `site_fire_sale_undo` | 200; is_active false; decision `cca49490…` -> reverted |
| Read-back after undo | is_active **false** (only promo on KK-0099; none active) |

### Backorder flag — KK-1013

| Step | Result |
|---|---|
| `site_backorder_flag` on | 200; decision `d71ee8d0-d44d-49ad-b488-92f704bfbf67` (is_test, acted) |
| Read-back | `site_only_backorder` **true** |
| `site_backorder_flag` off | 200; decision `242d75af-2df5-453b-b52e-6b89dddc7dc2` (is_test, acted) |
| Read-back | `site_only_backorder` **false** |

### Marketplace qty (before vs after)

Both SKUs: every variant `ebay_listing_status` not_listed, eBay listing id / current qty / available qty null, Amazon listing id / qty / status null — identical before and after. No marketplace write, no listing ended, no SMS/email/push. No second SKU touched. No `brain_decisions` deleted.
