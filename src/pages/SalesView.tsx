import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { DrilldownState, OrderItem } from '../types/factory';
import {
  formatINR,
  formatMonthLabel,
  getItemValue,
  getMonthKey,
  getOrderDateLabel,
} from '../lib/factoryLogic';

export function SalesView({
  onOpenDrilldown,
}: {
  onOpenDrilldown: (state: DrilldownState) => void;
}) {
  const {
    scopedOrders: orders,
    workspaceScope,
    ownCompanyFilter,
    getOrderType,
    canViewValues,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
    loadAllOrders,
  } = useFactory();
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [partyFilter, setPartyFilter] = useState('ALL');

  useEffect(() => {
    setPartyFilter('ALL');
  }, [workspaceScope, ownCompanyFilter]);

  const nonCancelled = useMemo(() => orders.filter((o) => !o.cancel), [orders]);

  const months = useMemo(
    () => [...new Set(nonCancelled.map(getMonthKey))].sort().reverse(),
    [nonCancelled]
  );

  const partyNames = useMemo(
    () => [...new Set(nonCancelled.map((o) => o.party))].sort(),
    [nonCancelled]
  );

  const filtered = useMemo(
    () =>
      nonCancelled.filter((o) => {
        if (monthFilter !== 'ALL' && getMonthKey(o) !== monthFilter) return false;
        if (partyFilter !== 'ALL' && o.party !== partyFilter) return false;
        return true;
      }),
    [monthFilter, nonCancelled, partyFilter]
  );

  const summary = useMemo(() => {
    const totalSales = filtered.reduce((s, o) => s + getItemValue(o), 0);
    const dispatchedSales = filtered
      .filter((o) => o.stage === 6)
      .reduce((s, o) => s + getItemValue(o), 0);
    const readySales = filtered
      .filter((o) => o.stage === 5)
      .reduce((s, o) => s + getItemValue(o), 0);
    const inProcessSales = filtered
      .filter((o) => o.stage < 5)
      .reduce((s, o) => s + getItemValue(o), 0);
    const totalOrders = new Set(filtered.map((o) => o.ord)).size;
    const thirdPartySales = filtered
      .filter((o) => getOrderType(o) === 'third_party')
      .reduce((s, o) => s + getItemValue(o), 0);
    const ownSales = filtered
      .filter((o) => getOrderType(o) === 'own')
      .reduce((s, o) => s + getItemValue(o), 0);
    return {
      totalSales,
      dispatchedSales,
      readySales,
      inProcessSales,
      totalOrders,
      thirdPartySales,
      ownSales,
    };
  }, [filtered, getOrderType]);

  const byMonth = useMemo(() => {
    const map: Record<string, OrderItem[]> = {};
    for (const o of filtered) {
      const m = getMonthKey(o);
      (map[m] = map[m] || []).push(o);
    }
    return Object.keys(map)
      .sort()
      .reverse()
      .map((m) => ({
        month: m,
        label: formatMonthLabel(m),
        ordersCount: new Set(map[m].map((x) => x.ord)).size,
        itemsCount: map[m].length,
        total: map[m].reduce((s, x) => s + getItemValue(x), 0),
        dispatched: map[m].filter((x) => x.stage === 6).reduce((s, x) => s + getItemValue(x), 0),
      }));
  }, [filtered]);

  const byParty = useMemo(() => {
    const map: Record<string, OrderItem[]> = {};
    for (const o of filtered) {
      (map[o.party] = map[o.party] || []).push(o);
    }
    return Object.entries(map)
      .map(([party, list]) => ({
        party,
        ordersCount: new Set(list.map((x) => x.ord)).size,
        itemsCount: list.length,
        total: list.reduce((s, x) => s + getItemValue(x), 0),
        dispatched: list.filter((x) => x.stage === 6).reduce((s, x) => s + getItemValue(x), 0),
        pending: list.filter((x) => x.stage < 6).reduce((s, x) => s + getItemValue(x), 0),
        list,
      }))
      .sort((a, b) => b.total - a.total);
  }, [filtered]);

  const byOrder = useMemo(() => {
    const map: Record<string, OrderItem[]> = {};
    for (const o of filtered) {
      (map[o.ord] = map[o.ord] || []).push(o);
    }
    return Object.entries(map)
      .map(([ord, list]) => ({
        ord,
        party: list[0].party,
        orderDate: getOrderDateLabel(list[0]),
        itemsCount: list.length,
        total: list.reduce((s, x) => s + getItemValue(x), 0),
        dispatched: list.filter((x) => x.stage === 6).length,
        list,
      }))
      .sort((a, b) => b.ord.localeCompare(a.ord));
  }, [filtered]);

  if (!canViewValues) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-16 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
        <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          Sales & financial values require permission
        </div>
        <p className="text-xs text-slate-500">Ask an Admin to enable value visibility for your account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Total Sales</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Revenue overview across dispatched, ready-to-dispatch, and in-process orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="ALL">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>

          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="ALL">All Parties</option>
            {partyNames.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {hasMoreOrders && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-900 dark:text-amber-200">
            Showing all active orders + latest 500 historical items ({orders.length.toLocaleString()} loaded). Older dispatched orders exist in the database.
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

      {/* Split banner when viewing All Factory */}
      {workspaceScope === 'all' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Third-Party Manufacturing
              </div>
              <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {formatINR(summary.thirdPartySales, true)}
              </div>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Customer orders</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Encyclo Group (Own Brands)
              </div>
              <div className="text-lg font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {formatINR(summary.ownSales, true)}
              </div>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">In-house valuation</span>
          </div>
        </div>
      )}

      {/* 5 Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Booked</div>
          <div className="text-xl font-bold tabular-nums mt-1">{formatINR(summary.totalSales, true)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Dispatched</div>
          <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatINR(summary.dispatchedSales, true)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ready to Dispatch</div>
          <div className="text-xl font-bold tabular-nums text-sky-700 dark:text-sky-400 mt-1">
            {formatINR(summary.readySales, true)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">In Process</div>
          <div className="text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {formatINR(summary.inProcessSales, true)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Orders Count</div>
          <div className="text-xl font-bold tabular-nums mt-1">{summary.totalOrders}</div>
        </div>
      </div>

      {/* Month & Party Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Month-wise Sales</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Month</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-4 text-right">Booked</th>
                  <th className="py-2.5 px-4 text-right">Dispatched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {byMonth.map((m) => (
                  <tr key={m.month}>
                    <td className="py-2.5 px-4 font-medium">{m.label}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{m.ordersCount}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                      {formatINR(m.total, true)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatINR(m.dispatched, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Party-wise Sales</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Party</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-4 text-right">Booked</th>
                  <th className="py-2.5 px-4 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {byParty.map((p) => (
                  <tr
                    key={p.party}
                    onClick={() =>
                      onOpenDrilldown({ title: `${p.party} — Sales`, items: p.list })
                    }
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-medium">
                      {p.party}
                      {workspaceScope === 'all' &&
                        p.list.some((x) => getOrderType(x) === 'own') && (
                          <span className="ml-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
                            · Own
                          </span>
                        )}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{p.ordersCount}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                      {formatINR(p.total, true)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-amber-700 dark:text-amber-400">
                      {formatINR(p.pending, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Order-wise Breakdown */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-bold text-sm text-slate-900 dark:text-white">Order-wise Value</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Order ID</th>
                <th className="py-2.5 px-4">Party</th>
                <th className="py-2.5 px-4">Order Date</th>
                <th className="py-2.5 px-4 text-right">Items</th>
                <th className="py-2.5 px-4 text-right">Dispatched</th>
                <th className="py-2.5 px-4 text-right">Total Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {byOrder.map((o) => (
                <tr
                  key={o.ord}
                  onClick={() => onOpenDrilldown({ title: `${o.party} · ${o.ord}`, items: o.list })}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-semibold">{o.ord}</td>
                  <td className="py-2.5 px-4">
                    {o.party}
                    {workspaceScope === 'all' &&
                      o.list.some((x) => getOrderType(x) === 'own') && (
                        <span className="ml-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
                          · Own
                        </span>
                      )}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 tabular-nums">{o.orderDate}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{o.itemsCount}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">
                    {o.dispatched} / {o.itemsCount}
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                    {formatINR(o.total, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
