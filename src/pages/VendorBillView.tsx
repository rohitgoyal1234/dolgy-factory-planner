import { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Receipt } from 'lucide-react';
import { BillEntryInput, useFactory } from '../context/FactoryContext';
import {
  collectMaterialEntries,
  formatShortDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  isoDate,
  todayMidnightMs,
} from '../lib/factoryLogic';

export function VendorBillView() {
  const { orders, submitVendorBill } = useFactory();
  const [selectedVendor, setSelectedVendor] = useState('');
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(() => isoDate(todayMidnightMs()));
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [closeMap, setCloseMap] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pendingEntries = useMemo(
    () =>
      collectMaterialEntries(orders, 'all').filter(
        (e) => !e.mat.pendingOrder && getMaterialPendingQty(e.mat) > 0 && !e.item.cancel
      ),
    [orders]
  );

  const vendorNames = useMemo(
    () => [...new Set(pendingEntries.map((e) => e.mat.vendor))].sort(),
    [pendingEntries]
  );

  const vendorItems = useMemo(
    () =>
      pendingEntries
        .filter((e) => e.mat.vendor === selectedVendor)
        .sort((a, b) => (a.mat.od < b.mat.od ? -1 : 1)),
    [pendingEntries, selectedVendor]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const payload: BillEntryInput[] = [];

    for (const ref of vendorItems) {
      const k = `${ref.item.id}_${ref.key}_${ref.index}`;
      const q = Number(qtys[k]) || 0;
      const closeShort = Boolean(closeMap[k]);
      if (q < 0) {
        setError(`Quantity for ${ref.item.product} cannot be negative.`);
        return;
      }
      if (!q && !closeShort) continue;
      payload.push({
        item: ref.item,
        key: ref.key,
        index: ref.index,
        qtyReceived: q,
        closeShort,
      });
    }

    setSaving(true);
    try {
      await submitVendorBill(selectedVendor, billNo, billDate, payload);
      setBillNo('');
      setQtys({});
      setCloseMap({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save vendor bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Vendor Bill Entry</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Enter quantities from a supplier bill once. Receipts are logged automatically and completed items move straight to Ready for Production.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Vendor *
            </label>
            <select
              value={selectedVendor}
              onChange={(e) => {
                setSelectedVendor(e.target.value);
                setQtys({});
                setCloseMap({});
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Select vendor</option>
              {vendorNames.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Bill / Invoice Number *
            </label>
            <input
              type="text"
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="e.g. INV-402"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Bill Date
            </label>
            <input
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>
        </div>

        {!vendorNames.length ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
            All packing material orders are fully received.
          </div>
        ) : !selectedVendor ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <Receipt className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            Select a vendor above to view pending items on order with them.
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                    <th className="py-3 px-4">Order Date</th>
                    <th className="py-3 px-4">Item & Party</th>
                    <th className="py-3 px-4">Material</th>
                    <th className="py-3 px-4 text-right">Ordered</th>
                    <th className="py-3 px-4 text-right">Pending</th>
                    <th className="py-3 px-4">Qty on Bill</th>
                    <th className="py-3 px-4 text-center">Close Short</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {vendorItems.map((ref) => {
                    const rowKey = `${ref.item.id}_${ref.key}_${ref.index}`;
                    const pnd = getMaterialPendingQty(ref.mat);
                    return (
                      <tr key={rowKey}>
                        <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-400">
                          {formatShortDate(ref.mat.od)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {ref.item.product}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {ref.item.party} · {ref.item.id}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium">
                          <div className="flex items-center gap-1.5">
                            <span>{getMaterialDisplayName(ref.item, ref.key)}</span>
                            {ref.mat.locked && (
                              <span
                                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400"
                                title="Locked order"
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {ref.mat.qty.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold">
                          {pnd.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={qtys[rowKey] || ''}
                              onChange={(e) =>
                                setQtys((prev) => ({ ...prev, [rowKey]: e.target.value }))
                              }
                              placeholder="0"
                              className="w-28 px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setQtys((prev) => ({ ...prev, [rowKey]: String(pnd) }))
                              }
                              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                            >
                              Full
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            disabled={Boolean(ref.mat.locked)}
                            checked={Boolean(closeMap[rowKey])}
                            onChange={(e) =>
                              setCloseMap((prev) => ({
                                ...prev,
                                [rowKey]: e.target.checked,
                              }))
                            }
                            title={ref.mat.locked ? 'Locked order cannot be closed short' : 'Close short'}
                            aria-label="Close short"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {error && (
              <div className="mx-4 my-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-sm font-semibold disabled:opacity-60"
              >
                {saving ? 'Saving Bill...' : 'Save Bill & Receive Items'}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
