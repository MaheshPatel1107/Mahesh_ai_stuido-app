import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DEFAULT_ORG_ID, round2, safeId } from '../utils/format';
import { ActorInfo } from './accountingEngine';

/**
 * Seeds a realistic, fully balanced double-entry RCC Contractor dataset
 * for FY 2026-27 (and comparison FY 2025-26) when explicitly triggered by Admin/Accountant.
 */
export async function seedRCCContractorDemoData(
  actor: ActorInfo,
  options?: { orgId?: string; skipCompanyDoc?: boolean }
): Promise<void> {
  const targetOrgId = options?.orgId || DEFAULT_ORG_ID;
  const skipCompanyDoc = Boolean(options?.skipCompanyDoc);
  const sid = (base: string) => (targetOrgId === DEFAULT_ORG_ID ? base : `${targetOrgId}-${base}`);
  const fy25Id = sid('fy-2025-26');
  const fy26Id = sid('fy-2026-27');

  try {
    const batch = writeBatch(db);

    // 1. Company Profile
    if (!skipCompanyDoc) {
      const compId = targetOrgId === DEFAULT_ORG_ID ? 'company-default' : `comp-${targetOrgId}`;
      batch.set(doc(db, 'company', compId), {
        orgId: targetOrgId,
        name: 'MP RCC Infra Projects Pvt. Ltd.',
        legalName: 'MP RCC Infra Projects Private Limited',
        address: 'Plot 42, Structural Engineering Park, Baner Road',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411045',
        phone: '+91 20 2729 4410',
        email: 'accounts@mprccinfra.in',
        gstin: '27AABCM8842K1Z9',
        pan: 'AABCM8842K',
        invoicePrefix: 'Invoice-',
        receiptPrefix: 'RCP/26-27/',
        paymentPrefix: 'PAY/26-27/',
        lowBalanceThreshold: 100000,
        logoUrl: '',
        activeFyId: fy26Id,
        updatedBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Financial Years (April - March)
    batch.set(doc(db, 'financial_years', fy25Id), {
      orgId: targetOrgId,
      code: '2025-26',
      label: 'FY 2025-26',
      startDate: '2025-04-01',
      endDate: '2026-03-31',
      isActive: false,
      isClosed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'financial_years', fy26Id), {
      orgId: targetOrgId,
      code: '2026-27',
      label: 'FY 2026-27',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      isActive: true,
      isClosed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Accounts (Bank / Cash / UPI)
    const accounts = [
      { id: sid('acc-cash'), name: 'Site Petty Cash in Hand', accountType: 'Cash', bankName: 'Cash Counter', accountNumber: 'CASH-01', ifsc: '', upiId: '', openingBalance: 185000, lowBalanceAlert: 50000 },
      { id: sid('acc-hdfc'), name: 'HDFC Bank Current A/c', accountType: 'Bank', bankName: 'HDFC Bank Ltd.', accountNumber: '50200048192011', ifsc: 'HDFC0000104', upiId: '', openingBalance: 1450000, lowBalanceAlert: 250000 },
      { id: sid('acc-sbi'), name: 'SBI Project Escrow A/c', accountType: 'Bank', bankName: 'State Bank of India', accountNumber: '39011842770', ifsc: 'SBIN0004120', upiId: '', openingBalance: 820000, lowBalanceAlert: 200000 },
      { id: sid('acc-upi'), name: 'ICICI Site UPI Wallet', accountType: 'UPI', bankName: 'ICICI Bank', accountNumber: 'UPI-SITE-01', ifsc: 'ICIC0000039', upiId: 'mprcc@icici', openingBalance: 95000, lowBalanceAlert: 25000 },
    ];
    for (const acc of accounts) {
      batch.set(doc(db, 'accounts', acc.id), {
        orgId: targetOrgId,
        ...acc,
        isActive: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Customers
    const customers = [
      { id: sid('cust-skyline'), name: 'Skyline Developers LLP', contactPerson: 'Rajesh Kulkarni', phone: '9822011223', email: 'billing@skylinedev.in', gstin: '27AADCS1190K1Z2', address: 'Hinjewadi Phase II, Pune', openingBalance: 240000, openingBalanceType: 'Dr', creditDays: 30 },
      { id: sid('cust-metro'), name: 'Metro Infra Corp Ltd.', contactPerson: 'Sandeep Deshmukh', phone: '9823044556', email: 'ra.bills@metroinfra.co.in', gstin: '27AAACM4421P1Z8', address: 'Shivajinagar, Pune', openingBalance: 0, openingBalanceType: 'Dr', creditDays: 45 },
      { id: sid('cust-apex'), name: 'Apex Townships Pvt. Ltd.', contactPerson: 'Vikram Joshi', phone: '9850077889', email: 'finance@apextownships.in', gstin: '27AABCA9912M1Z4', address: 'Kharadi IT Park Road, Pune', openingBalance: 115000, openingBalanceType: 'Dr', creditDays: 30 },
      { id: sid('cust-green'), name: 'GreenValley Builders', contactPerson: 'Nitin Patil', phone: '9890033445', email: 'accounts@greenvalley.in', gstin: '27AABCG7732Q1Z1', address: 'Wakad, Pimpri-Chinchwad', openingBalance: 0, openingBalanceType: 'Dr', creditDays: 30 },
      { id: sid('cust-horizon'), name: 'Horizon Commercials', contactPerson: 'Anil Sharma', phone: '9765088990', email: 'projects@horizoncomm.in', gstin: '27AABCH3321R1Z6', address: 'Viman Nagar, Pune', openingBalance: 50000, openingBalanceType: 'Cr', creditDays: 30 },
    ];
    for (const c of customers) {
      batch.set(doc(db, 'customers', c.id), {
        orgId: targetOrgId,
        ...c,
        isActive: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Suppliers
    const suppliers = [
      { id: sid('sup-ultratech'), name: 'UltraTech Cement Depot', category: 'Cement & RMC', contactPerson: 'Mahesh Agarwal', phone: '9822556677', email: 'sales@utdepot.in', gstin: '27AAACU1120E1Z3', address: 'Chakan MIDC, Pune', openingBalance: 125000, openingBalanceType: 'Cr' },
      { id: sid('sup-jindal'), name: 'Jindal TMT Steel Traders', category: 'Steel / TMT', contactPerson: 'Rakesh Bansal', phone: '9823112299', email: 'dispatch@jindaltraders.in', gstin: '27AABCJ5541F1Z7', address: 'Bhosari Steel Market, Pune', openingBalance: 180000, openingBalanceType: 'Cr' },
      { id: sid('sup-shree'), name: 'Shree RMC & Aggregates', category: 'RMC / Sand / Aggregate', contactPerson: 'Prakash Shinde', phone: '9850441122', email: 'orders@shreermc.in', gstin: '27AABCS8823D1Z5', address: 'Wagholi Batching Plant, Pune', openingBalance: 0, openingBalanceType: 'Cr' },
      { id: sid('sup-mahaveer'), name: 'Mahaveer Shuttering & Scaffolding', category: 'Shuttering Material', contactPerson: 'Suresh Jain', phone: '9890223344', email: 'hire@mahaveershutter.in', gstin: '27AABCM2290G1Z2', address: 'Pirangut Industrial Area', openingBalance: 45000, openingBalanceType: 'Cr' },
      { id: sid('sup-kaveri'), name: 'Kaveri Earthmovers & Crane Hire', category: 'Machinery Hire', contactPerson: 'Ganesh Pawar', phone: '9764112233', email: 'billing@kaverimachinery.in', gstin: '27AABCK6610H1Z8', address: 'Ravet, Pune', openingBalance: 0, openingBalanceType: 'Cr' },
    ];
    for (const s of suppliers) {
      batch.set(doc(db, 'suppliers', s.id), {
        orgId: targetOrgId,
        ...s,
        isActive: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 6. Projects / Sites
    const projects = [
      { id: sid('proj-skyview'), code: 'PRJ-01', name: 'Skyview Tower B (RCC Frame)', customerId: sid('cust-skyline'), location: 'Hinjewadi Phase II', contractValue: 24000000, startDate: '2026-04-05', status: 'Active' },
      { id: sid('proj-metro'), code: 'PRJ-02', name: 'Metro Viaduct Pier Pkg 4', customerId: sid('cust-metro'), location: 'Shivajinagar Corridor', contractValue: 42000000, startDate: '2026-05-01', status: 'Active' },
      { id: sid('proj-apex'), code: 'PRJ-03', name: 'Apex Tech Park Podium Slab', customerId: sid('cust-apex'), location: 'Kharadi IT Park', contractValue: 18500000, startDate: '2026-06-10', status: 'Active' },
      { id: sid('proj-green'), code: 'PRJ-04', name: 'GreenValley Phase II Villas', customerId: sid('cust-green'), location: 'Wakad', contractValue: 9800000, startDate: '2025-11-15', status: 'Completed' },
    ];
    for (const p of projects) {
      batch.set(doc(db, 'projects', p.id), {
        orgId: targetOrgId,
        ...p,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 7. Items Master (RCC Work & Materials)
    const items = [
      { id: sid('itm-slab'), name: 'RCC Slab Casting & Shuttering (M25/M30)', type: 'Work', unit: 'sqft', defaultRate: 285, gstPercent: 18, hsnSac: '995411' },
      { id: sid('itm-col'), name: 'RCC Column & Shear Wall Concreting', type: 'Work', unit: 'cum', defaultRate: 8400, gstPercent: 18, hsnSac: '995411' },
      { id: sid('itm-foot'), name: 'RCC Raft & Isolated Footing Work', type: 'Work', unit: 'cum', defaultRate: 7600, gstPercent: 18, hsnSac: '995411' },
      { id: sid('itm-beam'), name: 'RCC Plinth & Tie Beam Work', type: 'Work', unit: 'cum', defaultRate: 8100, gstPercent: 18, hsnSac: '995411' },
      { id: sid('itm-cement'), name: 'OPC 53 Grade Cement (50kg Bags)', type: 'Material', unit: 'bag', defaultRate: 385, gstPercent: 28, hsnSac: '2523' },
      { id: sid('itm-steel'), name: 'Fe550D TMT Reinforcement Steel', type: 'Material', unit: 'mt', defaultRate: 61500, gstPercent: 18, hsnSac: '7214' },
      { id: sid('itm-rmc'), name: 'M30 Ready Mix Concrete (RMC)', type: 'Material', unit: 'cum', defaultRate: 5150, gstPercent: 18, hsnSac: '3824' },
      { id: sid('itm-sand'), name: 'Crushed River Sand & 20mm Aggregate', type: 'Material', unit: 'brass', defaultRate: 4800, gstPercent: 5, hsnSac: '2517' },
    ];
    for (const it of items) {
      batch.set(doc(db, 'items', it.id), {
        orgId: targetOrgId,
        ...it,
        isActive: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 8. Expense Heads
    const expenseHeads = [
      { id: sid('eh-labour'), name: 'RCC Labour Wages & Mason Gang', classification: 'Direct' },
      { id: sid('eh-site'), name: 'Site Consumables & Curing Expenses', classification: 'Direct' },
      { id: sid('eh-fuel'), name: 'Diesel & Generator Fuel', classification: 'Direct' },
      { id: sid('eh-trans'), name: 'Material Transport & Cartage', classification: 'Direct' },
      { id: sid('eh-machinery'), name: 'Concrete Mixer & Pump Rent', classification: 'Direct' },
      { id: sid('eh-repair'), name: 'Vibrator & Bar Bending Repair', classification: 'Direct' },
      { id: sid('eh-rent'), name: 'Head Office Rent', classification: 'Indirect' },
      { id: sid('eh-salary'), name: 'Site Engineer & Admin Salary', classification: 'Indirect' },
      { id: sid('eh-elec'), name: 'Electricity & Water Charges', classification: 'Indirect' },
      { id: sid('eh-misc'), name: 'Misc. Admin & Stationery', classification: 'Indirect' },
    ];
    for (const eh of expenseHeads) {
      batch.set(doc(db, 'expense_heads', eh.id), {
        orgId: targetOrgId,
        ...eh,
        isActive: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Helper for adding balanced transactions
    const addSale = (
      id: string,
      fyId: string,
      invoiceNo: string,
      date: string,
      customerId: string,
      customerName: string,
      projectId: string,
      projectName: string,
      itemsList: Array<{ desc: string; qty: number; unit: string; rate: number; gst: number }>,
      retention: number,
      deduction: number,
      paidAmount: number,
      remarks: string
    ) => {
      let subtotal = 0;
      let gstTotal = 0;
      itemsList.forEach((it, idx) => {
        const amt = round2(it.qty * it.rate);
        const gstAmt = round2((amt * it.gst) / 100);
        subtotal = round2(subtotal + amt);
        gstTotal = round2(gstTotal + gstAmt);
        batch.set(doc(db, 'sale_items', `${id}-i${idx + 1}`), {
          orgId: targetOrgId,
          saleId: id,
          lineOrder: idx + 1,
          description: it.desc,
          quantity: it.qty,
          unit: it.unit,
          rate: it.rate,
          amount: amt,
          gstPercent: it.gst,
          gstAmount: gstAmt,
          totalAmount: round2(amt + gstAmt),
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      const netAmount = round2(subtotal + gstTotal - retention - deduction);
      batch.set(doc(db, 'sales', id), {
        orgId: targetOrgId,
        fyId,
        invoiceNo,
        date,
        customerId,
        customerName,
        projectId,
        projectName,
        subtotal,
        gstTotal,
        retentionAmount: retention,
        deductionAmount: deduction,
        netAmount,
        paidAmount,
        remarks,
        itemCount: itemsList.length,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId,
        fyId,
        date,
        voucherType: 'Sale',
        voucherId: id,
        voucherNo: invoiceNo,
        ledgerCategory: 'Customer',
        ledgerAccountId: customerId,
        ledgerAccountName: customerName,
        projectId,
        particulars: `RCC Sale Inv ${invoiceNo} · ${projectName}`,
        debit: netAmount,
        credit: 0,
        reconciled: false,
        reconciledAt: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId,
        fyId,
        date,
        voucherType: 'Sale',
        voucherId: id,
        voucherNo: invoiceNo,
        ledgerCategory: 'Sales',
        ledgerAccountId: 'sales-revenue',
        ledgerAccountName: 'RCC Contract Sales',
        projectId,
        particulars: `${customerName} · ${projectName}`,
        debit: 0,
        credit: round2(netAmount - gstTotal),
        reconciled: false,
        reconciledAt: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (gstTotal > 0) {
        batch.set(doc(db, 'ledger_entries', safeId('le')), {
          orgId: targetOrgId,
          fyId,
          date,
          voucherType: 'Sale',
          voucherId: id,
          voucherNo: invoiceNo,
          ledgerCategory: 'Tax',
          ledgerAccountId: 'gst-output',
          ledgerAccountName: 'GST Output Payable',
          projectId,
          particulars: `Output GST on ${invoiceNo}`,
          debit: 0,
          credit: gstTotal,
          reconciled: false,
          reconciledAt: '',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    };

    const addPurchase = (
      id: string,
      fyId: string,
      billNo: string,
      date: string,
      supplierId: string,
      supplierName: string,
      projectId: string,
      projectName: string,
      itemsList: Array<{ name: string; qty: number; unit: string; rate: number; gst: number }>,
      paidAmount: number,
      remarks: string
    ) => {
      let subtotal = 0;
      let gstTotal = 0;
      itemsList.forEach((it, idx) => {
        const amt = round2(it.qty * it.rate);
        const gstAmt = round2((amt * it.gst) / 100);
        subtotal = round2(subtotal + amt);
        gstTotal = round2(gstTotal + gstAmt);
        batch.set(doc(db, 'purchase_items', `${id}-i${idx + 1}`), {
          orgId: targetOrgId,
          purchaseId: id,
          lineOrder: idx + 1,
          itemName: it.name,
          quantity: it.qty,
          unit: it.unit,
          rate: it.rate,
          amount: amt,
          gstPercent: it.gst,
          gstAmount: gstAmt,
          totalAmount: round2(amt + gstAmt),
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      const totalAmount = round2(subtotal + gstTotal);
      batch.set(doc(db, 'purchases', id), {
        orgId: targetOrgId,
        fyId,
        billNo,
        date,
        supplierId,
        supplierName,
        projectId,
        projectName,
        subtotal,
        gstTotal,
        totalAmount,
        paidAmount,
        remarks,
        attachmentRef: '',
        attachmentName: '',
        itemCount: itemsList.length,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId,
        fyId,
        date,
        voucherType: 'Purchase',
        voucherId: id,
        voucherNo: billNo,
        ledgerCategory: 'Supplier',
        ledgerAccountId: supplierId,
        ledgerAccountName: supplierName,
        projectId,
        particulars: `Material Bill ${billNo} · ${projectName}`,
        debit: 0,
        credit: totalAmount,
        reconciled: false,
        reconciledAt: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId,
        fyId,
        date,
        voucherType: 'Purchase',
        voucherId: id,
        voucherNo: billNo,
        ledgerCategory: 'Purchase',
        ledgerAccountId: 'material-purchase',
        ledgerAccountName: 'Material & Subcontract Purchases',
        projectId,
        particulars: `${supplierName} · ${projectName}`,
        debit: subtotal,
        credit: 0,
        reconciled: false,
        reconciledAt: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (gstTotal > 0) {
        batch.set(doc(db, 'ledger_entries', safeId('le')), {
          orgId: targetOrgId,
          fyId,
          date,
          voucherType: 'Purchase',
          voucherId: id,
          voucherNo: billNo,
          ledgerCategory: 'Tax',
          ledgerAccountId: 'gst-input',
          ledgerAccountName: 'GST Input Tax Credit',
          projectId,
          particulars: `Input GST on Bill ${billNo}`,
          debit: gstTotal,
          credit: 0,
          reconciled: false,
          reconciledAt: '',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    };

    // Seed Sales across FY 2026-27 (spanning 90+, 61-90, 31-60, 0-30 days for rich Ageing!)
    addSale(
      sid('sale-01'), fy26Id, 'Invoice-001', '2026-05-14',
      sid('cust-skyline'), 'Skyline Developers LLP', sid('proj-skyview'), 'Skyview Tower B (RCC Frame)',
      [
        { desc: 'RCC Raft Footing & Plinth Beam (M30)', qty: 185, unit: 'cum', rate: 7800, gst: 18 },
        { desc: 'RCC Retaining Wall Shuttering & Pour', qty: 2400, unit: 'sqft', rate: 270, gst: 18 },
      ],
      85000, 15000, 1800000, 'RA Bill 01 certified by structural consultant'
    );
    addSale(
      sid('sale-02'), fy26Id, 'Invoice-002', '2026-07-22',
      sid('cust-metro'), 'Metro Infra Corp Ltd.', sid('proj-metro'), 'Metro Viaduct Pier Pkg 4',
      [
        { desc: 'RCC Pier Cap & Pedestal Concreting (M40)', qty: 260, unit: 'cum', rate: 8900, gst: 18 },
      ],
      110000, 0, 1500000, 'RA Bill 02 Pier P14-P19'
    );
    addSale(
      sid('sale-03'), fy26Id, 'Invoice-003', '2026-09-18',
      sid('cust-apex'), 'Apex Townships Pvt. Ltd.', sid('proj-apex'), 'Apex Tech Park Podium Slab',
      [
        { desc: 'PT Podium Slab Casting & Shuttering', qty: 6800, unit: 'sqft', rate: 295, gst: 18 },
        { desc: 'RCC Ramp & Column Starter', qty: 95, unit: 'cum', rate: 8200, gst: 18 },
      ],
      95000, 12000, 1400000, 'Podium Level 1 certified bill'
    );
    addSale(
      sid('sale-04'), fy26Id, 'Invoice-004', '2026-10-28',
      sid('cust-skyline'), 'Skyline Developers LLP', sid('proj-skyview'), 'Skyview Tower B (RCC Frame)',
      [
        { desc: '4th & 5th Floor RCC Slab + Beam', qty: 8200, unit: 'sqft', rate: 285, gst: 18 },
      ],
      75000, 0, 0, 'RA Bill 04 awaiting release'
    );
    addSale(
      sid('sale-05'), fy26Id, 'Invoice-005', '2026-11-26',
      sid('cust-green'), 'GreenValley Builders', sid('proj-green'), 'GreenValley Phase II Villas',
      [
        { desc: 'Villa Terrace Waterproof RCC Slab', qty: 4100, unit: 'sqft', rate: 275, gst: 18 },
      ],
      35000, 5000, 500000, 'Final finishing slab bill'
    );
    addSale(
      sid('sale-06'), fy26Id, 'Invoice-006', '2026-12-09',
      sid('cust-metro'), 'Metro Infra Corp Ltd.', sid('proj-metro'), 'Metro Viaduct Pier Pkg 4',
      [
        { desc: 'RCC Crash Barrier & Deck Edge Slab', qty: 145, unit: 'cum', rate: 8500, gst: 18 },
      ],
      45000, 0, 0, 'Current month running bill'
    );

    // Seed Purchases
    addPurchase(
      sid('pur-01'), fy26Id, 'UTC/26/401', '2026-05-10',
      sid('sup-ultratech'), 'UltraTech Cement Depot', sid('proj-skyview'), 'Skyview Tower B (RCC Frame)',
      [{ name: 'OPC 53 Grade Cement (50kg Bags)', qty: 1800, unit: 'bag', rate: 380, gst: 28 }],
      750000, 'Bulk cement lot for raft foundation'
    );
    addPurchase(
      sid('pur-02'), fy26Id, 'JIND/26/882', '2026-07-15',
      sid('sup-jindal'), 'Jindal TMT Steel Traders', sid('proj-metro'), 'Metro Viaduct Pier Pkg 4',
      [{ name: 'Fe550D TMT Steel Bar (16mm-25mm)', qty: 24, unit: 'mt', rate: 61000, gst: 18 }],
      1200000, 'TMT steel consignment with mill test cert'
    );
    addPurchase(
      sid('pur-03'), fy26Id, 'SRMC/26/119', '2026-09-12',
      sid('sup-shree'), 'Shree RMC & Aggregates', sid('proj-apex'), 'Apex Tech Park Podium Slab',
      [
        { name: 'M30 Ready Mix Concrete (RMC)', qty: 210, unit: 'cum', rate: 5100, gst: 18 },
        { name: '20mm Aggregate & River Sand', qty: 45, unit: 'brass', rate: 4700, gst: 5 },
      ],
      900000, 'Night pour RMC supply'
    );
    addPurchase(
      sid('pur-04'), fy26Id, 'MAH/26/309', '2026-10-20',
      sid('sup-mahaveer'), 'Mahaveer Shuttering & Scaffolding', sid('proj-skyview'), 'Skyview Tower B (RCC Frame)',
      [{ name: 'Film Faced Shuttering Ply & Cuplock Props', qty: 420, unit: 'nos', rate: 1150, gst: 18 }],
      0, 'Additional slab staging material'
    );
    addPurchase(
      sid('pur-05'), fy26Id, 'KAV/26/074', '2026-11-29',
      sid('sup-kaveri'), 'Kaveri Earthmovers & Crane Hire', sid('proj-metro'), 'Metro Viaduct Pier Pkg 4',
      [{ name: 'Boom Placer & Tower Crane Hire', qty: 18, unit: 'day', rate: 16500, gst: 18 }],
      150000, 'Monthly crane & pump hire'
    );

    // Receipts
    const receipts = [
      { id: sid('rec-01'), no: 'RCP/26-27/001', date: '2026-06-05', custId: sid('cust-skyline'), custName: 'Skyline Developers LLP', saleId: sid('sale-01'), inv: 'Invoice-001', projId: sid('proj-skyview'), amt: 1800000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', ref: 'NEFT88291044', narr: 'Part payment RA Bill 01', rec: true },
      { id: sid('rec-02'), no: 'RCP/26-27/002', date: '2026-08-18', custId: sid('cust-metro'), custName: 'Metro Infra Corp Ltd.', saleId: sid('sale-02'), inv: 'Invoice-002', projId: sid('proj-metro'), amt: 1500000, mode: 'Bank', accId: sid('acc-sbi'), accName: 'SBI Project Escrow A/c', ref: 'RTGS9920112', narr: 'Escrow release Pier Pkg 4', rec: true },
      { id: sid('rec-03'), no: 'RCP/26-27/003', date: '2026-10-08', custId: sid('cust-apex'), custName: 'Apex Townships Pvt. Ltd.', saleId: sid('sale-03'), inv: 'Invoice-003', projId: sid('proj-apex'), amt: 1400000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', ref: 'HDFC7721890', narr: 'Podium slab RA bill payment', rec: false },
      { id: sid('rec-04'), no: 'RCP/26-27/004', date: '2026-12-03', custId: sid('cust-green'), custName: 'GreenValley Builders', saleId: sid('sale-05'), inv: 'Invoice-005', projId: sid('proj-green'), amt: 500000, mode: 'UPI', accId: sid('acc-upi'), accName: 'ICICI Site UPI Wallet', ref: 'UPI63390122', narr: 'Villa terrace slab receipt', rec: false },
    ];
    for (const r of receipts) {
      batch.set(doc(db, 'receipts', r.id), {
        orgId: targetOrgId, fyId: fy26Id, receiptNo: r.no, date: r.date,
        customerId: r.custId, customerName: r.custName, saleId: r.saleId, invoiceNo: r.inv,
        projectId: r.projId, amount: r.amt, mode: r.mode, accountId: r.accId, accountName: r.accName,
        referenceNo: r.ref, narration: r.narr, reconciled: r.rec,
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId, fyId: fy26Id, date: r.date, voucherType: 'Receipt', voucherId: r.id, voucherNo: r.no,
        ledgerCategory: 'BankCash', ledgerAccountId: r.accId, ledgerAccountName: r.accName, projectId: r.projId,
        particulars: `From ${r.custName} agst ${r.inv}`, debit: r.amt, credit: 0, reconciled: r.rec, reconciledAt: r.rec ? r.date : '',
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId, fyId: fy26Id, date: r.date, voucherType: 'Receipt', voucherId: r.id, voucherNo: r.no,
        ledgerCategory: 'Customer', ledgerAccountId: r.custId, ledgerAccountName: r.custName, projectId: r.projId,
        particulars: `Receipt ${r.no} agst ${r.inv} · ${r.accName}`, debit: 0, credit: r.amt, reconciled: r.rec, reconciledAt: r.rec ? r.date : '',
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    }

    // Payments
    const payments = [
      { id: sid('pay-01'), no: 'PAY/26-27/001', date: '2026-06-08', supId: sid('sup-ultratech'), supName: 'UltraTech Cement Depot', purId: sid('pur-01'), bill: 'UTC/26/401', projId: sid('proj-skyview'), amt: 750000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', ref: 'NEFT332019', narr: 'Cement bill settlement', rec: true },
      { id: sid('pay-02'), no: 'PAY/26-27/002', date: '2026-08-22', supId: sid('sup-jindal'), supName: 'Jindal TMT Steel Traders', purId: sid('pur-02'), bill: 'JIND/26/882', projId: sid('proj-metro'), amt: 1200000, mode: 'Bank', accId: sid('acc-sbi'), accName: 'SBI Project Escrow A/c', ref: 'RTGS771203', narr: 'Part payment TMT Steel', rec: true },
      { id: sid('pay-03'), no: 'PAY/26-27/003', date: '2026-10-12', supId: sid('sup-shree'), supName: 'Shree RMC & Aggregates', purId: sid('pur-03'), bill: 'SRMC/26/119', projId: sid('proj-apex'), amt: 900000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', ref: 'CHQ004512', narr: 'RMC & aggregate bill part paid', rec: false },
      { id: sid('pay-04'), no: 'PAY/26-27/004', date: '2026-12-04', supId: sid('sup-kaveri'), supName: 'Kaveri Earthmovers & Crane Hire', purId: sid('pur-05'), bill: 'KAV/26/074', projId: sid('proj-metro'), amt: 150000, mode: 'UPI', accId: sid('acc-upi'), accName: 'ICICI Site UPI Wallet', ref: 'UPI774109', narr: 'Advance crane hire payment', rec: false },
    ];
    for (const p of payments) {
      batch.set(doc(db, 'payments', p.id), {
        orgId: targetOrgId, fyId: fy26Id, voucherNo: p.no, date: p.date,
        supplierId: p.supId, supplierName: p.supName, purchaseId: p.purId, billNo: p.bill,
        projectId: p.projId, amount: p.amt, mode: p.mode, accountId: p.accId, accountName: p.accName,
        referenceNo: p.ref, narration: p.narr, reconciled: p.rec,
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId, fyId: fy26Id, date: p.date, voucherType: 'Payment', voucherId: p.id, voucherNo: p.no,
        ledgerCategory: 'Supplier', ledgerAccountId: p.supId, ledgerAccountName: p.supName, projectId: p.projId,
        particulars: `Payment ${p.no} agst ${p.bill} · ${p.accName}`, debit: p.amt, credit: 0, reconciled: p.rec, reconciledAt: p.rec ? p.date : '',
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId, fyId: fy26Id, date: p.date, voucherType: 'Payment', voucherId: p.id, voucherNo: p.no,
        ledgerCategory: 'BankCash', ledgerAccountId: p.accId, ledgerAccountName: p.accName, projectId: p.projId,
        particulars: `To ${p.supName} agst ${p.bill}`, debit: 0, credit: p.amt, reconciled: p.rec, reconciledAt: p.rec ? p.date : '',
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    }

    // Expenses (Direct & Indirect)
    const expenses = [
      { id: sid('exp-01'), no: 'EXP/26-27/001', date: '2026-06-15', ehId: sid('eh-labour'), ehName: 'RCC Labour Wages & Mason Gang', cls: 'Direct', projId: sid('proj-skyview'), projName: 'Skyview Tower B (RCC Frame)', amt: 285000, mode: 'Cash', accId: sid('acc-cash'), accName: 'Site Petty Cash in Hand', narr: 'Fortnightly bar bender & mason wages', rec: true },
      { id: sid('exp-02'), no: 'EXP/26-27/002', date: '2026-08-10', ehId: sid('eh-fuel'), ehName: 'Diesel & Generator Fuel', cls: 'Direct', projId: sid('proj-metro'), projName: 'Metro Viaduct Pier Pkg 4', amt: 92000, mode: 'UPI', accId: sid('acc-upi'), accName: 'ICICI Site UPI Wallet', narr: 'DG set & transit mixer diesel', rec: true },
      { id: sid('exp-03'), no: 'EXP/26-27/003', date: '2026-09-28', ehId: sid('eh-machinery'), ehName: 'Concrete Mixer & Pump Rent', cls: 'Direct', projId: sid('proj-apex'), projName: 'Apex Tech Park Podium Slab', amt: 135000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', narr: 'Static concrete pump 24hr slab pour', rec: false },
      { id: sid('exp-04'), no: 'EXP/26-27/004', date: '2026-10-05', ehId: sid('eh-salary'), ehName: 'Site Engineer & Admin Salary', cls: 'Indirect', projId: '', projName: '', amt: 245000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', narr: 'October staff payroll', rec: true },
      { id: sid('exp-05'), no: 'EXP/26-27/005', date: '2026-11-12', ehId: sid('eh-rent'), ehName: 'Head Office Rent', cls: 'Indirect', projId: '', projName: '', amt: 55000, mode: 'Bank', accId: sid('acc-hdfc'), accName: 'HDFC Bank Current A/c', narr: 'Baner office monthly lease', rec: true },
      { id: sid('exp-06'), no: 'EXP/26-27/006', date: '2026-12-09', ehId: sid('eh-labour'), ehName: 'RCC Labour Wages & Mason Gang', cls: 'Direct', projId: sid('proj-metro'), projName: 'Metro Viaduct Pier Pkg 4', amt: 195000, mode: 'Cash', accId: sid('acc-cash'), accName: 'Site Petty Cash in Hand', narr: 'Current week pier curing & shuttering gang', rec: false },
    ];
    for (const e of expenses) {
      batch.set(doc(db, 'expenses', e.id), {
        orgId: targetOrgId, fyId: fy26Id, voucherNo: e.no, date: e.date,
        expenseHeadId: e.ehId, expenseHeadName: e.ehName, classification: e.cls,
        projectId: e.projId, projectName: e.projName, amount: e.amt, mode: e.mode,
        accountId: e.accId, accountName: e.accName, narration: e.narr,
        attachmentRef: '', attachmentName: '', reconciled: e.rec,
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId, fyId: fy26Id, date: e.date, voucherType: 'Expense', voucherId: e.id, voucherNo: e.no,
        ledgerCategory: 'Expense', ledgerAccountId: e.ehId, ledgerAccountName: e.ehName, projectId: e.projId,
        particulars: `${e.ehName}${e.projName ? ' · ' + e.projName : ''} — ${e.narr}`, debit: e.amt, credit: 0, reconciled: e.rec, reconciledAt: e.rec ? e.date : '',
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledger_entries', safeId('le')), {
        orgId: targetOrgId, fyId: fy26Id, date: e.date, voucherType: 'Expense', voucherId: e.id, voucherNo: e.no,
        ledgerCategory: 'BankCash', ledgerAccountId: e.accId, ledgerAccountName: e.accName, projectId: e.projId,
        particulars: `${e.ehName}${e.projName ? ' · ' + e.projName : ''}`, debit: 0, credit: e.amt, reconciled: e.rec, reconciledAt: e.rec ? e.date : '',
        createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    }

    // Contra Transfer (HDFC Bank -> Site Petty Cash)
    const trfId = sid('trf-01');
    batch.set(doc(db, 'transfers', trfId), {
      orgId: targetOrgId, fyId: fy26Id, voucherNo: 'CNT/26-27/001', date: '2026-11-20',
      fromAccountId: sid('acc-hdfc'), fromAccountName: 'HDFC Bank Current A/c',
      toAccountId: sid('acc-cash'), toAccountName: 'Site Petty Cash in Hand',
      amount: 350000, referenceNo: 'CHQ004521', narration: 'Cash withdrawal for site labour disbursement',
      reconciled: true, createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ledger_entries', safeId('le')), {
      orgId: targetOrgId, fyId: fy26Id, date: '2026-11-20', voucherType: 'Transfer', voucherId: trfId, voucherNo: 'CNT/26-27/001',
      ledgerCategory: 'BankCash', ledgerAccountId: sid('acc-cash'), ledgerAccountName: 'Site Petty Cash in Hand', projectId: '',
      particulars: 'Contra Transfer from HDFC Bank Current A/c', debit: 350000, credit: 0, reconciled: true, reconciledAt: '2026-11-20',
      createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ledger_entries', safeId('le')), {
      orgId: targetOrgId, fyId: fy26Id, date: '2026-11-20', voucherType: 'Transfer', voucherId: trfId, voucherNo: 'CNT/26-27/001',
      ledgerCategory: 'BankCash', ledgerAccountId: sid('acc-hdfc'), ledgerAccountName: 'HDFC Bank Current A/c', projectId: '',
      particulars: 'Contra Transfer to Site Petty Cash in Hand', debit: 0, credit: 350000, reconciled: true, reconciledAt: '2026-11-20',
      createdBy: actor.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });

    // Audit Log
    batch.set(doc(db, 'audit_logs', safeId('log')), {
      orgId: targetOrgId,
      userId: actor.uid,
      userEmail: actor.email,
      userRole: actor.role,
      action: 'CREATE',
      entityType: 'SeedData',
      entityId: sid('seed-fy-2026-27'),
      summary: 'Initialized MP RCC ERP sample masters, projects, vouchers, and balanced double-entry ledgers',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed');
  }
}
