# Marketing context for Brain (draft)

**Purpose:** Channels and levers the Brain (and future pods) should know about — not only eBay ads. Phase 8 verifies live promo + analytics if needed.

## Channel map (working)

| Channel | Margin / role | Status | Notes for Brain |
|---|---|---|---|
| **KK website** | Highest margin | Live | Destination of CTA / review reward |
| **eBay** | Primary volume today | Live | First pod; Pulse |
| **Amazon** | Paused (API cost) | Paused | ~$150 combined **profit** gate |
| **Social** | Attention → site | Creative dry | Restart after ~$200 + tool |
| **Physical inserts** | Every fulfilled order | Live | Thank-you art + tracked CTA QR |

## What actually prints (code-backed 2026-12-05)

Fulfillment workspace (**Line Items / Orders**) can **Print All** as one 4×6 job: **CTA + packing + shipping**.

| Piece | What it is | Code / asset |
|---|---|---|
| **Packing insert** | Static thank-you art (“YOUR PACKAGE HAS ARRIVED!”, Karry Kraze) — brand, not a coupon | `imgs/packing-label.png` · `js/admin/lineItemsOrders/packingLabelPrint.js` |
| **CTA label (eBay/Amazon)** | “Like your order?” → scan → **15% off first website order** | `channel_cta` → `coupon.html?promo=direct15` + UTM `ebay_direct_cta` / `amazon_direct_cta` |
| **CTA label (KK site orders)** | Thanks + scan → leave review → **unlock 15% off next order** | `review_cta` → `leave-review.html?oid=…` |
| **Tracking** | Print/link/scan tables + edge functions | `cta_label_prints` / `cta_label_links` / `cta_label_scans` · `track-cta-label-print` · `create-cta-label-link` |

**Discount handling (from `labelPrint.js`):** codes are **not** printed on the sticker; QR opens coupon or review flow. Channel offer slug: **`direct15`**.

**Why Brain cares:** marketplace → site conversion (better profit); measurable via CTA scan analytics; creative/offer can rotate later without changing eBay pod logic.

### Phase 8 checklist

- [x] UI entry: Line Items order workspace — Print CTA / Print All (CTA + packing + shipping)
- [x] Packing asset: `/imgs/packing-label.png`
- [x] CTA copy + URLs: 15% via `direct15` (marketplace) or review unlock (KK) — wired in `labelPrint.js` → `coupon.html?promo=direct15`
- [x] Consumer gain: **15% off** site order (first direct / next after review)
- [x] Promo **`direct15` live status:** **unknown — ask owner** (code + CTA paths present; no live DB/promotions row verified in this docs pass)
- [x] Design rotation: **manual for now** (see DASHBOARD-BRAINSTORM / FUTURE)

## Social creative (legacy)

- Generated image pool dried up; pause until Higgsfield-class (or better) + fiscal gate
- Admin social + crons are legacy context

## Coupon / QR

- Channel CTA shares the **coupon landing** system (`docs/coupons/qrImplementation.md`)
- Related: `docs/audit/implementation/ctaLabel/` if present

## Future (see FUTURE.md)

- Parcel generator + trial SKU sourcing
- CTA A/B (different % or offer)
