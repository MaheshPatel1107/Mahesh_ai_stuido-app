import React, { useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { daysBetween, formatDateDDMMYYYY, formatINR, round2 } from '../utils/format';
import { exportProfitLossExcel, exportProfitLossPDF, PLSectionExport } from '../utils/exportUtils';

export const ProfitLossModule: React.FC = () => {
  const { sales, purchases, expenses, projects, selectedFyId, financialYears, activeFY, company } = useERP();

  const [fromDate, setFromDate] = useState(activeFY?.startDate || '2026-04-01');
  const [toDate, setToDate] = useState(activeFY?.endDate || '2027-03-31');
  const [projectId, setProjectId] = useState('');

  useEffect(() => {
    if (selectedFyId !== 'ALL' && activeFY) {
      setFromDate(activeFY.startDate);
      setToDate(activeFY.endDate);
      return;
    }
    if (selectedFyId === 'ALL' && financialYears.length > 0) {
      const starts = financialYears.map((f) => f.startDate).sort();
      const ends = financialYears.map((f) => f.endDate).sort();
      setFromDate(starts[0] || '2026-04-01');
      setToDate(ends[ends.length - 1] || '2027-03-31');
      return;
    }
    setFromDate(activeFY?.startDate || '2026-04-01');
    setToDate(activeFY?.endDate || '2027-03-31');
  }, [selectedFyId, activeFY, financialYears, company?.id]);

  // Previous equal-length comparison period
  const prevRange = useMemo(() => {
    const spanDays = Math.max(1, daysBetween(fromDate, toDate) + 1);
    const prevEnd = new Date(fromDate + 'T00:00:00');
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - spanDays + 1);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    return { from: fmt(prevStart), to: fmt(prevEnd) };
  }, [fromDate, toDate]);

  const computePeriod = useMemo(() => {
    return (start: string, end: string) => {
      const match = (d: string, pId?: string) => {
        if (d < start || d > end) return false;
        if (projectId && pId !== projectId) return false;
        return true;
      };

      const totalSales = round2(
        sales
          .filter((s) => match(s.date, s.projectId))
          .reduce((a, s) => a + Math.max(0, s.netAmount - (s.gstTotal || 0)), 0)
      );
      const totalPurchases = round2(
        purchases
          .filter((p) => match(p.date, p.projectId))
          .reduce((a, p) => a + p.subtotal, 0)
      );
      const directExpenses = round2(
        expenses
          .filter((e) => e.classification === 'Direct' && match(e.date, e.projectId))
          .reduce((a, e) => a + e.amount, 0)
      );
      const grossProfit = round2(totalSales - totalPurchases - directExpenses);

      const indirectExpenses = round2(
        expenses
          .filter((e) => e.classification === 'Indirect' && match(e.date, e.projectId))
          .reduce((a, e) => a + e.amount, 0)
      );
      const netProfit = round2(grossProfit - indirectExpenses);

      // Head-wise breakdown
      const directByHead = new Map<string, number>();
      const indirectByHead = new Map<string, number>();
      for (const e of expenses) {
        if (!match(e.date, e.projectId)) continue;
        const head = e.expenseHeadName || 'Other';
        if (e.classification === 'Direct') {
          directByHead.set(head, round2((directByHead.get(head) || 0) + e.amount));
        } else {
          indirectByHead.set(head, round2((indirectByHead.get(head) || 0) + e.amount));
        }
      }

      return {
        totalSales,
        totalPurchases,
        directExpenses,
        grossProfit,
        indirectExpenses,
        netProfit,
        directByHead,
        indirectByHead,
      };
    };
  }, [sales, purchases, expenses, projectId]);

  const current = useMemo(() => computePeriod(fromDate, toDate), [computePeriod, fromDate, toDate]);
  const previous = useMemo(() => computePeriod(prevRange.from, prevRange.to), [computePeriod, prevRange]);

  const projectLabel = projectId
    ? projects.find((p) => p.id === projectId)?.name || 'Selected Project'
    : 'All Projects (Consolidated)';

  const exportRows: PLSectionExport[] = useMemo(() => {
    const rows: PLSectionExport[] = [
      { label: 'INCOME: RCC Contract Sales (Excl. GST)', current: current.totalSales, previous: previous.totalSales },
      { label: 'DIRECT COST: Material & Subcontract Purchases', current: current.totalPurchases, previous: previous.totalPurchases },
      { label: 'DIRECT COST: Direct Site Expenses', current: current.directExpenses, previous: previous.directExpenses },
      { label: 'GROSS PROFIT', current: current.grossProfit, previous: previous.grossProfit },
      { label: 'INDIRECT EXPENSES: Office & Admin Overheads', current: current.indirectExpenses, previous: previous.indirectExpenses },
      { label: 'NET PROFIT / (LOSS)', current: current.netProfit, previous: previous.netProfit },
    ];
    return rows;
  }, [current, previous]);

  const allDirectHeads = Array.from(new Set([...current.directByHead.keys(), ...previous.directByHead.keys()]));
  const allIndirectHeads = Array.from(new Set([...current.indirectByHead.keys(), ...previous.indirectByHead.keys()]));

  const periodStr = `${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)}`;
  const prevStr = `${formatDateDDMMYYYY(prevRange.from)} to ${formatDateDDMMYYYY(prevRange.to)}`;

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold">Profit &amp; Loss Statement</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Trading &amp; P&amp;L with project-wise filtering and previous-period comparison
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportProfitLossPDF(company?.name || 'MP RCC ERP', periodStr, prevStr, projectLabel, exportRows)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => exportProfitLossExcel(company?.name || 'MP RCC ERP', periodStr, prevStr, projectLabel, exportRows)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Project / Site Filter</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
            <option value="">All Projects (Consolidated)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
        </div>
      </div>

      {/* Statement Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 print-surface space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 gap-2">
          <div>
            <h3 className="text-base font-display font-semibold">{company?.name || 'MP RCC ERP'}</h3>
            <div className="text-xs text-slate-500">{projectLabel} · Current: {periodStr}</div>
          </div>
          <div className="text-xs text-slate-500 font-mono">Prev Period: {prevStr}</div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 text-left font-medium">Particulars</th>
                <th className="py-2.5 text-right font-medium">Current Period</th>
                <th className="py-2.5 text-right font-medium">Previous Period</th>
                <th className="py-2.5 text-right font-medium">Variance (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr className="font-semibold bg-slate-50/70 dark:bg-slate-950/40">
                <td className="py-2.5 px-2">Operating Income (RCC Sales Net of Retention &amp; GST)</td>
                <td className="py-2.5 px-2 text-right font-mono">{formatINR(current.totalSales)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-slate-500">{formatINR(previous.totalSales)}</td>
                <td className="py-2.5 px-2 text-right font-mono">{formatINR(current.totalSales - previous.totalSales)}</td>
              </tr>

              <tr>
                <td className="py-2.5 px-2 pl-5">Material &amp; Subcontract Purchases</td>
                <td className="py-2.5 px-2 text-right font-mono">{formatINR(current.totalPurchases)}</td>
                <td className="py-2.5 px-2 text-right font-mono text-slate-500">{formatINR(previous.totalPurchases)}</td>
                <td className="py-2.5 px-2 text-right font-mono">{formatINR(current.totalPurchases - previous.totalPurchases)}</td>
              </tr>

              {allDirectHeads.map((h) => {
                const cur = current.directByHead.get(h) || 0;
                const prv = previous.directByHead.get(h) || 0;
                return (
                  <tr key={h}>
                    <td className="py-2 px-2 pl-5 text-slate-600 dark:text-slate-300">Direct Expense · {h}</td>
                    <td className="py-2 px-2 text-right font-mono">{formatINR(cur)}</td>
                    <td className="py-2 px-2 text-right font-mono text-slate-500">{formatINR(prv)}</td>
                    <td className="py-2 px-2 text-right font-mono">{formatINR(cur - prv)}</td>
                  </tr>
                );
              })}

              <tr className="font-semibold bg-blue-50/50 dark:bg-blue-950/20 border-t border-b border-slate-200 dark:border-slate-800">
                <td className="py-3 px-2">
                  Gross Profit {current.totalSales > 0 ? `(${((current.grossProfit / current.totalSales) * 100).toFixed(1)}%)` : ''}
                </td>
                <td className={`py-3 px-2 text-right font-mono ${current.grossProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}>
                  {formatINR(current.grossProfit)}
                </td>
                <td className="py-3 px-2 text-right font-mono text-slate-500">{formatINR(previous.grossProfit)}</td>
                <td className="py-3 px-2 text-right font-mono">{formatINR(current.grossProfit - previous.grossProfit)}</td>
              </tr>

              {allIndirectHeads.map((h) => {
                const cur = current.indirectByHead.get(h) || 0;
                const prv = previous.indirectByHead.get(h) || 0;
                return (
                  <tr key={h}>
                    <td className="py-2 px-2 pl-5 text-slate-600 dark:text-slate-300">Indirect Expense · {h}</td>
                    <td className="py-2 px-2 text-right font-mono">{formatINR(cur)}</td>
                    <td className="py-2 px-2 text-right font-mono text-slate-500">{formatINR(prv)}</td>
                    <td className="py-2 px-2 text-right font-mono">{formatINR(cur - prv)}</td>
                  </tr>
                );
              })}

              <tr className="font-bold text-sm bg-slate-100 dark:bg-slate-800/60 border-t-2 border-slate-300 dark:border-slate-700">
                <td className="py-3.5 px-2">
                  Net Profit / (Loss) {current.totalSales > 0 ? `(${((current.netProfit / current.totalSales) * 100).toFixed(1)}%)` : ''}
                </td>
                <td className={`py-3.5 px-2 text-right font-mono ${current.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {formatINR(current.netProfit)}
                </td>
                <td className="py-3.5 px-2 text-right font-mono text-slate-500">{formatINR(previous.netProfit)}</td>
                <td className="py-3.5 px-2 text-right font-mono">{formatINR(current.netProfit - previous.netProfit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
