export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'CAD' | 'AUD';

export type BillStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'void';

export type DiscountType = 'fixed' | 'percent';

export type PaymentMethod = '' | 'upi' | 'cash';

export type ReminderChannel = 'email' | 'whatsapp' | 'sms' | 'phone';

export type ReminderTone = 'friendly' | 'firm' | 'final';

export type ReminderStatus = 'scheduled' | 'sent' | 'acknowledged';

export type ComplaintStatus = 'open' | 'in_progress' | 'closed';

export type UserRole = 'admin' | 'staff';

export interface UserPermissions {
  overview: boolean;
  bills: boolean;
  inventory: boolean;
  complaints: boolean;
  complaintsViewAmounts: boolean;
  reminders: boolean;
  customers: boolean;
  stone?: boolean;
}

export type PermissionPreset = 'admin' | 'billing_staff' | 'technician' | 'custom';

export type ThemePreference = 'light' | 'dark' | 'system';

export type LanguageCode = 'en' | 'hi' | 'gu';

export type ActiveView =
  | 'overview'
  | 'bills'
  | 'create-bill'
  | 'inventory'
  | 'complaints'
  | 'reminders'
  | 'customers'
  | 'stone'
  | 'team'
  | 'roadmap';

export type WorkspaceMode = 'loading' | 'signed_out' | 'firebase';

export interface Organization {
  id: string;
  name: string;
  taxId: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  defaultPaymentTermsDays: number;
  invoicePrefix: string;
  headerMotto: string;
  mobileNo: string;
  defaultDivision: string;
  termsAndConditions: string;
  address: string;
  paymentInstructions: string;
  reminderBeforeDays: number;
  reminderAfterDays: number;
  ownerId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrgMember {
  uid: string;
  orgId: string;
  email: string;
  displayName: string;
  role: UserRole;
  permissions?: UserPermissions;
  inviteId: string;
  joinedAt?: string;
}

export interface OrgInvite {
  id: string;
  orgId: string;
  orgName: string;
  email: string;
  role: UserRole;
  permissions?: UserPermissions;
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Customer {
  id: string;
  orgId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  billingAddress: string;
  taxId: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BillLineItem {
  id: string;
  inventoryItemId?: string;
  sku: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface BillPaymentRecord {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  receivedBy: string;
  paymentMethod: PaymentMethod;
}

export interface Bill {
  id: string;
  orgId: string;
  billNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  division: string;
  currency: CurrencyCode;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  paymentTerms: string;
  items: BillLineItem[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  previousPendingAmount?: number;
  previousPendingBillIds?: string[];
  previousPendingBillNumbers?: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: BillStatus;
  paymentReceivedBy?: string;
  paymentMethod?: PaymentMethod;
  payments?: BillPaymentRecord[];
  notes: string;
  reminderCount: number;
  lastReminderAt: string; // ISO string or ''
  nextReminderDate: string; // YYYY-MM-DD or ''
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaymentReminder {
  id: string;
  orgId: string;
  billId: string;
  billNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  channel: ReminderChannel;
  tone: ReminderTone;
  subject: string;
  message: string;
  status: ReminderStatus;
  scheduledFor: string; // YYYY-MM-DD or ''
  sentAt: string; // ISO string or ''
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ComplaintPartUsed {
  itemId: string;
  itemName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
}

export interface Complaint {
  id: string;
  orgId: string;
  complaintNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  division: string;
  issueDescription: string;
  reportedDate: string; // YYYY-MM-DD
  status: ComplaintStatus;
  assignedTo: string;
  workDone: string;
  partsUsed: ComplaintPartUsed[];
  amountReceived: number;
  currency: CurrencyCode;
  closedDate: string; // YYYY-MM-DD or ''
  closedBy: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryItem {
  id: string;
  orgId: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  lowStockThreshold: number;
  currency: CurrencyCode;
  notes: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export type StoneClientType = 'both' | 'customer' | 'supplier';

export type StoneTransactionType = 'sale' | 'purchase';

export type StonePaymentStatus = 'paid' | 'partial' | 'unpaid';

export type StoneOpeningBalanceType = 'receivable' | 'payable';

export interface StoneClient {
  id: string;
  orgId: string;
  name: string;
  company: string;
  code: string;
  clientType: StoneClientType;
  phone: string;
  notes: string;
  isFixed: boolean;
  openingBalance?: number;
  openingBalanceType?: StoneOpeningBalanceType;
  openingSales?: number;
  openingPurchases?: number;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StoneTransaction {
  id: string;
  orgId: string;
  clientId: string;
  clientName: string;
  clientCompany: string;
  clientCode: string;
  type: StoneTransactionType;
  date: string; // YYYY-MM-DD
  quantity: number;
  unit: string;
  rate: number;
  totalAmount: number;
  paymentStatus: StonePaymentStatus;
  amountPaid: number;
  notes: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ErpUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
}
