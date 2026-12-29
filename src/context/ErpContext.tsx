import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../lib/firebase';
import type {
  Bill,
  BillLineItem,
  BillPaymentRecord,
  BillStatus,
  Complaint,
  ComplaintPartUsed,
  ComplaintStatus,
  CurrencyCode,
  Customer,
  DiscountType,
  ErpUser,
  InventoryItem,
  LanguageCode,
  Organization,
  OrgInvite,
  OrgMember,
  PaymentMethod,
  PaymentReminder,
  ReminderChannel,
  ReminderStatus,
  ReminderTone,
  StoneClient,
  StoneClientType,
  StoneOpeningBalanceType,
  StonePaymentStatus,
  StoneTransaction,
  StoneTransactionType,
  ThemePreference,
  UserPermissions,
  UserRole,
  WorkspaceMode,
} from '../types/erp';
import {
  addDaysToIsoDate,
  applyPaymentToBill,
  buildNextBillPayments,
  calculateBillTotals,
  DEFAULT_INVOICE_MOTTO,
  DEFAULT_TERMS_AND_CONDITIONS,
  deletePaymentEntryFromBill,
  getEffectiveBillPayments,
  getTodayIsoDate,
  normalizePaymentMethod,
  roundCurrency,
  SCHEMA_LIMITS,
  updatePaymentEntryInBill,
  validateCloseComplaintInput,
  validateComplaintInput,
} from '../utils/billingLogic';
import {
  applyInventoryDeltas,
  attachInventoryIdsToBillItems,
  computeBillInventoryDeltas,
  computeComplaintInventoryDeltas,
  MAX_INVENTORY_QUANTITY,
  normalizeComplaintParts,
  roundQuantity,
  validateInventoryItemInput,
} from '../utils/inventoryLogic';
import {
  mergeStoneClients,
  normalizeStonePaymentAmounts,
  validateStoneClientInput,
  validateStoneTransactionInput,
} from '../utils/stoneLogic';
import {
  clearLoginRateLimit,
  type ErpBackupSnapshot,
  formatFirebaseAuthError,
  sanitizeMultilineText,
  sanitizeText,
} from '../utils/security';
import {
  applyThemeToDocument,
  getStoredTheme,
  saveStoredTheme,
  THEME_STORAGE_KEY,
} from '../utils/theme';
import {
  applyLanguageToDocument,
  getStoredLanguage,
  LANGUAGE_STORAGE_KEY,
  saveStoredLanguage,
  translate,
  type TranslationKey,
} from '../utils/i18n';
import { DEFAULT_DIVISION } from '../utils/divisions';
import {
  FULL_ADMIN_PERMISSIONS,
  getCollectionReadAccess,
  normalizePermissions,
  resolveMemberPermissions,
} from '../utils/permissions';
import {
  clearInMemoryTranslationCache,
  prefetchDynamicTranslations,
} from '../utils/dynamicTranslator';
import {
  buildAdminMemberPayload,
  buildBootstrapAdminUserPayload,
  buildPrimaryOrganizationPayload,
  formatWorkspaceBootstrapError,
  isBootstrapAdminEmail,
  planPrimaryAdminBootstrap,
  PRIMARY_ORG_ID,
  PRIMARY_ORG_NAME,
} from '../utils/workspaceBootstrap';
import {
  type ActiveInviteState,
  buildInvitedUserProfilePayload,
  formatInviteRoleLabel,
  generateStrongInviteId,
  parseInviteIdFromSearch,
} from '../utils/inviteLinks';

function purgeClientErpStorage(): void {
  clearInMemoryTranslationCache();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem('meridian_erp_demo_v2');
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (
          k &&
          k !== THEME_STORAGE_KEY &&
          k !== LANGUAGE_STORAGE_KEY &&
          (k.startsWith('priya_erp_') || k.startsWith('meridian_erp_'))
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access errors in restricted WebViews
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const k = window.sessionStorage.key(i);
        if (k && (k.startsWith('priya_erp_') || k.startsWith('meridian_erp_'))) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.sessionStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export interface CreateBillPayload {
  billNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  division: string;
  currency: CurrencyCode;
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  items: BillLineItem[];
  discountType: DiscountType;
  discountValue: number;
  taxRate: number;
  previousPendingAmount?: number;
  previousPendingBillIds?: string[];
  previousPendingBillNumbers?: string;
  status: BillStatus;
  amountPaid?: number;
  paymentReceivedBy?: string;
  paymentMethod?: PaymentMethod;
  payments?: BillPaymentRecord[];
  nextReminderDate?: string;
  notes: string;
}

export interface RecordPaymentDetails {
  paymentReceivedBy?: string;
  paymentMethod?: PaymentMethod;
  paymentDate?: string;
}

export interface CreateCustomerPayload {
  name: string;
  company: string;
  email: string;
  phone: string;
  billingAddress: string;
  taxId: string;
}

export interface SendReminderPayload {
  bill: Bill;
  channel: ReminderChannel;
  tone: ReminderTone;
  subject: string;
  message: string;
  nextReminderDate: string;
  status: 'sent' | 'scheduled';
}

export interface CreateComplaintPayload {
  complaintNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  division: string;
  issueDescription: string;
  reportedDate: string;
  status: 'open' | 'in_progress';
  assignedTo: string;
}

export interface CloseComplaintPayload {
  workDone: string;
  partsUsed?: ComplaintPartUsed[];
  amountReceived: number;
  closedDate: string;
  assignedTo: string;
}

export interface CreateInventoryItemPayload {
  name: string;
  sku: string;
  category: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  lowStockThreshold: number;
  notes: string;
}

export interface SaveStoneClientPayload {
  id?: string;
  name: string;
  company: string;
  code: string;
  clientType: StoneClientType;
  phone: string;
  notes: string;
  isFixed?: boolean;
  openingBalance?: number;
  openingBalanceType?: StoneOpeningBalanceType;
  openingSales?: number;
  openingPurchases?: number;
}

export interface StoneOpeningBalanceBulkEntry {
  clientId: string;
  openingBalance: number;
  openingBalanceType: StoneOpeningBalanceType;
  openingSales: number;
  openingPurchases: number;
}

export interface SaveStoneTransactionPayload {
  clientId: string;
  type: StoneTransactionType;
  date: string;
  quantity: number;
  unit: string;
  rate: number;
  totalAmount: number;
  paymentStatus: StonePaymentStatus;
  amountPaid: number;
  notes: string;
}

interface ErpContextValue {
  mode: WorkspaceMode;
  user: ErpUser | null;
  organization: Organization | null;
  members: OrgMember[];
  sentInvites: OrgInvite[];
  incomingInvites: OrgInvite[];
  customers: Customer[];
  bills: Bill[];
  reminders: PaymentReminder[];
  complaints: Complaint[];
  inventory: InventoryItem[];
  stoneClients: StoneClient[];
  stoneTransactions: StoneTransaction[];
  theme: ThemePreference;
  setTheme: (pref: ThemePreference) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: TranslationKey) => string;
  currentUserRole: UserRole;
  currentUserPermissions: UserPermissions;
  isBusy: boolean;
  authError: string | null;
  activeInvite: ActiveInviteState;
  clearActiveInvite: () => void;
  toastMessage: string | null;
  clearToast: () => void;
  clearAuthError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; message?: string }>;
  signOut: () => Promise<void>;
  createBill: (payload: CreateBillPayload) => Promise<Bill>;
  updateBill: (existingBill: Bill, payload: CreateBillPayload) => Promise<Bill>;
  issueDraftBill: (bill: Bill) => Promise<void>;
  recordPayment: (bill: Bill, amount: number, details?: RecordPaymentDetails) => Promise<void>;
  updateBillPaymentDetails: (bill: Bill, details: RecordPaymentDetails) => Promise<void>;
  updateBillPaymentEntry: (
    bill: Bill,
    paymentId: string,
    patch: { amount: number; date: string; receivedBy: string; paymentMethod: PaymentMethod }
  ) => Promise<void>;
  deleteBillPaymentEntry: (bill: Bill, paymentId: string) => Promise<void>;
  voidBill: (bill: Bill) => Promise<void>;
  deleteBill: (billId: string) => Promise<void>;
  createCustomer: (payload: CreateCustomerPayload) => Promise<Customer>;
  updateCustomer: (customerId: string, payload: CreateCustomerPayload) => Promise<void>;
  sendAndLogReminder: (payload: SendReminderPayload) => Promise<PaymentReminder>;
  markReminderStatus: (reminder: PaymentReminder, nextStatus: ReminderStatus) => Promise<void>;
  snoozeBillReminder: (bill: Bill, nextReminderDate: string) => Promise<void>;
  createComplaint: (payload: CreateComplaintPayload) => Promise<Complaint>;
  updateComplaint: (existingComplaint: Complaint, payload: CreateComplaintPayload) => Promise<Complaint>;
  closeComplaint: (complaint: Complaint, payload: CloseComplaintPayload) => Promise<void>;
  reopenComplaint: (complaint: Complaint) => Promise<void>;
  deleteComplaint: (complaintId: string) => Promise<void>;
  createInventoryItem: (payload: CreateInventoryItemPayload) => Promise<InventoryItem>;
  updateInventoryItem: (existingItem: InventoryItem, payload: CreateInventoryItemPayload) => Promise<InventoryItem>;
  adjustInventoryStock: (item: InventoryItem, delta: number) => Promise<void>;
  deleteInventoryItem: (itemId: string) => Promise<void>;
  saveStoneClient: (payload: SaveStoneClientPayload) => Promise<StoneClient>;
  saveStoneOpeningBalancesBulk: (entries: StoneOpeningBalanceBulkEntry[]) => Promise<number>;
  deleteStoneClient: (clientId: string) => Promise<void>;
  createStoneTransaction: (payload: SaveStoneTransactionPayload) => Promise<StoneTransaction>;
  updateStoneTransaction: (
    existingTx: StoneTransaction,
    payload: SaveStoneTransactionPayload
  ) => Promise<StoneTransaction>;
  deleteStoneTransaction: (txId: string) => Promise<void>;
  updateOrganization: (patch: Partial<Organization>) => Promise<void>;
  inviteMember: (email: string, role: UserRole, permissions?: UserPermissions) => Promise<OrgInvite | null>;
  updateMemberPermissions: (memberUid: string, role: UserRole, permissions: UserPermissions) => Promise<void>;
  revokeInvite: (invite: OrgInvite) => Promise<void>;
  acceptInvite: (invite: OrgInvite) => Promise<void>;
  restoreBackupSnapshot: (snapshot: ErpBackupSnapshot) => Promise<void>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function ErpProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<WorkspaceMode>('loading');
  const [user, setUser] = useState<ErpUser | null>(null);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [sentInvites, setSentInvites] = useState<OrgInvite[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<OrgInvite[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [reminders, setReminders] = useState<PaymentReminder[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [rawStoneClients, setRawStoneClients] = useState<StoneClient[]>([]);
  const [stoneTransactions, setStoneTransactions] = useState<StoneTransaction[]>([]);
  const [theme, setThemeState] = useState<ThemePreference>(() => getStoredTheme());
  const [language, setLanguageState] = useState<LanguageCode>(() => getStoredLanguage());
  const [isBusy, setIsBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeInvite, setActiveInvite] = useState<ActiveInviteState>(() => {
    const urlInviteId =
      typeof window !== 'undefined' ? parseInviteIdFromSearch(window.location.search) : null;
    return urlInviteId
      ? { status: 'loading', inviteId: urlInviteId, invite: null, errorMessage: null }
      : { status: 'idle', inviteId: null, invite: null, errorMessage: null };
  });

  const setTheme = useCallback((pref: ThemePreference) => {
    setThemeState(pref);
    saveStoredTheme(pref);
    applyThemeToDocument(pref);
  }, []);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    saveStoredLanguage(lang);
    applyLanguageToDocument(lang);
  }, []);

  const t = useCallback((key: TranslationKey) => translate(language, key), [language]);

  useEffect(() => {
    applyLanguageToDocument(language);
  }, [language]);

  useEffect(() => {
    if (language === 'en') return;
    const textsToPrefetch: string[] = [];
    if (organization) {
      if (organization.name) textsToPrefetch.push(organization.name);
      if (organization.address) textsToPrefetch.push(organization.address);
      if (organization.paymentInstructions) textsToPrefetch.push(organization.paymentInstructions);
    }
    if (user?.displayName) textsToPrefetch.push(user.displayName);
    for (const m of members) {
      if (m.displayName) textsToPrefetch.push(m.displayName);
    }
    for (const c of customers) {
      if (c.name) textsToPrefetch.push(c.name);
      if (c.company) textsToPrefetch.push(c.company);
      if (c.billingAddress) textsToPrefetch.push(c.billingAddress);
    }
    for (const b of bills) {
      if (b.customerName) textsToPrefetch.push(b.customerName);
      if (b.customerAddress) textsToPrefetch.push(b.customerAddress);
      if (b.paymentReceivedBy) textsToPrefetch.push(b.paymentReceivedBy);
      if (Array.isArray(b.payments)) {
        for (const p of b.payments) {
          if (p.receivedBy) textsToPrefetch.push(p.receivedBy);
        }
      }
      if (b.notes) textsToPrefetch.push(b.notes);
      for (const item of b.items) {
        if (item.description) textsToPrefetch.push(item.description);
      }
    }
    for (const cmp of complaints) {
      if (cmp.customerName) textsToPrefetch.push(cmp.customerName);
      if (cmp.customerAddress) textsToPrefetch.push(cmp.customerAddress);
      if (cmp.issueDescription) textsToPrefetch.push(cmp.issueDescription);
      if (cmp.workDone) textsToPrefetch.push(cmp.workDone);
      if (cmp.assignedTo) textsToPrefetch.push(cmp.assignedTo);
      if (cmp.partsUsed) {
        for (const p of cmp.partsUsed) {
          if (p.itemName) textsToPrefetch.push(p.itemName);
        }
      }
    }
    for (const inv of inventory) {
      if (inv.name) textsToPrefetch.push(inv.name);
      if (inv.notes) textsToPrefetch.push(inv.notes);
    }
    for (const rem of reminders) {
      if (rem.customerName) textsToPrefetch.push(rem.customerName);
      if (rem.subject) textsToPrefetch.push(rem.subject);
    }
    if (textsToPrefetch.length > 0) {
      prefetchDynamicTranslations(language, textsToPrefetch);
    }
  }, [language, organization, user?.displayName, members, customers, bills, complaints, inventory, reminders]);

  useEffect(() => {
    applyThemeToDocument(theme);
    if (theme !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyThemeToDocument('system');
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, [theme]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const clearToast = useCallback(() => {
    setToastMessage(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const stripInviteQueryParam = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
        changed = true;
      }
      if (url.searchParams.has('email')) {
        url.searchParams.delete('email');
        changed = true;
      }
      if (changed) {
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, document.title, nextUrl || '/');
      }
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const clearActiveInvite = useCallback(() => {
    stripInviteQueryParam();
    setActiveInvite({ status: 'idle', inviteId: null, invite: null, errorMessage: null });
  }, [stripInviteQueryParam]);

  // Auto-detect ?invite=<inviteId> on page load so AuthScreen can validate and pre-fill registration
  useEffect(() => {
    const inviteId = activeInvite.inviteId;
    if (!inviteId || activeInvite.status !== 'loading') return;
    let cancelled = false;

    const loadInvite = async () => {
      try {
        const snap = await getDoc(doc(db, 'orgInvites', inviteId));
        if (cancelled) return;
        if (!snap.exists()) {
          setActiveInvite({
            status: 'invalid',
            inviteId,
            invite: null,
            errorMessage:
              'This invitation link is invalid, expired, or was deleted. Ask your administrator to create a new invite link in Team & Settings.',
          });
          return;
        }
        const d = snap.data();
        const status = (d.status || 'pending') as 'pending' | 'accepted' | 'revoked';
        if (status === 'accepted') {
          setActiveInvite({
            status: 'invalid',
            inviteId,
            invite: null,
            errorMessage: 'This invitation has already been accepted. Sign in below with your account.',
          });
          return;
        }
        if (status !== 'pending') {
          setActiveInvite({
            status: 'invalid',
            inviteId,
            invite: null,
            errorMessage: 'This invitation link has been revoked. Contact your administrator for a new invite.',
          });
          return;
        }

        const parsedInvite: OrgInvite = {
          id: snap.id,
          orgId: String(d.orgId || ''),
          orgName: String(d.orgName || PRIMARY_ORG_NAME),
          email: String(d.email || '').trim().toLowerCase(),
          role: (d.role === 'admin' ? 'admin' : 'staff') as UserRole,
          permissions:
            d.permissions && typeof d.permissions === 'object'
              ? normalizePermissions(d.permissions as Partial<UserPermissions>)
              : undefined,
          status: 'pending',
          invitedBy: String(d.invitedBy || ''),
          createdAt: tsToIso(d.createdAt),
          updatedAt: tsToIso(d.updatedAt),
        };
        setActiveInvite({
          status: 'valid',
          inviteId,
          invite: parsedInvite,
          errorMessage: null,
        });
      } catch (err) {
        if (cancelled) return;
        setActiveInvite({
          status: 'invalid',
          inviteId,
          invite: null,
          errorMessage: formatWorkspaceBootstrapError(err),
        });
      }
    };

    void loadInvite();
    return () => {
      cancelled = true;
    };
  }, [activeInvite.inviteId, activeInvite.status]);

  const clearAllCachedErpState = useCallback(() => {
    setUser(null);
    setActiveOrgId(null);
    setOrganization(null);
    setMembers([]);
    setMembersLoaded(false);
    setSentInvites([]);
    setIncomingInvites([]);
    setCustomers([]);
    setBills([]);
    setReminders([]);
    setComplaints([]);
    setInventory([]);
    setRawStoneClients([]);
    setStoneTransactions([]);
    setToastMessage(null);
    purgeClientErpStorage();
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const bootstrapFirebaseWorkspace = useCallback(async (fbUser: User) => {
    const uid = fbUser.uid;
    const email = (fbUser.email || '').trim().toLowerCase();
    const displayName = (fbUser.displayName || email.split('@')[0] || 'Business Owner').slice(0, 120);

    const userRef = doc(db, 'users', uid);
    let orgIdToUse: string | null = null;
    let userSnapExists = false;
    let userActiveOrgId = '';
    let existingUserCreatedAt: Timestamp | null = null;

    try {
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        userSnapExists = true;
        const data = userSnap.data();
        if (data.createdAt instanceof Timestamp) {
          existingUserCreatedAt = data.createdAt;
        }
        const resolvedOrgId =
          typeof data.activeOrgId === 'string' && SCHEMA_LIMITS.idPattern.test(data.activeOrgId)
            ? data.activeOrgId
            : typeof data.orgId === 'string' && SCHEMA_LIMITS.idPattern.test(data.orgId)
              ? data.orgId
              : '';
        if (resolvedOrgId) {
          userActiveOrgId = resolvedOrgId;
          orgIdToUse = resolvedOrgId;
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    }

    // Primary owner bootstrap: automatically ensure smitkvegad@gmail.com has users/{uid}
    // (with orgId: org_mxlya76b_i5nlao, orgName: Priya Electricals, role: admin, full permissions),
    // organizations/org_mxlya76b_i5nlao, and admin membership in Firestore.
    if (isBootstrapAdminEmail(email)) {
      const orgRef = doc(db, 'organizations', PRIMARY_ORG_ID);
      const memberRef = doc(db, 'organizations', PRIMARY_ORG_ID, 'members', uid);

      let memberExists = false;
      let memberRole: string | undefined;
      let memberPermissions: unknown;
      let existingMemberJoinedAt: Timestamp | null = null;
      let existingMemberInviteId = '';
      let orgExists = false;

      try {
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
          memberExists = true;
          const mData = memberSnap.data();
          memberRole = typeof mData.role === 'string' ? mData.role : undefined;
          memberPermissions = mData.permissions;
          if (mData.joinedAt instanceof Timestamp) {
            existingMemberJoinedAt = mData.joinedAt;
          }
          if (typeof mData.inviteId === 'string') {
            existingMemberInviteId = mData.inviteId.slice(0, 128);
          }
        }
      } catch (err) {
        const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
        if (code !== 'permission-denied') {
          handleFirestoreError(err, OperationType.GET, `organizations/${PRIMARY_ORG_ID}/members/${uid}`);
        }
        // If member read was denied before membership exists, create admin member doc first so subsequent org read succeeds.
        try {
          await setDoc(memberRef, {
            ...buildAdminMemberPayload({ uid, orgId: PRIMARY_ORG_ID, email, displayName }),
            joinedAt: serverTimestamp(),
          });
          memberExists = true;
          memberRole = 'admin';
          memberPermissions = { ...FULL_ADMIN_PERMISSIONS };
        } catch (createMemberErr) {
          handleFirestoreError(
            createMemberErr,
            OperationType.CREATE,
            `organizations/${PRIMARY_ORG_ID}/members/${uid}`
          );
        }
      }

      try {
        const orgSnap = await getDoc(orgRef);
        orgExists = orgSnap.exists();
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `organizations/${PRIMARY_ORG_ID}`);
      }

      const plan = planPrimaryAdminBootstrap({
        orgExists,
        memberExists,
        memberRole,
        memberPermissions,
        userExists: userSnapExists,
        userActiveOrgId,
      });

      if (plan.createOrg || plan.createMember || plan.upgradeMemberToFullAdmin) {
        const orgMemberPath = plan.createOrg
          ? `organizations/${PRIMARY_ORG_ID}`
          : `organizations/${PRIMARY_ORG_ID}/members/${uid}`;
        try {
          const batch = writeBatch(db);
          if (plan.createOrg) {
            batch.set(orgRef, {
              ...buildPrimaryOrganizationPayload(uid),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          if (plan.createMember) {
            batch.set(memberRef, {
              ...buildAdminMemberPayload({ uid, orgId: PRIMARY_ORG_ID, email, displayName }),
              joinedAt: serverTimestamp(),
            });
          } else if (plan.upgradeMemberToFullAdmin) {
            batch.set(memberRef, {
              ...buildAdminMemberPayload({ uid, orgId: PRIMARY_ORG_ID, email, displayName }),
              inviteId: existingMemberInviteId,
              joinedAt: existingMemberJoinedAt || serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, orgMemberPath);
        }
      }

      if (plan.createUser || plan.updateUserActiveOrg) {
        const writeAdminUserProfile = async (includeExtendedUserFields: boolean) => {
          const createdAtValue = plan.createUser
            ? serverTimestamp()
            : existingUserCreatedAt || serverTimestamp();
          const userPayload = includeExtendedUserFields
            ? {
                ...buildBootstrapAdminUserPayload({ uid, email, displayName }),
                createdAt: createdAtValue,
                updatedAt: serverTimestamp(),
              }
            : {
                uid,
                email,
                displayName,
                activeOrgId: PRIMARY_ORG_ID,
                createdAt: createdAtValue,
                updatedAt: serverTimestamp(),
              };
          await setDoc(userRef, userPayload);
        };

        try {
          await writeAdminUserProfile(true);
        } catch (error) {
          const code =
            typeof error === 'object' && error !== null && 'code' in error
              ? String((error as { code?: unknown }).code || '')
              : '';
          if (code === 'permission-denied') {
            try {
              await writeAdminUserProfile(false);
            } catch (fallbackError) {
              handleFirestoreError(fallbackError, OperationType.WRITE, `users/${uid}`);
            }
          } else {
            handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
          }
        }
      }

      orgIdToUse = PRIMARY_ORG_ID;
    }

    const acceptPendingInviteAtomically = async (
      inviteDoc: {
        id: string;
        orgId: string;
        orgName: string;
        role: UserRole;
        permissions?: UserPermissions;
        hasPermissionsField: boolean;
      },
      hasExistingUserDoc: boolean
    ): Promise<string> => {
      const targetOrgId = inviteDoc.orgId;
      const batch = writeBatch(db);
      batch.update(doc(db, 'orgInvites', inviteDoc.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      const memberPayload: Record<string, unknown> = {
        uid,
        orgId: targetOrgId,
        email,
        displayName,
        role: inviteDoc.role,
        inviteId: inviteDoc.id,
        joinedAt: serverTimestamp(),
      };
      if (inviteDoc.hasPermissionsField && inviteDoc.permissions) {
        memberPayload.permissions = inviteDoc.permissions;
      }
      batch.set(doc(db, 'organizations', targetOrgId, 'members', uid), memberPayload);

      const invitedUserProfile = buildInvitedUserProfilePayload({
        uid,
        email,
        displayName,
        invite: {
          orgId: targetOrgId,
          orgName: inviteDoc.orgName,
          role: inviteDoc.role,
          permissions: inviteDoc.permissions,
        },
      });

      if (hasExistingUserDoc) {
        batch.update(userRef, {
          email,
          displayName,
          activeOrgId: invitedUserProfile.activeOrgId,
          orgId: invitedUserProfile.orgId,
          orgName: invitedUserProfile.orgName,
          role: invitedUserProfile.role,
          permissions: invitedUserProfile.permissions,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          ...invitedUserProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return targetOrgId;
    };

    // Priority 1: Direct ?invite=<inviteId> link opened by the newly registered or signed-in user
    const urlInviteId =
      typeof window !== 'undefined' ? parseInviteIdFromSearch(window.location.search) : null;
    if (urlInviteId && email) {
      try {
        const directInviteSnap = await getDoc(doc(db, 'orgInvites', urlInviteId));
        if (directInviteSnap.exists()) {
          const invData = directInviteSnap.data();
          const invitedEmail = String(invData.email || '').trim().toLowerCase();
          if (invData.status === 'pending') {
            if (invitedEmail === email) {
              const inviteRole: UserRole = invData.role === 'admin' ? 'admin' : 'staff';
              const hasPermsField = Boolean(invData.permissions && typeof invData.permissions === 'object');
              const parsedPerms = hasPermsField
                ? normalizePermissions(invData.permissions as Partial<UserPermissions>)
                : undefined;
              const targetOrgName = String(invData.orgName || PRIMARY_ORG_NAME);
              orgIdToUse = await acceptPendingInviteAtomically(
                {
                  id: directInviteSnap.id,
                  orgId: String(invData.orgId),
                  orgName: targetOrgName,
                  role: inviteRole,
                  permissions: parsedPerms,
                  hasPermissionsField: hasPermsField,
                },
                userSnapExists
              );
              userSnapExists = true;
              stripInviteQueryParam();
              setActiveInvite({ status: 'idle', inviteId: null, invite: null, errorMessage: null });
              showToast(`Joined ${targetOrgName} as ${formatInviteRoleLabel(inviteRole, parsedPerms)}.`);
            } else if (!orgIdToUse) {
              if (auth) {
                await fbSignOut(auth);
              }
              throw new Error(
                `This invitation was sent to ${invitedEmail}, but you signed in as ${email}. Please sign up or sign in with ${invitedEmail}.`
              );
            }
          }
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes('This invitation was sent to')) {
          throw error;
        }
        handleFirestoreError(error, OperationType.WRITE, `orgInvites/${urlInviteId}`);
      }
    }

    // Priority 2: Check if user has any other pending invite by email before creating a brand-new org
    if (!orgIdToUse && email) {
      try {
        const invitesQuery = query(
          collection(db, 'orgInvites'),
          where('email', '==', email),
          limit(10)
        );
        const inviteSnaps = await getDocs(invitesQuery);
        const pendingInviteDoc = inviteSnaps.docs.find((d) => d.data().status === 'pending');
        if (pendingInviteDoc) {
          const invData = pendingInviteDoc.data();
          const inviteRole: UserRole = invData.role === 'admin' ? 'admin' : 'staff';
          const hasPermsField = Boolean(invData.permissions && typeof invData.permissions === 'object');
          const parsedPerms = hasPermsField
            ? normalizePermissions(invData.permissions as Partial<UserPermissions>)
            : undefined;
          orgIdToUse = await acceptPendingInviteAtomically(
            {
              id: pendingInviteDoc.id,
              orgId: String(invData.orgId),
              orgName: String(invData.orgName || PRIMARY_ORG_NAME),
              role: inviteRole,
              permissions: parsedPerms,
              hasPermissionsField: hasPermsField,
            },
            userSnapExists
          );
          userSnapExists = true;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'orgInvites');
      }
    }

    // Otherwise bootstrap a fresh shared organization atomically
    if (!orgIdToUse) {
      const newOrgId = makeSafeId('org');
      const companyTitle = `${displayName.split(' ')[0]}'s Business`.slice(0, 120);
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'organizations', newOrgId), {
          name: companyTitle,
          taxId: '',
          currency: 'INR',
          defaultTaxRate: 0,
          defaultPaymentTermsDays: 15,
          invoicePrefix: '',
          headerMotto: DEFAULT_INVOICE_MOTTO,
          mobileNo: '',
          defaultDivision: DEFAULT_DIVISION,
          termsAndConditions: DEFAULT_TERMS_AND_CONDITIONS,
          address: '',
          paymentInstructions: '',
          reminderBeforeDays: 3,
          reminderAfterDays: 7,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'organizations', newOrgId, 'members', uid), {
          ...buildAdminMemberPayload({ uid, orgId: newOrgId, email, displayName }),
          joinedAt: serverTimestamp(),
        });
        batch.set(userRef, {
          uid,
          email,
          displayName,
          activeOrgId: newOrgId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        orgIdToUse = newOrgId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `organizations/${newOrgId}`);
      }
    }

    setUser({
      uid,
      email,
      displayName,
      photoURL: fbUser.photoURL,
    });
    setActiveOrgId(orgIdToUse);
    setMode('firebase');
  }, [showToast, stripInviteQueryParam]);

  // Auth readiness gate
  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      clearAllCachedErpState();
      setAuthError('Firebase Authentication is unavailable.');
      setMode('signed_out');
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setIsBusy(true);
        void bootstrapFirebaseWorkspace(fbUser)
          .catch((err) => {
            setAuthError(formatWorkspaceBootstrapError(err));
            clearAllCachedErpState();
            setMode('signed_out');
          })
          .finally(() => setIsBusy(false));
      } else {
        clearAllCachedErpState();
        setMode('signed_out');
      }
    });

    return () => unsubscribe();
  }, [bootstrapFirebaseWorkspace, clearAllCachedErpState]);

  const currentMember = useMemo(() => {
    if (!user) return null;
    return members.find((m) => m.uid === user.uid) || null;
  }, [members, user]);

  const currentUserRole: UserRole = useMemo(() => {
    if (!user) return 'staff';
    if (currentMember) return currentMember.role === 'admin' ? 'admin' : 'staff';
    if (isBootstrapAdminEmail(user.email)) return 'admin';
    return 'staff';
  }, [currentMember, user]);

  const currentUserPermissions: UserPermissions = useMemo(() => {
    if (!user) return { ...FULL_ADMIN_PERMISSIONS };
    return resolveMemberPermissions(currentUserRole, currentMember?.permissions);
  }, [currentMember, currentUserRole, user]);

  const collectionReadAccess = useMemo(
    () => getCollectionReadAccess(currentUserRole, currentUserPermissions),
    [currentUserRole, currentUserPermissions]
  );

  // Core Firestore subscriptions (organization metadata, members, invites)
  useEffect(() => {
    if (mode !== 'firebase' || !activeOrgId || !user) return;
    setMembersLoaded(false);

    const orgPath = `organizations/${activeOrgId}`;
    const unsubOrg = onSnapshot(
      doc(db, 'organizations', activeOrgId),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setOrganization({
            id: snap.id,
            name: String(d.name || 'My Business'),
            taxId: String(d.taxId || ''),
            currency: (d.currency || 'INR') as CurrencyCode,
            defaultTaxRate: Number(d.defaultTaxRate ?? 0),
            defaultPaymentTermsDays: Number(d.defaultPaymentTermsDays ?? 15),
            invoicePrefix: String(d.invoicePrefix ?? ''),
            headerMotto: typeof d.headerMotto === 'string' ? d.headerMotto : DEFAULT_INVOICE_MOTTO,
            mobileNo: String(d.mobileNo || ''),
            defaultDivision: String(d.defaultDivision || DEFAULT_DIVISION),
            termsAndConditions:
              typeof d.termsAndConditions === 'string'
                ? d.termsAndConditions
                : DEFAULT_TERMS_AND_CONDITIONS,
            address: String(d.address || ''),
            paymentInstructions: String(d.paymentInstructions || ''),
            reminderBeforeDays: Number(d.reminderBeforeDays ?? 3),
            reminderAfterDays: Number(d.reminderAfterDays ?? 7),
            ownerId: String(d.ownerId || ''),
            createdAt: tsToIso(d.createdAt),
            updatedAt: tsToIso(d.updatedAt),
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, orgPath)
    );

    const membersPath = `${orgPath}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, 'organizations', activeOrgId, 'members'), where('orgId', '==', activeOrgId), limit(50)),
      (snap) => {
        setMembers(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            const role: UserRole = d.role === 'admin' ? 'admin' : 'staff';
            return {
              uid: String(d.uid || docSnap.id),
              orgId: String(d.orgId || activeOrgId),
              email: String(d.email || ''),
              displayName: String(d.displayName || ''),
              role,
              permissions:
                d.permissions && typeof d.permissions === 'object'
                  ? normalizePermissions(d.permissions as Partial<UserPermissions>)
                  : undefined,
              inviteId: String(d.inviteId || ''),
              joinedAt: tsToIso(d.joinedAt),
            };
          })
        );
        setMembersLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, membersPath)
    );

    const unsubSentInvites = onSnapshot(
      query(collection(db, 'orgInvites'), where('invitedBy', '==', user.uid), limit(50)),
      (snap) => {
        setSentInvites(
          snap.docs
            .map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                orgId: String(d.orgId || ''),
                orgName: String(d.orgName || ''),
                email: String(d.email || ''),
                role: (d.role === 'admin' ? 'admin' : 'staff') as UserRole,
                permissions:
                  d.permissions && typeof d.permissions === 'object'
                    ? normalizePermissions(d.permissions as Partial<UserPermissions>)
                    : undefined,
                status: (d.status || 'pending') as 'pending' | 'accepted' | 'revoked',
                invitedBy: String(d.invitedBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            })
            .filter((i) => i.orgId === activeOrgId)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orgInvites')
    );

    const unsubIncomingInvites = user.email
      ? onSnapshot(
          query(collection(db, 'orgInvites'), where('email', '==', user.email.toLowerCase()), limit(20)),
          (snap) => {
            setIncomingInvites(
              snap.docs
                .map((docSnap) => {
                  const d = docSnap.data();
                  return {
                    id: docSnap.id,
                    orgId: String(d.orgId || ''),
                    orgName: String(d.orgName || ''),
                    email: String(d.email || ''),
                    role: (d.role === 'admin' ? 'admin' : 'staff') as UserRole,
                    permissions:
                      d.permissions && typeof d.permissions === 'object'
                        ? normalizePermissions(d.permissions as Partial<UserPermissions>)
                        : undefined,
                    status: (d.status || 'pending') as 'pending' | 'accepted' | 'revoked',
                    invitedBy: String(d.invitedBy || ''),
                    createdAt: tsToIso(d.createdAt),
                    updatedAt: tsToIso(d.updatedAt),
                  };
                })
                .filter((i) => i.status === 'pending' && i.orgId !== activeOrgId)
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'orgInvites')
        )
      : () => {};

    return () => {
      unsubOrg();
      unsubMembers();
      unsubSentInvites();
      unsubIncomingInvites();
    };
  }, [mode, activeOrgId, user]);

  // Permission-gated Firestore subscriptions (only subscribe to collections the user is authorized to read)
  useEffect(() => {
    if (mode !== 'firebase' || !activeOrgId || !user || !membersLoaded) return;

    const orgPath = `organizations/${activeOrgId}`;
    const unsubs: Array<() => void> = [];

    if (collectionReadAccess.canReadCustomers) {
      const customersPath = `${orgPath}/customers`;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'organizations', activeOrgId, 'customers'), where('orgId', '==', activeOrgId), limit(100)),
          (snap) => {
            const list = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                name: String(d.name || ''),
                company: String(d.company || ''),
                email: String(d.email || ''),
                phone: String(d.phone || ''),
                billingAddress: String(d.billingAddress || ''),
                taxId: String(d.taxId || ''),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            list.sort((a, b) => a.name.localeCompare(b.name));
            setCustomers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, customersPath)
        )
      );
    } else {
      setCustomers([]);
    }

    if (collectionReadAccess.canReadBills) {
      const billsPath = `${orgPath}/bills`;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'organizations', activeOrgId, 'bills'), where('orgId', '==', activeOrgId), limit(100)),
          (snap) => {
            const list = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                billNumber: String(d.billNumber || ''),
                customerId: String(d.customerId || ''),
                customerName: String(d.customerName || ''),
                customerEmail: String(d.customerEmail || ''),
                customerPhone: String(d.customerPhone || ''),
                customerAddress: String(d.customerAddress || ''),
                division: String(d.division || ''),
                currency: (d.currency || 'INR') as CurrencyCode,
                issueDate: String(d.issueDate || getTodayIsoDate()),
                dueDate: String(d.dueDate || getTodayIsoDate()),
                paymentTerms: String(d.paymentTerms || 'Net 15'),
                items: Array.isArray(d.items) ? (d.items as BillLineItem[]) : [],
                subtotal: Number(d.subtotal ?? 0),
                discountType: (d.discountType === 'percent' ? 'percent' : 'fixed') as DiscountType,
                discountValue: Number(d.discountValue ?? 0),
                discountAmount: Number(d.discountAmount ?? 0),
                taxRate: Number(d.taxRate ?? 0),
                taxAmount: Number(d.taxAmount ?? 0),
                previousPendingAmount: Number(d.previousPendingAmount ?? 0),
                previousPendingBillIds: Array.isArray(d.previousPendingBillIds)
                  ? (d.previousPendingBillIds as string[])
                  : [],
                previousPendingBillNumbers: String(d.previousPendingBillNumbers || ''),
                totalAmount: Number(d.totalAmount ?? 0),
                amountPaid: Number(d.amountPaid ?? 0),
                balanceDue: Number(d.balanceDue ?? 0),
                status: (d.status || 'issued') as BillStatus,
                paymentReceivedBy: String(d.paymentReceivedBy || ''),
                paymentMethod: normalizePaymentMethod(d.paymentMethod),
                payments: Array.isArray(d.payments) ? (d.payments as BillPaymentRecord[]) : [],
                notes: String(d.notes || ''),
                reminderCount: Number(d.reminderCount ?? 0),
                lastReminderAt: String(d.lastReminderAt || ''),
                nextReminderDate: String(d.nextReminderDate || ''),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setBills(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, billsPath)
        )
      );
    } else {
      setBills([]);
    }

    if (collectionReadAccess.canReadReminders) {
      const remindersPath = `${orgPath}/reminders`;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'organizations', activeOrgId, 'reminders'), where('orgId', '==', activeOrgId), limit(100)),
          (snap) => {
            const list = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                billId: String(d.billId || ''),
                billNumber: String(d.billNumber || ''),
                customerId: String(d.customerId || ''),
                customerName: String(d.customerName || ''),
                customerEmail: String(d.customerEmail || ''),
                channel: (d.channel || 'email') as ReminderChannel,
                tone: (d.tone || 'friendly') as ReminderTone,
                subject: String(d.subject || ''),
                message: String(d.message || ''),
                status: (d.status || 'sent') as ReminderStatus,
                scheduledFor: String(d.scheduledFor || ''),
                sentAt: String(d.sentAt || ''),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setReminders(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, remindersPath)
        )
      );
    } else {
      setReminders([]);
    }

    if (collectionReadAccess.canReadComplaints) {
      const complaintsPath = `${orgPath}/complaints`;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'organizations', activeOrgId, 'complaints'), where('orgId', '==', activeOrgId), limit(100)),
          (snap) => {
            const list = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                complaintNumber: String(d.complaintNumber || ''),
                customerId: String(d.customerId || ''),
                customerName: String(d.customerName || ''),
                customerPhone: String(d.customerPhone || ''),
                customerAddress: String(d.customerAddress || ''),
                division: String(d.division || ''),
                issueDescription: String(d.issueDescription || ''),
                reportedDate: String(d.reportedDate || getTodayIsoDate()),
                status: (d.status || 'open') as ComplaintStatus,
                assignedTo: String(d.assignedTo || ''),
                workDone: String(d.workDone || ''),
                partsUsed: Array.isArray(d.partsUsed) ? (d.partsUsed as ComplaintPartUsed[]) : [],
                amountReceived: Number(d.amountReceived ?? 0),
                currency: (d.currency || 'INR') as CurrencyCode,
                closedDate: String(d.closedDate || ''),
                closedBy: String(d.closedBy || ''),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setComplaints(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, complaintsPath)
        )
      );
    } else {
      setComplaints([]);
    }

    if (collectionReadAccess.canReadInventory) {
      const inventoryPath = `${orgPath}/inventory`;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'organizations', activeOrgId, 'inventory'), where('orgId', '==', activeOrgId), limit(200)),
          (snap) => {
            const list = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                name: String(d.name || ''),
                sku: String(d.sku || ''),
                category: String(d.category || ''),
                unit: String(d.unit || 'pcs'),
                unitPrice: Number(d.unitPrice ?? 0),
                quantity: Number(d.quantity ?? 0),
                lowStockThreshold: Number(d.lowStockThreshold ?? 0),
                currency: (d.currency || 'INR') as CurrencyCode,
                notes: String(d.notes || ''),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            list.sort((a, b) => a.name.localeCompare(b.name));
            setInventory(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, inventoryPath)
        )
      );
    } else {
      setInventory([]);
    }

    if (collectionReadAccess.canReadStone) {
      const stoneClientsPath = `${orgPath}/stoneClients`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'organizations', activeOrgId, 'stoneClients'),
            where('orgId', '==', activeOrgId),
            limit(200)
          ),
          (snap) => {
            const list: StoneClient[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              const clientType: StoneClientType =
                d.clientType === 'customer' || d.clientType === 'supplier' ? d.clientType : 'both';
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                name: String(d.name || ''),
                company: String(d.company || ''),
                code: String(d.code || ''),
                clientType,
                phone: String(d.phone || ''),
                notes: String(d.notes || ''),
                isFixed: Boolean(d.isFixed),
                openingBalance: Math.max(0, Number(d.openingBalance) || 0),
                openingBalanceType:
                  d.openingBalanceType === 'payable' ? 'payable' : 'receivable',
                openingSales: Math.max(0, Number(d.openingSales) || 0),
                openingPurchases: Math.max(0, Number(d.openingPurchases) || 0),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            setRawStoneClients(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, stoneClientsPath)
        )
      );

      const stoneTxPath = `${orgPath}/stoneTransactions`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'organizations', activeOrgId, 'stoneTransactions'),
            where('orgId', '==', activeOrgId),
            limit(500)
          ),
          (snap) => {
            const list: StoneTransaction[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              const type: StoneTransactionType = d.type === 'purchase' ? 'purchase' : 'sale';
              const paymentStatus: StonePaymentStatus =
                d.paymentStatus === 'partial' || d.paymentStatus === 'unpaid'
                  ? d.paymentStatus
                  : 'paid';
              return {
                id: docSnap.id,
                orgId: String(d.orgId || activeOrgId),
                clientId: String(d.clientId || ''),
                clientName: String(d.clientName || ''),
                clientCompany: String(d.clientCompany || ''),
                clientCode: String(d.clientCode || ''),
                type,
                date: String(d.date || getTodayIsoDate()),
                quantity: Number(d.quantity ?? 0),
                unit: String(d.unit || 'pcs'),
                rate: Number(d.rate ?? 0),
                totalAmount: Number(d.totalAmount ?? 0),
                paymentStatus,
                amountPaid: Number(d.amountPaid ?? 0),
                notes: String(d.notes || ''),
                createdBy: String(d.createdBy || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            list.sort((a, b) => {
              const dateCmp = b.date.localeCompare(a.date);
              if (dateCmp !== 0) return dateCmp;
              return (b.createdAt || '').localeCompare(a.createdAt || '');
            });
            setStoneTransactions(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, stoneTxPath)
        )
      );
    } else {
      setRawStoneClients([]);
      setStoneTransactions([]);
    }

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [
    mode,
    activeOrgId,
    user,
    membersLoaded,
    collectionReadAccess.canReadCustomers,
    collectionReadAccess.canReadBills,
    collectionReadAccess.canReadReminders,
    collectionReadAccess.canReadComplaints,
    collectionReadAccess.canReadInventory,
    collectionReadAccess.canReadStone,
  ]);

  const signInWithEmail = useCallback(async (rawEmail: string, password: string) => {
    if (!auth || !isFirebaseConfigured) {
      setAuthError('Firebase Authentication is unavailable.');
      return;
    }

    const email = sanitizeText(rawEmail, SCHEMA_LIMITS.emailMax).toLowerCase();
    if (!email || !password) {
      setAuthError('Enter both your email address and password to sign in.');
      return;
    }

    setAuthError(null);
    setIsBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      clearLoginRateLimit();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      setIsBusy(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (rawEmail: string, password: string) => {
      if (!auth || !isFirebaseConfigured) {
        setAuthError('Firebase Authentication is unavailable.');
        return;
      }
      if (activeInvite.status !== 'valid' || !activeInvite.invite) {
        setAuthError('Account creation is only available through an invitation link from your administrator.');
        return;
      }

      const email = sanitizeText(activeInvite.invite.email || rawEmail, SCHEMA_LIMITS.emailMax).toLowerCase();
      if (!email || !password) {
        setAuthError('Enter both your email address and password to create an account.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters long.');
        return;
      }

      setAuthError(null);
      setIsBusy(true);
      try {
        await createUserWithEmailAndPassword(auth, email, password);
        clearLoginRateLimit();
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'auth/email-already-in-use') {
          try {
            await signInWithEmailAndPassword(auth, email, password);
            clearLoginRateLimit();
            return;
          } catch (signInErr) {
            setAuthError(formatFirebaseAuthError(signInErr));
            setIsBusy(false);
            return;
          }
        }
        setAuthError(formatFirebaseAuthError(err));
        setIsBusy(false);
      }
    },
    [activeInvite.invite, activeInvite.status]
  );

  const sendPasswordReset = useCallback(
    async (rawEmail: string): Promise<{ ok: boolean; message?: string }> => {
      if (!auth || !isFirebaseConfigured) {
        setAuthError('Firebase Authentication is unavailable.');
        return { ok: false };
      }

      const email = sanitizeText(rawEmail, SCHEMA_LIMITS.emailMax).trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setAuthError('Enter a valid email address to reset your password.');
        return { ok: false };
      }

      setAuthError(null);
      setIsBusy(true);
      try {
        await sendPasswordResetEmail(auth, email);
        return {
          ok: true,
          message: `If ${email} matches a registered account, a password reset link has been sent. Open the link in your inbox to set a new password.`,
        };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'auth/user-not-found') {
          setAuthError(
            'No registered account matches this email ID (auth/user-not-found). Only a matching registered email can change its password.'
          );
        } else {
          setAuthError(formatFirebaseAuthError(err));
        }
        return { ok: false };
      } finally {
        setIsBusy(false);
      }
    },
    []
  );

  const signOut = useCallback(async () => {
    try {
      if (mode === 'firebase' && auth) {
        await fbSignOut(auth);
      }
    } finally {
      clearAllCachedErpState();
      setAuthError(null);
      setMode('signed_out');
    }
  }, [clearAllCachedErpState, mode]);

  const createCustomer = useCallback(
    async (payload: CreateCustomerPayload): Promise<Customer> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const customerId = makeSafeId('cust');
      const clean = {
        orgId: activeOrgId,
        name: sanitizeText(payload.name, SCHEMA_LIMITS.customerNameMax),
        company: sanitizeText(payload.company, SCHEMA_LIMITS.companyMax),
        email: sanitizeText(payload.email, SCHEMA_LIMITS.emailMax),
        phone: sanitizeText(payload.phone, SCHEMA_LIMITS.phoneMax),
        billingAddress: sanitizeText(payload.billingAddress, SCHEMA_LIMITS.addressMax),
        taxId: sanitizeText(payload.taxId, SCHEMA_LIMITS.taxIdMax),
        createdBy: user.uid,
      };

      const nowIso = new Date().toISOString();
      const customerObj: Customer = { id: customerId, ...clean, createdAt: nowIso, updatedAt: nowIso };

      const path = `organizations/${activeOrgId}/customers/${customerId}`;
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'customers', customerId), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Customer "${clean.name}" saved to shared database.`);
        return customerObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, user, showToast]
  );

  const updateCustomer = useCallback(
    async (customerId: string, payload: CreateCustomerPayload): Promise<void> => {
      if (!activeOrgId) throw new Error('Workspace not ready.');
      const patch = {
        name: sanitizeText(payload.name, SCHEMA_LIMITS.customerNameMax),
        company: sanitizeText(payload.company, SCHEMA_LIMITS.companyMax),
        email: sanitizeText(payload.email, SCHEMA_LIMITS.emailMax),
        phone: sanitizeText(payload.phone, SCHEMA_LIMITS.phoneMax),
        billingAddress: sanitizeText(payload.billingAddress, SCHEMA_LIMITS.addressMax),
        taxId: sanitizeText(payload.taxId, SCHEMA_LIMITS.taxIdMax),
      };

      const path = `organizations/${activeOrgId}/customers/${customerId}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'customers', customerId), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        showToast(`Updated customer "${patch.name}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const createBill = useCallback(
    async (payload: CreateBillPayload): Promise<Bill> => {
      if (!activeOrgId || !user || !organization) throw new Error('Workspace not ready.');
      const billId = makeSafeId('bill');
      const cleanPrevPendingAmount = roundCurrency(
        Math.min(1_000_000_000, Math.max(0, Number(payload.previousPendingAmount) || 0))
      );
      const cleanPrevPendingBillIds =
        cleanPrevPendingAmount > 0 && Array.isArray(payload.previousPendingBillIds)
          ? payload.previousPendingBillIds
              .filter((id) => typeof id === 'string' && SCHEMA_LIMITS.idPattern.test(id))
              .map((id) => id.slice(0, 128))
              .slice(0, SCHEMA_LIMITS.maxCarriedBillIds)
          : [];
      const cleanPrevPendingBillNumbers =
        cleanPrevPendingAmount > 0
          ? sanitizeText(payload.previousPendingBillNumbers, SCHEMA_LIMITS.previousPendingBillNumbersMax)
          : '';

      const calc = calculateBillTotals(
        payload.items,
        payload.discountType,
        payload.discountValue,
        payload.taxRate,
        0,
        cleanPrevPendingAmount
      );

      const nextReminderDate =
        payload.status === 'issued'
          ? addDaysToIsoDate(payload.dueDate, -Math.max(0, organization.reminderBeforeDays))
          : '';

      const sanitizedItems = attachInventoryIdsToBillItems(
        calc.items.map((item) => ({
          ...item,
          sku: sanitizeText(item.sku, 40),
          description: sanitizeText(item.description, 200),
        })),
        inventory
      );

      const cleanDoc = {
        orgId: activeOrgId,
        billNumber: sanitizeText(payload.billNumber, SCHEMA_LIMITS.billNumberMax),
        customerId: payload.customerId,
        customerName: sanitizeText(payload.customerName, SCHEMA_LIMITS.customerNameMax),
        customerEmail: sanitizeText(payload.customerEmail, SCHEMA_LIMITS.emailMax),
        customerPhone: sanitizeText(payload.customerPhone, SCHEMA_LIMITS.phoneMax),
        customerAddress: sanitizeText(payload.customerAddress, SCHEMA_LIMITS.addressMax),
        division: sanitizeText(payload.division, SCHEMA_LIMITS.divisionMax),
        currency: payload.currency,
        issueDate: payload.issueDate,
        dueDate: payload.dueDate,
        paymentTerms: sanitizeText(payload.paymentTerms, SCHEMA_LIMITS.paymentTermsMax),
        items: sanitizedItems,
        subtotal: calc.subtotal,
        discountType: payload.discountType,
        discountValue: Number(payload.discountValue) || 0,
        discountAmount: calc.discountAmount,
        taxRate: Number(payload.taxRate) || 0,
        taxAmount: calc.taxAmount,
        previousPendingAmount: calc.previousPendingAmount,
        previousPendingBillIds: cleanPrevPendingBillIds,
        previousPendingBillNumbers: cleanPrevPendingBillNumbers,
        totalAmount: calc.totalAmount,
        amountPaid: 0,
        balanceDue: calc.balanceDue,
        status: payload.status as BillStatus,
        paymentReceivedBy: sanitizeText(payload.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax),
        paymentMethod: normalizePaymentMethod(payload.paymentMethod),
        payments: [] as BillPaymentRecord[],
        notes: sanitizeMultilineText(payload.notes, SCHEMA_LIMITS.notesMax),
        reminderCount: 0,
        lastReminderAt: '',
        nextReminderDate,
        createdBy: user.uid,
      };

      const nowIso = new Date().toISOString();
      const billObj: Bill = { id: billId, ...cleanDoc, createdAt: nowIso, updatedAt: nowIso };
      const invDeltas = computeBillInventoryDeltas(null, billObj, inventory);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix =
        changedItems.length > 0
          ? ` Inventory auto-updated (${changedItems.length} item${changedItems.length === 1 ? '' : 's'}).`
          : '';

      const path = `organizations/${activeOrgId}/bills/${billId}`;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'organizations', activeOrgId, 'bills', billId), {
          ...cleanDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(
          payload.status === 'issued'
            ? `Bill ${cleanDoc.billNumber} issued to shared ledger.${invSuffix}`
            : `Draft ${cleanDoc.billNumber} saved.`
        );
        return billObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, user, organization, inventory, showToast]
  );

  const updateBill = useCallback(
    async (existingBill: Bill, payload: CreateBillPayload): Promise<Bill> => {
      if (!activeOrgId || !organization) throw new Error('Workspace not ready.');
      const cleanPrevPendingAmount =
        payload.previousPendingAmount !== undefined
          ? roundCurrency(Math.min(1_000_000_000, Math.max(0, Number(payload.previousPendingAmount) || 0)))
          : roundCurrency(Math.max(0, Number(existingBill.previousPendingAmount) || 0));
      const cleanPrevPendingBillIds =
        cleanPrevPendingAmount > 0
          ? (payload.previousPendingBillIds !== undefined
              ? payload.previousPendingBillIds
              : existingBill.previousPendingBillIds || []
            )
              .filter((id) => typeof id === 'string' && SCHEMA_LIMITS.idPattern.test(id) && id !== existingBill.id)
              .map((id) => id.slice(0, 128))
              .slice(0, SCHEMA_LIMITS.maxCarriedBillIds)
          : [];
      const cleanPrevPendingBillNumbers =
        cleanPrevPendingAmount > 0
          ? sanitizeText(
              payload.previousPendingBillNumbers !== undefined
                ? payload.previousPendingBillNumbers
                : existingBill.previousPendingBillNumbers,
              SCHEMA_LIMITS.previousPendingBillNumbersMax
            )
          : '';

      const sanitizedPayments: BillPaymentRecord[] | undefined =
        payload.payments !== undefined
          ? payload.payments
              .slice(0, SCHEMA_LIMITS.maxPayments)
              .filter((p) => p && Number.isFinite(Number(p.amount)) && Number(p.amount) > 0)
              .map((p, idx) => ({
                id:
                  typeof p.id === 'string' && p.id.trim()
                    ? p.id.trim().slice(0, 128)
                    : makeSafeId(`pay_${idx + 1}`),
                amount: roundCurrency(Math.max(0, Number(p.amount) || 0)),
                date:
                  typeof p.date === 'string' && SCHEMA_LIMITS.datePattern.test(p.date)
                    ? p.date
                    : SCHEMA_LIMITS.datePattern.test(payload.issueDate)
                      ? payload.issueDate
                      : getTodayIsoDate(),
                receivedBy: sanitizeText(p.receivedBy, SCHEMA_LIMITS.paymentReceivedByMax),
                paymentMethod: normalizePaymentMethod(p.paymentMethod),
              }))
          : undefined;

      const requestedAmountPaid =
        payload.amountPaid !== undefined && Number.isFinite(Number(payload.amountPaid))
          ? Math.max(0, Number(payload.amountPaid))
          : sanitizedPayments !== undefined
            ? roundCurrency(sanitizedPayments.reduce((sum, p) => sum + p.amount, 0))
            : existingBill.amountPaid;

      const calc = calculateBillTotals(
        payload.items,
        payload.discountType,
        payload.discountValue,
        payload.taxRate,
        requestedAmountPaid,
        cleanPrevPendingAmount
      );

      let nextStatus: BillStatus = payload.status;
      if (payload.status === 'void') {
        nextStatus = 'void';
      } else if (payload.status === 'draft' && calc.amountPaid === 0) {
        nextStatus = 'draft';
      } else if (calc.balanceDue <= 0 && calc.totalAmount > 0 && calc.amountPaid >= calc.totalAmount) {
        nextStatus = 'paid';
      } else if (calc.amountPaid > 0) {
        nextStatus = 'partially_paid';
      } else if (payload.status === 'paid' && calc.totalAmount === 0) {
        nextStatus = 'paid';
      } else {
        nextStatus = 'issued';
      }

      const nextReminderDate =
        nextStatus === 'issued' || nextStatus === 'partially_paid'
          ? (payload.nextReminderDate !== undefined
              ? payload.nextReminderDate
              : existingBill.nextReminderDate) ||
            addDaysToIsoDate(payload.dueDate, -Math.max(0, organization.reminderBeforeDays))
          : '';

      const sanitizedItems = attachInventoryIdsToBillItems(
        calc.items.map((item) => ({
          ...item,
          sku: sanitizeText(item.sku, 40),
          description: sanitizeText(item.description, 200),
        })),
        inventory
      );

      const patch = {
        billNumber: sanitizeText(payload.billNumber, SCHEMA_LIMITS.billNumberMax),
        customerId: payload.customerId,
        customerName: sanitizeText(payload.customerName, SCHEMA_LIMITS.customerNameMax),
        customerEmail: sanitizeText(payload.customerEmail, SCHEMA_LIMITS.emailMax),
        customerPhone: sanitizeText(payload.customerPhone, SCHEMA_LIMITS.phoneMax),
        customerAddress: sanitizeText(payload.customerAddress, SCHEMA_LIMITS.addressMax),
        division: sanitizeText(payload.division, SCHEMA_LIMITS.divisionMax),
        currency: payload.currency,
        issueDate: payload.issueDate,
        dueDate: payload.dueDate,
        paymentTerms: sanitizeText(payload.paymentTerms, SCHEMA_LIMITS.paymentTermsMax),
        items: sanitizedItems,
        subtotal: calc.subtotal,
        discountType: payload.discountType,
        discountValue: Number(payload.discountValue) || 0,
        discountAmount: calc.discountAmount,
        taxRate: Number(payload.taxRate) || 0,
        taxAmount: calc.taxAmount,
        previousPendingAmount: calc.previousPendingAmount,
        previousPendingBillIds: cleanPrevPendingBillIds,
        previousPendingBillNumbers: cleanPrevPendingBillNumbers,
        totalAmount: calc.totalAmount,
        amountPaid: calc.amountPaid,
        balanceDue: calc.balanceDue,
        status: nextStatus,
        paymentReceivedBy:
          payload.paymentReceivedBy !== undefined
            ? sanitizeText(payload.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax)
            : sanitizeText(existingBill.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax),
        paymentMethod:
          payload.paymentMethod !== undefined
            ? normalizePaymentMethod(payload.paymentMethod)
            : normalizePaymentMethod(existingBill.paymentMethod),
        ...(sanitizedPayments !== undefined ? { payments: sanitizedPayments } : {}),
        notes: sanitizeMultilineText(payload.notes, SCHEMA_LIMITS.notesMax),
        nextReminderDate,
      };

      const nowIso = new Date().toISOString();
      const updatedObj: Bill = {
        ...existingBill,
        ...patch,
        updatedAt: nowIso,
      };

      const invDeltas = computeBillInventoryDeltas(existingBill, updatedObj, inventory);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix = changedItems.length > 0 ? ' Inventory synced.' : '';

      const path = `organizations/${activeOrgId}/bills/${existingBill.id}`;
      try {
        if (changedItems.length === 0) {
          await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', existingBill.id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        } else {
          const batch = writeBatch(db);
          batch.update(doc(db, 'organizations', activeOrgId, 'bills', existingBill.id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
          for (const change of changedItems) {
            batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
              quantity: change.nextQuantity,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
        showToast(`Bill ${patch.billNumber} updated in shared ledger.${invSuffix}`);
        return updatedObj;
      } catch (err) {
        let diag = '';
        const errCode =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errCode === 'permission-denied' || errMsg.toLowerCase().includes('insufficient permissions')) {
          const parts: string[] = [];
          parts.push(`ev=${String(auth?.currentUser?.emailVerified)}|prov=${auth?.currentUser?.providerData?.map((p) => p.providerId).join(',') || 'none'}`);
          try {
            if (user?.uid) {
              const mSnap = await getDoc(doc(db, 'organizations', activeOrgId, 'members', user.uid));
              if (mSnap.exists()) {
                const md = mSnap.data();
                const perms = md.permissions;
                const permsKind =
                  !('permissions' in md)
                    ? 'missing'
                    : perms === null
                      ? 'null'
                      : typeof perms === 'object'
                        ? `map(bills=${JSON.stringify((perms as Record<string, unknown>).bills)},inv=${JSON.stringify((perms as Record<string, unknown>).inventory)})`
                        : typeof perms;
                parts.push(
                  `m=exists(role=${JSON.stringify(md.role)},uidOk=${String(md.uid === user.uid)},orgOk=${String(md.orgId === activeOrgId)},p=${permsKind})`
                );
              } else {
                parts.push(`m=MISSING(${user.uid})`);
              }
            }
          } catch (mErr) {
            parts.push(`mErr=${mErr instanceof Error ? mErr.message : String(mErr)}`);
          }
          try {
            const bSnap = await getDoc(doc(db, 'organizations', activeOrgId, 'bills', existingBill.id));
            if (bSnap.exists()) {
              const bd = bSnap.data();
              const merged: Record<string, unknown> = { ...bd, ...patch };
              const bad: string[] = [];
              const numOk = (v: unknown, max = 1_000_000_000) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
              const strMax = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
              const strReq = (v: unknown, max: number) => typeof v === 'string' && v.length >= 1 && v.length <= max;
              if (merged.orgId !== activeOrgId || typeof merged.orgId !== 'string' || !SCHEMA_LIMITS.idPattern.test(merged.orgId)) bad.push(`orgId`);
              if (!strReq(merged.billNumber, 40)) bad.push(`billNumber:${typeof merged.billNumber}`);
              if (typeof merged.customerId !== 'string' || !SCHEMA_LIMITS.idPattern.test(merged.customerId)) bad.push(`customerId:${String(merged.customerId)}`);
              if (!strReq(merged.customerName, 120)) bad.push(`customerName:${typeof merged.customerName}`);
              if (!strMax(merged.customerEmail, 254)) bad.push(`customerEmail:${typeof merged.customerEmail}`);
              if (!strMax(merged.customerPhone, 120)) bad.push(`customerPhone:${typeof merged.customerPhone}`);
              if (!strMax(merged.customerAddress, 300)) bad.push(`customerAddress:${typeof merged.customerAddress}`);
              if (!strMax(merged.division, 80)) bad.push(`division:${typeof merged.division}`);
              if (typeof merged.currency !== 'string' || !['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'].includes(merged.currency)) bad.push(`currency:${JSON.stringify(merged.currency)}`);
              if (typeof merged.issueDate !== 'string' || !SCHEMA_LIMITS.datePattern.test(merged.issueDate)) bad.push(`issueDate:${String(merged.issueDate)}`);
              if (typeof merged.dueDate !== 'string' || !SCHEMA_LIMITS.datePattern.test(merged.dueDate)) bad.push(`dueDate:${String(merged.dueDate)}`);
              if (!strMax(merged.paymentTerms, 40)) bad.push(`paymentTerms:${typeof merged.paymentTerms}`);
              if (!Array.isArray(merged.items) || merged.items.length < 1 || merged.items.length > 50 || typeof merged.items[0] !== 'object' || merged.items[0] === null) bad.push(`items:${typeof merged.items}`);
              if (!numOk(merged.subtotal)) bad.push(`subtotal:${String(merged.subtotal)}`);
              if (typeof merged.discountType !== 'string' || !['fixed', 'percent'].includes(merged.discountType)) bad.push(`discountType:${JSON.stringify(merged.discountType)}`);
              if (!numOk(merged.discountValue)) bad.push(`discountValue:${String(merged.discountValue)}`);
              if (!numOk(merged.discountAmount)) bad.push(`discountAmount:${String(merged.discountAmount)}`);
              if (!numOk(merged.taxRate, 100)) bad.push(`taxRate:${String(merged.taxRate)}`);
              if (!numOk(merged.taxAmount)) bad.push(`taxAmount:${String(merged.taxAmount)}`);
              if ('previousPendingAmount' in merged && !numOk(merged.previousPendingAmount)) bad.push(`prevAmt:${String(merged.previousPendingAmount)}`);
              if ('previousPendingBillIds' in merged && (!Array.isArray(merged.previousPendingBillIds) || merged.previousPendingBillIds.length > 50 || (merged.previousPendingBillIds.length > 0 && (typeof merged.previousPendingBillIds[0] !== 'string' || !SCHEMA_LIMITS.idPattern.test(merged.previousPendingBillIds[0]))))) bad.push(`prevIds`);
              if ('previousPendingBillNumbers' in merged && !strMax(merged.previousPendingBillNumbers, 200)) bad.push(`prevNums`);
              if (!numOk(merged.totalAmount)) bad.push(`total:${String(merged.totalAmount)}`);
              if (!numOk(merged.amountPaid) || (numOk(merged.totalAmount) && (merged.amountPaid as number) > (merged.totalAmount as number) + 0.01)) bad.push(`paid:${String(merged.amountPaid)}`);
              if (!numOk(merged.balanceDue) || (numOk(merged.totalAmount) && (merged.balanceDue as number) > (merged.totalAmount as number) + 0.01)) bad.push(`bal:${String(merged.balanceDue)}`);
              if (typeof merged.status !== 'string' || !['draft', 'issued', 'partially_paid', 'paid', 'void'].includes(merged.status)) bad.push(`status:${JSON.stringify(merged.status)}`);
              if ('paymentReceivedBy' in merged && !strMax(merged.paymentReceivedBy, 120)) bad.push(`rcvBy:${typeof merged.paymentReceivedBy}`);
              if ('paymentMethod' in merged && (typeof merged.paymentMethod !== 'string' || !['', 'upi', 'cash'].includes(merged.paymentMethod))) bad.push(`pm:${JSON.stringify(merged.paymentMethod)}`);
              if ('payments' in merged && (!Array.isArray(merged.payments) || merged.payments.length > 50 || (merged.payments.length > 0 && (typeof merged.payments[0] !== 'object' || merged.payments[0] === null)))) bad.push(`payments:${merged.payments === null ? 'null' : typeof merged.payments}`);
              if (!strMax(merged.notes, 1000)) bad.push(`notes:${typeof merged.notes}`);
              if (!numOk(merged.reminderCount, 10000)) bad.push(`remCnt:${String(merged.reminderCount)}`);
              if (!strMax(merged.lastReminderAt, 40)) bad.push(`lastRem:${typeof merged.lastReminderAt}`);
              if (typeof merged.nextReminderDate !== 'string' || (merged.nextReminderDate !== '' && !SCHEMA_LIMITS.datePattern.test(merged.nextReminderDate))) bad.push(`nextRem:${JSON.stringify(merged.nextReminderDate)}`);
              const diffKeys = Object.keys(patch).filter((k) => JSON.stringify((bd as Record<string, unknown>)[k]) !== JSON.stringify((patch as Record<string, unknown>)[k]));
              parts.push(
                `b=(st=${JSON.stringify(bd.status)},orgOk=${String(bd.orgId === activeOrgId)},cAtTs=${String(bd.createdAt instanceof Timestamp)},cByOk=${String(typeof bd.createdBy === 'string' && SCHEMA_LIMITS.idPattern.test(bd.createdBy))},bad=${bad.length ? bad.join(',') : 'none'},diff=${diffKeys.join(',') || 'none'})`
              );
            } else {
              parts.push('b=MISSING');
            }
          } catch (bErr) {
            parts.push(`bErr=${bErr instanceof Error ? bErr.message : String(bErr)}`);
          }
          try {
            await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', existingBill.id), {
              updatedAt: serverTimestamp(),
            });
            parts.push('probe=OK');
          } catch (pErr) {
            const pCode = typeof pErr === 'object' && pErr !== null && 'code' in pErr ? String((pErr as { code?: unknown }).code || '') : '';
            parts.push(`probe=FAIL(${pCode || (pErr instanceof Error ? pErr.message : String(pErr))})`);
          }
          if (changedItems.length > 0) {
            const invChecks: string[] = [];
            for (const change of changedItems.slice(0, 3)) {
              try {
                const iSnap = await getDoc(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id));
                if (iSnap.exists()) {
                  const idata = iSnap.data();
                  invChecks.push(
                    `${change.item.id}(orgMatch=${String(idata.orgId === activeOrgId)},qty=${String(change.nextQuantity)},cAtTs=${String(idata.createdAt instanceof Timestamp)})`
                  );
                } else {
                  invChecks.push(`${change.item.id}(MISSING)`);
                }
              } catch (iErr) {
                invChecks.push(`${change.item.id}(err=${iErr instanceof Error ? iErr.message : String(iErr)})`);
              }
            }
            parts.push(`inv=[${invChecks.join(';')}]`);
          }
          diag = parts.join(' | ');
          console.error('updateBill permission-denied diagnostics:', diag);
        }
        if (diag) {
          const baseErr = err instanceof Error ? err.message : String(err);
          handleFirestoreError(new Error(`${baseErr} [${diag}]`), OperationType.UPDATE, path);
        }
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, organization, inventory, user?.uid, showToast]
  );

  const issueDraftBill = useCallback(
    async (bill: Bill): Promise<void> => {
      if (!activeOrgId || !organization) return;
      const nowIso = new Date().toISOString();
      const nextRem = addDaysToIsoDate(bill.dueDate, -Math.max(0, organization.reminderBeforeDays));
      const issuedBill: Bill = { ...bill, status: 'issued', nextReminderDate: nextRem, updatedAt: nowIso };
      const invDeltas = computeBillInventoryDeltas(bill, issuedBill, inventory);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix = changedItems.length > 0 ? ' Inventory stock deducted.' : '';

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          status: 'issued',
          nextReminderDate: nextRem,
          updatedAt: serverTimestamp(),
        });
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`Bill ${bill.billNumber} is now issued.${invSuffix}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, organization, inventory, showToast]
  );

  const recordPayment = useCallback(
    async (bill: Bill, amount: number, details?: RecordPaymentDetails): Promise<void> => {
      if (!activeOrgId) return;
      const applied = applyPaymentToBill(bill, amount);
      if (!applied.valid) {
        throw new Error(applied.error || 'Invalid payment amount.');
      }

      const nextReceivedBy =
        details && details.paymentReceivedBy !== undefined
          ? sanitizeText(details.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax)
          : sanitizeText(bill.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax);
      const nextPaymentMethod =
        details && details.paymentMethod !== undefined
          ? normalizePaymentMethod(details.paymentMethod)
          : normalizePaymentMethod(bill.paymentMethod);
      const nextPaymentDate =
        details?.paymentDate && SCHEMA_LIMITS.datePattern.test(details.paymentDate)
          ? details.paymentDate
          : getTodayIsoDate();

      const nextPayments = buildNextBillPayments(bill, {
        id: makeSafeId('pay'),
        amount: roundCurrency(amount),
        date: nextPaymentDate,
        receivedBy: nextReceivedBy,
        paymentMethod: nextPaymentMethod,
      });

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          amountPaid: applied.amountPaid,
          balanceDue: applied.balanceDue,
          status: applied.status,
          paymentReceivedBy: nextReceivedBy,
          paymentMethod: nextPaymentMethod,
          payments: nextPayments,
          nextReminderDate: applied.nextReminderDate,
          updatedAt: serverTimestamp(),
        });
        showToast(
          applied.status === 'paid'
            ? `${bill.billNumber} marked Paid in full.`
            : `Payment recorded on ${bill.billNumber}.`
        );
      } catch (err) {
        let diag = '';
        const errCode =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errCode === 'permission-denied' || errMsg.toLowerCase().includes('insufficient permissions')) {
          const parts: string[] = [];
          try {
            if (user?.uid) {
              const mSnap = await getDoc(doc(db, 'organizations', activeOrgId, 'members', user.uid));
              if (mSnap.exists()) {
                const md = mSnap.data();
                const perms = md.permissions;
                const permsKind =
                  !('permissions' in md)
                    ? 'missing'
                    : perms === null
                      ? 'null'
                      : typeof perms === 'object'
                        ? `map(bills=${JSON.stringify((perms as Record<string, unknown>).bills)})`
                        : typeof perms;
                parts.push(
                  `member=exists(role=${JSON.stringify(md.role)},uidMatch=${String(md.uid === user.uid)},authMatch=${String(auth?.currentUser?.uid === user.uid)},orgMatch=${String(md.orgId === activeOrgId)},perms=${permsKind})`
                );
              } else {
                parts.push(`member=MISSING(${user.uid})`);
              }
            }
          } catch (mErr) {
            parts.push(`memberReadErr=${mErr instanceof Error ? mErr.message : String(mErr)}`);
          }
          try {
            const bSnap = await getDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id));
            if (bSnap.exists()) {
              const bd = bSnap.data();
              parts.push(
                `bill=(orgId=${JSON.stringify(bd.orgId)},status=${JSON.stringify(bd.status)},total=${String(bd.totalAmount)}:${typeof bd.totalAmount},paid=${String(bd.amountPaid)}:${typeof bd.amountPaid},bal=${String(bd.balanceDue)}:${typeof bd.balanceDue},pm=${JSON.stringify(bd.paymentMethod)},nextRem=${JSON.stringify(bd.nextReminderDate)},cAtTs=${String(bd.createdAt instanceof Timestamp)},cByType=${typeof bd.createdBy},pay0=${Array.isArray(bd.payments) ? bd.payments.length : typeof bd.payments})`
              );
            } else {
              parts.push('bill=MISSING');
            }
          } catch (bErr) {
            parts.push(`billReadErr=${bErr instanceof Error ? bErr.message : String(bErr)}`);
          }
          parts.push(
            `ev=${String(auth?.currentUser?.emailVerified)}|write=(paid=${applied.amountPaid},bal=${applied.balanceDue},status=${JSON.stringify(applied.status)},rcvLen=${nextReceivedBy.length},pm=${JSON.stringify(nextPaymentMethod)},nextRem=${JSON.stringify(applied.nextReminderDate)},payLen=${nextPayments.length},pay0Obj=${typeof nextPayments[0]})`
          );
          try {
            await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
              updatedAt: serverTimestamp(),
            });
            parts.push('probe=OK');
          } catch (pErr) {
            const pCode = typeof pErr === 'object' && pErr !== null && 'code' in pErr ? String((pErr as { code?: unknown }).code || '') : '';
            parts.push(`probe=FAIL(${pCode || (pErr instanceof Error ? pErr.message : String(pErr))})`);
          }
          diag = parts.join(' | ');
          console.error('recordPayment permission-denied diagnostics:', diag);
        }
        if (diag) {
          const baseErr = err instanceof Error ? err.message : String(err);
          handleFirestoreError(new Error(`${baseErr} [${diag}]`), OperationType.UPDATE, path);
        }
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, user?.uid, showToast]
  );

  const updateBillPaymentDetails = useCallback(
    async (bill: Bill, details: RecordPaymentDetails): Promise<void> => {
      if (!activeOrgId) return;
      const nextReceivedBy = sanitizeText(details.paymentReceivedBy, SCHEMA_LIMITS.paymentReceivedByMax);
      const nextPaymentMethod = normalizePaymentMethod(details.paymentMethod);

      const existingPayments = getEffectiveBillPayments(bill);
      const nextPayments =
        existingPayments.length > 0
          ? existingPayments.map((p, idx) =>
              idx === existingPayments.length - 1
                ? { ...p, receivedBy: nextReceivedBy, paymentMethod: nextPaymentMethod }
                : p
            )
          : existingPayments;

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          paymentReceivedBy: nextReceivedBy,
          paymentMethod: nextPaymentMethod,
          payments: nextPayments,
          updatedAt: serverTimestamp(),
        });
        showToast(`Payment info updated for bill ${bill.billNumber}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const updateBillPaymentEntry = useCallback(
    async (
      bill: Bill,
      paymentId: string,
      patch: { amount: number; date: string; receivedBy: string; paymentMethod: PaymentMethod }
    ): Promise<void> => {
      if (!activeOrgId) return;
      const result = updatePaymentEntryInBill(
        bill,
        paymentId,
        {
          amount: patch.amount,
          date: patch.date,
          receivedBy: sanitizeText(patch.receivedBy, SCHEMA_LIMITS.paymentReceivedByMax),
          paymentMethod: normalizePaymentMethod(patch.paymentMethod),
        },
        organization?.reminderBeforeDays ?? 3
      );
      if (!result.valid) {
        throw new Error(result.error || 'Unable to update payment entry.');
      }

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          amountPaid: result.amountPaid,
          balanceDue: result.balanceDue,
          status: result.status,
          paymentReceivedBy: result.paymentReceivedBy,
          paymentMethod: result.paymentMethod,
          payments: result.payments,
          nextReminderDate: result.nextReminderDate,
          updatedAt: serverTimestamp(),
        });
        showToast(`Payment entry updated on bill ${bill.billNumber}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, organization?.reminderBeforeDays, showToast]
  );

  const deleteBillPaymentEntry = useCallback(
    async (bill: Bill, paymentId: string): Promise<void> => {
      if (!activeOrgId) return;
      const result = deletePaymentEntryFromBill(
        bill,
        paymentId,
        organization?.reminderBeforeDays ?? 3
      );
      if (!result.valid) {
        throw new Error(result.error || 'Unable to remove payment entry.');
      }

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          amountPaid: result.amountPaid,
          balanceDue: result.balanceDue,
          status: result.status,
          paymentReceivedBy: result.paymentReceivedBy,
          paymentMethod: result.paymentMethod,
          payments: result.payments,
          nextReminderDate: result.nextReminderDate,
          updatedAt: serverTimestamp(),
        });
        showToast(`Payment entry removed from bill ${bill.billNumber}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, organization?.reminderBeforeDays, showToast]
  );

  const voidBill = useCallback(
    async (bill: Bill): Promise<void> => {
      if (!activeOrgId) return;
      const nowIso = new Date().toISOString();
      const voidedBill: Bill = { ...bill, status: 'void', nextReminderDate: '', updatedAt: nowIso };
      const invDeltas = computeBillInventoryDeltas(bill, voidedBill, inventory);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix = changedItems.length > 0 ? ' Stock restored to inventory.' : '';

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          status: 'void',
          nextReminderDate: '',
          updatedAt: serverTimestamp(),
        });
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`${bill.billNumber} has been voided.${invSuffix}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, inventory, showToast]
  );

  const deleteBill = useCallback(
    async (billId: string): Promise<void> => {
      if (!activeOrgId) return;
      const nowIso = new Date().toISOString();
      const targetBill = bills.find((b) => b.id === billId) || null;
      const invDeltas = computeBillInventoryDeltas(targetBill, null, inventory);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix = changedItems.length > 0 ? ' Stock restored to inventory.' : '';

      const path = `organizations/${activeOrgId}/bills/${billId}`;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'organizations', activeOrgId, 'bills', billId));
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`Bill deleted.${invSuffix}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [activeOrgId, bills, inventory, showToast]
  );

  const sendAndLogReminder = useCallback(
    async (payload: SendReminderPayload): Promise<PaymentReminder> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const reminderId = makeSafeId('rem');
      const nowIso = new Date().toISOString();
      const today = getTodayIsoDate();

      const cleanDoc = {
        orgId: activeOrgId,
        billId: payload.bill.id,
        billNumber: sanitizeText(payload.bill.billNumber, SCHEMA_LIMITS.billNumberMax),
        customerId: payload.bill.customerId,
        customerName: sanitizeText(payload.bill.customerName, SCHEMA_LIMITS.customerNameMax),
        customerEmail: sanitizeText(payload.bill.customerEmail, SCHEMA_LIMITS.emailMax),
        channel: payload.channel,
        tone: payload.tone,
        subject: sanitizeText(payload.subject, SCHEMA_LIMITS.reminderSubjectMax),
        message: sanitizeMultilineText(payload.message, SCHEMA_LIMITS.reminderMessageMax),
        status: payload.status as ReminderStatus,
        scheduledFor: payload.nextReminderDate || today,
        sentAt: payload.status === 'sent' ? nowIso : '',
        createdBy: user.uid,
      };

      const reminderObj: PaymentReminder = {
        id: reminderId,
        ...cleanDoc,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextCount = payload.status === 'sent' ? payload.bill.reminderCount + 1 : payload.bill.reminderCount;
      const lastRemAt = payload.status === 'sent' ? nowIso : payload.bill.lastReminderAt;

      const path = `organizations/${activeOrgId}/reminders/${reminderId}`;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'organizations', activeOrgId, 'reminders', reminderId), {
          ...cleanDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'organizations', activeOrgId, 'bills', payload.bill.id), {
          reminderCount: nextCount,
          lastReminderAt: lastRemAt,
          nextReminderDate: payload.nextReminderDate,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        showToast(
          payload.status === 'sent'
            ? `Reminder logged for ${payload.bill.billNumber}.`
            : `Follow-up scheduled for ${payload.bill.billNumber}.`
        );
        return reminderObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [activeOrgId, user, showToast]
  );

  const markReminderStatus = useCallback(
    async (reminder: PaymentReminder, nextStatus: ReminderStatus): Promise<void> => {
      if (!activeOrgId) return;
      const nowIso = new Date().toISOString();
      const sentAt = nextStatus === 'sent' && !reminder.sentAt ? nowIso : reminder.sentAt;

      const path = `organizations/${activeOrgId}/reminders/${reminder.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'reminders', reminder.id), {
          status: nextStatus,
          sentAt,
          scheduledFor: reminder.scheduledFor,
          updatedAt: serverTimestamp(),
        });
        showToast(`Reminder marked ${nextStatus}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const snoozeBillReminder = useCallback(
    async (bill: Bill, nextReminderDate: string): Promise<void> => {
      if (!activeOrgId) return;

      const path = `organizations/${activeOrgId}/bills/${bill.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'bills', bill.id), {
          reminderCount: bill.reminderCount,
          lastReminderAt: bill.lastReminderAt,
          nextReminderDate,
          updatedAt: serverTimestamp(),
        });
        showToast(`Next reminder for ${bill.billNumber} scheduled for ${nextReminderDate}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const createComplaint = useCallback(
    async (payload: CreateComplaintPayload): Promise<Complaint> => {
      if (!activeOrgId || !user || !organization) throw new Error('Workspace not ready.');
      const validationError = validateComplaintInput(payload);
      if (validationError) throw new Error(validationError);

      const complaintId = makeSafeId('cmp');
      const cleanCustomerId =
        payload.customerId && SCHEMA_LIMITS.idPattern.test(payload.customerId)
          ? payload.customerId.slice(0, 128)
          : '';
      const cleanDoc = {
        orgId: activeOrgId,
        complaintNumber: sanitizeText(payload.complaintNumber, SCHEMA_LIMITS.complaintNumberMax),
        customerId: cleanCustomerId,
        customerName: sanitizeText(payload.customerName, SCHEMA_LIMITS.customerNameMax),
        customerPhone: sanitizeText(payload.customerPhone, SCHEMA_LIMITS.phoneMax),
        customerAddress: sanitizeText(payload.customerAddress, SCHEMA_LIMITS.addressMax),
        division: sanitizeText(payload.division, SCHEMA_LIMITS.divisionMax),
        issueDescription: sanitizeMultilineText(payload.issueDescription, SCHEMA_LIMITS.issueDescriptionMax),
        reportedDate: payload.reportedDate,
        status: payload.status as ComplaintStatus,
        assignedTo: sanitizeText(payload.assignedTo, SCHEMA_LIMITS.assignedToMax),
        workDone: '',
        partsUsed: [] as ComplaintPartUsed[],
        amountReceived: 0,
        currency: organization.currency,
        closedDate: '',
        closedBy: '',
        createdBy: user.uid,
      };

      const nowIso = new Date().toISOString();
      const complaintObj: Complaint = {
        id: complaintId,
        ...cleanDoc,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const path = `organizations/${activeOrgId}/complaints/${complaintId}`;
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'complaints', complaintId), {
          ...cleanDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Complaint ${cleanDoc.complaintNumber} saved to shared database.`);
        return complaintObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, user, organization, showToast]
  );

  const updateComplaint = useCallback(
    async (existingComplaint: Complaint, payload: CreateComplaintPayload): Promise<Complaint> => {
      if (!activeOrgId) throw new Error('Workspace not ready.');
      const validationError = validateComplaintInput(payload);
      if (validationError) throw new Error(validationError);

      const cleanCustomerId =
        payload.customerId && SCHEMA_LIMITS.idPattern.test(payload.customerId)
          ? payload.customerId.slice(0, 128)
          : '';
      const patch = {
        complaintNumber: sanitizeText(payload.complaintNumber, SCHEMA_LIMITS.complaintNumberMax),
        customerId: cleanCustomerId,
        customerName: sanitizeText(payload.customerName, SCHEMA_LIMITS.customerNameMax),
        customerPhone: sanitizeText(payload.customerPhone, SCHEMA_LIMITS.phoneMax),
        customerAddress: sanitizeText(payload.customerAddress, SCHEMA_LIMITS.addressMax),
        division: sanitizeText(payload.division, SCHEMA_LIMITS.divisionMax),
        issueDescription: sanitizeMultilineText(payload.issueDescription, SCHEMA_LIMITS.issueDescriptionMax),
        reportedDate: payload.reportedDate,
        status: (existingComplaint.status === 'closed' ? 'closed' : payload.status) as ComplaintStatus,
        assignedTo: sanitizeText(payload.assignedTo, SCHEMA_LIMITS.assignedToMax),
      };

      const nowIso = new Date().toISOString();
      const updatedObj: Complaint = {
        ...existingComplaint,
        ...patch,
        updatedAt: nowIso,
      };

      const path = `organizations/${activeOrgId}/complaints/${existingComplaint.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'complaints', existingComplaint.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        showToast(`Complaint ${patch.complaintNumber} updated.`);
        return updatedObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const closeComplaint = useCallback(
    async (complaint: Complaint, payload: CloseComplaintPayload): Promise<void> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const validationError = validateCloseComplaintInput(payload);
      if (validationError) throw new Error(validationError);

      const normalizedParts = normalizeComplaintParts(payload.partsUsed || [], inventory);
      const patch = {
        status: 'closed' as ComplaintStatus,
        workDone: sanitizeMultilineText(payload.workDone, SCHEMA_LIMITS.workDoneMax),
        partsUsed: normalizedParts,
        amountReceived: roundCurrency(Math.max(0, Number(payload.amountReceived) || 0)),
        closedDate: payload.closedDate,
        closedBy: user.uid,
        assignedTo: sanitizeText(payload.assignedTo, SCHEMA_LIMITS.assignedToMax),
      };

      const nowIso = new Date().toISOString();
      const nextComplaint: Complaint = { ...complaint, ...patch, updatedAt: nowIso };
      const invDeltas = computeComplaintInventoryDeltas(complaint, nextComplaint);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix =
        changedItems.length > 0
          ? ` Inventory updated (${changedItems.length} part${changedItems.length === 1 ? '' : 's'}).`
          : '';

      const path = `organizations/${activeOrgId}/complaints/${complaint.id}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'organizations', activeOrgId, 'complaints', complaint.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`Complaint ${complaint.complaintNumber} closed and saved.${invSuffix}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, user, inventory, showToast]
  );

  const reopenComplaint = useCallback(
    async (complaint: Complaint): Promise<void> => {
      if (!activeOrgId) return;
      const nowIso = new Date().toISOString();
      const patch = {
        status: 'in_progress' as ComplaintStatus,
        workDone: '',
        partsUsed: [] as ComplaintPartUsed[],
        amountReceived: 0,
        closedDate: '',
        closedBy: '',
      };
      const reopened: Complaint = { ...complaint, ...patch, updatedAt: nowIso };
      const invDeltas = computeComplaintInventoryDeltas(complaint, reopened);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix = changedItems.length > 0 ? ' Replaced parts restored to inventory.' : '';

      const path = `organizations/${activeOrgId}/complaints/${complaint.id}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'organizations', activeOrgId, 'complaints', complaint.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`Complaint ${complaint.complaintNumber} reopened.${invSuffix}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, inventory, showToast]
  );

  const deleteComplaint = useCallback(
    async (complaintId: string): Promise<void> => {
      if (!activeOrgId) return;
      const nowIso = new Date().toISOString();
      const target = complaints.find((c) => c.id === complaintId) || null;
      const invDeltas = computeComplaintInventoryDeltas(target, null);
      const { changedItems } = applyInventoryDeltas(inventory, invDeltas, nowIso);
      const invSuffix = changedItems.length > 0 ? ' Parts restored to inventory.' : '';

      const path = `organizations/${activeOrgId}/complaints/${complaintId}`;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'organizations', activeOrgId, 'complaints', complaintId));
        for (const change of changedItems) {
          batch.update(doc(db, 'organizations', activeOrgId, 'inventory', change.item.id), {
            quantity: change.nextQuantity,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`Complaint deleted.${invSuffix}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [activeOrgId, complaints, inventory, showToast]
  );

  const createInventoryItem = useCallback(
    async (payload: CreateInventoryItemPayload): Promise<InventoryItem> => {
      if (!activeOrgId || !user || !organization) throw new Error('Workspace not ready.');
      const validationErr = validateInventoryItemInput(payload);
      if (validationErr) throw new Error(validationErr);

      const itemId = makeSafeId('inv');
      const cleanDoc = {
        orgId: activeOrgId,
        name: sanitizeText(payload.name, SCHEMA_LIMITS.inventoryNameMax),
        sku: sanitizeText(payload.sku, SCHEMA_LIMITS.inventorySkuMax).toUpperCase(),
        category: sanitizeText(payload.category, SCHEMA_LIMITS.inventoryCategoryMax),
        unit: sanitizeText(payload.unit, SCHEMA_LIMITS.inventoryUnitMax) || 'pcs',
        unitPrice: roundCurrency(Math.max(0, Number(payload.unitPrice) || 0)),
        quantity: roundQuantity(Math.min(MAX_INVENTORY_QUANTITY, Math.max(0, Number(payload.quantity) || 0))),
        lowStockThreshold: roundQuantity(
          Math.min(MAX_INVENTORY_QUANTITY, Math.max(0, Number(payload.lowStockThreshold) || 0))
        ),
        currency: organization.currency,
        notes: sanitizeMultilineText(payload.notes, SCHEMA_LIMITS.inventoryNotesMax),
        createdBy: user.uid,
      };

      const nowIso = new Date().toISOString();
      const itemObj: InventoryItem = {
        id: itemId,
        ...cleanDoc,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const path = `organizations/${activeOrgId}/inventory/${itemId}`;
      try {
        await setDoc(doc(db, 'organizations', activeOrgId, 'inventory', itemId), {
          ...cleanDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Added "${cleanDoc.name}" to shared inventory.`);
        return itemObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, user, organization, showToast]
  );

  const updateInventoryItem = useCallback(
    async (existingItem: InventoryItem, payload: CreateInventoryItemPayload): Promise<InventoryItem> => {
      if (!activeOrgId) throw new Error('Workspace not ready.');
      const validationErr = validateInventoryItemInput(payload);
      if (validationErr) throw new Error(validationErr);

      const patch = {
        name: sanitizeText(payload.name, SCHEMA_LIMITS.inventoryNameMax),
        sku: sanitizeText(payload.sku, SCHEMA_LIMITS.inventorySkuMax).toUpperCase(),
        category: sanitizeText(payload.category, SCHEMA_LIMITS.inventoryCategoryMax),
        unit: sanitizeText(payload.unit, SCHEMA_LIMITS.inventoryUnitMax) || 'pcs',
        unitPrice: roundCurrency(Math.max(0, Number(payload.unitPrice) || 0)),
        quantity: roundQuantity(Math.min(MAX_INVENTORY_QUANTITY, Math.max(0, Number(payload.quantity) || 0))),
        lowStockThreshold: roundQuantity(
          Math.min(MAX_INVENTORY_QUANTITY, Math.max(0, Number(payload.lowStockThreshold) || 0))
        ),
        notes: sanitizeMultilineText(payload.notes, SCHEMA_LIMITS.inventoryNotesMax),
      };

      const nowIso = new Date().toISOString();
      const updatedObj: InventoryItem = {
        ...existingItem,
        ...patch,
        updatedAt: nowIso,
      };

      const path = `organizations/${activeOrgId}/inventory/${existingItem.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'inventory', existingItem.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        showToast(`Updated "${patch.name}" in inventory.`);
        return updatedObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const adjustInventoryStock = useCallback(
    async (item: InventoryItem, delta: number): Promise<void> => {
      if (!activeOrgId) throw new Error('Workspace not ready.');
      const nextQuantity = roundQuantity(
        Math.min(MAX_INVENTORY_QUANTITY, Math.max(0, (Number(item.quantity) || 0) + delta))
      );

      const path = `organizations/${activeOrgId}/inventory/${item.id}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'inventory', item.id), {
          quantity: nextQuantity,
          updatedAt: serverTimestamp(),
        });
        showToast(`Stock for "${item.name}" updated to ${nextQuantity} ${item.unit || 'pcs'}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const deleteInventoryItem = useCallback(
    async (itemId: string): Promise<void> => {
      if (!activeOrgId) return;

      const path = `organizations/${activeOrgId}/inventory/${itemId}`;
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'inventory', itemId));
        showToast('Inventory item deleted.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const stoneClients = useMemo(
    () => mergeStoneClients(rawStoneClients, activeOrgId || ''),
    [rawStoneClients, activeOrgId]
  );

  const saveStoneClient = useCallback(
    async (payload: SaveStoneClientPayload): Promise<StoneClient> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const validationErr = validateStoneClientInput(payload);
      if (validationErr) throw new Error(validationErr);

      const clientId = payload.id && payload.id.trim() ? payload.id.trim() : makeSafeId('stone_c');
      const existingSaved = rawStoneClients.find((c) => c.id === clientId);
      const clientType: StoneClientType =
        payload.clientType === 'customer' || payload.clientType === 'supplier'
          ? payload.clientType
          : 'both';
      const openingBalanceType: StoneOpeningBalanceType =
        (payload.openingBalanceType ?? existingSaved?.openingBalanceType) === 'payable'
          ? 'payable'
          : 'receivable';
      const openingBalance = roundCurrency(
        Math.max(0, Number(payload.openingBalance ?? existingSaved?.openingBalance ?? 0) || 0)
      );
      const openingSales = roundCurrency(
        Math.max(0, Number(payload.openingSales ?? existingSaved?.openingSales ?? 0) || 0)
      );
      const openingPurchases = roundCurrency(
        Math.max(0, Number(payload.openingPurchases ?? existingSaved?.openingPurchases ?? 0) || 0)
      );
      const patch = {
        name: sanitizeText(payload.name, 120),
        company: sanitizeText(payload.company, 120),
        code: sanitizeText(payload.code, 24),
        clientType,
        phone: sanitizeText(payload.phone, 120),
        notes: sanitizeMultilineText(payload.notes, 500),
        isFixed: existingSaved ? existingSaved.isFixed : Boolean(payload.isFixed),
        openingBalance,
        openingBalanceType,
        openingSales,
        openingPurchases,
      };

      const nowIso = new Date().toISOString();
      const path = `organizations/${activeOrgId}/stoneClients/${clientId}`;
      try {
        if (existingSaved) {
          await updateDoc(doc(db, 'organizations', activeOrgId, 'stoneClients', clientId), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
          showToast(`Updated Stone client "${patch.name}".`);
          return {
            ...existingSaved,
            ...patch,
            updatedAt: nowIso,
          };
        }
        const fullDoc = {
          orgId: activeOrgId,
          ...patch,
          createdBy: user.uid,
        };
        await setDoc(doc(db, 'organizations', activeOrgId, 'stoneClients', clientId), {
          ...fullDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Saved Stone client "${patch.name}".`);
        return {
          id: clientId,
          ...fullDoc,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      } catch (err) {
        handleFirestoreError(err, existingSaved ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [activeOrgId, user, rawStoneClients, showToast]
  );

  const saveStoneOpeningBalancesBulk = useCallback(
    async (entries: StoneOpeningBalanceBulkEntry[]): Promise<number> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const batch = writeBatch(db);
      let changeCount = 0;

      for (const entry of entries) {
        const client = stoneClients.find((c) => c.id === entry.clientId);
        if (!client) continue;

        const openingBalance = roundCurrency(Math.max(0, Number(entry.openingBalance) || 0));
        const openingBalanceType: StoneOpeningBalanceType =
          entry.openingBalanceType === 'payable' ? 'payable' : 'receivable';
        const openingSales = roundCurrency(Math.max(0, Number(entry.openingSales) || 0));
        const openingPurchases = roundCurrency(Math.max(0, Number(entry.openingPurchases) || 0));

        if (
          !Number.isFinite(openingBalance) ||
          openingBalance > 1_000_000_000 ||
          !Number.isFinite(openingSales) ||
          openingSales > 1_000_000_000 ||
          !Number.isFinite(openingPurchases) ||
          openingPurchases > 1_000_000_000
        ) {
          throw new Error(`Invalid opening balance for "${client.name}".`);
        }

        const existingSaved = rawStoneClients.find((c) => c.id === client.id);
        const prevBalance = roundCurrency(Math.max(0, Number(client.openingBalance) || 0));
        const prevType: StoneOpeningBalanceType =
          client.openingBalanceType === 'payable' ? 'payable' : 'receivable';
        const prevSales = roundCurrency(Math.max(0, Number(client.openingSales) || 0));
        const prevPurchases = roundCurrency(Math.max(0, Number(client.openingPurchases) || 0));

        const unchanged =
          prevBalance === openingBalance &&
          prevType === openingBalanceType &&
          prevSales === openingSales &&
          prevPurchases === openingPurchases;
        if (unchanged) continue;

        const ref = doc(db, 'organizations', activeOrgId, 'stoneClients', client.id);
        if (existingSaved) {
          batch.update(ref, {
            openingBalance,
            openingBalanceType,
            openingSales,
            openingPurchases,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            orgId: activeOrgId,
            name: sanitizeText(client.name, 120),
            company: sanitizeText(client.company, 120),
            code: sanitizeText(client.code, 24),
            clientType: client.clientType,
            phone: sanitizeText(client.phone, 120),
            notes: sanitizeMultilineText(client.notes, 500),
            isFixed: Boolean(client.isFixed),
            openingBalance,
            openingBalanceType,
            openingSales,
            openingPurchases,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        changeCount += 1;
      }

      if (changeCount === 0) {
        showToast('No opening balance changes to save.');
        return 0;
      }

      const path = `organizations/${activeOrgId}/stoneClients`;
      try {
        await batch.commit();
        showToast(`Saved opening balances for ${changeCount} client${changeCount === 1 ? '' : 's'}.`);
        return changeCount;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [activeOrgId, user, stoneClients, rawStoneClients, showToast]
  );

  const deleteStoneClient = useCallback(
    async (clientId: string): Promise<void> => {
      if (!activeOrgId) return;
      const existingSaved = rawStoneClients.find((c) => c.id === clientId);
      if (!existingSaved) {
        showToast('Fixed wholesale clients cannot be deleted.');
        return;
      }
      const path = `organizations/${activeOrgId}/stoneClients/${clientId}`;
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'stoneClients', clientId));
        showToast(`Removed Stone client "${existingSaved.name}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [activeOrgId, rawStoneClients, showToast]
  );

  const createStoneTransaction = useCallback(
    async (payload: SaveStoneTransactionPayload): Promise<StoneTransaction> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const validationErr = validateStoneTransactionInput(payload);
      if (validationErr) throw new Error(validationErr);

      const client = stoneClients.find((c) => c.id === payload.clientId);
      if (!client) throw new Error('Selected Stone client was not found.');

      const totalAmount = roundCurrency(Math.max(0, Number(payload.totalAmount) || 0));
      const { paymentStatus, amountPaid } = normalizeStonePaymentAmounts(
        totalAmount,
        payload.paymentStatus,
        payload.amountPaid
      );
      const txId = makeSafeId('stone_tx');
      const txDoc = {
        orgId: activeOrgId,
        clientId: client.id,
        clientName: sanitizeText(client.name, 120),
        clientCompany: sanitizeText(client.company, 120),
        clientCode: sanitizeText(client.code, 24),
        type: (payload.type === 'purchase' ? 'purchase' : 'sale') as StoneTransactionType,
        date: payload.date.trim(),
        quantity: roundQuantity(Math.min(10_000_000, Math.max(0, Number(payload.quantity) || 0))),
        unit: sanitizeText(payload.unit, 24) || 'pcs',
        rate: roundCurrency(Math.max(0, Number(payload.rate) || 0)),
        totalAmount,
        paymentStatus,
        amountPaid,
        notes: sanitizeMultilineText(payload.notes, 500),
        createdBy: user.uid,
      };

      const path = `organizations/${activeOrgId}/stoneTransactions/${txId}`;
      try {
        const batch = writeBatch(db);
        const isClientPersisted = rawStoneClients.some((c) => c.id === client.id);
        if (!isClientPersisted) {
          batch.set(doc(db, 'organizations', activeOrgId, 'stoneClients', client.id), {
            orgId: activeOrgId,
            name: sanitizeText(client.name, 120),
            company: sanitizeText(client.company, 120),
            code: sanitizeText(client.code, 24),
            clientType: client.clientType,
            phone: sanitizeText(client.phone, 120),
            notes: sanitizeMultilineText(client.notes, 500),
            isFixed: Boolean(client.isFixed),
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, 'organizations', activeOrgId, 'stoneTransactions', txId), {
          ...txDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        const nowIso = new Date().toISOString();
        showToast(
          `Logged Stone ${txDoc.type === 'sale' ? 'sale' : 'purchase'} for "${txDoc.clientName}".`
        );
        return {
          id: txId,
          ...txDoc,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, user, stoneClients, rawStoneClients, showToast]
  );

  const updateStoneTransaction = useCallback(
    async (
      existingTx: StoneTransaction,
      payload: SaveStoneTransactionPayload
    ): Promise<StoneTransaction> => {
      if (!activeOrgId || !user) throw new Error('Workspace not ready.');
      const validationErr = validateStoneTransactionInput(payload);
      if (validationErr) throw new Error(validationErr);

      const client = stoneClients.find((c) => c.id === payload.clientId);
      if (!client) throw new Error('Selected Stone client was not found.');

      const totalAmount = roundCurrency(Math.max(0, Number(payload.totalAmount) || 0));
      const { paymentStatus, amountPaid } = normalizeStonePaymentAmounts(
        totalAmount,
        payload.paymentStatus,
        payload.amountPaid
      );
      const patch = {
        clientId: client.id,
        clientName: sanitizeText(client.name, 120),
        clientCompany: sanitizeText(client.company, 120),
        clientCode: sanitizeText(client.code, 24),
        type: (payload.type === 'purchase' ? 'purchase' : 'sale') as StoneTransactionType,
        date: payload.date.trim(),
        quantity: roundQuantity(Math.min(10_000_000, Math.max(0, Number(payload.quantity) || 0))),
        unit: sanitizeText(payload.unit, 24) || 'pcs',
        rate: roundCurrency(Math.max(0, Number(payload.rate) || 0)),
        totalAmount,
        paymentStatus,
        amountPaid,
        notes: sanitizeMultilineText(payload.notes, 500),
      };

      const path = `organizations/${activeOrgId}/stoneTransactions/${existingTx.id}`;
      try {
        const isClientPersisted = rawStoneClients.some((c) => c.id === client.id);
        if (!isClientPersisted) {
          const batch = writeBatch(db);
          batch.set(doc(db, 'organizations', activeOrgId, 'stoneClients', client.id), {
            orgId: activeOrgId,
            name: sanitizeText(client.name, 120),
            company: sanitizeText(client.company, 120),
            code: sanitizeText(client.code, 24),
            clientType: client.clientType,
            phone: sanitizeText(client.phone, 120),
            notes: sanitizeMultilineText(client.notes, 500),
            isFixed: Boolean(client.isFixed),
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'organizations', activeOrgId, 'stoneTransactions', existingTx.id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          await updateDoc(doc(db, 'organizations', activeOrgId, 'stoneTransactions', existingTx.id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        }
        const nowIso = new Date().toISOString();
        showToast(`Updated Stone ${patch.type === 'sale' ? 'sale' : 'purchase'} entry.`);
        return {
          ...existingTx,
          ...patch,
          updatedAt: nowIso,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, user, stoneClients, rawStoneClients, showToast]
  );

  const deleteStoneTransaction = useCallback(
    async (txId: string): Promise<void> => {
      if (!activeOrgId) return;
      const path = `organizations/${activeOrgId}/stoneTransactions/${txId}`;
      try {
        await deleteDoc(doc(db, 'organizations', activeOrgId, 'stoneTransactions', txId));
        showToast('Stone entry deleted.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [activeOrgId, showToast]
  );

  const updateOrganization = useCallback(
    async (patch: Partial<Organization>): Promise<void> => {
      if (!activeOrgId || !organization) return;
      const merged = {
        name: sanitizeText(patch.name ?? organization.name, SCHEMA_LIMITS.orgNameMax) || organization.name,
        taxId: sanitizeText(patch.taxId ?? organization.taxId, SCHEMA_LIMITS.taxIdMax),
        currency: (patch.currency ?? organization.currency) as CurrencyCode,
        defaultTaxRate: Math.min(100, Math.max(0, Number(patch.defaultTaxRate ?? organization.defaultTaxRate))),
        defaultPaymentTermsDays: Math.min(
          365,
          Math.max(0, Math.round(Number(patch.defaultPaymentTermsDays ?? organization.defaultPaymentTermsDays)))
        ),
        invoicePrefix: sanitizeText(patch.invoicePrefix ?? organization.invoicePrefix, SCHEMA_LIMITS.invoicePrefixMax)
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, ''),
        headerMotto: sanitizeText(patch.headerMotto ?? organization.headerMotto, 120),
        mobileNo: sanitizeText(patch.mobileNo ?? organization.mobileNo, 80),
        defaultDivision: sanitizeText(patch.defaultDivision ?? organization.defaultDivision, 80),
        termsAndConditions: sanitizeMultilineText(
          patch.termsAndConditions ?? organization.termsAndConditions,
          1500
        ),
        address: sanitizeText(patch.address ?? organization.address, SCHEMA_LIMITS.addressMax),
        paymentInstructions: sanitizeMultilineText(
          patch.paymentInstructions ?? organization.paymentInstructions,
          SCHEMA_LIMITS.paymentInstructionsMax
        ),
        reminderBeforeDays: Math.min(
          30,
          Math.max(0, Math.round(Number(patch.reminderBeforeDays ?? organization.reminderBeforeDays)))
        ),
        reminderAfterDays: Math.min(
          90,
          Math.max(1, Math.round(Number(patch.reminderAfterDays ?? organization.reminderAfterDays)))
        ),
      };

      const path = `organizations/${activeOrgId}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId), {
          ...merged,
          updatedAt: serverTimestamp(),
        });
        showToast('Workspace settings saved to shared database.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, organization, showToast]
  );

  const inviteMember = useCallback(
    async (
      rawEmail: string,
      role: UserRole,
      customPermissions?: UserPermissions
    ): Promise<OrgInvite | null> => {
      if (!activeOrgId || !organization || !user) return null;
      if (currentUserRole !== 'admin') {
        throw new Error('Only workspace administrators can invite team members.');
      }
      const email = rawEmail.trim().toLowerCase().slice(0, SCHEMA_LIMITS.emailMax);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('Enter a valid teammate email address.');
      }
      const inviteId = generateStrongInviteId();
      const resolvedPerms =
        role === 'admin'
          ? { ...FULL_ADMIN_PERMISSIONS }
          : normalizePermissions(customPermissions);
      const inviteDoc = {
        orgId: activeOrgId,
        orgName: organization.name.slice(0, SCHEMA_LIMITS.orgNameMax),
        email,
        role,
        permissions: resolvedPerms,
        status: 'pending' as const,
        invitedBy: user.uid,
      };

      const path = `orgInvites/${inviteId}`;
      try {
        await setDoc(doc(db, 'orgInvites', inviteId), {
          ...inviteDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const nowIso = new Date().toISOString();
        showToast(`Invite link generated for ${email}. Share it via copy or email.`);
        return {
          id: inviteId,
          ...inviteDoc,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, currentUserRole, organization, user, showToast]
  );

  const updateMemberPermissions = useCallback(
    async (memberUid: string, role: UserRole, permissions: UserPermissions): Promise<void> => {
      if (!activeOrgId || !user) return;
      if (currentUserRole !== 'admin') {
        throw new Error('Only workspace administrators can update user permissions.');
      }
      if (memberUid === user.uid && role !== 'admin') {
        throw new Error('You cannot remove your own Admin role.');
      }

      const cleanPerms =
        role === 'admin' ? { ...FULL_ADMIN_PERMISSIONS } : normalizePermissions(permissions);

      const path = `organizations/${activeOrgId}/members/${memberUid}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId, 'members', memberUid), {
          role,
          permissions: cleanPerms,
        });
        showToast('User permissions saved.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [activeOrgId, currentUserRole, showToast, user]
  );

  const revokeInvite = useCallback(
    async (invite: OrgInvite): Promise<void> => {
      const path = `orgInvites/${invite.id}`;
      try {
        await updateDoc(doc(db, 'orgInvites', invite.id), {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
        showToast(`Invite for ${invite.email} revoked.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [showToast]
  );

  const acceptInvite = useCallback(
    async (invite: OrgInvite): Promise<void> => {
      if (mode !== 'firebase' || !user) return;
      const path = `organizations/${invite.orgId}/members/${user.uid}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'orgInvites', invite.id), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        const memberPayload: Record<string, unknown> = {
          uid: user.uid,
          orgId: invite.orgId,
          email: user.email,
          displayName: user.displayName,
          role: invite.role,
          inviteId: invite.id,
          joinedAt: serverTimestamp(),
        };
        if (invite.permissions) {
          memberPayload.permissions = normalizePermissions(invite.permissions);
        }
        batch.set(doc(db, 'organizations', invite.orgId, 'members', user.uid), memberPayload);
        const invitedProfile = buildInvitedUserProfilePayload({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          invite,
        });
        batch.update(doc(db, 'users', user.uid), {
          activeOrgId: invitedProfile.activeOrgId,
          orgId: invitedProfile.orgId,
          orgName: invitedProfile.orgName,
          role: invitedProfile.role,
          permissions: invitedProfile.permissions,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setActiveOrgId(invite.orgId);
        showToast(`Joined shared workspace "${invite.orgName}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [mode, user, showToast]
  );

  const restoreBackupSnapshot = useCallback(
    async (snapshot: ErpBackupSnapshot): Promise<void> => {
      if (!activeOrgId || !user || !organization) {
        throw new Error('Workspace not ready.');
      }
      if (currentUserRole !== 'admin') {
        throw new Error('Only workspace administrators can restore backups.');
      }

      const nowIso = new Date().toISOString();
      const restoredCustomers: Customer[] = snapshot.customers.map((c) => ({
        ...c,
        orgId: activeOrgId,
        createdBy: user.uid,
        updatedAt: nowIso,
      }));
      const restoredBills: Bill[] = snapshot.bills.map((b) => ({
        ...b,
        orgId: activeOrgId,
        createdBy: user.uid,
        updatedAt: nowIso,
      }));
      const restoredReminders: PaymentReminder[] = snapshot.reminders.map((r) => ({
        ...r,
        orgId: activeOrgId,
        createdBy: user.uid,
        updatedAt: nowIso,
      }));
      const restoredComplaints: Complaint[] = snapshot.complaints.map((cmp) => ({
        ...cmp,
        orgId: activeOrgId,
        createdBy: user.uid,
        closedBy: cmp.status === 'closed' ? user.uid : '',
        updatedAt: nowIso,
      }));
      const restoredInventory: InventoryItem[] = (snapshot.inventory || []).map((it) => ({
        ...it,
        orgId: activeOrgId,
        createdBy: user.uid,
        updatedAt: nowIso,
      }));

      const path = `organizations/${activeOrgId}`;
      try {
        await updateDoc(doc(db, 'organizations', activeOrgId), {
          ...snapshot.organization,
          updatedAt: serverTimestamp(),
        });

        const commitChunk = async (
          ops: Array<{
            ref: ReturnType<typeof doc>;
            data: Record<string, unknown>;
          }>
        ) => {
          const CHUNK_SIZE = 350;
          for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
            const batch = writeBatch(db);
            for (const op of ops.slice(i, i + CHUNK_SIZE)) {
              batch.set(op.ref, op.data);
            }
            await batch.commit();
          }
        };

        // Write customers, bills, complaints, and inventory first so references exist before reminders
        const primaryOps: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

        for (const c of restoredCustomers) {
          const { id, createdAt: _c, updatedAt: _u, ...rest } = c;
          primaryOps.push({
            ref: doc(db, 'organizations', activeOrgId, 'customers', id),
            data: { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }
        for (const b of restoredBills) {
          const { id, createdAt: _c, updatedAt: _u, ...rest } = b;
          primaryOps.push({
            ref: doc(db, 'organizations', activeOrgId, 'bills', id),
            data: { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }
        for (const cmp of restoredComplaints) {
          const { id, createdAt: _c, updatedAt: _u, ...rest } = cmp;
          primaryOps.push({
            ref: doc(db, 'organizations', activeOrgId, 'complaints', id),
            data: { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }
        for (const inv of restoredInventory) {
          const { id, createdAt: _c, updatedAt: _u, ...rest } = inv;
          primaryOps.push({
            ref: doc(db, 'organizations', activeOrgId, 'inventory', id),
            data: { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }

        await commitChunk(primaryOps);

        if (restoredReminders.length > 0) {
          const reminderOps = restoredReminders.map((r) => {
            const { id, createdAt: _c, updatedAt: _u, ...rest } = r;
            return {
              ref: doc(db, 'organizations', activeOrgId, 'reminders', id),
              data: { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
            };
          });
          await commitChunk(reminderOps);
        }

        showToast(
          `Restored ${restoredBills.length} bills, ${restoredCustomers.length} customers, ${restoredComplaints.length} complaints, and ${restoredInventory.length} inventory items.`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [activeOrgId, currentUserRole, organization, showToast, user]
  );

  const value: ErpContextValue = useMemo(
    () => ({
      mode,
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
      stoneClients,
      stoneTransactions,
      theme,
      setTheme,
      language,
      setLanguage,
      t,
      currentUserRole,
      currentUserPermissions,
      isBusy,
      authError,
      activeInvite,
      clearActiveInvite,
      toastMessage,
      clearToast,
      clearAuthError,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      signOut,
      createBill,
      updateBill,
      issueDraftBill,
      recordPayment,
      updateBillPaymentDetails,
      updateBillPaymentEntry,
      deleteBillPaymentEntry,
      voidBill,
      deleteBill,
      createCustomer,
      updateCustomer,
      sendAndLogReminder,
      markReminderStatus,
      snoozeBillReminder,
      createComplaint,
      updateComplaint,
      closeComplaint,
      reopenComplaint,
      deleteComplaint,
      createInventoryItem,
      updateInventoryItem,
      adjustInventoryStock,
      deleteInventoryItem,
      saveStoneClient,
      saveStoneOpeningBalancesBulk,
      deleteStoneClient,
      createStoneTransaction,
      updateStoneTransaction,
      deleteStoneTransaction,
      updateOrganization,
      inviteMember,
      updateMemberPermissions,
      revokeInvite,
      acceptInvite,
      restoreBackupSnapshot,
    }),
    [
      mode,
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
      stoneClients,
      stoneTransactions,
      theme,
      setTheme,
      language,
      setLanguage,
      t,
      currentUserRole,
      currentUserPermissions,
      isBusy,
      authError,
      activeInvite,
      clearActiveInvite,
      toastMessage,
      clearToast,
      clearAuthError,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      signOut,
      createBill,
      updateBill,
      issueDraftBill,
      recordPayment,
      updateBillPaymentDetails,
      updateBillPaymentEntry,
      deleteBillPaymentEntry,
      voidBill,
      deleteBill,
      createCustomer,
      updateCustomer,
      sendAndLogReminder,
      markReminderStatus,
      snoozeBillReminder,
      createComplaint,
      updateComplaint,
      closeComplaint,
      reopenComplaint,
      deleteComplaint,
      createInventoryItem,
      updateInventoryItem,
      adjustInventoryStock,
      deleteInventoryItem,
      saveStoneClient,
      saveStoneOpeningBalancesBulk,
      deleteStoneClient,
      createStoneTransaction,
      updateStoneTransaction,
      deleteStoneTransaction,
      updateOrganization,
      inviteMember,
      updateMemberPermissions,
      revokeInvite,
      acceptInvite,
      restoreBackupSnapshot,
    ]
  );

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
}

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) {
    throw new Error('useErp must be used inside ErpProvider');
  }
  return ctx;
}
