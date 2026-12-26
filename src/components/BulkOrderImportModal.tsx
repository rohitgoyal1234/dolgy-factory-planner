import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { NewOrderItemInput, useFactory } from '../context/FactoryContext';
import { DEFAULT_DISPATCH_DAYS } from '../types/factory';
import { addDaysIso, isoDate, todayMidnightMs, toTitleCase } from '../lib/factoryLogic';
import { downloadCsv } from '../lib/exportCsv';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface ParsedImportRow {
  lineNo: number;
  party: string;
  product: string;
  sec: string;
  qty: number;
  rate: number;
  mrp: number;
  pack: string;
  dispatchDate: string;
  error?: string;
}

function parseLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function BulkOrderImportModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { activeSectionNames, createOrder, showToast } = useFactory();
  const [rawText, setRawText] = useState('');
  const [importing, setImporting] = useState(false);

  const todayIso = isoDate(todayMidnightMs());
  const defaultDispatch = addDaysIso(todayIso, DEFAULT_DISPATCH_DAYS);
  const defaultSec = activeSectionNames[0] || 'Syrup';

  const parsedRows = useMemo<ParsedImportRow[]>(() => {
    const lines = rawText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return [];

    const delim = lines[0].includes('\t') ? '\t' : ',';
    const firstCols = parseLine(lines[0], delim).map((c) => c.toLowerCase());
    const hasHeader =
      firstCols.some((c) => c.includes('party')) && firstCols.some((c) => c.includes('product'));
    const dataLines = hasHeader ? lines.slice(1) : lines;

    return dataLines.slice(0, 100).map((line, idx) => {
      const cols = parseLine(line, delim);
      const party = toTitleCase(cols[0] || '');
      const product = toTitleCase(cols[1] || '');
      const rawSec = cols[2] || defaultSec;
      const sec =
        activeSectionNames.find((s) => s.toLowerCase() === rawSec.toLowerCase()) || rawSec || defaultSec;
      const qty = Math.round(Number((cols[3] || '').replace(/,/g, '')) || 0);
      const rate = Number((cols[4] || '').replace(/,/g, '')) || 0;
      const mrp = Number((cols[5] || '').replace(/,/g, '')) || 0;
      const pack = cols[6] || '';
      const rawDate = (cols[7] || '').trim();
      const dispatchDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : defaultDispatch;

      let error = '';
      if (!party) error = 'Missing party';
      else if (!product) error = 'Missing product';
      else if (!(qty > 0)) error = 'Invalid qty';

      return {
        lineNo: idx + (hasHeader ? 2 : 1),
        party,
        product,
        sec,
        qty,
        rate,
        mrp,
        pack,
        dispatchDate,
        error: error || undefined,
      };
    });
  }, [activeSectionNames, defaultDispatch, defaultSec, rawText]);

  const validRows = parsedRows.filter((r) => !r.error);
  const invalidCount = parsedRows.length - validRows.length;

  if (!open) return null;

  const handleDownloadSample = () => {
    downloadCsv(
      'bulk-order-import-template',
      ['Party', 'Product', 'Section', 'Qty', 'Rate', 'MRP', 'Pack', 'Dispatch Date (YYYY-MM-DD)'],
      [
        ['Sample Pharma', 'Vitamin C Serum', defaultSec, 1000, 45, 299, '30ml Bottle', defaultDispatch],
        ['Sample Pharma', 'Aloe Facewash', defaultSec, 500, 52, 249, '100ml Tube', defaultDispatch],
      ]
    );
    showToast('Sample CSV template downloaded', 'success');
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      // Group valid rows by party so each party creates one clean grouped order
      const byParty = new Map<string, ParsedImportRow[]>();
      for (const r of validRows) {
        const key = r.party.trim();
        const list = byParty.get(key) || [];
        list.push(r);
        byParty.set(key, list);
      }

      let ordersCreated = 0;
      let itemsCreated = 0;
      for (const [partyName, rows] of byParty.entries()) {
        const items: NewOrderItemInput[] = rows.map((r) => ({
          productName: r.product,
          sec: r.sec,
          qty: r.qty,
          rate: r.rate,
          mrp: r.mrp,
          pack: r.pack,
          dispatchDate: r.dispatchDate,
        }));
        const earliestDate = [...rows].map((r) => r.dispatchDate).sort()[0] || defaultDispatch;
        await createOrder(partyName, earliestDate, items, { orderDate: todayIso });
        ordersCreated++;
        itemsCreated += items.length;
      }

      showToast(
        `Imported ${itemsCreated} item(s) across ${ordersCreated} order(s)`,
        'success'
      );
      setRawText('');
      onClose();
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Bulk import failed'), 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl h-full sm:h-auto sm:max-h-[90vh] bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Bulk Order Import (CSV / Excel)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload a CSV file or paste rows directly from Excel (up to 100 items per import)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer hover:opacity-90">
              <Upload className="w-3.5 h-3.5" />
              Upload CSV File
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Sample Template
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Or paste rows from Excel / Google Sheets
            </label>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`Party, Product, Section, Qty, Rate, MRP, Pack, Dispatch Date (YYYY-MM-DD)\nABC Pharma, Vitamin C Serum, Syrup, 1000, 45, 299, 30ml, ${defaultDispatch}`}
              className="w-full p-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:border-sky-600 focus:outline-none"
            />
          </div>

          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Preview ({parsedRows.length} rows)
                </span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {validRows.length} valid
                  </span>
                  {invalidCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {invalidCount} skipped
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Party</th>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3">Section</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3">Dispatch</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsedRows.map((r) => (
                      <tr key={r.lineNo} className={r.error ? 'bg-red-50/60 dark:bg-red-950/20' : ''}>
                        <td className="py-2 px-3 tabular-nums text-slate-400">{r.lineNo}</td>
                        <td className="py-2 px-3 font-medium">{r.party || '—'}</td>
                        <td className="py-2 px-3">{r.product || '—'}</td>
                        <td className="py-2 px-3 text-slate-500">{r.sec}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{r.qty || '—'}</td>
                        <td className="py-2 px-3 tabular-nums text-slate-500">{r.dispatchDate}</td>
                        <td className="py-2 px-3">
                          {r.error ? (
                            <span className="text-red-600 dark:text-red-400 font-semibold">
                              {r.error}
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              Ready
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || validRows.length === 0}
            onClick={() => void handleImport()}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold disabled:opacity-50"
          >
            {importing ? 'Importing...' : `Import ${validRows.length} Order Item(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}
