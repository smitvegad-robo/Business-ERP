import { useLayoutEffect, useRef, useState } from 'react';
import type { Bill, Organization } from '../types/erp';
import {
  DEFAULT_INVOICE_MOTTO,
  DEFAULT_TERMS_AND_CONDITIONS,
  formatDisplayDate,
  formatInvoiceAmount,
  formatInvoiceDate,
  formatPaymentMethodLabel,
  getEffectiveBillPayments,
} from '../utils/billingLogic';
import { sanitizeMultilineText, sanitizeText } from '../utils/security';
import { useErp } from '../context/ErpContext';
import { getDivisionLabel } from '../utils/divisions';
import { TText } from './TText';

const CANONICAL_SHEET_WIDTH = 640;

export interface InvoiceSheetBillData {
  billNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  division: string;
  currency: Bill['currency'];
  issueDate: string;
  items: Bill['items'];
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  previousPendingAmount?: number;
  previousPendingBillNumbers?: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: Bill['status'];
  paymentReceivedBy?: string;
  paymentMethod?: Bill['paymentMethod'];
  payments?: Bill['payments'];
  createdAt?: string;
}

interface InvoiceSheetProps {
  bill: InvoiceSheetBillData;
  organization: Organization | null;
  compact?: boolean;
}

function renderMotto(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('||') && trimmed.endsWith('||') && trimmed.length > 4) {
    const inner = trimmed.slice(2, -2).trim();
    return (
      <p className="text-center text-[13px] font-bold tracking-wide text-black mb-2 font-['Noto_Sans_Gujarati','Nirmala_UI','Shruti','Gujarati_Sangam_MN','DM_Sans',sans-serif]">
        <span className="text-amber-700 font-bold mr-1">||</span>
        <span>{inner}</span>
        <span className="text-amber-700 font-bold ml-1">||</span>
      </p>
    );
  }
  return (
    <p className="text-center text-[13px] font-bold tracking-wide text-black mb-2 font-['Noto_Sans_Gujarati','Nirmala_UI','Shruti','Gujarati_Sangam_MN','DM_Sans',sans-serif]">
      {trimmed}
    </p>
  );
}

function formatFooterTimestamp(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const dd = String(safe.getDate()).padStart(2, '0');
  const mm = String(safe.getMonth() + 1).padStart(2, '0');
  const yyyy = safe.getFullYear();
  const hh = String(safe.getHours()).padStart(2, '0');
  const min = String(safe.getMinutes()).padStart(2, '0');
  return `${dd} ${mm} ${yyyy}   ${hh}:${min}`;
}

export function InvoiceSheet({ bill, organization, compact = false }: InvoiceSheetProps) {
  const { language, t } = useErp();
  const outerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const [scale, setScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);

  const effectivePayments = getEffectiveBillPayments(bill);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const sheet = sheetRef.current;
    if (!outer || !sheet) return;

    const updateMetrics = () => {
      const availableWidth = outer.clientWidth;
      if (availableWidth > 0) {
        const nextScale = Math.min(1, availableWidth / CANONICAL_SHEET_WIDTH);
        setScale((prev) => (Math.abs(prev - nextScale) > 0.002 ? nextScale : prev));
      }
      const nextHeight = sheet.offsetHeight;
      if (nextHeight > 0) {
        setSheetHeight((prev) => (prev !== nextHeight ? nextHeight : prev));
      }
    };

    updateMetrics();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateMetrics);
      return () => window.removeEventListener('resize', updateMetrics);
    }

    const observer = new ResizeObserver(updateMetrics);
    observer.observe(outer);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [bill.items.length, effectivePayments.length, bill.previousPendingAmount, bill.status, compact]);

  const motto = sanitizeText(organization?.headerMotto ?? DEFAULT_INVOICE_MOTTO, 120);
  const companyName = sanitizeText(organization?.name || 'PRIYA ELECTRICALS', 120) || 'PRIYA ELECTRICALS';
  const companyAddress = sanitizeText(organization?.address || '', 300);
  const companyMobile = sanitizeText(organization?.mobileNo || '', 80);
  const termsRaw = sanitizeMultilineText(
    organization?.termsAndConditions ?? DEFAULT_TERMS_AND_CONDITIONS,
    1500
  );
  const termsLines = termsRaw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const safeBillNumber = sanitizeText(bill.billNumber, 40);
  const cleanCustomerName = sanitizeText(
    bill.customerName.split('·')[0].trim() || bill.customerName,
    120
  );
  const safeCustomerPhone = sanitizeText(bill.customerPhone || '', 120);
  const safeCustomerAddress = sanitizeText(bill.customerAddress || '', 300);
  const safeDivision = sanitizeText(bill.division || organization?.defaultDivision || '', 80);
  const previousPendingAmount = Math.max(0, Number(bill.previousPendingAmount) || 0);
  const showPreviousPendingRow = previousPendingAmount > 0;
  const safePreviousPendingBillNumbers = sanitizeText(bill.previousPendingBillNumbers || '', 200);
  const paymentRowOffset = effectivePayments.length > 0 ? Math.min(effectivePayments.length + 2, 5) : 0;
  const prevPendingOffset = showPreviousPendingRow ? 1 : 0;
  const baseRows = compact ? 6 : 9;
  const minFillerRows = Math.max(0, baseRows - bill.items.length - paymentRowOffset - prevPendingOffset);
  const showTaxRow = bill.taxAmount > 0;
  const isScaled = scale < 0.999;

  return (
    <div
      ref={outerRef}
      data-testid="invoice-sheet-viewport"
      className="invoice-scale-outer w-full overflow-hidden"
      style={isScaled && sheetHeight ? { height: `${Math.ceil(sheetHeight * scale)}px` } : undefined}
    >
      <div
        className={`invoice-scale-inner ${isScaled ? 'origin-top-left' : 'mx-auto'}`}
        style={{
          width: `${CANONICAL_SHEET_WIDTH}px`,
          ...(isScaled ? { transform: `scale(${scale})` } : {}),
        }}
      >
        <article
          ref={sheetRef}
          aria-label={`Invoice ${bill.billNumber}`}
          className={`invoice-print-area bg-white text-black border border-slate-300 shadow-xs w-[640px] ${
            compact ? 'p-5 text-[12.5px]' : 'p-7 text-[13px]'
          }`}
        >
          {/* Top Devotional / Blessing Line */}
          {renderMotto(motto)}

          {/* Company Header */}
          <div className="space-y-0.5 pb-3">
            <h3
              className={`font-display font-extrabold uppercase tracking-tight text-black leading-none ${
                compact ? 'text-[26px]' : 'text-[30px]'
              }`}
            >
              <TText text={companyName} />
            </h3>
            {companyAddress && (
              <p className="text-black leading-snug pt-1">
                <TText text={companyAddress} />
              </p>
            )}
            {companyMobile && (
              <p className="text-black leading-snug">
                {t('common.phone')}:- {companyMobile}
              </p>
            )}
          </div>

          {/* DATE / INVOICE / INVOICE NO Banner */}
          <div className="border-t-[1.5px] border-b-[1.5px] border-black py-1.5 grid grid-cols-12 items-center gap-2">
            <div className="col-span-4 flex items-center gap-2 whitespace-nowrap">
              <span className="font-medium">{t('common.date')}:-</span>
              <span className="tabular-nums">
                {language === 'en' ? formatInvoiceDate(bill.issueDate) : formatDisplayDate(bill.issueDate, language)}
              </span>
            </div>
            <div className="col-span-4 text-center">
              <span className="font-serif font-bold tracking-wide uppercase text-[17px] text-black">
                {language === 'hi' ? 'इनवॉइस' : language === 'gu' ? 'ઇન્વોઇસ' : 'INVOICE'}
              </span>
            </div>
            <div className="col-span-4 flex items-center justify-end gap-2 whitespace-nowrap">
              <span className="font-medium">{t('bills.billNo')}:</span>
              <span className="tabular-nums font-medium">{safeBillNumber}</span>
            </div>
          </div>

          {/* BILL TO & Division Section */}
          <div className="border-b-[1.5px] border-black py-2 space-y-1">
            <p className="font-medium">{t('billForm.billTo')}</p>
            <div className="grid grid-cols-12 gap-2 items-baseline">
              <div className="col-span-7 flex gap-2 min-w-0">
                <span className="w-[72px] shrink-0"><TText text="Name" /> :</span>
                <span className="font-normal break-words min-w-0">
                  <TText text={cleanCustomerName} />
                </span>
              </div>
              <div className="col-span-5 flex gap-3 min-w-0 justify-between">
                <span className="shrink-0 whitespace-nowrap">{t('common.division')}</span>
                <span className="text-right break-words min-w-0">
                  {safeDivision ? getDivisionLabel(safeDivision, language) : ''}
                </span>
              </div>
            </div>
            <div className="flex gap-2">
              <span className="w-[72px] shrink-0">{t('common.phone')}:</span>
              <span className="tabular-nums">{safeCustomerPhone}</span>
            </div>
            <div className="flex gap-2">
              <span className="w-[72px] shrink-0">{t('common.address')}:</span>
              <span className="break-words min-w-0">
                <TText text={safeCustomerAddress} />
              </span>
            </div>
          </div>

      {/* Main Tall Boxed Line-Items Table */}
      <div className="mt-4">
        <table className="w-full border-[1.5px] border-black border-collapse">
          <thead>
            <tr className="border-b-[1.5px] border-black text-center font-medium">
              <th className="w-[11%] py-1 px-1.5 border-r-[1.5px] border-black font-medium">
                <TText text="Sr. No" />
              </th>
              <th className="w-[45%] py-1 px-2 border-r-[1.5px] border-black font-medium">
                {t('billForm.description')}
              </th>
              <th className="w-[10%] py-1 px-1.5 border-r-[1.5px] border-black font-medium">
                {t('billForm.qty')}
              </th>
              <th className="w-[17%] py-1 px-2 border-r-[1.5px] border-black font-medium">
                {t('billForm.rate')}
              </th>
              <th className="w-[17%] py-1 px-2 font-medium">{t('billForm.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, idx) => (
              <tr key={item.id} className="align-top">
                <td className="py-1.5 px-1.5 text-center tabular-nums border-r-[1.5px] border-black">
                  {idx + 1}
                </td>
                <td className="py-1.5 px-2 text-left border-r-[1.5px] border-black break-words">
                  <TText text={sanitizeText(item.description, 200) || `Item #${idx + 1}`} />
                </td>
                <td className="py-1.5 px-1.5 text-center tabular-nums border-r-[1.5px] border-black">
                  {item.quantity}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap border-r-[1.5px] border-black">
                  {formatInvoiceAmount(item.unitPrice, bill.currency)}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">
                  {formatInvoiceAmount(item.lineTotal, bill.currency)}
                </td>
              </tr>
            ))}

            {/* Spacious vertical blank rows to preserve exact printed bill proportions */}
            {Array.from({ length: minFillerRows }).map((_, idx) => (
              <tr key={`filler-${idx}`} aria-hidden="true">
                <td className={`${compact ? 'h-5' : 'h-6'} border-r-[1.5px] border-black`} />
                <td className="border-r-[1.5px] border-black" />
                <td className="border-r-[1.5px] border-black" />
                <td className="border-r-[1.5px] border-black" />
                <td />
              </tr>
            ))}

            {/* Totals Block aligned cleanly inside Rate & Amount columns */}
            <tr>
              <td className="py-1 border-r-[1.5px] border-black" />
              <td className="py-1 border-r-[1.5px] border-black" />
              <td className="py-1 border-r-[1.5px] border-black" />
              <td className="py-1 px-2 text-center font-medium border-r-[1.5px] border-black whitespace-nowrap">
                {t('common.total')}
              </td>
              <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">
                {formatInvoiceAmount(bill.subtotal, bill.currency)}
              </td>
            </tr>

            <tr>
              <td className="py-1 border-r-[1.5px] border-black" />
              <td className="py-1 border-r-[1.5px] border-black" />
              <td className="py-1 border-r-[1.5px] border-black" />
              <td className="py-1 px-2 text-center font-medium border-r-[1.5px] border-black whitespace-nowrap">
                {t('billForm.discount')}
              </td>
              <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">
                {bill.discountAmount > 0 ? formatInvoiceAmount(bill.discountAmount, bill.currency) : ''}
              </td>
            </tr>

            {showTaxRow && (
              <tr>
                <td className="py-1 border-r-[1.5px] border-black" />
                <td className="py-1 border-r-[1.5px] border-black" />
                <td className="py-1 border-r-[1.5px] border-black" />
                <td className="py-1 px-2 text-center font-medium border-r-[1.5px] border-black whitespace-nowrap">
                  {t('billForm.tax')} ({bill.taxRate}%)
                </td>
                <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">
                  {formatInvoiceAmount(bill.taxAmount, bill.currency)}
                </td>
              </tr>
            )}

            {showPreviousPendingRow && (
              <tr data-testid="invoice-previous-pending-row">
                <td className="py-1 border-r-[1.5px] border-black" />
                <td className="py-1 border-r-[1.5px] border-black" />
                <td className="py-1 border-r-[1.5px] border-black" />
                <td className="py-1 px-2 text-center font-medium border-r-[1.5px] border-black">
                  <span className="whitespace-nowrap">{t('bills.previousPending')}</span>
                  {safePreviousPendingBillNumbers && (
                    <span className="block text-[10.5px] font-normal text-black/80 leading-tight">
                      ({safePreviousPendingBillNumbers})
                    </span>
                  )}
                </td>
                <td
                  className="py-1 px-2 text-right tabular-nums whitespace-nowrap align-middle"
                  data-testid="invoice-previous-pending"
                >
                  {formatInvoiceAmount(previousPendingAmount, bill.currency)}
                </td>
              </tr>
            )}

            <tr>
              <td className="py-1.5 border-r-[1.5px] border-black" />
              <td className="py-1.5 border-r-[1.5px] border-black" />
              <td className="py-1.5 border-r-[1.5px] border-black" />
              <td className="py-1.5 px-2 text-center font-semibold border-r-[1.5px] border-black whitespace-nowrap">
                {t('billForm.grandTotal')}
              </td>
              <td
                className="py-1.5 px-2 text-right tabular-nums font-semibold whitespace-nowrap"
                data-testid="invoice-total-due"
              >
                {formatInvoiceAmount(bill.totalAmount, bill.currency)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Itemized Payment Record on the Bill Itself */}
      {effectivePayments.length > 0 && (
        <div
          className="mt-3 border-[1.5px] border-black"
          data-testid="invoice-payment-history"
        >
          <div className="px-2 py-1 border-b-[1.5px] border-black font-semibold text-[12px] flex items-center justify-between">
            <span>{t('bills.paymentsReceived')}</span>
            <span className="tabular-nums font-medium text-[11px]">
              {effectivePayments.length} {t('bills.paymentCountSuffix')}
            </span>
          </div>
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-black/60 text-left font-medium text-[11px]">
                <th className="w-[10%] py-1 px-2 text-center border-r border-black/50">#</th>
                <th className="w-[34%] py-1 px-2 border-r border-black/50">{t('bills.paymentDate')}</th>
                <th className="w-[26%] py-1 px-2 border-r border-black/50">{t('bills.paymentMethod')}</th>
                <th className="w-[30%] py-1 px-2 text-right">{t('bills.amountReceived')}</th>
              </tr>
            </thead>
            <tbody>
              {effectivePayments.map((payment, idx) => (
                <tr
                  key={payment.id}
                  data-testid={`invoice-payment-row-${idx}`}
                  className="border-b border-black/25 last:border-b-0"
                >
                  <td className="py-1 px-2 text-center tabular-nums border-r border-black/50">
                    {idx + 1}
                  </td>
                  <td className="py-1 px-2 tabular-nums border-r border-black/50 whitespace-nowrap">
                    {language === 'en'
                      ? formatInvoiceDate(payment.date)
                      : formatDisplayDate(payment.date, language)}
                  </td>
                  <td className="py-1 px-2 border-r border-black/50 whitespace-nowrap">
                    {payment.paymentMethod ? formatPaymentMethodLabel(payment.paymentMethod, language) : '—'}
                  </td>
                  <td className="py-1 px-2 text-right tabular-nums font-medium whitespace-nowrap">
                    {formatInvoiceAmount(payment.amount, bill.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t-[1.5px] border-black px-2 py-1.5 flex items-center justify-between text-[12px] tabular-nums">
            <span>
              <span className="font-medium">{t('bills.totalPaid')}:</span>{' '}
              <span className="font-semibold" data-testid="invoice-total-paid">
                {formatInvoiceAmount(bill.amountPaid, bill.currency)}
              </span>
            </span>
            <span>
              <span className="font-medium">{t('bills.balanceDue')}:</span>{' '}
              <span className="font-bold" data-testid="invoice-balance-due">
                {formatInvoiceAmount(bill.balanceDue, bill.currency)}
              </span>
            </span>
          </div>
        </div>
      )}

      {/* Bottom Split: Terms & Conditions Box + Authorised Signature & PAID Stamp Box */}
      <div className="mt-4 grid grid-cols-12 gap-5 items-end">
        <div className="col-span-7 border-[1.5px] border-black">
          <div className="px-2 py-1 border-b-[1.5px] border-black font-medium text-[12px]">
            <TText text="Terms & Conditions" />
          </div>
          <div className="px-2 py-1.5 space-y-1 text-[11px] leading-snug">
            {termsLines.map((line, index) => (
              <p key={index}>
                <TText text={line} />
              </p>
            ))}
          </div>
        </div>

        <div className="col-span-5 flex flex-col justify-end">
          <div className="border-t-[1.5px] border-black pt-1 text-center text-[12.5px] font-medium">
            <TText text="Authorised Signature" />
          </div>
          <div
            className="mt-3 border-[1.5px] border-black h-[74px] flex items-center justify-center"
            data-testid="invoice-status-stamp"
          >
            {bill.status === 'paid' && (
              <span className="font-display font-extrabold text-[26px] tracking-wider text-red-600 uppercase leading-none">
                {t('bills.paid')}
              </span>
            )}
            {bill.status === 'partially_paid' && (
              <span className="font-display font-extrabold text-[20px] tracking-wider text-amber-600 uppercase leading-none">
                {t('bills.partial')}
              </span>
            )}
            {bill.status === 'void' && (
              <span className="font-display font-extrabold text-[24px] tracking-wider text-slate-500 uppercase leading-none">
                {t('bills.void')}
              </span>
            )}
            {bill.status === 'draft' && (
              <span className="font-display font-bold text-[22px] tracking-wider text-slate-400 uppercase leading-none">
                {t('bills.draft')}
              </span>
            )}
            {bill.status === 'issued' && (
              <span className="font-display font-bold text-[22px] tracking-wider text-slate-400 uppercase leading-none">
                {t('bills.unpaid')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Print Timestamp & Page Number Footer */}
      <div className="mt-4 pt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-black">
        <span>{formatFooterTimestamp(bill.createdAt)}</span>
        <span>1 of 1</span>
      </div>
        </article>
      </div>
    </div>
  );
}
