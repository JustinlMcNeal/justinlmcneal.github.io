# Plan 65 dry floor audit

Read-only, 2026-12-16. Every active eBay product vs the conservative $2 floor. No marketplace write. Missing paid labels were not invented; the weight-tier estimate is used only when no paid average or last paid label exists.

## Counts

- Active eBay SKUs: 47
- Clear: 20
- Under floor: 26
- Refuse (missing cost): 1
- Refuse (missing label): 0

KK-0059 is one row. Live price $12.35, landed $3.29, paid label $5.97, floor $15.20. Left alone while the open experiment runs.

## Every active eBay SKU

| SKU | eBay SKU | Price | Ad % | Product CPI | Variant CPI | Landed | Weight g | Label est | Paid avg | Last paid | Conservative label | Floor | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| KK_0064 | KK_0064-PURPLE | 10.45 | 10 | 1.30 | — | 1.30 | 17 | 4.85 | — | — | 4.85 | 11.15 | under |
| KK_0066 | KK_0066 | 12.35 | 10 | 1.37 | 1.87 | 1.87 | 28 | 4.85 | 5.76 | 5.97 | 5.97 | 13.35 | under |
| KK-0001 | KK-0001 | 19.99 | 0 | 4.29 | 5.93 | 5.93 | 210 | 5.30 | 5.79 | 5.97 | 5.97 | 16.49 | clear |
| KK-0002 | KK-0002 | 19.97 | 12 | 5.11 | 5.88 | 5.88 | 280 | 5.75 | 5.89 | 5.89 | 5.89 | 18.96 | clear |
| KK-0006 | KK-0006 | 24.97 | 12 | 9.39 | 10.68 | 10.68 | 430 | 6.20 | — | — | 6.20 | 25.80 | under |
| KK-0008 | KK-0008 | 12.99 | 10 | 3.73 | — | 3.73 | 81 | 4.85 | 5.40 | 5.40 | 5.40 | 15.03 | under |
| KK-0009 | KK-0009 | 9.48 | 0 | 1.61 | — | 1.61 | 38 | 4.85 | — | — | 4.85 | 10.22 | under |
| KK-0010 | KK-0010 | 18.99 | 12 | 3.69 | — | 3.69 | 64 | 4.85 | — | — | 4.85 | 14.64 | clear |
| KK-0012 | KK-0012 | 15.99 | 0 | 1.63 | — | 1.63 | 55 | 4.85 | 5.87 | 5.62 | 5.87 | 11.42 | clear |
| KK-0013 | KK-0013 | 12.99 | 6 | 2.08 | 1.24 | 2.08 | 60 | 4.85 | 6.53 | 8.62 | 8.62 | 16.23 | under |
| KK-0014 | KK-0014 | 19.99 | 0 | 4.44 | 5.23 | 5.23 | 50 | 4.85 | — | — | 4.85 | 14.39 | clear |
| KK-0015 | KK-0015 | 14.25 | 0 | 1.95 | 1.64 | 1.95 | 20 | 4.85 | — | — | 4.85 | 10.61 | clear |
| KK-0016 | KK-0016 | 14.99 | 12 | 2.09 | — | 2.09 | 55 | 4.85 | 5.73 | 5.63 | 5.73 | 13.68 | clear |
| KK-0016B | KK-0016B | 24.99 | 10 | 3.69 | — | 3.69 | 110 | 4.85 | — | — | 4.85 | 14.26 | clear |
| KK-0017 | KK-0017 | 13.99 | 10 | 4.30 | 4.71 | 4.71 | 210 | 5.30 | 6.21 | 5.73 | 6.21 | 17.36 | under |
| KK-0017B | KK-0017B | 23.75 | 8 | 7.18 | — | 7.18 | 420 | 6.20 | — | — | 6.20 | 20.04 | clear |
| KK-0018 | KK-0018 | 6.99 | 0 | 0.54 | — | 0.54 | 5 | 4.85 | 5.52 | 5.52 | 5.52 | 9.76 | under |
| KK-0019 | KK-0019 | 6.99 | 0 | 0.66 | — | 0.66 | 7 | 4.85 | — | — | 4.85 | 9.12 | under |
| KK-0020 | KK-0020 | 11.97 | 0 | 5.66 | — | 5.66 | 200 | 5.30 | — | — | 5.30 | 15.41 | under |
| KK-0022 | KK-0022 | 13.99 | 0 | 3.84 | 4.31 | 4.31 | 150 | 5.30 | 6.51 | 7.46 | 7.46 | 16.34 | under |
| KK-0023 | KK-0023 | 13.99 | 10 | 1.70 | 1.37 | 1.70 | 50 | 4.85 | 5.68 | 5.58 | 5.68 | 12.75 | clear |
| KK-0028 | KK-0028 | 8.49 | 8 | 1.65 | — | 1.65 | 25 | 4.85 | — | — | 4.85 | 11.31 | under |
| KK-0029 | KK-0029 | 14.99 | 0 | 4.40 | 2.04 | 4.40 | 200 | 5.30 | — | — | 5.30 | 13.95 | clear |
| KK-0031 | KK-0031 | 14.25 | 0 | 4.40 | 1.99 | 4.40 | 200 | 5.30 | — | — | 5.30 | 13.95 | clear |
| KK-0032 | KK-0032 | 8.99 | 8 | 0.89 | 0.41 | 0.89 | 12 | 4.85 | 6.36 | 6.36 | 6.36 | 12.26 | under |
| KK-0035 | KK-0035 | 12.99 | 0 | 3.10 | — | 3.10 | 100 | 4.85 | 5.61 | 5.72 | 5.72 | 12.94 | clear |
| KK-0039 | KK-0039 | 9.99 | 8 | — | — | — | 60 | 4.85 | 5.56 | 5.56 | 5.56 | — | refuse_cost |
| KK-0041 | KK-0041 | 8.99 | 0 | 2.86 | — | 2.86 | 100 | 4.85 | — | — | 4.85 | 11.66 | under |
| KK-0042 | KK-0042 | 7.99 | 0 | 1.14 | — | 1.14 | 15 | 4.85 | — | — | 4.85 | 9.68 | under |
| KK-0043 | KK-0043 | 7.99 | 0 | 3.41 | — | 3.41 | 150 | 5.30 | — | — | 5.30 | 12.81 | under |
| KK-0045 | KK-0045 | 9.99 | 0 | 1.77 | — | 1.77 | 32 | 4.85 | — | — | 4.85 | 10.40 | under |
| KK-0046 | KK-0046 | 9.99 | 0 | 4.57 | — | 4.57 | 250 | 5.75 | — | — | 5.75 | 14.67 | under |
| KK-0051 | KK-0051 | 9.99 | 0 | 2.21 | — | 2.21 | 34 | 4.85 | 5.27 | 5.89 | 5.89 | 12.11 | under |
| KK-0059 | KK-0059 | 12.35 | 10 | 1.91 | 3.29 | 3.29 | 10 | 4.85 | 5.97 | 5.97 | 5.97 | 15.20 | under |
| KK-0059B | KK-0059B | 19.99 | 10 | 3.41 | — | 3.41 | 20 | 4.85 | — | — | 4.85 | 13.89 | clear |
| KK-0067 | KK-0067 | 12.99 | 8 | 1.61 | 1.88 | 1.88 | 38 | 4.85 | 1.07 | 1.07 | 4.85 | 11.60 | clear |
| KK-0067-0069B | KK-0067-0069B | 22.99 | 5 | 3.01 | — | 3.01 | 75 | 4.85 | — | — | 4.85 | 12.56 | clear |
| KK-0069 | KK-0069 | 12.99 | 8 | 1.55 | 1.84 | 1.84 | 37 | 4.85 | — | — | 4.85 | 11.55 | clear |
| KK-0070 | KK-0070 | 19.99 | 13 | 3.02 | 2.68 | 3.02 | 135 | 5.30 | 5.95 | 5.95 | 5.95 | 15.42 | clear |
| KK-0071 | KK-0071 | 10.99 | 10 | 0.80 | 0.65 | 0.80 | 13 | 4.85 | — | — | 4.85 | 10.49 | clear |
| KK-0072 | KK-0072 | 9.99 | 8 | 1.03 | 0.77 | 1.03 | 20 | 4.85 | 6.25 | 6.25 | 6.25 | 12.30 | under |
| KK-0073 | KK-0073 | 13.99 | 10 | 3.98 | 3.59 | 3.98 | 104 | 4.85 | — | — | 4.85 | 14.64 | under |
| KK-0099 | KK-0099 | 8.99 | 0 | 0.93 | 1.00 | 1.00 | 14 | 4.85 | — | — | 4.85 | 9.52 | under |
| KK-1012 | KK-1012 | 11.99 | 0 | 5.20 | — | 5.20 | 120 | 5.30 | 5.77 | 5.77 | 5.77 | 15.42 | under |
| KK-1013 | KK-1013 | 24.99 | 0 | — | 3.95 | 3.95 | 128 | 5.30 | — | — | 5.30 | 13.43 | clear |
| KK-1052 | KK-1052 | 7.99 | 0 | 1.27 | — | 1.27 | 20 | 4.85 | — | — | 4.85 | 9.83 | under |
| KK-1053 | KK-1053 | 8.99 | 0 | 2.21 | — | 2.21 | 40 | 4.85 | — | — | 4.85 | 10.91 | under |

## Under-floor SKUs

- KK_0064: price 10.45, floor 11.15
- KK_0066: price 12.35, floor 13.35
- KK-0006: price 24.97, floor 25.80
- KK-0008: price 12.99, floor 15.03
- KK-0009: price 9.48, floor 10.22
- KK-0013: price 12.99, floor 16.23
- KK-0017: price 13.99, floor 17.36
- KK-0018: price 6.99, floor 9.76
- KK-0019: price 6.99, floor 9.12
- KK-0020: price 11.97, floor 15.41
- KK-0022: price 13.99, floor 16.34
- KK-0028: price 8.49, floor 11.31
- KK-0032: price 8.99, floor 12.26
- KK-0041: price 8.99, floor 11.66
- KK-0042: price 7.99, floor 9.68
- KK-0043: price 7.99, floor 12.81
- KK-0045: price 9.99, floor 10.40
- KK-0046: price 9.99, floor 14.67
- KK-0051: price 9.99, floor 12.11
- KK-0059: price 12.35, floor 15.20
- KK-0072: price 9.99, floor 12.30
- KK-0073: price 13.99, floor 14.64
- KK-0099: price 8.99, floor 9.52
- KK-1012: price 11.99, floor 15.42
- KK-1052: price 7.99, floor 9.83
- KK-1053: price 8.99, floor 10.91

## Refuse

- KK-0039: unit cost missing and no variant override, so the floor refuses. Paid label $5.56 is recorded and not used to invent cost.

## Notes

- Conservative landed is the higher of product default CPI and the highest active variant override CPI.
- Conservative label is the higher of the weight-tier estimate, paid-label average, and last paid label. A $0 paid label is ignored.
- Paid average comes from `v_brain_label_cost`. Last paid comes from `v_ebay_order_profit` joined to `line_items_raw`.
- Floor uses eBay FVF 13.25% + $0.40, the live ad rate, and margin max($2, 10% of landed).
- Frozen coins KK-0067, KK-0069, and Lucky Set stay refused for automatic raises even when the audit can compute a floor.
