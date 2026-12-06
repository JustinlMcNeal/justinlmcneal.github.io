# eBay bundles — stock / pairing matrix

**Snapshot:** 2026-12-05 (UTC `2026-12-05T23:58:11Z`) via `get_channel_sync_available_qty` (+ KK-0059B BOM).

**Qty columns:** `stock` = on-hand; `avail` = channel-available (stock − reserved, or virtual floor for live bundles).

**Beanie pairing assumption (until build phases lock SKUs):** same-color 2-pack qty = `floor(avail / 2)`. Mixed-color “any 2” is noted only as a headroom check — fixed combos are not locked for Cat Ear / Fuzzy yet. Yogurt uses existing KK-0059B fixed pairs.

---

## KK-0017 Cat Ear Beanie

| Color | Stock | Avail | Same-color 2-pack qty | Notes |
|---|---:|---:|---:|---|
| Grey | 3 | 3 | **1** | Best single-color pair candidate |
| Black/White | 2 | 1 | 0 | Reserved leaves 1 |
| Blue | 2 | 1 | 0 | Reserved leaves 1 |
| Pink | 1 | 1 | 0 | Single only |
| Black | 0 | 0 | 0 | **Out** |
| Pink/Cream | 0 | 0 | 0 | **Out** |
| Red/Blue/Cream | 0 | 0 | 0 | **Out** |

- **Sellable same-color 2-packs today:** Grey only (qty 1).
- **Limiting:** outs on Black / Pink/Cream / Red/Blue/Cream; Black/White + Blue + Pink each too thin for a same-color pack.
- **Total avail units:** 6 → mixed “any 2” headroom ≈ 3 packs if a later SKU allows mixing (not locked).

---

## KK-0016 Fuzzy Cat Ear Beanie

| Color | Stock | Avail | Same-color 2-pack qty | Notes |
|---|---:|---:|---:|---|
| Black/White | 3 | 3 | **1** | |
| White/Pink | 3 | 3 | **1** | |
| Black/Green | 3 | 2 | **1** | |
| Black | 2 | 1 | 0 | Reserved leaves 1 |
| Black/Red | 1 | 1 | 0 | Single only |

- **Sellable same-color 2-packs today:** Black/White, White/Pink, Black/Green (1 each → **3** packs).
- **Limiting:** Black and Black/Red cannot pair same-color; Black reserved lowers floor.
- **Total avail units:** 10 → mixed “any 2” headroom ≈ 5 packs if mixing allowed later.

---

## KK-0059 Yogurt Cup Charm (components)

| Color | Stock | Avail | Role in KK-0059B |
|---|---:|---:|---|
| Pink | 10 | 10 | PNKYEL |
| Yellow | 13 | 13 | PNKYEL |
| Light Blue | 4 | 3 | LTBWHI (reserved) |
| White | 4 | 4 | LTBWHI |

---

## KK-0059B Yogurt 2-pack (virtual)

| Bundle SKU | Pair | Virtual / channel avail | Limiting component |
|---|---|---:|---|
| `KK-0059B-PNKYEL` | Pink & Yellow | **10** | Pink (10) |
| `KK-0059B-LTBWHI` | Light Blue & White | **3** | Light Blue (avail 3) |

Parent on-hand stays 0; qty = live virtual BOM floor. Prefer **PNKYEL** for eBay first (deeper stock); LTBWHI is listable but thinner.

---

## Outs / clear blockers for listing math

| Product | Clear outs / thin colors |
|---|---|
| KK-0017 | Black, Pink/Cream, Red/Blue/Cream out; only Grey can form a same-color 2-pack today |
| KK-0016 | No full outs; Black + Black/Red too thin for same-color 2-pack |
| KK-0059 / 0059B | No outs on locked pairs; Light Blue reserved is the LTBWHI limiter |

**Do not** treat this file as a price or listing create — build phases use it for qty floors only.
