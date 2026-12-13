import React, { useMemo, useState } from 'react';
import { BellRing, CalendarClock, CheckCircle2, Clock, Send } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Bill, ReminderTone } from '../types/erp';
import {
  addDaysToIsoDate,
  buildReminderQueue,
  formatBillTimingLabel,
  formatCurrency,
  formatDisplayDate,
  getTodayIsoDate,
} from '../utils/billingLogic';
import { TText } from './TText';

interface RemindersViewProps {
  onOpenComposer: (bill: Bill, tone?: ReminderTone) => void;
  onSelectBill: (bill: Bill) => void;
}

type ReminderTab = 'queue' | 'upcoming' | 'history';

export function RemindersView({ onOpenComposer, onSelectBill }: RemindersViewProps) {
  const {
    organization,
    bills,
    reminders,
    language,
    t,
    currentUserRole,
    updateOrganization,
    snoozeBillReminder,
    markReminderStatus,
  } = useErp();

  const [activeTab, setActiveTab] = useState<ReminderTab>('queue');
  const [beforeDays, setBeforeDays] = useState<number>(organization?.reminderBeforeDays ?? 3);
  const [afterDays, setAfterDays] = useState<number>(organization?.reminderAfterDays ?? 7);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const fullQueue = useMemo(
    () =>
      buildReminderQueue(bills, {
        reminderBeforeDays: organization?.reminderBeforeDays ?? 3,
        reminderAfterDays: organization?.reminderAfterDays ?? 7,
      }),
    [bills, organization?.reminderBeforeDays, organization?.reminderAfterDays]
  );

  const actionQueue = useMemo(() => fullQueue.filter((i) => i.needsActionNow), [fullQueue]);
  const upcomingQueue = useMemo(() => fullQueue.filter((i) => !i.needsActionNow), [fullQueue]);

  const handleSaveCadence = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await updateOrganization({
        reminderBeforeDays: beforeDays,
        reminderAfterDays: afterDays,
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSnooze = async (bill: Bill) => {
    const snoozeDate = addDaysToIsoDate(getTodayIsoDate(), 3);
    await snoozeBillReminder(bill, snoozeDate);
  };

  return (
    <div className="space-y-6">
      {/* Reminder Cadence Policy Bar */}
      <section aria-label="Automated payment reminder schedule" className="bg-white border border-slate-200 rounded-xl p-5">
        <form onSubmit={(e) => void handleSaveCadence(e)} className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900">
              <TText text="Reminder Schedule Policy" />
            </h2>
            <p className="text-xs text-slate-500">
              <TText text="Controls when open bills enter your priority reminder queue and recommended follow-up spacing." />
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="remind-before-days" className="block text-xs font-medium text-slate-700 mb-1">
                <TText text="Pre-Due Window (days)" />
              </label>
              <input
                id="remind-before-days"
                type="number"
                min={0}
                max={30}
                value={beforeDays}
                disabled={currentUserRole !== 'admin'}
                onChange={(e) => setBeforeDays(Math.max(0, Math.min(30, parseInt(e.target.value, 10) || 0)))}
                className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label htmlFor="remind-after-days" className="block text-xs font-medium text-slate-700 mb-1">
                <TText text="Overdue Cadence (every N days)" />
              </label>
              <input
                id="remind-after-days"
                type="number"
                min={1}
                max={90}
                value={afterDays}
                disabled={currentUserRole !== 'admin'}
                onChange={(e) => setAfterDays(Math.max(1, Math.min(90, parseInt(e.target.value, 10) || 1)))}
                className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            {currentUserRole === 'admin' && (
              <button
                type="submit"
                disabled={savingPolicy}
                className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                {savingPolicy ? t('common.saving') : <TText text="Save Schedule" />}
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Tabs */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'queue'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('reminders.dueNow')} ({actionQueue.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('upcoming')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'upcoming'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('reminders.upcoming')} ({upcomingQueue.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('reminders.sentHistory')} ({reminders.length})
          </button>
        </div>
      </div>

      {/* Queue Views */}
      {(activeTab === 'queue' || activeTab === 'upcoming') && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {(activeTab === 'queue' ? actionQueue : upcomingQueue).length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">
                {activeTab === 'queue' ? t('reminders.noDueNow') : t('reminders.noUpcoming')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">{t('bills.billNo')}</th>
                    <th className="py-3 px-3">{t('common.customer')}</th>
                    <th className="py-3 px-3">{t('billForm.dueDate')}</th>
                    <th className="py-3 px-3 text-right">{t('common.balance')}</th>
                    <th className="py-3 px-3">{t('common.status')}</th>
                    <th className="py-3 px-5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {(activeTab === 'queue' ? actionQueue : upcomingQueue).map(({ bill, timing, recommendedTone }) => (
                    <tr key={bill.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectBill(bill)}
                          className="font-mono tabular-nums text-xs font-semibold text-blue-700 hover:text-blue-900"
                        >
                          {bill.billNumber}
                        </button>
                        <p className={`text-xs font-medium mt-0.5 ${timing.isOverdue ? 'text-red-700' : 'text-amber-700'}`}>
                          {formatBillTimingLabel(timing, language)}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 max-w-[220px]">
                        <p className="font-medium text-slate-900 truncate">
                          <TText text={bill.customerName} />
                        </p>
                        <p className="text-xs text-slate-500 truncate font-mono">
                          {bill.customerEmail || bill.customerPhone || '—'}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        <p>{t('common.due')} {formatDisplayDate(bill.dueDate, language)}</p>
                        <p className="text-slate-400">
                          {bill.nextReminderDate
                            ? formatDisplayDate(bill.nextReminderDate, language)
                            : `${bill.reminderCount} ${t('overview.remindersSentSuffix')}`}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(bill.balanceDue, bill.currency)}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        <TText
                          text={
                            recommendedTone === 'final'
                              ? 'Final Notice'
                              : recommendedTone === 'firm'
                                ? 'Firm Overdue'
                                : 'Friendly'
                          }
                        />
                        <span className="text-slate-400"> · {bill.reminderCount} {t('overview.remindersSentSuffix')}</span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSnooze(bill)}
                            aria-label={`Snooze reminder for ${bill.billNumber} by 3 days`}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                          >
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>+3d</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenComposer(bill, recommendedTone)}
                            aria-label={`Compose reminder for ${bill.billNumber}`}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors inline-flex items-center gap-1.5"
                          >
                            <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('reminders.sendReminder')}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Reminder History Log */}
      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {reminders.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">{t('reminders.noHistory')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">{t('bills.billNo')}</th>
                    <th className="py-3 px-3">{t('common.customer')}</th>
                    <th className="py-3 px-3">{t('common.notes')}</th>
                    <th className="py-3 px-3">{t('common.date')}</th>
                    <th className="py-3 px-3">{t('common.status')}</th>
                    <th className="py-3 px-5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {reminders.map((rem) => {
                    const dateLabel = rem.sentAt
                      ? formatDisplayDate(rem.sentAt.slice(0, 10), language)
                      : formatDisplayDate(rem.scheduledFor, language);
                    const statusColor =
                      rem.status === 'acknowledged'
                        ? 'text-green-700'
                        : rem.status === 'sent'
                          ? 'text-blue-700'
                          : 'text-amber-700';
                    const statusLabel =
                      rem.status === 'acknowledged'
                        ? t('reminders.acknowledged')
                        : rem.status === 'sent'
                          ? t('reminders.sent')
                          : t('reminders.scheduled');

                    return (
                      <tr key={rem.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-5 font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {rem.billNumber}
                        </td>
                        <td className="py-3 px-3 max-w-[300px]">
                          <p className="font-medium text-slate-900 truncate">
                            <TText text={rem.customerName} />
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            <TText text={rem.subject} />
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap capitalize">
                          <TText text={rem.channel} /> · <TText text={rem.tone} />
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {dateLabel}
                        </td>
                        <td className={`py-3 px-3 text-xs font-semibold whitespace-nowrap ${statusColor}`}>
                          {statusLabel}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {rem.status === 'scheduled' && (
                            <button
                              type="button"
                              onClick={() => void markReminderStatus(rem, 'sent')}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('reminders.sent')}</span>
                            </button>
                          )}
                          {rem.status === 'sent' && (
                            <button
                              type="button"
                              onClick={() => void markReminderStatus(rem, 'acknowledged')}
                              className="px-2.5 py-1.5 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('reminders.acknowledged')}</span>
                            </button>
                          )}
                          {rem.status === 'acknowledged' && (
                            <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('complaints.closed')}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
