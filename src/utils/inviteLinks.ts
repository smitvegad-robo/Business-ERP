import type { OrgInvite, UserPermissions, UserRole } from '../types/erp';
import { SCHEMA_LIMITS } from './billingLogic';
import {
  detectPermissionPreset,
  FULL_ADMIN_PERMISSIONS,
  normalizePermissions,
  resolveMemberPermissions,
} from './permissions';
import { sanitizeText, sanitizeUrlHref } from './security';

export const PUBLIC_APP_URL = 'https://smitvegad-robo.github.io/Business-ERP/';

export interface InviteLocationLike {
  hostname?: string;
  origin?: string;
  pathname?: string;
}

export interface ActiveInviteState {
  status: 'idle' | 'loading' | 'valid' | 'invalid';
  inviteId: string | null;
  invite: OrgInvite | null;
  errorMessage: string | null;
}

/**
 * Generates a high-entropy, URL-safe Firestore document ID for organization invites
 * so unauthenticated single-document lookups require possessing the exact invite link.
 */
export function generateStrongInviteId(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `inv_${hex}`;
}

/**
 * Extracts and validates the `?invite=<inviteId>` query parameter from a URL search string.
 */
export function parseInviteIdFromSearch(search: string): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const raw = (params.get('invite') || '').trim();
    if (!raw || raw.length > 128 || !SCHEMA_LIMITS.idPattern.test(raw)) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

/**
 * Extracts and validates an optional `?email=<email>` query parameter from a URL search string.
 */
export function parseEmailFromSearch(search: string): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const raw = sanitizeText(params.get('email') || '', SCHEMA_LIMITS.emailMax)
      .trim()
      .toLowerCase();
    if (!raw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

/**
 * Always returns the public GitHub Pages base URL (`PUBLIC_APP_URL`) so invite links
 * never point to private AI Studio / Cloud Run preview domains that 403 for staff.
 * Falls back to `origin + pathname` only when running locally on `localhost` / `127.0.0.1`.
 */
export function resolveInviteBaseUrl(loc?: InviteLocationLike | null): string {
  const isNativeCapacitor =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
        ?.isNativePlatform?.()
    );
  const host = (loc?.hostname || '').trim().toLowerCase();
  const isLocalhost = host === 'localhost' || host === '127.0.0.1';
  const cleanOrigin = (loc?.origin || '').replace(/\/+$/, '');
  const hasDevPort = /:\d+$/.test(cleanOrigin);
  if (!isNativeCapacitor && isLocalhost && hasDevPort) {
    const rawPath = loc?.pathname || '/';
    const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    return `${cleanOrigin}${cleanPath}`;
  }
  return PUBLIC_APP_URL;
}

/**
 * Constructs a shareable direct invite URL formatted as:
 * `${PUBLIC_APP_URL}?invite=${inviteId}` (or localhost origin + pathname during local dev).
 */
export function buildInviteUrl(inviteId: string, loc?: InviteLocationLike | null): string {
  const cleanId = (inviteId || '').trim();
  const baseUrl = resolveInviteBaseUrl(loc);
  return `${baseUrl}?invite=${encodeURIComponent(cleanId)}`;
}

/**
 * Formats the display role name for the AuthScreen invite banner and email body.
 * Recognizes preset permission profiles (e.g., Technician, Billing Staff, Admin).
 */
export function formatInviteRoleLabel(
  role: UserRole,
  permissions?: Partial<UserPermissions> | null
): string {
  if (role === 'admin') return 'Admin';
  if (permissions && typeof permissions === 'object') {
    const preset = detectPermissionPreset(role, normalizePermissions(permissions));
    if (preset === 'technician') return 'Technician';
    if (preset === 'billing_staff') return 'Billing Staff';
  }
  return 'Staff';
}

/**
 * Formats the invitation banner text displayed on AuthScreen for a valid pending invite.
 */
export function formatInviteBannerMessage(
  invite: Pick<OrgInvite, 'orgName' | 'role' | 'permissions'>
): string {
  const orgName = sanitizeText(invite.orgName, SCHEMA_LIMITS.orgNameMax) || 'Priya Electricals';
  const roleLabel = formatInviteRoleLabel(invite.role, invite.permissions);
  return `You've been invited to join ${orgName} as ${roleLabel}. Set a password below to activate your account.`;
}

/**
 * Builds the subject and message body for invite emails and native mobile shares.
 */
export function buildInviteMessage(params: {
  orgName?: string;
  role: UserRole;
  permissions?: Partial<UserPermissions> | null;
  inviteUrl: string;
}): { subject: string; body: string } {
  const orgName =
    sanitizeText(params.orgName || 'Priya Electricals', SCHEMA_LIMITS.orgNameMax) ||
    'Priya Electricals';
  const roleLabel = formatInviteRoleLabel(params.role, params.permissions);
  const subject = `Invitation to join ${orgName} ERP`;
  const body = [
    'Hello,',
    '',
    `You have been invited to join ${orgName} ERP as ${roleLabel}.`,
    '',
    'Open the link below to set your password and activate your account:',
    params.inviteUrl,
    '',
    'Regards,',
    orgName,
  ].join('\n');

  return { subject, body };
}

/**
 * Builds a Gmail web compose URL that works reliably in Chrome on Windows, Android, and iOS
 * without requiring a configured desktop mail client.
 */
export function buildInviteGmailUrl(params: {
  email: string;
  orgName?: string;
  role: UserRole;
  permissions?: Partial<UserPermissions> | null;
  inviteUrl: string;
}): string {
  const cleanEmail = sanitizeText(params.email, SCHEMA_LIMITS.emailMax)
    .replace(/[\s,;<>()[\]]+/g, '')
    .toLowerCase();
  const { subject, body } = buildInviteMessage(params);

  const rawHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(cleanEmail)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return sanitizeUrlHref(rawHref);
}

/**
 * Builds a Web Share API payload for one-tap sharing via WhatsApp, Email, or SMS on mobile.
 */
export function buildInviteSharePayload(params: {
  orgName?: string;
  role: UserRole;
  permissions?: Partial<UserPermissions> | null;
  inviteUrl: string;
}): { title: string; text: string; url: string } {
  const orgName =
    sanitizeText(params.orgName || 'Priya Electricals', SCHEMA_LIMITS.orgNameMax) ||
    'Priya Electricals';
  const roleLabel = formatInviteRoleLabel(params.role, params.permissions);
  return {
    title: `Invitation to join ${orgName} ERP`,
    text: `You have been invited to join ${orgName} ERP as ${roleLabel}. Open this link to set your password and activate your account:`,
    url: params.inviteUrl,
  };
}

/**
 * Builds the `users/{uid}` payload for an invited user, preserving the exact
 * `orgId`, `orgName`, `role`, and `permissions` from the `orgInvites` document.
 */
export function buildInvitedUserProfilePayload(params: {
  uid: string;
  email: string;
  displayName: string;
  invite: Pick<OrgInvite, 'orgId' | 'orgName' | 'role' | 'permissions'>;
}) {
  const role: UserRole = params.invite.role === 'admin' ? 'admin' : 'staff';
  const resolvedPermissions: UserPermissions =
    role === 'admin'
      ? { ...FULL_ADMIN_PERMISSIONS }
      : params.invite.permissions
        ? normalizePermissions(params.invite.permissions)
        : resolveMemberPermissions(role, undefined);

  return {
    uid: params.uid,
    email: params.email,
    displayName: params.displayName,
    activeOrgId: params.invite.orgId,
    orgId: params.invite.orgId,
    orgName: sanitizeText(params.invite.orgName, SCHEMA_LIMITS.orgNameMax) || 'Priya Electricals',
    role,
    permissions: resolvedPermissions,
  };
}
