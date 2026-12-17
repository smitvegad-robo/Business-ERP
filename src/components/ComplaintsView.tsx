import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Package,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Complaint, ComplaintPartUsed } from '../types/erp';
import {
  computeComplaintSummary,
  CURRENCY_META,
  formatCurrency,
  formatDisplayDate,
  formatPhoneNumbers,
  formatTechnicianPresetLabel,
  generateNextComplaintNumber,
  getTodayIsoDate,
  MANUAL_TECHNICIAN_OPTION,
  matchPresetTechnician,
  parsePhoneNumbers,
  resolveTechnicianSelectValue,
  SCHEMA_LIMITS,
  TECHNICIAN_PRESETS,
  validateCloseComplaintInput,
  validateComplaintInput,
} from '../utils/billingLogic';
import {
  getDivisionLabel,
  getDivisionOptionsForValue,
  resolveDefaultDivision,
} from '../utils/divisions';
import {
  computePartsSubtotal,
  detectMentionedInventoryItems,
} from '../utils/inventoryLogic';
import { canViewComplaintAmount } from '../utils/permissions';
import { TText, useDynamicTranslator } from './TText';

import type { TranslationKey } from '../utils/i18n';

type FilterKey = 'all' | 'open' | 'in_progress' | 'closed';

const FILTER_TABS: Array<{ id: FilterKey; labelKey: TranslationKey }> = [
  { id: 'all', labelKey: 'common.all' },
  { id: 'open', labelKey: 'complaints.open' },
  { id: 'in_progress', labelKey: 'complaints.inProgress' },
  { id: 'closed', labelKey: 'complaints.closed' },
];

export function ComplaintsView() {
  const {
    organization,
    user,
    customers,
    complaints,
    inventory,
    language,
    t,
    currentUserRole,
    currentUserPermissions,
    createComplaint,
    updateComplaint,
    closeComplaint,
    reopenComplaint,
    deleteComplaint,
  } = useErp();

  const canViewAllAmounts =
    currentUserRole === 'admin' || currentUserPermissions.complaintsViewAmounts;
  const canViewInventoryPrices =
    currentUserRole === 'admin' || currentUserPermissions.inventory;

  const tr = useDynamicTranslator();
  const currency = organization?.currency || 'INR';
  const currencySymbol = CURRENCY_META[currency]?.symbol || '₹';

  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');

  // Create / Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingComplaint, setEditingComplaint] = useState<Complaint | null>(null);
  const [complaintNumber, setComplaintNumber] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [mobileNumbers, setMobileNumbers] = useState<string[]>(['']);
  const [customerAddress, setCustomerAddress] = useState('');
  const [division, setDivision] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [reportedDate, setReportedDate] = useState(getTodayIsoDate());
  const [status, setStatus] = useState<'open' | 'in_progress'>('open');
  const [assignedTo, setAssignedTo] = useState('');
  const [isManualAssignedTech, setIsManualAssignedTech] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Close complaint modal state
  const [closingTarget, setClosingTarget] = useState<Complaint | null>(null);
  const [workDone, setWorkDone] = useState('');
  const [partsUsed, setPartsUsed] = useState<ComplaintPartUsed[]>([]);
  const [selectedPartId, setSelectedPartId] = useState('');
  const [partQtyInput, setPartQtyInput] = useState('1');
  const [amountReceivedInput, setAmountReceivedInput] = useState('0');
  const [closedDate, setClosedDate] = useState(getTodayIsoDate());
  const [closedTechnician, setClosedTechnician] = useState('');
  const [isManualClosedTech, setIsManualClosedTech] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);

  // Delete confirmation modal state
  const [deletingTarget, setDeletingTarget] = useState<Complaint | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const summary = useMemo(() => computeComplaintSummary(complaints), [complaints]);

  const filteredComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false;
      if (!q) return true;
      return (
        c.complaintNumber.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.issueDescription.toLowerCase().includes(q) ||
        c.workDone.toLowerCase().includes(q) ||
        c.assignedTo.toLowerCase().includes(q)
      );
    });
  }, [complaints, filter, search]);

  const openNewComplaintModal = () => {
    setEditingComplaint(null);
    setComplaintNumber(generateNextComplaintNumber(complaints));
    setSelectedCustomerId('');
    setCustomerName('');
    setMobileNumbers(['']);
    setCustomerAddress('');
    setDivision(resolveDefaultDivision(organization?.defaultDivision));
    setIssueDescription('');
    setReportedDate(getTodayIsoDate());
    setStatus('open');
    setAssignedTo('');
    setIsManualAssignedTech(false);
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditComplaintModal = (complaint: Complaint) => {
    setEditingComplaint(complaint);
    setComplaintNumber(complaint.complaintNumber);
    setSelectedCustomerId(complaint.customerId || '');
    setCustomerName(complaint.customerName);
    const parsedPhones = parsePhoneNumbers(complaint.customerPhone);
    setMobileNumbers(parsedPhones.length > 0 ? parsedPhones : ['']);
    setCustomerAddress(complaint.customerAddress);
    setDivision(complaint.division || resolveDefaultDivision(organization?.defaultDivision));
    setIssueDescription(complaint.issueDescription);
    setReportedDate(complaint.reportedDate || getTodayIsoDate());
    setStatus(complaint.status === 'in_progress' ? 'in_progress' : 'open');
    const existingTech = complaint.assignedTo || '';
    setAssignedTo(existingTech);
    setIsManualAssignedTech(resolveTechnicianSelectValue(existingTech) === MANUAL_TECHNICIAN_OPTION);
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleCustomerPick = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;
    const found = customers.find((c) => c.id === custId);
    if (!found) return;
    setCustomerName(found.company ? `${found.name} · ${found.company}` : found.name);
    const parsedPhones = parsePhoneNumbers(found.phone);
    setMobileNumbers(parsedPhones.length > 0 ? parsedPhones : ['']);
    setCustomerAddress(found.billingAddress || '');
  };

  const handleMobileChange = (idx: number, value: string) => {
    setMobileNumbers((prev) => prev.map((m, i) => (i === idx ? value : m)));
  };

  const handleAddMobile = () => {
    if (mobileNumbers.length >= 4) return;
    setMobileNumbers((prev) => [...prev, '']);
  };

  const handleRemoveMobile = (idx: number) => {
    setMobileNumbers((prev) => (prev.length <= 1 ? [''] : prev.filter((_, i) => i !== idx)));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const formattedPhone = formatPhoneNumbers(mobileNumbers);
    const payload = {
      complaintNumber,
      customerId: selectedCustomerId,
      customerName,
      customerPhone: formattedPhone,
      customerAddress,
      division,
      issueDescription,
      reportedDate,
      status,
      assignedTo,
    };
    const err = validateComplaintInput(payload);
    if (err) {
      setFormError(err);
      return;
    }

    setFormError(null);
    setIsSavingForm(true);
    try {
      if (editingComplaint) {
        await updateComplaint(editingComplaint, payload);
      } else {
        await createComplaint(payload);
      }
      setFormModalOpen(false);
    } catch (submitErr) {
      setFormError(submitErr instanceof Error ? submitErr.message : 'Unable to save complaint.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const suggestedParts = useMemo(
    () =>
      detectMentionedInventoryItems(
        workDone,
        inventory,
        partsUsed.map((p) => p.itemId)
      ),
    [workDone, inventory, partsUsed]
  );

  const partsSubtotal = useMemo(() => computePartsSubtotal(partsUsed), [partsUsed]);

  const addPartToResolution = (itemId: string, qty: number = 1) => {
    const inv = inventory.find((i) => i.id === itemId);
    if (!inv) return;
    const cleanQty = Number.isFinite(qty) && qty > 0 ? Math.round(qty * 100) / 100 : 1;
    setPartsUsed((prev) => {
      const existing = prev.find((p) => p.itemId === itemId);
      if (existing) {
        return prev.map((p) =>
          p.itemId === itemId
            ? { ...p, quantity: Math.round((p.quantity + cleanQty) * 100) / 100 }
            : p
        );
      }
      return [
        ...prev,
        {
          itemId: inv.id,
          itemName: inv.name,
          sku: inv.sku,
          quantity: cleanQty,
          unitPrice: inv.unitPrice,
        },
      ];
    });
  };

  const handleAddSelectedPart = () => {
    if (!selectedPartId) return;
    const parsedQty = parseFloat(partQtyInput);
    addPartToResolution(selectedPartId, Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1);
    setSelectedPartId('');
    setPartQtyInput('1');
  };

  const handleUpdatePartQty = (itemId: string, nextQty: number) => {
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      setPartsUsed((prev) => prev.filter((p) => p.itemId !== itemId));
      return;
    }
    setPartsUsed((prev) =>
      prev.map((p) => (p.itemId === itemId ? { ...p, quantity: nextQty } : p))
    );
  };

  const handleRemovePart = (itemId: string) => {
    setPartsUsed((prev) => prev.filter((p) => p.itemId !== itemId));
  };

  const openCloseModal = (complaint: Complaint) => {
    setClosingTarget(complaint);
    setWorkDone(complaint.workDone || '');
    setPartsUsed((complaint.partsUsed || []).map((p) => ({ ...p })));
    setSelectedPartId('');
    setPartQtyInput('1');
    setAmountReceivedInput(complaint.status === 'closed' ? String(complaint.amountReceived) : '0');
    setClosedDate(complaint.closedDate || getTodayIsoDate());
    const initialClosedTech = complaint.assignedTo || '';
    setClosedTechnician(initialClosedTech);
    setIsManualClosedTech(resolveTechnicianSelectValue(initialClosedTech) === MANUAL_TECHNICIAN_OPTION);
    setCloseError(null);
  };

  const handleCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingTarget) return;
    const numericAmount = amountReceivedInput.trim() === '' ? 0 : Number(amountReceivedInput);
    const payload = {
      workDone,
      partsUsed,
      amountReceived: numericAmount,
      closedDate,
      assignedTo: closedTechnician,
    };
    const err = validateCloseComplaintInput(payload);
    if (err) {
      setCloseError(err);
      return;
    }

    setCloseError(null);
    setIsClosing(true);
    try {
      await closeComplaint(closingTarget, payload);
      setClosingTarget(null);
    } catch (submitErr) {
      setCloseError(submitErr instanceof Error ? submitErr.message : 'Unable to close complaint.');
    } finally {
      setIsClosing(false);
    }
  };

  const handleStartProgress = async (complaint: Complaint) => {
    await updateComplaint(complaint, {
      complaintNumber: complaint.complaintNumber,
      customerId: complaint.customerId,
      customerName: complaint.customerName,
      customerPhone: complaint.customerPhone,
      customerAddress: complaint.customerAddress,
      division: complaint.division,
      issueDescription: complaint.issueDescription,
      reportedDate: complaint.reportedDate,
      status: 'in_progress',
      assignedTo: complaint.assignedTo || user?.displayName || '',
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setIsDeleting(true);
    try {
      await deleteComplaint(deletingTarget.id);
      setDeletingTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const statusMeta = (st: Complaint['status']) => {
    if (st === 'closed') return { label: t('complaints.closed'), textClass: 'text-green-700' };
    if (st === 'in_progress') return { label: t('complaints.inProgress'), textClass: 'text-blue-700' };
    return { label: t('complaints.statusOpen'), textClass: 'text-amber-700' };
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div
        className={`grid gap-3 sm:gap-4 ${
          canViewAllAmounts ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3'
        }`}
      >
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('complaints.open')}</p>
          <p
            data-testid="kpi-open-complaints"
            className={`mt-1.5 font-mono tabular-nums text-2xl font-bold ${
              summary.openCount > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {summary.openCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">{t('complaints.kpiOpenSub')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('complaints.inProgress')}</p>
          <p
            data-testid="kpi-inprogress-complaints"
            className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-blue-700"
          >
            {summary.inProgressCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">{t('complaints.kpiInProgressSub')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('complaints.closed')}</p>
          <p
            data-testid="kpi-closed-complaints"
            className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-green-700"
          >
            {summary.closedCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">{t('complaints.kpiClosedSub')}</p>
        </div>

        {canViewAllAmounts && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">{t('complaints.amountReceived')}</p>
            <p
              data-testid="kpi-complaint-amount"
              className="mt-1.5 font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900 truncate"
            >
              {formatCurrency(summary.totalAmountReceived, currency)}
            </p>
            <p className="text-xs text-slate-400 mt-1">{t('complaints.kpiAmountSub')}</p>
          </div>
        )}
      </div>

      {/* Filter, Search, and New Complaint Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search complaints by ticket, customer, phone, or issue"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('complaints.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="button"
            onClick={openNewComplaintModal}
            data-testid="new-complaint-btn"
            className="px-3.5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{t('complaints.newComplaint')}</span>
          </button>
        </div>
      </div>

      {/* Complaints List Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredComplaints.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Wrench className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">
              {complaints.length === 0 ? t('complaints.emptyNone') : t('complaints.emptyNoMatch')}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {complaints.length === 0
                ? t('complaints.emptyNoneSub')
                : t('complaints.emptyNoMatchSub')}
            </p>
            {complaints.length === 0 && (
              <button
                type="button"
                onClick={openNewComplaintModal}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                {t('complaints.recordFirst')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Stacked Cards — Zero Horizontal Scroll */}
            <ul className="divide-y divide-slate-200 lg:hidden" data-testid="mobile-complaints-list">
              {filteredComplaints.map((c) => {
                const st = statusMeta(c.status);
                const showAmount = canViewComplaintAmount(
                  c,
                  user?.uid || '',
                  currentUserRole,
                  currentUserPermissions
                );
                return (
                  <li key={c.id} className="p-4 space-y-3 hover:bg-slate-50/60 transition-colors">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono tabular-nums text-xs font-semibold text-blue-700">
                              {c.complaintNumber}
                            </span>
                            <span className={`text-xs font-semibold ${st.textClass}`}>{st.label}</span>
                            {c.division && (
                              <span className="text-xs text-slate-400">
                                · {getDivisionLabel(c.division, language)}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-slate-900 mt-0.5 break-words">
                            <TText text={c.customerName} />
                          </p>
                          {c.customerPhone && (
                            <p className="text-xs text-slate-500 font-mono break-words mt-0.5 flex items-start gap-1">
                              <Phone className="w-3 h-3 shrink-0 text-slate-400 mt-0.5" aria-hidden="true" />
                              <span>{c.customerPhone}</span>
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-mono tabular-nums text-xs text-slate-500">
                            {formatDisplayDate(c.reportedDate, language)}
                          </p>
                          {c.status === 'closed' && showAmount && (
                            <p className="font-mono tabular-nums text-sm font-semibold text-green-700 mt-1">
                              {formatCurrency(c.amountReceived, c.currency)}
                            </p>
                          )}
                        </div>
                      </div>
                      {c.customerAddress && (
                        <p
                          data-testid={`mobile-complaint-address-${c.id}`}
                          className="text-xs text-slate-500 break-words whitespace-pre-line leading-relaxed"
                        >
                          <TText text={c.customerAddress} />
                        </p>
                      )}
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 space-y-1.5">
                      <p className="text-xs font-medium text-slate-500">{t('complaints.complaintLabel')}</p>
                      <p className="text-sm text-slate-800 whitespace-pre-line">
                        <TText text={c.issueDescription} />
                      </p>
                      {c.assignedTo && (
                        <p className="text-xs text-slate-500 pt-1">
                          {t('complaints.technicianLabel')}:{' '}
                          <span className="font-medium text-slate-700">
                            {matchPresetTechnician(c.assignedTo) ? (
                              formatTechnicianPresetLabel(c.assignedTo, language)
                            ) : (
                              <TText text={c.assignedTo} />
                            )}
                          </span>
                        </p>
                      )}
                    </div>

                    {c.status === 'closed' && (
                      <div className="bg-green-50/70 border border-green-200 rounded-lg p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-green-800 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('complaints.workDone')}</span>
                          </p>
                          {showAmount ? (
                            <span className="font-mono tabular-nums text-xs font-semibold text-green-800">
                              {t('complaints.received')} {formatCurrency(c.amountReceived, c.currency)}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-500">
                              {t('complaints.amountHidden')}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-800 whitespace-pre-line">
                          <TText text={c.workDone} />
                        </p>
                        {c.partsUsed && c.partsUsed.length > 0 && (
                          <div className="pt-1 border-t border-green-200/80 text-xs text-slate-700 flex items-start gap-1.5">
                            <Package className="w-3.5 h-3.5 text-green-700 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                              <strong className="font-semibold text-green-900">
                                {t('complaints.partsReplaced')}:
                              </strong>{' '}
                              {c.partsUsed.map((p, idx) => (
                                <React.Fragment key={p.itemId}>
                                  {idx > 0 ? ', ' : ''}
                                  {p.quantity} × <TText text={p.itemName} />
                                </React.Fragment>
                              ))}
                            </span>
                          </div>
                        )}
                        {c.closedDate && (
                          <p className="text-xs text-green-700/80 font-mono">
                            {t('complaints.closedOn')} {formatDisplayDate(c.closedDate, language)}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                      {c.status !== 'closed' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openCloseModal(c)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-md transition-colors inline-flex items-center gap-1.5"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('complaints.closeComplaint')}</span>
                          </button>
                          {c.status === 'open' && (
                            <button
                              type="button"
                              onClick={() => void handleStartProgress(c)}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                            >
                              {t('complaints.markInProgress')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditComplaintModal(c)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('common.edit')}</span>
                          </button>
                        </>
                      ) : (
                        currentUserRole === 'admin' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openCloseModal(c)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('complaints.editResolution')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void reopenComplaint(c)}
                              className="px-2.5 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('complaints.reopen')}</span>
                            </button>
                          </>
                        )
                      )}
                      {currentUserRole === 'admin' && (
                        <button
                          type="button"
                          onClick={() => setDeletingTarget(c)}
                          aria-label={`Delete complaint ${c.complaintNumber}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">{t('complaints.ticketNo')}</th>
                    <th className="py-3 px-3">{t('common.customer')}</th>
                    <th className="py-3 px-3">{t('complaints.complaintResolution')}</th>
                    <th className="py-3 px-3">{t('complaints.dateTech')}</th>
                    <th className="py-3 px-3">{t('common.status')}</th>
                    <th className="py-3 px-3 text-right">{t('complaints.received')}</th>
                    <th className="py-3 px-5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredComplaints.map((c) => {
                    const st = statusMeta(c.status);
                    const showAmount = canViewComplaintAmount(
                      c,
                      user?.uid || '',
                      currentUserRole,
                      currentUserPermissions
                    );
                    return (
                      <tr key={c.id} className="hover:bg-slate-50 transition-colors align-top">
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <p className="font-mono tabular-nums text-xs font-semibold text-blue-700">
                            {c.complaintNumber}
                          </p>
                          {c.division && (
                            <p className="text-xs text-slate-400 mt-0.5">{getDivisionLabel(c.division, language)}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 min-w-[200px] max-w-[280px]">
                          <p className="font-medium text-slate-900 break-words">
                            <TText text={c.customerName} />
                          </p>
                          {c.customerPhone && (
                            <p className="text-xs text-slate-500 font-mono break-words">{c.customerPhone}</p>
                          )}
                          {c.customerAddress && (
                            <p
                              data-testid={`desktop-complaint-address-${c.id}`}
                              className="text-xs text-slate-500 mt-0.5 break-words whitespace-pre-line leading-relaxed"
                            >
                              <TText text={c.customerAddress} />
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 max-w-[340px]">
                          <p className="text-sm text-slate-800 leading-snug">
                            <TText text={c.issueDescription} />
                          </p>
                          {c.status === 'closed' && c.workDone && (
                            <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                              <p className="text-xs font-semibold text-green-700">{t('complaints.workDone')}:</p>
                              <p className="text-xs text-slate-700 leading-snug">
                                <TText text={c.workDone} />
                              </p>
                              {c.partsUsed && c.partsUsed.length > 0 && (
                                <p className="text-xs text-blue-700 font-medium flex items-start gap-1 pt-0.5">
                                  <Package className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                                  <span>
                                    {t('complaints.partsReplaced')}:{' '}
                                    {c.partsUsed.map((p, idx) => (
                                      <React.Fragment key={p.itemId}>
                                        {idx > 0 ? ', ' : ''}
                                        {p.quantity} × <TText text={p.itemName} />
                                      </React.Fragment>
                                    ))}
                                  </span>
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap text-xs">
                          <p className="font-mono tabular-nums text-slate-700">
                            {formatDisplayDate(c.reportedDate, language)}
                          </p>
                          {c.assignedTo && (
                            <p className="text-slate-500 mt-0.5">
                              {matchPresetTechnician(c.assignedTo) ? (
                                formatTechnicianPresetLabel(c.assignedTo, language)
                              ) : (
                                <TText text={c.assignedTo} />
                              )}
                            </p>
                          )}
                          {c.status === 'closed' && c.closedDate && (
                            <p className="font-mono tabular-nums text-green-700 mt-0.5">
                              {t('complaints.closedShort')} {formatDisplayDate(c.closedDate, language)}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className={`text-xs font-semibold ${st.textClass}`}>{st.label}</span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-sm whitespace-nowrap">
                          {c.status === 'closed' ? (
                            showAmount ? (
                              <span
                                data-testid={`complaint-amount-${c.id}`}
                                className="font-semibold text-green-700"
                              >
                                {formatCurrency(c.amountReceived, c.currency)}
                              </span>
                            ) : (
                              <span
                                data-testid={`complaint-amount-hidden-${c.id}`}
                                className="font-sans text-xs font-medium text-slate-400"
                              >
                                {t('common.hidden')}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {c.status !== 'closed' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openCloseModal(c)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-md transition-colors inline-flex items-center gap-1"
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t('common.close')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditComplaintModal(c)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t('common.edit')}</span>
                                </button>
                              </>
                            ) : (
                              currentUserRole === 'admin' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openCloseModal(c)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{t('common.edit')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void reopenComplaint(c)}
                                    aria-label={`Reopen complaint ${c.complaintNumber}`}
                                    className="px-2 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors inline-flex items-center gap-1"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{t('complaints.reopen')}</span>
                                  </button>
                                </>
                              )
                            )}
                            {currentUserRole === 'admin' && (
                              <button
                                type="button"
                                onClick={() => setDeletingTarget(c)}
                                aria-label={`Delete complaint ${c.complaintNumber}`}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Record / Edit Complaint Modal */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="complaint-form-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl my-auto overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 id="complaint-form-title" className="font-display text-base font-semibold text-slate-900">
                  {editingComplaint
                    ? `${t('complaints.modalEditTitle')} ${editingComplaint.complaintNumber}`
                    : t('complaints.modalNewTitle')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('complaints.modalNewSub')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="cmp-number" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.complaintNumberLabel')}
                  </label>
                  <input
                    id="cmp-number"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.complaintNumberMax}
                    value={complaintNumber}
                    onChange={(e) => setComplaintNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="cmp-date" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.reportedDateLabel')}
                  </label>
                  <input
                    id="cmp-date"
                    type="date"
                    required
                    value={reportedDate}
                    onChange={(e) => setReportedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cmp-saved-customer" className="block text-xs font-medium text-slate-700 mb-1">
                  {t('complaints.pickExistingCustomer')}
                </label>
                <select
                  id="cmp-saved-customer"
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerPick(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">{t('complaints.walkInOption')}</option>
                  {customers.map((cust) => (
                    <option key={cust.id} value={cust.id}>
                      {tr(cust.name)}
                      {cust.company ? ` · ${tr(cust.company)}` : ''}
                      {cust.phone ? ` (${cust.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="cmp-customer-name" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.customerNameLabel')}
                  </label>
                  <input
                    id="cmp-customer-name"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.customerNameMax}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={t('complaints.customerNamePlaceholder')}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="cmp-division" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.divisionLabel')}
                  </label>
                  <select
                    id="cmp-division"
                    data-testid="cmp-division-select"
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {getDivisionOptionsForValue(division).map((opt) => (
                      <option key={opt} value={opt}>
                        {getDivisionLabel(opt, language)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {t('complaints.customerMobileLabel')}
                  </label>
                  {mobileNumbers.length < 4 && (
                    <button
                      type="button"
                      onClick={handleAddMobile}
                      className="text-xs font-medium text-blue-700 hover:text-blue-900"
                    >
                      {t('complaints.addAnotherNumber')}
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {mobileNumbers.map((num, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="tel"
                        value={num}
                        onChange={(e) => handleMobileChange(idx, e.target.value)}
                        placeholder={idx === 0 ? '98251 44120' : `#${idx + 1}`}
                        className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      {mobileNumbers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMobile(idx)}
                          aria-label={`Remove mobile number ${idx + 1}`}
                          className="p-2 text-slate-400 hover:text-red-700 rounded-lg hover:bg-red-50"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="cmp-address" className="block text-xs font-medium text-slate-700 mb-1">
                  {t('complaints.siteAddressLabel')}
                </label>
                <textarea
                  id="cmp-address"
                  rows={2}
                  maxLength={SCHEMA_LIMITS.addressMax}
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder={t('complaints.siteAddressPlaceholder')}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="cmp-issue" className="block text-xs font-medium text-slate-700 mb-1">
                  {t('complaints.issueDescLabel')}
                </label>
                <textarea
                  id="cmp-issue"
                  rows={3}
                  required
                  maxLength={SCHEMA_LIMITS.issueDescriptionMax}
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder={t('complaints.issueDescPlaceholder')}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-2">
                  <label htmlFor="cmp-tech" className="block text-xs font-medium text-slate-700">
                    {t('complaints.assignedTechLabel')}
                  </label>
                  <select
                    id="cmp-tech"
                    data-testid="cmp-tech-select"
                    value={isManualAssignedTech ? MANUAL_TECHNICIAN_OPTION : resolveTechnicianSelectValue(assignedTo)}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === MANUAL_TECHNICIAN_OPTION) {
                        setIsManualAssignedTech(true);
                        if (matchPresetTechnician(assignedTo)) {
                          setAssignedTo('');
                        }
                      } else {
                        setIsManualAssignedTech(false);
                        setAssignedTo(val);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">{t('complaints.selectTechnician')}</option>
                    {TECHNICIAN_PRESETS.map((tech) => (
                      <option key={tech} value={tech}>
                        {formatTechnicianPresetLabel(tech, language)}
                      </option>
                    ))}
                    <option value={MANUAL_TECHNICIAN_OPTION}>{t('bills.otherEnterManually')}</option>
                  </select>
                  {isManualAssignedTech && (
                    <input
                      id="cmp-tech-manual"
                      data-testid="cmp-tech-manual"
                      type="text"
                      maxLength={SCHEMA_LIMITS.assignedToMax}
                      value={assignedTo}
                      onChange={(e) => setAssignedTo(e.target.value)}
                      placeholder={t('complaints.techPlaceholder')}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  )}
                </div>

                <div>
                  <label htmlFor="cmp-status" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('common.status')}
                  </label>
                  <select
                    id="cmp-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'open' | 'in_progress')}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="open">{t('complaints.statusOpen')}</option>
                    <option value="in_progress">{t('complaints.inProgress')}</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {isSavingForm
                    ? t('common.saving')
                    : editingComplaint
                      ? t('complaints.updateComplaint')
                      : t('complaints.saveComplaint')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Close Complaint Modal */}
      {closingTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-complaint-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg my-auto overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 id="close-complaint-title" className="font-display text-base font-semibold text-slate-900">
                  {closingTarget.status === 'closed'
                    ? `${t('complaints.editResModalTitle')} · ${closingTarget.complaintNumber}`
                    : `${t('complaints.closeModalTitle')} · ${closingTarget.complaintNumber}`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('complaints.closeModalSub')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClosingTarget(null)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCloseSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 break-words">
                    <TText text={closingTarget.customerName} />
                  </p>
                  {closingTarget.customerPhone && (
                    <span className="text-xs font-mono text-slate-500">{closingTarget.customerPhone}</span>
                  )}
                </div>
                {closingTarget.customerAddress && (
                  <p className="text-xs text-slate-500 break-words whitespace-pre-line leading-relaxed">
                    <TText text={closingTarget.customerAddress} />
                  </p>
                )}
                <p className="text-xs text-slate-600 break-words whitespace-pre-line">
                  <TText text={closingTarget.issueDescription} />
                </p>
              </div>

              {closeError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {closeError}
                </div>
              )}

              <div>
                <label htmlFor="close-work-done" className="block text-xs font-medium text-slate-700 mb-1">
                  {t('complaints.workDonePrompt')}
                </label>
                <textarea
                  id="close-work-done"
                  rows={3}
                  required
                  maxLength={SCHEMA_LIMITS.workDoneMax}
                  value={workDone}
                  onChange={(e) => setWorkDone(e.target.value)}
                  placeholder={t('complaints.workDonePlaceholder')}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                />
              </div>

              {/* Smart Inventory Detection Banner */}
              {suggestedParts.length > 0 && (
                <div
                  data-testid="detected-parts-banner"
                  className="p-3 rounded-lg bg-blue-50 border border-blue-200 space-y-2"
                >
                  <p className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                    <span>{t('complaints.partDetectedBanner')}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestedParts.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`suggest-part-${item.id}`}
                        onClick={() => addPartToResolution(item.id, 1)}
                        className="px-2.5 py-1 text-xs font-medium text-blue-800 bg-white hover:bg-blue-100 border border-blue-300 rounded-md transition-colors inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>
                          <TText text={item.name} /> ({item.quantity} {item.unit})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Parts Replaced from Inventory */}
              {inventory.length > 0 && (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      <span>{t('complaints.partsFromInventory')}</span>
                    </p>
                    <span className="text-[11px] text-slate-500">{t('complaints.autoDeductsStock')}</span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Select inventory part replaced"
                      data-testid="close-part-select"
                      value={selectedPartId}
                      onChange={(e) => setSelectedPartId(e.target.value)}
                      className="flex-1 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">{t('complaints.selectPartOption')}</option>
                      {inventory.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {canViewInventoryPrices
                            ? `${tr(inv.name)} · ${formatCurrency(inv.unitPrice, currency)} (${inv.quantity} ${tr(inv.unit)} ${t('complaints.inStockSuffix')})`
                            : `${tr(inv.name)} (${inv.quantity} ${tr(inv.unit)} ${t('complaints.inStockSuffix')})`}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        aria-label="Replaced part quantity"
                        data-testid="close-part-qty"
                        value={partQtyInput}
                        onChange={(e) => setPartQtyInput(e.target.value)}
                        className="w-20 px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        disabled={!selectedPartId}
                        onClick={handleAddSelectedPart}
                        data-testid="close-add-part-btn"
                        className="px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {t('complaints.addPart')}
                      </button>
                    </div>
                  </div>

                  {partsUsed.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                        {partsUsed.map((part) => (
                          <li key={part.itemId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-slate-900 truncate">
                                <TText text={part.itemName} />
                              </p>
                              {canViewInventoryPrices && (
                                <p className="text-[11px] text-slate-500 font-mono">
                                  {formatCurrency(part.unitPrice, currency)} {t('complaints.perUnit')}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                aria-label={`Quantity for ${part.itemName}`}
                                value={part.quantity}
                                onChange={(e) => handleUpdatePartQty(part.itemId, parseFloat(e.target.value) || 0)}
                                className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 border border-slate-300 rounded"
                              />
                              {canViewInventoryPrices && (
                                <span className="font-mono tabular-nums font-medium text-slate-800 min-w-[64px] text-right">
                                  {formatCurrency(part.quantity * part.unitPrice, currency)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemovePart(part.itemId)}
                                aria-label={`Remove ${part.itemName}`}
                                className="p-1 text-slate-400 hover:text-red-700 rounded"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                      {canViewInventoryPrices && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600">
                            {t('complaints.partsValue')}{' '}
                            <strong className="font-mono tabular-nums text-slate-900">
                              {formatCurrency(partsSubtotal, currency)}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setAmountReceivedInput(String(partsSubtotal))}
                            className="text-blue-700 hover:text-blue-800 font-medium"
                          >
                            {t('complaints.usePartsTotal')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="close-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.amountReceivedField')} ({currencySymbol}) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-500">
                      {currencySymbol}
                    </span>
                    <input
                      id="close-amount"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={amountReceivedInput}
                      onChange={(e) => setAmountReceivedInput(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {t('complaints.freeWarrantyHint')}
                  </p>
                </div>

                <div>
                  <label htmlFor="close-date" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.closedDateLabel')}
                  </label>
                  <input
                    id="close-date"
                    type="date"
                    required
                    value={closedDate}
                    onChange={(e) => setClosedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="close-tech" className="block text-xs font-medium text-slate-700">
                  {t('complaints.attendedByLabel')}
                </label>
                <select
                  id="close-tech"
                  data-testid="close-tech-select"
                  value={isManualClosedTech ? MANUAL_TECHNICIAN_OPTION : resolveTechnicianSelectValue(closedTechnician)}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === MANUAL_TECHNICIAN_OPTION) {
                      setIsManualClosedTech(true);
                      if (matchPresetTechnician(closedTechnician)) {
                        setClosedTechnician('');
                      }
                    } else {
                      setIsManualClosedTech(false);
                      setClosedTechnician(val);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                >
                  <option value="">{t('complaints.selectTechnician')}</option>
                  {TECHNICIAN_PRESETS.map((tech) => (
                    <option key={tech} value={tech}>
                      {formatTechnicianPresetLabel(tech, language)}
                    </option>
                  ))}
                  <option value={MANUAL_TECHNICIAN_OPTION}>{t('bills.otherEnterManually')}</option>
                </select>
                {isManualClosedTech && (
                  <input
                    id="close-tech-manual"
                    data-testid="close-tech-manual"
                    type="text"
                    maxLength={SCHEMA_LIMITS.assignedToMax}
                    value={closedTechnician}
                    onChange={(e) => setClosedTechnician(e.target.value)}
                    placeholder={t('complaints.techPlaceholder')}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setClosingTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isClosing}
                  data-testid="confirm-close-complaint-btn"
                  className="px-4 py-2 text-sm font-medium text-white bg-green-700 hover:bg-green-800 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isClosing
                      ? t('common.saving')
                      : closingTarget.status === 'closed'
                        ? t('complaints.saveResolution')
                        : t('complaints.closeComplaint')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-complaint-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <div>
              <h2 id="delete-complaint-title" className="font-display text-base font-semibold text-slate-900">
                {t('common.delete')} {deletingTarget.complaintNumber}?
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {t('complaints.deleteConfirmSub')} <TText text={deletingTarget.customerName} />.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg"
              >
                {isDeleting ? t('common.deleting') : t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
