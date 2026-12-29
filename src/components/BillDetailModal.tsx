import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  FileText,
  MessageCircle,
  Pencil,
  Printer,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Bill, PaymentMethod } from '../types/erp';
import {
  buildBillWhatsAppMessage,
  buildWhatsAppHref,
  formatCurrency,
  formatDisplayDate,
  formatPaymentMethodLabel,
  formatPaymentReceiverPresetLabel,
  getBillTimingInfo,
  getCarriedForwardBillMap,
  getEffectiveBillPayments,
  getTodayIsoDate,
  isPresetPaymentReceiver,
  normalizePaymentMethod,
  parsePhoneNumbers,
  roundCurrency,
} from '../utils/billingLogic';
import {
  buildInvoicePdfFilename,
  downloadInvoicePdf,
  renderInvoiceElementToPdfBlob,
  shareInvoicePdfNative,
  supportsNativePdfShare,
  triggerBlobDownload,
} from '../utils/invoicePdf';
import { isCapacitorNativePlatform, sanitizeUrlHref } from '../utils/security';
import { InvoiceSheet } from './InvoiceSheet';
import { PaymentCollectionFields } from './PaymentCollectionFields';
import { TText } from './TText';

interface BillDetailModalProps {
  bill: Bill;
  onClose: () => void;
  onEditBill: (bill: Bill) => void;
  onOpenReminder: (bill: Bill) => void;
}

export function BillDetailModal({
  bill,
  onClose,
  onEditBill,
  onOpenReminder,
}: BillDetailModalProps) {
  const {
    organization,
    bills,
    language,
    t,
    recordPayment,
    updateBillPaymentDetails,
    updateBillPaymentEntry,
    deleteBillPaymentEntry,
    issueDraftBill,
    voidBill,
    deleteBill,
    currentUserRole,
  } = useErp();
  const [paymentInput, setPaymentInput] = useState<string>(bill.balanceDue > 0 ? bill.balanceDue.toFixed(2) : '');
  const [paymentDate, setPaymentDate] = useState<string>(() => getTodayIsoDate());
  const [paymentReceivedBy, setPaymentReceivedBy] = useState<string>(bill.paymentReceivedBy || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() =>
    normalizePaymentMethod(bill.paymentMethod)
  );
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPaymentDate, setEditPaymentDate] = useState<string>(() => getTodayIsoDate());
  const [editPaymentAmount, setEditPaymentAmount] = useState<string>('');
  const [editPaymentReceivedBy, setEditPaymentReceivedBy] = useState<string>('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('');
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const invoiceContainerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const cachedPdfRef = useRef<{ key: string; blob: Blob; filename: string } | null>(null);

  const canNativeShare = useMemo(() => supportsNativePdfShare(), []);
  const customerPhones = useMemo(() => parsePhoneNumbers(bill.customerPhone), [bill.customerPhone]);
  const [selectedWhatsAppPhone, setSelectedWhatsAppPhone] = useState<string>(customerPhones[0] || '');
  const effectivePayments = useMemo(() => getEffectiveBillPayments(bill), [bill]);
  const carriedToBill = useMemo(() => getCarriedForwardBillMap(bills).get(bill.id) || null, [bills, bill.id]);
  const prevPendingAmount = Math.max(0, Number(bill.previousPendingAmount) || 0);

  const pdfCacheKey = `${bill.id}|${bill.billNumber}|${bill.status}|${bill.totalAmount}|${prevPendingAmount}|${bill.amountPaid}|${bill.balanceDue}|${effectivePayments.length}|${bill.customerName}|${bill.customerPhone}|${bill.items.length}`;

  useEffect(() => {
    setSelectedWhatsAppPhone(customerPhones[0] || '');
    setCopiedPhone(false);
  }, [bill.id, customerPhones]);

  useEffect(() => {
    setPaymentInput(bill.balanceDue > 0 ? bill.balanceDue.toFixed(2) : '');
  }, [bill.id, bill.balanceDue]);

  useEffect(() => {
    setPaymentDate(getTodayIsoDate());
    setEditingPaymentId(null);
    setConfirmDeletePaymentId(null);
  }, [bill.id]);

  useEffect(() => {
    setPaymentReceivedBy(bill.paymentReceivedBy || '');
    setPaymentMethod(normalizePaymentMethod(bill.paymentMethod));
  }, [bill.id, bill.paymentReceivedBy, bill.paymentMethod]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const timing = getBillTimingInfo(bill);

  const pdfFilename = useMemo(
    () => buildInvoicePdfFilename(bill.billNumber, bill.customerName),
    [bill.billNumber, bill.customerName]
  );

  // Pre-build the A4 PDF blob silently after paint so desktop downloads and mobile native
  // navigator.share({ files }) run immediately inside the click gesture without expiring activation.
  useEffect(() => {
    let cancelled = false;
    cachedPdfRef.current = null;
    const timer = window.setTimeout(() => {
      const sheetEl = invoiceContainerRef.current?.querySelector('.invoice-print-area') as HTMLElement | null;
      if (!sheetEl || cancelled) return;
      void renderInvoiceElementToPdfBlob(sheetEl)
        .then((blob) => {
          if (!cancelled) {
            cachedPdfRef.current = { key: pdfCacheKey, blob, filename: pdfFilename };
          }
        })
        .catch(() => {
          // Will render on demand when user clicks Save/Share
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pdfCacheKey, pdfFilename]);

  const whatsAppMessage = useMemo(
    () => buildBillWhatsAppMessage({ name: organization?.name || 'Priya Electricals' }),
    [organization?.name]
  );

  const activePhone = selectedWhatsAppPhone || customerPhones[0] || '';
  const whatsAppHref = useMemo(
    () => sanitizeUrlHref(buildWhatsAppHref(activePhone, whatsAppMessage)),
    [activePhone, whatsAppMessage]
  );

  const handleCopyPhone = async () => {
    if (!activePhone) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(activePhone);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = activePhone;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setError(null);
      setCopiedPhone(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedPhone(false), 2000);
    } else {
      setPdfNotice(`Mobile number: ${activePhone}`);
    }
  };

  const handleDownloadPdf = async (silentNotice?: string) => {
    const cached = cachedPdfRef.current?.key === pdfCacheKey ? cachedPdfRef.current : null;
    if (cached && !isCapacitorNativePlatform()) {
      setError(null);
      triggerBlobDownload(cached.blob, cached.filename);
      setPdfNotice(silentNotice || `Saved ${cached.filename}`);
      return;
    }

    const sheetEl = invoiceContainerRef.current?.querySelector('.invoice-print-area') as HTMLElement | null;
    if (!sheetEl && !cached) return;
    setError(null);
    setExportingPdf(true);
    try {
      const { filename, blob, nativeSaved } = await downloadInvoicePdf(
        sheetEl,
        bill.billNumber,
        bill.customerName,
        cached?.blob
      );
      cachedPdfRef.current = { key: pdfCacheKey, blob, filename };
      setPdfNotice(
        silentNotice || (nativeSaved ? `Prepared ${filename} in device share sheet.` : `Saved ${filename}`)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF invoice.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDesktopWhatsAppClick = () => {
    const notice = `PDF saved (${pdfFilename}) — in WhatsApp, click the paperclip (Attach → Document) or drag the downloaded file into the chat and press Send.`;
    const cached = cachedPdfRef.current?.key === pdfCacheKey ? cachedPdfRef.current : null;
    if (cached && !isCapacitorNativePlatform()) {
      // Synchronous download inside the click gesture before the new WhatsApp tab takes focus
      triggerBlobDownload(cached.blob, cached.filename);
      setPdfNotice(notice);
    } else {
      void handleDownloadPdf(notice);
    }
  };

  const handleSharePdf = async () => {
    const sheetEl = invoiceContainerRef.current?.querySelector('.invoice-print-area') as HTMLElement | null;
    if (!sheetEl) return;
    setError(null);
    const cached = cachedPdfRef.current?.key === pdfCacheKey ? cachedPdfRef.current.blob : null;
    if (!cached) {
      setExportingPdf(true);
    }
    try {
      const { outcome, filename, blob } = await shareInvoicePdfNative(
        sheetEl,
        bill.billNumber,
        bill.customerName,
        whatsAppMessage,
        cached
      );
      cachedPdfRef.current = { key: pdfCacheKey, blob, filename };
      if (outcome === 'shared') {
        setPdfNotice(`Shared ${filename} with your thank-you message.`);
      } else if (outcome === 'downloaded') {
        setPdfNotice(
          `PDF saved (${filename}) — in WhatsApp, click Attach (paperclip) → Document to send it.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share PDF invoice.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = parseFloat(paymentInput);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      await recordPayment(bill, num, {
        paymentReceivedBy,
        paymentMethod,
        paymentDate,
      });
      setPaymentInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaidFull = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await recordPayment(bill, bill.balanceDue, {
        paymentReceivedBy,
        paymentMethod,
        paymentDate,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark bill as paid.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePaymentDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await updateBillPaymentDetails(bill, {
        paymentReceivedBy,
        paymentMethod,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payment details.');
    } finally {
      setSubmitting(false);
    }
  };

  const editingPaymentEntry = useMemo(
    () => (editingPaymentId ? effectivePayments.find((p) => p.id === editingPaymentId) || null : null),
    [effectivePayments, editingPaymentId]
  );

  const maxEditablePaymentAmount = useMemo(() => {
    if (!editingPaymentId) return bill.totalAmount;
    const otherPaid = effectivePayments
      .filter((p) => p.id !== editingPaymentId)
      .reduce((sum, p) => sum + p.amount, 0);
    return roundCurrency(Math.max(0, bill.totalAmount - otherPaid));
  }, [bill.totalAmount, effectivePayments, editingPaymentId]);

  const handleStartEditPayment = (payment: (typeof effectivePayments)[number]) => {
    setError(null);
    setConfirmDeletePaymentId(null);
    setEditingPaymentId(payment.id);
    setEditPaymentDate(payment.date);
    setEditPaymentAmount(payment.amount.toFixed(2));
    setEditPaymentReceivedBy(payment.receivedBy || '');
    setEditPaymentMethod(normalizePaymentMethod(payment.paymentMethod));
  };

  const handleCancelEditPayment = () => {
    setEditingPaymentId(null);
    setError(null);
  };

  const handleSaveEditedPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPaymentId) return;
    setError(null);
    const amountNum = parseFloat(editPaymentAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      await updateBillPaymentEntry(bill, editingPaymentId, {
        amount: amountNum,
        date: editPaymentDate,
        receivedBy: editPaymentReceivedBy,
        paymentMethod: editPaymentMethod,
      });
      setEditingPaymentId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payment entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeletePayment = async (paymentId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await deleteBillPaymentEntry(bill, paymentId);
      setConfirmDeletePaymentId(null);
      if (editingPaymentId === paymentId) {
        setEditingPaymentId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove payment entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleIssueDraft = async () => {
    setSubmitting(true);
    try {
      await issueDraftBill(bill);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoid = async () => {
    setSubmitting(true);
    try {
      await voidBill(bill);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setSubmitting(true);
    try {
      await deleteBill(bill.id);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const statusColorClass =
    bill.status === 'paid'
      ? 'text-green-700'
      : bill.status === 'void'
        ? 'text-slate-500'
        : timing.isOverdue
          ? 'text-red-700'
          : bill.status === 'partially_paid'
            ? 'text-amber-700'
            : bill.status === 'draft'
              ? 'text-slate-600'
              : 'text-blue-700';

  const statusText =
    bill.status === 'paid'
      ? t('bills.paid')
      : bill.status === 'void'
        ? t('bills.void')
        : bill.status === 'draft'
          ? t('bills.draft')
          : timing.isOverdue
            ? t('bills.overdue')
            : bill.status === 'partially_paid'
              ? t('bills.partial')
              : t('bills.issued');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-detail-title"
    >
      <div className="w-full max-w-3xl h-full bg-white border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print shrink-0">
          <div className="min-w-0">
            <h2 id="bill-detail-title" className="font-display text-lg font-semibold text-slate-900 font-mono tabular-nums truncate">
              {t('bills.billNo')} {bill.billNumber.replace(/^#+/, '')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <span className={`font-medium ${statusColorClass}`}>{statusText}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDisplayDate(bill.issueDate, language)}</span>
              <span aria-hidden="true">·</span>
              <span>{t('common.due')} {formatDisplayDate(bill.dueDate, language)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(bill.status !== 'void' || currentUserRole === 'admin') && (
              <button
                type="button"
                onClick={() => onEditBill(bill)}
                className="px-3 py-1.5 text-xs font-medium text-slate-800 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('common.edit')}</span>
              </button>
            )}
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleDownloadPdf()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingPdf ? t('common.saving') : t('bills.downloadPdf')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('bills.printBill')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice details"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5">
          {/* Direct WhatsApp PDF & Thank-You Share Bar */}
          <div className="p-4 bg-green-50/70 border border-green-200 rounded-xl space-y-3 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-green-950">
                  <TText text="Send Bill PDF on WhatsApp" />
                </p>
                <p className="text-xs text-green-800 mt-0.5 leading-relaxed">
                  <TText
                    text={
                      canNativeShare
                        ? 'Attaches the PDF invoice with your thank-you message straight into WhatsApp.'
                        : customerPhones.length > 0
                          ? 'Downloads the PDF instantly and opens WhatsApp — then click the paperclip (Attach → Document) or drag the PDF into the chat.'
                          : 'No customer mobile number on this bill yet — click Edit Bill to add one.'
                    }
                  />
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canNativeShare ? (
                  <>
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={() => void handleSharePdf()}
                      data-testid="share-whatsapp-pdf-btn"
                      className="px-3.5 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        <TText text={exportingPdf ? 'Preparing PDF...' : 'Share PDF to WhatsApp'} />
                      </span>
                    </button>
                    <a
                      href={whatsAppHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleDesktopWhatsAppClick}
                      data-testid="send-whatsapp-bill-btn"
                      className="px-3 py-2 text-xs font-medium text-green-900 bg-white hover:bg-green-100 border border-green-300 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span><TText text="Open Chat" /></span>
                    </a>
                  </>
                ) : (
                  <a
                    href={whatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleDesktopWhatsAppClick}
                    data-testid="send-whatsapp-bill-btn"
                    className="px-3.5 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      <TText text="Download PDF & Open WhatsApp" />
                      {activePhone ? ` (${activePhone})` : ''}
                    </span>
                  </a>
                )}
              </div>
            </div>

            {/* Clean preview confirming ONLY PDF + short thank-you message */}
            <div
              data-testid="whatsapp-send-preview"
              className="px-3 py-2 bg-white/90 border border-green-200/80 rounded-lg flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 text-xs"
            >
              <div className="flex items-center gap-1.5 min-w-0 text-slate-700">
                <FileText className="w-3.5 h-3.5 text-green-700 shrink-0" aria-hidden="true" />
                <span className="text-slate-500 shrink-0">PDF:</span>
                <span className="font-mono text-slate-900 truncate">{pdfFilename}</span>
              </div>
              <div className="hidden sm:block w-px h-3.5 bg-green-200 shrink-0" aria-hidden="true" />
              <div className="flex items-start sm:items-center gap-1.5 min-w-0 text-slate-700">
                <span className="text-slate-500 shrink-0"><TText text="Message" />:</span>
                <span className="font-medium text-slate-900 break-words">
                  <TText text={whatsAppMessage} />
                </span>
              </div>
            </div>

            {customerPhones.length > 0 && (
              <div className="pt-2 border-t border-green-200/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs font-medium text-green-900">
                    <TText text={customerPhones.length > 1 ? 'Choose customer mobile:' : 'Customer mobile:'} />
                  </span>
                  {customerPhones.length > 1 ? (
                    customerPhones.map((phone) => (
                      <button
                        key={phone}
                        type="button"
                        onClick={() => setSelectedWhatsAppPhone(phone)}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors ${
                          activePhone === phone
                            ? 'bg-green-700 text-white border-green-700'
                            : 'bg-white text-green-900 border-green-300 hover:bg-green-100'
                        }`}
                      >
                        {phone}
                      </button>
                    ))
                  ) : (
                    <span className="text-xs font-mono tabular-nums font-medium text-green-950">
                      {activePhone}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyPhone()}
                  data-testid="copy-customer-phone-btn"
                  className="px-2.5 py-1 text-xs font-medium text-green-900 bg-white hover:bg-green-100 border border-green-300 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedPhone ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-green-700" aria-hidden="true" />
                      <span><TText text="Copied" /></span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span><TText text="Copy Number" /></span>
                    </>
                  )}
                </button>
              </div>
            )}

            {pdfNotice && (
              <p role="status" className="text-xs font-medium text-green-800">
                {pdfNotice}
              </p>
            )}
          </div>

          {/* Action bar for open / draft bills */}
          {bill.status !== 'void' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4 no-print">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500"><TText text="Remaining Balance" /></p>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
                    {formatCurrency(bill.balanceDue, bill.currency)}
                  </p>
                  {prevPendingAmount > 0 && (
                    <p
                      data-testid="bill-detail-prev-pending-note"
                      className="text-xs text-amber-800 font-medium mt-0.5 tabular-nums"
                    >
                      {t('bills.includesPrevPending')}: {formatCurrency(prevPendingAmount, bill.currency)}
                      {bill.previousPendingBillNumbers ? ` (${bill.previousPendingBillNumbers})` : ''}
                    </p>
                  )}
                  {carriedToBill && (
                    <p
                      data-testid="bill-detail-carried-note"
                      className="text-xs text-blue-700 font-medium mt-0.5"
                    >
                      {t('bills.carriedToBill')} #{carriedToBill.billNumber}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {bill.status === 'draft' && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleIssueDraft()}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span><TText text="Issue Bill Now" /></span>
                    </button>
                  )}

                  {(bill.status === 'issued' || bill.status === 'partially_paid') && (
                    <>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => onOpenReminder(bill)}
                        className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('reminders.sendReminder')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleMarkPaidFull()}
                        className="px-3.5 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span><TText text="Mark Paid" /></span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {effectivePayments.length > 0 ? (
                <div
                  data-testid="bill-payment-history-card"
                  className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                >
                  <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800">
                      {t('bills.paymentHistory')}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 tabular-nums">
                      {effectivePayments.length} {t('bills.paymentCountSuffix')} · {t('bills.totalPaid')}:{' '}
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(bill.amountPaid, bill.currency)}
                      </span>
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table
                      className="w-full text-left border-collapse text-xs"
                      data-testid="bill-payment-history-table"
                    >
                      <thead>
                        <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-500">
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">{t('bills.paymentDate')}</th>
                          <th className="py-2 px-3">{t('bills.moneyReceivedBy')}</th>
                          <th className="py-2 px-3">{t('bills.paymentMethod')}</th>
                          <th className="py-2 px-3 text-right">{t('bills.amountReceived')}</th>
                          <th className="py-2 px-3 text-right">{t('common.actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {effectivePayments.map((payment, idx) => {
                          const isEditingRow = editingPaymentId === payment.id;
                          const isConfirmingDelete = confirmDeletePaymentId === payment.id;
                          return (
                            <React.Fragment key={payment.id}>
                              <tr
                                data-testid={`bill-detail-payment-row-${idx}`}
                                className={isEditingRow ? 'bg-blue-50/60' : undefined}
                              >
                                <td className="py-2 px-3 font-mono tabular-nums text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatDisplayDate(payment.date, language)}
                                </td>
                                <td className="py-2 px-3 font-medium text-slate-900">
                                  {payment.receivedBy ? (
                                    isPresetPaymentReceiver(payment.receivedBy) ? (
                                      formatPaymentReceiverPresetLabel(payment.receivedBy, language)
                                    ) : (
                                      <TText text={payment.receivedBy} />
                                    )
                                  ) : (
                                    <span className="text-slate-400 font-normal">{t('bills.notRecorded')}</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  {payment.paymentMethod ? (
                                    <span className="font-semibold text-slate-700">
                                      {formatPaymentMethodLabel(payment.paymentMethod, language)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">{t('bills.notRecorded')}</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-green-700 whitespace-nowrap">
                                  {formatCurrency(payment.amount, bill.currency)}
                                </td>
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      data-testid={`edit-payment-row-btn-${idx}`}
                                      onClick={() =>
                                        isEditingRow
                                          ? handleCancelEditPayment()
                                          : handleStartEditPayment(payment)
                                      }
                                      aria-label={`${t('common.edit')} payment #${idx + 1}`}
                                      className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors disabled:opacity-50"
                                    >
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      data-testid={`delete-payment-row-btn-${idx}`}
                                      onClick={() => {
                                        setError(null);
                                        setConfirmDeletePaymentId(isConfirmingDelete ? null : payment.id);
                                      }}
                                      aria-label={`${t('common.delete')} payment #${idx + 1}`}
                                      className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {isConfirmingDelete && (
                                <tr className="bg-red-50/70">
                                  <td colSpan={6} className="px-3.5 py-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-medium text-red-900">
                                        <TText text="Remove this payment entry?" />{' '}
                                        <span className="font-mono tabular-nums font-semibold">
                                          ({formatCurrency(payment.amount, bill.currency)})
                                        </span>
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={submitting}
                                          onClick={() => setConfirmDeletePaymentId(null)}
                                          className="px-2.5 py-1 font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors"
                                        >
                                          {t('common.cancel')}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={submitting}
                                          data-testid={`confirm-delete-payment-row-btn-${idx}`}
                                          onClick={() => void handleConfirmDeletePayment(payment.id)}
                                          className="px-2.5 py-1 font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-md transition-colors"
                                        >
                                          {t('common.delete')}
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {editingPaymentEntry && (
                    <form
                      onSubmit={(e) => void handleSaveEditedPayment(e)}
                      data-testid="edit-payment-entry-form"
                      className="p-3.5 border-t border-slate-200 bg-slate-50/70 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">
                          {t('common.edit')} #{effectivePayments.findIndex((p) => p.id === editingPaymentEntry.id) + 1}
                        </p>
                        <button
                          type="button"
                          onClick={handleCancelEditPayment}
                          className="text-xs font-medium text-slate-500 hover:text-slate-800"
                        >
                          {t('common.cancel')}
                        </button>
                      </div>

                      <PaymentCollectionFields
                        idPrefix="bill-edit-payment"
                        resetKey={`${bill.id}-${editingPaymentEntry.id}`}
                        receivedBy={editPaymentReceivedBy}
                        paymentMethod={editPaymentMethod}
                        onReceivedByChange={setEditPaymentReceivedBy}
                        onPaymentMethodChange={setEditPaymentMethod}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-5">
                          <label htmlFor="edit-payment-date-input" className="block text-xs font-medium text-slate-700 mb-1">
                            {t('bills.paymentDate')}
                          </label>
                          <input
                            id="edit-payment-date-input"
                            data-testid="edit-payment-date-input"
                            type="date"
                            required
                            value={editPaymentDate}
                            onChange={(e) => setEditPaymentDate(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label htmlFor="edit-payment-amount-input" className="block text-xs font-medium text-slate-700 mb-1">
                            {t('bills.amountReceived')} ({bill.currency})
                          </label>
                          <input
                            id="edit-payment-amount-input"
                            data-testid="edit-payment-amount-input"
                            type="number"
                            step="0.01"
                            min="0.01"
                            max={maxEditablePaymentAmount}
                            required
                            value={editPaymentAmount}
                            onChange={(e) => setEditPaymentAmount(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-3 flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={submitting}
                            data-testid="save-edited-payment-btn"
                            className="w-full px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                          >
                            {submitting ? t('common.saving') : t('common.save')}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              ) : (bill.paymentReceivedBy || bill.paymentMethod) ? (
                <div
                  data-testid="bill-payment-info-summary"
                  className="px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">{t('bills.moneyReceivedBy')}:</span>
                    <span className="font-semibold text-slate-900">
                      {bill.paymentReceivedBy ? (
                        isPresetPaymentReceiver(bill.paymentReceivedBy) ? (
                          formatPaymentReceiverPresetLabel(bill.paymentReceivedBy, language)
                        ) : (
                          <TText text={bill.paymentReceivedBy} />
                        )
                      ) : (
                        t('bills.notRecorded')
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">{t('bills.paymentMethod')}:</span>
                    <span className="font-semibold text-slate-900">
                      {bill.paymentMethod ? (
                        formatPaymentMethodLabel(bill.paymentMethod, language)
                      ) : (
                        t('bills.notRecorded')
                      )}
                    </span>
                  </div>
                </div>
              ) : null}

              {(bill.status === 'issued' || bill.status === 'partially_paid') && (
                <form onSubmit={(e) => void handleRecordPayment(e)} className="pt-3 border-t border-slate-200 space-y-3">
                  <PaymentCollectionFields
                    idPrefix="bill-detail-payment"
                    resetKey={bill.id}
                    receivedBy={paymentReceivedBy}
                    paymentMethod={paymentMethod}
                    onReceivedByChange={setPaymentReceivedBy}
                    onPaymentMethodChange={setPaymentMethod}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      <label htmlFor="payment-date-input" className="block text-xs font-medium text-slate-700 mb-1">
                        {t('bills.paymentDate')}
                      </label>
                      <input
                        id="payment-date-input"
                        data-testid="payment-date-input"
                        type="date"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label htmlFor="partial-payment-input" className="block text-xs font-medium text-slate-700 mb-1">
                        <TText text="Record Partial or Full Payment" /> ({bill.currency})
                      </label>
                      <input
                        id="partial-payment-input"
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={bill.balanceDue}
                        value={paymentInput}
                        onChange={(e) => setPaymentInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        data-testid="record-payment-submit-btn"
                        className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {t('bills.recordPayment')}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {bill.status === 'paid' && effectivePayments.length === 0 && (
                <form
                  onSubmit={(e) => void handleSavePaymentDetails(e)}
                  className="pt-3 border-t border-slate-200 space-y-3"
                >
                  <PaymentCollectionFields
                    idPrefix="bill-paid-details"
                    resetKey={bill.id}
                    receivedBy={paymentReceivedBy}
                    paymentMethod={paymentMethod}
                    onReceivedByChange={setPaymentReceivedBy}
                    onPaymentMethodChange={setPaymentMethod}
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="save-payment-details-btn"
                      className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {submitting ? t('common.saving') : t('bills.savePaymentDetails')}
                    </button>
                  </div>
                </form>
              )}

              {error && (
                <div
                  role="alert"
                  className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words whitespace-pre-wrap"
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
                      // Plain error message
                    }
                    return error;
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Printable & PDF-Exportable Invoice Document */}
          <div ref={invoiceContainerRef}>
            <InvoiceSheet bill={bill} organization={organization} />
          </div>

          {/* Optional internal bill notes / payment instructions outside printed invoice */}
          {(bill.notes || organization?.paymentInstructions) && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs text-slate-600 no-print">
              {bill.notes && (
                <div>
                  <p className="font-semibold text-slate-800">{t('common.notes')}</p>
                  <p className="mt-0.5 leading-relaxed">
                    <TText text={bill.notes} />
                  </p>
                </div>
              )}
              {organization?.paymentInstructions && (
                <div>
                  <p className="font-semibold text-slate-800">{t('billForm.paymentTerms')}</p>
                  <p className="mt-0.5 leading-relaxed">
                    <TText text={organization.paymentInstructions} />
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Secondary admin actions */}
          {currentUserRole === 'admin' && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 no-print">
              {bill.status !== 'void' && bill.status !== 'paid' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleVoid()}
                  className="text-xs font-medium text-red-700 hover:text-red-800 transition-colors"
                >
                  <TText text="Void Invoice" />
                </button>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDelete()}
                className="ml-auto flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-700 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span><TText text="Delete Record" /></span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
