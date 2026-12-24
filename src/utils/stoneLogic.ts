import type {
  StoneClient,
  StoneClientType,
  StoneOpeningBalanceType,
  StonePaymentStatus,
  StoneTransaction,
  StoneTransactionType,
} from '../types/erp';
import { roundCurrency } from './billingLogic';

export interface FixedStoneClientSeed {
  id: string;
  name: string;
  company: string;
  code: string;
  clientType: StoneClientType;
}

/**
 * Fixed wholesale clients & suppliers for the Stone business module.
 * Order and spellings match the user's master wholesale table.
 */
export const FIXED_STONE_CLIENTS: readonly FixedStoneClientSeed[] = [
  { id: 'stone_fixed_01_np', name: 'Nikunj Bhai', company: '', code: 'NP', clientType: 'both' },
  { id: 'stone_fixed_02_pc', name: 'Parvej Bhai', company: 'Chelan', code: 'PC', clientType: 'both' },
  { id: 'stone_fixed_03_rg', name: 'Ranjit Bhai', company: 'Goodwill', code: 'RG', clientType: 'both' },
  { id: 'stone_fixed_04_rw', name: 'Raju Bhai', company: 'Winson', code: 'RW', clientType: 'both' },
  { id: 'stone_fixed_05_pn', name: 'Pankaj Bhai', company: 'Nilam', code: 'PN', clientType: 'both' },
  { id: 'stone_fixed_06_ys', name: 'Yogesh Bhai', company: 'Shyam Ind.', code: 'YS', clientType: 'both' },
  { id: 'stone_fixed_07_ds', name: 'Devang Bhai', company: 'Sahara', code: 'DS', clientType: 'both' },
  { id: 'stone_fixed_08_ma', name: 'Mahesh Bhai', company: 'Amul', code: 'MA', clientType: 'both' },
  { id: 'stone_fixed_09_rr', name: 'Rakesh Bhai', company: 'R.V Kitchen', code: 'RR', clientType: 'both' },
  { id: 'stone_fixed_10_at', name: 'Aejaj Bhai', company: 'Tarang Ind.', code: 'AT', clientType: 'both' },
  { id: 'stone_fixed_11_ro', name: 'Ritesh Bhai', company: 'Om Ind.', code: 'RO', clientType: 'both' },
  { id: 'stone_fixed_12_mar', name: 'Mahendra Bhai', company: 'Arihent', code: 'MAr', clientType: 'both' },
  { id: 'stone_fixed_13_vs', name: 'Vipul Bhai', company: 'Shubh Eng.', code: 'VS', clientType: 'both' },
  { id: 'stone_fixed_14_ni', name: 'Navneet Bhai', company: 'Importar', code: 'NI', clientType: 'both' },
  { id: 'stone_fixed_15_js', name: 'Jayesh Bhai', company: 'Sonata', code: 'JS', clientType: 'both' },
  { id: 'stone_fixed_16_ug', name: 'Umang Bhai', company: 'Gokul', code: 'UG', clientType: 'both' },
  { id: 'stone_fixed_17_real', name: 'Real Aata Maker', company: 'Real', code: '', clientType: 'both' },
  { id: 'stone_fixed_18_mh', name: 'Mahendra Bhai', company: 'Heni', code: 'MH', clientType: 'both' },
  { id: 'stone_fixed_19_vt', name: 'Vasu Bhai', company: 'Torento', code: 'VT', clientType: 'both' },
  { id: 'stone_fixed_20_pg', name: 'Priyank Bhai', company: 'Ganesh', code: 'PG', clientType: 'both' },
  { id: 'stone_fixed_21_km', name: 'Kishor Bhai', company: 'Madhav', code: 'KM', clientType: 'both' },
  { id: 'stone_fixed_22_na', name: 'Nilesh Bhai', company: 'Avloan', code: 'NA', clientType: 'both' },
] as const;

export const STONE_UNIT_OPTIONS = ['pcs', 'kg', 'ton', 'box', 'set', 'ft'] as const;

export function normalizeStoneOpeningFields(client: Partial<StoneClient>): {
  openingBalance: number;
  openingBalanceType: StoneOpeningBalanceType;
  openingSales: number;
  openingPurchases: number;
} {
  const openingBalance = roundCurrency(Math.max(0, Number(client.openingBalance) || 0));
  const openingBalanceType: StoneOpeningBalanceType =
    client.openingBalanceType === 'payable' ? 'payable' : 'receivable';
  const openingSales = roundCurrency(Math.max(0, Number(client.openingSales) || 0));
  const openingPurchases = roundCurrency(Math.max(0, Number(client.openingPurchases) || 0));
  return { openingBalance, openingBalanceType, openingSales, openingPurchases };
}

export function hasClientOpeningValues(client: Partial<StoneClient>): boolean {
  const o = normalizeStoneOpeningFields(client);
  return o.openingBalance > 0 || o.openingSales > 0 || o.openingPurchases > 0;
}

/**
 * Merges the 22 fixed wholesale client seeds with saved Firestore client records.
 * Any saved Firestore document overrides the matching fixed seed by ID, and newly
 * added clients are appended cleanly sorted by name/company.
 */
export function mergeStoneClients(savedClients: StoneClient[], orgId: string): StoneClient[] {
  const byId = new Map<string, StoneClient>();
  for (const seed of FIXED_STONE_CLIENTS) {
    byId.set(seed.id, {
      id: seed.id,
      orgId,
      name: seed.name,
      company: seed.company,
      code: seed.code,
      clientType: seed.clientType,
      phone: '',
      notes: '',
      isFixed: true,
      openingBalance: 0,
      openingBalanceType: 'receivable',
      openingSales: 0,
      openingPurchases: 0,
      createdBy: '',
    });
  }
  for (const client of savedClients) {
    const opening = normalizeStoneOpeningFields(client);
    byId.set(client.id, {
      ...client,
      ...opening,
    });
  }
  const fixedOrder = new Map<string, number>();
  FIXED_STONE_CLIENTS.forEach((s, idx) => fixedOrder.set(s.id, idx));

  return Array.from(byId.values()).sort((a, b) => {
    const aIdx = fixedOrder.has(a.id) ? (fixedOrder.get(a.id) as number) : Number.MAX_SAFE_INTEGER;
    const bIdx = fixedOrder.has(b.id) ? (fixedOrder.get(b.id) as number) : Number.MAX_SAFE_INTEGER;
    if (aIdx !== bIdx) return aIdx - bIdx;
    const nameCmp = a.name.localeCompare(b.name);
    if (nameCmp !== 0) return nameCmp;
    return a.company.localeCompare(b.company);
  });
}

export interface StoneTransactionFilters {
  search?: string;
  type?: 'all' | StoneTransactionType;
  clientId?: string;
  paymentStatus?: 'all' | StonePaymentStatus;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string; // YYYY-MM-DD
}

export function filterStoneTransactions(
  transactions: StoneTransaction[],
  filters: StoneTransactionFilters
): StoneTransaction[] {
  const q = (filters.search || '').trim().toLowerCase();
  const type = filters.type || 'all';
  const clientId = (filters.clientId || '').trim();
  const paymentStatus = filters.paymentStatus || 'all';
  const fromDate = (filters.fromDate || '').trim();
  const toDate = (filters.toDate || '').trim();

  return transactions.filter((tx) => {
    if (type !== 'all' && tx.type !== type) return false;
    if (clientId && clientId !== 'all' && tx.clientId !== clientId) return false;
    if (paymentStatus !== 'all' && tx.paymentStatus !== paymentStatus) return false;
    if (fromDate && tx.date < fromDate) return false;
    if (toDate && tx.date > toDate) return false;
    if (q) {
      const hay = `${tx.clientName} ${tx.clientCompany} ${tx.clientCode} ${tx.notes} ${tx.type} ${tx.date}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface StoneOpeningBalanceOptions {
  includeOpeningBalances?: boolean;
  typeFilter?: 'all' | StoneTransactionType;
  paymentStatusFilter?: 'all' | StonePaymentStatus;
}

export interface StoneSummary {
  totalSales: number;
  salesCount: number;
  salesQuantity: number;
  totalPurchases: number;
  purchasesCount: number;
  purchasesQuantity: number;
  netBalance: number;
  totalPaid: number;
  totalPending: number;
  salesPending: number;
  purchasesPending: number;
  openingSales: number;
  openingPurchases: number;
  openingReceivable: number;
  openingPayable: number;
  transactionCount: number;
}

export function computeStoneSummary(transactions: StoneTransaction[]): StoneSummary {
  let totalSales = 0;
  let salesCount = 0;
  let salesQuantity = 0;
  let totalPurchases = 0;
  let purchasesCount = 0;
  let purchasesQuantity = 0;
  let totalPaid = 0;
  let salesPending = 0;
  let purchasesPending = 0;

  for (const tx of transactions) {
    const amount = Math.max(0, Number(tx.totalAmount) || 0);
    const paid = Math.min(amount, Math.max(0, Number(tx.amountPaid) || 0));
    const pending = Math.max(0, amount - paid);
    const qty = Math.max(0, Number(tx.quantity) || 0);

    totalPaid += paid;
    if (tx.type === 'sale') {
      totalSales += amount;
      salesCount += 1;
      salesQuantity += qty;
      salesPending += pending;
    } else {
      totalPurchases += amount;
      purchasesCount += 1;
      purchasesQuantity += qty;
      purchasesPending += pending;
    }
  }

  return {
    totalSales: roundCurrency(totalSales),
    salesCount,
    salesQuantity: roundCurrency(salesQuantity),
    totalPurchases: roundCurrency(totalPurchases),
    purchasesCount,
    purchasesQuantity: roundCurrency(purchasesQuantity),
    netBalance: roundCurrency(totalSales - totalPurchases),
    totalPaid: roundCurrency(totalPaid),
    totalPending: roundCurrency(salesPending + purchasesPending),
    salesPending: roundCurrency(salesPending),
    purchasesPending: roundCurrency(purchasesPending),
    openingSales: 0,
    openingPurchases: 0,
    openingReceivable: 0,
    openingPayable: 0,
    transactionCount: transactions.length,
  };
}

export function computeStoneSummaryWithOpening(
  clients: StoneClient[],
  transactions: StoneTransaction[],
  options: StoneOpeningBalanceOptions = {}
): StoneSummary {
  const base = computeStoneSummary(transactions);
  const includeOpening = options.includeOpeningBalances !== false;
  if (!includeOpening || clients.length === 0) {
    return base;
  }

  const typeFilter = options.typeFilter || 'all';
  const paymentStatusFilter = options.paymentStatusFilter || 'all';

  let openingSales = 0;
  let openingPurchases = 0;
  let openingReceivable = 0;
  let openingPayable = 0;

  for (const client of clients) {
    const o = normalizeStoneOpeningFields(client);
    if (typeFilter !== 'purchase') {
      openingSales += o.openingSales;
    }
    if (typeFilter !== 'sale') {
      openingPurchases += o.openingPurchases;
    }
    if (paymentStatusFilter !== 'paid' && o.openingBalance > 0) {
      if (o.openingBalanceType === 'receivable' && typeFilter !== 'purchase') {
        openingReceivable += o.openingBalance;
      } else if (o.openingBalanceType === 'payable' && typeFilter !== 'sale') {
        openingPayable += o.openingBalance;
      }
    }
  }

  const totalSales = roundCurrency(base.totalSales + openingSales);
  const totalPurchases = roundCurrency(base.totalPurchases + openingPurchases);
  const salesPending = roundCurrency(base.salesPending + openingReceivable);
  const purchasesPending = roundCurrency(base.purchasesPending + openingPayable);

  return {
    ...base,
    totalSales,
    totalPurchases,
    netBalance: roundCurrency(totalSales - totalPurchases),
    salesPending,
    purchasesPending,
    totalPending: roundCurrency(salesPending + purchasesPending),
    openingSales: roundCurrency(openingSales),
    openingPurchases: roundCurrency(openingPurchases),
    openingReceivable: roundCurrency(openingReceivable),
    openingPayable: roundCurrency(openingPayable),
  };
}

export interface StoneClientStat {
  client: StoneClient;
  totalSales: number;
  salesCount: number;
  totalPurchases: number;
  purchasesCount: number;
  totalPaid: number;
  pendingSales: number;
  pendingPurchases: number;
  totalPending: number;
  openingSales: number;
  openingPurchases: number;
  openingBalance: number;
  openingBalanceType: StoneOpeningBalanceType;
  hasOpeningValues: boolean;
  transactionCount: number;
  lastDate: string;
}

export function computeStoneClientStats(
  clients: StoneClient[],
  transactions: StoneTransaction[],
  options: StoneOpeningBalanceOptions = {}
): StoneClientStat[] {
  const byClient = new Map<string, StoneTransaction[]>();
  for (const tx of transactions) {
    const list = byClient.get(tx.clientId) || [];
    list.push(tx);
    byClient.set(tx.clientId, list);
  }

  const includeOpening = options.includeOpeningBalances !== false;
  const typeFilter = options.typeFilter || 'all';
  const paymentStatusFilter = options.paymentStatusFilter || 'all';

  return clients.map((client) => {
    const clientTxs = byClient.get(client.id) || [];
    const summary = computeStoneSummaryWithOpening([client], clientTxs, {
      includeOpeningBalances: includeOpening,
      typeFilter,
      paymentStatusFilter,
    });
    const opening = normalizeStoneOpeningFields(client);
    let lastDate = '';
    for (const tx of clientTxs) {
      if (tx.date > lastDate) lastDate = tx.date;
    }
    return {
      client,
      totalSales: summary.totalSales,
      salesCount: summary.salesCount,
      totalPurchases: summary.totalPurchases,
      purchasesCount: summary.purchasesCount,
      totalPaid: summary.totalPaid,
      pendingSales: summary.salesPending,
      pendingPurchases: summary.purchasesPending,
      totalPending: summary.totalPending,
      openingSales: opening.openingSales,
      openingPurchases: opening.openingPurchases,
      openingBalance: opening.openingBalance,
      openingBalanceType: opening.openingBalanceType,
      hasOpeningValues: hasClientOpeningValues(client),
      transactionCount: clientTxs.length,
      lastDate,
    };
  });
}

export function validateStoneClientInput(input: {
  name: string;
  company: string;
  code: string;
  phone: string;
  notes: string;
  openingBalance?: number;
  openingSales?: number;
  openingPurchases?: number;
}): string | null {
  const name = input.name.trim();
  if (!name) return 'Enter a client or supplier name.';
  if (name.length > 120) return 'Client name must be 120 characters or fewer.';
  if (input.company.trim().length > 120) return 'Company name must be 120 characters or fewer.';
  if (input.code.trim().length > 24) return 'Client code must be 24 characters or fewer.';
  if (input.phone.trim().length > 120) return 'Phone number must be 120 characters or fewer.';
  if (input.notes.trim().length > 500) return 'Notes must be 500 characters or fewer.';

  const numericChecks: Array<[string, number | undefined]> = [
    ['Opening balance', input.openingBalance],
    ['Opening sales', input.openingSales],
    ['Opening purchases', input.openingPurchases],
  ];
  for (const [label, value] of numericChecks) {
    if (value !== undefined) {
      if (!Number.isFinite(value) || value < 0) return `${label} cannot be negative.`;
      if (value > 1_000_000_000) return `${label} exceeds the supported limit.`;
    }
  }
  return null;
}

export function normalizeStonePaymentAmounts(
  totalAmount: number,
  paymentStatus: StonePaymentStatus,
  rawAmountPaid: number
): { paymentStatus: StonePaymentStatus; amountPaid: number } {
  const safeTotal = roundCurrency(Math.max(0, Number(totalAmount) || 0));
  if (paymentStatus === 'paid') {
    return { paymentStatus: 'paid', amountPaid: safeTotal };
  }
  if (paymentStatus === 'unpaid') {
    return { paymentStatus: 'unpaid', amountPaid: 0 };
  }
  const safePaid = roundCurrency(Math.min(safeTotal, Math.max(0, Number(rawAmountPaid) || 0)));
  if (safePaid >= safeTotal && safeTotal > 0) {
    return { paymentStatus: 'paid', amountPaid: safeTotal };
  }
  if (safePaid <= 0) {
    return { paymentStatus: 'unpaid', amountPaid: 0 };
  }
  return { paymentStatus: 'partial', amountPaid: safePaid };
}

export function validateStoneTransactionInput(input: {
  clientId: string;
  date: string;
  quantity: number;
  rate: number;
  totalAmount: number;
  paymentStatus: StonePaymentStatus;
  amountPaid: number;
  notes: string;
}): string | null {
  if (!input.clientId.trim()) return 'Select a wholesale client or supplier.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) return 'Enter a valid date (YYYY-MM-DD).';
  if (!Number.isFinite(input.quantity) || input.quantity < 0) return 'Quantity cannot be negative.';
  if (!Number.isFinite(input.rate) || input.rate < 0) return 'Rate cannot be negative.';
  if (!Number.isFinite(input.totalAmount) || input.totalAmount <= 0) {
    return 'Enter a total amount greater than zero.';
  }
  if (input.totalAmount > 1_000_000_000) return 'Total amount exceeds the supported limit.';
  if (input.paymentStatus === 'partial') {
    if (!Number.isFinite(input.amountPaid) || input.amountPaid < 0) {
      return 'Paid amount cannot be negative.';
    }
    if (input.amountPaid > input.totalAmount + 0.01) {
      return 'Paid amount cannot exceed the total amount.';
    }
  }
  if (input.notes.trim().length > 500) return 'Notes must be 500 characters or fewer.';
  return null;
}

export function formatStoneClientLabel(client: Pick<StoneClient, 'name' | 'company' | 'code'>): string {
  const parts = [client.name];
  if (client.company) parts.push(client.company);
  const label = parts.join(' · ');
  return client.code ? `${label} (${client.code})` : label;
}
