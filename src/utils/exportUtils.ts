import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CompanyProfile,
  Customer,
  Sale,
  SaleItem,
  Supplier,
} from '../types/erp';
import { amountInWordsINR, formatDateDDMMYYYY } from './format';

export interface LedgerRowExport {
  date: string;
  particulars: string;
  voucherType: string;
  voucherNo: string;
  debit: number;
  credit: number;
  balanceText: string;
}

export function exportPartyLedgerExcel(
  partyType: 'Customer' | 'Supplier',
  partyName: string,
  fromDate: string,
  toDate: string,
  openingText: string,
  rows: LedgerRowExport[],
  closingText: string
) {
  const sheetData = [
    [`MP RCC ERP - ${partyType} Party Ledger`],
    [`Party: ${partyName}`, `Period: ${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)}`],
    [`Opening Balance: ${openingText}`, `Closing Balance: ${closingText}`],
    [],
    ['Date', 'Particulars', 'Voucher Type', 'Voucher No.', 'Debit (₹)', 'Credit (₹)', 'Running Balance'],
    ...rows.map((r) => [
      formatDateDDMMYYYY(r.date),
      r.particulars,
      r.voucherType,
      r.voucherNo,
      r.debit,
      r.credit,
      r.balanceText,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Ledger');
  XLSX.writeFile(wb, `${partyType}_Ledger_${partyName.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
}

function formatNumberIN(amount: number | undefined | null): string {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-${formatted}` : formatted;
}

/**
 * jsPDF's built-in Helvetica font uses WinAnsiEncoding and cannot render the ₹ (U+20B9) glyph
 * (which renders as superscript "1" and corrupts text spacing). Use ASCII "Rs." for PDFs.
 */
function formatPdfINR(amount: number | undefined | null): string {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

function pdfSafeText(text: string | undefined | null): string {
  return String(text || '').replace(/₹/g, 'Rs. ');
}

export function exportPartyLedgerPDF(
  companyName: string,
  partyType: 'Customer' | 'Supplier',
  partyName: string,
  fromDate: string,
  toDate: string,
  openingText: string,
  rows: LedgerRowExport[],
  closingText: string
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(pdfSafeText(companyName || 'MP RCC ERP'), 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`${partyType} Ledger Statement: ${pdfSafeText(partyName)}`, 14, 23);
  doc.setFontSize(9);
  doc.text(`Period: ${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)}`, 14, 29);
  doc.text(`Opening: ${pdfSafeText(openingText)}   |   Closing: ${pdfSafeText(closingText)}`, 14, 35);

  autoTable(doc, {
    startY: 40,
    margin: { left: 14, right: 14 },
    head: [['Date', 'Particulars', 'Type', 'Voucher No.', 'Debit (Rs.)', 'Credit (Rs.)', 'Balance']],
    body: rows.map((r) => [
      formatDateDDMMYYYY(r.date),
      pdfSafeText(r.particulars),
      r.voucherType,
      r.voucherNo,
      r.debit > 0 ? formatNumberIN(r.debit) : '-',
      r.credit > 0 ? formatNumberIN(r.credit) : '-',
      pdfSafeText(r.balanceText),
    ]),
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 76, 129], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 52 },
      2: { cellWidth: 18 },
      3: { cellWidth: 26 },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 22, halign: 'right' },
    },
  });

  doc.save(`${partyType}_Ledger_${partyName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
}

export function exportInvoicePDF(
  company: CompanyProfile | null,
  sale: Sale,
  items: SaleItem[],
  customer?: Customer
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const left = 14;
  const right = 196;
  const pageWidth = right - left; // 182 mm
  const companyDisplayName = pdfSafeText(company?.name || 'MP RCC Infra Projects');

  // --- Header Left (Company Details) ---
  let leftY = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  const compTitleLines = doc.splitTextToSize(companyDisplayName, 102) as string[];
  doc.text(compTitleLines, left, leftY);
  leftY += compTitleLines.length * 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  const addrParts = [company?.address, company?.city, company?.state, company?.pincode]
    .filter(Boolean)
    .join(', ');
  if (addrParts) {
    const addrLines = doc.splitTextToSize(pdfSafeText(addrParts), 102) as string[];
    doc.text(addrLines, left, leftY);
    leftY += addrLines.length * 4.2;
  }
  const contactParts = [
    company?.gstin ? `GSTIN: ${company.gstin}` : '',
    company?.pan ? `PAN: ${company.pan}` : '',
    company?.phone ? `Ph: ${company.phone}` : '',
  ].filter(Boolean);
  if (contactParts.length) {
    const contactLines = doc.splitTextToSize(pdfSafeText(contactParts.join('  |  ')), 102) as string[];
    doc.text(contactLines, left, leftY);
    leftY += contactLines.length * 4.2;
  }
  if (company?.email) {
    doc.text(`Email: ${pdfSafeText(company.email)}`, left, leftY);
    leftY += 4.2;
  }

  // --- Header Right (Invoice Title & Meta) ---
  let rightY = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 76, 129);
  doc.text('TAX INVOICE / RA BILL', right, rightY, { align: 'right' });
  rightY += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`Invoice No: ${pdfSafeText(sale.invoiceNo)}`, right, rightY, { align: 'right' });
  rightY += 4.8;

  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${formatDateDDMMYYYY(sale.date)}`, right, rightY, { align: 'right' });
  rightY += 4.8;

  if (sale.projectName) {
    const projLines = doc.splitTextToSize(`Project: ${pdfSafeText(sale.projectName)}`, 72) as string[];
    doc.text(projLines, right, rightY, { align: 'right' });
    rightY += projLines.length * 4.5;
  }

  // Divider below header
  const headerBottomY = Math.max(leftY, rightY) + 3;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(left, headerBottomY, right, headerBottomY);

  // --- Bill To & Billing Summary Box ---
  const boxTopY = headerBottomY + 4;
  const custName = pdfSafeText(customer?.name || sale.customerName || '');
  const custAddr = pdfSafeText(customer?.address || '');
  const custGstin = customer?.gstin ? `GSTIN: ${customer.gstin}` : '';
  const custPhone = customer?.phone ? `Phone: ${customer.phone}` : '';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const custNameLines = doc.splitTextToSize(custName || '-', 92) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const custAddrLines = custAddr ? (doc.splitTextToSize(custAddr, 92) as string[]) : [];
  const custMetaLines = [custGstin, custPhone].filter(Boolean);

  const leftBoxHeight =
    8 + custNameLines.length * 4.5 + custAddrLines.length * 4 + custMetaLines.length * 4 + 3;
  const projBoxLines = doc.splitTextToSize(pdfSafeText(sale.projectName || '-'), 74) as string[];
  const paidAmt = Number(sale.paidAmount || 0);
  const balAmt = Math.max(0, Number(sale.netAmount || 0) - paidAmt);
  const rightBoxHeight = 8 + projBoxLines.length * 4.5 + 11;
  const boxHeight = Math.max(24, leftBoxHeight, rightBoxHeight);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(left, boxTopY, pageWidth, boxHeight, 'FD');
  doc.line(left + 100, boxTopY, left + 100, boxTopY + boxHeight);

  // Bill To (left half)
  let bY = boxTopY + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', left + 3, bY);
  bY += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(custNameLines, left + 3, bY);
  bY += custNameLines.length * 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (custAddrLines.length) {
    doc.text(custAddrLines, left + 3, bY);
    bY += custAddrLines.length * 4;
  }
  for (const ml of custMetaLines) {
    doc.text(ml, left + 3, bY);
    bY += 4;
  }

  // Site / Payment Status (right half)
  let pY = boxTopY + 5.5;
  const rx = left + 103;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PROJECT / SITE & PAYMENT STATUS', rx, pY);
  pY += 4.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(projBoxLines, rx, pY);
  pY += projBoxLines.length * 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Received: ${formatPdfINR(paidAmt)}`, rx, pY);
  pY += 4.2;
  doc.text(`Balance Due: ${balAmt > 0 ? formatPdfINR(balAmt) : 'Settled'}`, rx, pY);

  // --- Line Items Table (sum of widths = 182 mm exact) ---
  autoTable(doc, {
    startY: boxTopY + boxHeight + 5,
    margin: { left, right: 14 },
    tableWidth: pageWidth,
    head: [['#', 'Work Description', 'Qty', 'Unit', 'Rate (Rs.)', 'Taxable (Rs.)', 'GST %', 'GST Amt', 'Total (Rs.)']],
    body: items.map((it, idx) => [
      String(idx + 1),
      pdfSafeText(it.description),
      String(it.quantity),
      pdfSafeText(it.unit),
      formatNumberIN(it.rate),
      formatNumberIN(it.amount),
      `${it.gstPercent}%`,
      formatNumberIN(it.gstAmount),
      formatNumberIN(it.totalAmount),
    ]),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 76, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'left',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 46, halign: 'left' },
      2: { cellWidth: 14, halign: 'right' },
      3: { cellWidth: 12, halign: 'center' },
      4: { cellWidth: 21, halign: 'right' },
      5: { cellWidth: 25, halign: 'right' },
      6: { cellWidth: 12, halign: 'right' },
      7: { cellWidth: 19, halign: 'right' },
      8: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (data.section === 'head' && [2, 4, 5, 6, 7, 8].includes(data.column.index)) {
        data.cell.styles.halign = 'right';
      } else if (data.section === 'head' && [0, 3].includes(data.column.index)) {
        data.cell.styles.halign = 'center';
      }
    },
  });

  let afterTableY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120) + 6;

  // Ensure Totals + Signature fit on page cleanly
  if (afterTableY > 210) {
    doc.addPage();
    afterTableY = 20;
  }

  // --- Left: Amount in Words & Remarks ---
  const wordsText = `Amount in Words: ${amountInWordsINR(sale.netAmount)}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const wordsLines = doc.splitTextToSize(wordsText, 94) as string[];
  doc.text(wordsLines, left, afterTableY + 4);

  let notesY = afterTableY + 4 + wordsLines.length * 4.5 + 2;
  if (sale.remarks) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const remLines = doc.splitTextToSize(`Remarks: ${pdfSafeText(sale.remarks)}`, 94) as string[];
    doc.text(remLines, left, notesY);
    notesY += remLines.length * 4.2;
  }

  // --- Right: Summary Totals Box (aligned strictly within x=114..196) ---
  const sumLeft = 114;
  const sumWidth = right - sumLeft; // 82 mm
  const sumRowH = 6.2;
  const totalBoxHeight = sumRowH * 4 + 9.5;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.rect(sumLeft, afterTableY, sumWidth, totalBoxHeight, 'FD');

  const drawSummaryRow = (label: string, val: string, yPos: number, isMuted = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(isMuted ? 100 : 51, isMuted ? 116 : 65, isMuted ? 139 : 85);
    doc.text(label, sumLeft + 3, yPos);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, right - 3, yPos, { align: 'right' });
  };

  let sy = afterTableY + 5;
  drawSummaryRow('Taxable Subtotal', formatPdfINR(sale.subtotal), sy);
  sy += sumRowH;
  drawSummaryRow('GST Total', formatPdfINR(sale.gstTotal), sy);
  sy += sumRowH;
  drawSummaryRow('Less: Retention', `-${formatPdfINR(sale.retentionAmount)}`, sy, true);
  sy += sumRowH;
  drawSummaryRow('Less: Deductions', `-${formatPdfINR(sale.deductionAmount)}`, sy, true);

  // Shaded Net Payable Row
  const netBarY = afterTableY + sumRowH * 4 + 1;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.rect(sumLeft, netBarY, sumWidth, 8.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 76, 129);
  doc.text('Net Payable', sumLeft + 3, netBarY + 5.8);
  doc.text(formatPdfINR(sale.netAmount), right - 3, netBarY + 5.8, { align: 'right' });

  // --- Authorized Signature & Declaration Block at Bottom ---
  const summaryBottomY = Math.max(notesY, afterTableY + totalBoxHeight);
  let sigTopY = Math.max(summaryBottomY + 12, 236);
  if (sigTopY > 250) {
    doc.addPage();
    sigTopY = 232;
  }

  const sigBoxHeight = 36;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.rect(left, sigTopY, pageWidth, sigBoxHeight, 'FD');
  doc.line(left + 106, sigTopY, left + 106, sigTopY + sigBoxHeight);

  // Left: Declaration & Receiver's Signature
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Declaration & Certification', left + 3, sigTopY + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const declLines = doc.splitTextToSize(
    'Certified that the RCC works / quantities billed above match site measurement records and agreed rates.',
    98
  ) as string[];
  doc.text(declLines, left + 3, sigTopY + 10.5);

  doc.setDrawColor(148, 163, 184);
  doc.line(left + 3, sigTopY + 28, left + 65, sigTopY + 28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text("Client / Receiver's Signature", left + 3, sigTopY + 32.5);

  // Right: Authorized Signatory Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const forLines = doc.splitTextToSize(`For ${companyDisplayName}`, 70) as string[];
  doc.text(forLines[0], right - 3, sigTopY + 6, { align: 'right' });

  doc.setDrawColor(148, 163, 184);
  doc.line(left + 116, sigTopY + 28, right - 3, sigTopY + 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 76, 129);
  doc.text('Authorized Signatory', right - 3, sigTopY + 32.5, { align: 'right' });

  doc.save(`Invoice_${sale.invoiceNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export interface PLSectionExport {
  label: string;
  current: number;
  previous: number;
}

export function exportProfitLossExcel(
  companyName: string,
  periodLabel: string,
  prevLabel: string,
  projectLabel: string,
  rows: PLSectionExport[]
) {
  const sheetData = [
    [`${companyName} - Profit & Loss Statement`],
    [`Project: ${projectLabel}`, `Current: ${periodLabel}`, `Previous: ${prevLabel}`],
    [],
    ['Particulars', 'Current Period (₹)', 'Previous Period (₹)', 'Variance (₹)'],
    ...rows.map((r) => [r.label, r.current, r.previous, r.current - r.previous]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Profit & Loss');
  XLSX.writeFile(wb, `Profit_Loss_${projectLabel.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
}

export function exportProfitLossPDF(
  companyName: string,
  periodLabel: string,
  prevLabel: string,
  projectLabel: string,
  rows: PLSectionExport[]
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(pdfSafeText(companyName || 'MP RCC ERP'), 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`Profit & Loss Statement (${pdfSafeText(projectLabel)})`, 14, 23);
  doc.setFontSize(9);
  doc.text(`Current: ${periodLabel}   |   Previous: ${prevLabel}`, 14, 29);

  autoTable(doc, {
    startY: 35,
    margin: { left: 14, right: 14 },
    head: [['Particulars', 'Current Period (Rs.)', 'Previous Period (Rs.)', 'Variance (Rs.)']],
    body: rows.map((r) => [
      pdfSafeText(r.label),
      formatNumberIN(r.current),
      formatNumberIN(r.previous),
      formatNumberIN(r.current - r.previous),
    ]),
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 76, 129], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 74 },
      1: { cellWidth: 36, halign: 'right' },
      2: { cellWidth: 36, halign: 'right' },
      3: { cellWidth: 36, halign: 'right' },
    },
    didParseCell(data) {
      if (data.section === 'head' && data.column.index > 0) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  doc.save(`Profit_Loss_${projectLabel.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
}

export function downloadOpeningBalanceTemplate() {
  const data = [
    ['PartyType (Customer/Supplier)', 'Name', 'Phone', 'GSTIN', 'OpeningBalance', 'BalanceType (Dr/Cr)', 'Address'],
    ['Customer', 'Sample Skyline Builders', '9822001122', '27AABCS1234A1Z5', 150000, 'Dr', 'Pune, MH'],
    ['Supplier', 'Sample Steel Traders', '9822003344', '27AABCT5678B1Z1', 85000, 'Cr', 'Nashik, MH'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'OpeningBalances');
  XLSX.writeFile(wb, 'MP_RCC_Opening_Balances_Template.xlsx');
}

export interface ImportedPartyRow {
  partyType: 'Customer' | 'Supplier';
  name: string;
  phone: string;
  gstin: string;
  openingBalance: number;
  openingBalanceType: 'Dr' | 'Cr';
  address: string;
}

export async function parseOpeningBalanceExcel(file: File): Promise<ImportedPartyRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf);
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  const parsed: ImportedPartyRow[] = [];
  for (const row of rows) {
    const values = Object.values(row);
    const rawType = String(row['PartyType (Customer/Supplier)'] || row['PartyType'] || values[0] || '').trim().toLowerCase();
    const partyType: 'Customer' | 'Supplier' = rawType.includes('sup') ? 'Supplier' : 'Customer';
    const name = String(row['Name'] || values[1] || '').trim();
    if (!name) continue;
    const phone = String(row['Phone'] || values[2] || '').trim();
    const gstin = String(row['GSTIN'] || values[3] || '').trim();
    const openingBalance = Math.max(0, Number(row['OpeningBalance'] ?? values[4] ?? 0) || 0);
    const rawDrCr = String(row['BalanceType (Dr/Cr)'] || row['BalanceType'] || values[5] || '').trim().toUpperCase();
    const openingBalanceType: 'Dr' | 'Cr' = rawDrCr === 'CR' ? 'Cr' : rawDrCr === 'DR' ? 'Dr' : partyType === 'Customer' ? 'Dr' : 'Cr';
    const address = String(row['Address'] || values[6] || '').trim();
    parsed.push({ partyType, name, phone, gstin, openingBalance, openingBalanceType, address });
  }
  return parsed;
}

export function exportFullBackupExcel(datasets: Record<string, Record<string, unknown>[]>) {
  const wb = XLSX.utils.book_new();
  for (const [sheetName, rows] of Object.entries(datasets)) {
    const safeRows = rows.length ? rows : [{ note: 'No records' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  }
  XLSX.writeFile(wb, `MP_RCC_ERP_Export_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function shareLedgerWhatsApp(
  companyName: string,
  partyType: 'Customer' | 'Supplier',
  partyName: string,
  closingText: string,
  pendingCount: number,
  phone?: string
) {
  const msg =
    `*${companyName} — ${partyType} Account Summary*\n` +
    `Party: ${partyName}\n` +
    `Current Balance: *${closingText}*\n` +
    `Open Bills/Invoices: ${pendingCount}\n` +
    `Generated via MP RCC ERP`;
  const cleanPhone = (phone || '').replace(/\D/g, '');
  const prefix = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const url = prefix
    ? `https://wa.me/${prefix}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  return { url, message: msg };
}
