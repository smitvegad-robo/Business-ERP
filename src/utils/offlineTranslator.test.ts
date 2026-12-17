import test from 'node:test';
import assert from 'node:assert/strict';
import { translateOffline, translateRemainingLatin, transliterateWord } from './offlineTranslator';

test('translateOffline translates Hinglish/Gujlish complaints & customer names to Gujarati accurately', () => {
  const name1 = translateOffline('gu', 'Kanti bhai');
  assert.equal(/[A-Za-z]/.test(name1), false);
  assert.match(name1, /કાંતિ.*ભાઈ/);

  const name2 = translateOffline('gu', 'Rakesh bhai');
  assert.equal(/[A-Za-z]/.test(name2), false);
  assert.match(name2, /રાકેશ.*ભાઈ/);

  const address = translateOffline('gu', '103 lake view hights, dabholi gam, opp. sarjan hights');
  assert.equal(/[A-Za-z]/.test(address), false);
  assert.ok(address.includes('103'));
  assert.ok(address.includes('લેક વ્યુ'));
  assert.ok(address.includes('ડભોલી ગામ'));
  assert.ok(address.includes('સર્જન'));

  const complaint1 = translateOffline('gu', 'Ghanti not working');
  assert.equal(complaint1, 'ઘંટી ચાલતી નથી');

  const complaint2 = translateOffline('gu', 'Geyser bali gayu chhe 10 ltr geyser joye chhe HP');
  assert.equal(/[A-Za-z]/.test(complaint2), false);
  assert.equal(complaint2, 'ગીઝર બળી ગયું છે 10 લીટર ગીઝર જોઈએ છે એચપી');
});

test('translateOffline translates Hinglish/Gujlish complaints to Hindi accurately', () => {
  assert.equal(translateOffline('hi', 'Ghanti not working'), 'चक्की काम नहीं कर रहा है');
  const complaint2 = translateOffline('hi', 'Geyser bali gayu chhe 10 ltr geyser joye chhe HP');
  assert.equal(/[A-Za-z]/.test(complaint2), false);
  assert.equal(complaint2, 'गीज़र जल गया है 10 लीटर गीज़र चाहिए एचपी');
});

test('translateRemainingLatin preserves protected tokens like ticket IDs, emails, and URLs', () => {
  const mixed = translateRemainingLatin('gu', 'Ticket CMP-102 for Kanti bhai (test@example.com)');
  assert.ok(mixed.includes('CMP-102'));
  assert.ok(mixed.includes('test@example.com'));
  assert.ok(mixed.includes('ભાઈ'));
});

test('transliterateWord handles uppercase short acronyms and proper names cleanly', () => {
  assert.equal(transliterateWord('HP', 'gu'), 'એચપી');
  assert.equal(transliterateWord('HP', 'hi'), 'एचपी');
  assert.equal(transliterateWord('Bhautik', 'gu'), 'ભૌતિક');
});
