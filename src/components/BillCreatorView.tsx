import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Package, Phone, Plus, Save, Trash2, UserPlus, Users, UserCheck, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Bill, BillLineItem, BillPaymentRecord, BillStatus, CurrencyCode, DiscountType, PaymentMethod } from '../types/erp';
import {
  addDaysToIsoDate,
  calculateBillTotals,
  createWalkInCustomerId,
  CURRENCY_META,
  formatCurrency,
  formatDisplayDate,
  formatPhoneNumbers,
  generateNextBillNumber,
  getCustomerPendingBills,
  getEffectiveBillPayments,
  getTodayIsoDate,
  isWalkInCustomerId,
  normalizePaymentMethod,
  parsePhoneNumbers,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_RECEIVER_PRESETS,
  formatPaymentMethodLabel,
  formatPaymentReceiverPresetLabel,
  roundCurrency,
  SCHEMA_LIMITS,
  validateBillInput,
  validateCustomerInput,
} from '../utils/billingLogic';
import {
  getDivisionLabel,
  getDivisionOptionsForValue,
  resolveDefaultDivision,
} from '../utils/divisions';
import { matchInventoryItem } from '../utils/inventoryLogic';
import { InvoiceSheet } from './InvoiceSheet';
import { PaymentCollectionFields } from './PaymentCollectionFields';
import { TText, useDynamicTranslator } from './TText';

interface BillCreatorViewProps {
  editingBill?: Bill | null;
  preselectedCustomerId?: string | null;
  onBillSaved: (bill: Bill) => void;
  onCancelEdit?: () => void;
}

const TERM_OPTIONS = [
  { label: 'Due on Receipt', days: 0 },
  { label: 'Net 7', days: 7 },
  { label: 'Net 15', days: 15 },
  { label: 'Net 30', days: 30 },
  { label: 'Net 60', days: 60 },
];

function createEmptyItem(): BillLineItem {
  return {
    id: `li_${Math.random().toString(36).slice(2, 8)}`,
    sku: '',
    description: '',
    quantity: 1,
    unitPrice: 0,
    lineTotal: 0,
  };
}

function initialPhonesFromString(raw?: string): string[] {
  const parsed = parsePhoneNumbers(raw || '');
  return parsed.length > 0 ? parsed : [''];
}

function createEmptyPaymentRecord(defaultDate?: string): BillPaymentRecord {
  return {
    id: `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    amount: 0,
    date: defaultDate && SCHEMA_LIMITS.datePattern.test(defaultDate) ? defaultDate : getTodayIsoDate(),
    receivedBy: '',
    paymentMethod: '',
  };
}

interface SmoothNumberInputProps {
  id?: string;
  value: number;
  min?: string;
  max?: string;
  step?: string;
  placeholder?: string;
  className?: string;
  'data-testid'?: string;
  onChangeValue: (num: number) => void;
}

function SmoothNumberInput({
  id,
  value,
  min,
  max,
  step = 'any',
  placeholder,
  className,
  'data-testid': testId,
  onChangeValue,
}: SmoothNumberInputProps) {
  const [text, setText] = useState<string>(() => (Number.isFinite(value) ? String(value) : ''));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(Number.isFinite(value) ? String(value) : '');
    }
  }, [value, focused]);

  return (
    <input
      id={id}
      data-testid={testId}
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (raw.trim() === '') {
          onChangeValue(0);
          return;
        }
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed)) {
          onChangeValue(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFloat(text);
        const safe = Number.isFinite(parsed) ? parsed : 0;
        setText(String(safe));
        onChangeValue(safe);
      }}
      className={className}
    />
  );
}

export function BillCreatorView({
  editingBill = null,
  preselectedCustomerId,
  onBillSaved,
  onCancelEdit,
}: BillCreatorViewProps) {
  const {
    organization,
    customers,
    bills,
    inventory,
    language,
    currentUserRole,
    t,
    createBill,
    updateBill,
    createCustomer,
  } = useErp();
  const tr = useDynamicTranslator();

  const isEditing = Boolean(editingBill);
  const defaultPrefix = organization?.invoicePrefix ?? '';
  const defaultCurrency: CurrencyCode = organization?.currency || 'INR';
  const defaultTermsDays = organization?.defaultPaymentTermsDays ?? 15;
  const defaultTax = organization?.defaultTaxRate ?? 0;

  const initialCustomerId = editingBill
    ? isWalkInCustomerId(editingBill.customerId) ||
      !customers.some((c) => c.id === editingBill.customerId)
      ? ''
      : editingBill.customerId
    : preselectedCustomerId || '';
  const initialCustomerObj = customers.find((c) => c.id === initialCustomerId) || null;
  const initialIsWalkIn = editingBill
    ? !initialCustomerObj
    : !preselectedCustomerId;

  const loadedBillKeyRef = useRef<string>(editingBill ? editingBill.id : '__new__');
  const appliedPreselectedIdRef = useRef<string | undefined>(preselectedCustomerId);

  const [billNumber, setBillNumber] = useState(
    () => editingBill?.billNumber || generateNextBillNumber(defaultPrefix, bills)
  );
  const [billNumberEdited, setBillNumberEdited] = useState(false);
  const [customerMode, setCustomerMode] = useState<'saved' | 'walkin'>(
    initialIsWalkIn ? 'walkin' : 'saved'
  );
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [manualCustomerName, setManualCustomerName] = useState(
    () => (editingBill && !initialCustomerObj ? editingBill.customerName : '')
  );
  const [customerEmail, setCustomerEmail] = useState(
    () => (editingBill ? editingBill.customerEmail || '' : initialCustomerObj?.email || '')
  );
  const [saveToDirectory, setSaveToDirectory] = useState(false);
  const [customerPhones, setCustomerPhones] = useState<string[]>(() =>
    initialPhonesFromString(editingBill ? editingBill.customerPhone : initialCustomerObj?.phone)
  );
  const [division, setDivision] = useState(
    editingBill?.division || resolveDefaultDivision(organization?.defaultDivision)
  );
  const [customerAddress, setCustomerAddress] = useState(
    editingBill ? editingBill.customerAddress : initialCustomerObj?.billingAddress || ''
  );
  const [currency, setCurrency] = useState<CurrencyCode>(editingBill?.currency || defaultCurrency);
  const [issueDate, setIssueDate] = useState(() => editingBill?.issueDate || getTodayIsoDate());
  const [paymentTerms, setPaymentTerms] = useState(
    editingBill?.paymentTerms ||
      TERM_OPTIONS.find((t) => t.days === defaultTermsDays)?.label ||
      `Net ${defaultTermsDays}`
  );
  const [dueDate, setDueDate] = useState(
    () => editingBill?.dueDate || addDaysToIsoDate(getTodayIsoDate(), defaultTermsDays)
  );
  const [items, setItems] = useState<BillLineItem[]>(() =>
    editingBill && editingBill.items.length > 0
      ? editingBill.items.map((item) => ({ ...item }))
      : [createEmptyItem()]
  );
  const [discountType, setDiscountType] = useState<DiscountType>(editingBill?.discountType || 'fixed');
  const [discountValue, setDiscountValue] = useState<number>(editingBill?.discountValue ?? 0);
  const [taxRate, setTaxRate] = useState<number>(editingBill?.taxRate ?? defaultTax);
  const [billStatus, setBillStatus] = useState<BillStatus>(editingBill?.status || 'issued');
  const [amountPaid, setAmountPaid] = useState<number>(editingBill?.amountPaid ?? 0);
  const [payments, setPayments] = useState<BillPaymentRecord[]>(() =>
    editingBill ? getEffectiveBillPayments(editingBill) : []
  );
  const [paymentsEdited, setPaymentsEdited] = useState(false);
  const [paymentReceivedBy, setPaymentReceivedBy] = useState<string>(editingBill?.paymentReceivedBy || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() =>
    normalizePaymentMethod(editingBill?.paymentMethod)
  );
  const [attachPreviousPending, setAttachPreviousPending] = useState<boolean>(() =>
    Boolean(editingBill && (editingBill.previousPendingAmount ?? 0) > 0)
  );
  const [selectedPendingBillIds, setSelectedPendingBillIds] = useState<string[]>(() =>
    editingBill?.previousPendingBillIds ? [...editingBill.previousPendingBillIds] : []
  );
  const [manualPendingAmount, setManualPendingAmount] = useState<number>(() =>
    editingBill &&
    (editingBill.previousPendingAmount ?? 0) > 0 &&
    (!editingBill.previousPendingBillIds || editingBill.previousPendingBillIds.length === 0)
      ? editingBill.previousPendingAmount ?? 0
      : 0
  );
  const [notes, setNotes] = useState(editingBill?.notes || '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Quick inline new customer creator
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcCompany, setQcCompany] = useState('');
  const [qcEmail, setQcEmail] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [qcAddress, setQcAddress] = useState('');
  const [qcError, setQcError] = useState<string | null>(null);

  // Only initialize form state when switching to a DIFFERENT bill id.
  // Never overwrite unsaved user edits when Firestore pushes snapshot updates
  // to customers, bills, or organization settings.
  useEffect(() => {
    const nextKey = editingBill ? editingBill.id : '__new__';
    if (loadedBillKeyRef.current === nextKey) return;
    loadedBillKeyRef.current = nextKey;

    if (!editingBill) {
      setBillNumber(generateNextBillNumber(defaultPrefix, bills));
      setBillNumberEdited(false);
      const preMatch = preselectedCustomerId
        ? customers.find((c) => c.id === preselectedCustomerId) || null
        : null;
      setCustomerMode(preMatch ? 'saved' : 'walkin');
      setCustomerId(preMatch ? preMatch.id : '');
      setManualCustomerName('');
      setCustomerEmail(preMatch?.email || '');
      setSaveToDirectory(false);
      setCustomerPhones(initialPhonesFromString(preMatch?.phone));
      setDivision(resolveDefaultDivision(organization?.defaultDivision));
      setCustomerAddress(preMatch?.billingAddress || '');
      setCurrency(defaultCurrency);
      const today = getTodayIsoDate();
      setIssueDate(today);
      setPaymentTerms(
        TERM_OPTIONS.find((t) => t.days === defaultTermsDays)?.label || `Net ${defaultTermsDays}`
      );
      setDueDate(addDaysToIsoDate(today, defaultTermsDays));
      setItems([createEmptyItem()]);
      setDiscountType('fixed');
      setDiscountValue(0);
      setTaxRate(defaultTax);
      setBillStatus('issued');
      setAmountPaid(0);
      setPayments([]);
      setPaymentsEdited(false);
      setPaymentReceivedBy('');
      setPaymentMethod('');
      setAttachPreviousPending(false);
      setSelectedPendingBillIds([]);
      setManualPendingAmount(0);
      setNotes('');
      setError(null);
      return;
    }

    setBillNumber(editingBill.billNumber);
    const matchesDirectory =
      !isWalkInCustomerId(editingBill.customerId) &&
      customers.some((c) => c.id === editingBill.customerId);
    setCustomerMode(matchesDirectory ? 'saved' : 'walkin');
    setCustomerId(matchesDirectory ? editingBill.customerId : '');
    setManualCustomerName(matchesDirectory ? '' : editingBill.customerName || '');
    setCustomerEmail(editingBill.customerEmail || '');
    setSaveToDirectory(false);
    setCustomerPhones(initialPhonesFromString(editingBill.customerPhone));
    setDivision(editingBill.division || resolveDefaultDivision(organization?.defaultDivision));
    setCustomerAddress(editingBill.customerAddress || '');
    setCurrency(editingBill.currency);
    setIssueDate(editingBill.issueDate);
    setPaymentTerms(editingBill.paymentTerms || 'Custom');
    setDueDate(editingBill.dueDate);
    setItems(
      editingBill.items.length > 0
        ? editingBill.items.map((item) => ({ ...item }))
        : [createEmptyItem()]
    );
    setDiscountType(editingBill.discountType);
    setDiscountValue(editingBill.discountValue);
    setTaxRate(editingBill.taxRate);
    setBillStatus(editingBill.status);
    setAmountPaid(editingBill.amountPaid ?? 0);
    setPayments(getEffectiveBillPayments(editingBill));
    setPaymentsEdited(false);
    setPaymentReceivedBy(editingBill.paymentReceivedBy || '');
    setPaymentMethod(normalizePaymentMethod(editingBill.paymentMethod));
    const hasPrev = (editingBill.previousPendingAmount ?? 0) > 0;
    const prevIds = editingBill.previousPendingBillIds ? [...editingBill.previousPendingBillIds] : [];
    setAttachPreviousPending(hasPrev);
    setSelectedPendingBillIds(prevIds);
    setManualPendingAmount(hasPrev && prevIds.length === 0 ? editingBill.previousPendingAmount ?? 0 : 0);
    setNotes(editingBill.notes);
    setError(null);
    setBillNumberEdited(true);
    // Intentionally omit customers/bills/organization to prevent wiping active edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingBill?.id, preselectedCustomerId]);

  useEffect(() => {
    if (editingBill || billNumberEdited) return;
    setBillNumber(generateNextBillNumber(defaultPrefix, bills));
  }, [editingBill, billNumberEdited, defaultPrefix, bills]);

  useEffect(() => {
    if (editingBill) return;
    if (!preselectedCustomerId || appliedPreselectedIdRef.current === preselectedCustomerId) return;
    const match = customers.find((c) => c.id === preselectedCustomerId);
    if (!match) return;
    appliedPreselectedIdRef.current = preselectedCustomerId;
    setCustomerMode('saved');
    setCustomerId(match.id);
    setManualCustomerName('');
    setSaveToDirectory(false);
    setCustomerEmail(match.email || '');
    setCustomerPhones(initialPhonesFromString(match.phone));
    setCustomerAddress(match.billingAddress || '');
  }, [editingBill, preselectedCustomerId, customers]);

  const selectedCustomer = useMemo(
    () => (customerMode === 'saved' ? customers.find((c) => c.id === customerId) || null : null),
    [customerMode, customers, customerId]
  );

  const handleSwitchCustomerMode = (mode: 'saved' | 'walkin') => {
    setCustomerMode(mode);
    setShowQuickCustomer(false);
    if (mode === 'walkin') {
      const prevSaved = customers.find((c) => c.id === customerId);
      if (prevSaved && !manualCustomerName.trim()) {
        setManualCustomerName(prevSaved.name);
      }
      setCustomerId('');
      setAttachPreviousPending(false);
      setSelectedPendingBillIds([]);
    } else {
      setSaveToDirectory(false);
      if (!customerId && customers.length > 0 && !editingBill) {
        const first = customers[0];
        setCustomerId(first.id);
        setCustomerEmail(first.email || '');
        setCustomerPhones(initialPhonesFromString(first.phone));
        setCustomerAddress(first.billingAddress || '');
      }
    }
  };

  const handleCustomerSelect = (nextCustomerId: string) => {
    setCustomerId(nextCustomerId);
    setAttachPreviousPending(false);
    setSelectedPendingBillIds([]);
    setManualPendingAmount(0);
    if (!nextCustomerId) {
      setCustomerMode('walkin');
      return;
    }
    setCustomerMode('saved');
    const match = customers.find((c) => c.id === nextCustomerId);
    if (match) {
      setManualCustomerName('');
      setSaveToDirectory(false);
      setCustomerEmail(match.email || '');
      setCustomerPhones(initialPhonesFromString(match.phone));
      setCustomerAddress(match.billingAddress || '');
    } else {
      setCustomerEmail('');
      setCustomerPhones(['']);
      setCustomerAddress('');
    }
  };

  const customerPendingBills = useMemo(
    () => getCustomerPendingBills(bills, customerId, editingBill?.id),
    [bills, customerId, editingBill?.id]
  );

  const totalDetectedPending = useMemo(
    () => roundCurrency(customerPendingBills.reduce((sum, b) => sum + b.balanceDue, 0)),
    [customerPendingBills]
  );

  const attachedPendingSummary = useMemo(() => {
    if (!attachPreviousPending) {
      return { amount: 0, billIds: [] as string[], billNumbers: '' };
    }
    if (customerPendingBills.length > 0) {
      const selectedBills = customerPendingBills.filter((b) => selectedPendingBillIds.includes(b.id));
      if (selectedBills.length > 0) {
        return {
          amount: roundCurrency(selectedBills.reduce((sum, b) => sum + b.balanceDue, 0)),
          billIds: selectedBills.map((b) => b.id),
          billNumbers: selectedBills.map((b) => `#${b.billNumber}`).join(', '),
        };
      }
      if (manualPendingAmount > 0) {
        return {
          amount: roundCurrency(Math.max(0, manualPendingAmount)),
          billIds: [] as string[],
          billNumbers: '',
        };
      }
      return { amount: 0, billIds: [] as string[], billNumbers: '' };
    }
    return {
      amount: roundCurrency(Math.max(0, manualPendingAmount)),
      billIds: [] as string[],
      billNumbers: '',
    };
  }, [attachPreviousPending, customerPendingBills, selectedPendingBillIds, manualPendingAmount]);

  const handleToggleAttachPending = (checked: boolean) => {
    setAttachPreviousPending(checked);
    if (checked) {
      if (customerPendingBills.length > 0) {
        setSelectedPendingBillIds(customerPendingBills.map((b) => b.id));
      }
    } else {
      setSelectedPendingBillIds([]);
      setManualPendingAmount(0);
    }
  };

  const handleToggleSinglePendingBill = (billId: string) => {
    setSelectedPendingBillIds((prev) => {
      const exists = prev.includes(billId);
      const next = exists ? prev.filter((id) => id !== billId) : [...prev, billId];
      if (next.length === 0) {
        setAttachPreviousPending(false);
      } else {
        setAttachPreviousPending(true);
      }
      return next;
    });
  };

  const updatePhoneAt = (index: number, value: string) => {
    setCustomerPhones((prev) => prev.map((num, idx) => (idx === index ? value : num)));
  };

  const addPhoneField = () => {
    if (customerPhones.length >= 5) return;
    setCustomerPhones((prev) => [...prev, '']);
  };

  const removePhoneField = (index: number) => {
    if (customerPhones.length <= 1) {
      setCustomerPhones(['']);
      return;
    }
    setCustomerPhones((prev) => prev.filter((_, idx) => idx !== index));
  };

  const formattedCustomerPhones = useMemo(
    () => formatPhoneNumbers(customerPhones),
    [customerPhones]
  );

  const totals = useMemo(
    () =>
      calculateBillTotals(
        items,
        discountType,
        discountValue,
        taxRate,
        editingBill ? amountPaid : 0,
        attachedPendingSummary.amount
      ),
    [items, discountType, discountValue, taxRate, editingBill, amountPaid, attachedPendingSummary.amount]
  );

  const syncTotalsFromPayments = (next: BillPaymentRecord[]) => {
    const nextSum = roundCurrency(
      next.reduce((sum, r) => sum + (Number.isFinite(Number(r.amount)) ? Math.max(0, Number(r.amount)) : 0), 0)
    );
    setAmountPaid(nextSum);
    const last = next.length > 0 ? next[next.length - 1] : null;
    if (last) {
      if (last.receivedBy) setPaymentReceivedBy(last.receivedBy);
      if (last.paymentMethod) setPaymentMethod(normalizePaymentMethod(last.paymentMethod));
    }
    if (billStatus !== 'void') {
      if (nextSum <= 0) {
        setBillStatus(editingBill?.status === 'draft' ? 'draft' : 'issued');
      } else if (nextSum >= totals.totalAmount && totals.totalAmount > 0) {
        setBillStatus('paid');
      } else {
        setBillStatus('partially_paid');
      }
    }
  };

  const handlePaymentRowChange = (
    payId: string,
    field: keyof BillPaymentRecord,
    value: string | number
  ) => {
    setPaymentsEdited(true);
    const next = payments.map((row) => (row.id === payId ? { ...row, [field]: value } : row));
    setPayments(next);
    syncTotalsFromPayments(next);
  };

  const handleAddPaymentRow = () => {
    setPaymentsEdited(true);
    setPayments((prev) => [...prev, createEmptyPaymentRecord(getTodayIsoDate())]);
  };

  const handleRemovePaymentRow = (payId: string) => {
    setPaymentsEdited(true);
    const next = payments.filter((row) => row.id !== payId);
    setPayments(next);
    syncTotalsFromPayments(next);
  };

  const handleDirectAmountPaidChange = (nextVal: number) => {
    const safe = Math.max(0, Number.isFinite(nextVal) ? roundCurrency(nextVal) : 0);
    setAmountPaid(safe);
    if (billStatus !== 'void') {
      if (safe <= 0) {
        setBillStatus(billStatus === 'draft' ? 'draft' : 'issued');
      } else if (totals.totalAmount > 0 && safe >= totals.totalAmount) {
        setBillStatus('paid');
      } else {
        setBillStatus('partially_paid');
      }
    }
  };

  const handleStatusSelectChange = (nextStatus: BillStatus) => {
    setBillStatus(nextStatus);
    if (nextStatus === 'paid' && totals.totalAmount > 0 && amountPaid < totals.totalAmount) {
      setAmountPaid(totals.totalAmount);
    } else if (nextStatus === 'draft' && amountPaid > 0) {
      setAmountPaid(0);
    } else if (nextStatus === 'issued' && amountPaid > 0) {
      setAmountPaid(0);
    }
  };

  const handleTermSelect = (termLabel: string) => {
    setPaymentTerms(termLabel);
    const match = TERM_OPTIONS.find((t) => t.label === termLabel);
    if (match) {
      setDueDate(addDaysToIsoDate(issueDate, match.days));
    }
  };

  const handleIssueDateChange = (nextIssue: string) => {
    setIssueDate(nextIssue);
    if (!editingBill) {
      const match = TERM_OPTIONS.find((t) => t.label === paymentTerms);
      if (match) {
        setDueDate(addDaysToIsoDate(nextIssue, match.days));
      }
    }
  };

  const updateLineItem = (id: string, field: keyof BillLineItem, value: string | number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next: BillLineItem = { ...item, [field]: value };
        if (field === 'description' || field === 'sku') {
          if (next.inventoryItemId) {
            const currentInv = inventory.find((inv) => inv.id === next.inventoryItemId);
            const stillMatches =
              currentInv &&
              (currentInv.name.trim().toLowerCase() === next.description.trim().toLowerCase() ||
                (currentInv.sku.trim() !== '' &&
                  currentInv.sku.trim().toLowerCase() === next.sku.trim().toLowerCase()));
            if (!stillMatches) {
              delete next.inventoryItemId;
            }
          }
        }
        const qty = Number(next.quantity) || 0;
        const price = Number(next.unitPrice) || 0;
        next.lineTotal = Math.round(qty * price * 100) / 100;
        return next;
      })
    );
  };

  const handleSelectInventoryForLine = (lineId: string, invItemId: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== lineId) return item;
        if (!invItemId) {
          const { inventoryItemId: _removed, ...rest } = item;
          return rest;
        }
        const inv = inventory.find((i) => i.id === invItemId);
        if (!inv) return item;
        const qty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        return {
          ...item,
          inventoryItemId: inv.id,
          description: inv.name,
          sku: inv.sku,
          quantity: qty,
          unitPrice: inv.unitPrice,
          lineTotal: Math.round(qty * inv.unitPrice * 100) / 100,
        };
      })
    );
  };

  const addLineItem = () => {
    if (items.length >= 50) return;
    setItems((prev) => [...prev, createEmptyItem()]);
  };

  const removeLineItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setQcError(null);
    const normalizedPhone = formatPhoneNumbers(parsePhoneNumbers(qcPhone));
    const validationErr = validateCustomerInput({
      name: qcName,
      company: qcCompany,
      email: qcEmail,
      phone: normalizedPhone,
      billingAddress: qcAddress,
      taxId: '',
    });
    if (validationErr) {
      setQcError(validationErr);
      return;
    }
    try {
      const created = await createCustomer({
        name: qcName,
        company: qcCompany,
        email: qcEmail,
        phone: normalizedPhone,
        billingAddress: qcAddress,
        taxId: '',
      });
      setCustomerMode('saved');
      setCustomerId(created.id);
      setManualCustomerName('');
      setCustomerEmail(created.email || '');
      setSaveToDirectory(false);
      setCustomerPhones(initialPhonesFromString(created.phone));
      setCustomerAddress(created.billingAddress || '');
      setQcName('');
      setQcCompany('');
      setQcEmail('');
      setQcPhone('');
      setQcAddress('');
      setShowQuickCustomer(false);
    } catch (err) {
      setQcError(err instanceof Error ? err.message : 'Unable to save customer.');
    }
  };

  const handleSubmit = async (submitStatus: BillStatus) => {
    setError(null);
    const cleanManualName = manualCustomerName.trim();
    const customerLabel = selectedCustomer
      ? selectedCustomer.company
        ? `${selectedCustomer.name} · ${selectedCustomer.company}`
        : selectedCustomer.name
      : cleanManualName;

    let resolvedCustomerId = selectedCustomer
      ? selectedCustomer.id
      : editingBill && isWalkInCustomerId(editingBill.customerId)
        ? editingBill.customerId
        : createWalkInCustomerId();
    const resolvedCustomerEmail = customerEmail.trim();

    if (!customerLabel) {
      setError('Enter a customer name or select a customer from your directory.');
      return;
    }

    if (!selectedCustomer && saveToDirectory) {
      const custErr = validateCustomerInput({
        name: cleanManualName,
        company: '',
        email: '',
        phone: formattedCustomerPhones,
        billingAddress: customerAddress,
        taxId: '',
      });
      if (custErr) {
        setError(custErr);
        return;
      }
    }

    const validationErr = validateBillInput({
      billNumber,
      customerId: resolvedCustomerId,
      customerName: customerLabel,
      issueDate,
      dueDate,
      items: totals.items,
      taxRate,
      notes,
    });

    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      if (!selectedCustomer && saveToDirectory) {
        const savedCustomer = await createCustomer({
          name: cleanManualName,
          company: '',
          email: '',
          phone: formattedCustomerPhones,
          billingAddress: customerAddress,
          taxId: '',
        });
        resolvedCustomerId = savedCustomer.id;
      }
      const payload = {
        billNumber,
        customerId: resolvedCustomerId,
        customerName: customerLabel,
        customerEmail: resolvedCustomerEmail,
        customerPhone: formattedCustomerPhones,
        customerAddress,
        division,
        currency,
        issueDate,
        dueDate,
        paymentTerms,
        items: totals.items,
        discountType,
        discountValue,
        taxRate,
        previousPendingAmount: attachedPendingSummary.amount,
        previousPendingBillIds: attachedPendingSummary.billIds,
        previousPendingBillNumbers: attachedPendingSummary.billNumbers,
        status: submitStatus,
        ...(editingBill
          ? {
              amountPaid: totals.amountPaid,
              ...(paymentsEdited
                ? {
                    payments: payments.filter(
                      (p) => Number.isFinite(Number(p.amount)) && Number(p.amount) > 0
                    ),
                  }
                : {}),
            }
          : {}),
        paymentReceivedBy,
        paymentMethod,
        notes,
      };

      if (editingBill) {
        const updated = await updateBill(editingBill, payload);
        onBillSaved(updated);
      } else {
        const created = await createBill({
          ...payload,
          status: submitStatus === 'draft' ? 'draft' : 'issued',
        });
        onBillSaved(created);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewStatus: BillStatus = editingBill
    ? billStatus === 'void'
      ? 'void'
      : billStatus === 'draft' && totals.amountPaid === 0
        ? 'draft'
        : totals.balanceDue <= 0 && totals.totalAmount > 0 && totals.amountPaid >= totals.totalAmount
          ? 'paid'
          : totals.amountPaid > 0
            ? 'partially_paid'
            : billStatus === 'paid' && totals.totalAmount === 0
              ? 'paid'
              : 'issued'
    : 'issued';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Bill Entry / Edit Form */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {isEditing ? (
                <>
                  {t('common.edit')} #{editingBill?.billNumber}
                </>
              ) : (
                <TText text="Direct Bill Details" />
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditing ? (
                <TText text="Update customer mobile numbers, items, dates, or amounts—totals update automatically." />
              ) : (
                <TText text="Add customer mobile numbers and items. Download or share the PDF whenever you need it." />
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isEditing && onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('common.cancel')}</span>
              </button>
            )}
            <label htmlFor="bill-currency" className="sr-only">
              Currency
            </label>
            <select
              id="bill-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Customer & Invoice Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg" role="group" aria-label="Customer type">
                <button
                  type="button"
                  data-testid="customer-mode-saved-btn"
                  onClick={() => handleSwitchCustomerMode('saved')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    customerMode === 'saved'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span><TText text="Saved Customer" /></span>
                </button>
                <button
                  type="button"
                  data-testid="customer-mode-walkin-btn"
                  onClick={() => handleSwitchCustomerMode('walkin')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    customerMode === 'walkin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  <span><TText text="Walk-in Customer" /></span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickCustomer((v) => !v)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {showQuickCustomer ? <TText text="Cancel New Customer" /> : <TText text="Quick Add Customer" />}
                </span>
              </button>
            </div>

            {customerMode === 'saved' ? (
              <div>
                <label htmlFor="bill-customer" className="block text-xs font-medium text-slate-700 mb-1">
                  {t('common.customer')}
                </label>
                <select
                  id="bill-customer"
                  data-testid="bill-customer-select"
                  value={customerId}
                  onChange={(e) => handleCustomerSelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">{t('complaints.walkInOption')}</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {tr(c.name)}
                      {c.company ? ` — ${tr(c.company)}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <div>
                  <label htmlFor="bill-customer-name" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('complaints.customerNameLabel')}
                  </label>
                  <input
                    id="bill-customer-name"
                    data-testid="bill-customer-name-input"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.customerNameMax}
                    value={manualCustomerName}
                    onChange={(e) => setManualCustomerName(e.target.value)}
                    placeholder={t('complaints.customerNamePlaceholder')}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <label
                  htmlFor="save-to-directory-checkbox"
                  className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none"
                >
                  <input
                    id="save-to-directory-checkbox"
                    data-testid="save-to-directory-checkbox"
                    type="checkbox"
                    checked={saveToDirectory}
                    onChange={(e) => setSaveToDirectory(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span><TText text="Save as repeat customer in directory" /></span>
                </label>
              </div>
            )}
          </div>

          {showQuickCustomer && (
            <form
              onSubmit={(e) => void handleQuickAddCustomer(e)}
              className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
            >
              <p className="text-xs font-semibold text-slate-800">
                <TText text="Add New Customer to Shared Directory" />
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qc-name" className="block text-xs text-slate-600 mb-1">
                    {t('customers.contactName')} *
                  </label>
                  <input
                    id="qc-name"
                    type="text"
                    maxLength={120}
                    value={qcName}
                    onChange={(e) => setQcName(e.target.value)}
                    placeholder={t('complaints.customerNamePlaceholder')}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="qc-company" className="block text-xs text-slate-600 mb-1">
                    {t('customers.companyName')}
                  </label>
                  <input
                    id="qc-company"
                    type="text"
                    maxLength={120}
                    value={qcCompany}
                    onChange={(e) => setQcCompany(e.target.value)}
                    placeholder={t('common.optional')}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="qc-phone" className="block text-xs text-slate-600 mb-1">
                    <TText text="Mobile No. (separate multiple with / )" />
                  </label>
                  <input
                    id="qc-phone"
                    type="text"
                    maxLength={120}
                    value={qcPhone}
                    onChange={(e) => setQcPhone(e.target.value)}
                    placeholder="87804 24960 / 98250 11223"
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="qc-email" className="block text-xs text-slate-600 mb-1">
                    {t('auth.email')} ({t('common.optional')})
                  </label>
                  <input
                    id="qc-email"
                    type="email"
                    maxLength={254}
                    value={qcEmail}
                    onChange={(e) => setQcEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="qc-address" className="block text-xs text-slate-600 mb-1">
                    {t('common.address')} ({t('common.optional')})
                  </label>
                  <input
                    id="qc-address"
                    type="text"
                    maxLength={300}
                    value={qcAddress}
                    onChange={(e) => setQcAddress(e.target.value)}
                    placeholder={t('complaints.siteAddressPlaceholder')}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              {qcError && <p role="alert" className="text-xs text-red-700 font-medium"><TText text={qcError} /></p>}
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <TText text="Save & Select Customer" />
                </button>
              </div>
            </form>
          )}

          {/* Customer Mobile Number(s) — supports adding multiple numbers */}
          <div className="sm:col-span-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span><TText text="Customer Mobile No. (Printed on Invoice & Used for WhatsApp)" /></span>
              </span>
              {customerPhones.length < 5 && (
                <button
                  type="button"
                  onClick={addPhoneField}
                  className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span><TText text="Add Mobile No." /></span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {customerPhones.map((phoneVal, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <div className="flex-1">
                    <label htmlFor={`bill-customer-phone-${idx}`} className="sr-only">
                      Customer Mobile Number {idx + 1}
                    </label>
                    <input
                      id={`bill-customer-phone-${idx}`}
                      type="tel"
                      maxLength={30}
                      value={phoneVal}
                      onChange={(e) => updatePhoneAt(idx, e.target.value)}
                      placeholder={
                        idx === 0
                          ? tr('Primary mobile e.g. 87804 24960')
                          : `${tr('Additional mobile')} #${idx + 1}`
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  {customerPhones.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePhoneField(idx)}
                      aria-label={`Remove mobile number ${idx + 1}`}
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="bill-number" className="block text-xs font-medium text-slate-700 mb-1">
              <TText text="Bill / Invoice Number" />
            </label>
            <input
              id="bill-number"
              type="text"
              maxLength={40}
              value={billNumber}
              onChange={(e) => {
                setBillNumberEdited(true);
                setBillNumber(e.target.value);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="bill-terms" className="block text-xs font-medium text-slate-700 mb-1">
              {t('billForm.paymentTerms')}
            </label>
            <select
              id="bill-terms"
              value={paymentTerms}
              onChange={(e) => handleTermSelect(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {TERM_OPTIONS.map((term) => (
                <option key={term.label} value={term.label}>
                  {tr(term.label)}
                </option>
              ))}
              <option value="Custom">{tr('Custom Date')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="bill-issue-date" className="block text-xs font-medium text-slate-700 mb-1">
              {t('billForm.billDate')}
            </label>
            <input
              id="bill-issue-date"
              type="date"
              value={issueDate}
              onChange={(e) => handleIssueDateChange(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="bill-due-date" className="block text-xs font-medium text-slate-700 mb-1">
              {t('billForm.dueDate')}
            </label>
            <input
              id="bill-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                setPaymentTerms('Custom');
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="bill-division" className="block text-xs font-medium text-slate-700 mb-1">
              {t('billForm.divisionLabel')}
            </label>
            <select
              id="bill-division"
              data-testid="bill-division-select"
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

          <div>
            <label htmlFor="bill-customer-address" className="block text-xs font-medium text-slate-700 mb-1">
              {t('common.address')}
            </label>
            <input
              id="bill-customer-address"
              type="text"
              maxLength={300}
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder={tr('Optional delivery / billing address')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="bill-customer-email" className="block text-xs font-medium text-slate-700 mb-1">
              {t('auth.email')} ({t('common.optional')})
            </label>
            <input
              id="bill-customer-email"
              type="email"
              maxLength={SCHEMA_LIMITS.emailMax}
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="customer@example.com"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Line Items */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">{t('billForm.lineItems')}</h3>
            <button
              type="button"
              onClick={addLineItem}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('billForm.addLineItem')}</span>
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => {
              const linkedInv = matchInventoryItem(inventory, {
                inventoryItemId: item.inventoryItemId,
                sku: item.sku,
                description: item.description,
              });
              const exceedsStock = Boolean(linkedInv && item.quantity > linkedInv.quantity);

              return (
                <div
                  key={item.id}
                  className="space-y-2 pb-3 border-b border-slate-100 last:border-b-0"
                >
                  {inventory.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <label
                        htmlFor={`item-inv-${item.id}`}
                        className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1 shrink-0"
                      >
                        <Package className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span><TText text="Inventory Item" /></span>
                      </label>
                      <select
                        id={`item-inv-${item.id}`}
                        data-testid={`item-inventory-select-${idx}`}
                        value={linkedInv?.id || ''}
                        onChange={(e) => handleSelectInventoryForLine(item.id, e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">{tr('— Custom item / service (not linked to stock) —')}</option>
                        {inventory.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {tr(inv.name)}
                            {inv.sku ? ` [${inv.sku}]` : ''} · {formatCurrency(inv.unitPrice, currency)} · {inv.quantity} {inv.unit} {t('complaints.inStockSuffix')}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-12 sm:col-span-5">
                      <label htmlFor={`item-desc-${item.id}`} className="block text-xs text-slate-500 mb-1">
                        {t('billForm.description')} #{idx + 1}
                      </label>
                      <input
                        id={`item-desc-${item.id}`}
                        type="text"
                        maxLength={200}
                        value={item.description}
                        onChange={(e) => updateLineItem(item.id, 'description', e.target.value)}
                        placeholder={tr('Product or service description')}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label htmlFor={`item-sku-${item.id}`} className="block text-xs text-slate-500 mb-1">
                        {t('inventory.sku')}
                      </label>
                      <input
                        id={`item-sku-${item.id}`}
                        type="text"
                        maxLength={40}
                        value={item.sku}
                        onChange={(e) => updateLineItem(item.id, 'sku', e.target.value)}
                        placeholder={t('common.optional')}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="col-span-3 sm:col-span-2">
                      <label htmlFor={`item-qty-${item.id}`} className="block text-xs text-slate-500 mb-1">
                        {t('billForm.qty')}
                      </label>
                      <SmoothNumberInput
                        id={`item-qty-${item.id}`}
                        min="0.01"
                        step="any"
                        value={item.quantity}
                        onChangeValue={(num) => updateLineItem(item.id, 'quantity', num)}
                        className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label htmlFor={`item-price-${item.id}`} className="block text-xs text-slate-500 mb-1">
                        {t('inventory.unitPrice')}
                      </label>
                      <SmoothNumberInput
                        id={`item-price-${item.id}`}
                        min="0"
                        step="0.01"
                        value={item.unitPrice}
                        onChangeValue={(num) => updateLineItem(item.id, 'unitPrice', num)}
                        className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => removeLineItem(item.id)}
                        aria-label={`Remove line item ${idx + 1}`}
                        className="p-2 text-slate-400 hover:text-red-700 disabled:opacity-30 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {linkedInv && (
                    <p
                      className={`text-[11px] font-medium ${
                        exceedsStock ? 'text-amber-700' : 'text-green-700'
                      }`}
                    >
                      <TText
                        text={
                          exceedsStock
                            ? `Stock alert: only ${linkedInv.quantity} ${linkedInv.unit} available in inventory (stock will reach 0 on issue).`
                            : `Synced with Inventory · ${linkedInv.quantity} ${linkedInv.unit} currently in stock (auto-deducted on issue).`
                        }
                      />
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Discount, Tax, Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
          <div>
            <label htmlFor="bill-discount-type" className="block text-xs font-medium text-slate-700 mb-1">
              <TText text="Discount Type" />
            </label>
            <select
              id="bill-discount-type"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as DiscountType)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="fixed">{tr('Fixed Amount')} ({currency})</option>
              <option value="percent">{tr('Percentage')} (%)</option>
            </select>
          </div>

          <div>
            <label htmlFor="bill-discount-val" className="block text-xs font-medium text-slate-700 mb-1">
              <TText text="Discount Value" />
            </label>
            <SmoothNumberInput
              id="bill-discount-val"
              min="0"
              step="0.01"
              value={discountValue}
              onChangeValue={setDiscountValue}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="bill-tax-rate" className="block text-xs font-medium text-slate-700 mb-1">
              {t('billForm.tax')} (%)
            </label>
            <SmoothNumberInput
              id="bill-tax-rate"
              min="0"
              max="100"
              step="0.01"
              value={taxRate}
              onChangeValue={setTaxRate}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Optional Previous Pending Payment Carry-Forward for Regular Customers */}
          <div className="sm:col-span-3 pt-2 border-t border-slate-100">
            {customerPendingBills.length > 0 ? (
              <div
                data-testid="previous-pending-card"
                className={`rounded-xl border p-4 space-y-3 transition-colors ${
                  attachPreviousPending
                    ? 'bg-amber-50/80 border-amber-300'
                    : 'bg-slate-50/80 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <label
                    htmlFor="attach-previous-pending-checkbox"
                    className="flex items-start gap-2.5 cursor-pointer select-none"
                  >
                    <input
                      id="attach-previous-pending-checkbox"
                      data-testid="attach-previous-pending-checkbox"
                      type="checkbox"
                      checked={attachPreviousPending}
                      onChange={(e) => handleToggleAttachPending(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span className="space-y-0.5">
                      <span className="block text-xs font-semibold text-slate-900">
                        {t('bills.attachPreviousPending')}
                      </span>
                      <span className="block text-[11px] text-slate-600">
                        {t('bills.previousPendingFound')} ({t('common.optional')})
                      </span>
                    </span>
                  </label>

                  <span
                    data-testid="detected-previous-pending-total"
                    className="font-mono tabular-nums text-xs font-semibold text-amber-800 bg-amber-100/90 border border-amber-200 px-2.5 py-1 rounded-md whitespace-nowrap"
                  >
                    +{formatCurrency(totalDetectedPending, currency)}
                  </span>
                </div>

                <div className="space-y-1.5 pl-6">
                  {customerPendingBills.map((pendingBill) => {
                    const isChecked =
                      attachPreviousPending && selectedPendingBillIds.includes(pendingBill.id);
                    return (
                      <label
                        key={pendingBill.id}
                        htmlFor={`pending-bill-${pendingBill.id}`}
                        className="flex items-center justify-between gap-3 py-1 px-2.5 rounded-lg bg-white/80 border border-slate-200/80 text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            id={`pending-bill-${pendingBill.id}`}
                            data-testid={`pending-bill-checkbox-${pendingBill.billNumber}`}
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSinglePendingBill(pendingBill.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                            #{pendingBill.billNumber}
                          </span>
                          <span className="text-slate-500 font-mono tabular-nums truncate">
                            {formatDisplayDate(pendingBill.issueDate, language)}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(pendingBill.balanceDue, pendingBill.currency)}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {attachPreviousPending && attachedPendingSummary.amount > 0 && (
                  <div
                    data-testid="previous-pending-total-summary"
                    className="pt-2 border-t border-amber-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800 pl-6"
                  >
                    <span className="font-mono tabular-nums">
                      {t('bills.currentBillTotal')}: {formatCurrency(totals.currentBillTotal, currency)} +{' '}
                      {t('bills.previousPending')}: {formatCurrency(attachedPendingSummary.amount, currency)}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-950">
                      {t('billForm.grandTotal')}: {formatCurrency(totals.totalAmount, currency)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div
                data-testid="previous-pending-manual-card"
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="attach-previous-pending-checkbox"
                    className="flex items-center gap-2.5 cursor-pointer select-none"
                  >
                    <input
                      id="attach-previous-pending-checkbox"
                      data-testid="attach-previous-pending-checkbox"
                      type="checkbox"
                      checked={attachPreviousPending}
                      onChange={(e) => handleToggleAttachPending(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span className="text-xs font-medium text-slate-700">
                      {t('bills.addManualPending')}
                    </span>
                  </label>
                  <span className="text-[11px] text-slate-400">{t('common.optional')}</span>
                </div>

                {attachPreviousPending && (
                  <div className="pl-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 max-w-xs">
                      <label
                        htmlFor="manual-previous-pending-input"
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        {t('bills.previousPendingAmount')} ({currency})
                      </label>
                      <SmoothNumberInput
                        id="manual-previous-pending-input"
                        data-testid="manual-previous-pending-input"
                        min="0"
                        step="0.01"
                        value={manualPendingAmount}
                        onChangeValue={(num) => setManualPendingAmount(Math.max(0, num))}
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    {attachedPendingSummary.amount > 0 && (
                      <p className="text-xs font-mono tabular-nums font-semibold text-slate-900 sm:mt-4">
                        {t('billForm.grandTotal')}: {formatCurrency(totals.totalAmount, currency)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="sm:col-span-3 pt-2 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">{t('bills.paymentDetailsSection')}</p>
              <span className="text-[11px] text-slate-400">{t('common.optional')}</span>
            </div>

            {isEditing && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="bill-edit-status" className="block text-xs font-medium text-slate-700 mb-1">
                      <TText text="Bill Status" />
                    </label>
                    <select
                      id="bill-edit-status"
                      data-testid="bill-edit-status-select"
                      value={billStatus}
                      onChange={(e) => handleStatusSelectChange(e.target.value as BillStatus)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="draft">{t('bills.draft')}</option>
                      <option value="issued">{t('bills.unpaid')}</option>
                      <option value="partially_paid">{t('bills.partial')}</option>
                      <option value="paid">{t('bills.paid')}</option>
                      {(currentUserRole === 'admin' || editingBill?.status === 'void') && (
                        <option value="void">{t('bills.void')}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="bill-edit-amount-paid" className="block text-xs font-medium text-slate-700">
                        <TText text="Amount Paid" /> ({currency})
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDirectAmountPaidChange(totals.totalAmount)}
                          className="text-[11px] font-medium text-green-700 hover:underline"
                        >
                          <TText text="Full" />
                        </button>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => handleDirectAmountPaidChange(0)}
                          className="text-[11px] font-medium text-slate-500 hover:underline"
                        >
                          0
                        </button>
                      </div>
                    </div>
                    <SmoothNumberInput
                      id="bill-edit-amount-paid"
                      data-testid="bill-edit-amount-paid-input"
                      min="0"
                      step="0.01"
                      value={amountPaid}
                      onChangeValue={handleDirectAmountPaidChange}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                {/* Inline Editable Payment History Entries */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">
                      <TText text="Payment Entries" /> ({payments.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddPaymentRow}
                      className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span><TText text="Add Payment Entry" /></span>
                    </button>
                  </div>

                  {payments.length > 0 && (
                    <div className="space-y-2">
                      {payments.map((row, idx) => (
                        <div
                          key={row.id}
                          className="grid grid-cols-12 gap-2 items-end p-2.5 bg-white border border-slate-200 rounded-lg"
                        >
                          <div className="col-span-6 sm:col-span-3">
                            <label htmlFor={`edit-pay-date-${row.id}`} className="block text-[11px] text-slate-500 mb-0.5">
                              {t('bills.paymentDate')}
                            </label>
                            <input
                              id={`edit-pay-date-${row.id}`}
                              type="date"
                              value={row.date}
                              onChange={(e) => handlePaymentRowChange(row.id, 'date', e.target.value)}
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          <div className="col-span-6 sm:col-span-3">
                            <label htmlFor={`edit-pay-amt-${row.id}`} className="block text-[11px] text-slate-500 mb-0.5">
                              <TText text="Amount" /> #{idx + 1}
                            </label>
                            <SmoothNumberInput
                              id={`edit-pay-amt-${row.id}`}
                              min="0"
                              step="0.01"
                              value={row.amount}
                              onChangeValue={(num) => handlePaymentRowChange(row.id, 'amount', num)}
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          <div className="col-span-6 sm:col-span-3">
                            <label htmlFor={`edit-pay-rcv-${row.id}`} className="block text-[11px] text-slate-500 mb-0.5">
                              {t('bills.moneyReceivedBy')}
                            </label>
                            <input
                              id={`edit-pay-rcv-${row.id}`}
                              type="text"
                              list="bill-payment-receivers-list"
                              maxLength={SCHEMA_LIMITS.paymentReceivedByMax}
                              value={row.receivedBy}
                              onChange={(e) => handlePaymentRowChange(row.id, 'receivedBy', e.target.value)}
                              placeholder={tr('Name')}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          <div className="col-span-5 sm:col-span-2">
                            <label htmlFor={`edit-pay-method-${row.id}`} className="block text-[11px] text-slate-500 mb-0.5">
                              {t('bills.paymentMethod')}
                            </label>
                            <select
                              id={`edit-pay-method-${row.id}`}
                              value={normalizePaymentMethod(row.paymentMethod)}
                              onChange={(e) =>
                                handlePaymentRowChange(row.id, 'paymentMethod', normalizePaymentMethod(e.target.value))
                              }
                              className="w-full px-1.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              <option value="">—</option>
                              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {formatPaymentMethodLabel(opt.value, language)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemovePaymentRow(row.id)}
                              aria-label={`Remove payment entry ${idx + 1}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                      <datalist id="bill-payment-receivers-list">
                        {PAYMENT_RECEIVER_PRESETS.map((preset) => (
                          <option key={preset} value={preset}>
                            {formatPaymentReceiverPresetLabel(preset, language)}
                          </option>
                        ))}
                      </datalist>
                    </div>
                  )}
                </div>
              </div>
            )}

            <PaymentCollectionFields
              idPrefix="bill-form"
              resetKey={editingBill?.id || 'new'}
              receivedBy={paymentReceivedBy}
              paymentMethod={paymentMethod}
              onReceivedByChange={setPaymentReceivedBy}
              onPaymentMethodChange={setPaymentMethod}
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="bill-notes" className="block text-xs font-medium text-slate-700 mb-1">
              <TText text="Notes / Purchase Order Reference" />
            </label>
            <textarea
              id="bill-notes"
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr('Optional PO number, delivery notes, or warranty notes...')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 break-words whitespace-pre-wrap"
          >
            {(() => {
              try {
                const parsed = JSON.parse(error) as {
                  error?: string;
                  operationType?: string;
                  path?: string | null;
                  authInfo?: { email?: string | null };
                };
                if (parsed && typeof parsed.error === 'string') {
                  const parts = [parsed.error];
                  if (parsed.operationType || parsed.path) {
                    parts.push(
                      `Action: ${parsed.operationType || 'write'}${parsed.path ? ` (${parsed.path})` : ''}`
                    );
                  }
                  if (parsed.authInfo?.email) {
                    parts.push(`Account: ${parsed.authInfo.email}`);
                  }
                  return parts.join('\n');
                }
              } catch {
                // Plain validation or runtime error message
              }
              return <TText text={error} />;
            })()}
          </div>
        )}

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
          {isEditing ? (
            <>
              {onCancelEdit && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onCancelEdit}
                  className="px-4 py-2.5 text-sm font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  {t('common.cancel')}
                </button>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit(billStatus)}
                className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? t('common.saving') : t('billForm.updateBill')}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit('draft')}
                className="px-4 py-2.5 text-sm font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{t('billForm.saveDraft')}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit('issued')}
                className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? t('common.saving') : t('billForm.saveIssue')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Right: Live Print-Ready Invoice Sheet Preview */}
      <aside aria-label="Live invoice preview" className="xl:col-span-5 xl:sticky xl:top-20 space-y-2">
        <div className="flex items-center justify-between px-1">
          <p className="text-xs font-semibold text-slate-600">{t('billForm.livePreview')}</p>
          <p className="text-xs text-slate-400"><TText text="Updates as you type" /></p>
        </div>
        <InvoiceSheet
          compact
          organization={organization}
          bill={{
            billNumber: billNumber || '113',
            customerName: selectedCustomer
              ? selectedCustomer.name
              : manualCustomerName.trim() || editingBill?.customerName || tr('Walk-in Customer'),
            customerPhone: formattedCustomerPhones,
            customerAddress,
            division,
            currency,
            issueDate,
            items: totals.items,
            subtotal: totals.subtotal,
            discountAmount: totals.discountAmount,
            taxRate,
            taxAmount: totals.taxAmount,
            previousPendingAmount: totals.previousPendingAmount,
            previousPendingBillNumbers: attachedPendingSummary.billNumbers,
            totalAmount: totals.totalAmount,
            amountPaid: totals.amountPaid,
            balanceDue: totals.balanceDue,
            status: previewStatus,
            paymentReceivedBy,
            paymentMethod,
            payments: editingBill ? payments : [],
            createdAt: editingBill?.createdAt,
          }}
        />
      </aside>
    </div>
  );
}
