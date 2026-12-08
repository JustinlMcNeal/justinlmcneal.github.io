/** Shared eBay do-not-list checks. Products with ebay_do_not_list=true must never be auto-pushed or relisted. */

export async function loadEbayDoNotListProductIds(
  // deno-lint-ignore no-explicit-any
  client: any,
  productIds: string[] = [],
): Promise<Set<string>> {
  const ids = [...new Set(productIds.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!ids.length) return new Set();
  const { data, error } = await client
    .from("products")
    .select("id")
    .in("id", ids)
    .eq("ebay_do_not_list", true);
  if (error) {
    console.warn("[ebayDoNotList] lookup failed:", error.message);
    return new Set();
  }
  return new Set((data || []).map((row: { id: string }) => String(row.id)));
}

export async function isEbayDoNotListProduct(
  // deno-lint-ignore no-explicit-any
  client: any,
  productId: string,
): Promise<boolean> {
  const id = String(productId || "").trim();
  if (!id) return false;
  const flagged = await loadEbayDoNotListProductIds(client, [id]);
  return flagged.has(id);
}

export async function isEbayDoNotListProductCode(
  // deno-lint-ignore no-explicit-any
  client: any,
  productCode: string,
): Promise<boolean> {
  const code = String(productCode || "").trim();
  if (!code) return false;
  const { data, error } = await client
    .from("products")
    .select("id")
    .eq("code", code)
    .eq("ebay_do_not_list", true)
    .maybeSingle();
  if (error) {
    console.warn("[ebayDoNotList] code lookup failed:", error.message);
    return false;
  }
  return Boolean(data?.id);
}
