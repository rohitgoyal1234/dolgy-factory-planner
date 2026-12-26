import { MaterialKey, MaterialOrder, OrderItem, STAGES } from '../types/factory';
import {
  formatINR,
  formatShortDate,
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

export function formatOrderStatusMessage(item: OrderItem, includeValue = false): string {
  const stageName = STAGES[item.stage] || 'In Progress';
  const lines = [
    `*Order Status Update*`,
    `Order: ${item.ord}`,
    `Party: ${item.party}`,
    `Product: ${item.product}${item.pack ? ` (${item.pack})` : ''}`,
    `Quantity: ${item.qty.toLocaleString('en-IN')} pcs`,
    `Current Stage: ${stageName}`,
    item.d ? `Dispatch Date: ${formatShortDate(item.d)}` : '',
    includeValue ? `Order Value: ${formatINR(getItemValue(item), true)}` : '',
    item.delayWhy ? `Note: ${item.delayWhy}` : '',
  ].filter(Boolean);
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
          status: `Check stock (Need ${m.req.toLocaleString('en-IN')} pcs)`,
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
