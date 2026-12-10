import React, { useMemo, useState } from 'react';
import {
  Edit2,
  FileDown,
  IndianRupee,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { saveSaleWithLedger, deleteSaleWithLedger } from '../services/accountingEngine';
import { Sale } from '../types/erp';
import {
  amountInWordsINR,
  formatDateDDMMYYYY,
  formatINR,
  round2,
  todayISO,
} from '../utils/format';
import { exportInvoicePDF } from '../utils/exportUtils';
import { ConfirmModal } from '../components/ConfirmModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

interface LineDraft {
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  gstPercent: number;
}

const UNITS = ['cum', 'sqft', 'sqm', 'lump sum', 'nos', 'rft', 'mt'];

export const SalesModule: React.FC = () => {
  const {
    sales,
    saleItems,
    customers,
    projects,
    items,
    receipts,
    company,
    selectedFyId,
    financialYears,
    globalSearch,
    canWrite,
    actor,
    refreshData,
    toast,
    nextNumber,
    startReceiptForSale,
  } = useERP();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Filters & pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Form state
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [retentionAmount, setRetentionAmount] = useState<number>(0);
  const [deductionAmount, setDeductionAmount] = useState<number>(0);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([
    { description: '', quantity: 1, unit: 'sqft', rate: 0, gstPercent: 18 },
  ]);

  const [deleteTarget, setDeleteTarget] = useState<Sale | null>(null);
  const [printTarget, setPrintTarget] = useState<Sale | null>(null);

  const defaultFyId = useMemo(() => {
    if (selectedFyId !== 'ALL') return selectedFyId;
    return financialYears.find((f) => f.isActive)?.id || financialYears[0]?.id || 'fy-2026-27';
  }, [selectedFyId, financialYears]);

  const openCreate = () => {
    const rawPrefix = company?.invoicePrefix;
    const prefix = !rawPrefix || rawPrefix === 'MPRCC/26-27/' ? 'Invoice-' : rawPrefix;
    setEditingId(null);
    setInvoiceNo(nextNumber(prefix, sales.map((s) => s.invoiceNo)));
    setDate(todayISO());
    setCustomerId('');
    setProjectId('');
    setRetentionAmount(0);
    setDeductionAmount(0);
    setPaidAmount(0);
    setRemarks('');
    setLines([
      { description: '', quantity: 1, unit: 'sqft', rate: 0, gstPercent: 18 },
    ]);
    setShowForm(true);
  };

  const openEdit = (sale: Sale) => {
    const linkedItems = saleItems
      .filter((si) => si.saleId === sale.id)
      .sort((a, b) => a.lineOrder - b.lineOrder);
    setEditingId(sale.id);
    setInvoiceNo(sale.invoiceNo);
    setDate(sale.date);
    setCustomerId(sale.customerId);
    setProjectId(sale.projectId);
    setRetentionAmount(sale.retentionAmount || 0);
    setDeductionAmount(sale.deductionAmount || 0);
    setPaidAmount(sale.paidAmount || 0);
    setRemarks(sale.remarks || '');
    setLines(
      linkedItems.length
        ? linkedItems.map((it) => ({
            description: it.description,
            quantity: it.quantity,
            unit: it.unit,
            rate: it.rate,
            gstPercent: it.gstPercent,
          }))
        : [{ description: 'RCC Work', quantity: 1, unit: 'lump sum', rate: sale.subtotal, gstPercent: 0 }]
    );
    setShowForm(true);
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let gstTotal = 0;
    for (const l of lines) {
      const amt = round2((Number(l.quantity) || 0) * (Number(l.rate) || 0));
      const gst = round2((amt * (Number(l.gstPercent) || 0)) / 100);
      subtotal = round2(subtotal + amt);
      gstTotal = round2(gstTotal + gst);
    }
    const netAmount = round2(Math.max(0, subtotal + gstTotal - (Number(retentionAmount) || 0) - (Number(deductionAmount) || 0)));
    return { subtotal, gstTotal, netAmount };
  }, [lines, retentionAmount, deductionAmount]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    if (!customerId || !projectId) {
      toast('Please select both Customer and Project/Site.', 'error');
      return;
    }
    if (lines.length === 0 || lines.some((l) => !l.description.trim() || l.quantity <= 0)) {
      toast('Each line item needs a description and quantity > 0.', 'error');
      return;
    }

    const cust = customers.find((c) => c.id === customerId);
    const proj = projects.find((p) => p.id === projectId);
    const resolvedFyId =
      financialYears.find((f) => date >= f.startDate && date <= f.endDate)?.id || defaultFyId;

    setSaving(true);
    try {
      await saveSaleWithLedger(
        {
          id: editingId || undefined,
          fyId: resolvedFyId,
          invoiceNo,
          date,
          customerId,
          customerName: cust?.name || '',
          projectId,
          projectName: proj?.name || '',
          retentionAmount: Number(retentionAmount) || 0,
          deductionAmount: Number(deductionAmount) || 0,
          paidAmount,
          remarks,
          items: lines,
        },
        actor
      );
      await refreshData();
      setShowForm(false);
      toast(editingId ? 'Sale invoice updated & ledger synced.' : 'Sale invoice saved & posted to ledger.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save invoice', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deleteSaleWithLedger(deleteTarget, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Sale invoice & ledger entries deleted.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete invoice', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = (searchTerm || globalSearch).trim().toLowerCase();
    return sales
      .filter((s) => {
        if (selectedFyId !== 'ALL' && s.fyId !== selectedFyId) return false;
        if (filterCustomer && s.customerId !== filterCustomer) return false;
        if (filterProject && s.projectId !== filterProject) return false;
        if (fromDate && s.date < fromDate) return false;
        if (toDate && s.date > toDate) return false;
        if (q) {
          const hit =
            s.invoiceNo.toLowerCase().includes(q) ||
            (s.customerName || '').toLowerCase().includes(q) ||
            (s.projectName || '').toLowerCase().includes(q) ||
            (s.remarks || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (sortDir === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  }, [sales, selectedFyId, filterCustomer, filterProject, fromDate, toDate, searchTerm, globalSearch, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const printItems = useMemo(() => {
    if (!printTarget) return [];
    return saleItems.filter((si) => si.saleId === printTarget.id).sort((a, b) => a.lineOrder - b.lineOrder);
  }, [printTarget, saleItems]);

  const workItemsCatalog = useMemo(() => items.filter((i) => i.type !== 'Material'), [items]);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            RCC Sales &amp; RA Billing
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Multi-item contractor invoices with GST, retention, deductions, and double-entry postings
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium flex items-center gap-2 self-start sm:self-auto whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New Sale Invoice</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search invoice, customer, site..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <select
          value={filterCustomer}
          onChange={(e) => {
            setFilterCustomer(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Customers</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={filterProject}
          onChange={(e) => {
            setFilterProject(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Projects / Sites</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
      </div>

      {/* Sales Table */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                <th
                  onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                  className="px-4 py-3 text-left font-medium cursor-pointer whitespace-nowrap"
                >
                  Date {sortDir === 'desc' ? '↓' : '↑'}
                </th>
                <th className="px-4 py-3 text-left font-medium">Invoice No.</th>
                <th className="px-4 py-3 text-left font-medium">Customer</th>
                <th className="px-4 py-3 text-left font-medium">Project / Site</th>
                <th className="px-4 py-3 text-right font-medium">Taxable</th>
                <th className="px-4 py-3 text-right font-medium">GST</th>
                <th className="px-4 py-3 text-right font-medium">Ret / Ded</th>
                <th className="px-4 py-3 text-right font-medium">Net Amount</th>
                <th className="px-4 py-3 text-right font-medium">Balance Due</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-500">
                    No sale invoices match your filters.
                  </td>
                </tr>
              ) : (
                paged.map((s) => {
                  const balance = round2(Math.max(0, s.netAmount - (s.paidAmount || 0)));
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono whitespace-nowrap">
                        {formatDateDDMMYYYY(s.date)}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {s.invoiceNo}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {s.customerName}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {s.projectName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        {formatINR(s.subtotal)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        {formatINR(s.gstTotal)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatINR((s.retentionAmount || 0) + (s.deductionAmount || 0))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap">
                        {formatINR(s.netAmount)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono whitespace-nowrap ${balance > 0 ? 'text-red-600 dark:text-red-400 font-medium' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {balance > 0 ? formatINR(balance) : 'Settled'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Print Preview"
                            onClick={() => setPrintTarget(s)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Download PDF"
                            onClick={() => {
                              const its = saleItems.filter((si) => si.saleId === s.id).sort((a, b) => a.lineOrder - b.lineOrder);
                              exportInvoicePDF(company, s, its, customers.find((c) => c.id === s.customerId));
                            }}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <FileDown className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <>
                              {balance > 0 && (
                                <button
                                  type="button"
                                  title="Receive Payment against Invoice"
                                  onClick={() => startReceiptForSale(s.id)}
                                  className="p-1.5 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400"
                                >
                                  <IndianRupee className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Edit Invoice"
                                onClick={() => openEdit(s)}
                                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Delete Invoice"
                                onClick={() => setDeleteTarget(s)}
                                className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {paged.length} of {filtered.length} invoices
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-mono">
              {page} / {totalPages}
            </span>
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

      {/* Create/Edit Sale Invoice Modal */}
      {showForm && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">
                {editingId ? `Edit Invoice ${invoiceNo}` : 'Create RCC Sale Invoice'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Invoice No.
                </label>
                <input
                  required
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Customer
                </label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Project / Site
                </label>
                <select
                  required
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  RCC Work Line Items
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { description: '', quantity: 1, unit: 'sqft', rate: 0, gstPercent: 18 },
                    ])
                  }
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Line Item
                </button>
              </div>

              <div className="space-y-2">
                {lines.map((line, idx) => {
                  const amt = round2(line.quantity * line.rate);
                  const gstAmt = round2((amt * line.gstPercent) / 100);
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 text-xs"
                    >
                      <div className="col-span-12 sm:col-span-4 space-y-1">
                        <input
                          required
                          list="rcc-work-presets"
                          value={line.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            const preset = workItemsCatalog.find((w) => w.name === val);
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx
                                  ? {
                                      ...l,
                                      description: val,
                                      ...(preset
                                        ? {
                                            unit: preset.unit,
                                            rate: preset.defaultRate,
                                            gstPercent: preset.gstPercent,
                                          }
                                        : {}),
                                    }
                                  : l
                              )
                            );
                          }}
                          placeholder="RCC slab, column, footing..."
                          className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <FormattedNumberInput
                          required
                          step="0.01"
                          min={0.01}
                          value={line.quantity === 0 ? '' : line.quantity}
                          onValueChange={(val) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, quantity: val } : l))
                            )
                          }
                          placeholder="Qty"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-right"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <select
                          value={line.unit}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unit: e.target.value } : l))
                            )
                          }
                          className="w-full px-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <FormattedNumberInput
                          required
                          step="0.01"
                          min={0}
                          value={line.rate === 0 ? '' : line.rate}
                          onValueChange={(val) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, rate: val } : l))
                            )
                          }
                          placeholder="Rate"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-right"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <select
                          value={line.gstPercent}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, gstPercent: Number(e.target.value) } : l))
                            )
                          }
                          className="w-full px-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        >
                          {[0, 5, 12, 18, 28].map((g) => (
                            <option key={g} value={g}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-6 sm:col-span-1 text-right font-mono font-medium">
                        {formatINR(amt + gstAmt, false)}
                      </div>
                      <div className="col-span-2 sm:col-span-1 text-right">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <datalist id="rcc-work-presets">
                {workItemsCatalog.map((w) => (
                  <option key={w.id} value={w.name} />
                ))}
              </datalist>
            </div>

            {/* Retention, Deduction, Remarks & Summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Retention Money (₹)
                    </label>
                    <FormattedNumberInput
                      step="0.01"
                      min={0}
                      value={retentionAmount}
                      onValueChange={setRetentionAmount}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Other Deduction (₹)
                    </label>
                    <FormattedNumberInput
                      step="0.01"
                      min={0}
                      value={deductionAmount}
                      onValueChange={setDeductionAmount}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Remarks / RA Bill Notes
                  </label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Measurement book ref, slab level, structural engineer certification..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Taxable Subtotal</span>
                  <span className="font-mono">{formatINR(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">GST Total</span>
                  <span className="font-mono">{formatINR(totals.gstTotal)}</span>
                </div>
                <div className="flex justify-between text-amber-700 dark:text-amber-400">
                  <span>Less: Retention &amp; Deductions</span>
                  <span className="font-mono">-{formatINR(Number(retentionAmount) + Number(deductionAmount))}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-semibold">
                  <span>Net Receivable Amount</span>
                  <span className="font-mono text-blue-700 dark:text-blue-400">{formatINR(totals.netAmount)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Update Invoice' : 'Save & Post Invoice'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Invoice Preview Modal */}
      {printTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 p-4 overflow-y-auto flex items-start justify-center">
          <div className="w-full max-w-3xl bg-white text-slate-900 rounded-xl p-8 space-y-6 print-surface my-6">
            <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="text-sm font-semibold">Invoice Print Preview</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-700 text-white flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Print A4
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportInvoicePDF(
                      company,
                      printTarget,
                      printItems,
                      customers.find((c) => c.id === printTarget.customerId)
                    )
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 flex items-center gap-1.5"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintTarget(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex justify-between items-start border-b border-slate-300 pb-4">
              <div>
                <h2 className="text-xl font-display font-bold">{company?.name || 'MP RCC Infra Projects'}</h2>
                <p className="text-xs text-slate-600">{company?.address} {company?.city} {company?.state}</p>
                {company?.gstin && <p className="text-xs font-mono mt-1">GSTIN: {company.gstin}</p>}
              </div>
              <div className="text-right">
                <div className="text-base font-display font-bold tracking-tight">TAX INVOICE / RA BILL</div>
                <div className="text-xs font-mono mt-1">No: {printTarget.invoiceNo}</div>
                <div className="text-xs font-mono">Date: {formatDateDDMMYYYY(printTarget.date)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="text-slate-500 font-medium">Billed To</div>
                <div className="font-semibold text-sm mt-0.5">{printTarget.customerName}</div>
                <div className="text-slate-600">{customers.find((c) => c.id === printTarget.customerId)?.address}</div>
                <div className="font-mono text-slate-600">
                  {customers.find((c) => c.id === printTarget.customerId)?.gstin && `GSTIN: ${customers.find((c) => c.id === printTarget.customerId)?.gstin}`}
                </div>
              </div>
              <div className="text-right">
                <div className="text-slate-500 font-medium">Site / Project</div>
                <div className="font-semibold text-sm mt-0.5">{printTarget.projectName}</div>
              </div>
            </div>

            <table className="w-full text-xs border border-slate-300">
              <thead className="bg-slate-100">
                <tr>
                  <th className="p-2 border border-slate-300 text-left">#</th>
                  <th className="p-2 border border-slate-300 text-left">Description</th>
                  <th className="p-2 border border-slate-300 text-right">Qty</th>
                  <th className="p-2 border border-slate-300 text-left">Unit</th>
                  <th className="p-2 border border-slate-300 text-right">Rate</th>
                  <th className="p-2 border border-slate-300 text-right">GST</th>
                  <th className="p-2 border border-slate-300 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {printItems.map((it, i) => (
                  <tr key={it.id}>
                    <td className="p-2 border border-slate-300">{i + 1}</td>
                    <td className="p-2 border border-slate-300">{it.description}</td>
                    <td className="p-2 border border-slate-300 text-right font-mono">{it.quantity}</td>
                    <td className="p-2 border border-slate-300">{it.unit}</td>
                    <td className="p-2 border border-slate-300 text-right font-mono">{formatINR(it.rate)}</td>
                    <td className="p-2 border border-slate-300 text-right font-mono">{it.gstPercent}%</td>
                    <td className="p-2 border border-slate-300 text-right font-mono">{formatINR(it.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-between items-start text-xs pt-2">
              <div className="max-w-sm space-y-1">
                <div className="font-medium">Amount in Words:</div>
                <div className="italic">{amountInWordsINR(printTarget.netAmount)}</div>
                {printTarget.remarks && <div className="pt-2 text-slate-600">Remarks: {printTarget.remarks}</div>}
              </div>
              <div className="w-64 space-y-1.5 font-mono">
                <div className="flex justify-between"><span>Taxable:</span><span>{formatINR(printTarget.subtotal)}</span></div>
                <div className="flex justify-between"><span>GST:</span><span>{formatINR(printTarget.gstTotal)}</span></div>
                <div className="flex justify-between"><span>Retention:</span><span>-{formatINR(printTarget.retentionAmount)}</span></div>
                <div className="flex justify-between"><span>Deduction:</span><span>-{formatINR(printTarget.deductionAmount)}</span></div>
                <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1.5">
                  <span>Net Payable:</span><span>{formatINR(printTarget.netAmount)}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 pt-6 mt-4 border-t border-slate-300 text-xs">
              <div className="flex flex-col justify-between min-h-[84px]">
                <div className="text-[11px] text-slate-500">
                  <div className="font-semibold text-slate-700 mb-0.5">Declaration &amp; Certification</div>
                  Certified that the RCC works / quantities billed above match site measurement records and agreed rates.
                </div>
                <div className="pt-6">
                  <div className="w-48 border-t border-slate-400 pt-1 text-slate-600">
                    Client / Receiver&apos;s Signature
                  </div>
                </div>
              </div>
              <div className="flex flex-col justify-between items-end text-right min-h-[84px]">
                <div className="font-semibold text-slate-800">
                  For {company?.name || 'MP RCC Infra Projects'}
                </div>
                <div className="pt-6">
                  <div className="w-48 border-t border-slate-400 pt-1 font-semibold text-blue-900">
                    Authorized Signatory
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Sale Invoice"
        message={(() => {
          if (!deleteTarget) return '';
          const linkedCount = receipts.filter((r) => r.saleId === deleteTarget.id).length;
          return `Delete invoice ${deleteTarget.invoiceNo}?${
            linkedCount > 0
              ? ` Warning: ${linkedCount} linked receipt(s) reference this invoice and will remain as On Account / Advance entries.`
              : ''
          } This will permanently remove the invoice, its line items, and all associated double-entry ledger postings.`;
        })()}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
