// Selftest for supabase/functions/_shared/ebayEpsUpload.ts (mocked fetch, no network).
import assert from "node:assert/strict";
import {
  isEpsImageUrl,
  uploadUrlToEps,
  ensureEpsImageUrls,
  needsEpsUpload,
  EPS_CREATE_FROM_URL,
} from "../../supabase/functions/_shared/ebayEpsUpload.ts";

let passed = 0;
const failures = [];
async function t(name, fn) {
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push(name + ": " + (e && e.message ? e.message : String(e)));
  }
}

const EPS_A = "https://i.ebayimg.com/00/s/MTAyNFgxMDI0/z/aaa/$_57.JPG?set_id=8800005007";
const EPS_B = "https://i.ebayimg.com/00/s/MTAyNFgxMDI0/z/bbb/$_57.JPG?set_id=8800005007";
const SRC_1 = "https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/one.jpg";
const SRC_2 = "https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/two.jpg";

function mockFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, init, body });
    return handler(body.imageUrl, calls.length);
  };
  fn.calls = calls;
  return fn;
}
const ok = (eps) => new Response(JSON.stringify({ imageUrl: eps, expirationDate: "2027-01-24T00:00:00Z" }), { status: 201 });

await t("isEpsImageUrl true for i.ebayimg.com", () => assert.equal(isEpsImageUrl(EPS_A), true));
await t("isEpsImageUrl true for other ebayimg hosts", () => {
  assert.equal(isEpsImageUrl("https://ebayimg.com/x.jpg"), true);
  assert.equal(isEpsImageUrl("https://thumbs.ebaystatic.com/x.jpg") === false, true);
  assert.equal(isEpsImageUrl("HTTPS://I.EBAYIMG.COM/x.jpg"), true);
});
await t("isEpsImageUrl false for external / lookalike / invalid", () => {
  assert.equal(isEpsImageUrl(SRC_1), false);
  assert.equal(isEpsImageUrl("https://i.ebayimg.com.evil.example/x.jpg"), false);
  assert.equal(isEpsImageUrl("https://notebayimg.com/x.jpg"), false);
  assert.equal(isEpsImageUrl("not a url"), false);
  assert.equal(isEpsImageUrl(""), false);
});

await t("uploadUrlToEps posts imageUrl with bearer token and returns EPS url", async () => {
  const f = mockFetch(() => ok(EPS_A));
  const got = await uploadUrlToEps("tok123", SRC_1, { fetchImpl: f });
  assert.equal(got, EPS_A);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, EPS_CREATE_FROM_URL);
  assert.equal(f.calls[0].init.method, "POST");
  assert.equal(f.calls[0].init.headers.Authorization, "Bearer tok123");
  assert.deepEqual(f.calls[0].body, { imageUrl: SRC_1 });
});

await t("uploadUrlToEps passes EPS url through without fetch", async () => {
  const f = mockFetch(() => ok(EPS_B));
  assert.equal(await uploadUrlToEps("tok", EPS_A, { fetchImpl: f }), EPS_A);
  assert.equal(f.calls.length, 0);
});

await t("ensureEpsImageUrls maps mixed list, preserves order, passes EPS through", async () => {
  const f = mockFetch((src) => ok(src === SRC_1 ? EPS_A : EPS_B));
  const got = await ensureEpsImageUrls("tok", [SRC_1, EPS_B, SRC_2], { fetchImpl: f });
  assert.deepEqual(got, [EPS_A, EPS_B, EPS_B]);
  assert.equal(f.calls.length, 2);
});

await t("ensureEpsImageUrls dedupes repeated source URLs in one batch", async () => {
  const f = mockFetch(() => ok(EPS_A));
  const got = await ensureEpsImageUrls("tok", [SRC_1, SRC_1, SRC_1], { fetchImpl: f });
  assert.deepEqual(got, [EPS_A, EPS_A, EPS_A]);
  assert.equal(f.calls.length, 1);
});

await t("ensureEpsImageUrls shares cache across calls when provided", async () => {
  const f = mockFetch(() => ok(EPS_A));
  const cache = new Map();
  await ensureEpsImageUrls("tok", [SRC_1], { fetchImpl: f, cache });
  await ensureEpsImageUrls("tok", [SRC_1], { fetchImpl: f, cache });
  assert.equal(f.calls.length, 1);
});

await t("ensureEpsImageUrls all-EPS list makes no calls", async () => {
  const f = mockFetch(() => ok(EPS_A));
  assert.deepEqual(await ensureEpsImageUrls("tok", [EPS_A, EPS_B], { fetchImpl: f }), [EPS_A, EPS_B]);
  assert.equal(f.calls.length, 0);
});

await t("ensureEpsImageUrls non-array returns []", async () => {
  assert.deepEqual(await ensureEpsImageUrls("tok", undefined), []);
});

await t("HTTP error throws with status and source url", async () => {
  const f = mockFetch(() => new Response(JSON.stringify({ errors: [{ errorId: 190204 }] }), { status: 400 }));
  await assert.rejects(
    () => ensureEpsImageUrls("tok", [EPS_A, SRC_1], { fetchImpl: f }),
    (e) => e.name === "EpsUploadError" && e.status === 400 && e.sourceUrl === SRC_1 && /190204/.test(e.message),
  );
});

await t("success without i.ebayimg.com URL throws", async () => {
  const f = mockFetch(() => new Response(JSON.stringify({ imageUrl: "https://example.com/x.jpg" }), { status: 201 }));
  await assert.rejects(() => uploadUrlToEps("tok", SRC_1, { fetchImpl: f }), /no i\.ebayimg\.com URL/);
});

await t("network failure throws EpsUploadError", async () => {
  const f = async () => { throw new Error("boom"); };
  await assert.rejects(() => uploadUrlToEps("tok", SRC_1, { fetchImpl: f }), (e) => e.name === "EpsUploadError" && /boom/.test(e.message));
});

await t("non-HTTPS source rejected without fetch", async () => {
  const f = mockFetch(() => ok(EPS_A));
  await assert.rejects(() => uploadUrlToEps("tok", "http://example.com/x.jpg", { fetchImpl: f }), /HTTPS/);
  assert.equal(f.calls.length, 0);
});

await t("needsEpsUpload", () => {
  assert.equal(needsEpsUpload([EPS_A, SRC_1]), true);
  assert.equal(needsEpsUpload([EPS_A, EPS_B]), false);
  assert.equal(needsEpsUpload([]), false);
  assert.equal(needsEpsUpload(null), false);
});

const total = passed + failures.length;
if (failures.length) {
  console.log("FAIL " + passed + "/" + total);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}
console.log("PASS " + passed + "/" + total + " ebay-eps-upload selftest");
