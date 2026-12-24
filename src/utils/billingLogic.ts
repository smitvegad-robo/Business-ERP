import type {
  Bill,
  BillLineItem,
  BillPaymentRecord,
  BillStatus,
  Complaint,
  CurrencyCode,
  DiscountType,
  LanguageCode,
  Organization,
  PaymentMethod,
  ReminderTone,
} from '../types/erp';

// Verbatim constraints synchronized with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  invoicePrefixPattern: /^[A-Z0-9-]+$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  orgNameMax: 120,
  taxIdMax: 64,
  invoicePrefixMax: 16,
  addressMax: 300,
  paymentInstructionsMax: 500,
  customerNameMax: 120,
  companyMax: 120,
  emailMax: 254,
  phoneMax: 120,
  billNumberMax: 40,
  paymentTermsMax: 40,
  paymentReceivedByMax: 120,
  notesMax: 1000,
  reminderSubjectMax: 160,
  reminderMessageMax: 2000,
  maxLineItems: 50,
  maxPayments: 50,
  maxCarriedBillIds: 50,
  previousPendingBillNumbersMax: 200,
  headerMottoMax: 120,
  mobileNoMax: 80,
  divisionMax: 80,
  termsMax: 1500,
  complaintNumberMax: 40,
  issueDescriptionMax: 1000,
  assignedToMax: 120,
  workDoneMax: 1500,
  maxComplaintParts: 30,
  inventoryNameMax: 120,
  inventorySkuMax: 40,
  inventoryCategoryMax: 80,
  inventoryUnitMax: 24,
  inventoryNotesMax: 500,
} as const;

export const PAYMENT_RECEIVER_PRESETS = ['Smit', 'Antrix', 'Kishorbhai'] as const;
export const MANUAL_RECEIVER_OPTION = '__manual__' as const;

export const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{ value: Exclude<PaymentMethod, ''>; label: string }> = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
] as const;

const PAYMENT_RECEIVER_LABELS: Record<(typeof PAYMENT_RECEIVER_PRESETS)[number], Record<LanguageCode, string>> = {
  Smit: { en: 'Smit', hi: 'स्मित', gu: 'સ્મિત' },
  Antrix: { en: 'Antrix', hi: 'अंतरिक्ष', gu: 'અંતરિક્ષ' },
  Kishorbhai: { en: 'Kishorbhai', hi: 'किशोरभाई', gu: 'કિશોરભાઈ' },
};

const PAYMENT_METHOD_LABELS: Record<Exclude<PaymentMethod, ''>, Record<LanguageCode, string>> = {
  upi: { en: 'UPI', hi: 'यूपीआई', gu: 'યુપીઆઈ' },
  cash: { en: 'Cash', hi: 'नकद', gu: 'રોકડ' },
};

export function normalizePaymentMethod(value: unknown): PaymentMethod {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().toLowerCase();
  if (cleaned === 'upi' || cleaned === 'cash') {
    return cleaned;
  }
  return '';
}

export function matchPresetPaymentReceiver(value: string | null | undefined): string | null {
  const cleaned = (value || '').trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  for (const preset of PAYMENT_RECEIVER_PRESETS) {
    if (preset.toLowerCase() === lower) {
      return preset;
    }
  }
  return null;
}

export function isPresetPaymentReceiver(value: string | null | undefined): boolean {
  return matchPresetPaymentReceiver(value) !== null;
}

export function resolveReceiverSelectValue(value: string | null | undefined): string {
  const cleaned = (value || '').trim();
  if (!cleaned) return '';
  const preset = matchPresetPaymentReceiver(cleaned);
  return preset ?? MANUAL_RECEIVER_OPTION;
}

export function formatPaymentReceiverPresetLabel(value: string, lang: LanguageCode = 'en'): string {
  const preset = matchPresetPaymentReceiver(value) as (typeof PAYMENT_RECEIVER_PRESETS)[number] | null;
  if (!preset) return value;
  return PAYMENT_RECEIVER_LABELS[preset]?.[lang] || preset;
}

export function formatPaymentMethodLabel(
  method: PaymentMethod | string | null | undefined,
  lang: LanguageCode = 'en'
): string {
  const normalized = normalizePaymentMethod(method);
  if (!normalized) return '';
  return PAYMENT_METHOD_LABELS[normalized]?.[lang] || normalized.toUpperCase();
}

export const TECHNICIAN_PRESETS = ['Bhautik bhai', 'Raju bhai'] as const;
export const MANUAL_TECHNICIAN_OPTION = '__manual__' as const;

const TECHNICIAN_LABELS: Record<(typeof TECHNICIAN_PRESETS)[number], Record<LanguageCode, string>> = {
  'Bhautik bhai': { en: 'Bhautik bhai', hi: 'भौतिक भाई', gu: 'ભૌતિક ભાઈ' },
  'Raju bhai': { en: 'Raju bhai', hi: 'राजू भाई', gu: 'રાજુ ભાઈ' },
};

export function matchPresetTechnician(value: string | null | undefined): string | null {
  const cleaned = (value || '').trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  for (const preset of TECHNICIAN_PRESETS) {
    if (preset.toLowerCase() === lower) {
      return preset;
    }
  }
  return null;
}

export function resolveTechnicianSelectValue(value: string | null | undefined): string {
  const cleaned = (value || '').trim();
  if (!cleaned) return '';
  const preset = matchPresetTechnician(cleaned);
  return preset ?? MANUAL_TECHNICIAN_OPTION;
}

export function formatTechnicianPresetLabel(value: string, lang: LanguageCode = 'en'): string {
  const preset = matchPresetTechnician(value) as (typeof TECHNICIAN_PRESETS)[number] | null;
  if (!preset) return value;
  return TECHNICIAN_LABELS[preset]?.[lang] || preset;
}

/**
 * Returns the sanitized list of payment records for a bill. If a legacy bill
 * already has amountPaid > 0 but no payments array yet, synthesizes one legacy
 * entry so payment history stays accurate when viewing or adding further payments.
 */
export function getEffectiveBillPayments(
  bill: Pick<Bill, 'payments' | 'amountPaid' | 'issueDate' | 'paymentReceivedBy' | 'paymentMethod'>
): BillPaymentRecord[] {
  if (Array.isArray(bill.payments) && bill.payments.length > 0) {
    return bill.payments
      .slice(0, SCHEMA_LIMITS.maxPayments)
      .filter((p) => p && Number.isFinite(Number(p.amount)) && Number(p.amount) > 0)
      .map((p, idx) => ({
        id: typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 128) : `pay_${idx + 1}`,
        amount: roundCurrency(Math.max(0, Number(p.amount) || 0)),
        date:
          typeof p.date === 'string' && SCHEMA_LIMITS.datePattern.test(p.date)
            ? p.date
            : SCHEMA_LIMITS.datePattern.test(bill.issueDate)
              ? bill.issueDate
              : getTodayIsoDate(),
        receivedBy: typeof p.receivedBy === 'string' ? p.receivedBy.trim().slice(0, SCHEMA_LIMITS.paymentReceivedByMax) : '',
        paymentMethod: normalizePaymentMethod(p.paymentMethod),
      }));
  }

  if (Number.isFinite(bill.amountPaid) && bill.amountPaid > 0) {
    return [
      {
        id: 'pay_legacy_1',
        amount: roundCurrency(bill.amountPaid),
        date: SCHEMA_LIMITS.datePattern.test(bill.issueDate) ? bill.issueDate : getTodayIsoDate(),
        receivedBy: (bill.paymentReceivedBy || '').trim().slice(0, SCHEMA_LIMITS.paymentReceivedByMax),
        paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      },
    ];
  }

  return [];
}

export function buildNextBillPayments(
  bill: Pick<Bill, 'payments' | 'amountPaid' | 'issueDate' | 'paymentReceivedBy' | 'paymentMethod'>,
  newPayment: {
    id: string;
    amount: number;
    date?: string;
    receivedBy?: string;
    paymentMethod?: PaymentMethod;
  }
): BillPaymentRecord[] {
  const existing = getEffectiveBillPayments(bill);
  const cleanDate =
    newPayment.date && SCHEMA_LIMITS.datePattern.test(newPayment.date)
      ? newPayment.date
      : getTodayIsoDate();
  const entry: BillPaymentRecord = {
    id: newPayment.id.slice(0, 128),
    amount: roundCurrency(Math.max(0, newPayment.amount)),
    date: cleanDate,
    receivedBy: (newPayment.receivedBy || '').trim().slice(0, SCHEMA_LIMITS.paymentReceivedByMax),
    paymentMethod: normalizePaymentMethod(newPayment.paymentMethod),
  };
  return [...existing, entry].slice(-SCHEMA_LIMITS.maxPayments);
}

export const DEFAULT_INVOICE_MOTTO = '|| જય શ્રી ચામુંડા માં ||';

export const DEFAULT_TERMS_AND_CONDITIONS = [
  '1. Goods once sold cannot be taken back if damaged',
  '2. 24-hours return policy (Only if product is not used)',
  "3. Guarantee & warranty will be according to company's policy",
  '4. We are not responsible for any loss or damages during transport',
  '5. Subject to SURAT Jurisdiction',
].join('\n');

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; locale: string; label: string }> = {
  USD: { symbol: '$', locale: 'en-US', label: 'USD ($)' },
  EUR: { symbol: '€', locale: 'de-DE', label: 'EUR (€)' },
  GBP: { symbol: '£', locale: 'en-GB', label: 'GBP (£)' },
  INR: { symbol: '₹', locale: 'en-IN', label: 'INR (₹)' },
  CAD: { symbol: 'CA$', locale: 'en-CA', label: 'CAD (CA$)' },
  AUD: { symbol: 'A$', locale: 'en-AU', label: 'AUD (A$)' },
};

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCY_META[currency] || CURRENCY_META.USD;
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${meta.symbol}${safe.toFixed(2)}`;
  }
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!SCHEMA_LIMITS.datePattern.test(isoDate)) {
    return getTodayIsoDate();
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Math.trunc(days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffDaysBetweenIsoDates(fromIso: string, toIso: string): number {
  if (!SCHEMA_LIMITS.datePattern.test(fromIso) || !SCHEMA_LIMITS.datePattern.test(toIso)) {
    return 0;
  }
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

const DATE_LOCALES: Record<LanguageCode, string> = {
  en: 'en-US',
  hi: 'hi-IN',
  gu: 'gu-IN',
};

export function formatDisplayDate(isoDate: string, lang: LanguageCode = 'en'): string {
  if (!isoDate || !SCHEMA_LIMITS.datePattern.test(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(DATE_LOCALES[lang] || 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatInvoiceDate(isoDate: string): string {
  if (!isoDate || !SCHEMA_LIMITS.datePattern.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const monthLabel = SHORT_MONTHS[(m || 1) - 1] || 'Jan';
  return `${String(d).padStart(2, '0')}-${monthLabel}-${y}`;
}

export function formatInvoiceAmount(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCY_META[currency] || CURRENCY_META.INR;
  const formattedNumber = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${meta.symbol} ${formattedNumber}`;
}

export interface BillCalculationResult {
  items: BillLineItem[];
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  currentBillTotal: number;
  previousPendingAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
}

export function calculateBillTotals(
  rawItems: Array<
    Pick<BillLineItem, 'id' | 'sku' | 'description' | 'quantity' | 'unitPrice'> & {
      inventoryItemId?: string;
    }
  >,
  discountType: DiscountType,
  discountValue: number,
  taxRate: number,
  amountPaid: number = 0,
  previousPendingAmount: number = 0
): BillCalculationResult {
  const normalizedItems: BillLineItem[] = rawItems.slice(0, SCHEMA_LIMITS.maxLineItems).map((item) => {
    const qty = Math.max(0, Number.isFinite(item.quantity) ? item.quantity : 0);
    const price = Math.max(0, Number.isFinite(item.unitPrice) ? item.unitPrice : 0);
    const lineTotal = roundCurrency(qty * price);
    const normalized: BillLineItem = {
      id: item.id,
      sku: item.sku.trim().slice(0, 40),
      description: item.description.trim().slice(0, 200),
      quantity: qty,
      unitPrice: roundCurrency(price),
      lineTotal,
    };
    if (item.inventoryItemId && item.inventoryItemId.trim()) {
      normalized.inventoryItemId = item.inventoryItemId.trim().slice(0, 128);
    }
    return normalized;
  });

  const subtotal = roundCurrency(normalizedItems.reduce((sum, i) => sum + i.lineTotal, 0));
  const safeDiscountVal = Math.max(0, Number.isFinite(discountValue) ? discountValue : 0);
  let discountAmount = 0;
  if (discountType === 'percent') {
    const pct = Math.min(100, safeDiscountVal);
    discountAmount = roundCurrency((subtotal * pct) / 100);
  } else {
    discountAmount = roundCurrency(Math.min(subtotal, safeDiscountVal));
  }

  const taxableAmount = roundCurrency(Math.max(0, subtotal - discountAmount));
  const safeTaxRate = Math.min(100, Math.max(0, Number.isFinite(taxRate) ? taxRate : 0));
  const taxAmount = roundCurrency((taxableAmount * safeTaxRate) / 100);
  const currentBillTotal = roundCurrency(taxableAmount + taxAmount);
  const safePrevPending = roundCurrency(
    Math.min(1_000_000_000, Math.max(0, Number.isFinite(previousPendingAmount) ? previousPendingAmount : 0))
  );
  const totalAmount = roundCurrency(currentBillTotal + safePrevPending);

  const safePaid = roundCurrency(Math.min(totalAmount, Math.max(0, Number.isFinite(amountPaid) ? amountPaid : 0)));
  const balanceDue = roundCurrency(Math.max(0, totalAmount - safePaid));

  return {
    items: normalizedItems,
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    currentBillTotal,
    previousPendingAmount: safePrevPending,
    totalAmount,
    amountPaid: safePaid,
    balanceDue,
  };
}

/**
 * Returns a map from older billId -> newer active bill that carried forward its pending balance.
 * Voided or draft bills do not lock older bills, so voiding/deleting a newer bill automatically
 * restores the older bill's pending status with zero destructive mutation.
 */
export function getCarriedForwardBillMap(bills: Bill[], excludeBillId?: string): Map<string, Bill> {
  const map = new Map<string, Bill>();
  for (const bill of bills) {
    if (bill.id === excludeBillId) continue;
    if (bill.status === 'void' || bill.status === 'draft') continue;
    if (!Array.isArray(bill.previousPendingBillIds) || bill.previousPendingBillIds.length === 0) continue;
    if ((bill.previousPendingAmount ?? 0) <= 0) continue;
    for (const prevId of bill.previousPendingBillIds) {
      if (prevId && prevId !== bill.id && !map.has(prevId)) {
        map.set(prevId, bill);
      }
    }
  }
  return map;
}

export const WALK_IN_CUSTOMER_PREFIX = 'walkin_';

export function isWalkInCustomerId(customerId: string | null | undefined): boolean {
  return Boolean(customerId && customerId.startsWith(WALK_IN_CUSTOMER_PREFIX));
}

export function createWalkInCustomerId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${WALK_IN_CUSTOMER_PREFIX}${Date.now().toString(36)}_${rand}`;
}

/**
 * Finds all unpaid or partially paid bills for a given customer that have not already been
 * carried forward into another active bill.
 */
export function getCustomerPendingBills(
  bills: Bill[],
  customerId: string,
  excludeBillId?: string
): Bill[] {
  if (!customerId || isWalkInCustomerId(customerId)) return [];
  const carriedMap = getCarriedForwardBillMap(bills, excludeBillId);
  return bills
    .filter(
      (b) =>
        b.customerId === customerId &&
        b.id !== excludeBillId &&
        (b.status === 'issued' || b.status === 'partially_paid') &&
        b.balanceDue > 0 &&
        !carriedMap.has(b.id)
    )
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.billNumber.localeCompare(b.billNumber));
}

export function generateNextBillNumber(prefix: string, existingBills: Pick<Bill, 'billNumber'>[]): string {
  const cleanPrefix = (prefix || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
  const year = new Date().getFullYear();
  let maxSeq: number | null = null;
  for (const bill of existingBills) {
    const match = bill.billNumber.match(/(\d+)$/);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (Number.isFinite(seq) && (maxSeq === null || seq > maxSeq)) {
        maxSeq = seq;
      }
    }
  }
  const nextSeq = maxSeq !== null ? maxSeq + 1 : cleanPrefix ? 1001 : 1;
  if (!cleanPrefix) {
    return String(nextSeq);
  }
  return `${cleanPrefix}-${year}-${nextSeq}`;
}

export type BillUrgency = 'overdue' | 'due_today' | 'due_soon' | 'upcoming' | 'settled';

export interface BillTimingInfo {
  isOpen: boolean;
  isOverdue: boolean;
  daysOverdue: number;
  daysUntilDue: number;
  urgency: BillUrgency;
  label: string;
}

export function formatBillTimingLabel(
  timing: Pick<BillTimingInfo, 'urgency' | 'daysOverdue' | 'daysUntilDue' | 'label'>,
  lang: LanguageCode = 'en'
): string {
  if (lang === 'en') return timing.label;
  if (timing.urgency === 'overdue') {
    return lang === 'hi'
      ? `${timing.daysOverdue} दिन अतिदेय`
      : `${timing.daysOverdue} દિવસ મુદતવીતી`;
  }
  if (timing.urgency === 'due_today') {
    return lang === 'hi' ? 'आज देय' : 'આજે મુદત';
  }
  if (timing.urgency === 'due_soon' || timing.urgency === 'upcoming') {
    if (timing.label === 'Draft') {
      return lang === 'hi' ? 'ड्राफ्ट' : 'ડ્રાફ્ટ';
    }
    return lang === 'hi'
      ? `${timing.daysUntilDue} दिन में देय`
      : `${timing.daysUntilDue} દિવસમાં મુદત`;
  }
  if (timing.label === 'Paid') {
    return lang === 'hi' ? 'भुगतान पूर्ण' : 'ચૂકવેલ';
  }
  if (timing.label === 'Void') {
    return lang === 'hi' ? 'रद्द' : 'રદ';
  }
  return timing.label;
}

export function getBillTimingInfo(
  bill: Pick<Bill, 'status' | 'dueDate' | 'balanceDue'>,
  referenceDate: string = getTodayIsoDate(),
  dueSoonWindowDays: number = 3,
  lang: LanguageCode = 'en'
): BillTimingInfo {
  if (bill.status === 'paid' || bill.status === 'void' || bill.balanceDue <= 0) {
    const base: BillTimingInfo = {
      isOpen: false,
      isOverdue: false,
      daysOverdue: 0,
      daysUntilDue: 0,
      urgency: 'settled',
      label: bill.status === 'paid' ? 'Paid' : 'Void',
    };
    return { ...base, label: formatBillTimingLabel(base, lang) };
  }

  if (bill.status === 'draft') {
    const base: BillTimingInfo = {
      isOpen: false,
      isOverdue: false,
      daysOverdue: 0,
      daysUntilDue: diffDaysBetweenIsoDates(referenceDate, bill.dueDate),
      urgency: 'upcoming',
      label: 'Draft',
    };
    return { ...base, label: formatBillTimingLabel(base, lang) };
  }

  const delta = diffDaysBetweenIsoDates(referenceDate, bill.dueDate);
  if (delta < 0) {
    const daysOverdue = Math.abs(delta);
    const base: BillTimingInfo = {
      isOpen: true,
      isOverdue: true,
      daysOverdue,
      daysUntilDue: 0,
      urgency: 'overdue',
      label: `${daysOverdue}d overdue`,
    };
    return { ...base, label: formatBillTimingLabel(base, lang) };
  }
  if (delta === 0) {
    const base: BillTimingInfo = {
      isOpen: true,
      isOverdue: false,
      daysOverdue: 0,
      daysUntilDue: 0,
      urgency: 'due_today',
      label: 'Due today',
    };
    return { ...base, label: formatBillTimingLabel(base, lang) };
  }
  if (delta <= dueSoonWindowDays) {
    const base: BillTimingInfo = {
      isOpen: true,
      isOverdue: false,
      daysOverdue: 0,
      daysUntilDue: delta,
      urgency: 'due_soon',
      label: `Due in ${delta}d`,
    };
    return { ...base, label: formatBillTimingLabel(base, lang) };
  }

  const base: BillTimingInfo = {
    isOpen: true,
    isOverdue: false,
    daysOverdue: 0,
    daysUntilDue: delta,
    urgency: 'upcoming',
    label: `Due in ${delta}d`,
  };
  return { ...base, label: formatBillTimingLabel(base, lang) };
}

export interface PaymentApplicationResult {
  valid: boolean;
  error?: string;
  amountPaid: number;
  balanceDue: number;
  status: BillStatus;
  nextReminderDate: string;
}

export function applyPaymentToBill(
  bill: Pick<Bill, 'totalAmount' | 'amountPaid' | 'balanceDue' | 'status' | 'nextReminderDate'>,
  paymentAmount: number
): PaymentApplicationResult {
  if (bill.status === 'void') {
    return {
      valid: false,
      error: 'Cannot record payment on a voided bill.',
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      nextReminderDate: bill.nextReminderDate,
    };
  }
  if (bill.status === 'paid' || bill.balanceDue <= 0) {
    return {
      valid: false,
      error: 'This bill is already paid in full.',
      amountPaid: bill.amountPaid,
      balanceDue: 0,
      status: 'paid',
      nextReminderDate: '',
    };
  }
  const cleanAmount = roundCurrency(paymentAmount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return {
      valid: false,
      error: 'Enter a payment amount greater than zero.',
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      nextReminderDate: bill.nextReminderDate,
    };
  }
  if (cleanAmount > roundCurrency(bill.balanceDue + 0.001)) {
    return {
      valid: false,
      error: `Payment exceeds remaining balance of ${bill.balanceDue.toFixed(2)}.`,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const nextPaid = roundCurrency(Math.min(bill.totalAmount, bill.amountPaid + cleanAmount));
  const nextBalance = roundCurrency(Math.max(0, bill.totalAmount - nextPaid));
  const nextStatus: BillStatus = nextBalance <= 0 ? 'paid' : 'partially_paid';

  return {
    valid: true,
    amountPaid: nextPaid,
    balanceDue: nextBalance,
    status: nextStatus,
    nextReminderDate: nextStatus === 'paid' ? '' : bill.nextReminderDate,
  };
}

export interface PaymentEntryMutationResult {
  valid: boolean;
  error?: string;
  payments: BillPaymentRecord[];
  amountPaid: number;
  balanceDue: number;
  status: BillStatus;
  paymentReceivedBy: string;
  paymentMethod: PaymentMethod;
  nextReminderDate: string;
}

type PaymentEditableBill = Pick<
  Bill,
  | 'totalAmount'
  | 'amountPaid'
  | 'balanceDue'
  | 'status'
  | 'dueDate'
  | 'issueDate'
  | 'nextReminderDate'
  | 'payments'
  | 'paymentReceivedBy'
  | 'paymentMethod'
>;

function computeRecalculatedBillState(
  bill: PaymentEditableBill,
  nextPayments: BillPaymentRecord[],
  reminderBeforeDays: number = 3
): PaymentEntryMutationResult {
  const sumPaid = roundCurrency(
    nextPayments.reduce((sum, p) => sum + (Number.isFinite(Number(p.amount)) ? Math.max(0, Number(p.amount)) : 0), 0)
  );
  if (sumPaid > roundCurrency(bill.totalAmount + 0.001)) {
    return {
      valid: false,
      error: `Total payments (${sumPaid.toFixed(2)}) exceed bill total of ${bill.totalAmount.toFixed(2)}.`,
      payments: getEffectiveBillPayments(bill),
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const nextPaid = roundCurrency(Math.min(bill.totalAmount, sumPaid));
  const nextBalance = roundCurrency(Math.max(0, bill.totalAmount - nextPaid));
  const nextStatus: BillStatus =
    nextBalance <= 0 && bill.totalAmount > 0
      ? 'paid'
      : nextPaid > 0
        ? 'partially_paid'
        : 'issued';
  const lastPayment = nextPayments.length > 0 ? nextPayments[nextPayments.length - 1] : null;
  const restoredReminder =
    bill.nextReminderDate ||
    (SCHEMA_LIMITS.datePattern.test(bill.dueDate)
      ? addDaysToIsoDate(bill.dueDate, -Math.max(0, reminderBeforeDays))
      : '');

  return {
    valid: true,
    payments: nextPayments,
    amountPaid: nextPaid,
    balanceDue: nextBalance,
    status: nextStatus,
    paymentReceivedBy: lastPayment ? lastPayment.receivedBy : '',
    paymentMethod: lastPayment ? normalizePaymentMethod(lastPayment.paymentMethod) : '',
    nextReminderDate: nextStatus === 'paid' ? '' : restoredReminder,
  };
}

export function updatePaymentEntryInBill(
  bill: PaymentEditableBill,
  paymentId: string,
  patch: {
    amount: number;
    date: string;
    receivedBy?: string;
    paymentMethod?: PaymentMethod;
  },
  reminderBeforeDays: number = 3
): PaymentEntryMutationResult {
  const existing = getEffectiveBillPayments(bill);
  if (bill.status === 'void') {
    return {
      valid: false,
      error: 'Cannot edit payments on a voided bill.',
      payments: existing,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const targetIndex = existing.findIndex((p) => p.id === paymentId);
  if (targetIndex === -1) {
    return {
      valid: false,
      error: 'Payment entry not found.',
      payments: existing,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const cleanAmount = roundCurrency(patch.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return {
      valid: false,
      error: 'Enter a payment amount greater than zero.',
      payments: existing,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const cleanDate = (patch.date || '').trim();
  if (!SCHEMA_LIMITS.datePattern.test(cleanDate)) {
    return {
      valid: false,
      error: 'Select a valid payment date.',
      payments: existing,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const nextPayments = existing.map((p, idx) =>
    idx === targetIndex
      ? {
          ...p,
          amount: cleanAmount,
          date: cleanDate,
          receivedBy: (patch.receivedBy ?? p.receivedBy)
            .trim()
            .slice(0, SCHEMA_LIMITS.paymentReceivedByMax),
          paymentMethod: normalizePaymentMethod(patch.paymentMethod ?? p.paymentMethod),
        }
      : p
  );

  return computeRecalculatedBillState(bill, nextPayments, reminderBeforeDays);
}

export function deletePaymentEntryFromBill(
  bill: PaymentEditableBill,
  paymentId: string,
  reminderBeforeDays: number = 3
): PaymentEntryMutationResult {
  const existing = getEffectiveBillPayments(bill);
  if (bill.status === 'void') {
    return {
      valid: false,
      error: 'Cannot remove payments from a voided bill.',
      payments: existing,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  const nextPayments = existing.filter((p) => p.id !== paymentId);
  if (nextPayments.length === existing.length) {
    return {
      valid: false,
      error: 'Payment entry not found.',
      payments: existing,
      amountPaid: bill.amountPaid,
      balanceDue: bill.balanceDue,
      status: bill.status,
      paymentReceivedBy: bill.paymentReceivedBy || '',
      paymentMethod: normalizePaymentMethod(bill.paymentMethod),
      nextReminderDate: bill.nextReminderDate,
    };
  }

  return computeRecalculatedBillState(bill, nextPayments, reminderBeforeDays);
}

export interface ReminderQueueItem {
  bill: Bill;
  timing: BillTimingInfo;
  recommendedTone: ReminderTone;
  needsActionNow: boolean;
  priorityScore: number;
}

export function buildReminderQueue(
  bills: Bill[],
  org: Pick<Organization, 'reminderBeforeDays' | 'reminderAfterDays'>,
  referenceDate: string = getTodayIsoDate()
): ReminderQueueItem[] {
  const beforeWindow = Math.max(0, org.reminderBeforeDays ?? 3);
  const carriedMap = getCarriedForwardBillMap(bills);

  const openBills = bills.filter(
    (b) =>
      (b.status === 'issued' || b.status === 'partially_paid') &&
      b.balanceDue > 0 &&
      !carriedMap.has(b.id)
  );

  const items: ReminderQueueItem[] = openBills.map((bill) => {
    const timing = getBillTimingInfo(bill, referenceDate, beforeWindow);
    let recommendedTone: ReminderTone = 'friendly';
    if (timing.isOverdue) {
      recommendedTone = timing.daysOverdue >= 15 || bill.reminderCount >= 2 ? 'final' : 'firm';
    }

    const scheduledDueNow =
      Boolean(bill.nextReminderDate) && diffDaysBetweenIsoDates(referenceDate, bill.nextReminderDate) <= 0;

    const needsActionNow =
      timing.urgency === 'overdue' ||
      timing.urgency === 'due_today' ||
      timing.urgency === 'due_soon' ||
      scheduledDueNow;

    let priorityScore = 0;
    if (timing.urgency === 'overdue') {
      priorityScore = 1000 + timing.daysOverdue;
    } else if (timing.urgency === 'due_today') {
      priorityScore = 500;
    } else if (timing.urgency === 'due_soon') {
      priorityScore = 300 - timing.daysUntilDue;
    } else if (scheduledDueNow) {
      priorityScore = 200;
    } else {
      priorityScore = Math.max(1, 100 - timing.daysUntilDue);
    }

    return {
      bill,
      timing,
      recommendedTone,
      needsActionNow,
      priorityScore,
    };
  });

  return items.sort((a, b) => b.priorityScore - a.priorityScore);
}

export function renderReminderTemplate(
  tone: ReminderTone,
  bill: Pick<Bill, 'billNumber' | 'customerName' | 'balanceDue' | 'currency' | 'dueDate'>,
  org: Pick<Organization, 'name' | 'paymentInstructions'>,
  referenceDate: string = getTodayIsoDate()
): { subject: string; message: string } {
  const contactName = bill.customerName.split('·')[0].trim() || bill.customerName;
  const formattedAmount = formatCurrency(bill.balanceDue, bill.currency);
  const formattedDue = formatDisplayDate(bill.dueDate);
  const delta = diffDaysBetweenIsoDates(referenceDate, bill.dueDate);
  const overdueDays = delta < 0 ? Math.abs(delta) : 0;
  const paymentNote = org.paymentInstructions
    ? `\n\nPayment details:\n${org.paymentInstructions}`
    : '';

  if (tone === 'friendly') {
    const duePhrase =
      overdueDays > 0
        ? `was due on ${formattedDue} (${overdueDays} day${overdueDays === 1 ? '' : 's'} ago)`
        : delta === 0
          ? `is due today (${formattedDue})`
          : `is due on ${formattedDue}`;
    return {
      subject: `Payment reminder: Invoice ${bill.billNumber} (${formattedAmount})`,
      message:
        `Hi ${contactName},\n\n` +
        `This is a friendly reminder that invoice ${bill.billNumber} for ${formattedAmount} ${duePhrase}.\n\n` +
        `If you have already sent payment, please disregard this note. Otherwise, let us know if you need a copy of the invoice or have any questions.${paymentNote}\n\n` +
        `Best regards,\n${org.name}`,
    };
  }

  if (tone === 'firm') {
    return {
      subject: `Overdue notice: Invoice ${bill.billNumber} — ${formattedAmount} past due`,
      message:
        `Hi ${contactName},\n\n` +
        `Our records show that invoice ${bill.billNumber} with an open balance of ${formattedAmount} is now ${overdueDays > 0 ? `${overdueDays} days past due` : 'past its due date'} (original due date: ${formattedDue}).\n\n` +
        `Please arrange payment at your earliest convenience and reply with a remittance confirmation date so we can update your account.${paymentNote}\n\n` +
        `Thank you,\n${org.name} Accounts Receivable`,
    };
  }

  return {
    subject: `Final payment notice: Invoice ${bill.billNumber} (${formattedAmount})`,
    message:
      `Dear ${contactName},\n\n` +
      `This is a final reminder regarding overdue invoice ${bill.billNumber} for ${formattedAmount}, which was due on ${formattedDue}${overdueDays > 0 ? ` (${overdueDays} days overdue)` : ''}.\n\n` +
      `To avoid service interruption or late-payment escalation, please settle the balance immediately or contact our billing team today to confirm a payment schedule.${paymentNote}\n\n` +
      `Regards,\n${org.name} Billing & Finance`,
  };
}

export function computeKpiSummary(bills: Bill[], referenceDate: string = getTodayIsoDate()) {
  let totalOutstanding = 0;
  let overdueAmount = 0;
  let overdueCount = 0;
  let collectedTotal = 0;
  let openCount = 0;
  let draftCount = 0;
  const carriedMap = getCarriedForwardBillMap(bills);

  for (const bill of bills) {
    if (bill.status === 'void') continue;
    if (bill.status === 'draft') {
      draftCount += 1;
      continue;
    }
    collectedTotal = roundCurrency(collectedTotal + bill.amountPaid);
    if (
      bill.balanceDue > 0 &&
      (bill.status === 'issued' || bill.status === 'partially_paid') &&
      !carriedMap.has(bill.id)
    ) {
      totalOutstanding = roundCurrency(totalOutstanding + bill.balanceDue);
      openCount += 1;
      const timing = getBillTimingInfo(bill, referenceDate);
      if (timing.isOverdue) {
        overdueAmount = roundCurrency(overdueAmount + bill.balanceDue);
        overdueCount += 1;
      }
    }
  }

  return {
    totalOutstanding,
    overdueAmount,
    overdueCount,
    collectedTotal,
    openCount,
    draftCount,
  };
}

export function validateCustomerInput(input: {
  name: string;
  company: string;
  email: string;
  phone: string;
  billingAddress: string;
  taxId: string;
}): string | null {
  if (!input.name.trim()) return 'Customer contact name is required.';
  if (input.name.trim().length > SCHEMA_LIMITS.customerNameMax) {
    return `Customer name must be ${SCHEMA_LIMITS.customerNameMax} characters or fewer.`;
  }
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return 'Enter a valid email address.';
  }
  if (input.company.length > SCHEMA_LIMITS.companyMax) {
    return `Company name must be ${SCHEMA_LIMITS.companyMax} characters or fewer.`;
  }
  if (input.phone.length > SCHEMA_LIMITS.phoneMax) {
    return `Phone must be ${SCHEMA_LIMITS.phoneMax} characters or fewer.`;
  }
  if (input.billingAddress.length > SCHEMA_LIMITS.addressMax) {
    return `Billing address must be ${SCHEMA_LIMITS.addressMax} characters or fewer.`;
  }
  return null;
}

export function validateBillInput(input: {
  billNumber: string;
  customerId: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  items: BillLineItem[];
  taxRate: number;
  notes: string;
}): string | null {
  if (!input.billNumber.trim()) return 'Bill number is required.';
  if (input.billNumber.trim().length > SCHEMA_LIMITS.billNumberMax) {
    return `Bill number must be ${SCHEMA_LIMITS.billNumberMax} characters or fewer.`;
  }
  if (!input.customerId.trim() || !input.customerName.trim()) {
    return 'Select or create a customer for this bill.';
  }
  if (!SCHEMA_LIMITS.datePattern.test(input.issueDate)) {
    return 'Select a valid issue date.';
  }
  if (!SCHEMA_LIMITS.datePattern.test(input.dueDate)) {
    return 'Select a valid due date.';
  }
  if (input.items.length === 0) {
    return 'Add at least one billable line item.';
  }
  if (input.items.length > SCHEMA_LIMITS.maxLineItems) {
    return `A bill can contain at most ${SCHEMA_LIMITS.maxLineItems} line items.`;
  }
  for (let i = 0; i < input.items.length; i += 1) {
    const item = input.items[i];
    if (!item.description.trim()) {
      return `Line item #${i + 1} needs a description.`;
    }
    if (item.quantity <= 0) {
      return `Line item #${i + 1} quantity must be greater than zero.`;
    }
    if (item.unitPrice < 0) {
      return `Line item #${i + 1} unit price cannot be negative.`;
    }
  }
  if (input.taxRate < 0 || input.taxRate > 100) {
    return 'Tax rate must be between 0% and 100%.';
  }
  if (input.notes.length > SCHEMA_LIMITS.notesMax) {
    return `Notes must be ${SCHEMA_LIMITS.notesMax} characters or fewer.`;
  }
  return null;
}

export function buildMailtoHref(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({
    subject,
    body,
  });
  return `mailto:${encodeURIComponent(to)}?${params.toString().replace(/\+/g, '%20')}`;
}

export function parsePhoneNumbers(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[\/,\n;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function formatPhoneNumbers(phones: string[]): string {
  return phones
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' / ')
    .slice(0, SCHEMA_LIMITS.phoneMax);
}

export function normalizeWhatsAppDigits(phone: string, defaultCountryCode: string = '91'): string {
  let digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 && defaultCountryCode) {
    return `${defaultCountryCode}${digits}`;
  }
  return digits;
}

export function buildWhatsAppHref(phone: string, message: string): string {
  const firstPhone = parsePhoneNumbers(phone)[0] || phone;
  const digits = normalizeWhatsAppDigits(firstPhone);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export const DEFAULT_BILL_WHATSAPP_MESSAGE = 'Thank you for your business! - Priya Electricals';

export function buildBillWhatsAppMessage(org?: Pick<Organization, 'name'>): string {
  const rawName = (org?.name || '').trim();
  if (!rawName || rawName.toLowerCase() === 'priya electricals') {
    return DEFAULT_BILL_WHATSAPP_MESSAGE;
  }
  return `Thank you for your business! - ${rawName}`;
}

export function generateNextComplaintNumber(
  existingComplaints: Pick<Complaint, 'complaintNumber'>[]
): string {
  let maxSeq = 100;
  for (const complaint of existingComplaints) {
    const match = complaint.complaintNumber.match(/(\d+)$/);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `CMP-${maxSeq + 1}`;
}

export function validateComplaintInput(input: {
  complaintNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  division: string;
  issueDescription: string;
  reportedDate: string;
  assignedTo: string;
}): string | null {
  if (!input.complaintNumber.trim()) return 'Complaint number is required.';
  if (input.complaintNumber.trim().length > SCHEMA_LIMITS.complaintNumberMax) {
    return `Complaint number must be ${SCHEMA_LIMITS.complaintNumberMax} characters or fewer.`;
  }
  if (!input.customerName.trim()) return 'Customer name is required.';
  if (input.customerName.trim().length > SCHEMA_LIMITS.customerNameMax) {
    return `Customer name must be ${SCHEMA_LIMITS.customerNameMax} characters or fewer.`;
  }
  if (input.customerPhone.length > SCHEMA_LIMITS.phoneMax) {
    return `Phone must be ${SCHEMA_LIMITS.phoneMax} characters or fewer.`;
  }
  if (input.customerAddress.length > SCHEMA_LIMITS.addressMax) {
    return `Address must be ${SCHEMA_LIMITS.addressMax} characters or fewer.`;
  }
  if (input.division.length > SCHEMA_LIMITS.divisionMax) {
    return `Division must be ${SCHEMA_LIMITS.divisionMax} characters or fewer.`;
  }
  if (!input.issueDescription.trim()) return 'Please describe the complaint or issue.';
  if (input.issueDescription.trim().length > SCHEMA_LIMITS.issueDescriptionMax) {
    return `Complaint description must be ${SCHEMA_LIMITS.issueDescriptionMax} characters or fewer.`;
  }
  if (!SCHEMA_LIMITS.datePattern.test(input.reportedDate)) {
    return 'Select a valid reported date.';
  }
  if (input.assignedTo.length > SCHEMA_LIMITS.assignedToMax) {
    return `Technician name must be ${SCHEMA_LIMITS.assignedToMax} characters or fewer.`;
  }
  return null;
}

export function validateCloseComplaintInput(input: {
  workDone: string;
  amountReceived: number;
  closedDate: string;
  assignedTo?: string;
}): string | null {
  if (!input.workDone.trim()) {
    return 'Describe what work was done to resolve this complaint.';
  }
  if (input.workDone.trim().length > SCHEMA_LIMITS.workDoneMax) {
    return `Work done notes must be ${SCHEMA_LIMITS.workDoneMax} characters or fewer.`;
  }
  if (!Number.isFinite(input.amountReceived) || input.amountReceived < 0) {
    return 'Amount received must be 0 or greater.';
  }
  if (!SCHEMA_LIMITS.datePattern.test(input.closedDate)) {
    return 'Select a valid closed date.';
  }
  if (input.assignedTo && input.assignedTo.length > SCHEMA_LIMITS.assignedToMax) {
    return `Technician name must be ${SCHEMA_LIMITS.assignedToMax} characters or fewer.`;
  }
  return null;
}

export function computeComplaintSummary(
  complaints: Pick<Complaint, 'status' | 'amountReceived'>[]
) {
  let openCount = 0;
  let inProgressCount = 0;
  let closedCount = 0;
  let totalAmountReceived = 0;

  for (const c of complaints) {
    if (c.status === 'open') {
      openCount += 1;
    } else if (c.status === 'in_progress') {
      inProgressCount += 1;
    } else if (c.status === 'closed') {
      closedCount += 1;
      totalAmountReceived = roundCurrency(
        totalAmountReceived + (Number.isFinite(c.amountReceived) ? Math.max(0, c.amountReceived) : 0)
      );
    }
  }

  return {
    totalCount: complaints.length,
    openCount,
    inProgressCount,
    activeCount: openCount + inProgressCount,
    closedCount,
    totalAmountReceived,
  };
}
