import { useMemo, useState } from 'react';
import { useFactory } from '../context/FactoryContext';
import {
  collectMaterialEntries,
  formatShortDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  isMaterialOverdue,
  isoDate,
  todayMidnightMs,
} from '../lib/factoryLogic';

export function VendorHistoryView() {
  const {
    vendors,
    scopedOrders: orders,
    workspaceScope,
    getOrderType,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
    loadAllOrders,
  } = useFactory();
  const [vendorName, setVendorName] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const vendorEntries = useMemo(() => {
    if (!vendorName) return [];
    return collectMaterialEntries(orders, 'all').filter((e) => e.mat.vendor === vendorName);
  }, [orders, vendorName]);

  const inRange = (d: string) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);

  const ledger = useMemo(() => {
    const events: { date: string; time: number; text: string }[] = [];
    for (const ref of vendorEntries) {
      const ownTag = workspaceScope === 'all' && getOrderType(ref.item) === 'own' ? ' · Own' : '';
      const matName = `${ref.item.product} (${getMaterialDisplayName(ref.item, ref.key)} · ${ref.item.party}${ownTag})`;
      if (inRange(ref.mat.od)) {
        events.push({
          date: ref.mat.od,
          time: 0,
          text: `${matName}: ${ref.mat.qty.toLocaleString()} ordered`,
        });
      }
      let cum = 0;
      for (const rc of ref.mat.rc || []) {
        cum += rc.q;
        const dKey = isoDate(rc.t);
        if (inRange(dKey)) {
          events.push({
            date: dKey,
            time: rc.t,
            text: `${matName}: ${rc.q.toLocaleString()} received · Pending: ${Math.max(
              0,
              ref.mat.qty - cum
            ).toLocaleString()}`,
          });
        }
      }
    }
    return events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.time - b.time));
  }, [fromDate, getOrderType, toDate, vendorEntries, workspaceScope]);

  const stats = useMemo(() => {
    const today = isoDate(todayMidnightMs());
    const scoped = vendorEntries.filter((e) => inRange(e.mat.od));
    return {
      ordersPlaced: scoped.length,
      qtyOrdered: scoped.reduce((s, e) => s + e.mat.qty, 0),
      qtyReceived: scoped.reduce((s, e) => s + getMaterialReceivedQty(e.mat), 0),
      qtyPending: scoped.reduce((s, e) => s + getMaterialPendingQty(e.mat), 0),
      overdue: scoped.filter((e) => isMaterialOverdue(e.mat)).length,
      upcoming: scoped.filter((e) => getMaterialPendingQty(e.mat) > 0 && e.mat.ed >= today).length,
    };
  }, [fromDate, toDate, vendorEntries]);

  const groupedByDate = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const ev of ledger) {
      (map[ev.date] = map[ev.date] || []).push(ev.text);
    }
    return Object.entries(map);
  }, [ledger]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Vendor-Wise Date History
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Chronological ledger of material orders and deliveries per supplier.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            Vendor
          </label>
          <select
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="">Select vendor</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.name}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            From Date
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            To Date
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
          />
        </div>
      </div>

      {hasMoreOrders && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-900 dark:text-amber-200">
            Showing active orders + latest 500 historical orders. Load older history to inspect earlier supplier deliveries.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingMoreOrders}
              onClick={() => void loadMoreOrders()}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-60"
            >
              {loadingMoreOrders ? 'Loading...' : 'Load 500 Older'}
            </button>
            <button
              type="button"
              disabled={loadingMoreOrders}
              onClick={() => void loadAllOrders()}
              className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-60"
            >
              {loadingMoreOrders ? 'Loading...' : 'Load All History'}
            </button>
          </div>
        </div>
      )}

      {!vendorName ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Choose a vendor above to inspect their date-by-date order and delivery history.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              ['Orders Placed', stats.ordersPlaced],
              ['Qty Ordered', stats.qtyOrdered],
              ['Qty Received', stats.qtyReceived],
              ['Qty Pending', stats.qtyPending],
              ['Overdue Orders', stats.overdue],
              ['Upcoming', stats.upcoming],
            ].map(([lbl, val]) => (
              <div
                key={String(lbl)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">{lbl}</div>
                <div className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {Number(val).toLocaleString()}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            {groupedByDate.length === 0 ? (
              <div className="text-sm text-slate-500 dark:text-slate-400">
                No transactions found in this period.
              </div>
            ) : (
              groupedByDate.map(([d, lines]) => (
                <div key={d} className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {formatShortDate(d)}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                    {lines.map((line, i) => (
                      <div key={i} className="py-2 text-sm text-slate-700 dark:text-slate-300">
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
