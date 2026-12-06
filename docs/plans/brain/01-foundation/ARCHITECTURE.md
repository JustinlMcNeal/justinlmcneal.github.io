# KK Brain — hub + spoke architecture

**Status:** Foundation sketch (docs only). No bots deployed from this file.

## Shape

```text
                    ┌─────────────────────────────┐
                    │         Core (hub)          │
                    │ catalog · stock · CPI       │
                    │ brand · floors · events     │
                    │ decision / learning log     │
                    └─────────────┬───────────────┘
                                  │
         ┌────────────┬───────────┼───────────┬────────────┐
         ▼            ▼           ▼           ▼            ▼
     eBay pod     Amazon pod   KK site     Social      (future)
     (FIRST)      (stub)       pod         pod         API channels
```

**KK Crew** sits across this: shared departments (Pulse, Listings, Merch, Inventory/Parcel, Marketing, Support, Advisor) apply **channel policy packs** when writing. **Smojo** routes and enforces locks. Pods are actuators + rules — not cloned org charts (see ORG.md).

## Core vs pods

| Layer | Owns | Does not own |
|---|---|---|
| **Core** | Inventory SOT (admin), landed CPI, brand voice, soft profit bar + dynamic floors, event stubs, SKU score inputs, do-not-list flags | Marketplace API calls, creative generation |
| **eBay pod** | Listing sync, ads posture, Best Offer rules (later), Pulse v1, ToS/policy sniff when offer/copy risky | Competitor scrape-to-reprice |
| **Amazon pod** | Stub until ~$150 gate; later mirror eBay + unique experiments | Spend before gate |
| **KK site pod** | Highest-margin channel; backorder / hack-order (4–6 wk) OK here only; fire-sale dead stock when economics work | Putting backorder SKUs on eBay/Amazon |
| **Social pod** | Attention → site; time-boxed brand campaigns OK | Image/video gen until ~$200 + tool choice |

## Where work lives (later)

| Surface | Fit |
|---|---|
| **Repo scripts / admin JS** | Deterministic: stock sync, floors math, do-not-list, Parcel Planner kg/cash caps, CTA print |
| **Cursor Automations / Grok Bot (Smojo)** | Scheduled Pulse, drafts, Advisor, orchestration via webhook bridge (`01b-dispatch-bridge`) |
| **Agent SDK** | Heavier multi-step research when pool allows; prefer templates before scratch |
| **Admin Brain page** | Decision log + chat (after Pulse proves useful) — not built in this plan |
| **Email / later PWA** | Operator notify v1 → push + in-app |

## Event stubs (vocabulary only)

| Event | Meaning (draft) |
|---|---|
| `stock_changed` | Admin qty moved; pods may sync |
| `oos` / `backorder` | Zero stock; marketplace never for hack-order/backorder |
| `new_bundle` | Bundle math cleared; eBay push when allowed |
| `low_profit_sale` | Soft bar miss with context |
| `revive_step_done` | Checklist experiment logged |
| `propose_end` | End listing candidate after revive |
| `velocity_spike` | Sell-through jump → early email |
| `policy_warning` | Understand + correct; no blanket write freeze |
| `gate_progress` | Toward $100 / $150 / $200 |

## eBay-first

Implement and prove on **eBay** before Amazon/Social. Amazon/Social remain stubs in architecture until fiscal gates. Channel order lock: eBay → Amazon → TikTok Shop.

## Ban-risk posture

Prefer official APIs and first-party analytics. Research scrapers stay **optional / parked** until a written policy balances usage vs ban=#1 fear (CHANNELS.md / open Q57).
