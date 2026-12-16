# KK Brain — fiscal gates

**Status:** Foundation detail. Numbers are locks from interview 2026-12-05.

## Metric

**Combined-channel profit** as shown on the Admin **Orders** page (order contribution). Definition: [`PROFIT-SOT.md`](PROFIT-SOT.md).

- Tools (Grok, Higgsfield, Amazon API sub) are **not** subtracted in that number — know they are extra when checking gates.
- If the page looks wrong, fix the page (separate bug); Brain should not invent a second profit SOT.

## Gates

| Gate | ~Monthly combined profit | Unlocks | Do not before |
|---|---:|---|---|
| **Grok / Brain** | **~$100** | Sustain Super/Grok; ongoing Pulse | Running Brain on hope alone without a path to cover |
| **Amazon API** | **~$150** | Revisit SP-API (~$40/mo, owner 2026-12-06; was ~$25); Amazon pod beyond stub | Paying Amazon API while under gate ([`../../../ops/amazon-sp-api-pause.md`](../../../ops/amazon-sp-api-pause.md)) |
| **Creative** | **~$200** | Higgsfield-class (or better) product-review / UGC video; Social creative restart | Restarting dried social image pool / Higgsfield spend |

Smojo may **suggest** raising these when crushed; **owner decides**.

## Soft sale bar (not a gate)

**~$2 profit / sale** after fees, ads, ship, landed CPI — with bundle + compete context (README locks). Plan 65 uses that $2 bar as a **hard floor** on automatic price, ad, Best Offer, seller-offer, multi-buy, pack, and site-price writes. Reporting and Pulse flags still treat $2 as the sale bar. It is not a spend-gate unlock.

## How Pulse should report progress

Include when actionable (not empty digests):

| Field | Why |
|---|---|
| Trailing ~30d Orders profit (all + eBay slice) | Distance to $100 / $150 / $200 |
| Soft-bar miss count / $ at risk | Pricing hygiene |
| Ad spend vs contribution on flagged SKUs | Waste vs stock |
| “Tools not in profit” reminder | Avoid false “we cleared $100” after ignoring Super |

## Related spend caps (not gate unlocks)

| Cap | Rule |
|---|---|
| Parcel cash | Soft **$500** and max **~50% of last 30d Orders profit**; hard **8.5 kg** |
| Trial SKUs | **~$50** unknown items per parcel (2–4 trials) |
| SMS | Deprioritize until affordable |
| Super pool | Weekly; wait for reset when empty — no Brain auto top-up |

## Open / parked

Revenue-vs-profit for gates: **Resolved — profit**. No invented “after tools” adjustment until owner asks for one.
