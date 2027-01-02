import { MaterialKey, MaterialOrder, OrderItem, STAGES } from '../types/factory';
import {
  daysUntilDispatch,
  formatINR,
  formatShortDate,
  formatTime,
  getItemValue,
  getMaterialDisplayName,
  getMaterialPendingQty,
} from './factoryLogic';

/** Normalize Indian phone numbers to digits for wa.me links */
export function normalizeWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppHref(message: string, phone?: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildPublicTrackingUrl(trackingId: string): string {
  if (typeof window === 'undefined') return `/?track=${encodeURIComponent(trackingId)}`;
  return `${window.location.origin}/?track=${encodeURIComponent(trackingId)}`;
}

function findStageTimestamp(item: OrderItem, stageIndices: number[]): number | null {
  const names = new Set(stageIndices.map((idx) => STAGES[idx]).filter(Boolean));
  const hit = [...(item.tl || [])]
    .sort((a, b) => a.t - b.t)
    .find((ev) => names.has(ev.to as (typeof STAGES)[number]));
  return hit ? hit.t : null;
}

export function getClientSafeMaterialBreakdown(item: OrderItem): {
  total: number;
  ready: number;
  waiting: number;
  toCheck: number;
  pendingNames: string[];
  readyNames: string[];
  summary: string;
} {
  let total = 0;
  let ready = 0;
  let waiting = 0;
  let toCheck = 0;
  const pendingNames: string[] = [];
  const readyNames: string[] = [];

  for (const k of Object.keys(item.mat || {}) as MaterialKey[]) {
    const label = getMaterialDisplayName(item, k);
    for (const m of item.mat?.[k] || []) {
      if (m.closed) continue;
      total += 1;
      if (m.pendingOrder) {
        toCheck += 1;
        pendingNames.push(label);
      } else if (getMaterialPendingQty(m) > 0) {
        waiting += 1;
        pendingNames.push(label);
      } else {
        ready += 1;
        readyNames.push(label);
      }
    }
  }

  if (total === 0) {
    return {
      total,
      ready,
      waiting,
      toCheck,
      pendingNames,
      readyNames,
      summary: item.stage >= 3 ? 'All ready' : 'Pending verification',
    };
  }
  const parts: string[] = [];
  if (ready > 0) parts.push(`${ready}/${total} ready`);
  if (waiting > 0) parts.push(`${waiting} in progress`);
  if (toCheck > 0) parts.push(`${toCheck} under check`);
  return {
    total,
    ready,
    waiting,
    toCheck,
    pendingNames: [...new Set(pendingNames)],
    readyNames: [...new Set(readyNames)],
    summary: parts.join(' · '),
  };
}

function buildProgressBar(stage: number): string {
  const clamped = Math.max(0, Math.min(6, stage));
  const pct = Math.round(((clamped + 1) / 7) * 100);
  const filled = Math.round((pct / 100) * 10);
  const bar = `${'▓'.repeat(filled)}${'░'.repeat(10 - filled)}`;
  return `${bar} ${clamped === 6 ? '100%' : `${pct}%`}`;
}

export interface TrackingStep {
  label: string;
  state: 'done' | 'active' | 'pending';
  date?: string;
  detail?: string;
}

export function getOrderTrackingSteps(item: OrderItem): TrackingStep[] {
  const matInfo = getClientSafeMaterialBreakdown(item);
  const orderDateTs = item.tl?.[0]?.t || null;
  const designTs = findStageTimestamp(item, [1]);
  const matStartTs = findStageTimestamp(item, [2]);
  const readyProdTs = findStageTimestamp(item, [3]);
  const inProdTs = findStageTimestamp(item, [4]);
  const readyShipTs = findStageTimestamp(item, [5]);
  const dispatchedTs = findStageTimestamp(item, [6]);

  const matDetail =
    item.stage >= 3
      ? matInfo.total > 0
        ? `All ${matInfo.total} item(s) ready`
        : 'Confirmed ready'
      : item.stage === 2
        ? [
            matInfo.summary,
            matInfo.pendingNames.length > 0
              ? `Awaiting: ${matInfo.pendingNames.join(', ')}`
              : '',
          ]
            .filter(Boolean)
            .join(' — ')
        : undefined;

  const dispatchDetailsParts = [
    item.transportName ? `Via ${item.transportName}` : '',
    item.lrNo ? `LR: ${item.lrNo}` : '',
    item.invoiceNo ? `Inv: ${item.invoiceNo}` : '',
  ].filter(Boolean);

  return [
    {
      label: 'Order Confirmed',
      state: 'done',
      date: orderDateTs ? formatShortDate(orderDateTs) : undefined,
    },
    {
      label: item.rep ? 'Artwork (Repeat Order)' : 'Design & Artwork',
      state: item.stage >= 2 ? 'done' : item.stage === 1 ? 'active' : 'pending',
      date:
        item.stage >= 2
          ? matStartTs
            ? formatShortDate(matStartTs)
            : undefined
          : designTs
            ? formatShortDate(designTs)
            : undefined,
      detail: item.rep
        ? 'Approved artwork reused'
        : item.stage === 1
          ? 'Artwork in progress / awaiting final approval'
          : item.stage >= 2
            ? 'Final artwork approved'
            : undefined,
    },
    {
      label: 'Packing Materials',
      state: item.stage >= 3 ? 'done' : item.stage === 2 ? 'active' : 'pending',
      date:
        item.stage >= 3
          ? readyProdTs
            ? formatShortDate(readyProdTs)
            : undefined
          : matStartTs
            ? formatShortDate(matStartTs)
            : undefined,
      detail: matDetail,
    },
    {
      label: 'Production',
      state: item.stage >= 5 ? 'done' : item.stage === 3 || item.stage === 4 ? 'active' : 'pending',
      date: inProdTs ? formatShortDate(inProdTs) : readyProdTs ? formatShortDate(readyProdTs) : undefined,
      detail:
        item.stage === 3
          ? 'Scheduled to start manufacturing'
          : item.stage === 4
            ? 'Manufacturing in progress'
            : item.stage >= 5
              ? 'Manufacturing completed'
              : undefined,
    },
    {
      label: 'Quality Check & Ready',
      state: item.stage >= 6 ? 'done' : item.stage === 5 ? 'active' : 'pending',
      date: readyShipTs ? formatShortDate(readyShipTs) : undefined,
      detail:
        item.stage >= 5
          ? item.finalQty
            ? `Ready qty: ${item.finalQty.toLocaleString('en-IN')} pcs`
            : 'Packed and ready for dispatch'
          : undefined,
    },
    {
      label: 'Dispatched',
      state: item.stage === 6 ? 'done' : 'pending',
      date: dispatchedTs ? formatShortDate(dispatchedTs) : undefined,
      detail:
        item.stage === 6
          ? dispatchDetailsParts.length > 0
            ? dispatchDetailsParts.join(' · ')
            : 'Order dispatched from factory'
          : undefined,
    },
  ];
}

export function formatOrderStatusMessage(
  item: OrderItem,
  includeValue = false,
  trackingUrl?: string
): string {
  if (item.cancel) {
    const cancelEv = [...(item.tl || [])].reverse().find((ev) => /cancel/i.test(ev.act || ev.to));
    return [
      `*ORDER TRACKING UPDATE*`,
      `Status: *Cancelled*`,
      ``,
      `Order ID: *${item.ord}*`,
      `Party: ${item.party}`,
      `Product: ${item.product}${item.pack ? ` (${item.pack})` : ''}`,
      `Quantity: ${item.qty.toLocaleString('en-IN')} pcs`,
      cancelEv ? `Cancelled On: ${formatShortDate(cancelEv.t)}` : '',
      cancelEv?.note ? `Reason: ${cancelEv.note}` : '',
      ``,
      `Please reply if you would like to reorder or need assistance.`,
    ]
      .filter((line) => line !== undefined && line !== null)
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n')
      .trim();
  }

  const stageName = STAGES[item.stage] || 'In Progress';
  const dd = daysUntilDispatch(item);
  const steps = getOrderTrackingSteps(item);
  const dispatchedTs = findStageTimestamp(item, [6]);

  const dispatchLine =
    item.stage === 6
      ? `Dispatched On: *${dispatchedTs ? formatShortDate(dispatchedTs) : formatShortDate(item.d)}*`
      : item.d
        ? `Expected Dispatch: *${formatShortDate(item.d)}* (${
            dd < 0
              ? `${-dd} day${-dd === 1 ? '' : 's'} delayed`
              : dd === 0
                ? 'Scheduled today'
                : `in ${dd} day${dd === 1 ? '' : 's'}`
          })`
        : '';

  const trackingLines = steps.map((step) => {
    const icon = step.state === 'done' ? '✅' : step.state === 'active' ? '🔄' : '⏳';
    const datePart = step.date ? ` (${step.date})` : '';
    const line = `${icon} *${step.label}*${datePart}`;
    return step.detail ? `${line}\n   _${step.detail}_` : line;
  });

  const latestEv = [...(item.tl || [])].sort((a, b) => b.t - a.t)[0];
  const latestNote = latestEv
    ? [
        `*Latest Update:*`,
        `${formatShortDate(latestEv.t)}, ${formatTime(latestEv.t)} — ${latestEv.act || latestEv.to}`,
        latestEv.note ? `Note: ${latestEv.note}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const logisticsLines = [
    item.transportName ? `Transport: *${item.transportName}*` : '',
    item.lrNo ? `LR / Bilti No.: *${item.lrNo}*` : '',
    item.invoiceNo ? `Invoice No.: *${item.invoiceNo}*` : '',
    item.dispatchNote ? `Dispatch Note: ${item.dispatchNote}` : '',
  ].filter(Boolean);

  const sections: string[] = [];
  sections.push(
    [
      `*ORDER TRACKING UPDATE*`,
      `Order ID: *${item.ord}*`,
      `Party: ${item.party}`,
      `Product: *${item.product}*${item.pack ? ` (${item.pack})` : ''}`,
      item.brand ? `Brand: ${item.brand}` : '',
      `Quantity: ${item.qty.toLocaleString('en-IN')} pcs${
        item.stage >= 5 && item.finalQty && item.finalQty !== item.qty
          ? ` (Ready: ${item.finalQty.toLocaleString('en-IN')} pcs)`
          : ''
      }`,
      dispatchLine,
      includeValue ? `Order Value: ${formatINR(getItemValue(item), true)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  );

  if (logisticsLines.length > 0) {
    sections.push([`*Dispatch Details:*`, ...logisticsLines].join('\n'));
  }

  sections.push([`Current Stage: *${stageName}*`, buildProgressBar(item.stage)].join('\n'));

  sections.push([`*Tracking Details:*`, ...trackingLines].join('\n'));

  if (latestNote) sections.push(latestNote);
  if (item.delayWhy && item.stage < 6) {
    sections.push(`*Schedule Note:* ${item.delayWhy}`);
  }

  const resolvedUrl = trackingUrl || (item.trackingId ? buildPublicTrackingUrl(item.trackingId) : '');
  if (resolvedUrl) {
    sections.push(`*Live Tracking Link:*\n${resolvedUrl}`);
  }

  sections.push(`Please reply on this message if you need any further update.`);

  return sections.join('\n\n');
}

export function formatPartyCombinedTrackingMessage(
  partyName: string,
  items: OrderItem[]
): string {
  const active = items.filter((o) => !o.cancel && o.stage < 6);
  const readyCount = active.filter((o) => o.stage === 5).length;
  const prodCount = active.filter((o) => o.stage === 3 || o.stage === 4).length;
  const matCount = active.filter((o) => o.stage === 2).length;
  const designCount = active.filter((o) => o.stage <= 1).length;

  const summaryParts = [
    readyCount > 0 ? `${readyCount} Ready` : '',
    prodCount > 0 ? `${prodCount} In Production` : '',
    matCount > 0 ? `${matCount} Packing Materials` : '',
    designCount > 0 ? `${designCount} Design` : '',
  ].filter(Boolean);

  const lines: string[] = [
    `*ORDER STATUS SUMMARY — ${partyName}*`,
    `Active Items: *${active.length}*${summaryParts.length ? ` (${summaryParts.join(' · ')})` : ''}`,
    ``,
  ];

  const sorted = [...active].sort(
    (a, b) => daysUntilDispatch(a) - daysUntilDispatch(b) || a.product.localeCompare(b.product)
  );

  sorted.slice(0, 30).forEach((o, idx) => {
    const dd = daysUntilDispatch(o);
    const stageLabel = STAGES[o.stage] || 'In Progress';
    const pct = Math.round(((Math.max(0, Math.min(6, o.stage)) + 1) / 7) * 100);
    const matInfo = o.stage === 2 ? getClientSafeMaterialBreakdown(o) : null;
    const dueTxt = o.d
      ? dd < 0
        ? `${formatShortDate(o.d)} (${-dd}d delayed)`
        : dd === 0
          ? `${formatShortDate(o.d)} (Today)`
          : `${formatShortDate(o.d)} (${dd}d)`
      : '';
    lines.push(
      `${idx + 1}. *${o.product}*${o.pack ? ` (${o.pack})` : ''} — ${o.qty.toLocaleString('en-IN')} pcs`
    );
    lines.push(
      `   Stage: *${stageLabel}* (${pct}%)${dueTxt ? ` · Exp: ${dueTxt}` : ''}`
    );
    if (matInfo && matInfo.pendingNames.length > 0) {
      lines.push(`   _Awaiting: ${matInfo.pendingNames.join(', ')}_`);
    }
    if (o.delayWhy && o.stage < 6) {
      lines.push(`   _Note: ${o.delayWhy}_`);
    }
    if (o.trackingId) {
      lines.push(`   Track: ${buildPublicTrackingUrl(o.trackingId)}`);
    }
  });

  if (sorted.length > 30) {
    lines.push(`\n...and ${sorted.length - 30} more active item(s).`);
  }

  lines.push(`\nPlease reply if you need detailed tracking for any specific product.`);
  return lines.join('\n');
}

export function formatMorningDigestMessage(input: {
  dateLabel: string;
  scopeLabel: string;
  dueTodayCount: number;
  overdueCount: number;
  readyDispatchCount: number;
  matExpectedTodayCount: number;
  matOverdueCount: number;
  lowStockCount: number;
  topOverdue?: { product: string; party: string; daysLate: number }[];
  topLateVendors?: { vendor: string; count: number }[];
}): string {
  const lines = [
    `*MORNING FACTORY DIGEST — ${input.dateLabel}*`,
    `Scope: ${input.scopeLabel}`,
    ``,
    `🚚 Dispatches Due Today: *${input.dueTodayCount}*`,
    `⚠️ Overdue Dispatches: *${input.overdueCount}*`,
    `✅ Ready to Dispatch: *${input.readyDispatchCount}*`,
    `📦 Material Due Today: *${input.matExpectedTodayCount}*`,
    `⏳ Vendor Deliveries Late: *${input.matOverdueCount}*`,
    `🔻 Low Packing Stock SKUs: *${input.lowStockCount}*`,
  ];

  if (input.topOverdue && input.topOverdue.length > 0) {
    lines.push(``, `*Top Overdue Orders:*`);
    input.topOverdue.slice(0, 6).forEach((o, i) => {
      lines.push(`${i + 1}. ${o.product} (${o.party}) — ${o.daysLate}d late`);
    });
  }

  if (input.topLateVendors && input.topLateVendors.length > 0) {
    lines.push(``, `*Follow-up Vendors:*`);
    input.topLateVendors.slice(0, 6).forEach((v, i) => {
      lines.push(`${i + 1}. ${v.vendor} — ${v.count} overdue item(s)`);
    });
  }

  return lines.join('\n');
}

export function formatMaterialCheckMessage(item: OrderItem): string {
  const rows: { label: string; status: string }[] = [];
  for (const k of Object.keys(item.mat || {}) as MaterialKey[]) {
    const label = getMaterialDisplayName(item, k);
    for (const m of item.mat?.[k] || []) {
      if (m.closed) continue;
      if (m.pendingOrder) {
        rows.push({
          label,
          status: `Check stock (Need ${(item.qty || m.req).toLocaleString('en-IN')} pcs)`,
        });
      } else {
        const pending = getMaterialPendingQty(m);
        if (pending > 0) {
          rows.push({
            label,
            status: `Pending ${pending.toLocaleString('en-IN')} / ${m.qty.toLocaleString('en-IN')}${
              m.vendor ? ` (${m.vendor})` : ''
            }`,
          });
        }
      }
    }
  }

  const lines = [
    `*Packing Material Pending Summary*`,
    `Order: ${item.ord} | Party: ${item.party}`,
    `Product: ${item.product}${item.pack ? ` (${item.pack})` : ''} · ${item.qty.toLocaleString('en-IN')} pcs`,
    '',
  ];
  if (rows.length === 0) {
    lines.push('All packing materials are ready.');
  } else {
    rows.forEach((r, idx) => {
      lines.push(`${idx + 1}. ${r.label}: ${r.status}`);
    });
  }
  return lines.join('\n');
}

export function formatVendorMaterialOrderMessage(
  vendorName: string,
  entries: { item: OrderItem; matKey: MaterialKey; order: MaterialOrder }[]
): string {
  const lines = [
    `*Material Follow-Up — ${vendorName}*`,
    `Pending items: ${entries.length}`,
    '',
  ];
  entries.slice(0, 25).forEach(({ item, matKey, order }, idx) => {
    const pending = getMaterialPendingQty(order);
    const label = getMaterialDisplayName(item, matKey);
    const exp = order.ed ? ` (Exp: ${formatShortDate(order.ed)})` : '';
    lines.push(
      `${idx + 1}. ${item.product} — ${label} · Pending ${pending.toLocaleString('en-IN')} / ${order.qty.toLocaleString('en-IN')}${exp}`
    );
  });
  if (entries.length > 25) {
    lines.push(`...and ${entries.length - 25} more item(s).`);
  }
  return lines.join('\n');
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
