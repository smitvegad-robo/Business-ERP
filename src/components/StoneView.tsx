import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  Calendar,
  ChevronRight,
  Gem,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useErp, type StoneOpeningBalanceBulkEntry } from '../context/ErpContext';
import type {
  StoneClient,
  StoneClientType,
  StoneOpeningBalanceType,
  StonePaymentStatus,
  StoneTransaction,
  StoneTransactionType,
} from '../types/erp';
import {
  CURRENCY_META,
  formatCurrency,
  formatDisplayDate,
  getTodayIsoDate,
  roundCurrency,
} from '../utils/billingLogic';
import {
  computeStoneClientStats,
  computeStoneSummaryWithOpening,
  filterStoneTransactions,
  formatStoneClientLabel,
  hasClientOpeningValues,
  normalizeStoneOpeningFields,
  normalizeStonePaymentAmounts,
  STONE_UNIT_OPTIONS,
  validateStoneClientInput,
  validateStoneTransactionInput,
} from '../utils/stoneLogic';
import { TText } from './TText';

type StoneSubTab = 'clients' | 'ledger';
type DatePreset = 'all' | 'this_month' | 'last_30' | 'custom';
type ClientSort = 'order' | 'sales_desc' | 'purchase_desc' | 'pending_desc';

function getDateRangeForPreset(
  preset: DatePreset,
  customFrom: string,
  customTo: string
): { fromDate: string; toDate: string } {
  const today = getTodayIsoDate();
  if (preset === 'this_month') {
    return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
  }
  if (preset === 'last_30') {
    const dt = new Date(`${today}T00:00:00`);
    dt.setDate(dt.getDate() - 29);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return { fromDate: `${yyyy}-${mm}-${dd}`, toDate: today };
  }
  if (preset === 'custom') {
    return { fromDate: customFrom, toDate: customTo };
  }
  return { fromDate: '', toDate: '' };
}

function paymentStatusBadgeClass(status: StonePaymentStatus): string {
  if (status === 'paid') {
    return 'bg-slate-100 text-slate-900 border border-slate-300';
  }
  if (status === 'partial') {
    return 'bg-orange-50 text-orange-700 border border-orange-200';
  }
  return 'bg-red-50 text-red-700 border border-red-200';
}

function paymentStatusLabel(status: StonePaymentStatus): string {
  if (status === 'paid') return 'Paid';
  if (status === 'partial') return 'Partial';
  return 'Unpaid';
}

function clientTypeLabel(type: StoneClientType): string {
  if (type === 'customer') return 'Customer';
  if (type === 'supplier') return 'Supplier';
  return 'Buyer & Supplier';
}

export function StoneView() {
  const {
    organization,
    stoneClients,
    stoneTransactions,
    language,
    currentUserRole,
    saveStoneClient,
    saveStoneOpeningBalancesBulk,
    deleteStoneClient,
    createStoneTransaction,
    updateStoneTransaction,
    deleteStoneTransaction,
  } = useErp();

  const currency = organization?.currency || 'INR';
  const currencySymbol = CURRENCY_META[currency]?.symbol || '₹';
  const isAdmin = currentUserRole === 'admin';

  // Dashboard navigation & filters
  const [subTab, setSubTab] = useState<StoneSubTab>('clients');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | StoneTransactionType>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StonePaymentStatus>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [clientSort, setClientSort] = useState<ClientSort>('order');
  const [onlyActiveClients, setOnlyActiveClients] = useState(false);

  // Client profile specific filters
  const [profileTypeFilter, setProfileTypeFilter] = useState<'all' | StoneTransactionType>('all');
  const [profileStatusFilter, setProfileStatusFilter] = useState<'all' | StonePaymentStatus>('all');
  const [profileDatePreset, setProfileDatePreset] = useState<DatePreset>('all');
  const [profileCustomFrom, setProfileCustomFrom] = useState('');
  const [profileCustomTo, setProfileCustomTo] = useState('');

  // Inline delete confirmations (never use window.confirm)
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  // Add/Edit Client modal state
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<StoneClient | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientCode, setClientCode] = useState('');
  const [clientType, setClientType] = useState<StoneClientType>('both');
  const [clientPhone, setClientPhone] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [clientOpeningBalance, setClientOpeningBalance] = useState('');
  const [clientOpeningBalanceType, setClientOpeningBalanceType] =
    useState<StoneOpeningBalanceType>('receivable');
  const [clientOpeningSales, setClientOpeningSales] = useState('');
  const [clientOpeningPurchases, setClientOpeningPurchases] = useState('');
  const [clientFormError, setClientFormError] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);

  // Bulk Opening Balances modal state
  const [bulkModalOpen, setBulkModalOpen] = useState(false);

  // Add/Edit Transaction modal state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<StoneTransaction | null>(null);
  const [txType, setTxType] = useState<StoneTransactionType>('sale');
  const [txClientId, setTxClientId] = useState('');
  const [txDate, setTxDate] = useState(getTodayIsoDate());
  const [txQtyInput, setTxQtyInput] = useState('1');
  const [txUnit, setTxUnit] = useState('pcs');
  const [txRateInput, setTxRateInput] = useState('');
  const [txTotalInput, setTxTotalInput] = useState('');
  const [txTotalManuallyEdited, setTxTotalManuallyEdited] = useState(false);
  const [txPaymentStatus, setTxPaymentStatus] = useState<StonePaymentStatus>('paid');
  const [txAmountPaidInput, setTxAmountPaidInput] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txFormError, setTxFormError] = useState<string | null>(null);
  const [savingTx, setSavingTx] = useState(false);

  // Ensure selected client still exists
  const selectedClient = useMemo(
    () => (selectedClientId ? stoneClients.find((c) => c.id === selectedClientId) || null : null),
    [stoneClients, selectedClientId]
  );

  useEffect(() => {
    if (selectedClientId && !selectedClient) {
      setSelectedClientId(null);
    }
  }, [selectedClientId, selectedClient]);

  // Dashboard filtered transactions & KPIs
  const dashboardRange = useMemo(
    () => getDateRangeForPreset(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const filteredTransactions = useMemo(
    () =>
      filterStoneTransactions(stoneTransactions, {
        search,
        type: typeFilter,
        clientId: clientFilter,
        paymentStatus: statusFilter,
        fromDate: dashboardRange.fromDate,
        toDate: dashboardRange.toDate,
      }),
    [stoneTransactions, search, typeFilter, clientFilter, statusFilter, dashboardRange]
  );

  const includeDashboardOpening = datePreset === 'all';

  const clientsForDashboardSummary = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stoneClients.filter((c) => {
      if (clientFilter !== 'all' && c.id !== clientFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.company} ${c.code} ${c.phone} ${c.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stoneClients, clientFilter, search]);

  const dashboardSummary = useMemo(
    () =>
      computeStoneSummaryWithOpening(clientsForDashboardSummary, filteredTransactions, {
        includeOpeningBalances: includeDashboardOpening,
        typeFilter,
        paymentStatusFilter: statusFilter,
      }),
    [clientsForDashboardSummary, filteredTransactions, includeDashboardOpening, typeFilter, statusFilter]
  );

  // Client stats computed over the active type/status/date filters (not text search, so searching matches client name/company/code cleanly)
  const transactionsForClientStats = useMemo(
    () =>
      filterStoneTransactions(stoneTransactions, {
        type: typeFilter,
        clientId: clientFilter,
        paymentStatus: statusFilter,
        fromDate: dashboardRange.fromDate,
        toDate: dashboardRange.toDate,
      }),
    [stoneTransactions, typeFilter, clientFilter, statusFilter, dashboardRange]
  );

  const allClientStats = useMemo(
    () =>
      computeStoneClientStats(stoneClients, transactionsForClientStats, {
        includeOpeningBalances: includeDashboardOpening,
        typeFilter,
        paymentStatusFilter: statusFilter,
      }),
    [stoneClients, transactionsForClientStats, includeDashboardOpening, typeFilter, statusFilter]
  );

  const activeClientCount = useMemo(
    () => allClientStats.filter((s) => s.transactionCount > 0 || s.hasOpeningValues).length,
    [allClientStats]
  );

  const filteredClientStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = allClientStats.filter((stat) => {
      if (clientFilter !== 'all' && stat.client.id !== clientFilter) return false;
      if (onlyActiveClients && stat.transactionCount === 0 && !stat.hasOpeningValues) return false;
      if (q) {
        const hay =
          `${stat.client.name} ${stat.client.company} ${stat.client.code} ${stat.client.phone} ${stat.client.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (clientSort === 'sales_desc') {
      list = [...list].sort((a, b) => b.totalSales - a.totalSales || a.client.name.localeCompare(b.client.name));
    } else if (clientSort === 'purchase_desc') {
      list = [...list].sort(
        (a, b) => b.totalPurchases - a.totalPurchases || a.client.name.localeCompare(b.client.name)
      );
    } else if (clientSort === 'pending_desc') {
      list = [...list].sort((a, b) => b.totalPending - a.totalPending || a.client.name.localeCompare(b.client.name));
    }
    return list;
  }, [allClientStats, clientFilter, onlyActiveClients, search, clientSort]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    typeFilter !== 'all' ||
    clientFilter !== 'all' ||
    statusFilter !== 'all' ||
    datePreset !== 'all' ||
    onlyActiveClients;

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setClientFilter('all');
    setStatusFilter('all');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setOnlyActiveClients(false);
  };

  // Profile view filtered transactions & summary
  const profileRange = useMemo(
    () => getDateRangeForPreset(profileDatePreset, profileCustomFrom, profileCustomTo),
    [profileDatePreset, profileCustomFrom, profileCustomTo]
  );

  const profileTransactions = useMemo(() => {
    if (!selectedClient) return [];
    return filterStoneTransactions(stoneTransactions, {
      clientId: selectedClient.id,
      type: profileTypeFilter,
      paymentStatus: profileStatusFilter,
      fromDate: profileRange.fromDate,
      toDate: profileRange.toDate,
    });
  }, [selectedClient, stoneTransactions, profileTypeFilter, profileStatusFilter, profileRange]);

  const includeProfileOpening = profileDatePreset === 'all';

  const profileSummary = useMemo(() => {
    if (!selectedClient) {
      return computeStoneSummaryWithOpening([], []);
    }
    return computeStoneSummaryWithOpening([selectedClient], profileTransactions, {
      includeOpeningBalances: includeProfileOpening,
      typeFilter: profileTypeFilter,
      paymentStatusFilter: profileStatusFilter,
    });
  }, [selectedClient, profileTransactions, includeProfileOpening, profileTypeFilter, profileStatusFilter]);

  const profileAllTimeSummary = useMemo(() => {
    if (!selectedClient) return null;
    return computeStoneSummaryWithOpening(
      [selectedClient],
      stoneTransactions.filter((tx) => tx.clientId === selectedClient.id),
      { includeOpeningBalances: true }
    );
  }, [selectedClient, stoneTransactions]);

  // Modal openers
  const openAddClientModal = () => {
    setEditingClient(null);
    setClientName('');
    setClientCompany('');
    setClientCode('');
    setClientType('both');
    setClientPhone('');
    setClientNotes('');
    setClientOpeningBalance('');
    setClientOpeningBalanceType('receivable');
    setClientOpeningSales('');
    setClientOpeningPurchases('');
    setClientFormError(null);
    setClientModalOpen(true);
  };

  const openEditClientModal = (client: StoneClient) => {
    const o = normalizeStoneOpeningFields(client);
    setEditingClient(client);
    setClientName(client.name);
    setClientCompany(client.company);
    setClientCode(client.code);
    setClientType(client.clientType);
    setClientPhone(client.phone);
    setClientNotes(client.notes);
    setClientOpeningBalance(o.openingBalance > 0 ? String(o.openingBalance) : '');
    setClientOpeningBalanceType(o.openingBalanceType);
    setClientOpeningSales(o.openingSales > 0 ? String(o.openingSales) : '');
    setClientOpeningPurchases(o.openingPurchases > 0 ? String(o.openingPurchases) : '');
    setClientFormError(null);
    setClientModalOpen(true);
  };

  const openAddTxModal = (preset?: { clientId?: string; type?: StoneTransactionType }) => {
    setEditingTx(null);
    setTxType(preset?.type || (typeFilter === 'purchase' ? 'purchase' : 'sale'));
    setTxClientId(
      preset?.clientId ||
        (clientFilter !== 'all' ? clientFilter : stoneClients[0]?.id || '')
    );
    setTxDate(getTodayIsoDate());
    setTxQtyInput('1');
    setTxUnit('pcs');
    setTxRateInput('');
    setTxTotalInput('');
    setTxTotalManuallyEdited(false);
    setTxPaymentStatus('paid');
    setTxAmountPaidInput('');
    setTxNotes('');
    setTxFormError(null);
    setTxModalOpen(true);
  };

  const openEditTxModal = (tx: StoneTransaction) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setTxClientId(tx.clientId);
    setTxDate(tx.date);
    setTxQtyInput(String(tx.quantity ?? 0));
    setTxUnit(tx.unit || 'pcs');
    setTxRateInput(tx.rate ? String(tx.rate) : '');
    setTxTotalInput(String(tx.totalAmount ?? 0));
    setTxTotalManuallyEdited(true);
    setTxPaymentStatus(tx.paymentStatus);
    setTxAmountPaidInput(String(tx.amountPaid ?? 0));
    setTxNotes(tx.notes || '');
    setTxFormError(null);
    setTxModalOpen(true);
  };

  // Auto-calculate total = qty * rate while not manually overridden
  const handleQtyChange = (val: string) => {
    setTxQtyInput(val);
    if (!txTotalManuallyEdited) {
      const q = Number(val);
      const r = Number(txRateInput);
      if (Number.isFinite(q) && Number.isFinite(r) && q >= 0 && r >= 0 && txRateInput !== '') {
        setTxTotalInput(String(roundCurrency(q * r)));
      }
    }
  };

  const handleRateChange = (val: string) => {
    setTxRateInput(val);
    if (!txTotalManuallyEdited) {
      const q = Number(txQtyInput);
      const r = Number(val);
      if (Number.isFinite(q) && Number.isFinite(r) && q >= 0 && r >= 0 && val !== '') {
        setTxTotalInput(String(roundCurrency(q * r)));
      }
    }
  };

  const handleTotalChange = (val: string) => {
    setTxTotalInput(val);
    setTxTotalManuallyEdited(true);
  };

  const handleSaveClient = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const openingBalance = clientOpeningBalance.trim() === '' ? 0 : Number(clientOpeningBalance);
    const openingSales = clientOpeningSales.trim() === '' ? 0 : Number(clientOpeningSales);
    const openingPurchases =
      clientOpeningPurchases.trim() === '' ? 0 : Number(clientOpeningPurchases);

    const validationErr = validateStoneClientInput({
      name: clientName,
      company: clientCompany,
      code: clientCode,
      phone: clientPhone,
      notes: clientNotes,
      openingBalance,
      openingSales,
      openingPurchases,
    });
    if (validationErr) {
      setClientFormError(validationErr);
      return;
    }

    setClientFormError(null);
    setSavingClient(true);
    try {
      const saved = await saveStoneClient({
        id: editingClient?.id,
        name: clientName,
        company: clientCompany,
        code: clientCode,
        clientType,
        phone: clientPhone,
        notes: clientNotes,
        isFixed: editingClient?.isFixed ?? false,
        openingBalance: roundCurrency(Math.max(0, openingBalance)),
        openingBalanceType: clientOpeningBalanceType,
        openingSales: roundCurrency(Math.max(0, openingSales)),
        openingPurchases: roundCurrency(Math.max(0, openingPurchases)),
      });
      setClientModalOpen(false);
      if (!editingClient && !selectedClientId) {
        // Keep user on dashboard; new client appears immediately in the list
      } else if (editingClient && selectedClientId === saved.id) {
        setSelectedClientId(saved.id);
      }
    } catch (err) {
      setClientFormError(err instanceof Error ? err.message : 'Unable to save client.');
    } finally {
      setSavingClient(false);
    }
  };

  const handleConfirmDeleteClient = async (clientId: string) => {
    setDeletingClientId(clientId);
    try {
      await deleteStoneClient(clientId);
      setConfirmDeleteClientId(null);
      if (selectedClientId === clientId) {
        setSelectedClientId(null);
      }
    } finally {
      setDeletingClientId(null);
    }
  };

  const handleSaveTx = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const quantity = Number(txQtyInput || 0);
    const rate = Number(txRateInput || 0);
    const totalAmount = Number(txTotalInput || 0);
    const rawPaid = Number(txAmountPaidInput || 0);

    const validationErr = validateStoneTransactionInput({
      clientId: txClientId,
      date: txDate,
      quantity,
      rate,
      totalAmount,
      paymentStatus: txPaymentStatus,
      amountPaid: rawPaid,
      notes: txNotes,
    });
    if (validationErr) {
      setTxFormError(validationErr);
      return;
    }

    const normalized = normalizeStonePaymentAmounts(totalAmount, txPaymentStatus, rawPaid);
    setTxFormError(null);
    setSavingTx(true);
    try {
      if (editingTx) {
        await updateStoneTransaction(editingTx, {
          clientId: txClientId,
          type: txType,
          date: txDate,
          quantity,
          unit: txUnit.trim() || 'pcs',
          rate,
          totalAmount: roundCurrency(totalAmount),
          paymentStatus: normalized.paymentStatus,
          amountPaid: normalized.amountPaid,
          notes: txNotes,
        });
      } else {
        await createStoneTransaction({
          clientId: txClientId,
          type: txType,
          date: txDate,
          quantity,
          unit: txUnit.trim() || 'pcs',
          rate,
          totalAmount: roundCurrency(totalAmount),
          paymentStatus: normalized.paymentStatus,
          amountPaid: normalized.amountPaid,
          notes: txNotes,
        });
      }
      setTxModalOpen(false);
    } catch (err) {
      setTxFormError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSavingTx(false);
    }
  };

  const handleConfirmDeleteTx = async (txId: string) => {
    setDeletingTxId(txId);
    try {
      await deleteStoneTransaction(txId);
      setConfirmDeleteTxId(null);
    } finally {
      setDeletingTxId(null);
    }
  };

  const openClientProfile = (clientId: string) => {
    setSelectedClientId(clientId);
    setProfileTypeFilter('all');
    setProfileStatusFilter('all');
    setProfileDatePreset('all');
    setProfileCustomFrom('');
    setProfileCustomTo('');
    setConfirmDeleteTxId(null);
    setConfirmDeleteClientId(null);
  };

  // Shared Transaction Table / Mobile Cards Renderer
  const renderTransactionRows = (rows: StoneTransaction[], showClientColumn: boolean) => {
    if (rows.length === 0) {
      return (
        <div className="py-12 px-6 text-center">
          <Gem className="w-8 h-8 text-slate-300 mx-auto mb-2.5" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700">No stone entries match this view</p>
          <p className="text-xs text-slate-500 mt-1">
            Add a sale or purchase entry to track wholesale client totals and balances.
          </p>
          <button
            type="button"
            onClick={() => openAddTxModal(selectedClient ? { clientId: selectedClient.id } : undefined)}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Sale / Purchase</span>
          </button>
        </div>
      );
    }

    return (
      <>
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Date</th>
                {showClientColumn && <th className="py-3 px-4">Client / Supplier</th>}
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Rate</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {rows.map((tx) => {
                const pending = Math.max(0, roundCurrency(tx.totalAmount - tx.amountPaid));
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600 font-mono tabular-nums text-xs">
                      {formatDisplayDate(tx.date, language)}
                    </td>
                    {showClientColumn && (
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => openClientProfile(tx.clientId)}
                          className="text-left group"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-slate-900 group-hover:text-blue-700 transition-colors">
                              <TText text={tx.clientName} />
                            </span>
                            {tx.clientCode && (
                              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {tx.clientCode}
                              </span>
                            )}
                          </div>
                          {tx.clientCompany && (
                            <p className="text-xs text-slate-500 truncate max-w-[180px]">
                              <TText text={tx.clientCompany} />
                            </p>
                          )}
                        </button>
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                          tx.type === 'sale'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {tx.type === 'sale' ? (
                          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                        )}
                        {tx.type === 'sale' ? 'Sale' : 'Purchase'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-slate-700 text-xs">
                      {tx.quantity} {tx.unit}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-slate-600 text-xs">
                      {tx.rate > 0 ? formatCurrency(tx.rate, currency) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(tx.totalAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs">
                      <div className="text-slate-700">{formatCurrency(tx.amountPaid, currency)}</div>
                      {pending > 0 && (
                        <div className="text-[11px] text-red-600">
                          Due {formatCurrency(pending, currency)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${paymentStatusBadgeClass(
                          tx.paymentStatus
                        )}`}
                      >
                        {paymentStatusLabel(tx.paymentStatus)}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-[180px] truncate text-xs text-slate-500" title={tx.notes}>
                      {tx.notes ? <TText text={tx.notes} /> : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      {confirmDeleteTxId === tx.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingTxId === tx.id}
                            onClick={() => void handleConfirmDeleteTx(tx.id)}
                            className="px-2 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded transition-colors disabled:opacity-50"
                          >
                            {deletingTxId === tx.id ? '...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTxId(null)}
                            className="px-2 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditTxModal(tx)}
                            aria-label="Edit entry"
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTxId(tx.id)}
                              aria-label="Delete entry"
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {rows.map((tx) => {
            const pending = Math.max(0, roundCurrency(tx.totalAmount - tx.amountPaid));
            return (
              <div key={tx.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {showClientColumn ? (
                      <button
                        type="button"
                        onClick={() => openClientProfile(tx.clientId)}
                        className="text-left"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">
                            <TText text={tx.clientName} />
                          </span>
                          {tx.clientCode && (
                            <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {tx.clientCode}
                            </span>
                          )}
                        </div>
                        {tx.clientCompany && (
                          <p className="text-xs text-slate-500 truncate">
                            <TText text={tx.clientCompany} />
                          </p>
                        )}
                      </button>
                    ) : (
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {formatDisplayDate(tx.date, language)}
                      </span>
                    )}
                    {showClientColumn && (
                      <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                        {formatDisplayDate(tx.date, language)}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-sm font-bold text-slate-900">
                      {formatCurrency(tx.totalAmount, currency)}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                        tx.type === 'sale'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {tx.type === 'sale' ? 'Sale' : 'Purchase'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="font-mono tabular-nums">
                    {tx.quantity} {tx.unit}
                    {tx.rate > 0 ? ` × ${formatCurrency(tx.rate, currency)}` : ''}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${paymentStatusBadgeClass(
                      tx.paymentStatus
                    )}`}
                  >
                    {paymentStatusLabel(tx.paymentStatus)}
                    {pending > 0 ? ` · Due ${formatCurrency(pending, currency)}` : ''}
                  </span>
                </div>

                {tx.notes && (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded px-2.5 py-1.5">
                    <TText text={tx.notes} />
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  {confirmDeleteTxId === tx.id ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingTxId === tx.id}
                        onClick={() => void handleConfirmDeleteTx(tx.id)}
                        className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded"
                      >
                        {deletingTxId === tx.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTxId(null)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 rounded"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditTxModal(tx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTxId(tx.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // ================= CLIENT PROFILE VIEW =================
  if (selectedClient) {
    const isCustomClient = !selectedClient.isFixed;
    return (
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedClientId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 w-fit"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Stone Dashboard</span>
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => openEditClientModal(selectedClient)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit Client</span>
              </button>
              <button
                type="button"
                onClick={() => openAddTxModal({ clientId: selectedClient.id, type: 'sale' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Sale</span>
              </button>
              <button
                type="button"
                onClick={() => openAddTxModal({ clientId: selectedClient.id, type: 'purchase' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Purchase</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pt-2 border-t border-slate-100">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 font-mono font-bold text-sm flex items-center justify-center shrink-0">
                {selectedClient.code || selectedClient.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    <TText text={selectedClient.name} />
                  </h2>
                  {selectedClient.code && (
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      {selectedClient.code}
                    </span>
                  )}
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-50 text-slate-600 border border-slate-200">
                    {selectedClient.isFixed ? 'Fixed Wholesale' : 'Added Client'}
                  </span>
                </div>
                <div className="flex items-center gap-x-4 gap-y-1 flex-wrap mt-1 text-xs text-slate-600">
                  {selectedClient.company && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      <TText text={selectedClient.company} />
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    {clientTypeLabel(selectedClient.clientType)}
                  </span>
                  {selectedClient.phone && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      {selectedClient.phone}
                    </span>
                  )}
                </div>
                {selectedClient.notes && (
                  <p className="text-xs text-slate-500 mt-2">
                    <TText text={selectedClient.notes} />
                  </p>
                )}
              </div>
            </div>

            {isAdmin && isCustomClient && (
              <div className="shrink-0">
                {confirmDeleteClientId === selectedClient.id ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingClientId === selectedClient.id}
                      onClick={() => void handleConfirmDeleteClient(selectedClient.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
                    >
                      {deletingClientId === selectedClient.id ? 'Removing...' : 'Confirm Remove'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteClientId(null)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteClientId(selectedClient.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove Client</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Client KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Sales (Bought from us)</span>
              <ArrowUpRight className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 mt-1.5">
              {formatCurrency(profileSummary.totalSales, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
              {profileSummary.salesCount} entr{profileSummary.salesCount === 1 ? 'y' : 'ies'}
              {profileSummary.openingSales > 0
                ? ` · Incl. OB ${formatCurrency(profileSummary.openingSales, currency)}`
                : ` · Qty ${profileSummary.salesQuantity}`}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Purchases (We bought)</span>
              <ArrowDownLeft className="w-4 h-4 text-blue-600" aria-hidden="true" />
            </div>
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 mt-1.5">
              {formatCurrency(profileSummary.totalPurchases, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
              {profileSummary.purchasesCount} entr{profileSummary.purchasesCount === 1 ? 'y' : 'ies'}
              {profileSummary.openingPurchases > 0
                ? ` · Incl. OB ${formatCurrency(profileSummary.openingPurchases, currency)}`
                : ` · Qty ${profileSummary.purchasesQuantity}`}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Total Paid</span>
              <Wallet className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 mt-1.5">
              {formatCurrency(profileSummary.totalPaid, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
              All-time: {formatCurrency(profileAllTimeSummary?.totalPaid ?? 0, currency)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Pending Balance</span>
              <Calendar className="w-4 h-4 text-orange-500" aria-hidden="true" />
            </div>
            <p
              className={`font-mono tabular-nums text-lg sm:text-xl font-bold mt-1.5 ${
                profileSummary.totalPending > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatCurrency(profileSummary.totalPending, currency)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums truncate">
              Sales {formatCurrency(profileSummary.salesPending, currency)} · Pur {formatCurrency(profileSummary.purchasesPending, currency)}
            </p>
          </div>
        </div>

        {/* Client Transactions Ledger */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Transaction History ({profileTransactions.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Every stone sale and purchase recorded for {selectedClient.name}.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={profileTypeFilter}
                onChange={(e) => setProfileTypeFilter(e.target.value as 'all' | StoneTransactionType)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="all">All Types</option>
                <option value="sale">Sales Only</option>
                <option value="purchase">Purchases Only</option>
              </select>
              <select
                value={profileStatusFilter}
                onChange={(e) => setProfileStatusFilter(e.target.value as 'all' | StonePaymentStatus)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="all">All Status</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
              </select>
              <select
                value={profileDatePreset}
                onChange={(e) => setProfileDatePreset(e.target.value as DatePreset)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="all">All Time (incl. opening)</option>
                <option value="this_month">This Month</option>
                <option value="last_30">Last 30 Days</option>
                <option value="custom">Custom Dates</option>
              </select>
              {profileDatePreset === 'custom' && (
                <>
                  <input
                    type="date"
                    value={profileCustomFrom}
                    onChange={(e) => setProfileCustomFrom(e.target.value)}
                    aria-label="From date"
                    className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                  />
                  <input
                    type="date"
                    value={profileCustomTo}
                    onChange={(e) => setProfileCustomTo(e.target.value)}
                    aria-label="To date"
                    className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                  />
                </>
              )}
            </div>
          </div>

          {hasClientOpeningValues(selectedClient) && (() => {
            const ob = normalizeStoneOpeningFields(selectedClient);
            return (
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-slate-700">
                  <span className="font-semibold text-slate-900">Opening Balance Carry-Forward</span>
                  {ob.openingBalance > 0 && (
                    <span className="font-mono tabular-nums">
                      Pending:{' '}
                      <strong className={ob.openingBalanceType === 'payable' ? 'text-blue-700' : 'text-red-700'}>
                        {formatCurrency(ob.openingBalance, currency)}
                      </strong>{' '}
                      ({ob.openingBalanceType === 'payable' ? 'To Pay' : 'To Receive'})
                    </span>
                  )}
                  {ob.openingSales > 0 && (
                    <span className="font-mono tabular-nums">
                      Opening Sales: <strong className="text-emerald-700">{formatCurrency(ob.openingSales, currency)}</strong>
                    </span>
                  )}
                  {ob.openingPurchases > 0 && (
                    <span className="font-mono tabular-nums">
                      Opening Purchases: <strong className="text-blue-700">{formatCurrency(ob.openingPurchases, currency)}</strong>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openEditClientModal(selectedClient)}
                  className="text-xs font-medium text-blue-700 hover:underline w-fit shrink-0"
                >
                  Edit Opening
                </button>
              </div>
            );
          })()}

          {renderTransactionRows(profileTransactions, false)}
        </div>

        {/* Modals remain available in profile view */}
        {clientModalOpen && (
          <ClientModal
            currencySymbol={currencySymbol}
            editingClient={editingClient}
            name={clientName}
            company={clientCompany}
            code={clientCode}
            clientType={clientType}
            phone={clientPhone}
            notes={clientNotes}
            openingBalance={clientOpeningBalance}
            openingBalanceType={clientOpeningBalanceType}
            openingSales={clientOpeningSales}
            openingPurchases={clientOpeningPurchases}
            error={clientFormError}
            saving={savingClient}
            onNameChange={setClientName}
            onCompanyChange={setClientCompany}
            onCodeChange={setClientCode}
            onClientTypeChange={setClientType}
            onPhoneChange={setClientPhone}
            onNotesChange={setClientNotes}
            onOpeningBalanceChange={setClientOpeningBalance}
            onOpeningBalanceTypeChange={setClientOpeningBalanceType}
            onOpeningSalesChange={setClientOpeningSales}
            onOpeningPurchasesChange={setClientOpeningPurchases}
            onSubmit={handleSaveClient}
            onClose={() => setClientModalOpen(false)}
          />
        )}

        {txModalOpen && (
          <TransactionModal
            clients={stoneClients}
            currencySymbol={currencySymbol}
            editingTx={editingTx}
            type={txType}
            clientId={txClientId}
            date={txDate}
            qtyInput={txQtyInput}
            unit={txUnit}
            rateInput={txRateInput}
            totalInput={txTotalInput}
            totalManuallyEdited={txTotalManuallyEdited}
            paymentStatus={txPaymentStatus}
            amountPaidInput={txAmountPaidInput}
            notes={txNotes}
            error={txFormError}
            saving={savingTx}
            onTypeChange={setTxType}
            onClientIdChange={setTxClientId}
            onDateChange={setTxDate}
            onQtyChange={handleQtyChange}
            onUnitChange={setTxUnit}
            onRateChange={handleRateChange}
            onTotalChange={handleTotalChange}
            onResetAutoTotal={() => {
              setTxTotalManuallyEdited(false);
              const q = Number(txQtyInput || 0);
              const r = Number(txRateInput || 0);
              if (Number.isFinite(q) && Number.isFinite(r)) {
                setTxTotalInput(String(roundCurrency(q * r)));
              }
            }}
            onPaymentStatusChange={(status) => {
              setTxPaymentStatus(status);
              const total = Number(txTotalInput || 0);
              if (status === 'paid' && Number.isFinite(total)) {
                setTxAmountPaidInput(String(roundCurrency(Math.max(0, total))));
              } else if (status === 'unpaid') {
                setTxAmountPaidInput('0');
              }
            }}
            onAmountPaidChange={setTxAmountPaidInput}
            onNotesChange={setTxNotes}
            onSubmit={handleSaveTx}
            onClose={() => setTxModalOpen(false)}
          />
        )}
      </div>
    );
  }

  // ================= MAIN STONE DASHBOARD =================
  return (
    <div className="space-y-5">
      {/* Action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">
            Track total stone sales & purchases across{' '}
            <span className="font-semibold text-slate-900">{stoneClients.length}</span> wholesale
            clients and suppliers.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => setBulkModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>Opening Balances</span>
          </button>
          <button
            type="button"
            onClick={openAddClientModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>Add Client</span>
          </button>
          <button
            type="button"
            onClick={() => openAddTxModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Sale / Purchase</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Total Stone Sales</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-slate-900 mt-1.5 truncate">
            {formatCurrency(dashboardSummary.totalSales, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums truncate">
            {dashboardSummary.salesCount} sale{dashboardSummary.salesCount === 1 ? '' : 's'}
            {dashboardSummary.openingSales > 0
              ? ` · Incl. OB ${formatCurrency(dashboardSummary.openingSales, currency)}`
              : ` · Qty ${dashboardSummary.salesQuantity}`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Total Stone Purchases</span>
            <ArrowDownLeft className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-slate-900 mt-1.5 truncate">
            {formatCurrency(dashboardSummary.totalPurchases, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums truncate">
            {dashboardSummary.purchasesCount} purchase{dashboardSummary.purchasesCount === 1 ? '' : 's'}
            {dashboardSummary.openingPurchases > 0
              ? ` · Incl. OB ${formatCurrency(dashboardSummary.openingPurchases, currency)}`
              : ` · Qty ${dashboardSummary.purchasesQuantity}`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Net (Sales − Purchase)</span>
            <Gem className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          </div>
          <p
            className={`font-mono tabular-nums text-lg sm:text-2xl font-bold mt-1.5 truncate ${
              dashboardSummary.netBalance > 0
                ? 'text-emerald-700'
                : dashboardSummary.netBalance < 0
                  ? 'text-red-700'
                  : 'text-slate-900'
            }`}
          >
            {formatCurrency(dashboardSummary.netBalance, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {dashboardSummary.transactionCount} total entr
            {dashboardSummary.transactionCount === 1 ? 'y' : 'ies'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Pending & Clients</span>
            <Wallet className="w-4 h-4 text-orange-500 shrink-0" aria-hidden="true" />
          </div>
          <p
            className={`font-mono tabular-nums text-lg sm:text-2xl font-bold mt-1.5 truncate ${
              dashboardSummary.totalPending > 0 ? 'text-orange-700' : 'text-slate-900'
            }`}
          >
            {formatCurrency(dashboardSummary.totalPending, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums truncate">
            {activeClientCount} of {stoneClients.length} active
            {dashboardSummary.openingReceivable > 0 || dashboardSummary.openingPayable > 0
              ? ` · OB ${formatCurrency(dashboardSummary.openingReceivable + dashboardSummary.openingPayable, currency)}`
              : ' clients'}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="relative lg:col-span-4">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, company, code, notes..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | StoneTransactionType)}
            aria-label="Filter by transaction type"
            className="lg:col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">All Types</option>
            <option value="sale">Sales Only</option>
            <option value="purchase">Purchases Only</option>
          </select>

          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            aria-label="Filter by wholesale client"
            className="lg:col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">All Clients ({stoneClients.length})</option>
            {stoneClients.map((c) => (
              <option key={c.id} value={c.id}>
                {formatStoneClientLabel(c)}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | StonePaymentStatus)}
            aria-label="Filter by payment status"
            className="lg:col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">All Payments</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="unpaid">Unpaid</option>
          </select>

          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            aria-label="Filter by date range"
            className="lg:col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="all">All Time (incl. opening)</option>
            <option value="this_month">This Month</option>
            <option value="last_30">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </select>
        </div>

        {(datePreset === 'custom' || hasActiveFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            {datePreset === 'custom' ? (
              <div className="flex items-center gap-2 flex-wrap">
                <label className="text-xs text-slate-500">From</label>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                />
                <label className="text-xs text-slate-500">To</label>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                />
              </div>
            ) : (
              <div />
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sub-tabs: Wholesale Clients vs Sales & Purchases Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setSubTab('clients')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === 'clients'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Wholesale Clients ({filteredClientStats.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('ledger')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === 'ledger'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sales & Purchases ({filteredTransactions.length})
            </button>
          </div>

          {subTab === 'clients' && (
            <div className="flex items-center gap-3 flex-wrap">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyActiveClients}
                  onChange={(e) => setOnlyActiveClients(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                />
                <span>Only with balance / entries</span>
              </label>
              <select
                value={clientSort}
                onChange={(e) => setClientSort(e.target.value as ClientSort)}
                aria-label="Sort clients"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="order">Master List Order</option>
                <option value="sales_desc">Highest Sales</option>
                <option value="purchase_desc">Highest Purchases</option>
                <option value="pending_desc">Highest Pending</option>
              </select>
            </div>
          )}
        </div>

        {subTab === 'clients' ? (
          filteredClientStats.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-2.5" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">No clients match your filters</p>
              <p className="text-xs text-slate-500 mt-1">
                Try clearing filters or add a new wholesale client.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Clients Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Client / Supplier</th>
                      <th className="py-3 px-4">Company</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4 text-right">Sales (Bought)</th>
                      <th className="py-3 px-4 text-right">Purchases</th>
                      <th className="py-3 px-4 text-right">Pending</th>
                      <th className="py-3 px-4">Last Entry</th>
                      <th className="py-3 px-4 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredClientStats.map((stat, idx) => (
                      <tr
                        key={stat.client.id}
                        onClick={() => openClientProfile(stat.client.id)}
                        className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              <TText text={stat.client.name} />
                            </span>
                            {!stat.client.isFixed && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                New
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {stat.client.company ? <TText text={stat.client.company} /> : '—'}
                        </td>
                        <td className="py-3 px-4">
                          {stat.client.code ? (
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {stat.client.code}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <span
                            className={
                              stat.totalSales > 0 ? 'font-semibold text-emerald-700' : 'text-slate-400'
                            }
                          >
                            {formatCurrency(stat.totalSales, currency)}
                          </span>
                          {stat.salesCount > 0 && (
                            <p className="text-[10px] text-slate-400">{stat.salesCount} entries</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <span
                            className={
                              stat.totalPurchases > 0 ? 'font-semibold text-blue-700' : 'text-slate-400'
                            }
                          >
                            {formatCurrency(stat.totalPurchases, currency)}
                          </span>
                          {stat.purchasesCount > 0 && (
                            <p className="text-[10px] text-slate-400">
                              {stat.purchasesCount} entries
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <span
                            className={
                              stat.totalPending > 0 ? 'font-semibold text-red-700' : 'text-slate-400'
                            }
                          >
                            {formatCurrency(stat.totalPending, currency)}
                          </span>
                          {stat.openingBalance > 0 && includeDashboardOpening && (
                            <p className="text-[10px] text-slate-500">
                              OB {stat.openingBalanceType === 'payable' ? 'Pay' : 'Rec'}{' '}
                              {formatCurrency(stat.openingBalance, currency)}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs font-mono tabular-nums text-slate-500">
                          {stat.lastDate ? formatDisplayDate(stat.lastDate, language) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                            Open
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Clients Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredClientStats.map((stat) => (
                  <button
                    key={stat.client.id}
                    type="button"
                    onClick={() => openClientProfile(stat.client.id)}
                    className="w-full p-4 text-left hover:bg-slate-50 transition-colors flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {stat.client.code || stat.client.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          <TText text={stat.client.name} />
                        </span>
                        {stat.client.company && (
                          <span className="text-xs text-slate-500 truncate">
                            · <TText text={stat.client.company} />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-[11px] font-mono tabular-nums">
                        <span className={stat.totalSales > 0 ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                          S: {formatCurrency(stat.totalSales, currency)}
                        </span>
                        <span className={stat.totalPurchases > 0 ? 'text-blue-700 font-medium' : 'text-slate-400'}>
                          P: {formatCurrency(stat.totalPurchases, currency)}
                        </span>
                        {stat.totalPending > 0 && (
                          <span className="text-red-700 font-medium">
                            Due: {formatCurrency(stat.totalPending, currency)}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </>
          )
        ) : (
          renderTransactionRows(filteredTransactions, true)
        )}
      </div>

      {clientModalOpen && (
        <ClientModal
          currencySymbol={currencySymbol}
          editingClient={editingClient}
          name={clientName}
          company={clientCompany}
          code={clientCode}
          clientType={clientType}
          phone={clientPhone}
          notes={clientNotes}
          openingBalance={clientOpeningBalance}
          openingBalanceType={clientOpeningBalanceType}
          openingSales={clientOpeningSales}
          openingPurchases={clientOpeningPurchases}
          error={clientFormError}
          saving={savingClient}
          onNameChange={setClientName}
          onCompanyChange={setClientCompany}
          onCodeChange={setClientCode}
          onClientTypeChange={setClientType}
          onPhoneChange={setClientPhone}
          onNotesChange={setClientNotes}
          onOpeningBalanceChange={setClientOpeningBalance}
          onOpeningBalanceTypeChange={setClientOpeningBalanceType}
          onOpeningSalesChange={setClientOpeningSales}
          onOpeningPurchasesChange={setClientOpeningPurchases}
          onSubmit={handleSaveClient}
          onClose={() => setClientModalOpen(false)}
        />
      )}

      {bulkModalOpen && (
        <BulkOpeningBalancesModal
          clients={stoneClients}
          currencySymbol={currencySymbol}
          onSave={saveStoneOpeningBalancesBulk}
          onClose={() => setBulkModalOpen(false)}
        />
      )}

      {txModalOpen && (
        <TransactionModal
          clients={stoneClients}
          currencySymbol={currencySymbol}
          editingTx={editingTx}
          type={txType}
          clientId={txClientId}
          date={txDate}
          qtyInput={txQtyInput}
          unit={txUnit}
          rateInput={txRateInput}
          totalInput={txTotalInput}
          totalManuallyEdited={txTotalManuallyEdited}
          paymentStatus={txPaymentStatus}
          amountPaidInput={txAmountPaidInput}
          notes={txNotes}
          error={txFormError}
          saving={savingTx}
          onTypeChange={setTxType}
          onClientIdChange={setTxClientId}
          onDateChange={setTxDate}
          onQtyChange={handleQtyChange}
          onUnitChange={setTxUnit}
          onRateChange={handleRateChange}
          onTotalChange={handleTotalChange}
          onResetAutoTotal={() => {
            setTxTotalManuallyEdited(false);
            const q = Number(txQtyInput || 0);
            const r = Number(txRateInput || 0);
            if (Number.isFinite(q) && Number.isFinite(r)) {
              setTxTotalInput(String(roundCurrency(q * r)));
            }
          }}
          onPaymentStatusChange={(status) => {
            setTxPaymentStatus(status);
            const total = Number(txTotalInput || 0);
            if (status === 'paid' && Number.isFinite(total)) {
              setTxAmountPaidInput(String(roundCurrency(Math.max(0, total))));
            } else if (status === 'unpaid') {
              setTxAmountPaidInput('0');
            }
          }}
          onAmountPaidChange={setTxAmountPaidInput}
          onNotesChange={setTxNotes}
          onSubmit={handleSaveTx}
          onClose={() => setTxModalOpen(false)}
        />
      )}
    </div>
  );
}

interface ClientModalProps {
  currencySymbol: string;
  editingClient: StoneClient | null;
  name: string;
  company: string;
  code: string;
  clientType: StoneClientType;
  phone: string;
  notes: string;
  openingBalance: string;
  openingBalanceType: StoneOpeningBalanceType;
  openingSales: string;
  openingPurchases: string;
  error: string | null;
  saving: boolean;
  onNameChange: (val: string) => void;
  onCompanyChange: (val: string) => void;
  onCodeChange: (val: string) => void;
  onClientTypeChange: (val: StoneClientType) => void;
  onPhoneChange: (val: string) => void;
  onNotesChange: (val: string) => void;
  onOpeningBalanceChange: (val: string) => void;
  onOpeningBalanceTypeChange: (val: StoneOpeningBalanceType) => void;
  onOpeningSalesChange: (val: string) => void;
  onOpeningPurchasesChange: (val: string) => void;
  onSubmit: (ev: React.FormEvent) => void;
  onClose: () => void;
}

function ClientModal({
  currencySymbol,
  editingClient,
  name,
  company,
  code,
  clientType,
  phone,
  notes,
  openingBalance,
  openingBalanceType,
  openingSales,
  openingPurchases,
  error,
  saving,
  onNameChange,
  onCompanyChange,
  onCodeChange,
  onClientTypeChange,
  onPhoneChange,
  onNotesChange,
  onOpeningBalanceChange,
  onOpeningBalanceTypeChange,
  onOpeningSalesChange,
  onOpeningPurchasesChange,
  onSubmit,
  onClose,
}: ClientModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-label={editingClient ? 'Edit Stone Client' : 'Add Stone Client'}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {editingClient ? 'Edit Wholesale Client' : 'Add Wholesale Client'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-5 space-y-4">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Client / Supplier Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              maxLength={120}
              required
              placeholder="e.g. Suresh Bhai"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
              <input
                type="text"
                value={company}
                onChange={(e) => onCompanyChange(e.target.value)}
                maxLength={120}
                placeholder="e.g. Goodwill"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
              <input
                type="text"
                value={code}
                onChange={(e) => onCodeChange(e.target.value)}
                maxLength={24}
                placeholder="e.g. SB"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={clientType}
                onChange={(e) => onClientTypeChange(e.target.value as StoneClientType)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                <option value="both">Buyer & Supplier</option>
                <option value="customer">Customer (Buyer)</option>
                <option value="supplier">Supplier (Seller)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mobile No.</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => onPhoneChange(e.target.value)}
                maxLength={120}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-900">Opening Balances (Optional)</p>
              <p className="text-[11px] text-slate-500">
                Enter existing totals from before using this app so you do not have to re-enter old entries.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pending Balance ({currencySymbol})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={openingBalance}
                  onChange={(e) => onOpeningBalanceChange(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Balance Type</label>
                <select
                  value={openingBalanceType}
                  onChange={(e) =>
                    onOpeningBalanceTypeChange(e.target.value as StoneOpeningBalanceType)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                >
                  <option value="receivable">To Receive (Client owes)</option>
                  <option value="payable">To Pay (We owe)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Opening Sales ({currencySymbol})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={openingSales}
                  onChange={(e) => onOpeningSalesChange(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Opening Purchases ({currencySymbol})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={openingPurchases}
                  onChange={(e) => onOpeningPurchasesChange(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Optional notes, terms, or location"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingClient ? 'Save Changes' : 'Add Client'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface BulkOpeningBalancesModalProps {
  clients: StoneClient[];
  currencySymbol: string;
  onSave: (entries: StoneOpeningBalanceBulkEntry[]) => Promise<number>;
  onClose: () => void;
}

interface BulkDraftRow {
  openingBalance: string;
  openingBalanceType: StoneOpeningBalanceType;
  openingSales: string;
  openingPurchases: string;
}

function BulkOpeningBalancesModal({
  clients,
  currencySymbol,
  onSave,
  onClose,
}: BulkOpeningBalancesModalProps) {
  const [rows, setRows] = useState<Record<string, BulkDraftRow>>(() => {
    const init: Record<string, BulkDraftRow> = {};
    for (const c of clients) {
      const o = normalizeStoneOpeningFields(c);
      init[c.id] = {
        openingBalance: o.openingBalance > 0 ? String(o.openingBalance) : '',
        openingBalanceType: o.openingBalanceType,
        openingSales: o.openingSales > 0 ? String(o.openingSales) : '',
        openingPurchases: o.openingPurchases > 0 ? String(o.openingPurchases) : '',
      };
    }
    return init;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const updateRow = (clientId: string, patch: Partial<BulkDraftRow>) => {
    setRows((prev) => ({
      ...prev,
      [clientId]: {
        ...(prev[clientId] || {
          openingBalance: '',
          openingBalanceType: 'receivable',
          openingSales: '',
          openingPurchases: '',
        }),
        ...patch,
      },
    }));
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const payload: StoneOpeningBalanceBulkEntry[] = [];
    for (const c of clients) {
      const r = rows[c.id];
      if (!r) continue;
      const openingBalance = r.openingBalance.trim() === '' ? 0 : Number(r.openingBalance);
      const openingSales = r.openingSales.trim() === '' ? 0 : Number(r.openingSales);
      const openingPurchases = r.openingPurchases.trim() === '' ? 0 : Number(r.openingPurchases);
      if (
        !Number.isFinite(openingBalance) ||
        openingBalance < 0 ||
        !Number.isFinite(openingSales) ||
        openingSales < 0 ||
        !Number.isFinite(openingPurchases) ||
        openingPurchases < 0
      ) {
        setError(`Enter valid non-negative amounts for ${c.name}.`);
        return;
      }
      payload.push({
        clientId: c.id,
        openingBalance,
        openingBalanceType: r.openingBalanceType,
        openingSales,
        openingPurchases,
      });
    }

    setError(null);
    setSaving(true);
    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save opening balances.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Opening Balances"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Set Opening Balances for All Clients
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter each client&apos;s starting pending balance, sales total, or purchase total. Only changed rows are saved.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          {error && (
            <div className="mx-5 mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 shrink-0">
              {error}
            </div>
          )}

          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Client / Company</th>
                  <th className="py-2.5 px-3 w-36">Pending ({currencySymbol})</th>
                  <th className="py-2.5 px-3 w-36">Type</th>
                  <th className="py-2.5 px-3 w-36">Opening Sales ({currencySymbol})</th>
                  <th className="py-2.5 px-3 w-40">Opening Purchases ({currencySymbol})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {clients.map((c) => {
                  const r = rows[c.id] || {
                    openingBalance: '',
                    openingBalanceType: 'receivable' as StoneOpeningBalanceType,
                    openingSales: '',
                    openingPurchases: '',
                  };
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900 text-xs sm:text-sm">
                            <TText text={c.name} />
                          </span>
                          {c.code && (
                            <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {c.code}
                            </span>
                          )}
                        </div>
                        {c.company && (
                          <p className="text-[11px] text-slate-500">
                            <TText text={c.company} />
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={r.openingBalance}
                          onChange={(e) => updateRow(c.id, { openingBalance: e.target.value })}
                          placeholder="0"
                          aria-label={`${c.name} opening pending balance`}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={r.openingBalanceType}
                          onChange={(e) =>
                            updateRow(c.id, {
                              openingBalanceType: e.target.value as StoneOpeningBalanceType,
                            })
                          }
                          aria-label={`${c.name} opening balance type`}
                          className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                        >
                          <option value="receivable">To Receive</option>
                          <option value="payable">To Pay</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={r.openingSales}
                          onChange={(e) => updateRow(c.id, { openingSales: e.target.value })}
                          placeholder="0"
                          aria-label={`${c.name} opening sales`}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={r.openingPurchases}
                          onChange={(e) => updateRow(c.id, { openingPurchases: e.target.value })}
                          placeholder="0"
                          aria-label={`${c.name} opening purchases`}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Opening Balances'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface TransactionModalProps {
  clients: StoneClient[];
  currencySymbol: string;
  editingTx: StoneTransaction | null;
  type: StoneTransactionType;
  clientId: string;
  date: string;
  qtyInput: string;
  unit: string;
  rateInput: string;
  totalInput: string;
  totalManuallyEdited: boolean;
  paymentStatus: StonePaymentStatus;
  amountPaidInput: string;
  notes: string;
  error: string | null;
  saving: boolean;
  onTypeChange: (val: StoneTransactionType) => void;
  onClientIdChange: (val: string) => void;
  onDateChange: (val: string) => void;
  onQtyChange: (val: string) => void;
  onUnitChange: (val: string) => void;
  onRateChange: (val: string) => void;
  onTotalChange: (val: string) => void;
  onResetAutoTotal: () => void;
  onPaymentStatusChange: (val: StonePaymentStatus) => void;
  onAmountPaidChange: (val: string) => void;
  onNotesChange: (val: string) => void;
  onSubmit: (ev: React.FormEvent) => void;
  onClose: () => void;
}

function TransactionModal({
  clients,
  currencySymbol,
  editingTx,
  type,
  clientId,
  date,
  qtyInput,
  unit,
  rateInput,
  totalInput,
  totalManuallyEdited,
  paymentStatus,
  amountPaidInput,
  notes,
  error,
  saving,
  onTypeChange,
  onClientIdChange,
  onDateChange,
  onQtyChange,
  onUnitChange,
  onRateChange,
  onTotalChange,
  onResetAutoTotal,
  onPaymentStatusChange,
  onAmountPaidChange,
  onNotesChange,
  onSubmit,
  onClose,
}: TransactionModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-label={editingTx ? 'Edit Stone Entry' : 'Add Stone Sale or Purchase'}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {editingTx ? 'Edit Stone Entry' : 'Add Sale / Purchase'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-5 space-y-4">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {/* Type switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onTypeChange('sale')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 ${
                type === 'sale'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stone Sale</span>
            </button>
            <button
              type="button"
              onClick={() => onTypeChange('purchase')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 ${
                type === 'purchase'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stone Purchase</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Wholesale Client / Supplier *
              </label>
              <select
                value={clientId}
                onChange={(e) => onClientIdChange(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                <option value="">Select client...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatStoneClientLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                step="any"
                min="0"
                value={qtyInput}
                onChange={(e) => onQtyChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => onUnitChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                {STONE_UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rate ({currencySymbol})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={rateInput}
                onChange={(e) => onRateChange(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">
                  Total Amount ({currencySymbol}) *
                </label>
                {totalManuallyEdited && rateInput !== '' && (
                  <button
                    type="button"
                    onClick={onResetAutoTotal}
                    className="text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    Use Qty × Rate
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={totalInput}
                onChange={(e) => onTotalChange(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono font-semibold border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status</label>
              <select
                value={paymentStatus}
                onChange={(e) => onPaymentStatusChange(e.target.value as StonePaymentStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </div>
          </div>

          {paymentStatus === 'partial' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount Paid ({currencySymbol})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={amountPaidInput}
                onChange={(e) => onAmountPaidChange(e.target.value)}
                placeholder="Enter paid amount"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Optional stone grade, lot, or payment note"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingTx ? 'Save Changes' : 'Save Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
