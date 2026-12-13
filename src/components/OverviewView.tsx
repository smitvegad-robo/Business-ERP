import { ArrowRight, BellRing } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { ActiveView, Bill } from '../types/erp';
import {
  buildReminderQueue,
  computeKpiSummary,
  formatBillTimingLabel,
  formatCurrency,
  formatDisplayDate,
  getBillTimingInfo,
} from '../utils/billingLogic';
import { TText } from './TText';

interface OverviewViewProps {
  onNavigate: (view: ActiveView) => void;
  onSelectBill: (bill: Bill) => void;
  onRemindBill: (bill: Bill) => void;
}

export function OverviewView({ onNavigate, onSelectBill, onRemindBill }: OverviewViewProps) {
  const { organization, bills, reminders, language, t } = useErp();
  const currency = organization?.currency || 'USD';

  const kpis = computeKpiSummary(bills);
  const queue = buildReminderQueue(bills, {
    reminderBeforeDays: organization?.reminderBeforeDays ?? 3,
    reminderAfterDays: organization?.reminderAfterDays ?? 7,
  });
  const actionNeeded = queue.filter((item) => item.needsActionNow);
  const recentBills = bills.slice(0, 6);

  return (
    <div className="space-y-8">
      {/* 4-column KPI strip */}
      <section aria-label="Billing summary metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">{t('overview.totalOutstanding')}</p>
          <p className="font-display tabular-nums tracking-tight text-2xl font-bold text-slate-900">
            {formatCurrency(kpis.totalOutstanding, currency)}
          </p>
          <p className="text-xs text-slate-500">
            {kpis.openCount} {t('overview.openBillsSuffix')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">{t('overview.overdueBalance')}</p>
          <p className={`font-display tabular-nums tracking-tight text-2xl font-bold ${kpis.overdueAmount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
            {formatCurrency(kpis.overdueAmount, currency)}
          </p>
          <p className="text-xs text-slate-500">
            {kpis.overdueCount} {t('overview.pastDueSuffix')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">{t('overview.collectedRevenue')}</p>
          <p className="font-display tabular-nums tracking-tight text-2xl font-bold text-green-700">
            {formatCurrency(kpis.collectedTotal, currency)}
          </p>
          <p className="text-xs text-slate-500">
            {t('overview.totalCollectedSub')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">{t('overview.actionRequired')}</p>
          <p className={`font-display tabular-nums tracking-tight text-2xl font-bold ${actionNeeded.length > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {actionNeeded.length}
          </p>
          <p className="text-xs text-slate-500">
            {reminders.length} {t('overview.remindersSentSuffix')}
          </p>
        </div>
      </section>

      {/* Main 2-column operational split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Priority Payment Reminders */}
        <section aria-label="Payment reminders needing action" className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {t('nav.reminders')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                <TText text="Overdue and upcoming invoices requiring outreach" />
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reminders')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>{t('overview.openQueue')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {actionNeeded.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs text-slate-500">{t('overview.noFollowUps')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {actionNeeded.slice(0, 5).map(({ bill, timing }) => (
                <li key={bill.id} className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectBill(bill)}
                        className="font-mono tabular-nums font-semibold text-slate-900 hover:text-blue-700 truncate"
                      >
                        {bill.billNumber}
                      </button>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className={timing.isOverdue ? 'font-medium text-red-700' : 'font-medium text-amber-700'}>
                        {formatBillTimingLabel(timing, language)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 truncate mt-0.5">
                      <TText text={bill.customerName} />
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t('common.balance')}{' '}
                      <span className="font-mono tabular-nums text-slate-900 font-medium">{formatCurrency(bill.balanceDue, bill.currency)}</span>
                      <span aria-hidden="true"> · </span>
                      {bill.reminderCount} {t('overview.remindersSentSuffix')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemindBill(bill)}
                    aria-label={`Send reminder for ${bill.billNumber}`}
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('overview.remind')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Bills Ledger */}
        <section aria-label="Recent bills" className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {t('overview.recentBills')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                <TText text="Live shared ledger across your organization" />
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>{t('overview.viewAllBills')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentBills.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                <TText text="No bills created yet" />
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                <TText text="Issue your first invoice directly in Priya Electricals to track receivables and automated payment reminders." />
              </p>
              <button
                type="button"
                onClick={() => onNavigate('create-bill')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <TText text="Create First Bill" />
              </button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 sm:hidden">
                {recentBills.map((bill) => {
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
                  const statusLabel =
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
                    <li key={bill.id}>
                      <button
                        type="button"
                        onClick={() => onSelectBill(bill)}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums text-xs font-semibold text-blue-700">
                              #{bill.billNumber}
                            </span>
                            <span className={`text-xs font-medium ${statusClass}`}>{statusLabel}</span>
                          </div>
                          <p className="text-sm font-medium text-slate-900 truncate mt-0.5">
                            <TText text={bill.customerName} />
                          </p>
                          <p className="font-mono tabular-nums text-xs text-slate-500 mt-0.5">
                            {t('common.due')} {formatDisplayDate(bill.dueDate, language)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono tabular-nums text-sm font-semibold ${
                              bill.status === 'paid' ? 'text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {formatCurrency(bill.balanceDue, bill.currency)}
                          </p>
                          <p className="text-xs text-blue-700 font-medium mt-0.5">{t('common.view')}</p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                      <th className="py-2.5 px-5">{t('bills.billNo')}</th>
                      <th className="py-2.5 px-3">{t('common.customer')}</th>
                      <th className="py-2.5 px-3">{t('billForm.dueDate')}</th>
                      <th className="py-2.5 px-3">{t('common.status')}</th>
                      <th className="py-2.5 px-5 text-right">{t('common.balance')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {recentBills.map((bill) => {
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
                      const statusLabel =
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
                        <tr key={bill.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-5">
                            <button
                              type="button"
                              onClick={() => onSelectBill(bill)}
                              className="font-mono tabular-nums text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
                            >
                              {bill.billNumber}
                            </button>
                          </td>
                          <td className="py-3 px-3 text-slate-800 max-w-[200px] truncate">
                            <TText text={bill.customerName} />
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {formatDisplayDate(bill.dueDate, language)}
                          </td>
                          <td className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${statusClass}`}>
                            {statusLabel}
                          </td>
                          <td
                            className={`py-3 px-5 text-right font-mono tabular-nums text-sm font-medium whitespace-nowrap ${
                              bill.status === 'paid' ? 'text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {formatCurrency(bill.balanceDue, bill.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
