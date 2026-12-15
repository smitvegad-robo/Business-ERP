import type {
  Bill,
  BillLineItem,
  BillPaymentRecord,
  BillStatus,
  Complaint,
  ComplaintPartUsed,
  ComplaintStatus,
  CurrencyCode,
  Customer,
  DiscountType,
  InventoryItem,
  Organization,
  PaymentReminder,
  ReminderChannel,
  ReminderStatus,
  ReminderTone,
} from '../types/erp';
import {
  DEFAULT_INVOICE_MOTTO,
  DEFAULT_TERMS_AND_CONDITIONS,
  getTodayIsoDate,
  normalizePaymentMethod,
  roundCurrency,
  SCHEMA_LIMITS,
} from './billingLogic';

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const INITIAL_LOCKOUT_MS = 60_000; // 60 seconds after 5 consecutive failures
export const EXTENDED_LOCKOUT_MS = 300_000; // 5 minutes after 10+ failures
export const LOGIN_RATE_LIMIT_STORAGE_KEY = 'priya_erp_login_rl_v1';
export const MAX_FINANCIAL_AMOUNT = 1_000_000_000;

const CONTROL_CHARS_SINGLE_LINE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_CHARS_MULTILINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Strips invisible control characters and Unicode bidirectional override attacks,
 * collapses accidental line breaks, trims, and enforces maximum length.
 */
export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_CHARS_SINGLE_LINE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(0, maxLen));
}

/**
 * Strips dangerous control/bidi characters while preserving intentional newlines
 * for multi-line fields like Terms & Conditions, notes, and work-done summaries.
 */
export function sanitizeMultilineText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(CONTROL_CHARS_MULTILINE, '')
    .trim()
    .slice(0, Math.max(0, maxLen));
}

/**
 * Sanitizes filenames so path traversal segments ('..', '/', '\\') or unsafe
 * characters can never be written to native filesystems or downloads.
 */
export function sanitizeFilename(value: string, maxLen = 96): string {
  const cleaned = (value || '')
    .replace(/[/\\]+/g, '-')
    .replace(/\.\.+/g, '.')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, Math.max(1, maxLen));
  return cleaned || 'export';
}

/**
 * Validates that a URL uses an explicit safe protocol (http/https/mailto) so
 * javascript: or data: URIs cannot be injected into href links.
 */
export function sanitizeUrlHref(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '#';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

/**
 * Runtime detection helpers for cross-platform packaging (Capacitor Android/iOS, Electron Desktop, Web).
 */
interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
  electronAPI?: unknown;
  process?: {
    versions?: {
      electron?: string;
    };
  };
}

export function isCapacitorNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as CapacitorWindow;
  try {
    return Boolean(win.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function isElectronRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as CapacitorWindow;
  if (win.electronAPI) return true;
  if (win.process?.versions?.electron) return true;
  if (typeof navigator !== 'undefined' && /Electron\//i.test(navigator.userAgent || '')) return true;
  if (typeof window.location !== 'undefined' && window.location.protocol === 'file:') return true;
  return false;
}

export function isPackagedNativeRuntime(): boolean {
  return isCapacitorNativePlatform() || isElectronRuntime();
}

// ---------------------------------------------------------------------------
// Login Rate Limiter & Generic Auth Error Mapping
// ---------------------------------------------------------------------------

export interface LoginRateLimitState {
  failedAttempts: number;
  lockoutUntil: number;
}

let inMemoryRateLimit: LoginRateLimitState = { failedAttempts: 0, lockoutUntil: 0 };

function readStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Storage disabled in restricted context
  }
  return null;
}

export function readLoginRateLimit(now = Date.now()): LoginRateLimitState {
  let state: LoginRateLimitState = { ...inMemoryRateLimit };
  const storage = readStorage();
  if (storage) {
    try {
      const raw = storage.getItem(LOGIN_RATE_LIMIT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LoginRateLimitState>;
        if (
          typeof parsed.failedAttempts === 'number' &&
          Number.isFinite(parsed.failedAttempts) &&
          typeof parsed.lockoutUntil === 'number' &&
          Number.isFinite(parsed.lockoutUntil)
        ) {
          state = {
            failedAttempts: Math.max(0, Math.floor(parsed.failedAttempts)),
            lockoutUntil: Math.max(0, Math.floor(parsed.lockoutUntil)),
          };
        }
      }
    } catch {
      // Ignore malformed storage
    }
  }

  // If lockout has already expired, keep failedAttempts capped at 0 on fresh window
  if (state.lockoutUntil > 0 && now >= state.lockoutUntil) {
    state = { failedAttempts: state.failedAttempts, lockoutUntil: 0 };
  }
  inMemoryRateLimit = state;
  return state;
}

function writeLoginRateLimit(state: LoginRateLimitState): void {
  inMemoryRateLimit = state;
  const storage = readStorage();
  if (storage) {
    try {
      storage.setItem(LOGIN_RATE_LIMIT_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage write error
    }
  }
}

export function getLoginLockoutRemainingMs(now = Date.now()): number {
  const state = readLoginRateLimit(now);
  return Math.max(0, state.lockoutUntil - now);
}

export function recordFailedLoginAttempt(now = Date.now()): LoginRateLimitState {
  const prev = readLoginRateLimit(now);
  const failedAttempts = prev.failedAttempts + 1;
  let lockoutUntil = prev.lockoutUntil;

  if (failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    const duration =
      failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS * 2 ? EXTENDED_LOCKOUT_MS : INITIAL_LOCKOUT_MS;
    lockoutUntil = now + duration;
  }

  const next: LoginRateLimitState = { failedAttempts, lockoutUntil };
  writeLoginRateLimit(next);
  return next;
}

export function clearLoginRateLimit(): void {
  inMemoryRateLimit = { failedAttempts: 0, lockoutUntil: 0 };
  if (typeof window === 'undefined') return;
  const stores: Array<Storage | undefined> = [];
  try {
    stores.push(window.localStorage);
  } catch {
    // Ignore storage restrictions
  }
  try {
    stores.push(window.sessionStorage);
  } catch {
    // Ignore storage restrictions
  }
  for (const store of stores) {
    if (!store) continue;
    try {
      store.removeItem(LOGIN_RATE_LIMIT_STORAGE_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key && /login.*(rl|lock|cooldown|rate)/i.test(key)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        store.removeItem(key);
      }
    } catch {
      // Ignore storage error
    }
  }
}

/**
 * Maps Firebase Auth errors to safe, generic user-facing copy that never reveals
 * whether a specific email address exists in Firebase Authentication.
 */
export function mapAuthErrorToGenericMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/too-many-requests') {
    return 'Too many unsuccessful sign-in attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Unable to reach the authentication server. Check your internet connection and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email & Password sign-in is not yet enabled for this workspace. Contact your administrator.';
  }
  if (code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user') {
    return 'Sign-in window was closed or blocked. Use your Email & Password to sign in.';
  }

  return 'Invalid email or password. Please verify your credentials or contact your administrator.';
}

/**
 * Formats Firebase Auth errors with their exact error.code and error.message
 * so authentication issues are transparently shown on the alert banner.
 */
export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code.trim()
      : '';
  const message =
    err instanceof Error
      ? err.message.trim()
      : typeof err === 'object' && err !== null
        ? 'message' in err && typeof (err as { message?: unknown }).message === 'string'
          ? (err as { message: string }).message.trim()
          : ''
        : typeof err === 'string'
          ? err.trim()
          : '';

  if (code && message) {
    return `${code}: ${message}`;
  }
  if (code) return code;
  if (message) return message;
  return 'Authentication failed.';
}

/**
 * Maps Firebase Auth sign-up errors with exact code and message.
 */
export function mapSignUpErrorToMessage(err: unknown): string {
  return formatFirebaseAuthError(err);
}

// ---------------------------------------------------------------------------
// Offline Data Backup & Encrypted Recovery (AES-256-GCM + PBKDF2-SHA256)
// ---------------------------------------------------------------------------

export interface ErpBackupSnapshot {
  format: 'priya-erp-backup';
  schemaVersion: 1;
  exportedAt: string;
  organization: Pick<
    Organization,
    | 'name'
    | 'taxId'
    | 'currency'
    | 'defaultTaxRate'
    | 'defaultPaymentTermsDays'
    | 'invoicePrefix'
    | 'headerMotto'
    | 'mobileNo'
    | 'defaultDivision'
    | 'termsAndConditions'
    | 'address'
    | 'paymentInstructions'
    | 'reminderBeforeDays'
    | 'reminderAfterDays'
  >;
  customers: Customer[];
  bills: Bill[];
  reminders: PaymentReminder[];
  complaints: Complaint[];
  inventory: InventoryItem[];
}

export interface EncryptedBackupEnvelope {
  format: 'priya-erp-backup-encrypted';
  version: 1;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

const VALID_CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'];
const VALID_BILL_STATUSES: BillStatus[] = ['draft', 'issued', 'partially_paid', 'paid', 'void'];
const VALID_REMINDER_CHANNELS: ReminderChannel[] = ['email', 'whatsapp', 'sms', 'phone'];
const VALID_REMINDER_TONES: ReminderTone[] = ['friendly', 'firm', 'final'];
const VALID_REMINDER_STATUSES: ReminderStatus[] = ['scheduled', 'sent', 'acknowledged'];
const VALID_COMPLAINT_STATUSES: ComplaintStatus[] = ['open', 'in_progress', 'closed'];
const PBKDF2_ITERATIONS = 210_000;

export function createBackupPayload(data: {
  organization: Organization;
  customers: Customer[];
  bills: Bill[];
  reminders: PaymentReminder[];
  complaints: Complaint[];
  inventory?: InventoryItem[];
}): ErpBackupSnapshot {
  return {
    format: 'priya-erp-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    organization: {
      name: data.organization.name,
      taxId: data.organization.taxId,
      currency: data.organization.currency,
      defaultTaxRate: data.organization.defaultTaxRate,
      defaultPaymentTermsDays: data.organization.defaultPaymentTermsDays,
      invoicePrefix: data.organization.invoicePrefix,
      headerMotto: data.organization.headerMotto,
      mobileNo: data.organization.mobileNo,
      defaultDivision: data.organization.defaultDivision,
      termsAndConditions: data.organization.termsAndConditions,
      address: data.organization.address,
      paymentInstructions: data.organization.paymentInstructions,
      reminderBeforeDays: data.organization.reminderBeforeDays,
      reminderAfterDays: data.organization.reminderAfterDays,
    },
    customers: data.customers,
    bills: data.bills,
    reminders: data.reminders,
    complaints: data.complaints,
    inventory: Array.isArray(data.inventory) ? data.inventory : [],
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto encryption is unavailable in this environment.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupJson(plainJson: string, passphrase: string): Promise<string> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 6) {
    throw new Error('Choose a backup passphrase of at least 6 characters.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, PBKDF2_ITERATIONS);
  const encoded = new TextEncoder().encode(plainJson);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded
  );
  const envelope: EncryptedBackupEnvelope = {
    format: 'priya-erp-backup-encrypted',
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
  return JSON.stringify(envelope, null, 2);
}

export function isEncryptedBackupJson(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as { format?: unknown };
    return parsed?.format === 'priya-erp-backup-encrypted';
  } catch {
    return false;
  }
}

export async function decryptBackupJson(rawText: string, passphrase: string): Promise<string> {
  let envelope: Partial<EncryptedBackupEnvelope>;
  try {
    envelope = JSON.parse(rawText) as Partial<EncryptedBackupEnvelope>;
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }
  if (
    envelope.format !== 'priya-erp-backup-encrypted' ||
    envelope.algorithm !== 'AES-256-GCM' ||
    typeof envelope.salt !== 'string' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.ciphertext !== 'string'
  ) {
    throw new Error('Unsupported or corrupted encrypted backup format.');
  }
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Enter the passphrase used when exporting this encrypted backup.');
  }
  const iterations =
    typeof envelope.iterations === 'number' &&
    envelope.iterations >= 100_000 &&
    envelope.iterations <= 1_000_000
      ? Math.floor(envelope.iterations)
      : PBKDF2_ITERATIONS;

  try {
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const ciphertext = base64ToBytes(envelope.ciphertext);
    const key = await deriveAesKey(cleanPass, salt, iterations);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error('Unable to decrypt backup. Check that the passphrase is correct.');
  }
}

function clampMoney(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return roundCurrency(Math.min(MAX_FINANCIAL_AMOUNT, num));
}

function safeId(raw: unknown, fallbackPrefix: string, index: number): string {
  if (typeof raw === 'string' && SCHEMA_LIMITS.idPattern.test(raw) && raw.length <= 128) {
    return raw;
  }
  return `${fallbackPrefix}_restored_${index + 1}`;
}

function safeDate(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && SCHEMA_LIMITS.datePattern.test(raw)) {
    return raw;
  }
  return fallback;
}

function safeOptionalDate(raw: unknown): string {
  if (typeof raw === 'string' && SCHEMA_LIMITS.datePattern.test(raw)) {
    return raw;
  }
  return '';
}

function safeCurrency(raw: unknown, fallback: CurrencyCode = 'INR'): CurrencyCode {
  return VALID_CURRENCIES.includes(raw as CurrencyCode) ? (raw as CurrencyCode) : fallback;
}

/**
 * Strictly validates, bounds, and sanitizes a decrypted/plain JSON ERP backup snapshot
 * before it can be restored into Firestore or demo state.
 */
export function validateAndParseBackupSnapshot(rawJson: string): ErpBackupSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file format is invalid.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'priya-erp-backup' || obj.schemaVersion !== 1) {
    throw new Error('Unrecognized backup file format. Export a backup from Priya Electricals first.');
  }

  if (!obj.organization || typeof obj.organization !== 'object') {
    throw new Error('Backup file is missing organization profile settings.');
  }

  const rawOrg = obj.organization as Record<string, unknown>;
  const orgCurrency = safeCurrency(rawOrg.currency, 'INR');
  const today = getTodayIsoDate();
  const nowIso = new Date().toISOString();

  const organization: ErpBackupSnapshot['organization'] = {
    name: sanitizeText(rawOrg.name, SCHEMA_LIMITS.orgNameMax) || 'Priya Electricals',
    taxId: sanitizeText(rawOrg.taxId, SCHEMA_LIMITS.taxIdMax),
    currency: orgCurrency,
    defaultTaxRate: Math.min(100, Math.max(0, Number(rawOrg.defaultTaxRate) || 0)),
    defaultPaymentTermsDays: Math.min(365, Math.max(0, Math.round(Number(rawOrg.defaultPaymentTermsDays) || 15))),
    invoicePrefix: sanitizeText(rawOrg.invoicePrefix, SCHEMA_LIMITS.invoicePrefixMax)
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, ''),
    headerMotto:
      typeof rawOrg.headerMotto === 'string'
        ? sanitizeText(rawOrg.headerMotto, 120)
        : DEFAULT_INVOICE_MOTTO,
    mobileNo: sanitizeText(rawOrg.mobileNo, 80),
    defaultDivision: sanitizeText(rawOrg.defaultDivision, 80) || 'R.O Division',
    termsAndConditions:
      typeof rawOrg.termsAndConditions === 'string'
        ? sanitizeMultilineText(rawOrg.termsAndConditions, 1500)
        : DEFAULT_TERMS_AND_CONDITIONS,
    address: sanitizeText(rawOrg.address, SCHEMA_LIMITS.addressMax),
    paymentInstructions: sanitizeMultilineText(
      rawOrg.paymentInstructions,
      SCHEMA_LIMITS.paymentInstructionsMax
    ),
    reminderBeforeDays: Math.min(30, Math.max(0, Math.round(Number(rawOrg.reminderBeforeDays) || 3))),
    reminderAfterDays: Math.min(90, Math.max(1, Math.round(Number(rawOrg.reminderAfterDays) || 7))),
  };

  const rawCustomers = Array.isArray(obj.customers) ? obj.customers.slice(0, 500) : [];
  const customers: Customer[] = rawCustomers
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c, idx) => ({
      id: safeId(c.id, 'cust', idx),
      orgId: '',
      name: sanitizeText(c.name, SCHEMA_LIMITS.customerNameMax) || `Customer ${idx + 1}`,
      company: sanitizeText(c.company, SCHEMA_LIMITS.companyMax),
      email: sanitizeText(c.email, SCHEMA_LIMITS.emailMax),
      phone: sanitizeText(c.phone, SCHEMA_LIMITS.phoneMax),
      billingAddress: sanitizeText(c.billingAddress, SCHEMA_LIMITS.addressMax),
      taxId: sanitizeText(c.taxId, SCHEMA_LIMITS.taxIdMax),
      createdBy: '',
      createdAt: typeof c.createdAt === 'string' ? c.createdAt : nowIso,
      updatedAt: nowIso,
    }));

  const rawBills = Array.isArray(obj.bills) ? obj.bills.slice(0, 500) : [];
  const bills: Bill[] = rawBills
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
    .map((b, idx) => {
      const rawItems = Array.isArray(b.items) ? b.items.slice(0, SCHEMA_LIMITS.maxLineItems) : [];
      const items: BillLineItem[] = rawItems
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it, itemIdx) => {
          const quantity = Math.min(1_000_000, Math.max(0.01, Number(it.quantity) || 1));
          const unitPrice = clampMoney(it.unitPrice);
          const lineItem: BillLineItem = {
            id: safeId(it.id, 'li', itemIdx),
            sku: sanitizeText(it.sku, 40),
            description: sanitizeText(it.description, 200) || `Item #${itemIdx + 1}`,
            quantity,
            unitPrice,
            lineTotal: roundCurrency(quantity * unitPrice),
          };
          if (typeof it.inventoryItemId === 'string' && SCHEMA_LIMITS.idPattern.test(it.inventoryItemId)) {
            lineItem.inventoryItemId = it.inventoryItemId.slice(0, 128);
          }
          return lineItem;
        });
      if (items.length === 0) {
        items.push({
          id: `li_restored_${idx + 1}`,
          sku: '',
          description: 'General item',
          quantity: 1,
          unitPrice: 0,
          lineTotal: 0,
        });
      }
      const totalAmount = clampMoney(b.totalAmount);
      const amountPaid = Math.min(totalAmount, clampMoney(b.amountPaid));
      const balanceDue = roundCurrency(Math.max(0, totalAmount - amountPaid));
      const status = VALID_BILL_STATUSES.includes(b.status as BillStatus)
        ? (b.status as BillStatus)
        : 'issued';
      const discountType: DiscountType = b.discountType === 'percent' ? 'percent' : 'fixed';

      const rawPayments = Array.isArray(b.payments) ? b.payments.slice(0, SCHEMA_LIMITS.maxPayments) : [];
      const payments: BillPaymentRecord[] = rawPayments
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p, payIdx) => ({
          id: safeId(p.id, 'pay', payIdx),
          amount: clampMoney(p.amount),
          date: safeDate(p.date, safeDate(b.issueDate, today)),
          receivedBy: sanitizeText(p.receivedBy, SCHEMA_LIMITS.paymentReceivedByMax),
          paymentMethod: normalizePaymentMethod(p.paymentMethod),
        }))
        .filter((p) => p.amount > 0);

      const previousPendingAmount = clampMoney(b.previousPendingAmount);
      const previousPendingBillIds = Array.isArray(b.previousPendingBillIds)
        ? b.previousPendingBillIds
            .filter((id): id is string => typeof id === 'string' && SCHEMA_LIMITS.idPattern.test(id))
            .map((id) => id.slice(0, 128))
            .slice(0, SCHEMA_LIMITS.maxCarriedBillIds)
        : [];
      const previousPendingBillNumbers = sanitizeText(
        b.previousPendingBillNumbers,
        SCHEMA_LIMITS.previousPendingBillNumbersMax
      );

      return {
        id: safeId(b.id, 'bill', idx),
        orgId: '',
        billNumber: sanitizeText(b.billNumber, SCHEMA_LIMITS.billNumberMax) || String(idx + 1),
        customerId: safeId(b.customerId, 'cust', idx),
        customerName: sanitizeText(b.customerName, SCHEMA_LIMITS.customerNameMax) || 'Customer',
        customerEmail: sanitizeText(b.customerEmail, SCHEMA_LIMITS.emailMax),
        customerPhone: sanitizeText(b.customerPhone, SCHEMA_LIMITS.phoneMax),
        customerAddress: sanitizeText(b.customerAddress, SCHEMA_LIMITS.addressMax),
        division: sanitizeText(b.division, SCHEMA_LIMITS.divisionMax),
        currency: safeCurrency(b.currency, orgCurrency),
        issueDate: safeDate(b.issueDate, today),
        dueDate: safeDate(b.dueDate, today),
        paymentTerms: sanitizeText(b.paymentTerms, SCHEMA_LIMITS.paymentTermsMax) || 'Net 15',
        items,
        subtotal: clampMoney(b.subtotal),
        discountType,
        discountValue: clampMoney(b.discountValue),
        discountAmount: clampMoney(b.discountAmount),
        taxRate: Math.min(100, Math.max(0, Number(b.taxRate) || 0)),
        taxAmount: clampMoney(b.taxAmount),
        previousPendingAmount,
        previousPendingBillIds,
        previousPendingBillNumbers,
        totalAmount,
        amountPaid,
        balanceDue,
        status,
        paymentReceivedBy: sanitizeText(b.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax),
        paymentMethod: normalizePaymentMethod(b.paymentMethod),
        payments,
        notes: sanitizeMultilineText(b.notes, SCHEMA_LIMITS.notesMax),
        reminderCount: Math.min(10_000, Math.max(0, Math.floor(Number(b.reminderCount) || 0))),
        lastReminderAt: sanitizeText(b.lastReminderAt, 40),
        nextReminderDate: safeOptionalDate(b.nextReminderDate),
        createdBy: '',
        createdAt: typeof b.createdAt === 'string' ? b.createdAt : nowIso,
        updatedAt: nowIso,
      };
    });

  const billIdSet = new Set(bills.map((b) => b.id));
  const rawReminders = Array.isArray(obj.reminders) ? obj.reminders.slice(0, 500) : [];
  const reminders: PaymentReminder[] = rawReminders
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r, idx) => ({
      id: safeId(r.id, 'rem', idx),
      orgId: '',
      billId: safeId(r.billId, 'bill', idx),
      billNumber: sanitizeText(r.billNumber, SCHEMA_LIMITS.billNumberMax) || String(idx + 1),
      customerId: safeId(r.customerId, 'cust', idx),
      customerName: sanitizeText(r.customerName, SCHEMA_LIMITS.customerNameMax) || 'Customer',
      customerEmail: sanitizeText(r.customerEmail, SCHEMA_LIMITS.emailMax),
      channel: VALID_REMINDER_CHANNELS.includes(r.channel as ReminderChannel)
        ? (r.channel as ReminderChannel)
        : 'whatsapp',
      tone: VALID_REMINDER_TONES.includes(r.tone as ReminderTone)
        ? (r.tone as ReminderTone)
        : 'friendly',
      subject: sanitizeText(r.subject, SCHEMA_LIMITS.reminderSubjectMax) || 'Payment Reminder',
      message: sanitizeMultilineText(r.message, SCHEMA_LIMITS.reminderMessageMax) || 'Payment reminder',
      status: VALID_REMINDER_STATUSES.includes(r.status as ReminderStatus)
        ? (r.status as ReminderStatus)
        : 'sent',
      scheduledFor: safeOptionalDate(r.scheduledFor),
      sentAt: sanitizeText(r.sentAt, 40),
      createdBy: '',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : nowIso,
      updatedAt: nowIso,
    }))
    .filter((r) => billIdSet.size === 0 || billIdSet.has(r.billId));

  const rawComplaints = Array.isArray(obj.complaints) ? obj.complaints.slice(0, 500) : [];
  const complaints: Complaint[] = rawComplaints
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c, idx) => {
      const status: ComplaintStatus = VALID_COMPLAINT_STATUSES.includes(c.status as ComplaintStatus)
        ? (c.status as ComplaintStatus)
        : 'open';
      const workDone =
        status === 'closed'
          ? sanitizeMultilineText(c.workDone, SCHEMA_LIMITS.workDoneMax) || 'Resolved'
          : '';
      const closedDate = status === 'closed' ? safeDate(c.closedDate, today) : '';
      const rawParts =
        status === 'closed' && Array.isArray(c.partsUsed)
          ? c.partsUsed.slice(0, SCHEMA_LIMITS.maxComplaintParts)
          : [];
      const partsUsed: ComplaintPartUsed[] = rawParts
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p, partIdx) => ({
          itemId: safeId(p.itemId, 'inv', partIdx),
          itemName: sanitizeText(p.itemName, SCHEMA_LIMITS.inventoryNameMax) || 'Part',
          sku: sanitizeText(p.sku, SCHEMA_LIMITS.inventorySkuMax),
          quantity: Math.min(1_000_000, Math.max(0.01, Number(p.quantity) || 1)),
          unitPrice: clampMoney(p.unitPrice),
        }));
      return {
        id: safeId(c.id, 'cmp', idx),
        orgId: '',
        complaintNumber: sanitizeText(c.complaintNumber, SCHEMA_LIMITS.complaintNumberMax) || `CMP-${idx + 1}`,
        customerId:
          typeof c.customerId === 'string' && SCHEMA_LIMITS.idPattern.test(c.customerId)
            ? c.customerId.slice(0, 128)
            : '',
        customerName: sanitizeText(c.customerName, SCHEMA_LIMITS.customerNameMax) || 'Customer',
        customerPhone: sanitizeText(c.customerPhone, SCHEMA_LIMITS.phoneMax),
        customerAddress: sanitizeText(c.customerAddress, SCHEMA_LIMITS.addressMax),
        division: sanitizeText(c.division, SCHEMA_LIMITS.divisionMax),
        issueDescription:
          sanitizeMultilineText(c.issueDescription, SCHEMA_LIMITS.issueDescriptionMax) || 'Service issue',
        reportedDate: safeDate(c.reportedDate, today),
        status,
        assignedTo: sanitizeText(c.assignedTo, SCHEMA_LIMITS.assignedToMax),
        workDone,
        partsUsed,
        amountReceived: status === 'closed' ? clampMoney(c.amountReceived) : 0,
        currency: safeCurrency(c.currency, orgCurrency),
        closedDate,
        closedBy: '',
        createdBy: '',
        createdAt: typeof c.createdAt === 'string' ? c.createdAt : nowIso,
        updatedAt: nowIso,
      };
    });

  const rawInventory = Array.isArray(obj.inventory) ? obj.inventory.slice(0, 500) : [];
  const inventory: InventoryItem[] = rawInventory
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it, idx) => ({
      id: safeId(it.id, 'inv', idx),
      orgId: '',
      name: sanitizeText(it.name, SCHEMA_LIMITS.inventoryNameMax) || `Inventory Item ${idx + 1}`,
      sku: sanitizeText(it.sku, SCHEMA_LIMITS.inventorySkuMax),
      category: sanitizeText(it.category, SCHEMA_LIMITS.inventoryCategoryMax),
      unit: sanitizeText(it.unit, SCHEMA_LIMITS.inventoryUnitMax) || 'pcs',
      unitPrice: clampMoney(it.unitPrice),
      quantity: Math.min(1_000_000, Math.max(0, roundCurrency(Number(it.quantity) || 0))),
      lowStockThreshold: Math.min(1_000_000, Math.max(0, roundCurrency(Number(it.lowStockThreshold) || 0))),
      currency: safeCurrency(it.currency, orgCurrency),
      notes: sanitizeMultilineText(it.notes, SCHEMA_LIMITS.inventoryNotesMax),
      createdBy: '',
      createdAt: typeof it.createdAt === 'string' ? it.createdAt : nowIso,
      updatedAt: nowIso,
    }));

  return {
    format: 'priya-erp-backup',
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : nowIso,
    organization,
    customers,
    bills,
    reminders,
    complaints,
    inventory,
  };
}
