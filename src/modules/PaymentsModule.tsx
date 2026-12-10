import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { deletePaymentWithLedger, savePaymentWithLedger } from '../services/accountingEngine';
import { Payment, PaymentMode, Purchase } from '../types/erp';
import { formatDateDDMMYYYY, formatINR, round2, todayISO } from '../utils/format';
import { ConfirmModal } from '../components/ConfirmModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

const MODES: PaymentMode[] = ['Bank', 'Cash', 'UPI', 'Cheque'];

export const PaymentsModule: React.FC = () => {
  const {
    payments,
    suppliers,
    purchases,
    accounts,
    company,
    selectedFyId,
    financialYears,
    globalSearch,
    canWrite,
    actor,
    refreshData,
    toast,
    nextNumber,
    getAccountBalance,
    pendingPaymentPurchaseId,
    clearPendingPaymentPurchase,
  } = useERP();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [voucherNo, setVoucherNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [supplierId, setSupplierId] = useState('');
  const [purchaseId, setPurchaseId] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('Bank');
  const [accountId, setAccountId] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [narration, setNarration] = useState('');

  const defaultFyId = useMemo(() => {
    if (selectedFyId !== 'ALL') return selectedFyId;
    return financialYears.find((f) => f.isActive)?.id || financialYears[0]?.id || 'fy-2026-27';
  }, [selectedFyId, financialYears]);

  const computePurchaseDue = useCallback(
    (bill: Purchase): number => {
      const paidByOthers =
        editing && editing.purchaseId === bill.id
          ? Math.max(0, (bill.paidAmount || 0) - editing.amount)
          : bill.paidAmount || 0;
      return round2(Math.max(0, bill.totalAmount - paidByOthers));
    },
    [editing]
  );

  // Open bills: filtered by selected supplier, or all suppliers' open bills if supplier not picked yet
  const billOptions = useMemo(() => {
    return purchases
      .filter((b) => {
        if (supplierId && b.supplierId !== supplierId) return false;
        const due = computePurchaseDue(b);
        return due > 0 || editing?.purchaseId === b.id;
      })
      .map((b) => ({
        bill: b,
        due: computePurchaseDue(b),
      }))
      .sort((a, b) => b.bill.date.localeCompare(a.bill.date) || b.bill.billNo.localeCompare(a.bill.billNo));
  }, [purchases, supplierId, editing, computePurchaseDue]);

  const selectedBill = useMemo(
    () => (purchaseId ? purchases.find((b) => b.id === purchaseId) || null : null),
    [purchases, purchaseId]
  );
  const selectedBillDue = useMemo(
    () => (selectedBill ? computePurchaseDue(selectedBill) : 0),
    [selectedBill, computePurchaseDue]
  );

  const openCreate = useCallback(
    (prefillBill?: Purchase) => {
      const prefix = company?.paymentPrefix || 'PAY/26-27/';
      setEditing(null);
      setVoucherNo(nextNumber(prefix, payments.map((p) => p.voucherNo)));
      setDate(todayISO());
      if (prefillBill) {
        const due = round2(Math.max(0, prefillBill.totalAmount - (prefillBill.paidAmount || 0)));
        setSupplierId(prefillBill.supplierId);
        setPurchaseId(prefillBill.id);
        setAmount(due);
      } else {
        setSupplierId('');
        setPurchaseId('');
        setAmount(0);
      }
      setMode('Bank');
      setAccountId('');
      setReferenceNo('');
      setNarration('');
      setShowForm(true);
    },
    [company?.paymentPrefix, nextNumber, payments]
  );

  useEffect(() => {
    if (!pendingPaymentPurchaseId) return;
    const targetBill = purchases.find((b) => b.id === pendingPaymentPurchaseId);
    if (targetBill && canWrite) {
      openCreate(targetBill);
    }
    clearPendingPaymentPurchase();
  }, [pendingPaymentPurchaseId, purchases, canWrite, openCreate, clearPendingPaymentPurchase]);

  const openEdit = (p: Payment) => {
    setEditing(p);
    setVoucherNo(p.voucherNo);
    setDate(p.date);
    setSupplierId(p.supplierId);
    setPurchaseId(p.purchaseId || '');
    setAmount(p.amount);
    setMode(p.mode);
    setAccountId(p.accountId);
    setReferenceNo(p.referenceNo || '');
    setNarration(p.narration || '');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    if (!supplierId || !accountId || amount <= 0) {
      toast('Select supplier, account, and amount > 0.', 'error');
      return;
    }

    const sup = suppliers.find((s) => s.id === supplierId);
    const acc = accounts.find((a) => a.id === accountId);
    const linkedBill = purchases.find((b) => b.id === purchaseId && b.supplierId === supplierId);
    const resolvedFyId =
      financialYears.find((f) => date >= f.startDate && date <= f.endDate)?.id || defaultFyId;

    setSaving(true);
    try {
      await savePaymentWithLedger(
        {
          id: editing?.id,
          fyId: resolvedFyId,
          voucherNo,
          date,
          supplierId,
          supplierName: sup?.name || '',
          purchaseId: linkedBill?.id || '',
          billNo: linkedBill?.billNo || '',
          projectId: linkedBill?.projectId || '',
          amount: Number(amount),
          mode,
          accountId,
          accountName: acc?.name || '',
          referenceNo,
          narration,
          reconciled: editing?.reconciled || false,
          previousPurchaseId: editing?.purchaseId,
          previousAmount: editing?.amount,
        },
        purchases,
        actor
      );
      await refreshData();
      setShowForm(false);
      toast(editing ? 'Payment updated & ledgers synced.' : 'Payment recorded & ledgers updated.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save payment', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deletePaymentWithLedger(deleteTarget, purchases, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Payment deleted & balances reversed.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete payment', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = (searchTerm || globalSearch).trim().toLowerCase();
    return payments
      .filter((p) => {
        if (selectedFyId !== 'ALL' && p.fyId !== selectedFyId) return false;
        if (filterMode && p.mode !== filterMode) return false;
        if (q) {
          const hit =
            p.voucherNo.toLowerCase().includes(q) ||
            (p.supplierName || '').toLowerCase().includes(q) ||
            (p.billNo || '').toLowerCase().includes(q) ||
            (p.referenceNo || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo.localeCompare(a.voucherNo));
  }, [payments, selectedFyId, filterMode, searchTerm, globalSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold">Supplier Payments</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pay suppliers against bills or advances and auto-update supplier &amp; bank/cash balances
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => openCreate()}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium flex items-center gap-2 self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Payment</span>
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search voucher no, supplier, bill no..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <select
          value={filterMode}
          onChange={(e) => {
            setFilterMode(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Modes</option>
          {MODES.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Voucher No.</th>
                <th className="px-4 py-3 text-left font-medium">Supplier / Payee</th>
                <th className="px-4 py-3 text-left font-medium">Against Bill</th>
                <th className="px-4 py-3 text-left font-medium">Mode · Account</th>
                <th className="px-4 py-3 text-left font-medium">Reference</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    No payments found.
                  </td>
                </tr>
              ) : (
                paged.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(p.date)}</td>
                    <td className="px-4 py-3 font-mono font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {p.voucherNo}
                    </td>
                    <td className="px-4 py-3 font-medium">{p.supplierName}</td>
                    <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                      {p.billNo || 'Advance / On Account'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {p.mode} · {p.accountName}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.referenceNo || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {formatINR(p.amount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Showing {paged.length} of {filtered.length} payments</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">Prev</button>
            <span className="font-mono">{page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">
                {editing ? `Edit Payment ${voucherNo}` : 'Record Supplier Payment'}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Voucher No.</label>
                <input
                  required
                  value={voucherNo}
                  onChange={(e) => setVoucherNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Payment Date</label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Supplier / Payee *</label>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => {
                    const nextSid = e.target.value;
                    setSupplierId(nextSid);
                    const curBill = purchases.find((b) => b.id === purchaseId);
                    if (curBill && curBill.supplierId !== nextSid) {
                      setPurchaseId('');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Against Bill (Optional)</label>
                <select
                  value={purchaseId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPurchaseId(id);
                    const bill = purchases.find((b) => b.id === id);
                    if (bill) {
                      if (!supplierId || supplierId !== bill.supplierId) {
                        setSupplierId(bill.supplierId);
                      }
                      const due = computePurchaseDue(bill);
                      if (!editing || amount === 0) {
                        setAmount(due);
                      }
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">— Advance / On Account —</option>
                  {billOptions.map(({ bill: b, due }) => (
                    <option key={b.id} value={b.id}>
                      {supplierId
                        ? `${b.billNo} · ${formatDateDDMMYYYY(b.date)} · Payable ${formatINR(due, false)}`
                        : `${b.billNo} · ${b.supplierName} · ${formatDateDDMMYYYY(b.date)} · Payable ${formatINR(due, false)}`}
                    </option>
                  ))}
                </select>
                {selectedBill && (
                  <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Bill Total: {formatINR(selectedBill.totalAmount)} · Payable: {formatINR(selectedBillDue)}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Amount Paid (₹) *</label>
                <FormattedNumberInput
                  required
                  step="0.01"
                  min={0.01}
                  placeholder="0.00"
                  value={amount === 0 ? '' : amount}
                  onValueChange={setAmount}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                {selectedBill && amount > selectedBillDue && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                    Exceeds bill payable by {formatINR(round2(amount - selectedBillDue))}.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as PaymentMode)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Paid From Account *</label>
                <select
                  required
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.accountType}) · {formatINR(getAccountBalance(a.id), false)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reference No.</label>
                <input
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="NEFT / UTR / Cheque No."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="text-sm">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Narration</label>
              <input
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="Settlement notes"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-60">
                {saving ? 'Saving...' : editing ? 'Update Payment' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Payment"
        message={`Delete payment ${deleteTarget?.voucherNo}? This reverses the supplier debit and bank/cash credit.`}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
