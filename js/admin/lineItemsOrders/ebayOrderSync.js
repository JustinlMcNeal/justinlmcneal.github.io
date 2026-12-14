// /js/admin/lineItemsOrders/ebayOrderSync.js
// Pull eBay orders via Fulfillment API (ebay-sync-orders edge function).
// Plan 47: a 5-minute poll (orders created or modified in the last 6 hours) and the 2-hour
// reconcile run automatically; finance (ebay-sync-finances) follows a successful order sync.
// This manual button runs a full sync (days_back 30) with the signed-in admin session.

/** Short catalog text for the automatic eBay order + finance schedule. */
export const EBAY_SYNC_SCHEDULE_NOTE =
  "Auto: orders poll every 5 min + reconcile every 2h; finance follows order syncs (daily 06:20 UTC catch-up).";

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "/js/config/env.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export async function syncEbayOrders({ daysBack = 30 } = {}) {
  const { data: { session }, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !session?.access_token) {
    throw new Error("Admin session required.");
  }

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/ebay-sync-orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ days_back: daysBack, trigger: "manual" }),
  });

  let data;
  try {
    data = await resp.json();
  } catch {
    throw new Error(`eBay sync failed (${resp.status})`);
  }

  if (resp.status === 409 || data?.error === "sync_in_progress") {
    throw new Error("An eBay order sync is already running. Try again in a few minutes.");
  }
  if (!resp.ok || !data?.success) {
    throw new Error(data?.error || `eBay sync failed (${resp.status})`);
  }

  return data;
}

/** Follow-on finance summary from the order sync response. */
function financeNote(result) {
  const fin = result?.follow_on_finance;
  if (!fin?.run) return "";
  return fin.ok ? " Finance synced after orders." : " Finance sync failed (orders kept; retries on the next run).";
}

export function wireEbayOrderSync({ buttonEl, setStatus, onSynced } = {}) {
  if (!buttonEl) return;

  buttonEl.addEventListener("click", async () => {
    const original = buttonEl.textContent;
    buttonEl.disabled = true;
    buttonEl.textContent = "Syncing…";
    setStatus?.("Pulling eBay orders from Fulfillment API…");

    try {
      const result = await syncEbayOrders({ daysBack: 30 });
      const matchNote = Number.isFinite(result.matched) || Number.isFinite(result.unmatched)
        ? ` · ${result.matched ?? 0} matched, ${result.unmatched ?? 0} unmatched`
        : "";
      setStatus?.(
        `eBay sync done: ${result.synced ?? 0} new, ${result.updated ?? 0} updated` +
          (result.variantsRepaired ? `, ${result.variantsRepaired} variants fixed` : "") +
          ` (${result.skipped ?? 0} skipped).${matchNote}${financeNote(result)} ${EBAY_SYNC_SCHEDULE_NOTE}`,
      );
      onSynced?.(result);
    } catch (err) {
      console.error(err);
      setStatus?.(`eBay sync failed: ${err?.message || err}`, true);
    } finally {
      buttonEl.disabled = false;
      buttonEl.textContent = original;
    }
  });
}
