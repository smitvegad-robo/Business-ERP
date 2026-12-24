import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoDate,
  applyPaymentToBill,
  buildBillWhatsAppMessage,
  buildNextBillPayments,
  buildReminderQueue,
  buildWhatsAppHref,
  calculateBillTotals,
  computeComplaintSummary,
  computeKpiSummary,
  createWalkInCustomerId,
  deletePaymentEntryFromBill,
  formatInvoiceAmount,
  formatInvoiceDate,
  formatPaymentMethodLabel,
  formatPaymentReceiverPresetLabel,
  formatPhoneNumbers,
  formatTechnicianPresetLabel,
  generateNextBillNumber,
  generateNextComplaintNumber,
  getBillTimingInfo,
  getCarriedForwardBillMap,
  getCustomerPendingBills,
  getEffectiveBillPayments,
  isPresetPaymentReceiver,
  isWalkInCustomerId,
  MANUAL_RECEIVER_OPTION,
  MANUAL_TECHNICIAN_OPTION,
  matchPresetTechnician,
  normalizePaymentMethod,
  normalizeWhatsAppDigits,
  parsePhoneNumbers,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_RECEIVER_PRESETS,
  renderReminderTemplate,
  resolveReceiverSelectValue,
  resolveTechnicianSelectValue,
  SCHEMA_LIMITS,
  TECHNICIAN_PRESETS,
  updatePaymentEntryInBill,
  validateBillInput,
  validateCloseComplaintInput,
  validateComplaintInput,
  validateCustomerInput,
} from './billingLogic';
import type { Bill } from '../types/erp';

const sampleBill = (overrides: Partial<Bill> = {}): Bill => ({
  id: 'bill_1',
  orgId: 'org_demo',
  billNumber: 'INV-2026-1001',
  customerId: 'cust_1',
  customerName: 'Elena Rostova',
  customerEmail: 'elena@northstar.io',
  customerPhone: '+15551234567',
  customerAddress: '',
  division: 'R.O Division',
  currency: 'USD',
  issueDate: '2026-11-01',
  dueDate: '2026-12-01',
  paymentTerms: 'Net 30',
  items: [
    {
      id: 'item_1',
      sku: 'SVC-01',
      description: 'Monthly ERP Retainer',
      quantity: 2,
      unitPrice: 500,
      lineTotal: 1000,
    },
  ],
  subtotal: 1000,
  discountType: 'fixed',
  discountValue: 0,
  discountAmount: 0,
  taxRate: 10,
  taxAmount: 100,
  totalAmount: 1100,
  amountPaid: 0,
  balanceDue: 1100,
  status: 'issued',
  notes: '',
  reminderCount: 0,
  lastReminderAt: '',
  nextReminderDate: '',
  createdBy: 'user_1',
  ...overrides,
});

test('calculateBillTotals computes subtotal, percentage discount, tax, and balance accurately', () => {
  const res = calculateBillTotals(
    [
      { id: '1', sku: 'A', description: 'Widget', quantity: 3, unitPrice: 100 },
      { id: '2', sku: 'B', description: 'Setup', quantity: 1, unitPrice: 200 },
    ],
    'percent',
    10,
    8.5,
    150
  );
  assert.equal(res.subtotal, 500);
  assert.equal(res.discountAmount, 50);
  assert.equal(res.taxableAmount, 450);
  assert.equal(res.taxAmount, 38.25);
  assert.equal(res.totalAmount, 488.25);
  assert.equal(res.amountPaid, 150);
  assert.equal(res.balanceDue, 338.25);
});

test('calculateBillTotals caps fixed discount at subtotal', () => {
  const res = calculateBillTotals(
    [{ id: '1', sku: '', description: 'Audit', quantity: 1, unitPrice: 250 }],
    'fixed',
    400,
    10
  );
  assert.equal(res.discountAmount, 250);
  assert.equal(res.taxableAmount, 0);
  assert.equal(res.totalAmount, 0);
});

test('getBillTimingInfo classifies overdue, due today, due soon, and paid states', () => {
  const overdue = getBillTimingInfo(
    { status: 'issued', dueDate: '2026-12-01', balanceDue: 500 },
    '2026-12-10',
    3
  );
  assert.equal(overdue.isOverdue, true);
  assert.equal(overdue.daysOverdue, 9);
  assert.equal(overdue.urgency, 'overdue');

  const dueSoon = getBillTimingInfo(
    { status: 'issued', dueDate: '2026-12-12', balanceDue: 500 },
    '2026-12-10',
    3
  );
  assert.equal(dueSoon.isOverdue, false);
  assert.equal(dueSoon.daysUntilDue, 2);
  assert.equal(dueSoon.urgency, 'due_soon');

  const paid = getBillTimingInfo(
    { status: 'paid', dueDate: '2026-11-01', balanceDue: 0 },
    '2026-12-10',
    3
  );
  assert.equal(paid.isOpen, false);
  assert.equal(paid.urgency, 'settled');
});

test('applyPaymentToBill handles partial payment, full settlement, and rejects overpayment', () => {
  const bill = sampleBill({ totalAmount: 1000, amountPaid: 0, balanceDue: 1000 });
  const partial = applyPaymentToBill(bill, 400);
  assert.equal(partial.valid, true);
  assert.equal(partial.amountPaid, 400);
  assert.equal(partial.balanceDue, 600);
  assert.equal(partial.status, 'partially_paid');

  const final = applyPaymentToBill(
    { ...bill, amountPaid: partial.amountPaid, balanceDue: partial.balanceDue, status: partial.status },
    600
  );
  assert.equal(final.valid, true);
  assert.equal(final.amountPaid, 1000);
  assert.equal(final.balanceDue, 0);
  assert.equal(final.status, 'paid');
  assert.equal(final.nextReminderDate, '');

  const invalidOver = applyPaymentToBill(bill, 1200);
  assert.equal(invalidOver.valid, false);
});

test('buildReminderQueue sorts most overdue bills first and recommends escalating tone', () => {
  const bills: Bill[] = [
    sampleBill({ id: 'b_soon', dueDate: '2026-12-12', balanceDue: 400 }),
    sampleBill({ id: 'b_old', dueDate: '2026-11-15', balanceDue: 900, reminderCount: 2 }),
    sampleBill({ id: 'b_mid', dueDate: '2026-12-05', balanceDue: 600, reminderCount: 0 }),
    sampleBill({ id: 'b_paid', dueDate: '2026-11-01', balanceDue: 0, status: 'paid' }),
  ];

  const queue = buildReminderQueue(
    bills,
    { reminderBeforeDays: 3, reminderAfterDays: 7 },
    '2026-12-10'
  );

  assert.equal(queue.length, 3);
  assert.equal(queue[0].bill.id, 'b_old');
  assert.equal(queue[0].recommendedTone, 'final');
  assert.equal(queue[1].bill.id, 'b_mid');
  assert.equal(queue[1].recommendedTone, 'firm');
  assert.equal(queue[2].bill.id, 'b_soon');
  assert.equal(queue[2].recommendedTone, 'friendly');
});

test('renderReminderTemplate interpolates invoice number, balance, and company payment info', () => {
  const bill = sampleBill({
    billNumber: 'INV-2026-1042',
    customerName: 'Marcus Vance',
    balanceDue: 2450.5,
    dueDate: '2026-12-01',
  });
  const rendered = renderReminderTemplate(
    'firm',
    bill,
    { name: 'Meridian Supply Co.', paymentInstructions: 'ACH Routing 021000021' },
    '2026-12-10'
  );
  assert.ok(rendered.subject.includes('INV-2026-1042'));
  assert.ok(rendered.message.includes('Marcus Vance'));
  assert.ok(rendered.message.includes('$2,450.50'));
  assert.ok(rendered.message.includes('9 days past due'));
  assert.ok(rendered.message.includes('ACH Routing 021000021'));
});

test('generateNextBillNumber increments highest sequence cleanly and date helper works', () => {
  const next = generateNextBillNumber('MRD', [
    { billNumber: 'MRD-2026-1004' },
    { billNumber: 'MRD-2026-1012' },
  ]);
  assert.ok(next.endsWith('-1013'));
  assert.equal(generateNextBillNumber('', [{ billNumber: '1' }]), '2');
  assert.equal(generateNextBillNumber('', [{ billNumber: '109' }, { billNumber: '112' }]), '113');
  assert.equal(generateNextBillNumber('', []), '1');
  assert.equal(generateNextBillNumber('PE', []), `PE-${new Date().getFullYear()}-1001`);
  assert.equal(addDaysToIsoDate('2026-12-10', 15), '2026-12-25');
});

test('formatInvoiceDate and formatInvoiceAmount match printed invoice conventions', () => {
  assert.equal(formatInvoiceDate('2026-10-18'), '18-Oct-2026');
  assert.equal(formatInvoiceAmount(8000, 'INR'), '₹ 8,000.00');
});

test('multi-mobile helpers parse, join, normalize WhatsApp digits, and format thank-you-only caption', () => {
  assert.deepEqual(parsePhoneNumbers('87804 24960 / 98250 11223'), ['87804 24960', '98250 11223']);
  assert.equal(formatPhoneNumbers(['87804 24960', ' ', '98250 11223']), '87804 24960 / 98250 11223');
  assert.equal(normalizeWhatsAppDigits('87804 24960'), '918780424960');
  assert.equal(normalizeWhatsAppDigits('+91 87804 24960'), '918780424960');
  assert.equal(normalizeWhatsAppDigits('08780424960'), '918780424960');

  const msg = buildBillWhatsAppMessage({ name: 'PRIYA ELECTRICALS' });
  assert.equal(msg, 'Thank you for your business! - Priya Electricals');
  assert.equal(msg.includes('Items:'), false);
  assert.equal(msg.includes('Total Amount'), false);
  assert.equal(msg.includes('Invoice No'), false);
  assert.equal(msg.includes('Payment Details'), false);

  assert.equal(buildBillWhatsAppMessage(), 'Thank you for your business! - Priya Electricals');
  assert.equal(
    buildBillWhatsAppMessage({ name: 'Acme Traders' }),
    'Thank you for your business! - Acme Traders'
  );

  const href = buildWhatsAppHref('87804 24960 / 98250 11223', msg);
  assert.equal(
    href,
    'https://wa.me/918780424960?text=Thank%20you%20for%20your%20business!%20-%20Priya%20Electricals'
  );
});

test('computeKpiSummary aggregates open, overdue, and collected balances accurately', () => {
  const summary = computeKpiSummary(
    [
      sampleBill({ id: '1', status: 'issued', dueDate: '2026-12-01', amountPaid: 0, balanceDue: 1000 }),
      sampleBill({ id: '2', status: 'partially_paid', dueDate: '2026-12-20', amountPaid: 300, balanceDue: 700 }),
      sampleBill({ id: '3', status: 'paid', dueDate: '2026-11-10', amountPaid: 500, balanceDue: 0 }),
      sampleBill({ id: '4', status: 'draft', dueDate: '2026-12-25', amountPaid: 0, balanceDue: 200 }),
    ],
    '2026-12-10'
  );
  assert.equal(summary.totalOutstanding, 1700);
  assert.equal(summary.overdueAmount, 1000);
  assert.equal(summary.overdueCount, 1);
  assert.equal(summary.collectedTotal, 800);
  assert.equal(summary.draftCount, 1);
});

test('validators reject empty required fields and invalid emails', () => {
  assert.ok(
    validateCustomerInput({
      name: '',
      company: 'Acme',
      email: 'a@b.com',
      phone: '',
      billingAddress: '',
      taxId: '',
    })
  );
  assert.ok(
    validateCustomerInput({
      name: 'Ada',
      company: 'Acme',
      email: 'not-an-email',
      phone: '',
      billingAddress: '',
      taxId: '',
    })
  );
  assert.equal(
    validateCustomerInput({
      name: 'Ada',
      company: 'Acme',
      email: 'ada@acme.com',
      phone: '+1 555 0100',
      billingAddress: '100 Main St',
      taxId: 'US-99',
    }),
    null
  );

  assert.ok(
    validateBillInput({
      billNumber: 'INV-1',
      customerId: 'c1',
      customerName: 'Ada',
      issueDate: '2026-12-10',
      dueDate: '2026-12-25',
      items: [],
      taxRate: 10,
      notes: '',
    })
  );
});

test('complaint helpers generate sequential ticket numbers, validate inputs, and summarize collections', () => {
  assert.equal(generateNextComplaintNumber([]), 'CMP-101');
  assert.equal(
    generateNextComplaintNumber([{ complaintNumber: 'CMP-101' }, { complaintNumber: 'CMP-105' }]),
    'CMP-106'
  );

  assert.ok(
    validateComplaintInput({
      complaintNumber: 'CMP-106',
      customerName: '',
      customerPhone: '98251 44120',
      customerAddress: '',
      division: 'R.O Division',
      issueDescription: 'Water leaking from filter',
      reportedDate: '2026-12-10',
      assignedTo: 'Rohan',
    })
  );

  assert.ok(
    validateComplaintInput({
      complaintNumber: 'CMP-106',
      customerName: 'Jitubhai jain',
      customerPhone: '87804 24960',
      customerAddress: '',
      division: 'R.O Division',
      issueDescription: '   ',
      reportedDate: '2026-12-10',
      assignedTo: '',
    })
  );

  assert.equal(
    validateComplaintInput({
      complaintNumber: 'CMP-106',
      customerName: 'Jitubhai jain',
      customerPhone: '87804 24960',
      customerAddress: 'Katargam, Surat',
      division: 'R.O Division',
      issueDescription: 'RO booster pump not starting',
      reportedDate: '2026-12-10',
      assignedTo: 'Rohan Patel',
    }),
    null
  );

  // Close complaint validation requires work done and non-negative amount (0 allowed for warranty)
  assert.ok(
    validateCloseComplaintInput({
      workDone: '  ',
      amountReceived: 500,
      closedDate: '2026-12-10',
    })
  );
  assert.ok(
    validateCloseComplaintInput({
      workDone: 'Replaced SMPS adapter',
      amountReceived: -50,
      closedDate: '2026-12-10',
    })
  );
  assert.equal(
    validateCloseComplaintInput({
      workDone: 'Free warranty service — cleaned solenoid valve',
      amountReceived: 0,
      closedDate: '2026-12-10',
    }),
    null
  );
  assert.equal(
    validateCloseComplaintInput({
      workDone: 'Replaced sediment + carbon cartridge and tested TDS (85 ppm)',
      amountReceived: 850.5,
      closedDate: '2026-12-10',
    }),
    null
  );

  const summary = computeComplaintSummary([
    { status: 'open', amountReceived: 0 },
    { status: 'in_progress', amountReceived: 0 },
    { status: 'closed', amountReceived: 650 },
    { status: 'closed', amountReceived: 850.5 },
  ]);
  assert.equal(summary.totalCount, 4);
  assert.equal(summary.openCount, 1);
  assert.equal(summary.inProgressCount, 1);
  assert.equal(summary.activeCount, 2);
  assert.equal(summary.closedCount, 2);
  assert.equal(summary.totalAmountReceived, 1500.5);
});

test('payment receiver and payment mode helpers support presets, manual names, and en/hi/gu labels', () => {
  assert.deepEqual([...PAYMENT_RECEIVER_PRESETS], ['Smit', 'Antrix', 'Kishorbhai']);
  assert.deepEqual(
    PAYMENT_METHOD_OPTIONS.map((o) => o.value),
    ['upi', 'cash']
  );

  assert.equal(normalizePaymentMethod('UPI'), 'upi');
  assert.equal(normalizePaymentMethod(' cash '), 'cash');
  assert.equal(normalizePaymentMethod('cheque'), '');
  assert.equal(normalizePaymentMethod(null), '');

  assert.equal(isPresetPaymentReceiver('smit'), true);
  assert.equal(isPresetPaymentReceiver('Antrix'), true);
  assert.equal(isPresetPaymentReceiver('KISHORBHAI'), true);
  assert.equal(isPresetPaymentReceiver('Rajeshbhai'), false);

  assert.equal(resolveReceiverSelectValue(''), '');
  assert.equal(resolveReceiverSelectValue('smit'), 'Smit');
  assert.equal(resolveReceiverSelectValue('Rajeshbhai'), MANUAL_RECEIVER_OPTION);

  assert.equal(formatPaymentMethodLabel('upi', 'en'), 'UPI');
  assert.equal(formatPaymentMethodLabel('upi', 'hi'), 'यूपीआई');
  assert.equal(formatPaymentMethodLabel('upi', 'gu'), 'યુપીઆઈ');
  assert.equal(formatPaymentMethodLabel('cash', 'en'), 'Cash');
  assert.equal(formatPaymentMethodLabel('cash', 'hi'), 'नकद');
  assert.equal(formatPaymentMethodLabel('cash', 'gu'), 'રોકડ');

  assert.equal(formatPaymentReceiverPresetLabel('Smit', 'hi'), 'स्मित');
  assert.equal(formatPaymentReceiverPresetLabel('Antrix', 'gu'), 'અંતરિક્ષ');
  assert.equal(formatPaymentReceiverPresetLabel('Kishorbhai', 'gu'), 'કિશોરભાઈ');
  assert.equal(formatPaymentReceiverPresetLabel('Custom Person', 'hi'), 'Custom Person');
});

test('partial payment history records 3 installments (5000 + 3000 + 2000 = 10000) with date, receiver, and mode', () => {
  let bill = sampleBill({
    totalAmount: 10000,
    amountPaid: 0,
    balanceDue: 10000,
    status: 'issued',
    payments: [],
  });

  // Payment 1: 5000 on 2026-12-10 by Smit via UPI
  const p1 = applyPaymentToBill(bill, 5000);
  assert.equal(p1.valid, true);
  assert.equal(p1.amountPaid, 5000);
  assert.equal(p1.balanceDue, 5000);
  assert.equal(p1.status, 'partially_paid');
  bill = {
    ...bill,
    amountPaid: p1.amountPaid,
    balanceDue: p1.balanceDue,
    status: p1.status,
    payments: buildNextBillPayments(bill, {
      id: 'pay_1',
      amount: 5000,
      date: '2026-12-10',
      receivedBy: 'Smit',
      paymentMethod: 'upi',
    }),
  };

  // Payment 2: 3000 on 2026-12-11 by Kishorbhai via Cash
  const p2 = applyPaymentToBill(bill, 3000);
  assert.equal(p2.valid, true);
  assert.equal(p2.amountPaid, 8000);
  assert.equal(p2.balanceDue, 2000);
  assert.equal(p2.status, 'partially_paid');
  bill = {
    ...bill,
    amountPaid: p2.amountPaid,
    balanceDue: p2.balanceDue,
    status: p2.status,
    payments: buildNextBillPayments(bill, {
      id: 'pay_2',
      amount: 3000,
      date: '2026-12-11',
      receivedBy: 'Kishorbhai',
      paymentMethod: 'cash',
    }),
  };

  // Payment 3: 2000 on 2026-12-12 by Rajeshbhai via UPI
  const p3 = applyPaymentToBill(bill, 2000);
  assert.equal(p3.valid, true);
  assert.equal(p3.amountPaid, 10000);
  assert.equal(p3.balanceDue, 0);
  assert.equal(p3.status, 'paid');
  bill = {
    ...bill,
    amountPaid: p3.amountPaid,
    balanceDue: p3.balanceDue,
    status: p3.status,
    payments: buildNextBillPayments(bill, {
      id: 'pay_3',
      amount: 2000,
      date: '2026-12-12',
      receivedBy: 'Rajeshbhai',
      paymentMethod: 'upi',
    }),
  };

  const history = getEffectiveBillPayments(bill);
  assert.equal(history.length, 3);
  assert.deepEqual(
    history.map((entry) => ({
      amount: entry.amount,
      date: entry.date,
      receivedBy: entry.receivedBy,
      paymentMethod: entry.paymentMethod,
    })),
    [
      { amount: 5000, date: '2026-12-10', receivedBy: 'Smit', paymentMethod: 'upi' },
      { amount: 3000, date: '2026-12-11', receivedBy: 'Kishorbhai', paymentMethod: 'cash' },
      { amount: 2000, date: '2026-12-12', receivedBy: 'Rajeshbhai', paymentMethod: 'upi' },
    ]
  );

  // Legacy bill without payments array synthesizes one entry from amountPaid + issueDate
  const legacyBill = sampleBill({
    issueDate: '2026-10-18',
    totalAmount: 8000,
    amountPaid: 8000,
    balanceDue: 0,
    status: 'paid',
    paymentReceivedBy: 'Antrix',
    paymentMethod: 'cash',
    payments: undefined,
  });
  const synthesized = getEffectiveBillPayments(legacyBill);
  assert.equal(synthesized.length, 1);
  assert.equal(synthesized[0].amount, 8000);
  assert.equal(synthesized[0].date, '2026-10-18');
  assert.equal(synthesized[0].receivedBy, 'Antrix');
  assert.equal(synthesized[0].paymentMethod, 'cash');

  // Cap at SCHEMA_LIMITS.maxPayments
  let cappedBill = sampleBill({ totalAmount: 100000, payments: [] });
  for (let i = 0; i < SCHEMA_LIMITS.maxPayments + 5; i += 1) {
    cappedBill = {
      ...cappedBill,
      payments: buildNextBillPayments(cappedBill, {
        id: `pay_cap_${i}`,
        amount: 100,
        date: '2026-12-12',
        receivedBy: 'Smit',
        paymentMethod: 'cash',
      }),
    };
  }
  assert.equal(cappedBill.payments?.length, SCHEMA_LIMITS.maxPayments);
});

test('optional previous pending carry-forward adds to grand total without taxing pending balance or double-counting KPIs', () => {
  // Discount (10%) and tax (10%) apply ONLY to current bill (1000 -> 900 -> 990); previous pending (15000) adds directly
  const calc = calculateBillTotals(
    [{ id: '1', sku: 'RO-1', description: 'RO Booster Pump', quantity: 1, unitPrice: 1000 }],
    'percent',
    10,
    10,
    0,
    15000
  );
  assert.equal(calc.subtotal, 1000);
  assert.equal(calc.discountAmount, 100);
  assert.equal(calc.taxAmount, 90);
  assert.equal(calc.currentBillTotal, 990);
  assert.equal(calc.previousPendingAmount, 15000);
  assert.equal(calc.totalAmount, 15990);
  assert.equal(calc.balanceDue, 15990);

  // Regular customer has Bill #111 with ₹15,000 balance due
  const oldBill = sampleBill({
    id: 'bill_111',
    billNumber: '111',
    customerId: 'cust_kiran',
    issueDate: '2026-11-24',
    dueDate: '2026-12-09',
    totalAmount: 25000,
    amountPaid: 10000,
    balanceDue: 15000,
    status: 'partially_paid',
  });

  // Before attaching: customerPendingBills finds Bill #111
  assert.deepEqual(
    getCustomerPendingBills([oldBill], 'cust_kiran').map((b) => b.id),
    ['bill_111']
  );

  // New Bill #113 attaches Bill #111's ₹15,000 pending to a ₹5,000 current bill -> ₹20,000 total
  const carriedBill = sampleBill({
    id: 'bill_113',
    billNumber: '113',
    customerId: 'cust_kiran',
    issueDate: '2026-12-13',
    dueDate: '2026-12-28',
    subtotal: 5000,
    taxRate: 0,
    taxAmount: 0,
    previousPendingAmount: 15000,
    previousPendingBillIds: ['bill_111'],
    previousPendingBillNumbers: '#111',
    totalAmount: 20000,
    amountPaid: 0,
    balanceDue: 20000,
    status: 'issued',
  });

  // Carried map links bill_111 -> bill_113
  const carriedMap = getCarriedForwardBillMap([oldBill, carriedBill]);
  assert.equal(carriedMap.get('bill_111')?.id, 'bill_113');

  // Next bill for Kiranbhai sees ONLY bill_113 (₹20,000), never double-counting bill_111!
  assert.deepEqual(
    getCustomerPendingBills([oldBill, carriedBill], 'cust_kiran').map((b) => b.id),
    ['bill_113']
  );

  // KPI summary & reminder queue exclude carried-forward bill_111 so outstanding is ₹20,000 (not ₹35,000!)
  const kpi = computeKpiSummary([oldBill, carriedBill], '2026-12-13');
  assert.equal(kpi.totalOutstanding, 20000);
  assert.equal(kpi.openCount, 1);
  assert.equal(kpi.collectedTotal, 10000); // preserves ₹10,000 already collected on bill_111

  const queue = buildReminderQueue(
    [oldBill, carriedBill],
    { reminderBeforeDays: 3, reminderAfterDays: 7 },
    '2026-12-13'
  );
  assert.deepEqual(
    queue.map((q) => q.bill.id),
    ['bill_113']
  );

  // If bill_113 is later voided, bill_111 automatically becomes pending again!
  const voidedCarry: Bill = { ...carriedBill, status: 'void' };
  assert.deepEqual(
    getCustomerPendingBills([oldBill, voidedCarry], 'cust_kiran').map((b) => b.id),
    ['bill_111']
  );
});

test('technician dropdown presets include Bhautik bhai and Raju bhai with manual fallback and translations', () => {
  assert.deepEqual([...TECHNICIAN_PRESETS], ['Bhautik bhai', 'Raju bhai']);

  assert.equal(matchPresetTechnician('bhautik bhai'), 'Bhautik bhai');
  assert.equal(matchPresetTechnician('  RAJU BHAI '), 'Raju bhai');
  assert.equal(matchPresetTechnician('Rohan Patel'), null);

  assert.equal(resolveTechnicianSelectValue(''), '');
  assert.equal(resolveTechnicianSelectValue('Bhautik bhai'), 'Bhautik bhai');
  assert.equal(resolveTechnicianSelectValue('Raju bhai'), 'Raju bhai');
  assert.equal(resolveTechnicianSelectValue('Custom Tech'), MANUAL_TECHNICIAN_OPTION);

  assert.equal(formatTechnicianPresetLabel('Bhautik bhai', 'en'), 'Bhautik bhai');
  assert.equal(formatTechnicianPresetLabel('Bhautik bhai', 'hi'), 'भौतिक भाई');
  assert.equal(formatTechnicianPresetLabel('Bhautik bhai', 'gu'), 'ભૌતિક ભાઈ');
  assert.equal(formatTechnicianPresetLabel('Raju bhai', 'hi'), 'राजू भाई');
  assert.equal(formatTechnicianPresetLabel('Raju bhai', 'gu'), 'રાજુ ભાઈ');
  assert.equal(formatTechnicianPresetLabel('Custom Tech', 'gu'), 'Custom Tech');
});

test('walk-in customer IDs are valid IDs and never collide in getCustomerPendingBills', () => {
  const walkin1 = createWalkInCustomerId();
  const walkin2 = createWalkInCustomerId();
  assert.notEqual(walkin1, walkin2);
  assert.equal(isWalkInCustomerId(walkin1), true);
  assert.equal(isWalkInCustomerId('cust_kiran'), false);
  assert.match(walkin1, /^[a-zA-Z0-9_-]+$/);

  const unpaidWalkInBill = sampleBill({
    id: 'bill_walkin_1',
    customerId: walkin1,
    balanceDue: 500,
    status: 'issued',
  });
  assert.deepEqual(getCustomerPendingBills([unpaidWalkInBill], walkin1), []);
});

test('updatePaymentEntryInBill edits payment details, recalculates balance/status/reminders, and rejects invalid inputs', () => {
  const paidBill = sampleBill({
    dueDate: '2026-12-25',
    totalAmount: 21500,
    amountPaid: 21500,
    balanceDue: 0,
    status: 'paid',
    paymentReceivedBy: 'Kishorbhai',
    paymentMethod: 'upi',
    nextReminderDate: '',
    payments: [
      {
        id: 'pay_1',
        amount: 21500,
        date: '2026-12-18',
        receivedBy: 'Kishorbhai',
        paymentMethod: 'upi',
      },
    ],
  });

  // Lowering the payment reopens the bill as partially_paid and restores nextReminderDate
  const reopened = updatePaymentEntryInBill(
    paidBill,
    'pay_1',
    {
      amount: 20000,
      date: '2026-12-19',
      receivedBy: 'Smit',
      paymentMethod: 'cash',
    },
    3
  );
  assert.equal(reopened.valid, true);
  assert.equal(reopened.amountPaid, 20000);
  assert.equal(reopened.balanceDue, 1500);
  assert.equal(reopened.status, 'partially_paid');
  assert.equal(reopened.paymentReceivedBy, 'Smit');
  assert.equal(reopened.paymentMethod, 'cash');
  assert.equal(reopened.nextReminderDate, '2026-12-22');
  assert.deepEqual(reopened.payments, [
    {
      id: 'pay_1',
      amount: 20000,
      date: '2026-12-19',
      receivedBy: 'Smit',
      paymentMethod: 'cash',
    },
  ]);

  // Raising a partial payment back to full marks paid and clears nextReminderDate
  const partialBill: Bill = {
    ...paidBill,
    amountPaid: reopened.amountPaid,
    balanceDue: reopened.balanceDue,
    status: reopened.status,
    paymentReceivedBy: reopened.paymentReceivedBy,
    paymentMethod: reopened.paymentMethod,
    nextReminderDate: reopened.nextReminderDate,
    payments: reopened.payments,
  };
  const settled = updatePaymentEntryInBill(
    partialBill,
    'pay_1',
    {
      amount: 21500,
      date: '2026-12-20',
      receivedBy: 'Antrix',
      paymentMethod: 'upi',
    },
    3
  );
  assert.equal(settled.valid, true);
  assert.equal(settled.amountPaid, 21500);
  assert.equal(settled.balanceDue, 0);
  assert.equal(settled.status, 'paid');
  assert.equal(settled.paymentReceivedBy, 'Antrix');
  assert.equal(settled.paymentMethod, 'upi');
  assert.equal(settled.nextReminderDate, '');

  // Rejects overpayment, zero/negative amount, invalid date, missing ID, and void bills
  assert.equal(
    updatePaymentEntryInBill(paidBill, 'pay_1', {
      amount: 22000,
      date: '2026-12-18',
      receivedBy: 'Kishorbhai',
      paymentMethod: 'upi',
    }).valid,
    false
  );
  assert.equal(
    updatePaymentEntryInBill(paidBill, 'pay_1', {
      amount: 0,
      date: '2026-12-18',
      receivedBy: 'Kishorbhai',
      paymentMethod: 'upi',
    }).valid,
    false
  );
  assert.equal(
    updatePaymentEntryInBill(paidBill, 'pay_1', {
      amount: 1000,
      date: '18-12-2026',
      receivedBy: 'Kishorbhai',
      paymentMethod: 'upi',
    }).valid,
    false
  );
  assert.equal(
    updatePaymentEntryInBill(paidBill, 'pay_missing', {
      amount: 1000,
      date: '2026-12-18',
      receivedBy: 'Kishorbhai',
      paymentMethod: 'upi',
    }).valid,
    false
  );
  assert.equal(
    updatePaymentEntryInBill({ ...paidBill, status: 'void' }, 'pay_1', {
      amount: 1000,
      date: '2026-12-18',
      receivedBy: 'Kishorbhai',
      paymentMethod: 'upi',
    }).valid,
    false
  );

  // Legacy bill without payments array persists a normalized payments array when edited
  const legacyBill = sampleBill({
    issueDate: '2026-12-10',
    dueDate: '2026-12-25',
    totalAmount: 5000,
    amountPaid: 5000,
    balanceDue: 0,
    status: 'paid',
    paymentReceivedBy: 'Kishorbhai',
    paymentMethod: 'cash',
    payments: undefined,
  });
  const legacyEdited = updatePaymentEntryInBill(
    legacyBill,
    'pay_legacy_1',
    {
      amount: 4000,
      date: '2026-12-12',
      receivedBy: 'Smit',
      paymentMethod: 'upi',
    },
    3
  );
  assert.equal(legacyEdited.valid, true);
  assert.equal(legacyEdited.status, 'partially_paid');
  assert.equal(legacyEdited.balanceDue, 1000);
  assert.equal(legacyEdited.payments.length, 1);
  assert.equal(legacyEdited.payments[0].id, 'pay_legacy_1');
  assert.equal(legacyEdited.payments[0].receivedBy, 'Smit');
  assert.equal(legacyEdited.payments[0].paymentMethod, 'upi');
});

test('deletePaymentEntryFromBill resets balance/status/reminders and handles multi-payment bills', () => {
  const singlePaidBill = sampleBill({
    dueDate: '2026-12-25',
    totalAmount: 21500,
    amountPaid: 21500,
    balanceDue: 0,
    status: 'paid',
    paymentReceivedBy: 'Kishorbhai',
    paymentMethod: 'upi',
    nextReminderDate: '',
    payments: [
      {
        id: 'pay_1',
        amount: 21500,
        date: '2026-12-18',
        receivedBy: 'Kishorbhai',
        paymentMethod: 'upi',
      },
    ],
  });

  const cleared = deletePaymentEntryFromBill(singlePaidBill, 'pay_1', 3);
  assert.equal(cleared.valid, true);
  assert.equal(cleared.amountPaid, 0);
  assert.equal(cleared.balanceDue, 21500);
  assert.equal(cleared.status, 'issued');
  assert.equal(cleared.paymentReceivedBy, '');
  assert.equal(cleared.paymentMethod, '');
  assert.equal(cleared.nextReminderDate, '2026-12-22');
  assert.deepEqual(cleared.payments, []);

  const multiPaidBill = sampleBill({
    dueDate: '2026-12-25',
    totalAmount: 10000,
    amountPaid: 10000,
    balanceDue: 0,
    status: 'paid',
    paymentReceivedBy: 'Antrix',
    paymentMethod: 'cash',
    payments: [
      { id: 'pay_1', amount: 6000, date: '2026-12-18', receivedBy: 'Smit', paymentMethod: 'upi' },
      { id: 'pay_2', amount: 4000, date: '2026-12-19', receivedBy: 'Antrix', paymentMethod: 'cash' },
    ],
  });
  const afterDeleteLast = deletePaymentEntryFromBill(multiPaidBill, 'pay_2', 3);
  assert.equal(afterDeleteLast.valid, true);
  assert.equal(afterDeleteLast.amountPaid, 6000);
  assert.equal(afterDeleteLast.balanceDue, 4000);
  assert.equal(afterDeleteLast.status, 'partially_paid');
  assert.equal(afterDeleteLast.paymentReceivedBy, 'Smit');
  assert.equal(afterDeleteLast.paymentMethod, 'upi');
  assert.equal(afterDeleteLast.nextReminderDate, '2026-12-22');
  assert.equal(afterDeleteLast.payments.length, 1);

  assert.equal(deletePaymentEntryFromBill(singlePaidBill, 'pay_missing').valid, false);
  assert.equal(deletePaymentEntryFromBill({ ...singlePaidBill, status: 'void' }, 'pay_1').valid, false);
});
