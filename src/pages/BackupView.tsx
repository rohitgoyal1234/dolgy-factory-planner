import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { isoDate, todayMidnightMs } from '../lib/factoryLogic';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function BackupView() {
  const {
    can,
    orders,
    hasMoreOrders,
    loadingMoreOrders,
    loadAllOrders,
    parties,
    products,
    sections,
    vendors,
    packingStocks,
    exportBackupJson,
    importBackupJson,
    showToast,
  } = useFactory();

  const [pastedJson, setPastedJson] = useState('');
  const [busy, setBusy] = useState(false);

  if (!can('admin')) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-16 text-center text-sm text-slate-500">
        Only Admin can export or restore factory backups.
      </div>
    );
  }

  const handleDownload = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dolgy-factory-backup-${isoDate(todayMidnightMs())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup file downloaded', 'success');
  };

  const handleRestoreText = async (raw: string) => {
    if (!raw.trim()) {
      showToast('Select a backup file or paste backup JSON first.', 'error');
      return;
    }
    setBusy(true);
    try {
      await importBackupJson(raw);
      setPastedJson('');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Invalid backup JSON'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      handleRestoreText(content);
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Backup & Restore</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Download a complete snapshot of all orders and masters, or restore from an existing JSON backup file.
        </p>
      </div>

      {/* Download Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white">
              Export Full Factory Backup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              Loaded in memory: {orders.length.toLocaleString()} order items{hasMoreOrders ? '+' : ''} ·{' '}
              {packingStocks.length.toLocaleString()} stock items · {parties.length.toLocaleString()} parties ·{' '}
              {products.length.toLocaleString()} products · {sections.length.toLocaleString()} sections ·{' '}
              {vendors.length.toLocaleString()} vendors
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasMoreOrders && (
              <button
                type="button"
                disabled={loadingMoreOrders}
                onClick={async () => {
                  try {
                    await loadAllOrders();
                  } catch (err) {
                    showToast(formatFirestoreErrorMessage(err, 'Could not load older orders'), 'error');
                  }
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-60"
              >
                {loadingMoreOrders ? 'Loading all orders...' : 'Load All Older Orders First'}
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-sm font-semibold transition-colors"
            >
              <Download className="w-4 h-4" />
              {hasMoreOrders ? `Download Loaded (${orders.length.toLocaleString()})` : 'Download JSON Backup'}
            </button>
          </div>
        </div>

        {hasMoreOrders && (
          <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
            Active orders plus the latest 500 historical items are currently loaded. Click{' '}
            <span className="font-semibold">Load All Older Orders First</span> before downloading to include every past dispatched order.
          </div>
        )}
      </section>

      {/* Restore Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Restore from Backup JSON
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Compatible with both new backups and files exported from the previous Dolgy Factory Planner HTML app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold cursor-pointer">
            <Upload className="w-4 h-4" />
            Choose Backup .json File
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
          </label>
        </div>

        <div className="space-y-2 pt-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Or paste backup JSON below
          </label>
          <textarea
            rows={5}
            value={pastedJson}
            onChange={(e) => setPastedJson(e.target.value)}
            placeholder='{"app":"factory-planner","orders":[...],"masters":{...}}'
            className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <button
            type="button"
            disabled={busy || !pastedJson.trim()}
            onClick={() => handleRestoreText(pastedJson)}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
          >
            {busy ? 'Restoring...' : 'Restore Pasted JSON'}
          </button>
        </div>
      </section>
    </div>
  );
}
