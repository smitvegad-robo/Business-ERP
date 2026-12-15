import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp } from 'firebase/app';
import { initializeFirestore } from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import { firebaseConfig, firestoreDatabaseId } from '../lib/firebase';
import { FULL_ADMIN_PERMISSIONS, TECHNICIAN_PERMISSIONS } from './permissions';
import { formatFirebaseAuthError, mapSignUpErrorToMessage } from './security';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildAdminMemberPayload,
  buildBootstrapAdminUserPayload,
  buildPrimaryOrganizationPayload,
  formatWorkspaceBootstrapError,
  hasFullAdminPermissions,
  isBootstrapAdminEmail,
  planPrimaryAdminBootstrap,
  PRIMARY_ORG_ID,
  PRIMARY_ORG_NAME,
} from './workspaceBootstrap';

test('firebaseConfig loads strictly from firebase-applet-config.json', () => {
  assert.deepEqual(firebaseConfig, {
    apiKey: firebaseAppletConfig.apiKey.trim(),
    authDomain: firebaseAppletConfig.authDomain.trim(),
    projectId: firebaseAppletConfig.projectId.trim(),
    storageBucket: firebaseAppletConfig.storageBucket.trim(),
    messagingSenderId: firebaseAppletConfig.messagingSenderId.trim(),
    appId: firebaseAppletConfig.appId.trim(),
  });
  assert.ok(firebaseConfig.apiKey.length > 0);
  assert.ok(firebaseConfig.projectId.length > 0);
});

test('initializeFirestore connects to configured firestoreDatabaseId or default database', async () => {
  const testApp = initializeApp(firebaseConfig, 'unit-test-configured-db');
  try {
    const firestore = (
      firestoreDatabaseId
        ? initializeFirestore(testApp, { experimentalAutoDetectLongPolling: true }, firestoreDatabaseId)
        : initializeFirestore(testApp, { experimentalAutoDetectLongPolling: true })
    ) as unknown as {
      _databaseId?: { projectId?: string; database?: string };
    };
    assert.equal(firestore._databaseId?.projectId, firebaseConfig.projectId);
    assert.equal(firestore._databaseId?.database, firestoreDatabaseId || '(default)');
  } finally {
    await deleteApp(testApp);
  }
});

test('isBootstrapAdminEmail matches smitkvegad@gmail.com case-insensitively and rejects others', () => {
  assert.equal(BOOTSTRAP_ADMIN_EMAIL, 'smitkvegad@gmail.com');
  assert.equal(isBootstrapAdminEmail('smitkvegad@gmail.com'), true);
  assert.equal(isBootstrapAdminEmail('  SMITKVEGAD@GMAIL.COM  '), true);
  assert.equal(isBootstrapAdminEmail('other@example.com'), false);
  assert.equal(isBootstrapAdminEmail(''), false);
  assert.equal(isBootstrapAdminEmail(null), false);
});

test('planPrimaryAdminBootstrap creates org, full admin member, and user profile on a fresh database', () => {
  const plan = planPrimaryAdminBootstrap({
    orgExists: false,
    memberExists: false,
    userExists: false,
  });
  assert.equal(plan.orgId, 'org_mxlya76b_i5nlao');
  assert.equal(plan.createOrg, true);
  assert.equal(plan.createMember, true);
  assert.equal(plan.upgradeMemberToFullAdmin, false);
  assert.equal(plan.createUser, true);
  assert.equal(plan.updateUserActiveOrg, false);
  assert.equal(plan.hasMutations, true);
});

test('planPrimaryAdminBootstrap upgrades non-admin or partial permissions and repoints user activeOrgId', () => {
  const plan = planPrimaryAdminBootstrap({
    orgExists: true,
    memberExists: true,
    memberRole: 'staff',
    memberPermissions: TECHNICIAN_PERMISSIONS,
    userExists: true,
    userActiveOrgId: 'org_other_123',
  });
  assert.equal(plan.createOrg, false);
  assert.equal(plan.createMember, false);
  assert.equal(plan.upgradeMemberToFullAdmin, true);
  assert.equal(plan.createUser, false);
  assert.equal(plan.updateUserActiveOrg, true);
  assert.equal(plan.hasMutations, true);
});

test('planPrimaryAdminBootstrap is idempotent with zero writes when already configured', () => {
  const plan = planPrimaryAdminBootstrap({
    orgExists: true,
    memberExists: true,
    memberRole: 'admin',
    memberPermissions: { ...FULL_ADMIN_PERMISSIONS },
    userExists: true,
    userActiveOrgId: PRIMARY_ORG_ID,
  });
  assert.equal(plan.hasMutations, false);
  assert.equal(plan.createOrg, false);
  assert.equal(plan.createMember, false);
  assert.equal(plan.upgradeMemberToFullAdmin, false);
  assert.equal(plan.createUser, false);
  assert.equal(plan.updateUserActiveOrg, false);
});

test('primary organization, admin member, and bootstrap admin user profile payloads satisfy schema and full permissions', () => {
  const org = buildPrimaryOrganizationPayload('uid_owner_1');
  assert.equal(org.name, PRIMARY_ORG_NAME);
  assert.equal(org.name, 'Priya Electricals');
  assert.equal(org.ownerId, 'uid_owner_1');
  assert.equal(org.currency, 'INR');

  const member = buildAdminMemberPayload({
    uid: 'uid_owner_1',
    orgId: PRIMARY_ORG_ID,
    email: BOOTSTRAP_ADMIN_EMAIL,
    displayName: 'Smit',
  });
  assert.equal(member.orgId, 'org_mxlya76b_i5nlao');
  assert.equal(member.role, 'admin');
  assert.equal(hasFullAdminPermissions(member.permissions), true);
  assert.equal(hasFullAdminPermissions(TECHNICIAN_PERMISSIONS), false);

  const userProfile = buildBootstrapAdminUserPayload({
    uid: 'uid_owner_1',
    email: BOOTSTRAP_ADMIN_EMAIL,
    displayName: 'Smit',
  });
  assert.equal(userProfile.uid, 'uid_owner_1');
  assert.equal(userProfile.activeOrgId, 'org_mxlya76b_i5nlao');
  assert.equal(userProfile.orgId, 'org_mxlya76b_i5nlao');
  assert.equal(userProfile.orgName, 'Priya Electricals');
  assert.equal(userProfile.role, 'admin');
  assert.equal(hasFullAdminPermissions(userProfile.permissions), true);
});

test('formatFirebaseAuthError and mapSignUpErrorToMessage expose exact Firebase error.code and error.message', () => {
  const weakErr = Object.assign(new Error('Firebase: Password should be at least 6 characters (auth/weak-password).'), {
    code: 'auth/weak-password',
  });
  assert.equal(
    formatFirebaseAuthError(weakErr),
    'auth/weak-password: Firebase: Password should be at least 6 characters (auth/weak-password).'
  );
  assert.equal(
    mapSignUpErrorToMessage(weakErr),
    'auth/weak-password: Firebase: Password should be at least 6 characters (auth/weak-password).'
  );

  const invalidCred = { code: 'auth/invalid-credential', message: 'Firebase: Error (auth/invalid-credential).' };
  assert.equal(
    formatFirebaseAuthError(invalidCred),
    'auth/invalid-credential: Firebase: Error (auth/invalid-credential).'
  );

  assert.equal(formatFirebaseAuthError({ code: 'auth/operation-not-allowed' }), 'auth/operation-not-allowed');
  assert.equal(formatFirebaseAuthError(new Error('Network offline')), 'Network offline');
});

test('formatWorkspaceBootstrapError preserves exact Firebase error.code/message and includes configured database/project guidance', () => {
  const expectedDb = firestoreDatabaseId || '(default)';
  const expectedProject = firebaseConfig.projectId;

  const offlineErr = Object.assign(
    new Error(JSON.stringify({ error: 'Failed to get document because the client is offline.' })),
    { code: 'unavailable' }
  );
  const offlineMsg = formatWorkspaceBootstrapError(offlineErr);
  assert.match(offlineMsg, /unavailable: Failed to get document because the client is offline\./);
  assert.equal(offlineMsg.includes(expectedDb), true);
  assert.equal(offlineMsg.includes(expectedProject), true);

  const permErr = Object.assign(
    new Error(JSON.stringify({ error: 'Missing or insufficient permissions.' })),
    { code: 'permission-denied' }
  );
  const permMsg = formatWorkspaceBootstrapError(permErr);
  assert.match(permMsg, /permission-denied: Missing or insufficient permissions\./);
  assert.match(permMsg, /firestore\.rules/i);
  assert.equal(permMsg.includes(expectedDb), true);
});
