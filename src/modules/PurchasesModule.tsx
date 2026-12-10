import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit2,
  Eye,
  IndianRupee,
  Paperclip,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { deletePurchaseWithLedger, savePurchaseWithLedger } from '../services/accountingEngine';
import { AttachmentRefItem, Purchase } from '../types/erp';
import { formatDateDDMMYYYY, formatINR, round2, safeId, todayISO } from '../utils/format';
import {
  downloadStoredAttachment,
  getAttachmentFile,
  getVoucherAttachments,
  saveAttachmentFile,
} from '../utils/attachments';
import { ConfirmModal } from '../components/ConfirmModal';
import { AttachmentPreviewModal } from '../components/AttachmentPreviewModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

interface PurchaseLineDraft {
  itemName: string;
  quantity: number;
  unit: string;
  rate: number;
  gstPercent: number;
}

const MAT_UNITS = ['bag', 'mt', 'cum', 'brass', 'nos', 'day', 'trip', 'kg'];

export const PurchasesModule: React.FC = () => {
  const {
    purchases,
    purchaseItems,
    suppliers,
    projects,
    items,
    payments,
    selectedFyId,
    financialYears,
    globalSearch,
    canWrite,
    actor,
    activeOrgId,
    refreshData,
    toast,
    nextNumber,
    startPaymentForPurchase,
  } = useERP();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterSupplier, setFilterSupplier] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [billNo, setBillNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [supplierId, setSupplierId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [paidAmount, setPaidAmount] = useState(0);
  const [remarks, setRemarks] = useState('');
  const [attachments, setAttachments] = useState<AttachmentRefItem[]>([]);
  const [lines, setLines] = useState<PurchaseLineDraft[]>([
    { itemName: '', quantity: 1, unit: 'bag', rate: 0, gstPercent: 18 },
  ]);

  const [deleteTarget, setDeleteTarget] = useState<Purchase | null>(null);
  const [previewState, setPreviewState] = useState<{
    title: string;
    items: AttachmentRefItem[];
    initialIndex: number;
  } | null>(null);

  const defaultFyId = useMemo(() => {
    if (selectedFyId !== 'ALL') return selectedFyId;
    return financialYears.find((f) => f.isActive)?.id || financialYears[0]?.id || 'fy-2026-27';
  }, [selectedFyId, financialYears]);

  const materialCatalog = useMemo(() => items.filter((i) => i.type !== 'Work'), [items]);

  const openCreate = () => {
    setEditingId(null);
    setBillNo(nextNumber('BILL-', purchases.map((p) => p.billNo)));
    setDate(todayISO());
    setSupplierId('');
    setProjectId('');
    setPaidAmount(0);
    setRemarks('');
    setAttachments([]);
    setLines([{ itemName: '', quantity: 1, unit: 'bag', rate: 0, gstPercent: 18 }]);
    setShowForm(true);
  };

  const openEdit = (p: Purchase) => {
    const linked = purchaseItems
      .filter((pi) => pi.purchaseId === p.id)
      .sort((a, b) => a.lineOrder - b.lineOrder);
    setEditingId(p.id);
    setBillNo(p.billNo);
    setDate(p.date);
    setSupplierId(p.supplierId);
    setProjectId(p.projectId);
    setPaidAmount(p.paidAmount || 0);
    setRemarks(p.remarks || '');
    setAttachments(getVoucherAttachments(p));
    setLines(
      linked.length
        ? linked.map((it) => ({
            itemName: it.itemName,
            quantity: it.quantity,
            unit: it.unit,
            rate: it.rate,
            gstPercent: it.gstPercent,
          }))
        : [{ itemName: 'Material Purchase', quantity: 1, unit: 'nos', rate: p.subtotal, gstPercent: 0 }]
    );
    setShowForm(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remainingSlots = Math.max(0, 15 - attachments.length);
    if (remainingSlots === 0) {
      toast('Maximum 15 voucher / bill attachments allowed per purchase bill.', 'error');
      return;
    }

    const toProcess = fileList.slice(0, remainingSlots);
    setUploadingFiles(true);
    try {
      const added: AttachmentRefItem[] = [];
      for (const file of toProcess) {
        const refId = safeId('att');
        const saved = await saveAttachmentFile(
          refId,
          file,
          actor ? { orgId: activeOrgId, uid: actor.uid } : undefined
        );
        added.push({
          id: saved.id,
          name: saved.name,
          type: saved.type,
          size: saved.size,
        });
      }
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added]);
        toast(`Attached ${added.length} file(s) & synced to cloud.`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to store attachment.', 'error');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDirectDownload = async (item: AttachmentRefItem) => {
    const found = await getAttachmentFile(
      item.id,
      activeOrgId,
      canWrite && actor ? { orgId: activeOrgId, uid: actor.uid } : undefined
    );
    if (!found) {
      toast('Attachment could not be loaded for download.', 'error');
      return;
    }
    downloadStoredAttachment(found);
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
    return { subtotal, gstTotal, totalAmount: round2(subtotal + gstTotal) };
  }, [lines]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    if (!supplierId || !projectId) {
      toast('Select both Supplier and Project/Site.', 'error');
      return;
    }
    if (lines.some((l) => !l.itemName.trim() || l.quantity <= 0)) {
      toast('Each item needs a name and quantity > 0.', 'error');
      return;
    }

    const sup = suppliers.find((s) => s.id === supplierId);
    const proj = projects.find((p) => p.id === projectId);
    const resolvedFyId =
      financialYears.find((f) => date >= f.startDate && date <= f.endDate)?.id || defaultFyId;

    setSaving(true);
    try {
      await savePurchaseWithLedger(
        {
          id: editingId || undefined,
          fyId: resolvedFyId,
          billNo,
          date,
          supplierId,
          supplierName: sup?.name || '',
          projectId,
          projectName: proj?.name || '',
          paidAmount,
          remarks,
          attachments,
          attachmentRef: attachments[0]?.id || '',
          attachmentName: attachments[0]?.name || '',
          items: lines,
        },
        actor
      );
      await refreshData();
      setShowForm(false);
      toast(editingId ? 'Purchase bill updated.' : 'Purchase bill saved & posted.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save purchase', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deletePurchaseWithLedger(deleteTarget, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Purchase bill & ledger entries deleted.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete bill', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = (searchTerm || globalSearch).trim().toLowerCase();
    return purchases
      .filter((p) => {
        if (selectedFyId !== 'ALL' && p.fyId !== selectedFyId) return false;
        if (filterSupplier && p.supplierId !== filterSupplier) return false;
        if (filterProject && p.projectId !== filterProject) return false;
        if (fromDate && p.date < fromDate) return false;
        if (toDate && p.date > toDate) return false;
        if (q) {
          const hit =
            p.billNo.toLowerCase().includes(q) ||
            (p.supplierName || '').toLowerCase().includes(q) ||
            (p.projectName || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (sortDir === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  }, [purchases, selectedFyId, filterSupplier, filterProject, fromDate, toDate, searchTerm, globalSearch, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Material &amp; Subcontract Purchases
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cement, TMT steel, RMC, sand/aggregate, shuttering, machinery hire &amp; bill attachments
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium flex items-center gap-2 self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Purchase Bill</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search bill no, supplier, site..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <select
          value={filterSupplier}
          onChange={(e) => {
            setFilterSupplier(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Suppliers</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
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
          <option value="">All Projects</option>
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

      {/* Purchase Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                <th
                  onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                  className="px-4 py-3 text-left font-medium cursor-pointer"
                >
                  Date {sortDir === 'desc' ? '↓' : '↑'}
                </th>
                <th className="px-4 py-3 text-left font-medium">Bill No.</th>
                <th className="px-4 py-3 text-left font-medium">Supplier</th>
                <th className="px-4 py-3 text-left font-medium">Project / Site</th>
                <th className="px-4 py-3 text-right font-medium">Taxable</th>
                <th className="px-4 py-3 text-right font-medium">GST</th>
                <th className="px-4 py-3 text-right font-medium">Total Bill</th>
                <th className="px-4 py-3 text-right font-medium">Payable</th>
                <th className="px-4 py-3 text-center font-medium">Bill File</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-500">
                    No purchase bills match your filters.
                  </td>
                </tr>
              ) : (
                paged.map((p) => {
                  const payable = round2(Math.max(0, p.totalAmount - (p.paidAmount || 0)));
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(p.date)}</td>
                      <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {p.billNo}
                      </td>
                      <td className="px-4 py-3 font-medium">{p.supplierName}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.projectName}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatINR(p.subtotal)}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatINR(p.gstTotal)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{formatINR(p.totalAmount)}</td>
                      <td className={`px-4 py-3 text-right font-mono ${payable > 0 ? 'text-red-600 dark:text-red-400 font-medium' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {payable > 0 ? formatINR(payable) : 'Paid'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {(() => {
                          const files = getVoucherAttachments(p);
                          if (files.length === 0) return <span className="text-slate-400">—</span>;
                          return (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewState({
                                    title: `Purchase Bill ${p.billNo}`,
                                    items: files,
                                    initialIndex: 0,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline"
                              >
                                <Eye className="w-3.5 h-3.5" /> View{files.length > 1 ? ` (${files.length})` : ''}
                              </button>
                              <button
                                type="button"
                                title={`Download ${files[0].name}`}
                                onClick={() => void handleDirectDownload(files[0])}
                                className="text-slate-500 hover:text-blue-700 dark:hover:text-blue-400"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {canWrite && (
                          <div className="inline-flex items-center gap-1">
                            {payable > 0 && (
                              <button
                                type="button"
                                title="Record Payment against Bill"
                                onClick={() => startPaymentForPurchase(p.id)}
                                className="p-1.5 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400"
                              >
                                <IndianRupee className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Edit Purchase Bill"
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {paged.length} of {filtered.length} bills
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

      {/* Purchase Form Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">
                {editingId ? `Edit Purchase Bill ${billNo}` : 'Record Material / Service Purchase'}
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
                  Supplier Bill No.
                </label>
                <input
                  required
                  value={billNo}
                  onChange={(e) => setBillNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bill Date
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
                  Supplier
                </label>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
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

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Purchase Items
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { itemName: '', quantity: 1, unit: 'bag', rate: 0, gstPercent: 18 },
                    ])
                  }
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>

              {lines.map((line, idx) => {
                const amt = round2(line.quantity * line.rate);
                const gstAmt = round2((amt * line.gstPercent) / 100);
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 text-xs"
                  >
                    <div className="col-span-12 sm:col-span-4">
                      <input
                        required
                        list="rcc-material-presets"
                        value={line.itemName}
                        onChange={(e) => {
                          const val = e.target.value;
                          const preset = materialCatalog.find((m) => m.name === val);
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    itemName: val,
                                    ...(preset
                                      ? { unit: preset.unit, rate: preset.defaultRate, gstPercent: preset.gstPercent }
                                      : {}),
                                  }
                                : l
                            )
                          );
                        }}
                        placeholder="Cement, TMT steel, sand, RMC..."
                        className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <FormattedNumberInput
                        required
                        min={0.01}
                        value={line.quantity === 0 ? '' : line.quantity}
                        onValueChange={(val) => {
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, quantity: val } : l))
                          );
                        }}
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
                        {MAT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <FormattedNumberInput
                        required
                        min={0}
                        value={line.rate === 0 ? '' : line.rate}
                        onValueChange={(val) => {
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, rate: val } : l))
                          );
                        }}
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
              <datalist id="rcc-material-presets">
                {materialCatalog.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-medium text-slate-600 dark:text-slate-400">
                      Voucher / Bill Attachments ({attachments.length}/15)
                    </label>
                    <label className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 cursor-pointer hover:bg-blue-100 inline-flex items-center gap-1.5 font-medium">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{uploadingFiles ? 'Uploading...' : '+ Add Bills / Vouchers'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,.pdf"
                        disabled={uploadingFiles}
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {attachments.length === 0 ? (
                    <div className="px-3 py-2 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-slate-400">
                      Attach multiple supplier bills/challans (images or PDF, synced across computers &amp; Drive backups).
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                      {attachments.map((att, idx) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Paperclip className="w-3 h-3 text-blue-600 shrink-0" />
                            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                              {att.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewState({
                                  title: `Purchase Bill ${billNo}`,
                                  items: attachments,
                                  initialIndex: idx,
                                })
                              }
                              className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 hover:bg-blue-50 inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> View
                            </button>
                            <button
                              type="button"
                              title="Download"
                              onClick={() => void handleDirectDownload(att)}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              title="Remove"
                              onClick={() => handleRemoveAttachment(att.id)}
                              className="p-1 rounded hover:bg-red-50 text-red-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Remarks / Vehicle Challan No.
                  </label>
                  <input
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Delivery challan, weighbridge slip..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Taxable Subtotal</span>
                  <span className="font-mono">{formatINR(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Input GST Total</span>
                  <span className="font-mono">{formatINR(totals.gstTotal)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-semibold">
                  <span>Total Payable Bill</span>
                  <span className="font-mono text-blue-700 dark:text-blue-400">{formatINR(totals.totalAmount)}</span>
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
                disabled={saving || uploadingFiles}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Update Purchase' : 'Save Purchase'}
              </button>
            </div>
          </form>
        </div>
      )}

      <AttachmentPreviewModal
        isOpen={Boolean(previewState)}
        title={previewState?.title}
        items={previewState?.items || []}
        initialIndex={previewState?.initialIndex || 0}
        orgId={activeOrgId}
        uid={actor?.uid}
        canWrite={canWrite}
        onClose={() => setPreviewState(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Purchase Bill"
        message={(() => {
          if (!deleteTarget) return '';
          const linkedCount = payments.filter((pay) => pay.purchaseId === deleteTarget.id).length;
          return `Delete purchase bill ${deleteTarget.billNo}?${
            linkedCount > 0
              ? ` Warning: ${linkedCount} linked payment(s) reference this bill and will remain as Advance / On Account entries.`
              : ''
          } This removes the bill, its items, and double-entry postings.`;
        })()}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
