/** Final Amazon listing-write guard. The KK website does not use this check. */
type EnvHost = {
  Deno?: { env?: { get(name: string): string | undefined } };
  process?: { env?: Record<string, string | undefined> };
};

function env(name: string): string | undefined {
  const host = globalThis as unknown as EnvHost;
  return host.Deno?.env?.get(name) ?? host.process?.env?.[name];
}

function relatedSkus(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) relatedSkus(item, out);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if ((key === "parent_sku" || key === "child_sku") && typeof child === "string" && child.trim()) {
      out.add(child.trim());
    } else {
      relatedSkus(child, out);
    }
  }
}

/** Returns a refusal before any Amazon PUT or PATCH; unreadable state refuses. */
export async function checkAmazonMarketplaceBlock(
  sellerSku: string,
  payload?: unknown,
): Promise<{ ok: false; error: string; hint: string } | null> {
  const unavailable = {
    ok: false as const,
    error: "marketplace_do_not_list_lookup_failed",
    hint: "Could not verify the marketplace block; Amazon write refused.",
  };
  try {
    const base = env("SUPABASE_URL");
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    if (!base || !key) return unavailable;
    const skus = new Set<string>([String(sellerSku ?? "").trim()]);
    relatedSkus(payload, skus);
    const response = await fetch(base.replace(/\/+$/, "") + "/rest/v1/rpc/amazon_marketplace_block", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_skus: [...skus] }),
    });
    if (!response.ok) return unavailable;
    const blocked: unknown = await response.json();
    if (blocked === null) return null;
    if (typeof blocked === "string" && blocked) {
      return {
        ok: false,
        error: "marketplace_do_not_list",
        hint: blocked + " is blocked from all marketplaces; it may remain on the KK website.",
      };
    }
    return unavailable;
  } catch {
    return unavailable;
  }
}
