import {
  BellRing,
  FilePlus2,
  FileText,
  Gem,
  Layers,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { ActiveView } from '../types/erp';
import { canAccessView, getDefaultAllowedView } from '../utils/permissions';

import type { TranslationKey } from '../utils/i18n';
import { TText } from './TText';

interface SidebarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  overdueReminderCount: number;
  openComplaintCount: number;
  lowStockCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const PRIMARY_ITEMS: Array<{ id: ActiveView; labelKey: TranslationKey; icon: typeof LayoutDashboard }> = [
  { id: 'overview', labelKey: 'nav.overview', icon: LayoutDashboard },
  { id: 'bills', labelKey: 'nav.bills', icon: FileText },
  { id: 'create-bill', labelKey: 'nav.createBill', icon: FilePlus2 },
  { id: 'inventory', labelKey: 'nav.inventory', icon: Package },
  { id: 'complaints', labelKey: 'nav.complaints', icon: Wrench },
  { id: 'reminders', labelKey: 'nav.reminders', icon: BellRing },
  { id: 'customers', labelKey: 'nav.customers', icon: Users },
  { id: 'team', labelKey: 'nav.teamSettings', icon: Settings },
];

export function Sidebar({
  activeView,
  onNavigate,
  overdueReminderCount,
  openComplaintCount,
  lowStockCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const {
    organization,
    user,
    t,
    currentUserRole,
    currentUserPermissions,
    signOut,
  } = useErp();

  const visibleItems = PRIMARY_ITEMS.filter((item) =>
    canAccessView(item.id, currentUserRole, currentUserPermissions)
  );
  const defaultView = getDefaultAllowedView(currentUserRole, currentUserPermissions);

  const handleNav = (view: ActiveView) => {
    onNavigate(view);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => handleNav(defaultView)}
          className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate text-left"
        >
          <TText text="Priya Electricals" />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="px-5 py-3.5 border-b border-slate-100">
        <p className="text-sm font-semibold text-slate-900 truncate">
          <TText text={organization?.name || 'Business Workspace'} />
        </p>
        <p className="text-xs text-slate-500 mt-0.5 truncate">
          {t('nav.liveWorkspace')}
        </p>
      </div>

      <nav aria-label="Primary ERP navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <p className="px-2.5 pb-1 text-xs font-medium text-slate-400">
            {currentUserRole === 'admin' ? t('nav.billingModule') : t('nav.yourWorkspace')}
          </p>
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            const displayLabel =
              item.id === 'team' && currentUserRole !== 'admin' ? t('nav.settings') : t(item.labelKey);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{displayLabel}</span>
                </span>
                {item.id === 'reminders' && overdueReminderCount > 0 && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-red-700 shrink-0">
                    {overdueReminderCount}
                  </span>
                )}
                {item.id === 'complaints' && openComplaintCount > 0 && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-700 shrink-0">
                    {openComplaintCount}
                  </span>
                )}
                {item.id === 'inventory' && lowStockCount > 0 && (
                  <span
                    title={`${lowStockCount} item(s) low or out of stock`}
                    className="font-mono tabular-nums text-xs font-semibold text-amber-700 shrink-0"
                  >
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {canAccessView('stone', currentUserRole, currentUserPermissions) && (
          <div className="pt-4 border-t border-slate-100 space-y-1">
            <p className="px-2.5 pb-1 text-xs font-medium text-slate-400">
              {t('nav.otherBusiness')}
            </p>
            <button
              type="button"
              onClick={() => handleNav('stone')}
              aria-current={activeView === 'stone' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'stone'
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Gem
                  className={`w-4 h-4 shrink-0 ${activeView === 'stone' ? 'text-blue-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{t('nav.stone')}</span>
              </span>
            </button>
          </div>
        )}

        {currentUserRole === 'admin' && (
          <div className="pt-4 border-t border-slate-100 space-y-1">
            <p className="px-2.5 pb-1 text-xs font-medium text-slate-400">{t('nav.erpSuiteModules')}</p>
            <button
              type="button"
              onClick={() => handleNav('roadmap')}
              aria-current={activeView === 'roadmap' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'roadmap'
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Layers
                  className={`w-4 h-4 shrink-0 ${activeView === 'roadmap' ? 'text-blue-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{t('nav.moduleRoadmap')}</span>
              </span>
            </button>
            <div className="px-2.5 pt-1 space-y-1 text-xs text-slate-400">
              <p><TText text="Finance Ledger · Planned" /></p>
              <p><TText text="Human Resources · Planned" /></p>
              <p><TText text="Customer CRM · Planned" /></p>
            </div>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-2.5 shrink-0">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">
            <TText text={user?.displayName || 'User'} />
          </p>
          <p className="text-xs text-slate-500 truncate">
            {user?.email || ''} · {currentUserRole === 'admin' ? t('nav.adminRole') : t('nav.staffRole')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t('nav.signOut')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 no-print">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
}
