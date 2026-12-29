import { useMemo, useState } from 'react';
import { BellRing, Eye, Pencil, Search } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Bill } from '../types/erp';
import {
  formatCurrency,
  formatDisplayDate,
  formatPaymentMethodLabel,
  formatPaymentReceiverPresetLabel,
  getBillTimingInfo,
  getCarriedForwardBillMap,
  isPresetPaymentReceiver,
} from '../utils/billingLogic';
import { TText } from './TText';

interface BillsLedgerViewProps {
  onCreateBill: () => void;
  onSelectBill: (bill: Bill) => void;
  onEditBill: (bill: Bill) => void;
  onRemindBill: (bill: Bill) => void;
}

import type { TranslationKey } from '../utils/i18n';

type FilterKey = 'all' | 'overdue' | 'issued' | 'partially_paid' | 'paid' | 'draft';

const FILTER_TABS: Array<{ id: FilterKey; labelKey: TranslationKey }> = [
  { id: 'all', labelKey: 'common.all' },
  { id: 'overdue', labelKey: 'bills.overdue' },
  { id: 'issued', labelKey: 'bills.unpaid' },
  { id: 'partially_paid', labelKey: 'bills.partial' },
  { id: 'paid', labelKey: 'bills.paid' },
  { id: 'draft', labelKey: 'bills.draft' },
];

export function BillsLedgerView({ onCreateBill, onSelectBill, onEditBill, onRemindBill }: BillsLedgerViewProps) {
  const { bills, currentUserRole, language, t } = useErp();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const carriedMap = useMemo(() => getCarriedForwardBillMap(bills), [bills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((bill) => {
      const timing = getBillTimingInfo(bill);
      if (filter === 'overdue' && !timing.isOverdue) return false;
      if (filter === 'issued' && bill.status !== 'issued') return false;
      if (filter === 'partially_paid' && bill.status !== 'partially_paid') return false;
      if (filter === 'paid' && bill.status !== 'paid') return false;
      if (filter === 'draft' && bill.status !== 'draft') return false;

      if (!q) return true;
      const matchesAnyPayment = Array.isArray(bill.payments)
        ? bill.payments.some(
            (p) =>
              (p.receivedBy || '').toLowerCase().includes(q) ||
              (p.paymentMethod || '').toLowerCase().includes(q)
          )
        : false;
      return (
        bill.billNumber.toLowerCase().includes(q) ||
        bill.customerName.toLowerCase().includes(q) ||
        bill.customerPhone.toLowerCase().includes(q) ||
        bill.customerEmail.toLowerCase().includes(q) ||
        (bill.paymentReceivedBy || '').toLowerCase().includes(q) ||
        (bill.paymentMethod || '').toLowerCase().includes(q) ||
        matchesAnyPayment
      );
    });
  }, [bills, filter, search]);

  return (
    <div className="space-y-5">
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

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search bills by number or customer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('bills.searchPlaceholder')}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredBills.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {t('bills.noBillsTitle')}
            </p>
            <p className="text-xs text-slate-500">
              {t('bills.noBillsSub')}
            </p>
            {bills.length === 0 && (
              <button
                type="button"
                onClick={onCreateBill}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                {t('bills.createBill')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile & narrow-screen card layout — zero horizontal scrolling */}
            <ul className="divide-y divide-slate-200 lg:hidden" data-testid="mobile-bills-list">
              {filteredBills.map((bill) => {
                const timing = getBillTimingInfo(bill);
                const statusClass =
                  bill.status === 'paid'
                    ? 'text-green-700'
                    : bill.status === 'void'
                      ? 'text-slate-400'
                      : bill.status === 'draft'
                        ? 'text-slate-500'
                        : timing.isOverdue
                          ? 'text-red-700'
                          : bill.status === 'partially_paid'
                            ? 'text-amber-700'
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

                const canRemind = bill.status === 'issued' || bill.status === 'partially_paid';

                return (
                  <li key={bill.id} className="p-4 space-y-3 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onSelectBill(bill)}
                            className="font-mono tabular-nums text-xs font-semibold text-blue-700 hover:text-blue-900"
                          >
                            #{bill.billNumber}
                          </button>
                          <span className={`text-xs font-semibold ${statusClass}`}>{statusText}</span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                          <TText text={bill.customerName} />
                        </p>
                        {(bill.customerPhone || bill.customerEmail) && (
                          <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                            {bill.customerPhone || bill.customerEmail}
                          </p>
                        )}
                        {(bill.paymentMethod || bill.paymentReceivedBy) && (
                          <p className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-1.5">
                            {bill.paymentMethod && (
                              <span className="font-semibold text-slate-800">
                                {formatPaymentMethodLabel(bill.paymentMethod, language)}
                              </span>
                            )}
                            {bill.paymentMethod && bill.paymentReceivedBy && (
                              <span className="text-slate-300" aria-hidden="true">·</span>
                            )}
                            {bill.paymentReceivedBy && (
                              <span>
                                {isPresetPaymentReceiver(bill.paymentReceivedBy) ? (
                                  formatPaymentReceiverPresetLabel(bill.paymentReceivedBy, language)
                                ) : (
                                  <TText text={bill.paymentReceivedBy} />
                                )}
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                          {formatCurrency(bill.totalAmount, bill.currency)}
                        </p>
                        {(bill.previousPendingAmount ?? 0) > 0 && (
                          <p className="font-mono tabular-nums text-[11px] text-amber-700 mt-0.5">
                            {t('bills.includesPrevPending')} {formatCurrency(bill.previousPendingAmount || 0, bill.currency)}
                          </p>
                        )}
                        {carriedMap.has(bill.id) ? (
                          <p className="text-xs text-blue-700 font-medium mt-0.5">
                            {t('bills.carriedToBill')} #{carriedMap.get(bill.id)?.billNumber}
                          </p>
                        ) : bill.balanceDue > 0 && bill.balanceDue !== bill.totalAmount ? (
                          <p className="font-mono tabular-nums text-xs text-amber-700 mt-0.5">
                            {t('common.due')} {formatCurrency(bill.balanceDue, bill.currency)}
                          </p>
                        ) : bill.balanceDue > 0 ? (
                          <p className="text-xs text-slate-500 mt-0.5">{t('common.balance')}</p>
                        ) : (
                          <p className="text-xs text-green-700 mt-0.5">{t('bills.paid')}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <p className="font-mono tabular-nums text-xs text-slate-500">
                        {formatDisplayDate(bill.issueDate, language)}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        {t('common.due')} {formatDisplayDate(bill.dueDate, language)}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectBill(bill)}
                          aria-label={`Inspect invoice ${bill.billNumber}`}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('common.view')}</span>
                        </button>
                        {(bill.status !== 'void' || currentUserRole === 'admin') && (
                          <button
                            type="button"
                            onClick={() => onEditBill(bill)}
                            aria-label={`Edit invoice ${bill.billNumber}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('common.edit')}</span>
                          </button>
                        )}
                        {canRemind && (
                          <button
                            type="button"
                            onClick={() => onRemindBill(bill)}
                            aria-label={`Send payment reminder for ${bill.billNumber}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1"
                          >
                            <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('bills.remind')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop 8-column ledger table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">{t('bills.billNo')}</th>
                    <th className="py-3 px-3">{t('common.customer')}</th>
                    <th className="py-3 px-3">{t('bills.issuedDue')}</th>
                    <th className="py-3 px-3">{t('common.status')}</th>
                    <th className="py-3 px-3">{t('bills.paymentInfo')}</th>
                    <th className="py-3 px-3 text-right">{t('common.total')}</th>
                    <th className="py-3 px-3 text-right">{t('common.balance')}</th>
                    <th className="py-3 px-4 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredBills.map((bill) => {
                    const timing = getBillTimingInfo(bill);
                    const statusClass =
                      bill.status === 'paid'
                        ? 'text-green-700'
                        : bill.status === 'void'
                          ? 'text-slate-400'
                          : bill.status === 'draft'
                            ? 'text-slate-500'
                            : timing.isOverdue
                              ? 'text-red-700'
                              : bill.status === 'partially_paid'
                                ? 'text-amber-700'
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

                    const canRemind = bill.status === 'issued' || bill.status === 'partially_paid';

                    return (
                      <tr key={bill.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onSelectBill(bill)}
                            className="font-mono tabular-nums text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
                          >
                            {bill.billNumber}
                          </button>
                        </td>
                        <td className="py-3 px-3 max-w-[210px]">
                          <p className="font-medium text-slate-900 truncate">
                            <TText text={bill.customerName} />
                          </p>
                          {(bill.customerPhone || bill.customerEmail) && (
                            <p className="text-xs text-slate-500 truncate font-mono">
                              {bill.customerPhone || bill.customerEmail}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          <p>{formatDisplayDate(bill.issueDate, language)}</p>
                          <p className="text-slate-400">
                            {t('common.due')} {formatDisplayDate(bill.dueDate, language)}
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <p className={`text-xs font-semibold ${statusClass}`}>{statusText}</p>
                          {carriedMap.has(bill.id) && (
                            <p
                              data-testid={`bill-carried-badge-${bill.billNumber}`}
                              className="text-[11px] font-medium text-blue-700"
                            >
                              {t('bills.carriedToBill')} #{carriedMap.get(bill.id)?.billNumber}
                            </p>
                          )}
                          {bill.reminderCount > 0 && (
                            <p className="text-xs text-slate-400">
                              {bill.reminderCount} {t('overview.remindersSentSuffix')}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[160px]" data-testid={`bill-payment-cell-${bill.billNumber}`}>
                          {bill.paymentMethod || bill.paymentReceivedBy ? (
                            <div className="space-y-0.5">
                              {bill.paymentReceivedBy && (
                                <p className="text-xs font-medium text-slate-800 truncate">
                                  {isPresetPaymentReceiver(bill.paymentReceivedBy) ? (
                                    formatPaymentReceiverPresetLabel(bill.paymentReceivedBy, language)
                                  ) : (
                                    <TText text={bill.paymentReceivedBy} />
                                  )}
                                </p>
                              )}
                              {bill.paymentMethod && (
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                  {formatPaymentMethodLabel(bill.paymentMethod, language)}
                                  {Array.isArray(bill.payments) && bill.payments.length > 1
                                    ? ` · ${bill.payments.length} ${t('bills.paymentCountSuffix')}`
                                    : ''}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-sm text-slate-700 whitespace-nowrap">
                          <p>{formatCurrency(bill.totalAmount, bill.currency)}</p>
                          {(bill.previousPendingAmount ?? 0) > 0 && (
                            <p className="text-[11px] text-amber-700">
                              +{formatCurrency(bill.previousPendingAmount || 0, bill.currency)} {t('bills.previousPending')}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-sm font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(bill.balanceDue, bill.currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectBill(bill)}
                              aria-label={`Inspect invoice ${bill.billNumber}`}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('common.view')}</span>
                            </button>
                            {(bill.status !== 'void' || currentUserRole === 'admin') && (
                              <button
                                type="button"
                                onClick={() => onEditBill(bill)}
                                aria-label={`Edit invoice ${bill.billNumber}`}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('common.edit')}</span>
                              </button>
                            )}
                            {canRemind && (
                              <button
                                type="button"
                                onClick={() => onRemindBill(bill)}
                                aria-label={`Send payment reminder for ${bill.billNumber}`}
                                className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1"
                              >
                                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('bills.remind')}</span>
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
    </div>
  );
}
