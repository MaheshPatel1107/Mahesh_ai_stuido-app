import React, { useMemo, useState } from 'react';
import { Download, Edit2, Eye, FolderTree, Paperclip, Plus, Search, Trash2, X } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { deleteExpenseWithLedger, saveExpenseWithLedger } from '../services/accountingEngine';
import { AttachmentRefItem, Expense, PaymentMode } from '../types/erp';
import { formatDateDDMMYYYY, formatINR, getMonthLabelFromISO, round2, safeId, todayISO } from '../utils/format';
import {
  downloadStoredAttachment,
  getAttachmentFile,
  getVoucherAttachments,
  saveAttachmentFile,
} from '../utils/attachments';
import { ConfirmModal } from '../components/ConfirmModal';
import { AttachmentPreviewModal } from '../components/AttachmentPreviewModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

const MODES: PaymentMode[] = ['Cash', 'Bank', 'UPI', 'Cheque'];

export const ExpensesModule: React.FC = () => {
  const {
    expenses,
    expenseHeads,
    projects,
    accounts,
    selectedFyId,
    financialYears,
    globalSearch,
    canWrite,
    actor,
    activeOrgId,
    refreshData,
    toast,
    nextNumber,
    getAccountBalance,
    openMastersTab,
  } = useERP();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [previewState, setPreviewState] = useState<{
    title: string;
    items: AttachmentRefItem[];
    initialIndex: number;
  } | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterHead, setFilterHead] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Form
  const [voucherNo, setVoucherNo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [expenseHeadId, setExpenseHeadId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('Cash');
  const [accountId, setAccountId] = useState('');
  const [narration, setNarration] = useState('');
  const [attachments, setAttachments] = useState<AttachmentRefItem[]>([]);

  const defaultFyId = useMemo(() => {
    if (selectedFyId !== 'ALL') return selectedFyId;
    return financialYears.find((f) => f.isActive)?.id || financialYears[0]?.id || 'fy-2026-27';
  }, [selectedFyId, financialYears]);

  const openCreate = () => {
    setEditing(null);
    setVoucherNo(nextNumber('EXP/26-27/', expenses.map((e) => e.voucherNo)));
    setDate(todayISO());
    setExpenseHeadId('');
    setProjectId('');
    setAmount(0);
    setMode('Cash');
    setAccountId('');
    setNarration('');
    setAttachments([]);
    setShowForm(true);
  };

  const openEdit = (e: Expense) => {
    setEditing(e);
    setVoucherNo(e.voucherNo);
    setDate(e.date);
    setExpenseHeadId(e.expenseHeadId);
    setProjectId(e.projectId || '');
    setAmount(e.amount);
    setMode(e.mode);
    setAccountId(e.accountId);
    setNarration(e.narration || '');
    setAttachments(getVoucherAttachments(e));
    setShowForm(true);
  };

  const handleFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(ev.target.files || []);
    ev.target.value = '';
    if (fileList.length === 0) return;

    const remainingSlots = Math.max(0, 15 - attachments.length);
    if (remainingSlots === 0) {
      toast('Maximum 15 voucher / bill attachments allowed per expense.', 'error');
      return;
    }

    const toProcess = fileList.slice(0, remainingSlots);
    setUploadingFiles(true);
    try {
      const added: AttachmentRefItem[] = [];
      for (const file of toProcess) {
        const ref = safeId('expatt');
        const saved = await saveAttachmentFile(
          ref,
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
      toast(err instanceof Error ? err.message : 'Failed to save attachment', 'error');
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

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!actor || !canWrite) return;
    if (!expenseHeadId || !accountId || amount <= 0) {
      toast('Select expense head, account, and amount > 0.', 'error');
      return;
    }
    const head = expenseHeads.find((h) => h.id === expenseHeadId);
    const proj = projects.find((p) => p.id === projectId);
    const acc = accounts.find((a) => a.id === accountId);
    const resolvedFyId =
      financialYears.find((f) => date >= f.startDate && date <= f.endDate)?.id || defaultFyId;

    setSaving(true);
    try {
      await saveExpenseWithLedger(
        {
          id: editing?.id,
          fyId: resolvedFyId,
          voucherNo,
          date,
          expenseHeadId,
          expenseHeadName: head?.name || '',
          classification: head?.classification || 'Direct',
          projectId: proj?.id || '',
          projectName: proj?.name || '',
          amount: Number(amount),
          mode,
          accountId,
          accountName: acc?.name || '',
          narration,
          attachments,
          attachmentRef: attachments[0]?.id || '',
          attachmentName: attachments[0]?.name || '',
          reconciled: editing?.reconciled || false,
        },
        actor
      );
      await refreshData();
      setShowForm(false);
      toast(editing ? 'Expense updated.' : 'Expense recorded & posted.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save expense', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deleteExpenseWithLedger(deleteTarget, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Expense deleted & ledger reversed.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete expense', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = (searchTerm || globalSearch).trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (selectedFyId !== 'ALL' && e.fyId !== selectedFyId) return false;
        if (filterHead && e.expenseHeadId !== filterHead) return false;
        if (filterProject && e.projectId !== filterProject) return false;
        if (q) {
          const hit =
            e.voucherNo.toLowerCase().includes(q) ||
            (e.expenseHeadName || '').toLowerCase().includes(q) ||
            (e.projectName || '').toLowerCase().includes(q) ||
            (e.narration || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo.localeCompare(a.voucherNo));
  }, [expenses, selectedFyId, filterHead, filterProject, searchTerm, globalSearch]);

  // Head-wise & Monthly summary
  const summary = useMemo(() => {
    const byHead = new Map<string, { name: string; classification: string; total: number }>();
    const byMonth = new Map<string, number>();
    let grand = 0;

    for (const e of filtered) {
      grand = round2(grand + e.amount);
      const hKey = e.expenseHeadName || 'Other';
      const prev = byHead.get(hKey) || { name: hKey, classification: e.classification, total: 0 };
      prev.total = round2(prev.total + e.amount);
      byHead.set(hKey, prev);

      const mKey = e.date.slice(0, 7);
      byMonth.set(mKey, round2((byMonth.get(mKey) || 0) + e.amount));
    }

    return {
      grand,
      heads: Array.from(byHead.values()).sort((a, b) => b.total - a.total),
      months: Array.from(byMonth.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => ({ label: getMonthLabelFromISO(`${k}-01`), total: v })),
    };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold">Site &amp; Office Expenses</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track labour wages, diesel, transport, machinery rent, and indirect office expenses
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1.5 self-start sm:self-auto">
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Record Expense</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openMastersTab('expense_heads')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <FolderTree className="w-3.5 h-3.5 text-blue-600" />
            <span>Expense Heads</span>
          </button>
        </div>
      </div>

      {/* Summary Cards: Head-wise & Monthly */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Head-Wise Summary</h3>
            <span className="text-xs font-mono font-semibold">{formatINR(summary.grand)}</span>
          </div>
          {summary.heads.length === 0 ? (
            <p className="text-xs text-slate-500">No expenses in current filter.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {summary.heads.slice(0, 6).map((h) => (
                <div key={h.name} className="flex items-center justify-between">
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    {h.name} · <span className="text-slate-400">{h.classification}</span>
                  </span>
                  <span className="font-mono font-medium">{formatINR(h.total)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Monthly Expense Summary</h3>
          {summary.months.length === 0 ? (
            <p className="text-xs text-slate-500">No monthly data yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {summary.months.map((m) => (
                <div key={m.label} className="p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">{m.label}</div>
                  <div className="font-mono font-semibold mt-0.5">{formatINR(m.total, false)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search voucher, narration..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <select
          value={filterHead}
          onChange={(e) => {
            setFilterHead(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">All Expense Heads</option>
          {expenseHeads.map((h) => (
            <option key={h.id} value={h.id}>{h.name}</option>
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
          <option value="">All Projects / Head Office</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                <th className="px-4 py-3 text-left font-medium">Date</th>
                <th className="px-4 py-3 text-left font-medium">Voucher</th>
                <th className="px-4 py-3 text-left font-medium">Expense Head</th>
                <th className="px-4 py-3 text-left font-medium">Site / Project</th>
                <th className="px-4 py-3 text-left font-medium">Paid Via</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 text-center font-medium">File</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    No expenses recorded.
                  </td>
                </tr>
              ) : (
                paged.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(e.date)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{e.voucherNo}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{e.expenseHeadName}</div>
                      <div className="text-xs text-slate-500">{e.classification}{e.narration ? ` · ${e.narration}` : ''}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{e.projectName || 'Head Office'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{e.mode} · {e.accountName}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap">{formatINR(e.amount)}</td>
                    <td className="px-4 py-3 text-center">
                      {(() => {
                        const files = getVoucherAttachments(e);
                        if (files.length === 0) return '—';
                        return (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewState({
                                  title: `Expense ${e.voucherNo}`,
                                  items: files,
                                  initialIndex: 0,
                                })
                              }
                              className="text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 text-xs"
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
                          <button type="button" onClick={() => openEdit(e)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => setDeleteTarget(e)} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400">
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
          <span>Showing {paged.length} of {filtered.length} expenses</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">Prev</button>
            <span className="font-mono">{page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form onSubmit={handleSave} className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">{editing ? `Edit Expense ${voucherNo}` : 'Record Site / Office Expense'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Voucher No.</label>
                <input required value={voucherNo} onChange={(e) => setVoucherNo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date</label>
                <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expense Head</label>
                <select required value={expenseHeadId} onChange={(e) => setExpenseHeadId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select Expense Head</option>
                  {expenseHeads.map((h) => (
                    <option key={h.id} value={h.id}>{h.name} ({h.classification})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Project / Site (Optional for Indirect)</label>
                <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Head Office / General</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Amount (₹)</label>
                <FormattedNumberInput
                  required
                  min={0.01}
                  placeholder="0.00"
                  value={amount === 0 ? '' : amount}
                  onValueChange={(val) => setAmount(val)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Mode</label>
                <select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Paid From Account</label>
                <select required value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select Account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.accountType}) · {formatINR(getAccountBalance(a.id), false)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Voucher / Bill Attachments ({attachments.length}/15)
                  </label>
                  <label className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900/50 inline-flex items-center gap-1.5 text-xs font-medium">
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
                  <div className="px-3 py-2.5 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-400">
                    Attach multiple bills, receipts, or PDF vouchers (max 5 MB per file, synced across all computers &amp; Drive backups).
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {attachments.map((att, idx) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Paperclip className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {att.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            title="View"
                            onClick={() =>
                              setPreviewState({
                                title: `Expense ${voucherNo}`,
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
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Remove attachment"
                            onClick={() => handleRemoveAttachment(att.id)}
                            className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="text-sm">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Narration</label>
              <input value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="Labour gang count, fuel litres, repair details..." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={saving || uploadingFiles} className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-60">{saving ? 'Saving...' : 'Save Expense'}</button>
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
        title="Delete Expense"
        message={`Delete expense ${deleteTarget?.voucherNo}?`}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
