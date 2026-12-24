import type { ActiveView, Complaint, PermissionPreset, UserPermissions, UserRole } from '../types/erp';

export const FULL_ADMIN_PERMISSIONS: UserPermissions = {
  overview: true,
  bills: true,
  inventory: true,
  complaints: true,
  complaintsViewAmounts: true,
  reminders: true,
  customers: true,
  stone: true,
};

export const DEFAULT_STAFF_PERMISSIONS: UserPermissions = {
  overview: true,
  bills: true,
  inventory: true,
  complaints: true,
  complaintsViewAmounts: true,
  reminders: true,
  customers: true,
  stone: false,
};

export const BILLING_STAFF_PERMISSIONS: UserPermissions = {
  overview: true,
  bills: true,
  inventory: true,
  complaints: true,
  complaintsViewAmounts: false,
  reminders: true,
  customers: true,
  stone: false,
};

export const TECHNICIAN_PERMISSIONS: UserPermissions = {
  overview: false,
  bills: false,
  inventory: false,
  complaints: true,
  complaintsViewAmounts: false,
  reminders: false,
  customers: false,
  stone: false,
};

export interface PermissionDefinition {
  key: keyof UserPermissions;
  label: string;
  description: string;
  parentKey?: keyof UserPermissions;
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  {
    key: 'overview',
    label: 'Billing Overview & KPIs',
    description: 'View revenue summary, collected totals, and overdue dashboard',
  },
  {
    key: 'bills',
    label: 'Sales Bills & Invoices',
    description: 'Create, edit, export PDF, and record payments on customer bills',
  },
  {
    key: 'inventory',
    label: 'Inventory Catalog',
    description: 'View stock prices, add items, and adjust stock quantities',
  },
  {
    key: 'complaints',
    label: 'Complaints & Repairs',
    description: 'View service complaints, log new issues, and close repairs with parts used',
  },
  {
    key: 'complaintsViewAmounts',
    label: 'View Amounts on Other Complaints',
    description: 'See money collected on complaints closed by other staff and view total complaint collections',
    parentKey: 'complaints',
  },
  {
    key: 'reminders',
    label: 'Payment Reminders',
    description: 'View overdue queues and send WhatsApp or email follow-ups',
  },
  {
    key: 'customers',
    label: 'Customers Directory',
    description: 'View, add, and update customer contact profiles',
  },
  {
    key: 'stone',
    label: 'Stone Business Dashboard',
    description: 'View Stone sales, purchases, wholesale clients, and add/edit client entries',
  },
];

export function normalizePermissions(raw?: Partial<UserPermissions> | null): UserPermissions {
  const complaintsEnabled = Boolean(raw?.complaints);
  return {
    overview: Boolean(raw?.overview),
    bills: Boolean(raw?.bills),
    inventory: Boolean(raw?.inventory),
    complaints: complaintsEnabled,
    complaintsViewAmounts: complaintsEnabled && Boolean(raw?.complaintsViewAmounts),
    reminders: Boolean(raw?.reminders),
    customers: Boolean(raw?.customers),
    stone: Boolean(raw?.stone),
  };
}

export function resolveMemberPermissions(
  role: UserRole,
  permissions?: Partial<UserPermissions> | null
): UserPermissions {
  if (role === 'admin') {
    return { ...FULL_ADMIN_PERMISSIONS };
  }
  if (!permissions || typeof permissions !== 'object') {
    return { ...DEFAULT_STAFF_PERMISSIONS };
  }
  return normalizePermissions(permissions);
}

export function getPresetPermissions(preset: Exclude<PermissionPreset, 'custom'>): {
  role: UserRole;
  permissions: UserPermissions;
} {
  switch (preset) {
    case 'admin':
      return { role: 'admin', permissions: { ...FULL_ADMIN_PERMISSIONS } };
    case 'technician':
      return { role: 'staff', permissions: { ...TECHNICIAN_PERMISSIONS } };
    case 'billing_staff':
    default:
      return { role: 'staff', permissions: { ...BILLING_STAFF_PERMISSIONS } };
  }
}

function arePermissionsEqual(a: UserPermissions, b: UserPermissions): boolean {
  return (
    a.overview === b.overview &&
    a.bills === b.bills &&
    a.inventory === b.inventory &&
    a.complaints === b.complaints &&
    a.complaintsViewAmounts === b.complaintsViewAmounts &&
    a.reminders === b.reminders &&
    a.customers === b.customers &&
    Boolean(a.stone) === Boolean(b.stone)
  );
}

export function detectPermissionPreset(role: UserRole, permissions: UserPermissions): PermissionPreset {
  if (role === 'admin') return 'admin';
  const normalized = normalizePermissions(permissions);
  if (arePermissionsEqual(normalized, TECHNICIAN_PERMISSIONS)) return 'technician';
  if (arePermissionsEqual(normalized, BILLING_STAFF_PERMISSIONS)) return 'billing_staff';
  return 'custom';
}

export function canAccessView(
  view: ActiveView,
  role: UserRole,
  permissions: UserPermissions
): boolean {
  if (role === 'admin') return true;

  switch (view) {
    case 'overview':
      return permissions.overview;
    case 'bills':
    case 'create-bill':
      return permissions.bills;
    case 'inventory':
      return permissions.inventory;
    case 'complaints':
      return permissions.complaints;
    case 'reminders':
      return permissions.reminders;
    case 'customers':
      return permissions.customers;
    case 'stone':
      return Boolean(permissions.stone);
    case 'team':
      return true; // Settings view stays accessible for theme & own permission summary
    case 'roadmap':
      return false;
    default:
      return false;
  }
}

export function getDefaultAllowedView(role: UserRole, permissions: UserPermissions): ActiveView {
  if (role === 'admin') return 'overview';
  const ordered: ActiveView[] = [
    'overview',
    'complaints',
    'bills',
    'inventory',
    'reminders',
    'customers',
    'stone',
    'team',
  ];
  for (const view of ordered) {
    if (canAccessView(view, role, permissions)) {
      return view;
    }
  }
  return 'team';
}

/**
 * Returns true if the current user is allowed to see `amountReceived` on a specific complaint.
 * - Admins and users with `complaintsViewAmounts` can see amounts on all complaints.
 * - Restricted users (e.g. technicians without `complaintsViewAmounts`) can ONLY see the amount
 *   on closed complaints they themselves closed (`closedBy === currentUserUid`), never on others' complaints.
 */
export function canViewComplaintAmount(
  complaint: Pick<Complaint, 'status' | 'closedBy'>,
  currentUserUid: string,
  role: UserRole,
  permissions: UserPermissions
): boolean {
  if (role === 'admin' || permissions.complaintsViewAmounts) {
    return true;
  }
  if (!currentUserUid) return false;
  return complaint.status === 'closed' && complaint.closedBy === currentUserUid;
}

export function summarizeMemberPermissions(role: UserRole, permissions: UserPermissions): string {
  if (role === 'admin') return 'Full Admin Access';
  const preset = detectPermissionPreset(role, permissions);
  if (preset === 'technician') {
    return 'Technician · Complaints Only (Other Amounts Hidden)';
  }
  if (preset === 'billing_staff') {
    return 'Billing Staff (Other Complaint Amounts Hidden)';
  }

  const labels: string[] = [];
  if (permissions.overview) labels.push('Overview');
  if (permissions.bills) labels.push('Bills');
  if (permissions.inventory) labels.push('Inventory');
  if (permissions.complaints) {
    labels.push(permissions.complaintsViewAmounts ? 'Complaints (All Amounts)' : 'Complaints (Amounts Hidden)');
  }
  if (permissions.reminders) labels.push('Reminders');
  if (permissions.customers) labels.push('Customers');
  if (permissions.stone) labels.push('Stone');

  return labels.length > 0 ? labels.join(', ') : 'Settings Only';
}

export function getCollectionReadAccess(role: UserRole, permissions: UserPermissions) {
  const resolved = resolveMemberPermissions(role, permissions);
  return {
    canReadBills: resolved.bills || resolved.overview || resolved.reminders,
    canReadCustomers: resolved.customers || resolved.bills || resolved.complaints,
    canReadReminders: resolved.reminders,
    canReadComplaints: resolved.complaints,
    // Inventory items are readable by complaints/bills users so part replacement & sales auto-sync work seamlessly
    canReadInventory: resolved.inventory || resolved.bills || resolved.complaints,
    canReadStone: role === 'admin' || Boolean(resolved.stone),
  };
}
