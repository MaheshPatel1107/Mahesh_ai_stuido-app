import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Folder,
  FolderPlus,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  Shield,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SettingsTab, useERP } from '../context/ERPContext';
import {
  createNewCompanyProfile,
  deleteAccessInvite,
  importOpeningBalancesBatch,
  restoreBackupDataset,
  saveBackupSettings,
  saveCompanyProfile,
  saveMasterRecord,
  updateAccessInvite,
  updateUserRole,
  upsertAccessInvitesBatch,
} from '../services/accountingEngine';
import {
  createDriveFolder,
  deleteDriveBackupFile,
  downloadDriveBackupJson,
  DriveApiDisabledError,
  DriveBackupFile,
  DriveFolder,
  getDriveFolderById,
  listDriveBackupFiles,
  listDriveFolders,
} from '../services/googleDriveBackup';
import { getInMemoryDriveToken } from '../lib/firebase';
import { AccessInvite, UserRole } from '../types/erp';
import { DEFAULT_ORG_ID, formatINR, hashCompanyPassword, parseEmailList, round2 } from '../utils/format';
import {
  downloadOpeningBalanceTemplate,
  exportFullBackupExcel,
  parseOpeningBalanceExcel,
} from '../utils/exportUtils';
import { ConfirmModal } from '../components/ConfirmModal';
import { FormattedNumberInput } from '../components/FormattedNumberInput';

let lastHandledCreateCompanyNonce = 0;

export const ReportsSettingsModule: React.FC = () => {
  const {
    companies,
    activeOrgId,
    company,
    unlockedOrgIds,
    switchCompany,
    markCompanyUnlocked,
    createCompanyRequestNonce,
    selectedFyId,
    activeFY,
    financialYears,
    usersList,
    accessInvites,
    backupSettings,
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
    ledgerEntries,
    auditLogs,
    isAdmin,
    canWrite,
    actor,
    settingsTab,
    setSettingsTab,
    driveSessionActive,
    driveConnectedEmail,
    driveEnableUrl,
    setDriveEnableUrl,
    autoBackupStatus,
    lastBackupError,
    connectGoogleDrive,
    disconnectGoogleDriveSession,
    triggerDriveBackupNow,
    buildBackupPayloadAsync,
    resetSelectedCompanyData,
    refreshData,
    runDemoSeed,
    toast,
  } = useERP();

  const tab = settingsTab;
  const setTab = setSettingsTab;
  const [saving, setSaving] = useState(false);

  // Company form
  const [compName, setCompName] = useState(company?.name || 'MP RCC Infra Projects Pvt. Ltd.');
  const [legalName, setLegalName] = useState(company?.legalName || '');
  const [address, setAddress] = useState(company?.address || '');
  const [city, setCity] = useState(company?.city || '');
  const [stateName, setStateName] = useState(company?.state || '');
  const [pincode, setPincode] = useState(company?.pincode || '');
  const [phone, setPhone] = useState(company?.phone || '');
  const [email, setEmail] = useState(company?.email || '');
  const [gstin, setGstin] = useState(company?.gstin || '');
  const [pan, setPan] = useState(company?.pan || '');
  const [invoicePrefix, setInvoicePrefix] = useState(
    !company?.invoicePrefix || company.invoicePrefix === 'MPRCC/26-27/'
      ? 'Invoice-'
      : company.invoicePrefix
  );
  const [receiptPrefix, setReceiptPrefix] = useState(company?.receiptPrefix || 'RCP/26-27/');
  const [paymentPrefix, setPaymentPrefix] = useState(company?.paymentPrefix || 'PAY/26-27/');
  const [lowBalanceThreshold, setLowBalanceThreshold] = useState(company?.lowBalanceThreshold ?? 100000);
  const [logoUrl, setLogoUrl] = useState(company?.logoUrl || '');

  // Active Company Password Protection form state
  const [passwordMode, setPasswordMode] = useState<'keep' | 'set' | 'remove'>('keep');
  const [newCompanyPassword, setNewCompanyPassword] = useState('');
  const [confirmNewCompanyPassword, setConfirmNewCompanyPassword] = useState('');
  const [showCompanyPass, setShowCompanyPass] = useState(false);

  // Create New Company Modal state
  const [showCreateCompanyModal, setShowCreateCompanyModal] = useState(false);
  const [ncName, setNcName] = useState('');
  const [ncLegalName, setNcLegalName] = useState('');
  const [ncGstin, setNcGstin] = useState('');
  const [ncPan, setNcPan] = useState('');
  const [ncPhone, setNcPhone] = useState('');
  const [ncEmail, setNcEmail] = useState('');
  const [ncAddress, setNcAddress] = useState('');
  const [ncCity, setNcCity] = useState('');
  const [ncState, setNcState] = useState('');
  const [ncPincode, setNcPincode] = useState('');
  const [ncInvoicePrefix, setNcInvoicePrefix] = useState('Invoice-');
  const [ncReceiptPrefix, setNcReceiptPrefix] = useState('RCP/26-27/');
  const [ncPaymentPrefix, setNcPaymentPrefix] = useState('PAY/26-27/');
  const [ncLowBalance, setNcLowBalance] = useState(100000);
  const [ncLogoUrl, setNcLogoUrl] = useState('');
  const [ncEnablePassword, setNcEnablePassword] = useState(false);
  const [ncPassword, setNcPassword] = useState('');
  const [ncConfirmPassword, setNcConfirmPassword] = useState('');
  const [ncShowPassword, setNcShowPassword] = useState(false);

  // New FY form
  const [fyStartYear, setFyStartYear] = useState(2027);

  // Share Access / Email Invites state
  const [inviteEmailsRaw, setInviteEmailsRaw] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('accountant');
  const [inviteNote, setInviteNote] = useState('');
  const [inviteToDelete, setInviteToDelete] = useState<AccessInvite | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Google Drive Backup state
  const [driveEnabled, setDriveEnabled] = useState(backupSettings?.driveEnabled ?? true);
  const [autoBackupOnChange, setAutoBackupOnChange] = useState(
    backupSettings?.autoBackupOnChange ?? true
  );
  const [selectedFolderId, setSelectedFolderId] = useState(backupSettings?.driveFolderId || '');
  const [selectedFolderName, setSelectedFolderName] = useState(
    backupSettings?.driveFolderName || ''
  );
  const [manualFolderIdInput, setManualFolderIdInput] = useState('');
  const [newFolderName, setNewFolderName] = useState('MP RCC ERP Backups');
  const [folderSearch, setFolderSearch] = useState('');
  const [driveFolders, setDriveFolders] = useState<DriveFolder[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveFileToRestore, setDriveFileToRestore] = useState<DriveBackupFile | null>(null);
  const [driveFileToDelete, setDriveFileToDelete] = useState<DriveBackupFile | null>(null);

  // Local JSON Restore confirm
  const [pendingBackup, setPendingBackup] = useState<Record<string, unknown> | null>(null);

  // Selected Company Data Reset modal state (fixed non-editable PIN validated on submit)
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [showResetPin, setShowResetPin] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const resetCreateCompanyForm = useCallback(() => {
    setNcName('');
    setNcLegalName('');
    setNcGstin('');
    setNcPan('');
    setNcPhone('');
    setNcEmail('');
    setNcAddress('');
    setNcCity('');
    setNcState('');
    setNcPincode('');
    setNcInvoicePrefix('Invoice-');
    setNcReceiptPrefix('RCP/26-27/');
    setNcPaymentPrefix('PAY/26-27/');
    setNcLowBalance(100000);
    setNcLogoUrl('');
    setNcEnablePassword(false);
    setNcPassword('');
    setNcConfirmPassword('');
    setNcShowPassword(false);
  }, []);

  useEffect(() => {
    if (createCompanyRequestNonce > lastHandledCreateCompanyNonce) {
      lastHandledCreateCompanyNonce = createCompanyRequestNonce;
      resetCreateCompanyForm();
      setShowCreateCompanyModal(true);
    }
  }, [createCompanyRequestNonce, resetCreateCompanyForm]);

  useEffect(() => {
    setCompName(company?.name || 'MP RCC Infra Projects Pvt. Ltd.');
    setLegalName(company?.legalName || '');
    setAddress(company?.address || '');
    setCity(company?.city || '');
    setStateName(company?.state || '');
    setPincode(company?.pincode || '');
    setPhone(company?.phone || '');
    setEmail(company?.email || '');
    setGstin(company?.gstin || '');
    setPan(company?.pan || '');
    setInvoicePrefix(
      !company?.invoicePrefix || company.invoicePrefix === 'MPRCC/26-27/'
        ? 'Invoice-'
        : company.invoicePrefix
    );
    setReceiptPrefix(company?.receiptPrefix || 'RCP/26-27/');
    setPaymentPrefix(company?.paymentPrefix || 'PAY/26-27/');
    setLowBalanceThreshold(company?.lowBalanceThreshold ?? 100000);
    setLogoUrl(company?.logoUrl || '');
    setPasswordMode('keep');
    setNewCompanyPassword('');
    setConfirmNewCompanyPassword('');
    setShowCompanyPass(false);
  }, [company]);

  useEffect(() => {
    setDriveEnabled(backupSettings?.driveEnabled ?? true);
    setAutoBackupOnChange(backupSettings?.autoBackupOnChange ?? true);
    setSelectedFolderId(backupSettings?.driveFolderId || '');
    setSelectedFolderName(backupSettings?.driveFolderName || '');
  }, [backupSettings]);

  const parsedInviteEmails = useMemo(() => parseEmailList(inviteEmailsRaw), [inviteEmailsRaw]);

  const loadFoldersFromDrive = useCallback(
    async (search = '') => {
      const token = getInMemoryDriveToken();
      if (!token) return;
      setLoadingFolders(true);
      try {
        const list = await listDriveFolders(token, search);
        setDriveFolders(list);
        setDriveEnableUrl(null);
      } catch (err) {
        if (err instanceof DriveApiDisabledError) {
          setDriveEnableUrl(err.activationUrl);
        }
        toast(err instanceof Error ? err.message : 'Failed to list Google Drive folders', 'error');
      } finally {
        setLoadingFolders(false);
      }
    },
    [setDriveEnableUrl, toast]
  );

  const loadFilesInSelectedFolder = useCallback(
    async (folderId: string) => {
      const token = getInMemoryDriveToken();
      if (!token || !folderId) {
        setDriveFiles([]);
        return;
      }
      setLoadingDriveFiles(true);
      try {
        const files = await listDriveBackupFiles(token, folderId);
        setDriveFiles(files);
        setDriveEnableUrl(null);
      } catch (err) {
        if (err instanceof DriveApiDisabledError) {
          setDriveEnableUrl(err.activationUrl);
        }
        toast(err instanceof Error ? err.message : 'Failed to list backup files in folder', 'error');
      } finally {
        setLoadingDriveFiles(false);
      }
    },
    [setDriveEnableUrl, toast]
  );

  useEffect(() => {
    if (tab === 'backup-import' && driveSessionActive && !driveEnableUrl) {
      void loadFoldersFromDrive();
      if (selectedFolderId) {
        void loadFilesInSelectedFolder(selectedFolderId);
      }
    }
  }, [tab, driveSessionActive, driveEnableUrl, selectedFolderId, loadFoldersFromDrive, loadFilesInSelectedFolder]);

  // Project-wise Profitability Report (filtered by selected FY)
  const fyScopeLabel = selectedFyId === 'ALL' ? 'All Financial Years' : activeFY?.label || selectedFyId;

  const projectSummary = useMemo(() => {
    const matchFy = (fyId?: string) => selectedFyId === 'ALL' || fyId === selectedFyId;
    return projects.map((p) => {
      const pSales = round2(
        sales.filter((s) => s.projectId === p.id && matchFy(s.fyId)).reduce((a, b) => a + b.netAmount, 0)
      );
      const pCollected = round2(
        sales.filter((s) => s.projectId === p.id && matchFy(s.fyId)).reduce((a, b) => a + (b.paidAmount || 0), 0)
      );
      const pPurchases = round2(
        purchases.filter((x) => x.projectId === p.id && matchFy(x.fyId)).reduce((a, b) => a + b.totalAmount, 0)
      );
      const pExpenses = round2(
        expenses.filter((e) => e.projectId === p.id && matchFy(e.fyId)).reduce((a, b) => a + b.amount, 0)
      );
      const netMargin = round2(pSales - pPurchases - pExpenses);
      return {
        ...p,
        pSales,
        pCollected,
        pPurchases,
        pExpenses,
        netMargin,
      };
    });
  }, [projects, sales, purchases, expenses, selectedFyId]);

  // Double-entry Trial Balance verification (filtered by selected FY)
  const trialBalance = useMemo(() => {
    let totalDr = 0;
    let totalCr = 0;
    const grouped = new Map<string, { category: string; name: string; debit: number; credit: number }>();

    for (const le of ledgerEntries) {
      if (selectedFyId !== 'ALL' && le.fyId !== selectedFyId) continue;
      totalDr = round2(totalDr + (le.debit || 0));
      totalCr = round2(totalCr + (le.credit || 0));
      const key = `${le.ledgerCategory}:${le.ledgerAccountId}`;
      const row = grouped.get(key) || {
        category: le.ledgerCategory,
        name: le.ledgerAccountName || le.ledgerAccountId,
        debit: 0,
        credit: 0,
      };
      row.debit = round2(row.debit + (le.debit || 0));
      row.credit = round2(row.credit + (le.credit || 0));
      grouped.set(key, row);
    }

    return {
      totalDr,
      totalCr,
      balanced: Math.abs(totalDr - totalCr) < 0.05,
      rows: Array.from(grouped.values()).sort((a, b) => a.category.localeCompare(b.category)),
    };
  }, [ledgerEntries, selectedFyId]);

  const masterOpeningsSummary = useMemo(() => {
    let customerCount = 0;
    let customerNet = 0;
    for (const c of customers) {
      const amt = Number(c.openingBalance || 0);
      if (amt !== 0) {
        customerCount += 1;
        customerNet = round2(customerNet + (c.openingBalanceType === 'Dr' ? amt : -amt));
      }
    }
    let supplierCount = 0;
    let supplierNet = 0;
    for (const s of suppliers) {
      const amt = Number(s.openingBalance || 0);
      if (amt !== 0) {
        supplierCount += 1;
        supplierNet = round2(supplierNet + (s.openingBalanceType === 'Cr' ? amt : -amt));
      }
    }
    let accountCount = 0;
    let accountNet = 0;
    for (const a of accounts) {
      const amt = Number(a.openingBalance || 0);
      if (amt !== 0) {
        accountCount += 1;
        accountNet = round2(accountNet + amt);
      }
    }
    return {
      hasAny: customerCount > 0 || supplierCount > 0 || accountCount > 0,
      customerCount,
      customerNet,
      supplierCount,
      supplierNet,
      accountCount,
      accountNet,
    };
  }, [customers, suppliers, accounts]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !isAdmin) return;

    let nextProtected = Boolean(company?.passwordProtected);
    let nextHash = company?.passwordHash || '';

    if (passwordMode === 'set') {
      if (newCompanyPassword.trim().length < 4) {
        toast('Company password must be at least 4 characters long.', 'error');
        return;
      }
      if (newCompanyPassword !== confirmNewCompanyPassword) {
        toast('New password and confirmation do not match.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      if (passwordMode === 'set') {
        nextHash = await hashCompanyPassword(newCompanyPassword);
        nextProtected = true;
      } else if (passwordMode === 'remove') {
        nextProtected = false;
        nextHash = '';
      }

      await saveCompanyProfile(
        {
          name: compName.trim(),
          legalName: legalName.trim(),
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pincode: pincode.trim(),
          phone: phone.trim(),
          email: email.trim(),
          gstin: gstin.trim().toUpperCase(),
          pan: pan.trim().toUpperCase(),
          invoicePrefix: invoicePrefix.trim(),
          receiptPrefix: receiptPrefix.trim(),
          paymentPrefix: paymentPrefix.trim(),
          lowBalanceThreshold: Number(lowBalanceThreshold) || 0,
          logoUrl,
          activeFyId: company?.activeFyId || financialYears.find((f) => f.isActive)?.id || '',
          passwordProtected: nextProtected,
          passwordHash: nextHash,
        },
        Boolean(company),
        actor,
        company?.id || 'company-default',
        activeOrgId
      );
      if (nextProtected) {
        markCompanyUnlocked(activeOrgId, false);
      }
      setPasswordMode('keep');
      setNewCompanyPassword('');
      setConfirmNewCompanyPassword('');
      await refreshData();
      toast('Company profile saved.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save company profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNewCompanySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !isAdmin) return;
    if (!ncName.trim()) {
      toast('Company Display Name is required.', 'error');
      return;
    }
    if (ncEnablePassword) {
      if (ncPassword.trim().length < 4) {
        toast('Company password must be at least 4 characters long.', 'error');
        return;
      }
      if (ncPassword !== ncConfirmPassword) {
        toast('Password and confirm password do not match.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const passwordHash = ncEnablePassword ? await hashCompanyPassword(ncPassword) : '';
      const created = await createNewCompanyProfile(
        {
          name: ncName.trim(),
          legalName: ncLegalName.trim(),
          address: ncAddress.trim(),
          city: ncCity.trim(),
          state: ncState.trim(),
          pincode: ncPincode.trim(),
          phone: ncPhone.trim(),
          email: ncEmail.trim(),
          gstin: ncGstin.trim().toUpperCase(),
          pan: ncPan.trim().toUpperCase(),
          invoicePrefix: ncInvoicePrefix.trim() || 'Invoice-',
          receiptPrefix: ncReceiptPrefix.trim() || 'RCP/26-27/',
          paymentPrefix: ncPaymentPrefix.trim() || 'PAY/26-27/',
          lowBalanceThreshold: Number(ncLowBalance) || 100000,
          logoUrl: ncLogoUrl,
          passwordProtected: ncEnablePassword,
          passwordHash,
        },
        actor
      );
      markCompanyUnlocked(created.orgId, true);
      setShowCreateCompanyModal(false);
      resetCreateCompanyForm();
      await refreshData({ skipAutoBackup: true, orgIdOverride: created.orgId });
      toast(`Created and switched to "${ncName.trim()}".`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create company profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>, forNewCompany = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 160;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/png', 0.85);
        if (compressed.length > 32000) {
          toast('Logo image is too large even after resizing; choose a smaller file.', 'error');
          return;
        }
        if (forNewCompany) {
          setNcLogoUrl(compressed);
        } else {
          setLogoUrl(compressed);
          toast('Logo ready. Click Save Company Profile to persist.');
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleAddFY = async () => {
    if (!actor || !isAdmin) return;
    const endYr = fyStartYear + 1;
    const code = `${fyStartYear}-${String(endYr).slice(2)}`;
    const fyDocId = activeOrgId === DEFAULT_ORG_ID ? `fy-${code}` : `${activeOrgId}-fy-${code}`;
    setSaving(true);
    try {
      await saveMasterRecord(
        'financial_years',
        fyDocId,
        {
          code,
          label: `FY ${code}`,
          startDate: `${fyStartYear}-04-01`,
          endDate: `${endYr}-03-31`,
          isActive: false,
          isClosed: false,
        },
        actor,
        `FY ${code}`
      );
      await refreshData();
      toast(`Financial Year FY ${code} added.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add FY', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleShareAccessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !isAdmin) return;
    if (parsedInviteEmails.length === 0) {
      toast('Enter at least one valid email address (e.g. name@gmail.com).', 'error');
      return;
    }
    setSaving(true);
    try {
      const count = await upsertAccessInvitesBatch(
        parsedInviteEmails,
        inviteRole,
        inviteNote,
        accessInvites,
        usersList,
        actor
      );
      setInviteEmailsRaw('');
      setInviteNote('');
      await refreshData({ skipAutoBackup: true });
      toast(`Shared ${inviteRole} access with ${count} email account(s).`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to share access', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      toast('ERP access link copied to clipboard.');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast(`Share this link: ${window.location.origin}`, 'info');
    }
  };

  const handleShareLinkWhatsApp = () => {
    const appUrl = window.location.origin;
    const text = `You have been invited to ${company?.name || 'MP RCC ERP'}.\nSign in with your invited Google email at:\n${appUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleConfirmDeleteInvite = async () => {
    if (!inviteToDelete || !actor || !isAdmin) return;
    setSaving(true);
    try {
      await deleteAccessInvite(inviteToDelete, actor);
      setInviteToDelete(null);
      await refreshData({ skipAutoBackup: true });
      toast('Shared access invitation removed.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to remove invitation', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConnectDrive = async () => {
    setDriveBusy(true);
    try {
      const connectedEmail = await connectGoogleDrive();
      setDriveEnableUrl(null);
      toast(`Google Drive connected (${connectedEmail || 'Authorized'}).`);
      await loadFoldersFromDrive();
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
      }
      const msg = err instanceof Error ? err.message : 'Failed to connect Google Drive';
      if (msg.includes('user-mismatch')) {
        toast(
          `Please select your signed-in Google account (${actor?.email}), or first invite the backup email under Share Access and sign in with it.`,
          'error'
        );
      } else {
        toast(msg, 'error');
      }
    } finally {
      setDriveBusy(false);
    }
  };

  const handleRetryDriveAfterEnable = async () => {
    if (getInMemoryDriveToken()) {
      await loadFoldersFromDrive(folderSearch);
      if (selectedFolderId) {
        await loadFilesInSelectedFolder(selectedFolderId);
      }
    } else {
      await handleConnectDrive();
    }
  };

  const handleCreateDriveFolder = async () => {
    const token = getInMemoryDriveToken();
    if (!token) {
      toast('Connect your Google Drive account first.', 'error');
      return;
    }
    if (!newFolderName.trim()) {
      toast('Enter a folder name to create.', 'error');
      return;
    }
    setDriveBusy(true);
    try {
      const created = await createDriveFolder(token, newFolderName.trim());
      setDriveEnableUrl(null);
      setSelectedFolderId(created.id);
      setSelectedFolderName(created.name);
      setDriveFolders((prev) => [created, ...prev]);
      toast(`Created and selected folder "${created.name}".`);
      if (actor && canWrite) {
        await saveBackupSettings(
          {
            driveEnabled,
            autoBackupOnChange,
            driveAccountEmail: driveConnectedEmail || backupSettings?.driveAccountEmail || actor.email,
            driveFolderId: created.id,
            driveFolderName: created.name,
            lastBackupAt: backupSettings?.lastBackupAt || '',
            lastBackupFileName: backupSettings?.lastBackupFileName || '',
            lastBackupFileId: backupSettings?.lastBackupFileId || '',
          },
          Boolean(backupSettings),
          actor
        );
        await refreshData({ skipAutoBackup: true });
      }
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
      }
      toast(err instanceof Error ? err.message : 'Failed to create folder', 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleVerifyFolderId = async () => {
    const token = getInMemoryDriveToken();
    if (!token) {
      toast('Connect your Google Drive account first.', 'error');
      return;
    }
    if (!manualFolderIdInput.trim()) return;
    setDriveBusy(true);
    try {
      const folder = await getDriveFolderById(token, manualFolderIdInput.trim());
      setDriveEnableUrl(null);
      setSelectedFolderId(folder.id);
      setSelectedFolderName(folder.name);
      setManualFolderIdInput('');
      toast(`Selected Drive folder "${folder.name}".`);
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
      }
      toast(err instanceof Error ? err.message : 'Invalid folder ID', 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleSaveDriveBackupConfig = async () => {
    if (!actor || !canWrite) return;
    setDriveBusy(true);
    try {
      await saveBackupSettings(
        {
          driveEnabled,
          autoBackupOnChange,
          driveAccountEmail: driveConnectedEmail || backupSettings?.driveAccountEmail || actor.email,
          driveFolderId: selectedFolderId,
          driveFolderName: selectedFolderName,
          lastBackupAt: backupSettings?.lastBackupAt || '',
          lastBackupFileName: backupSettings?.lastBackupFileName || '',
          lastBackupFileId: backupSettings?.lastBackupFileId || '',
        },
        Boolean(backupSettings),
        actor
      );
      await refreshData({ skipAutoBackup: true });
      toast('Google Drive backup settings saved.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save backup settings', 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleManualDriveBackup = async () => {
    if (!selectedFolderId) {
      toast('Please select or create a Google Drive backup folder first.', 'error');
      return;
    }
    if (!getInMemoryDriveToken()) {
      toast('Please connect or reconnect your Google Drive account first.', 'error');
      return;
    }
    setDriveBusy(true);
    try {
      if (actor && canWrite) {
        await saveBackupSettings(
          {
            driveEnabled,
            autoBackupOnChange,
            driveAccountEmail: driveConnectedEmail || backupSettings?.driveAccountEmail || actor.email,
            driveFolderId: selectedFolderId,
            driveFolderName: selectedFolderName,
            lastBackupAt: backupSettings?.lastBackupAt || '',
            lastBackupFileName: backupSettings?.lastBackupFileName || '',
            lastBackupFileId: backupSettings?.lastBackupFileId || '',
          },
          Boolean(backupSettings),
          actor,
          true
        );
      }
      await triggerDriveBackupNow(selectedFolderId, selectedFolderName);
      setDriveEnableUrl(null);
      await loadFilesInSelectedFolder(selectedFolderId);
      toast(`Backup saved to Google Drive folder "${selectedFolderName || selectedFolderId}".`);
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
      }
      toast(err instanceof Error ? err.message : 'Drive backup failed', 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmRestoreFromDrive = async () => {
    const token = getInMemoryDriveToken();
    if (!driveFileToRestore || !token || !actor || !isAdmin) return;
    const restoredFileName = driveFileToRestore.name;
    setDriveBusy(true);
    try {
      const json = await downloadDriveBackupJson(token, driveFileToRestore.id);
      const result = await restoreBackupDataset(
        json,
        actor,
        restoredFileName,
        company?.id || 'company-default'
      );
      setDriveEnableUrl(null);
      setDriveFileToRestore(null);
      await refreshData({ skipAutoBackup: true });
      if (result.totalChanged === 0) {
        toast(`Database already matches "${restoredFileName}" (0 differences found).`, 'info');
      } else {
        toast(
          `Reverted to "${restoredFileName}": ${result.created} restored, ${result.updated} reverted, ${result.deleted} removed.`
        );
      }
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
      }
      toast(err instanceof Error ? err.message : 'Failed to restore from Google Drive', 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmDeleteDriveFile = async () => {
    const token = getInMemoryDriveToken();
    if (!driveFileToDelete || !token) return;
    setDriveBusy(true);
    try {
      await deleteDriveBackupFile(token, driveFileToDelete.id);
      setDriveEnableUrl(null);
      setDriveFiles((prev) => prev.filter((f) => f.id !== driveFileToDelete.id));
      toast(`Deleted "${driveFileToDelete.name}" from Google Drive.`);
      setDriveFileToDelete(null);
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
      }
      toast(err instanceof Error ? err.message : 'Failed to delete file from Google Drive', 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !actor || !canWrite) return;
    setSaving(true);
    try {
      const parsed = await parseOpeningBalanceExcel(file);
      if (parsed.length === 0) {
        toast('No valid rows found in Excel file.', 'error');
        return;
      }
      const count = await importOpeningBalancesBatch(parsed, customers, suppliers, actor);
      await refreshData();
      toast(`Imported/updated ${count} party opening balances.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Excel import failed', 'error');
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const handleDownloadBackupJSON = async () => {
    setSaving(true);
    try {
      const payload = await buildBackupPayloadAsync();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = (company?.name || 'Company').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      a.download = `MP_RCC_ERP_Backup_${safeName}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Full JSON backup (including bills & voucher attachments) downloaded.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to prepare JSON backup', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openResetCompanyModal = () => {
    setResetPin('');
    setShowResetPin(false);
    setResetConfirmed(false);
    setResetError(null);
    setShowResetModal(true);
  };

  const handleConfirmResetCompanyData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !company) return;
    setResetError(null);
    if (!driveSessionActive) {
      setResetError('Google Drive must be connected first so an automatic backup is saved before clearing data.');
      return;
    }
    if (!resetConfirmed) {
      setResetError('Please confirm that you understand this clears all entries for the selected company.');
      return;
    }
    if (!resetPin.trim()) {
      setResetError('Enter the authorized 10-digit Company Reset PIN.');
      return;
    }

    setResetBusy(true);
    try {
      const result = await resetSelectedCompanyData(resetPin.trim());
      setShowResetModal(false);
      setResetPin('');
      setResetConfirmed(false);
      setResetError(null);
      toast(
        `Google Drive backup "${result.backupFileName}" saved. Cleared ${result.deletedCount} records from "${company.name}".`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Company reset failed';
      setResetError(msg);
      toast(msg, 'error');
    } finally {
      setResetBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      setPendingBackup(json);
    } catch {
      toast('Invalid JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup || !actor || !isAdmin) return;
    setSaving(true);
    try {
      const result = await restoreBackupDataset(
        pendingBackup,
        actor,
        'Uploaded JSON Backup',
        company?.id || 'company-default'
      );
      await refreshData({ skipAutoBackup: true });
      setPendingBackup(null);
      if (result.totalChanged === 0) {
        toast('Database already matches the selected JSON backup (0 differences found).', 'info');
      } else {
        toast(
          `Reverted to JSON backup: ${result.created} restored, ${result.updated} reverted, ${result.deleted} removed.`
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Restore failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'project-report', label: 'Project-Wise Report' },
    { id: 'trial-balance', label: 'Trial Balance' },
    { id: 'company', label: 'Company Profile' },
    { id: 'users-fy', label: 'Share Access & Roles' },
    { id: 'backup-import', label: 'Backup, Drive & Import' },
    { id: 'audit', label: `Audit Log (${auditLogs.length})` },
  ];

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        {tabs.map((t) => (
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

      {/* 1. Project-Wise Report */}
      {tab === 'project-report' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold">Project / Site Profitability Summary</h3>
              <p className="text-xs text-slate-500">Consolidated contract value, billed sales, collections, material costs, and site margin</p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">Scope: {fyScopeLabel}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-medium">Project</th>
                  <th className="py-2.5 px-3 text-right font-medium">Contract Value</th>
                  <th className="py-2.5 px-3 text-right font-medium">Billed Sales</th>
                  <th className="py-2.5 px-3 text-right font-medium">Collected</th>
                  <th className="py-2.5 px-3 text-right font-medium">Purchases</th>
                  <th className="py-2.5 px-3 text-right font-medium">Site Expenses</th>
                  <th className="py-2.5 px-3 text-right font-medium">Site Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {projectSummary.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-3">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs font-mono text-slate-500">{p.code} · {p.status}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">{formatINR(p.contractValue || 0, false)}</td>
                    <td className="py-3 px-3 text-right font-mono">{formatINR(p.pSales)}</td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400">{formatINR(p.pCollected)}</td>
                    <td className="py-3 px-3 text-right font-mono">{formatINR(p.pPurchases)}</td>
                    <td className="py-3 px-3 text-right font-mono">{formatINR(p.pExpenses)}</td>
                    <td className={`py-3 px-3 text-right font-mono font-semibold ${p.netMargin >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}>
                      {formatINR(p.netMargin)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. Double-Entry Trial Balance */}
      {tab === 'trial-balance' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold">Double-Entry Trial Balance</h3>
              <p className="text-xs text-slate-500">Automated verification across posted ledger vouchers ({fyScopeLabel})</p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>{trialBalance.balanced ? 'Books Balanced (Dr = Cr)' : 'Out of Balance'}</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-medium">Category</th>
                  <th className="py-2.5 px-3 text-left font-medium">Account Name</th>
                  <th className="py-2.5 px-3 text-right font-medium">Total Debit (₹)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Total Credit (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {trialBalance.rows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-3 text-xs text-slate-500">{r.category}</td>
                    <td className="py-2.5 px-3 font-medium">{r.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 dark:border-slate-700 font-semibold bg-slate-50 dark:bg-slate-950/50">
                  <td colSpan={2} className="py-3 px-3 text-right">Grand Total</td>
                  <td className="py-3 px-3 text-right font-mono">{formatINR(trialBalance.totalDr)}</td>
                  <td className="py-3 px-3 text-right font-mono">{formatINR(trialBalance.totalCr)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {masterOpeningsSummary.hasAny && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-medium text-slate-700 dark:text-slate-200">
                Master Opening Balances (included in Bank/Cash &amp; Party Ledgers, outside voucher totals):
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px]">
                {masterOpeningsSummary.accountCount > 0 && (
                  <span>
                    Bank/Cash ({masterOpeningsSummary.accountCount}): {formatINR(masterOpeningsSummary.accountNet)}
                  </span>
                )}
                {masterOpeningsSummary.customerCount > 0 && (
                  <span>
                    Customers ({masterOpeningsSummary.customerCount}):{' '}
                    {masterOpeningsSummary.customerNet >= 0
                      ? `${formatINR(masterOpeningsSummary.customerNet)} Dr`
                      : `${formatINR(Math.abs(masterOpeningsSummary.customerNet))} Cr`}
                  </span>
                )}
                {masterOpeningsSummary.supplierCount > 0 && (
                  <span>
                    Suppliers ({masterOpeningsSummary.supplierCount}):{' '}
                    {masterOpeningsSummary.supplierNet >= 0
                      ? `${formatINR(masterOpeningsSummary.supplierNet)} Cr`
                      : `${formatINR(Math.abs(masterOpeningsSummary.supplierNet))} Dr`}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Company Profiles & Settings */}
      {tab === 'company' && (
        <div className="space-y-5">
          {/* Multi-Company Switcher & Creator Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-semibold flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Company Profiles ({companies.length})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Each company profile maintains isolated invoices, purchases, ledgers, masters, and backups.
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    resetCreateCompanyForm();
                    setShowCreateCompanyModal(true);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Company</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {companies.map((c) => {
                const isCurrent = c.orgId === activeOrgId;
                const isLocked = Boolean(
                  c.passwordProtected && c.passwordHash && !unlockedOrgIds.has(c.orgId)
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => switchCompany(c)}
                    className={`p-3.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-3 ${
                      isCurrent
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {c.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {c.gstin || c.city || 'No GSTIN'}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-700 text-white text-[10px] font-medium">
                            Active
                          </span>
                        )}
                        {c.passwordProtected && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              isLocked
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {isLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                            <span>{isLocked ? 'Locked' : 'Password Set'}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    {isCurrent && <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSaveCompany} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-display font-semibold">Company Profile &amp; Invoice Prefixes</h3>
                <p className="text-xs text-slate-500">Printed on Tax Invoices, Party Ledgers, and P&amp;L reports</p>
              </div>
              {!isAdmin && <span className="text-xs text-amber-600">Admin access required to edit</span>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Company Display Name</label>
                <input required disabled={!isAdmin} value={compName} onChange={(e) => setCompName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Legal Name</label>
                <input disabled={!isAdmin} value={legalName} onChange={(e) => setLegalName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">GSTIN</label>
                <input disabled={!isAdmin} value={gstin} onChange={(e) => setGstin(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">PAN</label>
                <input disabled={!isAdmin} value={pan} onChange={(e) => setPan(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Phone</label>
                <input disabled={!isAdmin} value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Email</label>
                <input disabled={!isAdmin} value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Address</label>
                <input disabled={!isAdmin} value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">City · State · PIN</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <input disabled={!isAdmin} placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input disabled={!isAdmin} placeholder="State" value={stateName} onChange={(e) => setStateName(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input disabled={!isAdmin} placeholder="PIN" value={pincode} onChange={(e) => setPincode(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Invoice Prefix</label>
                <input required disabled={!isAdmin} value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Receipt Prefix</label>
                <input required disabled={!isAdmin} value={receiptPrefix} onChange={(e) => setReceiptPrefix(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Payment Prefix</label>
                <input required disabled={!isAdmin} value={paymentPrefix} onChange={(e) => setPaymentPrefix(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Default Low Balance Alert (₹)</label>
                <FormattedNumberInput disabled={!isAdmin} value={lowBalanceThreshold} onValueChange={setLowBalanceThreshold} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div className="sm:col-span-2 flex items-center gap-4">
                {logoUrl && <img src={logoUrl} alt="Company Logo" referrerPolicy="no-referrer" className="w-12 h-12 rounded-lg border object-contain" />}
                {isAdmin && (
                  <label className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                    Upload Company Logo
                    <input type="file" accept="image/*" onChange={(e) => handleLogoUpload(e, false)} className="hidden" />
                  </label>
                )}
              </div>
            </div>

            {/* Company Password Protection Controls */}
            {isAdmin && (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Company Access Password (Optional)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {company?.passwordProtected
                          ? 'Password protection is currently enabled for this company.'
                          : 'No password set. Any authorized workspace user can open this company directly.'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setPasswordMode('keep')}
                      className={`px-2.5 py-1 rounded-md border ${
                        passwordMode === 'keep'
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Keep Current
                    </button>
                    <button
                      type="button"
                      onClick={() => setPasswordMode('set')}
                      className={`px-2.5 py-1 rounded-md border ${
                        passwordMode === 'set'
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {company?.passwordProtected ? 'Change Password' : 'Set Password'}
                    </button>
                    {company?.passwordProtected && (
                      <button
                        type="button"
                        onClick={() => setPasswordMode('remove')}
                        className={`px-2.5 py-1 rounded-md border ${
                          passwordMode === 'remove'
                            ? 'border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-medium'
                            : 'border-slate-200 dark:border-slate-700 text-red-600'
                        }`}
                      >
                        Remove Password
                      </button>
                    )}
                  </div>
                </div>

                {passwordMode === 'set' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        New Password (min 4 characters)
                      </label>
                      <div className="relative">
                        <input
                          type={showCompanyPass ? 'text' : 'password'}
                          value={newCompanyPassword}
                          onChange={(e) => setNewCompanyPassword(e.target.value)}
                          placeholder="Enter new company password"
                          className="w-full pl-3 pr-9 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCompanyPass((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                        >
                          {showCompanyPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Confirm Password</label>
                      <input
                        type={showCompanyPass ? 'text' : 'password'}
                        value={confirmNewCompanyPassword}
                        onChange={(e) => setConfirmNewCompanyPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>
                )}

                {passwordMode === 'remove' && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    Password protection will be removed when you click Save Company Profile.
                  </p>
                )}
              </div>
            )}

            {isAdmin && (
              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium flex items-center gap-2">
                  <Save className="w-4 h-4" /> Save Company Profile
                </button>
              </div>
            )}
          </form>

          {/* Danger Zone: Reset / Clear Selected Company Data */}
          {isAdmin && company && (
            <div className="bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/70 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-display font-semibold text-red-800 dark:text-red-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Reset / Clear All Data for {company.name}</span>
                </h3>
                <p className="text-xs text-red-700/90 dark:text-red-300/80">
                  Permanently clears all invoices, purchases, receipts, payments, expenses, transfers, ledgers, masters, and attachments for <strong>{company.name}</strong> only. A full backup is automatically uploaded to connected Google Drive before clearing, and the fixed security PIN is required.
                </p>
              </div>
              <button
                type="button"
                onClick={openResetCompanyModal}
                className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 self-start sm:self-center shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset / Clear Data</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. Share Access (Multi-Email), User Roles & Financial Years */}
      {tab === 'users-fy' && (
        <div className="space-y-6">
          {/* Multi-Email Access Sharing */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-start gap-2.5">
                <Users className="w-5 h-5 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-display font-semibold">Share ERP Access by Email ID</h3>
                  <p className="text-xs text-slate-500">
                    Enter one or multiple Google email IDs to grant Admin, Accountant, or Viewer access when they sign in.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Link Copied' : 'Copy Sign-In Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareLinkWhatsApp}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share via WhatsApp</span>
                </button>
              </div>
            </div>

            {!isAdmin ? (
              <p className="text-xs text-slate-500">Only Admins can invite email IDs and manage shared access permissions.</p>
            ) : (
              <>
                <form onSubmit={handleShareAccessSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                  <div className="lg:col-span-6">
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Email IDs (comma, space, or new-line separated)
                    </label>
                    <textarea
                      rows={2}
                      value={inviteEmailsRaw}
                      onChange={(e) => setInviteEmailsRaw(e.target.value)}
                      placeholder="accountant@gmail.com, site.engineer@gmail.com"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Access Role</label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="admin">Admin</option>
                      <option value="accountant">Accountant</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-medium text-slate-500 mb-1">Designation / Note</label>
                    <input
                      type="text"
                      value={inviteNote}
                      onChange={(e) => setInviteNote(e.target.value)}
                      placeholder="e.g. CA / Site Lead"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <button
                      type="submit"
                      disabled={saving || parsedInviteEmails.length === 0}
                      className="w-full py-2 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>
                        Share {parsedInviteEmails.length > 0 ? `(${parsedInviteEmails.length})` : ''}
                      </span>
                    </button>
                  </div>
                </form>

                {/* Shared Email Invitations List */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-500">
                    Authorized / Shared Email IDs ({accessInvites.length})
                  </div>
                  {accessInvites.length === 0 ? (
                    <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      No additional email IDs added yet. Enter one or more email IDs above to share access to this ERP.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <th className="py-2 px-3 text-left font-medium">Email ID</th>
                            <th className="py-2 px-3 text-left font-medium">Note</th>
                            <th className="py-2 px-3 text-left font-medium">Role</th>
                            <th className="py-2 px-3 text-left font-medium">Status</th>
                            <th className="py-2 px-3 text-right font-medium">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {accessInvites.map((inv) => {
                            const signedInUser = usersList.find(
                              (u) => u.email.toLowerCase() === inv.email.toLowerCase()
                            );
                            return (
                              <tr key={inv.id}>
                                <td className="py-2.5 px-3">
                                  <div className="font-mono font-medium">{inv.email}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {signedInUser ? `Signed in (${signedInUser.displayName})` : 'Pending sign-in'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-500">{inv.note || '—'}</td>
                                <td className="py-2.5 px-3">
                                  <select
                                    value={inv.role}
                                    onChange={async (e) => {
                                      if (!actor) return;
                                      await updateAccessInvite(
                                        inv,
                                        { role: e.target.value as UserRole },
                                        usersList,
                                        actor
                                      );
                                      await refreshData({ skipAutoBackup: true });
                                      toast(`Updated ${inv.email} to ${e.target.value}`);
                                    }}
                                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                                  >
                                    <option value="admin">Admin</option>
                                    <option value="accountant">Accountant</option>
                                    <option value="viewer">Viewer</option>
                                  </select>
                                </td>
                                <td className="py-2.5 px-3">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!actor) return;
                                      await updateAccessInvite(
                                        inv,
                                        { active: !inv.active },
                                        usersList,
                                        actor
                                      );
                                      await refreshData({ skipAutoBackup: true });
                                      toast(`${inv.active ? 'Revoked' : 'Restored'} access for ${inv.email}`);
                                    }}
                                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                      inv.active
                                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300'
                                    }`}
                                  >
                                    {inv.active ? 'Active' : 'Revoked'}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setInviteToDelete(inv)}
                                    title="Remove invitation"
                                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-display font-semibold">Registered User Directory</h3>
              </div>
              {!isAdmin ? (
                <p className="text-xs text-slate-500">Only Admins can view and update registered user roles.</p>
              ) : (
                <div className="space-y-2">
                  {usersList.map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{u.displayName}</div>
                        <div className="text-slate-500 truncate">{u.email}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={u.role}
                          onChange={async (e) => {
                            if (!actor) return;
                            await updateUserRole(u, e.target.value as UserRole, u.active, actor);
                            await refreshData({ skipAutoBackup: true });
                            toast(`Updated ${u.email} to ${e.target.value}`);
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="admin">Admin</option>
                          <option value="accountant">Accountant</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        {u.id !== actor?.uid && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!actor) return;
                              await updateUserRole(u, u.role, !u.active, actor);
                              await refreshData({ skipAutoBackup: true });
                              toast(`${u.active ? 'Disabled' : 'Enabled'} user ${u.email}`);
                            }}
                            className={`px-2 py-1 rounded text-[11px] font-medium ${
                              u.active
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                : 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {u.active ? 'Active' : 'Blocked'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-display font-semibold">Financial Years (April – March)</h3>
              <div className="space-y-2">
                {financialYears.map((fy) => (
                  <div key={fy.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <div className="font-mono font-semibold">{fy.label}</div>
                      <div className="text-slate-500 font-mono">{fy.startDate} to {fy.endDate}</div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!actor) return;
                          await saveMasterRecord('financial_years', fy.id, { isActive: !fy.isActive }, actor, fy.label);
                          await refreshData({ skipAutoBackup: true });
                        }}
                        className={`px-3 py-1 rounded text-xs font-medium ${fy.isActive ? 'bg-emerald-700 text-white' : 'border border-slate-200 dark:border-slate-700'}`}
                      >
                        {fy.isActive ? 'Active' : 'Set Active'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <input
                    type="number"
                    value={fyStartYear}
                    onChange={(e) => setFyStartYear(Number(e.target.value))}
                    className="w-28 px-3 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button type="button" onClick={handleAddFY} disabled={saving} className="px-4 py-1.5 text-xs font-medium rounded-lg bg-blue-700 text-white">
                    Add FY {fyStartYear}-{String(fyStartYear + 1).slice(2)}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. Google Drive Auto-Backup, Excel Import & Local Backup */}
      {tab === 'backup-import' && (
        <div className="space-y-6">
          {/* Google Drive Automatic Backup Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-start gap-2.5">
                <Cloud className="w-5 h-5 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-display font-semibold">Google Drive Automatic Backup</h3>
                  <p className="text-xs text-slate-500">
                    Connect a Google Drive account, select or create a dedicated backup folder, and automatically save snapshots whenever ERP records change.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {driveSessionActive ? (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-medium">
                    Drive Connected ({driveConnectedEmail || actor?.email})
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-medium">
                    Drive Reconnect Needed
                  </span>
                )}
              </div>
            </div>

            {driveEnableUrl && (
              <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <div className="font-semibold">Google Drive API Needs One-Time Activation</div>
                    <p className="text-amber-800 dark:text-amber-300">
                      Your Google account permission succeeded, but the Google Drive API is currently disabled on Google Cloud project <span className="font-mono font-semibold">455884275670</span>. Enable it in Google Cloud Console, wait 1–2 minutes, then click Retry.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={driveEnableUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Enable Google Drive API</span>
                  </a>
                  <button
                    type="button"
                    disabled={driveBusy || loadingFolders}
                    onClick={handleRetryDriveAfterEnable}
                    className="px-3.5 py-2 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-950/60 text-xs font-medium flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFolders || driveBusy ? 'animate-spin' : ''}`} />
                    <span>Retry Connection</span>
                  </button>
                </div>
              </div>
            )}

            {!canWrite ? (
              <p className="text-xs text-slate-500">Accountant or Admin access is required to configure and manage Google Drive backups.</p>
            ) : (
              <>
                {/* Step 1: Connect Google Drive Account */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      1. Google Drive Account
                    </div>
                    <p className="text-xs text-slate-500">
                      {driveSessionActive
                        ? `Connected as ${driveConnectedEmail || actor?.email}. Automatic backups will upload to this Drive account.`
                        : backupSettings?.driveAccountEmail
                        ? `Configured for ${backupSettings.driveAccountEmail}. Reconnect to grant Drive access for this session.`
                        : 'Connect your Google Drive account to browse folders and enable automatic cloud backups.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={driveBusy}
                        onClick={handleConnectDrive}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 flex items-center gap-2 shadow-xs"
                      >
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        </svg>
                        <span>{driveSessionActive ? 'Reconnect / Switch Drive' : 'Connect Google Drive'}</span>
                      </button>
                      {driveSessionActive && (
                        <button
                          type="button"
                          onClick={disconnectGoogleDriveSession}
                          className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Disconnect Session
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Step 3 summary & Auto-backup controls */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      2. Backup Folder &amp; Automation
                    </div>
                    <div className="text-xs">
                      <span className="text-slate-500">Target Folder: </span>
                      {selectedFolderId ? (
                        <span className="font-medium text-blue-700 dark:text-blue-400">
                          {selectedFolderName || 'Selected Folder'} <span className="font-mono text-[11px] text-slate-500">({selectedFolderId})</span>
                        </span>
                      ) : (
                        <span className="text-amber-600">No folder selected yet</span>
                      )}
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={driveEnabled}
                          onChange={(e) => setDriveEnabled(e.target.checked)}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        <span>Enable Google Drive cloud backup</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoBackupOnChange}
                          onChange={(e) => setAutoBackupOnChange(e.target.checked)}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        <span>Automatically back up whenever records are created, edited, or deleted</span>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={driveBusy}
                        onClick={handleSaveDriveBackupConfig}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white flex items-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Backup Settings</span>
                      </button>
                      <button
                        type="button"
                        disabled={driveBusy || !driveSessionActive || !selectedFolderId}
                        onClick={handleManualDriveBackup}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white flex items-center gap-1.5"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>{autoBackupStatus === 'backing-up' ? 'Backing up...' : 'Back Up to Drive Now'}</span>
                      </button>
                    </div>
                    {backupSettings?.lastBackupAt && (
                      <div className="text-[11px] text-slate-500">
                        Last Drive Backup: <span className="font-mono">{new Date(backupSettings.lastBackupAt).toLocaleString()}</span> · {backupSettings.lastBackupFileName}
                      </div>
                    )}
                    {lastBackupError && (
                      <div className="text-[11px] text-amber-600 dark:text-amber-400">
                        {lastBackupError}
                      </div>
                    )}
                  </div>
                </div>

                {/* Folder Picker & Creator when Drive Session is Active */}
                {driveSessionActive && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">Select Existing Google Drive Folder</span>
                        <button
                          type="button"
                          onClick={() => loadFoldersFromDrive(folderSearch)}
                          disabled={loadingFolders}
                          className="text-xs text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
                        >
                          <RefreshCw className={`w-3 h-3 ${loadingFolders ? 'animate-spin' : ''}`} />
                          <span>Refresh</span>
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={folderSearch}
                          onChange={(e) => setFolderSearch(e.target.value)}
                          placeholder="Search Drive folders..."
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() => loadFoldersFromDrive(folderSearch)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Search
                        </button>
                      </div>

                      <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                        {driveFolders.length === 0 ? (
                          <div className="p-3 text-xs text-slate-500">
                            {loadingFolders ? 'Loading folders...' : 'No folders found. Create a new backup folder on the right.'}
                          </div>
                        ) : (
                          driveFolders.map((f) => {
                            const active = selectedFolderId === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => {
                                  setSelectedFolderId(f.id);
                                  setSelectedFolderName(f.name);
                                }}
                                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                  active
                                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 font-medium'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                                  <span className="truncate">{f.name}</span>
                                </span>
                                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>
                            );
                          })
                        )}
                      </div>

                      {/* Create or Paste Folder ID */}
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newFolderName}
                            onChange={(e) => setNewFolderName(e.target.value)}
                            placeholder="New backup folder name"
                            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            disabled={driveBusy}
                            onClick={handleCreateDriveFolder}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-1.5 shrink-0"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                            <span>Create Folder</span>
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={manualFolderIdInput}
                            onChange={(e) => setManualFolderIdInput(e.target.value)}
                            placeholder="Or paste Google Drive Folder ID"
                            className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            disabled={driveBusy || !manualFolderIdInput.trim()}
                            onClick={handleVerifyFolderId}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                          >
                            Use ID
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Backup Files inside Selected Folder */}
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">
                          Backups in {selectedFolderName ? `"${selectedFolderName}"` : 'Selected Folder'}
                        </span>
                        {selectedFolderId && (
                          <button
                            type="button"
                            onClick={() => loadFilesInSelectedFolder(selectedFolderId)}
                            disabled={loadingDriveFiles}
                            className="text-xs text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
                          >
                            <RefreshCw className={`w-3 h-3 ${loadingDriveFiles ? 'animate-spin' : ''}`} />
                            <span>Refresh</span>
                          </button>
                        )}
                      </div>

                      {!selectedFolderId ? (
                        <div className="p-4 text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                          Pick or create a Google Drive folder on the left to view stored backup snapshots.
                        </div>
                      ) : driveFiles.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                          {loadingDriveFiles ? 'Loading backups from folder...' : 'No backup files in this folder yet. Click "Back Up to Drive Now" to save one.'}
                        </div>
                      ) : (
                        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                          {driveFiles.map((file) => (
                            <div key={file.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <div className="font-mono font-medium truncate">{file.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {file.modifiedTime ? new Date(file.modifiedTime).toLocaleString() : '—'}
                                  {file.size ? ` · ${Math.max(1, Math.round(Number(file.size) / 1024))} KB` : ''}
                                </div>
                              </div>
                              {isAdmin && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setDriveFileToRestore(file)}
                                    title="Restore from this Drive backup"
                                    className="px-2 py-1 rounded border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 flex items-center gap-1"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Restore</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDriveFileToDelete(file)}
                                    title="Delete from Drive"
                                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-display font-semibold">Import Opening Balances (Excel)</h3>
              <p className="text-xs text-slate-500">
                Bulk-import Customer &amp; Supplier opening balances from an Excel sheet (.xlsx / .xls).
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={downloadOpeningBalanceTemplate}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Download Template (.xlsx)
                </button>
                {canWrite && (
                  <label className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" /> Import Excel File
                    <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelImport} className="hidden" />
                  </label>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-display font-semibold">Local Export, Backup &amp; Demo Data</h3>
              <p className="text-xs text-slate-500">
                Export all ledgers, invoices, purchases, and masters to Excel or JSON backup, or restore from JSON.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportFullBackupExcel({
                      Sales: sales as unknown as Record<string, unknown>[],
                      Purchases: purchases as unknown as Record<string, unknown>[],
                      Receipts: receipts as unknown as Record<string, unknown>[],
                      Payments: payments as unknown as Record<string, unknown>[],
                      Expenses: expenses as unknown as Record<string, unknown>[],
                      Customers: customers as unknown as Record<string, unknown>[],
                      Suppliers: suppliers as unknown as Record<string, unknown>[],
                      LedgerEntries: ledgerEntries as unknown as Record<string, unknown>[],
                    })
                  }
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export All to Excel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDownloadBackupJSON}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" /> {saving ? 'Preparing...' : 'Download JSON Backup'}
                </button>
                {isAdmin && (
                  <>
                    <label className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-900 text-white cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" /> Restore JSON
                      <input type="file" accept=".json" onChange={handleSelectRestoreFile} className="hidden" />
                    </label>
                    <button
                      type="button"
                      onClick={runDemoSeed}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg border border-blue-600 text-blue-700 dark:text-blue-400 flex items-center gap-1.5"
                    >
                      <Database className="w-3.5 h-3.5" /> Load Demo Seed Data
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {isAdmin && company && (
            <div className="bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/70 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-display font-semibold text-red-800 dark:text-red-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Reset / Clear Selected Company Data ({company.name})</span>
                </h3>
                <p className="text-xs text-red-700/90 dark:text-red-300/80">
                  Saves an automatic full backup (including all bills &amp; voucher attachments) to your connected Google Drive first, then clears all accounting entries and masters for <strong>{company.name}</strong>. Requires the fixed Reset PIN.
                </p>
              </div>
              <button
                type="button"
                onClick={openResetCompanyModal}
                className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 self-start sm:self-center shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset Company Data</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 6. Audit Logs */}
      {tab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-display font-semibold">System Audit Log</h3>
            <p className="text-xs text-slate-500">Immutable record of creations, edits, deletions, reconciliations, backups, and access changes</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-3 text-left font-medium">User</th>
                  <th className="py-2 px-3 text-left font-medium">Role</th>
                  <th className="py-2 px-3 text-left font-medium">Action</th>
                  <th className="py-2 px-3 text-left font-medium">Entity</th>
                  <th className="py-2 px-3 text-left font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.slice(0, 100).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-3 font-mono">{log.userEmail}</td>
                    <td className="py-2.5 px-3 capitalize">{log.userRole}</td>
                    <td className="py-2.5 px-3 font-mono font-medium">{log.action}</td>
                    <td className="py-2.5 px-3">{log.entityType}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Local JSON Restore Confirmation */}
      <ConfirmModal
        open={Boolean(pendingBackup)}
        title="Revert Database to JSON Backup"
        message="Only the differences since this backup will be reverted: deleted records will be restored, edited records reverted, and records added after this backup will be removed. You can undo this restore anytime from the top Undo menu. Proceed?"
        confirmLabel="Revert to Backup"
        danger={false}
        busy={saving}
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingBackup(null)}
      />

      {/* Google Drive Restore Confirmation */}
      <ConfirmModal
        open={Boolean(driveFileToRestore)}
        title="Revert Database to Google Drive Backup"
        message={`This will download "${driveFileToRestore?.name || ''}" and revert only the changes made since that backup (restoring deleted items, reverting edits, and removing post-backup entries). You can undo this restore anytime from the top Undo menu. Continue?`}
        confirmLabel="Revert from Drive"
        danger={false}
        busy={driveBusy}
        onConfirm={handleConfirmRestoreFromDrive}
        onCancel={() => setDriveFileToRestore(null)}
      />

      {/* Google Drive Delete Confirmation */}
      <ConfirmModal
        open={Boolean(driveFileToDelete)}
        title="Delete Backup from Google Drive"
        message={`Are you sure you want to permanently delete "${driveFileToDelete?.name || ''}" from your Google Drive folder? This action cannot be undone.`}
        confirmLabel="Delete File"
        danger
        busy={driveBusy}
        onConfirm={handleConfirmDeleteDriveFile}
        onCancel={() => setDriveFileToDelete(null)}
      />

      {/* Remove Shared Email Access Confirmation */}
      <ConfirmModal
        open={Boolean(inviteToDelete)}
        title="Remove Shared Access Invitation"
        message={`Remove the shared access invitation for ${inviteToDelete?.email || ''}?`}
        confirmLabel="Remove Invitation"
        danger
        busy={saving}
        onConfirm={handleConfirmDeleteInvite}
        onCancel={() => setInviteToDelete(null)}
      />

      {/* Create New Company Modal */}
      {showCreateCompanyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateNewCompanySubmit}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-6"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-base font-display font-semibold">Create New Company Profile</h3>
              </div>
              <button type="button" onClick={() => setShowCreateCompanyModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs sm:text-sm">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Company Display Name *</label>
                <input required value={ncName} onChange={(e) => setNcName(e.target.value)} placeholder="e.g. MP RCC Infrastructure Co." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Legal Name</label>
                <input value={ncLegalName} onChange={(e) => setNcLegalName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">GSTIN</label>
                <input value={ncGstin} onChange={(e) => setNcGstin(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">PAN</label>
                <input value={ncPan} onChange={(e) => setNcPan(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Phone</label>
                <input value={ncPhone} onChange={(e) => setNcPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Email</label>
                <input type="email" value={ncEmail} onChange={(e) => setNcEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Address</label>
                <input value={ncAddress} onChange={(e) => setNcAddress(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">City</label>
                <input value={ncCity} onChange={(e) => setNcCity(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">State</label>
                <input value={ncState} onChange={(e) => setNcState(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">PIN Code</label>
                <input value={ncPincode} onChange={(e) => setNcPincode(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Invoice Prefix</label>
                <input required value={ncInvoicePrefix} onChange={(e) => setNcInvoicePrefix(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Receipt Prefix</label>
                <input required value={ncReceiptPrefix} onChange={(e) => setNcReceiptPrefix(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Payment Prefix</label>
                <input required value={ncPaymentPrefix} onChange={(e) => setNcPaymentPrefix(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Low Balance Alert (₹)</label>
                <FormattedNumberInput value={ncLowBalance} onValueChange={setNcLowBalance} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div className="sm:col-span-2 flex items-center gap-3 pt-4">
                {ncLogoUrl && <img src={ncLogoUrl} alt="New Logo" referrerPolicy="no-referrer" className="w-10 h-10 rounded-lg border object-contain" />}
                <label className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                  Upload Logo
                  <input type="file" accept="image/*" onChange={(e) => handleLogoUpload(e, true)} className="hidden" />
                </label>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={ncEnablePassword}
                  onChange={(e) => setNcEnablePassword(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Protect this company profile with a password (Optional)</span>
              </label>

              {ncEnablePassword && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Password (min 4 chars)</label>
                    <div className="relative">
                      <input
                        type={ncShowPassword ? 'text' : 'password'}
                        required
                        value={ncPassword}
                        onChange={(e) => setNcPassword(e.target.value)}
                        placeholder="Enter company password"
                        className="w-full pl-3 pr-9 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() => setNcShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                      >
                        {ncShowPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Confirm Password</label>
                    <input
                      type={ncShowPassword ? 'text' : 'password'}
                      required
                      value={ncConfirmPassword}
                      onChange={(e) => setNcConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateCompanyModal(false)}
                className="px-4 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white"
              >
                {saving ? 'Creating...' : 'Create & Switch to Company'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset / Clear Selected Company Data Modal */}
      {showResetModal && company && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmResetCompanyData}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Reset Company Data — {company.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Drive auto-backup + fixed PIN verification required
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setShowResetModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
              <div className="font-semibold">What will be cleared for "{company.name}":</div>
              <p className="leading-relaxed">
                All Sale Invoices, Purchase Bills, Receipts, Payments, Expenses, Transfers, Ledger Entries, Customers, Suppliers, Projects, Items, Expense Heads, Bank/Cash Accounts, and Voucher/Bill Attachments belonging to <strong>{company.name}</strong>.
              </p>
              <p className="text-[11px] opacity-90">
                Other company profiles, this company profile header, Financial Years, and Audit Logs are preserved.
              </p>
            </div>

            {/* Mandatory Google Drive Connection Gate */}
            <div
              className={`p-3.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                driveSessionActive
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <Cloud className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold">
                    {driveSessionActive ? 'Google Drive Connected' : 'Google Drive Not Connected'}
                  </div>
                  <div className="text-[11px] truncate">
                    {driveSessionActive
                      ? `Pre-reset backup will upload automatically to ${driveConnectedEmail || 'Google Drive'}${selectedFolderName ? ` (${selectedFolderName})` : ''}.`
                      : 'Connect Google Drive first — an automatic full backup is mandatory before resetting.'}
                  </div>
                </div>
              </div>
              {!driveSessionActive && (
                <button
                  type="button"
                  disabled={driveBusy || resetBusy}
                  onClick={handleConnectDrive}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium shrink-0"
                >
                  Connect Drive
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Fixed Company Reset PIN *
              </label>
              <div className="relative">
                <input
                  type={showResetPin ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={resetPin}
                  onChange={(e) => {
                    setResetPin(e.target.value);
                    setResetError(null);
                  }}
                  placeholder="Enter authorized 10-digit Reset PIN"
                  className="w-full pl-3 pr-10 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPin((v) => !v)}
                  aria-label={showResetPin ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showResetPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={resetConfirmed}
                onChange={(e) => {
                  setResetConfirmed(e.target.checked);
                  setResetError(null);
                }}
                className="mt-0.5 rounded border-slate-300 text-red-700"
              />
              <span>
                I understand that all accounting data for <strong>{company.name}</strong> will be cleared immediately after the Google Drive backup succeeds.
              </span>
            </label>

            {resetError && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {resetError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy || !driveSessionActive || !resetConfirmed}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{resetBusy ? 'Backing Up & Clearing...' : 'Backup to Drive & Clear Data'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
