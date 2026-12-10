import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  Cloud,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Landmark,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Moon,
  Palette,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Undo2,
  Unlock,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  CompanySearchSnapshot,
  fetchCompanySearchSnapshot,
  ShareableMasterCollection,
} from '../services/accountingEngine';
import { ChangeHistoryEntry, NavSection, UserRole } from '../types/erp';
import {
  normalizeHex,
  QUICK_COLOR_SWATCHES,
  THEME_PRESETS,
} from '../utils/appTheme';
import { formatDateDDMMYYYY, formatINR } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';

interface GlobalSearchHit {
  id: string;
  orgId: string;
  companyName: string;
  category: string;
  title: string;
  subtitle: string;
  amountText?: string;
  nav: NavSection;
  masterTab?: ShareableMasterCollection;
  filterKeyword: string;
  isCurrentCompany: boolean;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'sales', label: 'Sale Entry', icon: FileSpreadsheet },
  { id: 'purchases', label: 'Purchase Entry', icon: ShoppingCart },
  { id: 'receipts', label: 'Receipt', icon: ArrowDownLeft },
  { id: 'payments', label: 'Payment', icon: ArrowUpRight },
  { id: 'customer-ledger', label: 'Customer Ledger', icon: BookOpen },
  { id: 'supplier-ledger', label: 'Supplier Ledger', icon: UserCheck },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'profit-loss', label: 'Profit & Loss', icon: BarChart3 },
  { id: 'accounts', label: 'Bank & Cash', icon: Landmark },
  { id: 'masters', label: 'Masters', icon: Database },
  { id: 'reports-settings', label: 'Reports & Settings', icon: Settings },
];

export const LayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeNav,
    setActiveNav,
    company,
    financialYears,
    selectedFyId,
    setSelectedFyId,
    globalSearch,
    setGlobalSearch,
    darkMode,
    toggleDarkMode,
    appTheme,
    setAppThemePreset,
    setCustomThemeColor,
    resetAppTheme,
    firebaseUser,
    userProfile,
    effectiveRole,
    previewRole,
    setPreviewRole,
    logout,
    toast,
    toasts,
    loadingData,
    dataError,
    refreshData,
    canWrite,
    openSettingsTab,
    backupSettings,
    driveSessionActive,
    autoBackupStatus,
    changeHistory,
    undoingChangeId,
    undoChange,
    undoLatestChange,
    companies,
    activeOrgId,
    isAdmin,
    isCompanyLocked,
    unlockedOrgIds,
    pendingUnlockCompany,
    setPendingUnlockCompany,
    switchCompany,
    unlockCompany,
    requestCreateCompany,
    openMastersTab,
    customers,
    suppliers,
    projects,
    items,
    expenseHeads,
    accounts,
    sales,
    saleItems,
    purchases,
    purchaseItems,
    receipts,
    payments,
    expenses,
    transfers,
  } = useERP();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoSearch, setUndoSearch] = useState('');
  const [showUndone, setShowUndone] = useState(true);
  const [confirmUndoEntry, setConfirmUndoEntry] = useState<ChangeHistoryEntry | null>(null);

  // Unlock modal / gate password states
  const [modalPassword, setModalPassword] = useState('');
  const [modalShowPass, setModalShowPass] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [unlockingBusy, setUnlockingBusy] = useState(false);

  const [gatePassword, setGatePassword] = useState('');
  const [gateShowPass, setGateShowPass] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Global cross-company search state
  const [searchPopoverOpen, setSearchPopoverOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [otherSnapshots, setOtherSnapshots] = useState<Record<string, CompanySearchSnapshot>>({});
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Theme & Colour menu state
  const [themeOpen, setThemeOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(appTheme.customHex);
  const themeContainerRef = useRef<HTMLDivElement>(null);

  const realRole: UserRole =
    (firebaseUser?.email || '').toLowerCase() === 'erprcc1107@gmail.com'
      ? 'admin'
      : userProfile?.role || 'viewer';
  const currentTitle = NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Dashboard';

  useEffect(() => {
    setModalPassword('');
    setModalShowPass(false);
    setModalError(null);
  }, [pendingUnlockCompany]);

  useEffect(() => {
    setGatePassword('');
    setGateShowPass(false);
    setGateError(null);
  }, [activeOrgId, isCompanyLocked]);

  // Drop cached snapshot for current orgId whenever switching companies so it stays fresh later
  useEffect(() => {
    setOtherSnapshots((prev) => {
      if (!prev[activeOrgId]) return prev;
      const next = { ...prev };
      delete next[activeOrgId];
      return next;
    });
  }, [activeOrgId]);

  useEffect(() => {
    setHexDraft(appTheme.customHex);
  }, [appTheme.customHex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUndoOpen(false);
        setProfileOpen(false);
        setCompanyDropdownOpen(false);
        setSearchPopoverOpen(false);
        setMobileSearchOpen(false);
        setThemeOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchPopoverOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [searchPopoverOpen]);

  useEffect(() => {
    if (!themeOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (themeContainerRef.current && !themeContainerRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [themeOpen]);

  const unlockedOtherCompanies = useMemo(
    () =>
      companies.filter(
        (c) =>
          c.orgId !== activeOrgId &&
          (!c.passwordProtected || !c.passwordHash || unlockedOrgIds.has(c.orgId))
      ),
    [companies, activeOrgId, unlockedOrgIds]
  );

  const lockedOtherCompanies = useMemo(
    () =>
      companies.filter(
        (c) =>
          c.orgId !== activeOrgId &&
          Boolean(c.passwordProtected && c.passwordHash && !unlockedOrgIds.has(c.orgId))
      ),
    [companies, activeOrgId, unlockedOrgIds]
  );

  // Lazy-fetch other unlocked companies' snapshots when searching globally
  useEffect(() => {
    const q = globalSearch.trim();
    if ((!searchPopoverOpen && !mobileSearchOpen) || q.length === 0) return;
    const missing = unlockedOtherCompanies.filter((c) => !otherSnapshots[c.orgId]);
    if (missing.length === 0) return;

    let cancelled = false;
    setLoadingSnapshots(true);
    Promise.all(
      missing.map(async (c) => {
        try {
          const snap = await fetchCompanySearchSnapshot(c.orgId);
          return snap;
        } catch {
          return null;
        }
      })
    )
      .then((results) => {
        if (cancelled) return;
        setOtherSnapshots((prev) => {
          const next = { ...prev };
          for (const snap of results) {
            if (snap) next[snap.orgId] = snap;
          }
          return next;
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingSnapshots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [globalSearch, searchPopoverOpen, mobileSearchOpen, unlockedOtherCompanies, otherSnapshots]);

  const globalSearchResults = useMemo(() => {
    const rawQuery = globalSearch.trim().toLowerCase();
    if (!rawQuery) return { hits: [] as GlobalSearchHit[], totalCount: 0, searchedCompanies: 0 };
    const tokens = rawQuery.split(/\s+/).filter(Boolean);
    const matchesAllTokens = (parts: Array<string | number | undefined | null>) => {
      const haystack = parts
        .filter((v) => v !== undefined && v !== null && v !== '')
        .join(' ')
        .toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    };

    const allHits: GlobalSearchHit[] = [];
    let searchedCompanies = 0;

    const indexCompanyData = (
      orgId: string,
      compName: string,
      isCurrent: boolean,
      data: CompanySearchSnapshot,
      activeSaleItems?: typeof saleItems,
      activePurchaseItems?: typeof purchaseItems
    ) => {
      searchedCompanies++;

      for (const s of data.sales) {
        const lineText = (activeSaleItems || [])
          .filter((li) => li.saleId === s.id)
          .map((li) => `${li.description} ${li.unit} ${li.rate}`)
          .join(' ');
        if (
          matchesAllTokens([
            'sale invoice',
            s.invoiceNo,
            s.date,
            formatDateDDMMYYYY(s.date),
            s.customerName,
            s.projectName,
            s.remarks,
            s.netAmount,
            formatINR(s.netAmount, false),
            s.subtotal,
            s.gstTotal,
            lineText,
          ])
        ) {
          allHits.push({
            id: `sale-${orgId}-${s.id}`,
            orgId,
            companyName: compName,
            category: 'Sale Invoice',
            title: s.invoiceNo,
            subtitle: `${s.customerName}${s.projectName ? ` · ${s.projectName}` : ''} · ${formatDateDDMMYYYY(s.date)}`,
            amountText: formatINR(s.netAmount),
            nav: 'sales',
            filterKeyword: s.invoiceNo,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const p of data.purchases) {
        const lineText = (activePurchaseItems || [])
          .filter((li) => li.purchaseId === p.id)
          .map((li) => `${li.itemName} ${li.unit} ${li.rate}`)
          .join(' ');
        const attNames = (p.attachments || []).map((a) => a.name).join(' ');
        if (
          matchesAllTokens([
            'purchase bill',
            p.billNo,
            p.date,
            formatDateDDMMYYYY(p.date),
            p.supplierName,
            p.projectName,
            p.remarks,
            p.totalAmount,
            formatINR(p.totalAmount, false),
            p.attachmentName,
            attNames,
            lineText,
          ])
        ) {
          allHits.push({
            id: `pur-${orgId}-${p.id}`,
            orgId,
            companyName: compName,
            category: 'Purchase Bill',
            title: p.billNo,
            subtitle: `${p.supplierName}${p.projectName ? ` · ${p.projectName}` : ''} · ${formatDateDDMMYYYY(p.date)}`,
            amountText: formatINR(p.totalAmount),
            nav: 'purchases',
            filterKeyword: p.billNo,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const r of data.receipts) {
        if (
          matchesAllTokens([
            'receipt payment received',
            r.receiptNo,
            r.date,
            formatDateDDMMYYYY(r.date),
            r.customerName,
            r.invoiceNo,
            r.accountName,
            r.mode,
            r.referenceNo,
            r.narration,
            r.amount,
            formatINR(r.amount, false),
          ])
        ) {
          allHits.push({
            id: `rec-${orgId}-${r.id}`,
            orgId,
            companyName: compName,
            category: 'Receipt',
            title: r.receiptNo,
            subtitle: `${r.customerName}${r.invoiceNo ? ` · Agst ${r.invoiceNo}` : ''} · ${formatDateDDMMYYYY(r.date)}`,
            amountText: formatINR(r.amount),
            nav: 'receipts',
            filterKeyword: r.receiptNo,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const p of data.payments) {
        if (
          matchesAllTokens([
            'payment paid',
            p.voucherNo,
            p.date,
            formatDateDDMMYYYY(p.date),
            p.supplierName,
            p.billNo,
            p.accountName,
            p.mode,
            p.referenceNo,
            p.narration,
            p.amount,
            formatINR(p.amount, false),
          ])
        ) {
          allHits.push({
            id: `pay-${orgId}-${p.id}`,
            orgId,
            companyName: compName,
            category: 'Payment',
            title: p.voucherNo,
            subtitle: `${p.supplierName}${p.billNo ? ` · Agst ${p.billNo}` : ''} · ${formatDateDDMMYYYY(p.date)}`,
            amountText: formatINR(p.amount),
            nav: 'payments',
            filterKeyword: p.voucherNo,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const ex of data.expenses) {
        const attNames = (ex.attachments || []).map((a) => a.name).join(' ');
        if (
          matchesAllTokens([
            'expense voucher',
            ex.voucherNo,
            ex.date,
            formatDateDDMMYYYY(ex.date),
            ex.expenseHeadName,
            ex.classification,
            ex.projectName,
            ex.accountName,
            ex.mode,
            ex.narration,
            ex.amount,
            formatINR(ex.amount, false),
            ex.attachmentName,
            attNames,
          ])
        ) {
          allHits.push({
            id: `exp-${orgId}-${ex.id}`,
            orgId,
            companyName: compName,
            category: 'Expense',
            title: ex.voucherNo,
            subtitle: `${ex.expenseHeadName}${ex.narration ? ` · ${ex.narration}` : ''} · ${formatDateDDMMYYYY(ex.date)}`,
            amountText: formatINR(ex.amount),
            nav: 'expenses',
            filterKeyword: ex.voucherNo,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const tr of data.transfers) {
        if (
          matchesAllTokens([
            'contra transfer',
            tr.voucherNo,
            tr.date,
            formatDateDDMMYYYY(tr.date),
            tr.fromAccountName,
            tr.toAccountName,
            tr.referenceNo,
            tr.narration,
            tr.amount,
            formatINR(tr.amount, false),
          ])
        ) {
          allHits.push({
            id: `trf-${orgId}-${tr.id}`,
            orgId,
            companyName: compName,
            category: 'Contra Transfer',
            title: tr.voucherNo,
            subtitle: `${tr.fromAccountName} -> ${tr.toAccountName} · ${formatDateDDMMYYYY(tr.date)}`,
            amountText: formatINR(tr.amount),
            nav: 'accounts',
            filterKeyword: tr.voucherNo,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const c of data.customers) {
        if (
          matchesAllTokens([
            'customer client',
            c.name,
            c.contactPerson,
            c.phone,
            c.email,
            c.gstin,
            c.address,
          ])
        ) {
          allHits.push({
            id: `cus-${orgId}-${c.id}`,
            orgId,
            companyName: compName,
            category: 'Customer',
            title: c.name,
            subtitle: [c.contactPerson, c.phone, c.gstin].filter(Boolean).join(' · ') || 'Customer Master',
            nav: 'masters',
            masterTab: 'customers',
            filterKeyword: c.name,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const s of data.suppliers) {
        if (
          matchesAllTokens([
            'supplier vendor',
            s.name,
            s.category,
            s.contactPerson,
            s.phone,
            s.email,
            s.gstin,
            s.address,
          ])
        ) {
          allHits.push({
            id: `sup-${orgId}-${s.id}`,
            orgId,
            companyName: compName,
            category: 'Supplier',
            title: s.name,
            subtitle: [s.category, s.phone, s.gstin].filter(Boolean).join(' · ') || 'Supplier Master',
            nav: 'masters',
            masterTab: 'suppliers',
            filterKeyword: s.name,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const pr of data.projects) {
        const linkedCustomerName = pr.customerId
          ? data.customers.find((c) => c.id === pr.customerId)?.name
          : undefined;
        if (
          matchesAllTokens([
            'project site',
            pr.name,
            pr.code,
            linkedCustomerName,
            pr.location,
            pr.status,
          ])
        ) {
          allHits.push({
            id: `prj-${orgId}-${pr.id}`,
            orgId,
            companyName: compName,
            category: 'Project / Site',
            title: pr.name,
            subtitle: [pr.code, pr.location, pr.status].filter(Boolean).join(' · '),
            nav: 'masters',
            masterTab: 'projects',
            filterKeyword: pr.name,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const eh of data.expense_heads) {
        if (matchesAllTokens(['expense head', eh.name, eh.classification])) {
          allHits.push({
            id: `eh-${orgId}-${eh.id}`,
            orgId,
            companyName: compName,
            category: 'Expense Head',
            title: eh.name,
            subtitle: `${eh.classification} Expense Head`,
            nav: 'masters',
            masterTab: 'expense_heads',
            filterKeyword: eh.name,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const it of data.items) {
        if (matchesAllTokens(['item work material', it.name, it.type, it.unit, it.hsnSac])) {
          allHits.push({
            id: `itm-${orgId}-${it.id}`,
            orgId,
            companyName: compName,
            category: 'Item',
            title: it.name,
            subtitle: `${it.type} · ${it.unit} · Rate ${formatINR(it.defaultRate, false)}`,
            nav: 'masters',
            masterTab: 'items',
            filterKeyword: it.name,
            isCurrentCompany: isCurrent,
          });
        }
      }

      for (const acc of data.accounts) {
        if (
          matchesAllTokens([
            'bank cash account',
            acc.name,
            acc.accountType,
            acc.bankName,
            acc.accountNumber,
            acc.ifsc,
            acc.upiId,
          ])
        ) {
          allHits.push({
            id: `acc-${orgId}-${acc.id}`,
            orgId,
            companyName: compName,
            category: 'Bank & Cash',
            title: acc.name,
            subtitle: [acc.accountType, acc.bankName, acc.accountNumber].filter(Boolean).join(' · '),
            nav: 'accounts',
            filterKeyword: '',
            isCurrentCompany: isCurrent,
          });
        }
      }
    };

    if (!isCompanyLocked) {
      indexCompanyData(
        activeOrgId,
        company?.name || 'Active Company',
        true,
        {
          orgId: activeOrgId,
          customers,
          suppliers,
          projects,
          items,
          expense_heads: expenseHeads,
          accounts,
          sales,
          purchases,
          receipts,
          payments,
          expenses,
          transfers,
        },
        saleItems,
        purchaseItems
      );
    }

    for (const c of unlockedOtherCompanies) {
      const snap = otherSnapshots[c.orgId];
      if (snap) {
        indexCompanyData(c.orgId, c.name, false, snap);
      }
    }

    // Company profile metadata matches (across all companies)
    for (const c of companies) {
      if (
        matchesAllTokens([
          'company profile',
          c.name,
          c.legalName,
          c.gstin,
          c.pan,
          c.city,
          c.state,
          c.phone,
          c.email,
        ])
      ) {
        allHits.push({
          id: `comp-${c.orgId}`,
          orgId: c.orgId,
          companyName: c.name,
          category: 'Company',
          title: c.name,
          subtitle: [c.gstin, c.city, c.state].filter(Boolean).join(' · ') || 'Company Profile',
          nav: 'dashboard',
          filterKeyword: '',
          isCurrentCompany: c.orgId === activeOrgId,
        });
      }
    }

    allHits.sort((a, b) => Number(b.isCurrentCompany) - Number(a.isCurrentCompany));
    return {
      hits: allHits.slice(0, 35),
      totalCount: allHits.length,
      searchedCompanies,
    };
  }, [
    globalSearch,
    isCompanyLocked,
    activeOrgId,
    company?.name,
    customers,
    suppliers,
    projects,
    items,
    expenseHeads,
    accounts,
    sales,
    saleItems,
    purchases,
    purchaseItems,
    receipts,
    payments,
    expenses,
    transfers,
    unlockedOtherCompanies,
    otherSnapshots,
    companies,
  ]);

  const handleSelectSearchHit = (hit: GlobalSearchHit) => {
    setSearchPopoverOpen(false);
    setMobileSearchOpen(false);
    if (hit.orgId !== activeOrgId) {
      const targetCompany = companies.find((c) => c.orgId === hit.orgId);
      if (targetCompany) {
        switchCompany(targetCompany);
      }
    }
    if (hit.masterTab) {
      openMastersTab(hit.masterTab);
    } else {
      setActiveNav(hit.nav);
    }
    setGlobalSearch(hit.filterKeyword);
  };

  const activeUndoableList = useMemo(
    () => changeHistory.filter((c) => !c.undone),
    [changeHistory]
  );

  const filteredUndoHistory = useMemo(() => {
    const q = undoSearch.trim().toLowerCase();
    return changeHistory.filter((entry) => {
      if (!showUndone && entry.undone) return false;
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.entityType.toLowerCase().includes(q) ||
        entry.userEmail.toLowerCase().includes(q)
      );
    });
  }, [changeHistory, showUndone, undoSearch]);

  const formatChangeTimestamp = (entry: ChangeHistoryEntry): string => {
    const ts = entry.createdAt as { seconds?: number; toDate?: () => Date } | undefined;
    const date =
      ts && typeof ts.toDate === 'function'
        ? ts.toDate()
        : ts && typeof ts.seconds === 'number'
        ? new Date(ts.seconds * 1000)
        : entry.seq
        ? new Date(entry.seq)
        : null;
    if (!date || Number.isNaN(date.getTime())) return 'Recent';
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const y = date.getFullYear();
    const t = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${d}-${m}-${y}, ${t}`;
  };

  const requiresAdminForUndo = (entry: ChangeHistoryEntry): boolean => {
    const masterCols = new Set([
      'customers',
      'suppliers',
      'projects',
      'items',
      'expense_heads',
      'accounts',
      'financial_years',
    ]);
    return (
      entry.action === 'RESTORE' ||
      entry.ops.some(
        (op) =>
          op.col === 'company' ||
          op.col === 'financial_years' ||
          (masterCols.has(op.col) &&
            ((op.before === null && op.after !== null) ||
              (op.before !== null && op.after === null)))
      )
    );
  };

  const handleRequestUndo = (entry: ChangeHistoryEntry) => {
    if (entry.action === 'RESTORE' || (entry.action === 'IMPORT' && entry.ops.length > 5)) {
      setConfirmUndoEntry(entry);
      return;
    }
    void undoChange(entry);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-all duration-200 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-64'
        } ${mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {company?.logoUrl ? (
              <img
                src={company.logoUrl}
                alt={company.name}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-blue-800 text-white flex items-center justify-center font-display font-bold text-xs shrink-0">
                MP
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display font-semibold text-sm text-slate-900 dark:text-slate-50 truncate">
                  {company?.name ? company.name.split(' ').slice(0, 3).join(' ') : 'MP RCC ERP'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  RCC Accounting
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                } ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom Role Context + Company Profile Switcher */}
        {!collapsed ? (
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <div className="flex items-center justify-between">
              <span>Access Level</span>
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200 capitalize">
                {effectiveRole}
              </span>
            </div>

            {/* Multi-Company Dropdown Switcher directly below Access Level */}
            <div className="relative">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 flex items-center justify-between">
                <span>Company Profile</span>
                {companies.length > 1 && (
                  <span className="font-mono text-[10px] text-slate-400">
                    {companies.length} companies
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCompanyDropdownOpen((v) => !v)}
                aria-label="Switch Company Profile"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {company?.passwordProtected ? (
                    isCompanyLocked ? (
                      <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )
                  ) : (
                    <Building2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  )}
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {company?.name || 'MP RCC ERP'}
                  </span>
                </span>
                <ChevronsUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {companyDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setCompanyDropdownOpen(false)}
                  />
                  <div className="absolute bottom-full left-0 right-0 mb-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      Switch Company ({companies.length})
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {companies.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-slate-500">
                          No company profiles found.
                        </div>
                      ) : (
                        companies.map((c) => {
                          const isCurrent = c.orgId === activeOrgId;
                          const isLocked = Boolean(
                            c.passwordProtected && c.passwordHash && !unlockedOrgIds.has(c.orgId)
                          );
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setCompanyDropdownOpen(false);
                                setMobileOpen(false);
                                switchCompany(c);
                              }}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                                isCurrent
                                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium truncate flex items-center gap-1.5">
                                  <span className="truncate">{c.name}</span>
                                  {c.passwordProtected && (
                                    isLocked ? (
                                      <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                                    ) : (
                                      <Unlock className="w-3 h-3 text-emerald-600 shrink-0" />
                                    )
                                  )}
                                </div>
                                {c.gstin && (
                                  <div className="text-[10px] font-mono text-slate-400 truncate">
                                    {c.gstin}
                                  </div>
                                )}
                              </div>
                              {isCurrent && <Check className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                    {isAdmin && (
                      <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                        <button
                          type="button"
                          onClick={() => {
                            setCompanyDropdownOpen(false);
                            setMobileOpen(false);
                            requestCreateCompany();
                          }}
                          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Create New Company</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="p-2 border-t border-slate-200 dark:border-slate-800 flex justify-center shrink-0">
            <button
              type="button"
              title={`Company: ${company?.name || 'MP RCC ERP'} (Expand sidebar to switch)`}
              onClick={() => setCollapsed(false)}
              className="p-2 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Building2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50 truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          {/* Search + FY Selector + Theme + Profile */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Mobile search trigger */}
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen((v) => !v);
                setSearchPopoverOpen(true);
              }}
              aria-label="Search across companies"
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Search className="w-4 h-4" />
            </button>

            <div className="relative hidden md:block w-60 lg:w-80" ref={searchContainerRef}>
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onFocus={() => setSearchPopoverOpen(true)}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setSearchPopoverOpen(true);
                }}
                placeholder="Search any keyword across companies..."
                className="w-full pl-9 pr-8 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchPopoverOpen && globalSearch.trim().length > 0 && (
                <div className="absolute left-0 right-0 sm:right-auto sm:w-[460px] mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {globalSearchResults.totalCount === 0
                        ? `No matches across ${globalSearchResults.searchedCompanies} unlocked ${
                            globalSearchResults.searchedCompanies === 1 ? 'company' : 'companies'
                          }`
                        : `Showing ${globalSearchResults.hits.length} of ${globalSearchResults.totalCount} matches across ${globalSearchResults.searchedCompanies} ${
                            globalSearchResults.searchedCompanies === 1 ? 'company' : 'companies'
                          }`}
                    </span>
                    {loadingSnapshots && (
                      <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Indexing...</span>
                      </span>
                    )}
                  </div>

                  {globalSearchResults.hits.length > 0 ? (
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {globalSearchResults.hits.map((hit) => (
                        <button
                          key={hit.id}
                          type="button"
                          onClick={() => handleSelectSearchHit(hit)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50/70 dark:hover:bg-blue-950/30 transition-colors flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300">
                                {hit.category}
                              </span>
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {hit.title}
                              </span>
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate max-w-[160px]">
                                {hit.companyName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {hit.subtitle}
                            </div>
                          </div>
                          {hit.amountText && (
                            <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                              {hit.amountText}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  ) : (
                    !loadingSnapshots && (
                      <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        No records matched "{globalSearch.trim()}".
                      </div>
                    )
                  )}

                  {lockedOtherCompanies.length > 0 && (
                    <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Locked companies not searched:</span>
                      {lockedOtherCompanies.map((c) => (
                        <button
                          key={c.orgId}
                          type="button"
                          onClick={() => {
                            setSearchPopoverOpen(false);
                            setPendingUnlockCompany(c);
                          }}
                          className="underline font-medium hover:text-amber-950 dark:hover:text-amber-100"
                        >
                          Unlock {c.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <select
              aria-label="Select Financial Year"
              value={selectedFyId}
              onChange={(e) => setSelectedFyId(e.target.value)}
              className="px-2.5 py-1.5 text-xs sm:text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">All Years</option>
              {financialYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  {fy.label}
                </option>
              ))}
            </select>

            {canWrite && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    setUndoOpen((v) => !v);
                  }}
                  title="Undo recent ERP changes (up to 200 changes)"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    undoOpen
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                  {activeUndoableList.length > 0 && (
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {activeUndoableList.length}
                    </span>
                  )}
                </button>

                {undoOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setUndoOpen(false)}
                    />
                    <div className="fixed left-3 right-3 top-[4.25rem] sm:left-auto sm:right-0 sm:top-auto sm:absolute sm:mt-2 sm:w-[460px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                            Undo Change History
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Showing {changeHistory.length} / 200 tracked changes · {activeUndoableList.length} active
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={
                              Boolean(undoingChangeId) ||
                              activeUndoableList.length === 0 ||
                              (Boolean(activeUndoableList[0]) &&
                                requiresAdminForUndo(activeUndoableList[0]) &&
                                realRole !== 'admin')
                            }
                            onClick={() => {
                              const latest = activeUndoableList[0];
                              if (!latest) return;
                              if (
                                latest.action === 'RESTORE' ||
                                (latest.action === 'IMPORT' && latest.ops.length > 5)
                              ) {
                                setConfirmUndoEntry(latest);
                              } else {
                                void undoLatestChange();
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{undoingChangeId ? 'Undoing...' : 'Undo Latest'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setUndoOpen(false)}
                            aria-label="Close undo history"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={undoSearch}
                            onChange={(e) => setUndoSearch(e.target.value)}
                            placeholder="Filter by voucher, party, action, user..."
                            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap select-none">
                          <input
                            type="checkbox"
                            checked={showUndone}
                            onChange={(e) => setShowUndone(e.target.checked)}
                            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          Show undone
                        </label>
                      </div>

                      <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredUndoHistory.length === 0 ? (
                          <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            {changeHistory.length === 0
                              ? 'No tracked changes yet. New entries, edits, deletions, and restores will appear here (up to 200 changes).'
                              : 'No changes match the current filter.'}
                          </div>
                        ) : (
                          filteredUndoHistory.map((entry) => {
                            const adminOnly = requiresAdminForUndo(entry) && realRole !== 'admin';
                            const isBusy = undoingChangeId === entry.id;
                            return (
                              <div
                                key={entry.id}
                                className={`px-4 py-2.5 flex items-start justify-between gap-3 transition-colors ${
                                  entry.undone
                                    ? 'bg-slate-50/70 dark:bg-slate-950/40 opacity-65'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded ${
                                        entry.action === 'DELETE'
                                          ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                          : entry.action === 'CREATE'
                                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                          : entry.action === 'RESTORE'
                                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                          : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                      }`}
                                    >
                                      {entry.action}
                                    </span>
                                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                      {entry.entityType}
                                    </span>
                                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                                      <Clock className="w-3 h-3" />
                                      {formatChangeTimestamp(entry)}
                                    </span>
                                  </div>
                                  <div
                                    className={`text-xs text-slate-800 dark:text-slate-100 break-words ${
                                      entry.undone ? 'line-through' : ''
                                    }`}
                                  >
                                    {entry.summary}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    By {entry.userEmail} · {entry.ops.length}{' '}
                                    {entry.ops.length === 1 ? 'record' : 'records'}
                                    {entry.undone && entry.undoneBy ? ` · Undone by ${entry.undoneBy}` : ''}
                                  </div>
                                </div>

                                <div className="shrink-0 pt-0.5">
                                  {entry.undone ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 rounded-md">
                                      <CheckCircle2 className="w-3 h-3" />
                                      Undone
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={Boolean(undoingChangeId) || adminOnly}
                                      title={
                                        adminOnly
                                          ? 'Admin role required to undo this change'
                                          : 'Revert this change'
                                      }
                                      onClick={() => handleRequestUndo(entry)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 disabled:opacity-50 transition-colors whitespace-nowrap"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>{isBusy ? 'Undoing...' : adminOnly ? 'Admin' : 'Undo'}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {canWrite && (
              <button
                type="button"
                onClick={() => openSettingsTab('backup-import')}
                title={
                  driveSessionActive
                    ? 'Google Drive is connected — click to manage backups'
                    : 'Google Drive is not connected — click to connect Drive backup'
                }
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  driveSessionActive
                    ? 'bg-green-700 hover:bg-green-800 border-green-800 text-white dark:bg-green-700 dark:hover:bg-green-600 dark:border-green-600'
                    : 'drive-disconnected-blink text-white'
                }`}
              >
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {autoBackupStatus === 'backing-up'
                    ? 'Backing up...'
                    : driveSessionActive
                    ? backupSettings?.driveEnabled && backupSettings?.autoBackupOnChange
                      ? 'Drive Auto-Backup'
                      : 'Drive Connected'
                    : backupSettings?.driveEnabled && backupSettings?.autoBackupOnChange
                    ? 'Reconnect Drive'
                    : 'Drive Backup'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle dark mode"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Theme & App Colour Selector Menu */}
            <div className="relative" ref={themeContainerRef}>
              <button
                type="button"
                onClick={() => {
                  setUndoOpen(false);
                  setProfileOpen(false);
                  setThemeOpen((v) => !v);
                }}
                aria-label="Change app theme and colour"
                title="Change app theme & colour"
                className={`p-2 rounded-lg border transition-colors flex items-center gap-1.5 ${
                  themeOpen
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Palette className="w-4 h-4" />
                <span className="w-2.5 h-2.5 rounded-full bg-blue-700 ring-1 ring-slate-300 dark:ring-slate-600 shrink-0" />
              </button>

              {themeOpen && (
                <div className="fixed left-3 right-3 top-[4.25rem] sm:left-auto sm:right-0 sm:top-auto sm:absolute sm:mt-2 sm:w-[350px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                        Theme &amp; Colour
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Choose a preset theme, any custom colour, or Default
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        resetAppTheme();
                        toast('App colour reset to Default Blue.');
                      }}
                      disabled={appTheme.preset === 'default'}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      Set Default
                    </button>
                  </div>

                  <div className="p-3.5 space-y-4 max-h-[75vh] overflow-y-auto">
                    {/* Pre-added Themes */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Pre-Added Themes
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {THEME_PRESETS.map((preset) => {
                          const active = appTheme.preset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setAppThemePreset(preset.id)}
                              className={`p-2 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                                active
                                  ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40'
                                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="flex items-center -space-x-1 shrink-0">
                                  <span
                                    className={`w-4 h-4 rounded-full border border-white dark:border-slate-900 ${preset.swatchClass}`}
                                  />
                                  <span
                                    className={`w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-700 ${preset.secondarySwatchClass}`}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {preset.name}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                    {preset.subtitle}
                                  </div>
                                </div>
                              </div>
                              {active && <Check className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Choose Any Custom Colour */}
                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Custom Colour (Any Colour)
                        </span>
                        {appTheme.preset === 'custom' && (
                          <span className="text-[10px] font-mono text-blue-700 dark:text-blue-400 font-medium">
                            Custom Active
                          </span>
                        )}
                      </div>

                      {/* Quick Colour Dots */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {QUICK_COLOR_SWATCHES.map((sw) => {
                          const isSelected =
                            appTheme.preset === 'custom' &&
                            appTheme.customHex.toLowerCase() === sw.hex.toLowerCase();
                          return (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.label}
                              aria-label={`Use ${sw.label}`}
                              onClick={() => setCustomThemeColor(sw.hex)}
                              className={`w-6 h-6 rounded-full ${sw.swatchClass} transition-transform hover:scale-110 flex items-center justify-center ${
                                isSelected
                                  ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900'
                                  : 'ring-1 ring-black/15'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 text-white" />}
                            </button>
                          );
                        })}
                      </div>

                      {/* Full Spectrum Picker + Hex Input */}
                      <div className="flex items-center gap-2 pt-1">
                        <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0">
                          <input
                            type="color"
                            aria-label="Pick any custom colour"
                            value={appTheme.customHex}
                            onChange={(e) => setCustomThemeColor(e.target.value)}
                            className="w-6 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span>Pick Colour</span>
                        </label>
                        <input
                          type="text"
                          value={hexDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHexDraft(val);
                            const valid = normalizeHex(val);
                            if (valid) setCustomThemeColor(valid);
                          }}
                          placeholder="#1d4ed8"
                          aria-label="Custom hex colour code"
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    {/* Light / Dark Appearance Mode */}
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Appearance
                      </span>
                      <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            if (darkMode) toggleDarkMode();
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                            !darkMode
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-200'
                          }`}
                        >
                          <Sun className="w-3 h-3" />
                          <span>Light</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!darkMode) toggleDarkMode();
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                            darkMode
                              ? 'bg-slate-800 text-slate-100 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Moon className="w-3 h-3" />
                          <span>Dark</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUndoOpen(false);
                  setThemeOpen(false);
                  setProfileOpen((v) => !v);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="w-6 h-6 rounded-md bg-blue-700 text-white text-xs font-semibold flex items-center justify-center">
                  {(firebaseUser?.displayName || firebaseUser?.email || 'U').slice(0, 1).toUpperCase()}
                </div>
                <span className="hidden sm:inline text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[110px] truncate">
                  {firebaseUser?.displayName || firebaseUser?.email?.split('@')[0]}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-3 z-50">
                  <div className="pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {firebaseUser?.displayName || 'User'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {firebaseUser?.email}
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Role: <span className="font-mono font-semibold capitalize">{effectiveRole}</span>
                    </div>
                  </div>

                  {realRole === 'admin' && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Preview Role View
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {(['admin', 'accountant', 'viewer'] as UserRole[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setPreviewRole(r === 'admin' ? null : r)}
                            className={`px-2 py-1 text-xs rounded-md capitalize transition-colors ${
                              effectiveRole === r
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {realRole === 'admin' && (
                    <div className="pt-1 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          openSettingsTab('users-fy');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Share Access (Email IDs)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          openSettingsTab('backup-import');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>Google Drive Backup</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Cross-Company Search Drawer */}
        {mobileSearchOpen && (
          <div className="no-print md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 space-y-2 z-30">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search any keyword across companies..."
                className="w-full pl-9 pr-16 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => setGlobalSearch('')}
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen(false)}
                  className="px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
            {globalSearch.trim().length > 0 && (
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {globalSearchResults.hits.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-slate-500">
                    {loadingSnapshots
                      ? 'Searching across companies...'
                      : `No matches found for "${globalSearch.trim()}".`}
                  </div>
                ) : (
                  globalSearchResults.hits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => handleSelectSearchHit(hit)}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          [{hit.category}] {hit.title} · {hit.companyName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{hit.subtitle}</div>
                      </div>
                      {hit.amountText && (
                        <span className="text-xs font-mono font-semibold shrink-0">{hit.amountText}</span>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Data Error Banner */}
        {dataError && (
          <div className="no-print mx-4 lg:mx-6 mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center justify-between gap-4 text-xs text-red-700 dark:text-red-300">
            <span className="truncate">{dataError}</span>
            <button
              type="button"
              onClick={() => refreshData({ skipAutoBackup: true })}
              className="px-3 py-1 rounded bg-red-600 text-white font-medium whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {/* Read-only Role Banner */}
        {effectiveRole === 'viewer' && (
          <div className="no-print mx-4 lg:mx-6 mt-4 px-4 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between">
            <span>Read-only Viewer mode is active. Creating, editing, and deleting entries is disabled.</span>
            {previewRole && (
              <button
                type="button"
                onClick={() => setPreviewRole(null)}
                className="font-medium underline ml-3 whitespace-nowrap"
              >
                Return to Admin
              </button>
            )}
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {loadingData && !company ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
                ))}
              </div>
              <div className="h-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
            </div>
          ) : isCompanyLocked && company ? (
            <div className="min-h-[60vh] flex items-center justify-center p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!gatePassword.trim()) {
                    setGateError('Enter the company password.');
                    return;
                  }
                  setUnlockingBusy(true);
                  setGateError(null);
                  try {
                    const ok = await unlockCompany(company, gatePassword);
                    if (!ok) {
                      setGateError('Incorrect password for this company profile.');
                    }
                  } finally {
                    setUnlockingBusy(false);
                  }
                }}
                className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {company.name} is Locked
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Enter the company password to access vouchers, ledgers, and masters.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-500">Company Password</label>
                  <div className="relative">
                    <input
                      type={gateShowPass ? 'text' : 'password'}
                      autoFocus
                      value={gatePassword}
                      onChange={(e) => {
                        setGatePassword(e.target.value);
                        setGateError(null);
                      }}
                      placeholder="Enter password..."
                      className="w-full pl-3 pr-10 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => setGateShowPass((v) => !v)}
                      aria-label={gateShowPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {gateShowPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {gateError && <p className="text-xs text-red-600 dark:text-red-400">{gateError}</p>}
                </div>

                <button
                  type="submit"
                  disabled={unlockingBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>{unlockingBusy ? 'Verifying...' : 'Unlock Company'}</span>
                </button>

                {companies.length > 1 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] font-medium text-slate-500">Or switch to another company:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {companies
                        .filter((c) => c.orgId !== activeOrgId)
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => switchCompany(c)}
                            className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                          >
                            {c.passwordProtected && !unlockedOrgIds.has(c.orgId) && (
                              <Lock className="w-3 h-3 text-amber-600" />
                            )}
                            <span>{c.name}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </form>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Toast Notifications */}
      <div className="no-print fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-[calc(100vw-2rem)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg border text-xs font-medium shadow-sm break-words ${
              t.type === 'error'
                ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                : t.type === 'info'
                ? 'bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                : 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Bulk Undo Confirmation Modal */}
      <ConfirmModal
        open={Boolean(confirmUndoEntry)}
        title="Confirm Bulk Undo"
        message={`This will revert ${confirmUndoEntry?.ops.length || 0} record changes from "${confirmUndoEntry?.summary || ''}". Continue?`}
        confirmLabel="Confirm Undo"
        danger={false}
        busy={Boolean(undoingChangeId)}
        onConfirm={async () => {
          if (!confirmUndoEntry) return;
          const entry = confirmUndoEntry;
          setConfirmUndoEntry(null);
          await undoChange(entry);
        }}
        onCancel={() => setConfirmUndoEntry(null)}
      />

      {/* Unlock Password-Protected Company Modal */}
      {pendingUnlockCompany && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!modalPassword.trim()) {
                setModalError('Enter the company password.');
                return;
              }
              setUnlockingBusy(true);
              setModalError(null);
              try {
                const ok = await unlockCompany(pendingUnlockCompany, modalPassword);
                if (!ok) {
                  setModalError('Incorrect password. Please try again.');
                }
              } finally {
                setUnlockingBusy(false);
              }
            }}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Unlock {pendingUnlockCompany.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    This company profile is protected by a password.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingUnlockCompany(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-500">Password</label>
              <div className="relative">
                <input
                  type={modalShowPass ? 'text' : 'password'}
                  autoFocus
                  value={modalPassword}
                  onChange={(e) => {
                    setModalPassword(e.target.value);
                    setModalError(null);
                  }}
                  placeholder="Enter company password..."
                  className="w-full pl-3 pr-10 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setModalShowPass((v) => !v)}
                  aria-label={modalShowPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {modalShowPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {modalError && <p className="text-xs text-red-600 dark:text-red-400">{modalError}</p>}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={unlockingBusy}
                onClick={() => setPendingUnlockCompany(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={unlockingBusy}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white flex items-center gap-1.5"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{unlockingBusy ? 'Unlocking...' : 'Unlock & Switch'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// Keep unused imports check clean if needed
export { Wallet };
