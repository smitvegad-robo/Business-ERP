import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCacheKey,
  chunkTextsForBatch,
  clearInMemoryTranslationCache,
  flushPendingQueue,
  getCachedTranslation,
  requestDynamicTranslation,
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

test('requestDynamicTranslation falls back to public HTTPS + offline Hinglish translation when /api/translate returns 404 (mobile APK / GitHub Pages)', async () => {
  clearInMemoryTranslationCache();
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.includes('/api/translate')) {
      return new Response('Not Found', { status: 404 });
    }
    if (url.includes('translate.googleapis.com')) {
      // Simulate Google Translate returning partial Gujarati with leftover Latin HP
      return new Response(
        JSON.stringify([
          [['ઘંટી કામ કરતી નથી [[7492]] ગીઝર બળી ગયું છે 10 લિટર ગીઝર જોઈએ છે HP', 'source']],
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    requestDynamicTranslation('gu', 'Ghanti not working');
    requestDynamicTranslation('gu', 'Geyser bali gayu chhe 10 ltr geyser joye chhe HP');
    flushPendingQueue('gu');

    await new Promise((r) => setTimeout(r, 40));

    const tr1 = getCachedTranslation('gu', 'Ghanti not working');
    const tr2 = getCachedTranslation('gu', 'Geyser bali gayu chhe 10 ltr geyser joye chhe HP');
    assert.ok(tr1 && tr1.includes('ઘંટી'));
    assert.ok(tr2 && tr2.includes('ગીઝર') && tr2.includes('એચપી'));
    assert.equal(/[A-Za-z]/.test(tr2 || ''), false);
    assert.ok(calledUrls.some((u) => u.includes('/api/translate')));
    assert.ok(calledUrls.some((u) => u.includes('translate.googleapis.com')));
  } finally {
    globalThis.fetch = originalFetch;
    clearInMemoryTranslationCache();
  }
});

test('requestDynamicTranslation falls back to offline translator immediately when all network requests fail (offline APK)', async () => {
  clearInMemoryTranslationCache();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () => {
    throw new Error('Network unreachable');
  }) as typeof fetch;

  try {
    requestDynamicTranslation('gu', 'Kanti bhai');
    requestDynamicTranslation('gu', '103 lake view hights, dabholi gam, opp. sarjan hights');
    flushPendingQueue('gu');

    await new Promise((r) => setTimeout(r, 40));

    const name = getCachedTranslation('gu', 'Kanti bhai');
    const addr = getCachedTranslation('gu', '103 lake view hights, dabholi gam, opp. sarjan hights');
    assert.ok(name && name.includes('ભાઈ'));
    assert.equal(/[A-Za-z]/.test(name || ''), false);
    assert.ok(addr && addr.includes('ડભોલી ગામ'));
    assert.equal(/[A-Za-z]/.test(addr || ''), false);
  } finally {
    globalThis.fetch = originalFetch;
    clearInMemoryTranslationCache();
  }
});
