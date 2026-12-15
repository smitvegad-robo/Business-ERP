import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Languages,
  Link2,
  Lock,
  Mail,
  Monitor,
  Moon,
  Save,
  Share2,
  Shield,
  SlidersHorizontal,
  Sun,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type {
  CurrencyCode,
  OrgInvite,
  OrgMember,
  PermissionPreset,
  ThemePreference,
  UserPermissions,
  UserRole,
} from '../types/erp';
import {
  buildInviteGmailUrl,
  buildInviteSharePayload,
  buildInviteUrl,
  resolveInviteBaseUrl,
} from '../utils/inviteLinks';
import { CURRENCY_META, getTodayIsoDate } from '../utils/billingLogic';
import {
  getDivisionLabel,
  getDivisionOptionsForValue,
  resolveDefaultDivision,
} from '../utils/divisions';
import { LANGUAGE_OPTIONS } from '../utils/i18n';
import { exportTextFile } from '../utils/invoicePdf';
import {
  detectPermissionPreset,
  FULL_ADMIN_PERMISSIONS,
  getPresetPermissions,
  normalizePermissions,
  PERMISSION_DEFINITIONS,
  resolveMemberPermissions,
  summarizeMemberPermissions,
  TECHNICIAN_PERMISSIONS,
} from '../utils/permissions';
import {
  createBackupPayload,
  decryptBackupJson,
  encryptBackupJson,
  type ErpBackupSnapshot,
  isEncryptedBackupJson,
  validateAndParseBackupSnapshot,
} from '../utils/security';
import { PWAInstallButton } from './PWAInstallButton';
import { TText, useDynamicTranslator } from './TText';

export function TeamSettingsView() {
  const {
    user,
    organization,
    members,
    sentInvites,
    incomingInvites,
    customers,
    bills,
    reminders,
    complaints,
    inventory,
    theme,
    setTheme,
    language,
    setLanguage,
    t,
    currentUserRole,
    currentUserPermissions,
    updateOrganization,
    inviteMember,
    updateMemberPermissions,
    revokeInvite,
    acceptInvite,
    restoreBackupSnapshot,
  } = useErp();
  const tr = useDynamicTranslator();

  const [name, setName] = useState(organization?.name || '');
  const [headerMotto, setHeaderMotto] = useState(organization?.headerMotto || '');
  const [mobileNo, setMobileNo] = useState(organization?.mobileNo || '');
  const [defaultDivision, setDefaultDivision] = useState(
    resolveDefaultDivision(organization?.defaultDivision)
  );
  const [taxId, setTaxId] = useState(organization?.taxId || '');
  const [currency, setCurrency] = useState<CurrencyCode>(organization?.currency || 'INR');
  const [invoicePrefix, setInvoicePrefix] = useState(organization?.invoicePrefix ?? '');
  const [defaultTaxRate, setDefaultTaxRate] = useState(organization?.defaultTaxRate ?? 0);
  const [defaultTerms, setDefaultTerms] = useState(organization?.defaultPaymentTermsDays ?? 15);
  const [address, setAddress] = useState(organization?.address || '');
  const [termsAndConditions, setTermsAndConditions] = useState(organization?.termsAndConditions || '');
  const [paymentInstructions, setPaymentInstructions] = useState(organization?.paymentInstructions || '');
  const [savingOrg, setSavingOrg] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePreset, setInvitePreset] = useState<PermissionPreset>('technician');
  const [inviteRole, setInviteRole] = useState<UserRole>('staff');
  const [invitePerms, setInvitePerms] = useState<UserPermissions>({ ...TECHNICIAN_PERMISSIONS });
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [latestCreatedInvite, setLatestCreatedInvite] = useState<OrgInvite | null>(null);

  // Per-member inline permission editor state
  const [editingMemberUid, setEditingMemberUid] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editPerms, setEditPerms] = useState<UserPermissions>({ ...TECHNICIAN_PERMISSIONS });
  const [editError, setEditError] = useState<string | null>(null);
  const [savingMemberPerms, setSavingMemberPerms] = useState(false);

  // Offline Backup & Recovery state (Admin-only)
  const [encryptExport, setEncryptExport] = useState(true);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [showExportPass, setShowExportPass] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const [pendingRawFile, setPendingRawFile] = useState<string | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>('');
  const [needsDecryptPass, setNeedsDecryptPass] = useState(false);
  const [decryptPassphrase, setDecryptPassphrase] = useState('');
  const [previewSnapshot, setPreviewSnapshot] = useState<ErpBackupSnapshot | null>(null);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to legacy selection copy fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyAppLink = async () => {
    const appBaseUrl = resolveInviteBaseUrl(
      typeof window !== 'undefined' ? window.location : null
    );
    const ok = await copyTextToClipboard(appBaseUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const getShareableInviteUrl = (inviteId: string) => {
    return buildInviteUrl(inviteId, typeof window !== 'undefined' ? window.location : null);
  };

  const handleCopyInviteLink = async (inviteId: string) => {
    const inviteUrl = getShareableInviteUrl(inviteId);
    const ok = await copyTextToClipboard(inviteUrl);
    if (ok) {
      setCopiedInviteId(inviteId);
      window.setTimeout(() => {
        setCopiedInviteId((prev) => (prev === inviteId ? null : prev));
      }, 2500);
    }
  };

  const handleShareInvite = async (inv: OrgInvite) => {
    const inviteUrl = getShareableInviteUrl(inv.id);
    const sharePayload = buildInviteSharePayload({
      orgName: inv.orgName || organization?.name || 'Priya Electricals',
      role: inv.role,
      permissions: inv.permissions,
      inviteUrl,
    });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(sharePayload);
        return;
      } catch (err) {
        // Ignore user-cancelled native share sheet; fall back to clipboard on unsupported errors
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }
    const ok = await copyTextToClipboard(`${sharePayload.text}\n${sharePayload.url}`);
    if (ok) {
      setCopiedInviteId(inv.id);
      window.setTimeout(() => {
        setCopiedInviteId((prev) => (prev === inv.id ? null : prev));
      }, 2500);
    }
  };

  useEffect(() => {
    if (!organization) return;
    setName(organization.name);
    setHeaderMotto(organization.headerMotto);
    setMobileNo(organization.mobileNo);
    setDefaultDivision(organization.defaultDivision);
    setTaxId(organization.taxId);
    setCurrency(organization.currency);
    setInvoicePrefix(organization.invoicePrefix);
    setDefaultTaxRate(organization.defaultTaxRate);
    setDefaultTerms(organization.defaultPaymentTermsDays);
    setAddress(organization.address);
    setTermsAndConditions(organization.termsAndConditions);
    setPaymentInstructions(organization.paymentInstructions);
  }, [organization]);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentUserRole !== 'admin') return;
    setSavingOrg(true);
    try {
      await updateOrganization({
        name,
        headerMotto,
        mobileNo,
        defaultDivision,
        taxId,
        currency,
        invoicePrefix,
        defaultTaxRate,
        defaultPaymentTermsDays: defaultTerms,
        address,
        termsAndConditions,
        paymentInstructions,
      });
    } finally {
      setSavingOrg(false);
    }
  };

  const handleInvitePresetChange = (nextPreset: PermissionPreset) => {
    setInvitePreset(nextPreset);
    if (nextPreset === 'custom') {
      setInviteRole('staff');
      return;
    }
    const presetConfig = getPresetPermissions(nextPreset);
    setInviteRole(presetConfig.role);
    setInvitePerms({ ...presetConfig.permissions });
  };

  const handleToggleInvitePerm = (key: keyof UserPermissions) => {
    setInviteRole('staff');
    setInvitePerms((prev) => {
      const next = normalizePermissions({ ...prev, [key]: !prev[key] });
      setInvitePreset(detectPermissionPreset('staff', next));
      return next;
    });
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentUserRole !== 'admin') return;
    setInviteError(null);
    setInviting(true);
    try {
      const created = await inviteMember(inviteEmail, inviteRole, invitePerms);
      if (created) {
        setLatestCreatedInvite(created);
      }
      setInviteEmail('');
      setInvitePreset('technician');
      setInviteRole('staff');
      setInvitePerms({ ...TECHNICIAN_PERMISSIONS });
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not send invite.');
    } finally {
      setInviting(false);
    }
  };

  const openMemberPermissionsEditor = (member: OrgMember) => {
    const resolved = resolveMemberPermissions(member.role, member.permissions);
    setEditingMemberUid(member.uid);
    setEditRole(member.role);
    setEditPerms({ ...resolved });
    setEditError(null);
  };

  const applyEditPreset = (preset: Exclude<PermissionPreset, 'custom'>) => {
    const cfg = getPresetPermissions(preset);
    setEditRole(cfg.role);
    setEditPerms({ ...cfg.permissions });
    setEditError(null);
  };

  const handleToggleEditPerm = (key: keyof UserPermissions) => {
    setEditRole('staff');
    setEditPerms((prev) => normalizePermissions({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveMemberPermissions = async (memberUid: string) => {
    setEditError(null);
    setSavingMemberPerms(true);
    try {
      await updateMemberPermissions(
        memberUid,
        editRole,
        editRole === 'admin' ? FULL_ADMIN_PERMISSIONS : editPerms
      );
      setEditingMemberUid(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save permissions.');
    } finally {
      setSavingMemberPerms(false);
    }
  };

  const handleExportBackup = async () => {
    if (currentUserRole !== 'admin' || !organization) return;
    setBackupError(null);
    setBackupNotice(null);
    setExportingBackup(true);
    try {
      const payload = createBackupPayload({
        organization,
        customers,
        bills,
        reminders,
        complaints,
        inventory,
      });
      const plainJson = JSON.stringify(payload, null, 2);
      const dateStamp = getTodayIsoDate();

      let outputContent = plainJson;
      let filename = `priya-electricals-backup-${dateStamp}.json`;

      if (encryptExport) {
        outputContent = await encryptBackupJson(plainJson, exportPassphrase);
        filename = `priya-electricals-backup-${dateStamp}.encrypted.json`;
      }

      const result = await exportTextFile(outputContent, filename);
      setExportPassphrase('');
      setBackupNotice(
        result.nativeShared
          ? `Prepared ${result.filename} in device share sheet (${bills.length} bills, ${inventory.length} items, ${customers.length} customers, ${complaints.length} complaints).`
          : `Saved ${result.filename} (${bills.length} bills, ${inventory.length} items, ${customers.length} customers, ${complaints.length} complaints).`
      );
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to export backup file.');
    } finally {
      setExportingBackup(false);
    }
  };

  const clearRestoreSelection = () => {
    setPendingRawFile(null);
    setPendingFileName('');
    setNeedsDecryptPass(false);
    setDecryptPassphrase('');
    setPreviewSnapshot(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    setBackupNotice(null);
    setPreviewSnapshot(null);
    setNeedsDecryptPass(false);
    setDecryptPassphrase('');

    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setBackupError('Backup file exceeds the 10 MB safety limit.');
      clearRestoreSelection();
      return;
    }

    try {
      const rawText = await file.text();
      setPendingRawFile(rawText);
      setPendingFileName(file.name);

      if (isEncryptedBackupJson(rawText)) {
        setNeedsDecryptPass(true);
      } else {
        const snapshot = validateAndParseBackupSnapshot(rawText);
        setPreviewSnapshot(snapshot);
      }
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to read backup file.');
      clearRestoreSelection();
    }
  };

  const handleDecryptPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRawFile) return;
    setBackupError(null);
    try {
      const plainJson = await decryptBackupJson(pendingRawFile, decryptPassphrase);
      const snapshot = validateAndParseBackupSnapshot(plainJson);
      setPreviewSnapshot(snapshot);
      setNeedsDecryptPass(false);
      setDecryptPassphrase('');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to decrypt backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!previewSnapshot || currentUserRole !== 'admin') return;
    setBackupError(null);
    setBackupNotice(null);
    setRestoring(true);
    try {
      await restoreBackupSnapshot(previewSnapshot);
      setBackupNotice(
        `Restored backup from ${pendingFileName} (${previewSnapshot.bills.length} bills, ${previewSnapshot.inventory.length} items, ${previewSnapshot.customers.length} customers, ${previewSnapshot.complaints.length} complaints).`
      );
      clearRestoreSelection();
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to restore backup.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Incoming workspace invitations */}
      {incomingInvites.length > 0 && (
        <section aria-label="Pending workspace invitations" className="bg-blue-50 border border-blue-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-sm font-semibold text-blue-950">
            <TText text="You have pending shared workspace invitations" />
          </h2>
          <div className="space-y-2">
            {incomingInvites.map((inv) => (
              <div
                key={inv.id}
                className="bg-white border border-blue-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    <TText text={inv.orgName} />
                  </p>
                  <p className="text-xs text-slate-600 capitalize">
                    <TText text="Role" />: {inv.role === 'admin' ? t('nav.adminRole') : t('nav.staffRole')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void acceptInvite(inv)}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span><TText text="Join Shared Database" /></span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {currentUserRole !== 'admin' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-6">
            {/* Non-Admin: App Appearance */}
            <section
              aria-label="App appearance and theme settings"
              data-testid="theme-settings-section"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="pb-3 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {t('settings.appearanceTitle')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('settings.appearanceSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Color theme">
                {(
                  [
                    { id: 'light', label: t('settings.themeLight'), icon: Sun },
                    { id: 'dark', label: t('settings.themeDark'), icon: Moon },
                    { id: 'system', label: t('settings.themeSystem'), icon: Monitor },
                  ] as Array<{ id: ThemePreference; label: string; icon: typeof Sun }>
                ).map((option) => {
                  const Icon = option.icon;
                  const active = theme === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`theme-btn-${option.id}`}
                      onClick={() => setTheme(option.id)}
                      className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-lg border text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-blue-50 border-blue-600 text-blue-700'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Non-Admin: App Language */}
            <section
              aria-label="App language settings"
              data-testid="language-settings-section"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="pb-3 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Languages className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span>{t('settings.languageTitle')}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('settings.languageSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="App language">
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`lang-btn-${opt.code}`}
                      onClick={() => setLanguage(opt.code)}
                      className={`flex flex-col items-center justify-center gap-0.5 px-3 py-3 rounded-lg border text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-blue-50 border-blue-600 text-blue-700'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-sm font-semibold">{opt.nativeLabel}</span>
                      <span className="text-[11px] font-normal opacity-80">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Non-Admin: Assigned Permissions Summary */}
          <section
            aria-label="Your assigned permissions"
            data-testid="my-permissions-summary"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>{t('settings.yourAccessTitle')}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('settings.yourAccessSubtitle')}
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-0.5">
              <p className="font-semibold text-slate-900">
                <TText text={user?.displayName || 'Staff User'} />
              </p>
              <p className="text-slate-500">{user?.email || ''}</p>
            </div>

            <ul className="divide-y divide-slate-100">
              {PERMISSION_DEFINITIONS.map((def) => {
                const enabled = currentUserPermissions[def.key];
                return (
                  <li key={def.key} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <span className={enabled ? 'font-medium text-slate-900' : 'text-slate-400'}>
                      <TText text={def.label} />
                    </span>
                    <span
                      className={`font-semibold shrink-0 ${
                        enabled ? 'text-green-700' : 'text-slate-400'
                      }`}
                    >
                      {enabled ? t('common.allowed') : t('common.restricted')}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      ) : (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Company Billing Profile */}
        <section aria-label="Company billing profile" className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {t('settings.companyProfileTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('settings.companyProfileSubtitle')}
              </p>
            </div>
            {currentUserRole !== 'admin' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 shrink-0">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span><TText text="Admin only" /></span>
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleSaveOrg(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="org-motto" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Invoice Top Header Line / Blessing" />
                </label>
                <input
                  id="org-motto"
                  type="text"
                  maxLength={120}
                  disabled={currentUserRole !== 'admin'}
                  value={headerMotto}
                  onChange={(e) => setHeaderMotto(e.target.value)}
                  placeholder="|| જય શ્રી ચામુંડા માં ||"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="org-name" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Business Name" />
                </label>
                <input
                  id="org-name"
                  type="text"
                  maxLength={120}
                  disabled={currentUserRole !== 'admin'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="org-mobile" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Mobile No (Printed on Invoice)" />
                </label>
                <input
                  id="org-mobile"
                  type="text"
                  maxLength={80}
                  disabled={currentUserRole !== 'admin'}
                  value={mobileNo}
                  onChange={(e) => setMobileNo(e.target.value)}
                  placeholder="94274 70345 / 90161 40100"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="org-division" className="block text-xs font-medium text-slate-700 mb-1">
                  {t('settings.defaultDivision')}
                </label>
                <select
                  id="org-division"
                  data-testid="org-division-select"
                  disabled={currentUserRole !== 'admin'}
                  value={defaultDivision}
                  onChange={(e) => setDefaultDivision(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                >
                  {getDivisionOptionsForValue(defaultDivision).map((opt) => (
                    <option key={opt} value={opt}>
                      {getDivisionLabel(opt, language)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="org-tax-id" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Tax / EIN / GST ID" />
                </label>
                <input
                  id="org-tax-id"
                  type="text"
                  maxLength={64}
                  disabled={currentUserRole !== 'admin'}
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="org-currency" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Default Currency" />
                </label>
                <select
                  id="org-currency"
                  disabled={currentUserRole !== 'admin'}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                >
                  {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                    <option key={code} value={code}>
                      {CURRENCY_META[code].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="org-prefix" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Invoice Prefix (leave blank for 109, 110…)" />
                </label>
                <input
                  id="org-prefix"
                  type="text"
                  maxLength={16}
                  disabled={currentUserRole !== 'admin'}
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
                  placeholder={tr('Optional')}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="org-tax-rate" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Default Tax Rate (%)" />
                </label>
                <input
                  id="org-tax-rate"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  disabled={currentUserRole !== 'admin'}
                  value={defaultTaxRate}
                  onChange={(e) => setDefaultTaxRate(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="org-terms" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Default Payment Terms (days)" />
                </label>
                <input
                  id="org-terms"
                  type="number"
                  min={0}
                  max={365}
                  disabled={currentUserRole !== 'admin'}
                  value={defaultTerms}
                  onChange={(e) => setDefaultTerms(parseInt(e.target.value, 10) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="org-address" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Business Address" />
                </label>
                <input
                  id="org-address"
                  type="text"
                  maxLength={300}
                  disabled={currentUserRole !== 'admin'}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="org-terms-conditions" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Invoice Terms & Conditions (one clause per line)" />
                </label>
                <textarea
                  id="org-terms-conditions"
                  rows={5}
                  maxLength={1500}
                  disabled={currentUserRole !== 'admin'}
                  value={termsAndConditions}
                  onChange={(e) => setTermsAndConditions(e.target.value)}
                  className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="org-payment-instructions" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Bank / Payment Instructions (included in payment reminders)" />
                </label>
                <textarea
                  id="org-payment-instructions"
                  rows={3}
                  maxLength={500}
                  disabled={currentUserRole !== 'admin'}
                  value={paymentInstructions}
                  onChange={(e) => setPaymentInstructions(e.target.value)}
                  placeholder={tr('UPI ID, bank transfer details, or payment link...')}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>
            </div>

            {currentUserRole === 'admin' && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingOrg}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{savingOrg ? t('common.saving') : t('settings.saveBillingProfile')}</span>
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Right: Appearance, Language, Shared Team Access, Offline Backup & App Distribution */}
        <div className="xl:col-span-5 space-y-6">
          {/* App Appearance / Theme Selector */}
          <section
            aria-label="App appearance and theme settings"
            data-testid="theme-settings-section"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {t('settings.appearanceTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('settings.appearanceSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Color theme">
              {(
                [
                  { id: 'light', label: t('settings.themeLight'), icon: Sun },
                  { id: 'dark', label: t('settings.themeDark'), icon: Moon },
                  { id: 'system', label: t('settings.themeSystem'), icon: Monitor },
                ] as Array<{ id: ThemePreference; label: string; icon: typeof Sun }>
              ).map((option) => {
                const Icon = option.icon;
                const active = theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`theme-btn-${option.id}`}
                    onClick={() => setTheme(option.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* App Language Selector */}
          <section
            aria-label="App language settings"
            data-testid="language-settings-section"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Languages className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>{t('settings.languageTitle')}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('settings.languageSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="App language">
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`lang-btn-${opt.code}`}
                    onClick={() => setLanguage(opt.code)}
                    className={`flex flex-col items-center justify-center gap-0.5 px-3 py-3 rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-sm font-semibold">{opt.nativeLabel}</span>
                    <span className="text-[11px] font-normal opacity-80">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section
            aria-label="Shared database team access"
            data-testid="team-permissions-section"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="pb-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {t('settings.teamPermissionsTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                <TText text="Grant specific module permissions per user—for example, give technicians Complaints access while hiding amounts received on other complaints." />
              </p>
            </div>

            <ul className="divide-y divide-slate-100">
              {members.map((m) => {
                const resolved = resolveMemberPermissions(m.role, m.permissions);
                const summaryText = summarizeMemberPermissions(m.role, resolved);
                const isSelf = m.uid === user?.uid;
                const isEditing = editingMemberUid === m.uid;

                return (
                  <li key={m.uid} className="py-3 space-y-3" data-testid={`member-row-${m.uid}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            <TText text={m.displayName} />
                          </p>
                          <span
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                              m.role === 'admin'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {m.role === 'admin' ? t('nav.adminRole') : t('nav.staffRole')}
                          </span>
                          {isSelf && (
                            <span className="text-[11px] text-slate-400">
                              (<TText text="You" />)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">{m.email}</p>
                        <p
                          data-testid={`member-perms-summary-${m.uid}`}
                          className="text-xs text-slate-600 mt-1"
                        >
                          <TText text={summaryText} />
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() =>
                              isEditing ? setEditingMemberUid(null) : openMemberPermissionsEditor(m)
                            }
                            data-testid={`edit-perms-btn-${m.uid}`}
                            aria-expanded={isEditing}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isEditing ? t('common.close') : <TText text="Permissions" />}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Granular Permissions Editor */}
                    {isEditing && (
                      <div
                        data-testid={`edit-perms-panel-${m.uid}`}
                        className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-800">
                            <TText text="Quick Role Preset for" /> <TText text={m.displayName} />
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => applyEditPreset('technician')}
                              data-testid="preset-edit-technician"
                              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                                detectPermissionPreset(editRole, editPerms) === 'technician'
                                  ? 'bg-blue-50 border-blue-600 text-blue-700'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <TText text="Technician (Complaints Only)" />
                            </button>
                            <button
                              type="button"
                              onClick={() => applyEditPreset('billing_staff')}
                              data-testid="preset-edit-billing"
                              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                                detectPermissionPreset(editRole, editPerms) === 'billing_staff'
                                  ? 'bg-blue-50 border-blue-600 text-blue-700'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <TText text="Billing Staff" />
                            </button>
                            <button
                              type="button"
                              onClick={() => applyEditPreset('admin')}
                              data-testid="preset-edit-admin"
                              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                                editRole === 'admin'
                                  ? 'bg-blue-50 border-blue-600 text-blue-700'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <TText text="Full Admin" />
                            </button>
                          </div>
                        </div>

                        {editRole === 'admin' ? (
                          <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-md px-3 py-2">
                            <TText text="Administrators automatically have full access to every module, complaint amounts, backups, and team permissions." />
                          </p>
                        ) : (
                          <div className="space-y-2 pt-1">
                            {PERMISSION_DEFINITIONS.map((def) => {
                              const isChild = Boolean(def.parentKey);
                              const parentDisabled = def.parentKey ? !editPerms[def.parentKey] : false;
                              return (
                                <label
                                  key={def.key}
                                  className={`flex items-start gap-2.5 text-xs ${
                                    isChild ? 'pl-5 border-l-2 border-slate-200 ml-1.5' : ''
                                  } ${parentDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={parentDisabled}
                                    checked={editPerms[def.key]}
                                    onChange={() => handleToggleEditPerm(def.key)}
                                    data-testid={`edit-perm-checkbox-${def.key}`}
                                    className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                                  />
                                  <span className="min-w-0">
                                    <span className="block font-medium text-slate-900">
                                      <TText text={def.label} />
                                    </span>
                                    <span className="block text-[11px] text-slate-500">
                                      <TText text={def.description} />
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        {editError && (
                          <p role="alert" className="text-xs font-medium text-red-700">
                            {editError}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                          <button
                            type="button"
                            onClick={() => setEditingMemberUid(null)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={savingMemberPerms}
                            onClick={() => void handleSaveMemberPermissions(m.uid)}
                            data-testid="save-member-perms-btn"
                            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md"
                          >
                            {savingMemberPerms ? t('common.saving') : <TText text="Save Permissions" />}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <form onSubmit={(e) => void handleInvite(e)} className="pt-4 border-t border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                <TText text="Invite User with Specific Permissions" />
              </p>
              <div className="space-y-2.5">
                <div>
                  <label htmlFor="invite-email" className="block text-[11px] font-medium text-slate-600 mb-1">
                    <TText text="Teammate Email" />
                  </label>
                  <input
                    id="invite-email"
                    type="email"
                    maxLength={254}
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="technician@company.com"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="invite-preset" className="block text-[11px] font-medium text-slate-600 mb-1">
                    <TText text="Access Preset" />
                  </label>
                  <select
                    id="invite-preset"
                    value={invitePreset}
                    onChange={(e) => handleInvitePresetChange(e.target.value as PermissionPreset)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="technician">{tr('Technician (Complaints Only)')}</option>
                    <option value="billing_staff">{tr('Billing Staff')}</option>
                    <option value="admin">{tr('Full Admin')}</option>
                    <option value="custom">{tr('Custom Permissions')}</option>
                  </select>
                </div>
              </div>

              {inviteRole !== 'admin' && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                    <TText text="Allowed Modules & Data Access" />
                  </p>
                  {PERMISSION_DEFINITIONS.map((def) => {
                    const isChild = Boolean(def.parentKey);
                    const parentDisabled = def.parentKey ? !invitePerms[def.parentKey] : false;
                    return (
                      <label
                        key={def.key}
                        className={`flex items-start gap-2 text-xs ${
                          isChild ? 'pl-5 border-l-2 border-slate-200 ml-1' : ''
                        } ${parentDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          disabled={parentDisabled}
                          checked={invitePerms[def.key]}
                          onChange={() => handleToggleInvitePerm(def.key)}
                          data-testid={`invite-perm-checkbox-${def.key}`}
                          className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-800">
                            <TText text={def.label} />
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            <TText text={def.description} />
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {inviteError && <p role="alert" className="text-xs text-red-700 font-medium">{inviteError}</p>}
              <button
                type="submit"
                disabled={inviting}
                data-testid="send-invite-btn"
                className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span><TText text={inviting ? 'Generating Invite Link...' : 'Create Invite Link'} /></span>
              </button>
            </form>

            {latestCreatedInvite &&
              sentInvites.some((i) => i.id === latestCreatedInvite.id && i.status === 'pending') && (() => {
                const latestUrl = getShareableInviteUrl(latestCreatedInvite.id);
                const latestGmailHref = buildInviteGmailUrl({
                  email: latestCreatedInvite.email,
                  orgName: latestCreatedInvite.orgName || organization?.name || 'Priya Electricals',
                  role: latestCreatedInvite.role,
                  permissions: latestCreatedInvite.permissions,
                  inviteUrl: latestUrl,
                });
                const isLatestCopied = copiedInviteId === latestCreatedInvite.id;

                return (
                  <div
                    data-testid="latest-invite-link-card"
                    className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-blue-950 min-w-0">
                        <Link2 className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                        <span className="truncate">Invite ready for {latestCreatedInvite.email}</span>
                      </div>
                      {isLatestCopied && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-semibold shrink-0">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>Copied!</span>
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      readOnly
                      aria-label={`Invite link for ${latestCreatedInvite.email}`}
                      value={latestUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="w-full font-mono text-[11px] text-blue-950 bg-white border border-blue-200 rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink(latestCreatedInvite.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-white hover:bg-blue-100 border border-blue-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        {isLatestCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                      <a
                        href={latestGmailHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send via Gmail</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleShareInvite(latestCreatedInvite)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Share</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

            {sentInvites.filter((i) => i.status === 'pending').length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-3" data-testid="pending-invites-list">
                <p className="text-xs font-medium text-slate-500">
                  <TText text="Pending Invites" />
                </p>
                {sentInvites
                  .filter((i) => i.status === 'pending')
                  .map((inv) => {
                    const invResolved = resolveMemberPermissions(inv.role, inv.permissions);
                    const inviteUrl = getShareableInviteUrl(inv.id);
                    const gmailHref = buildInviteGmailUrl({
                      email: inv.email,
                      orgName: inv.orgName || organization?.name || 'Priya Electricals',
                      role: inv.role,
                      permissions: inv.permissions,
                      inviteUrl,
                    });
                    const isCopied = copiedInviteId === inv.id;

                    return (
                      <div
                        key={inv.id}
                        data-testid={`pending-invite-${inv.id}`}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <p className="text-slate-900 font-medium truncate">{inv.email}</p>
                              {isCopied && (
                                <span
                                  data-testid={`copied-badge-${inv.id}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold shrink-0"
                                >
                                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                                  <span>Copied!</span>
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              <TText text={summarizeMemberPermissions(inv.role, invResolved)} />
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void revokeInvite(inv)}
                            className="text-red-700 hover:text-red-800 font-medium whitespace-nowrap shrink-0"
                          >
                            <TText text="Revoke" />
                          </button>
                        </div>

                        <input
                          type="text"
                          readOnly
                          data-testid={`invite-url-box-${inv.id}`}
                          aria-label={`Invite link for ${inv.email}`}
                          value={inviteUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          onClick={(e) => e.currentTarget.select()}
                          className="w-full font-mono text-[11px] text-slate-800 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid={`copy-invite-link-${inv.id}`}
                            onClick={() => void handleCopyInviteLink(inv.id)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>
                          <a
                            href={gmailHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`gmail-invite-link-${inv.id}`}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <Mail className="w-3 h-3" aria-hidden="true" />
                            <span>Send via Gmail</span>
                          </a>
                          <button
                            type="button"
                            data-testid={`share-invite-link-${inv.id}`}
                            onClick={() => void handleShareInvite(inv)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <Share2 className="w-3 h-3" aria-hidden="true" />
                            <span>Share</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>

          {/* Admin-Only Offline Data Backup & Recovery */}
          <section
            aria-label="Offline data backup and recovery"
            data-testid="offline-backup-section"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span><TText text="Offline Backup & Recovery" /></span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  <TText text="Export a complete offline snapshot of your bills, inventory, customers, complaints, and reminders." />
                </p>
              </div>
            </div>

            {currentUserRole !== 'admin' ? (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span><TText text="Only workspace administrators can export or restore full workspace backups." /></span>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="font-mono tabular-nums text-base font-semibold text-slate-900">{bills.length}</p>
                    <p className="text-[11px] text-slate-500">{t('nav.bills')}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="font-mono tabular-nums text-base font-semibold text-slate-900">{inventory.length}</p>
                    <p className="text-[11px] text-slate-500">{t('nav.inventory')}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="font-mono tabular-nums text-base font-semibold text-slate-900">{customers.length}</p>
                    <p className="text-[11px] text-slate-500">{t('nav.customers')}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="font-mono tabular-nums text-base font-semibold text-slate-900">{complaints.length}</p>
                    <p className="text-[11px] text-slate-500">{t('nav.complaints')}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 col-span-2 sm:col-span-1">
                    <p className="font-mono tabular-nums text-base font-semibold text-slate-900">{reminders.length}</p>
                    <p className="text-[11px] text-slate-500">{t('nav.reminders')}</p>
                  </div>
                </div>

                {/* Export Controls */}
                <div className="space-y-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={encryptExport}
                      onChange={(e) => {
                        setEncryptExport(e.target.checked);
                        setBackupError(null);
                      }}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span><TText text="Encrypt backup with passphrase (AES-256-GCM)" /></span>
                  </label>

                  {encryptExport && (
                    <div>
                      <label htmlFor="backup-export-passphrase" className="block text-xs text-slate-600 mb-1">
                        <TText text="Encryption Passphrase (min. 6 characters)" />
                      </label>
                      <div className="relative">
                        <input
                          id="backup-export-passphrase"
                          type={showExportPass ? 'text' : 'password'}
                          maxLength={128}
                          value={exportPassphrase}
                          onChange={(e) => setExportPassphrase(e.target.value)}
                          placeholder={tr('Enter passphrase to lock backup file')}
                          className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowExportPass((v) => !v)}
                          aria-label={showExportPass ? 'Hide backup passphrase' : 'Show backup passphrase'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                        >
                          {showExportPass ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={exportingBackup}
                    onClick={() => void handleExportBackup()}
                    data-testid="export-backup-btn"
                    className="w-full px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      <TText
                        text={
                          exportingBackup
                            ? 'Preparing Backup...'
                            : encryptExport
                              ? 'Export Encrypted Backup'
                              : 'Export JSON Backup'
                        }
                      />
                    </span>
                  </button>
                </div>

                {/* Restore Controls */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div>
                    <label htmlFor="backup-restore-file" className="block text-xs font-semibold text-slate-800 mb-1">
                      <TText text="Restore From Backup File (.json)" />
                    </label>
                    <input
                      ref={fileInputRef}
                      id="backup-restore-file"
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleBackupFileSelected(e)}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
                    />
                  </div>

                  {needsDecryptPass && (
                    <form onSubmit={(e) => void handleDecryptPreview(e)} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                      <p className="text-xs font-medium text-slate-800">
                        <TText text="Encrypted backup detected" /> ({pendingFileName}). <TText text="Enter passphrase to inspect:" />
                      </p>
                      <div className="flex gap-2">
                        <label htmlFor="backup-decrypt-passphrase" className="sr-only">
                          Backup decryption passphrase
                        </label>
                        <input
                          id="backup-decrypt-passphrase"
                          type="password"
                          maxLength={128}
                          value={decryptPassphrase}
                          onChange={(e) => setDecryptPassphrase(e.target.value)}
                          placeholder={tr('Decryption passphrase')}
                          className="flex-1 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                        >
                          <TText text="Unlock" />
                        </button>
                      </div>
                    </form>
                  )}

                  {previewSnapshot && (
                    <div
                      data-testid="backup-restore-preview"
                      className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg space-y-2.5"
                    >
                      <div className="text-xs text-blue-950 space-y-0.5">
                        <p className="font-semibold">
                          <TText text="Ready to restore:" /> <TText text={previewSnapshot.organization.name} />
                        </p>
                        <p className="text-blue-800">
                          {previewSnapshot.bills.length} {t('nav.bills')} · {previewSnapshot.inventory.length} {t('nav.inventory')} ·{' '}
                          {previewSnapshot.customers.length} {t('nav.customers')} · {previewSnapshot.complaints.length} {t('nav.complaints')} ·{' '}
                          {previewSnapshot.reminders.length} {t('nav.reminders')}
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={restoring}
                          onClick={clearRestoreSelection}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={restoring}
                          onClick={() => void handleConfirmRestore()}
                          data-testid="confirm-restore-backup-btn"
                          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span><TText text={restoring ? 'Restoring...' : 'Restore Into Workspace'} /></span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {backupError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {backupError}
                  </p>
                )}
                {backupNotice && (
                  <p role="status" data-testid="backup-status-notice" className="text-xs font-medium text-green-800">
                    <TText text={backupNotice} />
                  </p>
                )}
              </div>
            )}
          </section>

          <section aria-label="Installable app and cross-platform packaging" className="bg-white border border-slate-200 rounded-xl p-6 space-y-3.5">
            <div className="flex items-center gap-2 text-slate-900">
              <Database className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold">
                <TText text="Cross-Platform App & Private Sharing" />
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              <TText text="Workspace ID:" />{' '}
              <span className="font-mono text-slate-900">{organization?.id || '—'}</span>
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              <TText text="Priya Electricals is packaged with relative asset paths for Windows Desktop (Electron), Android (Capacitor), and iOS Home-Screen PWA. Keep your code in a private GitHub repository and deploy to Firebase Hosting for iPhone/iPad installation." />
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <PWAInstallButton alwaysShowGuideFallback />
              <button
                type="button"
                onClick={() => void handleCopyAppLink()}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-green-700" aria-hidden="true" />
                    <span><TText text="App Link Copied" /></span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span><TText text="Copy Private App Link" /></span>
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      </div>
      )}
    </div>
  );
}
