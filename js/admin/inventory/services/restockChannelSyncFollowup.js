/**
 * Best-effort channel sync after component restock (Phase 10AC).
 * Syncs the component and live virtual parents via existing push path.
 */

import { runChannelSyncForVariant } from "./channelSyncForVariant.js";
import { showInventoryToast } from "../events.js";

/**
 * @param {Object} params
 * @param {string} params.componentVariantId
 * @param {number|null|undefined} [params.stockAfter]
 * @param {string|null|undefined} [params.restockActionId]
 * @param {string|null|undefined} [params.ledgerId]
 * @returns {Promise<{ ok: boolean, messages: string[] }>}
 */
export async function runRestockChannelSyncFollowup({
  componentVariantId,
  stockAfter = null,
  restockActionId = null,
  ledgerId = null,
}) {
  const id = String(componentVariantId || "").trim();
  const messages = [];
  if (!id) return { ok: false, messages: ["Missing component variant for channel sync."] };

  const syncContext = {
    trigger_source: "bundle_component_restock",
    trigger_reference_type: restockActionId ? "restock_action" : "ledger",
    trigger_reference_id: String(restockActionId || ledgerId || id),
    orchestration_id: `restock:${restockActionId || ledgerId || id}`,
  };

  try {
    const result = await runChannelSyncForVariant({
      variantId: id,
      stockAfter: stockAfter == null ? null : Number(stockAfter),
      syncContext,
    });
    for (const w of result.warnings || []) messages.push(w);
    for (const e of result.errors || []) messages.push(e);
    const parentNotes = (result.warnings || []).filter((w) =>
      String(w).includes("virtual bundle parent"),
    );
    if (!parentNotes.length) {
      messages.push("Component channel sync requested after restock.");
    }
    return { ok: (result.errors || []).length === 0, messages };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, messages: [`Post-restock channel sync failed: ${msg}`] };
  }
}

/**
 * Run follow-up sync and surface a short toast (non-fatal).
 * @param {Object} restockResult RPC payload from restock_bundle_component_line
 * @param {string|null} [fallbackComponentVariantId]
 */
export async function notifyRestockChannelSyncFollowup(restockResult, fallbackComponentVariantId = null) {
  const componentVariantId =
    restockResult?.component_variant_id || fallbackComponentVariantId || null;
  if (!componentVariantId) return;

  try {
    const follow = await runRestockChannelSyncFollowup({
      componentVariantId: String(componentVariantId),
      stockAfter: restockResult?.stock_after ?? null,
      restockActionId: restockResult?.audit_id ? String(restockResult.audit_id) : null,
      ledgerId: restockResult?.ledger_id ? String(restockResult.ledger_id) : null,
    });
    const parentMsg = (follow.messages || []).find((m) =>
      String(m).includes("virtual bundle parent"),
    );
    if (parentMsg) showInventoryToast(parentMsg, { variant: "success" });
    else if (!follow.ok) {
      showInventoryToast(follow.messages[0] || "Channel sync follow-up had issues.", {
        variant: "error",
      });
    }
  } catch (syncErr) {
    console.warn("[restock] channel sync follow-up failed:", syncErr);
  }
}
