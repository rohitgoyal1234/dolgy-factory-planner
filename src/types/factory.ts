export type BuiltinMaterialKey = 'l' | 'o' | 'i' | 's' | 't' | 'b' | 'c' | 'j';
export type MaterialKey = BuiltinMaterialKey | (string & {});

export interface CustomMaterialType {
  id: string;
  key: string;
  label: string;
  active: boolean;
  sortOrder?: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MaterialTypeOption {
  key: MaterialKey;
  label: string;
  isCustom?: boolean;
  id?: string;
  active?: boolean;
}

export type CompanyType = 'third_party' | 'own';

export type WorkspaceScope = 'third_party' | 'own' | 'all';

export type PriorityLevel = 'Critical' | 'High' | 'Medium' | 'Low' | 'Done' | 'Cancelled';

export type PermissionKey =
  | 'order'
  | 'party'
  | 'design'
  | 'material'
  | 'production'
  | 'masters'
  | 'values'
  | 'admin';

export type Permissions = Record<PermissionKey, boolean>;

export interface UserProfile {
  uid: string;
  email: string;
  phone?: string;
  name: string;
  role: string;
  active: boolean;
  perms: Permissions;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamInvite {
  email: string;
  name: string;
  role: string;
  perms: Permissions;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Party {
  id: string;
  name: string;
  person?: string;
  mobile?: string;
  wa?: string;
  addr?: string;
  city?: string;
  state?: string;
  gst?: string;
  email?: string;
  rem?: string;
  companyType?: CompanyType;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  brand?: string;
  sec: string;
  type?: string;
  pack?: string;
  cont?: string;
  lab?: string;
  out?: string;
  pk?: string;
  bottleId?: string;
  capId?: string;
  tubeId?: string;
  jarId?: string;
  mrp?: number;
  rate?: number;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Section {
  id: string;
  name: string;
  desc?: string;
  code: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Vendor {
  id: string;
  name: string;
  person?: string;
  mobile?: string;
  wa?: string;
  addr?: string;
  city?: string;
  mat?: string;
  days: number;
  rem?: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MaterialReceipt {
  t: number;
  q: number;
  rem?: string;
  by: string;
}

export interface MaterialOrder {
  vid: string;
  vendor: string;
  type?: string;
  containerId?: string;
  inv?: boolean;
  pendingOrder?: boolean;
  rackQty?: number;
  checkedAt?: number;
  checkedBy?: string;
  closed?: boolean;
  locked?: boolean;
  lockedBy?: string;
  lockedAt?: number;
  req: number;
  qty: number;
  od: string; // YYYY-MM-DD
  ed: string; // YYYY-MM-DD
  rem?: string;
  rc: MaterialReceipt[];
}

export interface TimelineEvent {
  t: number;
  act: string;
  by: string;
  from: string;
  to: string;
  note?: string;
}

export interface OrderItem {
  id: string;
  ord: string;
  party: string;
  companyType?: CompanyType;
  brand?: string;
  product: string;
  sec: string;
  pack?: string;
  qty: number;
  batchQty?: number;
  finalQty?: number;
  prodWastage?: number;
  mrp?: number;
  rate?: number;
  d: string; // YYYY-MM-DD dispatch date
  stage: number; // 0..6
  l: boolean;
  o: boolean;
  i?: boolean;
  s?: boolean;
  t?: boolean;
  b?: boolean;
  c?: boolean;
  j?: boolean;
  pr?: '' | 'Critical' | 'High' | 'Medium' | 'Low';
  cancel: boolean;
  rep?: boolean;
  delayWhy?: string;
  dDelay?: number;
  delayLogged?: boolean;
  hasRef?: boolean;
  hasPhoto?: boolean;
  transportName?: string;
  lrNo?: string;
  invoiceNo?: string;
  dispatchNote?: string;
  trackingId?: string;
  mat?: Partial<Record<MaterialKey, MaterialOrder[]>>;
  tl: TimelineEvent[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DispatchInfo {
  transportName?: string;
  lrNo?: string;
  invoiceNo?: string;
  dispatchNote?: string;
}

export interface PublicTrackingStep {
  label: string;
  state: 'done' | 'active' | 'pending';
  date?: string;
  detail?: string;
}

export interface PublicTrackingDoc {
  trackingId: string;
  itemId: string;
  ord: string;
  party: string;
  product: string;
  pack?: string;
  brand?: string;
  qty: number;
  finalQty?: number;
  d: string;
  stage: number;
  cancel: boolean;
  rep?: boolean;
  delayWhy?: string;
  transportName?: string;
  lrNo?: string;
  invoiceNo?: string;
  dispatchNote?: string;
  matSummary?: string;
  matReadyCount?: number;
  matTotalCount?: number;
  steps: PublicTrackingStep[];
  latestUpdateText?: string;
  latestUpdateAt?: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface OrderMedia {
  itemId: string;
  refPhoto?: string;
  designPhoto?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface SyncDevice {
  id: string;
  phone: string;
  label: string;
  roleNote?: string;
  active: boolean;
  lastSeenAt?: number;
  lastPlatform?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StockMaterialType = 'l' | 'o';
export type StockLogKind = 'receipt' | 'dispatch' | 'check' | 'opening' | 'revert';

export interface PackingStockLog {
  t: number;
  type: StockMaterialType;
  kind: StockLogKind;
  delta: number;
  bookQty: number;
  physicalQty?: number;
  wastage?: number;
  excess?: number;
  by: string;
  note?: string;
  orderItemId?: string;
}

export interface PackingStock {
  id: string;
  product: string;
  labelStock: number;
  outerStock: number;
  labelReceivedTotal: number;
  labelDispatchedTotal: number;
  labelWastageTotal: number;
  outerReceivedTotal: number;
  outerDispatchedTotal: number;
  outerWastageTotal: number;
  lastLabelCheckAt?: number;
  lastLabelCheckBy?: string;
  lastOuterCheckAt?: number;
  lastOuterCheckBy?: string;
  logs: PackingStockLog[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ContainerCategory = 'b' | 'c' | 't' | 'j';

export const CONTAINER_CATEGORIES: { key: ContainerCategory; label: string; plural: string }[] = [
  { key: 'b', label: 'Bottle', plural: 'Bottles' },
  { key: 'c', label: 'Cap', plural: 'Caps' },
  { key: 't', label: 'Tube', plural: 'Tubes' },
  { key: 'j', label: 'Jar', plural: 'Jars' },
];

export interface ContainerStockLog {
  t: number;
  kind: StockLogKind;
  delta: number;
  bookQty: number;
  physicalQty?: number;
  wastage?: number;
  excess?: number;
  by: string;
  note?: string;
  orderItemId?: string;
}

export interface ContainerStock {
  id: string;
  name: string;
  category: ContainerCategory;
  stock: number;
  receivedTotal: number;
  dispatchedTotal: number;
  wastageTotal: number;
  lowAlert?: number;
  lastCheckAt?: number;
  lastCheckBy?: string;
  logs: ContainerStockLog[];
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NavPage =
  | 'dashboard'
  | 'digest'
  | 'pending'
  | 'parties'
  | 'planning'
  | 'mat-l'
  | 'mat-o'
  | 'mat-i'
  | 'mat-s'
  | 'mat-t'
  | 'mat-b'
  | 'mat-c'
  | 'mat-j'
  | 'mat-all'
  | 'stock-l'
  | 'stock-o'
  | 'bills'
  | 'vendor-history'
  | 'reports'
  | 'work-log'
  | 'sales'
  | 'masters'
  | 'team'
  | 'backup';

export interface DrilldownState {
  title: string;
  items: OrderItem[];
  hideValues?: boolean;
  materialKeys?: MaterialKey[];
  enableMaterialBreakdown?: boolean;
  stageFilter?: 'designing' | 'mat_check' | 'mat_waiting' | 'ready' | 'in_prod' | 'dispatch';
}

export const STAGES = [
  'New Order',
  'Designing',
  'Awaiting Materials',
  'Ready for Production',
  'In Production',
  'Ready to Dispatch',
  'Dispatched',
] as const;

export const STAGE_EVENTS = [
  'New order received',
  'Designing started',
  'Final design received, packing materials ordered',
  'Materials complete, ready for production',
  'Production started',
  'Production completed, ready to dispatch',
  'Dispatched to customer',
] as const;

export const BUILTIN_MATERIAL_KEYS: BuiltinMaterialKey[] = ['l', 'o', 'i', 's', 't', 'b', 'c', 'j'];

export const MATERIAL_TYPES: { key: BuiltinMaterialKey; label: string }[] = [
  { key: 'l', label: 'Label' },
  { key: 'o', label: 'Outer' },
  { key: 'i', label: 'Inner' },
  { key: 's', label: 'Sleeve' },
  { key: 't', label: 'Tube' },
  { key: 'b', label: 'Bottle' },
  { key: 'c', label: 'Cap' },
  { key: 'j', label: 'Jar' },
];

export const DEFAULT_SECTIONS = [
  'Syrup',
  'Capsule',
  'Facewash',
  'Shampoo',
  'Cream',
  'Tablet',
  'Oil',
];

export const DESIGN_SLA_DAYS = 7;
export const MATERIAL_SLA_DAYS = 20;
export const PRODUCTION_SLA_DAYS = 7;
export const DEFAULT_DISPATCH_DAYS = DESIGN_SLA_DAYS + MATERIAL_SLA_DAYS + PRODUCTION_SLA_DAYS;

export const ENCYCLO_COMPANIES = [
  { id: 'pty_encyclo_healthcare', name: 'Encyclo Healthcare' },
  { id: 'pty_encyclo_wellness', name: 'Encyclo Wellness Pvt. Ltd.' },
] as const;

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  order: 'Create & edit orders',
  party: 'Create & edit parties',
  design: 'Design & move to Awaiting Materials',
  material: 'Material orders, receipts & vendor bills',
  production: 'Production & dispatch steps',
  masters: 'Edit Masters (products, sections, vendors)',
  values: 'View rates, MRP, order values & sales',
  admin: 'Admin: team, cancel orders & priority override',
};

export const ROLE_PRESETS: Record<string, PermissionKey[]> = {
  Admin: ['order', 'party', 'design', 'material', 'production', 'masters', 'values', 'admin'],
  'Order Entry': ['order', 'party'],
  Designer: ['design'],
  Purchase: ['material'],
  'Production Planner': ['production'],
  Management: ['values'],
  Viewer: [],
};

export const EMPTY_PERMS: Permissions = {
  order: false,
  party: false,
  design: false,
  material: false,
  production: false,
  masters: false,
  values: false,
  admin: false,
};
