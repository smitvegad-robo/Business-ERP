import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DIVISION,
  DIVISION_OPTIONS,
  getDivisionLabel,
  getDivisionOptionsForValue,
  resolveDefaultDivision,
} from './divisions';
import {
  isLanguageCode,
  LANGUAGE_OPTIONS,
  TRANSLATIONS,
  translate,
  type TranslationKey,
} from './i18n';
import { formatBillTimingLabel, formatDisplayDate } from './billingLogic';

test('DIVISION_OPTIONS contains the exact 5 requested business divisions', () => {
  assert.deepEqual([...DIVISION_OPTIONS], [
    'RO Filter',
    'Gas Geyser',
    'Soda Machine',
    'Tea Machine',
    'Domestic Flour Mill',
  ]);
  assert.equal(DEFAULT_DIVISION, 'RO Filter');
});

test('getDivisionOptionsForValue returns 5 standard options and preserves legacy custom values', () => {
  assert.deepEqual(getDivisionOptionsForValue('Gas Geyser'), [...DIVISION_OPTIONS]);
  assert.deepEqual(getDivisionOptionsForValue(''), [...DIVISION_OPTIONS]);

  const withLegacy = getDivisionOptionsForValue('R.O Division');
  assert.equal(withLegacy.length, 6);
  assert.equal(withLegacy[5], 'R.O Division');
});

test('resolveDefaultDivision uses valid standard division or falls back to RO Filter', () => {
  assert.equal(resolveDefaultDivision('Tea Machine'), 'Tea Machine');
  assert.equal(resolveDefaultDivision('Domestic Flour Mill'), 'Domestic Flour Mill');
  assert.equal(resolveDefaultDivision('R.O Division'), 'RO Filter');
  assert.equal(resolveDefaultDivision(''), 'RO Filter');
  assert.equal(resolveDefaultDivision(undefined), 'RO Filter');
});

test('getDivisionLabel returns pure Hindi and Gujarati labels without stray Latin text', () => {
  for (const div of DIVISION_OPTIONS) {
    assert.equal(getDivisionLabel(div, 'en'), div);
    const hiLabel = getDivisionLabel(div, 'hi');
    const guLabel = getDivisionLabel(div, 'gu');
    assert.notEqual(hiLabel, div);
    assert.notEqual(guLabel, div);
    assert.equal(/[A-Za-z]/.test(hiLabel), false, `Expected pure Hindi for ${div}, got ${hiLabel}`);
    assert.equal(/[A-Za-z]/.test(guLabel), false, `Expected pure Gujarati for ${div}, got ${guLabel}`);
  }
  assert.equal(getDivisionLabel('Legacy Division', 'gu'), 'Legacy Division');
});

test('formatDisplayDate localizes dates into Hindi and Gujarati when language is passed', () => {
  const enDate = formatDisplayDate('2026-12-11', 'en');
  const hiDate = formatDisplayDate('2026-12-11', 'hi');
  const guDate = formatDisplayDate('2026-12-11', 'gu');
  assert.ok(enDate.includes('2026'));
  assert.notEqual(hiDate, enDate);
  assert.notEqual(guDate, enDate);
});

test('formatBillTimingLabel localizes overdue and upcoming timing strings into Hindi and Gujarati', () => {
  const overdue = { urgency: 'overdue' as const, daysOverdue: 9, daysUntilDue: -9, label: '9d overdue' };
  const dueSoon = { urgency: 'due_soon' as const, daysOverdue: 0, daysUntilDue: 2, label: 'Due in 2d' };
  const dueToday = { urgency: 'due_today' as const, daysOverdue: 0, daysUntilDue: 0, label: 'Due today' };

  assert.equal(formatBillTimingLabel(overdue, 'en'), '9d overdue');
  assert.equal(formatBillTimingLabel(overdue, 'hi'), '9 दिन अतिदेय');
  assert.equal(formatBillTimingLabel(overdue, 'gu'), '9 દિવસ મુદતવીતી');

  assert.equal(formatBillTimingLabel(dueSoon, 'hi'), '2 दिन में देय');
  assert.equal(formatBillTimingLabel(dueSoon, 'gu'), '2 દિવસમાં મુદત');

  assert.equal(formatBillTimingLabel(dueToday, 'hi'), 'आज देय');
  assert.equal(formatBillTimingLabel(dueToday, 'gu'), 'આજે મુદત');
});

test('i18n defines English, Hindi, and Gujarati with 100% key parity and non-empty strings', () => {
  assert.deepEqual(
    LANGUAGE_OPTIONS.map((o) => o.code),
    ['en', 'hi', 'gu']
  );
  assert.equal(isLanguageCode('en'), true);
  assert.equal(isLanguageCode('hi'), true);
  assert.equal(isLanguageCode('gu'), true);
  assert.equal(isLanguageCode('fr'), false);

  const enKeys = Object.keys(TRANSLATIONS.en) as TranslationKey[];
  assert.ok(enKeys.length > 120);

  for (const lang of ['en', 'hi', 'gu'] as const) {
    const langKeys = Object.keys(TRANSLATIONS[lang]);
    assert.deepEqual(langKeys.sort(), [...enKeys].sort());
    for (const key of enKeys) {
      const value = translate(lang, key);
      assert.equal(typeof value, 'string');
      assert.ok(value.trim().length > 0, `Empty translation for ${lang}.${key}`);
    }
  }
});
