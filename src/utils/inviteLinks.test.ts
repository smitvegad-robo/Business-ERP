import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvitedUserProfilePayload,
  buildInviteGmailUrl,
  buildInviteSharePayload,
  buildInviteUrl,
  formatInviteBannerMessage,
  formatInviteRoleLabel,
  generateStrongInviteId,
  parseEmailFromSearch,
  parseInviteIdFromSearch,
  PUBLIC_APP_URL,
  resolveInviteBaseUrl,
} from './inviteLinks';
import {
  BILLING_STAFF_PERMISSIONS,
  FULL_ADMIN_PERMISSIONS,
  TECHNICIAN_PERMISSIONS,
} from './permissions';
import { SCHEMA_LIMITS } from './billingLogic';

test('generateStrongInviteId creates high-entropy Firestore-safe invite IDs', () => {
  const id1 = generateStrongInviteId();
  const id2 = generateStrongInviteId();
  assert.match(id1, /^inv_[0-9a-f]{32}$/);
  assert.equal(SCHEMA_LIMITS.idPattern.test(id1), true);
  assert.notEqual(id1, id2);
});

test('parseInviteIdFromSearch extracts valid invite IDs and rejects malformed or unsafe values', () => {
  assert.equal(parseInviteIdFromSearch('?invite=inv_abc123_XYZ-9'), 'inv_abc123_XYZ-9');
  assert.equal(parseInviteIdFromSearch('?foo=1&invite=inv_42&bar=2'), 'inv_42');
  assert.equal(parseInviteIdFromSearch(''), null);
  assert.equal(parseInviteIdFromSearch('?other=123'), null);
  assert.equal(parseInviteIdFromSearch('?invite=../../etc/passwd'), null);
  assert.equal(parseInviteIdFromSearch('?invite=inv%20with%20spaces'), null);
  assert.equal(parseInviteIdFromSearch(`?invite=${'a'.repeat(129)}`), null);
});

test('parseEmailFromSearch extracts valid ?email= parameters and rejects malformed values', () => {
  assert.equal(parseEmailFromSearch('?email=Raju@PriyaElectricals.in'), 'raju@priyaelectricals.in');
  assert.equal(
    parseEmailFromSearch('?invite=inv_123&email=tech%40priyaelectricals.in'),
    'tech@priyaelectricals.in'
  );
  assert.equal(parseEmailFromSearch(''), null);
  assert.equal(parseEmailFromSearch('?email=not-an-email'), null);
  assert.equal(parseEmailFromSearch('?email=bad%20space@example.com'), null);
});

test('buildInviteUrl always uses PUBLIC_APP_URL for preview/hosted domains and falls back only on localhost', () => {
  assert.equal(PUBLIC_APP_URL, 'https://smitvegad-robo.github.io/Business-ERP/');

  // AI Studio / Cloud Run preview domains must NEVER leak into invite URLs
  assert.equal(
    buildInviteUrl('inv_abc123', {
      hostname: 'aistudio.google.com',
      origin: 'https://aistudio.google.com',
      pathname: '/apps/private',
    }),
    'https://smitvegad-robo.github.io/Business-ERP/?invite=inv_abc123'
  );
  assert.equal(
    buildInviteUrl('inv_abc123', {
      hostname: 'ais-dev-xyz.asia-southeast1.run.app',
      origin: 'https://ais-dev-xyz.asia-southeast1.run.app',
      pathname: '/',
    }),
    'https://smitvegad-robo.github.io/Business-ERP/?invite=inv_abc123'
  );
  assert.equal(
    buildInviteUrl('inv_abc123'),
    'https://smitvegad-robo.github.io/Business-ERP/?invite=inv_abc123'
  );

  // Localhost fallback for local development
  assert.equal(
    resolveInviteBaseUrl({
      hostname: 'localhost',
      origin: 'http://localhost:3000',
      pathname: '/',
    }),
    'http://localhost:3000/'
  );
  assert.equal(
    buildInviteUrl('inv_local99', {
      hostname: 'localhost',
      origin: 'http://localhost:3000',
      pathname: '/Business-ERP/',
    }),
    'http://localhost:3000/Business-ERP/?invite=inv_local99'
  );

  // Portless localhost (Capacitor Android/iOS WebView) must use PUBLIC_APP_URL
  assert.equal(
    buildInviteUrl('inv_apk1', {
      hostname: 'localhost',
      origin: 'http://localhost',
      pathname: '/',
    }),
    'https://smitvegad-robo.github.io/Business-ERP/?invite=inv_apk1'
  );
});

test('buildInviteGmailUrl opens Gmail compose with recipient, exact subject, and public invite link', () => {
  const inviteUrl = buildInviteUrl('inv_98765');
  const gmailUrl = buildInviteGmailUrl({
    email: '  raju@priyaelectricals.in  ',
    orgName: 'Priya Electricals',
    role: 'staff',
    permissions: TECHNICIAN_PERMISSIONS,
    inviteUrl,
  });

  assert.equal(gmailUrl.startsWith('https://mail.google.com/mail/?'), true);
  const parsed = new URL(gmailUrl);
  assert.equal(parsed.searchParams.get('view'), 'cm');
  assert.equal(parsed.searchParams.get('fs'), '1');
  assert.equal(parsed.searchParams.get('to'), 'raju@priyaelectricals.in');
  assert.equal(parsed.searchParams.get('su'), 'Invitation to join Priya Electricals ERP');
  const body = parsed.searchParams.get('body') || '';
  assert.equal(body.includes(inviteUrl), true);
  assert.equal(body.includes('Technician'), true);
});

test('buildInviteSharePayload formats native Web Share payload with public URL', () => {
  const inviteUrl = buildInviteUrl('inv_share_1');
  const payload = buildInviteSharePayload({
    orgName: 'Priya Electricals',
    role: 'staff',
    permissions: TECHNICIAN_PERMISSIONS,
    inviteUrl,
  });
  assert.equal(payload.title, 'Invitation to join Priya Electricals ERP');
  assert.equal(payload.url, 'https://smitvegad-robo.github.io/Business-ERP/?invite=inv_share_1');
  assert.equal(payload.text.includes('Technician'), true);
});

test('formatInviteBannerMessage renders exact invited workspace and role message', () => {
  assert.equal(formatInviteRoleLabel('admin'), 'Admin');
  assert.equal(formatInviteRoleLabel('staff'), 'Staff');
  assert.equal(formatInviteRoleLabel('staff', TECHNICIAN_PERMISSIONS), 'Technician');
  assert.equal(formatInviteRoleLabel('staff', BILLING_STAFF_PERMISSIONS), 'Billing Staff');
  assert.equal(
    formatInviteBannerMessage({ orgName: 'Priya Electricals', role: 'staff' }),
    "You've been invited to join Priya Electricals as Staff. Set a password below to activate your account."
  );
  assert.equal(
    formatInviteBannerMessage({
      orgName: 'Priya Electricals',
      role: 'staff',
      permissions: TECHNICIAN_PERMISSIONS,
    }),
    "You've been invited to join Priya Electricals as Technician. Set a password below to activate your account."
  );
  assert.equal(
    formatInviteBannerMessage({ orgName: 'Priya Electricals', role: 'admin' }),
    "You've been invited to join Priya Electricals as Admin. Set a password below to activate your account."
  );
});

test('buildInvitedUserProfilePayload populates exact orgId, orgName, role, and permissions from invite', () => {
  const staffProfile = buildInvitedUserProfilePayload({
    uid: 'uid_staff_1',
    email: 'tech@priyaelectricals.in',
    displayName: 'Bhautik',
    invite: {
      orgId: 'org_mxlya76b_i5nlao',
      orgName: 'Priya Electricals',
      role: 'staff',
      permissions: { ...TECHNICIAN_PERMISSIONS },
    },
  });
  assert.equal(staffProfile.uid, 'uid_staff_1');
  assert.equal(staffProfile.activeOrgId, 'org_mxlya76b_i5nlao');
  assert.equal(staffProfile.orgId, 'org_mxlya76b_i5nlao');
  assert.equal(staffProfile.orgName, 'Priya Electricals');
  assert.equal(staffProfile.role, 'staff');
  assert.deepEqual(staffProfile.permissions, TECHNICIAN_PERMISSIONS);

  const adminProfile = buildInvitedUserProfilePayload({
    uid: 'uid_admin_2',
    email: 'partner@priyaelectricals.in',
    displayName: 'Kishorbhai',
    invite: {
      orgId: 'org_mxlya76b_i5nlao',
      orgName: 'Priya Electricals',
      role: 'admin',
    },
  });
  assert.equal(adminProfile.role, 'admin');
  assert.deepEqual(adminProfile.permissions, FULL_ADMIN_PERMISSIONS);
});
