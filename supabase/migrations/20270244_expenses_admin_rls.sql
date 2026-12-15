-- Security fix 2026-12-15 (standing infra permission, DB/RLS): public.expenses admin-only.
-- Found in brain/36-books-and-tax phase 5: anon held full table grants, and the policy
-- "Authenticated users can read expenses" (USING true) let any signed-in user read all rows.
--
-- Callers that must keep working:
--   * admin pages (expenses, tax, tax-1065, parcel imports expense link): anon key + admin session
--     -> role authenticated with is_admin() = true.
--   * ebay-sync-finances (cron 97 fee auto-import) and brain-ebay-pulse mileage modes: service_role (bypasses RLS).
--   * v_brain_books_expense_class / v_brain_true_pl (security_invoker) and brain_tax_year (security invoker):
--     read by admin sessions and service role; unchanged.
--   * no DB function writes expenses; legacy import scripts use the service-role key.

REVOKE ALL ON TABLE public.expenses FROM anon, PUBLIC;

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read expenses" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can insert expenses_admin_gated" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can update expenses_admin_gated" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can delete expenses_admin_gated" ON public.expenses;
DROP POLICY IF EXISTS expenses_admin_all ON public.expenses;

CREATE POLICY expenses_admin_all ON public.expenses
  FOR ALL TO authenticated
  USING (COALESCE(public.is_admin(), false))
  WITH CHECK (COALESCE(public.is_admin(), false));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.expenses TO authenticated;
GRANT ALL ON TABLE public.expenses TO service_role;