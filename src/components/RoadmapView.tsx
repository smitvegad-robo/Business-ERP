import { CheckCircle2, Clock } from 'lucide-react';
import type { ActiveView } from '../types/erp';
import { TText } from './TText';

interface RoadmapViewProps {
  onNavigate: (view: ActiveView) => void;
}

const MODULES = [
  {
    phase: 'Phase 1',
    name: 'Billing & Payment Reminders',
    status: 'Active Now',
    active: true,
    collections: 'organizations · members · customers · bills · reminders',
    summary:
      'Direct invoice creation with line items, taxes, discounts, partial/full payment settlement, automated overdue queues, reminder templates, and real-time team sync.',
  },
  {
    phase: 'Phase 2',
    name: 'Inventory & Stock Control',
    status: 'Active Now',
    active: true,
    collections: 'organizations/{orgId}/inventory · auto-synced with bills & complaints',
    summary:
      'Live item catalog with pricing, stock levels, reorder alerts, and automatic stock deduction from sales bills and complaint part replacements.',
  },
  {
    phase: 'Phase 3',
    name: 'Finance & General Ledger',
    status: 'Planned',
    active: false,
    collections: 'organizations/{orgId}/accounts · journalEntries · expenses',
    summary:
      'Double-entry ledger automatically fed by paid invoices and vendor expenses, plus real-time P&L and cashflow reports.',
  },
  {
    phase: 'Phase 4',
    name: 'Human Resources & Payroll',
    status: 'Planned',
    active: false,
    collections: 'organizations/{orgId}/employees · attendance · payrollRuns',
    summary:
      'Staff directory linked to workspace roles, leave approvals, shift tracking, and monthly payroll disbursements.',
  },
  {
    phase: 'Phase 5',
    name: 'Customer Relationships (CRM)',
    status: 'Planned',
    active: false,
    collections: 'organizations/{orgId}/leads · deals · activities',
    summary:
      'Sales pipeline, quote-to-bill conversion, and unified customer history expanding directly on the existing Customers directory.',
  },
];

export function RoadmapView({ onNavigate }: RoadmapViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            <TText text="Modular ERP Architecture" />
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            <TText text="Every upcoming module plugs into your existing shared Organization database, user roles, and Customer directory so you can expand step by step without migrating data." />
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('create-bill')}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <TText text="Back to Billing" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {MODULES.map((mod) => (
          <div key={mod.phase} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500">
                <TText text={mod.phase} />
              </span>
              <span
                className={`text-xs font-semibold inline-flex items-center gap-1 ${
                  mod.active ? 'text-green-700' : 'text-slate-500'
                }`}
              >
                {mod.active ? (
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span><TText text={mod.status} /></span>
              </span>
            </div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              <TText text={mod.name} />
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              <TText text={mod.summary} />
            </p>
            <p className="text-xs font-mono text-slate-400 pt-2 border-t border-slate-100">
              {mod.collections}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
