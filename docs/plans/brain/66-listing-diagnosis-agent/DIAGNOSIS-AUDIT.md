# Dry diagnosis audit — plan 66 phase 19

## Summary

Read-only run on 2026-12-20 (ET) of the phase 6 diagnosis rules (`listingDiagnosisMode.ts`, rules v1) against live facts, inside a `READ ONLY` transaction with `dry_run`. The diagnosis table (migration 20270256) is not applied, so nothing was stored. Marketplace writes: 0. DB writes: 0.

- Active eBay product rows: 48
- Distinct listings (group = one): 48
- Diagnosis rows: 48
- Excluded (protected): none
- Missing listing id: none
- No diagnosis row: none
- Causes: open_experiment 29, stock_mismatch 12, label_cost 7
- Levers: none 48
- Label status: no_sale 28, labeled 20
- Labeled losing sales: KK-0008 -> label_cost (yes); KK-0013 -> label_cost (yes); KK-0017 -> label_cost (yes); KK-0018 -> label_cost (yes); KK-0022 -> label_cost (yes); KK-0039 -> label_cost (yes); KK-0059 -> label_cost (yes)

Label status comes only from `v_brain_order_profit_parts`. Missing labels stay `pending`; none were invented.

## Listings

| Rank | SKU | eBay listing | Type | Cause | Lever | Label | Freeze / family | Losing labeled sale named | Hold | Price | Floor |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | KK-0067 | 377636106571 | single | stock_mismatch | none | labeled | teach_only | — | — | $12.99 | $11.60 |
| 2 | KK-0023 | 377590225264 | group | open_experiment | none | labeled | — | — | — | $13.99 | $12.75 |
| 3 | KK-0070 | 377636114709 | group | open_experiment | none | labeled | — | — | — | $19.99 | $15.42 |
| 4 | KK-0046 | 377734149735 | single | stock_mismatch | none | labeled | — | — | — | $9.99 | $14.90 |
| 5 | KK-0016 | 377143627739 | group | stock_mismatch | none | labeled | — | — | — | $14.99 | $13.68 |
| 6 | KK-0035 | 377146255310 | single | stock_mismatch | none | labeled | — | — | — | $12.99 | $12.81 |
| 7 | KK-0072 | 377636116160 | group | open_experiment | none | labeled | — | — | — | $9.99 | $12.30 |
| 8 | KK_0064 | 377636426744 | single | open_experiment | none | no_sale | — | — | — | $10.45 | $11.15 |
| 9 | KK_0066 | 377194469550 | single | open_experiment | none | labeled | — | — | — | $12.35 | $13.07 |
| 10 | KK-0001 | 377129618512 | group | stock_mismatch | none | labeled | — | — | — | $19.99 | $16.28 |
| 11 | KK-0002 | 377131571269 | group | open_experiment | none | labeled | — | — | — | $19.97 | $18.96 |
| 12 | KK-0006 | 377194487652 | group | open_experiment | none | no_sale | — | — | — | $24.97 | $25.80 |
| 13 | KK-0008 | 377134702047 | single | label_cost | none | labeled | — | yes | open_experiment | $12.99 | $15.03 |
| 14 | KK-0009 | 377734151055 | single | open_experiment | none | no_sale | — | — | — | $9.48 | $10.22 |
| 15 | KK-0010 | 377143510077 | group | open_experiment | none | no_sale | — | — | — | $18.99 | $14.64 |
| 16 | KK-0012 | 377143531211 | group | stock_mismatch | none | labeled | — | — | — | $15.99 | $11.42 |
| 17 | KK-0013 | 377245723509 | single | label_cost | none | labeled | — | yes | open_experiment | $12.99 | $13.64 |
| 18 | KK-0014 | 377730092189 | group | stock_mismatch | none | no_sale | — | — | — | $19.99 | $14.39 |
| 19 | KK-0015 | 377734156082 | single | open_experiment | none | no_sale | — | — | — | $14.25 | $10.61 |
| 20 | KK-0016B | 377707627098 | group | stock_mismatch | none | no_sale | — | — | — | $24.99 | $14.26 |
| 21 | KK-0017 | 377143665432 | group | label_cost | none | labeled | — | yes | open_experiment | $13.99 | $17.36 |
| 22 | KK-0017B | 377707625653 | single | stock_mismatch | none | no_sale | — | — | — | $23.75 | $20.04 |
| 23 | KK-0018 | 377734144004 | group | label_cost | none | labeled | — | yes | open_experiment | $7.68 | $9.76 |
| 24 | KK-0019 | 377734144362 | single | open_experiment | none | no_sale | — | — | — | $6.99 | $9.12 |
| 25 | KK-0020 | 377734147013 | single | open_experiment | none | no_sale | — | — | — | $13.16 | $15.41 |
| 26 | KK-0022 | 377739776138 | group | label_cost | none | labeled | — | yes | open_experiment | $13.99 | $15.24 |
| 27 | KK-0028 | 377326095496 | single | open_experiment | none | no_sale | — | — | — | $8.49 | $11.31 |
| 28 | KK-0029 | 377734153825 | single | open_experiment | none | no_sale | — | — | — | $14.99 | $13.95 |
| 29 | KK-0031 | 377730091138 | single | open_experiment | none | no_sale | — | — | — | $14.25 | $13.95 |
| 30 | KK-0032 | 377326080162 | single | open_experiment | none | no_sale | — | — | — | $8.99 | $12.26 |
| 31 | KK-0039 | 377127470760 | single | label_cost | none | labeled | — | yes | open_experiment | $9.99 | — |
| 32 | KK-0041 | 377734151917 | group | open_experiment | none | no_sale | — | — | — | $9.88 | $11.66 |
| 33 | KK-0042 | 377734148466 | group | open_experiment | none | no_sale | — | — | — | $7.99 | $9.68 |
| 34 | KK-0043 | 377734144898 | group | open_experiment | none | no_sale | — | — | — | $7.99 | $12.81 |
| 35 | KK-0045 | 377734157491 | group | open_experiment | none | no_sale | — | — | — | $9.99 | $10.40 |
| 36 | KK-0051 | 377734161279 | group | open_experiment | none | labeled | — | — | — | $9.99 | $11.39 |
| 37 | KK-0059 | 377300355552 | group | label_cost | none | labeled | — | yes | stock_mismatch | $12.35 | $15.24 |
| 38 | KK-0059B | 377707624776 | group | stock_mismatch | none | no_sale | — | — | — | $19.99 | $13.89 |
| 39 | KK-0067-0069B | 377722042996 | single | stock_mismatch | none | no_sale | teach_only | — | — | $22.99 | $12.56 |
| 40 | KK-0067B | 377740840004 | single | stock_mismatch | none | no_sale | excluded | — | — | $22.99 | $14.99 |
| 41 | KK-0069 | 377636107901 | single | open_experiment | none | no_sale | teach_only | — | — | $12.99 | $11.55 |
| 42 | KK-0071 | 377636104023 | single | open_experiment | none | no_sale | — | — | — | $10.99 | $10.49 |
| 43 | KK-0073 | 377636110049 | single | open_experiment | none | no_sale | — | — | — | $13.99 | $14.64 |
| 44 | KK-0099 | 377734157641 | single | open_experiment | none | no_sale | — | — | — | $8.99 | $9.52 |
| 45 | KK-1012 | 377734145956 | group | open_experiment | none | labeled | — | — | — | $13.18 | $15.42 |
| 46 | KK-1013 | 377734156522 | single | open_experiment | none | no_sale | — | — | — | $24.99 | $13.43 |
| 47 | KK-1052 | 377734152462 | single | open_experiment | none | no_sale | — | — | — | $7.99 | $9.83 |
| 48 | KK-1053 | 377734155503 | single | open_experiment | none | no_sale | — | — | — | $8.99 | $10.91 |

## Reproduce

`node scripts/brain/66-listing-diagnosis-audit.mjs` (read-only; rewrites this file).
