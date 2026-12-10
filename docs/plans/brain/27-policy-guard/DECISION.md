# Policy guard — decision memo

**Plan:** [27-policy-guard](README.md) · **Phase:** 2 · **Written:** 2026-12-10 (Smojo)

## Summary

One policy check runs before any Brain write or draft. Rules live in table `brain_policy_rules`, not in code. A hit is understood and corrected for that SKU. It never freezes all writes and never flips the global kill switch.

## Decisions

| Topic | Decision |
|---|---|
| Block vs warn | Each rule has severity `block` or `warn`. `block` refuses that SKU only. `warn` writes `policy_flags` on the decision and one bell, theme `policy_warning`, severity `action`. |
| No blanket freeze | A block or a warn never stops other SKUs or other acts. ARCHITECTURE `policy_warning`: understand + correct; no blanket write freeze. |
| Kill switch | `acts_enabled` is never assigned by the guard, by `policy_paste`, or by `policy_ingest`. Not flipped here. |
| Fail closed | A rules-table read error refuses the write. The guard reads `products.ebay_do_not_list` with its own query, even with zero rule rows. Error, missing row, null, or true refuses. Only exact `false` passes. It does not call `loadEbayDoNotListProductIds` or `isEbayDoNotListProductCode` (both fail open). |
| Protective exemption | `ebay_qty_lower` and `ebay_qty_undo` are lower-only oversell fixes. A lookup error or a block never refuses them; the guard may only add a warn. Every other act (create, relist, price, ads, bundle, listing, image, qty-raise) gets the full guard. |
| Patterns are data | No pattern list is hard-coded in TypeScript. The only built-in check is `ebay_do_not_list`. Justin can disable any rule row. |
| Paste first | Justin's phone paste (`policy_paste` on `brain-safe-act`, admin JWT, no cron secret) is the required input. It comes before any official call. |
| Official read | The only ingest branch is the phase 1 line: `TOKEN_HELPER: supabase/functions/_shared/ebayUtils.ts`. Mode `policy_ingest` calls only the two documented GETs (see [INGEST.md](INGEST.md)). No write endpoint, no cron, live only in gated phase 13 after owner go. |
| No new function | Guard is `_shared/brainPolicy.ts`. Paste is a mode on `brain-safe-act`. Ingest is a mode on `brain-ebay-pulse`. `ebay-compliance-check` is not created. Function count does not rise. |
| Export | `checkBrainPolicy({ sb, channel, productId, text? })` returns `{ allowed, blocks, warns, refusal }`. Plans 28, 29, and 30 call this one name. |
| Lever | Theme `policy_warning` maps to lever `policy` in `THEME_LEVERS` (`brainLogCore.ts`). `canonicalLever("policy")` is null. No experiment is opened and this plan does not call `windowFor` or edit `LEVER_ALIASES`. |
| Away mode | The guard, `policy_paste`, and `policy_warning` bells ignore `away_mode` (protective and light). |
| Usage | Light. Paste and ingest are single small calls; the guard is one table read plus one product read per write. |

## Out of scope

- Ending a listing, rewriting titles, or creating listings.
- Scraping VeRO lists or eBay pages. VeRO brand rows start empty.
- Changing `ebayDoNotList.ts` or `siteBackorderGuard.ts`.

## Verification

- [x] Matches README Decisions / locked and Execution locks (2026-12-10).
- [x] No TypeScript, SQL, or deploy in this phase.
