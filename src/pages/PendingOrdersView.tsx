import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, FileSpreadsheet, MessageCircle, Search } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { OrderItem, STAGES } from '../types/factory';
import {
  buildWhatsAppHref,
  copyTextSafely,
  formatPartyCombinedTrackingMessage,
} from '../lib/shareUtils';
import {
  PRIORITY_RANK,
  computePriority,
  daysUntilDispatch,
  formatINR,
  formatShortDate,
  getBatchSuggestion,
  getItemStatusText,
  getItemValue,
  getOrderDateLabel,
  getPendingActionText,
  getProductionWastage,
  hasPendingMaterialCheck,
  isActiveItem,
  isWaitingForMaterials,
} from '../lib/factoryLogic';
import { PriorityLabel } from '../components/PriorityLabel';
import { ProductThumb } from '../components/ProductThumb';

export function PendingOrdersView({
  onSelectOrderItem,
  onOpenBulkImport,
}: {
  onSelectOrderItem: (item: OrderItem) => void;
  onOpenBulkImport?: () => void;
}) {
  const {
    scopedOrders: orders,
    parties,
    workspaceScope,
    ownCompanyFilter,
    getOrderType,
    can,
    canViewValues,
    showToast,
  } = useFactory();
  const [selectedParty, setSelectedParty] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [orderFilter, setOrderFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<string>('ALL');

  useEffect(() => {
    setSelectedParty(null);
    setOrderFilter('ALL');
    setStageFilter('ALL');
  }, [workspaceScope, ownCompanyFilter]);

  const activeItems = useMemo(() => orders.filter(isActiveItem), [orders]);

  const partySummaries = useMemo(() => {
    const map: Record<string, OrderItem[]> = {};
    for (const o of activeItems) {
      (map[o.party] = map[o.party] || []).push(o);
    }
    const q = searchText.trim().toLowerCase();
    return Object.keys(map)
      .filter((p) => !q || p.toLowerCase().includes(q))
      .map((party) => {
        const items = map[party];
        const ordSet = new Set(items.map((x) => x.ord));
        const totalValue = items.reduce((s, x) => s + getItemValue(x), 0);
        const readyValue = items.filter((x) => x.stage === 5).reduce((s, x) => s + getItemValue(x), 0);
        const processValue = totalValue - readyValue;
        const earliestDays = Math.min(...items.map(daysUntilDispatch));
        const earliestDate = [...items].sort((a, b) => a.d.localeCompare(b.d))[0]?.d || '';
        const topPriority = items
          .map(computePriority)
          .sort((a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b])[0];
        return {
          party,
          orderCount: ordSet.size,
          itemCount: items.length,
          totalValue,
          readyValue,
          processValue,
          earliestDays,
          earliestDate,
          topPriority,
        };
      })
      .sort((a, b) => a.earliestDays - b.earliestDays || a.party.localeCompare(b.party));
  }, [activeItems, searchText]);

  const partyItems = useMemo(() => {
    if (!selectedParty) return [];
    return activeItems
      .filter((o) => o.party === selectedParty)
      .sort(
        (a, b) =>
          PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
          daysUntilDispatch(a) - daysUntilDispatch(b)
      );
  }, [activeItems, selectedParty]);

  const partyOrderIds = useMemo(
    () => [...new Set(partyItems.map((x) => x.ord))].sort(),
    [partyItems]
  );

  const filteredPartyItems = useMemo(() => {
    return partyItems.filter((o) => {
      if (orderFilter !== 'ALL' && o.ord !== orderFilter) return false;
      if (stageFilter === '2_check') return hasPendingMaterialCheck(o);
      if (stageFilter === '2_wait') return isWaitingForMaterials(o);
      if (stageFilter !== 'ALL' && String(o.stage) !== stageFilter) return false;
      return true;
    });
  }, [orderFilter, partyItems, stageFilter]);

  const groupedByOrder = useMemo(() => {
    const map: Record<string, OrderItem[]> = {};
    for (const o of filteredPartyItems) {
      (map[o.ord] = map[o.ord] || []).push(o);
    }
    return Object.entries(map).map(([ord, list]) => ({
      ord,
      items: list,
      orderDate: getOrderDateLabel(list[0]),
      totalVal: list.reduce((s, x) => s + getItemValue(x), 0),
    }));
  }, [filteredPartyItems]);

  if (selectedParty) {
    const readyVal = partyItems.filter((x) => x.stage === 5).reduce((s, x) => s + getItemValue(x), 0);
    const totalVal = partyItems.reduce((s, x) => s + getItemValue(x), 0);

    return (
      <div className="space-y-5 pb-36 md:pb-0">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedParty(null);
                setOrderFilter('ALL');
                setStageFilter('ALL');
              }}
              className="w-10 h-10 flex items-center justify-center rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 transition-colors"
              aria-label="Back to party summary"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display truncate">{selectedParty}</h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                {partyOrderIds.length} active order(s) · {partyItems.length} pending item(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {(() => {
              const matchedParty = parties.find(
                (p) => p.name.trim().toLowerCase() === selectedParty.trim().toLowerCase()
              );
              const partyPhone = matchedParty?.wa || matchedParty?.mobile || '';
              const combinedMsg = formatPartyCombinedTrackingMessage(selectedParty, partyItems);
              return (
                <>
                  <a
                    href={buildWhatsAppHref(combinedMsg, partyPhone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={
                      partyPhone
                        ? `Send combined status to ${selectedParty} (${partyPhone})`
                        : `Send combined status for ${selectedParty}`
                    }
                    className="min-h-[40px] sm:min-h-0 h-9 inline-flex items-center gap-1.5 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold shadow-[0_1px_4px_rgba(45,139,25,0.22)] whitespace-nowrap transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Party WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextSafely(combinedMsg);
                      showToast(
                        ok ? `Combined update copied for ${selectedParty}` : 'Could not copy',
                        ok ? 'success' : 'error'
                      );
                    }}
                    className="min-h-[40px] sm:min-h-0 h-9 inline-flex items-center gap-1.5 px-4 rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                </>
              );
            })()}
            <select
              value={orderFilter}
              onChange={(e) => setOrderFilter(e.target.value)}
              className="flex-1 sm:flex-none min-h-[40px] sm:min-h-0 h-9 px-3.5 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
            >
              <option value="ALL">All Orders ({partyOrderIds.length})</option>
              {partyOrderIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="flex-1 sm:flex-none min-h-[40px] sm:min-h-0 h-9 px-3.5 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
            >
              <option value="ALL">All Stages</option>
              <option value="0">New Order</option>
              <option value="1">Designing</option>
              <option value="2_check">Material Check &amp; Order</option>
              <option value="2_wait">Waiting for Material</option>
              <option value="3">{STAGES[3]}</option>
              <option value="4">{STAGES[4]}</option>
              <option value="5">{STAGES[5]}</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl p-3.5 sm:p-5">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">Pending Items</div>
            <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums mt-0.5 sm:mt-1">{partyItems.length}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl p-3.5 sm:p-5">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">Ready to Dispatch</div>
            <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums text-[#2D8B19] dark:text-emerald-400 mt-0.5 sm:mt-1">
              {partyItems.filter((x) => x.stage === 5).length}
            </div>
          </div>
          {canViewValues && (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl p-3.5 sm:p-5">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">Pending Value</div>
                <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums mt-0.5 sm:mt-1">{formatINR(totalVal, true)}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl p-3.5 sm:p-5">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">Ready Value</div>
                <div className="text-xl sm:text-2xl font-extrabold font-display tabular-nums text-[#2D8B19] dark:text-emerald-400 mt-0.5 sm:mt-1">
                  {formatINR(readyVal, true)}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="space-y-4">
          {groupedByOrder.map((grp) => (
            <section
              key={grp.ord}
              className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden"
            >
              <div className="px-3.5 sm:px-6 py-3 sm:py-3.5 border-b border-amber-100/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#FFF8E6]/85 dark:bg-slate-800/70">
                <div className="min-w-0">
                  <span className="font-extrabold text-sm text-slate-900 dark:text-white font-display">{grp.ord}</span>
                  <span className="text-xs text-slate-600 dark:text-slate-300 ml-2">
                    Ordered {grp.orderDate} · {grp.items.length} item(s)
                  </span>
                </div>
                {canViewValues && (
                  <div className="text-xs font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(grp.totalVal, true)}
                  </div>
                )}
              </div>
              {/* Mobile Order Product Rows (Blinkit-clean Shipment style) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {grp.items.map((o) => {
                  const d = daysUntilDispatch(o);
                  const batchSug = getBatchSuggestion(o);
                  const isLate = d < 0;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onSelectOrderItem(o)}
                      className="w-full px-3.5 py-3.5 flex items-center gap-3 text-left active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors"
                    >
                      <div className="w-[68px] h-[68px] rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                        <ProductThumb item={o} size="md" enableZoom={false} />
                      </div>

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="text-[14.5px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                          {o.product}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {o.qty.toLocaleString()} pcs · {o.sec}
                          {o.pack ? ` · ${o.pack}` : ''}
                        </div>
                        {batchSug.hasCustomBatch && (
                          <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                            Batch: {batchSug.plannedBatchQty.toLocaleString()} pcs
                          </div>
                        )}
                        <div className="pt-0.5">
                          <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5 truncate inline-block max-w-full">
                            {getItemStatusText(o)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`min-w-[68px] h-9 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center ${
                            isLate ? 'bg-red-600' : 'bg-[#2D8B19] dark:bg-emerald-600'
                          }`}
                        >
                          {isLate ? `${-d}d late` : d === 0 ? 'Today' : 'Open'}
                        </span>
                        <span className="text-[11.5px] font-bold text-slate-900 dark:text-white tabular-nums">
                          {canViewValues ? formatINR(getItemValue(o), true) : formatShortDate(o.d)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table (Blinkit-clean style) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-[#FAFBFD] dark:bg-slate-950/30">
                      <th className="py-2.5 px-5">Priority</th>
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-4">Section</th>
                      <th className="py-2.5 px-4 text-right">Qty</th>
                      {canViewValues && <th className="py-2.5 px-4 text-right">Value</th>}
                      <th className="py-2.5 px-4">Dispatch</th>
                      <th className="py-2.5 px-5">Status &amp; Next Step</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {grp.items.map((o) => {
                      const d = daysUntilDispatch(o);
                      const batchSug = getBatchSuggestion(o);
                      return (
                        <tr
                          key={o.id}
                          onClick={() => onSelectOrderItem(o)}
                          className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                        >
                          <td className="py-3.5 px-5 align-middle">
                            <PriorityLabel priority={computePriority(o)} />
                          </td>
                          <td className="py-3.5 px-4 align-middle">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-12 h-12 rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                                <ProductThumb item={o} size="sm" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {o.product}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  {o.id} {o.pack ? `· ${o.pack}` : ''}
                                </div>
                                {!o.hasPhoto && !o.cancel && o.stage >= 2 && (
                                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                                    Design artwork missing — click to add
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-middle text-slate-700 dark:text-slate-300">{o.sec}</td>
                          <td className="py-3.5 px-4 align-middle text-right tabular-nums">
                            <div className="font-semibold text-slate-900 dark:text-white">{o.qty.toLocaleString()}</div>
                            {batchSug.hasCustomBatch ? (
                              <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                                Batch: {batchSug.plannedBatchQty.toLocaleString()}
                              </div>
                            ) : (
                              batchSug.hasExtraBatch &&
                              o.stage === 3 && (
                                <div className="text-[11px] font-semibold text-[#2D8B19] dark:text-emerald-400 whitespace-nowrap">
                                  Max: {batchSug.maxBatchQty.toLocaleString()}
                                </div>
                              )
                            )}
                            {o.stage >= 5 && o.finalQty && (
                              <div className="text-[11px] font-semibold whitespace-nowrap">
                                <div className="text-[#2D8B19] dark:text-emerald-400">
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
                          {canViewValues && (
                            <td className="py-3.5 px-4 align-middle text-right tabular-nums font-bold text-slate-900 dark:text-white">
                              {formatINR(getItemValue(o), true)}
                            </td>
                          )}
                          <td className="py-3.5 px-4 align-middle tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900 dark:text-white">{formatShortDate(o.d)}</div>
                            <div className={`text-xs font-semibold ${d < 0 ? 'text-red-600 dark:text-red-400' : 'text-[#2D8B19] dark:text-emerald-400'}`}>
                              {d < 0 ? `${-d}d late` : d === 0 ? 'Today' : `${d}d left`}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 align-middle">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5 inline-block">
                              {getItemStatusText(o)}
                            </span>
                            <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-1">
                              {getPendingActionText(o)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>

        {/* Mobile Pinned Blinkit-style Party Summary Bar */}
        {(() => {
          const matchedParty = parties.find(
            (p) => p.name.trim().toLowerCase() === selectedParty.trim().toLowerCase()
          );
          const partyPhone = matchedParty?.wa || matchedParty?.mobile || '';
          const combinedMsg = formatPartyCombinedTrackingMessage(selectedParty, partyItems);
          return (
            <div className="md:hidden fixed bottom-[64px] inset-x-0 z-20 px-3 pb-2 pointer-events-none">
              <div className="pointer-events-auto rounded-2xl overflow-hidden border border-amber-200/80 dark:border-slate-700 shadow-[0_6px_24px_rgba(15,23,42,0.12)] bg-white dark:bg-slate-900">
                <div className="px-3.5 py-2 bg-[#FFF8E6] dark:bg-slate-800/90 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {selectedParty}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
                      {partyItems.length} pending item{partyItems.length === 1 ? '' : 's'}
                      {canViewValues ? ` · ${formatINR(totalVal, true)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedParty(null);
                      setOrderFilter('ALL');
                      setStageFilter('ALL');
                    }}
                    className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 shrink-0"
                  >
                    Change
                  </button>
                </div>
                <div className="px-3.5 py-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextSafely(combinedMsg);
                      showToast(
                        ok ? `Combined update copied for ${selectedParty}` : 'Could not copy',
                        ok ? 'success' : 'error'
                      );
                    }}
                    className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                  <a
                    href={buildWhatsAppHref(combinedMsg, partyPhone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 h-10 rounded-xl bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Send WhatsApp Update
                  </a>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">Pending Orders by Party</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Select any customer party to drill down into their active orders and stages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {onOpenBulkImport && can('order') && (
            <button
              type="button"
              onClick={onOpenBulkImport}
              className="min-h-[40px] sm:min-h-0 h-10 inline-flex items-center gap-1.5 px-4 rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold whitespace-nowrap transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2D8B19] dark:text-emerald-400" />
              Import CSV
            </button>
          )}
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter party name..."
              className="w-full h-10 pl-10 pr-4 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:border-[#2D8B19] focus:outline-none transition-colors"
            />
          </div>
        </div>
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
        {partySummaries.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No pending orders found.
          </div>
        ) : (
          <>
          {/* Mobile Party Card List (Blinkit-clean style) */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {partySummaries.map((p) => {
              const initials = p.party
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('');
              const isLate = p.earliestDays < 0;
              return (
                <button
                  key={p.party}
                  type="button"
                  onClick={() => setSelectedParty(p.party)}
                  className="w-full px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800/60 flex items-center gap-3 transition-colors"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#F4F6FA] dark:bg-slate-800 flex items-center justify-center text-sm font-extrabold text-slate-700 dark:text-slate-200 shrink-0">
                    {initials || 'P'}
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[14.5px] font-bold text-slate-900 dark:text-white truncate">
                        {p.party}
                      </span>
                      {workspaceScope === 'all' &&
                        activeItems.some((o) => o.party === p.party && getOrderType(o) === 'own') && (
                          <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 shrink-0">
                            · Own
                          </span>
                        )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {p.orderCount} order{p.orderCount > 1 ? 's' : ''} · {p.itemCount} items
                    </div>
                    <div className="pt-0.5 flex items-center gap-2.5">
                      <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5">
                        View items
                      </span>
                      {canViewValues && (
                        <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatINR(p.totalValue, true)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={`min-w-[68px] h-9 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center tabular-nums ${
                        isLate ? 'bg-red-600' : 'bg-[#2D8B19] dark:bg-emerald-600'
                      }`}
                    >
                      {isLate ? `${-p.earliestDays}d late` : `${p.itemCount} pcs`}
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                      {formatShortDate(p.earliestDate)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Table (Blinkit-clean style) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-[#FAFBFD] dark:bg-slate-950/30">
                  <th className="py-3 px-5">Priority</th>
                  <th className="py-3 px-4">Party Name</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Pending Items</th>
                  <th className="py-3 px-4">Earliest Dispatch</th>
                  {canViewValues && (
                    <>
                      <th className="py-3 px-4 text-right">Pending Value</th>
                      <th className="py-3 px-4 text-right">Ready to Dispatch</th>
                      <th className="py-3 px-4 text-right">In Process</th>
                    </>
                  )}
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {partySummaries.map((p) => {
                  const initials = p.party
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || '')
                    .join('');
                  const isLate = p.earliestDays < 0;
                  return (
                    <tr
                      key={p.party}
                      onClick={() => setSelectedParty(p.party)}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <PriorityLabel priority={p.topPriority} />
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] dark:bg-slate-800 flex items-center justify-center text-xs font-extrabold text-slate-700 dark:text-slate-200 shrink-0">
                            {initials || 'P'}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {p.party}
                              {workspaceScope === 'all' &&
                                activeItems.some((o) => o.party === p.party && getOrderType(o) === 'own') && (
                                  <span className="ml-1.5 text-xs font-semibold text-[#2D8B19] dark:text-emerald-400">
                                    · Own
                                  </span>
                                )}
                            </div>
                            <span className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-400 border-b border-dotted border-slate-400 dark:border-slate-500">
                              View items
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right tabular-nums text-slate-700 dark:text-slate-300">{p.orderCount}</td>
                      <td className="py-3.5 px-4 align-middle text-right tabular-nums font-bold text-slate-900 dark:text-white">{p.itemCount}</td>
                      <td className="py-3.5 px-4 align-middle tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-white">{formatShortDate(p.earliestDate)}</div>
                        <div
                          className={`text-xs font-semibold ${
                            isLate ? 'text-red-600 dark:text-red-400' : 'text-[#2D8B19] dark:text-emerald-400'
                          }`}
                        >
                          {isLate ? `${-p.earliestDays}d late` : `${p.earliestDays}d left`}
                        </div>
                      </td>
                      {canViewValues && (
                        <>
                          <td className="py-3.5 px-4 align-middle text-right tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatINR(p.totalValue, true)}
                          </td>
                          <td className="py-3.5 px-4 align-middle text-right tabular-nums font-semibold text-[#2D8B19] dark:text-emerald-400">
                            {formatINR(p.readyValue, true)}
                          </td>
                          <td className="py-3.5 px-4 align-middle text-right tabular-nums text-slate-600 dark:text-slate-400">
                            {formatINR(p.processValue, true)}
                          </td>
                        </>
                      )}
                      <td className="py-3.5 px-5 align-middle text-right">
                        <span
                          className={`inline-flex items-center justify-center h-8 px-3.5 rounded-xl text-white text-xs font-bold tabular-nums ${
                            isLate ? 'bg-red-600' : 'bg-[#2D8B19] dark:bg-emerald-600'
                          }`}
                        >
                          {isLate ? 'Review' : 'Open'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
