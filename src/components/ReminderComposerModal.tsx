import React, { useEffect, useState } from 'react';
import { CalendarClock, Check, Copy, ExternalLink, Mail, MessageSquare, Phone, Send, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Bill, ReminderChannel, ReminderTone } from '../types/erp';
import {
  addDaysToIsoDate,
  buildMailtoHref,
  buildWhatsAppHref,
  formatCurrency,
  formatDisplayDate,
  getBillTimingInfo,
  getTodayIsoDate,
  renderReminderTemplate,
} from '../utils/billingLogic';
import { TText } from './TText';

interface ReminderComposerModalProps {
  bill: Bill;
  initialTone?: ReminderTone;
  onClose: () => void;
}

const TONES: Array<{ id: ReminderTone; label: string }> = [
  { id: 'friendly', label: 'Friendly' },
  { id: 'firm', label: 'Firm Overdue' },
  { id: 'final', label: 'Final Notice' },
];

const CHANNELS: Array<{ id: ReminderChannel; label: string; icon: typeof Mail }> = [
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
  { id: 'sms', label: 'SMS', icon: MessageSquare },
  { id: 'phone', label: 'Phone Call', icon: Phone },
];

export function ReminderComposerModal({ bill, initialTone, onClose }: ReminderComposerModalProps) {
  const { organization, language, t, sendAndLogReminder } = useErp();
  const timing = getBillTimingInfo(bill);

  const defaultTone: ReminderTone =
    initialTone || (timing.isOverdue ? (timing.daysOverdue >= 15 ? 'final' : 'firm') : 'friendly');

  const [tone, setTone] = useState<ReminderTone>(defaultTone);
  const [channel, setChannel] = useState<ReminderChannel>('email');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [nextReminderDate, setNextReminderDate] = useState(
    addDaysToIsoDate(getTodayIsoDate(), organization?.reminderAfterDays || 7)
  );
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const rendered = renderReminderTemplate(
      tone,
      bill,
      {
        name: organization?.name || 'Our Business',
        paymentInstructions: organization?.paymentInstructions || '',
      }
    );
    setSubject(rendered.subject);
    setMessage(rendered.message);
  }, [tone, bill, organization?.name, organization?.paymentInstructions]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${message}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard unavailable in this browser context.');
    }
  };

  const handleSave = async (status: 'sent' | 'scheduled') => {
    setError(null);
    if (!subject.trim() || !message.trim()) {
      setError('Reminder subject and message cannot be empty.');
      return;
    }
    setSubmitting(true);
    try {
      await sendAndLogReminder({
        bill,
        channel,
        tone,
        subject,
        message,
        nextReminderDate,
        status,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  const mailtoUrl = buildMailtoHref(bill.customerEmail || '', subject, message);
  const whatsappUrl = buildWhatsAppHref(bill.customerPhone || '', `${subject}\n\n${message}`);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="reminder-modal-title" className="font-display text-lg font-semibold text-slate-900 truncate">
              <TText text="Payment Reminder" /> · {bill.billNumber}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              <TText text={bill.customerName} /> · {t('common.balance')} {formatCurrency(bill.balanceDue, bill.currency)} · {t('common.due')}{' '}
              {formatDisplayDate(bill.dueDate, language)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reminder composer"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                <TText text="Reminder Tone" />
              </p>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {TONES.map((toneOpt) => (
                  <button
                    key={toneOpt.id}
                    type="button"
                    onClick={() => setTone(toneOpt.id)}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      tone === toneOpt.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <TText text={toneOpt.label} />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                <TText text="Delivery Channel" />
              </p>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {CHANNELS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setChannel(c.id)}
                    className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      channel === c.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <TText text={c.label} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="reminder-subject" className="block text-xs font-medium text-slate-700 mb-1">
                <TText text="Subject Line" />
              </label>
              <input
                id="reminder-subject"
                type="text"
                maxLength={160}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="reminder-message" className="block text-xs font-medium text-slate-700">
                  <TText text="Message Body" />
                </label>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span><TText text={copied ? 'Copied' : 'Copy Text'} /></span>
                </button>
              </div>
              <textarea
                id="reminder-message"
                rows={7}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label htmlFor="next-reminder-date" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Schedule Next Follow-Up Date" />
                </label>
                <input
                  id="next-reminder-date"
                  type="date"
                  value={nextReminderDate}
                  onChange={(e) => setNextReminderDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-col justify-end">
                <p className="text-xs font-medium text-slate-700 mb-1">
                  <TText text="Launch External Client" />
                </p>
                <div className="flex items-center gap-2">
                  {bill.customerEmail ? (
                    <a
                      href={mailtoUrl}
                      className="flex-1 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      <span><TText text="Open Email" /></span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">
                      <TText text="No client email saved" />
                    </span>
                  )}
                  {bill.customerPhone && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span><TText text="WhatsApp" /></span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSave('scheduled')}
            className="px-4 py-2 text-sm font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <CalendarClock className="w-4 h-4" aria-hidden="true" />
            <span><TText text="Schedule Follow-Up" /></span>
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSave('sent')}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span><TText text="Log & Mark Sent" /></span>
          </button>
        </div>
      </div>
    </div>
  );
}
