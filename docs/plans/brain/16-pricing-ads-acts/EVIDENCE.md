# KK Brain pricing and ads — evidence

## Phase 11 — Apply and deploy (2026-12-09)

Owner go: Justin, 2026-12-09 (relayed via cursor-auto dispatch, "Go phas 11"). Phase 11 only; no price, ad, or offer write.

- **Function count:** `supabase/config.toml` has 18 `[functions.*]` blocks (unchanged; no new function).
- **Migration:** `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270203_brain_act_log_price.sql` → `APPLIED (rows=0)`. Columns now live on `public.brain_act_log`: `before_price_cents` integer, `after_price_cents` integer, `before_ad_pct` numeric, `after_ad_pct` numeric.
- **RLS audit:** `--audit-rls brain_act_log` → `RLS_AUDIT_PASSED` (RLS on; policies brain_act_log_admin_select, brain_act_log_service_role_all; anon/PUBLIC denied, authenticated SELECT-only; non-admin SELECT 0 rows; REST anon probe 401).
- **Deploy:** `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` → Deployed. brain-ebay-pulse not deployed.
- **401 probes** (POST `{"mode":"price_preview"}` to /functions/v1/brain-safe-act):
  - Unauthenticated → **401** `{"ok":false,"error":"unauthorized","reason":"Sign in as admin first."}`
  - Forged unsigned (`alg: none`) `service_role` JWT → **401** same body.
- Not done: no live act, `price_auto` not enabled, no `supabase db push`.

