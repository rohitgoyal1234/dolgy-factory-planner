import { useMemo } from 'react';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Copy,
  MessageCircle,
  Package,
  Truck,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { NavPage, OrderItem } from '../types/factory';
import {
  collectMaterialEntries,
  daysUntilDispatch,
  formatShortDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  isActiveItem,
  isMaterialOverdue,
  isoDate,
  todayMidnightMs,
} from '../lib/factoryLogic';
import { buildWhatsAppHref, copyTextSafely, formatMorningDigestMessage } from '../lib/shareUtils';
import { ProductThumb } from '../components/ProductThumb';

export function DigestView({
  onSelectOrderItem,
  onNavigate,
}: {
  onSelectOrderItem: (item: OrderItem) => void;
  onNavigate: (page: NavPage) => void;
}) {
  const {
    scopedOrders: orders,
    workspaceScope,
    ownCompanyFilter,
    packingStocks,
    containerStocks,
    vendors,
    showToast,
  } = useFactory();

  const todayIso = isoDate(todayMidnightMs());
  const scopeLabel =
    workspaceScope === 'own'
      ? ownCompanyFilter === 'ALL'
        ? 'Encyclo Group'
        : ownCompanyFilter
      : workspaceScope === 'third_party'
        ? 'Third Party'
        : 'All Factory';

  const active = useMemo(() => orders.filter(isActiveItem), [orders]);

  const dueToday = useMemo(
    () => active.filter((o) => o.d === todayIso).sort((a, b) => a.party.localeCompare(b.party)),
    [active, todayIso]
  );

  const overdue = useMemo(
    () =>
      active
        .filter((o) => daysUntilDispatch(o) < 0)
        .sort((a, b) => daysUntilDispatch(a) - daysUntilDispatch(b)),
    [active]
  );

  const readyToDispatch = useMemo(
    () => active.filter((o) => o.stage === 5).sort((a, b) => daysUntilDispatch(a) - daysUntilDispatch(b)),
    [active]
  );

  const allMatEntries = useMemo(
    () =>
      collectMaterialEntries(orders, 'all').filter(
        (e) => !e.item.cancel && !e.mat.pendingOrder && getMaterialPendingQty(e.mat) > 0
      ),
    [orders]
  );

  const matExpectedToday = useMemo(
    () => allMatEntries.filter((e) => e.mat.ed === todayIso),
    [allMatEntries, todayIso]
  );

  const matOverdue = useMemo(
    () =>
      allMatEntries
        .filter((e) => isMaterialOverdue(e.mat))
        .sort((a, b) => a.mat.ed.localeCompare(b.mat.ed)),
    [allMatEntries]
  );

  const lateVendorGroups = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of matOverdue) {
      map.set(e.mat.vendor, (map.get(e.mat.vendor) || 0) + 1);
    }
    return [...map.entries()]
      .map(([vendor, count]) => ({
        vendor,
        count,
        phone:
          vendors.find((v) => v.name.toLowerCase() === vendor.toLowerCase())?.wa ||
          vendors.find((v) => v.name.toLowerCase() === vendor.toLowerCase())?.mobile ||
          '',
      }))
      .sort((a, b) => b.count - a.count);
  }, [matOverdue, vendors]);

  const lowStockAlerts = useMemo(() => {
    const rows: { id: string; name: string; kind: string; stock: number; target: NavPage }[] = [];
    for (const s of packingStocks) {
      if (s.labelStock <= 0) {
        rows.push({
          id: `${s.id}_l`,
          name: s.product,
          kind: 'Label',
          stock: s.labelStock,
          target: 'stock-l',
        });
      }
      if (s.outerStock <= 0) {
        rows.push({
          id: `${s.id}_o`,
          name: s.product,
          kind: 'Outer',
          stock: s.outerStock,
          target: 'stock-o',
        });
      }
    }
    for (const c of containerStocks) {
      if (!c.active) continue;
      const threshold = c.lowAlert && c.lowAlert > 0 ? c.lowAlert : 0;
      if (c.stock <= threshold) {
        rows.push({
          id: `cnt_${c.id}`,
          name: c.name,
          kind: c.category === 'b' ? 'Bottle' : c.category === 'c' ? 'Cap' : c.category === 't' ? 'Tube' : 'Jar',
          stock: c.stock,
          target: 'stock-l',
        });
      }
    }
    return rows.slice(0, 30);
  }, [containerStocks, packingStocks]);

  const digestMessage = useMemo(
    () =>
      formatMorningDigestMessage({
        dateLabel: formatShortDate(todayIso),
        scopeLabel,
        dueTodayCount: dueToday.length,
        overdueCount: overdue.length,
        readyDispatchCount: readyToDispatch.length,
        matExpectedTodayCount: matExpectedToday.length,
        matOverdueCount: matOverdue.length,
        lowStockCount: lowStockAlerts.length,
        topOverdue: overdue.slice(0, 6).map((o) => ({
          product: o.product,
          party: o.party,
          daysLate: -daysUntilDispatch(o),
        })),
        topLateVendors: lateVendorGroups.slice(0, 6).map((v) => ({
          vendor: v.vendor,
          count: v.count,
        })),
      }),
    [
      dueToday.length,
      lateVendorGroups,
      lowStockAlerts.length,
      matExpectedToday.length,
      matOverdue.length,
      overdue,
      readyToDispatch.length,
      scopeLabel,
      todayIso,
    ]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Morning Digest</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {formatShortDate(todayIso)} · {scopeLabel} · Today&apos;s dispatches, vendor arrivals &amp; stock alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={buildWhatsAppHref(digestMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 text-white text-xs font-semibold transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp Summary
          </a>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyTextSafely(digestMessage);
              showToast(ok ? 'Morning summary copied' : 'Could not copy automatically', ok ? 'success' : 'error');
            }}
            className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Digest
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Due Today', value: dueToday.length, icon: CalendarClock, tone: dueToday.length > 0 ? 'sky' : 'slate' },
          { label: 'Overdue Orders', value: overdue.length, icon: AlertTriangle, tone: overdue.length > 0 ? 'red' : 'slate' },
          { label: 'Ready Dispatch', value: readyToDispatch.length, icon: Truck, tone: readyToDispatch.length > 0 ? 'emerald' : 'slate' },
          { label: 'Material Today', value: matExpectedToday.length, icon: Package, tone: matExpectedToday.length > 0 ? 'sky' : 'slate' },
          { label: 'Vendor Late', value: matOverdue.length, icon: AlertTriangle, tone: matOverdue.length > 0 ? 'amber' : 'slate' },
          { label: 'Low Stock SKUs', value: lowStockAlerts.length, icon: Boxes, tone: lowStockAlerts.length > 0 ? 'amber' : 'slate' },
        ].map((card) => {
          const Icon = card.icon;
          const numColor =
            card.tone === 'red'
              ? 'text-red-600 dark:text-red-400'
              : card.tone === 'amber'
                ? 'text-amber-700 dark:text-amber-400'
                : card.tone === 'emerald'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : card.tone === 'sky'
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-slate-900 dark:text-white';
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5"
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>{card.label}</span>
                <Icon className={`w-3.5 h-3.5 ${numColor}`} />
              </div>
              <div className={`text-2xl font-bold tabular-nums mt-1 ${numColor}`}>
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Overdue + Due Today Dispatches */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Priority Dispatches ({overdue.length + dueToday.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('pending')}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
            >
              All Pending →
            </button>
          </div>
          {overdue.length === 0 && dueToday.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              No overdue or due-today dispatches.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {[...overdue, ...dueToday].slice(0, 20).map((o) => {
                const dd = daysUntilDispatch(o);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onSelectOrderItem(o)}
                    className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProductThumb item={o} size="sm" enableZoom={false} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {o.product}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {o.party} · {o.qty.toLocaleString()} pcs
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold tabular-nums shrink-0 ${
                        dd < 0 ? 'text-red-600 dark:text-red-400' : 'text-sky-700 dark:text-sky-400'
                      }`}
                    >
                      {dd < 0 ? `${-dd}d late` : 'Today'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Material Expected Today & Late Vendors */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Material Arrivals &amp; Late Follow-Ups ({matExpectedToday.length + matOverdue.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('mat-all')}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
            >
              Material Tracking →
            </button>
          </div>
          {matExpectedToday.length === 0 && matOverdue.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              No overdue or due-today vendor deliveries.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {[...matOverdue, ...matExpectedToday].slice(0, 20).map((e) => {
                const late = isMaterialOverdue(e.mat);
                return (
                  <button
                    key={`${e.item.id}_${e.key}_${e.index}`}
                    type="button"
                    onClick={() => onSelectOrderItem(e.item)}
                    className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {e.item.product} · {getMaterialDisplayName(e.item, e.key)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {e.mat.vendor} · Pending {getMaterialPendingQty(e.mat).toLocaleString()} pcs
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold tabular-nums shrink-0 ${
                        late ? 'text-amber-700 dark:text-amber-400' : 'text-sky-700 dark:text-sky-400'
                      }`}
                    >
                      {late ? `Late (${formatShortDate(e.mat.ed)})` : 'Today'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Ready to Dispatch Queue */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Ready to Dispatch ({readyToDispatch.length})
            </h2>
          </div>
          {readyToDispatch.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No items currently waiting at dispatch bay.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {readyToDispatch.slice(0, 15).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onSelectOrderItem(o)}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProductThumb item={o} size="sm" enableZoom={false} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {o.product}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {o.party} · Ready {(o.finalQty || o.qty).toLocaleString()} pcs
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Low Stock Alerts */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Low Packing Stock Alerts ({lowStockAlerts.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('stock-l')}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
            >
              View Stock →
            </button>
          </div>
          {lowStockAlerts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              All tracked packing materials are stocked.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {lowStockAlerts.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate(r.target)}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {r.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{r.kind}</div>
                  </div>
                  <span className="text-xs font-bold text-red-600 dark:text-red-400 tabular-nums shrink-0">
                    {r.stock.toLocaleString()} pcs
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
