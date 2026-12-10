export type UserRole = 'admin' | 'accountant' | 'viewer';
export type DrCr = 'Dr' | 'Cr';
export type PaymentMode = 'Cash' | 'Bank' | 'UPI' | 'Cheque';
export type AccountType = 'Cash' | 'Bank' | 'UPI';
export type ProjectStatus = 'Active' | 'Completed' | 'On Hold';
export type ItemType = 'Work' | 'Material' | 'Service';
export type ExpenseClassification = 'Direct' | 'Indirect';
export type VoucherType = 'Sale' | 'Purchase' | 'Receipt' | 'Payment' | 'Expense' | 'Transfer' | 'Opening';
export type LedgerCategory = 'Customer' | 'Supplier' | 'BankCash' | 'Sales' | 'Purchase' | 'Expense' | 'Tax';

export type NavSection =
  | 'dashboard'
  | 'sales'
  | 'purchases'
  | 'receipts'
  | 'payments'
  | 'customer-ledger'
  | 'supplier-ledger'
  | 'expenses'
  | 'profit-loss'
  | 'accounts'
  | 'masters'
  | 'reports-settings';

export interface AttachmentRefItem {
  id: string;
  name: string;
  type?: string;
  size?: number;
}

export interface UserProfile {
  id: string;
  orgId: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CompanyProfile {
  id: string;
  orgId: string;
  name: string;
  legalName?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  invoicePrefix: string;
  receiptPrefix: string;
  paymentPrefix: string;
  lowBalanceThreshold: number;
  logoUrl?: string;
  activeFyId?: string;
  passwordProtected?: boolean;
  passwordHash?: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinancialYear {
  id: string;
  orgId: string;
  code: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  isActive: boolean;
  isClosed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  orgId: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  openingBalance: number;
  openingBalanceType: DrCr;
  creditDays?: number;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Supplier {
  id: string;
  orgId: string;
  name: string;
  category?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  openingBalance: number;
  openingBalanceType: DrCr;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Project {
  id: string;
  orgId: string;
  code: string;
  name: string;
  customerId?: string;
  location?: string;
  contractValue?: number;
  startDate?: string;
  status: ProjectStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Item {
  id: string;
  orgId: string;
  name: string;
  type: ItemType;
  unit: string;
  defaultRate: number;
  gstPercent: number;
  hsnSac?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseHead {
  id: string;
  orgId: string;
  name: string;
  classification: ExpenseClassification;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Account {
  id: string;
  orgId: string;
  name: string;
  accountType: AccountType;
  bankName?: string;
  accountNumber?: string;
  ifsc?: string;
  upiId?: string;
  openingBalance: number;
  lowBalanceAlert?: number;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaleItem {
  id: string;
  orgId: string;
  saleId: string;
  lineOrder: number;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Sale {
  id: string;
  orgId: string;
  fyId: string;
  invoiceNo: string;
  date: string; // YYYY-MM-DD
  customerId: string;
  customerName?: string;
  projectId: string;
  projectName?: string;
  subtotal: number;
  gstTotal: number;
  retentionAmount: number;
  deductionAmount: number;
  netAmount: number;
  paidAmount: number;
  remarks?: string;
  itemCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PurchaseItem {
  id: string;
  orgId: string;
  purchaseId: string;
  lineOrder: number;
  itemName: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Purchase {
  id: string;
  orgId: string;
  fyId: string;
  billNo: string;
  date: string;
  supplierId: string;
  supplierName?: string;
  projectId: string;
  projectName?: string;
  subtotal: number;
  gstTotal: number;
  totalAmount: number;
  paidAmount: number;
  remarks?: string;
  attachmentRef?: string;
  attachmentName?: string;
  attachments?: AttachmentRefItem[];
  itemCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Receipt {
  id: string;
  orgId: string;
  fyId: string;
  receiptNo: string;
  date: string;
  customerId: string;
  customerName?: string;
  saleId?: string;
  invoiceNo?: string;
  projectId?: string;
  amount: number;
  mode: PaymentMode;
  accountId: string;
  accountName?: string;
  referenceNo?: string;
  narration?: string;
  reconciled: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  orgId: string;
  fyId: string;
  voucherNo: string;
  date: string;
  supplierId: string;
  supplierName?: string;
  purchaseId?: string;
  billNo?: string;
  projectId?: string;
  amount: number;
  mode: PaymentMode;
  accountId: string;
  accountName?: string;
  referenceNo?: string;
  narration?: string;
  reconciled: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  orgId: string;
  fyId: string;
  voucherNo: string;
  date: string;
  expenseHeadId: string;
  expenseHeadName?: string;
  classification: ExpenseClassification;
  projectId?: string;
  projectName?: string;
  amount: number;
  mode: PaymentMode;
  accountId: string;
  accountName?: string;
  narration?: string;
  attachmentRef?: string;
  attachmentName?: string;
  attachments?: AttachmentRefItem[];
  reconciled: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Transfer {
  id: string;
  orgId: string;
  fyId: string;
  voucherNo: string;
  date: string;
  fromAccountId: string;
  fromAccountName?: string;
  toAccountId: string;
  toAccountName?: string;
  amount: number;
  referenceNo?: string;
  narration?: string;
  reconciled: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerEntry {
  id: string;
  orgId: string;
  fyId: string;
  date: string;
  voucherType: VoucherType;
  voucherId: string;
  voucherNo: string;
  ledgerCategory: LedgerCategory;
  ledgerAccountId: string;
  ledgerAccountName?: string;
  projectId?: string;
  particulars: string;
  debit: number;
  credit: number;
  reconciled: boolean;
  reconciledAt?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  orgId: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RECONCILE' | 'IMPORT' | 'RESTORE' | 'SETTINGS' | 'BACKUP' | 'ACCESS' | 'UNDO';
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export interface ChangeOp {
  col: string;
  docId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface ChangeHistoryEntry {
  id: string;
  orgId: string;
  seq: number;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RECONCILE' | 'IMPORT' | 'RESTORE' | 'SETTINGS';
  entityType: string;
  entityId: string;
  summary: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
  undone: boolean;
  undoneAt?: string;
  undoneBy?: string;
  ops: ChangeOp[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RestoreResult {
  created: number;
  updated: number;
  deleted: number;
  totalChanged: number;
}

export interface AccessInvite {
  id: string;
  orgId: string;
  email: string;
  role: UserRole;
  note?: string;
  active: boolean;
  invitedBy: string;
  invitedByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BackupSettings {
  id: string;
  orgId: string;
  driveEnabled: boolean;
  autoBackupOnChange: boolean;
  driveAccountEmail?: string;
  driveFolderId?: string;
  driveFolderName?: string;
  lastBackupAt?: string;
  lastBackupFileName?: string;
  lastBackupFileId?: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
