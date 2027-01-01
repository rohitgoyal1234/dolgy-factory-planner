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
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
          Vendor-Wise Date History
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Chronological ledger of material orders and deliveries per supplier.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
            Vendor
          </label>
          <select
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            className="w-full h-10 px-4 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:border-[#2D8B19] focus:bg-white focus:outline-none"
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
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
            From Date
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full h-10 px-4 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
            To Date
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full h-10 px-4 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {hasMoreOrders && (
        <div className="bg-[#FFF8EB] dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-amber-900 dark:text-amber-200">
            Showing active orders + latest 500 historical orders. Load older history to inspect earlier supplier deliveries.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingMoreOrders}
              onClick={() => void loadMoreOrders()}
              className="px-3.5 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-60"
            >
              {loadingMoreOrders ? 'Loading...' : 'Load 500 Older'}
            </button>
            <button
              type="button"
              disabled={loadingMoreOrders}
              onClick={() => void loadAllOrders()}
              className="px-3.5 py-1.5 rounded-full bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold disabled:opacity-60"
            >
              {loadingMoreOrders ? 'Loading...' : 'Load All History'}
            </button>
          </div>
        </div>
      )}

      {!vendorName ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Choose a vendor above to inspect their date-by-date order and delivery history.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {[
              { lbl: 'Orders Placed', val: stats.ordersPlaced, tone: 'slate' },
              { lbl: 'Qty Ordered', val: stats.qtyOrdered, tone: 'slate' },
              { lbl: 'Qty Received', val: stats.qtyReceived, tone: 'green' },
              { lbl: 'Qty Pending', val: stats.qtyPending, tone: stats.qtyPending > 0 ? 'amber' : 'slate' },
              { lbl: 'Overdue Orders', val: stats.overdue, tone: stats.overdue > 0 ? 'red' : 'slate' },
              { lbl: 'Upcoming', val: stats.upcoming, tone: 'slate' },
            ].map((c) => (
              <div
                key={c.lbl}
                className={`border rounded-2xl p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.02)] ${
                  c.tone === 'green'
                    ? 'bg-[#EEFBF0] border-emerald-200/60 dark:bg-emerald-950/30 dark:border-emerald-900/50'
                    : c.tone === 'red'
                      ? 'bg-[#FFF3F3] border-red-200/60 dark:bg-red-950/30 dark:border-red-900/50'
                      : c.tone === 'amber'
                        ? 'bg-[#FFF8EB] border-amber-200/60 dark:bg-amber-950/30 dark:border-amber-900/50'
                        : 'bg-white border-slate-200/70 dark:bg-slate-900 dark:border-slate-800'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">{c.lbl}</div>
                <div
                  className={`text-xl font-extrabold font-display mt-0.5 tabular-nums ${
                    c.tone === 'green'
                      ? 'text-[#2D8B19] dark:text-emerald-400'
                      : c.tone === 'red'
                        ? 'text-red-600 dark:text-red-400'
                        : c.tone === 'amber'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {Number(c.val).toLocaleString()}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
            {groupedByDate.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No transactions found in this period.
              </div>
            ) : (
              groupedByDate.map(([d, lines]) => (
                <div key={d}>
                  <div className="px-4 sm:px-5 py-2.5 bg-[#FAFBFD] dark:bg-slate-950/30 border-y border-slate-100 dark:border-slate-800 first:border-t-0 text-xs font-extrabold text-slate-900 dark:text-white font-display">
                    {formatShortDate(d)}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {lines.map((line, i) => (
                      <div key={i} className="px-4 sm:px-5 py-3 text-sm text-slate-700 dark:text-slate-300">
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
