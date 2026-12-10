import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  clearInMemoryDriveSession,
  db,
  getInMemoryDriveEmail,
  getInMemoryDriveToken,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  SCOPES,
  setInMemoryDriveSession,
  testConnection,
} from '../lib/firebase';
import {
  AccessInvite,
  Account,
  AuditLog,
  BackupSettings,
  ChangeHistoryEntry,
  CompanyProfile,
  Customer,
  Expense,
  ExpenseHead,
  FinancialYear,
  Item,
  LedgerEntry,
  NavSection,
  Payment,
  Project,
  Purchase,
  PurchaseItem,
  Receipt,
  Sale,
  SaleItem,
  Supplier,
  Transfer,
  UserProfile,
  UserRole,
} from '../types/erp';
import { DEFAULT_ORG_ID, emailToInviteId, round2, verifyCompanyPassword } from '../utils/format';
import {
  ActorInfo,
  COMPANY_RESET_PIN,
  MAX_UNDO_HISTORY,
  resetCompanyData,
  saveBackupSettings,
  setActiveAccountingOrgId,
  ShareableMasterCollection,
  syncTrackedChangeHistoryIds,
  undoChangeRecord,
} from '../services/accountingEngine';
import {
  createDriveFolder,
  DriveApiDisabledError,
  getDriveAccountInfo,
  listDriveFolders,
  uploadBackupToDriveFolder,
} from '../services/googleDriveBackup';
import { seedRCCContractorDemoData } from '../services/seedData';
import { exportAllOrgAttachments, getVoucherAttachments } from '../utils/attachments';
import {
  AppThemeConfig,
  applyAppTheme,
  DEFAULT_APP_THEME,
  loadSavedAppTheme,
  normalizeHex,
  THEME_STORAGE_KEY,
  ThemePresetId,
} from '../utils/appTheme';

const ADMIN_EMAIL = 'erprcc1107@gmail.com';
const ACTIVE_ORG_STORAGE_KEY = 'mp_rcc_active_org_id';

export type SettingsTab =
  | 'project-report'
  | 'trial-balance'
  | 'company'
  | 'users-fy'
  | 'backup-import'
  | 'audit';

export type AutoBackupStatus = 'idle' | 'backing-up' | 'synced' | 'needs-reconnect' | 'error';

interface ToastMessage {
  id: string;
  text: string;
  type: 'success' | 'error' | 'info';
}

interface RefreshOptions {
  skipAutoBackup?: boolean;
  orgIdOverride?: string;
}

interface ERPContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  setPreviewRole: (role: UserRole | null) => void;
  canWrite: boolean;
  isAdmin: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;

  darkMode: boolean;
  toggleDarkMode: () => void;
  appTheme: AppThemeConfig;
  setAppThemePreset: (preset: ThemePresetId) => void;
  setCustomThemeColor: (hex: string) => void;
  resetAppTheme: () => void;

  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  openSettingsTab: (tab: SettingsTab) => void;
  mastersTab: ShareableMasterCollection;
  setMastersTab: (tab: ShareableMasterCollection) => void;
  openMastersTab: (tab: ShareableMasterCollection) => void;
  pendingReceiptSaleId: string | null;
  startReceiptForSale: (saleId: string) => void;
  clearPendingReceiptSale: () => void;
  pendingPaymentPurchaseId: string | null;
  startPaymentForPurchase: (purchaseId: string) => void;
  clearPendingPaymentPurchase: () => void;
  globalSearch: string;
  setGlobalSearch: (s: string) => void;

  loadingData: boolean;
  dataError: string | null;
  refreshData: (options?: RefreshOptions) => Promise<void>;
  runDemoSeed: () => Promise<void>;

  selectedFyId: string;
  setSelectedFyId: (fyId: string) => void;
  activeFY: FinancialYear | null;

  companies: CompanyProfile[];
  activeOrgId: string;
  company: CompanyProfile | null;
  isCompanyLocked: boolean;
  unlockedOrgIds: Set<string>;
  pendingUnlockCompany: CompanyProfile | null;
  setPendingUnlockCompany: (company: CompanyProfile | null) => void;
  switchCompany: (target: CompanyProfile) => boolean;
  unlockCompany: (target: CompanyProfile, password: string) => Promise<boolean>;
  markCompanyUnlocked: (orgId: string, setActive?: boolean) => void;
  createCompanyRequestNonce: number;
  requestCreateCompany: () => void;

  financialYears: FinancialYear[];
  usersList: UserProfile[];
  accessInvites: AccessInvite[];
  backupSettings: BackupSettings | null;
  customers: Customer[];
  suppliers: Supplier[];
  projects: Project[];
  items: Item[];
  expenseHeads: ExpenseHead[];
  accounts: Account[];
  sales: Sale[];
  saleItems: SaleItem[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  receipts: Receipt[];
  payments: Payment[];
  expenses: Expense[];
  transfers: Transfer[];
  ledgerEntries: LedgerEntry[];
  auditLogs: AuditLog[];
  changeHistory: ChangeHistoryEntry[];
  undoingChangeId: string | null;
  undoChange: (entry: ChangeHistoryEntry) => Promise<void>;
  undoLatestChange: () => Promise<void>;

  driveSessionActive: boolean;
  driveConnectedEmail: string | null;
  driveEnableUrl: string | null;
  setDriveEnableUrl: (url: string | null) => void;
  autoBackupStatus: AutoBackupStatus;
  lastBackupError: string | null;
  connectGoogleDrive: () => Promise<string | null>;
  disconnectGoogleDriveSession: () => void;
  triggerDriveBackupNow: (overrideFolderId?: string, overrideFolderName?: string) => Promise<void>;
  buildBackupPayload: () => Record<string, unknown>;
  buildBackupPayloadAsync: () => Promise<Record<string, unknown>>;
  resetSelectedCompanyData: (pin: string) => Promise<{ deletedCount: number; backupFileName: string }>;

  actor: ActorInfo | null;
  toast: (text: string, type?: ToastMessage['type']) => void;
  toasts: ToastMessage[];

  getAccountBalance: (accountId: string) => number;
  getCustomerNetBalance: (customerId: string) => { amount: number; type: 'Dr' | 'Cr' };
  getSupplierNetBalance: (supplierId: string) => { amount: number; type: 'Dr' | 'Cr' };
  nextNumber: (prefix: string, existingNos: string[]) => string;
}

const ERPContext = createContext<ERPContextValue | null>(null);

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mp_rcc_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [appTheme, setAppTheme] = useState<AppThemeConfig>(() => {
    const initial = loadSavedAppTheme();
    applyAppTheme(initial);
    return initial;
  });

  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('project-report');
  const [mastersTab, setMastersTab] = useState<ShareableMasterCollection>('customers');
  const [pendingReceiptSaleId, setPendingReceiptSaleId] = useState<string | null>(null);
  const [pendingPaymentPurchaseId, setPendingPaymentPurchaseId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [selectedFyId, setSelectedFyId] = useState<string>('ALL');

  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [companies, setCompanies] = useState<CompanyProfile[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) || DEFAULT_ORG_ID;
      setActiveAccountingOrgId(saved);
      return saved;
    } catch {
      return DEFAULT_ORG_ID;
    }
  });
  const activeOrgIdRef = useRef<string>(activeOrgId);
  const [unlockedOrgIds, setUnlockedOrgIds] = useState<Set<string>>(() => new Set());
  const unlockedOrgIdsRef = useRef<Set<string>>(new Set());
  const [isCompanyLocked, setIsCompanyLocked] = useState<boolean>(false);
  const [pendingUnlockCompany, setPendingUnlockCompany] = useState<CompanyProfile | null>(null);
  const [createCompanyRequestNonce, setCreateCompanyRequestNonce] = useState(0);

  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [financialYears, setFinancialYears] = useState<FinancialYear[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [accessInvites, setAccessInvites] = useState<AccessInvite[]>([]);
  const [backupSettings, setBackupSettings] = useState<BackupSettings | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [expenseHeads, setExpenseHeads] = useState<ExpenseHead[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [changeHistory, setChangeHistory] = useState<ChangeHistoryEntry[]>([]);
  const [undoingChangeId, setUndoingChangeId] = useState<string | null>(null);

  const [driveSessionActive, setDriveSessionActive] = useState<boolean>(Boolean(getInMemoryDriveToken()));
  const [driveConnectedEmail, setDriveConnectedEmail] = useState<string | null>(getInMemoryDriveEmail());
  const [driveEnableUrl, setDriveEnableUrl] = useState<string | null>(null);
  const [autoBackupStatus, setAutoBackupStatus] = useState<AutoBackupStatus>('idle');
  const [lastBackupError, setLastBackupError] = useState<string | null>(null);
  const autoBackupInFlightRef = useRef(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const openSettingsTab = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    setActiveNav('reports-settings');
  }, []);

  const openMastersTab = useCallback((tab: ShareableMasterCollection) => {
    setMastersTab(tab);
    setActiveNav('masters');
  }, []);

  const startReceiptForSale = useCallback((saleId: string) => {
    setPendingReceiptSaleId(saleId);
    setActiveNav('receipts');
  }, []);

  const clearPendingReceiptSale = useCallback(() => {
    setPendingReceiptSaleId(null);
  }, []);

  const startPaymentForPurchase = useCallback((purchaseId: string) => {
    setPendingPaymentPurchaseId(purchaseId);
    setActiveNav('payments');
  }, []);

  const clearPendingPaymentPurchase = useCallback(() => {
    setPendingPaymentPurchaseId(null);
  }, []);

  const requestCreateCompany = useCallback(() => {
    setSettingsTab('company');
    setActiveNav('reports-settings');
    setCreateCompanyRequestNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('mp_rcc_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => setDarkMode((v) => !v), []);

  useEffect(() => {
    applyAppTheme(appTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(appTheme));
    } catch {
      // ignore storage failure
    }
  }, [appTheme]);

  const setAppThemePreset = useCallback((preset: ThemePresetId) => {
    setAppTheme((prev) => ({
      preset,
      customHex: prev.customHex || DEFAULT_APP_THEME.customHex,
    }));
  }, []);

  const setCustomThemeColor = useCallback((hex: string) => {
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    setAppTheme({ preset: 'custom', customHex: normalized });
  }, []);

  const resetAppTheme = useCallback(() => {
    setAppTheme(DEFAULT_APP_THEME);
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        clearInMemoryDriveSession();
        setDriveSessionActive(false);
        setDriveConnectedEmail(null);
        setAutoBackupStatus('idle');
        setChangeHistory([]);
        syncTrackedChangeHistoryIds([]);
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      setDriveSessionActive(Boolean(getInMemoryDriveToken()));
      setDriveConnectedEmail(getInMemoryDriveEmail());

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        // Check if this verified email was invited via Share Access
        let matchingInvite: AccessInvite | null = null;
        if (user.email) {
          try {
            const inviteId = await emailToInviteId(user.email);
            const inviteSnap = await getDoc(doc(db, 'access_invites', inviteId));
            if (inviteSnap.exists()) {
              const invData = inviteSnap.data() as Omit<AccessInvite, 'id'>;
              if (invData.active) {
                matchingInvite = { id: inviteSnap.id, ...invData };
              }
            }
          } catch {
            // No invite exists or permission denied when invite document doesn't exist
          }
        }

        const isBootAdmin = (user.email || '').toLowerCase() === ADMIN_EMAIL;

        if (snap.exists()) {
          const data = snap.data() as Omit<UserProfile, 'id'>;
          // Apply newly granted / updated invitation role on login if applicable
          if (
            matchingInvite &&
            !isBootAdmin &&
            data.active &&
            (data.role !== matchingInvite.role || data.inviteId !== matchingInvite.id)
          ) {
            await updateDoc(userRef, {
              displayName: user.displayName || data.displayName || 'ERP User',
              role: matchingInvite.role,
              inviteId: matchingInvite.id,
              updatedAt: serverTimestamp(),
            });
            setUserProfile({
              id: snap.id,
              ...data,
              role: matchingInvite.role,
              inviteId: matchingInvite.id,
            });
          } else {
            setUserProfile({ id: snap.id, ...data });
          }
        } else {
          const assignedRole: UserRole = isBootAdmin
            ? 'admin'
            : matchingInvite
            ? matchingInvite.role
            : 'viewer';

          const profileData: Omit<UserProfile, 'id'> = {
            orgId: DEFAULT_ORG_ID,
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'ERP User',
            role: assignedRole,
            active: true,
            ...(matchingInvite ? { inviteId: matchingInvite.id } : {}),
          };
          await setDoc(userRef, {
            ...profileData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setUserProfile({ id: user.uid, ...profileData });
        }
      } catch (err) {
        console.error('Auth profile sync error:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const fetchCollection = async <T extends { id: string }>(
    name: string,
    orgId = activeOrgIdRef.current
  ): Promise<T[]> => {
    try {
      const q = query(collection(db, name), where('orgId', '==', orgId), limit(500));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, name);
    }
  };

  const realRole: UserRole =
    (firebaseUser?.email || '').toLowerCase() === ADMIN_EMAIL
      ? 'admin'
      : userProfile?.role || 'viewer';

  const effectiveRole: UserRole =
    realRole === 'admin' && previewRole ? previewRole : realRole;

  const canWrite = effectiveRole === 'admin' || effectiveRole === 'accountant';
  const isAdmin = effectiveRole === 'admin';

  const actor: ActorInfo | null = useMemo(() => {
    if (!firebaseUser) return null;
    return {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      role: realRole,
    };
  }, [firebaseUser, realRole]);

  const executeDriveUpload = useCallback(
    async (
      payloadObj: Record<string, unknown>,
      cfg: BackupSettings,
      currentActor: ActorInfo,
      isAuto: boolean
    ) => {
      const token = getInMemoryDriveToken();
      if (!token) {
        if (isAuto) {
          setAutoBackupStatus('needs-reconnect');
          setLastBackupError('Reconnect your Google Drive account to resume automatic backups.');
        }
        return;
      }
      if (!cfg.driveFolderId) return;
      if (autoBackupInFlightRef.current && isAuto) return;

      autoBackupInFlightRef.current = true;
      setAutoBackupStatus('backing-up');
      setLastBackupError(null);

      try {
        const now = new Date();
        const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const fileName = `MP_RCC_ERP_${isAuto ? 'AutoBackup' : 'Backup'}_${stamp}.json`;
        const uploaded = await uploadBackupToDriveFolder(
          token,
          cfg.driveFolderId,
          fileName,
          JSON.stringify(payloadObj, null, 2)
        );
        const nowIso = now.toISOString();

        await saveBackupSettings(
          {
            driveEnabled: cfg.driveEnabled,
            autoBackupOnChange: cfg.autoBackupOnChange,
            driveAccountEmail: cfg.driveAccountEmail || getInMemoryDriveEmail() || currentActor.email,
            driveFolderId: cfg.driveFolderId,
            driveFolderName: cfg.driveFolderName || '',
            lastBackupAt: nowIso,
            lastBackupFileName: uploaded.name || fileName,
            lastBackupFileId: uploaded.id || '',
          },
          true,
          currentActor,
          isAuto, // Avoid spamming audit_logs on every auto backup
          cfg.orgId || activeOrgIdRef.current
        );

        setBackupSettings((prev) =>
          prev
            ? {
                ...prev,
                lastBackupAt: nowIso,
                lastBackupFileName: uploaded.name || fileName,
                lastBackupFileId: uploaded.id || '',
              }
            : prev
        );
        setAutoBackupStatus('synced');
        setDriveEnableUrl(null);
      } catch (err) {
        if (err instanceof DriveApiDisabledError) {
          setDriveEnableUrl(err.activationUrl);
        }
        const msg = err instanceof Error ? err.message : 'Google Drive backup failed';
        setLastBackupError(msg);
        if (msg.toLowerCase().includes('expired') || msg.includes('401')) {
          clearInMemoryDriveSession();
          setDriveSessionActive(false);
          setAutoBackupStatus('needs-reconnect');
        } else {
          setAutoBackupStatus('error');
        }
        if (!isAuto) {
          throw err;
        }
      } finally {
        autoBackupInFlightRef.current = false;
      }
    },
    []
  );

  const refreshData = useCallback(
    async (options?: RefreshOptions) => {
      if (!firebaseUser) return;
      setLoadingData(true);
      setDataError(null);
      try {
        let compSnap;
        try {
          compSnap = await getDocs(query(collection(db, 'company'), limit(100)));
        } catch (compErr) {
          handleFirestoreError(compErr, OperationType.LIST, 'company');
        }
        const allCompanies = compSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as CompanyProfile))
          .sort((a, b) => {
            if (a.id === 'company-default') return -1;
            if (b.id === 'company-default') return 1;
            return (a.name || '').localeCompare(b.name || '');
          });
        setCompanies(allCompanies);

        const prevOrg = activeOrgIdRef.current;
        let targetOrgId = options?.orgIdOverride || activeOrgIdRef.current || DEFAULT_ORG_ID;
        let comp = allCompanies.find((c) => c.orgId === targetOrgId) || null;
        if (!comp && allCompanies.length > 0 && !options?.orgIdOverride) {
          comp = allCompanies.find((c) => c.orgId === DEFAULT_ORG_ID) || allCompanies[0];
          targetOrgId = comp.orgId;
        }

        activeOrgIdRef.current = targetOrgId;
        setActiveOrgIdState(targetOrgId);
        setActiveAccountingOrgId(targetOrgId);
        try {
          localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, targetOrgId);
        } catch {
          // ignore storage failure
        }
        setCompany(comp);

        const roleNow: UserRole =
          (firebaseUser.email || '').toLowerCase() === ADMIN_EMAIL
            ? 'admin'
            : userProfile?.role || 'viewer';

        // Admin-only user directory & access invites (workspace-wide)
        if (roleNow === 'admin') {
          try {
            const [uList, invList] = await Promise.all([
              fetchCollection<UserProfile>('users', DEFAULT_ORG_ID),
              fetchCollection<AccessInvite>('access_invites', DEFAULT_ORG_ID),
            ]);
            setUsersList(uList);
            setAccessInvites([...invList].sort((a, b) => a.email.localeCompare(b.email)));
          } catch {
            // ignore if not admin yet
          }
        }

        const switchedOrgImmediate = prevOrg !== targetOrgId;
        if (switchedOrgImmediate) {
          setFinancialYears([]);
          setSelectedFyId('ALL');
          setBackupSettings(null);
          setCustomers([]);
          setSuppliers([]);
          setProjects([]);
          setItems([]);
          setExpenseHeads([]);
          setAccounts([]);
          setSales([]);
          setSaleItems([]);
          setPurchases([]);
          setPurchaseItems([]);
          setReceipts([]);
          setPayments([]);
          setExpenses([]);
          setTransfers([]);
          setLedgerEntries([]);
          setAuditLogs([]);
          setChangeHistory([]);
          syncTrackedChangeHistoryIds([]);
        }

        const locked = Boolean(
          comp?.passwordProtected &&
            comp?.passwordHash &&
            !unlockedOrgIdsRef.current.has(targetOrgId)
        );
        setIsCompanyLocked(locked);

        if (locked) {
          if (!switchedOrgImmediate) {
            setFinancialYears([]);
            setSelectedFyId('ALL');
            setBackupSettings(null);
            setCustomers([]);
            setSuppliers([]);
            setProjects([]);
            setItems([]);
            setExpenseHeads([]);
            setAccounts([]);
            setSales([]);
            setSaleItems([]);
            setPurchases([]);
            setPurchaseItems([]);
            setReceipts([]);
            setPayments([]);
            setExpenses([]);
            setTransfers([]);
            setLedgerEntries([]);
            setAuditLogs([]);
            setChangeHistory([]);
            syncTrackedChangeHistoryIds([]);
          }
          return;
        }

        const [
          fyList,
          custList,
          supList,
          projList,
          itemList,
          ehList,
          accList,
          saleList,
          siList,
          purList,
          piList,
          recList,
          payList,
          expList,
          trfList,
          leList,
          logList,
        ] = await Promise.all([
          fetchCollection<FinancialYear>('financial_years', targetOrgId),
          fetchCollection<Customer>('customers', targetOrgId),
          fetchCollection<Supplier>('suppliers', targetOrgId),
          fetchCollection<Project>('projects', targetOrgId),
          fetchCollection<Item>('items', targetOrgId),
          fetchCollection<ExpenseHead>('expense_heads', targetOrgId),
          fetchCollection<Account>('accounts', targetOrgId),
          fetchCollection<Sale>('sales', targetOrgId),
          fetchCollection<SaleItem>('sale_items', targetOrgId),
          fetchCollection<Purchase>('purchases', targetOrgId),
          fetchCollection<PurchaseItem>('purchase_items', targetOrgId),
          fetchCollection<Receipt>('receipts', targetOrgId),
          fetchCollection<Payment>('payments', targetOrgId),
          fetchCollection<Expense>('expenses', targetOrgId),
          fetchCollection<Transfer>('transfers', targetOrgId),
          fetchCollection<LedgerEntry>('ledger_entries', targetOrgId),
          fetchCollection<AuditLog>('audit_logs', targetOrgId),
        ]);

        const sortedFys = [...fyList].sort((a, b) => b.startDate.localeCompare(a.startDate));
        setFinancialYears(sortedFys);
        const switchedOrg = prevOrg !== targetOrgId;
        setSelectedFyId((prev) => {
          if (!switchedOrg && prev !== 'ALL' && sortedFys.some((f) => f.id === prev)) return prev;
          const active = sortedFys.find((f) => f.isActive) || sortedFys[0];
          return active ? active.id : 'ALL';
        });

        setCustomers([...custList].sort((a, b) => a.name.localeCompare(b.name)));
        setSuppliers([...supList].sort((a, b) => a.name.localeCompare(b.name)));
        setProjects([...projList].sort((a, b) => a.code.localeCompare(b.code)));
        setItems([...itemList].sort((a, b) => a.name.localeCompare(b.name)));
        setExpenseHeads([...ehList].sort((a, b) => a.name.localeCompare(b.name)));
        setAccounts([...accList].sort((a, b) => a.name.localeCompare(b.name)));
        setSales([...saleList].sort((a, b) => b.date.localeCompare(a.date)));
        setSaleItems(siList);
        setPurchases([...purList].sort((a, b) => b.date.localeCompare(a.date)));
        setPurchaseItems(piList);
        setReceipts([...recList].sort((a, b) => b.date.localeCompare(a.date)));
        setPayments([...payList].sort((a, b) => b.date.localeCompare(a.date)));
        setExpenses([...expList].sort((a, b) => b.date.localeCompare(a.date)));
        setTransfers([...trfList].sort((a, b) => b.date.localeCompare(a.date)));
        setLedgerEntries([...leList].sort((a, b) => a.date.localeCompare(b.date)));
        setAuditLogs(
          [...logList].sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number })?.seconds || 0;
            const tb = (b.createdAt as { seconds?: number })?.seconds || 0;
            return tb - ta;
          })
        );

        let activeBackupCfg: BackupSettings | null = null;
        if (roleNow === 'admin' || roleNow === 'accountant') {
          try {
            const [bList, chSnap] = await Promise.all([
              fetchCollection<BackupSettings>('backup_settings', targetOrgId),
              getDocs(
                query(collection(db, 'change_history'), where('orgId', '==', targetOrgId), limit(250))
              ),
            ]);
            activeBackupCfg = bList[0] || null;
            setBackupSettings(activeBackupCfg);
            const chList = chSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ChangeHistoryEntry));
            const sortedCh = [...chList]
              .sort((a, b) => (b.seq || 0) - (a.seq || 0))
              .slice(0, MAX_UNDO_HISTORY);
            setChangeHistory(sortedCh);
            syncTrackedChangeHistoryIds(sortedCh.map((c) => c.id));
          } catch {
            // ignore if rules block
          }
        } else {
          setChangeHistory([]);
          syncTrackedChangeHistoryIds([]);
        }

        // Automatic Google Drive backup on data changes
        if (
          !options?.skipAutoBackup &&
          activeBackupCfg?.driveEnabled &&
          activeBackupCfg?.autoBackupOnChange &&
          activeBackupCfg?.driveFolderId &&
          (roleNow === 'admin' || roleNow === 'accountant')
        ) {
          const fallbackAttachmentIds = [
            ...purList.flatMap((p) => getVoucherAttachments(p).map((a) => a.id)),
            ...expList.flatMap((e) => getVoucherAttachments(e).map((a) => a.id)),
          ];
          void (async () => {
            const attachments = await exportAllOrgAttachments(targetOrgId, fallbackAttachmentIds);
            const snapshotPayload = {
              exportedAt: new Date().toISOString(),
              orgId: targetOrgId,
              company: comp ? [comp] : [],
              financial_years: sortedFys,
              customers: custList,
              suppliers: supList,
              projects: projList,
              items: itemList,
              expense_heads: ehList,
              accounts: accList,
              sales: saleList,
              sale_items: siList,
              purchases: purList,
              purchase_items: piList,
              receipts: recList,
              payments: payList,
              expenses: expList,
              transfers: trfList,
              ledger_entries: leList,
              attachments,
            };
            await executeDriveUpload(
              snapshotPayload,
              activeBackupCfg!,
              {
                uid: firebaseUser.uid,
                email: firebaseUser.email || '',
                role: roleNow,
              },
              true
            );
          })();
        } else if (
          activeBackupCfg?.driveEnabled &&
          activeBackupCfg?.autoBackupOnChange &&
          activeBackupCfg?.driveFolderId &&
          !getInMemoryDriveToken()
        ) {
          setAutoBackupStatus('needs-reconnect');
        }
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Failed to load ERP data');
      } finally {
        setLoadingData(false);
      }
    },
    [firebaseUser, userProfile?.role, executeDriveUpload]
  );

  const markCompanyUnlocked = useCallback((orgId: string, setActive = false) => {
    const next = new Set(unlockedOrgIdsRef.current);
    next.add(orgId);
    unlockedOrgIdsRef.current = next;
    setUnlockedOrgIds(next);
    if (setActive) {
      activeOrgIdRef.current = orgId;
      setActiveOrgIdState(orgId);
      setActiveAccountingOrgId(orgId);
      try {
        localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
      } catch {
        // ignore storage error
      }
    }
  }, []);

  const switchCompany = useCallback(
    (target: CompanyProfile): boolean => {
      if (
        target.passwordProtected &&
        target.passwordHash &&
        !unlockedOrgIdsRef.current.has(target.orgId)
      ) {
        setPendingUnlockCompany(target);
        return false;
      }
      activeOrgIdRef.current = target.orgId;
      setActiveOrgIdState(target.orgId);
      setActiveAccountingOrgId(target.orgId);
      try {
        localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, target.orgId);
      } catch {
        // ignore
      }
      void refreshData({ skipAutoBackup: true, orgIdOverride: target.orgId });
      toast(`Switched to ${target.name}`, 'info');
      return true;
    },
    [refreshData, toast]
  );

  const unlockCompany = useCallback(
    async (target: CompanyProfile, password: string): Promise<boolean> => {
      if (!target.passwordHash) {
        markCompanyUnlocked(target.orgId, true);
        setPendingUnlockCompany(null);
        await refreshData({ skipAutoBackup: true, orgIdOverride: target.orgId });
        return true;
      }
      const valid = await verifyCompanyPassword(password, target.passwordHash);
      if (!valid) return false;
      markCompanyUnlocked(target.orgId, true);
      setPendingUnlockCompany(null);
      await refreshData({ skipAutoBackup: true, orgIdOverride: target.orgId });
      toast(`Unlocked ${target.name}`);
      return true;
    },
    [markCompanyUnlocked, refreshData, toast]
  );

  useEffect(() => {
    if (authReady && firebaseUser) {
      refreshData({ skipAutoBackup: true });
    }
  }, [authReady, firebaseUser, refreshData]);

  const activeFY = useMemo(() => {
    if (selectedFyId === 'ALL') return null;
    return financialYears.find((f) => f.id === selectedFyId) || null;
  }, [financialYears, selectedFyId]);

  const signIn = async () => {
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      let resolvedEmail = result.user.email || null;
      try {
        const info = await getDriveAccountInfo(credential.accessToken);
        if (info.emailAddress) resolvedEmail = info.emailAddress;
      } catch {
        // fallback to firebase email
      }
      setInMemoryDriveSession(credential.accessToken, resolvedEmail);
      setDriveSessionActive(true);
      setDriveConnectedEmail(resolvedEmail);
      setAutoBackupStatus('idle');
      setLastBackupError(null);
    }
  };

  const connectGoogleDrive = async (): Promise<string | null> => {
    const driveProvider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      driveProvider.addScope(scope);
    }
    driveProvider.setCustomParameters({ prompt: 'select_account consent' });

    const result = auth.currentUser
      ? await reauthenticateWithPopup(auth.currentUser, driveProvider)
      : await signInWithPopup(auth, driveProvider);

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access permission was not granted.');
    }

    const fallbackEmail = result.user.email || firebaseUser?.email || '';
    setInMemoryDriveSession(credential.accessToken, fallbackEmail);
    setDriveSessionActive(true);
    setDriveConnectedEmail(fallbackEmail);

    try {
      const info = await getDriveAccountInfo(credential.accessToken);
      const email = info.emailAddress || fallbackEmail;
      setInMemoryDriveSession(credential.accessToken, email);
      setDriveConnectedEmail(email);
      setDriveEnableUrl(null);
      setAutoBackupStatus('idle');
      setLastBackupError(null);
      return email;
    } catch (err) {
      if (err instanceof DriveApiDisabledError) {
        setDriveEnableUrl(err.activationUrl);
        setLastBackupError(err.message);
        setAutoBackupStatus('error');
      }
      throw err;
    }
  };

  const disconnectGoogleDriveSession = () => {
    clearInMemoryDriveSession();
    setDriveSessionActive(false);
    setDriveConnectedEmail(null);
    setDriveEnableUrl(null);
    setAutoBackupStatus('idle');
  };

  const buildBackupPayload = useCallback((): Record<string, unknown> => {
    return {
      exportedAt: new Date().toISOString(),
      orgId: activeOrgIdRef.current,
      company: company ? [company] : [],
      financial_years: financialYears,
      customers,
      suppliers,
      projects,
      items,
      expense_heads: expenseHeads,
      accounts,
      sales,
      sale_items: saleItems,
      purchases,
      purchase_items: purchaseItems,
      receipts,
      payments,
      expenses,
      transfers,
      ledger_entries: ledgerEntries,
    };
  }, [
    company,
    financialYears,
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
  ]);

  const buildBackupPayloadAsync = useCallback(async (): Promise<Record<string, unknown>> => {
    const base = buildBackupPayload();
    const fallbackIds = [
      ...purchases.flatMap((p) => getVoucherAttachments(p).map((a) => a.id)),
      ...expenses.flatMap((e) => getVoucherAttachments(e).map((a) => a.id)),
    ];
    const attachments = await exportAllOrgAttachments(activeOrgIdRef.current, fallbackIds);
    return {
      ...base,
      attachments,
    };
  }, [buildBackupPayload, purchases, expenses]);

  const triggerDriveBackupNow = async (
    overrideFolderId?: string,
    overrideFolderName?: string
  ): Promise<void> => {
    if (!actor) throw new Error('You must be signed in.');
    const folderId = overrideFolderId ?? backupSettings?.driveFolderId;
    const folderName = overrideFolderName ?? backupSettings?.driveFolderName ?? '';
    if (!folderId) {
      throw new Error('Select or create a Google Drive backup folder first.');
    }

    const curOrgId = activeOrgIdRef.current;
    const cfg: BackupSettings = backupSettings
      ? { ...backupSettings, driveFolderId: folderId, driveFolderName: folderName }
      : {
          id: curOrgId === DEFAULT_ORG_ID ? 'default' : `bs-${curOrgId}`,
          orgId: curOrgId,
          driveEnabled: true,
          autoBackupOnChange: false,
          driveAccountEmail: driveConnectedEmail || actor.email,
          driveFolderId: folderId,
          driveFolderName: folderName,
        };

    // Ensure settings document exists before executeDriveUpload updates lastBackup fields
    if (!backupSettings) {
      await saveBackupSettings(cfg, false, actor, true, curOrgId);
      setBackupSettings(cfg);
    }

    const payloadWithAttachments = await buildBackupPayloadAsync();
    await executeDriveUpload(payloadWithAttachments, cfg, actor, false);
  };

  const resetSelectedCompanyData = async (
    pin: string
  ): Promise<{ deletedCount: number; backupFileName: string }> => {
    if (!actor || realRole !== 'admin') {
      throw new Error('Only Admin users can reset company data.');
    }
    if (pin.trim() !== COMPANY_RESET_PIN) {
      throw new Error('Incorrect reset security PIN. Please enter the valid 10-digit PIN.');
    }
    const token = getInMemoryDriveToken();
    if (!token) {
      throw new Error(
        'Google Drive is not connected. Connect Google Drive first so a backup can be saved automatically before resetting.'
      );
    }

    const curOrgId = activeOrgIdRef.current;
    const companyName = company?.name || curOrgId;

    // 1. Resolve or auto-create Google Drive backup folder
    let folderId = backupSettings?.driveFolderId || '';
    let folderName = backupSettings?.driveFolderName || '';
    const settingsExisted = Boolean(backupSettings);

    if (!folderId) {
      const folders = await listDriveFolders(token, 'MP RCC ERP Backups');
      const matched = folders.find(
        (f) => f.name.trim().toLowerCase() === 'mp rcc erp backups'
      );
      if (matched) {
        folderId = matched.id;
        folderName = matched.name;
      } else {
        const createdFolder = await createDriveFolder(token, 'MP RCC ERP Backups');
        folderId = createdFolder.id;
        folderName = createdFolder.name;
      }
    }

    // 2. Upload complete pre-reset JSON backup (including all attachments) to Google Drive
    const payload = await buildBackupPayloadAsync();
    const now = new Date();
    const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeCompName = companyName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'Company';
    const fileName = `MP_RCC_ERP_PreReset_${safeCompName}_${stamp}.json`;

    const uploaded = await uploadBackupToDriveFolder(
      token,
      folderId,
      fileName,
      JSON.stringify(payload, null, 2)
    );
    const backupFileName = uploaded.name || fileName;

    await saveBackupSettings(
      {
        driveEnabled: true,
        autoBackupOnChange: backupSettings?.autoBackupOnChange ?? true,
        driveAccountEmail:
          backupSettings?.driveAccountEmail || getInMemoryDriveEmail() || actor.email,
        driveFolderId: folderId,
        driveFolderName: folderName,
        lastBackupAt: now.toISOString(),
        lastBackupFileName: backupFileName,
        lastBackupFileId: uploaded.id || '',
      },
      settingsExisted,
      actor,
      false,
      curOrgId
    );

    // 3. Delete all transactional, master, and attachment data for this company
    const res = await resetCompanyData(curOrgId, actor, companyName);
    await refreshData({ skipAutoBackup: true, orgIdOverride: curOrgId });

    return {
      deletedCount: res.deletedCount,
      backupFileName,
    };
  };

  const logout = async () => {
    setPreviewRole(null);
    unlockedOrgIdsRef.current = new Set();
    setUnlockedOrgIds(new Set());
    setPendingUnlockCompany(null);
    setIsCompanyLocked(false);
    clearInMemoryDriveSession();
    setDriveSessionActive(false);
    setDriveConnectedEmail(null);
    setDriveEnableUrl(null);
    await signOut(auth);
  };

  const runDemoSeed = async () => {
    if (!actor) return;
    setLoadingData(true);
    try {
      await seedRCCContractorDemoData(actor, {
        orgId: activeOrgIdRef.current,
        skipCompanyDoc: Boolean(company),
      });
      await refreshData();
      toast('Sample RCC Contractor data loaded successfully.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to seed data', 'error');
    } finally {
      setLoadingData(false);
    }
  };

  const undoChange = useCallback(
    async (entry: ChangeHistoryEntry) => {
      if (!actor || !canWrite) {
        toast('You do not have permission to undo changes.', 'error');
        return;
      }
      if (entry.undone) {
        toast('This change has already been undone.', 'info');
        return;
      }

      const masterCols = new Set([
        'customers',
        'suppliers',
        'projects',
        'items',
        'expense_heads',
        'accounts',
        'financial_years',
      ]);
      const requiresAdminForUndo =
        entry.action === 'RESTORE' ||
        entry.ops.some(
          (op) =>
            op.col === 'company' ||
            op.col === 'financial_years' ||
            (masterCols.has(op.col) &&
              ((op.before === null && op.after !== null) ||
                (op.before !== null && op.after === null)))
        );

      if (requiresAdminForUndo && realRole !== 'admin') {
        toast('Only Admin users can undo master record creations/deletions, company updates, or restores.', 'error');
        return;
      }

      setUndoingChangeId(entry.id);
      try {
        await undoChangeRecord(entry, actor);
        await refreshData();
        toast(`Undone: ${entry.summary}`);
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Failed to undo change', 'error');
      } finally {
        setUndoingChangeId(null);
      }
    },
    [actor, canWrite, realRole, refreshData, toast]
  );

  const undoLatestChange = useCallback(async () => {
    const latest = changeHistory.find((c) => !c.undone);
    if (!latest) {
      toast('No active changes available to undo.', 'info');
      return;
    }
    await undoChange(latest);
  }, [changeHistory, toast, undoChange]);

  const getAccountBalance = useCallback(
    (accountId: string): number => {
      const acc = accounts.find((a) => a.id === accountId);
      if (!acc) return 0;
      let bal = acc.openingBalance || 0;
      for (const le of ledgerEntries) {
        if (le.ledgerCategory === 'BankCash' && le.ledgerAccountId === accountId) {
          bal += (le.debit || 0) - (le.credit || 0);
        }
      }
      return round2(bal);
    },
    [accounts, ledgerEntries]
  );

  const getCustomerNetBalance = useCallback(
    (customerId: string): { amount: number; type: 'Dr' | 'Cr' } => {
      const cust = customers.find((c) => c.id === customerId);
      if (!cust) return { amount: 0, type: 'Dr' };
      let net = cust.openingBalanceType === 'Dr' ? cust.openingBalance : -cust.openingBalance;
      for (const le of ledgerEntries) {
        if (le.ledgerCategory === 'Customer' && le.ledgerAccountId === customerId) {
          net += (le.debit || 0) - (le.credit || 0);
        }
      }
      const rounded = round2(net);
      return rounded >= 0
        ? { amount: rounded, type: 'Dr' }
        : { amount: Math.abs(rounded), type: 'Cr' };
    },
    [customers, ledgerEntries]
  );

  const getSupplierNetBalance = useCallback(
    (supplierId: string): { amount: number; type: 'Dr' | 'Cr' } => {
      const sup = suppliers.find((s) => s.id === supplierId);
      if (!sup) return { amount: 0, type: 'Cr' };
      let net = sup.openingBalanceType === 'Cr' ? sup.openingBalance : -sup.openingBalance;
      for (const le of ledgerEntries) {
        if (le.ledgerCategory === 'Supplier' && le.ledgerAccountId === supplierId) {
          net += (le.credit || 0) - (le.debit || 0);
        }
      }
      const rounded = round2(net);
      return rounded >= 0
        ? { amount: rounded, type: 'Cr' }
        : { amount: Math.abs(rounded), type: 'Dr' };
    },
    [suppliers, ledgerEntries]
  );

  const nextNumber = useCallback((prefix: string, existingNos: string[]): string => {
    let maxSeq = 0;
    const scoped = existingNos.filter((no) => no.startsWith(prefix));
    for (const no of scoped) {
      const rest = no.slice(prefix.length);
      const match = rest.match(/^(\d+)$/) || no.match(/(\d+)$/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > maxSeq) maxSeq = val;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }, []);

  const value: ERPContextValue = {
    authReady,
    firebaseUser,
    userProfile,
    effectiveRole,
    previewRole,
    setPreviewRole,
    canWrite,
    isAdmin,
    signIn,
    logout,
    darkMode,
    toggleDarkMode,
    appTheme,
    setAppThemePreset,
    setCustomThemeColor,
    resetAppTheme,
    activeNav,
    setActiveNav,
    settingsTab,
    setSettingsTab,
    openSettingsTab,
    mastersTab,
    setMastersTab,
    openMastersTab,
    pendingReceiptSaleId,
    startReceiptForSale,
    clearPendingReceiptSale,
    pendingPaymentPurchaseId,
    startPaymentForPurchase,
    clearPendingPaymentPurchase,
    globalSearch,
    setGlobalSearch,
    loadingData,
    dataError,
    refreshData,
    runDemoSeed,
    selectedFyId,
    setSelectedFyId,
    activeFY,
    companies,
    activeOrgId,
    company,
    isCompanyLocked,
    unlockedOrgIds,
    pendingUnlockCompany,
    setPendingUnlockCompany,
    switchCompany,
    unlockCompany,
    markCompanyUnlocked,
    createCompanyRequestNonce,
    requestCreateCompany,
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
    changeHistory,
    undoingChangeId,
    undoChange,
    undoLatestChange,
    driveSessionActive,
    driveConnectedEmail,
    driveEnableUrl,
    setDriveEnableUrl,
    autoBackupStatus,
    lastBackupError,
    connectGoogleDrive,
    disconnectGoogleDriveSession,
    triggerDriveBackupNow,
    buildBackupPayload,
    buildBackupPayloadAsync,
    resetSelectedCompanyData,
    actor,
    toast,
    toasts,
    getAccountBalance,
    getCustomerNetBalance,
    getSupplierNetBalance,
    nextNumber,
  };

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>;
};

export function useERP(): ERPContextValue {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
