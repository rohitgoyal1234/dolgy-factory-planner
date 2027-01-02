import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  FieldValue,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CompanyType,
  ContainerCategory,
  ContainerStock,
  ContainerStockLog,
  CustomMaterialType,
  DispatchInfo,
  EMPTY_PERMS,
  ENCYCLO_COMPANIES,
  MATERIAL_TYPES,
  MaterialKey,
  MaterialOrder,
  MaterialTypeOption,
  OrderItem,
  OrderMedia,
  PackingStock,
  PackingStockLog,
  Party,
  PermissionKey,
  Permissions,
  Product,
  Section,
  STAGE_EVENTS,
  STAGES,
  StockMaterialType,
  SyncDevice,
  TeamInvite,
  UserProfile,
  Vendor,
  WorkspaceScope,
} from '../types/factory';
import { auth, db, formatFirestoreErrorMessage, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  canProduceQty,
  doesOrderMatchScope,
  doesPartyMatchScope,
  formatReadyBatchNote,
  formatShortDate,
  getContainerStockId,
  getDesignDelayDays,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getMissingMaterials,
  getOrderCompanyType,
  getPackingStockId,
  getPartyCompanyType,
  getProductContainerField,
  getProductLinkedContainerId,
  getProductMediaId,
  getMaterialPhotoId,
  getReceiptNote,
  isContainerCategory,
  isoDate,
  isActiveItem,
  isBuiltinMaterialKey,
  isMaterialsComplete,
  maxProducibleQty,
  slugifyMaterialKey,
  todayMidnightMs,
  DAY_MS,
  computePriority,
} from '../lib/factoryLogic';
import {
  buildPublicTrackingUrl,
  getClientSafeMaterialBreakdown,
  getOrderTrackingSteps,
} from '../lib/shareUtils';

export type MasterType = 'party' | 'product' | 'section' | 'vendor';

export interface NewOrderItemInput {
  productName: string;
  sec: string;
  qty: number;
  mrp: number;
  rate: number;
  pack: string;
  dispatchDate: string;
  refPhoto?: string;
  designPhoto?: string;
  reusedDesignPhoto?: string;
  reusedRefPhoto?: string;
  materialKeys?: MaterialKey[];
}

export interface MaterialChoiceInput {
  key: MaterialKey;
  label: string;
  mode: 'order' | 'inv' | 'later';
  vendorId?: string;
  qty: number;
  invAvailable?: number;
  containerId?: string;
  rackQty?: number;
}

export interface BillEntryInput {
  item: OrderItem;
  key: MaterialKey;
  index: number;
  qtyReceived: number;
  closeShort: boolean;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface FactoryContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  dataLoading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithMobilePassword: (phone: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  can: (perm: PermissionKey) => boolean;
  canViewValues: boolean;

  orders: OrderItem[];
  scopedOrders: OrderItem[];
  hasMoreOrders: boolean;
  loadingMoreOrders: boolean;
  loadMoreOrders: () => Promise<number>;
  loadAllOrders: () => Promise<number>;
  parties: Party[];
  scopedParties: Party[];
  ownParties: Party[];
  thirdPartyParties: Party[];
  workspaceScope: WorkspaceScope;
  setWorkspaceScope: (scope: WorkspaceScope) => void;
  ownCompanyFilter: string;
  setOwnCompanyFilter: (company: string) => void;
  getPartyType: (party?: Pick<Party, 'name' | 'companyType'> | null) => CompanyType;
  getOrderType: (order: Pick<OrderItem, 'party' | 'companyType'>) => CompanyType;
  products: Product[];
  sections: Section[];
  vendors: Vendor[];
  customMaterialTypes: CustomMaterialType[];
  materialTypes: MaterialTypeOption[];
  getMaterialTypeLabel: (key: MaterialKey | string) => string;
  saveMaterialType: (input: { id?: string; label: string; active?: boolean }) => Promise<MaterialKey>;
  toggleMaterialTypeActive: (id: string) => Promise<void>;
  packingStocks: PackingStock[];
  getProductPackingStock: (productName: string) => PackingStock | undefined;
  containerStocks: ContainerStock[];
  getLinkedContainerForProduct: (productName: string, category: ContainerCategory) => ContainerStock | undefined;
  activeSectionNames: string[];
  teamUsers: UserProfile[];
  teamInvites: TeamInvite[];
  syncDevices: SyncDevice[];
  linkedMobile: string;
  linkedDevice: SyncDevice | null;
  isMainSystemDevice: boolean;

  toasts: ToastMessage[];
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: number) => void;

  fetchOrderMedia: (itemId: string) => Promise<OrderMedia | null>;
  findSavedProductDesignPhoto: (productName: string, partyName?: string) => Promise<string>;
  fetchProductMaterialPhotos: (productName: string) => Promise<Partial<Record<MaterialKey, string>>>;
  saveProductMaterialPhoto: (productName: string, key: MaterialKey, photo: string) => Promise<void>;
  mediaCache: Record<string, OrderMedia>;

  createOrder: (
    partyName: string,
    masterDispatchDate: string,
    items: NewOrderItemInput[],
    options?: { isRepeatMode?: boolean; orderDate?: string }
  ) => Promise<{ ordId: string; items: OrderItem[] }>;
  quickAddParty: (name: string, mobile: string, city: string, companyType?: CompanyType) => Promise<void>;
  advanceOrderStage: (
    itemId: string,
    remark?: string,
    batchQtyOverride?: number,
    finalQtyOverride?: number,
    dispatchInfo?: DispatchInfo
  ) => Promise<void>;
  saveDispatchDetails: (itemId: string, info: DispatchInfo) => Promise<void>;
  publishPublicTracking: (item: OrderItem) => Promise<{ trackingId: string; url: string }>;
  setOrderBatchQty: (itemId: string, batchQty: number) => Promise<void>;
  moveToAwaitingMaterials: (
    itemId: string,
    choices: MaterialChoiceInput[],
    designPhoto: string,
    delayReason?: string,
    options?: { photoChanged?: boolean }
  ) => Promise<void>;
  sendOrderToPackingCheck: (
    itemId: string,
    materialKeys: MaterialKey[],
    designPhoto: string,
    delayReason?: string,
    options?: { photoChanged?: boolean; rackCounts?: Partial<Record<MaterialKey, number>> }
  ) => Promise<void>;
  savePackingCheckQty: (
    itemId: string,
    key: MaterialKey,
    index: number,
    physicalQty: number,
    note?: string
  ) => Promise<{ need: number; counted: number; shortfall: number }>;
  addExtraMaterial: (itemId: string, choice: MaterialChoiceInput) => Promise<void>;
  addPendingMaterialToItem: (itemId: string, key: MaterialKey) => Promise<void>;
  removeMaterialFromItem: (itemId: string, key: MaterialKey, index: number) => Promise<void>;
  placePendingMaterialOrder: (itemId: string, key: MaterialKey, index: number, choice: MaterialChoiceInput) => Promise<void>;
  recordMaterialReceipt: (itemId: string, key: MaterialKey, index: number, qty: number, note?: string) => Promise<void>;
  bulkRecordMaterialReceipt: (
    entries: { itemId: string; key: MaterialKey; index: number; qty: number }[]
  ) => Promise<number>;
  closeMaterialShort: (itemId: string, key: MaterialKey, index: number) => Promise<void>;
  submitVendorBill: (vendorName: string, billNo: string, billDate: string, entries: BillEntryInput[]) => Promise<void>;
  reconcilePackingStock: (input: {
    productName: string;
    type: StockMaterialType;
    physicalQty: number;
    note?: string;
    orderItemId?: string;
  }) => Promise<{ bookQty: number; physicalQty: number; wastage: number; excess: number; isOpening: boolean }>;
  addManualStockReceipt: (input: {
    productName: string;
    type: StockMaterialType;
    qty: number;
    note?: string;
  }) => Promise<void>;
  deletePackingStock: (stockId: string, scope?: StockMaterialType | 'all') => Promise<void>;
  saveContainerStock: (input: {
    id?: string;
    name: string;
    category: ContainerCategory;
    openingStock?: number;
    lowAlert?: number;
  }) => Promise<ContainerStock>;
  reconcileContainerStock: (input: {
    containerId: string;
    physicalQty: number;
    note?: string;
    orderItemId?: string;
  }) => Promise<{ bookQty: number; physicalQty: number; wastage: number; excess: number }>;
  addContainerStockReceipt: (input: {
    containerId: string;
    qty: number;
    note?: string;
  }) => Promise<void>;
  deleteContainerStock: (containerId: string) => Promise<void>;
  linkProductContainer: (
    productName: string,
    category: ContainerCategory,
    containerId: string
  ) => Promise<void>;
  saveDesignDelayReason: (itemId: string, reason: string) => Promise<void>;
  replaceDesignPhoto: (itemId: string, photo: string) => Promise<void>;
  updateOrderDetails: (
    itemId: string,
    updates: {
      party?: string;
      brand?: string;
      companyType?: CompanyType;
      rep?: boolean;
      product: string;
      sec: string;
      qty: number;
      batchQty?: number | null;
      finalQty?: number | null;
      mrp: number;
      rate: number;
      pack: string;
      d: string;
      transportName?: string;
      lrNo?: string;
      invoiceNo?: string;
      dispatchNote?: string;
      syncMaterialQty?: boolean;
    },
    reason: string,
    applyDateToAllOrderItems: boolean,
    applyPartyToAllOrderItems?: boolean
  ) => Promise<void>;
  moveStageBack: (itemId: string, targetStage: number, reason: string) => Promise<void>;
  setManualPriority: (itemId: string, pr: '' | 'Critical' | 'High' | 'Medium' | 'Low') => Promise<void>;
  cancelOrReopenOrder: (itemId: string, cancel: boolean, reason?: string) => Promise<void>;

  saveMaster: (type: MasterType, payload: Record<string, unknown>, editId?: string | null) => Promise<void>;
  toggleMasterActive: (type: MasterType, id: string) => Promise<void>;

  inviteTeamMember: (email: string, name: string, role: string, perms: Permissions) => Promise<void>;
  createEmployeeMobileLogin: (input: {
    phone: string;
    name: string;
    password: string;
    role: string;
    perms: Permissions;
  }) => Promise<{ phone: string }>;
  updateTeamUser: (uid: string, name: string, role: string, perms: Permissions, active: boolean) => Promise<void>;
  toggleTeamUserActive: (uid: string) => Promise<void>;
  removeTeamInvite: (email: string) => Promise<void>;
  removeTeamUser: (uid: string) => Promise<void>;

  registerSyncDevice: (phone: string, label: string, roleNote?: string) => Promise<void>;
  toggleSyncDeviceActive: (deviceId: string) => Promise<void>;
  removeSyncDevice: (deviceId: string) => Promise<void>;
  connectThisMobile: (phone: string) => Promise<void>;
  disconnectThisMobile: () => void;
  setAsMainSystem: (val: boolean) => void;

  exportBackupJson: () => string;
  importBackupJson: (rawText: string) => Promise<{ ordersCount: number; mastersCount: number }>;
}

export function normalizeSyncMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function staffEmailFromMobile(raw: string): { digits: string; staffEmail: string } {
  const digits = normalizeSyncMobile(raw);
  if (!/^[0-9]{10}$/.test(digits)) {
    throw new Error('Enter a valid 10-digit mobile number (e.g. 9876543210).');
  }
  return { digits, staffEmail: `emp_${digits}@staff.dolgy.app` };
}

function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Device';
  const ua = navigator.userAgent;
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const os = /android/i.test(ua)
    ? 'Android'
    : /iphone|ipad|ipod/i.test(ua)
      ? 'iPhone/iPad'
      : /windows/i.test(ua)
        ? 'Windows PC'
        : /mac/i.test(ua)
          ? 'Mac'
          : 'Web';
  return `${os} · ${standalone ? 'Installed App' : 'Browser'}`;
}

const FactoryContext = createContext<FactoryContextValue | null>(null);

const BOOTSTRAP_ADMIN_EMAIL = 'contact@encyclo.co.in';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value instanceof FieldValue || value instanceof Timestamp || value instanceof Date) {
    return value;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function FactoryProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeStageOrders, setActiveStageOrders] = useState<OrderItem[]>([]);
  const [recentOrders, setRecentOrders] = useState<OrderItem[]>([]);
  const [archivedOrders, setArchivedOrders] = useState<OrderItem[]>([]);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const historyCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const orders = useMemo(() => {
    const map = new Map<string, OrderItem>();
    for (const o of archivedOrders) map.set(o.id, o);
    for (const o of recentOrders) map.set(o.id, o);
    for (const o of activeStageOrders) map.set(o.id, o);
    return [...map.values()];
  }, [archivedOrders, recentOrders, activeStageOrders]);
  const [parties, setParties] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [customMaterialTypes, setCustomMaterialTypes] = useState<CustomMaterialType[]>([]);
  const materialTypes: MaterialTypeOption[] = useMemo(() => {
    const builtins: MaterialTypeOption[] = MATERIAL_TYPES.map((m) => ({
      key: m.key,
      label: m.label,
      isCustom: false,
      active: true,
    }));
    const seenKeys = new Set(builtins.map((b) => b.key));
    const seenLabels = new Set(builtins.map((b) => b.label.toLowerCase()));
    const extras: MaterialTypeOption[] = [];
    for (const cm of customMaterialTypes) {
      if (cm.active === false) continue;
      if (seenKeys.has(cm.key) || seenLabels.has(cm.label.trim().toLowerCase())) continue;
      seenKeys.add(cm.key);
      seenLabels.add(cm.label.trim().toLowerCase());
      extras.push({
        key: cm.key,
        label: cm.label,
        isCustom: true,
        id: cm.id,
        active: true,
      });
    }
    return [...builtins, ...extras];
  }, [customMaterialTypes]);

  const getMaterialTypeLabel = useCallback(
    (key: MaterialKey | string): string => {
      const found =
        materialTypes.find((m) => m.key === key) ||
        customMaterialTypes.find((m) => m.key === key);
      if (found) return found.label;
      return key.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
    },
    [customMaterialTypes, materialTypes]
  );
  const [packingStocks, setPackingStocks] = useState<PackingStock[]>([]);
  const [containerStocks, setContainerStocks] = useState<ContainerStock[]>([]);
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);
  const [teamInvites, setTeamInvites] = useState<TeamInvite[]>([]);
  const [syncDevices, setSyncDevices] = useState<SyncDevice[]>([]);
  const [linkedMobile, setLinkedMobile] = useState<string>(() => {
    try {
      return localStorage.getItem('dolgy_sync_mobile') || '';
    } catch {
      return '';
    }
  });
  const [isMainSystemDevice, setIsMainSystemDevice] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dolgy_main_system') === '1';
    } catch {
      return false;
    }
  });
  const [workspaceScope, setWorkspaceScopeState] = useState<WorkspaceScope>(() => {
    try {
      const saved = localStorage.getItem('dolgy_workspace_scope');
      if (saved === 'third_party' || saved === 'own' || saved === 'all') return saved;
    } catch {
      // Ignore storage error
    }
    return 'third_party';
  });
  const [ownCompanyFilter, setOwnCompanyFilterState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('dolgy_own_company_filter') || 'ALL';
      if (saved.trim().toLowerCase() === 'encyclo essentials') return 'ALL';
      return saved === 'Encyclo Wellness' ? 'Encyclo Wellness Pvt. Ltd.' : saved;
    } catch {
      return 'ALL';
    }
  });
  const setWorkspaceScope = useCallback((scope: WorkspaceScope) => {
    setWorkspaceScopeState(scope);
    try {
      localStorage.setItem('dolgy_workspace_scope', scope);
    } catch {
      // Ignore storage error
    }
  }, []);
  const setOwnCompanyFilter = useCallback((company: string) => {
    setOwnCompanyFilterState(company || 'ALL');
    try {
      localStorage.setItem('dolgy_own_company_filter', company || 'ALL');
    } catch {
      // Ignore storage error
    }
  }, []);

  const getPartyType = useCallback(
    (party?: Pick<Party, 'name' | 'companyType'> | null) => getPartyCompanyType(party),
    []
  );
  const getOrderType = useCallback(
    (order: Pick<OrderItem, 'party' | 'companyType'>) => getOrderCompanyType(order, parties),
    [parties]
  );
  const ownParties = useMemo(
    () => parties.filter((p) => getPartyCompanyType(p) === 'own'),
    [parties]
  );
  const thirdPartyParties = useMemo(
    () => parties.filter((p) => getPartyCompanyType(p) === 'third_party'),
    [parties]
  );
  const scopedParties = useMemo(
    () => parties.filter((p) => doesPartyMatchScope(p, workspaceScope, ownCompanyFilter)),
    [parties, workspaceScope, ownCompanyFilter]
  );
  const scopedOrders = useMemo(
    () => orders.filter((o) => doesOrderMatchScope(o, workspaceScope, ownCompanyFilter, parties)),
    [orders, workspaceScope, ownCompanyFilter, parties]
  );
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const [mediaCache, setMediaCache] = useState<Record<string, OrderMedia>>({});
  const mediaCacheRef = useRef<Record<string, OrderMedia>>({});
  const missingMediaRef = useRef<Set<string>>(new Set());
  const inflightMediaRef = useRef<Map<string, Promise<OrderMedia | null>>>(new Map());

  const cacheOrderMedia = useCallback((itemId: string, media: OrderMedia) => {
    missingMediaRef.current.delete(itemId);
    mediaCacheRef.current[itemId] = media;
    setMediaCache((prev) => ({ ...prev, [itemId]: media }));
  }, []);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dolgy_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('dolgy_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  const toastCounter = useRef(0);
  const lastToastRef = useRef<{ text: string; tone: string; at: number }>({ text: '', tone: '', at: 0 });
  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    const now = Date.now();
    if (
      lastToastRef.current.text === cleanText &&
      lastToastRef.current.tone === tone &&
      now - lastToastRef.current.at < 1500
    ) {
      return;
    }
    lastToastRef.current = { text: cleanText, tone, at: now };
    const id = ++toastCounter.current;
    setToasts((prev) => [...prev, { id, text: cleanText, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const reportFirestoreError = useCallback(
    (err: unknown, operationType: OperationType, path: string | null): never => {
      showToast(formatFirestoreErrorMessage(err), 'error');
      return handleFirestoreError(err, operationType, path);
    },
    [showToast]
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Auth + Profile Provisioning
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setActiveStageOrders([]);
        setRecentOrders([]);
        setArchivedOrders([]);
        setHasMoreOrders(false);
        historyCursorRef.current = null;
        setParties([]);
        setProducts([]);
        setSections([]);
        setVendors([]);
        setPackingStocks([]);
        setTeamUsers([]);
        setTeamInvites([]);
        setSyncDevices([]);
        mediaCacheRef.current = {};
        missingMediaRef.current.clear();
        inflightMediaRef.current.clear();
        setMediaCache({});
        setAuthReady(true);
        setDataLoading(false);
        return;
      }

      const emailLower = (user.email || '').toLowerCase();
      const userRef = doc(db, 'users', user.uid);

      try {
        const snap = await getDoc(userRef);
        const isStaffPassword =
          emailLower.endsWith('@staff.dolgy.app') ||
          user.providerData.some((p) => p.providerId === 'password');

        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
        } else if (isStaffPassword) {
          // Staff password logins can only be provisioned by an Admin; never self-register
          setProfile({
            uid: user.uid,
            email: emailLower,
            name: 'Access Pending or Removed',
            role: 'Pending',
            active: false,
            perms: { ...EMPTY_PERMS },
          });
        } else {
          // Check if bootstrapped admin or invited
          let role = 'Pending';
          let active = false;
          let perms: Permissions = { ...EMPTY_PERMS };

          if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
            role = 'Admin';
            active = true;
            perms = {
              order: true,
              party: true,
              design: true,
              material: true,
              production: true,
              masters: true,
              values: true,
              admin: true,
            };
          } else if (emailLower) {
            try {
              const inviteSnap = await getDoc(doc(db, 'teamInvites', emailLower));
              if (inviteSnap.exists()) {
                const inv = inviteSnap.data() as TeamInvite;
                role = inv.role;
                perms = inv.perms;
                active = true;
              }
            } catch {
              // No invite found or not permitted
            }
          }

          const newProfile: UserProfile = {
            uid: user.uid,
            email: emailLower,
            name: user.displayName || emailLower.split('@')[0] || 'Factory User',
            role,
            active,
            perms,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          setProfile(newProfile);
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Live snapshot of own user profile so Admin updates reflect immediately
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile({
            uid,
            email: (firebaseUser.email || '').toLowerCase(),
            name: 'Account Removed',
            role: 'Pending',
            active: false,
            perms: { ...EMPTY_PERMS },
          });
        }
      },
      (err) => reportFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
    return unsub;
  }, [authReady, firebaseUser, reportFirestoreError]);

  const can = useCallback(
    (perm: PermissionKey) => {
      if (!profile || !profile.active || profile.role === 'Pending') return false;
      return Boolean(profile.perms?.admin || profile.perms?.[perm]);
    },
    [profile]
  );

  const canViewValues = useMemo(() => can('values'), [can]);
  const isActiveMember = Boolean(profile && profile.active && profile.role !== 'Pending');
  const isAdmin = can('admin');

  // Attach factory workspace listeners when active member
  useEffect(() => {
    if (!authReady || !firebaseUser || !isActiveMember) {
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let cancelled = false;
    const loadedCols = new Set<string>();
    const markLoaded = (colKey: string) => {
      loadedCols.add(colKey);
      if (loadedCols.size >= 6) setDataLoading(false);
    };

    // 1) Live active orders (< stage 6) — never clipped even if 10,000+ orders are dispatched
    const unsubActiveOrders = onSnapshot(
      query(collection(db, 'orderItems'), where('stage', '<', 6), limit(2000)),
      (snap) => {
        setActiveStageOrders(snap.docs.map((d) => d.data() as OrderItem));
        markLoaded('activeOrders');
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'orderItems')
    );

    // 2) Live most-recently-updated orders (keeps today's dispatches & newest ORD numbers live)
    const unsubRecentOrders = onSnapshot(
      query(collection(db, 'orderItems'), orderBy('updatedAt', 'desc'), limit(60)),
      (snap) => {
        setRecentOrders(snap.docs.map((d) => d.data() as OrderItem));
        markLoaded('recentOrders');
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'orderItems')
    );

    // 3) One-time paginated fetch for newest 500 historical/dispatched orders (cursor for Load More)
    historyCursorRef.current = null;
    getDocs(query(collection(db, 'orderItems'), orderBy('createdAt', 'desc'), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        setArchivedOrders(snap.docs.map((d) => d.data() as OrderItem));
        historyCursorRef.current = snap.docs.length ? snap.docs[snap.docs.length - 1] : null;
        setHasMoreOrders(snap.docs.length === 500);
      })
      .catch((err) => reportFirestoreError(err, OperationType.LIST, 'orderItems'));

    const unsubParties = onSnapshot(
      query(collection(db, 'parties'), limit(1000)),
      (snap) => {
        setParties(snap.docs.map((d) => d.data() as Party));
        markLoaded('parties');
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'parties')
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), limit(1000)),
      (snap) => {
        setProducts(snap.docs.map((d) => d.data() as Product));
        markLoaded('products');
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubSections = onSnapshot(
      query(collection(db, 'sections'), limit(200)),
      (snap) => {
        setSections(snap.docs.map((d) => d.data() as Section));
        markLoaded('sections');
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'sections')
    );

    const unsubVendors = onSnapshot(
      query(collection(db, 'vendors'), limit(500)),
      (snap) => {
        setVendors(snap.docs.map((d) => d.data() as Vendor));
        markLoaded('vendors');
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'vendors')
    );

    const unsubPackingStock = onSnapshot(
      query(collection(db, 'packingStock'), limit(1000)),
      (snap) => {
        setPackingStocks(
          snap.docs
            .map((d) => d.data() as PackingStock)
            .sort((a, b) => a.product.localeCompare(b.product))
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'packingStock')
    );

    const unsubContainerStock = onSnapshot(
      query(collection(db, 'containerStock'), limit(1000)),
      (snap) => {
        setContainerStocks(
          snap.docs
            .map((d) => d.data() as ContainerStock)
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'containerStock')
    );

    const unsubSyncDevices = onSnapshot(
      query(collection(db, 'syncDevices'), limit(100)),
      (snap) => {
        setSyncDevices(
          snap.docs
            .map((d) => d.data() as SyncDevice)
            .sort((a, b) => a.label.localeCompare(b.label))
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'syncDevices')
    );

    const unsubMaterialTypes = onSnapshot(
      query(collection(db, 'materialTypes'), limit(200)),
      (snap) => {
        setCustomMaterialTypes(
          snap.docs
            .map((d) => d.data() as CustomMaterialType)
            .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.label.localeCompare(b.label))
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'materialTypes')
    );

    return () => {
      cancelled = true;
      unsubActiveOrders();
      unsubRecentOrders();
      unsubParties();
      unsubProducts();
      unsubSections();
      unsubVendors();
      unsubPackingStock();
      unsubContainerStock();
      unsubSyncDevices();
      unsubMaterialTypes();
    };
  }, [authReady, firebaseUser, isActiveMember, reportFirestoreError]);

  // Admin-only listeners for Users and Invites
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) return;
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(250)),
      (snap) => {
        setTeamUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'users')
    );
    const unsubInvites = onSnapshot(
      query(collection(db, 'teamInvites'), limit(250)),
      (snap) => {
        setTeamInvites(snap.docs.map((d) => d.data() as TeamInvite));
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'teamInvites')
    );
    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [authReady, firebaseUser, isAdmin, reportFirestoreError]);

  const loadMoreOrders = useCallback(async (): Promise<number> => {
    if (!authReady || !firebaseUser || !isActiveMember || !historyCursorRef.current || loadingMoreOrders) {
      return 0;
    }
    setLoadingMoreOrders(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'orderItems'),
          orderBy('createdAt', 'desc'),
          startAfter(historyCursorRef.current),
          limit(500)
        )
      );
      const batchDocs = snap.docs.map((d) => d.data() as OrderItem);
      if (batchDocs.length > 0) {
        setArchivedOrders((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...batchDocs.filter((x) => !seen.has(x.id))];
        });
        historyCursorRef.current = snap.docs[snap.docs.length - 1];
      }
      setHasMoreOrders(snap.docs.length === 500);
      if (batchDocs.length > 0) {
        showToast(`Loaded ${batchDocs.length.toLocaleString()} older order items`, 'success');
      }
      return batchDocs.length;
    } catch (err) {
      throw reportFirestoreError(err, OperationType.LIST, 'orderItems');
    } finally {
      setLoadingMoreOrders(false);
    }
  }, [authReady, firebaseUser, isActiveMember, loadingMoreOrders, reportFirestoreError, showToast]);

  const loadAllOrders = useCallback(async (): Promise<number> => {
    if (!authReady || !firebaseUser || !isActiveMember || !historyCursorRef.current || loadingMoreOrders) {
      return 0;
    }
    setLoadingMoreOrders(true);
    let loadedTotal = 0;
    try {
      let cursor = historyCursorRef.current;
      for (let page = 0; page < 50 && cursor; page++) {
        const snap = await getDocs(
          query(
            collection(db, 'orderItems'),
            orderBy('createdAt', 'desc'),
            startAfter(cursor),
            limit(500)
          )
        );
        const batchDocs = snap.docs.map((d) => d.data() as OrderItem);
        loadedTotal += batchDocs.length;
        if (batchDocs.length > 0) {
          setArchivedOrders((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            return [...prev, ...batchDocs.filter((x) => !seen.has(x.id))];
          });
          cursor = snap.docs[snap.docs.length - 1];
          historyCursorRef.current = cursor;
        }
        if (snap.docs.length < 500) {
          setHasMoreOrders(false);
          break;
        }
      }
      if (loadedTotal > 0) {
        showToast(`Loaded ${loadedTotal.toLocaleString()} older order items`, 'success');
      }
      return loadedTotal;
    } catch (err) {
      throw reportFirestoreError(err, OperationType.LIST, 'orderItems');
    } finally {
      setLoadingMoreOrders(false);
    }
  }, [authReady, firebaseUser, isActiveMember, loadingMoreOrders, reportFirestoreError, showToast]);

  const activeSectionNames = useMemo(() => {
    const fromDb = sections.filter((s) => s.active).map((s) => s.name);
    if (fromDb.length > 0) return fromDb;
    return ['Syrup', 'Capsule', 'Facewash', 'Shampoo', 'Cream', 'Tablet', 'Oil'];
  }, [sections]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithMobilePassword = useCallback(async (phoneRaw: string, password: string) => {
    const { staffEmail } = staffEmailFromMobile(phoneRaw);
    if (!password) {
      throw new Error('Enter your password.');
    }
    try {
      await signInWithEmailAndPassword(auth, staffEmail, password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        throw new Error(
          'Mobile + Password sign-in is not enabled yet in Firebase Console. Ask Admin to enable Email/Password under Authentication -> Sign-in method.'
        );
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        throw new Error('Incorrect mobile number or password. Please check with your Admin.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Too many wrong attempts. Please wait a few minutes and try again.');
      }
      if (code === 'auth/user-disabled') {
        throw new Error('This login has been disabled by Admin.');
      }
      throw err;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const fetchOrderMedia = useCallback(async (itemId: string): Promise<OrderMedia | null> => {
    if (!itemId) return null;
    if (mediaCacheRef.current[itemId]) return mediaCacheRef.current[itemId];
    if (missingMediaRef.current.has(itemId)) return null;
    const pending = inflightMediaRef.current.get(itemId);
    if (pending) return pending;

    const req = (async () => {
      try {
        const snap = await getDoc(doc(db, 'orderMedia', itemId));
        if (snap.exists()) {
          const data = snap.data() as OrderMedia;
          cacheOrderMedia(itemId, data);
          return data;
        }
        missingMediaRef.current.add(itemId);
        return null;
      } catch (err) {
        throw reportFirestoreError(err, OperationType.GET, `orderMedia/${itemId}`);
      } finally {
        inflightMediaRef.current.delete(itemId);
      }
    })();

    inflightMediaRef.current.set(itemId, req);
    return req;
  }, [cacheOrderMedia, reportFirestoreError]);

  const findSavedProductDesignPhoto = useCallback(
    async (productName: string, partyName?: string): Promise<string> => {
      const cleanName = productName.trim();
      if (!cleanName) return '';
      const pmId = getProductMediaId(cleanName);
      try {
        const pmMedia = await fetchOrderMedia(pmId);
        if (pmMedia?.designPhoto) return pmMedia.designPhoto;
      } catch {
        // Non-fatal fallback to historical orders
      }

      const prodLower = cleanName.toLowerCase();
      const partyLower = (partyName || '').trim().toLowerCase();
      const candidates = ordersRef.current
        .filter((o) => o.hasPhoto && (o.product || '').trim().toLowerCase() === prodLower)
        .sort((a, b) => {
          if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
          if (partyLower) {
            const aSame = (a.party || '').trim().toLowerCase() === partyLower ? 0 : 1;
            const bSame = (b.party || '').trim().toLowerCase() === partyLower ? 0 : 1;
            if (aSame !== bSame) return aSame - bSame;
          }
          return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
        });

      for (const cand of candidates) {
        try {
          const media = await fetchOrderMedia(cand.id);
          if (media?.designPhoto) return media.designPhoto;
        } catch {
          // Continue checking older orders
        }
      }
      return '';
    },
    [fetchOrderMedia]
  );

  const linkedDevice = useMemo(
    () => (linkedMobile ? syncDevices.find((d) => d.id === linkedMobile) || null : null),
    [linkedMobile, syncDevices]
  );

  const lastHeartbeatRef = useRef(0);
  useEffect(() => {
    if (!authReady || !firebaseUser || !isActiveMember || !linkedDevice || !linkedDevice.active) {
      return;
    }
    const now = Date.now();
    if (now - lastHeartbeatRef.current < 120_000) return;
    lastHeartbeatRef.current = now;
    updateDoc(doc(db, 'syncDevices', linkedDevice.id), {
      lastSeenAt: now,
      lastPlatform: detectPlatformLabel().slice(0, 100),
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Non-fatal heartbeat failure when offline
    });
  }, [authReady, firebaseUser, isActiveMember, linkedDevice]);

  const baseActorName = profile?.name || 'Admin';
  const actorName =
    linkedDevice && linkedDevice.active
      ? `${linkedDevice.label} (${linkedDevice.phone})`
      : profile?.phone
        ? `${baseActorName} (${profile.phone})`
        : baseActorName;
  const actorUid = firebaseUser?.uid || '';

  const getProductPackingStock = useCallback(
    (productName: string) => {
      const targetId = getPackingStockId(productName);
      const norm = (productName || '').trim().toLowerCase().replace(/\s+/g, ' ');
      return (
        packingStocks.find((s) => s.id === targetId) ||
        packingStocks.find((s) => (s.product || '').trim().toLowerCase().replace(/\s+/g, ' ') === norm)
      );
    },
    [packingStocks]
  );

  const loadOrInitStockDraft = useCallback(
    async (
      productName: string,
      workingMap: Map<string, { exists: boolean; data: PackingStock }>
    ): Promise<{ exists: boolean; data: PackingStock }> => {
      const trimmedName = productName.trim().slice(0, 150) || 'Product';
      const stockId = getPackingStockId(trimmedName);
      const cached = workingMap.get(stockId);
      if (cached) return cached;

      const inMem = packingStocks.find((s) => s.id === stockId);
      let existingData: PackingStock | null = inMem ? JSON.parse(JSON.stringify(inMem)) : null;

      if (!existingData) {
        try {
          const snap = await getDoc(doc(db, 'packingStock', stockId));
          if (snap.exists()) {
            existingData = snap.data() as PackingStock;
          }
        } catch {
          // Non-fatal fallback
        }
      }

      const entry = existingData
        ? { exists: true, data: { ...existingData, logs: [...(existingData.logs || [])] } }
        : {
            exists: false,
            data: {
              id: stockId,
              product: trimmedName,
              labelStock: 0,
              outerStock: 0,
              labelReceivedTotal: 0,
              labelDispatchedTotal: 0,
              labelWastageTotal: 0,
              outerReceivedTotal: 0,
              outerDispatchedTotal: 0,
              outerWastageTotal: 0,
              logs: [],
              createdBy: actorUid,
            } satisfies PackingStock,
          };
      workingMap.set(stockId, entry);
      return entry;
    },
    [actorUid, packingStocks]
  );

  const writeStockDraftsToBatch = useCallback(
    (
      batch: ReturnType<typeof writeBatch>,
      workingMap: Map<string, { exists: boolean; data: PackingStock }>
    ) => {
      const clampQty = (n: number) => Math.min(100_000_000, Math.max(0, Math.round(n || 0)));
      for (const [stockId, entry] of workingMap.entries()) {
        const ref = doc(db, 'packingStock', stockId);
        const cleanLogs = (entry.data.logs || []).slice(-30).map((l) =>
          stripUndefined({
            ...l,
            by: String(l.by || 'Staff').slice(0, 100),
            ...(l.note ? { note: String(l.note).slice(0, 200) } : {}),
          })
        );
        const baseFields = stripUndefined({
          labelStock: clampQty(entry.data.labelStock),
          outerStock: clampQty(entry.data.outerStock),
          labelReceivedTotal: clampQty(entry.data.labelReceivedTotal),
          labelDispatchedTotal: clampQty(entry.data.labelDispatchedTotal),
          labelWastageTotal: clampQty(entry.data.labelWastageTotal),
          outerReceivedTotal: clampQty(entry.data.outerReceivedTotal),
          outerDispatchedTotal: clampQty(entry.data.outerDispatchedTotal),
          outerWastageTotal: clampQty(entry.data.outerWastageTotal),
          ...(entry.data.lastLabelCheckAt !== undefined
            ? { lastLabelCheckAt: entry.data.lastLabelCheckAt }
            : {}),
          ...(entry.data.lastLabelCheckBy !== undefined
            ? { lastLabelCheckBy: String(entry.data.lastLabelCheckBy).slice(0, 120) }
            : {}),
          ...(entry.data.lastOuterCheckAt !== undefined
            ? { lastOuterCheckAt: entry.data.lastOuterCheckAt }
            : {}),
          ...(entry.data.lastOuterCheckBy !== undefined
            ? { lastOuterCheckBy: String(entry.data.lastOuterCheckBy).slice(0, 120) }
            : {}),
          logs: cleanLogs,
          updatedAt: serverTimestamp(),
        });

        if (entry.exists) {
          batch.update(ref, baseFields);
        } else {
          batch.set(
            ref,
            stripUndefined({
              id: stockId,
              product: entry.data.product,
              ...baseFields,
              createdBy: actorUid,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
    },
    [actorUid]
  );

  const getLinkedContainerForProduct = useCallback(
    (productName: string, category: ContainerCategory) => {
      const norm = (productName || '').trim().toLowerCase();
      const prod = products.find((p) => (p.name || '').trim().toLowerCase() === norm);
      const cid = getProductLinkedContainerId(prod, category);
      if (!cid) return undefined;
      return containerStocks.find((c) => c.id === cid && c.active !== false);
    },
    [containerStocks, products]
  );

  const resolveOrderContainerId = useCallback(
    (o: OrderItem, category: ContainerCategory): string => {
      const explicit = o.mat?.[category]?.find((m) => m.containerId)?.containerId;
      if (explicit) return explicit;
      const norm = (o.product || '').trim().toLowerCase();
      const prod = products.find((p) => (p.name || '').trim().toLowerCase() === norm);
      return getProductLinkedContainerId(prod, category);
    },
    [products]
  );

  const loadOrInitContainerDraft = useCallback(
    async (
      containerId: string,
      workingMap: Map<string, { exists: boolean; data: ContainerStock }>
    ): Promise<{ exists: boolean; data: ContainerStock } | null> => {
      if (!containerId) return null;
      const cached = workingMap.get(containerId);
      if (cached) return cached;

      const inMem = containerStocks.find((c) => c.id === containerId);
      let existingData: ContainerStock | null = inMem ? JSON.parse(JSON.stringify(inMem)) : null;

      if (!existingData) {
        try {
          const snap = await getDoc(doc(db, 'containerStock', containerId));
          if (snap.exists()) {
            existingData = snap.data() as ContainerStock;
          }
        } catch {
          return null;
        }
      }
      if (!existingData) return null;

      const entry = { exists: true, data: { ...existingData, logs: [...(existingData.logs || [])] } };
      workingMap.set(containerId, entry);
      return entry;
    },
    [containerStocks]
  );

  const writeContainerDraftsToBatch = useCallback(
    (
      batch: ReturnType<typeof writeBatch>,
      workingMap: Map<string, { exists: boolean; data: ContainerStock }>
    ) => {
      const clampQty = (n: number) => Math.min(100_000_000, Math.max(0, Math.round(n || 0)));
      for (const [containerId, entry] of workingMap.entries()) {
        const ref = doc(db, 'containerStock', containerId);
        const cleanLogs = (entry.data.logs || []).slice(-30).map((l) =>
          stripUndefined({
            ...l,
            by: String(l.by || 'Staff').slice(0, 100),
            ...(l.note ? { note: String(l.note).slice(0, 200) } : {}),
          })
        );
        const baseFields = stripUndefined({
          name: String(entry.data.name || '').trim().slice(0, 150),
          category: entry.data.category,
          stock: clampQty(entry.data.stock),
          receivedTotal: clampQty(entry.data.receivedTotal),
          dispatchedTotal: clampQty(entry.data.dispatchedTotal),
          wastageTotal: clampQty(entry.data.wastageTotal),
          ...(entry.data.lowAlert !== undefined ? { lowAlert: clampQty(entry.data.lowAlert) } : {}),
          ...(entry.data.lastCheckAt !== undefined ? { lastCheckAt: entry.data.lastCheckAt } : {}),
          ...(entry.data.lastCheckBy !== undefined
            ? { lastCheckBy: String(entry.data.lastCheckBy).slice(0, 120) }
            : {}),
          logs: cleanLogs,
          active: entry.data.active !== false,
          updatedAt: serverTimestamp(),
        });
        if (entry.exists) {
          batch.update(ref, baseFields);
        } else {
          batch.set(
            ref,
            stripUndefined({
              id: containerId,
              ...baseFields,
              createdBy: actorUid,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
    },
    [actorUid]
  );

  const quickAddParty = useCallback(
    async (name: string, mobile: string, city: string, companyType?: CompanyType) => {
      if (!can('party') && !can('masters')) {
        throw new Error('You do not have permission to add parties.');
      }
      const trimmed = name.trim().slice(0, 150);
      if (!trimmed) throw new Error('Party name is required.');
      const cleanMobile = mobile.trim().slice(0, 30);
      const cleanCity = city.trim().slice(0, 100);
      const resolvedType: CompanyType =
        companyType || (/\bencyclo\b/i.test(trimmed) ? 'own' : 'third_party');
      const dup = parties.some(
        (p) => p.name.toLowerCase() === trimmed.toLowerCase() && (p.mobile || '') === cleanMobile
      );
      if (dup) throw new Error('This party already exists.');

      const id = `pty_${Date.now()}`;
      const payload = stripUndefined({
        id,
        name: trimmed,
        mobile: cleanMobile,
        city: cleanCity,
        companyType: resolvedType,
        active: true,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await setDoc(doc(db, 'parties', id), payload);
        showToast(
          resolvedType === 'own' ? `Own company "${trimmed}" saved` : `Party "${trimmed}" saved`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, `parties/${id}`);
      }
    },
    [actorUid, can, parties, reportFirestoreError, showToast]
  );

  const createOrder = useCallback(
    async (
      partyName: string,
      masterDispatchDate: string,
      items: NewOrderItemInput[],
      options?: { isRepeatMode?: boolean; orderDate?: string }
    ): Promise<{ ordId: string; items: OrderItem[] }> => {
      if (!can('order')) throw new Error('You do not have permission to create orders.');
      const isRepeatMode = Boolean(options?.isRepeatMode);
      const rawOrderDate = (options?.orderDate || '').trim();
      if (rawOrderDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawOrderDate)) {
        throw new Error('Enter a valid Order Receiving Date.');
      }
      const trimmedPartyInput = partyName.trim();
      const matchedEncyclo = ENCYCLO_COMPANIES.find(
        (c) =>
          c.name.toLowerCase() === trimmedPartyInput.toLowerCase() ||
          (c.id === 'pty_encyclo_wellness' && trimmedPartyInput.toLowerCase() === 'encyclo wellness')
      );
      let pr =
        parties.find((p) => p.name.toLowerCase() === trimmedPartyInput.toLowerCase() && p.active) ||
        (matchedEncyclo ? parties.find((p) => p.id === matchedEncyclo.id && p.active) : undefined);
      if (!pr && matchedEncyclo) {
        pr = {
          id: matchedEncyclo.id,
          name: matchedEncyclo.name,
          companyType: 'own',
          active: true,
          createdBy: actorUid,
        };
      }
      if (!pr) throw new Error('Please choose an active saved party or add a new one.');
      const resolvedPartyName = matchedEncyclo ? matchedEncyclo.name : pr.name;
      const partyCompanyType: CompanyType = matchedEncyclo ? 'own' : getPartyCompanyType(pr);
      if (!items.length) throw new Error('Add at least one item.');

      for (const it of items) {
        const rateValid =
          partyCompanyType === 'own'
            ? Number.isFinite(Number(it.rate ?? 0)) && Number(it.rate ?? 0) >= 0
            : it.rate > 0;
        if (!it.productName.trim() || !(it.qty > 0) || !rateValid || !it.dispatchDate) {
          throw new Error(
            partyCompanyType === 'own'
              ? 'Every item needs a name, quantity, and dispatch date.'
              : 'Every item needs a name, quantity, rate, and dispatch date.'
          );
        }
        const duplicateInDb = orders.some(
          (o) =>
            !o.cancel &&
            o.party === resolvedPartyName &&
            o.product.toLowerCase() === it.productName.trim().toLowerCase() &&
            o.qty === it.qty &&
            o.d === it.dispatchDate
        );
        const duplicateInForm =
          items.filter(
            (j) =>
              j.productName.trim().toLowerCase() === it.productName.trim().toLowerCase() &&
              j.qty === it.qty &&
              j.dispatchDate === it.dispatchDate
          ).length > 1;
        if (duplicateInDb || duplicateInForm) {
          throw new Error(`Duplicate item found: ${it.productName}. Change quantity or dispatch date.`);
        }
      }

      let latestServerItems: OrderItem[] = [];
      try {
        const latestSnap = await getDocs(
          query(collection(db, 'orderItems'), orderBy('createdAt', 'desc'), limit(20))
        );
        latestServerItems = latestSnap.docs.map((d) => d.data() as OrderItem);
      } catch {
        // Non-fatal fallback to in-memory orders
      }

      const maxNum = Math.max(
        0,
        ...[...orders, ...latestServerItems].map((o) => {
          const numPart = (o.ord || o.id).split('-')[1];
          return Number(numPart) || 0;
        })
      );
      const ord = `ORD-${String(maxNum + 1).padStart(3, '0')}`;
      const prevPairs = new Set(orders.map((o) => `${o.party}||${o.product}`.toLowerCase()));
      const now = Date.now();
      const todayIso = isoDate(todayMidnightMs());
      const orderDateIso = rawOrderDate || todayIso;
      const parsedOrderDateMs =
        orderDateIso === todayIso ? now : new Date(`${orderDateIso}T12:00:00`).getTime();
      const receivedTs = Number.isFinite(parsedOrderDateMs) ? parsedOrderDateMs : now;
      const batch = writeBatch(db);
      if (matchedEncyclo && (can('party') || can('masters'))) {
        const existingInDb = parties.find((p) => p.id === matchedEncyclo.id);
        if (!existingInDb) {
          batch.set(doc(db, 'parties', matchedEncyclo.id), {
            id: matchedEncyclo.id,
            name: matchedEncyclo.name,
            person: '',
            mobile: '',
            wa: '',
            addr: '',
            city: '',
            state: '',
            gst: '',
            email: '',
            rem: 'Encyclo Group own company',
            companyType: 'own',
            active: true,
            createdBy: actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (
          existingInDb.name !== matchedEncyclo.name ||
          existingInDb.companyType !== 'own'
        ) {
          batch.update(doc(db, 'parties', matchedEncyclo.id), {
            name: matchedEncyclo.name,
            companyType: 'own',
            updatedAt: serverTimestamp(),
          });
        }
      }
      let repeatCount = 0;
      const createdItems: OrderItem[] = [];

      const labelToKey: Record<string, MaterialKey> = {
        label: 'l',
        outer: 'o',
        inner: 'i',
        sleeve: 's',
        tube: 't',
        bottle: 'b',
        cap: 'c',
        jar: 'j',
      };
      const keyToLabel: Record<string, string> = {
        l: 'Label',
        o: 'Outer',
        i: 'Inner',
        s: 'Sleeve',
        t: 'Tube',
        b: 'Bottle',
        c: 'Cap',
        j: 'Jar',
      };
      for (const cm of customMaterialTypes) {
        if (cm.active !== false) {
          labelToKey[cm.label.trim().toLowerCase()] = cm.key;
          keyToLabel[cm.key] = cm.label;
        }
      }

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const existingProd = products.find(
          (p) => p.name.toLowerCase() === it.productName.trim().toLowerCase()
        );

        const prodId = existingProd ? existingProd.id : `prd_${now}_${i}`;
        const cleanProdName = (existingProd ? existingProd.name : it.productName.trim()).slice(0, 150);
        const cleanSec = (it.sec || 'Syrup').trim().slice(0, 80) || 'Syrup';
        const cleanRate = Math.max(0, Number(it.rate) || 0);
        const cleanMrp = Math.max(0, Number(it.mrp) || 0);
        const cleanMasterPack = (it.pack.trim() || existingProd?.pack || '').slice(0, 100);
        const prodPayload = stripUndefined({
          id: prodId,
          name: cleanProdName,
          brand: (existingProd?.brand || '').slice(0, 100),
          sec: cleanSec,
          pack: cleanMasterPack,
          rate: cleanRate,
          mrp: cleanMrp,
          active: true,
          createdBy: existingProd ? existingProd.createdBy : actorUid,
          createdAt: existingProd ? existingProd.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (!existingProd) {
          batch.set(doc(db, 'products', prodId), prodPayload);
        } else {
          batch.update(
            doc(db, 'products', prodId),
            stripUndefined({
              rate: cleanRate,
              mrp: cleanMrp,
              sec: cleanSec,
              pack: cleanMasterPack,
              updatedAt: serverTimestamp(),
            })
          );
        }

        const itemId = `${ord}-${i + 1}`;
        const isRepeat =
          isRepeatMode || prevPairs.has(`${resolvedPartyName}||${prodPayload.name}`.toLowerCase());
        if (isRepeat) repeatCount++;
        const skipDesigning = isRepeatMode || partyCompanyType === 'own';

        if (skipDesigning) {
          const prevOrderForProd = orders.find(
            (o) =>
              o.product.toLowerCase() === prodPayload.name.toLowerCase() &&
              o.mat &&
              Object.keys(o.mat).length > 0
          );
          let seedKeys: MaterialKey[] =
            it.materialKeys && it.materialKeys.length ? it.materialKeys : [];
          if (!seedKeys.length && prevOrderForProd?.mat) {
            seedKeys = Object.keys(prevOrderForProd.mat) as MaterialKey[];
          }
          if (!seedKeys.length && existingProd?.pk) {
            seedKeys = existingProd.pk
              .toLowerCase()
              .split(',')
              .map((s) => labelToKey[s.trim()])
              .filter((k): k is MaterialKey => Boolean(k));
          }
          if (!seedKeys.length) {
            seedKeys = ['l', 'o'];
          }

          const seededMat: Partial<Record<MaterialKey, MaterialOrder[]>> = {};
          for (const mk of seedKeys) {
            seededMat[mk] = [
              {
                vid: '',
                vendor: 'To be ordered later',
                pendingOrder: true,
                type: keyToLabel[mk],
                req: it.qty,
                qty: 0,
                od: orderDateIso,
                ed: orderDateIso,
                rem:
                  partyCompanyType === 'own'
                    ? 'Encyclo Group order — check inventory or order from vendor'
                    : 'Repeat order — check inventory or order from vendor',
                rc: [],
              },
            ];
          }

          let resolvedDesignPhoto = it.designPhoto || it.reusedDesignPhoto || '';
          let resolvedRefPhoto = it.refPhoto || it.reusedRefPhoto || '';

          if (!resolvedDesignPhoto) {
            resolvedDesignPhoto = await findSavedProductDesignPhoto(
              prodPayload.name,
              resolvedPartyName
            );
          }

          if (resolvedDesignPhoto && resolvedDesignPhoto.length > 250_000) {
            throw new Error(
              `Final Design Artwork photo for "${prodPayload.name}" is too large. Please select a smaller photo.`
            );
          }

          if (partyCompanyType === 'own' && !resolvedDesignPhoto) {
            throw new Error(
              `Final Design Artwork photo is mandatory for "${prodPayload.name}". Upload it once and it will stay saved permanently for future orders.`
            );
          }

          if (isRepeatMode && !resolvedRefPhoto) {
            const prodLower = prodPayload.name.toLowerCase();
            const partyLower = resolvedPartyName.toLowerCase();
            const refSource = orders
              .filter((o) => o.product.trim().toLowerCase() === prodLower && (o.hasRef || o.hasPhoto))
              .sort((a, b) => {
                if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
                const aSameParty = a.party.trim().toLowerCase() === partyLower ? 0 : 1;
                const bSameParty = b.party.trim().toLowerCase() === partyLower ? 0 : 1;
                if (aSameParty !== bSameParty) return aSameParty - bSameParty;
                return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
              })[0];
            if (refSource) {
              try {
                const media = await fetchOrderMedia(refSource.id);
                if (media?.refPhoto) resolvedRefPhoto = media.refPhoto;
              } catch {
                // Non-fatal fallback
              }
            }
          }

          const hasDesignImg = Boolean(resolvedDesignPhoto);
          const hasRefImg = Boolean(resolvedRefPhoto);
          const timeline = [
            {
              t: receivedTs,
              act: isRepeatMode
                ? 'Repeat order received'
                : partyCompanyType === 'own'
                  ? 'Encyclo Group order received'
                  : 'Order received',
              by: actorName,
              from: '—',
              to: STAGES[2],
              note: `${partyCompanyType === 'own' ? 'Own company — designing skipped' : 'Design skipped'}, moved directly to Awaiting Materials (${seedKeys.map((k) => keyToLabel[k]).join(', ')})`,
            },
          ];

          const orderDoc: OrderItem = {
            id: itemId,
            ord,
            party: resolvedPartyName,
            companyType: partyCompanyType,
            brand: prodPayload.brand || '',
            product: prodPayload.name,
            sec: it.sec,
            pack: it.pack.trim(),
            qty: it.qty,
            mrp: it.mrp || 0,
            rate: it.rate,
            d: it.dispatchDate || masterDispatchDate,
            stage: 2,
            l: false,
            o: false,
            ...(seededMat.s ? { s: false } : {}),
            ...(seededMat.t ? { t: false } : {}),
            ...(seededMat.b ? { b: false } : {}),
            ...(seededMat.c ? { c: false } : {}),
            ...(seededMat.j ? { j: false } : {}),
            pr: '',
            cancel: false,
            rep: isRepeat,
            hasRef: hasRefImg,
            hasPhoto: hasDesignImg,
            mat: seededMat,
            tl: timeline,
            createdBy: actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          batch.set(doc(db, 'orderItems', itemId), stripUndefined(orderDoc));
          createdItems.push(orderDoc);

          if (resolvedRefPhoto || resolvedDesignPhoto) {
            const mediaDoc: OrderMedia = {
              itemId,
              ...(resolvedRefPhoto ? { refPhoto: resolvedRefPhoto } : {}),
              ...(resolvedDesignPhoto ? { designPhoto: resolvedDesignPhoto } : {}),
              updatedBy: actorUid,
              updatedAt: serverTimestamp(),
            };
            batch.set(doc(db, 'orderMedia', itemId), stripUndefined(mediaDoc));
            cacheOrderMedia(itemId, mediaDoc);
          }

          if (resolvedDesignPhoto) {
            const pmId = getProductMediaId(prodPayload.name);
            const existingPm =
              mediaCacheRef.current[pmId] || (await fetchOrderMedia(pmId).catch(() => null));
            if (it.designPhoto || !existingPm?.designPhoto) {
              const pmDoc: OrderMedia = {
                itemId: pmId,
                refPhoto: existingPm?.refPhoto || '',
                designPhoto: resolvedDesignPhoto,
                updatedBy: actorUid,
                updatedAt: serverTimestamp(),
              };
              batch.set(doc(db, 'orderMedia', pmId), stripUndefined(pmDoc));
              cacheOrderMedia(pmId, pmDoc);
            }
          }
        } else {
          const timeline = [
            {
              t: receivedTs,
              act: STAGE_EVENTS[0],
              by: actorName,
              from: '—',
              to: STAGES[0],
              note: '',
            },
            {
              t: receivedTs + 1,
              act: isRepeat
                ? 'Repeat item: design already done. Place packing material order only'
                : STAGE_EVENTS[1],
              by: actorName,
              from: STAGES[0],
              to: STAGES[1],
              note: isRepeat ? 'No new design needed' : 'Moved to designing automatically',
            },
          ];

          const hasRefImg = Boolean(it.refPhoto);

          const orderDoc: OrderItem = {
            id: itemId,
            ord,
            party: resolvedPartyName,
            companyType: partyCompanyType,
            brand: prodPayload.brand || '',
            product: prodPayload.name,
            sec: it.sec,
            pack: it.pack.trim(),
            qty: it.qty,
            mrp: it.mrp || 0,
            rate: it.rate,
            d: it.dispatchDate || masterDispatchDate,
            stage: 1,
            l: false,
            o: false,
            pr: '',
            cancel: false,
            rep: isRepeat,
            hasRef: hasRefImg,
            hasPhoto: false,
            tl: timeline,
            createdBy: actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          batch.set(doc(db, 'orderItems', itemId), stripUndefined(orderDoc));
          createdItems.push(orderDoc);

          if (hasRefImg) {
            const mediaDoc: OrderMedia = {
              itemId,
              refPhoto: it.refPhoto,
              updatedBy: actorUid,
              updatedAt: serverTimestamp(),
            };
            batch.set(doc(db, 'orderMedia', itemId), stripUndefined(mediaDoc));
            cacheOrderMedia(itemId, mediaDoc);
          }
        }
      }

      try {
        await batch.commit();
        showToast(
          partyCompanyType === 'own'
            ? `Encyclo Group order ${ord} moved directly to Awaiting Materials`
            : isRepeatMode
              ? `Repeat order ${ord} moved directly to Awaiting Materials`
              : repeatCount
                ? `Order ${ord} saved (${repeatCount} repeat item — packing order only)`
                : `Order ${ord} created with ${items.length} item(s)`,
          'success'
        );
        return { ordId: ord, items: createdItems };
      } catch (err) {
        throw reportFirestoreError(err, OperationType.WRITE, `orderItems/${ord}`);
      }
    },
    [actorName, actorUid, cacheOrderMedia, can, fetchOrderMedia, findSavedProductDesignPhoto, orders, parties, products, reportFirestoreError, showToast]
  );

  const advanceOrderStage = useCallback(
    async (
      itemId: string,
      remark = '',
      batchQtyOverride?: number,
      finalQtyOverride?: number,
      dispatchInfo?: DispatchInfo
    ) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o || o.cancel || o.stage >= 6) return;
      const permNeeded: PermissionKey = o.stage <= 1 ? 'design' : 'production';
      if (!can(permNeeded)) {
        const msg =
          permNeeded === 'design'
            ? 'Design permission is required for this step.'
            : 'Production & dispatch permission is required for this step.';
        showToast(msg, 'error');
        throw new Error(msg);
      }
      if (o.stage === 2 && !isMaterialsComplete(o) && canProduceQty(o) <= 0) {
        const msg = 'Cannot start production. Packing materials are not received yet.';
        showToast(msg, 'error');
        throw new Error(msg);
      }
      const nextStage = o.stage + 1;
      const fromText =
        o.stage === 2
          ? getMissingMaterials(o).length
            ? `${getMissingMaterials(o).join(' + ')} Pending`
            : 'Materials Ready'
          : STAGES[o.stage];

      let chosenBatch: number | undefined;
      if (o.stage === 3 && batchQtyOverride !== undefined && batchQtyOverride > 0) {
        chosenBatch = Math.round(batchQtyOverride);
      }

      const plannedBatchQty = o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty;
      let chosenFinal: number | undefined;
      let recordedWastage = 0;

      if (o.stage === 4) {
        if (
          finalQtyOverride === undefined ||
          !Number.isFinite(finalQtyOverride) ||
          Math.round(finalQtyOverride) <= 0 ||
          Math.round(finalQtyOverride) > 100_000_000
        ) {
          const msg = 'Enter a valid final ready quantity for dispatch (greater than 0).';
          showToast(msg, 'error');
          throw new Error(msg);
        }
        chosenFinal = Math.round(finalQtyOverride);
        recordedWastage = Math.max(0, plannedBatchQty - chosenFinal);
      }

      const batchNote =
        chosenBatch !== undefined && chosenBatch !== o.qty
          ? `Batch qty: ${chosenBatch.toLocaleString()} pcs (Ordered: ${o.qty.toLocaleString()} pcs${
              chosenBatch > o.qty
                ? `, +${(chosenBatch - o.qty).toLocaleString()} extra packing material used`
                : `, ${(chosenBatch - o.qty).toLocaleString()} short`
            })`
          : o.stage === 3 && o.batchQty && o.batchQty !== o.qty && chosenBatch === undefined
            ? `Batch qty: ${o.batchQty.toLocaleString()} pcs (Ordered: ${o.qty.toLocaleString()} pcs)`
            : '';

      let finalNote = '';
      if (chosenFinal !== undefined) {
        const extraProd = Math.max(0, chosenFinal - plannedBatchQty);
        const pct = plannedBatchQty > 0 ? ((recordedWastage / plannedBatchQty) * 100).toFixed(1) : '0';
        finalNote =
          recordedWastage > 0
            ? `Final ready: ${chosenFinal.toLocaleString()} pcs · Production wastage: ${recordedWastage.toLocaleString()} pcs (${pct}% of ${plannedBatchQty.toLocaleString()} batch)`
            : extraProd > 0
              ? `Final ready: ${chosenFinal.toLocaleString()} pcs (+${extraProd.toLocaleString()} extra above ${plannedBatchQty.toLocaleString()} batch · 0 wastage)`
              : `Final ready: ${chosenFinal.toLocaleString()} pcs (0 production wastage)`;
      }

      const dispatchSummaryNote =
        o.stage === 5 && (o.finalQty || o.prodWastage)
          ? `Dispatched qty: ${(o.finalQty && o.finalQty > 0 ? o.finalQty : plannedBatchQty).toLocaleString()} pcs${
              o.prodWastage && o.prodWastage > 0
                ? ` · Production wastage recorded: ${o.prodWastage.toLocaleString()} pcs`
                : ''
            }`
          : '';

      const cleanTransport = dispatchInfo?.transportName?.trim().slice(0, 120) || '';
      const cleanLr = dispatchInfo?.lrNo?.trim().slice(0, 80) || '';
      const cleanInv = dispatchInfo?.invoiceNo?.trim().slice(0, 80) || '';
      const cleanDispatchNote = dispatchInfo?.dispatchNote?.trim().slice(0, 300) || '';
      const logisticsNote = [
        cleanTransport ? `Transport: ${cleanTransport}` : '',
        cleanLr ? `LR: ${cleanLr}` : '',
        cleanInv ? `Inv: ${cleanInv}` : '',
        cleanDispatchNote,
      ]
        .filter(Boolean)
        .join(' · ');

      const combinedNote = [batchNote, finalNote, dispatchSummaryNote, logisticsNote, remark.trim()]
        .filter(Boolean)
        .join(' · ');

      const nextTl = [
        ...o.tl,
        {
          t: Date.now(),
          act: STAGE_EVENTS[nextStage],
          by: actorName,
          from: fromText,
          to: STAGES[nextStage],
          note: combinedNote,
        },
      ].slice(-80);

      const updatePayload: Record<string, unknown> = {
        stage: nextStage,
        tl: nextTl,
        updatedAt: serverTimestamp(),
      };
      if (o.stage === 5 && dispatchInfo) {
        if (cleanTransport) updatePayload.transportName = cleanTransport;
        if (cleanLr) updatePayload.lrNo = cleanLr;
        if (cleanInv) updatePayload.invoiceNo = cleanInv;
        if (cleanDispatchNote) updatePayload.dispatchNote = cleanDispatchNote;
      }
      if (chosenBatch !== undefined) {
        if (chosenBatch !== o.qty) {
          updatePayload.batchQty = chosenBatch;
        } else if (o.batchQty !== undefined) {
          updatePayload.batchQty = deleteField();
        }
      }
      if (chosenFinal !== undefined) {
        updatePayload.finalQty = chosenFinal;
        if (recordedWastage > 0) {
          updatePayload.prodWastage = recordedWastage;
        } else if (o.prodWastage !== undefined) {
          updatePayload.prodWastage = deleteField();
        }
      }

      const isDispatchTransition = nextStage === 6 && o.stage < 6;
      const usesLabel = Boolean(o.mat?.l?.length || o.l);
      const usesOuter = Boolean(o.mat?.o?.length || o.o);
      const containerCats: ContainerCategory[] = ['b', 'c', 't', 'j'];
      const usedContainers: { cat: ContainerCategory; id: string }[] = isDispatchTransition
        ? containerCats
            .filter((cat) => Boolean(o.mat?.[cat]?.length || o[cat]))
            .map((cat) => ({ cat, id: resolveOrderContainerId(o, cat) }))
            .filter((x) => Boolean(x.id))
        : [];
      // Labels, outers & containers were issued for the full planned batch (including any production wastage)
      const dispatchedQty = o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty;

      try {
        if (isDispatchTransition && (usesLabel || usesOuter || usedContainers.length > 0)) {
          const batch = writeBatch(db);
          batch.update(doc(db, 'orderItems', itemId), updatePayload);
          const nowTs = Date.now();
          const noteSuffix =
            dispatchedQty !== o.qty
              ? `${o.ord} · ${o.party} (Batch ${dispatchedQty.toLocaleString()} pcs)`
              : `${o.ord} · ${o.party}`;

          if (usesLabel || usesOuter) {
            const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
            const draft = await loadOrInitStockDraft(o.product, stockDrafts);
            if (usesLabel) {
              const prev = draft.data.labelStock;
              const next = Math.max(0, prev - dispatchedQty);
              draft.data.labelStock = next;
              draft.data.labelDispatchedTotal += dispatchedQty;
              draft.data.logs.push({
                t: nowTs,
                type: 'l',
                kind: 'dispatch',
                delta: -dispatchedQty,
                bookQty: next,
                by: actorName,
                note: prev < dispatchedQty ? `${noteSuffix} (prev stock ${prev.toLocaleString()})` : noteSuffix,
                orderItemId: o.id,
              });
            }
            if (usesOuter) {
              const prev = draft.data.outerStock;
              const next = Math.max(0, prev - dispatchedQty);
              draft.data.outerStock = next;
              draft.data.outerDispatchedTotal += dispatchedQty;
              draft.data.logs.push({
                t: nowTs + 1,
                type: 'o',
                kind: 'dispatch',
                delta: -dispatchedQty,
                bookQty: next,
                by: actorName,
                note: prev < dispatchedQty ? `${noteSuffix} (prev stock ${prev.toLocaleString()})` : noteSuffix,
                orderItemId: o.id,
              });
            }
            writeStockDraftsToBatch(batch, stockDrafts);
          }

          if (usedContainers.length > 0) {
            const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
            for (let i = 0; i < usedContainers.length; i++) {
              const draft = await loadOrInitContainerDraft(usedContainers[i].id, cntDrafts);
              if (!draft) continue;
              const prev = draft.data.stock;
              const next = Math.max(0, prev - dispatchedQty);
              draft.data.stock = next;
              draft.data.dispatchedTotal += dispatchedQty;
              draft.data.logs.push({
                t: nowTs + 2 + i,
                kind: 'dispatch',
                delta: -dispatchedQty,
                bookQty: next,
                by: actorName,
                note: prev < dispatchedQty ? `${o.product} · ${noteSuffix} (prev ${prev.toLocaleString()})` : `${o.product} · ${noteSuffix}`,
                orderItemId: o.id,
              });
            }
            writeContainerDraftsToBatch(batch, cntDrafts);
          }

          await batch.commit();
        } else {
          await updateDoc(doc(db, 'orderItems', itemId), updatePayload);
        }
        showToast(
          chosenFinal !== undefined
            ? recordedWastage > 0
              ? `Ready to Dispatch: ${chosenFinal.toLocaleString()} pcs (${recordedWastage.toLocaleString()} pcs wastage logged)`
              : `Ready to Dispatch: ${chosenFinal.toLocaleString()} pcs (0 wastage)`
            : chosenBatch && chosenBatch !== o.qty
              ? `Moved to ${STAGES[nextStage]} (${chosenBatch.toLocaleString()} pcs batch)`
              : isDispatchTransition && (usesLabel || usesOuter || usedContainers.length > 0)
                ? `Dispatched (${(o.finalQty || dispatchedQty).toLocaleString()} pcs ready · ${dispatchedQty.toLocaleString()} deducted from packing stock)`
                : `Moved to ${STAGES[nextStage]}`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [
      actorName,
      can,
      loadOrInitContainerDraft,
      loadOrInitStockDraft,
      orders,
      reportFirestoreError,
      resolveOrderContainerId,
      showToast,
      writeContainerDraftsToBatch,
      writeStockDraftsToBatch,
    ]
  );

  const saveDispatchDetails = useCallback(
    async (itemId: string, info: DispatchInfo) => {
      if (!can('production') && !can('order') && !can('admin')) {
        showToast('Production or order permission required to update dispatch details.', 'error');
        return;
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o || o.cancel || o.stage < 5) return;

      const cleanTransport = info.transportName?.trim().slice(0, 120) || '';
      const cleanLr = info.lrNo?.trim().slice(0, 80) || '';
      const cleanInv = info.invoiceNo?.trim().slice(0, 80) || '';
      const cleanNote = info.dispatchNote?.trim().slice(0, 300) || '';
      const summary = [
        cleanTransport ? `Transport: ${cleanTransport}` : '',
        cleanLr ? `LR: ${cleanLr}` : '',
        cleanInv ? `Inv: ${cleanInv}` : '',
        cleanNote,
      ]
        .filter(Boolean)
        .join(' · ');

      const nextTl = [
        ...o.tl,
        {
          t: Date.now(),
          act: 'Dispatch details updated',
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: summary || 'Cleared dispatch details',
        },
      ].slice(-80);

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          transportName: cleanTransport || deleteField(),
          lrNo: cleanLr || deleteField(),
          invoiceNo: cleanInv || deleteField(),
          dispatchNote: cleanNote || deleteField(),
          tl: nextTl,
          updatedAt: serverTimestamp(),
        });
        showToast('Dispatch logistics saved', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, reportFirestoreError, showToast]
  );

  const publishPublicTracking = useCallback(
    async (item: OrderItem): Promise<{ trackingId: string; url: string }> => {
      if (!actorUid) throw new Error('Sign in required to create tracking link.');
      const live = orders.find((x) => x.id === item.id) || item;
      const existingId = live.trackingId && /^[a-zA-Z0-9_-]{8,64}$/.test(live.trackingId) ? live.trackingId : '';
      const randomPart =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
          : Math.random().toString(36).slice(2, 14);
      const trackingId = existingId || `trk_${randomPart}`;

      const matInfo = getClientSafeMaterialBreakdown(live);
      const steps = getOrderTrackingSteps(live).map((s) =>
        stripUndefined({
          label: s.label.slice(0, 80),
          state: s.state,
          date: s.date ? s.date.slice(0, 40) : undefined,
          detail: s.detail ? s.detail.slice(0, 180) : undefined,
        })
      );
      const latestEv = [...(live.tl || [])].sort((a, b) => b.t - a.t)[0];
      const latestUpdateText = latestEv
        ? `${latestEv.act || latestEv.to}${latestEv.note ? ` — ${latestEv.note}` : ''}`.slice(0, 400)
        : undefined;

      const payload: Record<string, unknown> = stripUndefined({
        trackingId,
        itemId: live.id,
        ord: live.ord.slice(0, 64),
        party: live.party.slice(0, 150),
        product: live.product.slice(0, 150),
        pack: live.pack ? live.pack.slice(0, 120) : undefined,
        brand: live.brand ? live.brand.slice(0, 100) : undefined,
        qty: live.qty,
        finalQty: live.stage >= 5 && live.finalQty && live.finalQty > 0 ? live.finalQty : undefined,
        d: live.d,
        stage: live.stage,
        cancel: Boolean(live.cancel),
        rep: live.rep ? true : undefined,
        delayWhy: live.delayWhy ? live.delayWhy.slice(0, 300) : undefined,
        transportName: live.transportName ? live.transportName.slice(0, 120) : undefined,
        lrNo: live.lrNo ? live.lrNo.slice(0, 80) : undefined,
        invoiceNo: live.invoiceNo ? live.invoiceNo.slice(0, 80) : undefined,
        dispatchNote: live.dispatchNote ? live.dispatchNote.slice(0, 300) : undefined,
        matSummary: matInfo.summary.slice(0, 200),
        matReadyCount: matInfo.ready,
        matTotalCount: matInfo.total,
        steps,
        latestUpdateText,
        latestUpdateAt: latestEv?.t || undefined,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });

      try {
        const batch = writeBatch(db);
        const pubRef = doc(db, 'publicTracking', trackingId);
        if (existingId) {
          batch.set(pubRef, payload);
        } else {
          batch.set(pubRef, payload);
          if (!live.cancel) {
            batch.update(doc(db, 'orderItems', live.id), {
              trackingId,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        return { trackingId, url: buildPublicTrackingUrl(trackingId) };
      } catch (err) {
        throw reportFirestoreError(err, OperationType.WRITE, `publicTracking/${trackingId}`);
      }
    },
    [actorUid, orders, reportFirestoreError]
  );

  const setOrderBatchQty = useCallback(
    async (itemId: string, batchQtyInput: number) => {
      if (!can('production') && !can('order') && !can('admin')) {
        showToast('You do not have permission to update batch quantity.', 'error');
        return;
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o || o.cancel || o.stage >= 6 || o.stage < 2) return;
      const nextBatch = Math.round(batchQtyInput);
      if (!(nextBatch > 0) || nextBatch > 100_000_000) {
        showToast('Enter a valid batch quantity greater than 0.', 'error');
        return;
      }
      const currentBatch = o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty;
      if (nextBatch === currentBatch) {
        showToast(`Batch quantity is already ${nextBatch.toLocaleString()} pcs.`, 'info');
        return;
      }

      const maxBatch = maxProducibleQty(o);
      const diff = nextBatch - o.qty;
      const note =
        nextBatch === o.qty
          ? `Reset to Customer Order Qty (${o.qty.toLocaleString()} pcs)`
          : `Planned batch: ${nextBatch.toLocaleString()} pcs (Ordered: ${o.qty.toLocaleString()} pcs${
              diff > 0 ? `, +${diff.toLocaleString()} extra` : `, ${diff.toLocaleString()} vs order`
            }${maxBatch > 0 ? ` · Material max: ${maxBatch.toLocaleString()}` : ''})`;

      const nextTl = [
        ...o.tl,
        {
          t: Date.now(),
          act: 'Production batch quantity updated',
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note,
        },
      ].slice(-80);

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          batchQty: nextBatch === o.qty ? deleteField() : nextBatch,
          tl: nextTl,
          updatedAt: serverTimestamp(),
        });
        showToast(
          nextBatch === o.qty
            ? `Batch quantity reset to Order Qty (${o.qty.toLocaleString()} pcs)`
            : `Batch quantity set to ${nextBatch.toLocaleString()} pcs (Ordered: ${o.qty.toLocaleString()})`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, reportFirestoreError, showToast]
  );

  const moveToAwaitingMaterials = useCallback(
    async (
      itemId: string,
      choices: MaterialChoiceInput[],
      designPhoto: string,
      delayReason?: string,
      options?: { photoChanged?: boolean }
    ) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o) throw new Error('Order item not found.');
      const isOwnCompany = getOrderCompanyType(o, parties) === 'own';
      if (!can('design') && !can('material') && !(can('order') && (Boolean(o.rep) || isOwnCompany))) {
        throw new Error('You do not have permission for packing material orders.');
      }
      if (!choices.length) throw new Error('Select at least one packing material.');

      const hasPlacedOrInv = choices.some((c) => c.mode === 'order' || c.mode === 'inv');
      if (!hasPlacedOrInv) {
        throw new Error('Place or mark inventory for at least one packing material now (others can be set to Order Later).');
      }
      const hasLater = choices.some((c) => c.mode === 'later');
      if (!designPhoto && !o.hasPhoto) {
        throw new Error('Final Design Artwork photo is mandatory. Please upload it before ordering materials.');
      }

      const lateDays = getDesignDelayDays(o);
      if (lateDays > 0 && !(delayReason || '').trim() && !hasLater && !o.rep && !isOwnCompany) {
        throw new Error(`Design is ${lateDays} day(s) late. Please enter the delay reason.`);
      }

      const todayIso = isoDate(todayMidnightMs());
      const matMap: Partial<Record<MaterialKey, MaterialOrder[]>> = {};
      const selectedLabels: string[] = [];
      const now = Date.now();
      const extraEvents = [...o.tl];

      if (lateDays > 0 && delayReason?.trim()) {
        extraEvents.push({
          t: now,
          act: 'Design delay reason',
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: `Design ${lateDays} day${lateDays > 1 ? 's' : ''} late because ${delayReason.trim()}`,
        });
      }

      for (const ch of choices) {
        selectedLabels.push(ch.label);
        const cntField =
          isContainerCategory(ch.key) && ch.containerId
            ? { containerId: ch.containerId.trim().slice(0, 128) }
            : {};
        if (ch.mode === 'later') {
          const hasRack = typeof ch.rackQty === 'number' && Number.isFinite(ch.rackQty) && ch.rackQty >= 0;
          matMap[ch.key] = [
            {
              vid: '',
              vendor: 'To be checked / ordered',
              pendingOrder: true,
              type: ch.label,
              req: o.qty,
              qty: 0,
              od: todayIso,
              ed: todayIso,
              rem: 'Pending physical check / vendor PO',
              rc: [],
              ...(hasRack
                ? {
                    rackQty: Math.round(ch.rackQty!),
                    checkedAt: now,
                    checkedBy: actorName,
                  }
                : {}),
              ...cntField,
            },
          ];
        } else if (ch.mode === 'inv') {
          const av = ch.invAvailable || 0;
          if (!(av > 0) || av < o.qty) {
            throw new Error(
              `${ch.label}: available inventory (${av.toLocaleString()}) must be at least ${o.qty.toLocaleString()}.`
            );
          }
          matMap[ch.key] = [
            {
              vid: '',
              vendor: 'Own inventory',
              inv: true,
              type: ch.label,
              req: o.qty,
              qty: o.qty,
              od: todayIso,
              ed: todayIso,
              rem: '',
              rc: [{ t: now, q: av, rem: 'From own inventory', by: actorName }],
              ...cntField,
            },
          ];
        } else {
          const v = vendors.find((x) => x.id === ch.vendorId);
          if (!v || !(ch.qty > 0)) {
            throw new Error(`${ch.label}: choose a vendor and enter order quantity.`);
          }
          const expIso = isoDate(todayMidnightMs() + (v.days || 15) * DAY_MS);
          matMap[ch.key] = [
            {
              vid: v.id,
              vendor: v.name,
              type: ch.label,
              req: o.qty,
              qty: ch.qty,
              od: todayIso,
              ed: expIso,
              rem: '',
              rc: [],
              ...cntField,
            },
          ];
        }
      }

      extraEvents.push({
        t: now + 1,
        act: STAGE_EVENTS[2],
        by: actorName,
        from: o.rep
          ? 'Repeat: Place Packing Order'
          : isOwnCompany
            ? 'Encyclo Group: Inventory Check'
            : STAGES[o.stage],
        to: STAGES[2],
        note: `Packing: ${selectedLabels.join(', ')}`,
      });

      for (const ch of choices) {
        const m = matMap[ch.key]?.[0];
        if (!m) continue;
        if (m.pendingOrder) {
          extraEvents.push({
            t: now + 2,
            act: `${ch.label} marked to order later`,
            by: actorName,
            from: STAGES[2],
            to: STAGES[2],
            note: `Required: ${m.req.toLocaleString()} · Vendor PO will be placed separately`,
          });
        } else if (m.inv) {
          extraEvents.push({
            t: now + 2,
            act: `${ch.label} taken from own inventory`,
            by: actorName,
            from: STAGES[2],
            to: STAGES[2],
            note: `Required: ${m.req.toLocaleString()} · Available: ${m.rc[0].q.toLocaleString()}`,
          });
        } else {
          extraEvents.push({
            t: now + 2,
            act: `${ch.label} order placed`,
            by: actorName,
            from: STAGES[2],
            to: STAGES[2],
            note: `Vendor: ${m.vendor} · Qty: ${m.qty.toLocaleString()} · Expected: ${formatShortDate(m.ed)}`,
          });
        }
      }

      const lReady = !matMap.l || matMap.l.every((m) => getMaterialPendingQty(m) === 0);
      const oReady = !matMap.o || matMap.o.every((m) => getMaterialPendingQty(m) === 0);
      const iReady = !matMap.i || matMap.i.every((m) => getMaterialPendingQty(m) === 0);
      const sReady = !matMap.s || matMap.s.every((m) => getMaterialPendingQty(m) === 0);
      const tReady = !matMap.t || matMap.t.every((m) => getMaterialPendingQty(m) === 0);
      const bReady = !matMap.b || matMap.b.every((m) => getMaterialPendingQty(m) === 0);
      const cReady = !matMap.c || matMap.c.every((m) => getMaterialPendingQty(m) === 0);
      const jReady = !matMap.j || matMap.j.every((m) => getMaterialPendingQty(m) === 0);

      const allReady = (Object.keys(matMap) as MaterialKey[]).every((k) =>
        (matMap[k] || []).every((m) => getMaterialPendingQty(m) === 0)
      );

      let finalStage = 2;
      if (allReady) {
        finalStage = 3;
        const maxCap = Math.min(
          ...(Object.keys(matMap) as MaterialKey[]).map((k) =>
            (matMap[k] || []).reduce((a, m) => a + getMaterialReceivedQty(m), 0)
          )
        );
        extraEvents.push({
          t: now + 3,
          act: STAGE_EVENTS[3],
          by: actorName,
          from: 'Materials Ready',
          to: STAGES[3],
          note:
            maxCap > o.qty
              ? `Materials ready from inventory. Ordered ${o.qty.toLocaleString()} pcs · Max batch possible: ${maxCap.toLocaleString()} pcs (+${(maxCap - o.qty).toLocaleString()} extra).`
              : `All materials ready from inventory. Can produce ${Math.min(o.qty, maxCap).toLocaleString()} of ${o.qty.toLocaleString()}.`,
        });
      }

      const batch = writeBatch(db);
      const canSetDesignMeta =
        can('design') ||
        can('material') ||
        can('admin') ||
        (can('order') && (Boolean(o.rep) || isOwnCompany));
      const itemUpdate: Record<string, unknown> = {
        stage: finalStage,
        mat: matMap,
        l: lReady,
        o: oReady,
        i: iReady,
        s: sReady,
        t: tReady,
        b: bReady,
        c: cReady,
        j: jReady,
        ...(canSetDesignMeta
          ? {
              hasRef: designPhoto ? false : Boolean(o.hasRef),
              hasPhoto: designPhoto ? true : Boolean(o.hasPhoto),
            }
          : {}),
        tl: extraEvents.slice(-80),
        updatedAt: serverTimestamp(),
      };
      if (canSetDesignMeta && lateDays > 0 && delayReason?.trim()) {
        itemUpdate.delayWhy = delayReason.trim().slice(0, 300);
        itemUpdate.dDelay = lateDays;
        itemUpdate.delayLogged = true;
      }

      batch.update(doc(db, 'orderItems', itemId), stripUndefined(itemUpdate));

      const canWriteMedia = can('order') || can('design') || can('material') || can('production');
      let updatedMedia: OrderMedia | null = null;
      if (canWriteMedia && designPhoto && (options?.photoChanged || (!mediaCache[itemId]?.designPhoto && !o.hasPhoto))) {
        const existingMedia =
          mediaCache[itemId] || (await fetchOrderMedia(itemId).catch(() => null));
        updatedMedia = {
          itemId,
          refPhoto: existingMedia?.refPhoto || '',
          designPhoto,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'orderMedia', itemId), stripUndefined(updatedMedia));
      }

      let updatedPmMedia: OrderMedia | null = null;
      const pmId = getProductMediaId(o.product);
      if (canWriteMedia && designPhoto) {
        const existingPm =
          mediaCacheRef.current[pmId] || (await fetchOrderMedia(pmId).catch(() => null));
        if (options?.photoChanged || !existingPm?.designPhoto) {
          updatedPmMedia = {
            itemId: pmId,
            refPhoto: existingPm?.refPhoto || '',
            designPhoto,
            updatedBy: actorUid,
            updatedAt: serverTimestamp(),
          };
          batch.set(doc(db, 'orderMedia', pmId), stripUndefined(updatedPmMedia));
        }
      }

      // Save packing preference & 1-time container links on product master (only for permitted roles)
      const canUpdateProd = can('masters') || can('order') || can('design');
      const prod = canUpdateProd
        ? products.find((p) => p.name.toLowerCase() === o.product.toLowerCase())
        : undefined;
      const nextPk = selectedLabels.join(', ').slice(0, 150);
      if (prod) {
        const prodUpdate: Record<string, unknown> = {};
        if (nextPk !== (prod.pk || '')) prodUpdate.pk = nextPk;
        for (const ch of choices) {
          if (isContainerCategory(ch.key) && ch.containerId) {
            const field = getProductContainerField(ch.key);
            const cleanCid = ch.containerId.trim().slice(0, 128);
            if (cleanCid && cleanCid !== (prod[field] || '')) {
              prodUpdate[field] = cleanCid;
            }
          }
        }
        if (Object.keys(prodUpdate).length > 0) {
          batch.update(doc(db, 'products', prod.id), {
            ...prodUpdate,
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        if (updatedMedia) {
          cacheOrderMedia(itemId, updatedMedia);
        }
        if (updatedPmMedia) {
          cacheOrderMedia(pmId, updatedPmMedia);
        }
        showToast(
          allReady
            ? 'Materials ready from inventory — moved to Ready for Production'
            : hasLater
              ? 'Placed selected material orders (remaining marked Order Later)'
              : 'Design saved & packing material ordered',
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `orderItems/${itemId}`);
      }
    },
    [actorName, actorUid, cacheOrderMedia, can, fetchOrderMedia, mediaCache, orders, parties, products, reportFirestoreError, showToast, vendors]
  );

  const fetchProductMaterialPhotos = useCallback(
    async (productName: string): Promise<Partial<Record<MaterialKey, string>>> => {
      if (!productName.trim()) return {};
      const out: Partial<Record<MaterialKey, string>> = {};
      await Promise.all(
        materialTypes.map(async ({ key }) => {
          const docId = getMaterialPhotoId(productName, key);
          const cached = mediaCacheRef.current[docId];
          if (cached?.designPhoto) {
            out[key] = cached.designPhoto;
            return;
          }
          const media = await fetchOrderMedia(docId).catch(() => null);
          if (media?.designPhoto) {
            out[key] = media.designPhoto;
          }
        })
      );
      return out;
    },
    [fetchOrderMedia, materialTypes]
  );

  const saveProductMaterialPhoto = useCallback(
    async (productName: string, key: MaterialKey, photo: string) => {
      if (!can('order') && !can('design') && !can('material') && !can('production') && !can('admin')) {
        throw new Error('You do not have permission to upload packing photos.');
      }
      if (!productName.trim() || !photo) return;
      const docId = getMaterialPhotoId(productName, key);
      const payload: OrderMedia = {
        itemId: docId,
        designPhoto: photo,
        refPhoto: '',
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'orderMedia', docId), stripUndefined(payload));
      cacheOrderMedia(docId, payload);
      const label =
        materialTypes.find((m) => m.key === key)?.label ||
        customMaterialTypes.find((m) => m.key === key)?.label ||
        'Material';
      showToast(`${label} photo saved permanently`, 'success');
    },
    [actorUid, cacheOrderMedia, can, customMaterialTypes, materialTypes, showToast]
  );

  const sendOrderToPackingCheck = useCallback(
    async (
      itemId: string,
      materialKeys: MaterialKey[],
      designPhoto: string,
      delayReason?: string,
      options?: { photoChanged?: boolean; rackCounts?: Partial<Record<MaterialKey, number>> }
    ) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o) throw new Error('Order item not found.');
      const isOwnCompany = getOrderCompanyType(o, parties) === 'own';
      if (!can('design') && !can('material') && !(can('order') && (Boolean(o.rep) || isOwnCompany))) {
        throw new Error('You do not have permission to send orders to packing check.');
      }
      if (!materialKeys.length) {
        throw new Error('Select at least one packing material (Label, Outer, Bottle, Cap, etc.).');
      }
      if (!designPhoto && !o.hasPhoto) {
        throw new Error('Final Design Artwork photo is mandatory before sending to packing check.');
      }

      const todayIso = isoDate(todayMidnightMs());
      const now = Date.now();
      const matMap: Partial<Record<MaterialKey, MaterialOrder[]>> = {};
      const selectedLabels: string[] = [];

      for (const key of materialKeys) {
        const label =
          materialTypes.find((m) => m.key === key)?.label ||
          customMaterialTypes.find((m) => m.key === key)?.label ||
          key.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
        selectedLabels.push(label);
        const existing = o.mat?.[key]?.[0];
        if (existing && !existing.pendingOrder) {
          matMap[key] = o.mat![key]!;
          continue;
        }
        const rawRack = options?.rackCounts?.[key];
        const hasRack = typeof rawRack === 'number' && Number.isFinite(rawRack) && rawRack >= 0;
        const roundedRack = hasRack ? Math.round(rawRack!) : undefined;
        matMap[key] = [
          {
            vid: '',
            vendor: hasRack
              ? roundedRack! >= o.qty
                ? 'Rack ready — confirm use'
                : `Order ${Math.max(0, o.qty - roundedRack!).toLocaleString()} pcs`
              : 'Pending physical check',
            pendingOrder: true,
            type: label,
            req: o.qty,
            qty: 0,
            od: todayIso,
            ed: todayIso,
            rem: 'Physical check pending',
            rc: [],
            ...(hasRack
              ? {
                  rackQty: roundedRack,
                  checkedAt: now,
                  checkedBy: actorName,
                }
              : existing?.rackQty !== undefined
                ? {
                    rackQty: existing.rackQty,
                    checkedAt: existing.checkedAt,
                    checkedBy: existing.checkedBy,
                  }
                : {}),
          },
        ];
      }

      const lateDays = getDesignDelayDays(o);
      const extraEvents = [...o.tl];
      if (lateDays > 0 && delayReason?.trim()) {
        extraEvents.push({
          t: now,
          act: 'Design delay reason',
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: `Design ${lateDays} day${lateDays > 1 ? 's' : ''} late because ${delayReason.trim()}`,
        });
      }
      extraEvents.push({
        t: now + 1,
        act: 'Sent to Packing Check',
        by: actorName,
        from: STAGES[o.stage],
        to: STAGES[2],
        note: `To check: ${selectedLabels.join(', ')}`,
      });

      const batch = writeBatch(db);
      const canSetDesignMeta =
        can('design') ||
        can('material') ||
        can('admin') ||
        (can('order') && (Boolean(o.rep) || isOwnCompany));

      const itemUpdate: Record<string, unknown> = {
        stage: 2,
        mat: matMap,
        l: !matMap.l || matMap.l.every((m) => getMaterialPendingQty(m) === 0),
        o: !matMap.o || matMap.o.every((m) => getMaterialPendingQty(m) === 0),
        i: !matMap.i || matMap.i.every((m) => getMaterialPendingQty(m) === 0),
        s: !matMap.s || matMap.s.every((m) => getMaterialPendingQty(m) === 0),
        t: !matMap.t || matMap.t.every((m) => getMaterialPendingQty(m) === 0),
        b: !matMap.b || matMap.b.every((m) => getMaterialPendingQty(m) === 0),
        c: !matMap.c || matMap.c.every((m) => getMaterialPendingQty(m) === 0),
        j: !matMap.j || matMap.j.every((m) => getMaterialPendingQty(m) === 0),
        ...(canSetDesignMeta
          ? {
              hasRef: designPhoto ? false : Boolean(o.hasRef),
              hasPhoto: designPhoto ? true : Boolean(o.hasPhoto),
            }
          : {}),
        tl: extraEvents.slice(-80),
        updatedAt: serverTimestamp(),
      };
      if (canSetDesignMeta && lateDays > 0 && delayReason?.trim()) {
        itemUpdate.delayWhy = delayReason.trim().slice(0, 300);
        itemUpdate.dDelay = lateDays;
        itemUpdate.delayLogged = true;
      }

      batch.update(doc(db, 'orderItems', itemId), stripUndefined(itemUpdate));

      const canWriteMedia = can('order') || can('design') || can('material') || can('production');
      let updatedMedia: OrderMedia | null = null;
      if (
        canWriteMedia &&
        designPhoto &&
        (options?.photoChanged || (!mediaCache[itemId]?.designPhoto && !o.hasPhoto))
      ) {
        const existingMedia =
          mediaCache[itemId] || (await fetchOrderMedia(itemId).catch(() => null));
        updatedMedia = {
          itemId,
          refPhoto: existingMedia?.refPhoto || '',
          designPhoto,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'orderMedia', itemId), stripUndefined(updatedMedia));
      }

      let updatedPmMedia: OrderMedia | null = null;
      const pmId = getProductMediaId(o.product);
      if (canWriteMedia && designPhoto) {
        const existingPm =
          mediaCacheRef.current[pmId] || (await fetchOrderMedia(pmId).catch(() => null));
        if (options?.photoChanged || !existingPm?.designPhoto) {
          updatedPmMedia = {
            itemId: pmId,
            refPhoto: existingPm?.refPhoto || '',
            designPhoto,
            updatedBy: actorUid,
            updatedAt: serverTimestamp(),
          };
          batch.set(doc(db, 'orderMedia', pmId), stripUndefined(updatedPmMedia));
        }
      }

      const canUpdateProd = can('masters') || can('order') || can('design');
      const prod = canUpdateProd
        ? products.find((p) => p.name.toLowerCase() === o.product.toLowerCase())
        : undefined;
      const nextPk = selectedLabels.join(', ').slice(0, 150);
      if (prod && nextPk !== (prod.pk || '')) {
        batch.update(doc(db, 'products', prod.id), {
          pk: nextPk,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        if (updatedMedia) cacheOrderMedia(itemId, updatedMedia);
        if (updatedPmMedia) cacheOrderMedia(pmId, updatedPmMedia);
        showToast('Sent to Packing Check — moved out of Designing', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `orderItems/${itemId}`);
      }
    },
    [actorName, actorUid, cacheOrderMedia, can, fetchOrderMedia, mediaCache, orders, parties, products, reportFirestoreError, showToast]
  );

  const savePackingCheckQty = useCallback(
    async (
      itemId: string,
      key: MaterialKey,
      index: number,
      physicalQty: number,
      note = ''
    ): Promise<{ need: number; counted: number; shortfall: number }> => {
      if (
        !can('material') &&
        !can('production') &&
        !can('order') &&
        !can('design') &&
        !can('admin')
      ) {
        throw new Error('You do not have permission to save physical counts.');
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o || !o.mat?.[key]?.[index]) {
        throw new Error('Material item not found.');
      }
      const counted = Math.min(100_000_000, Math.max(0, Math.round(Number(physicalQty) || 0)));
      const matEntry = o.mat[key]![index];
      const need = matEntry.pendingOrder
        ? o.qty || matEntry.req || 0
        : matEntry.req || o.qty || 0;
      const shortfall = Math.max(0, need - counted);
      const matName = getMaterialDisplayName(o, key);
      const now = Date.now();

      const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
      const m = matCopy[key]![index];
      m.rackQty = counted;
      m.checkedAt = now;
      m.checkedBy = actorName;
      if (m.pendingOrder) {
        m.vendor =
          shortfall === 0
            ? 'Rack ready — confirm use'
            : `Order ${shortfall.toLocaleString()} pcs`;
      }

      const tl = [
        ...o.tl,
        {
          t: now,
          act: `${matName} physical check saved`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note:
            shortfall === 0
              ? `Counted: ${counted.toLocaleString()} pcs (Ready for ${need.toLocaleString()} order)${note.trim() ? ` · ${note.trim()}` : ''}`
              : `Counted: ${counted.toLocaleString()} pcs · Order needed: ${shortfall.toLocaleString()} pcs${note.trim() ? ` · ${note.trim()}` : ''}`,
        },
      ].slice(-80);

      const batch = writeBatch(db);
      batch.update(doc(db, 'orderItems', itemId), {
        mat: matCopy,
        tl,
        updatedAt: serverTimestamp(),
      });

      // Keep Label & Outer stock ledger synced automatically when counted
      if (key === 'l' || key === 'o') {
        const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
        const draft = await loadOrInitStockDraft(o.product, stockDrafts);
        const bookQty = key === 'l' ? draft.data.labelStock : draft.data.outerStock;
        const isOpening = key === 'l' ? !draft.data.lastLabelCheckAt && bookQty === 0 : !draft.data.lastOuterCheckAt && bookQty === 0;
        const diff = counted - bookQty;
        const wastage = isOpening ? 0 : diff < 0 ? Math.abs(diff) : 0;
        const excess = isOpening ? 0 : diff > 0 ? diff : 0;
        if (key === 'l') {
          draft.data.labelStock = counted;
          draft.data.lastLabelCheckAt = now;
          draft.data.lastLabelCheckBy = actorName;
          if (isOpening) draft.data.labelReceivedTotal += counted;
          else if (wastage > 0) draft.data.labelWastageTotal += wastage;
          else if (excess > 0) draft.data.labelReceivedTotal += excess;
        } else {
          draft.data.outerStock = counted;
          draft.data.lastOuterCheckAt = now;
          draft.data.lastOuterCheckBy = actorName;
          if (isOpening) draft.data.outerReceivedTotal += counted;
          else if (wastage > 0) draft.data.outerWastageTotal += wastage;
          else if (excess > 0) draft.data.outerReceivedTotal += excess;
        }
        draft.data.logs.push({
          t: now,
          type: key === 'l' ? 'l' : 'o',
          kind: isOpening ? 'opening' : 'check',
          delta: diff,
          bookQty,
          physicalQty: counted,
          wastage: wastage > 0 ? wastage : undefined,
          excess: excess > 0 ? excess : undefined,
          by: actorName,
          note: note.trim() || `Physical check for ${o.ord}`,
          orderItemId: o.id,
        });
        writeStockDraftsToBatch(batch, stockDrafts);
      }

      await batch.commit();
      showToast(
        shortfall === 0
          ? `${matName}: ${counted.toLocaleString()} pcs available (Ready ✓)`
          : `${matName}: Counted ${counted.toLocaleString()} · Order ${shortfall.toLocaleString()} pcs`,
        'success'
      );
      return { need, counted, shortfall };
    },
    [actorName, can, loadOrInitStockDraft, orders, showToast, writeStockDraftsToBatch]
  );

  const addExtraMaterial = useCallback(
    async (itemId: string, ch: MaterialChoiceInput) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o) throw new Error('Order item not found.');
      const isOwnCompany = getOrderCompanyType(o, parties) === 'own';
      if (
        !can('material') &&
        !(can('design') && o.stage <= 2) &&
        !(can('order') && (Boolean(o.rep) || isOwnCompany) && o.stage <= 2)
      ) {
        throw new Error('You do not have permission to add packing materials.');
      }
      const todayIso = isoDate(todayMidnightMs());
      const now = Date.now();

      const cntField =
        isContainerCategory(ch.key) && ch.containerId
          ? { containerId: ch.containerId.trim().slice(0, 128) }
          : {};
      let matOrder: MaterialOrder;
      if (ch.mode === 'inv') {
        const av = ch.invAvailable || 0;
        if (!(av > 0) || av < o.qty) {
          throw new Error(`${ch.label}: inventory must be at least ${o.qty.toLocaleString()}.`);
        }
        matOrder = {
          vid: '',
          vendor: 'Own inventory',
          inv: true,
          type: ch.label,
          req: o.qty,
          qty: o.qty,
          od: todayIso,
          ed: todayIso,
          rc: [{ t: now, q: av, rem: 'From own inventory', by: actorName }],
          ...cntField,
        };
      } else {
        const v = vendors.find((x) => x.id === ch.vendorId);
        if (!v || !(ch.qty > 0)) {
          throw new Error(`${ch.label}: select vendor and enter quantity.`);
        }
        matOrder = {
          vid: v.id,
          vendor: v.name,
          type: ch.label,
          req: o.qty,
          qty: ch.qty,
          od: todayIso,
          ed: isoDate(todayMidnightMs() + (v.days || 15) * DAY_MS),
          rc: [],
          ...cntField,
        };
      }

      const nextMat = { ...(o.mat || {}) };
      nextMat[ch.key] = [...(nextMat[ch.key] || []), matOrder];
      const flagReady = (nextMat[ch.key] || []).every((m) => getMaterialPendingQty(m) === 0);

      const nextTl = [
        ...o.tl,
        {
          t: now,
          act: matOrder.inv ? `${ch.label} taken from own inventory` : `${ch.label} order placed`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: matOrder.inv
            ? `Available: ${matOrder.rc[0].q.toLocaleString()}`
            : `Vendor: ${matOrder.vendor} · Qty: ${matOrder.qty.toLocaleString()}`,
        },
      ].slice(-80);

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          mat: nextMat,
          ...(isBuiltinMaterialKey(ch.key) ? { [ch.key]: flagReady } : {}),
          tl: nextTl,
          updatedAt: serverTimestamp(),
        });
        showToast(`${ch.label} added`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, parties, reportFirestoreError, showToast, vendors]
  );

  const addPendingMaterialToItem = useCallback(
    async (itemId: string, key: MaterialKey) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o) throw new Error('Order item not found.');
      const isOwnCompany = getOrderCompanyType(o, parties) === 'own';
      if (
        !can('material') &&
        !(can('design') && o.stage <= 2) &&
        !(can('order') && (Boolean(o.rep) || isOwnCompany) && o.stage <= 2)
      ) {
        throw new Error('You do not have permission to add packing materials.');
      }
      const label =
        materialTypes.find((m) => m.key === key)?.label ||
        customMaterialTypes.find((m) => m.key === key)?.label ||
        key.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
      const todayIso = isoDate(todayMidnightMs());
      const now = Date.now();
      const nextMat: Partial<Record<MaterialKey, MaterialOrder[]>> = { ...(o.mat || {}) };
      const pendingEntry: MaterialOrder = {
        vid: '',
        vendor: 'Pending physical check',
        pendingOrder: true,
        type: label,
        req: o.qty,
        qty: 0,
        od: todayIso,
        ed: todayIso,
        rem: 'Physical check pending',
        rc: [],
      };
      nextMat[key] = [...(nextMat[key] || []), pendingEntry];
      const nextTl = [
        ...o.tl,
        {
          t: now,
          act: `${label} added to check sheet`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: `Required: ${o.qty.toLocaleString()} pcs`,
        },
      ].slice(-80);
      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          mat: stripUndefined(nextMat),
          ...(isBuiltinMaterialKey(key) ? { [key]: false } : {}),
          tl: nextTl,
          updatedAt: serverTimestamp(),
        });
        showToast(`${label} added to checklist`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, customMaterialTypes, materialTypes, orders, parties, reportFirestoreError, showToast]
  );

  const removeMaterialFromItem = useCallback(
    async (itemId: string, key: MaterialKey, index: number) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o || !o.mat?.[key]?.[index]) throw new Error('Packing material row not found.');
      const isOwnCompany = getOrderCompanyType(o, parties) === 'own';
      if (
        !can('material') &&
        !(can('design') && o.stage <= 2) &&
        !(can('order') && (Boolean(o.rep) || isOwnCompany) && o.stage <= 2)
      ) {
        throw new Error('You do not have permission to remove packing materials.');
      }
      const target = o.mat[key]![index];
      const label =
        target.type ||
        materialTypes.find((m) => m.key === key)?.label ||
        customMaterialTypes.find((m) => m.key === key)?.label ||
        key.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
      const now = Date.now();
      const nextMat: Partial<Record<MaterialKey, MaterialOrder[]>> = { ...(o.mat || {}) };
      const updatedArr = (nextMat[key] || []).filter((_, i) => i !== index);
      if (updatedArr.length > 0) {
        nextMat[key] = updatedArr;
      } else {
        delete nextMat[key];
      }
      const flagReady =
        !nextMat[key] || nextMat[key]!.every((m) => getMaterialPendingQty(m) === 0);
      const nextTl = [
        ...o.tl,
        {
          t: now,
          act: `${label} removed from packing checklist`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: target.pendingOrder ? 'Removed before ordering' : `Removed (${target.vendor})`,
        },
      ].slice(-80);
      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          mat: stripUndefined(nextMat),
          ...(isBuiltinMaterialKey(key) ? { [key]: flagReady } : {}),
          tl: nextTl,
          updatedAt: serverTimestamp(),
        });
        showToast(`${label} removed`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, customMaterialTypes, materialTypes, orders, parties, reportFirestoreError, showToast]
  );

  const placePendingMaterialOrder = useCallback(
    async (itemId: string, key: MaterialKey, index: number, ch: MaterialChoiceInput) => {
      const o = orders.find((x) => x.id === itemId);
      if (!o || !o.mat?.[key]?.[index]) throw new Error('Pending material entry not found.');
      const isOwnCompany = getOrderCompanyType(o, parties) === 'own';
      if (
        !can('material') &&
        !(can('design') && o.stage <= 2) &&
        !(can('order') && (Boolean(o.rep) || isOwnCompany) && o.stage <= 2)
      ) {
        throw new Error('You do not have permission to place material orders.');
      }
      const todayIso = isoDate(todayMidnightMs());
      const now = Date.now();
      const matName = getMaterialDisplayName(o, key);

      const prevCntId = o.mat[key][index]?.containerId;
      const resolvedCntId =
        isContainerCategory(key) && (ch.containerId || prevCntId)
          ? { containerId: (ch.containerId || prevCntId || '').trim().slice(0, 128) }
          : {};
      let matOrder: MaterialOrder;
      if (ch.mode === 'inv') {
        const av = ch.invAvailable || 0;
        if (!(av > 0) || av < o.qty) {
          throw new Error(`${matName}: inventory must be at least ${o.qty.toLocaleString()}.`);
        }
        matOrder = {
          vid: '',
          vendor: 'Own inventory',
          inv: true,
          type: matName,
          req: o.qty,
          qty: o.qty,
          od: todayIso,
          ed: todayIso,
          rc: [{ t: now, q: av, rem: 'From own inventory', by: actorName }],
          ...resolvedCntId,
        };
      } else {
        const v = vendors.find((x) => x.id === ch.vendorId);
        if (!v || !(ch.qty > 0)) {
          throw new Error(`${matName}: choose a vendor and enter order quantity.`);
        }
        matOrder = {
          vid: v.id,
          vendor: v.name,
          type: matName,
          req: o.qty,
          qty: ch.qty,
          od: todayIso,
          ed: isoDate(todayMidnightMs() + (v.days || 15) * DAY_MS),
          rc: [],
          ...resolvedCntId,
        };
      }

      const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
      matCopy[key]![index] = matOrder;
      const keyDone = matCopy[key]!.every((x) => getMaterialPendingQty(x) === 0);
      const updatedO: OrderItem = { ...o, mat: matCopy, [key]: keyDone };
      const allDone = isMaterialsComplete(updatedO);
      const nextStage = o.stage === 2 && allDone && !o.cancel ? 3 : o.stage;

      const tl = [
        ...o.tl,
        {
          t: now,
          act: matOrder.inv ? `${matName} taken from own inventory` : `${matName} order placed`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: matOrder.inv
            ? `Available: ${matOrder.rc[0].q.toLocaleString()}`
            : `Vendor: ${matOrder.vendor} · Qty: ${matOrder.qty.toLocaleString()} · Expected: ${formatShortDate(matOrder.ed)}`,
        },
      ];
      if (nextStage === 3 && o.stage === 2) {
        tl.push({
          t: now + 1,
          act: STAGE_EVENTS[3],
          by: actorName,
          from: 'Materials Ready',
          to: STAGES[3],
          note: formatReadyBatchNote(updatedO, 'All materials ready'),
        });
      }

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          mat: matCopy,
          ...(isBuiltinMaterialKey(key) ? { [key]: keyDone } : {}),
          stage: nextStage,
          tl: tl.slice(-80),
          updatedAt: serverTimestamp(),
        });
        showToast(
          nextStage === 3 && o.stage === 2
            ? `${matName} ready — moved to Ready for Production!`
            : `${matName} order placed`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, parties, reportFirestoreError, showToast, vendors]
  );

  const recordMaterialReceipt = useCallback(
    async (itemId: string, key: MaterialKey, index: number, qty: number, note = '') => {
      if (!can('material')) {
        showToast('You do not have permission to record receipts.', 'error');
        return;
      }
      if (!(qty > 0)) {
        showToast('Enter a valid received quantity.', 'error');
        return;
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o || !o.mat?.[key]?.[index]) return;

      const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
      const m = matCopy[key]![index];
      const now = Date.now();
      m.rc.push({ t: now, q: qty, rem: note.trim(), by: actorName });

      const matName = getMaterialDisplayName(o, key);
      const pending = getMaterialPendingQty(m);
      const totalRcv = getMaterialReceivedQty(m);
      const keyDone = matCopy[key]!.every((x) => getMaterialPendingQty(x) === 0);

      const updatedO: OrderItem = { ...o, mat: matCopy, [key]: keyDone };
      const allDone = isMaterialsComplete(updatedO);
      const nextStage = o.stage === 2 && allDone && !o.cancel ? 3 : o.stage;

      const tl = [
        ...o.tl,
        {
          t: now,
          act: `${matName} ${pending === 0 ? 'fully received' : 'partially received'}`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: `Received: ${qty.toLocaleString()} · Total: ${totalRcv.toLocaleString()} of ${m.qty.toLocaleString()}${getReceiptNote(m)}${pending > 0 ? ` · Pending: ${pending.toLocaleString()}` : ''}`,
        },
      ];

      if (nextStage === 3 && o.stage === 2) {
        tl.push({
          t: now + 1,
          act: STAGE_EVENTS[3],
          by: actorName,
          from: 'Materials Ready',
          to: STAGES[3],
          note: formatReadyBatchNote(updatedO, 'All materials received'),
        });
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'orderItems', itemId), {
          mat: matCopy,
          ...(isBuiltinMaterialKey(key) ? { [key]: keyDone } : {}),
          stage: nextStage,
          tl: tl.slice(-80),
          updatedAt: serverTimestamp(),
        });

        if (key === 'l' || key === 'o') {
          const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
          const draft = await loadOrInitStockDraft(o.product, stockDrafts);
          const cleanNote = note.trim();
          const stockNote = `${o.ord} · ${m.vendor}${cleanNote ? ` · ${cleanNote}` : ''}`;
          if (key === 'l') {
            draft.data.labelStock += qty;
            draft.data.labelReceivedTotal += qty;
            draft.data.logs.push({
              t: now,
              type: 'l',
              kind: 'receipt',
              delta: qty,
              bookQty: draft.data.labelStock,
              by: actorName,
              note: stockNote,
              orderItemId: o.id,
            });
          } else {
            draft.data.outerStock += qty;
            draft.data.outerReceivedTotal += qty;
            draft.data.logs.push({
              t: now,
              type: 'o',
              kind: 'receipt',
              delta: qty,
              bookQty: draft.data.outerStock,
              by: actorName,
              note: stockNote,
              orderItemId: o.id,
            });
          }
          writeStockDraftsToBatch(batch, stockDrafts);
        } else if (isContainerCategory(key)) {
          const cid = m.containerId || resolveOrderContainerId(o, key);
          if (cid) {
            const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
            const draft = await loadOrInitContainerDraft(cid, cntDrafts);
            if (draft) {
              const cleanNote = note.trim();
              draft.data.stock += qty;
              draft.data.receivedTotal += qty;
              draft.data.logs.push({
                t: now,
                kind: 'receipt',
                delta: qty,
                bookQty: draft.data.stock,
                by: actorName,
                note: `${o.product} · ${o.ord} · ${m.vendor}${cleanNote ? ` · ${cleanNote}` : ''}`,
                orderItemId: o.id,
              });
              writeContainerDraftsToBatch(batch, cntDrafts);
            }
          }
        }

        await batch.commit();
        showToast(
          nextStage === 3 && o.stage === 2
            ? `${qty.toLocaleString()} ${matName.toLowerCase()} received — moved to Ready for Production!`
            : `${qty.toLocaleString()} ${matName.toLowerCase()} receipt recorded`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [
      actorName,
      can,
      loadOrInitContainerDraft,
      loadOrInitStockDraft,
      orders,
      reportFirestoreError,
      resolveOrderContainerId,
      showToast,
      writeContainerDraftsToBatch,
      writeStockDraftsToBatch,
    ]
  );

  const bulkRecordMaterialReceipt = useCallback(
    async (
      entries: { itemId: string; key: MaterialKey; index: number; qty: number }[]
    ): Promise<number> => {
      if (!can('material')) {
        showToast('You do not have permission to record receipts.', 'error');
        return 0;
      }
      const valid = entries.filter((e) => e.qty > 0);
      if (valid.length === 0) return 0;

      // Group entries by order item so multi-material updates on the same item stay atomic
      const byItem = new Map<string, { key: MaterialKey; index: number; qty: number }[]>();
      for (const e of valid) {
        const list = byItem.get(e.itemId) || [];
        list.push({ key: e.key, index: e.index, qty: Math.round(e.qty) });
        byItem.set(e.itemId, list);
      }

      const now = Date.now();
      const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
      const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
      const batch = writeBatch(db);
      let recordedCount = 0;
      let autoAdvancedCount = 0;

      for (const [itemId, itemEntries] of byItem.entries()) {
        const o = orders.find((x) => x.id === itemId);
        if (!o || o.cancel || !o.mat) continue;

        const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(
          JSON.stringify(o.mat)
        );
        const tl = [...o.tl];
        const flagUpdates: Record<string, boolean> = {};
        let touched = false;

        for (let i = 0; i < itemEntries.length; i++) {
          const { key, index, qty } = itemEntries[i];
          const m = matCopy[key]?.[index];
          if (!m || m.pendingOrder || m.closed) continue;
          const pendingBefore = getMaterialPendingQty(m);
          if (pendingBefore <= 0) continue;

          m.rc.push({ t: now + i, q: qty, rem: 'Bulk receive', by: actorName });
          const matName = getMaterialDisplayName(o, key);
          const pendingAfter = getMaterialPendingQty(m);
          const totalRcv = getMaterialReceivedQty(m);
          if (isBuiltinMaterialKey(key)) {
            flagUpdates[key] = matCopy[key]!.every((x) => getMaterialPendingQty(x) === 0);
          }

          tl.push({
            t: now + i,
            act: `${matName} ${pendingAfter === 0 ? 'fully received' : 'partially received'}`,
            by: actorName,
            from: STAGES[o.stage],
            to: STAGES[o.stage],
            note: `Bulk receive: ${qty.toLocaleString()} · Total: ${totalRcv.toLocaleString()} of ${m.qty.toLocaleString()}`,
          });

          if (key === 'l' || key === 'o') {
            const draft = await loadOrInitStockDraft(o.product, stockDrafts);
            const stockNote = `${o.ord} · ${m.vendor} · Bulk receive`;
            if (key === 'l') {
              draft.data.labelStock += qty;
              draft.data.labelReceivedTotal += qty;
              draft.data.logs.push({
                t: now + i,
                type: 'l',
                kind: 'receipt',
                delta: qty,
                bookQty: draft.data.labelStock,
                by: actorName,
                note: stockNote,
                orderItemId: o.id,
              });
            } else {
              draft.data.outerStock += qty;
              draft.data.outerReceivedTotal += qty;
              draft.data.logs.push({
                t: now + i,
                type: 'o',
                kind: 'receipt',
                delta: qty,
                bookQty: draft.data.outerStock,
                by: actorName,
                note: stockNote,
                orderItemId: o.id,
              });
            }
          } else if (isContainerCategory(key)) {
            const cid = m.containerId || resolveOrderContainerId(o, key);
            if (cid) {
              const draft = await loadOrInitContainerDraft(cid, cntDrafts);
              if (draft) {
                draft.data.stock += qty;
                draft.data.receivedTotal += qty;
                draft.data.logs.push({
                  t: now + i,
                  kind: 'receipt',
                  delta: qty,
                  bookQty: draft.data.stock,
                  by: actorName,
                  note: `${o.product} · ${o.ord} · ${m.vendor} · Bulk receive`,
                  orderItemId: o.id,
                });
              }
            }
          }

          recordedCount++;
          touched = true;
        }

        if (!touched) continue;
        const updatedO: OrderItem = { ...o, ...flagUpdates, mat: matCopy };
        const allDone = isMaterialsComplete(updatedO);
        const nextStage = o.stage === 2 && allDone && !o.cancel ? 3 : o.stage;
        if (nextStage === 3 && o.stage === 2) {
          autoAdvancedCount++;
          tl.push({
            t: now + 99,
            act: STAGE_EVENTS[3],
            by: actorName,
            from: 'Materials Ready',
            to: STAGES[3],
            note: formatReadyBatchNote(updatedO, 'All materials received (bulk)'),
          });
        }

        batch.update(doc(db, 'orderItems', itemId), {
          mat: matCopy,
          ...flagUpdates,
          stage: nextStage,
          tl: tl.slice(-80),
          updatedAt: serverTimestamp(),
        });
      }

      if (recordedCount === 0) return 0;

      if (stockDrafts.size > 0) writeStockDraftsToBatch(batch, stockDrafts);
      if (cntDrafts.size > 0) writeContainerDraftsToBatch(batch, cntDrafts);

      try {
        await batch.commit();
        showToast(
          autoAdvancedCount > 0
            ? `${recordedCount} item(s) received — ${autoAdvancedCount} moved to Ready for Production!`
            : `${recordedCount} material item(s) received in bulk`,
          'success'
        );
        return recordedCount;
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, 'bulkMaterialReceipt');
        return 0;
      }
    },
    [
      actorName,
      can,
      loadOrInitContainerDraft,
      loadOrInitStockDraft,
      orders,
      reportFirestoreError,
      resolveOrderContainerId,
      showToast,
      writeContainerDraftsToBatch,
      writeStockDraftsToBatch,
    ]
  );

  const closeMaterialShort = useCallback(
    async (itemId: string, key: MaterialKey, index: number) => {
      if (!can('material')) {
        showToast('You do not have permission to close material orders.', 'error');
        return;
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o || !o.mat?.[key]?.[index]) return;

      const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
      const m = matCopy[key]![index];
      m.closed = true;
      const now = Date.now();
      const matName = getMaterialDisplayName(o, key);
      const keyDone = matCopy[key]!.every((x) => getMaterialPendingQty(x) === 0);
      const updatedO: OrderItem = { ...o, mat: matCopy, [key]: keyDone };
      const allDone = isMaterialsComplete(updatedO);
      const nextStage = o.stage === 2 && allDone && !o.cancel ? 3 : o.stage;

      const tl = [
        ...o.tl,
        {
          t: now,
          act: `${matName} order closed short`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: `Received ${getMaterialReceivedQty(m).toLocaleString()} of ${m.qty.toLocaleString()}. No more expected.`,
        },
      ];
      if (nextStage === 3 && o.stage === 2) {
        tl.push({
          t: now + 1,
          act: STAGE_EVENTS[3],
          by: actorName,
          from: 'Materials Ready',
          to: STAGES[3],
          note: formatReadyBatchNote(updatedO, 'All materials complete'),
        });
      }

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          mat: matCopy,
          ...(isBuiltinMaterialKey(key) ? { [key]: keyDone } : {}),
          stage: nextStage,
          tl: tl.slice(-80),
          updatedAt: serverTimestamp(),
        });
        showToast(`${matName} closed short`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, reportFirestoreError, showToast]
  );

  const submitVendorBill = useCallback(
    async (_vendorName: string, billNo: string, billDate: string, entries: BillEntryInput[]) => {
      if (!can('material')) throw new Error('You do not have permission to enter vendor bills.');
      if (!billNo.trim()) throw new Error('Bill number is required.');
      if (!entries.length) throw new Error('Enter quantity or close-short for at least one item.');

      // Group entries by itemId so multiple materials on the same order item update atomically
      const grouped: Record<string, BillEntryInput[]> = {};
      for (const entry of entries) {
        if (entry.qtyReceived < 0) throw new Error('Quantity cannot be negative.');
        (grouped[entry.item.id] = grouped[entry.item.id] || []).push(entry);
      }

      const batch = writeBatch(db);
      const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
      const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
      const now = Date.now();
      let movedToProd = 0;

      for (const [itemId, itemEntries] of Object.entries(grouped)) {
        const o = orders.find((x) => x.id === itemId);
        if (!o || !o.mat) continue;

        const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
        const tl = [...o.tl];
        const flagUpdates: Record<string, boolean> = {};

        for (let idx = 0; idx < itemEntries.length; idx++) {
          const { key, index, qtyReceived, closeShort } = itemEntries[idx];
          const m = matCopy[key]?.[index];
          if (!m) continue;
          if (qtyReceived > 0) {
            m.rc.push({
              t: now + idx,
              q: qtyReceived,
              rem: `Bill ${billNo.trim()} (${billDate})`,
              by: actorName,
            });
            if (key === 'l' || key === 'o') {
              const draft = await loadOrInitStockDraft(o.product, stockDrafts);
              const stockNote = `Bill ${billNo.trim()} (${billDate}) · ${o.ord}`;
              if (key === 'l') {
                draft.data.labelStock += qtyReceived;
                draft.data.labelReceivedTotal += qtyReceived;
                draft.data.logs.push({
                  t: now + idx,
                  type: 'l',
                  kind: 'receipt',
                  delta: qtyReceived,
                  bookQty: draft.data.labelStock,
                  by: actorName,
                  note: stockNote,
                  orderItemId: o.id,
                });
              } else {
                draft.data.outerStock += qtyReceived;
                draft.data.outerReceivedTotal += qtyReceived;
                draft.data.logs.push({
                  t: now + idx,
                  type: 'o',
                  kind: 'receipt',
                  delta: qtyReceived,
                  bookQty: draft.data.outerStock,
                  by: actorName,
                  note: stockNote,
                  orderItemId: o.id,
                });
              }
            } else if (isContainerCategory(key)) {
              const cid = m.containerId || resolveOrderContainerId(o, key);
              if (cid) {
                const draft = await loadOrInitContainerDraft(cid, cntDrafts);
                if (draft) {
                  draft.data.stock += qtyReceived;
                  draft.data.receivedTotal += qtyReceived;
                  draft.data.logs.push({
                    t: now + idx,
                    kind: 'receipt',
                    delta: qtyReceived,
                    bookQty: draft.data.stock,
                    by: actorName,
                    note: `Bill ${billNo.trim()} (${billDate}) · ${o.product} · ${o.ord}`,
                    orderItemId: o.id,
                  });
                }
              }
            }
          }
          if (closeShort) m.closed = true;
          flagUpdates[key] = matCopy[key]!.every((z) => getMaterialPendingQty(z) === 0);

          const matName = getMaterialDisplayName(o, key);
          tl.push({
            t: now + idx,
            act: `${matName} ${
              closeShort && getMaterialReceivedQty(m) < m.qty
                ? 'order closed short'
                : getMaterialPendingQty(m) === 0
                  ? 'fully received'
                  : 'partially received'
            }`,
            by: actorName,
            from: STAGES[o.stage],
            to: STAGES[o.stage],
            note: `Bill ${billNo.trim()} · Received: ${qtyReceived.toLocaleString()} · Total: ${getMaterialReceivedQty(m).toLocaleString()} of ${m.qty.toLocaleString()}${getReceiptNote(m)}`,
          });
        }

        const mergedItem: OrderItem = { ...o, ...flagUpdates, mat: matCopy };
        const allDone = isMaterialsComplete(mergedItem);
        const nextStage = o.stage === 2 && allDone && !o.cancel ? 3 : o.stage;
        if (nextStage === 3 && o.stage === 2) {
          movedToProd++;
          tl.push({
            t: now + itemEntries.length + 1,
            act: STAGE_EVENTS[3],
            by: actorName,
            from: 'Materials Ready',
            to: STAGES[3],
            note: formatReadyBatchNote(mergedItem, `Bill ${billNo.trim()} completed all materials`),
          });
        }

        batch.update(doc(db, 'orderItems', itemId), {
          ...flagUpdates,
          mat: matCopy,
          stage: nextStage,
          tl: tl.slice(-80),
          updatedAt: serverTimestamp(),
        });
      }

      writeStockDraftsToBatch(batch, stockDrafts);
      writeContainerDraftsToBatch(batch, cntDrafts);

      try {
        await batch.commit();
        showToast(
          `Bill ${billNo.trim()} saved (${entries.length} item${entries.length > 1 ? 's' : ''}${movedToProd ? `, ${movedToProd} moved to Ready for Production` : ''})`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, 'orderItems');
      }
    },
    [
      actorName,
      can,
      loadOrInitContainerDraft,
      loadOrInitStockDraft,
      orders,
      reportFirestoreError,
      resolveOrderContainerId,
      showToast,
      writeContainerDraftsToBatch,
      writeStockDraftsToBatch,
    ]
  );

  const reconcilePackingStock = useCallback(
    async ({
      productName,
      type,
      physicalQty: rawPhysicalQty,
      note = '',
      orderItemId,
    }: {
      productName: string;
      type: StockMaterialType;
      physicalQty: number;
      note?: string;
      orderItemId?: string;
    }) => {
      if (
        !can('material') &&
        !can('production') &&
        !can('order') &&
        !can('design') &&
        !can('admin')
      ) {
        throw new Error('You do not have permission to update packing stock.');
      }
      const cleanName = productName.trim();
      if (!cleanName) throw new Error('Product name is required.');
      const physicalQty = Math.round(Number(rawPhysicalQty));
      if (!Number.isFinite(physicalQty) || physicalQty < 0 || physicalQty > 100_000_000) {
        throw new Error('Enter a valid physical stock quantity (0 or more).');
      }

      const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
      const draft = await loadOrInitStockDraft(cleanName, stockDrafts);
      const isOpening = !draft.exists;
      const now = Date.now();
      const matLabel = type === 'l' ? 'Label' : 'Outer';

      const bookQty = type === 'l' ? draft.data.labelStock : draft.data.outerStock;
      const wastage = !isOpening && bookQty > physicalQty ? bookQty - physicalQty : 0;
      const excess = !isOpening && physicalQty > bookQty ? physicalQty - bookQty : 0;
      const delta = physicalQty - bookQty;

      if (type === 'l') {
        draft.data.labelStock = physicalQty;
        if (isOpening && physicalQty > 0) {
          draft.data.labelReceivedTotal += physicalQty;
        }
        draft.data.labelWastageTotal += wastage;
        draft.data.lastLabelCheckAt = now;
        draft.data.lastLabelCheckBy = actorName;
      } else {
        draft.data.outerStock = physicalQty;
        if (isOpening && physicalQty > 0) {
          draft.data.outerReceivedTotal += physicalQty;
        }
        draft.data.outerWastageTotal += wastage;
        draft.data.lastOuterCheckAt = now;
        draft.data.lastOuterCheckBy = actorName;
      }

      const logEntry: PackingStockLog = {
        t: now,
        type,
        kind: isOpening ? 'opening' : 'check',
        delta,
        bookQty,
        physicalQty,
        ...(wastage > 0 ? { wastage } : {}),
        ...(excess > 0 ? { excess } : {}),
        by: actorName,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(orderItemId ? { orderItemId } : {}),
      };
      draft.data.logs.push(logEntry);

      try {
        const batch = writeBatch(db);
        writeStockDraftsToBatch(batch, stockDrafts);
        await batch.commit();

        if (isOpening) {
          showToast(`Initial ${matLabel} stock set to ${physicalQty.toLocaleString()} pcs`, 'success');
        } else if (wastage > 0) {
          showToast(
            `${matLabel} physical count saved: ${physicalQty.toLocaleString()} pcs (${wastage.toLocaleString()} pcs wastage logged)`,
            'info'
          );
        } else if (excess > 0) {
          showToast(
            `${matLabel} physical count updated to ${physicalQty.toLocaleString()} pcs (+${excess.toLocaleString()} extra vs book)`,
            'success'
          );
        } else {
          showToast(
            `${matLabel} stock verified: matches system count (${physicalQty.toLocaleString()} pcs)`,
            'success'
          );
        }

        return { bookQty, physicalQty, wastage, excess, isOpening };
      } catch (err) {
        throw reportFirestoreError(err, OperationType.WRITE, `packingStock/${draft.data.id}`);
      }
    },
    [actorName, can, loadOrInitStockDraft, reportFirestoreError, showToast, writeStockDraftsToBatch]
  );

  const addManualStockReceipt = useCallback(
    async ({
      productName,
      type,
      qty: rawQty,
      note = '',
    }: {
      productName: string;
      type: StockMaterialType;
      qty: number;
      note?: string;
    }) => {
      if (
        !can('material') &&
        !can('production') &&
        !can('order') &&
        !can('design') &&
        !can('admin')
      ) {
        throw new Error('You do not have permission to add stock.');
      }
      const cleanName = productName.trim();
      if (!cleanName) throw new Error('Product name is required.');
      const qty = Math.round(Number(rawQty));
      if (!Number.isFinite(qty) || qty <= 0 || qty > 100_000_000) {
        throw new Error('Enter a valid quantity greater than 0.');
      }

      const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
      const draft = await loadOrInitStockDraft(cleanName, stockDrafts);
      const now = Date.now();
      const matLabel = type === 'l' ? 'Label' : 'Outer';

      if (type === 'l') {
        draft.data.labelStock += qty;
        draft.data.labelReceivedTotal += qty;
        draft.data.logs.push({
          t: now,
          type: 'l',
          kind: 'receipt',
          delta: qty,
          bookQty: draft.data.labelStock,
          by: actorName,
          note: note.trim() || 'Manual stock receipt added',
        });
      } else {
        draft.data.outerStock += qty;
        draft.data.outerReceivedTotal += qty;
        draft.data.logs.push({
          t: now,
          type: 'o',
          kind: 'receipt',
          delta: qty,
          bookQty: draft.data.outerStock,
          by: actorName,
          note: note.trim() || 'Manual stock receipt added',
        });
      }

      try {
        const batch = writeBatch(db);
        writeStockDraftsToBatch(batch, stockDrafts);
        await batch.commit();
        showToast(
          `+${qty.toLocaleString()} ${matLabel.toLowerCase()} stock added for ${cleanName}`,
          'success'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `packingStock/${draft.data.id}`);
      }
    },
    [actorName, can, loadOrInitStockDraft, reportFirestoreError, showToast, writeStockDraftsToBatch]
  );

  const deletePackingStock = useCallback(
    async (stockId: string, scope: StockMaterialType | 'all' = 'all') => {
      if (!can('admin')) {
        throw new Error('Only Admin can delete stock products.');
      }
      const stock = packingStocks.find((s) => s.id === stockId);
      if (!stock) return;

      const hasLabelActivity =
        stock.labelStock > 0 ||
        stock.labelReceivedTotal > 0 ||
        stock.labelDispatchedTotal > 0 ||
        stock.labelWastageTotal > 0 ||
        Boolean(stock.lastLabelCheckAt) ||
        (stock.logs || []).some((l) => l.type === 'l');

      const hasOuterActivity =
        stock.outerStock > 0 ||
        stock.outerReceivedTotal > 0 ||
        stock.outerDispatchedTotal > 0 ||
        stock.outerWastageTotal > 0 ||
        Boolean(stock.lastOuterCheckAt) ||
        (stock.logs || []).some((l) => l.type === 'o');

      const shouldDeleteDoc =
        scope === 'all' ||
        (scope === 'l' && !hasOuterActivity) ||
        (scope === 'o' && !hasLabelActivity);

      if (shouldDeleteDoc) {
        try {
          await deleteDoc(doc(db, 'packingStock', stockId));
          showToast(`"${stock.product}" deleted from packing stock`, 'info');
        } catch (err) {
          reportFirestoreError(err, OperationType.DELETE, `packingStock/${stockId}`);
        }
        return;
      }

      const nextLogs = (stock.logs || []).filter((l) => l.type !== scope).slice(-30);
      try {
        if (scope === 'l') {
          await updateDoc(doc(db, 'packingStock', stockId), {
            labelStock: 0,
            labelReceivedTotal: 0,
            labelDispatchedTotal: 0,
            labelWastageTotal: 0,
            lastLabelCheckAt: deleteField(),
            lastLabelCheckBy: deleteField(),
            logs: nextLogs,
            updatedAt: serverTimestamp(),
          });
          showToast(`"${stock.product}" removed from Label Stock`, 'info');
        } else {
          await updateDoc(doc(db, 'packingStock', stockId), {
            outerStock: 0,
            outerReceivedTotal: 0,
            outerDispatchedTotal: 0,
            outerWastageTotal: 0,
            lastOuterCheckAt: deleteField(),
            lastOuterCheckBy: deleteField(),
            logs: nextLogs,
            updatedAt: serverTimestamp(),
          });
          showToast(`"${stock.product}" removed from Outer Stock`, 'info');
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `packingStock/${stockId}`);
      }
    },
    [can, packingStocks, reportFirestoreError, showToast]
  );

  const saveContainerStock = useCallback(
    async ({
      id,
      name,
      category,
      openingStock = 0,
      lowAlert,
    }: {
      id?: string;
      name: string;
      category: ContainerCategory;
      openingStock?: number;
      lowAlert?: number;
    }): Promise<ContainerStock> => {
      if (
        !can('material') &&
        !can('production') &&
        !can('order') &&
        !can('design') &&
        !can('masters') &&
        !can('admin')
      ) {
        throw new Error('You do not have permission to manage container stock.');
      }
      const cleanName = name.trim().slice(0, 150);
      if (!cleanName) throw new Error('Container name is required.');
      const cleanAlert =
        lowAlert !== undefined && Number.isFinite(lowAlert) && lowAlert >= 0
          ? Math.min(100_000_000, Math.round(lowAlert))
          : undefined;
      const cleanOpening = Math.min(100_000_000, Math.max(0, Math.round(Number(openingStock) || 0)));

      if (id) {
        const existing = containerStocks.find((c) => c.id === id);
        if (!existing) throw new Error('Container item not found.');
        const dup = containerStocks.some(
          (c) =>
            c.id !== id &&
            c.category === category &&
            c.name.trim().toLowerCase() === cleanName.toLowerCase()
        );
        if (dup) throw new Error('A container with this name already exists.');
        const updateData = stripUndefined({
          name: cleanName,
          category,
          ...(cleanAlert !== undefined ? { lowAlert: cleanAlert } : {}),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'containerStock', id), updateData);
        showToast(`${cleanName} updated`, 'success');
        return { ...existing, name: cleanName, category, ...(cleanAlert !== undefined ? { lowAlert: cleanAlert } : {}) };
      }

      const targetId = getContainerStockId(category, cleanName);
      const existing = containerStocks.find((c) => c.id === targetId);
      if (existing) {
        throw new Error(`"${existing.name}" already exists in stock.`);
      }
      const now = Date.now();
      const logs: ContainerStockLog[] =
        cleanOpening > 0
          ? [
              {
                t: now,
                kind: 'check',
                delta: cleanOpening,
                bookQty: cleanOpening,
                physicalQty: cleanOpening,
                by: actorName,
                note: 'Opening stock',
              },
            ]
          : [];
      const docData: ContainerStock = {
        id: targetId,
        name: cleanName,
        category,
        stock: cleanOpening,
        receivedTotal: cleanOpening,
        dispatchedTotal: 0,
        wastageTotal: 0,
        ...(cleanAlert !== undefined ? { lowAlert: cleanAlert } : {}),
        ...(cleanOpening > 0 ? { lastCheckAt: now, lastCheckBy: actorName } : {}),
        logs,
        active: true,
        createdBy: actorUid,
      };
      await setDoc(
        doc(db, 'containerStock', targetId),
        stripUndefined({
          ...docData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      showToast(`${cleanName} added to stock`, 'success');
      return docData;
    },
    [actorName, actorUid, can, containerStocks, showToast]
  );

  const reconcileContainerStock = useCallback(
    async ({
      containerId,
      physicalQty: rawPhysicalQty,
      note = '',
      orderItemId,
    }: {
      containerId: string;
      physicalQty: number;
      note?: string;
      orderItemId?: string;
    }) => {
      if (
        !can('material') &&
        !can('production') &&
        !can('order') &&
        !can('design') &&
        !can('admin')
      ) {
        throw new Error('You do not have permission to update container stock.');
      }
      const physicalQty = Math.min(100_000_000, Math.max(0, Math.round(Number(rawPhysicalQty) || 0)));
      const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
      const draft = await loadOrInitContainerDraft(containerId, cntDrafts);
      if (!draft) throw new Error('Container item not found.');

      const bookQty = draft.data.stock;
      const isFirstCheck = !draft.data.lastCheckAt && bookQty === 0;
      const diff = physicalQty - bookQty;
      const wastage = isFirstCheck ? 0 : diff < 0 ? Math.abs(diff) : 0;
      const excess = isFirstCheck ? 0 : diff > 0 ? diff : 0;
      const now = Date.now();
      const cleanNote = note.trim();

      draft.data.stock = physicalQty;
      draft.data.lastCheckAt = now;
      draft.data.lastCheckBy = actorName;
      if (isFirstCheck) {
        draft.data.receivedTotal += physicalQty;
      } else if (wastage > 0) {
        draft.data.wastageTotal += wastage;
      } else if (excess > 0) {
        draft.data.receivedTotal += excess;
      }

      const logKind: ContainerStockLog['kind'] = isFirstCheck ? 'opening' : 'check';
      draft.data.logs.push({
        t: now,
        kind: logKind,
        delta: diff,
        bookQty,
        physicalQty,
        wastage: wastage > 0 ? wastage : undefined,
        excess: excess > 0 ? excess : undefined,
        by: actorName,
        note: cleanNote || (isFirstCheck ? 'Opening physical count' : wastage > 0 ? 'Short on physical check' : excess > 0 ? 'Extra found on check' : 'Physical count matched'),
        orderItemId,
      });

      const batch = writeBatch(db);
      writeContainerDraftsToBatch(batch, cntDrafts);
      await batch.commit();
      showToast(
        wastage > 0
          ? `${draft.data.name}: updated to ${physicalQty.toLocaleString()} (${wastage.toLocaleString()} wastage)`
          : `${draft.data.name}: stock updated to ${physicalQty.toLocaleString()} pcs`,
        'success'
      );
      return { bookQty, physicalQty, wastage, excess };
    },
    [actorName, can, loadOrInitContainerDraft, showToast, writeContainerDraftsToBatch]
  );

  const addContainerStockReceipt = useCallback(
    async ({ containerId, qty: rawQty, note = '' }: { containerId: string; qty: number; note?: string }) => {
      if (!can('material') && !can('production') && !can('order') && !can('admin')) {
        throw new Error('You do not have permission to add container stock.');
      }
      const qty = Math.min(100_000_000, Math.round(Number(rawQty) || 0));
      if (!(qty > 0)) throw new Error('Enter a valid quantity to add.');
      const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
      const draft = await loadOrInitContainerDraft(containerId, cntDrafts);
      if (!draft) throw new Error('Container item not found.');

      draft.data.stock += qty;
      draft.data.receivedTotal += qty;
      draft.data.logs.push({
        t: Date.now(),
        kind: 'receipt',
        delta: qty,
        bookQty: draft.data.stock,
        by: actorName,
        note: note.trim() || 'Manual stock added',
      });

      const batch = writeBatch(db);
      writeContainerDraftsToBatch(batch, cntDrafts);
      await batch.commit();
      showToast(`+${qty.toLocaleString()} ${draft.data.name} added`, 'success');
    },
    [actorName, can, loadOrInitContainerDraft, showToast, writeContainerDraftsToBatch]
  );

  const deleteContainerStock = useCallback(
    async (containerId: string) => {
      if (!can('admin')) throw new Error('Only Admin can delete container items.');
      const item = containerStocks.find((c) => c.id === containerId);
      if (!item) return;
      try {
        await deleteDoc(doc(db, 'containerStock', containerId));
        showToast(`"${item.name}" deleted from container stock`, 'info');
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, `containerStock/${containerId}`);
      }
    },
    [can, containerStocks, reportFirestoreError, showToast]
  );

  const linkProductContainer = useCallback(
    async (productName: string, category: ContainerCategory, containerId: string) => {
      if (!can('masters') && !can('order') && !can('design') && !can('admin')) {
        return;
      }
      const prod = products.find(
        (p) => p.name.trim().toLowerCase() === productName.trim().toLowerCase()
      );
      if (!prod) return;
      const field = getProductContainerField(category);
      const cleanCid = containerId.trim().slice(0, 128);
      if (cleanCid === (prod[field] || '')) return;
      try {
        await updateDoc(doc(db, 'products', prod.id), {
          [field]: cleanCid ? cleanCid : deleteField(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `products/${prod.id}`);
      }
    },
    [can, products, reportFirestoreError]
  );

  const saveDesignDelayReason = useCallback(
    async (itemId: string, reason: string) => {
      if (!can('design')) throw new Error('You do not have permission for design actions.');
      const o = orders.find((x) => x.id === itemId);
      if (!o) return;
      const trimmed = reason.trim().slice(0, 300);
      if (!trimmed) throw new Error('Write the delay reason first.');
      const late = getDesignDelayDays(o);
      const tl = [
        ...o.tl,
        {
          t: Date.now(),
          act: 'Design delay reason',
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: `Design ${late} day${late > 1 ? 's' : ''} late because ${trimmed}`,
        },
      ].slice(-80);

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          delayWhy: trimmed,
          dDelay: late,
          delayLogged: true,
          tl,
          updatedAt: serverTimestamp(),
        });
        showToast('Delay reason logged', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, reportFirestoreError, showToast]
  );

  const replaceDesignPhoto = useCallback(
    async (itemId: string, photo: string) => {
      if (!can('design') && !can('order') && !can('material') && !can('production')) {
        throw new Error('You do not have permission to upload design artwork photos.');
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o) throw new Error('Order item not found.');
      if (o.cancel) throw new Error('Cancelled items cannot be updated.');
      if (!photo || photo.length > 250_000) {
        throw new Error('Image is too large to save. Please select a smaller photo.');
      }
      const existingMedia =
        mediaCache[itemId] || (await fetchOrderMedia(itemId).catch(() => null));
      const batch = writeBatch(db);
      const tl = [
        ...o.tl,
        {
          t: Date.now(),
          act: o.hasPhoto ? 'Final design artwork updated' : 'Final design artwork added',
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[o.stage],
          note: '',
        },
      ].slice(-80);

      batch.update(doc(db, 'orderItems', itemId), {
        hasPhoto: true,
        tl,
        updatedAt: serverTimestamp(),
      });
      const pmId = getProductMediaId(o.product);
      const existingPm =
        mediaCacheRef.current[pmId] || (await fetchOrderMedia(pmId).catch(() => null));
      const mediaDoc: OrderMedia = {
        itemId,
        refPhoto: existingMedia?.refPhoto || '',
        designPhoto: photo,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      };
      const pmDoc: OrderMedia = {
        itemId: pmId,
        refPhoto: existingPm?.refPhoto || '',
        designPhoto: photo,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'orderMedia', itemId), mediaDoc);
      batch.set(doc(db, 'orderMedia', pmId), pmDoc);

      try {
        await batch.commit();
        cacheOrderMedia(itemId, mediaDoc);
        cacheOrderMedia(pmId, pmDoc);
        showToast(o.hasPhoto ? 'Final design artwork updated' : 'Final design artwork photo added', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `orderMedia/${itemId}`);
      }
    },
    [actorName, actorUid, cacheOrderMedia, can, fetchOrderMedia, mediaCache, orders, reportFirestoreError, showToast]
  );

  const updateOrderDetails = useCallback(
    async (
      itemId: string,
      updates: {
        party?: string;
        brand?: string;
        companyType?: CompanyType;
        rep?: boolean;
        product: string;
        sec: string;
        qty: number;
        batchQty?: number | null;
        finalQty?: number | null;
        mrp: number;
        rate: number;
        pack: string;
        d: string;
        transportName?: string;
        lrNo?: string;
        invoiceNo?: string;
        dispatchNote?: string;
        syncMaterialQty?: boolean;
      },
      reason: string,
      applyDateToAllOrderItems: boolean,
      applyPartyToAllOrderItems = false
    ) => {
      if (!can('order') && !can('admin')) {
        throw new Error('You do not have permission to modify orders.');
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o) throw new Error('Order item not found.');
      if (o.cancel) throw new Error('Cancelled orders cannot be modified. Reopen the order first.');
      if (o.stage >= 6 && !can('admin')) {
        throw new Error('Only Admin can modify dispatched orders.');
      }

      const cleanParty = (updates.party !== undefined ? updates.party : o.party).trim().slice(0, 150);
      if (!cleanParty) throw new Error('Party / customer name is required.');
      const cleanBrand = (updates.brand !== undefined ? updates.brand : o.brand || '').trim().slice(0, 100);
      const cleanCompanyType: CompanyType | undefined =
        updates.companyType === 'own' || updates.companyType === 'third_party'
          ? updates.companyType
          : o.companyType;
      const cleanRep: boolean = updates.rep !== undefined ? Boolean(updates.rep) : Boolean(o.rep);

      const cleanProduct = updates.product.trim().slice(0, 150);
      if (!cleanProduct) throw new Error('Product name is required.');
      const cleanSec = updates.sec.trim().slice(0, 80) || o.sec;
      const cleanQty = Math.round(Number(updates.qty));
      if (!Number.isFinite(cleanQty) || cleanQty <= 0 || cleanQty > 100_000_000) {
        throw new Error('Enter a valid quantity greater than 0.');
      }

      let nextBatchQty: number | undefined = o.batchQty;
      let batchChanged = false;
      let deleteBatch = false;
      if (updates.batchQty !== undefined) {
        if (updates.batchQty === null || updates.batchQty === 0) {
          if (o.batchQty !== undefined) {
            nextBatchQty = undefined;
            batchChanged = true;
            deleteBatch = true;
          }
        } else {
          const bq = Math.round(Number(updates.batchQty));
          if (!Number.isFinite(bq) || bq <= 0 || bq > 100_000_000) {
            throw new Error('Enter a valid batch quantity greater than 0.');
          }
          if (bq !== (o.batchQty || 0)) {
            nextBatchQty = bq;
            batchChanged = true;
          }
        }
      }

      let nextFinalQty: number | undefined = o.finalQty;
      let finalChanged = false;
      let deleteFinal = false;
      if (updates.finalQty !== undefined && o.stage >= 5 && can('admin')) {
        if (updates.finalQty === null || updates.finalQty === 0) {
          if (o.finalQty !== undefined) {
            nextFinalQty = undefined;
            finalChanged = true;
            deleteFinal = true;
          }
        } else {
          const fq = Math.round(Number(updates.finalQty));
          if (!Number.isFinite(fq) || fq <= 0 || fq > 100_000_000) {
            throw new Error('Enter a valid final quantity greater than 0.');
          }
          if (fq !== (o.finalQty || 0)) {
            nextFinalQty = fq;
            finalChanged = true;
          }
        }
      }

      const cleanMrp = Math.max(0, Number(updates.mrp) || 0);
      const cleanRate = Math.max(0, Number(updates.rate) || 0);
      const cleanPack = updates.pack.trim().slice(0, 120);
      const cleanDate = updates.d.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
        throw new Error('Select a valid dispatch date.');
      }

      const cleanTransport =
        updates.transportName !== undefined
          ? updates.transportName.trim().slice(0, 120)
          : o.transportName || '';
      const cleanLr =
        updates.lrNo !== undefined ? updates.lrNo.trim().slice(0, 80) : o.lrNo || '';
      const cleanInvoice =
        updates.invoiceNo !== undefined
          ? updates.invoiceNo.trim().slice(0, 80)
          : o.invoiceNo || '';
      const cleanDispatchNote =
        updates.dispatchNote !== undefined
          ? updates.dispatchNote.trim().slice(0, 300)
          : o.dispatchNote || '';

      const changes: string[] = [];
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };

      if (o.party !== cleanParty) {
        changes.push(`Party: ${o.party} -> ${cleanParty}`);
        payload.party = cleanParty;
      }
      if ((o.brand || '') !== cleanBrand) {
        changes.push(`Brand: ${o.brand || '-'} -> ${cleanBrand || '-'}`);
        payload.brand = cleanBrand;
      }
      if (cleanCompanyType && o.companyType !== cleanCompanyType) {
        changes.push(
          `Company: ${o.companyType === 'own' ? 'Own Company' : 'Third Party'} -> ${cleanCompanyType === 'own' ? 'Own Company' : 'Third Party'}`
        );
        payload.companyType = cleanCompanyType;
      }
      if (Boolean(o.rep) !== cleanRep) {
        changes.push(`Type: ${o.rep ? 'Repeat' : 'New'} -> ${cleanRep ? 'Repeat' : 'New'}`);
        payload.rep = cleanRep;
      }
      if (o.product !== cleanProduct) {
        changes.push(`Product: ${o.product} -> ${cleanProduct}`);
        payload.product = cleanProduct;
      }
      if (o.sec !== cleanSec) {
        changes.push(`Section: ${o.sec} -> ${cleanSec}`);
        payload.sec = cleanSec;
      }
      const qtyChanged = o.qty !== cleanQty;
      if (qtyChanged) {
        changes.push(`Qty: ${o.qty.toLocaleString()} -> ${cleanQty.toLocaleString()}`);
        payload.qty = cleanQty;
      }

      // If batchQty matches the new cleanQty, clear it so it doesn't stay as a redundant override
      if (nextBatchQty !== undefined && nextBatchQty === cleanQty) {
        if (o.batchQty !== undefined) {
          deleteBatch = true;
          batchChanged = true;
        }
        nextBatchQty = undefined;
      }

      if (batchChanged) {
        if (deleteBatch) {
          changes.push(`Batch Qty cleared (was ${o.batchQty?.toLocaleString()})`);
          payload.batchQty = deleteField();
        } else if (nextBatchQty !== undefined) {
          changes.push(`Batch Qty: ${(o.batchQty || o.qty).toLocaleString()} -> ${nextBatchQty.toLocaleString()}`);
          payload.batchQty = nextBatchQty;
        }
      }
      if (finalChanged) {
        if (deleteFinal) {
          changes.push(`Final Qty cleared (was ${o.finalQty?.toLocaleString()})`);
          payload.finalQty = deleteField();
        } else if (nextFinalQty !== undefined) {
          changes.push(`Final Qty: ${(o.finalQty || 0).toLocaleString()} -> ${nextFinalQty.toLocaleString()}`);
          payload.finalQty = nextFinalQty;
        }
      }
      if ((qtyChanged || batchChanged || finalChanged) && o.stage >= 5) {
        const effBatch = nextBatchQty || cleanQty;
        if (nextFinalQty && nextFinalQty > 0) {
          const nextWastage = Math.max(0, effBatch - nextFinalQty);
          if (nextWastage > 0) {
            payload.prodWastage = nextWastage;
          } else if (o.prodWastage !== undefined) {
            payload.prodWastage = deleteField();
          }
        } else if (deleteFinal) {
          payload.prodWastage = deleteField();
        }
      }

      // Sync packing material requirements & eligible unreceived PO / own-inventory entries with new qty
      const shouldSyncMaterialQty = updates.syncMaterialQty !== false;
      let nextStage = o.stage;
      let nextMat: Partial<Record<MaterialKey, MaterialOrder[]>> | undefined = o.mat;
      let nextFlags: { l?: boolean; o?: boolean; i?: boolean; s?: boolean; t?: boolean; b?: boolean; c?: boolean; j?: boolean } = {};
      const hasStaleMatReq = Boolean(
        o.mat &&
          Object.values(o.mat).some((list) =>
            (list || []).some((m) => {
              if ((m.req || 0) !== cleanQty) return true;
              if (m.pendingOrder && typeof m.rackQty === 'number') {
                const expShort = Math.max(0, cleanQty - m.rackQty);
                const expVendor =
                  expShort === 0
                    ? 'Rack ready — confirm use'
                    : `Order ${expShort.toLocaleString()} pcs`;
                if (m.vendor !== expVendor) return true;
              }
              return false;
            })
          )
      );
      if ((qtyChanged || hasStaleMatReq) && o.mat && Object.keys(o.mat).length > 0) {
        const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
        let matMutated = false;
        const matSyncNotes: string[] = [];
        const qtyDelta = cleanQty - o.qty;

        for (const k of Object.keys(matCopy) as MaterialKey[]) {
          const list = matCopy[k] || [];
          const matLabel = getMaterialDisplayName(o, k);
          for (const m of list) {
            const oldReq = m.req || 0;
            if (oldReq !== cleanQty) {
              m.req = cleanQty;
              matMutated = true;
            }
            if (m.pendingOrder) {
              if (typeof m.rackQty === 'number') {
                const shortfall = Math.max(0, cleanQty - m.rackQty);
                const nextVendorLabel =
                  shortfall === 0
                    ? 'Rack ready — confirm use'
                    : `Order ${shortfall.toLocaleString()} pcs`;
                if (m.vendor !== nextVendorLabel) {
                  m.vendor = nextVendorLabel;
                  matMutated = true;
                }
              }
              if (oldReq !== cleanQty) {
                matSyncNotes.push(`${matLabel} req: ${oldReq.toLocaleString()} -> ${cleanQty.toLocaleString()}`);
              }
            } else if (m.inv) {
              if (shouldSyncMaterialQty && (m.qty || 0) !== cleanQty) {
                const oldInvQty = m.qty || 0;
                m.qty = cleanQty;
                matMutated = true;
                matSyncNotes.push(`${matLabel} inv: ${oldInvQty.toLocaleString()} -> ${cleanQty.toLocaleString()}`);
              }
            } else if (
              shouldSyncMaterialQty &&
              list.length === 1 &&
              !m.locked &&
              !m.closed &&
              (m.rc || []).length === 0
            ) {
              const oldPoQty = m.qty || 0;
              let nextPoQty = oldPoQty;
              if (typeof m.rackQty === 'number' && m.rackQty > 0) {
                if (cleanQty > m.rackQty) {
                  nextPoQty = cleanQty - m.rackQty;
                }
              } else {
                const effectiveDelta = qtyChanged
                  ? qtyDelta
                  : oldReq > 0
                    ? cleanQty - oldReq
                    : 0;
                nextPoQty = Math.max(1, oldPoQty + effectiveDelta);
              }
              if (nextPoQty !== oldPoQty) {
                m.qty = nextPoQty;
                matMutated = true;
                matSyncNotes.push(`${matLabel} PO: ${oldPoQty.toLocaleString()} -> ${nextPoQty.toLocaleString()}`);
              }
            }
          }
        }

        if (matMutated) {
          nextMat = matCopy;
          payload.mat = matCopy;
          const isReadyKey = (k: MaterialKey) =>
            !matCopy[k] || (matCopy[k] || []).every((m) => getMaterialPendingQty(m) === 0);
          nextFlags = {
            l: isReadyKey('l'),
            o: isReadyKey('o'),
            i: isReadyKey('i'),
            s: isReadyKey('s'),
            t: isReadyKey('t'),
            b: isReadyKey('b'),
            c: isReadyKey('c'),
            j: isReadyKey('j'),
          };
          Object.assign(payload, nextFlags);

          const matKeys = Object.keys(matCopy) as MaterialKey[];
          const allCompleteNow =
            matKeys.length > 0 &&
            matKeys.every((k) => {
              const l = matCopy[k] || [];
              return l.length > 0 && l.every((m) => getMaterialPendingQty(m) === 0);
            });
          const hasAnyPendingOrder = matKeys.some((k) =>
            (matCopy[k] || []).some((m) => Boolean(m.pendingOrder))
          );

          if (o.stage === 3 && !allCompleteNow) {
            nextStage = 2;
            payload.stage = 2;
            matSyncNotes.push('Moved back to Awaiting Materials (short for new qty)');
          } else if (o.stage === 2 && allCompleteNow && !hasAnyPendingOrder) {
            nextStage = 3;
            payload.stage = 3;
            matSyncNotes.push('Moved to Ready for Production (materials cover new qty)');
          }

          if (matSyncNotes.length > 0) {
            changes.push(matSyncNotes.join(' · '));
          }
        }
      }
      if ((o.mrp || 0) !== cleanMrp) {
        changes.push('MRP updated');
        payload.mrp = cleanMrp;
      }
      if ((o.rate || 0) !== cleanRate) {
        changes.push('Rate updated');
        payload.rate = cleanRate;
      }
      if ((o.pack || '') !== cleanPack) {
        changes.push(`Packing: ${o.pack || '-'} -> ${cleanPack || '-'}`);
        payload.pack = cleanPack;
      }
      if (o.d !== cleanDate) {
        changes.push(`Dispatch: ${formatShortDate(o.d)} -> ${formatShortDate(cleanDate)}`);
        payload.d = cleanDate;
      }
      if (o.stage >= 5) {
        if (updates.transportName !== undefined && (o.transportName || '') !== cleanTransport) {
          changes.push(`Transport: ${o.transportName || '-'} -> ${cleanTransport || '-'}`);
          payload.transportName = cleanTransport;
        }
        if (updates.lrNo !== undefined && (o.lrNo || '') !== cleanLr) {
          changes.push(`LR/Bilti: ${o.lrNo || '-'} -> ${cleanLr || '-'}`);
          payload.lrNo = cleanLr;
        }
        if (updates.invoiceNo !== undefined && (o.invoiceNo || '') !== cleanInvoice) {
          changes.push(`Invoice: ${o.invoiceNo || '-'} -> ${cleanInvoice || '-'}`);
          payload.invoiceNo = cleanInvoice;
        }
        if (updates.dispatchNote !== undefined && (o.dispatchNote || '') !== cleanDispatchNote) {
          changes.push('Dispatch note updated');
          payload.dispatchNote = cleanDispatchNote;
        }
      }

      const siblingDateTargets = applyDateToAllOrderItems
        ? orders.filter((x) => x.ord === o.ord && x.id !== o.id && isActiveItem(x) && x.d !== cleanDate)
        : [];
      const siblingPartyTargets = applyPartyToAllOrderItems
        ? orders.filter((x) => x.ord === o.ord && x.id !== o.id && isActiveItem(x) && (x.party !== cleanParty || (cleanCompanyType && x.companyType !== cleanCompanyType)))
        : [];

      if (!changes.length && !siblingDateTargets.length && !siblingPartyTargets.length) {
        showToast('No changes to save.', 'info');
        return;
      }

      const batch = writeBatch(db);
      const now = Date.now();
      let latestTl = o.tl;

      if (changes.length > 0) {
        latestTl = [
          ...o.tl,
          {
            t: now,
            act: 'Order modified',
            by: actorName,
            from: STAGES[o.stage],
            to: STAGES[nextStage],
            note: `${changes.join(' · ')}${reason.trim() ? ` · Reason: ${reason.trim()}` : ''}`,
          },
        ].slice(-80);
        payload.tl = latestTl;
        batch.update(doc(db, 'orderItems', itemId), payload);

        // Adjust packingStock & containerStock if a Dispatched (stage 6) order's effective batch/order qty changed
        const oldDispatchedQty = o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty;
        const newDispatchedQty = nextBatchQty && nextBatchQty > 0 ? nextBatchQty : cleanQty;
        const stockDelta = o.stage === 6 ? newDispatchedQty - oldDispatchedQty : 0;
        if (stockDelta !== 0) {
          const usesLabel = Boolean(nextMat?.l?.length || nextFlags.l || o.l);
          const usesOuter = Boolean(nextMat?.o?.length || nextFlags.o || o.o);
          const containerCats: ContainerCategory[] = ['b', 'c', 't', 'j'];
          const usedContainers = containerCats
            .filter((cat) => Boolean(o.mat?.[cat]?.length || o[cat]))
            .map((cat) => ({ cat, id: resolveOrderContainerId(o, cat) }))
            .filter((x) => Boolean(x.id));
          const adjNote = `Qty modified on dispatched ${o.ord} (${oldDispatchedQty.toLocaleString()} → ${newDispatchedQty.toLocaleString()})`;

          if (usesLabel || usesOuter) {
            const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
            const draft = await loadOrInitStockDraft(cleanProduct, stockDrafts);
            if (usesLabel) {
              const prev = draft.data.labelStock;
              const next = Math.max(0, prev - stockDelta);
              draft.data.labelStock = next;
              draft.data.labelDispatchedTotal = Math.max(0, draft.data.labelDispatchedTotal + stockDelta);
              draft.data.logs.push({
                t: now,
                type: 'l',
                kind: stockDelta > 0 ? 'dispatch' : 'revert',
                delta: -stockDelta,
                bookQty: next,
                by: actorName,
                note: adjNote,
                orderItemId: o.id,
              });
            }
            if (usesOuter) {
              const prev = draft.data.outerStock;
              const next = Math.max(0, prev - stockDelta);
              draft.data.outerStock = next;
              draft.data.outerDispatchedTotal = Math.max(0, draft.data.outerDispatchedTotal + stockDelta);
              draft.data.logs.push({
                t: now + 1,
                type: 'o',
                kind: stockDelta > 0 ? 'dispatch' : 'revert',
                delta: -stockDelta,
                bookQty: next,
                by: actorName,
                note: adjNote,
                orderItemId: o.id,
              });
            }
            writeStockDraftsToBatch(batch, stockDrafts);
          }

          if (usedContainers.length > 0) {
            const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
            for (let i = 0; i < usedContainers.length; i++) {
              const draft = await loadOrInitContainerDraft(usedContainers[i].id, cntDrafts);
              if (!draft) continue;
              const prev = draft.data.stock;
              const next = Math.max(0, prev - stockDelta);
              draft.data.stock = next;
              draft.data.dispatchedTotal = Math.max(0, draft.data.dispatchedTotal + stockDelta);
              draft.data.logs.push({
                t: now + 2 + i,
                kind: stockDelta > 0 ? 'dispatch' : 'revert',
                delta: -stockDelta,
                bookQty: next,
                by: actorName,
                note: `${cleanProduct} · ${adjNote}`,
                orderItemId: o.id,
              });
            }
            writeContainerDraftsToBatch(batch, cntDrafts);
          }
        }

        // Keep existing public tracking snapshot synced automatically (strictly client-safe)
        if (o.trackingId && /^[a-zA-Z0-9_-]{8,64}$/.test(o.trackingId)) {
          const updatedLive: OrderItem = {
            ...o,
            party: cleanParty,
            brand: cleanBrand || undefined,
            companyType: cleanCompanyType,
            rep: cleanRep,
            product: cleanProduct,
            sec: cleanSec,
            qty: cleanQty,
            batchQty: nextBatchQty,
            finalQty: nextFinalQty,
            stage: nextStage,
            mat: nextMat,
            ...(nextFlags.l !== undefined ? { l: nextFlags.l } : {}),
            ...(nextFlags.o !== undefined ? { o: nextFlags.o } : {}),
            ...(nextFlags.s !== undefined ? { s: nextFlags.s } : {}),
            ...(nextFlags.t !== undefined ? { t: nextFlags.t } : {}),
            ...(nextFlags.b !== undefined ? { b: nextFlags.b } : {}),
            ...(nextFlags.c !== undefined ? { c: nextFlags.c } : {}),
            ...(nextFlags.j !== undefined ? { j: nextFlags.j } : {}),
            pack: cleanPack,
            d: cleanDate,
            transportName: o.stage >= 5 ? cleanTransport || undefined : o.transportName,
            lrNo: o.stage >= 5 ? cleanLr || undefined : o.lrNo,
            invoiceNo: o.stage >= 5 ? cleanInvoice || undefined : o.invoiceNo,
            dispatchNote: o.stage >= 5 ? cleanDispatchNote || undefined : o.dispatchNote,
            tl: latestTl,
          };
          const matInfo = getClientSafeMaterialBreakdown(updatedLive);
          const steps = getOrderTrackingSteps(updatedLive).map((s) =>
            stripUndefined({
              label: s.label.slice(0, 80),
              state: s.state,
              date: s.date ? s.date.slice(0, 40) : undefined,
              detail: s.detail ? s.detail.slice(0, 180) : undefined,
            })
          );
          const latestEv = latestTl[latestTl.length - 1];
          const pubPayload: Record<string, unknown> = stripUndefined({
            trackingId: o.trackingId,
            itemId: updatedLive.id,
            ord: updatedLive.ord.slice(0, 64),
            party: updatedLive.party.slice(0, 150),
            product: updatedLive.product.slice(0, 150),
            pack: updatedLive.pack ? updatedLive.pack.slice(0, 120) : undefined,
            brand: updatedLive.brand ? updatedLive.brand.slice(0, 100) : undefined,
            qty: updatedLive.qty,
            finalQty:
              updatedLive.stage >= 5 && updatedLive.finalQty && updatedLive.finalQty > 0
                ? updatedLive.finalQty
                : undefined,
            d: updatedLive.d,
            stage: updatedLive.stage,
            cancel: Boolean(updatedLive.cancel),
            rep: updatedLive.rep ? true : undefined,
            delayWhy: updatedLive.delayWhy ? updatedLive.delayWhy.slice(0, 300) : undefined,
            transportName: updatedLive.transportName ? updatedLive.transportName.slice(0, 120) : undefined,
            lrNo: updatedLive.lrNo ? updatedLive.lrNo.slice(0, 80) : undefined,
            invoiceNo: updatedLive.invoiceNo ? updatedLive.invoiceNo.slice(0, 80) : undefined,
            dispatchNote: updatedLive.dispatchNote ? updatedLive.dispatchNote.slice(0, 300) : undefined,
            matSummary: matInfo.summary.slice(0, 200),
            matReadyCount: matInfo.ready,
            matTotalCount: matInfo.total,
            steps,
            latestUpdateText: latestEv
              ? `${latestEv.act || latestEv.to}${latestEv.note ? ` — ${latestEv.note}` : ''}`.slice(0, 400)
              : undefined,
            latestUpdateAt: latestEv?.t || undefined,
            updatedBy: actorUid,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'publicTracking', o.trackingId), pubPayload);
        }
      }

      const siblingUpdates = new Map<string, { sib: OrderItem; patch: Record<string, unknown>; notes: string[] }>();
      for (const sib of siblingDateTargets) {
        siblingUpdates.set(sib.id, {
          sib,
          patch: { d: cleanDate },
          notes: [`Dispatch: ${formatShortDate(sib.d)} -> ${formatShortDate(cleanDate)} (whole order)`],
        });
      }
      for (const sib of siblingPartyTargets) {
        const existingEntry = siblingUpdates.get(sib.id) || { sib, patch: {}, notes: [] };
        if (sib.party !== cleanParty) {
          existingEntry.patch.party = cleanParty;
          existingEntry.notes.push(`Party: ${sib.party} -> ${cleanParty} (whole order)`);
        }
        if (cleanCompanyType && sib.companyType !== cleanCompanyType) {
          existingEntry.patch.companyType = cleanCompanyType;
        }
        siblingUpdates.set(sib.id, existingEntry);
      }
      for (const entry of siblingUpdates.values()) {
        const sibTl = [
          ...entry.sib.tl,
          {
            t: now,
            act: 'Order modified',
            by: actorName,
            from: STAGES[entry.sib.stage],
            to: STAGES[entry.sib.stage],
            note: `${entry.notes.join(' · ')}${reason.trim() ? ` · Reason: ${reason.trim()}` : ''}`,
          },
        ].slice(-80);
        batch.update(doc(db, 'orderItems', entry.sib.id), {
          ...entry.patch,
          tl: sibTl,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        showToast('Order modified successfully', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `orderItems/${itemId}`);
      }
    },
    [
      actorName,
      actorUid,
      can,
      loadOrInitContainerDraft,
      loadOrInitStockDraft,
      orders,
      reportFirestoreError,
      resolveOrderContainerId,
      showToast,
      writeContainerDraftsToBatch,
      writeStockDraftsToBatch,
    ]
  );

  const moveStageBack = useCallback(
    async (itemId: string, targetStage: number, reason: string) => {
      if (!can('admin') && !can('design') && !can('production')) {
        throw new Error('You do not have permission to move stages backward.');
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o || targetStage >= o.stage || targetStage < 0) {
        throw new Error('Choose an earlier stage.');
      }
      if (!reason.trim()) throw new Error('Reason is required when moving backward.');
      const hasAnyReceipts =
        o.mat &&
        (Object.keys(o.mat) as MaterialKey[]).some((k) =>
          (o.mat?.[k] || []).some((m) => !m.inv && m.rc.length > 0)
        );
      if (targetStage < 2 && hasAnyReceipts) {
        throw new Error('Material receipts already exist; cannot revert before Awaiting Materials.');
      }

      const tl = [
        ...o.tl,
        {
          t: Date.now(),
          act: `Moved back to ${STAGES[targetStage]}`,
          by: actorName,
          from: STAGES[o.stage],
          to: STAGES[targetStage],
          note: `Reason: ${reason.trim()}`,
        },
      ].slice(-80);

      const updatePayload: Record<string, unknown> = {
        stage: targetStage,
        tl,
        updatedAt: serverTimestamp(),
      };
      if (o.stage >= 5 && targetStage < 5) {
        updatePayload.finalQty = deleteField();
        updatePayload.prodWastage = deleteField();
      }
      if (targetStage < 2) {
        updatePayload.l = false;
        updatePayload.o = false;
        updatePayload.s = false;
        updatePayload.t = false;
        updatePayload.b = false;
        updatePayload.c = false;
        updatePayload.j = false;
      }

      const revertingFromDispatched = o.stage === 6 && targetStage < 6;
      const usesLabel = Boolean(o.mat?.l?.length || o.l);
      const usesOuter = Boolean(o.mat?.o?.length || o.o);
      const containerCats: ContainerCategory[] = ['b', 'c', 't', 'j'];
      const usedContainers: { cat: ContainerCategory; id: string }[] = revertingFromDispatched
        ? containerCats
            .filter((cat) => Boolean(o.mat?.[cat]?.length || o[cat]))
            .map((cat) => ({ cat, id: resolveOrderContainerId(o, cat) }))
            .filter((x) => Boolean(x.id))
        : [];
      const dispatchedQty = o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty;

      try {
        if (revertingFromDispatched && (usesLabel || usesOuter || usedContainers.length > 0)) {
          const batch = writeBatch(db);
          batch.update(doc(db, 'orderItems', itemId), updatePayload);
          const nowTs = Date.now();
          const revNote = `Reverted dispatch ${o.ord} (${reason.trim()})`;
          if (usesLabel || usesOuter) {
            const stockDrafts = new Map<string, { exists: boolean; data: PackingStock }>();
            const draft = await loadOrInitStockDraft(o.product, stockDrafts);
            if (usesLabel) {
              draft.data.labelStock += dispatchedQty;
              draft.data.labelDispatchedTotal = Math.max(0, draft.data.labelDispatchedTotal - dispatchedQty);
              draft.data.logs.push({
                t: nowTs,
                type: 'l',
                kind: 'revert',
                delta: dispatchedQty,
                bookQty: draft.data.labelStock,
                by: actorName,
                note: revNote,
                orderItemId: o.id,
              });
            }
            if (usesOuter) {
              draft.data.outerStock += dispatchedQty;
              draft.data.outerDispatchedTotal = Math.max(0, draft.data.outerDispatchedTotal - dispatchedQty);
              draft.data.logs.push({
                t: nowTs + 1,
                type: 'o',
                kind: 'revert',
                delta: dispatchedQty,
                bookQty: draft.data.outerStock,
                by: actorName,
                note: revNote,
                orderItemId: o.id,
              });
            }
            writeStockDraftsToBatch(batch, stockDrafts);
          }
          if (usedContainers.length > 0) {
            const cntDrafts = new Map<string, { exists: boolean; data: ContainerStock }>();
            for (let i = 0; i < usedContainers.length; i++) {
              const draft = await loadOrInitContainerDraft(usedContainers[i].id, cntDrafts);
              if (!draft) continue;
              draft.data.stock += dispatchedQty;
              draft.data.dispatchedTotal = Math.max(0, draft.data.dispatchedTotal - dispatchedQty);
              draft.data.logs.push({
                t: nowTs + 2 + i,
                kind: 'revert',
                delta: dispatchedQty,
                bookQty: draft.data.stock,
                by: actorName,
                note: `${o.product} · ${revNote}`,
                orderItemId: o.id,
              });
            }
            writeContainerDraftsToBatch(batch, cntDrafts);
          }
          await batch.commit();
        } else {
          await updateDoc(doc(db, 'orderItems', itemId), updatePayload);
        }
        showToast(`Reverted to ${STAGES[targetStage]}`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [
      actorName,
      can,
      loadOrInitContainerDraft,
      loadOrInitStockDraft,
      orders,
      reportFirestoreError,
      resolveOrderContainerId,
      showToast,
      writeContainerDraftsToBatch,
      writeStockDraftsToBatch,
    ]
  );

  const setManualPriority = useCallback(
    async (itemId: string, pr: '' | 'Critical' | 'High' | 'Medium' | 'Low') => {
      if (!can('admin')) {
        showToast('Only Admin can override priority.', 'error');
        return;
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o) return;
      const oldPr = computePriority(o);
      const nextPr = computePriority({ ...o, pr });
      const tl = [
        ...o.tl,
        {
          t: Date.now(),
          act: 'Priority changed manually',
          by: actorName,
          from: oldPr,
          to: nextPr,
          note: pr ? `Manual override to ${pr}` : 'Reset to Auto',
        },
      ].slice(-80);

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          pr,
          tl,
          updatedAt: serverTimestamp(),
        });
        showToast(`Priority set to ${nextPr}`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, reportFirestoreError, showToast]
  );

  const cancelOrReopenOrder = useCallback(
    async (itemId: string, cancel: boolean, reason = '') => {
      if (!can('admin')) {
        showToast('Only Admin can cancel or reopen orders.', 'error');
        return;
      }
      if (cancel && !reason.trim()) {
        throw new Error('Please write the reason for cancelling.');
      }
      const o = orders.find((x) => x.id === itemId);
      if (!o) return;
      const tl = [
        ...o.tl,
        {
          t: Date.now(),
          act: cancel ? 'Order cancelled' : 'Order reopened',
          by: actorName,
          from: cancel ? STAGES[o.stage] : 'Cancelled',
          to: cancel ? 'Cancelled' : STAGES[o.stage],
          note: reason.trim(),
        },
      ].slice(-80);

      try {
        await updateDoc(doc(db, 'orderItems', itemId), {
          cancel,
          tl,
          updatedAt: serverTimestamp(),
        });
        showToast(cancel ? 'Order cancelled' : 'Order reopened', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `orderItems/${itemId}`);
      }
    },
    [actorName, can, orders, reportFirestoreError, showToast]
  );

  const saveMaster = useCallback(
    async (type: MasterType, payload: Record<string, unknown>, editId?: string | null) => {
      const allowed = type === 'party' ? can('party') || can('masters') : can('masters');
      if (!allowed) throw new Error('You do not have permission to edit Masters.');

      const maxNameLen = type === 'section' ? 80 : 150;
      const name = String(payload.name || '').trim().slice(0, maxNameLen);
      if (!name) throw new Error('Name is required.');

      const colName =
        type === 'party'
          ? 'parties'
          : type === 'product'
            ? 'products'
            : type === 'section'
              ? 'sections'
              : 'vendors';

      const list =
        type === 'party'
          ? parties
          : type === 'product'
            ? products
            : type === 'section'
              ? sections
              : vendors;

      const cleanMobileForDup = String(payload.mobile || '').trim().slice(0, 30);
      const dup = list.some(
        (x) =>
          x.id !== editId &&
          x.name.toLowerCase() === name.toLowerCase() &&
          (type !== 'party' || ((x as Party).mobile || '') === cleanMobileForDup)
      );
      if (dup) throw new Error(`This ${type} already exists.`);

      const clipStr = (val: unknown, max: number) =>
        val === undefined ? undefined : String(val).trim().slice(0, max);

      const cleanPayload: Record<string, unknown> = { name };
      if (type === 'party') {
        Object.assign(cleanPayload, {
          person: clipStr(payload.person, 100),
          mobile: clipStr(payload.mobile, 30),
          wa: clipStr(payload.wa, 30),
          addr: clipStr(payload.addr, 300),
          city: clipStr(payload.city, 100),
          state: clipStr(payload.state, 100),
          gst: clipStr(payload.gst, 30),
          email: clipStr(payload.email, 150),
          rem: clipStr(payload.rem, 300),
          companyType: payload.companyType === 'own' ? 'own' : 'third_party',
        });
      } else if (type === 'product') {
        const resolveCntId = (raw: unknown) => {
          const s = String(raw ?? '').trim().slice(0, 128);
          if (s) return s;
          return editId ? deleteField() : undefined;
        };
        Object.assign(cleanPayload, {
          brand: clipStr(payload.brand, 100),
          sec: (clipStr(payload.sec, 80) || activeSectionNames[0] || 'Syrup'),
          type: clipStr(payload.type, 80),
          pack: clipStr(payload.pack, 100),
          cont: clipStr(payload.cont, 100),
          lab: clipStr(payload.lab, 150),
          out: clipStr(payload.out, 150),
          pk: clipStr(payload.pk, 150),
          ...(payload.bottleId !== undefined ? { bottleId: resolveCntId(payload.bottleId) } : {}),
          ...(payload.capId !== undefined ? { capId: resolveCntId(payload.capId) } : {}),
          ...(payload.tubeId !== undefined ? { tubeId: resolveCntId(payload.tubeId) } : {}),
          ...(payload.jarId !== undefined ? { jarId: resolveCntId(payload.jarId) } : {}),
          mrp: Math.max(0, Number(payload.mrp) || 0),
          rate: Math.max(0, Number(payload.rate) || 0),
        });
      } else if (type === 'section') {
        Object.assign(cleanPayload, {
          code: (clipStr(payload.code, 16) || name.slice(0, 3).toUpperCase()).slice(0, 16),
          desc: clipStr(payload.desc, 200),
        });
      } else if (type === 'vendor') {
        const d = Number(payload.days);
        Object.assign(cleanPayload, {
          person: clipStr(payload.person, 100),
          mobile: clipStr(payload.mobile, 30),
          wa: clipStr(payload.wa, 30),
          addr: clipStr(payload.addr, 300),
          city: clipStr(payload.city, 100),
          mat: clipStr(payload.mat, 150),
          days: Math.min(365, Math.max(1, Number.isFinite(d) && d > 0 ? Math.round(d) : 15)),
          rem: clipStr(payload.rem, 300),
        });
      }

      if (editId) {
        try {
          await updateDoc(
            doc(db, colName, editId),
            stripUndefined({
              ...cleanPayload,
              updatedAt: serverTimestamp(),
            })
          );
          showToast('Saved changes', 'success');
        } catch (err) {
          reportFirestoreError(err, OperationType.UPDATE, `${colName}/${editId}`);
        }
      } else {
        const id = `${type.slice(0, 3)}_${Date.now()}`;
        try {
          await setDoc(
            doc(db, colName, id),
            stripUndefined({
              ...cleanPayload,
              id,
              active: true,
              createdBy: actorUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          showToast(`${name} added`, 'success');
        } catch (err) {
          reportFirestoreError(err, OperationType.CREATE, `${colName}/${id}`);
        }
      }
    },
    [activeSectionNames, actorUid, can, parties, products, reportFirestoreError, sections, showToast, vendors]
  );

  const toggleMasterActive = useCallback(
    async (type: MasterType, id: string) => {
      const allowed = type === 'party' ? can('party') || can('masters') : can('masters');
      if (!allowed) {
        showToast('You do not have permission to modify Masters.', 'error');
        return;
      }
      const colName =
        type === 'party'
          ? 'parties'
          : type === 'product'
            ? 'products'
            : type === 'section'
              ? 'sections'
              : 'vendors';
      const list =
        type === 'party'
          ? parties
          : type === 'product'
            ? products
            : type === 'section'
              ? sections
              : vendors;
      const target = list.find((x) => x.id === id);
      if (!target) return;

      try {
        await updateDoc(doc(db, colName, id), {
          active: !target.active,
          updatedAt: serverTimestamp(),
        });
        showToast(target.active ? `${target.name} deactivated` : `${target.name} activated`, 'info');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `${colName}/${id}`);
      }
    },
    [can, parties, products, reportFirestoreError, sections, showToast, vendors]
  );

  const inviteTeamMember = useCallback(
    async (email: string, name: string, role: string, perms: Permissions) => {
      if (!can('admin')) throw new Error('Only Admin can invite team members.');
      const cleanEmail = email.trim().toLowerCase().slice(0, 150);
      if (!/^[^/]+@[^/]+\.[^/]+$/.test(cleanEmail)) throw new Error('Enter a valid email address.');
      const cleanName = name.trim().slice(0, 100);
      if (!cleanName) throw new Error('Enter the team member name.');
      const cleanRole = role.trim().slice(0, 50) || 'Staff';

      const ref = doc(db, 'teamInvites', cleanEmail);
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            name: cleanName,
            role: cleanRole,
            perms,
            updatedAt: serverTimestamp(),
          });
        } else {
          const payload: TeamInvite = {
            email: cleanEmail,
            name: cleanName,
            role: cleanRole,
            perms,
            createdBy: actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(ref, payload);
        }
        showToast(`Invite saved for ${cleanEmail}`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `teamInvites/${cleanEmail}`);
      }
    },
    [actorUid, can, reportFirestoreError, showToast]
  );

  const createEmployeeMobileLogin = useCallback(
    async (input: {
      phone: string;
      name: string;
      password: string;
      role: string;
      perms: Permissions;
    }): Promise<{ phone: string }> => {
      if (!can('admin')) throw new Error('Only Admin can generate employee logins.');
      const { digits, staffEmail } = staffEmailFromMobile(input.phone);
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Enter the employee name.');
      if (input.password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }

      const duplicateUser = teamUsers.find(
        (u) => u.phone === digits || u.email.toLowerCase() === staffEmail
      );
      if (duplicateUser) {
        throw new Error(
          `Mobile ${digits} already belongs to ${duplicateUser.name}. Edit their Role or Activate them in the Team list below.`
        );
      }

      // Use an isolated secondary Firebase App so creating an employee login never signs out the Admin
      const helperAppName = `staff_provision_${Date.now()}`;
      const helperApp = initializeApp(firebaseConfig, helperAppName);
      const helperAuth = getAuth(helperApp);

      try {
        let newUid = '';
        try {
          const cred = await createUserWithEmailAndPassword(helperAuth, staffEmail, input.password);
          newUid = cred.user.uid;
        } catch (authErr: unknown) {
          const code = (authErr as { code?: string })?.code || '';
          const msg = authErr instanceof Error ? authErr.message : String(authErr);
          if (
            code === 'auth/email-already-in-use' ||
            msg.includes('email-already-in-use')
          ) {
            // Recover if Auth account was previously created with same password but /users doc was deleted
            try {
              const recovered = await signInWithEmailAndPassword(helperAuth, staffEmail, input.password);
              newUid = recovered.user.uid;
            } catch {
              throw new Error(
                `Mobile ${digits} already has a password account registered. Use "Pause / Re-Activate" in the Team list, or enter the original password to restore it.`
              );
            }
          } else {
            throw authErr;
          }
        }

        await signOut(helperAuth);

        const newProfile: UserProfile = {
          uid: newUid,
          email: staffEmail,
          phone: digits,
          name: cleanName.slice(0, 100),
          role: input.role,
          active: true,
          perms: input.perms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        await setDoc(doc(db, 'users', newUid), newProfile);
        showToast(`Login generated for ${cleanName} (${digits})`, 'success');
        return { phone: digits };
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : String(err);
        if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/admin-restricted-operation' ||
          msg.includes('operation-not-allowed') ||
          msg.includes('admin-restricted-operation')
        ) {
          throw new Error(
            'Email/Password sign-in is OFF in Firebase Console. Open Firebase Console -> Authentication -> Sign-in method -> Enable "Email/Password" -> Save.'
          );
        }
        if (code === 'auth/weak-password' || msg.includes('weak-password')) {
          throw new Error('Password is too weak. Use at least 6 characters.');
        }
        throw new Error(msg || 'Could not create employee login.');
      } finally {
        await deleteApp(helperApp).catch(() => {
          // Ignore cleanup errors
        });
      }
    },
    [can, showToast, teamUsers]
  );

  const updateTeamUser = useCallback(
    async (uid: string, name: string, role: string, perms: Permissions, active: boolean) => {
      if (!can('admin')) throw new Error('Only Admin can update team permissions.');
      const cleanName = name.trim().slice(0, 100);
      if (!cleanName) throw new Error('Name is required.');
      const cleanRole = role.trim().slice(0, 50) || 'Staff';
      if (
        (!perms.admin || !active) &&
        !teamUsers.some((u) => u.uid !== uid && u.perms?.admin && u.active)
      ) {
        throw new Error('At least one active user must keep Admin permission.');
      }
      try {
        await updateDoc(doc(db, 'users', uid), {
          name: cleanName,
          role: cleanRole,
          perms,
          active,
          updatedAt: serverTimestamp(),
        });
        showToast('User permissions updated', 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [can, reportFirestoreError, showToast, teamUsers]
  );

  const toggleTeamUserActive = useCallback(
    async (uid: string) => {
      if (!can('admin')) throw new Error('Only Admin can pause or activate employees.');
      const target = teamUsers.find((u) => u.uid === uid);
      if (!target) return;
      if (uid === actorUid) {
        showToast('You cannot pause your own Admin account.', 'error');
        return;
      }
      if (
        target.active &&
        target.perms?.admin &&
        !teamUsers.some((u) => u.uid !== uid && u.perms?.admin && u.active)
      ) {
        showToast('At least one active Admin must remain.', 'error');
        return;
      }
      try {
        await updateDoc(doc(db, 'users', uid), {
          active: !target.active,
          updatedAt: serverTimestamp(),
        });
        showToast(
          target.active ? `${target.name} paused — access blocked` : `${target.name} activated`,
          'info'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [actorUid, can, reportFirestoreError, showToast, teamUsers]
  );

  const registerSyncDevice = useCallback(
    async (phoneRaw: string, labelRaw: string, roleNoteRaw = '') => {
      if (!can('admin')) throw new Error('Only Admin can add mobile numbers in Main System.');
      const id = normalizeSyncMobile(phoneRaw);
      if (id.length < 10 || id.length > 15) {
        throw new Error('Enter a valid 10-digit mobile number.');
      }
      const label = labelRaw.trim() || `Mobile ${id.slice(-4)}`;
      if (syncDevices.some((d) => d.id === id)) {
        throw new Error(`Mobile number ${id} is already connected.`);
      }
      try {
        await setDoc(
          doc(db, 'syncDevices', id),
          stripUndefined({
            id,
            phone: id,
            label: label.slice(0, 80),
            roleNote: roleNoteRaw.trim().slice(0, 80),
            active: true,
            createdBy: actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        if (!linkedMobile && !isMainSystemDevice) {
          try {
            localStorage.setItem('dolgy_main_system', '1');
          } catch {
            // Ignore storage errors
          }
          setIsMainSystemDevice(true);
        }
        showToast(`Mobile ${id} added for sync`, 'success');
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, `syncDevices/${id}`);
      }
    },
    [actorUid, can, isMainSystemDevice, linkedMobile, reportFirestoreError, showToast, syncDevices]
  );

  const toggleSyncDeviceActive = useCallback(
    async (deviceId: string) => {
      if (!can('admin')) throw new Error('Only Admin can pause or resume mobile devices.');
      const target = syncDevices.find((d) => d.id === deviceId);
      if (!target) return;
      try {
        await updateDoc(doc(db, 'syncDevices', deviceId), {
          active: !target.active,
          updatedAt: serverTimestamp(),
        });
        showToast(
          target.active ? `${target.label} (${target.phone}) paused` : `${target.label} resumed`,
          'info'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `syncDevices/${deviceId}`);
      }
    },
    [can, reportFirestoreError, showToast, syncDevices]
  );

  const removeSyncDevice = useCallback(
    async (deviceId: string) => {
      if (!can('admin')) throw new Error('Only Admin can remove mobile devices.');
      try {
        await deleteDoc(doc(db, 'syncDevices', deviceId));
        showToast('Mobile number removed from sync list', 'info');
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, `syncDevices/${deviceId}`);
      }
    },
    [can, reportFirestoreError, showToast]
  );

  const connectThisMobile = useCallback(
    async (phoneRaw: string) => {
      const id = normalizeSyncMobile(phoneRaw);
      if (id.length < 10 || id.length > 15) {
        throw new Error('Enter a valid 10-digit mobile number.');
      }
      let target = syncDevices.find((d) => d.id === id) || null;
      if (!target) {
        try {
          const snap = await getDoc(doc(db, 'syncDevices', id));
          if (snap.exists()) target = snap.data() as SyncDevice;
        } catch (err) {
          reportFirestoreError(err, OperationType.GET, `syncDevices/${id}`);
        }
      }
      if (!target) {
        throw new Error(
          `Mobile ${id} is not added in Main System yet. Add it first in Mobile Sync on your Main System.`
        );
      }
      if (!target.active) {
        throw new Error(`Mobile ${id} is currently paused by Main System Admin.`);
      }

      const now = Date.now();
      try {
        await updateDoc(doc(db, 'syncDevices', id), {
          lastSeenAt: now,
          lastPlatform: detectPlatformLabel().slice(0, 100),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `syncDevices/${id}`);
      }

      try {
        localStorage.setItem('dolgy_sync_mobile', id);
        localStorage.removeItem('dolgy_main_system');
      } catch {
        // Ignore storage errors
      }
      setIsMainSystemDevice(false);
      setLinkedMobile(id);
      lastHeartbeatRef.current = now;
      showToast(`Connected as ${target.label} (${id})`, 'success');
    },
    [reportFirestoreError, showToast, syncDevices]
  );

  const disconnectThisMobile = useCallback(() => {
    try {
      localStorage.removeItem('dolgy_sync_mobile');
    } catch {
      // Ignore storage errors
    }
    setLinkedMobile('');
    showToast('Mobile number unlinked from this device', 'info');
  }, [showToast]);

  const setAsMainSystem = useCallback(
    (val: boolean) => {
      try {
        if (val) {
          localStorage.setItem('dolgy_main_system', '1');
          localStorage.removeItem('dolgy_sync_mobile');
          setLinkedMobile('');
        } else {
          localStorage.removeItem('dolgy_main_system');
        }
      } catch {
        // Ignore storage errors
      }
      setIsMainSystemDevice(val);
      if (val) showToast('This device is set as Main System', 'success');
    },
    [showToast]
  );

  const removeTeamInvite = useCallback(
    async (email: string) => {
      if (!can('admin')) return;
      try {
        await deleteDoc(doc(db, 'teamInvites', email));
        showToast('Invite removed', 'info');
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, `teamInvites/${email}`);
      }
    },
    [can, reportFirestoreError, showToast]
  );

  const removeTeamUser = useCallback(
    async (uid: string) => {
      if (!can('admin')) return;
      if (uid === actorUid) {
        showToast('You cannot remove yourself.', 'error');
        return;
      }
      const target = teamUsers.find((u) => u.uid === uid);
      if (
        target?.active &&
        target.perms?.admin &&
        !teamUsers.some((u) => u.uid !== uid && u.perms?.admin && u.active)
      ) {
        showToast('At least one active Admin must remain.', 'error');
        return;
      }
      try {
        await deleteDoc(doc(db, 'users', uid));
        showToast(
          target ? `${target.name} login access removed` : 'Login access removed',
          'info'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, `users/${uid}`);
      }
    },
    [actorUid, can, reportFirestoreError, showToast, teamUsers]
  );

  const saveMaterialType = useCallback(
    async (input: { id?: string; label: string; active?: boolean }): Promise<MaterialKey> => {
      if (!can('masters') && !can('material') && !can('order') && !can('admin')) {
        throw new Error('You do not have permission to add packing material names.');
      }
      const cleanLabel = input.label.trim().slice(0, 60);
      if (!cleanLabel) {
        throw new Error('Enter a packing material name.');
      }
      const lowerLabel = cleanLabel.toLowerCase();

      if (input.id) {
        const existing = customMaterialTypes.find((m) => m.id === input.id);
        if (!existing) throw new Error('Packing material not found.');
        const dupBuiltin = MATERIAL_TYPES.some((m) => m.label.toLowerCase() === lowerLabel);
        const dupCustom = customMaterialTypes.some(
          (m) => m.id !== input.id && m.label.trim().toLowerCase() === lowerLabel
        );
        if (dupBuiltin || dupCustom) {
          throw new Error(`"${cleanLabel}" already exists.`);
        }
        try {
          await updateDoc(doc(db, 'materialTypes', input.id), {
            label: cleanLabel,
            active: input.active !== undefined ? input.active : existing.active,
            updatedAt: serverTimestamp(),
          });
          showToast(`Updated "${cleanLabel}"`, 'success');
          return existing.key;
        } catch (err) {
          reportFirestoreError(err, OperationType.UPDATE, `materialTypes/${input.id}`);
          throw err;
        }
      }

      const builtinMatch = MATERIAL_TYPES.find((m) => m.label.toLowerCase() === lowerLabel);
      if (builtinMatch) {
        showToast(`"${builtinMatch.label}" is already available.`, 'info');
        return builtinMatch.key;
      }

      const existingMatch = customMaterialTypes.find(
        (m) => m.label.trim().toLowerCase() === lowerLabel
      );
      if (existingMatch) {
        if (!existingMatch.active) {
          await updateDoc(doc(db, 'materialTypes', existingMatch.id), {
            active: true,
            updatedAt: serverTimestamp(),
          });
          showToast(`Reactivated "${existingMatch.label}"`, 'success');
        } else {
          showToast(`"${existingMatch.label}" is already available.`, 'info');
        }
        return existingMatch.key;
      }

      let baseKey = slugifyMaterialKey(cleanLabel);
      if (baseKey.length === 1 || isBuiltinMaterialKey(baseKey)) {
        baseKey = `mat_${baseKey}`.slice(0, 28);
      }
      let finalKey = baseKey;
      let suffix = 2;
      while (
        isBuiltinMaterialKey(finalKey) ||
        customMaterialTypes.some((m) => m.key === finalKey)
      ) {
        const tag = `_${suffix++}`;
        finalKey = `${baseKey.slice(0, 28 - tag.length)}${tag}`;
      }

      const docId = `mt_${finalKey}`.slice(0, 64);
      const nextSort =
        customMaterialTypes.reduce((max, m) => Math.max(max, m.sortOrder ?? 0), 10) + 1;
      try {
        await setDoc(doc(db, 'materialTypes', docId), {
          id: docId,
          key: finalKey,
          label: cleanLabel,
          active: input.active !== false,
          sortOrder: nextSort,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Added packing material: ${cleanLabel}`, 'success');
        return finalKey;
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, `materialTypes/${docId}`);
        throw err;
      }
    },
    [actorUid, can, customMaterialTypes, reportFirestoreError, showToast]
  );

  const toggleMaterialTypeActive = useCallback(
    async (id: string) => {
      if (!can('masters') && !can('material') && !can('admin')) {
        showToast('You do not have permission to change packing material status.', 'error');
        return;
      }
      const existing = customMaterialTypes.find((m) => m.id === id);
      if (!existing) return;
      try {
        await updateDoc(doc(db, 'materialTypes', id), {
          active: !existing.active,
          updatedAt: serverTimestamp(),
        });
        showToast(
          `${existing.label} ${!existing.active ? 'activated' : 'hidden'}`,
          'info'
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `materialTypes/${id}`);
      }
    },
    [can, customMaterialTypes, reportFirestoreError, showToast]
  );

  const wipeCheckedRef = useRef(false);
  const syncedMatReqKeysRef = useRef<Set<string>>(new Set());

  // Automatically self-heal stale packing material required qty (m.req) and pendingOrder rack shortfall labels
  // for orders whose qty was modified earlier. Does NOT overwrite placed vendor PO m.qty or confirmed m.inv m.qty.
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (!can('order') && !can('material') && !can('admin')) return;
    const targets: { id: string; key: string; mat: Partial<Record<MaterialKey, MaterialOrder[]>> }[] = [];

    for (const o of orders) {
      if (!isActiveItem(o) || !o.mat || !(o.qty > 0)) continue;
      const syncKey = `${o.id}:${o.qty}`;
      if (syncedMatReqKeysRef.current.has(syncKey)) continue;

      let mutated = false;
      const matCopy: Partial<Record<MaterialKey, MaterialOrder[]>> = JSON.parse(JSON.stringify(o.mat));
      for (const k of Object.keys(matCopy) as MaterialKey[]) {
        for (const m of matCopy[k] || []) {
          if ((m.req || 0) !== o.qty) {
            m.req = o.qty;
            mutated = true;
          }
          if (m.pendingOrder && typeof m.rackQty === 'number') {
            const shortfall = Math.max(0, o.qty - m.rackQty);
            const expectedVendor =
              shortfall === 0
                ? 'Rack ready — confirm use'
                : `Order ${shortfall.toLocaleString()} pcs`;
            if (m.vendor !== expectedVendor) {
              m.vendor = expectedVendor;
              mutated = true;
            }
          }
        }
      }

      if (mutated) {
        targets.push({ id: o.id, key: syncKey, mat: matCopy });
        syncedMatReqKeysRef.current.add(syncKey);
      }
    }

    if (targets.length === 0) return;

    (async () => {
      try {
        for (let i = 0; i < targets.length; i += 400) {
          const batch = writeBatch(db);
          for (const t of targets.slice(i, i + 400)) {
            batch.update(doc(db, 'orderItems', t.id), {
              mat: t.mat,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
      } catch {
        for (const t of targets) {
          syncedMatReqKeysRef.current.delete(t.key);
        }
      }
    })();
  }, [authReady, firebaseUser, orders, can]);

  // One-time automatic clean-slate wipe of all pre-existing test/sample data across factory collections.
  // Writes an immutable appMeta/wipe_20261213 server marker so it runs only once and never touches newly entered data.
  useEffect(() => {
    if (wipeCheckedRef.current || !authReady || !firebaseUser || !isAdmin) return;
    const uid = firebaseUser.uid;
    wipeCheckedRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const markerRef = doc(db, 'appMeta', 'wipe_20261213');
        const markerSnap = await getDocFromServer(markerRef);
        if (cancelled) return;

        if (!markerSnap.exists()) {
          const collectionsToClear = ['orderItems', 'orderMedia', 'parties', 'products', 'sections', 'vendors'];
          const refsToDelete: ReturnType<typeof doc>[] = [];

          for (const colName of collectionsToClear) {
            const snap = await getDocs(collection(db, colName));
            snap.docs.forEach((d) => refsToDelete.push(d.ref));
          }

          for (let i = 0; i < refsToDelete.length; i += 400) {
            const batch = writeBatch(db);
            for (const ref of refsToDelete.slice(i, i + 400)) {
              batch.delete(ref);
            }
            await batch.commit();
          }

          await setDoc(markerRef, {
            id: 'wipe_20261213',
            wipedBy: uid,
            wipedAt: serverTimestamp(),
          });

          if (!cancelled) {
            setMediaCache({});
            if (refsToDelete.length > 0) {
              showToast('Workspace cleared — ready for your own data.', 'success');
            }
          }
        }

        // Idempotent setup for Encyclo Group own companies (never overwrites user edits or active status)
        for (const comp of ENCYCLO_COMPANIES) {
          if (cancelled) break;
          const compRef = doc(db, 'parties', comp.id);
          const idSnap = await getDoc(compRef);
          if (idSnap.exists()) {
            const curData = idSnap.data();
            const needsNameSync =
              comp.id === 'pty_encyclo_wellness' &&
              (curData?.name === 'Encyclo Wellness' || curData?.name === 'Encyclo Wellness Pvt.Ltd.');
            if (curData?.companyType !== 'own' || needsNameSync) {
              await updateDoc(compRef, {
                ...(needsNameSync ? { name: comp.name } : {}),
                companyType: 'own',
                updatedAt: serverTimestamp(),
              });
            }
            continue;
          }
          const byNameSnap = await getDocs(
            query(collection(db, 'parties'), where('name', '==', comp.name), limit(1))
          );
          if (!byNameSnap.empty) {
            const existingDoc = byNameSnap.docs[0];
            if (existingDoc.data()?.companyType !== 'own') {
              await updateDoc(existingDoc.ref, { companyType: 'own', updatedAt: serverTimestamp() });
            }
            continue;
          }
          await setDoc(compRef, {
            id: comp.id,
            name: comp.name,
            person: '',
            mobile: '',
            wa: '',
            addr: '',
            city: '',
            state: '',
            gst: '',
            email: '',
            rem: 'Encyclo Group own company',
            companyType: 'own',
            active: true,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Deactivate removed legacy Encyclo Essentials company record (never deletes historical orders)
        if (!cancelled) {
          const essentialsRef = doc(db, 'parties', 'pty_encyclo_essentials');
          const essentialsSnap = await getDoc(essentialsRef);
          if (essentialsSnap.exists() && essentialsSnap.data()?.active !== false) {
            await updateDoc(essentialsRef, {
              active: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        // Allow retry on next online render if network/server was temporarily unavailable
        wipeCheckedRef.current = false;
        console.warn('Workspace reset check deferred:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, isAdmin, showToast]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(
      {
        app: 'factory-planner',
        v: 3,
        at: new Date().toISOString(),
        orders,
        packingStock: packingStocks,
        containerStock: containerStocks,
        masters: {
          party: parties,
          product: products,
          section: sections,
          vendor: vendors,
        },
      },
      null,
      2
    );
  }, [containerStocks, orders, packingStocks, parties, products, sections, vendors]);

  const importBackupJson = useCallback(
    async (rawText: string) => {
      if (!can('admin')) throw new Error('Only Admin can restore backups.');
      const uid = auth.currentUser?.uid || actorUid;
      const parsed = JSON.parse(rawText);
      if (parsed?.app !== 'factory-planner' || !Array.isArray(parsed.orders) || !parsed.masters) {
        throw new Error('Invalid factory planner backup JSON file.');
      }

      const sanitizeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      const ops: { col: string; id: string; data: Record<string, unknown>; preserveCreated: boolean }[] = [];
      let mastersCount = 0;
      let ordersCount = 0;

      for (const p of (parsed.masters.party || []) as Party[]) {
        if (!p?.id || !p?.name) continue;
        const id = sanitizeId(p.id);
        ops.push({
          col: 'parties',
          id,
          preserveCreated: true,
          data: stripUndefined({ ...p, id, active: p.active !== false }),
        });
        mastersCount++;
      }

      for (const pr of (parsed.masters.product || []) as Product[]) {
        if (!pr?.id || !pr?.name) continue;
        const id = sanitizeId(pr.id);
        ops.push({
          col: 'products',
          id,
          preserveCreated: true,
          data: stripUndefined({ ...pr, id, sec: pr.sec || 'Syrup', active: pr.active !== false }),
        });
        mastersCount++;
      }

      for (const s of (parsed.masters.section || []) as Section[]) {
        if (!s?.id || !s?.name) continue;
        const id = sanitizeId(s.id);
        ops.push({
          col: 'sections',
          id,
          preserveCreated: true,
          data: stripUndefined({
            ...s,
            id,
            code: s.code || s.name.slice(0, 3).toUpperCase(),
            active: s.active !== false,
          }),
        });
        mastersCount++;
      }

      for (const v of (parsed.masters.vendor || []) as Vendor[]) {
        if (!v?.id || !v?.name) continue;
        const id = sanitizeId(v.id);
        ops.push({
          col: 'vendors',
          id,
          preserveCreated: true,
          data: stripUndefined({
            ...v,
            id,
            days: Math.min(365, Math.max(1, Number(v.days) || 15)),
            active: v.active !== false,
          }),
        });
        mastersCount++;
      }

      for (const rawOrder of parsed.orders as (OrderItem & { ref?: string; photo?: string })[]) {
        if (!rawOrder?.id || !rawOrder?.product || !Array.isArray(rawOrder.tl)) continue;
        const id = sanitizeId(rawOrder.id);
        const { ref, photo, ...rest } = rawOrder;
        const cleanOrder = stripUndefined({
          ...rest,
          id,
          ord: rest.ord || id,
          party: rest.party || 'Unknown Party',
          sec: rest.sec || 'Syrup',
          qty: Number(rest.qty) > 0 ? Number(rest.qty) : 1,
          d: rest.d || isoDate(todayMidnightMs() + 30 * DAY_MS),
          stage: typeof rest.stage === 'number' ? rest.stage : 1,
          l: Boolean(rest.l),
          o: Boolean(rest.o),
          pr: rest.pr || '',
          cancel: Boolean(rest.cancel),
          hasRef: Boolean(ref || rest.hasRef),
          hasPhoto: Boolean(photo || rest.hasPhoto),
          tl: rest.tl.slice(-80),
        });
        ops.push({
          col: 'orderItems',
          id,
          preserveCreated: true,
          data: cleanOrder as unknown as Record<string, unknown>,
        });
        if (ref || photo) {
          ops.push({
            col: 'orderMedia',
            id,
            preserveCreated: false,
            data: stripUndefined({
              itemId: id,
              refPhoto: ref || '',
              designPhoto: photo || '',
              updatedBy: uid,
            }),
          });
        }
        ordersCount++;
      }

      if (Array.isArray(parsed.packingStock)) {
        for (const st of parsed.packingStock as PackingStock[]) {
          if (!st?.id || !st?.product) continue;
          const id = sanitizeId(st.id);
          ops.push({
            col: 'packingStock',
            id,
            preserveCreated: true,
            data: stripUndefined({
              id,
              product: String(st.product).slice(0, 150),
              labelStock: Math.max(0, Math.round(Number(st.labelStock) || 0)),
              outerStock: Math.max(0, Math.round(Number(st.outerStock) || 0)),
              labelReceivedTotal: Math.max(0, Math.round(Number(st.labelReceivedTotal) || 0)),
              labelDispatchedTotal: Math.max(0, Math.round(Number(st.labelDispatchedTotal) || 0)),
              labelWastageTotal: Math.max(0, Math.round(Number(st.labelWastageTotal) || 0)),
              outerReceivedTotal: Math.max(0, Math.round(Number(st.outerReceivedTotal) || 0)),
              outerDispatchedTotal: Math.max(0, Math.round(Number(st.outerDispatchedTotal) || 0)),
              outerWastageTotal: Math.max(0, Math.round(Number(st.outerWastageTotal) || 0)),
              ...(st.lastLabelCheckAt ? { lastLabelCheckAt: Number(st.lastLabelCheckAt) } : {}),
              ...(st.lastLabelCheckBy ? { lastLabelCheckBy: String(st.lastLabelCheckBy).slice(0, 120) } : {}),
              ...(st.lastOuterCheckAt ? { lastOuterCheckAt: Number(st.lastOuterCheckAt) } : {}),
              ...(st.lastOuterCheckBy ? { lastOuterCheckBy: String(st.lastOuterCheckBy).slice(0, 120) } : {}),
              logs: Array.isArray(st.logs) ? st.logs.slice(-30) : [],
            }),
          });
        }
      }

      try {
        // Chunk in groups of 200 to stay well within Firestore batch limits
        for (let i = 0; i < ops.length; i += 200) {
          const chunk = ops.slice(i, i + 200);
          const snaps = await Promise.all(
            chunk.map((op) =>
              op.preserveCreated ? getDoc(doc(db, op.col, op.id)) : Promise.resolve(null)
            )
          );
          const batch = writeBatch(db);
          chunk.forEach((op, idx) => {
            const ref = doc(db, op.col, op.id);
            const snap = snaps[idx];
            if (op.preserveCreated && snap && snap.exists()) {
              const { createdBy: _cb, createdAt: _ca, ...updatable } = op.data;
              batch.update(ref, stripUndefined({ ...updatable, updatedAt: serverTimestamp() }));
            } else if (op.preserveCreated) {
              batch.set(
                ref,
                stripUndefined({
                  ...op.data,
                  createdBy: uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );
            } else {
              batch.set(ref, stripUndefined({ ...op.data, updatedAt: serverTimestamp() }));
            }
          });
          await batch.commit();
        }
        showToast(`Restored ${ordersCount} orders & ${mastersCount} master records`, 'success');
        return { ordersCount, mastersCount };
      } catch (err) {
        throw reportFirestoreError(err, OperationType.WRITE, 'backupRestore');
      }
    },
    [actorUid, can, reportFirestoreError, showToast]
  );

  const value: FactoryContextValue = {
    authReady,
    firebaseUser,
    profile,
    dataLoading,
    darkMode,
    toggleDarkMode,
    signInWithGoogle,
    signInWithMobilePassword,
    signOutUser,
    can,
    canViewValues,
    orders,
    scopedOrders,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
    loadAllOrders,
    parties,
    scopedParties,
    ownParties,
    thirdPartyParties,
    workspaceScope,
    setWorkspaceScope,
    ownCompanyFilter,
    setOwnCompanyFilter,
    getPartyType,
    getOrderType,
    products,
    sections,
    vendors,
    customMaterialTypes,
    materialTypes,
    getMaterialTypeLabel,
    saveMaterialType,
    toggleMaterialTypeActive,
    packingStocks,
    getProductPackingStock,
    containerStocks,
    getLinkedContainerForProduct,
    activeSectionNames,
    teamUsers,
    teamInvites,
    syncDevices,
    linkedMobile,
    linkedDevice,
    isMainSystemDevice,
    toasts,
    showToast,
    dismissToast,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    fetchProductMaterialPhotos,
    saveProductMaterialPhoto,
    mediaCache,
    createOrder,
    quickAddParty,
    advanceOrderStage,
    saveDispatchDetails,
    publishPublicTracking,
    setOrderBatchQty,
    moveToAwaitingMaterials,
    sendOrderToPackingCheck,
    savePackingCheckQty,
    addExtraMaterial,
    addPendingMaterialToItem,
    removeMaterialFromItem,
    placePendingMaterialOrder,
    recordMaterialReceipt,
    bulkRecordMaterialReceipt,
    closeMaterialShort,
    submitVendorBill,
    reconcilePackingStock,
    addManualStockReceipt,
    deletePackingStock,
    saveContainerStock,
    reconcileContainerStock,
    addContainerStockReceipt,
    deleteContainerStock,
    linkProductContainer,
    saveDesignDelayReason,
    replaceDesignPhoto,
    updateOrderDetails,
    moveStageBack,
    setManualPriority,
    cancelOrReopenOrder,
    saveMaster,
    toggleMasterActive,
    inviteTeamMember,
    createEmployeeMobileLogin,
    updateTeamUser,
    toggleTeamUserActive,
    removeTeamInvite,
    removeTeamUser,
    registerSyncDevice,
    toggleSyncDeviceActive,
    removeSyncDevice,
    connectThisMobile,
    disconnectThisMobile,
    setAsMainSystem,
    exportBackupJson,
    importBackupJson,
  };

  return <FactoryContext.Provider value={value}>{children}</FactoryContext.Provider>;
}

export function useFactory() {
  const ctx = useContext(FactoryContext);
  if (!ctx) throw new Error('useFactory must be used inside FactoryProvider');
  return ctx;
}
