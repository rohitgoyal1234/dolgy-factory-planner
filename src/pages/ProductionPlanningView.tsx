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
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
            Production Planning
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Compare Customer Order Qty with max manufacturable batch from received packing materials so excess labels/outers are never wasted.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-full overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => setFocusMode('all')}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors tabular-nums whitespace-nowrap shrink-0 ${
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
            className={`px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors tabular-nums whitespace-nowrap shrink-0 ${
              focusMode === 'ready'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ready ({readyCount})
          </button>
          <button
            type="button"
            onClick={() => setFocusMode('extra')}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors tabular-nums whitespace-nowrap shrink-0 ${
              focusMode === 'extra'
                ? 'bg-white dark:bg-slate-900 text-[#2D8B19] dark:text-emerald-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Extra Batch ({extraBatchCount})
          </button>
        </div>
      </div>

      {/* Section Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setSelectedSection('ALL')}
          className={`px-4 py-2 rounded-full text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
            selectedSection === 'ALL'
              ? 'bg-[#2D8B19] text-white border-[#2D8B19] dark:bg-emerald-600 dark:border-emerald-600 shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          All Sections ({activeOrders.length})
        </button>
        {sectionTabs.map((sec) => (
          <button
            key={sec.name}
            type="button"
            onClick={() => setSelectedSection(sec.name)}
            className={`px-4 py-2 rounded-full text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
              selectedSection === sec.name
                ? 'bg-[#2D8B19] text-white border-[#2D8B19] dark:bg-emerald-600 dark:border-emerald-600 shadow-xs'
                : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {sec.name} ({sec.count})
          </button>
        ))}
      </div>

      {/* Unified Summary Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 overflow-hidden">
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">Active Items</div>
          <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums text-slate-900 dark:text-white mt-0.5">
            {filtered.length}
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">Ordered Qty</div>
          <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums text-slate-900 dark:text-white mt-0.5">
            {totals.qty.toLocaleString()}
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">Max Produce</div>
          <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums text-[#2D8B19] dark:text-emerald-400 mt-0.5">
            {totals.ready.toLocaleString()}
          </div>
          {totals.extra > 0 && (
            <div className="text-[10px] sm:text-[11px] font-bold text-[#2D8B19] dark:text-emerald-400 mt-0.5 tabular-nums truncate">
              +{totals.extra.toLocaleString()} extra
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Factory className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
              No active items match this filter in {selectedSection === 'ALL' ? 'any section' : selectedSection}.
            </div>
          </div>
        ) : (
          <>
          {/* Mobile Shipment-Style Production Rows */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((o) => {
              const suggestion = getBatchSuggestion(o);
              const canMake = suggestion.maxBatchQty;
              const d = daysUntilDispatch(o);
              return (
                <div
                  key={o.id}
                  onClick={() => onSelectOrderItem(o)}
                  className="p-3.5 active:bg-slate-50 dark:active:bg-slate-800/60 cursor-pointer flex items-start gap-3"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                    <ProductThumb item={o} size="md" enableZoom={false} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {o.product}
                    </div>
                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                      {o.party} · {o.sec}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] tabular-nums">
                      <span className="text-slate-600 dark:text-slate-300">
                        Order <strong className="text-slate-900 dark:text-white">{o.qty.toLocaleString()}</strong>
                      </span>
                      <span
                        className={`font-bold ${
                          canMake >= o.qty
                            ? 'text-[#2D8B19] dark:text-emerald-400'
                            : canMake > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-400'
                        }`}
                      >
                        Max {canMake.toLocaleString()}
                      </span>
                    </div>
                    <div className="pt-0.5">
                      <span className="inline-block text-[11.5px] font-medium text-slate-600 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5">
                        {STAGES[o.stage]}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {canAdvanceProd ? (
                      o.stage === 2 && isMaterialsComplete(o) ? (
                        <button
                          type="button"
                          disabled={advancingId === o.id}
                          onClick={() => void handleQuickAdvance(o)}
                          className="h-8 px-3 rounded-lg bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-[11.5px] font-bold whitespace-nowrap shadow-xs"
                        >
                          {advancingId === o.id ? '...' : 'Move Ready'}
                        </button>
                      ) : o.stage === 3 ? (
                        <button
                          type="button"
                          disabled={advancingId === o.id}
                          onClick={() => void handleQuickAdvance(o, suggestion.plannedBatchQty)}
                          className="h-8 px-3 rounded-lg bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-[11.5px] font-bold whitespace-nowrap shadow-xs"
                        >
                          {advancingId === o.id ? '...' : 'Start Prod.'}
                        </button>
                      ) : o.stage === 4 ? (
                        <button
                          type="button"
                          onClick={() => openReadyPrompt(o)}
                          className="h-8 px-3 rounded-lg bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-[11.5px] font-bold whitespace-nowrap shadow-xs"
                        >
                          Ready
                        </button>
                      ) : o.stage === 5 ? (
                        <button
                          type="button"
                          disabled={advancingId === o.id}
                          onClick={() => void handleQuickAdvance(o)}
                          className="h-8 px-3 rounded-lg bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-[11.5px] font-bold whitespace-nowrap shadow-xs"
                        >
                          {advancingId === o.id ? '...' : 'Dispatch'}
                        </button>
                      ) : null
                    ) : null}
                    <div
                      className={`text-[11px] font-bold tabular-nums text-right ${
                        d < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {d < 0 ? `${-d}d late` : d === 0 ? 'Today' : formatShortDate(o.d)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Matrix Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-[#FAFBFD] dark:bg-slate-950/30">
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Product &amp; Party</th>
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
                      className="hover:bg-[#FAFBFD] dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <PriorityLabel priority={computePriority(o)} />
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                            <ProductThumb item={o} size="sm" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white">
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
                              className="px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-bold disabled:opacity-60"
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
                              className="px-3 py-1.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-60"
                            >
                              {advancingId === o.id ? 'Saving...' : 'Start Production'}
                            </button>
                          ) : o.stage === 4 ? (
                            <button
                              type="button"
                              onClick={() => openReadyPrompt(o)}
                              className="px-3 py-1.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold"
                            >
                              Ready to Dispatch
                            </button>
                          ) : o.stage === 5 ? (
                            <button
                              type="button"
                              disabled={advancingId === o.id}
                              onClick={() => void handleQuickAdvance(o)}
                              className="px-3 py-1.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-60"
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
                className="px-4 py-2 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!isValidReadyQty || savingReady}
                onClick={() => void handleConfirmReadyModal()}
                className="px-4 py-2 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold disabled:opacity-60 tabular-nums"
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
