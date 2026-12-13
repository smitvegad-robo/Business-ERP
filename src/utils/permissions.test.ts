import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_STAFF_PERMISSIONS,
  FULL_ADMIN_PERMISSIONS,
  TECHNICIAN_PERMISSIONS,
  canAccessView,
  canViewComplaintAmount,
  detectPermissionPreset,
  getCollectionReadAccess,
  getDefaultAllowedView,
  normalizePermissions,
  resolveMemberPermissions,
  summarizeMemberPermissions,
} from './permissions';

test('resolveMemberPermissions grants all permissions to admin regardless of map', () => {
  const perms = resolveMemberPermissions('admin', TECHNICIAN_PERMISSIONS);
  assert.deepEqual(perms, FULL_ADMIN_PERMISSIONS);
});

test('resolveMemberPermissions defaults legacy staff without permissions map to full staff access', () => {
  const perms = resolveMemberPermissions('staff', undefined);
  assert.equal(perms.overview, true);
  assert.equal(perms.bills, true);
  assert.equal(perms.complaints, true);
  assert.equal(perms.complaintsViewAmounts, true);
});

test('normalizePermissions forces complaintsViewAmounts off when complaints is disabled', () => {
  const perms = normalizePermissions({
    overview: true,
    bills: true,
    inventory: false,
    complaints: false,
    complaintsViewAmounts: true,
    reminders: false,
    customers: true,
  });
  assert.equal(perms.complaints, false);
  assert.equal(perms.complaintsViewAmounts, false);
});

test('technician preset only permits complaints and settings, landing directly on complaints', () => {
  assert.equal(detectPermissionPreset('staff', TECHNICIAN_PERMISSIONS), 'technician');
  assert.equal(getDefaultAllowedView('staff', TECHNICIAN_PERMISSIONS), 'complaints');
  assert.equal(canAccessView('complaints', 'staff', TECHNICIAN_PERMISSIONS), true);
  assert.equal(canAccessView('team', 'staff', TECHNICIAN_PERMISSIONS), true);
  assert.equal(canAccessView('overview', 'staff', TECHNICIAN_PERMISSIONS), false);
  assert.equal(canAccessView('bills', 'staff', TECHNICIAN_PERMISSIONS), false);
  assert.equal(canAccessView('create-bill', 'staff', TECHNICIAN_PERMISSIONS), false);
  assert.equal(canAccessView('inventory', 'staff', TECHNICIAN_PERMISSIONS), false);
  assert.equal(canAccessView('reminders', 'staff', TECHNICIAN_PERMISSIONS), false);
  assert.equal(canAccessView('customers', 'staff', TECHNICIAN_PERMISSIONS), false);
  assert.equal(canAccessView('roadmap', 'staff', TECHNICIAN_PERMISSIONS), false);
});

test('canViewComplaintAmount hides amounts on other users complaints for restricted technicians', () => {
  const adminClosedComplaint = { status: 'closed' as const, closedBy: 'demo_admin_01' };
  const techClosedComplaint = { status: 'closed' as const, closedBy: 'demo_tech_03' };
  const openComplaint = { status: 'open' as const, closedBy: '' };

  // Technician cannot see amount on admin-closed complaint
  assert.equal(
    canViewComplaintAmount(adminClosedComplaint, 'demo_tech_03', 'staff', TECHNICIAN_PERMISSIONS),
    false
  );
  // Technician CAN see amount on complaint they closed themselves
  assert.equal(
    canViewComplaintAmount(techClosedComplaint, 'demo_tech_03', 'staff', TECHNICIAN_PERMISSIONS),
    true
  );
  // Open complaint has no closed amount visible to restricted user
  assert.equal(
    canViewComplaintAmount(openComplaint, 'demo_tech_03', 'staff', TECHNICIAN_PERMISSIONS),
    false
  );
  // Admin sees all amounts
  assert.equal(
    canViewComplaintAmount(techClosedComplaint, 'demo_admin_01', 'admin', FULL_ADMIN_PERMISSIONS),
    true
  );
  // Staff with complaintsViewAmounts=true sees all amounts
  assert.equal(
    canViewComplaintAmount(adminClosedComplaint, 'demo_staff_02', 'staff', {
      ...TECHNICIAN_PERMISSIONS,
      complaintsViewAmounts: true,
    }),
    true
  );
});

test('getCollectionReadAccess restricts bills and reminders for complaints-only technician while keeping inventory readable for part auto-sync', () => {
  const access = getCollectionReadAccess('staff', TECHNICIAN_PERMISSIONS);
  assert.equal(access.canReadBills, false);
  assert.equal(access.canReadReminders, false);
  assert.equal(access.canReadComplaints, true);
  assert.equal(access.canReadCustomers, true);
  assert.equal(access.canReadInventory, true);
});

test('summarizeMemberPermissions returns concise human-readable summaries', () => {
  assert.equal(summarizeMemberPermissions('admin', FULL_ADMIN_PERMISSIONS), 'Full Admin Access');
  assert.match(summarizeMemberPermissions('staff', TECHNICIAN_PERMISSIONS), /Technician/i);
  assert.match(summarizeMemberPermissions('staff', BILLING_STAFF_PERMISSIONS), /Billing Staff/i);
});
