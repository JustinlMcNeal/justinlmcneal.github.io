# KK Brain listing photo coverage — shot sheet (Phase 2)

**Status:** Drafted 2026-12-20 — **awaiting owner confirmation** of product types and required shots (once confirmed, record confirmation in `README.md` and mark Phase 2 Done).

---

## 1. Shot-type vocabulary (13 canonical keys)

Every row in `brain_photo_labels.shot_type` and `brain_photo_shot_overrides.shot_type` must be one of these 13 keys:

| Order | Key | Label | Definition |
|---:|---|---|---|
| 1 | `main` | Main hero | Full product centered on pure white background (`#FFFFFF`), ~85% frame fill, no text, logos, borders, or props. Never moves. |
| 2 | `angle_3_4` | Three-quarter angle | Natural 3/4 view showing product depth, form, and silhouette on a clean white or light neutral background. |
| 3 | `side_angle` | Side / opposite angle | Opposite angle or side profile showing thickness, side silhouette, strap/ear/pom profile, or gusset depth. |
| 4 | `back` | Back / reverse | Rear view showing back stitching, reverse side of a coin/charm, clasp back, or rear pocket/closure. |
| 5 | `top_down` | Top-down flat lay | Straight-down overhead full-item view on pure white (`#FFFFFF`) with no cropping and no graphic styling. |
| 6 | `detail_primary` | Primary detail close-up | Tight close-up of the main defining feature, material, texture, knit, embroidery, or focal charm. |
| 7 | `detail_hardware` | Hardware / secondary detail | Close-up of clasp, keyring, chain link, zipper, buckle, pin backing, or secondary stitching/lining. |
| 8 | `scale` | Scale / size reference | Product shown beside a category-appropriate size reference (hand, ruler, phone, mannequin head, or torso) to communicate true size. |
| 9 | `included_items` | All included items | Every piece included in the order arranged clearly together (multi-packs, bundles, detachable straps/charms). |
| 10 | `lifestyle` | Lifestyle / in-use | Product worn, carried, clipped to a bag, or displayed naturally in KARRY KRAZE storefront atmosphere. |
| 11 | `packaging` | Packaging / accessories | Included gift pouch, protective capsule, box, or care card when applicable. |
| 12 | `infographic` | Feature infographic | Secondary callout graphic highlighting key features, materials, and uses in KARRY KRAZE brand style. |
| 13 | `condition` | Condition / imperfection | Clear real close-up of wear, marks, or open-box state for non-New listings only. |

---

## 2. Base list (every active eBay listing)

Required on every listing (unless overridden `not_applicable` on that listing):

- `main`, `angle_3_4`, `back`, `detail_primary`, `included_items`

For any listing whose eBay condition is **not `NEW`**, `condition` is automatically added to Required.

---

## 3. Product types, eBay category IDs, and required / optional shots

Mapped in pure code (`photoCoverageCore.ts`) from `products.ebay_category_id`. All 12 live eBay categories (48 active listings as of 2026-12-20) are covered, plus a `general` fallback:

| Product type | eBay category IDs (live count) | Required shots | Optional shots |
|---|---|---|---|
| `charms_keychains` | `45237` (21), `3628` (1) — **22** | `main`, `angle_3_4`, `back`, `detail_primary`, `detail_hardware`, `scale`, `included_items` (7) | `side_angle`, `top_down`, `lifestyle`, `infographic`, `packaging` |
| `hats_headwear` | `45230` (10) — **10** | `main`, `angle_3_4`, `side_angle`, `back`, `detail_primary`, `included_items`, `lifestyle` (7) | `top_down`, `detail_hardware`, `scale`, `infographic`, `packaging` |
| `bags_belts` | `169291` (3), `3003` (2) — **5** | `main`, `angle_3_4`, `side_angle`, `back`, `detail_primary`, `detail_hardware`, `scale`, `included_items` (8) | `top_down`, `lifestyle`, `infographic`, `packaging` |
| `jewelry_pins` | `155101` (2), `261987` (1), `262003` (1), `50677` (1) — **5** | `main`, `angle_3_4`, `back`, `detail_primary`, `detail_hardware`, `scale`, `included_items` (7) | `side_angle`, `top_down`, `lifestyle`, `infographic`, `packaging` |
| `coins_collectibles` | `175662` (4, currently frozen) — **4** | `main`, `angle_3_4`, `back`, `detail_primary`, `scale`, `included_items` (6) | `side_angle`, `top_down`, `detail_hardware`, `lifestyle`, `packaging`, `infographic` |
| `plush_novelty` | `230` (1), `234` (1) — **2** | `main`, `angle_3_4`, `back`, `detail_primary`, `scale`, `included_items` (6) | `side_angle`, `top_down`, `detail_hardware`, `lifestyle`, `infographic`, `packaging` |
| `general` (fallback) | Any unmapped category ID | `main`, `angle_3_4`, `back`, `detail_primary`, `included_items` (5) | `side_angle`, `top_down`, `detail_hardware`, `scale`, `lifestyle`, `packaging`, `infographic` |

**Coverage score:** `required_present / required_applicable` (where `required_applicable` excludes any shot marked `not_applicable = true` for that listing). Free slots = `24 - live_count` (shown for information only).

---

## 4. Used / non-New real-only rule

When a listing's eBay condition is not `NEW` (for example `USED_EXCELLENT`, `OPEN_BOX`, `PRE_OWNED`, etc.):

- **Must be `origin = 'real'`:** `main`, `condition`.
- Uploading `origin = 'generated'` for `main` or `condition` on a non-New listing is refused with a clear message.
- On `NEW` listings (currently 48/48 active listings), owner-uploaded `real` or `generated` photos are allowed for every shot type.

---

## 5. Placement order & reference photos per shot

### Shot-list placement order

New photos insert at their canonical position from the table in Section 1:

`main` (1, never moves) → `angle_3_4` (2) → `side_angle` (3) → `back` (4) → `top_down` (5) → `detail_primary` (6) → `detail_hardware` (7) → `scale` (8) → `included_items` (9) → `lifestyle` (10) → `packaging` (11) → `infographic` (12) → `condition` (13).

If a listing already has labeled photos, a new photo is inserted immediately after the last existing photo whose canonical order is `<= new_shot_order` (and never at index 0 unless replacing/adding `main` when no `main` exists).

### Reference photos per shot (by label)

The prompt builder picks existing live photos matching the preferred labels below (falling back to `main`, or the first live photo if `main` is unlabeled):

| Target shot | Preferred reference labels | Scale / lifestyle default context by product type |
|---|---|---|
| `main` | `main`, `top_down`, `angle_3_4` | — |
| `angle_3_4` | `main`, `side_angle` | — |
| `side_angle` | `main`, `angle_3_4` | — |
| `back` | `main`, `angle_3_4` | — |
| `top_down` | `main`, `included_items` | — |
| `detail_primary` | `main`, `angle_3_4` | — |
| `detail_hardware` | `main`, `detail_primary` | — |
| `scale` | `main`, `top_down` | `charms_keychains` / `jewelry_pins` / `coins_collectibles` / `plush_novelty`: held in a hand or next to a smartphone; `hats_headwear`: on a mannequin head or beside a standard ruler; `bags_belts`: worn on a shoulder/torso or beside a smartphone. |
| `included_items` | `main`, `top_down` | — |
| `lifestyle` | `main`, `angle_3_4` | `charms_keychains`: clipped to a tote bag or keyring; `hats_headwear`: worn naturally in bright daylight; `bags_belts`: carried or styled with a clean neutral outfit; `jewelry_pins`: worn or pinned cleanly on a jacket/collar; `coins_collectibles`: displayed on a clean desk; `plush_novelty`: held or displayed on a clean desk/shelf. |
| `packaging` | `main`, `included_items` | — |
| `infographic` | `main`, `detail_primary` | — |
| `condition` | `main`, `detail_primary` | Real camera photo only on non-New listings (no AI generation). |

---

## 6. Prompt templates (folding in the six `.cursor/rules/img-prompt-*.mdc` rules)

All templates are pure deterministic strings filled from product facts (`title`, `product_type_label`, `facts_line` from item specifics, `included_line`, optional `dimensions_line` which is omitted cleanly when dimensions are absent, and `context_line`). No LLM call is used.

- **Shared preservation clause (every shot):**
  `Preserve the product's real shape, colors, materials, proportions, and visible details exactly as shown in the reference image. Do not alter the product design, color, layout, or included parts. Do not add the Karry Kraze logo unless it appears in the reference image. Use a square 1:1 composition.`

- **Shared KARRY KRAZE brand style clause (for `detail_primary`, `detail_hardware`, `scale`, `infographic` when text accents are used):**
  `KARRY KRAZE brand direction: cute, trendy, and fashion-forward; bold black-and-white foundation with brand pink (#F58F86) and peach (#F6DCC6) as subtle accents only; heavy uppercase sans-serif typography with wide letter-spacing, high contrast (black on white or white on black), and clean 4px black borders on callout chips where appropriate; mobile-readable and uncluttered.`

### Per-shot templates

1. **`main`** *(folds in `img-prompt-white-background.mdc`)*:
   > Create a clean marketplace main product image for "{title}" ({product_type_label}) using the provided reference photo. Show only the product on a pure white background (#FFFFFF), centered, fully visible with no cropping, filling about 85% of the frame at a natural slight angle. Use bright, soft, even lighting with minimal natural shadow. Product facts: {facts_line}. {shared_preservation} Do not add text, logos, badges, props, hands, packaging, decorative backgrounds, borders, pink/peach accents, or extra objects.

2. **`angle_3_4`**:
   > Create a clean secondary marketplace product photo showing a natural three-quarter angle of "{title}" ({product_type_label}) using the provided reference photo. Show depth, form, and silhouette clearly on a pure white (#FFFFFF) or very light neutral background with bright, soft, even lighting and minimal shadow. Product facts: {facts_line}. {shared_preservation} Do not add text, logos, badges, unrelated props, hands, or clutter.

3. **`side_angle`**:
   > Create a clean secondary marketplace product photo showing the side profile / opposite angle of "{title}" ({product_type_label}) using the provided reference photo. Clearly show side depth, thickness, and attachment or strap profile on a pure white (#FFFFFF) or very light neutral background with bright, soft, even lighting and minimal shadow. Product facts: {facts_line}. {shared_preservation} Do not add text, logos, badges, unrelated props, hands, or clutter.

4. **`back`**:
   > Create a clean secondary marketplace product photo showing the back / reverse side of "{title}" ({product_type_label}) using the provided reference photo. Clearly show rear stitching, back finish, reverse design, or closure/clasp details on a pure white (#FFFFFF) or very light neutral background with bright, soft, even lighting and minimal shadow. Product facts: {facts_line}. {shared_preservation} Do not add text, logos, badges, unrelated props, hands, or clutter.

5. **`top_down`** *(folds in `img-prompt-product-detail.mdc`)*:
   > Create a clean secondary e-commerce product image for "{title}" ({product_type_label}) using the provided reference photo. Show the full item from a straight-down top view on a pure white background (#FFFFFF), centered and fully visible with no cropping so all parts and defining details are easy to see at a glance. Use bright, soft, even lighting with minimal shadow. Product facts: {facts_line}. {shared_preservation} Do not add text, logos, badges, props, hands, packaging, borders, brand color blocks, pink/peach backgrounds, or extra objects — keep it marketplace-clean.

6. **`detail_primary`** *(folds in `img-prompt-close-up.mdc`)*:
   > Create a secondary close-up product detail image for "{title}" ({product_type_label}) using the provided reference photo. Frame tightly on the most visually interesting focal feature, material, and texture on a pure white or very light clean background with sharp, bright, soft even lighting and minimal shadow. Product facts: {facts_line}. Optional minimal callout text in {kk_brand_style}: one short uppercase headline highlighting the main detail and a concise supporting feature line. {shared_preservation} Do not add clutter, unrelated props, hands, or extra objects.

7. **`detail_hardware`** *(folds in `img-prompt-close-up.mdc`)*:
   > Create a secondary close-up hardware and construction detail image for "{title}" ({product_type_label}) using the provided reference photo. Frame tightly on the clasp, keyring, zipper, chain, stitching, or closure mechanism on a pure white or very light clean background with sharp, bright, soft even lighting and minimal shadow. Product facts: {facts_line}. Optional minimal callout text in {kk_brand_style} naming the hardware or closure cleanly. {shared_preservation} Do not add clutter, unrelated props, hands, or extra objects.

8. **`scale`** *(folds in `img-prompt-scale.mdc`)*:
   > Create a secondary size-and-scale marketplace photo for "{title}" ({product_type_label}) using the provided reference photo. Keep the product as the main focus and show it in a clear, true-to-life size context: {scale_context}. Do not recategorize the product or turn it into a different item type. Use a clean, uncluttered white, soft peach (#F6DCC6), blush, or light neutral background with bright, soft, even lighting. Product facts: {facts_line}. {dimensions_line_if_present}Add minimal mobile-readable text in {kk_brand_style}: a short uppercase size headline ("TRUE-TO-LIFE SCALE" or "COMPACT SIZE") and a plain supporting line naming the size comparison. {shared_preservation} Do not add excessive decoration, unrelated props, logos, or badges.

9. **`included_items`** *(folds in `img-prompt-product-detail.mdc`)*:
   > Create a clean secondary marketplace photo showing all included items for "{title}" ({product_type_label}) using the provided reference photo. Arrange every included piece neatly on a pure white background (#FFFFFF) with no cropping so buyers can see everything they receive at a glance: {included_line}. Use bright, soft, even lighting with minimal shadow. Product facts: {facts_line}. {shared_preservation} Do not add fake parts, extra pieces, unrelated props, hands, or clutter.

10. **`lifestyle`** *(folds in `img-prompt-lifestyle.mdc`)*:
    > Create a secondary lifestyle marketplace photo for "{title}" ({product_type_label}) using the provided reference photo. Show the exact product styled naturally in real-world use: {lifestyle_context}. Keep the product as the clear focal point in KARRY KRAZE brand atmosphere: cute, trendy, fashion-forward, bright, and shoppable on a clean white, soft peach (#F6DCC6), blush pink, or light neutral background with soft, even lighting and minimal harsh shadows. Product facts: {facts_line}. {shared_preservation} Do not add excessive props, clutter, logos, badges, or distracting elements.

11. **`packaging`**:
    > Create a clean secondary marketplace photo showing "{title}" ({product_type_label}) neatly presented with its included packaging or pouch using the provided reference photo. Use a pure white or soft light-neutral background with bright, soft, even lighting and minimal shadow. Product facts: {facts_line}. {shared_preservation} Do not add fake branded boxes, unrelated props, or extra items not included with the order.

12. **`infographic`** *(folds in `img-prompt-infographic.mdc`)*:
    > Create a clean secondary e-commerce feature infographic for "{title}" ({product_type_label}) using the provided reference photo. Use a white or soft peach/blush light-neutral background with bright lighting and sharp product focus. Style with {kk_brand_style} (4px black borders on callout chips, subtle pink accent underline on the main headline, ~6px soft offset shadow). Include a short uppercase headline and 3 concise feature callouts from these product facts: {facts_line}. {dimensions_line_if_present}{shared_preservation} Do not add fake claims, unrelated props, extra product pieces, or clutter.

13. **`condition`**:
    > Real camera photo required (do not AI-generate for non-New items). Photograph "{title}" ({product_type_label}) in bright, even natural light showing true surface condition and any wear, marks, or open-box packaging clearly and honestly.

---

## 7. Three worked examples on real active listings (2026-12-20)

### Example 1 — `KK_0066` (8-Ball Dice Charm Keychain · `charms_keychains` · Cat `45237` · Single · 3,519 30d impressions)

- **Live photos:** 1 (`main` assumed; 23 free slots of 24).
- **Missing required shots (6):** `angle_3_4`, `back`, `detail_primary`, `detail_hardware`, `scale`, `included_items`.
- **Example target shot:** `scale` (no dimensions on record — scale line omits dimensions cleanly).
- **Reference photos:** `[main]` → `https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/catalog/1768527116838-mcxbno.webp`
- **What to upload:** `Upload a 1:1 scale photo of "8-Ball Dice Charm Keychain Black Pool Dice Bag Charm Keyring" held in a hand or next to a smartphone (real or generated, >= 500 px).`
- **Filled prompt:**
  > Create a secondary size-and-scale marketplace photo for "8-Ball Dice Charm Keychain Black Pool Dice Bag Charm Keyring" (Keychain / Bag Charm) using the provided reference photo. Keep the product as the main focus and show it in a clear, true-to-life size context: held in a hand or placed next to a smartphone for size reference. Do not recategorize the product or turn it into a different item type. Use a clean, uncluttered white, soft peach (#F6DCC6), blush, or light neutral background with bright, soft, even lighting. Product facts: Color: Black & Silver; Theme: Gaming, Dice, Billiards (8-ball); Material: Metal hardware; acrylic/plastic charms (inferred); Features: Keychain, Bag Charm, Detachable Clasp, Multi-charm. Add minimal mobile-readable text in KARRY KRAZE brand direction: cute, trendy, and fashion-forward; bold black-and-white foundation with brand pink (#F58F86) and peach (#F6DCC6) as subtle accents only; heavy uppercase sans-serif typography with wide letter-spacing, high contrast (black on white or white on black), and clean 4px black borders on callout chips where appropriate; mobile-readable and uncluttered: a short uppercase size headline ("TRUE-TO-LIFE SCALE" or "COMPACT SIZE") and a plain supporting line naming the size comparison. Preserve the product's real shape, colors, materials, proportions, and visible details exactly as shown in the reference image. Do not alter the product design, color, layout, or included parts. Do not add the Karry Kraze logo unless it appears in the reference image. Use a square 1:1 composition. Do not add excessive decoration, unrelated props, logos, or badges.

### Example 2 — `KK-0070` (Women's Hooded Knit Balaclava with Pom Pom · `hats_headwear` · Cat `45230` · Variation group · 3,629 30d impressions)

- **Live photos:** 1 (`main` assumed; 23 free slots of 24).
- **Missing required shots (6):** `angle_3_4`, `side_angle`, `back`, `detail_primary`, `included_items`, `lifestyle`.
- **Example target shot:** `lifestyle`.
- **Reference photos:** `[main]` → `https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1794358170222-kk-0070-1.jpg`
- **What to upload:** `Upload a 1:1 lifestyle photo of "Women's Hooded Knit Balaclava Beanie Scarf 3-in-1 Pom Pom Winter Hat Neck Warmer" worn naturally in bright daylight (real or generated, >= 500 px).`
- **Filled prompt:**
  > Create a secondary lifestyle marketplace photo for "Women's Hooded Knit Balaclava Beanie Scarf 3-in-1 Pom Pom Winter Hat Neck Warmer" (Hat / Headwear) using the provided reference photo. Show the exact product styled naturally in real-world use: worn naturally in bright daylight showing hood, pom-pom, and neck-warmer fit. Keep the product as the clear focal point in KARRY KRAZE brand atmosphere: cute, trendy, fashion-forward, bright, and shoppable on a clean white, soft peach (#F6DCC6), blush pink, or light neutral background with soft, even lighting and minimal harsh shadows. Product facts: Type: Beanie; Size: One Size; Style: Balaclava; Features: Coldproof, Lined; Fabric Type: Knit; Season: Fall, Winter. Preserve the product's real shape, colors, materials, proportions, and visible details exactly as shown in the reference image. Do not alter the product design, color, layout, or included parts. Do not add the Karry Kraze logo unless it appears in the reference image. Use a square 1:1 composition. Do not add excessive props, clutter, logos, badges, or distracting elements.

### Example 3 — `KK-0006` (Celestial Round Bag · `bags_belts` · Cat `169291` · Variation group · 940 30d impressions)

- **Live photos:** 1 (`main` assumed; 23 free slots of 24).
- **Missing required shots (7):** `angle_3_4`, `side_angle`, `back`, `detail_primary`, `detail_hardware`, `scale`, `included_items`.
- **Example target shot:** `detail_hardware`.
- **Reference photos:** `[main]` → `https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/catalog/1768168294516-2sp6y.webp`
- **What to upload:** `Upload a 1:1 hardware close-up of "Celestial Round Crossbody Bag — Gold Chain, Heart Charms, Stars" showing the gold chain, zipper, and heart charms (real or generated, >= 500 px).`
- **Filled prompt:**
  > Create a secondary close-up hardware and construction detail image for "Celestial Round Crossbody Bag — Gold Chain, Heart Charms, Stars" (Bag / Belt) using the provided reference photo. Frame tightly on the clasp, keyring, zipper, chain, stitching, or closure mechanism on a pure white or very light clean background with sharp, bright, soft even lighting and minimal shadow. Product facts: Pattern: Celestial (sun & star embossed); Closure: Zipper; Handle/Strap Color: Gold; Hardware Color: Gold; Exterior Material: Faux Fur; Accessories: Decorative gold heart charms (chain); Exterior Color: White, Blue, Black; Style: Round Crossbody; Handle/Strap Material: Metal chain. Optional minimal callout text in KARRY KRAZE brand direction: cute, trendy, and fashion-forward; bold black-and-white foundation with brand pink (#F58F86) and peach (#F6DCC6) as subtle accents only; heavy uppercase sans-serif typography with wide letter-spacing, high contrast (black on white or white on black), and clean 4px black borders on callout chips where appropriate; mobile-readable and uncluttered naming the hardware or closure cleanly. Preserve the product's real shape, colors, materials, proportions, and visible details exactly as shown in the reference image. Do not alter the product design, color, layout, or included parts. Do not add the Karry Kraze logo unless it appears in the reference image. Use a square 1:1 composition. Do not add clutter, unrelated props, hands, or extra objects.
