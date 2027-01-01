import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Download, FileDown, Search, X } from 'lucide-react';
import { DrilldownState, MaterialKey, OrderItem } from '../types/factory';
import { downloadCsv } from '../lib/exportCsv';
import { useFactory } from '../context/FactoryContext';
import {
  PACKING_MATERIAL_GROUPS,
  PRIORITY_RANK,
  computePriority,
  daysUntilDispatch,
  formatINR,
  formatShortDate,
  getBatchSuggestion,
  getDesignDelayDays,
  getItemMaterialSortRank,
  getItemMaterialVendors,
  getItemStatusText,
  getItemValue,
  getItemVendorSortKey,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getOrderDateLabel,
  getPendingActionText,
  getPlannedBatchQty,
  getProductionWastage,
  hasPendingMaterialCheck,
  isActiveItem,
  isMaterialKeyPending,
  isMaterialOverdue,
  isMaterialsComplete,
  isUrgentItem,
  isWaitingForMaterials,
} from '../lib/factoryLogic';
import { PriorityLabel } from './PriorityLabel';
import { ProductThumb } from './ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  CheckSheetPdfItem,
  generatePackingCheckPdf,
  getPendingSheetRows,
} from '../lib/packingCheckPdf';

type MatFilterId = 'all' | 'l+s' | 'o' | 'b' | 'c' | 't' | 'j';

function vendorLabelRankKey(v: string): string {
  if (!v || v === 'No Vendor Assigned') return '~~~~';
  if (v === 'To be ordered later') return '~~~pending';
  return v.toLowerCase();
}

export function OrderDrilldownModal({
  drilldown,
  onClose,
  onSelectOrderItem,
}: {
  drilldown: DrilldownState | null;
  onClose: () => void;
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const {
    orders,
    workspaceScope,
    getOrderType,
    can,
    canViewValues,
    recordMaterialReceipt,
    setOrderBatchQty,
    advanceOrderStage,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    getProductPackingStock,
    showToast,
  } = useFactory();
  const [filterText, setFilterText] = useState('');
  const [groupBy, setGroupBy] = useState<'party' | 'sec' | 'vendor' | 'material'>('party');
  const [sortBy, setSortBy] = useState<'priority' | 'dispatch' | 'vendor' | 'material' | 'name'>('priority');
  const [matFilter, setMatFilter] = useState<MatFilterId>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});
  const [receivingKey, setReceivingKey] = useState<string | null>(null);
  const [readyModalItem, setReadyModalItem] = useState<OrderItem | null>(null);
  const [readyQtyInput, setReadyQtyInput] = useState('');
  const [readyRemark, setReadyRemark] = useState('');
  const [savingReady, setSavingReady] = useState(false);
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const [bulkAdvancing, setBulkAdvancing] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setFilterText('');
    setExpanded({});
    setQtyInputs({});
    setReceivingKey(null);
    setReadyModalItem(null);
    setReadyQtyInput('');
    setReadyRemark('');
    setSavingReady(false);
    setAdvancingId(null);
    setGroupBy('party');
    setSortBy('priority');
    setMatFilter('all');
    setSelectedIds({});
  }, [drilldown?.title]);

  const mKeys = drilldown?.materialKeys;
  const allowMaterialMode = Boolean(drilldown?.enableMaterialBreakdown);

  const selectedMatGroup = useMemo(
    () => (matFilter === 'all' ? null : PACKING_MATERIAL_GROUPS.find((g) => g.id === matFilter) || null),
    [matFilter]
  );

  const activeMKeys: MaterialKey[] | undefined = useMemo(() => {
    if (mKeys?.length) return mKeys;
    if (!allowMaterialMode) return undefined;
    if (selectedMatGroup) return selectedMatGroup.keys;
    return ['l', 's', 'o', 'b', 'c', 't', 'j'];
  }, [allowMaterialMode, mKeys, selectedMatGroup]);

  // Keep snapshot of initially opened items so received rows stay visible with "Fully Received" right after inline receipt.
  const initialById = useMemo(() => {
    const map = new Map<string, OrderItem>();
    for (const it of drilldown?.items || []) map.set(it.id, it);
    return map;
  }, [drilldown]);

  // Keep drilldown rows synchronized with live Firestore orders and remove items that have left the current stage filter.
  const liveItems = useMemo(() => {
    if (!drilldown) return [];
    const byId = new Map(orders.map((x) => [x.id, x]));
    const updated = drilldown.items.map((it) => byId.get(it.id) || it);
    const sf = drilldown.stageFilter;
    if (!sf) return updated;
    return updated.filter((o) => {
      if (o.cancel) return false;
      switch (sf) {
        case 'designing':
          return o.stage <= 1;
        case 'mat_check':
          return hasPendingMaterialCheck(o);
        case 'mat_waiting':
          return isWaitingForMaterials(o);
        case 'ready':
          return o.stage === 3 || (o.stage === 2 && isMaterialsComplete(o));
        case 'in_prod':
          return o.stage === 4;
        case 'dispatch':
          return o.stage === 5;
        default:
          return true;
      }
    });
  }, [drilldown, orders]);

  const itemMatchesKeys = (o: OrderItem, keys: MaterialKey[]) => {
    const orig = initialById.get(o.id);
    return keys.some((k) => isMaterialKeyPending(o, k) || (orig ? isMaterialKeyPending(orig, k) : false));
  };

  const materialFilterCounts = useMemo(() => {
    const counts: Record<MatFilterId, number> = {
      all: liveItems.length,
      'l+s': 0,
      o: 0,
      b: 0,
      c: 0,
      t: 0,
      j: 0,
    };
    if (!allowMaterialMode) return counts;
    for (const g of PACKING_MATERIAL_GROUPS) {
      counts[g.id] = liveItems.filter((item) => itemMatchesKeys(item, g.keys)).length;
    }
    return counts;
  }, [allowMaterialMode, initialById, liveItems]);

  const filtered = useMemo(() => {
    if (!drilldown) return [];
    const q = filterText.trim().toLowerCase();
    return liveItems.filter((o) => {
      if (allowMaterialMode && selectedMatGroup && !itemMatchesKeys(o, selectedMatGroup.keys)) {
        return false;
      }
      if (!q) return true;
      const vendorsText = getItemMaterialVendors(o, activeMKeys).join(' ');
      return `${o.product} ${o.party} ${o.brand || ''} ${o.id} ${o.ord} ${o.sec} ${vendorsText} ${getItemStatusText(o)}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeMKeys, allowMaterialMode, drilldown, filterText, initialById, liveItems, selectedMatGroup]);

  const groups = useMemo(() => {
    const scoreItem = (o: OrderItem) =>
      sortBy === 'priority'
        ? PRIORITY_RANK[computePriority(o)]
        : sortBy === 'dispatch'
          ? daysUntilDispatch(o)
          : sortBy === 'material'
            ? getItemMaterialSortRank(o)
            : 0;

    if (groupBy === 'material' && (allowMaterialMode || Boolean(mKeys?.length))) {
      const targetGroups = selectedMatGroup
        ? [selectedMatGroup]
        : mKeys?.length
          ? PACKING_MATERIAL_GROUPS.filter((g) => g.keys.some((k) => mKeys.includes(k)))
          : PACKING_MATERIAL_GROUPS;

      return targetGroups
        .map((gDef) => {
          const list = filtered
            .filter((o) => itemMatchesKeys(o, gDef.keys))
            .sort((a, b) => {
              if (sortBy === 'vendor') {
                return (
                  getItemVendorSortKey(a, gDef.keys).localeCompare(getItemVendorSortKey(b, gDef.keys)) ||
                  PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
                  daysUntilDispatch(a) - daysUntilDispatch(b)
                );
              }
              if (sortBy === 'name') {
                return a.party.localeCompare(b.party) || a.product.localeCompare(b.product);
              }
              return (
                PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
                daysUntilDispatch(a) - daysUntilDispatch(b)
              );
            });
          if (!list.length) return null;
          const topPriority = list.map(computePriority).sort((a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b])[0];
          const earliestDate = list.map((o) => o.d).sort()[0];
          const minDays = Math.min(...list.map(daysUntilDispatch));
          return {
            key: gDef.label,
            items: list,
            topPriority,
            earliestDate,
            minDays,
            groupMaterialKeys: gDef.keys,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    }

    const map: Record<string, OrderItem[]> = {};
    for (const o of filtered) {
      const k =
        groupBy === 'sec'
          ? o.sec || 'No Section'
          : groupBy === 'vendor'
            ? getItemMaterialVendors(o, activeMKeys)[0] || 'No Vendor Assigned'
            : o.party;
      (map[k] = map[k] || []).push(o);
    }

    return Object.keys(map)
      .sort((a, b) => {
        if (sortBy === 'vendor') {
          const va =
            groupBy === 'vendor'
              ? vendorLabelRankKey(a)
              : [...map[a].map((x) => getItemVendorSortKey(x, activeMKeys))].sort()[0] || '~~~~';
          const vb =
            groupBy === 'vendor'
              ? vendorLabelRankKey(b)
              : [...map[b].map((x) => getItemVendorSortKey(x, activeMKeys))].sort()[0] || '~~~~';
          return va.localeCompare(vb) || a.localeCompare(b);
        }
        if (sortBy === 'name') {
          return groupBy === 'vendor'
            ? vendorLabelRankKey(a).localeCompare(vendorLabelRankKey(b))
            : a.localeCompare(b);
        }
        const minA = Math.min(...map[a].map(scoreItem));
        const minB = Math.min(...map[b].map(scoreItem));
        return minA - minB || a.localeCompare(b);
      })
      .map((key) => {
        const list = [...map[key]].sort((a, b) => {
          if (sortBy === 'vendor') {
            return (
              getItemVendorSortKey(a, activeMKeys).localeCompare(getItemVendorSortKey(b, activeMKeys)) ||
              PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
              daysUntilDispatch(a) - daysUntilDispatch(b)
            );
          }
          if (sortBy === 'material') {
            return (
              getItemMaterialSortRank(a) - getItemMaterialSortRank(b) ||
              PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
              daysUntilDispatch(a) - daysUntilDispatch(b)
            );
          }
          if (sortBy === 'name') {
            return a.party.localeCompare(b.party) || a.product.localeCompare(b.product);
          }
          return scoreItem(a) - scoreItem(b) || daysUntilDispatch(a) - daysUntilDispatch(b);
        });
        const topPriority = list.map(computePriority).sort((a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b])[0];
        const earliestDate = list.map((o) => o.d).sort()[0];
        const minDays = Math.min(...list.map(daysUntilDispatch));
        return {
          key,
          items: list,
          topPriority,
          earliestDate,
          minDays,
          groupMaterialKeys: activeMKeys,
        };
      });
  }, [activeMKeys, allowMaterialMode, filtered, groupBy, initialById, mKeys, selectedMatGroup, sortBy]);

  const extraBatchCount = useMemo(
    () => filtered.filter((o) => o.stage >= 2 && o.stage <= 4 && getBatchSuggestion(o).hasExtraBatch).length,
    [filtered]
  );

  if (!drilldown) return null;

  const showValues = canViewValues && !drilldown.hideValues;
  const hasMaterialCol = Boolean(mKeys?.length) || allowMaterialMode;
  const showVendorCol = hasMaterialCol || groupBy === 'vendor' || sortBy === 'vendor';
  const canReceiveMat = can('material');
  const canPlanBatch = can('production') || can('order') || can('admin');
  const canAdvanceProd = can('production');
  const singleGroup = groups.length === 1;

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

  const setAllExpanded = (val: boolean) => {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.key] = val;
    setExpanded(next);
  };

  const handleInlineReceive = async (itemId: string, key: MaterialKey, index: number, rowKey: string) => {
    const q = Number(qtyInputs[rowKey]) || 0;
    setReceivingKey(rowKey);
    try {
      await recordMaterialReceipt(itemId, key, index, q);
      if (q > 0) {
        setQtyInputs((prev) => ({ ...prev, [rowKey]: '' }));
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to save material receipt'), 'error');
    } finally {
      setReceivingKey(null);
    }
  };

  const handleQuickAdvanceStage = async (item: OrderItem, batchOverride?: number) => {
    setAdvancingId(item.id);
    try {
      await advanceOrderStage(item.id, '', batchOverride);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to update stage'), 'error');
    } finally {
      setAdvancingId(null);
    }
  };

  const selectedItems = filtered.filter((o) => selectedIds[o.id]);
  const eligibleBulkAdvanceItems = selectedItems.filter(
    (o) =>
      !o.cancel &&
      ((can('order') && o.stage === 0) ||
        (canAdvanceProd && ((o.stage === 2 && isMaterialsComplete(o)) || o.stage === 3 || o.stage === 5)))
  );

  const handleBulkAdvance = async () => {
    if (!eligibleBulkAdvanceItems.length) return;
    setBulkAdvancing(true);
    let done = 0;
    let failed = 0;
    for (const o of eligibleBulkAdvanceItems) {
      try {
        await advanceOrderStage(
          o.id,
          'Bulk stage update',
          o.stage === 3 ? getPlannedBatchQty(o) : undefined
        );
        done++;
      } catch {
        failed++;
      }
    }
    setBulkAdvancing(false);
    setSelectedIds({});
    if (failed > 0) {
      showToast(`Advanced ${done} item(s), ${failed} could not be updated.`, 'error');
    } else {
      showToast(`Advanced ${done} item(s) to the next stage.`, 'success');
    }
  };

  const toggleSelectItem = (id: string) =>
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleSelectGroup = (items: OrderItem[]) => {
    const allSelected = items.every((o) => selectedIds[o.id]);
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const o of items) {
        if (allSelected) delete next[o.id];
        else next[o.id] = true;
      }
      return next;
    });
  };

  const handleBulkExportCsv = () => {
    const target = selectedItems.length ? selectedItems : filtered;
    downloadCsv(
      drilldown.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'orders-export',
      ['Order ID', 'Party', 'Product', 'Section', 'Pack', 'Qty', 'Dispatch Date', 'Status', 'Priority'],
      target.map((o) => [
        o.ord,
        o.party,
        o.product,
        o.sec,
        o.pack || '',
        o.qty,
        o.d || '',
        getItemStatusText(o),
        computePriority(o),
      ])
    );
    showToast(`Exported ${target.length} item(s) to CSV`, 'success');
  };

  const handleBulkCheckPdf = async () => {
    const pendingItems = selectedItems.filter((o) => getPendingSheetRows(o).length > 0);
    if (!pendingItems.length) {
      showToast('None of the selected items have pending packing materials.', 'info');
      return;
    }
    setGeneratingPdf(true);
    try {
      const pdfItems: CheckSheetPdfItem[] = await Promise.all(
        pendingItems.map(async (item) => {
          const media = await fetchOrderMedia(item.id).catch(() => null);
          const photo =
            media?.designPhoto ||
            (await findSavedProductDesignPhoto(item.product, item.party).catch(() => undefined)) ||
            media?.refPhoto ||
            undefined;
          return {
            item,
            isOwn: getOrderType(item) === 'own',
            designPhoto: photo || undefined,
            packingStock: getProductPackingStock(item.product),
          };
        })
      );
      await generatePackingCheckPdf(pdfItems, { title: `${drilldown.title} (Selected)` });
      showToast(`Check sheet PDF generated for ${pdfItems.length} item(s)`, 'success');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to generate PDF'), 'error');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <>
    <div className="fixed inset-0 z-40 flex items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div
        className={`bg-white dark:bg-slate-900 w-full ${
          hasMaterialCol ? 'max-w-6xl' : 'max-w-5xl'
        } h-full sm:h-auto sm:max-h-[90vh] sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden`}
      >
        {/* Header */}
        <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-[0_2px_10px_rgba(15,23,42,0.06)] inline-flex items-center justify-center sm:w-auto sm:h-auto sm:min-h-[38px] sm:gap-1 sm:px-2.5 sm:py-1.5 sm:rounded-lg sm:shadow-none sm:bg-transparent sm:dark:bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">{drilldown.title}</h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {filtered.length} product{filtered.length === 1 ? '' : 's'} across {groups.length}{' '}
                {groupBy === 'sec'
                  ? 'sections'
                  : groupBy === 'vendor'
                    ? 'vendors'
                    : groupBy === 'material'
                      ? 'packing materials'
                      : 'parties'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-3.5 sm:px-6 py-2.5 sm:py-3 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 space-y-2 sm:space-y-2.5 shrink-0">
          {/* Row 1: Search */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search product, party, vendor..."
                className="w-full min-h-[40px] sm:min-h-0 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>

            {/* Grouping + Sort + PDF (Scrollable single row on mobile, wrapping unchanged on desktop) */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar w-full sm:w-auto sm:flex-wrap sm:overflow-visible">
              <div className="flex sm:flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl sm:rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setGroupBy('party')}
                  className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    groupBy === 'party'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Party
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy('sec')}
                  className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    groupBy === 'sec'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Section
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy('vendor')}
                  className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    groupBy === 'vendor'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Vendor
                </button>
                {allowMaterialMode && (
                  <button
                    type="button"
                    onClick={() => setGroupBy('material')}
                    className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      groupBy === 'material'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    By Material
                  </button>
                )}
              </div>

              <select
                value={sortBy}
                onChange={(e) => {
                  const next = e.target.value as 'priority' | 'dispatch' | 'vendor' | 'material' | 'name';
                  setSortBy(next);
                  if (next === 'vendor') setGroupBy('vendor');
                  if (next === 'material' && allowMaterialMode) setGroupBy('material');
                }}
                className="shrink-0 min-h-[36px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="priority">Sort: Most Urgent</option>
                <option value="dispatch">Sort: Earliest Dispatch</option>
                <option value="vendor">Sort: Vendor (A to Z)</option>
                {allowMaterialMode && (
                  <option value="material">Sort: Packing Material</option>
                )}
                <option value="name">Sort: A to Z</option>
              </select>

              {allowMaterialMode && filtered.length > 0 && (
                <button
                  type="button"
                  disabled={generatingPdf}
                  onClick={async () => {
                    setGeneratingPdf(true);
                    try {
                      const pendingTargets = filtered.filter(
                        (o) => getPendingSheetRows(o).length > 0
                      );
                      if (!pendingTargets.length) {
                        showToast('No pending packing materials left to print.', 'info');
                        return;
                      }
                      const sheetItems: CheckSheetPdfItem[] = [];
                      for (const o of pendingTargets) {
                        let photo = '';
                        const own = await fetchOrderMedia(o.id).catch(() => null);
                        if (own?.designPhoto) {
                          photo = own.designPhoto;
                        } else {
                          photo = await findSavedProductDesignPhoto(o.product, o.party).catch(() => '');
                        }
                        sheetItems.push({
                          item: o,
                          designPhoto: photo,
                          packingStock: getProductPackingStock(o.product),
                        });
                      }
                      const scopeLabel =
                        workspaceScope === 'own'
                          ? 'Own Company'
                          : workspaceScope === 'third_party'
                            ? 'Third Party'
                            : 'All Orders';
                      const res = await generatePackingCheckPdf(sheetItems, {
                        title: drilldown.title,
                        scopeLabel,
                      });
                      showToast(
                        `Pending Check PDF ready (${res.pages} page${res.pages === 1 ? '' : 's'})`,
                        'success'
                      );
                    } catch (err) {
                      showToast(
                        formatFirestoreErrorMessage(err, 'Could not generate Check Sheet PDF'),
                        'error'
                      );
                    } finally {
                      setGeneratingPdf(false);
                    }
                  }}
                  className="shrink-0 min-h-[36px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl sm:rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {generatingPdf
                    ? 'PDF...'
                    : `Check Sheet PDF (${filtered.filter((o) => getPendingSheetRows(o).length > 0).length})`}
                </button>
              )}

              {groups.length > 1 && (
                <div className="hidden sm:flex items-center gap-2 text-xs font-semibold shrink-0">
                  <button
                    type="button"
                    onClick={() => setAllExpanded(true)}
                    className="text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    Open all
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    type="button"
                    onClick={() => setAllExpanded(false)}
                    className="text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    Collapse
                  </button>
                </div>
              )}
            </div>
          </div>

          {allowMaterialMode && (
            <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5">
              <span className="hidden sm:inline text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
                Packing Material:
              </span>
              <button
                type="button"
                onClick={() => setMatFilter('all')}
                className={`shrink-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-lg sm:rounded-md border transition-colors tabular-nums whitespace-nowrap ${
                  matFilter === 'all'
                    ? 'bg-sky-700 text-white border-sky-700 dark:bg-sky-600 dark:border-sky-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                All ({materialFilterCounts.all})
              </button>
              {PACKING_MATERIAL_GROUPS.filter(
                (g) => ['l+s', 'o', 'b', 'c'].includes(g.id) || materialFilterCounts[g.id] > 0
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setMatFilter(g.id)}
                  className={`shrink-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-lg sm:rounded-md border transition-colors tabular-nums whitespace-nowrap ${
                    matFilter === g.id
                      ? 'bg-sky-700 text-white border-sky-700 dark:bg-sky-600 dark:border-sky-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {g.shortLabel} ({materialFilterCounts[g.id]})
                </button>
              ))}
            </div>
          )}
          {extraBatchCount > 0 && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200">
              <strong className="font-semibold">{extraBatchCount} product{extraBatchCount > 1 ? 's' : ''}</strong>{' '}
              received excess packing material — suggested Max Batch Qty is shown alongside Customer Order Qty so no label/outer goes waste.
            </div>
          )}
        </div>

        {/* Grouped List */}
        <div className="flex-1 overflow-y-auto bg-[#F4F6FA] sm:bg-transparent dark:bg-slate-950/60 sm:dark:bg-transparent p-3 sm:p-6 pb-20 sm:pb-6 space-y-3">
          {groups.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No products match this view.
            </div>
          ) : (
            groups.map((g) => {
              const isOpen = expanded[g.key] !== undefined ? expanded[g.key] : singleGroup;
              const rowKeysScope = g.groupMaterialKeys;
              return (
                <div
                  key={g.key}
                  className="border border-slate-200/80 sm:border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-xl shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:shadow-none overflow-hidden bg-white dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [g.key]: !isOpen }))}
                    className={`w-full px-3.5 sm:px-4 py-3.5 sm:py-3 text-left transition-colors ${
                      isOpen
                        ? 'bg-slate-50/80 sm:bg-slate-50 dark:bg-slate-800/60'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {/* Mobile 2-line Party Header (zero collision!) */}
                    <div className="sm:hidden flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-[15px] text-slate-900 dark:text-white truncate">
                            {g.key}
                          </span>
                          <span className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                            ({g.items.length})
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 text-xs tabular-nums">
                          <span
                            className={
                              g.minDays < 0
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {formatShortDate(g.earliestDate)}
                            {g.minDays < 0 ? ` · ${-g.minDays}d late` : g.minDays === 0 ? ' · Today' : ` · ${g.minDays}d`}
                          </span>
                          <PriorityLabel priority={g.topPriority} />
                        </div>
                      </div>
                      <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                        )}
                      </span>
                    </div>

                    {/* Desktop Single-Row Header (100% Untouched) */}
                    <div className="hidden sm:flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {g.key}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {g.items.length} {g.items.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <span
                          className={`text-xs font-medium tabular-nums ${
                            g.minDays < 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatShortDate(g.earliestDate)}
                          {g.minDays < 0 ? ` (${-g.minDays}d late)` : ''}
                        </span>
                        <PriorityLabel priority={g.topPriority} />
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <>
                    {/* Mobile Shipment Rows (Blinkit-clean style) */}
                    <div className="md:hidden border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {g.items.map((o) => {
                        const d = daysUntilDispatch(o);
                        const isLate = d < 0;
                        const batchSug = getBatchSuggestion(o);
                        const itemVendors = showVendorCol ? getItemMaterialVendors(o, rowKeysScope) : [];
                        const matSummary = hasMaterialCol
                          ? (Object.keys(o.mat || {}) as MaterialKey[]).flatMap((k) =>
                              (o.mat?.[k] || []).map((m) => ({
                                name: getMaterialDisplayName(o, k),
                                pendingOrder: Boolean(m.pendingOrder),
                                pndQty: getMaterialPendingQty(m),
                              }))
                            )
                          : [];
                        return (
                          <div
                            key={o.id}
                            onClick={() => onSelectOrderItem(o)}
                            className="px-3.5 py-3.5 active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors cursor-pointer space-y-2"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-[68px] h-[68px] rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                                <ProductThumb item={o} size="md" enableZoom={false} />
                              </div>

                              <div className="flex-1 min-w-0 space-y-0.5">
                                <div className="text-[14.5px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                                  {o.product}
                                </div>

                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                                  {o.qty.toLocaleString()} pcs
                                  {o.pack ? ` · ${o.pack}` : ''}
                                  {o.sec ? ` · ${o.sec}` : ''}
                                </div>

                                {groupBy !== 'party' && (
                                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                                    {o.party}
                                  </div>
                                )}

                                {itemVendors.length > 0 && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    Vendor: {itemVendors.join(', ')}
                                  </div>
                                )}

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

                              <div
                                className="flex flex-col items-end gap-1.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {!hasMaterialCol && canAdvanceProd && o.stage === 2 && isMaterialsComplete(o) ? (
                                  <button
                                    type="button"
                                    disabled={advancingId === o.id}
                                    onClick={() => void handleQuickAdvanceStage(o)}
                                    className="min-w-[74px] h-9 px-3 rounded-xl bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap"
                                  >
                                    {advancingId === o.id ? '...' : 'Move Ready'}
                                  </button>
                                ) : !hasMaterialCol && canAdvanceProd && o.stage === 3 ? (
                                  <button
                                    type="button"
                                    disabled={advancingId === o.id}
                                    onClick={() => void handleQuickAdvanceStage(o, getPlannedBatchQty(o))}
                                    className="min-w-[74px] h-9 px-3 rounded-xl bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap"
                                  >
                                    {advancingId === o.id ? '...' : 'Start Prod.'}
                                  </button>
                                ) : !hasMaterialCol && canAdvanceProd && o.stage === 4 ? (
                                  <button
                                    type="button"
                                    onClick={() => openReadyPrompt(o)}
                                    className="min-w-[74px] h-9 px-3 rounded-xl bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap"
                                  >
                                    Ready
                                  </button>
                                ) : !hasMaterialCol && canAdvanceProd && o.stage === 5 ? (
                                  <button
                                    type="button"
                                    disabled={advancingId === o.id}
                                    onClick={() => void handleQuickAdvanceStage(o)}
                                    className="min-w-[74px] h-9 px-3 rounded-xl bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap"
                                  >
                                    {advancingId === o.id ? '...' : 'Dispatch'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onSelectOrderItem(o)}
                                    className={`min-w-[68px] h-9 px-3 rounded-xl text-white text-xs font-bold whitespace-nowrap ${
                                      isLate ? 'bg-red-600' : 'bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600'
                                    }`}
                                  >
                                    {isLate ? `${-d}d late` : d === 0 ? 'Today' : 'Open'}
                                  </button>
                                )}

                                <span
                                  className={`text-[11.5px] font-bold tabular-nums whitespace-nowrap ${
                                    isLate
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {showValues ? formatINR(getItemValue(o), true) : formatShortDate(o.d)}
                                </span>
                                {showValues && (
                                  <span className="text-[10.5px] text-slate-400 tabular-nums -mt-1">
                                    {formatShortDate(o.d)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {matSummary.length > 0 && (
                              <div className="pl-[80px] flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                                {matSummary.map((ms, i) => (
                                  <span
                                    key={`${ms.name}_${i}`}
                                    className={`font-semibold tabular-nums ${
                                      ms.pendingOrder
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : ms.pndQty > 0
                                          ? 'text-sky-700 dark:text-sky-400'
                                          : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {ms.name}:{' '}
                                    {ms.pendingOrder
                                      ? 'Check'
                                      : ms.pndQty > 0
                                        ? `${ms.pndQty.toLocaleString()} due`
                                        : 'Ready'}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table View (Enhanced with multi-select checkboxes & sticky header) */}
                    <div className="hidden md:block border-t border-slate-100 dark:border-slate-800 overflow-x-auto max-h-[55vh]">
                      <table className="w-full text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950">
                          <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                            <th className="py-2.5 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={g.items.length > 0 && g.items.every((o) => selectedIds[o.id])}
                                onChange={() => toggleSelectGroup(g.items)}
                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 cursor-pointer"
                                aria-label={`Select all in ${g.key}`}
                              />
                            </th>
                            <th className="py-2.5 px-4">Priority</th>
                            <th className="py-2.5 px-4">Product</th>
                            <th className="py-2.5 px-4">Section</th>
                            {showVendorCol && <th className="py-2.5 px-4">Vendor</th>}
                            <th className="py-2.5 px-4 text-right">Qty</th>
                            {showValues && <th className="py-2.5 px-4 text-right">Value</th>}
                            <th className="py-2.5 px-4">Dispatch</th>
                            <th className="py-2.5 px-4">
                              {hasMaterialCol ? 'Ordered / Receiving' : 'Status & Next Step'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {g.items.map((o) => {
                            const d = daysUntilDispatch(o);
                            const delay = getDesignDelayDays(o);
                            const batchSug = getBatchSuggestion(o);
                            const itemVendors = showVendorCol ? getItemMaterialVendors(o, rowKeysScope) : [];
                            const orig = initialById.get(o.id);
                            const matchingEntries = hasMaterialCol
                              ? (rowKeysScope || [])
                                  .filter((k) => {
                                    if (!allowMaterialMode || groupBy === 'material' || matFilter !== 'all') {
                                      return true;
                                    }
                                    // In overview mode ("All"), highlight pending or just-received entries first
                                    return (
                                      isMaterialKeyPending(o, k) ||
                                      (orig ? isMaterialKeyPending(orig, k) : false)
                                    );
                                  })
                                  .flatMap((k) =>
                                    (o.mat?.[k] || []).map((mat, index) => ({ key: k, mat, index }))
                                  )
                              : [];

                            return (
                              <tr
                                key={`${g.key}_${o.id}`}
                                onClick={() => onSelectOrderItem(o)}
                                className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors ${
                                  selectedIds[o.id] ? 'bg-sky-50/60 dark:bg-sky-950/25' : ''
                                }`}
                              >
                                <td
                                  className="py-2.5 pl-4 pr-2 align-top"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(selectedIds[o.id])}
                                    onChange={() => toggleSelectItem(o.id)}
                                    className="mt-1 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 cursor-pointer"
                                    aria-label={`Select ${o.product}`}
                                  />
                                </td>
                                <td className="py-2.5 px-4 align-top">
                                  <PriorityLabel priority={computePriority(o)} />
                                </td>
                                <td className="py-2.5 px-4 align-top">
                                  <div className="flex items-start gap-2.5 min-w-0">
                                    <ProductThumb item={o} size="md" />
                                    <div className="min-w-0">
                                      <div className="font-semibold text-slate-900 dark:text-white">
                                        {o.product}
                                      </div>
                                      <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {o.id} · {o.party}
                                        {workspaceScope === 'all' && getOrderType(o) === 'own' ? ' · Own' : ''} · Ordered{' '}
                                        {getOrderDateLabel(o)}
                                      </div>
                                      {isUrgentItem(o) && (
                                        <div className="text-xs font-semibold text-red-600 dark:text-red-400 mt-0.5">
                                          Urgent — material pending
                                        </div>
                                      )}
                                      {delay > 0 && (
                                        <div className="text-xs font-semibold text-red-600 dark:text-red-400 mt-0.5">
                                          Delay risk — design {delay}d late
                                        </div>
                                      )}
                                      {!o.hasPhoto && !o.cancel && o.stage >= 2 && (
                                        <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                                          Design artwork missing — click to add
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 align-top text-slate-700 dark:text-slate-300">
                                  {o.sec}
                                </td>
                                {showVendorCol && (
                                  <td className="py-2.5 px-4 align-top text-xs font-medium text-slate-800 dark:text-slate-200">
                                    {itemVendors.length ? (
                                      <span
                                        className={
                                          itemVendors.every((v) => v === 'To be ordered later')
                                            ? 'text-amber-700 dark:text-amber-400'
                                            : ''
                                        }
                                      >
                                        {itemVendors.join(', ')}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                )}
                                <td className="py-2.5 px-4 align-top text-right tabular-nums">
                                  <div className="font-medium text-slate-900 dark:text-white">
                                    {o.qty.toLocaleString()}
                                  </div>
                                  {batchSug.hasCustomBatch ? (
                                    <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                                      Batch: {batchSug.plannedBatchQty.toLocaleString()} (
                                      {batchSug.plannedBatchQty > o.qty
                                        ? `+${(batchSug.plannedBatchQty - o.qty).toLocaleString()}`
                                        : (batchSug.plannedBatchQty - o.qty).toLocaleString()}
                                      )
                                    </div>
                                  ) : (
                                    batchSug.hasExtraBatch &&
                                    o.stage >= 2 &&
                                    o.stage <= 4 && (
                                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                        Max: {batchSug.maxBatchQty.toLocaleString()} (+
                                        {batchSug.extraQty.toLocaleString()})
                                      </div>
                                    )
                                  )}
                                  {o.stage >= 5 && o.finalQty && (
                                    <div className="text-[11px] font-semibold tabular-nums whitespace-nowrap">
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
                                {showValues && (
                                  <td className="py-2.5 px-4 align-top text-right tabular-nums text-slate-700 dark:text-slate-300">
                                    {formatINR(getItemValue(o), true)}
                                  </td>
                                )}
                                <td className="py-2.5 px-4 align-top tabular-nums whitespace-nowrap">
                                  <div>{formatShortDate(o.d)}</div>
                                  {isActiveItem(o) && (
                                    <div
                                      className={`text-xs ${
                                        d < 0
                                          ? 'text-red-600 dark:text-red-400 font-semibold'
                                          : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {d < 0 ? `${-d}d late` : `${d}d left`}
                                    </div>
                                  )}
                                </td>
                                <td
                                  className={`py-2.5 px-4 align-top ${
                                    hasMaterialCol ? 'min-w-[275px]' : ''
                                  }`}
                                >
                                  {hasMaterialCol && matchingEntries.length > 0 ? (
                                    <div className="space-y-2.5">
                                      {matchingEntries.map(({ key, mat, index }) => {
                                        const rowKey = `${o.id}_${key}_${index}`;
                                        const matLabel = getMaterialDisplayName(o, key);
                                        const rcv = getMaterialReceivedQty(mat);
                                        const pnd = getMaterialPendingQty(mat);
                                        const overdue = isMaterialOverdue(mat);

                                        if (mat.inv) {
                                          return (
                                            <div key={rowKey} className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                                              {matLabel}: From Inventory ({mat.qty.toLocaleString()})
                                            </div>
                                          );
                                        }

                                        if (mat.pendingOrder) {
                                          return (
                                            <div key={rowKey} className="text-xs space-y-0.5">
                                              <div className="font-semibold text-amber-700 dark:text-amber-400">
                                                {matLabel}: Required {mat.req.toLocaleString()} · Order Pending
                                              </div>
                                              <div className="text-slate-500 dark:text-slate-400">
                                                Click row to place vendor order
                                              </div>
                                            </div>
                                          );
                                        }

                                        return (
                                          <div
                                            key={rowKey}
                                            className="space-y-1.5 pb-1.5 last:pb-0 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                                          >
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                                              {((rowKeysScope && rowKeysScope.length > 1) ||
                                                matchingEntries.length > 1) && (
                                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                                  {matLabel}:
                                                </span>
                                              )}
                                              <span className="text-slate-700 dark:text-slate-300">
                                                Ordered:{' '}
                                                <strong className="text-slate-900 dark:text-white">
                                                  {mat.qty.toLocaleString()}
                                                </strong>
                                              </span>
                                              <span className="text-slate-300 dark:text-slate-700">·</span>
                                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                                Received: <strong>{rcv.toLocaleString()}</strong>
                                              </span>
                                              <span className="text-slate-300 dark:text-slate-700">·</span>
                                              {pnd === 0 ? (
                                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                                  {mat.closed && rcv < mat.qty ? 'Closed Short' : 'Fully Received'}
                                                </span>
                                              ) : (
                                                <span
                                                  className={`font-semibold ${
                                                    overdue
                                                      ? 'text-red-600 dark:text-red-400'
                                                      : 'text-amber-700 dark:text-amber-400'
                                                  }`}
                                                >
                                                  Pending: {pnd.toLocaleString()}
                                                  {overdue ? ' (Late)' : ''}
                                                </span>
                                              )}
                                            </div>

                                            {pnd > 0 && canReceiveMat && (
                                              <div
                                                onClick={(e) => e.stopPropagation()}
                                                className="flex items-center gap-1.5"
                                              >
                                                <input
                                                  type="number"
                                                  min="1"
                                                  inputMode="numeric"
                                                  value={qtyInputs[rowKey] || ''}
                                                  onChange={(e) =>
                                                    setQtyInputs((prev) => ({
                                                      ...prev,
                                                      [rowKey]: e.target.value,
                                                    }))
                                                  }
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      e.preventDefault();
                                                      handleInlineReceive(o.id, key, index, rowKey);
                                                    }
                                                  }}
                                                  placeholder="Recv qty"
                                                  className="w-24 px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none"
                                                />
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setQtyInputs((prev) => ({
                                                      ...prev,
                                                      [rowKey]: String(pnd),
                                                    }))
                                                  }
                                                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                                >
                                                  Full
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={receivingKey === rowKey}
                                                  onClick={() => handleInlineReceive(o.id, key, index, rowKey)}
                                                  className="px-2.5 py-1 rounded-md bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                                                >
                                                  {receivingKey === rowKey ? 'Saving...' : 'Receive'}
                                                </button>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                                        {getItemStatusText(o)}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-1">
                                      <div className="font-medium text-slate-900 dark:text-white">
                                        {getItemStatusText(o)}
                                      </div>
                                      <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {getPendingActionText(o)}
                                      </div>
                                      {o.stage === 3 && batchSug.hasExtraBatch && (
                                        <div
                                          onClick={(e) => e.stopPropagation()}
                                          className="pt-1 space-y-1"
                                        >
                                          <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                                            Suggest {batchSug.maxBatchQty.toLocaleString()} pcs batch (
                                            {batchSug.materialBreakdown
                                              .slice(0, 3)
                                              .map((m) => `${m.label} ${m.received.toLocaleString()}`)
                                              .join(' · ')}
                                            )
                                          </div>
                                          {canPlanBatch && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              {o.batchQty === batchSug.maxBatchQty ? (
                                                <>
                                                  <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                                                    Batch {batchSug.maxBatchQty.toLocaleString()} set
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={async () => {
                                                      try {
                                                        await setOrderBatchQty(o.id, o.qty);
                                                      } catch (err) {
                                                        showToast(formatFirestoreErrorMessage(err, 'Failed to reset batch qty'), 'error');
                                                      }
                                                    }}
                                                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                                  >
                                                    Reset to {o.qty.toLocaleString()}
                                                  </button>
                                                </>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={async () => {
                                                    try {
                                                      await setOrderBatchQty(o.id, batchSug.maxBatchQty);
                                                    } catch (err) {
                                                      showToast(formatFirestoreErrorMessage(err, 'Failed to update batch qty'), 'error');
                                                    }
                                                  }}
                                                  className="px-2.5 py-0.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold tabular-nums"
                                                >
                                                  Use {batchSug.maxBatchQty.toLocaleString()} Batch (+
                                                  {batchSug.extraQty.toLocaleString()})
                                                </button>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      {canAdvanceProd && (o.stage === 2 && isMaterialsComplete(o)) && (
                                        <div onClick={(e) => e.stopPropagation()} className="pt-1">
                                          <button
                                            type="button"
                                            disabled={advancingId === o.id}
                                            onClick={() => void handleQuickAdvanceStage(o)}
                                            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-[11px] font-semibold whitespace-nowrap disabled:opacity-60"
                                          >
                                            {advancingId === o.id ? 'Saving...' : 'Move to Ready'}
                                          </button>
                                        </div>
                                      )}
                                      {canAdvanceProd && o.stage === 3 && (
                                        <div onClick={(e) => e.stopPropagation()} className="pt-1">
                                          <button
                                            type="button"
                                            disabled={advancingId === o.id}
                                            onClick={() =>
                                              void handleQuickAdvanceStage(o, getPlannedBatchQty(o))
                                            }
                                            className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-[11px] font-semibold whitespace-nowrap disabled:opacity-60"
                                          >
                                            {advancingId === o.id ? 'Saving...' : 'Start Production'}
                                          </button>
                                        </div>
                                      )}
                                      {o.stage === 4 && canAdvanceProd && (
                                        <div onClick={(e) => e.stopPropagation()} className="pt-1">
                                          <button
                                            type="button"
                                            onClick={() => openReadyPrompt(o)}
                                            className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-[11px] font-semibold whitespace-nowrap"
                                          >
                                            Ready to Dispatch
                                          </button>
                                        </div>
                                      )}
                                      {o.stage === 5 && canAdvanceProd && (
                                        <div onClick={(e) => e.stopPropagation()} className="pt-1">
                                          <button
                                            type="button"
                                            disabled={advancingId === o.id}
                                            onClick={() => void handleQuickAdvanceStage(o)}
                                            className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap disabled:opacity-60"
                                          >
                                            {advancingId === o.id ? 'Saving...' : 'Mark Dispatched'}
                                          </button>
                                        </div>
                                      )}
                                      {o.stage >= 5 && o.finalQty && (
                                        <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                                          Final ready: <strong>{o.finalQty.toLocaleString()} pcs</strong>
                                          {getProductionWastage(o) > 0 && (
                                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                              {' '}
                                              · Wastage: {getProductionWastage(o).toLocaleString()} pcs
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Bulk Action Bar */}
        {selectedItems.length > 0 && (
          <div className="hidden md:flex items-center justify-between gap-4 px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-slate-950 text-white shrink-0">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-bold tabular-nums">{selectedItems.length} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds({})}
                className="text-slate-300 hover:text-white underline"
              >
                Clear
              </button>
            </div>
            <div className="flex items-center gap-2">
              {eligibleBulkAdvanceItems.length > 0 && (
                <button
                  type="button"
                  disabled={bulkAdvancing}
                  onClick={() => void handleBulkAdvance()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  {bulkAdvancing ? 'Advancing...' : `Advance Selected (${eligibleBulkAdvanceItems.length})`}
                </button>
              )}
              <button
                type="button"
                onClick={handleBulkExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={generatingPdf}
                onClick={() => void handleBulkCheckPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <FileDown className="w-3.5 h-3.5" />
                {generatingPdf ? 'Preparing PDF...' : 'Print Check PDF'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>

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
    </>
  );
}

