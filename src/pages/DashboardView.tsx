import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  Layers,
  Plus,
  Receipt,
  RotateCcw,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { DrilldownState, MATERIAL_TYPES, MaterialKey, NavPage, OrderItem } from '../types/factory';
import {
  PRIORITY_RANK,
  collectMaterialEntries,
  computePriority,
  daysUntilDispatch,
  formatShortDate,
  formatTime,
  getBatchSuggestion,
  getDesignDelayDays,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getProductionWastage,
  getTodayActionItems,
  isActiveItem,
  isMaterialKeyPending,
  isMaterialOverdue,
  isMaterialsComplete,
} from '../lib/factoryLogic';
import { PriorityLabel } from '../components/PriorityLabel';
import { ProductThumb } from '../components/ProductThumb';

export function DashboardView({
  onOpenDrilldown,
  onSelectOrderItem,
  onNavigate,
  onOpenNewOrder,
  onOpenRepeatOrder,
}: {
  onOpenDrilldown: (d: DrilldownState) => void;
  onSelectOrderItem: (o: OrderItem) => void;
  onNavigate: (page: NavPage) => void;
  onOpenNewOrder: () => void;
  onOpenRepeatOrder?: () => void;
}) {
  const {
    orders,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
    activeSectionNames,
    can,
    dataLoading,
  } = useFactory();

  const [priorityMode, setPriorityMode] = useState<'party' | 'product'>('party');
  const [vendorTab, setVendorTab] = useState<'all' | MaterialKey>('all');

  const activeOrders = useMemo(() => orders.filter(isActiveItem), [orders]);

  const buckets = useMemo(() => {
    const newOrders = activeOrders.filter((o) => o.stage === 0);
    const designPending = activeOrders.filter((o) => o.stage === 1 && !o.rep);
    const repeatPending = activeOrders.filter((o) => o.stage === 1 && Boolean(o.rep));
    const labelPending = activeOrders.filter(
      (o) => o.stage === 2 && (isMaterialKeyPending(o, 'l') || isMaterialKeyPending(o, 's'))
    );
    const outerPending = activeOrders.filter(
      (o) => o.stage === 2 && isMaterialKeyPending(o, 'o')
    );
    const bottlePending = activeOrders.filter(
      (o) => o.stage === 2 && isMaterialKeyPending(o, 'b')
    );
    const capPending = activeOrders.filter(
      (o) => o.stage === 2 && isMaterialKeyPending(o, 'c')
    );
    const tubePending = activeOrders.filter(
      (o) => o.stage === 2 && isMaterialKeyPending(o, 't')
    );
    const readyForProd = activeOrders.filter(
      (o) => o.stage === 3 || (o.stage === 2 && isMaterialsComplete(o))
    );
    const inProd = activeOrders.filter((o) => o.stage === 4);
    const readyToDispatch = activeOrders.filter((o) => o.stage === 5);
    const dispatched = orders.filter((o) => !o.cancel && o.stage === 6);
    const delayed = activeOrders.filter((o) => daysUntilDispatch(o) < 0);
    const urgent = activeOrders.filter((o) => computePriority(o) === 'Critical');
    const delayRisk = activeOrders.filter((o) => getDesignDelayDays(o) > 0);
    const cancelled = orders.filter((o) => o.cancel);
    const followUp = activeOrders.filter((o) => o.stage === 2 && !isMaterialsComplete(o));
    const activePartiesCount = new Set(activeOrders.map((o) => o.party)).size;

    return {
      newOrders,
      designPending,
      repeatPending,
      labelPending,
      outerPending,
      bottlePending,
      capPending,
      tubePending,
      readyForProd,
      inProd,
      readyToDispatch,
      dispatched,
      delayed,
      urgent,
      delayRisk,
      cancelled,
      followUp,
      activePartiesCount,
    };
  }, [activeOrders, orders]);

  const todayQueue = useMemo(() => getTodayActionItems(orders), [orders]);

  const priorityParties = useMemo(() => {
    const map: Record<string, OrderItem[]> = {};
    for (const o of activeOrders) {
      (map[o.party] = map[o.party] || []).push(o);
    }
    return Object.keys(map)
      .map((party) => {
        const list = [...map[party]].sort(
          (a, b) =>
            PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
            daysUntilDispatch(a) - daysUntilDispatch(b)
        );
        const topPriority = computePriority(list[0]);
        const minDays = Math.min(...list.map(daysUntilDispatch));
        const nearestDate = list.map((o) => o.d).sort()[0];
        const secs = [...new Set(list.map((o) => o.sec || 'Other'))];
        return { party, list, topPriority, minDays, nearestDate, secs };
      })
      .sort((a, b) => PRIORITY_RANK[a.topPriority] - PRIORITY_RANK[b.topPriority] || a.minDays - b.minDays)
      .slice(0, 12);
  }, [activeOrders]);

  const priorityProducts = useMemo(() => {
    return [...activeOrders]
      .sort(
        (a, b) =>
          PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
          daysUntilDispatch(a) - daysUntilDispatch(b)
      )
      .slice(0, 12);
  }, [activeOrders]);

  const sectionStats = useMemo(() => {
    const names = [...new Set([...activeSectionNames, ...activeOrders.map((o) => o.sec)])];
    return names
      .map((sec) => {
        const list = activeOrders.filter((o) => o.sec === sec);
        if (!list.length) return null;
        return {
          sec,
          list,
          total: list.length,
          designing: list.filter((o) => o.stage <= 1).length,
          matPending: list.filter((o) => o.stage === 2 && !isMaterialsComplete(o)).length,
          readyOrProd: list.filter(
            (o) => o.stage === 3 || o.stage === 4 || (o.stage === 2 && isMaterialsComplete(o))
          ).length,
          rtd: list.filter((o) => o.stage === 5).length,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [activeOrders, activeSectionNames]);

  const upcomingBuckets = useMemo(() => {
    const overdue = activeOrders.filter((o) => daysUntilDispatch(o) < 0);
    const windows = [3, 7, 15, 30];
    let prev = -1;
    const ranges = windows.map((limitDays) => {
      const list = activeOrders.filter((o) => {
        const d = daysUntilDispatch(o);
        return d >= 0 && d <= limitDays && d > prev;
      });
      prev = limitDays;
      return { days: limitDays, list };
    });
    return { overdue, ranges };
  }, [activeOrders]);

  const vendorPerfRows = useMemo(() => {
    const entries = collectMaterialEntries(
      orders,
      vendorTab === 'all' ? 'all' : vendorTab === 'l' ? 'l+s' : vendorTab
    );
    const vendorNames = [...new Set(entries.map((e) => e.mat.vendor))].sort();
    return vendorNames.map((vendor) => {
      const mine = entries.filter((e) => e.mat.vendor === vendor);
      const pending = mine.filter((e) => getMaterialPendingQty(e.mat) > 0).length;
      const overdue = mine.filter((e) => isMaterialOverdue(e.mat)).length;
      const completed = mine.filter(
        (e) => getMaterialPendingQty(e.mat) === 0 && e.mat.rc.length > 0
      );
      const avgDays = completed.length
        ? Math.round(
            completed.reduce((sum, e) => {
              const lastRcv = Math.max(...e.mat.rc.map((r) => r.t));
              const ordMs = new Date(`${e.mat.od}T00:00:00`).getTime();
              return sum + Math.max(0, (lastRcv - ordMs) / 86_400_000);
            }, 0) / completed.length
          )
        : null;
      return { vendor, total: mine.length, pending, overdue, avgDays };
    });
  }, [orders, vendorTab]);

  const recentActivity = useMemo(() => {
    const events: { item: OrderItem; t: number; act: string; by: string; from: string; to: string }[] = [];
    for (const item of orders) {
      for (const ev of item.tl || []) {
        events.push({ item, t: ev.t, act: ev.act, by: ev.by, from: ev.from, to: ev.to });
      }
    }
    return events.sort((a, b) => b.t - a.t).slice(0, 8);
  }, [orders]);

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      </div>
    );
  }

  const stageChips: {
    label: string;
    count: number;
    onClick: () => void;
    tone?: 'crit' | 'warn' | 'ok';
  }[] = [
    {
      label: 'Designing Pending',
      count: buckets.designPending.length,
      onClick: () =>
        onOpenDrilldown({
          title: 'Designing Pending',
          items: buckets.designPending,
          hideValues: true,
        }),
    },
    {
      label: 'Repeat: Packing Order',
      count: buckets.repeatPending.length,
      tone: buckets.repeatPending.length ? 'warn' : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Repeat: Place Packing Order',
          items: buckets.repeatPending,
        }),
    },
    {
      label: 'Label Pending',
      count: buckets.labelPending.length,
      tone: buckets.labelPending.length ? 'warn' : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Label Pending (incl. Sleeve)',
          items: buckets.labelPending,
          materialKeys: ['l', 's'],
        }),
    },
    {
      label: 'Outer Pending',
      count: buckets.outerPending.length,
      tone: buckets.outerPending.length ? 'warn' : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Outer Pending',
          items: buckets.outerPending,
          materialKeys: ['o'],
        }),
    },
    {
      label: 'Bottle Pending',
      count: buckets.bottlePending.length,
      tone: buckets.bottlePending.length ? 'warn' : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Bottle Pending',
          items: buckets.bottlePending,
          materialKeys: ['b'],
        }),
    },
    {
      label: 'Cap Pending',
      count: buckets.capPending.length,
      tone: buckets.capPending.length ? 'warn' : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Cap Pending',
          items: buckets.capPending,
          materialKeys: ['c'],
        }),
    },
    {
      label: 'Tube Pending',
      count: buckets.tubePending.length,
      tone: buckets.tubePending.length ? 'warn' : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Tube Pending',
          items: buckets.tubePending,
          materialKeys: ['t'],
        }),
    },
    {
      label: 'Ready for Production',
      count: buckets.readyForProd.length,
      onClick: () =>
        onOpenDrilldown({
          title: 'Ready for Production',
          items: buckets.readyForProd,
          hideValues: true,
        }),
    },
    {
      label: 'In Production',
      count: buckets.inProd.length,
      onClick: () => onOpenDrilldown({ title: 'Production In Progress', items: buckets.inProd }),
    },
    {
      label: 'Ready to Dispatch',
      count: buckets.readyToDispatch.length,
      tone: buckets.readyToDispatch.length ? 'ok' : undefined,
      onClick: () =>
        onOpenDrilldown({ title: 'Ready to Dispatch', items: buckets.readyToDispatch }),
    },
    {
      label: 'Dispatched',
      count: buckets.dispatched.length,
      tone: 'ok',
      onClick: () => onOpenDrilldown({ title: 'Dispatched', items: buckets.dispatched }),
    },
    {
      label: 'Delay Risk (>7d)',
      count: buckets.delayRisk.length,
      tone: buckets.delayRisk.length ? 'crit' : undefined,
      onClick: () => onOpenDrilldown({ title: 'Design Delay Risk', items: buckets.delayRisk }),
    },
    {
      label: 'Cancelled',
      count: buckets.cancelled.length,
      onClick: () => onOpenDrilldown({ title: 'Cancelled Orders', items: buckets.cancelled }),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Empty State Onboarding */}
      {orders.length === 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Welcome to Dolgy Factory Planner
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Start by adding your Parties and Vendors in Masters, then create your first customer order.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {can('order') && (
              <>
                <button
                  type="button"
                  onClick={onOpenNewOrder}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Create First Order
                </button>
                {onOpenRepeatOrder && (
                  <button
                    type="button"
                    onClick={onOpenRepeatOrder}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                    Repeat Order
                  </button>
                )}
              </>
            )}
            {(can('masters') || can('party')) && (
              <button
                type="button"
                onClick={() => onNavigate('masters')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Open Masters
              </button>
            )}
          </div>
        </section>
      )}

      {/* Critical Alert Banner (if Design Delay Risk or Overdue Dispatch exists) */}
      {(buckets.delayRisk.length > 0 || buckets.delayed.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {buckets.delayRisk.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenDrilldown({ title: 'Design Delay Risk', items: buckets.delayRisk })
              }
              className="flex items-center justify-between gap-4 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-left hover:bg-red-100/70 dark:hover:bg-red-950/60 transition-colors"
            >
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-red-800 dark:text-red-300 tabular-nums">
                    Delay Risk: {buckets.delayRisk.length} item
                    {buckets.delayRisk.length > 1 ? 's' : ''} exceeded 7-day design SLA
                  </div>
                  <div className="text-xs text-red-700/80 dark:text-red-400">
                    Tap to review and log delay reasons
                  </div>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            </button>
          )}
          {buckets.delayed.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenDrilldown({ title: 'Delayed Products', items: buckets.delayed })
              }
              className="flex items-center justify-between gap-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-left hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <CalendarClock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-amber-900 dark:text-amber-300 tabular-nums">
                    {buckets.delayed.length} product{buckets.delayed.length > 1 ? 's' : ''} past
                    dispatch date
                  </div>
                  <div className="text-xs text-amber-800/80 dark:text-amber-400">
                    Tap to reschedule or expedite dispatch
                  </div>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() =>
            onOpenDrilldown({
              title: "Today's Planning",
              items: todayQueue.map((t) => t.item),
            })
          }
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <ClipboardList className="w-4 h-4 text-sky-700 dark:text-sky-400" />
          Today&apos;s Planning ({todayQueue.length})
        </button>
        <button
          type="button"
          onClick={() =>
            onOpenDrilldown({
              title: 'Pending Material Follow-up',
              items: buckets.followUp,
              enableMaterialBreakdown: true,
            })
          }
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          Material Follow-up ({buckets.followUp.length})
        </button>
        {can('material') && (
          <button
            type="button"
            onClick={() => onNavigate('bills')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Vendor Bill Entry
          </button>
        )}
        {can('order') && onOpenRepeatOrder && (
          <button
            type="button"
            onClick={onOpenRepeatOrder}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sm font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 text-sky-700 dark:text-sky-400" />
            Repeat Order
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <FileText className="w-4 h-4 text-slate-500" />
          Daily Report
        </button>
      </div>

      {/* Primary KPI Summary Strip */}
      <section className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() =>
              onOpenDrilldown({ title: 'Total Active Products', items: activeOrders })
            }
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-sky-500/60 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Products
            </div>
            <div className="text-3xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums font-display">
              {activeOrders.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Across {buckets.activePartiesCount} active parties
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('parties')}
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-sky-500/60 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Parties
            </div>
            <div className="text-3xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums font-display">
              {buckets.activePartiesCount}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              View party-wise dispatch queue
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenDrilldown({
                title: 'Ready for Production',
                items: buckets.readyForProd,
              })
            }
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-sky-500/60 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ready for Production
            </div>
            <div className="text-3xl font-bold text-sky-700 dark:text-sky-400 mt-1.5 tabular-nums font-display">
              {buckets.readyForProd.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {buckets.inProd.length} in production · {buckets.readyToDispatch.length} ready to dispatch
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenDrilldown({ title: 'Critical & Urgent Products', items: buckets.urgent })
            }
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-red-500/60 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Critical Priority
            </div>
            <div
              className={`text-3xl font-bold mt-1.5 tabular-nums font-display ${
                buckets.urgent.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {buckets.urgent.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {buckets.delayed.length} overdue · {buckets.readyToDispatch.length} ready to ship
            </div>
          </button>
        </div>

        {/* Stage Pipeline Filter Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {stageChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={chip.onClick}
              className="px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left"
            >
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                {chip.label}
              </span>
              <span
                className={`text-sm font-bold tabular-nums shrink-0 ${
                  chip.tone === 'crit'
                    ? 'text-red-600 dark:text-red-400'
                    : chip.tone === 'warn'
                      ? 'text-amber-700 dark:text-amber-400'
                      : chip.tone === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-white'
                }`}
              >
                {chip.count}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Priority Product Planning: Make-First Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Priority Queue — What Should We Make First?
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ranked by dispatch deadline, material readiness, and active delays
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setPriorityMode('party')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                priorityMode === 'party'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              By Party
            </button>
            <button
              type="button"
              onClick={() => setPriorityMode('product')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                priorityMode === 'product'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              By Product
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            {priorityMode === 'party' ? (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Party</th>
                    <th className="py-3 px-4">Products</th>
                    <th className="py-3 px-4 text-right">Items</th>
                    <th className="py-3 px-4">Sections</th>
                    <th className="py-3 px-4">Nearest Dispatch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {priorityParties.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        No active orders yet.
                      </td>
                    </tr>
                  ) : (
                    priorityParties.map((row) => (
                      <tr
                        key={row.party}
                        onClick={() =>
                          onOpenDrilldown({ title: `${row.party} — Active Orders`, items: row.list })
                        }
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 align-top">
                          <PriorityLabel priority={row.topPriority} />
                        </td>
                        <td className="py-3 px-4 align-top font-semibold text-slate-900 dark:text-white">
                          {row.party}
                        </td>
                        <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-300 max-w-md truncate">
                          {row.list.map((o) => o.product).join(', ')}
                        </td>
                        <td className="py-3 px-4 align-top text-right tabular-nums font-medium">
                          {row.list.length}
                        </td>
                        <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-400">
                          {row.secs.join(', ')}
                        </td>
                        <td className="py-3 px-4 align-top tabular-nums">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {formatShortDate(row.nearestDate)}
                          </span>
                          <div
                            className={`text-xs ${
                              row.minDays < 0
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {row.minDays < 0 ? `${-row.minDays}d late` : `${row.minDays}d left`}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Section</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4">Dispatch</th>
                    <th className="py-3 px-4">Current Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {priorityProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                        No active orders yet.
                      </td>
                    </tr>
                  ) : (
                    priorityProducts.map((o) => {
                      const d = daysUntilDispatch(o);
                      const batchSug = getBatchSuggestion(o);
                      return (
                        <tr
                          key={o.id}
                          onClick={() => onSelectOrderItem(o)}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4 align-top">
                            <PriorityLabel priority={computePriority(o)} />
                          </td>
                          <td className="py-3 px-4 align-top">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProductThumb item={o} size="sm" />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-white truncate">
                                  {o.product}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {o.party} · {o.id}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-300">
                            {o.sec}
                          </td>
                          <td className="py-3 px-4 align-top text-right tabular-nums font-medium">
                            <div>{o.qty.toLocaleString()}</div>
                            {batchSug.hasCustomBatch ? (
                              <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                                Batch: {batchSug.plannedBatchQty.toLocaleString()}
                              </div>
                            ) : (
                              batchSug.hasExtraBatch &&
                              o.stage === 3 && (
                                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                  Max: {batchSug.maxBatchQty.toLocaleString()}
                                </div>
                              )
                            )}
                            {o.stage >= 5 && o.finalQty && (
                              <div className="text-[11px] font-semibold whitespace-nowrap">
                                <div className="text-emerald-700 dark:text-emerald-400">
                                  Ready: {o.finalQty.toLocaleString()}
                                </div>
                                {getProductionWastage(o) > 0 && (
                                  <div className="text-amber-700 dark:text-amber-400">
                                    Wastage: {getProductionWastage(o).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 align-top tabular-nums">
                            <div>{formatShortDate(o.d)}</div>
                            <div
                              className={`text-xs ${
                                d < 0
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {d < 0 ? `${-d}d late` : `${d}d left`}
                            </div>
                          </td>
                          <td className="py-3 px-4 align-top font-medium text-slate-800 dark:text-slate-200">
                            {o.stage === 2 && !isMaterialsComplete(o)
                              ? 'Awaiting Materials'
                              : o.rep && o.stage === 1
                                ? 'Repeat: Packing Order'
                                : [
                                    'New Order',
                                    'Designing',
                                    'Materials Ready',
                                    'Ready for Production',
                                    'In Production',
                                    'Ready to Dispatch',
                                    'Dispatched',
                                  ][o.stage]}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* Section-wise Live Workload */}
      {sectionStats.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Section-Wise Live Workload
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {sectionStats.map((st) => (
              <button
                key={st.sec}
                type="button"
                onClick={() =>
                  onOpenDrilldown({ title: `${st.sec} Section`, items: st.list })
                }
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-sky-500/60 transition-colors space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white">{st.sec}</span>
                  <span className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                    {st.total} active
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Design</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {st.designing}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Material</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {st.matPending}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Production</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {st.readyOrProd}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Dispatch</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {st.rtd}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 2-Column Split: Today's Work & Upcoming Dispatch */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Today&apos;s Action Queue
          </h2>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
            {todayQueue.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                No urgent actions pending for today.
              </div>
            ) : (
              todayQueue.slice(0, 8).map(({ item, action, urgency }) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectOrderItem(item)}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProductThumb item={item} size="xs" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.product}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.party} · {action}
                      </div>
                    </div>
                  </div>
                  <PriorityLabel priority={urgency} />
                </button>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Upcoming Dispatch Horizon
          </h2>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            {upcomingBuckets.overdue.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-red-600 dark:text-red-400">
                  Overdue ({upcomingBuckets.overdue.length})
                </div>
                {upcomingBuckets.overdue.slice(0, 4).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onSelectOrderItem(o)}
                    className="w-full flex items-center justify-between py-1.5 text-sm hover:text-sky-700 dark:hover:text-sky-400 text-left"
                  >
                    <span className="font-medium truncate pr-3">
                      {o.product} <span className="text-xs text-slate-500">· {o.party}</span>
                    </span>
                    <span className="text-xs font-semibold text-red-600 dark:text-red-400 tabular-nums shrink-0">
                      {-daysUntilDispatch(o)}d late
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingBuckets.ranges.map((w) => (
                <div key={w.days} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span>Next {w.days} days</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      {w.list.length} items
                    </span>
                  </div>
                  {w.list.slice(0, 3).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onSelectOrderItem(o)}
                      className="w-full flex items-center justify-between py-1 text-sm hover:text-sky-700 dark:hover:text-sky-400 text-left"
                    >
                      <span className="truncate pr-3 text-slate-700 dark:text-slate-300">
                        {o.product}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {formatShortDate(o.d)}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Vendor Performance */}
      {vendorPerfRows.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Vendor Delivery Performance
            </h2>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['all', 'All Vendors'],
                  ...MATERIAL_TYPES.filter((m) => m.key !== 's').map((m) => [m.key, m.label] as const),
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setVendorTab(k)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    vendorTab === k
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                    <th className="py-2.5 px-4">Vendor</th>
                    <th className="py-2.5 px-4 text-right">Total Orders</th>
                    <th className="py-2.5 px-4 text-right">Pending</th>
                    <th className="py-2.5 px-4 text-right">Overdue</th>
                    <th className="py-2.5 px-4 text-right">Avg Delivery Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {vendorPerfRows.map((v) => (
                    <tr
                      key={v.vendor}
                      onClick={() => can('material') && onNavigate('mat-all')}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {v.vendor}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{v.total}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{v.pending}</td>
                      <td
                        className={`py-2.5 px-4 text-right tabular-nums font-semibold ${
                          v.overdue > 0 ? 'text-red-600 dark:text-red-400' : ''
                        }`}
                      >
                        {v.overdue}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {v.avgDays !== null ? `${v.avgDays} days` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Recent Floor Activity */}
      {recentActivity.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Recent Floor Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('work-log')}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
            >
              View full work log →
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Transition</th>
                    <th className="py-2.5 px-4">By</th>
                    <th className="py-2.5 px-4 text-right">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentActivity.map((ev, idx) => (
                    <tr
                      key={`${ev.item.id}_${ev.t}_${idx}`}
                      onClick={() => onSelectOrderItem(ev.item)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {ev.item.product}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {ev.item.party}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{ev.act}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                        {ev.from} → {ev.to}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{ev.by}</td>
                      <td className="py-2.5 px-4 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatShortDate(ev.t)} {formatTime(ev.t)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {hasMoreOrders && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            All live active orders + latest 500 historical items loaded ({buckets.dispatched.length.toLocaleString()}+ dispatched).
          </span>
          <button
            type="button"
            disabled={loadingMoreOrders}
            onClick={() => void loadMoreOrders()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
          >
            {loadingMoreOrders ? 'Loading older orders...' : 'Load 500 Older Orders'}
          </button>
        </div>
      )}
    </div>
  );
}
