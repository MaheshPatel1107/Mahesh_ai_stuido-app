import React, { useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, MessageCircle, Printer } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { daysBetween, formatDateDDMMYYYY, formatINR, round2, todayISO } from '../utils/format';
import {
  exportPartyLedgerExcel,
  exportPartyLedgerPDF,
  LedgerRowExport,
  shareLedgerWhatsApp,
} from '../utils/exportUtils';

interface PartyLedgerProps {
  partyType: 'Customer' | 'Supplier';
}

export const PartyLedgerModule: React.FC<PartyLedgerProps> = ({ partyType }) => {
  const {
    customers,
    suppliers,
    sales,
    purchases,
    ledgerEntries,
    selectedFyId,
    financialYears,
    activeFY,
    company,
    toast,
  } = useERP();

  const parties = partyType === 'Customer' ? customers : suppliers;
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const activePartyId = selectedPartyId && parties.some((p) => p.id === selectedPartyId)
    ? selectedPartyId
    : parties[0]?.id || '';

  const [fromDate, setFromDate] = useState<string>(activeFY?.startDate || '2026-04-01');
  const [toDate, setToDate] = useState<string>(activeFY?.endDate || '2027-03-31');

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

  const party = useMemo(
    () => parties.find((p) => p.id === activePartyId) || null,
    [parties, activePartyId]
  );

  // Compute opening balance + chronological ledger rows + running balance
  const ledgerData = useMemo(() => {
    if (!party) {
      return {
        openingSigned: 0,
        openingText: '₹0.00',
        rows: [] as (LedgerRowExport & { id: string })[],
        closingSigned: 0,
        closingText: '₹0.00',
        totalDebit: 0,
        totalCredit: 0,
      };
    }

    // Signed convention: +ve = Dr (Customer receivable), -ve = Cr (Supplier payable)
    let running =
      party.openingBalanceType === 'Dr'
        ? Number(party.openingBalance || 0)
        : -Number(party.openingBalance || 0);

    const partyEntries = ledgerEntries
      .filter(
        (le) =>
          le.ledgerCategory === partyType &&
          le.ledgerAccountId === party.id
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo));

    // Add pre-fromDate transactions into Opening Balance
    for (const le of partyEntries) {
      if (fromDate && le.date < fromDate) {
        running = round2(running + (le.debit || 0) - (le.credit || 0));
      }
    }

    const openingSigned = running;
    const formatSigned = (val: number) =>
      val >= 0 ? `${formatINR(val)} Dr` : `${formatINR(Math.abs(val))} Cr`;

    const rows: (LedgerRowExport & { id: string })[] = [];
    let totalDebit = 0;
    let totalCredit = 0;

    for (const le of partyEntries) {
      if (fromDate && le.date < fromDate) continue;
      if (toDate && le.date > toDate) continue;
      const dr = round2(le.debit || 0);
      const cr = round2(le.credit || 0);
      running = round2(running + dr - cr);
      totalDebit = round2(totalDebit + dr);
      totalCredit = round2(totalCredit + cr);
      rows.push({
        id: le.id,
        date: le.date,
        particulars: le.particulars,
        voucherType: le.voucherType,
        voucherNo: le.voucherNo,
        debit: dr,
        credit: cr,
        balanceText: formatSigned(running),
      });
    }

    return {
      openingSigned,
      openingText: formatSigned(openingSigned),
      rows,
      closingSigned: running,
      closingText: formatSigned(running),
      totalDebit,
      totalCredit,
    };
  }, [party, partyType, ledgerEntries, fromDate, toDate]);

  // Outstanding invoices / bills + Ageing buckets (0-30, 31-60, 61-90, 90+)
  const ageingData = useMemo(() => {
    const asOf = todayISO();
    const buckets = { b0_30: 0, b31_60: 0, b61_90: 0, b90plus: 0 };

    if (!party) return { items: [], buckets };

    if (partyType === 'Customer') {
      const openInvoices = sales
        .filter((s) => s.customerId === party.id)
        .map((s) => {
          const due = round2(Math.max(0, s.netAmount - (s.paidAmount || 0)));
          const ageDays = daysBetween(s.date, asOf);
          return {
            id: s.id,
            no: s.invoiceNo,
            date: s.date,
            project: s.projectName || '',
            total: s.netAmount,
            paid: s.paidAmount || 0,
            due,
            ageDays,
          };
        })
        .filter((x) => x.due > 0);

      for (const inv of openInvoices) {
        if (inv.ageDays <= 30) buckets.b0_30 = round2(buckets.b0_30 + inv.due);
        else if (inv.ageDays <= 60) buckets.b31_60 = round2(buckets.b31_60 + inv.due);
        else if (inv.ageDays <= 90) buckets.b61_90 = round2(buckets.b61_90 + inv.due);
        else buckets.b90plus = round2(buckets.b90plus + inv.due);
      }
      return { items: openInvoices, buckets };
    } else {
      const openBills = purchases
        .filter((p) => p.supplierId === party.id)
        .map((p) => {
          const due = round2(Math.max(0, p.totalAmount - (p.paidAmount || 0)));
          const ageDays = daysBetween(p.date, asOf);
          return {
            id: p.id,
            no: p.billNo,
            date: p.date,
            project: p.projectName || '',
            total: p.totalAmount,
            paid: p.paidAmount || 0,
            due,
            ageDays,
          };
        })
        .filter((x) => x.due > 0);

      for (const bill of openBills) {
        if (bill.ageDays <= 30) buckets.b0_30 = round2(buckets.b0_30 + bill.due);
        else if (bill.ageDays <= 60) buckets.b31_60 = round2(buckets.b31_60 + bill.due);
        else if (bill.ageDays <= 90) buckets.b61_90 = round2(buckets.b61_90 + bill.due);
        else buckets.b90plus = round2(buckets.b90plus + bill.due);
      }
      return { items: openBills, buckets };
    }
  }, [party, partyType, sales, purchases]);

  const handleWhatsAppShare = () => {
    if (!party) return;
    const { url, message } = shareLedgerWhatsApp(
      company?.name || 'MP RCC ERP',
      partyType,
      party.name,
      ledgerData.closingText,
      ageingData.items.length,
      party.phone
    );
    if (navigator.clipboard) {
      navigator.clipboard.writeText(message).catch(() => {});
    }
    toast('Summary copied & opening WhatsApp share link.', 'info');
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-5">
      {/* Header & Exports */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-semibold">
            {partyType} Party Ledger &amp; Ageing
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Running balance statement, open {partyType === 'Customer' ? 'invoices' : 'bills'}, and 0–90+ day ageing
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!party}
            onClick={() =>
              party &&
              exportPartyLedgerPDF(
                company?.name || 'MP RCC ERP',
                partyType,
                party.name,
                fromDate,
                toDate,
                ledgerData.openingText,
                ledgerData.rows,
                ledgerData.closingText
              )
            }
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-40"
          >
            <FileDown className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            disabled={!party}
            onClick={() =>
              party &&
              exportPartyLedgerExcel(
                partyType,
                party.name,
                fromDate,
                toDate,
                ledgerData.openingText,
                ledgerData.rows,
                ledgerData.closingText
              )
            }
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-40"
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
          <button
            type="button"
            disabled={!party}
            onClick={handleWhatsAppShare}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 disabled:opacity-40"
          >
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
          </button>
        </div>
      </div>

      {/* Party & Date Filters */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">
            Select {partyType}
          </label>
          <select
            value={activePartyId}
            onChange={(e) => setSelectedPartyId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {parties.length === 0 && <option value="">No {partyType.toLowerCase()}s added</option>}
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          />
        </div>
      </div>

      {/* Print Header */}
      {party && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 print-surface space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <div className="text-xs text-slate-500">{partyType} Statement</div>
              <h3 className="text-lg font-display font-semibold">{party.name}</h3>
              <div className="text-xs text-slate-500 font-mono">
                {party.gstin ? `GSTIN: ${party.gstin} · ` : ''}
                {party.phone || ''}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-6 text-right">
              <div>
                <div className="text-xs text-slate-500">Opening Balance</div>
                <div className="text-sm font-mono font-semibold">{ledgerData.openingText}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Closing Balance</div>
                <div className="text-base font-mono font-bold text-blue-700 dark:text-blue-400">
                  {ledgerData.closingText}
                </div>
              </div>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400">
                  <th className="px-3 py-2.5 text-left font-medium">Date</th>
                  <th className="px-3 py-2.5 text-left font-medium">Particulars</th>
                  <th className="px-3 py-2.5 text-left font-medium">Voucher Type / No.</th>
                  <th className="px-3 py-2.5 text-right font-medium">Debit (₹)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Credit (₹)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr className="bg-slate-50/50 dark:bg-slate-950/30 font-medium">
                  <td className="px-3 py-2 font-mono">{formatDateDDMMYYYY(fromDate)}</td>
                  <td className="px-3 py-2" colSpan={4}>
                    Opening Balance b/f
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{ledgerData.openingText}</td>
                </tr>
                {ledgerData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                      No transactions in this date range.
                    </td>
                  </tr>
                ) : (
                  ledgerData.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2.5 font-mono whitespace-nowrap">{formatDateDDMMYYYY(r.date)}</td>
                      <td className="px-3 py-2.5">{r.particulars}</td>
                      <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap">
                        {r.voucherType} / {r.voucherNo}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                        {r.debit > 0 ? formatINR(r.debit) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                        {r.credit > 0 ? formatINR(r.credit) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium whitespace-nowrap">
                        {r.balanceText}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-semibold bg-slate-50 dark:bg-slate-950/60">
                  <td colSpan={3} className="px-3 py-2.5 text-right">
                    Period Totals &amp; Closing Balance
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{formatINR(ledgerData.totalDebit)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{formatINR(ledgerData.totalCredit)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-400">
                    {ledgerData.closingText}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Outstanding & Ageing Analysis */}
      {party && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold">
              Outstanding {partyType === 'Customer' ? 'Invoices' : 'Bills'} &amp; Ageing Analysis
            </h3>
            <span className="text-xs text-slate-500">As of {formatDateDDMMYYYY(todayISO())}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">0–30 Days</div>
              <div className="text-base font-mono font-semibold mt-0.5">{formatINR(ageingData.buckets.b0_30)}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">31–60 Days</div>
              <div className="text-base font-mono font-semibold mt-0.5 text-amber-700 dark:text-amber-400">{formatINR(ageingData.buckets.b31_60)}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">61–90 Days</div>
              <div className="text-base font-mono font-semibold mt-0.5 text-orange-700 dark:text-orange-400">{formatINR(ageingData.buckets.b61_90)}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">90+ Days Overdue</div>
              <div className="text-base font-mono font-semibold mt-0.5 text-red-600 dark:text-red-400">{formatINR(ageingData.buckets.b90plus)}</div>
            </div>
          </div>

          {ageingData.items.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">All {partyType === 'Customer' ? 'invoices' : 'bills'} are settled.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 text-left font-medium">Date</th>
                    <th className="py-2 text-left font-medium">{partyType === 'Customer' ? 'Invoice No.' : 'Bill No.'}</th>
                    <th className="py-2 text-left font-medium">Project</th>
                    <th className="py-2 text-right font-medium">Bill Amount</th>
                    <th className="py-2 text-right font-medium">Paid</th>
                    <th className="py-2 text-right font-medium">Pending</th>
                    <th className="py-2 text-right font-medium">Age (Days)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ageingData.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 font-mono">{formatDateDDMMYYYY(item.date)}</td>
                      <td className="py-2 font-mono font-medium">{item.no}</td>
                      <td className="py-2 text-slate-600 dark:text-slate-300">{item.project}</td>
                      <td className="py-2 text-right font-mono">{formatINR(item.total)}</td>
                      <td className="py-2 text-right font-mono">{formatINR(item.paid)}</td>
                      <td className="py-2 text-right font-mono font-semibold text-red-600 dark:text-red-400">
                        {formatINR(item.due)}
                      </td>
                      <td className="py-2 text-right font-mono">{item.ageDays}d</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
