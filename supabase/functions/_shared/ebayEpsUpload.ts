// ebayEpsUpload - copy external listing images into eBay Picture Services (EPS).
// Multi-variation listings do not get external image URLs copied to EPS by eBay, so eBay search
// falls back to stockimage1.jpg. Storing https://i.ebayimg.com/... URLs avoids that.
// Uses the Commerce Media API createImageFromUrl (works with the existing sell.inventory user token).

export const EPS_CREATE_FROM_URL = "https://apim.ebay.com/commerce/media/v1_beta/image/create_image_from_url";

export type EpsFetch = (input: string, init?: RequestInit) => Promise<Response>;

export type EpsUploadOptions = {
  /** Shared across one batch so repeated source URLs are uploaded once. */
  cache?: Map<string, string>;
  fetchImpl?: EpsFetch;
};

export class EpsUploadError extends Error {
  sourceUrl: string;
  status: number | null;
  constructor(message: string, sourceUrl: string, status: number | null = null) {
    super(message);
    this.name = "EpsUploadError";
    this.sourceUrl = sourceUrl;
    this.status = status;
  }
}

/** True when the URL is already hosted by eBay Picture Services (*.ebayimg.com). */
export function isEpsImageUrl(url: string): boolean {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return host === "ebayimg.com" || host.endsWith(".ebayimg.com");
  } catch {
    return false;
  }
}

function shortDetail(data: unknown): string {
  let s = "";
  try {
    s = typeof data === "string" ? data : JSON.stringify(data);
  } catch {
    s = String(data);
  }
  return (s || "").slice(0, 400);
}

/** Upload one external HTTPS image URL to EPS and return its i.ebayimg.com URL. Throws EpsUploadError. */
export async function uploadUrlToEps(token: string, url: string, opts: EpsUploadOptions = {}): Promise<string> {
  const src = typeof url === "string" ? url.trim() : "";
  if (!src) throw new EpsUploadError("EPS upload failed: empty image URL", src);
  if (isEpsImageUrl(src)) return src;
  const cached = opts.cache?.get(src);
  if (cached) return cached;
  if (!/^https:\/\//i.test(src)) {
    throw new EpsUploadError("EPS upload failed: image URL must be HTTPS (" + src + ")", src);
  }
  const doFetch = opts.fetchImpl ?? fetch;
  let resp: Response;
  try {
    resp = await doFetch(EPS_CREATE_FROM_URL, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ imageUrl: src }),
    });
  } catch (e) {
    throw new EpsUploadError("EPS upload failed for " + src + ": " + (e instanceof Error ? e.message : String(e)), src);
  }
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!resp.ok) {
    throw new EpsUploadError("EPS upload failed (" + resp.status + ") for " + src + ": " + shortDetail(data), src, resp.status);
  }
  const eps = typeof data.imageUrl === "string" ? data.imageUrl.trim() : "";
  if (!isEpsImageUrl(eps)) {
    throw new EpsUploadError("EPS upload returned no i.ebayimg.com URL for " + src + ": " + shortDetail(data), src, resp.status);
  }
  opts.cache?.set(src, eps);
  return eps;
}

/**
 * Map image URLs so every non-EPS URL is uploaded to EPS; EPS URLs pass through unchanged.
 * Order is preserved. Repeated source URLs are uploaded once per batch.
 * Throws EpsUploadError on the first failure (never silently drops an image).
 */
export async function ensureEpsImageUrls(token: string, urls: unknown, opts: EpsUploadOptions = {}): Promise<string[]> {
  if (!Array.isArray(urls)) return [];
  const cache = opts.cache ?? new Map<string, string>();
  const out: string[] = [];
  for (const u of urls) {
    if (typeof u !== "string" || !u.trim()) continue;
    out.push(await uploadUrlToEps(token, u, { ...opts, cache }));
  }
  return out;
}

/** True when any URL in the list is a non-empty string not hosted on EPS. */
export function needsEpsUpload(urls: unknown): boolean {
  return Array.isArray(urls) && urls.some((u) => typeof u === "string" && u.trim() !== "" && !isEpsImageUrl(u));
}
