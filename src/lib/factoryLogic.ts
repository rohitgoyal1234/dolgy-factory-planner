import {
  BUILTIN_MATERIAL_KEYS,
  BuiltinMaterialKey,
  CompanyType,
  ContainerCategory,
  ContainerStock,
  DEFAULT_DISPATCH_DAYS,
  DESIGN_SLA_DAYS,
  MATERIAL_SLA_DAYS,
  MATERIAL_TYPES,
  MaterialKey,
  MaterialOrder,
  OrderItem,
  PRODUCTION_SLA_DAYS,
  Party,
  PriorityLevel,
  Product,
  STAGES,
  WorkspaceScope,
} from '../types/factory';

export const DAY_MS = 86_400_000;

export function todayMidnightMs(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function isoDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toMidnightMs(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function parseIsoMidnightMs(iso: string): number {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return Number.NaN;
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? Number.NaN : d.getTime();
}

export function addDaysIso(baseIso: string, days: number): string {
  const baseMs = parseIsoMidnightMs(baseIso);
  const start = Number.isFinite(baseMs) ? baseMs : todayMidnightMs();
  return isoDate(start + days * DAY_MS);
}

export function formatShortDate(input: number | string): string {
  const d = typeof input === 'number' ? new Date(input) : new Date(`${input}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function formatFullDate(input: number | string): string {
  const d = typeof input === 'number' ? new Date(input) : new Date(`${input}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function daysUntilDispatch(o: OrderItem): number {
  const target = new Date(`${o.d}T00:00:00`).getTime();
  return Math.round((target - todayMidnightMs()) / DAY_MS);
}

export function isActiveItem(o: OrderItem): boolean {
  return !o.cancel && o.stage < 6;
}

export function getPartyCompanyType(party?: Pick<Party, 'name' | 'companyType'> | null): CompanyType {
  if (!party) return 'third_party';
  if (party.companyType === 'own' || party.companyType === 'third_party') {
    return party.companyType;
  }
  return /\bencyclo\b/i.test(party.name || '') ? 'own' : 'third_party';
}

export function getOrderCompanyType(
  order: Pick<OrderItem, 'party' | 'companyType'>,
  parties: Pick<Party, 'name' | 'companyType'>[]
): CompanyType {
  const key = (order.party || '').trim().toLowerCase();
  const matched = parties.find((p) => (p.name || '').trim().toLowerCase() === key);
  if (matched?.companyType === 'own' || matched?.companyType === 'third_party') {
    return matched.companyType;
  }
  if (order.companyType === 'own' || order.companyType === 'third_party') {
    return order.companyType;
  }
  return /\bencyclo\b/i.test(order.party || '') ? 'own' : 'third_party';
}

export function doesPartyMatchScope(
  party: Pick<Party, 'name' | 'companyType'>,
  scope: WorkspaceScope,
  ownCompanyFilter = 'ALL'
): boolean {
  const type = getPartyCompanyType(party);
  if (scope === 'third_party') return type === 'third_party';
  if (scope === 'own') {
    if (type !== 'own') return false;
    if (ownCompanyFilter && ownCompanyFilter !== 'ALL') {
      return (party.name || '').trim().toLowerCase() === ownCompanyFilter.trim().toLowerCase();
    }
    return true;
  }
  return true;
}

export function doesOrderMatchScope(
  order: Pick<OrderItem, 'party' | 'companyType'>,
  scope: WorkspaceScope,
  ownCompanyFilter: string,
  parties: Pick<Party, 'name' | 'companyType'>[]
): boolean {
  const type = getOrderCompanyType(order, parties);
  if (scope === 'third_party') return type === 'third_party';
  if (scope === 'own') {
    if (type !== 'own') return false;
    if (ownCompanyFilter && ownCompanyFilter !== 'ALL') {
      return (order.party || '').trim().toLowerCase() === ownCompanyFilter.trim().toLowerCase();
    }
    return true;
  }
  return true;
}

export function getMaterialReceivedQty(m: MaterialOrder): number {
  return (m.rc || []).reduce((sum, r) => sum + (r.q || 0), 0);
}

export function getMaterialPendingQty(m: MaterialOrder): number {
  if (m.closed) return 0;
  if (m.pendingOrder) return Math.max(1, m.req || m.qty || 1);
  return Math.max(0, (m.qty || 0) - getMaterialReceivedQty(m));
}

export function isMaterialOverdue(m: MaterialOrder): boolean {
  if (m.pendingOrder) return false;
  return getMaterialPendingQty(m) > 0 && m.ed < isoDate(todayMidnightMs());
}

export function getMaterialStatusLabel(m: MaterialOrder): string {
  if (m.pendingOrder) return 'Order Pending';
  if (m.inv) return getMaterialPendingQty(m) > 0 ? 'Inventory Short' : 'From Inventory';
  const rcv = getMaterialReceivedQty(m);
  if (m.closed && rcv < m.qty) return 'Closed Short';
  if (getMaterialPendingQty(m) === 0) return 'Fully Received';
  if (isMaterialOverdue(m)) return 'Delayed';
  if (rcv > 0) return 'Partially Received';
  return 'Order Placed';
}

export function isMaterialLocked(m: MaterialOrder): boolean {
  return Boolean(m.locked);
}

export function hasLockedMaterial(o: OrderItem): boolean {
  if (!o.mat) return false;
  return (Object.keys(o.mat) as MaterialKey[]).some((k) =>
    (o.mat?.[k] || []).some((m) => Boolean(m.locked))
  );
}

export function isBuiltinMaterialKey(k: string): k is BuiltinMaterialKey {
  return (BUILTIN_MATERIAL_KEYS as string[]).includes(k);
}

export function slugifyMaterialKey(label: string): string {
  const clean = (label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return clean || 'mat';
}

export function getMaterialDisplayName(o: OrderItem, k: MaterialKey | string): string {
  if (k === 'l') return 'Label';
  if (k === 'o') return 'Outer';
  if (k === 'i') return 'Inner';
  if (k === 's') return 'Sleeve';
  if (k === 't') return 'Tube';
  if (k === 'b') return 'Bottle';
  if (k === 'c') return 'Cap';
  if (k === 'j') return 'Jar';
  const list = o.mat?.[k as MaterialKey];
  return list?.[0]?.type || k.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getMissingMaterials(o: OrderItem): string[] {
  if (o.mat) {
    return (Object.keys(o.mat) as MaterialKey[])
      .filter((k) => {
        const list = o.mat?.[k] || [];
        return list.length > 0 && !list.every((m) => getMaterialPendingQty(m) === 0);
      })
      .map((k) => getMaterialDisplayName(o, k));
  }
  const missing: string[] = [];
  if (!o.l) missing.push('Label');
  if (!o.o) missing.push('Outer');
  return missing;
}

export function isMaterialKeyPending(o: OrderItem, key: MaterialKey): boolean {
  if (o.mat) {
    const list = o.mat[key] || [];
    return list.some((m) => getMaterialPendingQty(m) > 0);
  }
  if (key === 'l') return !o.l;
  if (key === 'o') return !o.o;
  return false;
}

export function getItemMaterialVendors(o: OrderItem, keys?: MaterialKey[]): string[] {
  if (!o.mat) return [];
  const targetKeys = keys && keys.length ? keys : (Object.keys(o.mat) as MaterialKey[]);
  const pendingVendors: string[] = [];
  const allVendors: string[] = [];

  for (const k of targetKeys) {
    for (const m of o.mat[k] || []) {
      if (m.inv) continue;
      const vName = m.pendingOrder ? 'To be ordered later' : m.vendor?.trim();
      if (!vName) continue;
      if (!allVendors.includes(vName)) allVendors.push(vName);
      if (getMaterialPendingQty(m) > 0 && !pendingVendors.includes(vName)) {
        pendingVendors.push(vName);
      }
    }
  }

  return pendingVendors.length ? pendingVendors : allVendors;
}

export function getItemVendorSortKey(o: OrderItem, keys?: MaterialKey[]): string {
  const vendors = getItemMaterialVendors(o, keys);
  if (!vendors.length) return '~~~~';
  const named = vendors
    .filter((v) => v !== 'To be ordered later')
    .sort((a, b) => a.localeCompare(b));
  if (named.length) return named[0].toLowerCase();
  return '~~~pending';
}

export function isMaterialsComplete(o: OrderItem): boolean {
  if (o.mat) {
    const keys = Object.keys(o.mat) as MaterialKey[];
    if (keys.length === 0) return false;
    return keys.every((k) => {
      const list = o.mat?.[k] || [];
      return list.length > 0 && list.every((m) => getMaterialPendingQty(m) === 0);
    });
  }
  return Boolean(o.l && o.o);
}

/** Stage 2 sub-stage A: physical stock check / PO placement still pending on at least one material. */
export function hasPendingMaterialCheck(o: OrderItem): boolean {
  if (o.cancel || o.stage !== 2) return false;
  if (isMaterialsComplete(o)) return false;
  const keys = Object.keys(o.mat || {}) as MaterialKey[];
  if (keys.length === 0) return true;
  return keys.some((k) => (o.mat?.[k] || []).some((m) => Boolean(m.pendingOrder)));
}

/** Stage 2 sub-stage B: all POs are placed / own stock confirmed; now waiting on vendor delivery. */
export function isWaitingForMaterials(o: OrderItem): boolean {
  if (o.cancel || o.stage !== 2) return false;
  if (isMaterialsComplete(o)) return false;
  return !hasPendingMaterialCheck(o);
}

export function getMaterialCheckSummary(o: OrderItem): {
  toCheck: number;
  counted: number;
  waiting: number;
  ready: number;
  total: number;
} {
  let toCheck = 0;
  let counted = 0;
  let waiting = 0;
  let ready = 0;
  let total = 0;
  for (const k of Object.keys(o.mat || {}) as MaterialKey[]) {
    for (const m of o.mat?.[k] || []) {
      total += 1;
      if (m.pendingOrder) {
        toCheck += 1;
        if (typeof m.rackQty === 'number') counted += 1;
      } else if (getMaterialPendingQty(m) === 0) {
        ready += 1;
      } else {
        waiting += 1;
      }
    }
  }
  return { toCheck, counted, waiting, ready, total };
}

export const PRIORITY_RANK: Record<PriorityLevel, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  Done: 4,
  Cancelled: 5,
};

export function computePriority(o: OrderItem): PriorityLevel {
  if (o.cancel) return 'Cancelled';
  if (o.stage === 6) return 'Done';
  if (o.pr) return o.pr;

  const d = daysUntilDispatch(o);
  let p: PriorityLevel = d <= 7 ? 'Critical' : d <= 15 ? 'High' : d <= 30 ? 'Medium' : 'Low';

  const matReady = isMaterialsComplete(o);
  if (o.stage < 3 && !matReady && d <= 20 && (p === 'Medium' || p === 'Low')) {
    p = 'High';
  }
  if (o.stage >= 3 && d <= 10 && p === 'Medium') {
    p = 'High';
  }
  return p;
}

export function isUrgentItem(o: OrderItem): boolean {
  return isActiveItem(o) && computePriority(o) === 'Critical' && o.stage < 3 && !isMaterialsComplete(o);
}

export function getDesignElapsedDays(o: OrderItem): number {
  if (!o.tl?.length) return 0;
  const start = new Date(o.tl[0].t);
  start.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((todayMidnightMs() - start.getTime()) / DAY_MS));
}

export function getDesignDelayDays(o: OrderItem): number {
  if (!o || !o.tl?.length || o.cancel || o.stage > 1 || o.rep || o.companyType === 'own') return 0;
  return Math.max(0, getDesignElapsedDays(o) - DESIGN_SLA_DAYS);
}

export interface ExpectedDispatchInfo {
  expectedDate: string;
  currentDate: string;
  isDelayedVsCurrent: boolean;
  increaseDays: number;
  stageLabel: 'Designing' | 'Packing Material' | 'Production & Packing' | 'Ready to Dispatch';
  stageElapsedDays: number;
  stageMaxDays: number;
  stageDelayDays: number;
  reason: string;
}

function findStageEnteredMidnightMs(o: OrderItem, stageIdx: number): number | null {
  if (!o.tl?.length) return null;
  const target = STAGES[stageIdx];
  for (const ev of o.tl) {
    if (ev.to === target && ev.t) {
      return toMidnightMs(ev.t);
    }
  }
  return null;
}

export function getExpectedDispatchInfo(o: OrderItem): ExpectedDispatchInfo {
  const today = todayMidnightMs();
  const currentMs = parseIsoMidnightMs(o.d);
  const fallbackInfo: ExpectedDispatchInfo = {
    expectedDate: o.d,
    currentDate: o.d,
    isDelayedVsCurrent: false,
    increaseDays: 0,
    stageLabel: 'Production & Packing',
    stageElapsedDays: 0,
    stageMaxDays: PRODUCTION_SLA_DAYS,
    stageDelayDays: 0,
    reason: '',
  };
  if (!o || o.cancel || o.stage >= 6) return fallbackInfo;

  const orderStartMs = o.tl?.[0]?.t ? toMidnightMs(o.tl[0].t) : today;
  const noDesignStage = Boolean(o.rep || o.companyType === 'own');
  const baselineEndMs =
    orderStartMs + (noDesignStage ? MATERIAL_SLA_DAYS + PRODUCTION_SLA_DAYS : DEFAULT_DISPATCH_DAYS) * DAY_MS;

  let expectedMs = Number.isFinite(currentMs) ? currentMs : baselineEndMs;
  let stageLabel: ExpectedDispatchInfo['stageLabel'] = 'Designing';
  let stageElapsedDays = 0;
  let stageMaxDays = DESIGN_SLA_DAYS;
  let stageDelayDays = 0;
  let reason = '';

  if (o.stage <= 1) {
    stageLabel = 'Designing';
    stageMaxDays = noDesignStage ? 0 : DESIGN_SLA_DAYS;
    stageElapsedDays = Math.max(0, Math.round((today - orderStartMs) / DAY_MS));
    const designDueMs = orderStartMs + stageMaxDays * DAY_MS;
    stageDelayDays = Math.max(0, Math.round((today - designDueMs) / DAY_MS));
    const expectedDesignDoneMs = Math.max(today, designDueMs);
    expectedMs = expectedDesignDoneMs + (MATERIAL_SLA_DAYS + PRODUCTION_SLA_DAYS) * DAY_MS;
    if (stageDelayDays > 0) {
      reason = noDesignStage
        ? `Material PO pending ${stageDelayDays}d`
        : `Designing delayed by ${stageDelayDays}d (max ${DESIGN_SLA_DAYS}d)`;
    }
  } else if (o.stage === 2) {
    const stage2StartMs =
      findStageEnteredMidnightMs(o, 2) ??
      orderStartMs + (noDesignStage ? 0 : DESIGN_SLA_DAYS * DAY_MS);

    if (!isMaterialsComplete(o)) {
      stageLabel = 'Packing Material';
      stageMaxDays = MATERIAL_SLA_DAYS;
      const mats = o.mat ? (Object.values(o.mat).flat() as MaterialOrder[]) : [];
      const placedPendingMats = mats.filter(
        (m) => !m.inv && !m.pendingOrder && getMaterialPendingQty(m) > 0
      );
      const placedOds = mats
        .filter((m) => !m.inv && !m.pendingOrder && m.od)
        .map((m) => parseIsoMidnightMs(m.od))
        .filter((ms) => Number.isFinite(ms));
      const matBaseMs = placedOds.length ? Math.min(stage2StartMs, ...placedOds) : stage2StartMs;

      stageElapsedDays = Math.max(0, Math.round((today - matBaseMs) / DAY_MS));
      const matSlaDueMs = matBaseMs + MATERIAL_SLA_DAYS * DAY_MS;
      const maxVendorEdMs = placedPendingMats
        .map((m) => parseIsoMidnightMs(m.ed))
        .filter((ms) => Number.isFinite(ms))
        .reduce((mx, ms) => Math.max(mx, ms), 0);

      const expectedMatReadyMs = Math.max(today, matSlaDueMs, maxVendorEdMs);
      expectedMs = expectedMatReadyMs + PRODUCTION_SLA_DAYS * DAY_MS;

      const overSlaDays = Math.max(0, Math.round((today - matSlaDueMs) / DAY_MS));
      const vendorPushDays =
        maxVendorEdMs > matSlaDueMs ? Math.round((maxVendorEdMs - matSlaDueMs) / DAY_MS) : 0;
      stageDelayDays = Math.max(overSlaDays, vendorPushDays);

      if (overSlaDays > 0) {
        reason = `Material pending ${stageElapsedDays}d (approx ${MATERIAL_SLA_DAYS}d target)`;
      } else if (vendorPushDays > 0) {
        reason = `Vendor expected delivery adds +${vendorPushDays}d beyond ${MATERIAL_SLA_DAYS}d`;
      } else if (Number.isFinite(currentMs) && expectedMs > currentMs) {
        reason = `Previous stage delay + ${MATERIAL_SLA_DAYS}d material & ${PRODUCTION_SLA_DAYS}d production`;
      }
    } else {
      stageLabel = 'Production & Packing';
      stageMaxDays = PRODUCTION_SLA_DAYS;
      stageElapsedDays = 0;
      expectedMs = Math.max(today, stage2StartMs) + PRODUCTION_SLA_DAYS * DAY_MS;
      if (Number.isFinite(currentMs) && expectedMs > currentMs) {
        reason = `Needs ${PRODUCTION_SLA_DAYS}d for production & packing`;
      }
    }
  } else if (o.stage === 3 || o.stage === 4) {
    stageLabel = 'Production & Packing';
    stageMaxDays = PRODUCTION_SLA_DAYS;
    const prodStartMs =
      findStageEnteredMidnightMs(o, 3) ??
      findStageEnteredMidnightMs(o, 4) ??
      orderStartMs + (noDesignStage ? MATERIAL_SLA_DAYS : DESIGN_SLA_DAYS + MATERIAL_SLA_DAYS) * DAY_MS;
    stageElapsedDays = Math.max(0, Math.round((today - prodStartMs) / DAY_MS));
    const prodSlaDueMs = prodStartMs + PRODUCTION_SLA_DAYS * DAY_MS;
    stageDelayDays = Math.max(0, Math.round((today - prodSlaDueMs) / DAY_MS));
    expectedMs = Math.max(today, prodSlaDueMs);
    if (stageDelayDays > 0) {
      reason = `Production & packing delayed by ${stageDelayDays}d (max ${PRODUCTION_SLA_DAYS}d)`;
    } else if (Number.isFinite(currentMs) && expectedMs > currentMs) {
      reason = `Earlier delay + ${PRODUCTION_SLA_DAYS}d production & packing window`;
    }
  } else {
    stageLabel = 'Ready to Dispatch';
    stageMaxDays = 0;
    const rtdStartMs = findStageEnteredMidnightMs(o, 5) ?? today;
    stageElapsedDays = Math.max(0, Math.round((today - rtdStartMs) / DAY_MS));
    expectedMs = Math.max(today, rtdStartMs);
    stageDelayDays = Number.isFinite(currentMs) ? Math.max(0, Math.round((today - currentMs) / DAY_MS)) : 0;
    if (stageDelayDays > 0) {
      reason = `Ready to dispatch — ${stageDelayDays}d past committed date`;
    }
  }

  const expectedDate = isoDate(expectedMs);
  const increaseDays = Number.isFinite(currentMs)
    ? Math.max(0, Math.round((expectedMs - currentMs) / DAY_MS))
    : 0;
  const isDelayedVsCurrent = increaseDays > 0;
  if (isDelayedVsCurrent && !reason) {
    reason = `${stageLabel} timeline pushes dispatch by +${increaseDays}d`;
  }

  return {
    expectedDate,
    currentDate: o.d,
    isDelayedVsCurrent,
    increaseDays,
    stageLabel,
    stageElapsedDays,
    stageMaxDays,
    stageDelayDays,
    reason,
  };
}

export function getItemStatusText(o: OrderItem): string {
  if (o.cancel) {
    const base = getStageStatusWithoutCancel(o);
    return `Cancelled at ${base}`;
  }
  return getStageStatusWithoutCancel(o);
}

function getStageStatusWithoutCancel(o: OrderItem): string {
  if (o.rep && o.stage === 1) return 'Repeat: Material Check & Order';
  if (o.stage === 2) {
    if (isMaterialsComplete(o)) return 'Materials Ready';
    if (hasPendingMaterialCheck(o)) {
      const { toCheck } = getMaterialCheckSummary(o);
      return toCheck > 0 ? `Material Check (${toCheck} pending)` : 'Material Check & Order';
    }
    const miss = getMissingMaterials(o);
    return miss.length ? `Waiting: ${miss.join(' + ')}` : 'Waiting for Material';
  }
  return STAGES[o.stage] || 'Unknown';
}

export function getPendingActionText(o: OrderItem): string {
  if (o.cancel) return '—';
  if (o.rep && o.stage === 1) return 'Check stock & place order';
  if (o.stage === 2) {
    if (isMaterialsComplete(o)) return 'Move to Ready for Production';
    if (hasPendingMaterialCheck(o)) {
      const toOrder = (Object.keys(o.mat || {}) as MaterialKey[])
        .filter((k) => (o.mat?.[k] || []).some((m) => m.pendingOrder))
        .map((k) => getMaterialDisplayName(o, k));
      return toOrder.length ? `Check & order: ${toOrder.join(', ')}` : 'Check stock & place order';
    }
    return `Waiting from vendor: ${getMissingMaterials(o).join(' + ')}`;
  }
  return (
    [
      'Start design',
      'Upload final design',
      'Check & order materials',
      'Start production',
      'Finish production',
      'Dispatch',
      'Completed',
    ][o.stage] || '—'
  );
}

export function getNextStepGuidance(o: OrderItem): string {
  const miss = getMissingMaterials(o);
  if (o.rep && o.stage === 1) {
    return 'Repeat item — upload or verify the product image to move straight to Material Check & Order.';
  }
  if (o.stage <= 1) {
    return 'Upload the Final Design Artwork below — this item will move automatically out of Designing into Material Check & Order.';
  }
  if (o.stage === 2) {
    const toPlace = (Object.keys(o.mat || {}) as MaterialKey[])
      .filter((k) => (o.mat?.[k] || []).some((m) => m.pendingOrder))
      .map((k) => getMaterialDisplayName(o, k));
    if (isMaterialsComplete(o)) {
      return 'All packing materials are ready. Move this item to Ready for Production.';
    }
    if (toPlace.length) {
      return `Enter available quantity below for ${toPlace.join(', ')}. The exact order quantity calculates automatically.`;
    }
    return `Waiting on vendor delivery for ${miss.join(', ')}. Record received qty inline or via Vendor Bill Entry once arrived.`;
  }
  if (o.stage === 3) return 'Materials are complete. Move to In Production when the batch begins.';
  if (o.stage === 4) return 'Currently on the production floor. Mark finished when ready for dispatch.';
  return 'Finished goods ready. Mark as Dispatched once handed over for delivery.';
}

export function maxProducibleQty(o: OrderItem): number {
  if (!o.mat) return 0;
  const keys = Object.keys(o.mat) as MaterialKey[];
  if (!keys.length) return 0;
  const sums = keys.map((k) =>
    (o.mat?.[k] || []).reduce((acc, m) => acc + getMaterialReceivedQty(m), 0)
  );
  return Math.min(...sums);
}

export function canProduceQty(o: OrderItem): number {
  return Math.min(o.qty, maxProducibleQty(o));
}

export interface BatchSuggestion {
  orderedQty: number;
  maxBatchQty: number;
  extraQty: number;
  shortQty: number;
  hasExtraBatch: boolean;
  limitingMaterials: string[];
  materialBreakdown: { key: MaterialKey; label: string; received: number }[];
  plannedBatchQty: number;
  hasCustomBatch: boolean;
}

export function getBatchSuggestion(o: OrderItem): BatchSuggestion {
  const orderedQty = o.qty || 0;
  const keys = ((Object.keys(o.mat || {}) as MaterialKey[]) || []).sort(
    (a, b) => getMaterialSortRank(a) - getMaterialSortRank(b)
  );
  const materialBreakdown = keys.map((k) => ({
    key: k,
    label: getMaterialDisplayName(o, k),
    received: (o.mat?.[k] || []).reduce((acc, m) => acc + getMaterialReceivedQty(m), 0),
  }));
  const maxBatchQty = materialBreakdown.length
    ? Math.min(...materialBreakdown.map((m) => m.received))
    : 0;
  const extraQty = Math.max(0, maxBatchQty - orderedQty);
  const shortQty = Math.max(0, orderedQty - maxBatchQty);
  const hasExtraBatch = maxBatchQty > orderedQty;
  const limitingMaterials = materialBreakdown
    .filter((m) => m.received === maxBatchQty)
    .map((m) => m.label);
  const plannedBatchQty = o.batchQty && o.batchQty > 0 ? o.batchQty : orderedQty;
  const hasCustomBatch = Boolean(o.batchQty && o.batchQty > 0 && o.batchQty !== orderedQty);

  return {
    orderedQty,
    maxBatchQty,
    extraQty,
    shortQty,
    hasExtraBatch,
    limitingMaterials,
    materialBreakdown,
    plannedBatchQty,
    hasCustomBatch,
  };
}

export function getPlannedBatchQty(o: OrderItem): number {
  return o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty || 0;
}

export function getFinalDispatchQty(o: OrderItem): number {
  return o.finalQty && o.finalQty > 0 ? o.finalQty : getPlannedBatchQty(o);
}

export function getProductionWastage(o: OrderItem): number {
  if (typeof o.prodWastage === 'number' && o.prodWastage >= 0) {
    return o.prodWastage;
  }
  if (o.finalQty && o.finalQty > 0) {
    return Math.max(0, getPlannedBatchQty(o) - o.finalQty);
  }
  return 0;
}

export function formatReadyBatchNote(o: OrderItem, verb = 'All materials ready'): string {
  const maxBatch = maxProducibleQty(o);
  if (maxBatch > o.qty) {
    return `${verb}. Ordered ${o.qty.toLocaleString()} pcs · Max batch possible: ${maxBatch.toLocaleString()} pcs (+${(maxBatch - o.qty).toLocaleString()} extra).`;
  }
  return `${verb}. Can produce ${Math.min(o.qty, maxBatch).toLocaleString()} of ${o.qty.toLocaleString()}.`;
}

export function getItemValue(o: OrderItem): number {
  return (o.qty || 0) * (o.rate || 0);
}

export function formatINR(amount: number | undefined, canViewValues: boolean): string {
  if (!canViewValues) return '••••';
  return '₹' + Math.round(amount || 0).toLocaleString('en-IN');
}

export function getOrderDateLabel(o: OrderItem): string {
  const t = o.tl?.[0]?.t;
  if (!t) return '—';
  return formatFullDate(t);
}

export function getMonthKey(o: OrderItem): string {
  const t = o.tl?.[0]?.t || Date.now();
  return isoDate(t).slice(0, 7);
}

export function formatMonthLabel(ym: string): string {
  const d = new Date(`${ym}-01T00:00:00`);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export interface TodayActionItem {
  item: OrderItem;
  action: string;
  urgency: PriorityLevel;
}

export function getTodayActionItems(orders: OrderItem[]): TodayActionItem[] {
  const list: TodayActionItem[] = [];
  for (const o of orders) {
    if (!isActiveItem(o)) continue;
    const d = daysUntilDispatch(o);
    const p = computePriority(o);
    let action: string | null = null;

    if (d < 0) action = 'Dispatch date missed — reschedule or expedite';
    else if (o.stage === 5) action = 'Ready to dispatch today';
    else if (o.stage === 3) action = 'Start production batch';
    else if (o.stage === 2 && !isMaterialsComplete(o) && (p === 'Critical' || p === 'High')) {
      action = `Vendor follow-up: ${getMissingMaterials(o).join(' + ')}`;
    } else if (o.stage === 1 && (p === 'Critical' || p === 'High' || getDesignDelayDays(o) > 0)) {
      action = o.rep ? 'Place repeat packing order' : 'Design approval pending';
    } else if (o.stage === 4 && d <= 7) {
      action = 'Finish production — dispatch due soon';
    }

    if (action) {
      list.push({ item: o, action, urgency: p });
    }
  }
  return list.sort((a, b) => PRIORITY_RANK[a.urgency] - PRIORITY_RANK[b.urgency] || daysUntilDispatch(a.item) - daysUntilDispatch(b.item));
}

export interface MaterialEntryRef {
  item: OrderItem;
  mat: MaterialOrder;
  index: number;
  key: MaterialKey;
}

export function collectMaterialEntries(
  orders: OrderItem[],
  filterKey: MaterialKey | 'l+s' | 'all' | 'std'
): MaterialEntryRef[] {
  const out: MaterialEntryRef[] = [];
  for (const item of orders) {
    if (!item.mat) continue;
    for (const k of Object.keys(item.mat) as MaterialKey[]) {
      const isStd = k === 'l' || k === 'o';
      if (filterKey === 'std' && !isStd) continue;
      if (filterKey === 'l+s' && k !== 'l' && k !== 's') continue;
      if (filterKey !== 'all' && filterKey !== 'std' && filterKey !== 'l+s' && filterKey !== k) {
        continue;
      }
      const list = item.mat[k] || [];
      list.forEach((mat, index) => {
        if (!mat.inv) {
          out.push({ item, mat, index, key: k });
        }
      });
    }
  }
  return out;
}

export function toTitleCase(val: string): string {
  return val
    .toLowerCase()
    .replace(/(^|[\s\-\/(])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
}

export function vendorSupplies(vendorMat: string | undefined, materialLabel: string): boolean {
  const parts = (vendorMat || '')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return true;
  const target = materialLabel.toLowerCase();
  const isStd = target === 'label' || target === 'outer';
  return parts.includes(target) || (isStd && parts.includes('both')) || (!isStd && parts.includes('other'));
}

export function getReceiptNote(m: MaterialOrder): string {
  const r = getMaterialReceivedQty(m);
  if (r > m.qty) return ` (+${(r - m.qty).toLocaleString()} extra)`;
  if (m.closed && r < m.qty) return ` (-${(m.qty - r).toLocaleString()} short, closed)`;
  return '';
}

export async function compressImageFile(
  file: File,
  maxDim = 760,
  targetLen = 95_000,
  maxLen = 145_000
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Invalid image file'));
    im.src = dataUrl;
  });

  let dim = maxDim;
  let result = '';
  for (const quality of [0.7, 0.58, 0.45, 0.35, 0.25]) {
    const scale = Math.min(1, dim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    result = canvas.toDataURL('image/jpeg', quality);
    if (result.length < targetLen) break;
    dim = Math.round(dim * 0.8);
  }

  if (result.length > maxLen) {
    throw new Error('Image is still too large after compression. Please pick a smaller image.');
  }
  return result;
}

export function buildDailyReportText(
  orders: OrderItem[],
  dateIso: string,
  scopeTitle?: string
): string {
  const activeOrDispatchedToday = orders.filter(
    (o) =>
      !o.cancel &&
      (o.stage < 6 || o.tl.some((t) => isoDate(t.t) === dateIso && t.to === STAGES[6]))
  );
  const byParty: Record<string, OrderItem[]> = {};
  for (const o of activeOrDispatchedToday) {
    (byParty[o.party] = byParty[o.party] || []).push(o);
  }

  const whenLabel =
    dateIso === isoDate(todayMidnightMs()) ? 'today' : `on ${formatShortDate(dateIso)}`;

  const headingSuffix = scopeTitle ? ` (${scopeTitle})` : '';
  const lines: string[] = [`*Dolgy Factory Daily Report${headingSuffix} — ${formatShortDate(dateIso)}*`];
  for (const party of Object.keys(byParty).sort()) {
    const list = byParty[party].sort(
      (a, b) => PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] || daysUntilDispatch(a) - daysUntilDispatch(b)
    );
    lines.push(`\n*${party}* (${list.length} ${list.length === 1 ? 'item' : 'items'})`);
    for (const o of list) {
      let summary = '';
      if (o.stage === 6) summary = 'Dispatched';
      else if (o.stage <= 1) summary = o.rep ? 'Repeat: Place packing order' : 'Design pending';
      else if (o.stage === 2) {
        const parts: string[] = [];
        for (const k of Object.keys(o.mat || {}) as MaterialKey[]) {
          const name = getMaterialDisplayName(o, k);
          for (const m of o.mat?.[k] || []) {
            const recOnDate = (m.rc || [])
              .filter((r) => isoDate(r.t) === dateIso)
              .reduce((s, r) => s + r.q, 0);
            if (m.pendingOrder) parts.push(`${name} order pending`);
            else if (m.inv) parts.push(`${name} from inventory`);
            else if (getMaterialPendingQty(m) > 0) {
              parts.push(
                `${recOnDate ? `${name} received ${whenLabel} (${recOnDate.toLocaleString()}), ` : ''}${name} pending (${getMaterialPendingQty(m).toLocaleString()})`
              );
            } else {
              parts.push(`${name}${recOnDate ? ` received ${whenLabel} (${recOnDate.toLocaleString()})` : ' received'}`);
            }
          }
        }
        summary = parts.join(' | ') || 'Packing order pending';
      } else {
        summary = STAGES[o.stage];
      }
      const batchSug = getBatchSuggestion(o);
      const hasFinal = o.stage >= 5 && typeof o.finalQty === 'number' && o.finalQty > 0;
      const wastage = getProductionWastage(o);
      const qtyText = hasFinal
        ? `${o.qty.toLocaleString()} pcs${batchSug.hasCustomBatch ? `, Batch: ${batchSug.plannedBatchQty.toLocaleString()}` : ''}, Final: ${o.finalQty!.toLocaleString()} pcs${wastage > 0 ? `, Wastage: ${wastage.toLocaleString()} pcs` : ''}`
        : batchSug.hasCustomBatch
          ? `${o.qty.toLocaleString()} pcs, Batch: ${batchSug.plannedBatchQty.toLocaleString()}`
          : o.stage === 3 && batchSug.hasExtraBatch
            ? `${o.qty.toLocaleString()} pcs, Max batch: ${batchSug.maxBatchQty.toLocaleString()}`
            : `${o.qty.toLocaleString()} pcs`;
      lines.push(`• ${o.product} (${qtyText}): ${summary}`);
    }
  }
  return lines.join('\n');
}

export const PACKING_MATERIAL_GROUPS: {
  id: 'l+s' | 'o' | 'i' | 'b' | 'c' | 't' | 'j';
  label: string;
  shortLabel: string;
  keys: MaterialKey[];
}[] = [
  { id: 'l+s', label: 'Label (incl. Sleeve)', shortLabel: 'Label', keys: ['l', 's'] },
  { id: 'o', label: 'Outer', shortLabel: 'Outer', keys: ['o'] },
  { id: 'i', label: 'Inner', shortLabel: 'Inner', keys: ['i'] },
  { id: 'b', label: 'Bottle', shortLabel: 'Bottle', keys: ['b'] },
  { id: 'c', label: 'Cap', shortLabel: 'Cap', keys: ['c'] },
  { id: 't', label: 'Tube', shortLabel: 'Tube', keys: ['t'] },
  { id: 'j', label: 'Jar', shortLabel: 'Jar', keys: ['j'] },
];

export function getMaterialSortRank(k: MaterialKey): number {
  const idx = PACKING_MATERIAL_GROUPS.findIndex((g) => g.keys.includes(k));
  return idx === -1 ? 99 : idx;
}

export function getItemMaterialSortRank(o: OrderItem): number {
  const pendingIdx = PACKING_MATERIAL_GROUPS.findIndex((g) =>
    g.keys.some((k) => isMaterialKeyPending(o, k))
  );
  if (pendingIdx !== -1) return pendingIdx;
  const anyIdx = PACKING_MATERIAL_GROUPS.findIndex((g) =>
    g.keys.some((k) => (o.mat?.[k]?.length || 0) > 0)
  );
  return anyIdx === -1 ? 99 : anyIdx;
}

export function getPackingStockId(productName: string): string {
  const normalized = (productName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug =
    normalized
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'item';
  return `stk_${slug}_${(hash >>> 0).toString(36)}`;
}

export function getProductMediaId(productName: string): string {
  const normalized = productName.trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug =
    normalized
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'item';
  return `pm_${slug}_${(hash >>> 0).toString(36)}`;
}

export function getMaterialPhotoId(productName: string, key: MaterialKey): string {
  const normalized = productName.trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug =
    normalized
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 56) || 'item';
  return `mp_${key}_${slug}_${(hash >>> 0).toString(36)}`;
}

export function getContainerStockId(category: ContainerCategory, name: string): string {
  const normalized = `${category}:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 56) || 'item';
  return `cnt_${category}_${slug}_${(hash >>> 0).toString(36)}`;
}

export function isContainerCategory(key: MaterialKey | string): key is ContainerCategory {
  return key === 'b' || key === 'c' || key === 't' || key === 'j';
}

export function getProductContainerField(
  category: ContainerCategory
): 'bottleId' | 'capId' | 'tubeId' | 'jarId' {
  if (category === 'b') return 'bottleId';
  if (category === 'c') return 'capId';
  if (category === 't') return 'tubeId';
  return 'jarId';
}

export function getProductLinkedContainerId(
  product: Pick<Product, 'bottleId' | 'capId' | 'tubeId' | 'jarId'> | undefined,
  category: ContainerCategory
): string {
  if (!product) return '';
  return product[getProductContainerField(category)] || '';
}

export function getContainerCategoryLabel(category: ContainerCategory): string {
  if (category === 'b') return 'Bottle';
  if (category === 'c') return 'Cap';
  if (category === 't') return 'Tube';
  return 'Jar';
}

export interface ContainerBookingRef {
  item: OrderItem;
  qty: number;
}

export interface ContainerAvailability {
  total: number;
  booked: number;
  free: number;
  shortfall: number;
  bookings: ContainerBookingRef[];
}

export function getContainerAvailability(
  container: Pick<ContainerStock, 'id' | 'category' | 'stock'>,
  orders: OrderItem[],
  products: Pick<Product, 'name' | 'bottleId' | 'capId' | 'tubeId' | 'jarId'>[],
  excludeOrderItemId?: string
): ContainerAvailability {
  const prodLinkByLower = new Map<string, string>();
  const field = getProductContainerField(container.category);
  for (const p of products) {
    const cid = p[field];
    if (cid) {
      prodLinkByLower.set((p.name || '').trim().toLowerCase(), cid);
    }
  }

  let booked = 0;
  const bookings: ContainerBookingRef[] = [];

  for (const o of orders) {
    if (!isActiveItem(o)) continue;
    if (excludeOrderItemId && o.id === excludeOrderItemId) continue;

    const entries = o.mat?.[container.category];
    const explicitMat = entries?.find((m) => m.containerId);
    let matches = false;

    if (explicitMat) {
      matches = explicitMat.containerId === container.id;
    } else if (entries && entries.length > 0) {
      matches = prodLinkByLower.get((o.product || '').trim().toLowerCase()) === container.id;
    } else if (o[container.category]) {
      matches = prodLinkByLower.get((o.product || '').trim().toLowerCase()) === container.id;
    }

    if (matches) {
      const needQty = o.batchQty && o.batchQty > 0 ? o.batchQty : o.qty || 0;
      if (needQty > 0) {
        booked += needQty;
        bookings.push({ item: o, qty: needQty });
      }
    }
  }

  const total = Math.max(0, Math.round(container.stock || 0));
  const free = Math.max(0, total - booked);
  const shortfall = Math.max(0, booked - total);
  return { total, booked, free, shortfall, bookings };
}

export { MATERIAL_TYPES };
