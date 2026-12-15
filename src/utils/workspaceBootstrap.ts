import firebaseAppletConfig from '../../firebase-applet-config.json';
import type { UserPermissions } from '../types/erp';
import { DEFAULT_INVOICE_MOTTO, DEFAULT_TERMS_AND_CONDITIONS } from './billingLogic';
import { DEFAULT_DIVISION } from './divisions';
import { FULL_ADMIN_PERMISSIONS } from './permissions';

const CONFIGURED_PROJECT_ID =
  typeof firebaseAppletConfig.projectId === 'string' && firebaseAppletConfig.projectId.trim()
    ? firebaseAppletConfig.projectId.trim()
    : '(configured project)';

const CONFIGURED_DATABASE_ID =
  typeof firebaseAppletConfig.firestoreDatabaseId === 'string' &&
  firebaseAppletConfig.firestoreDatabaseId.trim()
    ? firebaseAppletConfig.firestoreDatabaseId.trim()
    : '(default)';

export const BOOTSTRAP_ADMIN_EMAIL = 'smitkvegad@gmail.com';
export const PRIMARY_ORG_ID = 'org_mxlya76b_i5nlao';
export const PRIMARY_ORG_NAME = 'Priya Electricals';

export function isBootstrapAdminEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
}

export function hasFullAdminPermissions(permissions: unknown): boolean {
  if (!permissions || typeof permissions !== 'object') return false;
  const record = permissions as Record<string, unknown>;
  for (const key of Object.keys(FULL_ADMIN_PERMISSIONS) as Array<keyof UserPermissions>) {
    if (record[key] !== true) {
      return false;
    }
  }
  return true;
}

export interface PrimaryAdminBootstrapState {
  orgExists: boolean;
  memberExists: boolean;
  memberRole?: string;
  memberPermissions?: unknown;
  userExists: boolean;
  userActiveOrgId?: string;
}

export interface PrimaryAdminBootstrapPlan {
  orgId: string;
  createOrg: boolean;
  createMember: boolean;
  upgradeMemberToFullAdmin: boolean;
  createUser: boolean;
  updateUserActiveOrg: boolean;
  hasMutations: boolean;
}

export function planPrimaryAdminBootstrap(
  state: PrimaryAdminBootstrapState
): PrimaryAdminBootstrapPlan {
  const createOrg = !state.orgExists;
  const createMember = !state.memberExists;
  const upgradeMemberToFullAdmin =
    state.memberExists &&
    (state.memberRole !== 'admin' || !hasFullAdminPermissions(state.memberPermissions));
  const createUser = !state.userExists;
  const updateUserActiveOrg = state.userExists && state.userActiveOrgId !== PRIMARY_ORG_ID;

  return {
    orgId: PRIMARY_ORG_ID,
    createOrg,
    createMember,
    upgradeMemberToFullAdmin,
    createUser,
    updateUserActiveOrg,
    hasMutations:
      createOrg ||
      createMember ||
      upgradeMemberToFullAdmin ||
      createUser ||
      updateUserActiveOrg,
  };
}

export function buildPrimaryOrganizationPayload(ownerUid: string) {
  return {
    name: PRIMARY_ORG_NAME,
    taxId: '',
    currency: 'INR' as const,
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
    ownerId: ownerUid,
  };
}

export function buildAdminMemberPayload(params: {
  uid: string;
  orgId: string;
  email: string;
  displayName: string;
}) {
  return {
    uid: params.uid,
    orgId: params.orgId,
    email: params.email,
    displayName: params.displayName,
    role: 'admin' as const,
    permissions: { ...FULL_ADMIN_PERMISSIONS },
    inviteId: '',
  };
}

export function buildBootstrapAdminUserPayload(params: {
  uid: string;
  email: string;
  displayName: string;
}) {
  return {
    uid: params.uid,
    email: params.email,
    displayName: params.displayName,
    activeOrgId: PRIMARY_ORG_ID,
    orgId: PRIMARY_ORG_ID,
    orgName: PRIMARY_ORG_NAME,
    role: 'admin' as const,
    permissions: { ...FULL_ADMIN_PERMISSIONS },
  };
}

export function formatWorkspaceBootstrapError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code.trim()
      : '';
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' &&
          err !== null &&
          'message' in err &&
          typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : typeof err === 'string'
          ? err
          : '';
  let inner = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      inner = parsed.error;
    }
  } catch {
    // Plain error message
  }

  const formatted = code && inner ? `${code}: ${inner}` : code || inner.trim();
  const lower = inner.toLowerCase();
  if (
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('could not reach cloud firestore') ||
    lower.includes('failed to get document')
  ) {
    return `${formatted} (Database: ${CONFIGURED_DATABASE_ID}, Project: ${CONFIGURED_PROJECT_ID})`;
  }
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return `${formatted} (Deploy firestore.rules to database ${CONFIGURED_DATABASE_ID} in ${CONFIGURED_PROJECT_ID})`;
  }
  return formatted || 'Unable to initialize ERP workspace.';
}
