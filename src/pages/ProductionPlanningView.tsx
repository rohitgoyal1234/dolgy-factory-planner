import { useMemo, useState } from 'react';
import { Factory, X } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { MaterialKey, OrderItem, STAGES } from '../types/factory';
import {
  PRIORITY_RANK,
  computePriority,
  daysUntilDispatch,
  formatShortDate,
  getBatchSuggestion,
  getMaterialReceivedQty,
  getOrderDateLabel,
  getPlannedBatchQty,
  getProductionWastage,
  getReceiptNote,
  isActiveItem,
  isMaterialsComplete,
  maxProducibleQty,
} from '../lib/factoryLogic';
import { PriorityLabel } from '../components/PriorityLabel';
import { ProductThumb } from '../components/ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function ProductionPlanningView({
  onSelectOrderItem,
}: {
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const {
    scopedOrders: orders,
    workspaceScope,
    getOrderType,
    activeSectionNames,
    can,
    advanceOrderStage,
    showToast,
  } = useFactory();
  const [selectedSection, setSelectedSection] = useState<string>('ALL');
  const [focusMode, setFocusMode] = useState<'all' | 'ready' | 'extra'>('all');
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const [readyModalItem, setReadyModalItem] = useState<OrderItem | null>(null);
  const [readyQtyInput, setReadyQtyInput] = useState('');
  const [readyRemark, setReadyRemark] = useState('');
  const [savingReady, setSavingReady] = useState(false);

  const canAdvanceProd = can('production');
  const readyPlannedBatch = readyModalItem ? getPlannedBatchQty(readyModalItem) : 0;
  const readyRawNum = Number(readyQtyInput);
  const isValidReadyQty =
    readyQtyInput.trim() !== '' &&
    Number.isFinite(readyRawNum) &&
    Math.round(readyRawNum) > 0 &&
    Math.round(readyRawNum) <= 100_000_000;
  const parsedReadyQty = isValidReadyQty ? Math.round(readyRawNum) : 0;
  const readyPreviewWastage = isValidReadyQty ? Math.max(0, readyPlannedBatch - parsedReadyQty) : 0;
  const readyPreviewExtra = isValidReadyQty ? Math.max(0, parsedReadyQty - readyPlannedBatch) : 0;
  const readyPreviewWastagePct =
    readyPlannedBatch > 0 && readyPreviewWastage > 0
      ? ((readyPreviewWastage / readyPlannedBatch) * 100).toFixed(1)
      : '0';

  const openReadyPrompt = (item: OrderItem) => {
    setReadyModalItem(item);
    setReadyQtyInput(String(getPlannedBatchQty(item)));
    setReadyRemark('');
    setSavingReady(false);
  };

  const handleConfirmReadyModal = async () => {
    if (!readyModalItem || !isValidReadyQty) {
      showToast('Enter a valid final ready quantity greater than 0.', 'error');
      return;
    }
    setSavingReady(true);
    try {
      await advanceOrderStage(readyModalItem.id, readyRemark, undefined, parsedReadyQty);
      setReadyModalItem(null);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to move item ready to dispatch'), 'error');
    } finally {
      setSavingReady(false);
    }
  };

  const handleQuickAdvance = async (item: OrderItem, batchOverride?: number) => {
    setAdvancingId(item.id);
    try {
      await advanceOrderStage(item.id, '', batchOverride);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to update stage'), 'error');
    } finally {
      setAdvancingId(null);
    }
  };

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

  const readyCount = useMemo(
    () => activeOrders.filter((o) => o.stage === 3 || (o.stage === 2 && isMaterialsComplete(o))).length,
    [activeOrders]
  );

  const extraBatchCount = useMemo(
    () => activeOrders.filter((o) => maxProducibleQty(o) > o.qty).length,
    [activeOrders]
  );

  const filtered = useMemo(() => {
    return activeOrders.filter((o) => {
      if (selectedSection !== 'ALL' && o.sec !== selectedSection) return false;
      if (focusMode === 'ready') {
        return o.stage === 3 || (o.stage === 2 && isMaterialsComplete(o));
      }
      if (focusMode === 'extra') {
        return maxProducibleQty(o) > o.qty;
      }
      return true;
    });
  }, [activeOrders, focusMode, selectedSection]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, o) => {
        const maxMake = maxProducibleQty(o);
        acc.qty += o.qty || 0;
        acc.ready += maxMake;
        acc.extra += Math.max(0, maxMake - (o.qty || 0));
        return acc;
      },
      { qty: 0, ready: 0, extra: 0 }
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
            Compare Customer Order Qty with max manufacturable batch from received packing materials so excess labels/outers are never wasted.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setFocusMode('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors tabular-nums ${
              focusMode === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Active ({activeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setFocusMode('ready')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors tabular-nums ${
              focusMode === 'ready'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ready for Production ({readyCount})
          </button>
          <button
            type="button"
            onClick={() => setFocusMode('extra')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors tabular-nums ${
              focusMode === 'extra'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Extra Batch Available ({extraBatchCount})
          </button>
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          <div className="text-xs text-slate-500 dark:text-slate-400">Max Can Produce Now</div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {totals.ready.toLocaleString()}
          </div>
          {totals.extra > 0 && (
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
              +{totals.extra.toLocaleString()} pcs extra from excess material
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Factory className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
              No active items match this filter in {selectedSection === 'ALL' ? 'any section' : selectedSection}.
            </div>
          </div>
        ) : (
          <>
          {/* Mobile Production Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((o) => {
              const suggestion = getBatchSuggestion(o);
              const canMake = suggestion.maxBatchQty;
              const d = daysUntilDispatch(o);
              return (
                <div
                  key={o.id}
                  onClick={() => onSelectOrderItem(o)}
                  className="p-3.5 active:bg-slate-50 dark:active:bg-slate-800/60 cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <ProductThumb item={o} size="md" enableZoom={false} />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[14px] font-bold text-slate-900 dark:text-white leading-snug">
                          {o.product}
                        </div>
                        <span
                          className={`text-[11px] font-bold shrink-0 tabular-nums ${
                            d < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500'
                          }`}
                        >
                          {d < 0 ? `${-d}d late` : d === 0 ? 'Today' : `${d}d`}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {o.party} · {o.sec}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums pt-0.5">
                        <span className="text-slate-700 dark:text-slate-200">
                          Order: <strong>{o.qty.toLocaleString()}</strong>
                        </span>
                        <span
                          className={`font-bold ${
                            canMake >= o.qty
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : canMake > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-400'
                          }`}
                        >
                          Max Batch: {canMake.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                      {STAGES[o.stage]} · {formatShortDate(o.d)}
                    </span>
                    {canAdvanceProd && (
                      <div onClick={(e) => e.stopPropagation()}>
                        {o.stage === 2 && isMaterialsComplete(o) ? (
                          <button
                            type="button"
                            disabled={advancingId === o.id}
                            onClick={() => void handleQuickAdvance(o)}
                            className="min-h-[36px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                          >
                            {advancingId === o.id ? 'Saving...' : 'Move to Ready'}
                          </button>
                        ) : o.stage === 3 ? (
                          <button
                            type="button"
                            disabled={advancingId === o.id}
                            onClick={() => void handleQuickAdvance(o, suggestion.plannedBatchQty)}
                            className="min-h-[36px] px-3 rounded-lg bg-sky-700 dark:bg-sky-600 text-white text-xs font-semibold"
                          >
                            {advancingId === o.id ? 'Saving...' : 'Start Prod.'}
                          </button>
                        ) : o.stage === 4 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setReadyModalItem(o);
                              setReadyQtyInput(String(o.batchQty || o.qty));
                            }}
                            className="min-h-[36px] px-3 rounded-lg bg-sky-700 dark:bg-sky-600 text-white text-xs font-semibold"
                          >
                            Ready to Dispatch
                          </button>
                        ) : o.stage === 5 ? (
                          <button
                            type="button"
                            disabled={advancingId === o.id}
                            onClick={() => void handleQuickAdvance(o)}
                            className="min-h-[36px] px-3 rounded-lg bg-emerald-700 dark:bg-emerald-600 text-white text-xs font-semibold"
                          >
                            {advancingId === o.id ? 'Saving...' : 'Mark Dispatched'}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Matrix Table (Untouched) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Product & Party</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Dispatch</th>
                  <th className="py-3 px-4 text-right">Order Qty</th>
                  <th className="py-3 px-4 text-right">Label</th>
                  <th className="py-3 px-4 text-right">Outer</th>
                  <th className="py-3 px-4 text-right">Sleeve</th>
                  <th className="py-3 px-4 text-right">Tube</th>
                  <th className="py-3 px-4 text-right">Bottle</th>
                  <th className="py-3 px-4 text-right">Cap</th>
                  <th className="py-3 px-4 text-right">Jar</th>
                  <th className="py-3 px-4 text-right">Max Batch</th>
                  <th className="py-3 px-4">Stage</th>
                  {canAdvanceProd && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((o) => {
                  const suggestion = getBatchSuggestion(o);
                  const canMake = suggestion.maxBatchQty;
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
                              {o.party}
                              {workspaceScope === 'all' && getOrderType(o) === 'own' ? ' · Own' : ''} · {o.id} · Ordered {getOrderDateLabel(o)}
                            </div>
                            {!o.hasPhoto && !o.cancel && o.stage >= 2 && (
                              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                                Design artwork missing — click to add
                              </div>
                            )}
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
                      <td className="py-3 px-4 align-top text-right tabular-nums">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {o.qty.toLocaleString()}
                        </div>
                        {suggestion.hasCustomBatch && (
                          <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                            Batch: {suggestion.plannedBatchQty.toLocaleString()}
                          </div>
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
                        {suggestion.hasExtraBatch && (
                          <div
                            className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                            title={
                              suggestion.limitingMaterials.length
                                ? `Limited by ${suggestion.limitingMaterials.join(', ')}`
                                : undefined
                            }
                          >
                            +{suggestion.extraQty.toLocaleString()} extra
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {STAGES[o.stage]}
                      </td>
                      {canAdvanceProd && (
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="py-3 px-4 align-top text-right whitespace-nowrap"
                        >
                          {o.stage === 2 && isMaterialsComplete(o) ? (
                            <button
                              type="button"
                              disabled={advancingId === o.id}
                              onClick={() => void handleQuickAdvance(o)}
                              className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
                            >
                              {advancingId === o.id ? 'Saving...' : 'Move to Ready'}
                            </button>
                          ) : o.stage === 3 ? (
                            <button
                              type="button"
                              disabled={advancingId === o.id}
                              onClick={() =>
                                void handleQuickAdvance(
                                  o,
                                  suggestion.hasCustomBatch
                                    ? suggestion.plannedBatchQty
                                    : suggestion.hasExtraBatch
                                      ? suggestion.maxBatchQty
                                      : o.qty
                                )
                              }
                              className="px-2.5 py-1 rounded-md bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              {advancingId === o.id ? 'Saving...' : 'Start Production'}
                            </button>
                          ) : o.stage === 4 ? (
                            <button
                              type="button"
                              onClick={() => openReadyPrompt(o)}
                              className="px-2.5 py-1 rounded-md bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold"
                            >
                              Ready to Dispatch
                            </button>
                          ) : o.stage === 5 ? (
                            <button
                              type="button"
                              disabled={advancingId === o.id}
                              onClick={() => void handleQuickAdvance(o)}
                              className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              {advancingId === o.id ? 'Saving...' : 'Mark Dispatched'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      {readyModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => !savingReady && setReadyModalItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Final Ready Quantity for Dispatch
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {readyModalItem.product} · {readyModalItem.party} · {readyModalItem.id}
                </p>
              </div>
              <button
                type="button"
                disabled={savingReady}
                onClick={() => setReadyModalItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 grid grid-cols-2 gap-3 text-xs tabular-nums">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Customer Order Qty</span>
                <strong className="text-sm text-slate-900 dark:text-white">
                  {readyModalItem.qty.toLocaleString()} pcs
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Planned Batch Qty</span>
                <strong className="text-sm text-sky-700 dark:text-sky-400">
                  {readyPlannedBatch.toLocaleString()} pcs
                </strong>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Final Ready Qty (pcs) *
                </label>
                <button
                  type="button"
                  onClick={() => setReadyQtyInput(String(readyPlannedBatch))}
                  className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline tabular-nums"
                >
                  Full Batch ({readyPlannedBatch.toLocaleString()})
                </button>
              </div>
              <input
                type="number"
                min="1"
                inputMode="numeric"
                autoFocus
                value={readyQtyInput}
                onChange={(e) => setReadyQtyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isValidReadyQty && !savingReady) {
                    e.preventDefault();
                    void handleConfirmReadyModal();
                  }
                }}
                placeholder="Enter final finished quantity"
                className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none"
              />
              <input
                type="text"
                value={readyRemark}
                onChange={(e) => setReadyRemark(e.target.value)}
                placeholder="Wastage / production remark (optional)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none"
              />
            </div>

            {isValidReadyQty && (
              <div
                className={`p-3 rounded-lg border text-xs tabular-nums ${
                  readyPreviewWastage > 0
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                    : readyPreviewExtra > 0
                      ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900/60 text-sky-900 dark:text-sky-200'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                {readyPreviewWastage > 0 ? (
                  <>
                    Production Wastage: <strong>{readyPreviewWastage.toLocaleString()} pcs</strong> (
                    {readyPreviewWastagePct}% of {readyPlannedBatch.toLocaleString()} pcs) will be recorded.
                  </>
                ) : readyPreviewExtra > 0 ? (
                  <>
                    +{readyPreviewExtra.toLocaleString()} extra pcs above {readyPlannedBatch.toLocaleString()} batch · 0 wastage.
                  </>
                ) : (
                  <>0 production wastage — full batch ready to dispatch.</>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingReady}
                onClick={() => setReadyModalItem(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!isValidReadyQty || savingReady}
                onClick={() => void handleConfirmReadyModal()}
                className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold disabled:opacity-60 tabular-nums"
              >
                {savingReady
                  ? 'Saving...'
                  : `Confirm Ready (${parsedReadyQty.toLocaleString()} pcs)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
