import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearLoginRateLimit,
  createBackupPayload,
  decryptBackupJson,
  encryptBackupJson,
  getLoginLockoutRemainingMs,
  INITIAL_LOCKOUT_MS,
  isEncryptedBackupJson,
  mapAuthErrorToGenericMessage,
  MAX_FAILED_LOGIN_ATTEMPTS,
  recordFailedLoginAttempt,
  sanitizeFilename,
  sanitizeMultilineText,
  sanitizeText,
  sanitizeUrlHref,
  validateAndParseBackupSnapshot,
} from './security';
import type { Bill, Complaint, Customer, InventoryItem, Organization, PaymentReminder } from '../types/erp';

test('sanitizeText strips control characters, bidi overrides, and enforces max length', () => {
  const dirty = '  Priya\u0000\u202E\n\tElectricals  ';
  assert.equal(sanitizeText(dirty, 50), 'Priya Electricals');
  assert.equal(sanitizeText('ABCDEFGHIJ', 5), 'ABCDE');
});

test('sanitizeMultilineText preserves newlines while stripping null bytes and bidi overrides', () => {
  const dirty = 'Line 1\r\nLine\u0000 2\u202E\nLine 3';
  assert.equal(sanitizeMultilineText(dirty, 100), 'Line 1\nLine 2\nLine 3');
});

test('sanitizeFilename blocks path traversal and unsafe filesystem characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'etc-passwd');
  assert.equal(sanitizeFilename('Invoice #113 / Jitubhai?.pdf'), 'Invoice-113-Jitubhai-.pdf');
});

test('sanitizeUrlHref blocks javascript: and data: URIs', () => {
  assert.equal(sanitizeUrlHref('javascript:alert(1)'), '#');
  assert.equal(sanitizeUrlHref('data:text/html,<script>alert(1)</script>'), '#');
  assert.equal(sanitizeUrlHref('https://wa.me/919427470345'), 'https://wa.me/919427470345');
});

test('login rate limiter activates cooldown after 5 consecutive failed attempts and resets on clear', () => {
  clearLoginRateLimit();
  const baseTime = 1_700_000_000_000;

  for (let i = 1; i < MAX_FAILED_LOGIN_ATTEMPTS; i += 1) {
    const state = recordFailedLoginAttempt(baseTime + i * 1000);
    assert.equal(state.failedAttempts, i);
    assert.equal(getLoginLockoutRemainingMs(baseTime + i * 1000), 0);
  }

  const fifth = recordFailedLoginAttempt(baseTime + 5000);
  assert.equal(fifth.failedAttempts, MAX_FAILED_LOGIN_ATTEMPTS);
  assert.equal(getLoginLockoutRemainingMs(baseTime + 5000), INITIAL_LOCKOUT_MS);
  assert.equal(getLoginLockoutRemainingMs(baseTime + 5000 + INITIAL_LOCKOUT_MS), 0);

  clearLoginRateLimit();
  assert.equal(getLoginLockoutRemainingMs(baseTime + 6000), 0);
});

test('mapAuthErrorToGenericMessage returns identical generic copy for missing user and wrong password', () => {
  const notFound = mapAuthErrorToGenericMessage({ code: 'auth/user-not-found' });
  const wrongPw = mapAuthErrorToGenericMessage({ code: 'auth/wrong-password' });
  const invalidCred = mapAuthErrorToGenericMessage({ code: 'auth/invalid-credential' });

  assert.equal(notFound, wrongPw);
  assert.equal(wrongPw, invalidCred);
  assert.ok(!notFound.toLowerCase().includes('not found'));
  assert.ok(!notFound.toLowerCase().includes('no user'));
});

test('backup payload encrypts with AES-256-GCM, decrypts with valid passphrase, and rejects wrong passphrase', async () => {
  const organization: Organization = {
    id: 'org_test_1',
    name: 'Priya Electricals',
    taxId: '24AABCP1234F1Z5',
    currency: 'INR',
    defaultTaxRate: 0,
    defaultPaymentTermsDays: 15,
    invoicePrefix: '',
    headerMotto: '|| Shree Ganeshay Namah ||',
    mobileNo: '94274 70345',
    defaultDivision: 'RO Filter',
    termsAndConditions: '1. Goods once sold cannot be taken back.',
    address: '46, Pranami Shopping Center, Surat',
    paymentInstructions: 'UPI or Cash',
    reminderBeforeDays: 3,
    reminderAfterDays: 7,
    ownerId: 'user_admin_1',
  };
  const customers: Customer[] = [
    {
      id: 'cust_1',
      orgId: 'org_test_1',
      name: 'Jitubhai Jain',
      company: '',
      email: '',
      phone: '87804 24960',
      billingAddress: 'Katargam, Surat',
      taxId: '',
      createdBy: 'user_admin_1',
    },
  ];
  const bills: Bill[] = [
    {
      id: 'bill_1',
      orgId: 'org_test_1',
      billNumber: '109',
      customerId: 'cust_1',
      customerName: 'Jitubhai Jain',
      customerEmail: '',
      customerPhone: '87804 24960',
      customerAddress: 'Katargam, Surat',
      division: 'RO Filter',
      currency: 'INR',
      issueDate: '2026-10-18',
      dueDate: '2026-11-02',
      paymentTerms: 'Net 15',
      items: [
        {
          id: 'item_1',
          sku: 'RO-01',
          description: 'RO Filter Unit',
          quantity: 1,
          unitPrice: 8000,
          lineTotal: 8000,
        },
      ],
      subtotal: 8000,
      discountType: 'fixed',
      discountValue: 0,
      discountAmount: 0,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: 8000,
      amountPaid: 5000,
      balanceDue: 3000,
      status: 'partially_paid',
      paymentReceivedBy: 'Smit',
      paymentMethod: 'upi',
      payments: [
        {
          id: 'pay_1',
          amount: 5000,
          date: '2026-10-18',
          receivedBy: 'Smit',
          paymentMethod: 'upi',
        },
      ],
      notes: '',
      reminderCount: 0,
      lastReminderAt: '',
      nextReminderDate: '2026-10-30',
      createdBy: 'user_admin_1',
    },
  ];
  const reminders: PaymentReminder[] = [];
  const complaints: Complaint[] = [
    {
      id: 'cmp_1',
      orgId: 'org_test_1',
      complaintNumber: 'CMP-101',
      customerId: 'cust_1',
      customerName: 'Jitubhai Jain',
      customerPhone: '87804 24960',
      customerAddress: 'Katargam, Surat',
      division: 'RO Filter',
      issueDescription: 'Pre-filter housing leak',
      reportedDate: '2026-12-10',
      status: 'open',
      assignedTo: 'Rohan Patel',
      workDone: '',
      partsUsed: [],
      amountReceived: 0,
      currency: 'INR',
      closedDate: '',
      closedBy: '',
      createdBy: 'user_admin_1',
    },
  ];
  const inventory: InventoryItem[] = [
    {
      id: 'inv_1',
      orgId: 'org_test_1',
      name: 'RO Booster Pump',
      sku: 'RO-PUMP',
      category: 'RO Parts',
      unit: 'pcs',
      unitPrice: 1800,
      quantity: 10,
      lowStockThreshold: 2,
      currency: 'INR',
      notes: '',
      createdBy: 'user_admin_1',
    },
  ];

  const snapshot = createBackupPayload({
    organization,
    customers,
    bills,
    reminders,
    complaints,
    inventory,
  });

  const plainJson = JSON.stringify(snapshot);
  const encrypted = await encryptBackupJson(plainJson, 'Priya#Secure2026');
  assert.equal(isEncryptedBackupJson(encrypted), true);
  assert.equal(isEncryptedBackupJson(plainJson), false);

  await assert.rejects(
    () => decryptBackupJson(encrypted, 'wrong-passphrase'),
    /Unable to decrypt backup/
  );

  const decrypted = await decryptBackupJson(encrypted, 'Priya#Secure2026');
  const restored = validateAndParseBackupSnapshot(decrypted);

  assert.equal(restored.organization.name, organization.name);
  assert.equal(restored.customers.length, customers.length);
  assert.equal(restored.bills.length, bills.length);
  assert.equal(restored.complaints.length, complaints.length);
  assert.equal(restored.inventory.length, inventory.length);
});

test('validateAndParseBackupSnapshot rejects malformed files and sanitizes malicious fields', () => {
  assert.throws(() => validateAndParseBackupSnapshot('not json'), /not valid JSON/);
  assert.throws(
    () => validateAndParseBackupSnapshot(JSON.stringify({ format: 'wrong' })),
    /Unrecognized backup file/
  );

  const tampered = {
    format: 'priya-erp-backup',
    schemaVersion: 1,
    exportedAt: '2026-12-10T00:00:00Z',
    organization: {
      name: 'Priya\u0000\u202E Electricals',
      currency: 'INVALID',
      defaultTaxRate: 999,
    },
    customers: [
      {
        id: '../bad-id',
        name: 'Jitubhai\u0000 Jain',
        phone: '9825011223',
      },
    ],
    bills: [
      {
        id: 'bill_1',
        billNumber: '118',
        customerId: 'cust_1',
        customerName: 'Jitubhai',
        items: [{ id: 'li_1', description: 'RO Pipe', quantity: 2, unitPrice: 500 }],
        subtotal: 1000,
        previousPendingAmount: 2500,
        previousPendingBillIds: ['bill_111', '../bad-id'],
        previousPendingBillNumbers: '  #111\u0000  ',
        totalAmount: 1000,
        amountPaid: 5000, // exceeds total -> must clamp
        balanceDue: -50,
        status: 'paid',
        paymentReceivedBy: '  Kishorbhai\u0000  ',
        paymentMethod: 'UPI',
        payments: [
          {
            id: 'pay_1',
            amount: 600,
            date: '2026-12-10',
            receivedBy: '  Smit\u0000 ',
            paymentMethod: 'UPI',
          },
          {
            id: 'pay_2',
            amount: 400,
            date: 'bad-date',
            receivedBy: 'Kishorbhai',
            paymentMethod: 'cash',
          },
          {
            id: 'pay_bad',
            amount: 0,
            date: '2026-12-11',
            receivedBy: 'Ignored',
            paymentMethod: 'cash',
          },
        ],
      },
      {
        id: 'bill_2',
        billNumber: '119',
        customerId: 'cust_1',
        customerName: 'Jitubhai',
        items: [{ id: 'li_2', description: 'RO Filter', quantity: 1, unitPrice: 800 }],
        subtotal: 800,
        totalAmount: 800,
        amountPaid: 800,
        balanceDue: 0,
        status: 'paid',
        paymentReceivedBy: 'Manual Collector',
        paymentMethod: 'invalid_mode',
      },
    ],
    reminders: [],
    complaints: [
      {
        id: 'cmp_1',
        complaintNumber: 'CMP-1',
        customerName: 'Jitubhai',
        issueDescription: 'Filter leak',
        status: 'closed',
        workDone: '',
        amountReceived: -200,
      },
    ],
  };

  const parsed = validateAndParseBackupSnapshot(JSON.stringify(tampered));
  assert.equal(parsed.organization.name, 'Priya Electricals');
  assert.equal(parsed.organization.currency, 'INR');
  assert.equal(parsed.organization.defaultTaxRate, 100);
  assert.equal(parsed.customers[0].id, 'cust_restored_1');
  assert.equal(parsed.bills[0].amountPaid, 1000);
  assert.equal(parsed.bills[0].balanceDue, 0);
  assert.equal(parsed.bills[0].paymentReceivedBy, 'Kishorbhai');
  assert.equal(parsed.bills[0].paymentMethod, 'upi');
  assert.equal(parsed.bills[0].previousPendingAmount, 2500);
  assert.deepEqual(parsed.bills[0].previousPendingBillIds, ['bill_111']);
  assert.equal(parsed.bills[0].previousPendingBillNumbers, '#111');
  assert.equal(parsed.bills[0].payments?.length, 2);
  assert.equal(parsed.bills[0].payments?.[0].amount, 600);
  assert.equal(parsed.bills[0].payments?.[0].date, '2026-12-10');
  assert.equal(parsed.bills[0].payments?.[0].receivedBy, 'Smit');
  assert.equal(parsed.bills[0].payments?.[0].paymentMethod, 'upi');
  assert.equal(parsed.bills[0].payments?.[1].amount, 400);
  assert.equal(parsed.bills[0].payments?.[1].receivedBy, 'Kishorbhai');
  assert.equal(parsed.bills[0].payments?.[1].paymentMethod, 'cash');
  assert.equal(parsed.bills[1].paymentReceivedBy, 'Manual Collector');
  assert.equal(parsed.bills[1].paymentMethod, '');
  assert.equal(parsed.complaints[0].amountReceived, 0);
  assert.equal(parsed.complaints[0].workDone, 'Resolved');
});
