# KK Brain — future pods / features (not this plan)

Parked ideas so foundation doesn’t forget them. **Out of `01-foundation` Done when.**

## Inventory + parcel generator

**Need:** From **velocity-aware** low-stock (not flat “qty &lt; 10”) produce a **parcel order list**: products, variants, quantities — extend **Parcel Planner** / Inventory rather than invent a third home.

**Restock signal (working preference):** days-of-cover from recent sell-through — e.g. sells 3/day with 10 left ≫ sells 1/week with 10 left.

**Parcel optimize (reuse existing math):** Admin Parcel Planner already fits Baestao-like inbound ship from history (`parcelPlanMath.js`):

- `fixedCny + perKgCny × chargedKg` (fit from past parcels; fallback ¥300 + ¥55/kg)
- `chargedKg ≈ rawGrams × volumeFactor` (median charged÷actual; fallback **1.25×**)
- Spreads inbound ship into landed USD; shows eBay profit after FVF/ads/outbound label
- UI already nudges filling the parcel so fixed fee isn’t wasted on a tiny box

**Hard cap (owner 2026-12-05):** parcel **physical or charged/volume weight ≤ 8.5 kg (8500 g)** — planner must refuse / warn above that.

**Optimize for:** best **bang for buck** under the cap (items + inbound ship + volume weight), not “cheapest tiny parcel.”

**Nice-to-have in same pass:** suggest **2–4 new trial items** alongside restock.

## New-item sourcing pipeline (heavy)

Trial SKUs should pass a gate before order:

1. **Demand signal** — educated/data-driven; niches may expand beyond charms/beanies (hygiene, electronics, etc. OK if economics + shipping lines work)
2. **Source** — prefer consolidate into **one agent parcel** (Baestao default today); open to **direct 1688 / Alibaba / AliExpress / other agents** if landed math wins — don’t assume direct-1-item is always worse; compare
3. **Landed economics** — unit CNY + seller freight + inbound (weight **and** volume weight) + US label + fees + ads → profit vs ~$2 bar / bundle path
4. **Hard nos** — **no branded / IP** unless that marketplace clearly allows the listing; flag special lines (liquids, electronics) for cost/weight limits — still allow **educated trials** if the SKU is exceptional
5. **Channel fit** — **marketplaces = broad**; **KK storefront = may stay more niche** later
6. **Channel plan** — site / eBay first; Amazon after profit gate

Likely a **later plan** after Pulse + score exist.

## Baestao MCP (parked)

Owner open to a **Baestao MCP** to automate parcel/weight/import flows (charged + volume weight usually trustworthy today). Park until **parcel generator**. Also use tracking numbers later to refine **~7d** door-time estimates by shipper.

## Parcel spend formula (working intent)

- Hard: **≤ 8.5 kg** physical or charged
- Soft: **≤ ~$500** cash **and** **≤ ~50% of last 30d Orders profit**
- Velocity: **30d primary / 90d secondary**; early email on spikes OK
- Trials: **~$50** of unknowns (2–4 SKUs) inside that parcel
- Baestao MCP: **after** parcel generator plan, not before

## Learning loop (listing / ads / copy)

Not crazy ML — a **simple experiment log**:

1. Change (title, price, ad %, photo, bundle) + timestamp + hypothesis  
2. Snapshot metrics before (CTR, views, sales, profit/unit)  
3. Wait **N days** (by change type — see below)  
4. Snapshot after → mark **keep / revert / inconclusive**  
5. Feed SKU score + never repeat failed patterns blindly  

### One lever vs full rework (owner asked which is better)

**Default: one lever at a time** on a SKU (title *or* price *or* main photo *or* ad %).  
Why: with ~27 listings and low volume, if you change everything at once you never know what worked. Science > “makeover vibes.”

**Optional “relaunch week”:** only when a listing is clearly dead (failed revive checklist) — then coordinated photo+title+price as one labeled experiment, judged as a package (not attributed to one lever).

**Working windows** (stretch if &lt; few dozen impressions):

| Change | Judge after |
|---|---|
| Main image / gallery | ~7–10 days (CTR moves fast) |
| Title / description / specifics | ~10–14 days |
| Price / ad % | ~14–21 days (needs sales, not just clicks) |

Don’t start a second experiment on the same SKU until the first is keep/revert/inconclusive.

**Inconclusive:** keep the change, tag inconclusive (low sample). **Auto-revert only** on clear harm (profit per sale tanks, CTR collapses vs baseline). Avoid thrash.

## Expenses page / mileage / bank (later plan)

Already on roadmap vibes in `todoPersonal` (revamp expenses, automate Twilio/COGS/mileage/AI tools/supplies).

**Sane ladder:**

1. Manual + smarter categories on expenses page (boxes, tape, Grok, etc.)  
2. Auto-ingest what you already have (eBay fees, parcel CPI, Stripe)  
3. CSV / optional bank connect (Plaid-class) when worth the privacy/cost  
4. Mileage: **prompt after label print / “out for drop-off”** (“Did you drop these?”) beats always-on GPS tracking (battery, privacy, overkill for a few packages/week)

Brain can **read** expenses for true P&amp;L later; the page rewrite is probably its own `web/` or `ops/` plan, not Pulse v1.

## Operator surface: PWA push + chat (strong fit)

KK admin already has **web push** (`js/shared/pwa.js`, `send-push-notification`, Settings composer). Phone bookmark + notifications enabled ≈ native app.

**End state:** Brain dashboard in admin PWA — push alerts, chat to ask Brain, approve drafted buyer replies / mileage notes.  
**v1:** email still fine as fallback; don’t block Pulse on building chat.

## Tax / mileage / COGS

- COGS/CPI/parcel already partly automated — Brain **reads**, doesn’t reinvent  
- Later: tax **report** generation  
- Mileage: operator message (“dropped packages A → B”) → auto log for write-offs  

## Other parked

- Admin Brain dashboard + chat (after Pulse proves useful)
- Amazon pod after ~$150 combined **profit** gate
- Social/creative after ~$200 gate; Higgsfield lean for UGC-style review video
- CTA creative rotation (15% offer variants, A/B insert)
- Buyer-message draft + approve queue
