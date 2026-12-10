import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { deleteReceiptWithLedger, saveReceiptWithLedger } from '../services/accountingEngine';
import { PaymentMode, Receipt, Sale } from '../types/erp';
import { formatDateDDMMYYYY, formatINR, round2, todayISO } from '../utils/format';
import { ConfirmModal } from '../components/ConfirmModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

const MODES: PaymentMode[] = ['Bank', 'Cash', 'UPI', 'Cheque'];

export const ReceiptsModule: React.FC = () => {
  const {
    receipts,
    customers,
    sales,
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
    pendingReceiptSaleId,
    clearPendingReceiptSale,
  } = useERP();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Receipt | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Receipt | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Form
  const [receiptNo, setReceiptNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [customerId, setCustomerId] = useState('');
  const [saleId, setSaleId] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('Bank');
  const [accountId, setAccountId] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [narration, setNarration] = useState('');

  const defaultFyId = useMemo(() => {
    if (selectedFyId !== 'ALL') return selectedFyId;
    return financialYears.find((f) => f.isActive)?.id || financialYears[0]?.id || 'fy-2026-27';
  }, [selectedFyId, financialYears]);

  const computeSaleDue = useCallback(
    (inv: Sale): number => {
      const paidByOthers =
        editing && editing.saleId === inv.id
          ? Math.max(0, (inv.paidAmount || 0) - editing.amount)
          : inv.paidAmount || 0;
      return round2(Math.max(0, inv.netAmount - paidByOthers));
    },
    [editing]
  );

  // Open invoices: filtered by selected customer, or all customers' open invoices if customer not picked yet
  const invoiceOptions = useMemo(() => {
    return sales
      .filter((s) => {
        if (customerId && s.customerId !== customerId) return false;
        const due = computeSaleDue(s);
        return due > 0 || (editing?.saleId === s.id);
      })
      .map((s) => ({
        sale: s,
        due: computeSaleDue(s),
      }))
      .sort((a, b) => b.sale.date.localeCompare(a.sale.date) || b.sale.invoiceNo.localeCompare(a.sale.invoiceNo));
  }, [sales, customerId, editing, computeSaleDue]);

  const selectedInvoice = useMemo(
    () => (saleId ? sales.find((s) => s.id === saleId) || null : null),
    [sales, saleId]
  );
  const selectedInvoiceDue = useMemo(
    () => (selectedInvoice ? computeSaleDue(selectedInvoice) : 0),
    [selectedInvoice, computeSaleDue]
  );

  const openCreate = useCallback(
    (prefillSale?: Sale) => {
      const prefix = company?.receiptPrefix || 'RCP/26-27/';
      setEditing(null);
      setReceiptNo(nextNumber(prefix, receipts.map((r) => r.receiptNo)));
      setDate(todayISO());
      if (prefillSale) {
        const due = round2(Math.max(0, prefillSale.netAmount - (prefillSale.paidAmount || 0)));
        setCustomerId(prefillSale.customerId);
        setSaleId(prefillSale.id);
        setAmount(due);
      } else {
        setCustomerId('');
        setSaleId('');
        setAmount(0);
      }
      setMode('Bank');
      setAccountId('');
      setReferenceNo('');
      setNarration('');
      setShowForm(true);
    },
    [company?.receiptPrefix, nextNumber, receipts]
  );

  useEffect(() => {
    if (!pendingReceiptSaleId) return;
    const targetSale = sales.find((s) => s.id === pendingReceiptSaleId);
    if (targetSale && canWrite) {
      openCreate(targetSale);
    }
    clearPendingReceiptSale();
  }, [pendingReceiptSaleId, sales, canWrite, openCreate, clearPendingReceiptSale]);

  const openEdit = (r: Receipt) => {
    setEditing(r);
    setReceiptNo(r.receiptNo);
    setDate(r.date);
    setCustomerId(r.customerId);
    setSaleId(r.saleId || '');
    setAmount(r.amount);
    setMode(r.mode);
    setAccountId(r.accountId);
    setReferenceNo(r.referenceNo || '');
    setNarration(r.narration || '');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    if (!customerId || !accountId || amount <= 0) {
      toast('Select customer, bank/cash account, and amount > 0.', 'error');
      return;
    }

    const cust = customers.find((c) => c.id === customerId);
    const acc = accounts.find((a) => a.id === accountId);
    const linkedSale = sales.find((s) => s.id === saleId && s.customerId === customerId);
    const resolvedFyId =
      financialYears.find((f) => date >= f.startDate && date <= f.endDate)?.id || defaultFyId;

    setSaving(true);
    try {
      await saveReceiptWithLedger(
        {
          id: editing?.id,
          fyId: resolvedFyId,
          receiptNo,
          date,
          customerId,
          customerName: cust?.name || '',
          saleId: linkedSale?.id || '',
          invoiceNo: linkedSale?.invoiceNo || '',
          projectId: linkedSale?.projectId || '',
          amount: Number(amount),
          mode,
          accountId,
          accountName: acc?.name || '',
          referenceNo,
          narration,
          reconciled: editing?.reconciled || false,
          previousSaleId: editing?.saleId,
          previousAmount: editing?.amount,
        },
        sales,
        actor
      );
      await refreshData();
      setShowForm(false);
      toast(editing ? 'Receipt updated & ledgers synced.' : 'Receipt recorded & ledgers updated.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save receipt', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deleteReceiptWithLedger(deleteTarget, sales, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Receipt deleted & balances reversed.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete receipt', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = (searchTerm || globalSearch).trim().toLowerCase();
    return receipts
      .filter((r) => {
        if (selectedFyId !== 'ALL' && r.fyId !== selectedFyId) return false;
        if (filterMode && r.mode !== filterMode) return false;
        if (q) {
          const hit =
            r.receiptNo.toLowerCase().includes(q) ||
            (r.customerName || '').toLowerCase().includes(q) ||
            (r.invoiceNo || '').toLowerCase().includes(q) ||
            (r.referenceNo || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
  }, [receipts, selectedFyId, filterMode, searchTerm, globalSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold">Customer Receipts</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Record invoice collections or advances and auto-update customer &amp; bank/cash balances
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => openCreate()}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium flex items-center gap-2 self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Receipt</span>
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
            placeholder="Search receipt no, customer, invoice, UTR..."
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
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Receipt No.</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Against Invoice</th>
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
                    No receipts found.
                  </td>
                </tr>
              ) : (
                paged.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(r.date)}</td>
                    <td className="px-4 py-3 font-mono font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {r.receiptNo}
                    </td>
                    <td className="px-4 py-3 font-medium">{r.customerName}</td>
                    <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                      {r.invoiceNo || 'On Account / Advance'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {r.mode} · {r.accountName}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{r.referenceNo || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatINR(r.amount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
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
          <span>Showing {paged.length} of {filtered.length} receipts</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-mono">{page} / {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">
                {editing ? `Edit Receipt ${receiptNo}` : 'New Receipt'}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Receipt No.</label>
                <input
                  required
                  value={receiptNo}
                  onChange={(e) => setReceiptNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date</label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Customer *</label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => {
                    const nextCid = e.target.value;
                    setCustomerId(nextCid);
                    const curSale = sales.find((s) => s.id === saleId);
                    if (curSale && curSale.customerId !== nextCid) {
                      setSaleId('');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Against invoice (optional)
                </label>
                <select
                  value={saleId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSaleId(id);
                    const inv = sales.find((s) => s.id === id);
                    if (inv) {
                      if (!customerId || customerId !== inv.customerId) {
                        setCustomerId(inv.customerId);
                      }
                      const due = computeSaleDue(inv);
                      if (!editing || amount === 0) {
                        setAmount(due);
                      }
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">— Advance / on account —</option>
                  {invoiceOptions.map(({ sale: inv, due }) => (
                    <option key={inv.id} value={inv.id}>
                      {customerId
                        ? `${inv.invoiceNo} · ${formatDateDDMMYYYY(inv.date)} · Outstanding ${formatINR(due, false)}`
                        : `${inv.invoiceNo} · ${inv.customerName} · ${formatDateDDMMYYYY(inv.date)} · Outstanding ${formatINR(due, false)}`}
                    </option>
                  ))}
                </select>
                {selectedInvoice && (
                  <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Invoice Net: {formatINR(selectedInvoice.netAmount)} · Outstanding: {formatINR(selectedInvoiceDue)}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Amount (₹) *</label>
                <FormattedNumberInput
                  required
                  step="0.01"
                  min={0.01}
                  placeholder="0.00"
                  value={amount === 0 ? '' : amount}
                  onValueChange={setAmount}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                {selectedInvoice && amount > selectedInvoiceDue && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                    Exceeds invoice outstanding by {formatINR(round2(amount - selectedInvoiceDue))}.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Payment Mode</label>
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
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Bank / Cash account *</label>
                <select
                  required
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Bank / Cash Account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.accountType}) · {formatINR(getAccountBalance(a.id), false)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Ref / Cheque / UTR no.</label>
                <input
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="NEFT / RTGS / UPI / Cheque No."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="text-sm">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Narration</label>
              <input
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="Part payment / milestone collection notes"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-60">
                {saving ? 'Saving...' : editing ? 'Update Receipt' : 'Save receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Receipt"
        message={`Delete receipt ${deleteTarget?.receiptNo}? This reverses the customer ledger credit and bank/cash deposit.`}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
