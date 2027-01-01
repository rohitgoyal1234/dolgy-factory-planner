import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, Lock } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFactory } from '../context/FactoryContext';
import { DrilldownState, OrderItem } from '../types/factory';
import {
  formatINR,
  formatMonthLabel,
  getItemValue,
  getMonthKey,
  getOrderDateLabel,
} from '../lib/factoryLogic';
import { downloadCsv } from '../lib/exportCsv';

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
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
            Total Sales
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Revenue overview across dispatched, ready-to-dispatch, and in-process orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="h-9 px-4 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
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
            className="h-9 px-4 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
          >
            <option value="ALL">All Parties</option>
            {partyNames.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `sales-report-${monthFilter.toLowerCase()}`,
                ['Order ID', 'Party', 'Product', 'Section', 'Pack', 'Qty', 'Stage', 'Order Date', 'Value (INR)'],
                filtered.map((o) => [
                  o.ord,
                  o.party,
                  o.product,
                  o.sec,
                  o.pack || '',
                  o.qty,
                  o.stage === 6 ? 'Dispatched' : o.stage === 5 ? 'Ready to Dispatch' : 'In Process',
                  getOrderDateLabel(o),
                  Math.round(getItemValue(o)),
                ])
              )
            }
            className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-bold rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {hasMoreOrders && (
        <div className="bg-[#FFF8EB] dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-amber-900 dark:text-amber-200">
            Showing all active orders + latest 500 historical items ({orders.length.toLocaleString()} loaded). Older dispatched orders exist in the database.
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

      {/* Split banner when viewing All Factory */}
      {workspaceScope === 'all' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Third-Party Manufacturing
              </div>
              <div className="text-lg font-extrabold font-display tabular-nums text-slate-900 dark:text-white">
                {formatINR(summary.thirdPartySales, true)}
              </div>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Customer orders</span>
          </div>
          <div className="bg-[#EEFBF0] dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/50 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Encyclo Group (Own Brands)
              </div>
              <div className="text-lg font-extrabold font-display tabular-nums text-[#2D8B19] dark:text-emerald-400">
                {formatINR(summary.ownSales, true)}
              </div>
            </div>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">In-house valuation</span>
          </div>
        </div>
      )}

      {/* 5 Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">Total Booked</div>
          <div className="text-lg sm:text-xl font-extrabold font-display tabular-nums mt-0.5">{formatINR(summary.totalSales, true)}</div>
        </div>
        <div className="bg-[#EEFBF0] dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/50 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">Dispatched</div>
          <div className="text-lg sm:text-xl font-extrabold font-display tabular-nums text-[#2D8B19] dark:text-emerald-400 mt-0.5">
            {formatINR(summary.dispatchedSales, true)}
          </div>
        </div>
        <div className="bg-[#F4F0FF] dark:bg-violet-950/30 border border-violet-200/60 dark:border-violet-900/50 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">Ready to Dispatch</div>
          <div className="text-lg sm:text-xl font-extrabold font-display tabular-nums text-violet-700 dark:text-violet-400 mt-0.5">
            {formatINR(summary.readySales, true)}
          </div>
        </div>
        <div className="bg-[#FFF8EB] dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/50 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">In Process</div>
          <div className="text-lg sm:text-xl font-extrabold font-display tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
            {formatINR(summary.inProcessSales, true)}
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">Orders Count</div>
          <div className="text-lg sm:text-xl font-extrabold font-display tabular-nums mt-0.5">{summary.totalOrders}</div>
        </div>
      </div>

      {/* Interactive Analytics Charts */}
      {byMonth.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                  Monthly Revenue Trend
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Booked vs dispatched value across recent months
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-800 dark:bg-slate-300" />
                  Booked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2D8B19]" />
                  Dispatched
                </span>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...byMonth].reverse().slice(-8)}
                  margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                    tickFormatter={(v: number) =>
                      v >= 100000
                        ? `₹${(v / 100000).toFixed(1)}L`
                        : v >= 1000
                          ? `₹${Math.round(v / 1000)}k`
                          : `₹${v}`
                    }
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatINR(Number(value) || 0, true),
                      name === 'total' ? 'Booked' : 'Dispatched',
                    ]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" name="total" fill="#334155" radius={[6, 6, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="dispatched" name="dispatched" fill="#2D8B19" radius={[6, 6, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                Top Parties by Value
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Highest revenue accounts in selected view
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byParty.slice(0, 6).map((p) => ({
                    name: p.party.length > 16 ? `${p.party.slice(0, 15)}…` : p.party,
                    fullName: p.party,
                    total: p.total,
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 14, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v >= 100000
                        ? `₹${(v / 100000).toFixed(1)}L`
                        : v >= 1000
                          ? `₹${Math.round(v / 1000)}k`
                          : `₹${v}`
                    }
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={108}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatINR(Number(value) || 0, true), 'Booked']}
                    labelFormatter={(_, payload) =>
                      (payload?.[0]?.payload as { fullName?: string } | undefined)?.fullName || ''
                    }
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" fill="#2D8B19" radius={[0, 6, 6, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Month & Party Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/30 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">Month-wise Sales</h2>
          </div>
          {/* Mobile Month Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {byMonth.map((m) => (
              <div key={`mob_${m.month}`} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{m.label}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {m.ordersCount} orders · Dispatched {formatINR(m.dispatched, true)}
                  </div>
                </div>
                <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white shrink-0">
                  {formatINR(m.total, true)}
                </div>
              </div>
            ))}
          </div>
          {/* Desktop Month Table */}
          <div className="hidden md:block overflow-x-auto">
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

        <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/30 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">Party-wise Sales</h2>
          </div>
          {/* Mobile Party Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {byParty.map((p) => (
              <button
                key={`mob_${p.party}`}
                type="button"
                onClick={() => onOpenDrilldown({ title: `${p.party} — Sales`, items: p.list })}
                className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 active:bg-slate-50 dark:active:bg-slate-800/60"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {p.party}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {p.ordersCount} orders · Pending {formatINR(p.pending, true)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(p.total, true)}
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
          {/* Desktop Party Table */}
          <div className="hidden md:block overflow-x-auto">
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
      <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/30 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">Order-wise Value</h2>
        </div>
        {/* Mobile Order Cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {byOrder.map((o) => (
            <button
              key={`mob_${o.ord}`}
              type="button"
              onClick={() => onOpenDrilldown({ title: `${o.party} · ${o.ord}`, items: o.list })}
              className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 active:bg-slate-50 dark:active:bg-slate-800/60"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {o.party}
                </div>
                <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {o.ord} · {o.orderDate} · {o.dispatched}/{o.itemsCount} dispatched
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatINR(o.total, true)}
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>
          ))}
        </div>
        {/* Desktop Order Table */}
        <div className="hidden md:block overflow-x-auto max-h-[540px]">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-white dark:bg-slate-900">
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
