# Plan 30 evidence (restock-raise-acts)

## Phase 12 - Apply, deploy, push (2026-12-13, owner go "go 30 phase 12")

- Migrations applied with `node scripts/supabase/brain-exec-sql.mjs --file` (never `db push`):
  `20270217_v_brain_qty_raise_candidates.sql`, `20270217b_ebay_qty_raise_flags.sql`.
- RLS audit: first run failed (view readable by a non-admin signed-in user, 6 rows; REST anon probe 404 from a stale schema cache).
  Fix: view now ends with `AND (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role')` (admin page and edge functions keep access; non-admin sees 0 rows). Migration re-applied.
  `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_settings --views v_brain_qty_raise_candidates` -> `RLS_AUDIT_PASSED`.
- Cap drift fixed: `daily_caps.ebay_qty_lower` 10000 -> **10**, `daily_caps.ebay_qty_raise` 10000 -> **10** (read back: lower 10, raise 10).
- Flags read back: `act_type_enabled.ebay_qty_raise` = false, `ebay_relist` = false. `acts_enabled` untouched.
- Deploys (`--no-verify-jwt`, project yxdzvzscufkvewecvagq): `brain-safe-act`, `brain-ebay-pulse` - both deployed, no 502.
- Unauthenticated POST: `brain-safe-act` -> 401, `brain-ebay-pulse` -> 401.
- Function count unchanged: 18 `[functions.*]` blocks in config.toml, 102 folders under supabase/functions.
- Selftests p4, p5, p6, p9, p11 all pass.
- View read as service role (read-only): 1 candidate, KK-0002-f9416618 Mini Tote - Heart Embossed, item 377131571269, eBay qty 3, sellable 5, variation child. (Labubu KK-1047 has a gap but its listing is ended, so it is excluded and would be a relist proposal.)
- No eBay write, no spend, no customer contact in this phase.- Push: scoped commit 302e51f on origin/main (no force; local-only commits, .vscode, todoPersonal, other plans' notes, plan 42 left out).
