import type { LanguageCode } from '../types/erp';

export const DIVISION_OPTIONS = [
  'RO Filter',
  'Gas Geyser',
  'Soda Machine',
  'Tea Machine',
  'Domestic Flour Mill',
] as const;

export type StandardDivision = (typeof DIVISION_OPTIONS)[number];

export const DEFAULT_DIVISION: StandardDivision = 'RO Filter';

const DIVISION_LABELS: Record<LanguageCode, Record<StandardDivision, string>> = {
  en: {
    'RO Filter': 'RO Filter',
    'Gas Geyser': 'Gas Geyser',
    'Soda Machine': 'Soda Machine',
    'Tea Machine': 'Tea Machine',
    'Domestic Flour Mill': 'Domestic Flour Mill',
  },
  hi: {
    'RO Filter': 'आरओ फ़िल्टर',
    'Gas Geyser': 'गैस गीज़र',
    'Soda Machine': 'सोडा मशीन',
    'Tea Machine': 'चाय मशीन',
    'Domestic Flour Mill': 'घरेलू आटा चक्की',
  },
  gu: {
    'RO Filter': 'આરઓ ફિલ્ટર',
    'Gas Geyser': 'ગેસ ગીઝર',
    'Soda Machine': 'સોડા મશીન',
    'Tea Machine': 'ચા મશીન',
    'Domestic Flour Mill': 'ઘરેલું ઘંટી',
  },
};

export function isStandardDivision(value: string): value is StandardDivision {
  return (DIVISION_OPTIONS as readonly string[]).includes(value);
}

/**
 * Returns the canonical default division for newly created forms.
 * Falls back to 'RO Filter' if the stored organization default is empty or legacy.
 */
export function resolveDefaultDivision(orgDefault?: string | null): string {
  const trimmed = (orgDefault || '').trim();
  if (trimmed && isStandardDivision(trimmed)) {
    return trimmed;
  }
  return DEFAULT_DIVISION;
}

/**
 * Returns the 5 standard divisions for dropdowns, plus preserves an existing legacy
 * value if editing an older record so no saved data is silently overwritten.
 */
export function getDivisionOptionsForValue(currentValue?: string | null): string[] {
  const trimmed = (currentValue || '').trim();
  const list: string[] = [...DIVISION_OPTIONS];
  if (trimmed && !list.includes(trimmed)) {
    list.push(trimmed);
  }
  return list;
}

/**
 * Localized display label for a division while keeping the canonical stored value intact.
 */
export function getDivisionLabel(division: string, lang: LanguageCode): string {
  const trimmed = (division || '').trim();
  if (isStandardDivision(trimmed)) {
    return DIVISION_LABELS[lang][trimmed];
  }
  return trimmed;
}
