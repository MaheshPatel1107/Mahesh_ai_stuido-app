import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Database,
  IndianRupee,
  Landmark,
  TrendingUp,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRCompact,
  getFinancialYearMonths,
  round2,
  todayISO,
} from '../utils/format';

type PeriodTab = 'Daily' | 'Monthly' | 'Yearly';

const PIE_COLORS = [
  '#1D4ED8',
  '#0F766E',
  '#D97706',
  '#DC2626',
  '#4F46E5',
  '#059669',
  '#64748B',
];

export const DashboardModule: React.FC = () => {
  const {
    activeFY,
    selectedFyId,
    accounts,
    customers,
    suppliers,
    sales,
    purchases,
    expenses,
    receipts,
    payments,
    getAccountBalance,
    getCustomerNetBalance,
    getSupplierNetBalance,
    setActiveNav,
    canWrite,
    runDemoSeed,
    loadingData,
    company,
  } = useERP();

  const [periodTab, setPeriodTab] = useState<PeriodTab>('Yearly');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredLineIdx, setHoveredLineIdx] = useState<number | null>(null);

  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  // Scope records by selected Financial Year + optional custom date range
  const filterByScope = useMemo(() => {
    return (dateStr: string, fyId: string) => {
      if (selectedFyId !== 'ALL' && fyId !== selectedFyId) return false;
      if (fromDate && dateStr < fromDate) return false;
      if (toDate && dateStr > toDate) return false;
      return true;
    };
  }, [selectedFyId, fromDate, toDate]);

  const scopedSales = useMemo(
    () => sales.filter((s) => filterByScope(s.date, s.fyId)),
    [sales, filterByScope]
  );
  const scopedPurchases = useMemo(
    () => purchases.filter((p) => filterByScope(p.date, p.fyId)),
    [purchases, filterByScope]
  );
  const scopedExpenses = useMemo(
    () => expenses.filter((e) => filterByScope(e.date, e.fyId)),
    [expenses, filterByScope]
  );

  // Summary metrics for Daily / Monthly / Yearly tabs
  const summaryStats = useMemo(() => {
    const matchTab = (dateStr: string) => {
      if (periodTab === 'Daily') return dateStr === today;
      if (periodTab === 'Monthly') return dateStr.slice(0, 7) === currentMonth;
      return true;
    };
    const totalSale = scopedSales
      .filter((s) => matchTab(s.date))
      .reduce((acc, s) => acc + (s.netAmount || 0), 0);
    const totalPurchase = scopedPurchases
      .filter((p) => matchTab(p.date))
      .reduce((acc, p) => acc + (p.totalAmount || 0), 0);
    const totalExpense = scopedExpenses
      .filter((e) => matchTab(e.date))
      .reduce((acc, e) => acc + (e.amount || 0), 0);
    const netProfit = round2(totalSale - totalPurchase - totalExpense);
    return {
      totalSale: round2(totalSale),
      totalPurchase: round2(totalPurchase),
      totalExpense: round2(totalExpense),
      netProfit,
    };
  }, [periodTab, scopedSales, scopedPurchases, scopedExpenses, today, currentMonth]);

  // Monthly Chart Series (April to March)
  const monthlySeries = useMemo(() => {
    const start = activeFY?.startDate || '2026-04-01';
    const months = getFinancialYearMonths(start);
    return months.map((m) => {
      const sSum = scopedSales
        .filter((s) => s.date.slice(0, 7) === m.key)
        .reduce((a, b) => a + b.netAmount, 0);
      const pSum = scopedPurchases
        .filter((p) => p.date.slice(0, 7) === m.key)
        .reduce((a, b) => a + b.totalAmount, 0);
      const eSum = scopedExpenses
        .filter((e) => e.date.slice(0, 7) === m.key)
        .reduce((a, b) => a + b.amount, 0);
      return {
        ...m,
        sale: round2(sSum),
        purchase: round2(pSum),
        expense: round2(eSum),
        profit: round2(sSum - pSum - eSum),
      };
    });
  }, [activeFY, scopedSales, scopedPurchases, scopedExpenses]);

  const maxBarVal = useMemo(() => {
    let max = 100000;
    for (const row of monthlySeries) {
      max = Math.max(max, row.sale, row.purchase, row.expense);
    }
    return max;
  }, [monthlySeries]);

  // Expense Breakdown by Head (Pie)
  const expensePie = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of scopedExpenses) {
      const key = e.expenseHeadName || 'Other';
      map.set(key, round2((map.get(key) || 0) + e.amount));
    }
    const entries = Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
    const total = entries.reduce((a, b) => a + b.amount, 0);
    return { entries, total };
  }, [scopedExpenses]);

  // Cash & Bank Balances
  const accountBalances = useMemo(() => {
    return accounts.map((acc) => {
      const balance = getAccountBalance(acc.id);
      const threshold = acc.lowBalanceAlert ?? company?.lowBalanceThreshold ?? 50000;
      return {
        ...acc,
        balance,
        isLow: balance < threshold,
      };
    });
  }, [accounts, getAccountBalance, company?.lowBalanceThreshold]);

  const totalCashAndBank = useMemo(
    () => round2(accountBalances.reduce((a, b) => a + b.balance, 0)),
    [accountBalances]
  );

  // Total Receivable & Top 5 Customers
  const customerBalances = useMemo(() => {
    return customers.map((c) => {
      const net = getCustomerNetBalance(c.id);
      const receivable = net.type === 'Dr' ? net.amount : 0;
      return { ...c, receivable, net };
    });
  }, [customers, getCustomerNetBalance]);

  const totalReceivable = useMemo(
    () => round2(customerBalances.reduce((a, b) => a + b.receivable, 0)),
    [customerBalances]
  );

  const top5Customers = useMemo(
    () =>
      [...customerBalances]
        .filter((c) => c.receivable > 0)
        .sort((a, b) => b.receivable - a.receivable)
        .slice(0, 5),
    [customerBalances]
  );

  // Total Payable & Top 5 Suppliers
  const supplierBalances = useMemo(() => {
    return suppliers.map((s) => {
      const net = getSupplierNetBalance(s.id);
      const payable = net.type === 'Cr' ? net.amount : 0;
      return { ...s, payable, net };
    });
  }, [suppliers, getSupplierNetBalance]);

  const totalPayable = useMemo(
    () => round2(supplierBalances.reduce((a, b) => a + b.payable, 0)),
    [supplierBalances]
  );

  const top5Suppliers = useMemo(
    () =>
      [...supplierBalances]
        .filter((s) => s.payable > 0)
        .sort((a, b) => b.payable - a.payable)
        .slice(0, 5),
    [supplierBalances]
  );

  // Recent Transactions across Sales, Purchases, Receipts, Payments, Expenses
  const recentTransactions = useMemo(() => {
    const rows: Array<{
      id: string;
      date: string;
      type: string;
      voucherNo: string;
      party: string;
      amount: number;
      nav: 'sales' | 'purchases' | 'receipts' | 'payments' | 'expenses';
    }> = [
      ...sales.map((s) => ({
        id: s.id,
        date: s.date,
        type: 'Sale',
        voucherNo: s.invoiceNo,
        party: s.customerName || 'Customer',
        amount: s.netAmount,
        nav: 'sales' as const,
      })),
      ...purchases.map((p) => ({
        id: p.id,
        date: p.date,
        type: 'Purchase',
        voucherNo: p.billNo,
        party: p.supplierName || 'Supplier',
        amount: p.totalAmount,
        nav: 'purchases' as const,
      })),
      ...receipts.map((r) => ({
        id: r.id,
        date: r.date,
        type: 'Receipt',
        voucherNo: r.receiptNo,
        party: r.customerName || 'Customer',
        amount: r.amount,
        nav: 'receipts' as const,
      })),
      ...payments.map((p) => ({
        id: p.id,
        date: p.date,
        type: 'Payment',
        voucherNo: p.voucherNo,
        party: p.supplierName || 'Supplier',
        amount: p.amount,
        nav: 'payments' as const,
      })),
      ...expenses.map((e) => ({
        id: e.id,
        date: e.date,
        type: 'Expense',
        voucherNo: e.voucherNo,
        party: e.expenseHeadName || 'Expense',
        amount: e.amount,
        nav: 'expenses' as const,
      })),
    ];
    return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  }, [sales, purchases, receipts, payments, expenses]);

  const isEmptyWorkspace =
    accounts.length === 0 && customers.length === 0 && sales.length === 0;

  // Profit line chart geometry
  const profitValues = monthlySeries.map((m) => m.profit);
  const minProfit = Math.min(0, ...profitValues);
  const maxProfit = Math.max(100000, ...profitValues);
  const profitSpan = Math.max(1, maxProfit - minProfit);

  return (
    <div className="space-y-6">
      {/* Empty Workspace Demo Seed Banner */}
      {isEmptyWorkspace && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Initialize MP RCC ERP Workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Load realistic RCC contractor masters, active construction sites, RA sales bills, material purchases, expenses, and balanced double-entry ledgers, or add your own masters manually.
            </p>
          </div>
          {canWrite && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={loadingData}
                onClick={runDemoSeed}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors whitespace-nowrap flex items-center gap-2"
              >
                <Database className="w-4 h-4" />
                <span>{loadingData ? 'Loading...' : 'Load Sample RCC Data'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('masters')}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Open Masters
              </button>
            </div>
          )}
        </div>
      )}

      {/* Toolbar: Period Segmented Switch + Date Range Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
          {(['Daily', 'Monthly', 'Yearly'] as PeriodTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setPeriodTab(tab)}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                periodTab === tab
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <Calendar className="w-3.5 h-3.5" />
            <span>Range:</span>
          </div>
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono"
          />
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Sale ({periodTab})
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-900 dark:text-slate-50">
            {formatINR(summaryStats.totalSale)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {activeFY ? activeFY.label : 'All Financial Years'} · Net of retention
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Purchase ({periodTab})
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-900 dark:text-slate-50">
            {formatINR(summaryStats.totalPurchase)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Cement, TMT steel, RMC &amp; hire
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Expenses ({periodTab})
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-900 dark:text-slate-50">
            {formatINR(summaryStats.totalExpense)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Site wages, fuel &amp; office overheads
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Net Profit / Loss ({periodTab})
          </div>
          <div
            className={`text-2xl font-mono font-semibold ${
              summaryStats.netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatINR(summaryStats.netProfit)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {summaryStats.netProfit >= 0 ? 'Operating Surplus' : 'Operating Deficit'}
          </div>
        </div>
      </div>

      {/* Receivable, Payable, Total Cash & Bank Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Receivable (Customers)</div>
            <div className="text-xl font-mono font-semibold text-emerald-700 dark:text-emerald-400">
              {formatINR(totalReceivable)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('customer-ledger')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap"
          >
            <span>Ledger</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Payable (Suppliers)</div>
            <div className="text-xl font-mono font-semibold text-red-600 dark:text-red-400">
              {formatINR(totalPayable)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('supplier-ledger')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap"
          >
            <span>Ledger</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Cash &amp; Bank Balance</div>
            <div className="text-xl font-mono font-semibold text-slate-900 dark:text-slate-50">
              {formatINR(totalCashAndBank)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('accounts')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap"
          >
            <span>Accounts</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Individual Cash & Bank Account Cards */}
      {accountBalances.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {accountBalances.map((acc) => (
            <div
              key={acc.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  {acc.accountType} · {acc.bankName || acc.name}
                </span>
                <Landmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {acc.name}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-mono font-semibold text-slate-900 dark:text-slate-50">
                  {formatINR(acc.balance)}
                </span>
                {acc.isLow && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3 h-3" />
                    Low
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Charts Section: Bar + Line + Pie */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Monthly Sale vs Purchase vs Expense Bar Chart */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Monthly Sale vs Purchase vs Expenses
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                April to March financial cycle
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> Sale
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> Purchase
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> Expense
              </span>
            </div>
          </div>

          <div className="relative overflow-x-auto">
            <svg viewBox="0 0 720 240" className="w-full min-w-[560px] h-56">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = 20 + (1 - t) * 180;
                const val = maxBarVal * t;
                return (
                  <g key={t}>
                    <line
                      x1={56}
                      x2={705}
                      y1={y}
                      y2={y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray={t === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={50}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {formatINRCompact(val)}
                    </text>
                  </g>
                );
              })}

              {monthlySeries.map((m, idx) => {
                const groupX = 66 + idx * 53;
                const hSale = (m.sale / maxBarVal) * 180;
                const hPur = (m.purchase / maxBarVal) * 180;
                const hExp = (m.expense / maxBarVal) * 180;
                return (
                  <g
                    key={m.key}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onMouseLeave={() => setHoveredBarIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect x={groupX} y={200 - hSale} width={11} height={Math.max(1, hSale)} rx={2} fill="#2563EB" />
                    <rect x={groupX + 13} y={200 - hPur} width={11} height={Math.max(1, hPur)} rx={2} fill="#F59E0B" />
                    <rect x={groupX + 26} y={200 - hExp} width={11} height={Math.max(1, hExp)} rx={2} fill="#E11D48" />
                    <text
                      x={groupX + 18}
                      y={218}
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                    >
                      {m.label.split(' ')[0]}
                    </text>
                  </g>
                );
              })}
            </svg>

            {hoveredBarIdx !== null && monthlySeries[hoveredBarIdx] && (
              <div className="mt-1 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs flex flex-wrap items-center justify-between gap-3">
                <span className="font-semibold">{monthlySeries[hoveredBarIdx].label}</span>
                <span className="font-mono text-blue-700 dark:text-blue-400">
                  Sale: {formatINR(monthlySeries[hoveredBarIdx].sale)}
                </span>
                <span className="font-mono text-amber-700 dark:text-amber-400">
                  Purchase: {formatINR(monthlySeries[hoveredBarIdx].purchase)}
                </span>
                <span className="font-mono text-rose-700 dark:text-rose-400">
                  Expense: {formatINR(monthlySeries[hoveredBarIdx].expense)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Expense Breakdown Pie + Profit Trend */}
        <div className="xl:col-span-5 space-y-6">
          {/* Expense Breakdown Pie */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  Expense Breakdown by Head
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Direct site &amp; indirect office costs
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-200">
                {formatINR(expensePie.total)}
              </span>
            </div>

            {expensePie.total === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No expenses recorded for the selected period.
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-5">
                <svg viewBox="0 0 120 120" className="w-32 h-32 shrink-0">
                  {(() => {
                    let cumulative = 0;
                    const r = 42;
                    const c = 2 * Math.PI * r;
                    return expensePie.entries.slice(0, 7).map((entry, idx) => {
                      const pct = entry.amount / expensePie.total;
                      const dash = pct * c;
                      const offset = -cumulative * c;
                      cumulative += pct;
                      return (
                        <circle
                          key={entry.name}
                          cx={60}
                          cy={60}
                          r={r}
                          fill="transparent"
                          stroke={PIE_COLORS[idx % PIE_COLORS.length]}
                          strokeWidth={18}
                          strokeDasharray={`${dash} ${c}`}
                          strokeDashoffset={offset}
                          transform="rotate(-90 60 60)"
                        />
                      );
                    });
                  })()}
                </svg>

                <div className="flex-1 w-full space-y-2 text-xs">
                  {expensePie.entries.slice(0, 6).map((entry, idx) => (
                    <div key={entry.name} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="truncate text-slate-700 dark:text-slate-300">{entry.name}</span>
                      </div>
                      <span className="font-mono text-slate-900 dark:text-slate-100 shrink-0">
                        {formatINRCompact(entry.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Profit Trend Line Chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  Monthly Profit Trend
                </h2>
              </div>
              {hoveredLineIdx !== null && monthlySeries[hoveredLineIdx] && (
                <span className="text-xs font-mono text-slate-700 dark:text-slate-300">
                  {monthlySeries[hoveredLineIdx].label}: {formatINR(monthlySeries[hoveredLineIdx].profit)}
                </span>
              )}
            </div>

            <svg viewBox="0 0 460 120" className="w-full h-28">
              {(() => {
                const zeroY = 16 + ((maxProfit - 0) / profitSpan) * 84;
                const pts = monthlySeries.map((m, i) => {
                  const x = 18 + i * 38;
                  const y = 16 + ((maxProfit - m.profit) / profitSpan) * 84;
                  return { x, y, m };
                });
                const polyline = pts.map((p) => `${p.x},${p.y}`).join(' ');
                return (
                  <>
                    <line
                      x1={10}
                      x2={450}
                      y1={zeroY}
                      y2={zeroY}
                      className="stroke-slate-300 dark:stroke-slate-700"
                      strokeDasharray="3 3"
                    />
                    <polyline
                      fill="none"
                      stroke="#059669"
                      strokeWidth={2}
                      points={polyline}
                    />
                    {pts.map((p, idx) => (
                      <g
                        key={p.m.key}
                        onMouseEnter={() => setHoveredLineIdx(idx)}
                        onMouseLeave={() => setHoveredLineIdx(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={hoveredLineIdx === idx ? 5 : 3.2}
                          fill={p.m.profit >= 0 ? '#059669' : '#DC2626'}
                        />
                        <text
                          x={p.x}
                          y={114}
                          textAnchor="middle"
                          className="fill-slate-400 text-[9px] font-mono"
                        >
                          {p.m.label.split(' ')[0]}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent Transactions, Top 5 Customers, Top 5 Suppliers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Transactions */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Recent Transactions
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Latest 8 vouchers</span>
          </div>
          {recentTransactions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No transactions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 text-left font-medium">Date</th>
                    <th className="py-2 text-left font-medium">Voucher</th>
                    <th className="py-2 text-left font-medium">Party / Head</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {recentTransactions.map((tx) => (
                    <tr
                      key={`${tx.type}-${tx.id}`}
                      onClick={() => setActiveNav(tx.nav)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-2.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatDateDDMMYYYY(tx.date)}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        <span className="text-slate-500 dark:text-slate-400">{tx.type}</span>
                        <span className="mx-1 text-slate-300 dark:text-slate-700">/</span>
                        <span className="font-mono text-slate-800 dark:text-slate-200">{tx.voucherNo}</span>
                      </td>
                      <td className="py-2.5 text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                        {tx.party}
                      </td>
                      <td className="py-2.5 text-right font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatINR(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top 5 Customers by Outstanding */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Top 5 Receivables
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav('customer-ledger')}
              className="text-xs text-blue-700 dark:text-blue-400 hover:underline"
            >
              View All
            </button>
          </div>
          {top5Customers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No customer receivables pending.</p>
          ) : (
            <div className="space-y-3">
              {top5Customers.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{c.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {c.phone || 'Customer'}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                    {formatINR(c.receivable, false)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top 5 Suppliers by Payable */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Top 5 Payables
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav('supplier-ledger')}
              className="text-xs text-blue-700 dark:text-blue-400 hover:underline"
            >
              View All
            </button>
          </div>
          {top5Suppliers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No supplier payables pending.</p>
          ) : (
            <div className="space-y-3">
              {top5Suppliers.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{s.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {s.category || 'Supplier'}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-red-600 dark:text-red-400 shrink-0">
                    {formatINR(s.payable, false)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export { IndianRupee };
