# eBay Pulse v1 — evidence

## 2026-12-05 — SQL smoke against live project (`yxdzvzscufkvewecvagq`, Karry Kraze Website)

Same logic the sensors run, evaluated with SQL (no function deployed):

| Measure | Value |
|---|---|
| Active eBay listings (not do-not-list) | 27 |
| Revive candidates (no eBay sale in 30d) | 23 (sensor caps list at 20) |
| eBay orders in last 30d | 7 |
| Multi-buy orders (2+ units or 2+ products) | 0 → multi-buy sensor = **warn** |
| Finance-complete orders under ~$2 net profit (14d) | 3 → soft-profit sensor = **warn** |

Because these are non-zero, the actionable gate would send an email on the first real run.

## Schema fixes made before deploy

The first pass queried `orders` / `order_items` / `v_order_summary_plus.channel`, which do not exist in this database. Sensors now read `v_ebay_product_recent_sales` and `v_ebay_order_profit`. Joins verified: 4 of 7 recent sales match `products.code`.

## 2026-12-05 — Deploy + admin preview (live)

- **Deployed.** Hit the 100-function cap; Justin approved retiring `sync-pinterest-boards` (deleted via Supabase CLI). `brain-ebay-pulse` deployed with `--no-verify-jwt`. Unauthenticated POST returns `401 unauthorized`.
- **Admin preview ran** (Justin, from the admin site console, `mode:"preview"`): `ok:true`, `actionable:true`, `would_send:true`, `item_count:31`, `to: mcneal.justin99@gmail.com`, **`email_configured:false`**.
- Item mix: 5 stock-sync (admin stock 0 while eBay active: KK-0059B, KK-0012, KK-0017B, KK-0016B, KK-0035), 3 ads-while-OOS (KK-0059B 10%, KK-0017B 8%, KK-0016B 10%), 1 multi-buy warn (0/7), 1 soft-profit warn (3 orders), 1 info (CTR not wired), 20 revive (sensor cap).
- Sensors match the SQL smoke (7 orders, 0% multi-buy, 3 low-profit orders).

## Not yet verified / open

- **Live email send: not run, and currently cannot work.** `RESEND_API_KEY` is **not set** on the project (project secrets checked 2026-12-05: only `CRON_SECRET`, `EBAY_RUNAME`, `TWILIO_FROM_NUMBER` among the relevant names). An earlier note here claimed other digests already use it; that was unverified and wrong. Needs a Resend API key and a verified sending domain, set as a function secret.
- **Email noise: fixed (redeployed 2026-12-05).** Revive is capped at 5 per email plus one info line ("N more revive candidates not listed"). Re-run the preview to confirm the new item count (expected ~12). Also fixed a gate bug: `actionable` counted info items, and the CTR note is always present, so the gate could never say "nothing to do". It now requires at least one warn/action item.
- **Decision 2026-12-05: no email.** Owner will wait for web-app notifications. No Resend account or key is needed for now. Live send stays untested; do not send without reopening this plan.
- **Email path (no domain, for reference):** default sender is Resend's shared `KK Brain <onboarding@resend.dev>`, which only delivers to the email the Resend account was created with. Sign up with `mcneal.justin99@gmail.com`. Revisit when the web-app notification system replaces email.
- **Cron schedule:** none created. Pulse runs only on manual preview/send.
