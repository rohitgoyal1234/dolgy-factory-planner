import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  MATERIAL_TYPES,
  MaterialKey,
  MaterialOrder,
  OrderItem,
  PackingStock,
} from '../types/factory';
import {
  formatFullDate,
  getMaterialDisplayName,
  getOrderDateLabel,
  isoDate,
  todayMidnightMs,
} from './factoryLogic';

export interface CheckSheetPdfItem {
  item: OrderItem;
  designPhoto?: string;
  packingStock?: PackingStock;
}

export interface PendingSheetRow {
  key: MaterialKey;
  label: string;
  existing?: MaterialOrder;
}

const DEFAULT_SHEET_KEYS: MaterialKey[] = ['l', 'o', 'b', 'c', 't'];

function sanitizeFilePart(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 44) || 'Product'
  );
}

function pdfDate(input: string | number | undefined): string {
  if (!input) return '-';
  const formatted = formatFullDate(input);
  return formatted === '—' ? '-' : formatted;
}

/**
 * Safely converts any data URL (including WebP) into a clean JPEG data URL with dimensions
 * so jsPDF always renders crisp product images without format errors.
 */
async function prepareImageForPdf(
  src: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.9), width: cw, height: ch });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Returns ONLY pending packing material rows for the physical check PDF.
 * - Already ordered items (PO placed / Own Stock / closed) are NEVER included.
 * - Deleted/unassigned items are excluded once the product has any tracked material entry.
 * - Untouched products with zero material entries fall back to Label, Outer, Bottle, Cap, Tube.
 */
export function getPendingSheetRows(item: OrderItem): PendingSheetRow[] {
  const matObj = item.mat || {};
  const allEntries = Object.values(matObj).flatMap((arr) => arr || []);
  const hasAnyMatEntry = allEntries.length > 0;

  if (hasAnyMatEntry) {
    const orderedKeys: MaterialKey[] = [
      ...DEFAULT_SHEET_KEYS,
      ...(Object.keys(matObj) as MaterialKey[]).filter((k) => !DEFAULT_SHEET_KEYS.includes(k)),
    ];
    const rows: PendingSheetRow[] = [];
    for (const key of orderedKeys) {
      const pendingList = (matObj[key] || []).filter((entry) => Boolean(entry.pendingOrder));
      for (const entry of pendingList) {
        rows.push({
          key,
          label: getMaterialDisplayName(item, key),
          existing: entry,
        });
      }
    }
    return rows;
  }

  return DEFAULT_SHEET_KEYS.map((key) => ({
    key,
    label:
      MATERIAL_TYPES.find((m) => m.key === key)?.label ||
      key.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
  }));
}

export async function generatePackingCheckPdf(
  entries: CheckSheetPdfItem[],
  options?: { title?: string; scopeLabel?: string }
): Promise<{ fileName: string; pages: number }> {
  const pendingSheets = entries
    .map((entry) => ({
      ...entry,
      rows: getPendingSheetRows(entry.item),
    }))
    .filter((entry) => entry.rows.length > 0);

  if (!pendingSheets.length) {
    throw new Error('No pending packing materials to print. Already ordered items are excluded.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm
  const todayIso = isoDate(todayMidnightMs());

  for (let idx = 0; idx < pendingSheets.length; idx++) {
    if (idx > 0) doc.addPage();

    const { item, designPhoto, rows } = pendingSheets[idx];
    const orderDateText = getOrderDateLabel(item);
    const dispatchDateText = pdfDate(item.d);

    // 1. Clean Top Header Bar
    doc.setFillColor(15, 23, 42); // slate-900
    doc.roundedRect(margin, 10, contentWidth, 16, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('PACKING MATERIAL CHECK SHEET', margin + 5, 17);

    // Right-side "PENDING ONLY" pill inside header
    doc.setFillColor(245, 158, 11); // amber-500
    doc.roundedRect(margin + contentWidth - 36, 13, 31, 6.2, 1.2, 1.2, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text('PENDING ONLY', margin + contentWidth - 20.5, 17.2, { align: 'center' });

    doc.setTextColor(203, 213, 225);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const subParts = [
      options?.scopeLabel || '',
      `Date: ${pdfDate(todayIso)}`,
      `Sheet ${idx + 1} of ${pendingSheets.length}`,
    ].filter(Boolean);
    doc.text(subParts.join('   |   '), margin + 5, 22.8);

    // 2. Product Identity + Prominent Order Qty Box
    const infoTop = 30;
    const infoHeight = 26;
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, infoTop, contentWidth, infoHeight, 2, 2, 'FD');

    const qtyBoxW = 43;
    doc.setFillColor(224, 242, 254); // sky-100
    doc.setDrawColor(125, 211, 252);
    doc.roundedRect(margin + contentWidth - qtyBoxW - 3, infoTop + 3, qtyBoxW, infoHeight - 6, 1.5, 1.5, 'FD');

    doc.setTextColor(3, 105, 161);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('ORDER QTY', margin + contentWidth - qtyBoxW / 2 - 3, infoTop + 9.2, { align: 'center' });
    doc.setTextColor(12, 74, 110);
    doc.setFontSize(15);
    doc.text(`${item.qty.toLocaleString()} pcs`, margin + contentWidth - qtyBoxW / 2 - 3, infoTop + 18, {
      align: 'center',
    });

    const maxTextW = contentWidth - qtyBoxW - 12;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    const productLines = doc.splitTextToSize(item.product, maxTextW);
    doc.text(productLines[0] || item.product, margin + 5, infoTop + 8.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const partyLine = [item.party, item.brand ? `Brand: ${item.brand}` : '', item.sec ? `Sec: ${item.sec}` : '']
      .filter(Boolean)
      .join('   ·   ');
    doc.text(doc.splitTextToSize(partyLine, maxTextW)[0] || '', margin + 5, infoTop + 15);

    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const metaLine = [
      `Order: ${item.id}`,
      `Ordered: ${orderDateText}`,
      `Dispatch: ${dispatchDateText}`,
      item.pack ? `Pack: ${item.pack}` : '',
    ]
      .filter(Boolean)
      .join('   |   ');
    doc.text(doc.splitTextToSize(metaLine, maxTextW)[0] || '', margin + 5, infoTop + 21.2);

    // 3. BIG Product Design Image Box (Main Visual Reference for Employee)
    const imgBoxTop = 60;
    const imgBoxHeight = rows.length <= 4 ? 118 : rows.length === 5 ? 108 : 94;
    doc.setDrawColor(148, 163, 184);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, imgBoxTop, contentWidth, imgBoxHeight, 2, 2, 'FD');

    const prepared = designPhoto ? await prepareImageForPdf(designPhoto) : null;
    if (prepared) {
      const innerPad = 4;
      const maxW = contentWidth - innerPad * 2;
      const maxH = imgBoxHeight - innerPad * 2 - 4;
      const ratio = Math.min(maxW / prepared.width, maxH / prepared.height);
      const drawW = prepared.width * ratio;
      const drawH = prepared.height * ratio;
      const drawX = margin + (contentWidth - drawW) / 2;
      const drawY = imgBoxTop + innerPad + (maxH - drawH) / 2;
      doc.addImage(prepared.dataUrl, 'JPEG', drawX, drawY, drawW, drawH);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(148, 163, 184);
      doc.text('PRODUCT DESIGN REFERENCE IMAGE', pageWidth / 2, imgBoxTop + imgBoxHeight - 2, {
        align: 'center',
      });
    } else {
      doc.setTextColor(148, 163, 184);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('Product Design Image Not Added', pageWidth / 2, imgBoxTop + imgBoxHeight / 2 - 2, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text('Match product by Name, Party & Pack details above', pageWidth / 2, imgBoxTop + imgBoxHeight / 2 + 5, {
        align: 'center',
      });
    }

    // 4. Pending Packing Material Checklist Table (Roomy for Pen Writing)
    const tableTop = imgBoxTop + imgBoxHeight + 7;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      `PENDING ITEMS TO CHECK (${rows.length} item${rows.length === 1 ? '' : 's'})`,
      margin,
      tableTop
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text('Write exact counted qty with pen', margin + contentWidth, tableTop, { align: 'right' });

    const bodyRows = rows.map(({ label, existing }) => {
      const hasRack = typeof existing?.rackQty === 'number';
      const prefilledAvail = hasRack ? existing!.rackQty!.toLocaleString() : '';
      return [label, prefilledAvail];
    });

    const minRowHeight = rows.length <= 4 ? 16 : rows.length === 5 ? 14 : 12;

    autoTable(doc, {
      startY: tableTop + 3,
      margin: { left: margin, right: margin },
      head: [['Packing Material', 'Available Qty']],
      body: bodyRows,
      theme: 'grid',
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontSize: 10,
        fontStyle: 'bold',
        halign: 'center',
        cellPadding: 3.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      bodyStyles: {
        fontSize: 11,
        textColor: [15, 23, 42],
        minCellHeight: minRowHeight,
        valign: 'middle',
        lineColor: [148, 163, 184],
        lineWidth: 0.4,
        cellPadding: { top: 3, bottom: 3, left: 5, right: 5 },
      },
      columnStyles: {
        0: { fontStyle: 'bold', halign: 'left', cellWidth: 96 },
        1: { halign: 'center', cellWidth: 90 },
      },
    });

    // 5. General Note Box + Employee Sign-off Footer
    const tableEndY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 245;
    const notesTop = tableEndY + 5;
    const signY = pageHeight - 12;
    const maxNotesH = signY - 9 - notesTop;
    if (maxNotesH >= 12) {
      const notesH = Math.min(20, maxNotesH);
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, notesTop, contentWidth, notesH, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      doc.text('Extra Notes / Any Damage / Size Mismatch:', margin + 3.5, notesTop + 5);
    }

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.line(margin, signY - 6, margin + contentWidth, signY - 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Checked By: __________________________', margin, signY);
    doc.text('Date / Time: ___________________', margin + 78, signY);
    doc.text('Sign: ___________________', margin + 139, signY);
  }

  const baseName =
    pendingSheets.length === 1
      ? `Packing_Check_${sanitizeFilePart(pendingSheets[0].item.product)}`
      : `Packing_Check_Sheet_${sanitizeFilePart(options?.title || 'Batch')}_${pendingSheets.length}items`;
  const fileName = `${baseName}_${todayIso}.pdf`;
  doc.save(fileName);
  return { fileName, pages: pendingSheets.length };
}
