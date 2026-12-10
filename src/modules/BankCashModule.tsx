import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Circle,
  Edit2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  deleteMasterRecord,
  saveMasterRecord,
  saveTransferWithLedger,
  toggleLedgerReconciliation,
} from '../services/accountingEngine';
import { Account, AccountType, LedgerEntry } from '../types/erp';
import { formatDateDDMMYYYY, formatINR, round2, todayISO } from '../utils/format';
import { ConfirmModal } from '../components/ConfirmModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

export const BankCashModule: React.FC = () => {
  const {
    accounts,
    ledgerEntries,
    transfers,
    selectedFyId,
    financialYears,
    company,
    getAccountBalance,
    canWrite,
    isAdmin,
    actor,
    refreshData,
    toast,
    nextNumber,
  } = useERP();

  const [selectedAccId, setSelectedAccId] = useState<string>('');
  const activeAccId = selectedAccId && accounts.some((a) => a.id === selectedAccId)
    ? selectedAccId
    : accounts[0]?.id || '';

  const [showAccModal, setShowAccModal] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const [saving, setSaving] = useState(false);
  const [reconcileFilter, setReconcileFilter] = useState<'all' | 'cleared' | 'pending'>('all');

  // Account Form
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('Bank');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [upiId, setUpiId] = useState('');
  const [openingBalance, setOpeningBalance] = useState(0);
  const [lowBalanceAlert, setLowBalanceAlert] = useState(50000);

  // Transfer Form
  const [trfVoucherNo, setTrfVoucherNo] = useState('');
  const [trfDate, setTrfDate] = useState(todayISO());
  const [fromAccId, setFromAccId] = useState('');
  const [toAccId, setToAccId] = useState('');
  const [trfAmount, setTrfAmount] = useState(0);
  const [trfRef, setTrfRef] = useState('');
  const [trfNarr, setTrfNarr] = useState('');

  const defaultFyId = useMemo(() => {
    if (selectedFyId !== 'ALL') return selectedFyId;
    return financialYears.find((f) => f.isActive)?.id || financialYears[0]?.id || 'fy-2026-27';
  }, [selectedFyId, financialYears]);

  const openAddAccount = () => {
    setEditingAcc(null);
    setAccName('');
    setAccType('Bank');
    setBankName('');
    setAccountNumber('');
    setIfsc('');
    setUpiId('');
    setOpeningBalance(0);
    setLowBalanceAlert(company?.lowBalanceThreshold || 50000);
    setShowAccModal(true);
  };

  const openEditAccount = (acc: Account) => {
    setEditingAcc(acc);
    setAccName(acc.name);
    setAccType(acc.accountType);
    setBankName(acc.bankName || '');
    setAccountNumber(acc.accountNumber || '');
    setIfsc(acc.ifsc || '');
    setUpiId(acc.upiId || '');
    setOpeningBalance(acc.openingBalance);
    setLowBalanceAlert(acc.lowBalanceAlert ?? 50000);
    setShowAccModal(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    setSaving(true);
    try {
      await saveMasterRecord(
        'accounts',
        editingAcc?.id,
        {
          name: accName.trim(),
          accountType: accType,
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          upiId: upiId.trim(),
          openingBalance: Number(openingBalance),
          lowBalanceAlert: Number(lowBalanceAlert),
          isActive: true,
        },
        actor,
        accName
      );
      await refreshData();
      setShowAccModal(false);
      toast(editingAcc ? 'Account updated.' : 'Account created.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save account', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openTransfer = () => {
    setTrfVoucherNo(nextNumber('CNT/26-27/', transfers.map((t) => t.voucherNo)));
    setTrfDate(todayISO());
    setFromAccId(accounts[0]?.id || '');
    setToAccId(accounts[1]?.id || accounts[0]?.id || '');
    setTrfAmount(0);
    setTrfRef('');
    setTrfNarr('');
    setShowTransferModal(true);
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    if (!fromAccId || !toAccId || fromAccId === toAccId || trfAmount <= 0) {
      toast('Choose two different accounts and amount > 0.', 'error');
      return;
    }
    const fromAcc = accounts.find((a) => a.id === fromAccId);
    const toAcc = accounts.find((a) => a.id === toAccId);
    const resolvedFyId =
      financialYears.find((f) => trfDate >= f.startDate && trfDate <= f.endDate)?.id || defaultFyId;
    setSaving(true);
    try {
      await saveTransferWithLedger(
        {
          fyId: resolvedFyId,
          voucherNo: trfVoucherNo,
          date: trfDate,
          fromAccountId: fromAccId,
          fromAccountName: fromAcc?.name || '',
          toAccountId: toAccId,
          toAccountName: toAcc?.name || '',
          amount: Number(trfAmount),
          referenceNo: trfRef,
          narration: trfNarr,
        },
        actor
      );
      await refreshData();
      setShowTransferModal(false);
      toast('Inter-account transfer recorded.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Transfer failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReconcile = async (entry: LedgerEntry) => {
    if (!actor || !canWrite) return;
    try {
      await toggleLedgerReconciliation(entry, !entry.reconciled, actor);
      await refreshData();
      toast(entry.reconciled ? 'Marked as uncleared.' : 'Marked as cleared in bank reconciliation.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Reconciliation update failed', 'error');
    }
  };

  const handleDeleteAccount = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deleteMasterRecord('accounts', deleteTarget.id, deleteTarget.name, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Account deleted.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeAccount = accounts.find((a) => a.id === activeAccId) || null;

  const statement = useMemo(() => {
    if (!activeAccount) return { rows: [], bookBalance: 0, clearedBalance: 0 };
    let running = activeAccount.openingBalance || 0;
    let cleared = activeAccount.openingBalance || 0;

    const entries = ledgerEntries
      .filter((le) => le.ledgerCategory === 'BankCash' && le.ledgerAccountId === activeAccount.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo));

    const rows = entries.map((le) => {
      running = round2(running + (le.debit || 0) - (le.credit || 0));
      if (le.reconciled) {
        cleared = round2(cleared + (le.debit || 0) - (le.credit || 0));
      }
      return { ...le, running };
    });

    const filteredRows = rows.filter((r) => {
      if (reconcileFilter === 'cleared') return r.reconciled;
      if (reconcileFilter === 'pending') return !r.reconciled;
      return true;
    });

    return { rows: filteredRows, bookBalance: running, clearedBalance: cleared };
  }, [activeAccount, ledgerEntries, reconcileFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold">Bank, Cash &amp; UPI Accounts</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Account statements, inter-account contra transfers, low balance alerts &amp; bank reconciliation
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openTransfer}
              disabled={accounts.length < 2}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowLeftRight className="w-4 h-4" /> Contra Transfer
            </button>
            <button
              type="button"
              onClick={openAddAccount}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Add Account
            </button>
          </div>
        )}
      </div>

      {/* Account Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {accounts.map((acc) => {
          const bal = getAccountBalance(acc.id);
          const threshold = acc.lowBalanceAlert ?? company?.lowBalanceThreshold ?? 50000;
          const isLow = bal < threshold;
          const selected = acc.id === activeAccId;
          return (
            <div
              key={acc.id}
              onClick={() => setSelectedAccId(acc.id)}
              className={`bg-white dark:bg-slate-900 rounded-xl p-4 cursor-pointer transition-colors border ${
                selected
                  ? 'border-blue-600 ring-1 ring-blue-600'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{acc.accountType} · {acc.bankName || 'Counter'}</span>
                {canWrite && (
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => openEditAccount(acc)} className="p-1 hover:text-blue-600"><Edit2 className="w-3.5 h-3.5" /></button>
                    {isAdmin && (
                      <button type="button" onClick={() => setDeleteTarget(acc)} className="p-1 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                )}
              </div>
              <div className="text-sm font-semibold mt-1 truncate">{acc.name}</div>
              {acc.accountNumber && (
                <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                  A/c: {acc.accountNumber} {acc.ifsc ? `· ${acc.ifsc}` : ''}
                </div>
              )}
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-lg font-mono font-semibold">{formatINR(bal)}</span>
                {isLow && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3 h-3" /> Low Balance
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Statement & Reconciliation */}
      {activeAccount && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-sm font-display font-semibold">{activeAccount.name} — Account Statement</h3>
              <div className="text-xs text-slate-500 mt-0.5 space-x-3">
                <span>Opening: <strong className="font-mono">{formatINR(activeAccount.openingBalance)}</strong></span>
                <span>·</span>
                <span>Book Balance: <strong className="font-mono text-slate-900 dark:text-slate-100">{formatINR(statement.bookBalance)}</strong></span>
                <span>·</span>
                <span>Cleared Balance: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatINR(statement.clearedBalance)}</strong></span>
              </div>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 text-xs self-start">
              {(['all', 'pending', 'cleared'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setReconcileFilter(f)}
                  className={`px-3 py-1 rounded-md capitalize transition-colors ${
                    reconcileFilter === f ? 'bg-white dark:bg-slate-800 font-medium shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {f === 'all' ? 'All Entries' : f === 'pending' ? 'Uncleared' : 'Cleared'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Voucher</th>
                  <th className="py-2.5 px-3 text-left font-medium">Particulars</th>
                  <th className="py-2.5 px-3 text-right font-medium">Deposit (Dr)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Withdrawal (Cr)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Balance</th>
                  <th className="py-2.5 px-3 text-center font-medium">Bank Reconcile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {statement.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">No entries for this account.</td>
                  </tr>
                ) : (
                  statement.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(r.date)}</td>
                      <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">{r.voucherType} · {r.voucherNo}</td>
                      <td className="py-2.5 px-3">{r.particulars}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                        {r.debit > 0 ? formatINR(r.debit) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-700 dark:text-rose-400">
                        {r.credit > 0 ? formatINR(r.credit) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium">{formatINR(r.running)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => handleToggleReconcile(r)}
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            r.reconciled
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {r.reconciled ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                          <span>{r.reconciled ? 'Cleared' : 'Pending'}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Account Create/Edit Modal */}
      {showAccModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={handleSaveAccount} className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">{editingAcc ? 'Edit Account' : 'Create Bank / Cash / UPI Account'}</h3>
              <button type="button" onClick={() => setShowAccModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Account Display Name</label>
                <input required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="e.g. HDFC Current A/c" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Type</label>
                <select value={accType} onChange={(e) => setAccType(e.target.value as AccountType)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="Bank">Bank</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI Wallet</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Bank / Institution Name</label>
                <input value={bankName} onChange={(e) => setBankName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Account Number</label>
                <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">IFSC Code</label>
                <input value={ifsc} onChange={(e) => setIfsc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Opening Balance (₹)</label>
                <FormattedNumberInput step="0.01" value={openingBalance} onValueChange={setOpeningBalance} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Low Balance Alert (₹)</label>
                <FormattedNumberInput step="100" value={lowBalanceAlert} onValueChange={setLowBalanceAlert} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAccModal(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">{saving ? 'Saving...' : 'Save Account'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Contra Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={handleSaveTransfer} className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold">Inter-Account Contra Transfer</h3>
              <button type="button" onClick={() => setShowTransferModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Voucher No.</label>
                <input required value={trfVoucherNo} onChange={(e) => setTrfVoucherNo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Date</label>
                <input required type="date" value={trfDate} onChange={(e) => setTrfDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">From Account (Credit)</label>
                <select required value={fromAccId} onChange={(e) => setFromAccId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.accountType}) · {formatINR(getAccountBalance(a.id), false)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">To Account (Debit)</label>
                <select required value={toAccId} onChange={(e) => setToAccId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.accountType}) · {formatINR(getAccountBalance(a.id), false)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Amount (₹)</label>
                <FormattedNumberInput required step="0.01" min={0.01} placeholder="0.00" value={trfAmount === 0 ? '' : trfAmount} onValueChange={setTrfAmount} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Reference / Cheque No.</label>
                <input value={trfRef} onChange={(e) => setTrfRef(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Narration</label>
                <input value={trfNarr} onChange={(e) => setTrfNarr(e.target.value)} placeholder="Cash withdrawal / bank transfer notes" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTransferModal(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">{saving ? 'Saving...' : 'Post Transfer'}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Account"
        message={`Delete account ${deleteTarget?.name}?`}
        busy={saving}
        onConfirm={handleDeleteAccount}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
