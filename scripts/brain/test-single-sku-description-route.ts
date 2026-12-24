#!/usr/bin/env node
// Single-SKU description routing self-test (2026-12-23). Pure, no network.
// Run: node scripts/brain/test-single-sku-description-route.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SH = join(ROOT, 'supabase', 'functions', '_shared');
const R = await import(pathToFileURL(join(SH, 'ebaySingleSkuDescription.ts')).href);
const T = await import(pathToFileURL(join(SH, 'ebayDescriptionTheme.ts')).href);
const A = await import(pathToFileURL(join(SH, 'brainListingAct.ts')).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error('assertion false'); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.message ? e.message : e)); }
}

const themed = T.renderKarryKrazeEbayDescription({
  headline: 'Brotherhood of Knights Crusader Commemorative Coin',
  highlights: Array.from({ length: 60 }, (_, i) => 'Highlight line ' + i + ' describing the double-sided relief detail and finish of the coin'),
  specs: [{ label: 'Weight', value: '35g' }, { label: 'Size', value: '40mm x 3mm' }],
  storeUrl: T.KK_EBAY_STORE_URL,
});

check('themed fixture is Karry Kraze themed and over 4000 chars', () => {
  assert.ok(T.isKarryKrazeThemed(themed));
  assert.ok(themed.length > 4000, 'len ' + themed.length);
});
check('>4000 themed HTML routes to offer.listingDescription', () => {
  assert.equal(R.needsOfferListingDescription(themed), true);
});
check('short themed HTML (<=4000) also routes to offer.listingDescription', () => {
  const small = '<div ' + R.KK_THEME_MARKER + '><p>Short themed</p></div>';
  assert.ok(small.length <= 4000);
  assert.equal(R.needsOfferListingDescription(small), true);
});
check('short plain <=4000 description keeps old behavior (no routing)', () => {
  assert.equal(R.needsOfferListingDescription('Plain short description.'), false);
  assert.equal(R.needsOfferListingDescription('<p>Legacy html</p>'), false);
  assert.equal(R.needsOfferListingDescription('x'.repeat(4000)), false);
});
check('plain >4000 description routes', () => {
  assert.equal(R.needsOfferListingDescription('x'.repeat(4001)), true);
});
check('product.description summary is plain text, non-empty, <=4000, no tags', () => {
  const sum = R.plainDescriptionSummary(themed, 'Coin');
  assert.ok(sum.length > 0 && sum.length <= 4000, 'len ' + sum.length);
  assert.ok(!/[<>]/.test(sum), 'contains tag chars');
  assert.ok(sum.includes('Brotherhood of Knights'), sum.slice(0, 80));
});
check('summary never ends mid-tag and cuts at a word boundary', () => {
  const long = '<div>' + Array.from({ length: 2000 }, (_, i) => '<span>word' + i + '</span> ').join('') + '<b';
  const sum = R.plainDescriptionSummary(long, 'x');
  assert.ok(sum.length <= 4000);
  assert.ok(!/[<>]/.test(sum));
  assert.ok(/word\d+$/.test(sum), sum.slice(-20));
});
check('summary falls back when HTML has no text', () => {
  assert.equal(R.plainDescriptionSummary('<div><img src="x"></div>', 'Fallback Title'), 'Fallback Title');
  assert.equal(R.plainDescriptionSummary('', ''), 'See item description.');
});

const liveItem = { success: true, item: { product: { title: 'Coin', description: 'Plain summary' }, availability: { shipToLocationAvailability: { quantity: 15 } } } };
check('readLiveListing prefers offer listingDescription when present', () => {
  const r = A.readLiveListing({ ...liveItem, listingDescription: themed }, 'ebay_description');
  assert.equal(r.ok, true);
  assert.equal(r.beforeText, themed.trim());
});
check('readLiveListing falls back to product.description without listingDescription', () => {
  const r = A.readLiveListing(liveItem, 'ebay_description');
  assert.equal(r.beforeText, 'Plain summary');
  const r2 = A.readLiveListing({ ...liveItem, listingDescription: '  ' }, 'ebay_description');
  assert.equal(r2.beforeText, 'Plain summary');
});
check('readLiveListing title lever ignores listingDescription', () => {
  const r = A.readLiveListing({ ...liveItem, listingDescription: themed }, 'ebay_title');
  assert.equal(r.beforeText, 'Coin');
});

const src = readFileSync(join(ROOT, 'supabase', 'functions', 'ebay-manage-listing', 'index.ts'), 'utf8');
check('ebay-manage-listing routes long/themed descriptions and caps product.description', () => {
  assert.ok(src.includes('needsOfferListingDescription(requestedDescription)'));
  assert.ok(src.includes('plainDescriptionSummary(descCandidate'));
  assert.ok(src.includes('writeOfferListingDescription(accessToken, o, requestedDescription)'));
});
check('ebay-manage-listing get_item exposes offer listingDescription; create_offer/update_offer accept it', () => {
  assert.ok(src.includes('listingDescription: offerListingDescription'));
  assert.equal((src.match(/offer\.listingDescription = listingDescription;/g) || []).length, 1);
  assert.equal((src.match(/updatedOffer\.listingDescription = listingDescription;/g) || []).length, 1);
});

console.log((failed ? 'FAILED' : 'PASSED') + ' ' + passed + '/' + (passed + failed));
process.exit(failed ? 1 : 0);
