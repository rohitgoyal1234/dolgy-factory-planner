import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MaterialKey, Vendor } from '../types/factory';
import {
  MaterialEntryRef,
  formatFullDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  isMaterialOverdue,
  isoDate,
  todayMidnightMs,
} from './factoryLogic';

export interface VendorPdfOptions {
  materialFilter: MaterialKey | 'all';
  title: string;
  entries: MaterialEntryRef[];
  vendorName?: string; // empty/undefined => All Vendors
  vendorInfo?: Vendor;
  overdueOnly?: boolean;
  scopeLabel?: string;
}

function pdfDate(input: string | number | undefined): string {
  if (!input) return '-';
  const formatted = formatFullDate(input);
  return formatted === '—' ? '-' : formatted;
}

function sanitizeFilePart(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'List'
  );
}

export function generateVendorPendingPdf({
  materialFilter,
  title,
  entries,
  vendorName,
  vendorInfo,
  overdueOnly = false,
  scopeLabel,
}: VendorPdfOptions): { fileName: string; count: number; totalPending: number } {
  const scoped = entries
    .filter((e) => {
      if (e.mat.pendingOrder) return false;
      const pnd = getMaterialPendingQty(e.mat);
      if (pnd <= 0) return false;
      if (vendorName && e.mat.vendor !== vendorName) return false;
      if (overdueOnly && !isMaterialOverdue(e.mat)) return false;
      return true;
    })
    .sort((a, b) => {
      if (!vendorName) {
        const vCmp = a.mat.vendor.localeCompare(b.mat.vendor);
        if (vCmp !== 0) return vCmp;
      }
      return (
        (a.mat.od || '').localeCompare(b.mat.od || '') ||
        (a.mat.ed || '').localeCompare(b.mat.ed || '') ||
        a.item.product.localeCompare(b.item.product)
      );
    });

  if (scoped.length === 0) {
    throw new Error('No pending vendor items match the selected options.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;
  const todayIso = isoDate(todayMidnightMs());

  const totalOrdered = scoped.reduce((s, e) => s + (e.mat.qty || 0), 0);
  const totalReceived = scoped.reduce((s, e) => s + getMaterialReceivedQty(e.mat), 0);
  const totalPending = scoped.reduce((s, e) => s + getMaterialPendingQty(e.mat), 0);

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 12, pageWidth - margin * 2, 16, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  const headingSuffix = overdueOnly ? ' (OVERDUE ONLY)' : '';
  doc.text(`DOLGY FACTORY - ${title.toUpperCase()}${headingSuffix}`, margin + 4, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const scopeText =
    materialFilter === 'l'
      ? 'Material: Label & Sleeve'
      : materialFilter === 'all'
        ? 'Material: All Packing Materials'
        : `Material: ${title.replace(/\s*Pending$/i, '')}`;
  const workspaceText = scopeLabel ? `  |  Scope: ${scopeLabel}` : '';
  doc.text(`${scopeText}${workspaceText}  |  Generated: ${pdfDate(todayIso)}`, margin + 4, 24.5);

  // Vendor & Summary Box
  const boxY = 31;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, boxY, pageWidth - margin * 2, 16, 1.5, 1.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    vendorName ? `To Vendor: ${vendorName}` : 'Vendors: All Vendors (Pending List)',
    margin + 3.5,
    boxY + 6
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const contactParts: string[] = [];
  if (vendorInfo?.person) contactParts.push(`Attn: ${vendorInfo.person}`);
  if (vendorInfo?.mobile || vendorInfo?.wa) {
    contactParts.push(`Mob: ${vendorInfo.mobile || vendorInfo.wa}`);
  }
  if (vendorInfo?.city) contactParts.push(vendorInfo.city);
  doc.text(
    contactParts.length > 0
      ? contactParts.join('  |  ')
      : 'Please share delivery update for the pending items below.',
    margin + 3.5,
    boxY + 12
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Pending Items: ${scoped.length}   |   Total Pending Qty: ${totalPending.toLocaleString()} pcs`,
    pageWidth - margin - 3.5,
    boxY + 9.5,
    { align: 'right' }
  );

  const isSingleVendor = Boolean(vendorName);

  const head = isSingleVendor
    ? [['#', 'Order Date', 'Product / Packing', 'Material', 'Ordered', 'Received', 'Pending', 'Expected Date']]
    : [['#', 'Order Date', 'Vendor', 'Product / Packing', 'Material', 'Ordered', 'Received', 'Pending', 'Expected Date']];

  const body = scoped.map((entry, idx) => {
    const { item, mat, key } = entry;
    const matName = getMaterialDisplayName(item, key);
    const rcv = getMaterialReceivedQty(mat);
    const pnd = getMaterialPendingQty(mat);
    const overdue = isMaterialOverdue(mat);
    const orderDateStr = mat.od
      ? pdfDate(mat.od)
      : item.tl?.[0]?.t
        ? pdfDate(item.tl[0].t)
        : '-';
    const expectedDateStr = mat.ed
      ? `${pdfDate(mat.ed)}${overdue ? '\n(Overdue)' : ''}`
      : '-';

    const productLines = [item.product];
    const subParts: string[] = [];
    if (item.pack) subParts.push(item.pack);
    subParts.push(`Ref: ${item.id}`);
    productLines.push(subParts.join(' | '));
    if (mat.rem?.trim()) {
      productLines.push(`Note: ${mat.rem.trim()}`);
    }

    if (isSingleVendor) {
      return [
        String(idx + 1),
        orderDateStr,
        productLines.join('\n'),
        matName,
        (mat.qty || 0).toLocaleString(),
        rcv.toLocaleString(),
        pnd.toLocaleString(),
        expectedDateStr,
      ];
    }
    return [
      String(idx + 1),
      orderDateStr,
      mat.vendor,
      productLines.join('\n'),
      matName,
      (mat.qty || 0).toLocaleString(),
      rcv.toLocaleString(),
      pnd.toLocaleString(),
      expectedDateStr,
    ];
  });

  const foot = isSingleVendor
    ? [[
        '',
        '',
        'TOTAL',
        '',
        totalOrdered.toLocaleString(),
        totalReceived.toLocaleString(),
        totalPending.toLocaleString(),
        '',
      ]]
    : [[
        '',
        '',
        '',
        'TOTAL',
        '',
        totalOrdered.toLocaleString(),
        totalReceived.toLocaleString(),
        totalPending.toLocaleString(),
        '',
      ]];

  autoTable(doc, {
    startY: 51,
    margin: { left: margin, right: margin, bottom: 16 },
    head,
    body,
    foot,
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [3, 105, 161],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: isSingleVendor
      ? {
          0: { halign: 'center', cellWidth: 9 },
          1: { cellWidth: 23 },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 19 },
          4: { halign: 'right', cellWidth: 18 },
          5: { halign: 'right', cellWidth: 18 },
          6: { halign: 'right', cellWidth: 20, fontStyle: 'bold' },
          7: { cellWidth: 25 },
        }
      : {
          0: { halign: 'center', cellWidth: 8 },
          1: { cellWidth: 22 },
          2: { cellWidth: 30 },
          3: { cellWidth: 'auto' },
          4: { cellWidth: 16 },
          5: { halign: 'right', cellWidth: 16 },
          6: { halign: 'right', cellWidth: 16 },
          7: { halign: 'right', cellWidth: 18, fontStyle: 'bold' },
          8: { cellWidth: 23 },
        },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const expCol = isSingleVendor ? 7 : 8;
        if (data.column.index === expCol && String(data.cell.raw || '').includes('(Overdue)')) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Dolgy Factory Planner - Vendor Pending List', margin, pageHeight - 8);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const scopePart = scopeLabel ? `_${sanitizeFilePart(scopeLabel)}` : '';
  const fileName = `${sanitizeFilePart(title)}${scopePart}_${sanitizeFilePart(
    vendorName || 'All_Vendors'
  )}_${todayIso}.pdf`;

  doc.save(fileName);
  return { fileName, count: scoped.length, totalPending };
}
