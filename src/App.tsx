import { useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus2, Menu, X } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BillCreatorView } from './components/BillCreatorView';
import { BillDetailModal } from './components/BillDetailModal';
import { BillsLedgerView } from './components/BillsLedgerView';
import { ComplaintsView } from './components/ComplaintsView';
import { CustomersView } from './components/CustomersView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryView } from './components/InventoryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverviewView } from './components/OverviewView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReminderComposerModal } from './components/ReminderComposerModal';
import { RemindersView } from './components/RemindersView';
import { RoadmapView } from './components/RoadmapView';
import { Sidebar } from './components/Sidebar';
import { TeamSettingsView } from './components/TeamSettingsView';
import { TText } from './components/TText';
import { ErpProvider, useErp } from './context/ErpContext';
import type { ActiveView, Bill, ReminderTone } from './types/erp';
import { buildReminderQueue } from './utils/billingLogic';
import { computeInventorySummary } from './utils/inventoryLogic';
import { canAccessView, getDefaultAllowedView } from './utils/permissions';

const VIEW_META: Record<ActiveView, { title: string; breadcrumb: string }> = {
  overview: { title: 'Billing Overview', breadcrumb: 'Priya Electricals / Overview' },
  bills: { title: 'Bills & Invoices', breadcrumb: 'Priya Electricals / Ledger' },
  'create-bill': { title: 'Create Direct Bill', breadcrumb: 'Priya Electricals / New Invoice' },
  inventory: { title: 'Inventory', breadcrumb: 'Priya Electricals / Stock & Parts' },
  complaints: { title: 'Complaints', breadcrumb: 'Priya Electricals / Service Complaints' },
  reminders: { title: 'Payment Reminders', breadcrumb: 'Priya Electricals / Payment Reminders' },
  customers: { title: 'Customers', breadcrumb: 'Priya Electricals / Client Directory' },
  team: { title: 'Team & Settings', breadcrumb: 'Priya Electricals / Workspace Settings' },
  roadmap: { title: 'ERP Module Roadmap', breadcrumb: 'Priya Electricals / Suite Plan' },
};

function ErpWorkspace() {
  const {
    mode,
    user,
    organization,
    bills,
    complaints,
    inventory,
    t,
    currentUserRole,
    currentUserPermissions,
    toastMessage,
    clearToast,
  } = useErp();

  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const lastUserUidRef = useRef<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [autoDownloadBillId, setAutoDownloadBillId] = useState<string | null>(null);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [reminderTarget, setReminderTarget] = useState<{ billId: string; tone?: ReminderTone } | null>(null);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | null>(null);

  const defaultAllowedView = useMemo(
    () => getDefaultAllowedView(currentUserRole, currentUserPermissions),
    [currentUserRole, currentUserPermissions]
  );

  const effectiveView: ActiveView = useMemo(
    () =>
      canAccessView(activeView, currentUserRole, currentUserPermissions)
        ? activeView
        : defaultAllowedView,
    [activeView, currentUserRole, currentUserPermissions, defaultAllowedView]
  );

  // Land on the user's primary allowed module whenever the signed-in / previewed user changes,
  // and redirect away if current permissions revoke the active tab.
  useEffect(() => {
    if (mode !== 'firebase') {
      lastUserUidRef.current = null;
      return;
    }

    const activeUid = user?.uid ?? null;
    if (activeUid && lastUserUidRef.current !== activeUid) {
      lastUserUidRef.current = activeUid;
      setActiveView(defaultAllowedView);
      setSelectedBillId(null);
      setEditingBillId(null);
      setAutoDownloadBillId(null);
      setReminderTarget(null);
      return;
    }

    if (!canAccessView(activeView, currentUserRole, currentUserPermissions)) {
      setActiveView(defaultAllowedView);
    }
    if (!currentUserPermissions.bills) {
      setSelectedBillId(null);
      setEditingBillId(null);
      setAutoDownloadBillId(null);
    }
    if (!currentUserPermissions.reminders && !currentUserPermissions.bills) {
      setReminderTarget(null);
    }
  }, [mode, user?.uid, activeView, currentUserRole, currentUserPermissions, defaultAllowedView]);

  const hasSubViewOrOverlay =
    mode === 'firebase' &&
    (effectiveView !== defaultAllowedView ||
      Boolean(selectedBillId) ||
      Boolean(reminderTarget) ||
      mobileNavOpen);

  // Keep one in-app History entry while away from Overview (or with an open overlay)
  // so Android/PWA hardware Back triggers popstate instead of closing the app.
  useEffect(() => {
    if (!hasSubViewOrOverlay || typeof window === 'undefined') return;
    if (!window.history.state?.erpInApp) {
      window.history.pushState({ erpInApp: true }, '', window.location.href);
    }
  }, [hasSubViewOrOverlay]);

  useEffect(() => {
    if (mode !== 'firebase' || typeof window === 'undefined') return;

    const handleBackNavigation = () => {
      if (mobileNavOpen) {
        setMobileNavOpen(false);
        return;
      }
      if (reminderTarget) {
        setReminderTarget(null);
        return;
      }
      if (selectedBillId) {
        setAutoDownloadBillId(null);
        setSelectedBillId(null);
        return;
      }
      if (effectiveView !== defaultAllowedView) {
        setEditingBillId(null);
        setPreselectedCustomerId(null);
        setActiveView(defaultAllowedView);
      }
    };

    const onPopState = () => {
      handleBackNavigation();
    };

    const onCordovaBack = (ev: Event) => {
      if (
        mobileNavOpen ||
        reminderTarget ||
        selectedBillId ||
        effectiveView !== defaultAllowedView
      ) {
        ev.preventDefault();
        handleBackNavigation();
      }
    };

    window.addEventListener('popstate', onPopState);
    document.addEventListener('backbutton', onCordovaBack);
    return () => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('backbutton', onCordovaBack);
    };
  }, [
    mode,
    mobileNavOpen,
    reminderTarget,
    selectedBillId,
    effectiveView,
    defaultAllowedView,
  ]);

  const overdueReminderCount = useMemo(() => {
    const queue = buildReminderQueue(bills, {
      reminderBeforeDays: organization?.reminderBeforeDays ?? 3,
      reminderAfterDays: organization?.reminderAfterDays ?? 7,
    });
    return queue.filter((q) => q.needsActionNow).length;
  }, [bills, organization?.reminderBeforeDays, organization?.reminderAfterDays]);

  const openComplaintCount = useMemo(
    () => complaints.filter((c) => c.status !== 'closed').length,
    [complaints]
  );

  const lowStockCount = useMemo(
    () => computeInventorySummary(inventory).alertCount,
    [inventory]
  );

  const selectedBill = useMemo(
    () => (selectedBillId ? bills.find((b) => b.id === selectedBillId) || null : null),
    [bills, selectedBillId]
  );

  const editingBill = useMemo(
    () => (editingBillId ? bills.find((b) => b.id === editingBillId) || null : null),
    [bills, editingBillId]
  );

  const reminderBill = useMemo(
    () => (reminderTarget ? bills.find((b) => b.id === reminderTarget.billId) || null : null),
    [bills, reminderTarget]
  );

  if (mode === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-base font-semibold text-slate-900">
            <TText text="Priya Electricals" />
          </p>
          <p className="text-sm text-slate-500">{t('auth.connecting')}</p>
        </div>
      </div>
    );
  }

  if (mode === 'signed_out') {
    return (
      <>
        <AuthScreen />
        <OfflineIndicator />
      </>
    );
  }

  const handleOpenCreateBill = (customerId?: string) => {
    if (!currentUserPermissions.bills) return;
    setEditingBillId(null);
    setPreselectedCustomerId(customerId || null);
    setActiveView('create-bill');
  };

  const handleOpenEditBill = (bill: Bill) => {
    if (!currentUserPermissions.bills) return;
    setSelectedBillId(null);
    setPreselectedCustomerId(null);
    setEditingBillId(bill.id);
    setActiveView('create-bill');
  };

  const handleOpenReminder = (bill: Bill, tone?: ReminderTone) => {
    if (!currentUserPermissions.reminders && !currentUserPermissions.bills) return;
    setSelectedBillId(null);
    setReminderTarget({ billId: bill.id, tone });
  };

  const viewTitleMap: Record<ActiveView, { title: string; breadcrumb: string }> = {
    overview: { title: t('view.overview.title'), breadcrumb: t('view.overview.breadcrumb') },
    bills: { title: t('view.bills.title'), breadcrumb: t('view.bills.breadcrumb') },
    'create-bill': { title: t('view.createBill.title'), breadcrumb: t('view.createBill.breadcrumb') },
    inventory: { title: t('view.inventory.title'), breadcrumb: t('view.inventory.breadcrumb') },
    complaints: { title: t('view.complaints.title'), breadcrumb: t('view.complaints.breadcrumb') },
    reminders: { title: t('view.reminders.title'), breadcrumb: t('view.reminders.breadcrumb') },
    customers: { title: t('view.customers.title'), breadcrumb: t('view.customers.breadcrumb') },
    team: { title: t('view.team.title'), breadcrumb: t('view.team.breadcrumb') },
    roadmap: { title: t('view.roadmap.title'), breadcrumb: t('view.roadmap.breadcrumb') },
  };

  const currentMeta =
    effectiveView === 'create-bill' && editingBill
      ? {
          title: `${t('common.edit')} #${editingBill.billNumber}`,
          breadcrumb: t('view.editBill.breadcrumb'),
        }
      : effectiveView === 'team' && currentUserRole !== 'admin'
        ? {
            title: t('view.settings.title'),
            breadcrumb: t('view.settings.breadcrumb'),
          }
        : viewTitleMap[effectiveView] || VIEW_META[effectiveView];

  const handleSafeNavigate = (view: ActiveView) => {
    if (!canAccessView(view, currentUserRole, currentUserPermissions)) return;
    if (view !== 'create-bill') {
      setPreselectedCustomerId(null);
      setEditingBillId(null);
    }
    setActiveView(view);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeView={effectiveView}
        onNavigate={handleSafeNavigate}
        overdueReminderCount={overdueReminderCount}
        openComplaintCount={openComplaintCount}
        lowStockCount={lowStockCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 truncate hidden sm:block">{currentMeta.breadcrumb}</p>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
                {currentMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            {currentUserPermissions.bills && effectiveView !== 'create-bill' && (
              <button
                type="button"
                onClick={() => handleOpenCreateBill()}
                className="px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                <span>{t('header.newBill')}</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {effectiveView === 'overview' && currentUserPermissions.overview && (
            <OverviewView
              onNavigate={handleSafeNavigate}
              onSelectBill={(bill) => currentUserPermissions.bills && setSelectedBillId(bill.id)}
              onRemindBill={(bill) => handleOpenReminder(bill)}
            />
          )}

          {effectiveView === 'bills' && currentUserPermissions.bills && (
            <BillsLedgerView
              onCreateBill={() => handleOpenCreateBill()}
              onSelectBill={(bill) => setSelectedBillId(bill.id)}
              onEditBill={(bill) => handleOpenEditBill(bill)}
              onRemindBill={(bill) => handleOpenReminder(bill)}
            />
          )}

          {effectiveView === 'create-bill' && currentUserPermissions.bills && (
            <BillCreatorView
              editingBill={editingBill}
              preselectedCustomerId={preselectedCustomerId}
              onCancelEdit={() => {
                const backBillId = editingBillId;
                setEditingBillId(null);
                setActiveView('bills');
                if (backBillId) setSelectedBillId(backBillId);
              }}
              onBillSaved={(savedBill, options) => {
                setPreselectedCustomerId(null);
                setEditingBillId(null);
                setActiveView('bills');
                setSelectedBillId(savedBill.id);
                if (options?.autoDownloadPdf) {
                  setAutoDownloadBillId(savedBill.id);
                }
              }}
            />
          )}

          {effectiveView === 'inventory' && currentUserPermissions.inventory && <InventoryView />}

          {effectiveView === 'complaints' && currentUserPermissions.complaints && <ComplaintsView />}

          {effectiveView === 'reminders' && currentUserPermissions.reminders && (
            <RemindersView
              onOpenComposer={(bill, tone) => handleOpenReminder(bill, tone)}
              onSelectBill={(bill) => currentUserPermissions.bills && setSelectedBillId(bill.id)}
            />
          )}

          {effectiveView === 'customers' && currentUserPermissions.customers && (
            <CustomersView
              onCreateBillForCustomer={(customerId) => handleOpenCreateBill(customerId)}
            />
          )}

          {effectiveView === 'team' && <TeamSettingsView />}

          {effectiveView === 'roadmap' && currentUserRole === 'admin' && (
            <RoadmapView onNavigate={handleSafeNavigate} />
          )}
        </main>
      </div>

      {selectedBill && currentUserPermissions.bills && (
        <BillDetailModal
          bill={selectedBill}
          autoDownloadPdf={autoDownloadBillId === selectedBill.id}
          onAutoDownloadComplete={() => setAutoDownloadBillId(null)}
          onClose={() => {
            setAutoDownloadBillId(null);
            setSelectedBillId(null);
          }}
          onEditBill={(bill) => handleOpenEditBill(bill)}
          onOpenReminder={(bill) => handleOpenReminder(bill)}
        />
      )}

      {reminderBill && (currentUserPermissions.reminders || currentUserPermissions.bills) && (
        <ReminderComposerModal
          bill={reminderBill}
          initialTone={reminderTarget?.tone}
          onClose={() => setReminderTarget(null)}
        />
      )}

      <OfflineIndicator />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-sm px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 max-w-md no-print"
        >
          <span><TText text={toastMessage} /></span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white p-0.5"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ErpProvider>
        <ErpWorkspace />
      </ErpProvider>
    </ErrorBoundary>
  );
}
