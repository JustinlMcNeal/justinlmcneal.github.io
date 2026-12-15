# KK Brain — Walmart pod (small)

**Goal:** After Amazon (plan 21) is Done and Justin has **≥ ~$1,000** set aside for GS1 GTINs + onboarding buffer, add Walmart Marketplace as a thin channel: seller approval, official Marketplace API credentials, a few SKUs listed, and **lower-only** qty sync parity with sellable stock. No monthly Walmart platform fee; referral fees on sales only.

**Done when:** Plan **21** is Done (or a written skip names it); capital gate is met or waived in writing; seller account is approved or the plan records a rejection with next steps; GS1 IDs or approved GTIN exemptions cover the smoke SKUs; Marketplace API token works against inventory read; one lower-only qty act + undo (or a written skip if Walmart refused the account); do-not-list / site-only backorder SKUs never listed; `EVIDENCE.md` has ids; indexes Done.

**Status:** Backlog (Parked 2026-12-14) — promote only when Amazon is Done **and** capital is ready

**Auto-chain:** off

**Gated phases:** 7, 8, 9

**Auto-run-gated:** off

Phase 7 may spend on GS1 / account setup. Phase 8 deploys. Phase 9 is a live Walmart qty write. Standing go does not cover spend or that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../21-amazon-pod/`](../21-amazon-pod/) · [`../23-tiktok-shop/`](../23-tiktok-shop/) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (owner 2026-12-14)

Walmart Marketplace has **no monthly seller fee** (referral ~6–15% by category) and a real seller API (items, inventory, orders, pricing) — unlike Amazon’s ~$39.99/mo Professional gate for SP-API. Getting in is **harder**: business EIN (not SSN), ecom history, GS1 GTINs (or exemption), and WFS or a B2C U.S. ship-from with returns. KK has an EIN and ~250 marketplace orders; warehouse is home; **no GTINs yet**. GS1 starter cost is on the order of **$250–$750** for a small prefix (or **$30**/GTIN), so **~$1,000** reserved covers barcodes + buffer. Channel order stays **eBay → Amazon → (TikTok and/or Walmart)**; this plan stays small and capital-gated so it does not compete with Brain 1.0 / Amazon for attention or cash.

## Sequencing (locked)

```text
Plan 20 (Brain 1.0)  →  Plan 21 Amazon (~$40/mo + $150 profit gate)
                              ↓
                    Then either / both (owner pick):
                      · Plan 23 TikTok Shop (after Amazon; no $1k GS1 gate)
                      · Plan 55 Walmart (this) — needs ~$1k capital + seller approval
```

**Hard depend:** plan **21** Done (or written skip that names 21).  
**Not a hard depend:** plan **23**. TikTok can run before, after, or beside Walmart; do **not** promote 55 while 21 is still open. Prefer finishing Amazon before spending GS1 dollars.

## Capital gate (~$1,000)

| Bucket | Rough | Notes |
|---|---|---|
| GS1 | $250–$750 typical starter | Official GS1 US only. 1 GTIN = $30; 10-pack prefix $250+$50/yr; 100-pack $750+$150/yr. No third-party “cheap UPC” packs. |
| Buffer | rest to ~$1,000 | Labels, WFS trial inbound, unexpected fees, returns postage |
| Walmart monthly | **$0** platform | Referral on sales; optional WFS / ads later |
| Amazon (separate) | ~$40/mo Pro | Already gated in plan 21 — do that first |

Phase 1 stops unless Justin confirms the cash is reserved **or** writes `Owner waives Walmart capital gate` in this README.

## Research snapshot (2026-12-14 — verify at promote)

| Fact | Source summary |
|---|---|
| No setup / monthly seller fee | marketplace.walmart.com FAQ |
| Referral ~6–15% (some categories tiered / higher) | Marketplace Learn referral schedule |
| API: items, inventory, orders, pricing, feeds | developer.walmart.com US Marketplace |
| API credentials after approved seller | Seller Center → API Key Management; OAuth token ~15 min |
| No public monthly API fee | Docs; terms may allow charges if a Pricing Exhibit applies |
| GTIN exemption possible | private-label / handmade; not guaranteed |
| Home ship | Allowed as seller-fulfilled if SLAs + returns work; WFS optional |

## Not this plan

- Starting before Amazon (21) is Done (unless written skip).
- Buying GS1 or applying to Walmart while capital gate fails.
- Full Brain parity (Pulse themes for every Walmart sensor, ads, price optimizer, list-everywhere).
- Scraping Walmart.com or unofficial APIs.
- Raising Walmart qty automatically without Confirm in v1 (lower-only, like early Amazon pod).
- Ending listings, WFS auto-inbound, or Walmart ads.
- A new edge function if the project is still at the function cap — prefer modes on existing pulse/safe-act **or** one named function only if phase 1 proves a free slot and Justin approves.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **21** Done (or written skip naming 21). Plans **05**, **09** Done. Capital gate met or waived in README. |
| Size | **Small.** Smoke = ≤10 SKUs. Expand catalog only after evidence. |
| Acts v1 | Lower-only inventory via official Inventory API, confirm + undo, sellable from `get_channel_sync_available_qty` / channel view. Never above sellable. |
| Do-not-list | Fail closed unless `ebay_do_not_list === false`. Site-only backorder never lists on Walmart. |
| GTIN | Prefer GS1 US. Try exemption only for true private-label / no-manufacturer-GTIN. Record choice in EVIDENCE. |
| Fulfillment v1 | Home / seller-fulfilled OK if SLAs hold; WFS is optional later, not required for plan Done. |
| Ban risk | Official Marketplace APIs + Seller Center only. |
| Function cap | Prefer zero new functions. Phase 1 records `[functions.*]` count. |
| Profit gate | No extra dollar profit gate beyond Amazon’s. Capital gate replaces it. |

## Open owner questions

| Question | Default if shrug |
|---|---|
| Promote before TikTok (23)? | Yes allowed. TikTok is not a hard depend. |
| Capital waiver? | No. Reserve ~$1,000 or write the waiver line. |
| GS1 pack size? | Start with **10** ($250) unless smoke needs more SKUs. |
| WFS in v1? | No. Seller-fulfilled home first. |

## Shared files

Likely touches (phase 1 confirms): `brain-safe-act` and/or a thin Walmart qty helper, optional pulse theme if bells are needed, `adminNav.js` only if a Confirm page is added. Do not edit Amazon auth or eBay manage-listing. Do not run Active beside another editor of those solo files.

## Parallel chats

```text
OK:   prep docs in parallel (P) after phase 1
NOT:  solo beside anything; spend/deploy/write beside anything
```

## How to execute

1. Leave **Backlog** until plan **21** Done and capital ready.
2. Promote: Status Active, Auto-chain on, Auto-run-gated off. Smojo: `"complete plan 55-walmart-pod"`.
3. Chat slug: `Do KK brain/walmart-pod phase N`.
4. Close: Done (date) on this README + brain index + top plans index + roadmap; Auto-chain off; no `-Chain` on close.

## Phase 1 findings

Empty until promote.

## Inspiration

None required. Steal from plan **21** patterns (lower-only qty, gates, evidence).
