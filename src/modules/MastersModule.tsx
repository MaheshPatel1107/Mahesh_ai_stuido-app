import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Download,
  Edit2,
  Lock,
  Plus,
  Search,
  Share2,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  copyMasterRecordsToCompanies,
  deleteMasterRecord,
  fetchMastersForOrg,
  MasterCopyRequestItem,
  OrgMastersDataset,
  saveMasterRecord,
  saveMasterRecordToCompanies,
  ShareableMasterCollection,
} from '../services/accountingEngine';
import {
  CompanyProfile,
  Customer,
  DrCr,
  ExpenseClassification,
  ExpenseHead,
  Item,
  ItemType,
  Project,
  ProjectStatus,
  Supplier,
} from '../types/erp';
import {
  formatDateDDMMYYYY,
  formatINR,
  todayISO,
  verifyCompanyPassword,
} from '../utils/format';
import { ConfirmModal } from '../components/ConfirmModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

type MasterTab = ShareableMasterCollection;
type TransferCategoryFilter = 'all' | ShareableMasterCollection;

const MASTER_TAB_LABELS: Record<ShareableMasterCollection, string> = {
  customers: 'Customers',
  suppliers: 'Suppliers',
  projects: 'Projects / Sites',
  expense_heads: 'Expense Heads',
  items: 'Items',
};

export const MastersModule: React.FC = () => {
  const {
    companies,
    activeOrgId,
    company,
    unlockedOrgIds,
    markCompanyUnlocked,
    customers,
    suppliers,
    projects,
    expenseHeads,
    items,
    globalSearch,
    canWrite,
    isAdmin,
    actor,
    refreshData,
    toast,
    mastersTab,
    setMastersTab,
  } = useERP();

  const tab = mastersTab;
  const setTab = setMastersTab;
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ col: MasterTab; id: string; label: string } | null>(null);

  // Table multi-select state (for quick Share Selected)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  // Multi-company selector inside Add/Edit Modal
  const [targetCompanyOrgIds, setTargetCompanyOrgIds] = useState<string[]>([activeOrgId]);
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const companyDropdownRef = useRef<HTMLDivElement>(null);
  const [inlineUnlockOrgId, setInlineUnlockOrgId] = useState<string | null>(null);
  const [inlineUnlockPwd, setInlineUnlockPwd] = useState('');
  const [inlineUnlockErr, setInlineUnlockErr] = useState('');
  const [inlineUnlockBusy, setInlineUnlockBusy] = useState(false);

  // Share / Bring Masters Modal state
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferMode, setTransferMode] = useState<'share' | 'bring'>('share');
  const [transferCategory, setTransferCategory] = useState<TransferCategoryFilter>('all');
  const [transferSearch, setTransferSearch] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [transferBusy, setTransferBusy] = useState(false);

  // Share mode state
  const [shareSelectedKeys, setShareSelectedKeys] = useState<Set<string>>(() => new Set());
  const [shareTargetOrgIds, setShareTargetOrgIds] = useState<string[]>([]);
  const [shareTargetDropdownOpen, setShareTargetDropdownOpen] = useState(false);

  // Bring mode state
  const [bringSourceOrgId, setBringSourceOrgId] = useState<string>('');
  const [bringSourceData, setBringSourceData] = useState<OrgMastersDataset | null>(null);
  const [bringLoading, setBringLoading] = useState(false);
  const [bringSelectedKeys, setBringSelectedKeys] = useState<Set<string>>(() => new Set());
  const [bringUnlockPwd, setBringUnlockPwd] = useState('');
  const [bringUnlockErr, setBringUnlockErr] = useState('');
  const [bringUnlockBusy, setBringUnlockBusy] = useState(false);

  // Common / Tab specific form fields
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState(0);
  const [openingBalanceType, setOpeningBalanceType] = useState<DrCr>('Dr');
  const [category, setCategory] = useState('');
  const [creditDays, setCreditDays] = useState(30);

  // Project fields
  const [code, setCode] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [location, setLocation] = useState('');
  const [contractValue, setContractValue] = useState(0);
  const [startDate, setStartDate] = useState(todayISO());
  const [status, setStatus] = useState<ProjectStatus>('Active');

  // Expense Head
  const [classification, setClassification] = useState<ExpenseClassification>('Direct');

  // Item
  const [itemType, setItemType] = useState<ItemType>('Work');
  const [unit, setUnit] = useState('sqft');
  const [defaultRate, setDefaultRate] = useState(0);
  const [gstPercent, setGstPercent] = useState(18);
  const [hsnSac, setHsnSac] = useState('');

  const otherCompanies = useMemo(
    () => companies.filter((c) => c.orgId !== activeOrgId),
    [companies, activeOrgId]
  );

  // Clear row selection when switching tab or active company
  useEffect(() => {
    setSelectedIds(new Set());
  }, [tab, activeOrgId]);

  // Close Add/Edit modal company dropdown on outside click
  useEffect(() => {
    if (!companyDropdownOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (companyDropdownRef.current && !companyDropdownRef.current.contains(e.target as Node)) {
        setCompanyDropdownOpen(false);
        setInlineUnlockOrgId(null);
        setInlineUnlockPwd('');
        setInlineUnlockErr('');
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [companyDropdownOpen]);

  const isOrgLockedForAccess = (c: CompanyProfile) =>
    Boolean(c.passwordProtected && c.passwordHash && !unlockedOrgIds.has(c.orgId));

  const resetForm = () => {
    setEditingId(null);
    setTargetCompanyOrgIds([activeOrgId]);
    setCompanyDropdownOpen(false);
    setInlineUnlockOrgId(null);
    setInlineUnlockPwd('');
    setInlineUnlockErr('');
    setName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setGstin('');
    setAddress('');
    setOpeningBalance(0);
    setOpeningBalanceType(tab === 'suppliers' ? 'Cr' : 'Dr');
    setCategory('Material Vendor');
    setCreditDays(30);
    setCode(`PRJ-${String(projects.length + 1).padStart(2, '0')}`);
    setCustomerId(customers[0]?.id || '');
    setLocation('');
    setContractValue(0);
    setStartDate(todayISO());
    setStatus('Active');
    setClassification('Direct');
    setItemType('Work');
    setUnit('sqft');
    setDefaultRate(0);
    setGstPercent(18);
    setHsnSac('');
  };

  const openCreate = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditCustomer = (c: Customer) => {
    resetForm();
    setEditingId(c.id);
    setName(c.name);
    setContactPerson(c.contactPerson || '');
    setPhone(c.phone || '');
    setEmail(c.email || '');
    setGstin(c.gstin || '');
    setAddress(c.address || '');
    setOpeningBalance(c.openingBalance);
    setOpeningBalanceType(c.openingBalanceType);
    setCreditDays(c.creditDays ?? 30);
    setShowModal(true);
  };

  const openEditSupplier = (s: Supplier) => {
    resetForm();
    setEditingId(s.id);
    setName(s.name);
    setCategory(s.category || '');
    setContactPerson(s.contactPerson || '');
    setPhone(s.phone || '');
    setEmail(s.email || '');
    setGstin(s.gstin || '');
    setAddress(s.address || '');
    setOpeningBalance(s.openingBalance);
    setOpeningBalanceType(s.openingBalanceType);
    setShowModal(true);
  };

  const openEditProject = (p: Project) => {
    resetForm();
    setEditingId(p.id);
    setCode(p.code);
    setName(p.name);
    setCustomerId(p.customerId || '');
    setLocation(p.location || '');
    setContractValue(p.contractValue || 0);
    setStartDate(p.startDate || '');
    setStatus(p.status);
    setShowModal(true);
  };

  const openEditHead = (h: ExpenseHead) => {
    resetForm();
    setEditingId(h.id);
    setName(h.name);
    setClassification(h.classification);
    setShowModal(true);
  };

  const openEditItem = (it: Item) => {
    resetForm();
    setEditingId(it.id);
    setName(it.name);
    setItemType(it.type);
    setUnit(it.unit);
    setDefaultRate(it.defaultRate);
    setGstPercent(it.gstPercent);
    setHsnSac(it.hsnSac || '');
    setShowModal(true);
  };

  const handleToggleTargetCompany = (comp: CompanyProfile) => {
    const isSelected = targetCompanyOrgIds.includes(comp.orgId);
    if (!isSelected && isOrgLockedForAccess(comp)) {
      setInlineUnlockOrgId(comp.orgId);
      setInlineUnlockPwd('');
      setInlineUnlockErr('');
      return;
    }

    setTargetCompanyOrgIds((prev) => {
      if (isSelected) {
        if (prev.length === 1 && comp.orgId === activeOrgId) return prev;
        const next = prev.filter((id) => id !== comp.orgId);
        return next.length > 0 ? next : [activeOrgId];
      }
      return [...prev, comp.orgId];
    });
  };

  const handleInlineUnlockCompany = async (comp: CompanyProfile, addAfterUnlock: 'modal' | 'share') => {
    if (!inlineUnlockPwd) {
      setInlineUnlockErr('Enter company password.');
      return;
    }
    setInlineUnlockBusy(true);
    setInlineUnlockErr('');
    try {
      const ok = comp.passwordHash ? await verifyCompanyPassword(inlineUnlockPwd, comp.passwordHash) : true;
      if (!ok) {
        setInlineUnlockErr('Incorrect password.');
        return;
      }
      markCompanyUnlocked(comp.orgId, false);
      if (addAfterUnlock === 'modal') {
        setTargetCompanyOrgIds((prev) => (prev.includes(comp.orgId) ? prev : [...prev, comp.orgId]));
      } else {
        setShareTargetOrgIds((prev) => (prev.includes(comp.orgId) ? prev : [...prev, comp.orgId]));
      }
      setInlineUnlockOrgId(null);
      setInlineUnlockPwd('');
      toast(`${comp.name} unlocked for master sharing.`);
    } finally {
      setInlineUnlockBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canWrite) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown> = {};
      if (tab === 'customers') {
        payload = {
          name: name.trim(),
          contactPerson: contactPerson.trim(),
          phone: phone.trim(),
          email: email.trim(),
          gstin: gstin.trim().toUpperCase(),
          address: address.trim(),
          openingBalance: Number(openingBalance) || 0,
          openingBalanceType,
          creditDays: Number(creditDays) || 30,
          isActive: true,
        };
      } else if (tab === 'suppliers') {
        payload = {
          name: name.trim(),
          category: category.trim(),
          contactPerson: contactPerson.trim(),
          phone: phone.trim(),
          email: email.trim(),
          gstin: gstin.trim().toUpperCase(),
          address: address.trim(),
          openingBalance: Number(openingBalance) || 0,
          openingBalanceType,
          isActive: true,
        };
      } else if (tab === 'projects') {
        payload = {
          code: code.trim(),
          name: name.trim(),
          customerId: customerId || '',
          location: location.trim(),
          contractValue: Number(contractValue) || 0,
          startDate: startDate || '',
          status,
        };
      } else if (tab === 'expense_heads') {
        payload = {
          name: name.trim(),
          classification,
          isActive: true,
        };
      } else {
        payload = {
          name: name.trim(),
          type: itemType,
          unit: unit.trim(),
          defaultRate: Number(defaultRate) || 0,
          gstPercent: Number(gstPercent) || 0,
          hsnSac: hsnSac.trim(),
          isActive: true,
        };
      }

      const projectCustomerName =
        tab === 'projects' && customerId
          ? customers.find((c) => c.id === customerId)?.name || ''
          : '';

      if (editingId) {
        await saveMasterRecord(tab, editingId, payload, actor, name.trim());
        const extraOrgs = targetCompanyOrgIds.filter((id) => id !== activeOrgId);
        if (extraOrgs.length > 0) {
          const res = await copyMasterRecordsToCompanies(
            [{ collection: tab, record: payload, sourceCustomerName: projectCustomerName }],
            extraOrgs,
            actor,
            { skipDuplicates: true }
          );
          await refreshData();
          setShowModal(false);
          toast(
            `Updated in current company. Also copied to ${res.copiedCount} company(s)${
              res.skippedCount > 0 ? ` (${res.skippedCount} duplicate skipped)` : ''
            }.`
          );
        } else {
          await refreshData();
          setShowModal(false);
          toast('Master record updated.');
        }
      } else {
        const chosenOrgs = targetCompanyOrgIds.length > 0 ? targetCompanyOrgIds : [activeOrgId];
        if (chosenOrgs.length === 1 && chosenOrgs[0] === activeOrgId) {
          await saveMasterRecord(tab, undefined, payload, actor, name.trim());
        } else {
          await saveMasterRecordToCompanies(tab, payload, chosenOrgs, actor, name.trim(), {
            projectCustomerName,
          });
        }
        await refreshData();
        setShowModal(false);
        toast(
          chosenOrgs.length > 1
            ? `Master record created across ${chosenOrgs.length} company profiles.`
            : chosenOrgs[0] !== activeOrgId
              ? 'Master record created in selected company profile.'
              : 'Master record created.'
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save record', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !actor) return;
    setSaving(true);
    try {
      await deleteMasterRecord(deleteTarget.col, deleteTarget.id, deleteTarget.label, actor);
      await refreshData();
      setDeleteTarget(null);
      toast('Master record deleted.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete record', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ============================================================================
  // SHARE / BRING MASTERS LOGIC
  // ============================================================================
  const makeEntryKey = (col: ShareableMasterCollection, id: string) => `${col}:${id}`;

  const currentOrgDataset: OrgMastersDataset = useMemo(
    () => ({
      customers,
      suppliers,
      projects,
      items,
      expense_heads: expenseHeads,
    }),
    [customers, suppliers, projects, items, expenseHeads]
  );

  const loadSourceMasters = async (sourceOrgId: string) => {
    if (!sourceOrgId) {
      setBringSourceData(null);
      return;
    }
    const sourceComp = companies.find((c) => c.orgId === sourceOrgId);
    if (sourceComp && isOrgLockedForAccess(sourceComp)) {
      setBringSourceData(null);
      return;
    }
    setBringLoading(true);
    try {
      const ds = await fetchMastersForOrg(sourceOrgId);
      setBringSourceData(ds);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load masters from selected company', 'error');
      setBringSourceData(null);
    } finally {
      setBringLoading(false);
    }
  };

  const openTransferModal = (initialMode: 'share' | 'bring', prefillFromSelection = false) => {
    setTransferMode(initialMode);
    setTransferCategory(prefillFromSelection ? tab : 'all');
    setTransferSearch('');
    setSkipDuplicates(true);
    setInlineUnlockOrgId(null);
    setInlineUnlockPwd('');
    setInlineUnlockErr('');
    setShareTargetDropdownOpen(false);

    // Prefill selected items if opened via "Share Selected"
    const initialShareKeys = new Set<string>();
    if (prefillFromSelection && selectedIds.size > 0) {
      selectedIds.forEach((id) => initialShareKeys.add(makeEntryKey(tab, id)));
    }
    setShareSelectedKeys(initialShareKeys);

    // Pre-select unlocked other companies or first unlocked other company
    const firstUnlocked = otherCompanies.find((c) => !isOrgLockedForAccess(c));
    setShareTargetOrgIds(firstUnlocked ? [firstUnlocked.orgId] : []);

    // Bring source initialization
    const defaultSource = otherCompanies[0]?.orgId || '';
    setBringSourceOrgId(defaultSource);
    setBringSelectedKeys(new Set());
    setBringUnlockPwd('');
    setBringUnlockErr('');
    setBringSourceData(null);

    setShowTransferModal(true);
    if (defaultSource) {
      void loadSourceMasters(defaultSource);
    }
  };

  const handleSelectBringSource = (newSourceOrgId: string) => {
    setBringSourceOrgId(newSourceOrgId);
    setBringSelectedKeys(new Set());
    setBringUnlockPwd('');
    setBringUnlockErr('');
    setBringSourceData(null);
    if (newSourceOrgId) {
      void loadSourceMasters(newSourceOrgId);
    }
  };

  const handleUnlockBringSource = async (e: React.FormEvent) => {
    e.preventDefault();
    const sourceComp = companies.find((c) => c.orgId === bringSourceOrgId);
    if (!sourceComp) return;
    if (!bringUnlockPwd) {
      setBringUnlockErr('Please enter the company password.');
      return;
    }
    setBringUnlockBusy(true);
    setBringUnlockErr('');
    try {
      const ok = sourceComp.passwordHash
        ? await verifyCompanyPassword(bringUnlockPwd, sourceComp.passwordHash)
        : true;
      if (!ok) {
        setBringUnlockErr('Incorrect password for this company.');
        return;
      }
      markCompanyUnlocked(sourceComp.orgId, false);
      setBringUnlockPwd('');
      setBringLoading(true);
      const ds = await fetchMastersForOrg(sourceComp.orgId);
      setBringSourceData(ds);
      toast(`${sourceComp.name} unlocked.`);
    } catch (err) {
      setBringUnlockErr(err instanceof Error ? err.message : 'Failed to unlock company.');
    } finally {
      setBringUnlockBusy(false);
      setBringLoading(false);
    }
  };

  const flattenDataset = (
    ds: OrgMastersDataset | null,
    catFilter: TransferCategoryFilter,
    qText: string
  ): Array<{
    key: string;
    col: ShareableMasterCollection;
    id: string;
    title: string;
    subtitle: string;
    record: Record<string, unknown>;
    sourceCustomerName?: string;
  }> => {
    if (!ds) return [];
    const custMap = new Map(ds.customers.map((c) => [c.id, c.name]));
    const term = qText.trim().toLowerCase();
    const list: Array<{
      key: string;
      col: ShareableMasterCollection;
      id: string;
      title: string;
      subtitle: string;
      record: Record<string, unknown>;
      sourceCustomerName?: string;
    }> = [];

    const includeCol = (c: ShareableMasterCollection) => catFilter === 'all' || catFilter === c;

    if (includeCol('customers')) {
      for (const c of ds.customers) {
        if (term && !c.name.toLowerCase().includes(term) && !(c.gstin || '').toLowerCase().includes(term)) continue;
        list.push({
          key: makeEntryKey('customers', c.id),
          col: 'customers',
          id: c.id,
          title: c.name,
          subtitle: [c.phone, c.gstin, c.address].filter(Boolean).join(' · ') || 'Customer',
          record: c as unknown as Record<string, unknown>,
        });
      }
    }
    if (includeCol('suppliers')) {
      for (const s of ds.suppliers) {
        if (term && !s.name.toLowerCase().includes(term) && !(s.category || '').toLowerCase().includes(term)) continue;
        list.push({
          key: makeEntryKey('suppliers', s.id),
          col: 'suppliers',
          id: s.id,
          title: s.name,
          subtitle: [s.category, s.phone, s.gstin].filter(Boolean).join(' · ') || 'Supplier',
          record: s as unknown as Record<string, unknown>,
        });
      }
    }
    if (includeCol('projects')) {
      for (const p of ds.projects) {
        if (term && !p.name.toLowerCase().includes(term) && !p.code.toLowerCase().includes(term)) continue;
        const custName = p.customerId ? custMap.get(p.customerId) || '' : '';
        list.push({
          key: makeEntryKey('projects', p.id),
          col: 'projects',
          id: p.id,
          title: `${p.code} — ${p.name}`,
          subtitle: [custName, p.location, p.status].filter(Boolean).join(' · ') || 'Project',
          record: p as unknown as Record<string, unknown>,
          sourceCustomerName: custName,
        });
      }
    }
    if (includeCol('expense_heads')) {
      for (const h of ds.expense_heads) {
        if (term && !h.name.toLowerCase().includes(term)) continue;
        list.push({
          key: makeEntryKey('expense_heads', h.id),
          col: 'expense_heads',
          id: h.id,
          title: h.name,
          subtitle: `${h.classification} Cost`,
          record: h as unknown as Record<string, unknown>,
        });
      }
    }
    if (includeCol('items')) {
      for (const it of ds.items) {
        if (term && !it.name.toLowerCase().includes(term) && !it.type.toLowerCase().includes(term)) continue;
        list.push({
          key: makeEntryKey('items', it.id),
          col: 'items',
          id: it.id,
          title: it.name,
          subtitle: `${it.type} · ${it.unit} · ${formatINR(it.defaultRate)} (${it.gstPercent}% GST)`,
          record: it as unknown as Record<string, unknown>,
        });
      }
    }

    return list;
  };

  const shareList = useMemo(
    () => flattenDataset(currentOrgDataset, transferCategory, transferSearch),
    [currentOrgDataset, transferCategory, transferSearch]
  );

  const bringList = useMemo(
    () => flattenDataset(bringSourceData, transferCategory, transferSearch),
    [bringSourceData, transferCategory, transferSearch]
  );

  const handleExecuteShare = async () => {
    if (!actor || !canWrite) return;
    if (shareSelectedKeys.size === 0) {
      toast('Select at least one master entry to share.', 'error');
      return;
    }
    if (shareTargetOrgIds.length === 0) {
      toast('Select at least one target company profile.', 'error');
      return;
    }

    const allSource = flattenDataset(currentOrgDataset, 'all', '');
    const reqItems: MasterCopyRequestItem[] = allSource
      .filter((entry) => shareSelectedKeys.has(entry.key))
      .map((entry) => ({
        collection: entry.col,
        record: entry.record,
        sourceCustomerName: entry.sourceCustomerName,
      }));

    setTransferBusy(true);
    try {
      const res = await copyMasterRecordsToCompanies(reqItems, shareTargetOrgIds, actor, {
        skipDuplicates,
      });
      setShowTransferModal(false);
      setSelectedIds(new Set());
      toast(
        `Shared ${res.copiedCount} master entry(s) to ${shareTargetOrgIds.length} company profile(s)${
          res.skippedCount > 0 ? ` (${res.skippedCount} duplicate skipped)` : ''
        }.`
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to share master entries', 'error');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleExecuteBring = async () => {
    if (!actor || !canWrite || !bringSourceData) return;
    if (bringSelectedKeys.size === 0) {
      toast('Select at least one master entry to bring into this company.', 'error');
      return;
    }

    const allSource = flattenDataset(bringSourceData, 'all', '');
    const reqItems: MasterCopyRequestItem[] = allSource
      .filter((entry) => bringSelectedKeys.has(entry.key))
      .map((entry) => ({
        collection: entry.col,
        record: entry.record,
        sourceCustomerName: entry.sourceCustomerName,
      }));

    setTransferBusy(true);
    try {
      const res = await copyMasterRecordsToCompanies(reqItems, [activeOrgId], actor, {
        skipDuplicates,
      });
      await refreshData();
      setShowTransferModal(false);
      toast(
        `Brought ${res.copiedCount} master entry(s) into ${company?.name || 'current company'}${
          res.skippedCount > 0 ? ` (${res.skippedCount} duplicate skipped)` : ''
        }.`
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to bring master entries', 'error');
    } finally {
      setTransferBusy(false);
    }
  };

  const q = (search || globalSearch).trim().toLowerCase();

  const filteredCustomers = useMemo(
    () => customers.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q)),
    [customers, q]
  );
  const filteredSuppliers = useMemo(
    () => suppliers.filter((s) => !q || s.name.toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q)),
    [suppliers, q]
  );
  const filteredProjects = useMemo(
    () => projects.filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)),
    [projects, q]
  );
  const filteredHeads = useMemo(
    () => expenseHeads.filter((h) => !q || h.name.toLowerCase().includes(q)),
    [expenseHeads, q]
  );
  const filteredItems = useMemo(
    () => items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.type.toLowerCase().includes(q)),
    [items, q]
  );

  const visibleRowIds = useMemo(() => {
    if (tab === 'customers') return filteredCustomers.map((c) => c.id);
    if (tab === 'suppliers') return filteredSuppliers.map((s) => s.id);
    if (tab === 'projects') return filteredProjects.map((p) => p.id);
    if (tab === 'expense_heads') return filteredHeads.map((h) => h.id);
    return filteredItems.map((i) => i.id);
  }, [tab, filteredCustomers, filteredSuppliers, filteredProjects, filteredHeads, filteredItems]);

  const allVisibleSelected =
    visibleRowIds.length > 0 && visibleRowIds.every((id) => selectedIds.has(id));

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleRowIds.forEach((id) => next.delete(id));
      } else {
        visibleRowIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedCompaniesSummary = useMemo(() => {
    if (targetCompanyOrgIds.length === 1 && targetCompanyOrgIds[0] === activeOrgId) {
      return `Current Company Only (${company?.name || 'Default'})`;
    }
    if (targetCompanyOrgIds.length === companies.length && companies.length > 1) {
      return `All ${companies.length} Companies`;
    }
    const names = targetCompanyOrgIds
      .map((orgId) => companies.find((c) => c.orgId === orgId)?.name || orgId)
      .slice(0, 2);
    return targetCompanyOrgIds.length <= 2
      ? names.join(', ')
      : `${names.join(', ')} +${targetCompanyOrgIds.length - 2} more`;
  }, [targetCompanyOrgIds, activeOrgId, company?.name, companies]);

  const bringSourceCompany = companies.find((c) => c.orgId === bringSourceOrgId) || null;
  const bringSourceLocked = Boolean(bringSourceCompany && isOrgLockedForAccess(bringSourceCompany));

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
          {[
            { id: 'customers' as const, label: `Customers (${customers.length})` },
            { id: 'suppliers' as const, label: `Suppliers (${suppliers.length})` },
            { id: 'projects' as const, label: `Projects / Sites (${projects.length})` },
            { id: 'expense_heads' as const, label: `Expense Heads (${expenseHeads.length})` },
            { id: 'items' as const, label: `Items (${items.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter list..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {canWrite && companies.length > 1 && selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => openTransferModal('share', true)}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" /> Share Selected ({selectedIds.size})
            </button>
          )}

          {canWrite && companies.length > 1 && (
            <button
              type="button"
              onClick={() => openTransferModal('bring', false)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
              title="Bring masters from another company or share masters to multiple companies"
            >
              <ArrowLeftRight className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Share / Bring Masters
            </button>
          )}

          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Add New
            </button>
          )}
        </div>
      </div>

      {/* Master Tables */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'customers' && (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  {canWrite && companies.length > 1 && (
                    <th className="pl-4 pr-2 py-3 w-8 text-left">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all customers"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left font-medium">Customer Name</th>
                  <th className="px-4 py-3 text-left font-medium">Contact · Phone</th>
                  <th className="px-4 py-3 text-left font-medium">GSTIN</th>
                  <th className="px-4 py-3 text-right font-medium">Opening Bal</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {canWrite && companies.length > 1 && (
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(c.id)}
                          onChange={() => toggleSelectRow(c.id)}
                          aria-label={`Select ${c.name}`}
                          className="rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.address}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{c.contactPerson || '—'} · <span className="font-mono">{c.phone || '—'}</span></td>
                    <td className="px-4 py-3 font-mono text-xs">{c.gstin || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(c.openingBalance)} {c.openingBalanceType}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => openEditCustomer(c)} className="p-1.5 text-blue-700 dark:text-blue-400"><Edit2 className="w-4 h-4" /></button>
                          {isAdmin && <button type="button" onClick={() => setDeleteTarget({ col: 'customers', id: c.id, label: c.name })} className="p-1.5 text-red-600"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'suppliers' && (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  {canWrite && companies.length > 1 && (
                    <th className="pl-4 pr-2 py-3 w-8 text-left">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all suppliers"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left font-medium">Supplier Name</th>
                  <th className="px-4 py-3 text-left font-medium">Category</th>
                  <th className="px-4 py-3 text-left font-medium">Phone · GSTIN</th>
                  <th className="px-4 py-3 text-right font-medium">Opening Bal</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSuppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {canWrite && companies.length > 1 && (
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.id)}
                          onChange={() => toggleSelectRow(s.id)}
                          aria-label={`Select ${s.name}`}
                          className="rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-slate-500">{s.address}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{s.category || 'Vendor'}</td>
                    <td className="px-4 py-3 font-mono text-xs">{s.phone || '—'} · {s.gstin || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(s.openingBalance)} {s.openingBalanceType}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => openEditSupplier(s)} className="p-1.5 text-blue-700 dark:text-blue-400"><Edit2 className="w-4 h-4" /></button>
                          {isAdmin && <button type="button" onClick={() => setDeleteTarget({ col: 'suppliers', id: s.id, label: s.name })} className="p-1.5 text-red-600"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'projects' && (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  {canWrite && companies.length > 1 && (
                    <th className="pl-4 pr-2 py-3 w-8 text-left">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all projects"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left font-medium">Code</th>
                  <th className="px-4 py-3 text-left font-medium">Project / Site Name</th>
                  <th className="px-4 py-3 text-left font-medium">Location · Start</th>
                  <th className="px-4 py-3 text-right font-medium">Contract Value</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProjects.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {canWrite && companies.length > 1 && (
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(p.id)}
                          onChange={() => toggleSelectRow(p.id)}
                          aria-label={`Select ${p.name}`}
                          className="rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-mono font-medium">{p.code}</td>
                    <td className="px-4 py-3 font-medium">{p.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{p.location || '—'} · {formatDateDDMMYYYY(p.startDate)}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(p.contractValue || 0, false)}</td>
                    <td className="px-4 py-3 text-xs font-medium">{p.status}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => openEditProject(p)} className="p-1.5 text-blue-700 dark:text-blue-400"><Edit2 className="w-4 h-4" /></button>
                          {isAdmin && <button type="button" onClick={() => setDeleteTarget({ col: 'projects', id: p.id, label: p.name })} className="p-1.5 text-red-600"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'expense_heads' && (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  {canWrite && companies.length > 1 && (
                    <th className="pl-4 pr-2 py-3 w-8 text-left">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all expense heads"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left font-medium">Expense Head Name</th>
                  <th className="px-4 py-3 text-left font-medium">P&amp;L Classification</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredHeads.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {canWrite && companies.length > 1 && (
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(h.id)}
                          onChange={() => toggleSelectRow(h.id)}
                          aria-label={`Select ${h.name}`}
                          className="rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-medium">{h.name}</td>
                    <td className="px-4 py-3 text-xs">{h.classification} Cost</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => openEditHead(h)} className="p-1.5 text-blue-700 dark:text-blue-400"><Edit2 className="w-4 h-4" /></button>
                          {isAdmin && <button type="button" onClick={() => setDeleteTarget({ col: 'expense_heads', id: h.id, label: h.name })} className="p-1.5 text-red-600"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'items' && (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  {canWrite && companies.length > 1 && (
                    <th className="pl-4 pr-2 py-3 w-8 text-left">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all items"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left font-medium">Item / Work Description</th>
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-left font-medium">Unit</th>
                  <th className="px-4 py-3 text-right font-medium">Default Rate</th>
                  <th className="px-4 py-3 text-right font-medium">GST %</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {canWrite && companies.length > 1 && (
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(it.id)}
                          onChange={() => toggleSelectRow(it.id)}
                          aria-label={`Select ${it.name}`}
                          className="rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-medium">{it.name}</td>
                    <td className="px-4 py-3 text-xs">{it.type}</td>
                    <td className="px-4 py-3 font-mono text-xs">{it.unit}</td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(it.defaultRate)}</td>
                    <td className="px-4 py-3 text-right font-mono">{it.gstPercent}%</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canWrite && (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => openEditItem(it)} className="p-1.5 text-blue-700 dark:text-blue-400"><Edit2 className="w-4 h-4" /></button>
                          {isAdmin && <button type="button" onClick={() => setDeleteTarget({ col: 'items', id: it.id, label: it.name })} className="p-1.5 text-red-600"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form onSubmit={handleSave} className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-semibold capitalize">
                {editingId ? 'Edit' : 'Add'} {tab.replace('_', ' ').replace(/s$/, '')}
              </h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {tab === 'projects' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Project Code</label>
                  <input required value={code} onChange={(e) => setCode(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                </div>
              )}
              <div className={tab === 'projects' ? '' : 'sm:col-span-2'}>
                <label className="block text-xs font-medium text-slate-500 mb-1">Name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>

              {(tab === 'customers' || tab === 'suppliers') && (
                <>
                  {tab === 'suppliers' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-500 mb-1">Category</label>
                      <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Cement, Steel/TMT, RMC, Shuttering, Machinery..." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Contact Person</label>
                    <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Phone</label>
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">GSTIN</label>
                    <input value={gstin} onChange={(e) => setGstin(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Email</label>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Opening Balance (₹)</label>
                    <FormattedNumberInput step="0.01" min={0} value={openingBalance} onValueChange={setOpeningBalance} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Dr / Cr</label>
                    <select value={openingBalanceType} onChange={(e) => setOpeningBalanceType(e.target.value as DrCr)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                      <option value="Dr">Dr (Receivable)</option>
                      <option value="Cr">Cr (Payable)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Address</label>
                    <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                </>
              )}

              {tab === 'projects' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Client / Customer</label>
                    <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                      <option value="">Optional</option>
                      {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Site Location</label>
                    <input value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Contract Value (₹)</label>
                    <FormattedNumberInput min={0} value={contractValue} onValueChange={setContractValue} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                      <option value="Active">Active</option>
                      <option value="Completed">Completed</option>
                      <option value="On Hold">On Hold</option>
                    </select>
                  </div>
                </>
              )}

              {tab === 'expense_heads' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">P&amp;L Classification</label>
                  <select value={classification} onChange={(e) => setClassification(e.target.value as ExpenseClassification)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="Direct">Direct Site Cost</option>
                    <option value="Indirect">Indirect Office Overhead</option>
                  </select>
                </div>
              )}

              {tab === 'items' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Type</label>
                    <select value={itemType} onChange={(e) => setItemType(e.target.value as ItemType)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                      <option value="Work">RCC Work Item</option>
                      <option value="Material">Construction Material</option>
                      <option value="Service">Machinery / Subcontract</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Unit</label>
                    <input required value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="cum / sqft / bag / mt" className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Default Rate (₹)</label>
                    <FormattedNumberInput required step="0.01" min={0} value={defaultRate} onValueChange={setDefaultRate} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">GST %</label>
                    <select value={gstPercent} onChange={(e) => setGstPercent(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono">
                      {[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}
                    </select>
                  </div>
                </>
              )}

              {/* Multi-Company Add/Copy Dropdown */}
              {companies.length > 1 && (
                <div className="sm:col-span-2 pt-1 relative" ref={companyDropdownRef}>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {editingId
                      ? 'Also Copy to Additional Company Profiles'
                      : 'Add Entry to Company Profiles'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setCompanyDropdownOpen((v) => !v)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-left text-xs sm:text-sm hover:border-blue-500"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {selectedCompaniesSummary}
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                  </button>

                  {companyDropdownOpen && (
                    <div className="mt-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 shadow-lg p-2 space-y-1 max-h-56 overflow-y-auto z-20">
                      <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 dark:border-slate-800 text-[11px]">
                        <span className="text-slate-500">Select companies to {editingId ? 'copy to' : 'create in'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const unlockedAll = companies
                              .filter((c) => !isOrgLockedForAccess(c))
                              .map((c) => c.orgId);
                            const allSelected = unlockedAll.every((id) =>
                              targetCompanyOrgIds.includes(id)
                            );
                            setTargetCompanyOrgIds(allSelected ? [activeOrgId] : unlockedAll);
                          }}
                          className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                        >
                          Toggle All Unlocked
                        </button>
                      </div>

                      {companies.map((c) => {
                        const checked = targetCompanyOrgIds.includes(c.orgId);
                        const locked = isOrgLockedForAccess(c);
                        const isCur = c.orgId === activeOrgId;
                        return (
                          <div key={c.orgId} className="space-y-1">
                            <button
                              type="button"
                              disabled={Boolean(editingId && isCur)}
                              onClick={() => handleToggleTargetCompany(c)}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs transition-colors ${
                                checked
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300'
                              } ${editingId && isCur ? 'opacity-70 cursor-default' : ''}`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-blue-700 border-blue-700 text-white'
                                      : 'border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3" />}
                                </span>
                                <span className="truncate font-medium">{c.name}</span>
                                {isCur && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    Active
                                  </span>
                                )}
                              </div>
                              {c.passwordProtected && (
                                <span className="shrink-0 ml-2 flex items-center gap-1 text-[10px]">
                                  {locked ? (
                                    <span className="text-amber-600 flex items-center gap-0.5">
                                      <Lock className="w-3 h-3" /> Unlock
                                    </span>
                                  ) : (
                                    <Unlock className="w-3 h-3 text-emerald-600" />
                                  )}
                                </span>
                              )}
                            </button>

                            {inlineUnlockOrgId === c.orgId && (
                              <div className="mx-2 p-2 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1.5">
                                <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                                  Enter password for {c.name}
                                </div>
                                <div className="flex gap-1.5">
                                  <input
                                    type="password"
                                    value={inlineUnlockPwd}
                                    onChange={(e) => setInlineUnlockPwd(e.target.value)}
                                    placeholder="Password"
                                    className="flex-1 px-2 py-1 text-xs rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950"
                                  />
                                  <button
                                    type="button"
                                    disabled={inlineUnlockBusy}
                                    onClick={() => handleInlineUnlockCompany(c, 'modal')}
                                    className="px-2.5 py-1 text-xs font-medium rounded bg-amber-600 hover:bg-amber-700 text-white"
                                  >
                                    {inlineUnlockBusy ? '...' : 'Unlock'}
                                  </button>
                                </div>
                                {inlineUnlockErr && (
                                  <div className="text-[11px] text-red-600">{inlineUnlockErr}</div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white">{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Share / Bring Masters Cross-Company Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-display font-semibold">
                  Share or Bring Masters Across Companies
                </h3>
                <p className="text-xs text-slate-500">
                  Active company: <span className="font-medium text-slate-700 dark:text-slate-200">{company?.name || activeOrgId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switch Tabs */}
            <div className="px-6 pt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTransferMode('share')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 ${
                    transferMode === 'share'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5" /> Share to Other Companies
                </button>
                <button
                  type="button"
                  onClick={() => setTransferMode('bring')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 ${
                    transferMode === 'bring'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" /> Bring from Another Company
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Skip duplicates (match by name/code)
              </label>
            </div>

            <div className="p-6 space-y-4">
              {/* Target or Source Company Dropdown */}
              {transferMode === 'share' ? (
                <div className="relative">
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Target Company Profiles (Receive Shared Masters)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShareTargetDropdownOpen((v) => !v)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <span className="truncate font-medium">
                      {shareTargetOrgIds.length === 0
                        ? 'Select target company profile(s)...'
                        : shareTargetOrgIds
                            .map((id) => companies.find((c) => c.orgId === id)?.name || id)
                            .join(', ')}
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                  </button>

                  {shareTargetDropdownOpen && (
                    <div className="mt-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 shadow-lg p-2 space-y-1 max-h-48 overflow-y-auto">
                      {otherCompanies.map((c) => {
                        const checked = shareTargetOrgIds.includes(c.orgId);
                        const locked = isOrgLockedForAccess(c);
                        return (
                          <div key={c.orgId} className="space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (!checked && locked) {
                                  setInlineUnlockOrgId(c.orgId);
                                  setInlineUnlockPwd('');
                                  setInlineUnlockErr('');
                                  return;
                                }
                                setShareTargetOrgIds((prev) =>
                                  checked ? prev.filter((id) => id !== c.orgId) : [...prev, c.orgId]
                                );
                              }}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs ${
                                checked
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-900'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center ${
                                    checked
                                      ? 'bg-blue-700 border-blue-700 text-white'
                                      : 'border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3" />}
                                </span>
                                <span className="font-medium">{c.name}</span>
                              </div>
                              {c.passwordProtected && (
                                <span className="text-[10px] flex items-center gap-1">
                                  {locked ? (
                                    <span className="text-amber-600 flex items-center gap-0.5">
                                      <Lock className="w-3 h-3" /> Unlock
                                    </span>
                                  ) : (
                                    <Unlock className="w-3 h-3 text-emerald-600" />
                                  )}
                                </span>
                              )}
                            </button>

                            {inlineUnlockOrgId === c.orgId && (
                              <div className="mx-2 p-2 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1.5">
                                <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                                  Enter password for {c.name}
                                </div>
                                <div className="flex gap-1.5">
                                  <input
                                    type="password"
                                    value={inlineUnlockPwd}
                                    onChange={(e) => setInlineUnlockPwd(e.target.value)}
                                    placeholder="Password"
                                    className="flex-1 px-2 py-1 text-xs rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950"
                                  />
                                  <button
                                    type="button"
                                    disabled={inlineUnlockBusy}
                                    onClick={() => handleInlineUnlockCompany(c, 'share')}
                                    className="px-2.5 py-1 text-xs font-medium rounded bg-amber-600 hover:bg-amber-700 text-white"
                                  >
                                    {inlineUnlockBusy ? '...' : 'Unlock'}
                                  </button>
                                </div>
                                {inlineUnlockErr && (
                                  <div className="text-[11px] text-red-600">{inlineUnlockErr}</div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Source Company Profile (Bring Masters From)
                  </label>
                  <select
                    value={bringSourceOrgId}
                    onChange={(e) => handleSelectBringSource(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {otherCompanies.map((c) => (
                      <option key={c.orgId} value={c.orgId}>
                        {c.name}
                        {isOrgLockedForAccess(c) ? ' (Password Locked)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Bring Source Password Gate */}
              {transferMode === 'bring' && bringSourceLocked && bringSourceCompany ? (
                <form
                  onSubmit={handleUnlockBringSource}
                  className="p-5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 space-y-3"
                >
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 text-sm font-medium">
                    <Lock className="w-4 h-4" />
                    <span>{bringSourceCompany.name} is password-protected</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Enter its company password to view and bring its master entries into{' '}
                    {company?.name || 'current company'}.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={bringUnlockPwd}
                      onChange={(e) => setBringUnlockPwd(e.target.value)}
                      placeholder="Enter company password"
                      className="flex-1 px-3 py-2 text-sm rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={bringUnlockBusy}
                      className="px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap"
                    >
                      {bringUnlockBusy ? 'Verifying...' : 'Unlock & Load Masters'}
                    </button>
                  </div>
                  {bringUnlockErr && <p className="text-xs text-red-600">{bringUnlockErr}</p>}
                </form>
              ) : (
                <>
                  {/* Category + Search Filter */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setTransferCategory('all')}
                        className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                          transferCategory === 'all'
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        All
                      </button>
                      {(Object.keys(MASTER_TAB_LABELS) as ShareableMasterCollection[]).map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setTransferCategory(col)}
                          className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                            transferCategory === col
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {MASTER_TAB_LABELS[col]}
                        </button>
                      ))}
                    </div>

                    <div className="relative sm:w-52">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={transferSearch}
                        onChange={(e) => setTransferSearch(e.target.value)}
                        placeholder="Search masters..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  {/* Selectable List */}
                  {(() => {
                    const activeList = transferMode === 'share' ? shareList : bringList;
                    const selectedSet = transferMode === 'share' ? shareSelectedKeys : bringSelectedKeys;
                    const setSelectedSet =
                      transferMode === 'share' ? setShareSelectedKeys : setBringSelectedKeys;
                    const allVisibleChecked =
                      activeList.length > 0 && activeList.every((entry) => selectedSet.has(entry.key));

                    return (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                          <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allVisibleChecked}
                              onChange={() => {
                                setSelectedSet((prev) => {
                                  const next = new Set(prev);
                                  if (allVisibleChecked) {
                                    activeList.forEach((it) => next.delete(it.key));
                                  } else {
                                    activeList.forEach((it) => next.add(it.key));
                                  }
                                  return next;
                                });
                              }}
                              className="rounded border-slate-300"
                            />
                            Select All Shown ({activeList.length})
                          </label>
                          <div className="flex items-center gap-3">
                            <span className="text-slate-500">{selectedSet.size} selected</span>
                            {selectedSet.size > 0 && (
                              <button
                                type="button"
                                onClick={() => setSelectedSet(new Set())}
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                          {transferMode === 'bring' && bringLoading ? (
                            <div className="p-6 text-center text-xs text-slate-500">
                              Loading master entries...
                            </div>
                          ) : activeList.length === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-500">
                              No master entries found in this category.
                            </div>
                          ) : (
                            activeList.map((entry) => {
                              const checked = selectedSet.has(entry.key);
                              return (
                                <label
                                  key={entry.key}
                                  className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        setSelectedSet((prev) => {
                                          const next = new Set(prev);
                                          if (next.has(entry.key)) next.delete(entry.key);
                                          else next.add(entry.key);
                                          return next;
                                        });
                                      }}
                                      className="rounded border-slate-300 shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <div className="text-xs sm:text-sm font-medium truncate">
                                        {entry.title}
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {entry.subtitle}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                                    {MASTER_TAB_LABELS[entry.col]}
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
              <div className="text-xs text-slate-500">
                {transferMode === 'share'
                  ? `${shareSelectedKeys.size} entry(s) -> ${shareTargetOrgIds.length} company(s)`
                  : `${bringSelectedKeys.size} entry(s) -> ${company?.name || 'Current Company'}`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-4 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                {transferMode === 'share' ? (
                  <button
                    type="button"
                    disabled={transferBusy || shareSelectedKeys.size === 0 || shareTargetOrgIds.length === 0}
                    onClick={handleExecuteShare}
                    className="px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white"
                  >
                    {transferBusy ? 'Sharing...' : `Share ${shareSelectedKeys.size} Entry(s)`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={transferBusy || bringSourceLocked || bringSelectedKeys.size === 0}
                    onClick={handleExecuteBring}
                    className="px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white"
                  >
                    {transferBusy ? 'Importing...' : `Bring ${bringSelectedKeys.size} Entry(s)`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Master Record"
        message={`Delete "${deleteTarget?.label}"? Existing historical vouchers will retain their text snapshots.`}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
