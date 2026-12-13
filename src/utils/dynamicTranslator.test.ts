import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCacheKey,
  chunkTextsForBatch,
  clearInMemoryTranslationCache,
  getCachedTranslation,
  setCachedTranslation,
  shouldSkipTranslation,
} from './dynamicTranslator';

test('shouldSkipTranslation skips empty strings, numbers, phone numbers, currency, emails, and ticket codes', () => {
  assert.equal(shouldSkipTranslation(''), true);
  assert.equal(shouldSkipTranslation('   '), true);
  assert.equal(shouldSkipTranslation('87804 24960'), true);
  assert.equal(shouldSkipTranslation('+91 98790 61234'), true);
  assert.equal(shouldSkipTranslation('₹1,250.00'), true);
  assert.equal(shouldSkipTranslation('—'), true);
  assert.equal(shouldSkipTranslation('CMP-103'), true);
  assert.equal(shouldSkipTranslation('INV-2026-1001'), true);
  assert.equal(shouldSkipTranslation('RO-MEM-75'), true);
  assert.equal(shouldSkipTranslation('smitkvegad@gmail.com'), true);
});

test('shouldSkipTranslation allows customer names, addresses, complaints, and item descriptions', () => {
  assert.equal(shouldSkipTranslation('Jitubhai jain'), false);
  assert.equal(shouldSkipTranslation('Katargam, Surat'), false);
  assert.equal(shouldSkipTranslation('12, Yogi Chowk, Varachha Road, Surat'), false);
  assert.equal(
    shouldSkipTranslation('Water leaking slowly from RO pre-filter housing after tank fills up.'),
    false
  );
  assert.equal(shouldSkipTranslation('Rohan Patel'), false);
  assert.equal(shouldSkipTranslation('RO Membrane 75 GPD'), false);
});

test('chunkTextsForBatch splits batches without dropping or reordering entries', () => {
  const input = Array.from({ length: 125 }, (_, i) => `item-${i}`);
  const chunks = chunkTextsForBatch(input, 50);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 50);
  assert.equal(chunks[1].length, 50);
  assert.equal(chunks[2].length, 25);
  assert.deepEqual(chunks.flat(), input);
});

test('in-memory translation cache stores and retrieves per-language entries cleanly', () => {
  clearInMemoryTranslationCache();
  assert.equal(buildCacheKey('hi', 'Katargam, Surat'), 'hi:Katargam, Surat');
  assert.equal(getCachedTranslation('en', 'Katargam, Surat'), 'Katargam, Surat');
  assert.equal(getCachedTranslation('hi', 'Katargam, Surat'), null);

  setCachedTranslation('hi', 'Katargam, Surat', 'कतारगाम, सूरत');
  setCachedTranslation('gu', 'Katargam, Surat', 'કતારગામ, સુરત');

  assert.equal(getCachedTranslation('hi', 'Katargam, Surat'), 'कतारगाम, सूरत');
  assert.equal(getCachedTranslation('gu', 'Katargam, Surat'), 'કતારગામ, સુરત');

  clearInMemoryTranslationCache();
  assert.equal(getCachedTranslation('hi', 'Katargam, Surat'), null);
});
