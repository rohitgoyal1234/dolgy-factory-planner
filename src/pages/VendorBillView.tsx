import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Receipt } from 'lucide-react';
import { BillEntryInput, useFactory } from '../context/FactoryContext';
import {
  collectMaterialEntries,
  formatShortDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  isoDate,
  todayMidnightMs,
} from '../lib/factoryLogic';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function VendorBillView() {
  const { scopedOrders: orders, workspaceScope, getOrderType, submitVendorBill } = useFactory();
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

  useEffect(() => {
    if (selectedVendor && !vendorNames.includes(selectedVendor)) {
      setSelectedVendor('');
      setQtys({});
      setCloseMap({});
    }
  }, [selectedVendor, vendorNames]);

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
      setError(formatFirestoreErrorMessage(err, 'Failed to save vendor bill.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
          Vendor Bill Entry
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Enter quantities from a supplier bill once. Receipts are logged automatically and completed items move straight to Ready for Production.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              Vendor *
            </label>
            <select
              value={selectedVendor}
              onChange={(e) => {
                setSelectedVendor(e.target.value);
                setQtys({});
                setCloseMap({});
              }}
              className="w-full h-10 px-4 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:border-[#2D8B19] focus:bg-white focus:outline-none"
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
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              Bill / Invoice Number *
            </label>
            <input
              type="text"
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="e.g. INV-402"
              className="w-full h-10 px-4 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:border-[#2D8B19] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              Bill Date
            </label>
            <input
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="w-full h-10 px-4 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {!vendorNames.length ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="w-6 h-6 text-[#2D8B19] mx-auto mb-2" />
            All packing material orders are fully received.
          </div>
        ) : !selectedVendor ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <Receipt className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            Select a vendor above to view pending items on order with them.
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
            {/* Mobile Vendor Bill Entry Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {vendorItems.map((ref) => {
                const rowKey = `${ref.item.id}_${ref.key}_${ref.index}`;
                const pnd = getMaterialPendingQty(ref.mat);
                return (
                  <div key={`mob_${rowKey}`} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {ref.item.product}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {ref.item.party} · {getMaterialDisplayName(ref.item, ref.key)} · {formatShortDate(ref.mat.od)}
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-[11px] text-slate-500">Pending</div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {pnd.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={qtys[rowKey] || ''}
                        onChange={(e) =>
                          setQtys((prev) => ({ ...prev, [rowKey]: e.target.value }))
                        }
                        placeholder="Qty on bill"
                        className="flex-1 h-10 px-4 text-sm font-semibold rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setQtys((prev) => ({ ...prev, [rowKey]: String(pnd) }))
                        }
                        className="h-10 px-4 rounded-full bg-[#EEFBF0] dark:bg-emerald-950/50 text-[#2D8B19] dark:text-emerald-400 text-xs font-bold shrink-0"
                      >
                        Full
                      </button>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <input
                        type="checkbox"
                        checked={Boolean(closeMap[rowKey])}
                        onChange={(e) =>
                          setCloseMap((prev) => ({
                            ...prev,
                            [rowKey]: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded accent-[#2D8B19]"
                      />
                      Close short (no more coming)
                    </label>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-[#FAFBFD] dark:bg-slate-950/30">
                    <th className="py-3 px-4">Order Date</th>
                    <th className="py-3 px-4">Item &amp; Party</th>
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
                            {ref.item.party}
                            {workspaceScope === 'all' && getOrderType(ref.item) === 'own' ? ' · Own' : ''} ·{' '}
                            {ref.item.id}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium">
                          {getMaterialDisplayName(ref.item, ref.key)}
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
                              className="w-28 h-9 px-3 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setQtys((prev) => ({ ...prev, [rowKey]: String(pnd) }))
                              }
                              className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline"
                            >
                              Full
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(closeMap[rowKey])}
                            onChange={(e) =>
                              setCloseMap((prev) => ({
                                ...prev,
                                [rowKey]: e.target.checked,
                              }))
                            }
                            title="Close short"
                            aria-label="Close short"
                            className="accent-[#2D8B19]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {error && (
              <div className="mx-4 my-3 p-3 rounded-xl bg-[#FFF3F3] dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-semibold text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="p-4 bg-[#FAFBFD] dark:bg-slate-950/30 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-6 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-sm font-bold disabled:opacity-60 shadow-xs"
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
