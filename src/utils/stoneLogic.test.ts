import test from 'node:test';
import assert from 'node:assert/strict';
import type { StoneClient, StoneTransaction } from '../types/erp';
import {
  computeStoneClientStats,
  computeStoneSummary,
  computeStoneSummaryWithOpening,
  filterStoneTransactions,
  FIXED_STONE_CLIENTS,
  formatStoneClientLabel,
  mergeStoneClients,
  normalizeStonePaymentAmounts,
  validateStoneClientInput,
  validateStoneTransactionInput,
} from './stoneLogic';

const makeTx = (overrides: Partial<StoneTransaction> = {}): StoneTransaction => ({
  id: 'tx_1',
  orgId: 'org_1',
  clientId: 'stone_fixed_02_pc',
  clientName: 'Parvej Bhai',
  clientCompany: 'Chelan',
  clientCode: 'PC',
  type: 'sale',
  date: '2026-12-10',
  quantity: 10,
  unit: 'pcs',
  rate: 500,
  totalAmount: 5000,
  paymentStatus: 'paid',
  amountPaid: 5000,
  notes: 'White stone',
  createdBy: 'uid_1',
  ...overrides,
});

test('FIXED_STONE_CLIENTS contains all 22 wholesale clients with unique valid IDs and exact codes', () => {
  assert.equal(FIXED_STONE_CLIENTS.length, 22);
  const ids = new Set(FIXED_STONE_CLIENTS.map((c) => c.id));
  assert.equal(ids.size, 22);
  for (const c of FIXED_STONE_CLIENTS) {
    assert.match(c.id, /^[a-zA-Z0-9_-]+$/);
  }
  assert.equal(FIXED_STONE_CLIENTS[0].name, 'Nikunj Bhai');
  assert.equal(FIXED_STONE_CLIENTS[0].code, 'NP');
  assert.equal(FIXED_STONE_CLIENTS[11].name, 'Mahendra Bhai');
  assert.equal(FIXED_STONE_CLIENTS[11].company, 'Arihent');
  assert.equal(FIXED_STONE_CLIENTS[11].code, 'MAr');
  assert.equal(FIXED_STONE_CLIENTS[16].name, 'Real Aata Maker');
  assert.equal(FIXED_STONE_CLIENTS[16].code, '');
  assert.equal(FIXED_STONE_CLIENTS[17].name, 'Mahendra Bhai');
  assert.equal(FIXED_STONE_CLIENTS[17].company, 'Heni');
  assert.equal(FIXED_STONE_CLIENTS[17].code, 'MH');
  assert.equal(FIXED_STONE_CLIENTS[21].name, 'Nilesh Bhai');
  assert.equal(FIXED_STONE_CLIENTS[21].code, 'NA');
});

test('mergeStoneClients overrides fixed seeds by ID and appends new custom clients', () => {
  const custom: StoneClient = {
    id: 'stone_custom_1',
    orgId: 'org_1',
    name: 'Bharat Bhai',
    company: 'Diamond Stone',
    code: 'BD',
    clientType: 'customer',
    phone: '98250 11111',
    notes: 'New party',
    isFixed: false,
    createdBy: 'uid_1',
  };
  const editedFixed: StoneClient = {
    id: 'stone_fixed_02_pc',
    orgId: 'org_1',
    name: 'Parvej Bhai',
    company: 'Chelan',
    code: 'PC',
    clientType: 'both',
    phone: '99999 00000',
    notes: 'VIP wholesale',
    isFixed: true,
    createdBy: 'uid_1',
  };

  const merged = mergeStoneClients([custom, editedFixed], 'org_1');
  assert.equal(merged.length, 23);
  const pc = merged.find((c) => c.id === 'stone_fixed_02_pc');
  assert.equal(pc?.phone, '99999 00000');
  assert.equal(merged[22].id, 'stone_custom_1');
  assert.equal(formatStoneClientLabel(editedFixed), 'Parvej Bhai · Chelan (PC)');
});

test('filterStoneTransactions, computeStoneSummary, and computeStoneClientStats calculate totals accurately', () => {
  const txs: StoneTransaction[] = [
    makeTx({ id: 'tx_1', clientId: 'stone_fixed_02_pc', type: 'sale', date: '2026-12-05', totalAmount: 10000, paymentStatus: 'paid', amountPaid: 10000 }),
    makeTx({ id: 'tx_2', clientId: 'stone_fixed_02_pc', type: 'sale', date: '2026-12-15', totalAmount: 6000, paymentStatus: 'partial', amountPaid: 2500 }),
    makeTx({ id: 'tx_3', clientId: 'stone_fixed_03_rg', clientName: 'Ranjit Bhai', clientCompany: 'Goodwill', clientCode: 'RG', type: 'purchase', date: '2026-12-12', totalAmount: 7000, paymentStatus: 'unpaid', amountPaid: 0 }),
  ];

  const summary = computeStoneSummary(txs);
  assert.equal(summary.totalSales, 16000);
  assert.equal(summary.totalPurchases, 7000);
  assert.equal(summary.netBalance, 9000);
  assert.equal(summary.totalPaid, 12500);
  assert.equal(summary.totalPending, 10500);
  assert.equal(summary.salesPending, 3500);
  assert.equal(summary.purchasesPending, 7000);

  const filtered = filterStoneTransactions(txs, {
    type: 'sale',
    fromDate: '2026-12-10',
    toDate: '2026-12-31',
    search: 'chelan',
  });
  assert.deepEqual(filtered.map((t) => t.id), ['tx_2']);

  const clients = mergeStoneClients([], 'org_1');
  const stats = computeStoneClientStats(clients, txs);
  const pcStat = stats.find((s) => s.client.id === 'stone_fixed_02_pc');
  const rgStat = stats.find((s) => s.client.id === 'stone_fixed_03_rg');
  assert.equal(pcStat?.totalSales, 16000);
  assert.equal(pcStat?.totalPending, 3500);
  assert.equal(pcStat?.lastDate, '2026-12-15');
  assert.equal(rgStat?.totalPurchases, 7000);
  assert.equal(rgStat?.totalPending, 7000);
});

test('validators and payment normalization enforce valid Stone entries', () => {
  assert.ok(validateStoneClientInput({ name: '  ', company: '', code: '', phone: '', notes: '' }));
  assert.equal(validateStoneClientInput({ name: 'Kiran Bhai', company: 'Star', code: 'KS', phone: '', notes: '' }), null);

  assert.deepEqual(normalizeStonePaymentAmounts(5000, 'paid', 0), { paymentStatus: 'paid', amountPaid: 5000 });
  assert.deepEqual(normalizeStonePaymentAmounts(5000, 'unpaid', 3000), { paymentStatus: 'unpaid', amountPaid: 0 });
  assert.deepEqual(normalizeStonePaymentAmounts(5000, 'partial', 5000), { paymentStatus: 'paid', amountPaid: 5000 });
  assert.deepEqual(normalizeStonePaymentAmounts(5000, 'partial', 0), { paymentStatus: 'unpaid', amountPaid: 0 });
  assert.deepEqual(normalizeStonePaymentAmounts(5000, 'partial', 2000), { paymentStatus: 'partial', amountPaid: 2000 });

  assert.ok(
    validateStoneTransactionInput({
      clientId: '',
      date: '2026-12-10',
      quantity: 1,
      rate: 100,
      totalAmount: 100,
      paymentStatus: 'paid',
      amountPaid: 100,
      notes: '',
    })
  );
  assert.ok(
    validateStoneTransactionInput({
      clientId: 'stone_fixed_01_np',
      date: '2026-12-10',
      quantity: 1,
      rate: 100,
      totalAmount: 100,
      paymentStatus: 'partial',
      amountPaid: 150,
      notes: '',
    })
  );
  assert.equal(
    validateStoneTransactionInput({
      clientId: 'stone_fixed_01_np',
      date: '2026-12-10',
      quantity: 5,
      rate: 200,
      totalAmount: 1000,
      paymentStatus: 'partial',
      amountPaid: 400,
      notes: 'Challan #12',
    }),
    null
  );
});

test('opening balances roll up into client stats and dashboard summary accurately', () => {
  const saved: StoneClient[] = [
    {
      id: 'stone_fixed_02_pc',
      orgId: 'org_1',
      name: 'Parvej Bhai',
      company: 'Chelan',
      code: 'PC',
      clientType: 'both',
      phone: '',
      notes: '',
      isFixed: true,
      openingBalance: 12000,
      openingBalanceType: 'receivable',
      openingSales: 50000,
      openingPurchases: 0,
      createdBy: 'uid_1',
    },
    {
      id: 'stone_fixed_03_rg',
      orgId: 'org_1',
      name: 'Ranjit Bhai',
      company: 'Goodwill',
      code: 'RG',
      clientType: 'both',
      phone: '',
      notes: '',
      isFixed: true,
      openingBalance: 8000,
      openingBalanceType: 'payable',
      openingSales: 0,
      openingPurchases: 30000,
      createdBy: 'uid_1',
    },
  ];
  const clients = mergeStoneClients(saved, 'org_1');
  const txs = [
    makeTx({ id: 'tx_1', clientId: 'stone_fixed_02_pc', type: 'sale', totalAmount: 10000, paymentStatus: 'partial', amountPaid: 4000 }),
    makeTx({ id: 'tx_2', clientId: 'stone_fixed_03_rg', clientName: 'Ranjit Bhai', clientCompany: 'Goodwill', clientCode: 'RG', type: 'purchase', totalAmount: 5000, paymentStatus: 'unpaid', amountPaid: 0 }),
  ];

  const allTimeSummary = computeStoneSummaryWithOpening(clients, txs, { includeOpeningBalances: true });
  assert.equal(allTimeSummary.totalSales, 60000);
  assert.equal(allTimeSummary.totalPurchases, 35000);
  assert.equal(allTimeSummary.netBalance, 25000);
  assert.equal(allTimeSummary.salesPending, 18000); // 6000 tx + 12000 opening receivable
  assert.equal(allTimeSummary.purchasesPending, 13000); // 5000 tx + 8000 opening payable
  assert.equal(allTimeSummary.totalPending, 31000);

  const dateFilteredSummary = computeStoneSummaryWithOpening(clients, txs, { includeOpeningBalances: false });
  assert.equal(dateFilteredSummary.totalSales, 10000);
  assert.equal(dateFilteredSummary.totalPurchases, 5000);
  assert.equal(dateFilteredSummary.totalPending, 11000);

  const stats = computeStoneClientStats(clients, txs, { includeOpeningBalances: true });
  const pcStat = stats.find((s) => s.client.id === 'stone_fixed_02_pc');
  const rgStat = stats.find((s) => s.client.id === 'stone_fixed_03_rg');
  assert.equal(pcStat?.totalSales, 60000);
  assert.equal(pcStat?.totalPending, 18000);
  assert.equal(pcStat?.hasOpeningValues, true);
  assert.equal(rgStat?.totalPurchases, 35000);
  assert.equal(rgStat?.totalPending, 13000);

  assert.ok(validateStoneClientInput({ name: 'Test', company: '', code: '', phone: '', notes: '', openingBalance: -1 }));
  assert.equal(validateStoneClientInput({ name: 'Test', company: '', code: '', phone: '', notes: '', openingBalance: 5000, openingSales: 20000, openingPurchases: 0 }), null);
});
