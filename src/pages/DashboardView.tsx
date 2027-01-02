import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  Layers,
  Package,
  Plus,
  Receipt,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { DrilldownState, MaterialKey, NavPage, OrderItem } from '../types/factory';
import {
  collectMaterialEntries,
  daysUntilDispatch,
  formatShortDate,
  getBatchSuggestion,
  getDesignDelayDays,
  getItemStatusText,
  getMaterialPendingQty,
  getProductionWastage,
  hasPendingMaterialCheck,
  isActiveItem,
  isMaterialKeyPending,
  isMaterialOverdue,
  isMaterialsComplete,
  isWaitingForMaterials,
} from '../lib/factoryLogic';
import { ProductThumb } from '../components/ProductThumb';
import { OnboardingChecklist } from '../components/OnboardingChecklist';
import { CardsGridSkeleton, TableRowsSkeleton } from '../components/Skeletons';

type DispatchTab = 'due_soon' | 'overdue' | 'all';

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
    orders: allOrders,
    scopedOrders: orders,
    workspaceScope,
    ownCompanyFilter,
    getOrderType,
    packingStocks,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
    can,
    dataLoading,
  } = useFactory();

  const [dispatchTab, setDispatchTab] = useState<DispatchTab>('due_soon');

  const activeOrders = useMemo(() => orders.filter(isActiveItem), [orders]);

  const buckets = useMemo(() => {
    const designing = activeOrders.filter((o) => o.stage <= 1);
    const labelPending = activeOrders.filter(
      (o) => o.stage === 2 && (isMaterialKeyPending(o, 'l') || isMaterialKeyPending(o, 's'))
    );
    const outerPending = activeOrders.filter(
      (o) => o.stage === 2 && isMaterialKeyPending(o, 'o')
    );
    const innerPending = activeOrders.filter(
      (o) => o.stage === 2 && isMaterialKeyPending(o, 'i')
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
    const matCheckPending = activeOrders.filter(hasPendingMaterialCheck);
    const matWaiting = activeOrders.filter(isWaitingForMaterials);
    const vendorLateItems = matWaiting.filter((o) =>
      Object.values(o.mat || {}).some((list) =>
        (list || []).some((m) => !m.pendingOrder && isMaterialOverdue(m))
      )
    );
    const actionNeededMap = new Map<string, OrderItem>();
    for (const o of matCheckPending) actionNeededMap.set(o.id, o);
    for (const o of vendorLateItems) actionNeededMap.set(o.id, o);
    const actionNeeded = Array.from(actionNeededMap.values());

    const readyForProd = activeOrders.filter(
      (o) => o.stage === 3 || (o.stage === 2 && isMaterialsComplete(o))
    );
    const inProd = activeOrders.filter((o) => o.stage === 4);
    const readyToDispatch = activeOrders.filter((o) => o.stage === 5);
    const dispatched = orders.filter((o) => !o.cancel && o.stage === 6);
    const delayed = activeOrders.filter((o) => daysUntilDispatch(o) < 0);
    const dueNext7 = activeOrders.filter((o) => {
      const dd = daysUntilDispatch(o);
      return dd >= 0 && dd <= 7;
    });
    const dueSoonAndOverdue = activeOrders
      .filter((o) => daysUntilDispatch(o) <= 7)
      .sort((a, b) => daysUntilDispatch(a) - daysUntilDispatch(b));
    const delayRisk = activeOrders.filter((o) => getDesignDelayDays(o) > 0);
    const activePartiesCount = new Set(activeOrders.map((o) => o.party)).size;

    return {
      designing,
      labelPending,
      outerPending,
      innerPending,
      bottlePending,
      capPending,
      tubePending,
      matCheckPending,
      matWaiting,
      vendorLateItems,
      actionNeeded,
      readyForProd,
      inProd,
      readyToDispatch,
      dispatched,
      delayed,
      dueNext7,
      dueSoonAndOverdue,
      delayRisk,
      activePartiesCount,
    };
  }, [activeOrders, orders]);

  const dispatchList = useMemo(() => {
    const sorted = [...activeOrders].sort((a, b) => daysUntilDispatch(a) - daysUntilDispatch(b));
    if (dispatchTab === 'overdue') {
      return sorted.filter((o) => daysUntilDispatch(o) < 0);
    }
    if (dispatchTab === 'due_soon') {
      return sorted.filter((o) => daysUntilDispatch(o) <= 7);
    }
    return sorted;
  }, [activeOrders, dispatchTab]);

  const stockSummary = useMemo(() => {
    const ownProductNames = new Set(
      allOrders
        .filter((o) => getOrderType(o) === 'own')
        .map((o) => (o.product || '').trim().toLowerCase())
    );
    const tpProductNames = new Set(
      allOrders
        .filter((o) => getOrderType(o) === 'third_party')
        .map((o) => (o.product || '').trim().toLowerCase())
    );
    const scopedProductNames = new Set(
      orders.map((o) => (o.product || '').trim().toLowerCase())
    );

    const filteredStocks = packingStocks.filter((s) => {
      const k = (s.product || '').trim().toLowerCase();
      if (workspaceScope === 'all') return true;
      if (workspaceScope === 'own') return scopedProductNames.has(k);
      // Third-party scope: hide products that belong exclusively to own-company orders
      if (ownProductNames.has(k) && !tpProductNames.has(k)) return false;
      return true;
    });

    let labelPcs = 0;
    let outerPcs = 0;
    let labelItems = 0;
    let outerItems = 0;
    for (const s of filteredStocks) {
      if (s.labelStock > 0) {
        labelItems++;
        labelPcs += s.labelStock;
      }
      if (s.outerStock > 0) {
        outerItems++;
        outerPcs += s.outerStock;
      }
    }
    return { labelPcs, outerPcs, labelItems, outerItems };
  }, [allOrders, getOrderType, orders, packingStocks, workspaceScope]);

  const vendorPendingRows = useMemo(() => {
    const entries = collectMaterialEntries(orders, 'all');
    const vendorNames = [...new Set(entries.map((e) => e.mat.vendor))].sort();
    return vendorNames
      .map((vendor) => {
        const mine = entries.filter((e) => e.mat.vendor === vendor);
        const pending = mine.filter((e) => getMaterialPendingQty(e.mat) > 0).length;
        const overdue = mine.filter((e) => isMaterialOverdue(e.mat)).length;
        return { vendor, pending, overdue };
      })
      .filter((v) => v.pending > 0 || v.overdue > 0)
      .sort((a, b) => b.overdue - a.overdue || b.pending - a.pending)
      .slice(0, 6);
  }, [orders]);

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <CardsGridSkeleton count={4} />
        <TableRowsSkeleton rows={6} cols={5} />
      </div>
    );
  }

  const pipelineSteps = [
    {
      step: '1',
      label: 'Designing',
      sub: 'Upload final design',
      count: buckets.designing.length,
      onClick: () =>
        onOpenDrilldown({
          title: 'Designing & New Orders',
          items: buckets.designing,
          hideValues: true,
          stageFilter: 'designing',
        }),
    },
    {
      step: '2',
      label: 'Material Check',
      sub: 'Check stock & order',
      count: buckets.matCheckPending.length,
      tone: buckets.matCheckPending.length > 0 ? ('alert' as const) : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Material Check & Order',
          items: buckets.matCheckPending,
          enableMaterialBreakdown: true,
          stageFilter: 'mat_check',
        }),
    },
    {
      step: '3',
      label: 'Waiting Material',
      sub: 'Ordered from vendor',
      count: buckets.matWaiting.length,
      tone: buckets.matWaiting.length > 0 ? ('warn' as const) : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Waiting for Packing Material',
          items: buckets.matWaiting,
          enableMaterialBreakdown: true,
          stageFilter: 'mat_waiting',
        }),
    },
    {
      step: '4',
      label: 'Ready to Make',
      sub: 'Materials received',
      count: buckets.readyForProd.length,
      onClick: () =>
        onOpenDrilldown({
          title: 'Ready for Production',
          items: buckets.readyForProd,
          hideValues: true,
          stageFilter: 'ready',
        }),
    },
    {
      step: '5',
      label: 'In Production',
      sub: 'Currently manufacturing',
      count: buckets.inProd.length,
      onClick: () =>
        onOpenDrilldown({
          title: 'In Production',
          items: buckets.inProd,
          hideValues: true,
          stageFilter: 'in_prod',
        }),
    },
    {
      step: '6',
      label: 'Ready to Dispatch',
      sub: 'Packed & ready',
      count: buckets.readyToDispatch.length,
      tone: buckets.readyToDispatch.length > 0 ? ('ok' as const) : undefined,
      onClick: () =>
        onOpenDrilldown({
          title: 'Ready to Dispatch',
          items: buckets.readyToDispatch,
          stageFilter: 'dispatch',
        }),
    },
  ];

  const materialQuickLinks: {
    key: MaterialKey;
    label: string;
    page: NavPage;
    items: OrderItem[];
  }[] = [
    { key: 'l', label: 'Label', page: 'mat-l', items: buckets.labelPending },
    { key: 'o', label: 'Outer', page: 'mat-o', items: buckets.outerPending },
    { key: 'i', label: 'Inner', page: 'mat-i', items: buckets.innerPending },
    { key: 't', label: 'Tube', page: 'mat-t', items: buckets.tubePending },
    { key: 'b', label: 'Bottle', page: 'mat-b', items: buckets.bottlePending },
    { key: 'c', label: 'Cap', page: 'mat-c', items: buckets.capPending },
  ];

  const shortcutItems: {
    label: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
    onClick: () => void;
  }[] = [
    {
      label: 'Pending Orders',
      detail: `${activeOrders.length} active products`,
      icon: ClipboardList,
      visible: true,
      onClick: () => onNavigate('pending'),
    },
    {
      label: 'Active Parties',
      detail: `${buckets.activePartiesCount} parties with open orders`,
      icon: Building2,
      visible: true,
      onClick: () => onNavigate('parties'),
    },
    {
      label: 'Production Planning',
      detail: `${buckets.readyForProd.length} ready · ${buckets.inProd.length} running`,
      icon: Layers,
      visible: true,
      onClick: () => onNavigate('planning'),
    },
    {
      label: 'Label Stock',
      detail: `${stockSummary.labelPcs.toLocaleString()} pcs (${stockSummary.labelItems} items)`,
      icon: Boxes,
      visible: true,
      onClick: () => onNavigate('stock-l'),
    },
    {
      label: 'Outer Stock',
      detail: `${stockSummary.outerPcs.toLocaleString()} pcs (${stockSummary.outerItems} items)`,
      icon: Boxes,
      visible: true,
      onClick: () => onNavigate('stock-o'),
    },
    {
      label: 'Vendor Bill Entry',
      detail: 'Receive packing materials by bill',
      icon: Receipt,
      visible: can('material'),
      onClick: () => onNavigate('bills'),
    },
    {
      label: 'Daily & Pending Reports',
      detail: 'Download & share daily summaries',
      icon: FileText,
      visible: true,
      onClick: () => onNavigate('reports'),
    },
  ];

  return (
    <>
      <div className="mb-4 lg:mb-6">
        <OnboardingChecklist onNavigate={onNavigate} onOpenNewOrder={onOpenNewOrder} />
      </div>

      {/* Dedicated Blinkit-Clean Mobile App Home (Desktop 100% Untouched) */}
      <div className="lg:hidden space-y-4">
        {/* 1. Horizontal Highlight Strip (matches "Special deals for you!") */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900 dark:text-white">
              Priority alerts for you
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('digest')}
              className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400"
            >
              Morning Digest →
            </button>
          </div>
          <div className="-mx-3.5 px-3.5 overflow-x-auto no-scrollbar">
            <div className="flex items-stretch gap-3 pb-1">
              {[
                {
                  id: 'overdue',
                  title: 'Overdue Dispatch',
                  count: buckets.delayed.length,
                  note: buckets.delayed.length > 0 ? 'Past target dispatch date' : 'All dispatches on time',
                  footer: buckets.delayed.length > 0 ? 'Action needed. Review delayed items' : 'Schedule is running smoothly',
                  bg: 'bg-[#FFF3F3] dark:bg-red-950/30 border-red-100 dark:border-red-900/60',
                  iconBg: 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400',
                  footerText: 'text-red-900 dark:text-red-200',
                  cta: 'VIEW',
                  icon: CalendarClock,
                  onClick: () => onOpenDrilldown({ title: 'Overdue Orders', items: buckets.delayed }),
                },
                {
                  id: 'matcheck',
                  title: 'Material Check',
                  count: buckets.matCheckPending.length,
                  note: `${buckets.vendorLateItems.length} vendor follow-up late`,
                  footer: buckets.matCheckPending.length > 0 ? 'Check stock & place packing orders' : 'All packing checks done',
                  bg: 'bg-[#F4F0FF] dark:bg-violet-950/30 border-violet-100 dark:border-violet-900/60',
                  iconBg: 'bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300',
                  footerText: 'text-violet-950 dark:text-violet-200',
                  cta: 'CHECK',
                  icon: Package,
                  onClick: () =>
                    onOpenDrilldown({
                      title: 'Material Check & Order',
                      items: buckets.matCheckPending,
                      enableMaterialBreakdown: true,
                      stageFilter: 'mat_check',
                    }),
                },
                {
                  id: 'dispatch',
                  title: 'Ready to Dispatch',
                  count: buckets.readyToDispatch.length,
                  note: `${buckets.inProd.length} items running in production`,
                  footer: buckets.readyToDispatch.length > 0 ? 'Packed & ready to send out' : 'No packed orders waiting',
                  bg: 'bg-[#EEFBF0] dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/60',
                  iconBg: 'bg-emerald-100 dark:bg-emerald-900/50 text-[#2D8B19] dark:text-emerald-400',
                  footerText: 'text-emerald-950 dark:text-emerald-200',
                  cta: 'OPEN',
                  icon: CheckCircle2,
                  onClick: () =>
                    onOpenDrilldown({
                      title: 'Ready to Dispatch',
                      items: buckets.readyToDispatch,
                      stageFilter: 'dispatch',
                    }),
                },
                {
                  id: 'design',
                  title: 'Design Delay (>7d)',
                  count: buckets.delayRisk.length,
                  note: `${buckets.designing.length} total in designing`,
                  footer: buckets.delayRisk.length > 0 ? 'Follow up on artwork approval' : 'All designs inside 7d SLA',
                  bg: 'bg-[#FFF8EB] dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/60',
                  iconBg: 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300',
                  footerText: 'text-amber-950 dark:text-amber-200',
                  cta: 'OPEN',
                  icon: AlertTriangle,
                  onClick: () =>
                    onOpenDrilldown({
                      title: 'Design Delay (>7 days)',
                      items: buckets.delayRisk,
                    }),
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={card.onClick}
                    className={`w-[276px] shrink-0 rounded-2xl border p-2 text-left flex flex-col justify-between gap-2 active:scale-[0.98] transition-transform ${card.bg}`}
                  >
                    <div className="bg-white dark:bg-slate-900 rounded-xl p-3 flex items-center justify-between gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[14px] font-bold text-slate-900 dark:text-white leading-tight truncate">
                            {card.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                            <strong className="text-slate-900 dark:text-white text-[13px]">{card.count}</strong> items · {card.note}
                          </div>
                        </div>
                      </div>
                      <span className="px-3.5 py-1.5 rounded-lg border border-[#2D8B19] text-[#2D8B19] dark:border-emerald-500 dark:text-emerald-400 text-[11px] font-extrabold tracking-wide shrink-0 bg-white dark:bg-slate-900">
                        {card.cta}
                      </span>
                    </div>
                    <div className={`px-2 pb-0.5 flex items-center gap-2 text-[11.5px] font-medium leading-snug ${card.footerText}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 opacity-70" />
                      <span className="truncate">{card.footer}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Clean White Pipeline Counter Strip */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] px-2 py-3 overflow-x-auto no-scrollbar">
          <div className="flex items-stretch divide-x divide-slate-100 dark:divide-slate-800 min-w-max">
            {pipelineSteps.map((s) => (
              <button
                key={s.step}
                type="button"
                onClick={s.onClick}
                className="min-w-[74px] px-2.5 flex flex-col items-center justify-center text-center active:opacity-70 transition-opacity"
              >
                <span
                  className={`text-[19px] font-extrabold font-display tabular-nums leading-none ${
                    s.tone === 'alert'
                      ? 'text-sky-700 dark:text-sky-400'
                      : s.tone === 'warn'
                        ? 'text-amber-700 dark:text-amber-400'
                        : s.tone === 'ok'
                          ? 'text-[#2D8B19] dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {s.count}
                </span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-1.5 whitespace-nowrap">
                  {s.label === 'Material Check'
                    ? 'Mat Check'
                    : s.label === 'Waiting Material'
                      ? 'Waiting'
                      : s.label === 'Ready to Make'
                        ? 'Ready'
                        : s.label === 'In Production'
                          ? 'In Prod'
                          : s.label === 'Ready to Dispatch'
                            ? 'Dispatch'
                            : s.label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 3. Main Blinkit-Style Grouped "Shipment" Card (Dispatch Schedule) */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-100 dark:border-amber-900/60 flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                  {dispatchTab === 'overdue'
                    ? 'Overdue Dispatches'
                    : dispatchTab === 'all'
                      ? 'All Active Orders'
                      : 'Dispatch in next 7 days'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  Shipment of {dispatchList.length} item{dispatchList.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pending')}
              className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 whitespace-nowrap shrink-0"
            >
              See all
            </button>
          </div>

          <div className="px-4 pb-3">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F4F6FA] dark:bg-slate-800">
              {(
                [
                  ['due_soon', 'Next 7d'],
                  ['overdue', `Late (${buckets.delayed.length})`],
                  ['all', `All (${activeOrders.length})`],
                ] as const
              ).map(([tabId, tabLabel]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setDispatchTab(tabId)}
                  className={`min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    dispatchTab === tabId
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>
          </div>

          {dispatchList.length === 0 ? (
            <div className="px-6 py-10 border-t border-slate-100 dark:border-slate-800 text-center text-sm text-slate-500 space-y-2">
              <CheckCircle2 className="w-7 h-7 text-[#2D8B19] mx-auto" />
              <div>
                {dispatchTab === 'overdue'
                  ? 'No overdue orders right now.'
                  : dispatchTab === 'due_soon'
                    ? 'Nothing due in the next 7 days.'
                    : 'No active orders right now.'}
              </div>
            </div>
          ) : (
            <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {dispatchList.slice(0, 12).map((o) => {
                const days = daysUntilDispatch(o);
                const stageText = getItemStatusText(o);
                const isLate = days < 0;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onSelectOrderItem(o)}
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors"
                  >
                    <div className="w-[68px] h-[68px] rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                      <ProductThumb item={o} size="md" enableZoom={false} />
                    </div>

                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="text-[14.5px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                        {o.product}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {o.qty.toLocaleString()} pcs · {o.party}
                      </div>
                      <div className="pt-0.5">
                        <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5 truncate inline-block max-w-full">
                          {stageText}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`min-w-[68px] h-9 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center shadow-[0_1px_2px_rgba(45,139,25,0.2)] ${
                          isLate ? 'bg-red-600 dark:bg-red-600' : 'bg-[#2D8B19] dark:bg-emerald-600'
                        }`}
                      >
                        {isLate ? `${-days}d late` : days === 0 ? 'Today' : 'Open'}
                      </span>
                      <span className="text-[11.5px] font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatShortDate(o.d)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Material Pending Quick Row */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Material pending</h2>
            {can('material') && (
              <button
                type="button"
                onClick={() => onNavigate('mat-all')}
                className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400"
              >
                See all →
              </button>
            )}
          </div>
          <div className="-mx-3.5 px-3.5 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 pb-0.5">
              {materialQuickLinks.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    if (can('material')) {
                      onNavigate(m.page);
                    } else {
                      onOpenDrilldown({
                        title: `${m.label} Pending`,
                        items: m.items,
                        materialKeys: m.key === 'l' ? ['l', 's'] : [m.key],
                      });
                    }
                  }}
                  className="shrink-0 h-10 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 active:scale-95 transition-transform tabular-nums"
                >
                  <span>{m.label}</span>
                  <span
                    className={`font-extrabold ${
                      m.items.length > 0 ? 'text-[#2D8B19] dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {m.items.length}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Quick Shortcuts White Card */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          {can('material') && (
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50 dark:active:bg-slate-800"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4 text-[#2D8B19] dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">Vendor Bill Entry</div>
                  <div className="text-xs text-slate-500 truncate">Receive packing material &amp; update bill</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          )}
          {shortcutItems
            .filter((s) => s.visible)
            .map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.label}
                  type="button"
                  onClick={s.onClick}
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50 dark:active:bg-slate-800"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F4F6FA] dark:bg-slate-800 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {s.label}
                      </div>
                      <div className="text-xs text-slate-500 truncate tabular-nums">{s.detail}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
        </section>

        {hasMoreOrders && (
          <button
            type="button"
            disabled={loadingMoreOrders}
            onClick={() => void loadMoreOrders()}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {loadingMoreOrders ? 'Loading older orders...' : 'Load 500 Older Orders'}
          </button>
        )}
      </div>

      {/* Desktop Dashboard (Blinkit-Clean Cohesive Design) */}
      <div className="hidden lg:block space-y-6">
        {/* Header */}
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
              {workspaceScope === 'own'
                ? ownCompanyFilter === 'ALL'
                  ? 'Encyclo Group Overview'
                  : `${ownCompanyFilter} Overview`
                : workspaceScope === 'third_party'
                  ? 'Third-Party Overview'
                  : 'All Factory Overview'}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {activeOrders.length} active items · {buckets.activePartiesCount}{' '}
              {workspaceScope === 'own' ? 'companies' : 'parties'} · {buckets.dueNext7.length} due in next 7 days
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('digest')}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.04)] text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Morning Digest
              <ArrowRight className="w-3.5 h-3.5 text-[#2D8B19] dark:text-emerald-400" />
            </button>
            {can('material') && (
              <button
                type="button"
                onClick={() => onNavigate('bills')}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.04)] text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Receipt className="w-3.5 h-3.5 text-[#2D8B19] dark:text-emerald-400 shrink-0" />
                Vendor Bill
              </button>
            )}
          </div>
        </div>

        {/* Empty State Onboarding */}
        {orders.length === 0 && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                {workspaceScope === 'own'
                  ? ownCompanyFilter === 'ALL'
                    ? 'No Encyclo Group Orders Yet'
                    : `No Orders Yet for ${ownCompanyFilter}`
                  : workspaceScope === 'third_party'
                    ? 'No Third-Party Orders Yet'
                    : 'Welcome to Dolgy Factory Planner'}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {workspaceScope === 'own'
                  ? 'Your Encyclo companies (Encyclo Healthcare, Encyclo Wellness Pvt. Ltd.) are ready. Create your first in-house manufacturing order.'
                  : 'Start by adding your Parties and Vendors in Masters, then create your first customer order.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {can('order') && (
                <button
                  type="button"
                  onClick={onOpenNewOrder}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] text-white text-sm font-bold transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  {workspaceScope === 'own' ? 'Create Encyclo Order' : 'Create First Order'}
                </button>
              )}
              {(can('masters') || can('party')) && (
                <button
                  type="button"
                  onClick={() => onNavigate('masters')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Open Masters
                </button>
              )}
            </div>
          </section>
        )}

        {/* 1. Pastel-Framed Priority Alert Cards (Matches Mobile Highlight Strip) */}
        <section className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              id: 'overdue',
              title: 'Overdue Dispatch',
              count: buckets.delayed.length,
              note: buckets.delayed.length > 0 ? 'Past target date' : 'All on schedule',
              footer:
                buckets.delayed.length > 0
                  ? 'Action needed. Review delayed items'
                  : 'Schedule is running smoothly',
              bg: 'bg-[#FFF3F3] dark:bg-red-950/30 border-red-100/90 dark:border-red-900/60',
              iconBg: 'bg-red-100/80 dark:bg-red-900/50 text-red-600 dark:text-red-400',
              footerText: 'text-red-900 dark:text-red-200',
              cta: 'VIEW',
              icon: CalendarClock,
              onClick: () => onOpenDrilldown({ title: 'Overdue Orders', items: buckets.delayed }),
            },
            {
              id: 'matcheck',
              title: 'Material Check',
              count: buckets.matCheckPending.length,
              note: `${buckets.vendorLateItems.length} vendor late`,
              footer:
                buckets.matCheckPending.length > 0
                  ? 'Check stock & place packing orders'
                  : 'All packing checks complete',
              bg: 'bg-[#F4F0FF] dark:bg-violet-950/30 border-violet-100/90 dark:border-violet-900/60',
              iconBg: 'bg-violet-100/80 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300',
              footerText: 'text-violet-950 dark:text-violet-200',
              cta: 'CHECK',
              icon: Package,
              onClick: () =>
                onOpenDrilldown({
                  title: 'Material Check & Order',
                  items: buckets.matCheckPending,
                  enableMaterialBreakdown: true,
                  stageFilter: 'mat_check',
                }),
            },
            {
              id: 'dispatch',
              title: 'Ready to Dispatch',
              count: buckets.readyToDispatch.length,
              note: `${buckets.inProd.length} in production`,
              footer:
                buckets.readyToDispatch.length > 0
                  ? 'Packed & ready to send out'
                  : 'No packed orders waiting',
              bg: 'bg-[#EEFBF0] dark:bg-emerald-950/30 border-emerald-100/90 dark:border-emerald-900/60',
              iconBg: 'bg-emerald-100/80 dark:bg-emerald-900/50 text-[#2D8B19] dark:text-emerald-400',
              footerText: 'text-emerald-950 dark:text-emerald-200',
              cta: 'OPEN',
              icon: CheckCircle2,
              onClick: () =>
                onOpenDrilldown({
                  title: 'Ready to Dispatch',
                  items: buckets.readyToDispatch,
                  stageFilter: 'dispatch',
                }),
            },
            {
              id: 'design',
              title: 'Design Delay (>7d)',
              count: buckets.delayRisk.length,
              note: `${buckets.designing.length} designing`,
              footer:
                buckets.delayRisk.length > 0
                  ? 'Follow up on artwork approval'
                  : 'All designs within 7-day target',
              bg: 'bg-[#FFF8EB] dark:bg-amber-950/30 border-amber-100/90 dark:border-amber-900/60',
              iconBg: 'bg-amber-100/80 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300',
              footerText: 'text-amber-950 dark:text-amber-200',
              cta: 'OPEN',
              icon: AlertTriangle,
              onClick: () =>
                onOpenDrilldown({
                  title: 'Design Delay (>7 days)',
                  items: buckets.delayRisk,
                }),
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className={`rounded-2xl border p-2.5 text-left flex flex-col justify-between gap-2.5 hover:shadow-[0_4px_16px_rgba(15,23,42,0.06)] active:scale-[0.99] transition-[box-shadow,transform] ${card.bg}`}
              >
                <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-tight truncate">
                        {card.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                        <strong className="text-slate-900 dark:text-white text-sm font-extrabold font-display">
                          {card.count}
                        </strong>{' '}
                        · {card.note}
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg border border-[#2D8B19] text-[#2D8B19] dark:border-emerald-500 dark:text-emerald-400 text-[11px] font-bold tracking-wide shrink-0 bg-white dark:bg-slate-900">
                    {card.cta}
                  </span>
                </div>
                <div className={`px-2 pb-0.5 text-xs font-medium leading-snug truncate ${card.footerText}`}>
                  {card.footer}
                </div>
              </button>
            );
          })}
        </section>

        {/* 2. Single Clean White Pipeline Counter Bar + Material Quick Links */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Where orders stand right now
            </h2>
            <button
              type="button"
              onClick={() =>
                onOpenDrilldown({ title: 'Dispatched Orders', items: buckets.dispatched })
              }
              className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline tabular-nums whitespace-nowrap"
            >
              View Dispatched ({buckets.dispatched.length}) →
            </button>
          </div>

          <div className="grid grid-cols-6 divide-x divide-slate-100 dark:divide-slate-800">
            {pipelineSteps.map((s) => (
              <button
                key={s.step}
                type="button"
                onClick={s.onClick}
                className="px-4 py-5 text-left hover:bg-[#F4F6FA]/70 dark:hover:bg-slate-800/40 transition-colors group"
              >
                <div className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                  Step {s.step}
                </div>
                <div
                  className={`text-2xl font-extrabold font-display tabular-nums mt-1 leading-none ${
                    s.tone === 'alert'
                      ? 'text-violet-700 dark:text-violet-400'
                      : s.tone === 'warn'
                        ? 'text-amber-700 dark:text-amber-400'
                        : s.tone === 'ok'
                          ? 'text-[#2D8B19] dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {s.count}
                </div>
                <div className="text-[13px] font-bold text-slate-900 dark:text-white mt-2 truncate group-hover:text-[#2D8B19] dark:group-hover:text-emerald-400 transition-colors">
                  {s.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {s.sub}
                </div>
              </button>
            ))}
          </div>

          <div className="px-6 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
                Material Pending:
              </span>
              {materialQuickLinks.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    if (can('material')) {
                      onNavigate(m.page);
                    } else {
                      onOpenDrilldown({
                        title: `${m.label} Pending`,
                        items: m.items,
                        materialKeys: m.key === 'l' ? ['l', 's'] : [m.key],
                      });
                    }
                  }}
                  className="h-8 px-3 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 hover:border-[#2D8B19]/60 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors tabular-nums whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  <span>{m.label}</span>
                  <span
                    className={`font-extrabold ${
                      m.items.length > 0 ? 'text-[#2D8B19] dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {m.items.length}
                  </span>
                </button>
              ))}
            </div>
            {can('material') && (
              <button
                type="button"
                onClick={() => onNavigate('mat-all')}
                className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                All materials →
              </button>
            )}
          </div>
        </section>

        {/* 3. Main 2-Column Content: Shipment-Style Dispatch Schedule + Quick Navigation */}
        <section className="grid grid-cols-12 gap-6 items-start">
          {/* Upcoming Dispatches */}
          <div className="col-span-8 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#FFF8EB] dark:bg-amber-950/50 border border-amber-100/90 dark:border-amber-900/60 flex items-center justify-center shrink-0">
                  <CalendarClock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white font-display leading-tight">
                    {dispatchTab === 'overdue'
                      ? 'Overdue Dispatches'
                      : dispatchTab === 'all'
                        ? 'All Active Orders'
                        : 'Dispatch in next 7 days'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    Shipment of {dispatchList.length} item{dispatchList.length === 1 ? '' : 's'} · click any item to update stage
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F4F6FA] dark:bg-slate-800 rounded-full shrink-0">
                {(
                  [
                    ['due_soon', 'Next 7 Days'],
                    ['overdue', `Late (${buckets.delayed.length})`],
                    ['all', 'All Active'],
                  ] as const
                ).map(([tabId, tabLabel]) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setDispatchTab(tabId)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 ${
                      dispatchTab === tabId
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {dispatchList.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-[#2D8B19] mx-auto" />
                  <div>
                    {dispatchTab === 'overdue'
                      ? 'No overdue items right now.'
                      : dispatchTab === 'due_soon'
                        ? 'No items due in the next 7 days.'
                        : 'No active orders right now.'}
                  </div>
                </div>
              ) : (
                dispatchList.slice(0, 10).map((o) => {
                  const days = daysUntilDispatch(o);
                  const batchSug = getBatchSuggestion(o);
                  const stageText = getItemStatusText(o);
                  const isLate = days < 0;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onSelectOrderItem(o)}
                      className="w-full px-6 py-3.5 text-left hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 flex items-center gap-4 transition-colors"
                    >
                      <div className="w-14 h-14 rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                        <ProductThumb item={o} size="sm" enableZoom={false} />
                      </div>

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                          {o.product}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {o.party}
                          {workspaceScope === 'all' && getOrderType(o) === 'own' ? ' · Own' : ''} · {o.qty.toLocaleString()} pcs
                          {batchSug.hasCustomBatch
                            ? ` (Batch ${batchSug.plannedBatchQty.toLocaleString()})`
                            : ''}
                          {o.stage >= 5 && o.finalQty
                            ? ` · Ready ${o.finalQty.toLocaleString()}${getProductionWastage(o) > 0 ? ` (${getProductionWastage(o)} waste)` : ''}`
                            : ''}
                        </div>
                        <div className="pt-0.5">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5 inline-block max-w-full truncate">
                            {stageText}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`min-w-[80px] h-9 px-3.5 rounded-xl text-white text-xs font-bold flex items-center justify-center tabular-nums ${
                            isLate
                              ? 'bg-red-600'
                              : 'bg-[#2D8B19] dark:bg-emerald-600 shadow-[0_1px_2px_rgba(45,139,25,0.2)]'
                          }`}
                        >
                          {isLate ? `${-days}d late` : days === 0 ? 'Today' : `${days}d left`}
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatShortDate(o.d)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {dispatchList.length > 0 && (
              <div className="px-6 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  Showing {Math.min(10, dispatchList.length)} of {dispatchList.length} items
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('pending')}
                  className="font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  Open Pending Orders
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Quick Navigation + Vendors With Pending Items */}
          <div className="col-span-4 space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white font-display">
                  Quick Navigation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Jump directly to any workflow
                </p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {shortcutItems
                  .filter((s) => s.visible)
                  .map((s) => {
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.label}
                        type="button"
                        onClick={s.onClick}
                        className="w-full px-5 py-3 text-left hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 flex items-center justify-between gap-3 transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#F4F6FA] dark:bg-slate-800 group-hover:bg-[#EEFBF0] dark:group-hover:bg-emerald-950/50 flex items-center justify-center shrink-0 transition-colors">
                            <Icon className="w-4 h-4 text-slate-700 dark:text-slate-300 group-hover:text-[#2D8B19] dark:group-hover:text-emerald-400 transition-colors" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {s.label}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                              {s.detail}
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#2D8B19] shrink-0 transition-colors" />
                      </button>
                    );
                  })}
              </div>
            </div>

            {vendorPendingRows.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white font-display">
                    Vendors With Pending Items
                  </h2>
                  {can('material') && (
                    <button
                      type="button"
                      onClick={() => onNavigate('mat-all')}
                      className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline whitespace-nowrap"
                    >
                      View all →
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {vendorPendingRows.map((v) => (
                    <button
                      key={v.vendor}
                      type="button"
                      onClick={() => can('material') && onNavigate('mat-all')}
                      className="w-full px-5 py-3 text-left hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 flex items-center justify-between gap-3 text-sm transition-colors"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {v.vendor}
                      </span>
                      <span className="text-xs tabular-nums shrink-0 text-slate-600 dark:text-slate-300 font-medium">
                        {v.pending} pending
                        {v.overdue > 0 && (
                          <span className="ml-1.5 font-bold text-red-600 dark:text-red-400">
                            · {v.overdue} overdue
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {hasMoreOrders && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              All live active orders + latest 500 historical items loaded ({buckets.dispatched.length.toLocaleString()}+ dispatched).
            </span>
            <button
              type="button"
              disabled={loadingMoreOrders}
              onClick={() => void loadMoreOrders()}
              className="px-4 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              {loadingMoreOrders ? 'Loading older orders...' : 'Load 500 Older Orders'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
