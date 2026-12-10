import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
  WriteBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AccessInvite,
  Account,
  AttachmentRefItem,
  AuditLog,
  ChangeHistoryEntry,
  ChangeOp,
  CompanyProfile,
  Customer,
  Expense,
  ExpenseHead,
  FinancialYear,
  Item,
  LedgerEntry,
  Payment,
  Project,
  Purchase,
  PurchaseItem,
  Receipt,
  RestoreResult,
  Sale,
  SaleItem,
  Supplier,
  Transfer,
  UserProfile,
  UserRole,
} from '../types/erp';
import { DEFAULT_ORG_ID, emailToInviteId, round2, safeId } from '../utils/format';
import { deleteLocalAttachmentsByIds, restoreAttachmentsFromBackup } from '../utils/attachments';

export const MAX_UNDO_HISTORY = 200;
export const COMPANY_RESET_PIN = '9769535604';

function sanitizeAttachmentRefs(
  list?: AttachmentRefItem[],
  legacyRef?: string,
  legacyName?: string
): AttachmentRefItem[] {
  const result: AttachmentRefItem[] = [];
  const seen = new Set<string>();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      result.push({
        id: String(item.id).trim().slice(0, 128),
        name: String(item.name || 'Attachment').trim().slice(0, 200) || 'Attachment',
        ...(item.type ? { type: String(item.type).slice(0, 100) } : {}),
        ...(item.size !== undefined ? { size: Number(item.size) || 0 } : {}),
      });
      if (result.length >= 15) break;
    }
  }
  if (result.length === 0 && legacyRef && legacyRef.trim()) {
    result.push({
      id: legacyRef.trim().slice(0, 128),
      name: (legacyName || 'Attachment').trim().slice(0, 200) || 'Attachment',
    });
  }
  return result;
}

export type ShareableMasterCollection =
  | 'customers'
  | 'suppliers'
  | 'projects'
  | 'items'
  | 'expense_heads';

export interface ActorInfo {
  uid: string;
  email: string;
  role: 'admin' | 'accountant' | 'viewer';
}

let currentActiveOrgId: string = DEFAULT_ORG_ID;

export function setActiveAccountingOrgId(orgId: string) {
  currentActiveOrgId = orgId && orgId.trim() ? orgId.trim() : DEFAULT_ORG_ID;
}

export function getActiveAccountingOrgId(): string {
  return currentActiveOrgId;
}

let trackedHistoryIdsNewestFirst: string[] = [];

export function syncTrackedChangeHistoryIds(idsNewestFirst: string[]) {
  trackedHistoryIdsNewestFirst = [...idsNewestFirst];
}

const PARENT_RESTORE_ORDER = [
  'company',
  'financial_years',
  'customers',
  'suppliers',
  'projects',
  'items',
  'expense_heads',
  'accounts',
  'sales',
  'purchases',
  'receipts',
  'payments',
  'expenses',
  'transfers',
] as const;

const CHILD_RESTORE_ORDER = ['sale_items', 'purchase_items', 'ledger_entries'] as const;

const ALL_ERP_COLLECTIONS = [...PARENT_RESTORE_ORDER, ...CHILD_RESTORE_ORDER] as const;

const MUTABLE_UPDATE_KEYS: Record<string, string[]> = {
  company: [
    'name',
    'legalName',
    'address',
    'city',
    'state',
    'pincode',
    'phone',
    'email',
    'gstin',
    'pan',
    'invoicePrefix',
    'receiptPrefix',
    'paymentPrefix',
    'lowBalanceThreshold',
    'logoUrl',
    'activeFyId',
    'passwordProtected',
    'passwordHash',
    'updatedBy',
  ],
  financial_years: ['label', 'isActive', 'isClosed'],
  customers: [
    'name',
    'contactPerson',
    'phone',
    'email',
    'gstin',
    'address',
    'openingBalance',
    'openingBalanceType',
    'creditDays',
    'isActive',
  ],
  suppliers: [
    'name',
    'category',
    'contactPerson',
    'phone',
    'email',
    'gstin',
    'address',
    'openingBalance',
    'openingBalanceType',
    'isActive',
  ],
  projects: ['code', 'name', 'customerId', 'location', 'contractValue', 'startDate', 'status'],
  items: ['name', 'type', 'unit', 'defaultRate', 'gstPercent', 'hsnSac', 'isActive'],
  expense_heads: ['name', 'classification', 'isActive'],
  accounts: [
    'name',
    'accountType',
    'bankName',
    'accountNumber',
    'ifsc',
    'upiId',
    'openingBalance',
    'lowBalanceAlert',
    'isActive',
  ],
  sales: [
    'fyId',
    'invoiceNo',
    'date',
    'customerId',
    'customerName',
    'projectId',
    'projectName',
    'subtotal',
    'gstTotal',
    'retentionAmount',
    'deductionAmount',
    'netAmount',
    'paidAmount',
    'remarks',
    'itemCount',
  ],
  sale_items: [
    'lineOrder',
    'description',
    'quantity',
    'unit',
    'rate',
    'amount',
    'gstPercent',
    'gstAmount',
    'totalAmount',
  ],
  purchases: [
    'fyId',
    'billNo',
    'date',
    'supplierId',
    'supplierName',
    'projectId',
    'projectName',
    'subtotal',
    'gstTotal',
    'totalAmount',
    'paidAmount',
    'remarks',
    'attachmentRef',
    'attachmentName',
    'attachments',
    'itemCount',
  ],
  purchase_items: [
    'lineOrder',
    'itemName',
    'quantity',
    'unit',
    'rate',
    'amount',
    'gstPercent',
    'gstAmount',
    'totalAmount',
  ],
  receipts: [
    'fyId',
    'receiptNo',
    'date',
    'customerId',
    'customerName',
    'saleId',
    'invoiceNo',
    'projectId',
    'amount',
    'mode',
    'accountId',
    'accountName',
    'referenceNo',
    'narration',
    'reconciled',
  ],
  payments: [
    'fyId',
    'voucherNo',
    'date',
    'supplierId',
    'supplierName',
    'purchaseId',
    'billNo',
    'projectId',
    'amount',
    'mode',
    'accountId',
    'accountName',
    'referenceNo',
    'narration',
    'reconciled',
  ],
  expenses: [
    'fyId',
    'voucherNo',
    'date',
    'expenseHeadId',
    'expenseHeadName',
    'classification',
    'projectId',
    'projectName',
    'amount',
    'mode',
    'accountId',
    'accountName',
    'narration',
    'attachmentRef',
    'attachmentName',
    'attachments',
    'reconciled',
  ],
  transfers: [
    'fyId',
    'voucherNo',
    'date',
    'fromAccountId',
    'fromAccountName',
    'toAccountId',
    'toAccountName',
    'amount',
    'referenceNo',
    'narration',
    'reconciled',
  ],
  ledger_entries: ['reconciled', 'reconciledAt'],
};

function sanitizeSnapshot(raw: Record<string, unknown> | undefined | null): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'id' || k === 'createdAt' || k === 'updatedAt' || v === undefined) continue;
    clean[k] = v;
  }
  return clean;
}

function buildCreatePayloadFromSnapshot(
  col: string,
  target: Record<string, unknown>,
  actorUid: string,
  orgIdOverride?: string
): Record<string, unknown> {
  const clean = sanitizeSnapshot(target) || {};
  const targetOrgId = orgIdOverride || currentActiveOrgId;
  return {
    ...clean,
    orgId: targetOrgId,
    ...(col !== 'company' && col !== 'financial_years' ? { createdBy: actorUid } : {}),
    ...(col === 'company' ? { updatedBy: actorUid } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildUpdatePayloadFromSnapshot(
  col: string,
  target: Record<string, unknown>,
  current?: Record<string, unknown> | null
): Record<string, unknown> {
  const allowed = MUTABLE_UPDATE_KEYS[col] || [];
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  for (const key of allowed) {
    if (target[key] !== undefined) {
      payload[key] = target[key];
    } else if (current && current[key] !== undefined) {
      payload[key] = deleteField();
    }
  }
  return payload;
}

function canUpdateInPlace(
  col: string,
  current: Record<string, unknown>,
  target: Record<string, unknown>
): boolean {
  const allowed = new Set(MUTABLE_UPDATE_KEYS[col] || []);
  const keys = new Set([...Object.keys(current), ...Object.keys(target)]);
  for (const k of keys) {
    if (k === 'id' || k === 'orgId' || k === 'createdBy' || k === 'updatedBy' || k === 'createdAt' || k === 'updatedAt') {
      continue;
    }
    if (JSON.stringify(current[k] ?? null) !== JSON.stringify(target[k] ?? null) && !allowed.has(k)) {
      return false;
    }
  }
  return true;
}

function docsDiffer(current: Record<string, unknown>, target: Record<string, unknown>): boolean {
  const ignore = new Set(['id', 'orgId', 'createdBy', 'updatedBy', 'createdAt', 'updatedAt']);
  const keys = new Set([...Object.keys(current), ...Object.keys(target)]);
  for (const k of keys) {
    if (ignore.has(k)) continue;
    if (JSON.stringify(current[k] ?? null) !== JSON.stringify(target[k] ?? null)) {
      return true;
    }
  }
  return false;
}

function addAuditLogToBatch(
  batch: WriteBatch,
  actor: ActorInfo,
  action: AuditLog['action'],
  entityType: string,
  entityId: string,
  summary: string,
  orgIdOverride?: string
) {
  const logId = safeId('log');
  batch.set(doc(db, 'audit_logs', logId), {
    orgId: orgIdOverride || currentActiveOrgId,
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    action,
    entityType,
    entityId,
    summary: summary.slice(0, 400),
    createdAt: serverTimestamp(),
  });
}

function addChangeHistoryToBatch(
  batch: WriteBatch,
  actor: ActorInfo,
  action: ChangeHistoryEntry['action'],
  entityType: string,
  entityId: string,
  summary: string,
  ops: ChangeOp[],
  orgIdOverride?: string
) {
  if (ops.length === 0) return;
  const targetOrgId = orgIdOverride || currentActiveOrgId;
  const trimmedOps = ops.slice(0, 250);
  const chgId = safeId('chg');
  batch.set(doc(db, 'change_history', chgId), {
    orgId: targetOrgId,
    seq: Date.now(),
    action,
    entityType: entityType.slice(0, 40),
    entityId: entityId.slice(0, 128),
    summary: summary.slice(0, 400),
    userId: actor.uid,
    userEmail: actor.email.slice(0, 200),
    userRole: actor.role,
    undone: false,
    undoneAt: '',
    undoneBy: '',
    ops: trimmedOps,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (targetOrgId === currentActiveOrgId) {
    trackedHistoryIdsNewestFirst.unshift(chgId);
    if (trackedHistoryIdsNewestFirst.length > MAX_UNDO_HISTORY) {
      const excess = trackedHistoryIdsNewestFirst.splice(MAX_UNDO_HISTORY);
      for (const oldId of excess.slice(0, 20)) {
        batch.delete(doc(db, 'change_history', oldId));
      }
    }
  }
}

async function deleteVoucherLedgerEntries(
  batch: WriteBatch,
  voucherId: string
): Promise<ChangeOp[]> {
  const q = query(
    collection(db, 'ledger_entries'),
    where('orgId', '==', currentActiveOrgId),
    where('voucherId', '==', voucherId)
  );
  const snap = await getDocs(q);
  const ops: ChangeOp[] = [];
  snap.forEach((d) => {
    batch.delete(d.ref);
    ops.push({
      col: 'ledger_entries',
      docId: d.id,
      before: sanitizeSnapshot(d.data()),
      after: null,
    });
  });
  return ops;
}

// ============================================================================
// SALE ENTRY (Double Entry: Dr Customer, Cr Sales Income, Cr GST Output Tax)
// ============================================================================
export interface SaleInput {
  id?: string;
  fyId: string;
  invoiceNo: string;
  date: string;
  customerId: string;
  customerName: string;
  projectId: string;
  projectName: string;
  retentionAmount: number;
  deductionAmount: number;
  paidAmount?: number;
  remarks?: string;
  existingCreatedAt?: unknown;
  existingCreatedBy?: string;
  items: Array<{
    description: string;
    quantity: number;
    unit: string;
    rate: number;
    gstPercent: number;
  }>;
}

export async function saveSaleWithLedger(input: SaleInput, actor: ActorInfo): Promise<string> {
  const isEdit = Boolean(input.id);
  const saleId = input.id || safeId('sale');
  const batch = writeBatch(db);

  try {
    let subtotal = 0;
    let gstTotal = 0;

    const computedItems = input.items.map((it, idx) => {
      const amount = round2(it.quantity * it.rate);
      const gstAmount = round2((amount * it.gstPercent) / 100);
      const totalAmount = round2(amount + gstAmount);
      subtotal = round2(subtotal + amount);
      gstTotal = round2(gstTotal + gstAmount);
      return {
        id: safeId('si'),
        lineOrder: idx + 1,
        description: it.description.trim().slice(0, 300),
        quantity: Number(it.quantity),
        unit: it.unit.trim().slice(0, 24),
        rate: round2(it.rate),
        amount,
        gstPercent: round2(it.gstPercent),
        gstAmount,
        totalAmount,
      };
    });

    const retentionAmount = round2(input.retentionAmount);
    const deductionAmount = round2(input.deductionAmount);
    const netAmount = round2(Math.max(0, subtotal + gstTotal - retentionAmount - deductionAmount));
    const paidAmount = round2(input.paidAmount || 0);

    const changeOps: ChangeOp[] = [];
    const saleMutablePayload = {
      fyId: input.fyId,
      invoiceNo: input.invoiceNo.trim().slice(0, 40),
      date: input.date,
      customerId: input.customerId,
      customerName: input.customerName.slice(0, 160),
      projectId: input.projectId,
      projectName: input.projectName.slice(0, 160),
      subtotal,
      gstTotal,
      retentionAmount,
      deductionAmount,
      netAmount,
      paidAmount,
      remarks: (input.remarks || '').slice(0, 500),
      itemCount: computedItems.length,
    };

    if (isEdit) {
      const oldSaleSnap = await getDoc(doc(db, 'sales', saleId));
      const beforeSale = oldSaleSnap.exists() ? sanitizeSnapshot(oldSaleSnap.data()) : null;

      const oldItemsSnap = await getDocs(
        query(collection(db, 'sale_items'), where('orgId', '==', currentActiveOrgId), where('saleId', '==', saleId))
      );
      oldItemsSnap.forEach((d) => {
        batch.delete(d.ref);
        changeOps.push({ col: 'sale_items', docId: d.id, before: sanitizeSnapshot(d.data()), after: null });
      });
      const oldLeOps = await deleteVoucherLedgerEntries(batch, saleId);
      changeOps.push(...oldLeOps);

      batch.update(doc(db, 'sales', saleId), {
        ...saleMutablePayload,
        updatedAt: serverTimestamp(),
      });
      changeOps.push({
        col: 'sales',
        docId: saleId,
        before: beforeSale,
        after: { ...(beforeSale || { orgId: currentActiveOrgId, createdBy: actor.uid }), ...saleMutablePayload },
      });
    } else {
      const newSaleDoc = {
        orgId: currentActiveOrgId,
        ...saleMutablePayload,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'sales', saleId), {
        ...newSaleDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'sales', docId: saleId, before: null, after: newSaleDoc });
    }

    for (const item of computedItems) {
      const itemDoc = {
        orgId: currentActiveOrgId,
        saleId,
        lineOrder: item.lineOrder,
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        rate: item.rate,
        amount: item.amount,
        gstPercent: item.gstPercent,
        gstAmount: item.gstAmount,
        totalAmount: item.totalAmount,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'sale_items', item.id), {
        ...itemDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'sale_items', docId: item.id, before: null, after: itemDoc });
    }

    // Double-entry postings
    const particulars = `RCC Sale Inv ${input.invoiceNo} · ${input.projectName}`;
    // 1. Debit Customer Receivable
    const leCustId = safeId('le');
    const leCustDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Sale',
      voucherId: saleId,
      voucherNo: input.invoiceNo,
      ledgerCategory: 'Customer',
      ledgerAccountId: input.customerId,
      ledgerAccountName: input.customerName,
      projectId: input.projectId,
      particulars: particulars.slice(0, 300),
      debit: netAmount,
      credit: 0,
      reconciled: false,
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leCustId), {
      ...leCustDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leCustId, before: null, after: leCustDoc });

    // 2. Credit Sales Revenue (net of retention/deduction)
    const netTaxableSale = round2(Math.max(0, netAmount - gstTotal));
    const leSaleId = safeId('le');
    const leSaleDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Sale',
      voucherId: saleId,
      voucherNo: input.invoiceNo,
      ledgerCategory: 'Sales',
      ledgerAccountId: 'sales-revenue',
      ledgerAccountName: 'RCC Contract Sales',
      projectId: input.projectId,
      particulars: `${input.customerName} · ${input.projectName}`.slice(0, 300),
      debit: 0,
      credit: netTaxableSale,
      reconciled: false,
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leSaleId), {
      ...leSaleDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leSaleId, before: null, after: leSaleDoc });

    // 3. Credit GST Output (if > 0)
    if (gstTotal > 0) {
      const leGstId = safeId('le');
      const leGstDoc = {
        orgId: currentActiveOrgId,
        fyId: input.fyId,
        date: input.date,
        voucherType: 'Sale',
        voucherId: saleId,
        voucherNo: input.invoiceNo,
        ledgerCategory: 'Tax',
        ledgerAccountId: 'gst-output',
        ledgerAccountName: 'GST Output Payable',
        projectId: input.projectId,
        particulars: `Output GST on ${input.invoiceNo}`.slice(0, 300),
        debit: 0,
        credit: gstTotal,
        reconciled: false,
        reconciledAt: '',
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'ledger_entries', leGstId), {
        ...leGstDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'ledger_entries', docId: leGstId, before: null, after: leGstDoc });
    }

    const summary = `${isEdit ? 'Updated' : 'Created'} Sale Invoice ${input.invoiceNo} for ${input.customerName} (₹${netAmount.toLocaleString('en-IN')})`;
    addAuditLogToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Sale', saleId, summary);
    addChangeHistoryToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Sale', saleId, summary, changeOps);

    await batch.commit();
    return saleId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sales/${saleId}`);
  }
}

export async function deleteSaleWithLedger(sale: Sale, actor: ActorInfo): Promise<void> {
  const batch = writeBatch(db);
  try {
    const changeOps: ChangeOp[] = [];
    const saleSnap = await getDoc(doc(db, 'sales', sale.id));
    const beforeSale = saleSnap.exists()
      ? sanitizeSnapshot(saleSnap.data())
      : sanitizeSnapshot(sale as unknown as Record<string, unknown>);

    const itemsSnap = await getDocs(
      query(collection(db, 'sale_items'), where('orgId', '==', currentActiveOrgId), where('saleId', '==', sale.id))
    );
    itemsSnap.forEach((d) => {
      batch.delete(d.ref);
      changeOps.push({ col: 'sale_items', docId: d.id, before: sanitizeSnapshot(d.data()), after: null });
    });
    const leOps = await deleteVoucherLedgerEntries(batch, sale.id);
    changeOps.push(...leOps);
    batch.delete(doc(db, 'sales', sale.id));
    if (beforeSale) {
      changeOps.push({ col: 'sales', docId: sale.id, before: beforeSale, after: null });
    }
    const summary = `Deleted Sale Invoice ${sale.invoiceNo} (${sale.customerName || ''})`;
    addAuditLogToBatch(batch, actor, 'DELETE', 'Sale', sale.id, summary);
    addChangeHistoryToBatch(batch, actor, 'DELETE', 'Sale', sale.id, summary, changeOps);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sales/${sale.id}`);
  }
}

// ============================================================================
// PURCHASE ENTRY (Double Entry: Dr Purchase Expense, Dr GST Input, Cr Supplier)
// ============================================================================
export interface PurchaseInput {
  id?: string;
  fyId: string;
  billNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  projectId: string;
  projectName: string;
  paidAmount?: number;
  remarks?: string;
  attachmentRef?: string;
  attachmentName?: string;
  attachments?: AttachmentRefItem[];
  items: Array<{
    itemName: string;
    quantity: number;
    unit: string;
    rate: number;
    gstPercent: number;
  }>;
}

export async function savePurchaseWithLedger(input: PurchaseInput, actor: ActorInfo): Promise<string> {
  const isEdit = Boolean(input.id);
  const purchaseId = input.id || safeId('pur');
  const batch = writeBatch(db);

  try {
    let subtotal = 0;
    let gstTotal = 0;

    const computedItems = input.items.map((it, idx) => {
      const amount = round2(it.quantity * it.rate);
      const gstAmount = round2((amount * it.gstPercent) / 100);
      const totalAmount = round2(amount + gstAmount);
      subtotal = round2(subtotal + amount);
      gstTotal = round2(gstTotal + gstAmount);
      return {
        id: safeId('pi'),
        lineOrder: idx + 1,
        itemName: it.itemName.trim().slice(0, 200),
        quantity: Number(it.quantity),
        unit: it.unit.trim().slice(0, 24),
        rate: round2(it.rate),
        amount,
        gstPercent: round2(it.gstPercent),
        gstAmount,
        totalAmount,
      };
    });

    const totalAmount = round2(subtotal + gstTotal);
    const paidAmount = round2(input.paidAmount || 0);

    const changeOps: ChangeOp[] = [];
    const attachments = sanitizeAttachmentRefs(input.attachments, input.attachmentRef, input.attachmentName);
    const purchaseMutablePayload = {
      fyId: input.fyId,
      billNo: input.billNo.trim().slice(0, 40),
      date: input.date,
      supplierId: input.supplierId,
      supplierName: input.supplierName.slice(0, 160),
      projectId: input.projectId,
      projectName: input.projectName.slice(0, 160),
      subtotal,
      gstTotal,
      totalAmount,
      paidAmount,
      remarks: (input.remarks || '').slice(0, 500),
      attachmentRef: (attachments[0]?.id || '').slice(0, 160),
      attachmentName: (attachments[0]?.name || '').slice(0, 200),
      attachments,
      itemCount: computedItems.length,
    };

    if (isEdit) {
      const oldPurSnap = await getDoc(doc(db, 'purchases', purchaseId));
      const beforePur = oldPurSnap.exists() ? sanitizeSnapshot(oldPurSnap.data()) : null;

      const oldSnap = await getDocs(
        query(collection(db, 'purchase_items'), where('orgId', '==', currentActiveOrgId), where('purchaseId', '==', purchaseId))
      );
      oldSnap.forEach((d) => {
        batch.delete(d.ref);
        changeOps.push({ col: 'purchase_items', docId: d.id, before: sanitizeSnapshot(d.data()), after: null });
      });
      const oldLeOps = await deleteVoucherLedgerEntries(batch, purchaseId);
      changeOps.push(...oldLeOps);

      batch.update(doc(db, 'purchases', purchaseId), {
        ...purchaseMutablePayload,
        updatedAt: serverTimestamp(),
      });
      changeOps.push({
        col: 'purchases',
        docId: purchaseId,
        before: beforePur,
        after: { ...(beforePur || { orgId: currentActiveOrgId, createdBy: actor.uid }), ...purchaseMutablePayload },
      });
    } else {
      const newPurDoc = {
        orgId: currentActiveOrgId,
        ...purchaseMutablePayload,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'purchases', purchaseId), {
        ...newPurDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'purchases', docId: purchaseId, before: null, after: newPurDoc });
    }

    for (const item of computedItems) {
      const itemDoc = {
        orgId: currentActiveOrgId,
        purchaseId,
        lineOrder: item.lineOrder,
        itemName: item.itemName,
        quantity: item.quantity,
        unit: item.unit,
        rate: item.rate,
        amount: item.amount,
        gstPercent: item.gstPercent,
        gstAmount: item.gstAmount,
        totalAmount: item.totalAmount,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'purchase_items', item.id), {
        ...itemDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'purchase_items', docId: item.id, before: null, after: itemDoc });
    }

    // 1. Credit Supplier Payable
    const leSupId = safeId('le');
    const leSupDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Purchase',
      voucherId: purchaseId,
      voucherNo: input.billNo,
      ledgerCategory: 'Supplier',
      ledgerAccountId: input.supplierId,
      ledgerAccountName: input.supplierName,
      projectId: input.projectId,
      particulars: `Material/Service Bill ${input.billNo} · ${input.projectName}`.slice(0, 300),
      debit: 0,
      credit: totalAmount,
      reconciled: false,
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leSupId), {
      ...leSupDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leSupId, before: null, after: leSupDoc });

    // 2. Debit Purchase Direct Cost
    const lePurId = safeId('le');
    const lePurDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Purchase',
      voucherId: purchaseId,
      voucherNo: input.billNo,
      ledgerCategory: 'Purchase',
      ledgerAccountId: 'material-purchase',
      ledgerAccountName: 'Material & Subcontract Purchases',
      projectId: input.projectId,
      particulars: `${input.supplierName} · ${input.projectName}`.slice(0, 300),
      debit: subtotal,
      credit: 0,
      reconciled: false,
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', lePurId), {
      ...lePurDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: lePurId, before: null, after: lePurDoc });

    // 3. Debit GST Input Credit
    if (gstTotal > 0) {
      const leGstId = safeId('le');
      const leGstDoc = {
        orgId: currentActiveOrgId,
        fyId: input.fyId,
        date: input.date,
        voucherType: 'Purchase',
        voucherId: purchaseId,
        voucherNo: input.billNo,
        ledgerCategory: 'Tax',
        ledgerAccountId: 'gst-input',
        ledgerAccountName: 'GST Input Tax Credit',
        projectId: input.projectId,
        particulars: `Input GST on Bill ${input.billNo}`.slice(0, 300),
        debit: gstTotal,
        credit: 0,
        reconciled: false,
        reconciledAt: '',
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'ledger_entries', leGstId), {
        ...leGstDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'ledger_entries', docId: leGstId, before: null, after: leGstDoc });
    }

    const summary = `${isEdit ? 'Updated' : 'Created'} Purchase Bill ${input.billNo} from ${input.supplierName} (₹${totalAmount.toLocaleString('en-IN')})`;
    addAuditLogToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Purchase', purchaseId, summary);
    addChangeHistoryToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Purchase', purchaseId, summary, changeOps);

    await batch.commit();
    return purchaseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `purchases/${purchaseId}`);
  }
}

export async function deletePurchaseWithLedger(purchase: Purchase, actor: ActorInfo): Promise<void> {
  const batch = writeBatch(db);
  try {
    const changeOps: ChangeOp[] = [];
    const purSnap = await getDoc(doc(db, 'purchases', purchase.id));
    const beforePur = purSnap.exists()
      ? sanitizeSnapshot(purSnap.data())
      : sanitizeSnapshot(purchase as unknown as Record<string, unknown>);

    const itemsSnap = await getDocs(
      query(collection(db, 'purchase_items'), where('orgId', '==', currentActiveOrgId), where('purchaseId', '==', purchase.id))
    );
    itemsSnap.forEach((d) => {
      batch.delete(d.ref);
      changeOps.push({ col: 'purchase_items', docId: d.id, before: sanitizeSnapshot(d.data()), after: null });
    });
    const leOps = await deleteVoucherLedgerEntries(batch, purchase.id);
    changeOps.push(...leOps);
    batch.delete(doc(db, 'purchases', purchase.id));
    if (beforePur) {
      changeOps.push({ col: 'purchases', docId: purchase.id, before: beforePur, after: null });
    }
    const summary = `Deleted Purchase Bill ${purchase.billNo} (${purchase.supplierName || ''})`;
    addAuditLogToBatch(batch, actor, 'DELETE', 'Purchase', purchase.id, summary);
    addChangeHistoryToBatch(batch, actor, 'DELETE', 'Purchase', purchase.id, summary, changeOps);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchases/${purchase.id}`);
  }
}

// ============================================================================
// RECEIPT (Double Entry: Dr Bank/Cash Account, Cr Customer)
// ============================================================================
export interface ReceiptInput {
  id?: string;
  fyId: string;
  receiptNo: string;
  date: string;
  customerId: string;
  customerName: string;
  saleId?: string;
  invoiceNo?: string;
  projectId?: string;
  amount: number;
  mode: Receipt['mode'];
  accountId: string;
  accountName: string;
  referenceNo?: string;
  narration?: string;
  reconciled?: boolean;
  previousSaleId?: string;
  previousAmount?: number;
}

export async function saveReceiptWithLedger(
  input: ReceiptInput,
  allSales: Sale[],
  actor: ActorInfo
): Promise<string> {
  const isEdit = Boolean(input.id);
  const receiptId = input.id || safeId('rec');
  const batch = writeBatch(db);
  const amount = round2(input.amount);

  try {
    const changeOps: ChangeOp[] = [];
    const recMutablePayload = {
      fyId: input.fyId,
      receiptNo: input.receiptNo.trim().slice(0, 40),
      date: input.date,
      customerId: input.customerId,
      customerName: input.customerName.slice(0, 160),
      saleId: input.saleId || '',
      invoiceNo: input.invoiceNo || '',
      projectId: input.projectId || '',
      amount,
      mode: input.mode,
      accountId: input.accountId,
      accountName: input.accountName.slice(0, 120),
      referenceNo: (input.referenceNo || '').slice(0, 80),
      narration: (input.narration || '').slice(0, 400),
      reconciled: Boolean(input.reconciled),
    };

    if (isEdit) {
      const oldSnap = await getDoc(doc(db, 'receipts', receiptId));
      const beforeRec = oldSnap.exists() ? sanitizeSnapshot(oldSnap.data()) : null;
      const leOps = await deleteVoucherLedgerEntries(batch, receiptId);
      changeOps.push(...leOps);
      batch.update(doc(db, 'receipts', receiptId), {
        ...recMutablePayload,
        updatedAt: serverTimestamp(),
      });
      changeOps.push({
        col: 'receipts',
        docId: receiptId,
        before: beforeRec,
        after: { ...(beforeRec || { orgId: currentActiveOrgId, createdBy: actor.uid }), ...recMutablePayload },
      });
    } else {
      const newRecDoc = {
        orgId: currentActiveOrgId,
        ...recMutablePayload,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'receipts', receiptId), {
        ...newRecDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'receipts', docId: receiptId, before: null, after: newRecDoc });
    }

    // Update linked invoice paidAmount cleanly using fresh Firestore read
    let effectivePrevSaleId = input.previousSaleId || '';
    let effectivePrevAmount = Number(input.previousAmount || 0);
    if (isEdit) {
      const existingRecOp = changeOps.find((op) => op.col === 'receipts' && op.docId === receiptId);
      if (existingRecOp?.before) {
        effectivePrevSaleId = String(existingRecOp.before.saleId || effectivePrevSaleId || '');
        effectivePrevAmount = Number(existingRecOp.before.amount ?? effectivePrevAmount ?? 0);
      }
    }

    if (effectivePrevSaleId && effectivePrevSaleId !== input.saleId) {
      const oldSaleSnap = await getDoc(doc(db, 'sales', effectivePrevSaleId));
      const fallbackOldSale = allSales.find((s) => s.id === effectivePrevSaleId);
      const oldSaleData = oldSaleSnap.exists()
        ? sanitizeSnapshot(oldSaleSnap.data())
        : fallbackOldSale
        ? sanitizeSnapshot(fallbackOldSale as unknown as Record<string, unknown>)
        : null;
      if (oldSaleData) {
        const curPaid = Number(oldSaleData.paidAmount || 0);
        const nextPaid = round2(Math.max(0, curPaid - effectivePrevAmount));
        batch.update(doc(db, 'sales', effectivePrevSaleId), {
          paidAmount: nextPaid,
          updatedAt: serverTimestamp(),
        });
        changeOps.push({
          col: 'sales',
          docId: effectivePrevSaleId,
          before: oldSaleData,
          after: { ...oldSaleData, paidAmount: nextPaid },
        });
      }
    }
    if (input.saleId) {
      const targetSaleSnap = await getDoc(doc(db, 'sales', input.saleId));
      const fallbackTargetSale = allSales.find((s) => s.id === input.saleId);
      const targetSaleData = targetSaleSnap.exists()
        ? sanitizeSnapshot(targetSaleSnap.data())
        : fallbackTargetSale
        ? sanitizeSnapshot(fallbackTargetSale as unknown as Record<string, unknown>)
        : null;
      if (targetSaleData) {
        const curPaid = Number(targetSaleData.paidAmount || 0);
        const prevDelta = effectivePrevSaleId === input.saleId ? effectivePrevAmount : 0;
        const newPaid = round2(Math.max(0, curPaid - prevDelta + amount));
        batch.update(doc(db, 'sales', input.saleId), {
          paidAmount: newPaid,
          updatedAt: serverTimestamp(),
        });
        changeOps.push({
          col: 'sales',
          docId: input.saleId,
          before: targetSaleData,
          after: { ...targetSaleData, paidAmount: newPaid },
        });
      }
    }

    const particulars = input.invoiceNo
      ? `Receipt ${input.receiptNo} agst ${input.invoiceNo} (${input.mode})`
      : `Advance Receipt ${input.receiptNo} (${input.mode})`;

    // 1. Debit Bank/Cash
    const leBankId = safeId('le');
    const leBankDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Receipt',
      voucherId: receiptId,
      voucherNo: input.receiptNo,
      ledgerCategory: 'BankCash',
      ledgerAccountId: input.accountId,
      ledgerAccountName: input.accountName,
      projectId: input.projectId || '',
      particulars: `From ${input.customerName} · ${particulars}`.slice(0, 300),
      debit: amount,
      credit: 0,
      reconciled: Boolean(input.reconciled),
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leBankId), {
      ...leBankDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leBankId, before: null, after: leBankDoc });

    // 2. Credit Customer
    const leCustId = safeId('le');
    const leCustDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Receipt',
      voucherId: receiptId,
      voucherNo: input.receiptNo,
      ledgerCategory: 'Customer',
      ledgerAccountId: input.customerId,
      ledgerAccountName: input.customerName,
      projectId: input.projectId || '',
      particulars: `${particulars} · ${input.accountName}`.slice(0, 300),
      debit: 0,
      credit: amount,
      reconciled: Boolean(input.reconciled),
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leCustId), {
      ...leCustDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leCustId, before: null, after: leCustDoc });

    const summary = `${isEdit ? 'Updated' : 'Recorded'} Receipt ${input.receiptNo} from ${input.customerName} (₹${amount.toLocaleString('en-IN')})`;
    addAuditLogToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Receipt', receiptId, summary);
    addChangeHistoryToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Receipt', receiptId, summary, changeOps);

    await batch.commit();
    return receiptId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `receipts/${receiptId}`);
  }
}

export async function deleteReceiptWithLedger(receipt: Receipt, allSales: Sale[], actor: ActorInfo): Promise<void> {
  const batch = writeBatch(db);
  try {
    const changeOps: ChangeOp[] = [];
    const recSnap = await getDoc(doc(db, 'receipts', receipt.id));
    const beforeRec = recSnap.exists()
      ? sanitizeSnapshot(recSnap.data())
      : sanitizeSnapshot(receipt as unknown as Record<string, unknown>);

    const leOps = await deleteVoucherLedgerEntries(batch, receipt.id);
    changeOps.push(...leOps);
    if (receipt.saleId) {
      const targetSaleSnap = await getDoc(doc(db, 'sales', receipt.saleId));
      const fallbackSale = allSales.find((s) => s.id === receipt.saleId);
      const beforeSale = targetSaleSnap.exists()
        ? sanitizeSnapshot(targetSaleSnap.data())
        : fallbackSale
        ? sanitizeSnapshot(fallbackSale as unknown as Record<string, unknown>)
        : null;
      if (beforeSale) {
        const curPaid = Number(beforeSale.paidAmount || 0);
        const nextPaid = round2(Math.max(0, curPaid - receipt.amount));
        batch.update(doc(db, 'sales', receipt.saleId), {
          paidAmount: nextPaid,
          updatedAt: serverTimestamp(),
        });
        changeOps.push({
          col: 'sales',
          docId: receipt.saleId,
          before: beforeSale,
          after: { ...beforeSale, paidAmount: nextPaid },
        });
      }
    }
    batch.delete(doc(db, 'receipts', receipt.id));
    if (beforeRec) {
      changeOps.push({ col: 'receipts', docId: receipt.id, before: beforeRec, after: null });
    }
    const summary = `Deleted Receipt ${receipt.receiptNo} (${receipt.customerName || ''})`;
    addAuditLogToBatch(batch, actor, 'DELETE', 'Receipt', receipt.id, summary);
    addChangeHistoryToBatch(batch, actor, 'DELETE', 'Receipt', receipt.id, summary, changeOps);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `receipts/${receipt.id}`);
  }
}

// ============================================================================
// PAYMENT (Double Entry: Dr Supplier, Cr Bank/Cash Account)
// ============================================================================
export interface PaymentInput {
  id?: string;
  fyId: string;
  voucherNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  purchaseId?: string;
  billNo?: string;
  projectId?: string;
  amount: number;
  mode: Payment['mode'];
  accountId: string;
  accountName: string;
  referenceNo?: string;
  narration?: string;
  reconciled?: boolean;
  previousPurchaseId?: string;
  previousAmount?: number;
}

export async function savePaymentWithLedger(
  input: PaymentInput,
  allPurchases: Purchase[],
  actor: ActorInfo
): Promise<string> {
  const isEdit = Boolean(input.id);
  const paymentId = input.id || safeId('pay');
  const batch = writeBatch(db);
  const amount = round2(input.amount);

  try {
    const changeOps: ChangeOp[] = [];
    const payMutablePayload = {
      fyId: input.fyId,
      voucherNo: input.voucherNo.trim().slice(0, 40),
      date: input.date,
      supplierId: input.supplierId,
      supplierName: input.supplierName.slice(0, 160),
      purchaseId: input.purchaseId || '',
      billNo: input.billNo || '',
      projectId: input.projectId || '',
      amount,
      mode: input.mode,
      accountId: input.accountId,
      accountName: input.accountName.slice(0, 120),
      referenceNo: (input.referenceNo || '').slice(0, 80),
      narration: (input.narration || '').slice(0, 400),
      reconciled: Boolean(input.reconciled),
    };

    if (isEdit) {
      const oldSnap = await getDoc(doc(db, 'payments', paymentId));
      const beforePay = oldSnap.exists() ? sanitizeSnapshot(oldSnap.data()) : null;
      const leOps = await deleteVoucherLedgerEntries(batch, paymentId);
      changeOps.push(...leOps);
      batch.update(doc(db, 'payments', paymentId), {
        ...payMutablePayload,
        updatedAt: serverTimestamp(),
      });
      changeOps.push({
        col: 'payments',
        docId: paymentId,
        before: beforePay,
        after: { ...(beforePay || { orgId: currentActiveOrgId, createdBy: actor.uid }), ...payMutablePayload },
      });
    } else {
      const newPayDoc = {
        orgId: currentActiveOrgId,
        ...payMutablePayload,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'payments', paymentId), {
        ...newPayDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'payments', docId: paymentId, before: null, after: newPayDoc });
    }

    let effectivePrevPurchaseId = input.previousPurchaseId || '';
    let effectivePrevAmount = Number(input.previousAmount || 0);
    if (isEdit) {
      const existingPayOp = changeOps.find((op) => op.col === 'payments' && op.docId === paymentId);
      if (existingPayOp?.before) {
        effectivePrevPurchaseId = String(existingPayOp.before.purchaseId || effectivePrevPurchaseId || '');
        effectivePrevAmount = Number(existingPayOp.before.amount ?? effectivePrevAmount ?? 0);
      }
    }

    if (effectivePrevPurchaseId && effectivePrevPurchaseId !== input.purchaseId) {
      const oldPurSnap = await getDoc(doc(db, 'purchases', effectivePrevPurchaseId));
      const fallbackOldPur = allPurchases.find((p) => p.id === effectivePrevPurchaseId);
      const beforePur = oldPurSnap.exists()
        ? sanitizeSnapshot(oldPurSnap.data())
        : fallbackOldPur
        ? sanitizeSnapshot(fallbackOldPur as unknown as Record<string, unknown>)
        : null;
      if (beforePur) {
        const curPaid = Number(beforePur.paidAmount || 0);
        const nextPaid = round2(Math.max(0, curPaid - effectivePrevAmount));
        batch.update(doc(db, 'purchases', effectivePrevPurchaseId), {
          paidAmount: nextPaid,
          updatedAt: serverTimestamp(),
        });
        changeOps.push({
          col: 'purchases',
          docId: effectivePrevPurchaseId,
          before: beforePur,
          after: { ...beforePur, paidAmount: nextPaid },
        });
      }
    }
    if (input.purchaseId) {
      const targetPurSnap = await getDoc(doc(db, 'purchases', input.purchaseId));
      const fallbackPur = allPurchases.find((p) => p.id === input.purchaseId);
      const beforePur = targetPurSnap.exists()
        ? sanitizeSnapshot(targetPurSnap.data())
        : fallbackPur
        ? sanitizeSnapshot(fallbackPur as unknown as Record<string, unknown>)
        : null;
      if (beforePur) {
        const curPaid = Number(beforePur.paidAmount || 0);
        const prevDelta = effectivePrevPurchaseId === input.purchaseId ? effectivePrevAmount : 0;
        const newPaid = round2(Math.max(0, curPaid - prevDelta + amount));
        batch.update(doc(db, 'purchases', input.purchaseId), {
          paidAmount: newPaid,
          updatedAt: serverTimestamp(),
        });
        changeOps.push({
          col: 'purchases',
          docId: input.purchaseId,
          before: beforePur,
          after: { ...beforePur, paidAmount: newPaid },
        });
      }
    }

    const particulars = input.billNo
      ? `Payment ${input.voucherNo} agst Bill ${input.billNo} (${input.mode})`
      : `Advance Payment ${input.voucherNo} (${input.mode})`;

    // 1. Debit Supplier
    const leSupId = safeId('le');
    const leSupDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Payment',
      voucherId: paymentId,
      voucherNo: input.voucherNo,
      ledgerCategory: 'Supplier',
      ledgerAccountId: input.supplierId,
      ledgerAccountName: input.supplierName,
      projectId: input.projectId || '',
      particulars: `${particulars} · ${input.accountName}`.slice(0, 300),
      debit: amount,
      credit: 0,
      reconciled: Boolean(input.reconciled),
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leSupId), {
      ...leSupDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leSupId, before: null, after: leSupDoc });

    // 2. Credit Bank/Cash
    const leBankId = safeId('le');
    const leBankDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Payment',
      voucherId: paymentId,
      voucherNo: input.voucherNo,
      ledgerCategory: 'BankCash',
      ledgerAccountId: input.accountId,
      ledgerAccountName: input.accountName,
      projectId: input.projectId || '',
      particulars: `To ${input.supplierName} · ${particulars}`.slice(0, 300),
      debit: 0,
      credit: amount,
      reconciled: Boolean(input.reconciled),
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leBankId), {
      ...leBankDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leBankId, before: null, after: leBankDoc });

    const summary = `${isEdit ? 'Updated' : 'Recorded'} Payment ${input.voucherNo} to ${input.supplierName} (₹${amount.toLocaleString('en-IN')})`;
    addAuditLogToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Payment', paymentId, summary);
    addChangeHistoryToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Payment', paymentId, summary, changeOps);

    await batch.commit();
    return paymentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function deletePaymentWithLedger(payment: Payment, allPurchases: Purchase[], actor: ActorInfo): Promise<void> {
  const batch = writeBatch(db);
  try {
    const changeOps: ChangeOp[] = [];
    const paySnap = await getDoc(doc(db, 'payments', payment.id));
    const beforePay = paySnap.exists()
      ? sanitizeSnapshot(paySnap.data())
      : sanitizeSnapshot(payment as unknown as Record<string, unknown>);

    const leOps = await deleteVoucherLedgerEntries(batch, payment.id);
    changeOps.push(...leOps);
    if (payment.purchaseId) {
      const targetPurSnap = await getDoc(doc(db, 'purchases', payment.purchaseId));
      const fallbackPur = allPurchases.find((p) => p.id === payment.purchaseId);
      const beforePur = targetPurSnap.exists()
        ? sanitizeSnapshot(targetPurSnap.data())
        : fallbackPur
        ? sanitizeSnapshot(fallbackPur as unknown as Record<string, unknown>)
        : null;
      if (beforePur) {
        const curPaid = Number(beforePur.paidAmount || 0);
        const nextPaid = round2(Math.max(0, curPaid - payment.amount));
        batch.update(doc(db, 'purchases', payment.purchaseId), {
          paidAmount: nextPaid,
          updatedAt: serverTimestamp(),
        });
        changeOps.push({
          col: 'purchases',
          docId: payment.purchaseId,
          before: beforePur,
          after: { ...beforePur, paidAmount: nextPaid },
        });
      }
    }
    batch.delete(doc(db, 'payments', payment.id));
    if (beforePay) {
      changeOps.push({ col: 'payments', docId: payment.id, before: beforePay, after: null });
    }
    const summary = `Deleted Payment ${payment.voucherNo} (${payment.supplierName || ''})`;
    addAuditLogToBatch(batch, actor, 'DELETE', 'Payment', payment.id, summary);
    addChangeHistoryToBatch(batch, actor, 'DELETE', 'Payment', payment.id, summary, changeOps);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `payments/${payment.id}`);
  }
}

// ============================================================================
// EXPENSE (Double Entry: Dr Expense Head, Cr Bank/Cash Account)
// ============================================================================
export interface ExpenseInput {
  id?: string;
  fyId: string;
  voucherNo: string;
  date: string;
  expenseHeadId: string;
  expenseHeadName: string;
  classification: 'Direct' | 'Indirect';
  projectId?: string;
  projectName?: string;
  amount: number;
  mode: Expense['mode'];
  accountId: string;
  accountName: string;
  narration?: string;
  attachmentRef?: string;
  attachmentName?: string;
  attachments?: AttachmentRefItem[];
  reconciled?: boolean;
}

export async function saveExpenseWithLedger(input: ExpenseInput, actor: ActorInfo): Promise<string> {
  const isEdit = Boolean(input.id);
  const expenseId = input.id || safeId('exp');
  const batch = writeBatch(db);
  const amount = round2(input.amount);

  try {
    const changeOps: ChangeOp[] = [];
    const attachments = sanitizeAttachmentRefs(input.attachments, input.attachmentRef, input.attachmentName);
    const expMutablePayload = {
      fyId: input.fyId,
      voucherNo: input.voucherNo.trim().slice(0, 40),
      date: input.date,
      expenseHeadId: input.expenseHeadId,
      expenseHeadName: input.expenseHeadName.slice(0, 120),
      classification: input.classification,
      projectId: input.projectId || '',
      projectName: (input.projectName || '').slice(0, 160),
      amount,
      mode: input.mode,
      accountId: input.accountId,
      accountName: input.accountName.slice(0, 120),
      narration: (input.narration || '').slice(0, 400),
      attachmentRef: (attachments[0]?.id || '').slice(0, 160),
      attachmentName: (attachments[0]?.name || '').slice(0, 200),
      attachments,
      reconciled: Boolean(input.reconciled),
    };

    if (isEdit) {
      const oldSnap = await getDoc(doc(db, 'expenses', expenseId));
      const beforeExp = oldSnap.exists() ? sanitizeSnapshot(oldSnap.data()) : null;
      const leOps = await deleteVoucherLedgerEntries(batch, expenseId);
      changeOps.push(...leOps);
      batch.update(doc(db, 'expenses', expenseId), {
        ...expMutablePayload,
        updatedAt: serverTimestamp(),
      });
      changeOps.push({
        col: 'expenses',
        docId: expenseId,
        before: beforeExp,
        after: { ...(beforeExp || { orgId: currentActiveOrgId, createdBy: actor.uid }), ...expMutablePayload },
      });
    } else {
      const newExpDoc = {
        orgId: currentActiveOrgId,
        ...expMutablePayload,
        createdBy: actor.uid,
      };
      batch.set(doc(db, 'expenses', expenseId), {
        ...newExpDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'expenses', docId: expenseId, before: null, after: newExpDoc });
    }

    const siteTag = input.projectName ? ` · ${input.projectName}` : '';
    const desc = `${input.expenseHeadName}${siteTag}${input.narration ? ` — ${input.narration}` : ''}`;

    // 1. Debit Expense Head
    const leExpId = safeId('le');
    const leExpDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Expense',
      voucherId: expenseId,
      voucherNo: input.voucherNo,
      ledgerCategory: 'Expense',
      ledgerAccountId: input.expenseHeadId,
      ledgerAccountName: input.expenseHeadName,
      projectId: input.projectId || '',
      particulars: desc.slice(0, 300),
      debit: amount,
      credit: 0,
      reconciled: Boolean(input.reconciled),
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leExpId), {
      ...leExpDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leExpId, before: null, after: leExpDoc });

    // 2. Credit Bank/Cash
    const leBankId = safeId('le');
    const leBankDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Expense',
      voucherId: expenseId,
      voucherNo: input.voucherNo,
      ledgerCategory: 'BankCash',
      ledgerAccountId: input.accountId,
      ledgerAccountName: input.accountName,
      projectId: input.projectId || '',
      particulars: `${input.expenseHeadName}${siteTag}`.slice(0, 300),
      debit: 0,
      credit: amount,
      reconciled: Boolean(input.reconciled),
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leBankId), {
      ...leBankDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leBankId, before: null, after: leBankDoc });

    const summary = `${isEdit ? 'Updated' : 'Recorded'} Expense ${input.voucherNo} (${input.expenseHeadName}: ₹${amount.toLocaleString('en-IN')})`;
    addAuditLogToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Expense', expenseId, summary);
    addChangeHistoryToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', 'Expense', expenseId, summary, changeOps);

    await batch.commit();
    return expenseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${expenseId}`);
  }
}

export async function deleteExpenseWithLedger(expense: Expense, actor: ActorInfo): Promise<void> {
  const batch = writeBatch(db);
  try {
    const changeOps: ChangeOp[] = [];
    const expSnap = await getDoc(doc(db, 'expenses', expense.id));
    const beforeExp = expSnap.exists()
      ? sanitizeSnapshot(expSnap.data())
      : sanitizeSnapshot(expense as unknown as Record<string, unknown>);

    const leOps = await deleteVoucherLedgerEntries(batch, expense.id);
    changeOps.push(...leOps);
    batch.delete(doc(db, 'expenses', expense.id));
    if (beforeExp) {
      changeOps.push({ col: 'expenses', docId: expense.id, before: beforeExp, after: null });
    }
    const summary = `Deleted Expense ${expense.voucherNo} (${expense.expenseHeadName || ''})`;
    addAuditLogToBatch(batch, actor, 'DELETE', 'Expense', expense.id, summary);
    addChangeHistoryToBatch(batch, actor, 'DELETE', 'Expense', expense.id, summary, changeOps);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.id}`);
  }
}

// ============================================================================
// INTER-ACCOUNT TRANSFER (Contra: Dr ToAccount, Cr FromAccount)
// ============================================================================
export interface TransferInput {
  id?: string;
  fyId: string;
  voucherNo: string;
  date: string;
  fromAccountId: string;
  fromAccountName: string;
  toAccountId: string;
  toAccountName: string;
  amount: number;
  referenceNo?: string;
  narration?: string;
}

export async function saveTransferWithLedger(input: TransferInput, actor: ActorInfo): Promise<string> {
  const transferId = input.id || safeId('trf');
  const batch = writeBatch(db);
  const amount = round2(input.amount);

  try {
    const changeOps: ChangeOp[] = [];
    const trfDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      voucherNo: input.voucherNo.trim().slice(0, 40),
      date: input.date,
      fromAccountId: input.fromAccountId,
      fromAccountName: input.fromAccountName.slice(0, 120),
      toAccountId: input.toAccountId,
      toAccountName: input.toAccountName.slice(0, 120),
      amount,
      referenceNo: (input.referenceNo || '').slice(0, 80),
      narration: (input.narration || '').slice(0, 400),
      reconciled: false,
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'transfers', transferId), {
      ...trfDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'transfers', docId: transferId, before: null, after: trfDoc });

    // Debit Destination Account
    const leToId = safeId('le');
    const leToDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Transfer',
      voucherId: transferId,
      voucherNo: input.voucherNo,
      ledgerCategory: 'BankCash',
      ledgerAccountId: input.toAccountId,
      ledgerAccountName: input.toAccountName,
      projectId: '',
      particulars: `Contra Transfer from ${input.fromAccountName}`.slice(0, 300),
      debit: amount,
      credit: 0,
      reconciled: false,
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leToId), {
      ...leToDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leToId, before: null, after: leToDoc });

    // Credit Source Account
    const leFromId = safeId('le');
    const leFromDoc = {
      orgId: currentActiveOrgId,
      fyId: input.fyId,
      date: input.date,
      voucherType: 'Transfer',
      voucherId: transferId,
      voucherNo: input.voucherNo,
      ledgerCategory: 'BankCash',
      ledgerAccountId: input.fromAccountId,
      ledgerAccountName: input.fromAccountName,
      projectId: '',
      particulars: `Contra Transfer to ${input.toAccountName}`.slice(0, 300),
      debit: 0,
      credit: amount,
      reconciled: false,
      reconciledAt: '',
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'ledger_entries', leFromId), {
      ...leFromDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    changeOps.push({ col: 'ledger_entries', docId: leFromId, before: null, after: leFromDoc });

    const summary = `Contra Transfer ${input.voucherNo}: ${input.fromAccountName} → ${input.toAccountName} (₹${amount.toLocaleString('en-IN')})`;
    addAuditLogToBatch(batch, actor, 'CREATE', 'Transfer', transferId, summary);
    addChangeHistoryToBatch(batch, actor, 'CREATE', 'Transfer', transferId, summary, changeOps);

    await batch.commit();
    return transferId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `transfers/${transferId}`);
  }
}

export async function toggleLedgerReconciliation(
  entry: LedgerEntry,
  reconciled: boolean,
  actor: ActorInfo
): Promise<void> {
  const batch = writeBatch(db);
  try {
    const beforeEntry = sanitizeSnapshot(entry as unknown as Record<string, unknown>);
    const nextReconciledAt = reconciled ? new Date().toISOString().slice(0, 10) : '';
    batch.update(doc(db, 'ledger_entries', entry.id), {
      reconciled,
      reconciledAt: nextReconciledAt,
      updatedAt: serverTimestamp(),
    });
    const summary = `${reconciled ? 'Cleared' : 'Uncleared'} bank entry ${entry.voucherNo} (${entry.ledgerAccountName || ''})`;
    addAuditLogToBatch(batch, actor, 'RECONCILE', 'LedgerEntry', entry.id, summary);
    if (beforeEntry) {
      addChangeHistoryToBatch(batch, actor, 'RECONCILE', 'LedgerEntry', entry.id, summary, [
        {
          col: 'ledger_entries',
          docId: entry.id,
          before: beforeEntry,
          after: { ...beforeEntry, reconciled, reconciledAt: nextReconciledAt },
        },
      ]);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ledger_entries/${entry.id}`);
  }
}

// ============================================================================
// MASTERS CRUD + COMPANY SETTINGS + ROLE MANAGEMENT
// ============================================================================
export async function saveMasterRecord<T extends Record<string, unknown>>(
  collectionName: 'customers' | 'suppliers' | 'projects' | 'items' | 'expense_heads' | 'accounts' | 'financial_years',
  id: string | undefined,
  payload: T,
  actor: ActorInfo,
  label: string
): Promise<string> {
  const isEdit = Boolean(id);
  const docId = id || safeId(collectionName.slice(0, 4));
  const batch = writeBatch(db);

  try {
    const changeOps: ChangeOp[] = [];
    if (isEdit) {
      const existingSnap = await getDoc(doc(db, collectionName, docId));
      const beforeDoc = existingSnap.exists() ? sanitizeSnapshot(existingSnap.data()) : null;
      batch.update(doc(db, collectionName, docId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      if (beforeDoc) {
        changeOps.push({
          col: collectionName,
          docId,
          before: beforeDoc,
          after: { ...beforeDoc, ...payload },
        });
      }
    } else {
      const newDoc = {
        ...payload,
        orgId: currentActiveOrgId,
        ...(collectionName !== 'financial_years' ? { createdBy: actor.uid } : {}),
      };
      batch.set(doc(db, collectionName, docId), {
        ...newDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: collectionName, docId, before: null, after: newDoc });
    }

    const summary = `${isEdit ? 'Updated' : 'Created'} ${collectionName.replace('_', ' ')}: ${label}`;
    addAuditLogToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', collectionName, docId, summary);
    addChangeHistoryToBatch(batch, actor, isEdit ? 'UPDATE' : 'CREATE', collectionName, docId, summary, changeOps);

    await batch.commit();
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${collectionName}/${docId}`);
  }
}

export async function deleteMasterRecord(
  collectionName: 'customers' | 'suppliers' | 'projects' | 'items' | 'expense_heads' | 'accounts' | 'financial_years',
  docId: string,
  label: string,
  actor: ActorInfo
): Promise<void> {
  const batch = writeBatch(db);
  try {
    const existingSnap = await getDoc(doc(db, collectionName, docId));
    const beforeDoc = existingSnap.exists() ? sanitizeSnapshot(existingSnap.data()) : null;
    batch.delete(doc(db, collectionName, docId));
    const summary = `Deleted ${collectionName.replace('_', ' ')}: ${label}`;
    addAuditLogToBatch(batch, actor, 'DELETE', collectionName, docId, summary);
    if (beforeDoc) {
      addChangeHistoryToBatch(batch, actor, 'DELETE', collectionName, docId, summary, [
        { col: collectionName, docId, before: beforeDoc, after: null },
      ]);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${docId}`);
  }
}

export async function saveCompanyProfile(
  company: Omit<CompanyProfile, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  isExisting: boolean,
  actor: ActorInfo,
  companyDocId = 'company-default',
  targetOrgId = currentActiveOrgId
): Promise<void> {
  const batch = writeBatch(db);
  const cleanCompany: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(company)) {
    if (v !== undefined) cleanCompany[k] = v;
  }
  try {
    const changeOps: ChangeOp[] = [];
    if (isExisting) {
      const oldSnap = await getDoc(doc(db, 'company', companyDocId));
      const beforeComp = oldSnap.exists() ? sanitizeSnapshot(oldSnap.data()) : null;
      batch.update(doc(db, 'company', companyDocId), {
        ...cleanCompany,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
      if (beforeComp) {
        changeOps.push({
          col: 'company',
          docId: companyDocId,
          before: beforeComp,
          after: { ...beforeComp, ...cleanCompany, updatedBy: actor.uid },
        });
      }
    } else {
      const newComp = {
        ...cleanCompany,
        orgId: targetOrgId,
        updatedBy: actor.uid,
      };
      batch.set(doc(db, 'company', companyDocId), {
        ...newComp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      changeOps.push({ col: 'company', docId: companyDocId, before: null, after: newComp });
    }
    const summary = `Updated company profile (${company.name})`;
    addAuditLogToBatch(batch, actor, 'SETTINGS', 'Company', companyDocId, summary, targetOrgId);
    addChangeHistoryToBatch(batch, actor, 'SETTINGS', 'Company', companyDocId, summary, changeOps, targetOrgId);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `company/${companyDocId}`);
  }
}

export async function createNewCompanyProfile(
  companyInput: Omit<CompanyProfile, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  actor: ActorInfo
): Promise<{ companyDocId: string; orgId: string }> {
  const orgId = safeId('org');
  const companyDocId = safeId('comp');
  const fyId = `${orgId}-fy-2026-27`;
  const cashAccId = safeId('acc');
  const batch = writeBatch(db);

  const cleanCompany: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(companyInput)) {
    if (v !== undefined) cleanCompany[k] = v;
  }

  try {
    const fyDoc = {
      orgId,
      code: '2026-27',
      label: 'FY 2026-27',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      isActive: true,
      isClosed: false,
    };
    batch.set(doc(db, 'financial_years', fyId), {
      ...fyDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const cashDoc = {
      orgId,
      name: 'Cash in Hand',
      accountType: 'Cash',
      openingBalance: 0,
      lowBalanceAlert: 5000,
      isActive: true,
      createdBy: actor.uid,
    };
    batch.set(doc(db, 'accounts', cashAccId), {
      ...cashDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const newComp = {
      ...cleanCompany,
      orgId,
      activeFyId: companyInput.activeFyId || fyId,
      passwordProtected: Boolean(companyInput.passwordProtected),
      passwordHash: companyInput.passwordHash || '',
      updatedBy: actor.uid,
    };
    batch.set(doc(db, 'company', companyDocId), {
      ...newComp,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const summary = `Created new company profile: ${companyInput.name}`;
    addAuditLogToBatch(batch, actor, 'SETTINGS', 'Company', companyDocId, summary, orgId);
    await batch.commit();
    return { companyDocId, orgId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `company/${companyDocId}`);
  }
}

export async function updateUserRole(
  targetUser: UserProfile,
  newRole: UserProfile['role'],
  active: boolean,
  actor: ActorInfo
): Promise<void> {
  const batch = writeBatch(db);
  try {
    batch.update(doc(db, 'users', targetUser.id), {
      role: newRole,
      active,
      updatedAt: serverTimestamp(),
    });
    addAuditLogToBatch(
      batch,
      actor,
      'SETTINGS',
      'User',
      targetUser.id,
      `Updated user ${targetUser.email} role to ${newRole} (${active ? 'Active' : 'Disabled'})`
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.id}`);
  }
}

export async function importOpeningBalancesBatch(
  rows: Array<{
    partyType: 'Customer' | 'Supplier';
    name: string;
    phone: string;
    gstin: string;
    openingBalance: number;
    openingBalanceType: 'Dr' | 'Cr';
    address: string;
  }>,
  existingCustomers: Customer[],
  existingSuppliers: Supplier[],
  actor: ActorInfo
): Promise<number> {
  const batch = writeBatch(db);
  const changeOps: ChangeOp[] = [];
  let count = 0;

  try {
    for (const row of rows.slice(0, 200)) {
      if (row.partyType === 'Customer') {
        const match = existingCustomers.find(
          (c) => c.name.toLowerCase() === row.name.toLowerCase()
        );
        if (match) {
          const updates = {
            openingBalance: round2(row.openingBalance),
            openingBalanceType: row.openingBalanceType,
            phone: row.phone || match.phone || '',
            gstin: row.gstin || match.gstin || '',
            address: row.address || match.address || '',
          };
          batch.update(doc(db, 'customers', match.id), {
            ...updates,
            updatedAt: serverTimestamp(),
          });
          const beforeDoc = sanitizeSnapshot(match as unknown as Record<string, unknown>);
          if (beforeDoc) {
            changeOps.push({
              col: 'customers',
              docId: match.id,
              before: beforeDoc,
              after: { ...beforeDoc, ...updates },
            });
          }
        } else {
          const cid = safeId('cust');
          const newDoc = {
            orgId: currentActiveOrgId,
            name: row.name.slice(0, 160),
            contactPerson: '',
            phone: row.phone.slice(0, 30),
            email: '',
            gstin: row.gstin.slice(0, 20),
            address: row.address.slice(0, 400),
            openingBalance: round2(row.openingBalance),
            openingBalanceType: row.openingBalanceType,
            creditDays: 30,
            isActive: true,
            createdBy: actor.uid,
          };
          batch.set(doc(db, 'customers', cid), {
            ...newDoc,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          changeOps.push({ col: 'customers', docId: cid, before: null, after: newDoc });
        }
        count++;
      } else {
        const match = existingSuppliers.find(
          (s) => s.name.toLowerCase() === row.name.toLowerCase()
        );
        if (match) {
          const updates = {
            openingBalance: round2(row.openingBalance),
            openingBalanceType: row.openingBalanceType,
            phone: row.phone || match.phone || '',
            gstin: row.gstin || match.gstin || '',
            address: row.address || match.address || '',
          };
          batch.update(doc(db, 'suppliers', match.id), {
            ...updates,
            updatedAt: serverTimestamp(),
          });
          const beforeDoc = sanitizeSnapshot(match as unknown as Record<string, unknown>);
          if (beforeDoc) {
            changeOps.push({
              col: 'suppliers',
              docId: match.id,
              before: beforeDoc,
              after: { ...beforeDoc, ...updates },
            });
          }
        } else {
          const sid = safeId('sup');
          const newDoc = {
            orgId: currentActiveOrgId,
            name: row.name.slice(0, 160),
            category: 'Material Vendor',
            contactPerson: '',
            phone: row.phone.slice(0, 30),
            email: '',
            gstin: row.gstin.slice(0, 20),
            address: row.address.slice(0, 400),
            openingBalance: round2(row.openingBalance),
            openingBalanceType: row.openingBalanceType,
            isActive: true,
            createdBy: actor.uid,
          };
          batch.set(doc(db, 'suppliers', sid), {
            ...newDoc,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          changeOps.push({ col: 'suppliers', docId: sid, before: null, after: newDoc });
        }
        count++;
      }
    }

    const summary = `Imported/updated ${count} party opening balances from Excel`;
    addAuditLogToBatch(batch, actor, 'IMPORT', 'OpeningBalances', 'excel-import', summary);
    addChangeHistoryToBatch(batch, actor, 'IMPORT', 'OpeningBalances', 'excel-import', summary, changeOps);
    await batch.commit();
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'customers/suppliers');
  }
}

// ============================================================================
// TRUE POINT-IN-TIME DIFF RESTORE (Creates deleted, reverts edited, removes post-backup additions)
// ============================================================================
export async function restoreBackupDataset(
  backup: {
    orgId?: string;
    company?: CompanyProfile[];
    financial_years?: FinancialYear[];
    customers?: Customer[];
    suppliers?: Supplier[];
    projects?: Project[];
    items?: Item[];
    expense_heads?: ExpenseHead[];
    accounts?: Account[];
    sales?: Sale[];
    sale_items?: SaleItem[];
    purchases?: Purchase[];
    purchase_items?: PurchaseItem[];
    receipts?: Receipt[];
    payments?: Payment[];
    expenses?: Expense[];
    transfers?: Transfer[];
    ledger_entries?: LedgerEntry[];
    attachments?: unknown[];
  },
  actor: ActorInfo,
  backupLabel = 'Backup snapshot',
  targetCompanyDocId = 'company-default'
): Promise<RestoreResult> {
  try {
    if (backup.orgId && backup.orgId !== currentActiveOrgId) {
      throw new Error(
        `This backup belongs to another company profile (${backup.orgId}). Switch to that company profile first to restore it.`
      );
    }

    // 1. Snapshot current live database across all 17 ERP collections
    const currentSnapshots = await Promise.all(
      ALL_ERP_COLLECTIONS.map(async (col) => {
        const snap = await getDocs(
          query(collection(db, col), where('orgId', '==', currentActiveOrgId))
        );
        const map = new Map<string, Record<string, unknown>>();
        snap.forEach((d) => {
          const sanitized = sanitizeSnapshot(d.data());
          if (sanitized) map.set(d.id, sanitized);
        });
        return [col, map] as const;
      })
    );
    const currentByCol = new Map<string, Map<string, Record<string, unknown>>>(currentSnapshots);

    // 2. Build target snapshot map from backup JSON
    const targetByCol = new Map<string, Map<string, Record<string, unknown>>>();
    const curCompanyMap = currentByCol.get('company');
    const existingCompanySnapshot = curCompanyMap?.get(targetCompanyDocId);

    for (const col of ALL_ERP_COLLECTIONS) {
      const list = (backup as Record<string, unknown>)[col];
      const map = new Map<string, Record<string, unknown>>();
      if (Array.isArray(list)) {
        for (const raw of list) {
          const item = raw as Record<string, unknown>;
          const rawId = typeof item?.id === 'string' ? item.id.trim() : '';
          const id = col === 'company' ? targetCompanyDocId : rawId;
          if (!id) continue;
          const sanitized = sanitizeSnapshot(item);
          if (sanitized) {
            sanitized.orgId = currentActiveOrgId;
            if (col === 'company' && existingCompanySnapshot) {
              if (sanitized.passwordProtected === undefined && existingCompanySnapshot.passwordProtected !== undefined) {
                sanitized.passwordProtected = existingCompanySnapshot.passwordProtected;
              }
              if (sanitized.passwordHash === undefined && existingCompanySnapshot.passwordHash !== undefined) {
                sanitized.passwordHash = existingCompanySnapshot.passwordHash;
              }
            }
            map.set(id, sanitized);
          }
          if (col === 'company') break;
        }
      }
      targetByCol.set(col, map);
    }

    // 3. Diff current vs target
    const deleteOps: Array<{ col: string; id: string }> = [];
    const writeOps: Array<{ col: string; id: string; kind: 'set' | 'update'; data: Record<string, unknown> }> = [];
    const changeOps: ChangeOp[] = [];
    let created = 0;
    let updated = 0;
    let deleted = 0;

    // Delete obsolete docs: children BEFORE parents; never delete company singleton
    const reverseDeleteOrder = [...[...CHILD_RESTORE_ORDER].reverse(), ...[...PARENT_RESTORE_ORDER].reverse()];
    for (const col of reverseDeleteOrder) {
      if (col === 'company') continue;
      const curMap = currentByCol.get(col) || new Map();
      const tgtMap = targetByCol.get(col) || new Map();
      for (const [id, curData] of curMap.entries()) {
        if (!tgtMap.has(id)) {
          deleteOps.push({ col, id });
          changeOps.push({ col, docId: id, before: curData, after: null });
          deleted++;
        }
      }
    }

    // Create / Update docs: parents BEFORE children
    for (const col of ALL_ERP_COLLECTIONS) {
      const curMap = currentByCol.get(col) || new Map();
      const tgtMap = targetByCol.get(col) || new Map();
      for (const [id, tgtData] of tgtMap.entries()) {
        const curData = curMap.get(id);
        if (!curData) {
          writeOps.push({
            col,
            id,
            kind: 'set',
            data: buildCreatePayloadFromSnapshot(col, tgtData, actor.uid),
          });
          changeOps.push({
            col,
            docId: id,
            before: null,
            after: { ...tgtData, orgId: currentActiveOrgId, ...(col !== 'company' && col !== 'financial_years' ? { createdBy: actor.uid } : {}) },
          });
          created++;
        } else if (docsDiffer(curData, tgtData)) {
          if (canUpdateInPlace(col, curData, tgtData)) {
            writeOps.push({
              col,
              id,
              kind: 'update',
              data: buildUpdatePayloadFromSnapshot(col, tgtData, curData),
            });
          } else {
            // Immutable fields differed (e.g. ledger_entries amount or sale_items saleId) -> delete & recreate safely
            if (col !== 'company') {
              deleteOps.push({ col, id });
            }
            writeOps.push({
              col,
              id,
              kind: col === 'company' ? 'update' : 'set',
              data:
                col === 'company'
                  ? buildUpdatePayloadFromSnapshot(col, tgtData, curData)
                  : buildCreatePayloadFromSnapshot(col, tgtData, actor.uid),
            });
          }
          changeOps.push({ col, docId: id, before: curData, after: tgtData });
          updated++;
        }
      }
    }

    // 4. Execute Phase A (deletes) then Phase B (creates/updates)
    for (let i = 0; i < deleteOps.length; i += 350) {
      const chunk = deleteOps.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.delete(doc(db, op.col, op.id));
      }
      await batch.commit();
    }

    for (let i = 0; i < writeOps.length; i += 350) {
      const chunk = writeOps.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, op.col, op.id);
        if (op.kind === 'set') {
          batch.set(ref, op.data);
        } else {
          batch.update(ref, op.data);
        }
      }
      await batch.commit();
    }

    if (Array.isArray(backup.attachments) && backup.attachments.length > 0) {
      await restoreAttachmentsFromBackup(backup.attachments, currentActiveOrgId, actor.uid);
    }

    const totalChanged = created + updated + deleted;
    if (totalChanged > 0) {
      const summary = `Reverted to ${backupLabel} (${created} restored, ${updated} reverted, ${deleted} removed)`;
      // Store change_history (in chunks of 250 ops if very large) + audit log
      const firstBatch = writeBatch(db);
      addAuditLogToBatch(firstBatch, actor, 'RESTORE', 'Backup', 'restore-json', summary);
      for (let i = 0; i < changeOps.length; i += 250) {
        const opsSlice = changeOps.slice(i, i + 250);
        const batch = i === 0 ? firstBatch : writeBatch(db);
        const partLabel =
          changeOps.length > 250
            ? `${summary} [Part ${Math.floor(i / 250) + 1}]`
            : summary;
        addChangeHistoryToBatch(batch, actor, 'RESTORE', 'Backup', 'restore-json', partLabel, opsSlice);
        await batch.commit();
      }
    }

    return { created, updated, deleted, totalChanged };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'restore');
  }
}

// ============================================================================
// SELECTIVE UNDO ENGINE (Reverts any ChangeHistoryEntry out of up to 200 changes)
// ============================================================================
export async function undoChangeRecord(
  entry: ChangeHistoryEntry,
  actor: ActorInfo
): Promise<number> {
  if (entry.undone) return 0;

  const targetOrgId = entry.orgId || currentActiveOrgId;
  let currentStep = 'init';
  try {
    const deleteOps: Array<{ col: string; id: string }> = [];
    const writeOps: Array<{ col: string; id: string; kind: 'set' | 'update'; data: Record<string, unknown> }> = [];

    const isChildCol = (col: string) =>
      col === 'sale_items' || col === 'purchase_items' || col === 'ledger_entries';

    // Order ops so deletes happen child-first and creates happen parent-first
    const sortedOps = [...entry.ops].sort((a, b) => {
      const aScore = isChildCol(a.col) ? 1 : 0;
      const bScore = isChildCol(b.col) ? 1 : 0;
      return aScore - bScore;
    });

    for (const op of sortedOps) {
      if (op.before === null && op.after !== null) {
        // Original action CREATED this doc -> Undo DELETES it (skip company)
        if (op.col !== 'company') {
          deleteOps.push({ col: op.col, id: op.docId });
        }
      } else if (op.before !== null && op.after === null) {
        // Original action DELETED this doc -> Undo RE-CREATES it
        currentStep = `get:${op.col}/${op.docId}`;
        const existingSnap = await getDoc(doc(db, op.col, op.docId));
        if (existingSnap.exists()) {
          const curData = sanitizeSnapshot(existingSnap.data()) || {};
          if (canUpdateInPlace(op.col, curData, op.before)) {
            writeOps.push({
              col: op.col,
              id: op.docId,
              kind: 'update',
              data: buildUpdatePayloadFromSnapshot(op.col, op.before, curData),
            });
          } else {
            if (op.col !== 'company') deleteOps.push({ col: op.col, id: op.docId });
            writeOps.push({
              col: op.col,
              id: op.docId,
              kind: 'set',
              data: buildCreatePayloadFromSnapshot(op.col, op.before, actor.uid, targetOrgId),
            });
          }
        } else {
          writeOps.push({
            col: op.col,
            id: op.docId,
            kind: 'set',
            data: buildCreatePayloadFromSnapshot(op.col, op.before, actor.uid, targetOrgId),
          });
        }
      } else if (op.before !== null && op.after !== null) {
        // Original action UPDATED this doc -> Undo REVERTS it back to `op.before`
        currentStep = `get:${op.col}/${op.docId}`;
        const currentSnap = await getDoc(doc(db, op.col, op.docId));
        if (!currentSnap.exists()) {
          writeOps.push({
            col: op.col,
            id: op.docId,
            kind: 'set',
            data: buildCreatePayloadFromSnapshot(op.col, op.before, actor.uid, targetOrgId),
          });
        } else {
          const curData = sanitizeSnapshot(currentSnap.data()) || {};
          let targetData = op.before;

          // Smart delta adjustment when undoing Receipt/Payment paidAmount on Sales/Purchases out of order
          if (
            (entry.entityType === 'Receipt' || entry.entityType === 'Payment') &&
            (op.col === 'sales' || op.col === 'purchases') &&
            typeof op.before.paidAmount === 'number' &&
            typeof op.after.paidAmount === 'number'
          ) {
            const delta = round2(Number(op.after.paidAmount) - Number(op.before.paidAmount));
            const curPaid = Number(curData.paidAmount || 0);
            targetData = {
              ...curData,
              paidAmount: round2(Math.max(0, curPaid - delta)),
            };
          }

          if (canUpdateInPlace(op.col, curData, targetData)) {
            writeOps.push({
              col: op.col,
              id: op.docId,
              kind: 'update',
              data: buildUpdatePayloadFromSnapshot(op.col, targetData, curData),
            });
          } else {
            if (op.col !== 'company') deleteOps.push({ col: op.col, id: op.docId });
            writeOps.push({
              col: op.col,
              id: op.docId,
              kind: op.col === 'company' ? 'update' : 'set',
              data:
                op.col === 'company'
                  ? buildUpdatePayloadFromSnapshot(op.col, targetData, curData)
                  : buildCreatePayloadFromSnapshot(op.col, targetData, actor.uid, targetOrgId),
            });
          }
        }
      }
    }

    // Reverse delete order so children delete before parents
    const orderedDeletes = [...deleteOps].sort((a, b) => {
      const aChild = isChildCol(a.col) ? 0 : 1;
      const bChild = isChildCol(b.col) ? 0 : 1;
      return aChild - bChild;
    });

    for (let i = 0; i < orderedDeletes.length; i += 350) {
      const chunk = orderedDeletes.slice(i, i + 350);
      currentStep = `delete:${chunk.map((c) => `${c.col}/${c.id}`).slice(0, 3).join(',')}`;
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.delete(doc(db, op.col, op.id));
      }
      await batch.commit();
    }

    for (let i = 0; i < writeOps.length; i += 350) {
      const chunk = writeOps.slice(i, i + 350);
      currentStep = `write:${chunk.map((c) => `${c.kind}:${c.col}/${c.id}`).slice(0, 3).join(',')}`;
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, op.col, op.id);
        if (op.kind === 'set') {
          batch.set(ref, op.data);
        } else {
          batch.update(ref, op.data);
        }
      }
      await batch.commit();
    }

    // Mark this ChangeHistoryEntry as undone and record audit log
    currentStep = `meta:change_history/${entry.id}`;
    const metaBatch = writeBatch(db);
    metaBatch.update(doc(db, 'change_history', entry.id), {
      undone: true,
      undoneAt: new Date().toISOString(),
      undoneBy: actor.email.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
    addAuditLogToBatch(
      metaBatch,
      actor,
      'UNDO',
      entry.entityType,
      entry.entityId,
      `Undid change: ${entry.summary}`,
      targetOrgId
    );
    await metaBatch.commit();

    return orderedDeletes.length + writeOps.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `undo/${entry.id}/${currentStep}`);
  }
}

// ============================================================================
// GOOGLE DRIVE BACKUP SETTINGS
// ============================================================================
export async function saveBackupSettings(
  settings: {
    driveEnabled: boolean;
    autoBackupOnChange: boolean;
    driveAccountEmail?: string;
    driveFolderId?: string;
    driveFolderName?: string;
    lastBackupAt?: string;
    lastBackupFileName?: string;
    lastBackupFileId?: string;
  },
  exists: boolean,
  actor: ActorInfo,
  skipAudit = false,
  orgIdOverride?: string
): Promise<void> {
  const targetOrgId = orgIdOverride || currentActiveOrgId;
  const settingId = targetOrgId === DEFAULT_ORG_ID ? 'default' : `bs-${targetOrgId}`;
  const batch = writeBatch(db);
  const payload: Record<string, unknown> = {
    driveEnabled: Boolean(settings.driveEnabled),
    autoBackupOnChange: Boolean(settings.autoBackupOnChange),
    driveAccountEmail: (settings.driveAccountEmail || '').slice(0, 200),
    driveFolderId: (settings.driveFolderId || '').slice(0, 128),
    driveFolderName: (settings.driveFolderName || '').slice(0, 200),
    lastBackupAt: (settings.lastBackupAt || '').slice(0, 40),
    lastBackupFileName: (settings.lastBackupFileName || '').slice(0, 200),
    lastBackupFileId: (settings.lastBackupFileId || '').slice(0, 128),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (exists) {
      batch.update(doc(db, 'backup_settings', settingId), payload);
    } else {
      batch.set(doc(db, 'backup_settings', settingId), {
        ...payload,
        orgId: targetOrgId,
        createdAt: serverTimestamp(),
      });
    }
    if (!skipAudit) {
      addAuditLogToBatch(
        batch,
        actor,
        'BACKUP',
        'BackupSettings',
        settingId,
        `Updated Google Drive backup config (Folder: ${settings.driveFolderName || 'Not set'}, Auto-Backup: ${settings.autoBackupOnChange ? 'ON' : 'OFF'})`,
        targetOrgId
      );
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `backup_settings/${settingId}`);
  }
}

// ============================================================================
// CROSS-COMPANY MASTERS SHARING & BRINGING
// ============================================================================
export interface OrgMastersDataset {
  customers: Customer[];
  suppliers: Supplier[];
  projects: Project[];
  items: Item[];
  expense_heads: ExpenseHead[];
}

export async function fetchMastersForOrg(targetOrgId: string): Promise<OrgMastersDataset> {
  try {
    const [custSnap, supSnap, projSnap, itemSnap, ehSnap] = await Promise.all([
      getDocs(query(collection(db, 'customers'), where('orgId', '==', targetOrgId))),
      getDocs(query(collection(db, 'suppliers'), where('orgId', '==', targetOrgId))),
      getDocs(query(collection(db, 'projects'), where('orgId', '==', targetOrgId))),
      getDocs(query(collection(db, 'items'), where('orgId', '==', targetOrgId))),
      getDocs(query(collection(db, 'expense_heads'), where('orgId', '==', targetOrgId))),
    ]);

    return {
      customers: custSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Customer))
        .sort((a, b) => a.name.localeCompare(b.name)),
      suppliers: supSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Supplier))
        .sort((a, b) => a.name.localeCompare(b.name)),
      projects: projSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Project))
        .sort((a, b) => a.code.localeCompare(b.code)),
      items: itemSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Item))
        .sort((a, b) => a.name.localeCompare(b.name)),
      expense_heads: ehSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as ExpenseHead))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `masters/${targetOrgId}`);
  }
}

export async function saveMasterRecordToCompanies(
  collectionName: ShareableMasterCollection,
  payload: Record<string, unknown>,
  targetOrgIds: string[],
  actor: ActorInfo,
  label: string,
  options?: { projectCustomerName?: string }
): Promise<{ count: number }> {
  const uniqueOrgs = Array.from(new Set(targetOrgIds.filter((o) => o && o.trim())));
  if (uniqueOrgs.length === 0) return { count: 0 };

  try {
    const projectCustomerName = (options?.projectCustomerName || '').trim().toLowerCase();
    const customerNameToIdByOrg = new Map<string, Map<string, string>>();

    if (collectionName === 'projects' && projectCustomerName) {
      await Promise.all(
        uniqueOrgs.map(async (orgId) => {
          if (orgId === currentActiveOrgId) return;
          const snap = await getDocs(query(collection(db, 'customers'), where('orgId', '==', orgId)));
          const map = new Map<string, string>();
          snap.forEach((d) => {
            const cName = String(d.data().name || '').trim().toLowerCase();
            if (cName) map.set(cName, d.id);
          });
          customerNameToIdByOrg.set(orgId, map);
        })
      );
    }

    let count = 0;
    for (const orgId of uniqueOrgs) {
      const docId = safeId(collectionName.slice(0, 4));
      const cleanPayload = { ...payload };
      if (collectionName === 'projects' && orgId !== currentActiveOrgId) {
        const orgCustMap = customerNameToIdByOrg.get(orgId);
        cleanPayload.customerId = projectCustomerName ? orgCustMap?.get(projectCustomerName) || '' : '';
      }

      const newDoc = {
        ...cleanPayload,
        orgId,
        createdBy: actor.uid,
      };
      const batch = writeBatch(db);
      batch.set(doc(db, collectionName, docId), {
        ...newDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const summary = `Created ${collectionName.replace('_', ' ')}: ${label}${
        uniqueOrgs.length > 1 ? ` (Shared across ${uniqueOrgs.length} companies)` : ''
      }`;
      addAuditLogToBatch(batch, actor, 'CREATE', collectionName, docId, summary, orgId);
      addChangeHistoryToBatch(
        batch,
        actor,
        'CREATE',
        collectionName,
        docId,
        summary,
        [{ col: collectionName, docId, before: null, after: newDoc }],
        orgId
      );
      await batch.commit();
      count++;
    }
    return { count };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${collectionName}/multi-company`);
  }
}

export interface MasterCopyRequestItem {
  collection: ShareableMasterCollection;
  record: Record<string, unknown>;
  sourceCustomerName?: string;
}

export async function copyMasterRecordsToCompanies(
  itemsToCopy: MasterCopyRequestItem[],
  targetOrgIds: string[],
  actor: ActorInfo,
  options?: { skipDuplicates?: boolean }
): Promise<{ copiedCount: number; skippedCount: number }> {
  const uniqueOrgs = Array.from(new Set(targetOrgIds.filter((o) => o && o.trim())));
  if (uniqueOrgs.length === 0 || itemsToCopy.length === 0) {
    return { copiedCount: 0, skippedCount: 0 };
  }

  const skipDuplicates = options?.skipDuplicates ?? true;
  let copiedCount = 0;
  let skippedCount = 0;

  try {
    const existingByOrg = new Map<string, OrgMastersDataset>();
    await Promise.all(
      uniqueOrgs.map(async (orgId) => {
        const ds = await fetchMastersForOrg(orgId);
        existingByOrg.set(orgId, ds);
      })
    );

    // Copy customers before projects so project customerId linking can match newly copied customers too
    const orderedItems = [...itemsToCopy].sort((a, b) => {
      if (a.collection === 'customers' && b.collection !== 'customers') return -1;
      if (a.collection !== 'customers' && b.collection === 'customers') return 1;
      return 0;
    });

    for (const orgId of uniqueOrgs) {
      const existing = existingByOrg.get(orgId) || {
        customers: [],
        suppliers: [],
        projects: [],
        items: [],
        expense_heads: [],
      };

      const custNames = new Map<string, string>();
      existing.customers.forEach((c) => custNames.set(c.name.trim().toLowerCase(), c.id));
      const supNames = new Set(existing.suppliers.map((s) => s.name.trim().toLowerCase()));
      const projNames = new Set(existing.projects.map((p) => p.name.trim().toLowerCase()));
      const projCodes = new Set(existing.projects.map((p) => p.code.trim().toLowerCase()));
      const itemNames = new Set(existing.items.map((i) => i.name.trim().toLowerCase()));
      const headNames = new Set(existing.expense_heads.map((h) => h.name.trim().toLowerCase()));

      const staged: Array<{ col: ShareableMasterCollection; docId: string; data: Record<string, unknown>; label: string }> = [];

      for (const req of orderedItems) {
        const clean = sanitizeSnapshot(req.record);
        if (!clean) continue;
        const nameKey = String(clean.name || '').trim().toLowerCase();
        if (!nameKey) continue;

        if (req.collection === 'customers') {
          if (skipDuplicates && custNames.has(nameKey)) {
            skippedCount++;
            continue;
          }
          const docId = safeId('cust');
          custNames.set(nameKey, docId);
          const data = { ...clean, orgId, createdBy: actor.uid };
          staged.push({ col: 'customers', docId, data, label: String(clean.name || '') });
        } else if (req.collection === 'suppliers') {
          if (skipDuplicates && supNames.has(nameKey)) {
            skippedCount++;
            continue;
          }
          supNames.add(nameKey);
          const docId = safeId('supp');
          const data = { ...clean, orgId, createdBy: actor.uid };
          staged.push({ col: 'suppliers', docId, data, label: String(clean.name || '') });
        } else if (req.collection === 'projects') {
          const codeKey = String(clean.code || '').trim().toLowerCase();
          if (skipDuplicates && (projNames.has(nameKey) || (codeKey && projCodes.has(codeKey)))) {
            skippedCount++;
            continue;
          }
          projNames.add(nameKey);
          if (codeKey) projCodes.add(codeKey);
          const resolvedCustId = req.sourceCustomerName
            ? custNames.get(req.sourceCustomerName.trim().toLowerCase()) || ''
            : '';
          const docId = safeId('proj');
          const data = { ...clean, customerId: resolvedCustId, orgId, createdBy: actor.uid };
          staged.push({ col: 'projects', docId, data, label: String(clean.name || clean.code || '') });
        } else if (req.collection === 'items') {
          if (skipDuplicates && itemNames.has(nameKey)) {
            skippedCount++;
            continue;
          }
          itemNames.add(nameKey);
          const docId = safeId('item');
          const data = { ...clean, orgId, createdBy: actor.uid };
          staged.push({ col: 'items', docId, data, label: String(clean.name || '') });
        } else if (req.collection === 'expense_heads') {
          if (skipDuplicates && headNames.has(nameKey)) {
            skippedCount++;
            continue;
          }
          headNames.add(nameKey);
          const docId = safeId('expe');
          const data = { ...clean, orgId, createdBy: actor.uid };
          staged.push({ col: 'expense_heads', docId, data, label: String(clean.name || '') });
        }
      }

      for (let i = 0; i < staged.length; i += 120) {
        const chunk = staged.slice(i, i + 120);
        const batch = writeBatch(db);
        const ops: ChangeOp[] = [];
        for (const item of chunk) {
          batch.set(doc(db, item.col, item.docId), {
            ...item.data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          ops.push({ col: item.col, docId: item.docId, before: null, after: item.data });
        }
        const summary = `Copied ${chunk.length} master record(s) into company (${chunk
          .map((c) => c.label)
          .slice(0, 3)
          .join(', ')}${chunk.length > 3 ? '...' : ''})`;
        addAuditLogToBatch(batch, actor, 'IMPORT', 'Masters', 'cross-company-share', summary, orgId);
        addChangeHistoryToBatch(batch, actor, 'IMPORT', 'Masters', 'cross-company-share', summary, ops, orgId);
        await batch.commit();
        copiedCount += chunk.length;
      }
    }

    return { copiedCount, skippedCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'masters/cross-company-copy');
  }
}

// ============================================================================
// MULTI-EMAIL ACCESS INVITATIONS
// ============================================================================
export async function upsertAccessInvitesBatch(
  emails: string[],
  role: UserRole,
  note: string,
  existingInvites: AccessInvite[],
  existingUsers: UserProfile[],
  actor: ActorInfo
): Promise<number> {
  const batch = writeBatch(db);
  let count = 0;

  try {
    for (const rawEmail of emails.slice(0, 50)) {
      const normalized = rawEmail.trim().toLowerCase();
      if (!normalized) continue;
      const inviteId = await emailToInviteId(normalized);
      const existing = existingInvites.find(
        (inv) => inv.id === inviteId || inv.email.toLowerCase() === normalized
      );

      if (existing) {
        batch.update(doc(db, 'access_invites', existing.id), {
          role,
          note: note.trim().slice(0, 160),
          active: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'access_invites', inviteId), {
          orgId: DEFAULT_ORG_ID,
          email: normalized.slice(0, 200),
          role,
          note: note.trim().slice(0, 160),
          active: true,
          invitedBy: actor.uid,
          invitedByEmail: actor.email.slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync existing registered user profile immediately if already signed in before
      const matchedUser = existingUsers.find(
        (u) => u.email.toLowerCase() === normalized
      );
      if (matchedUser) {
        batch.update(doc(db, 'users', matchedUser.id), {
          role,
          active: true,
          inviteId: existing ? existing.id : inviteId,
          updatedAt: serverTimestamp(),
        });
      }
      count++;
    }

    if (count > 0) {
      addAuditLogToBatch(
        batch,
        actor,
        'ACCESS',
        'AccessInvite',
        'share-access-batch',
        `Shared ${role} access with ${count} email ID(s): ${emails.slice(0, 5).join(', ')}`
      );
      await batch.commit();
    }
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'access_invites');
  }
}

export async function updateAccessInvite(
  invite: AccessInvite,
  updates: { role?: UserRole; active?: boolean; note?: string },
  existingUsers: UserProfile[],
  actor: ActorInfo
): Promise<void> {
  const batch = writeBatch(db);
  const nextRole = updates.role ?? invite.role;
  const nextActive = updates.active ?? invite.active;
  const nextNote = updates.note !== undefined ? updates.note.trim().slice(0, 160) : (invite.note || '');

  try {
    batch.update(doc(db, 'access_invites', invite.id), {
      role: nextRole,
      active: nextActive,
      note: nextNote,
      updatedAt: serverTimestamp(),
    });

    const matchedUser = existingUsers.find(
      (u) => u.email.toLowerCase() === invite.email.toLowerCase()
    );
    if (matchedUser) {
      batch.update(doc(db, 'users', matchedUser.id), {
        role: nextRole,
        active: nextActive,
        inviteId: invite.id,
        updatedAt: serverTimestamp(),
      });
    }

    addAuditLogToBatch(
      batch,
      actor,
      'ACCESS',
      'AccessInvite',
      invite.id,
      `Updated shared access for ${invite.email}: ${nextRole} (${nextActive ? 'Active' : 'Revoked'})`
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `access_invites/${invite.id}`);
  }
}

export async function deleteAccessInvite(
  invite: AccessInvite,
  actor: ActorInfo
): Promise<void> {
  const batch = writeBatch(db);
  try {
    batch.delete(doc(db, 'access_invites', invite.id));
    addAuditLogToBatch(
      batch,
      actor,
      'ACCESS',
      'AccessInvite',
      invite.id,
      `Removed shared access invitation for ${invite.email}`
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `access_invites/${invite.id}`);
  }
}

// ============================================================================
// CROSS-COMPANY GLOBAL SEARCH SNAPSHOT & COMPANY DATA RESET
// ============================================================================
export interface CompanySearchSnapshot {
  orgId: string;
  customers: Customer[];
  suppliers: Supplier[];
  projects: Project[];
  items: Item[];
  expense_heads: ExpenseHead[];
  accounts: Account[];
  sales: Sale[];
  purchases: Purchase[];
  receipts: Receipt[];
  payments: Payment[];
  expenses: Expense[];
  transfers: Transfer[];
}

export async function fetchCompanySearchSnapshot(orgId: string): Promise<CompanySearchSnapshot> {
  try {
    const fetchList = async <T,>(col: string) => {
      const snap = await getDocs(
        query(collection(db, col), where('orgId', '==', orgId), limit(500))
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
    };

    const [
      customers,
      suppliers,
      projects,
      items,
      expense_heads,
      accounts,
      sales,
      purchases,
      receipts,
      payments,
      expenses,
      transfers,
    ] = await Promise.all([
      fetchList<Customer>('customers'),
      fetchList<Supplier>('suppliers'),
      fetchList<Project>('projects'),
      fetchList<Item>('items'),
      fetchList<ExpenseHead>('expense_heads'),
      fetchList<Account>('accounts'),
      fetchList<Sale>('sales'),
      fetchList<Purchase>('purchases'),
      fetchList<Receipt>('receipts'),
      fetchList<Payment>('payments'),
      fetchList<Expense>('expenses'),
      fetchList<Transfer>('transfers'),
    ]);

    return {
      orgId,
      customers,
      suppliers,
      projects,
      items,
      expense_heads,
      accounts,
      sales,
      purchases,
      receipts,
      payments,
      expenses,
      transfers,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `search_snapshot/${orgId}`);
  }
}

export async function resetCompanyData(
  orgId: string,
  actor: ActorInfo,
  companyName: string
): Promise<{ deletedCount: number }> {
  if (!orgId || !orgId.trim()) {
    throw new Error('Company identifier is missing.');
  }

  const childCols = [
    'sale_items',
    'purchase_items',
    'ledger_entries',
    'attachment_chunks',
    'change_history',
  ] as const;

  const parentCols = [
    'sales',
    'purchases',
    'receipts',
    'payments',
    'expenses',
    'transfers',
    'customers',
    'suppliers',
    'projects',
    'items',
    'expense_heads',
    'accounts',
    'attachments',
  ] as const;

  const orderedDeleteCols = [...childCols, ...parentCols];
  const deleteTargets: Array<{ col: string; id: string }> = [];
  const localAttachmentIds: string[] = [];

  try {
    const snaps = await Promise.all(
      orderedDeleteCols.map(async (col) => {
        const snap = await getDocs(
          query(collection(db, col), where('orgId', '==', orgId))
        );
        return { col, snap };
      })
    );

    for (const { col, snap } of snaps) {
      snap.forEach((d) => {
        deleteTargets.push({ col, id: d.id });
        if (col === 'attachments') {
          localAttachmentIds.push(d.id);
        } else if (col === 'expenses' || col === 'purchases') {
          const data = d.data();
          if (typeof data.attachmentRef === 'string' && data.attachmentRef) {
            localAttachmentIds.push(data.attachmentRef);
          }
          if (Array.isArray(data.attachments)) {
            for (const att of data.attachments) {
              if (att && typeof att === 'object' && typeof (att as { id?: unknown }).id === 'string') {
                localAttachmentIds.push((att as { id: string }).id);
              }
            }
          }
        }
      });
    }

    for (let i = 0; i < deleteTargets.length; i += 350) {
      const chunk = deleteTargets.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const target of chunk) {
        batch.delete(doc(db, target.col, target.id));
      }
      await batch.commit();
    }

    // Record immutable audit trail entry for company reset
    const auditBatch = writeBatch(db);
    addAuditLogToBatch(
      auditBatch,
      actor,
      'SETTINGS',
      'CompanyReset',
      orgId,
      `Reset & cleared all company data for "${companyName}" (${deleteTargets.length} records deleted after Google Drive backup)`,
      orgId
    );
    await auditBatch.commit();

    if (localAttachmentIds.length > 0) {
      await deleteLocalAttachmentsByIds(Array.from(new Set(localAttachmentIds)));
    }

    return { deletedCount: deleteTargets.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `company_reset/${orgId}`);
  }
}

