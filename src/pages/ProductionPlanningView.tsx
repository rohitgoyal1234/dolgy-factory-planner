import { useMemo, useState } from 'react';
import { Factory } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { MaterialKey, OrderItem, STAGES } from '../types/factory';
import {
  PRIORITY_RANK,
  canProduceQty,
  computePriority,
  daysUntilDispatch,
  formatINR,
  formatShortDate,
  getItemValue,
  getMaterialReceivedQty,
  getOrderDateLabel,
  getReceiptNote,
  isActiveItem,
} from '../lib/factoryLogic';
import { PriorityLabel } from '../components/PriorityLabel';
import { ProductThumb } from '../components/ProductThumb';

export function ProductionPlanningView({
  onSelectOrderItem,
}: {
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const { orders, activeSectionNames, canViewValues } = useFactory();
  const [selectedSection, setSelectedSection] = useState<string>('ALL');

  const activeOrders = useMemo(
    () =>
      orders
        .filter(isActiveItem)
        .sort(
          (a, b) =>
            PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
            daysUntilDispatch(a) - daysUntilDispatch(b)
        ),
    [orders]
  );

  const sectionTabs = useMemo(() => {
    const names = [...new Set([...activeSectionNames, ...activeOrders.map((o) => o.sec).filter(Boolean)])];
    return names.map((name) => ({
      name,
      count: activeOrders.filter((o) => o.sec === name).length,
    }));
  }, [activeOrders, activeSectionNames]);

  const filtered = useMemo(() => {
    if (selectedSection === 'ALL') return activeOrders;
    return activeOrders.filter((o) => o.sec === selectedSection);
  }, [activeOrders, selectedSection]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, o) => {
        acc.qty += o.qty || 0;
        acc.ready += canProduceQty(o);
        acc.val += getItemValue(o);
        return acc;
      },
      { qty: 0, ready: 0, val: 0 }
    );
  }, [filtered]);

  const renderMatCell = (o: OrderItem, key: MaterialKey) => {
    const list = o.mat?.[key] || [];
    if (!list.length) return <span className="text-slate-400 dark:text-slate-600">—</span>;
    const totalRcv = list.reduce((s, m) => s + getMaterialReceivedQty(m), 0);
    const allDone = list.every((m) => m.inv || m.closed || getMaterialReceivedQty(m) >= m.qty);
    const notes = list.map((m) => getReceiptNote(m)).filter(Boolean).join('');
    return (
      <div className="tabular-nums">
        <span
          className={
            allDone
              ? 'font-semibold text-emerald-700 dark:text-emerald-400'
              : totalRcv > 0
                ? 'font-medium text-amber-700 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400'
          }
        >
          {totalRcv.toLocaleString()}
        </span>
        {notes && <div className="text-[11px] text-slate-500 dark:text-slate-400">{notes}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Production Planning</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            See exactly how many units can be manufactured right now per section based on received packing materials.
          </p>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedSection('ALL')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
            selectedSection === 'ALL'
              ? 'bg-sky-700 text-white border-sky-700 dark:bg-sky-600 dark:border-sky-600'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          All Sections ({activeOrders.length})
        </button>
        {sectionTabs.map((sec) => (
          <button
            key={sec.name}
            type="button"
            onClick={() => setSelectedSection(sec.name)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              selectedSection === sec.name
                ? 'bg-sky-700 text-white border-sky-700 dark:bg-sky-600 dark:border-sky-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {sec.name} ({sec.count})
          </button>
        ))}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Items</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {filtered.length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Ordered Qty</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {totals.qty.toLocaleString()}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Can Produce Now</div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {totals.ready.toLocaleString()}
          </div>
        </div>
        {canViewValues && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Value</div>
            <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
              {formatINR(totals.val, true)}
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Factory className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
              No active items in {selectedSection === 'ALL' ? 'any section' : selectedSection}.
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Product & Party</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Dispatch</th>
                  <th className="py-3 px-4 text-right">Order Qty</th>
                  {canViewValues && <th className="py-3 px-4 text-right">Value</th>}
                  <th className="py-3 px-4 text-right">Label</th>
                  <th className="py-3 px-4 text-right">Outer</th>
                  <th className="py-3 px-4 text-right">Sleeve</th>
                  <th className="py-3 px-4 text-right">Tube</th>
                  <th className="py-3 px-4 text-right">Bottle</th>
                  <th className="py-3 px-4 text-right">Cap</th>
                  <th className="py-3 px-4 text-right">Jar</th>
                  <th className="py-3 px-4 text-right">Can Make</th>
                  <th className="py-3 px-4">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((o) => {
                  const canMake = canProduceQty(o);
                  const d = daysUntilDispatch(o);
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
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {o.product}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {o.party} · {o.id} · Ordered {getOrderDateLabel(o)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-slate-700 dark:text-slate-300">
                        {o.sec}
                      </td>
                      <td className="py-3 px-4 align-top tabular-nums">
                        <div>{formatShortDate(o.d)}</div>
                        <div
                          className={`text-xs ${
                            d < 0 ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {d < 0 ? `${-d}d late` : `${d}d left`}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right tabular-nums font-medium">
                        {o.qty.toLocaleString()}
                      </td>
                      {canViewValues && (
                        <td className="py-3 px-4 align-top text-right tabular-nums text-slate-700 dark:text-slate-300">
                          {formatINR(getItemValue(o), true)}
                        </td>
                      )}
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 'l')}</td>
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 'o')}</td>
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 's')}</td>
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 't')}</td>
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 'b')}</td>
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 'c')}</td>
                      <td className="py-3 px-4 align-top text-right">{renderMatCell(o, 'j')}</td>
                      <td className="py-3 px-4 align-top text-right tabular-nums">
                        <span
                          className={`font-bold ${
                            canMake >= o.qty
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : canMake > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-400 dark:text-slate-600'
                          }`}
                        >
                          {canMake.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {STAGES[o.stage]}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
