import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Edit3,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { MaterialChoiceInput, useFactory } from '../context/FactoryContext';
import {
  MATERIAL_TYPES,
  MaterialKey,
  OrderItem,
  OrderMedia,
  STAGES,
  StockMaterialType,
} from '../types/factory';
import {
  DAY_MS,
  canProduceQty,
  compressImageFile,
  computePriority,
  daysUntilDispatch,
  formatINR,
  formatShortDate,
  formatTime,
  getBatchSuggestion,
  getDesignDelayDays,
  getDesignElapsedDays,
  getExpectedDispatchInfo,
  getFinalDispatchQty,
  getItemStatusText,
  getItemValue,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getMaterialStatusLabel,
  getNextStepGuidance,
  getOrderDateLabel,
  getPlannedBatchQty,
  getProductionWastage,
  getReceiptNote,
  isActiveItem,
  isMaterialOverdue,
  isUrgentItem,
  isoDate,
  todayMidnightMs,
  vendorSupplies,
} from '../lib/factoryLogic';
import { MaterialStateLabel, PriorityLabel } from './PriorityLabel';
import { ProductThumb } from './ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function OrderItemDrawer({
  item,
  onClose,
  onOpenMaterialModal,
  onOpenFullOrder,
}: {
  item: OrderItem | null;
  onClose: () => void;
  onOpenMaterialModal: (item: OrderItem) => void;
  onOpenFullOrder: (ord: string) => void;
}) {
  const {
    orders,
    vendors,
    activeSectionNames,
    can,
    canViewValues,
    getProductPackingStock,
    reconcilePackingStock,
    fetchOrderMedia,
    advanceOrderStage,
    setOrderBatchQty,
    recordMaterialReceipt,
    closeMaterialShort,
    addExtraMaterial,
    placePendingMaterialOrder,
    saveDesignDelayReason,
    replaceDesignPhoto,
    updateOrderDetails,
    moveStageBack,
    setManualPriority,
    cancelOrReopenOrder,
    showToast,
  } = useFactory();

  const [media, setMedia] = useState<OrderMedia | null>(null);
  const [uploadingDesignPhoto, setUploadingDesignPhoto] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [delayReasonInput, setDelayReasonInput] = useState('');
  const [receiptInputs, setReceiptInputs] = useState<Record<string, string>>({});
  const [batchQtyInput, setBatchQtyInput] = useState('');
  const [showFinalQtyPrompt, setShowFinalQtyPrompt] = useState(false);
  const [finalQtyInput, setFinalQtyInput] = useState('');
  const [prodFinishRemark, setProdFinishRemark] = useState('');
  const [submittingFinalQty, setSubmittingFinalQty] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  // Edit Order inline state
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingStage, setSavingStage] = useState(false);
  const [editProduct, setEditProduct] = useState('');
  const [editSec, setEditSec] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editMrp, setEditMrp] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editPack, setEditPack] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editReason, setEditReason] = useState('');
  const [applyDateToOrder, setApplyDateToOrder] = useState(false);

  // Move stage back
  const [revertStage, setRevertStage] = useState(0);
  const [revertReason, setRevertReason] = useState('');

  // Cancel reason
  const [cancelReason, setCancelReason] = useState('');

  // Add extra material inline form
  const [showAddMat, setShowAddMat] = useState(false);
  const [extraMatKey, setExtraMatKey] = useState<MaterialKey>('s');
  const [extraMatMode, setExtraMatMode] = useState<'order' | 'inv'>('order');
  const [extraVendorId, setExtraVendorId] = useState('');
  const [extraQty, setExtraQty] = useState('');
  const [extraInvQty, setExtraInvQty] = useState('');

  // Place PO on pendingOrder items inline
  const [pendingForms, setPendingForms] = useState<
    Record<string, { mode: 'order' | 'inv'; vendorId: string; qty: string; invQty: string }>
  >({});

  // Inline Physical Stock Check state for Label / Outer
  const [drawerStockCheck, setDrawerStockCheck] = useState<{
    openKey: StockMaterialType | null;
    physicalQty: string;
    note: string;
    saving: boolean;
  }>({ openKey: null, physicalQty: '', note: '', saving: false });

  const liveItem = item ? orders.find((o) => o.id === item.id) || item : null;
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const liveItemRef = useRef(liveItem);
  liveItemRef.current = liveItem;

  // Reset UI toggles/forms ONLY when switching to a different order item (never on background snapshot updates)
  useEffect(() => {
    const cur = liveItemRef.current;
    if (!cur) return;
    setDelayReasonInput(cur.delayWhy || '');
    setReceiptInputs({});
    setEditing(false);
    setSavingEdit(false);
    setSavingStage(false);
    setShowAddMat(false);
    setDrawerStockCheck({ openKey: null, physicalQty: '', note: '', saving: false });
    setShowMoreOptions(false);
    setCancelReason('');
    setRevertReason('');
    setRevertStage(Math.max(0, cur.stage - 1));
    setEditProduct(cur.product);
    setEditSec(cur.sec);
    setEditQty(String(cur.qty));
    setEditMrp(String(cur.mrp || ''));
    setEditRate(String(cur.rate || ''));
    setEditPack(cur.pack || '');
    setEditDate(cur.d);
    setEditReason('');
    setApplyDateToOrder(false);
    setExtraQty(String(cur.qty));
    const sug = getBatchSuggestion(cur);
    setBatchQtyInput(
      cur.batchQty && cur.batchQty > 0
        ? String(cur.batchQty)
        : sug.hasExtraBatch
          ? String(sug.maxBatchQty)
          : String(cur.qty)
    );
    setShowFinalQtyPrompt(false);
    setFinalQtyInput(String(getPlannedBatchQty(cur)));
    setProdFinishRemark('');
    setSubmittingFinalQty(false);
  }, [liveItem?.id]);

  // Keep batch/revert defaults synced when stage or batch changes, without wiping open edit forms
  useEffect(() => {
    const cur = liveItemRef.current;
    if (!cur) return;
    setRevertStage(Math.max(0, cur.stage - 1));
    const sug = getBatchSuggestion(cur);
    setBatchQtyInput(
      cur.batchQty && cur.batchQty > 0
        ? String(cur.batchQty)
        : sug.hasExtraBatch
          ? String(sug.maxBatchQty)
          : String(cur.qty)
    );
  }, [liveItem?.id, liveItem?.qty, liveItem?.batchQty, liveItem?.stage]);

  // Fetch item photo media without resetting open inputs when unrelated orders update
  useEffect(() => {
    const cur = liveItemRef.current;
    if (!cur) return;
    let cancelled = false;
    (async () => {
      try {
        const m = await fetchOrderMedia(cur.id);
        if (cancelled) return;
        if ((cur.stage >= 2 || cur.rep) && !m?.designPhoto) {
          const prodLower = cur.product.trim().toLowerCase();
          const partyLower = cur.party.trim().toLowerCase();
          const candidates = ordersRef.current
            .filter((o) => o.id !== cur.id && o.hasPhoto && o.product.trim().toLowerCase() === prodLower)
            .sort((a, b) => {
              if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
              const aSame = a.party.trim().toLowerCase() === partyLower ? 0 : 1;
              const bSame = b.party.trim().toLowerCase() === partyLower ? 0 : 1;
              if (aSame !== bSame) return aSame - bSame;
              return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
            });
          for (const prev of candidates) {
            const prevMedia = await fetchOrderMedia(prev.id);
            if (cancelled) return;
            if (prevMedia?.designPhoto) {
              setMedia({
                itemId: cur.id,
                refPhoto: m?.refPhoto || prevMedia.refPhoto,
                designPhoto: prevMedia.designPhoto,
                updatedBy: prevMedia.updatedBy,
              });
              return;
            }
          }
        }
        setMedia(m);
      } catch {
        // Error toast already reported by fetchOrderMedia
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchOrderMedia, liveItem?.id, liveItem?.hasPhoto, liveItem?.hasRef, liveItem?.stage, liveItem?.rep]);

  if (!liveItem) return null;

  const active = isActiveItem(liveItem);
  const d = daysUntilDispatch(liveItem);
  const priority = computePriority(liveItem);
  const statusText = getItemStatusText(liveItem);
  const delayDays = getDesignDelayDays(liveItem);
  const expectedDispatch = getExpectedDispatchInfo(liveItem);
  const orderSiblings = orders.filter((x) => x.ord === liveItem.ord);
  const activeSiblingsCount = orderSiblings.filter(isActiveItem).length;

  const canAdvanceCurrent = can(liveItem.stage <= 1 ? 'design' : 'production');
  const canManageMats =
    can('material') ||
    (can('design') && liveItem.stage <= 2) ||
    (can('order') && Boolean(liveItem.rep) && liveItem.stage <= 2);
  const advanceButtonLabel = [
    'Start Designing',
    'Design Done: Order Packing Material',
    'Move to Ready for Production',
    'Start Production',
    'Ready to Dispatch',
    'Mark as Dispatched',
  ][liveItem.stage];

  const batchSuggestion = getBatchSuggestion(liveItem);
  const parsedBatchQty = Number(batchQtyInput) > 0 ? Math.round(Number(batchQtyInput)) : liveItem.qty;
  const plannedBatchQty = getPlannedBatchQty(liveItem);
  const rawFinalNum = Number(finalQtyInput);
  const isValidFinalQty =
    finalQtyInput.trim() !== '' &&
    Number.isFinite(rawFinalNum) &&
    Math.round(rawFinalNum) > 0 &&
    Math.round(rawFinalNum) <= 100_000_000;
  const parsedFinalQty = isValidFinalQty ? Math.round(rawFinalNum) : 0;
  const previewWastage = isValidFinalQty ? Math.max(0, plannedBatchQty - parsedFinalQty) : 0;
  const previewExtra = isValidFinalQty ? Math.max(0, parsedFinalQty - plannedBatchQty) : 0;
  const previewWastagePct =
    plannedBatchQty > 0 && previewWastage > 0 ? ((previewWastage / plannedBatchQty) * 100).toFixed(1) : '0';
  const liveFinalReadyQty = getFinalDispatchQty(liveItem);
  const liveProdWastage = getProductionWastage(liveItem);

  const startEditOrder = () => {
    setEditProduct(liveItem.product);
    setEditSec(liveItem.sec);
    setEditQty(String(liveItem.qty));
    setEditMrp(String(liveItem.mrp || ''));
    setEditRate(String(liveItem.rate || ''));
    setEditPack(liveItem.pack || '');
    setEditDate(liveItem.d);
    setEditReason('');
    setApplyDateToOrder(false);
    setEditing(true);
  };

  const handlePrimaryAdvance = async () => {
    if (liveItem.stage === 1) {
      onOpenMaterialModal(liveItem);
      return;
    }
    if (liveItem.stage === 4) {
      setFinalQtyInput(String(plannedBatchQty));
      setProdFinishRemark('');
      setShowFinalQtyPrompt(true);
      return;
    }
    setSavingStage(true);
    try {
      if (liveItem.stage === 3) {
        await advanceOrderStage(liveItem.id, '', parsedBatchQty);
      } else {
        await advanceOrderStage(liveItem.id);
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to update stage'), 'error');
    } finally {
      setSavingStage(false);
    }
  };

  const handleConfirmReadyToDispatch = async () => {
    if (!isValidFinalQty) {
      showToast('Enter a valid final ready quantity greater than 0.', 'error');
      return;
    }
    setSubmittingFinalQty(true);
    try {
      await advanceOrderStage(liveItem.id, prodFinishRemark, undefined, parsedFinalQty);
      setShowFinalQtyPrompt(false);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to move item ready to dispatch'), 'error');
    } finally {
      setSubmittingFinalQty(false);
    }
  };

  const handleSaveDelay = async () => {
    try {
      await saveDesignDelayReason(liveItem.id, delayReasonInput);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to save reason'), 'error');
    }
  };

  const handleReplacePhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploadingDesignPhoto(true);
    try {
      const compressed = await compressImageFile(file, 800, 100_000, 150_000);
      await replaceDesignPhoto(liveItem.id, compressed);
      setMedia((prev) => ({ ...(prev || { itemId: liveItem.id, updatedBy: '' }), designPhoto: compressed }));
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not save design artwork photo'), 'error');
    } finally {
      setUploadingDesignPhoto(false);
    }
  };

  const handleSaveEdit = async () => {
    setSavingEdit(true);
    try {
      await updateOrderDetails(
        liveItem.id,
        {
          product: editProduct.trim(),
          sec: editSec,
          qty: Number(editQty) || 0,
          mrp: Number(editMrp) || 0,
          rate: Number(editRate) || 0,
          pack: editPack.trim(),
          d: editDate,
        },
        editReason,
        applyDateToOrder
      );
      setEditing(false);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not save order edits'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRevertStage = async () => {
    try {
      await moveStageBack(liveItem.id, revertStage, revertReason);
      setShowMoreOptions(false);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Cannot revert stage'), 'error');
    }
  };

  const handleCancelOrder = async () => {
    try {
      await cancelOrReopenOrder(liveItem.id, true, cancelReason);
      setCancelReason('');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Cancel failed'), 'error');
    }
  };

  const handleSaveExtraMaterial = async () => {
    const label = MATERIAL_TYPES.find((m) => m.key === extraMatKey)?.label || 'Material';
    const choice: MaterialChoiceInput = {
      key: extraMatKey,
      label,
      mode: extraMatMode,
      vendorId: extraVendorId,
      qty: Number(extraQty) || 0,
      invAvailable: Number(extraInvQty) || 0,
    };
    try {
      await addExtraMaterial(liveItem.id, choice);
      setShowAddMat(false);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to add material'), 'error');
    }
  };

  const activeVendors = vendors.filter((v) => v.active);
  const extraLabel = MATERIAL_TYPES.find((m) => m.key === extraMatKey)?.label || 'Material';
  const filteredExtraVendors = activeVendors.filter((v) => vendorSupplies(v.mat, extraLabel));
  const extraVendorChoices = filteredExtraVendors.length ? filteredExtraVendors : activeVendors;

  const matKeys = (Object.keys(liveItem.mat || {}) as MaterialKey[]);
  const finalDesignSrc = media?.designPhoto || '';
  const sampleRefSrc = media?.refPhoto || '';
  const canUploadDesignPhoto =
    !liveItem.cancel &&
    (can('design') || can('order') || can('material') || can('production') || can('admin'));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <div className="flex-1 hidden sm:block" onClick={onClose} />
      <aside className="w-full sm:max-w-xl bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="mt-0.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <ProductThumb item={liveItem} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                  {liveItem.product}
                </h2>
                <PriorityLabel priority={priority} />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {liveItem.party} · {liveItem.id} · Ordered {getOrderDateLabel(liveItem)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Close inspector"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 7-Stage Stepper */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">{statusText}</span>
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {liveItem.cancel ? 'Cancelled' : `Step ${liveItem.stage + 1} of 7`}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {STAGES.map((stageName, idx) => {
                const done = !liveItem.cancel && idx < liveItem.stage;
                const current = !liveItem.cancel && idx === liveItem.stage;
                return (
                  <div
                    key={stageName}
                    title={stageName}
                    className={`h-2 rounded-sm transition-colors ${
                      done
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : current
                          ? 'bg-sky-600 dark:bg-sky-400'
                          : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                );
              })}
            </div>
            {isUrgentItem(liveItem) && (
              <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                Urgent — critical dispatch window with packing materials pending
              </div>
            )}
          </div>

          {/* What to do next Action Card */}
          {liveItem.cancel ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                This order item is cancelled
              </div>
              {can('admin') && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await cancelOrReopenOrder(liveItem.id, false, 'Reopened by Admin');
                    } catch (err) {
                      showToast(formatFirestoreErrorMessage(err, 'Could not reopen order'), 'error');
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  Reopen Order Item
                </button>
              )}
            </div>
          ) : liveItem.stage === 6 ? (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1.5 text-emerald-800 dark:text-emerald-300">
              <div className="flex items-center gap-3 text-sm font-semibold">
                <Check className="w-5 h-5 shrink-0" />
                Dispatched to customer — order completed.
              </div>
              {liveItem.finalQty && (
                <div className="pl-8 text-xs font-medium tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                  <span>Final Dispatched: {liveItem.finalQty.toLocaleString()} pcs</span>
                  {liveProdWastage > 0 ? (
                    <span className="text-amber-700 dark:text-amber-300 font-semibold">
                      Production Wastage: {liveProdWastage.toLocaleString()} pcs (from {plannedBatchQty.toLocaleString()} batch)
                    </span>
                  ) : (
                    <span>0 production wastage</span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 space-y-3">
              <div className="text-xs font-semibold text-sky-900 dark:text-sky-300">
                What to do next
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {getNextStepGuidance(liveItem)}
              </p>

              {liveItem.stage === 3 && batchSuggestion.maxBatchQty > 0 && (
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800/70 space-y-2.5">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Customer Order Qty</span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {batchSuggestion.orderedQty.toLocaleString()} pcs
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Max Possible from Material
                      </span>
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          batchSuggestion.hasExtraBatch
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {batchSuggestion.maxBatchQty.toLocaleString()} pcs
                        {batchSuggestion.hasExtraBatch
                          ? ` (+${batchSuggestion.extraQty.toLocaleString()} extra)`
                          : ''}
                      </span>
                    </div>
                  </div>

                  {batchSuggestion.materialBreakdown.length > 0 && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Received:{' '}
                      {batchSuggestion.materialBreakdown
                        .map((m) => `${m.label} ${m.received.toLocaleString()}`)
                        .join(' · ')}
                      {batchSuggestion.hasExtraBatch && batchSuggestion.limitingMaterials.length > 0
                        ? ` (Limited by ${batchSuggestion.limitingMaterials.join(', ')})`
                        : ''}
                    </div>
                  )}

                  {batchSuggestion.hasExtraBatch && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                      Excess packing material received. Suggested batch:{' '}
                      <strong className="tabular-nums">
                        {batchSuggestion.maxBatchQty.toLocaleString()} pcs
                      </strong>{' '}
                      (+{batchSuggestion.extraQty.toLocaleString()} vs {batchSuggestion.orderedQty.toLocaleString()} ordered) so no label/outer goes waste.
                    </div>
                  )}

                  {canAdvanceCurrent && (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Batch Qty to Process
                        </label>
                        {batchSuggestion.hasExtraBatch && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setBatchQtyInput(String(batchSuggestion.maxBatchQty))}
                              className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors tabular-nums ${
                                parsedBatchQty === batchSuggestion.maxBatchQty
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              Suggest Max: {batchSuggestion.maxBatchQty.toLocaleString()}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBatchQtyInput(String(batchSuggestion.orderedQty))}
                              className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors tabular-nums ${
                                parsedBatchQty === batchSuggestion.orderedQty
                                  ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900'
                                  : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              Order Qty: {batchSuggestion.orderedQty.toLocaleString()}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          inputMode="numeric"
                          value={batchQtyInput}
                          onChange={(e) => setBatchQtyInput(e.target.value)}
                          className="flex-1 px-3 py-1.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none"
                        />
                        {parsedBatchQty !== (liveItem.batchQty || liveItem.qty) && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await setOrderBatchQty(liveItem.id, parsedBatchQty);
                              } catch (err) {
                                showToast(formatFirestoreErrorMessage(err, 'Failed to save batch qty'), 'error');
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            Save Batch Plan
                          </button>
                        )}
                      </div>

                      {parsedBatchQty > batchSuggestion.maxBatchQty && (
                        <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          Note: {parsedBatchQty.toLocaleString()} pcs exceeds received material max ({batchSuggestion.maxBatchQty.toLocaleString()} pcs).
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {liveItem.stage === 5 && (
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800/70 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Final Ready for Dispatch</span>
                    <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {liveFinalReadyQty.toLocaleString()} pcs
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">
                      Production Wastage (vs {plannedBatchQty.toLocaleString()} batch)
                    </span>
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        liveProdWastage > 0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {liveProdWastage > 0 ? `${liveProdWastage.toLocaleString()} pcs` : '0 pcs'}
                    </span>
                  </div>
                </div>
              )}

              {liveItem.stage === 4 && showFinalQtyPrompt && canAdvanceCurrent ? (
                <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Final Quantity Ready for Dispatch
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      Planned Batch: <strong className="text-slate-800 dark:text-slate-200">{plannedBatchQty.toLocaleString()} pcs</strong>
                      {plannedBatchQty !== liveItem.qty ? ` (Order ${liveItem.qty.toLocaleString()})` : ''}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Final Ready Qty (pcs) *
                      </label>
                      <button
                        type="button"
                        onClick={() => setFinalQtyInput(String(plannedBatchQty))}
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline tabular-nums"
                      >
                        Full Batch ({plannedBatchQty.toLocaleString()})
                      </button>
                    </div>
                    <input
                      type="number"
                      min="1"
                      inputMode="numeric"
                      autoFocus
                      value={finalQtyInput}
                      onChange={(e) => setFinalQtyInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && isValidFinalQty && !submittingFinalQty) {
                          e.preventDefault();
                          void handleConfirmReadyToDispatch();
                        }
                      }}
                      placeholder={`Enter ready qty (e.g. ${plannedBatchQty})`}
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={prodFinishRemark}
                      onChange={(e) => setProdFinishRemark(e.target.value)}
                      placeholder="Wastage / production remark (optional)"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  {isValidFinalQty && (
                    <div
                      className={`p-2.5 rounded-lg border text-xs tabular-nums ${
                        previewWastage > 0
                          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                          : previewExtra > 0
                            ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900/60 text-sky-900 dark:text-sky-200'
                            : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                      }`}
                    >
                      {previewWastage > 0 ? (
                        <>
                          Production Wastage: <strong>{previewWastage.toLocaleString()} pcs</strong> ({previewWastagePct}% of{' '}
                          {plannedBatchQty.toLocaleString()} pcs) — will be saved in record &amp; timeline.
                        </>
                      ) : previewExtra > 0 ? (
                        <>
                          +{previewExtra.toLocaleString()} extra pcs ready above planned batch ({plannedBatchQty.toLocaleString()} pcs) · 0 wastage.
                        </>
                      ) : (
                        <>0 production wastage — full batch ({plannedBatchQty.toLocaleString()} pcs) ready to dispatch.</>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={submittingFinalQty}
                      onClick={() => setShowFinalQtyPrompt(false)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!isValidFinalQty || submittingFinalQty}
                      onClick={() => void handleConfirmReadyToDispatch()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-60 tabular-nums"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {submittingFinalQty
                        ? 'Saving...'
                        : `Confirm Ready to Dispatch (${parsedFinalQty.toLocaleString()} pcs)`}
                    </button>
                  </div>
                </div>
              ) : canAdvanceCurrent ? (
                <button
                  type="button"
                  disabled={savingStage}
                  onClick={() => void handlePrimaryAdvance()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  <span>
                    {savingStage
                      ? 'Saving...'
                      : liveItem.stage === 3 && parsedBatchQty !== liveItem.qty
                        ? `${advanceButtonLabel} (${parsedBatchQty.toLocaleString()} pcs batch)`
                        : liveItem.stage === 5 && liveItem.finalQty
                          ? `${advanceButtonLabel} (${liveItem.finalQty.toLocaleString()} pcs)`
                          : advanceButtonLabel}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  View-only for your role at this stage.
                </div>
              )}
            </div>
          )}

          {/* Design SLA & Delay Risk */}
          {!liveItem.cancel && liveItem.stage <= 1 && !liveItem.rep && (
            delayDays > 0 ? (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 space-y-2">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-400 font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Delay Risk: Design is {delayDays} day{delayDays > 1 ? 's' : ''} overdue
                </div>
                <p className="text-xs text-red-700/90 dark:text-red-300">
                  Design must be completed within 7 days of order receipt.
                  {liveItem.delayWhy && ` Logged reason: ${liveItem.delayWhy}`}
                </p>
                {can('design') && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={delayReasonInput}
                      onChange={(e) => setDelayReasonInput(e.target.value)}
                      placeholder="Write delay reason..."
                      className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={handleSaveDelay}
                      className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold shrink-0"
                    >
                      Save reason
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Design SLA: Day {Math.min(getDesignElapsedDays(liveItem) + 1, 7)} of 7 · Packing materials due by{' '}
                {formatShortDate(liveItem.tl[0].t + 7 * DAY_MS)}
              </div>
            )
          )}

          {/* Stage SLA & Expected Dispatch Suggestion */}
          {!liveItem.cancel && liveItem.stage < 6 && (
            expectedDispatch.isDelayedVsCurrent ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/70 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-semibold text-sm tabular-nums">
                  <CalendarClock className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  Expected Dispatch: {formatShortDate(expectedDispatch.expectedDate)} (+{expectedDispatch.increaseDays}d)
                </div>
                <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                  {expectedDispatch.reason} · Standard timeline: 7d design + 20d material + 7d production (34d total).
                </p>
              </div>
            ) : (
              liveItem.stage >= 2 &&
              liveItem.stage <= 4 &&
              expectedDispatch.stageMaxDays > 0 && (
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {expectedDispatch.stageLabel} SLA: Day{' '}
                  {Math.min(expectedDispatch.stageElapsedDays + 1, expectedDispatch.stageMaxDays)} of{' '}
                  {expectedDispatch.stageMaxDays} · On track for {formatShortDate(liveItem.d)} dispatch
                </div>
              )
            )
          )}

          {/* Key Specs Grid */}
          <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-100 dark:border-slate-800 text-sm">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Order Qty</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {liveItem.qty.toLocaleString()} pcs
              </div>
              {batchSuggestion.hasCustomBatch ? (
                <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums mt-0.5">
                  Batch: {batchSuggestion.plannedBatchQty.toLocaleString()} pcs (
                  {batchSuggestion.plannedBatchQty > liveItem.qty
                    ? `+${(batchSuggestion.plannedBatchQty - liveItem.qty).toLocaleString()} extra`
                    : `${(batchSuggestion.plannedBatchQty - liveItem.qty).toLocaleString()} vs order`}
                  )
                </div>
              ) : (
                batchSuggestion.hasExtraBatch &&
                liveItem.stage >= 2 &&
                liveItem.stage <= 4 && (
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                    Max possible: {batchSuggestion.maxBatchQty.toLocaleString()} pcs (+
                    {batchSuggestion.extraQty.toLocaleString()} extra)
                  </div>
                )
              )}
              {liveItem.stage >= 5 && liveItem.finalQty && (
                <div className="text-xs font-semibold tabular-nums mt-0.5 space-y-0.5">
                  <div className="text-emerald-700 dark:text-emerald-400">
                    Final Ready: {liveItem.finalQty.toLocaleString()} pcs
                  </div>
                  {liveProdWastage > 0 && (
                    <div className="text-amber-700 dark:text-amber-400">
                      Prod. Wastage: {liveProdWastage.toLocaleString()} pcs
                    </div>
                  )}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Dispatch Date</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {formatShortDate(liveItem.d)}
                {liveItem.stage < 6 && (
                  <span
                    className={`ml-1.5 text-xs ${
                      d < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ({d < 0 ? `${-d}d late` : d === 0 ? 'today' : `${d}d left`})
                  </span>
                )}
              </div>
              {expectedDispatch.isDelayedVsCurrent && (
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                  Expected: {formatShortDate(expectedDispatch.expectedDate)} (+{expectedDispatch.increaseDays}d)
                </div>
              )}
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Section</div>
              <div className="font-medium mt-0.5">{liveItem.sec}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Packing Details</div>
              <div className="font-medium mt-0.5">{liveItem.pack || '—'}</div>
            </div>
            {canViewValues && (
              <>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Rate / MRP</div>
                  <div className="font-medium tabular-nums mt-0.5">
                    {formatINR(liveItem.rate, true)} · MRP {formatINR(liveItem.mrp, true)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Item Value</div>
                  <div className="font-semibold tabular-nums mt-0.5">
                    {formatINR(getItemValue(liveItem), true)}
                  </div>
                </div>
              </>
            )}
          </div>

          {orderSiblings.length > 1 && (
            <button
              type="button"
              onClick={() => onOpenFullOrder(liveItem.ord)}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
            >
              View all {orderSiblings.length} items in {liveItem.ord} →
            </button>
          )}

          {/* Final Design Artwork Photo (Always accessible — shows Add option if missing) */}
          <div className="space-y-3">
            {finalDesignSrc ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Final Design Artwork Photo
                  </span>
                  {canUploadDesignPhoto && (
                    <label className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer">
                      {uploadingDesignPhoto ? 'Uploading...' : 'Replace Artwork'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingDesignPhoto}
                        className="hidden"
                        onChange={(e) => {
                          void handleReplacePhoto(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
                <img
                  src={finalDesignSrc}
                  alt="Final Design Artwork"
                  onClick={() => setLightboxSrc(finalDesignSrc)}
                  className="w-full max-h-52 object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-zoom-in"
                />
              </div>
            ) : (
              <div className="p-3.5 rounded-xl border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                      Final Design Artwork Not Added
                    </div>
                    <p className="text-[11px] text-amber-800/90 dark:text-amber-300/80">
                      Mandatory for material ordering &amp; production floor verification.
                    </p>
                  </div>
                  {canUploadDesignPhoto && (
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold cursor-pointer shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{uploadingDesignPhoto ? 'Saving...' : 'Add Final Design Artwork'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingDesignPhoto}
                        className="hidden"
                        onChange={(e) => {
                          void handleReplacePhoto(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {sampleRefSrc && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <ImageIcon className="w-3 h-3" />
                  Order Sample Photo (Reference for Designer)
                </span>
                <img
                  src={sampleRefSrc}
                  alt="Order sample reference"
                  onClick={() => setLightboxSrc(sampleRefSrc)}
                  className="w-full max-h-40 object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-zoom-in"
                />
              </div>
            )}
          </div>

          {/* Packing Material Orders */}
          {matKeys.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Packing Materials
                </h3>
                <div className="flex items-center gap-3">
                  {active &&
                    liveItem.stage === 2 &&
                    canManageMats &&
                    matKeys.some((k) => (liveItem.mat?.[k] || []).some((m) => m.pendingOrder)) && (
                      <button
                        type="button"
                        onClick={() => onOpenMaterialModal(liveItem)}
                        className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                      >
                        Check Inventory / Order All
                      </button>
                    )}
                  {liveItem.stage >= 2 && liveItem.stage <= 4 && (
                    <span
                      className={`text-xs font-semibold tabular-nums ${
                        batchSuggestion.hasExtraBatch
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {batchSuggestion.hasExtraBatch
                        ? `Max batch: ${batchSuggestion.maxBatchQty.toLocaleString()} (+${batchSuggestion.extraQty.toLocaleString()} vs ${liveItem.qty.toLocaleString()} order)`
                        : `Can make now: ${canProduceQty(liveItem).toLocaleString()} / ${liveItem.qty.toLocaleString()}`}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {matKeys.map((k) =>
                  (liveItem.mat?.[k] || []).map((m, idx) => {
                    const matName = getMaterialDisplayName(liveItem, k);
                    const statusLbl = getMaterialStatusLabel(m);
                    const rcv = getMaterialReceivedQty(m);
                    const pnd = getMaterialPendingQty(m);
                    const late = isMaterialOverdue(m);
                    const fieldKey = `${k}_${idx}`;
                    const pct = Math.min(100, m.qty > 0 ? Math.round((rcv / m.qty) * 100) : 0);
                    const pForm = pendingForms[fieldKey] || {
                      mode: 'order',
                      vendorId: '',
                      qty: String(liveItem.qty),
                      invQty: '',
                    };
                    const matchingVendors = activeVendors.filter((v) => vendorSupplies(v.mat, matName));
                    const pVendorChoices = matchingVendors.length ? matchingVendors : activeVendors;

                    const isTrackedStock = (k === 'l' || k === 'o') && idx === 0;
                    const stockKey = k as StockMaterialType;
                    const prodStock = isTrackedStock ? getProductPackingStock(liveItem.product) : undefined;
                    const bookStockQty = prodStock
                      ? k === 'l'
                        ? prodStock.labelStock
                        : prodStock.outerStock
                      : 0;
                    const isStockCheckOpen = isTrackedStock && drawerStockCheck.openKey === stockKey;
                    const parsedDrawerPhys = Number(drawerStockCheck.physicalQty);
                    const validDrawerPhys =
                      drawerStockCheck.physicalQty.trim() !== '' &&
                      Number.isFinite(parsedDrawerPhys) &&
                      parsedDrawerPhys >= 0;
                    const roundedDrawerPhys = validDrawerPhys ? Math.round(parsedDrawerPhys) : 0;

                    return (
                      <div
                        key={fieldKey}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                {matName} · {m.vendor}
                              </span>
                              {isTrackedStock && (
                                <span
                                  className={`text-[11px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
                                    bookStockQty > 0
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                  }`}
                                >
                                  Stock: {bookStockQty.toLocaleString()} pcs
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {m.pendingOrder
                                ? `Required: ${m.req.toLocaleString()} pcs · PO not placed yet`
                                : m.inv
                                  ? `From inventory: ${rcv.toLocaleString()} available (needed ${m.req.toLocaleString()})`
                                  : `Ordered ${m.qty.toLocaleString()} · Received ${rcv.toLocaleString()}${getReceiptNote(m)} · Pending ${pnd.toLocaleString()}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            {isTrackedStock && active && canManageMats && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDrawerStockCheck((prev) =>
                                    prev.openKey === stockKey
                                      ? { openKey: null, physicalQty: '', note: '', saving: false }
                                      : {
                                          openKey: stockKey,
                                          physicalQty: prodStock ? String(bookStockQty) : '',
                                          note: '',
                                          saving: false,
                                        }
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                {isStockCheckOpen ? 'Close Check' : 'Physical Check'}
                              </button>
                            )}
                            <MaterialStateLabel label={statusLbl} />
                          </div>
                        </div>

                        {isStockCheckOpen && (
                          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                Physical {matName} Stock Check
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                Book Stock: <strong>{bookStockQty.toLocaleString()} pcs</strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="number"
                                min="0"
                                inputMode="numeric"
                                value={drawerStockCheck.physicalQty}
                                onChange={(e) =>
                                  setDrawerStockCheck((prev) => ({ ...prev, physicalQty: e.target.value }))
                                }
                                placeholder="Physical qty on shelf"
                                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                              />
                              <input
                                type="text"
                                value={drawerStockCheck.note}
                                onChange={(e) =>
                                  setDrawerStockCheck((prev) => ({ ...prev, note: e.target.value }))
                                }
                                placeholder="Wastage / check note (optional)"
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                            </div>
                            {validDrawerPhys && (
                              <div className="text-[11px] tabular-nums">
                                {!prodStock ? (
                                  <span className="text-sky-700 dark:text-sky-400 font-semibold">
                                    Opening {matName.toLowerCase()} stock will be set to {roundedDrawerPhys.toLocaleString()} pcs.
                                  </span>
                                ) : bookStockQty > roundedDrawerPhys ? (
                                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                    Wastage: {(bookStockQty - roundedDrawerPhys).toLocaleString()} pcs (Expected {bookStockQty.toLocaleString()}, Physical {roundedDrawerPhys.toLocaleString()})
                                  </span>
                                ) : roundedDrawerPhys > bookStockQty ? (
                                  <span className="text-sky-700 dark:text-sky-400 font-semibold">
                                    +{(roundedDrawerPhys - bookStockQty).toLocaleString()} pcs extra vs system stock
                                  </span>
                                ) : (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                    Matches system stock ({roundedDrawerPhys.toLocaleString()} pcs · 0 wastage)
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setDrawerStockCheck({ openKey: null, physicalQty: '', note: '', saving: false })
                                }
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={drawerStockCheck.saving || !validDrawerPhys}
                                onClick={async () => {
                                  if (!validDrawerPhys) return;
                                  setDrawerStockCheck((prev) => ({ ...prev, saving: true }));
                                  try {
                                    await reconcilePackingStock({
                                      productName: liveItem.product,
                                      type: stockKey,
                                      physicalQty: roundedDrawerPhys,
                                      note: drawerStockCheck.note.trim() || `Physical check for ${liveItem.ord}`,
                                      orderItemId: liveItem.id,
                                    });
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: {
                                        ...(prev[fieldKey] || pForm),
                                        invQty: String(roundedDrawerPhys),
                                      },
                                    }));
                                    setDrawerStockCheck({ openKey: null, physicalQty: '', note: '', saving: false });
                                  } catch (err) {
                                    showToast(
                                      formatFirestoreErrorMessage(err, 'Failed to save physical count'),
                                      'error'
                                    );
                                    setDrawerStockCheck((prev) => ({ ...prev, saving: false }));
                                  }
                                }}
                                className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
                              >
                                {drawerStockCheck.saving ? 'Saving...' : 'Save Physical Count'}
                              </button>
                            </div>
                          </div>
                        )}

                        {m.pendingOrder && active && canManageMats && (
                          <div className="p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                                Place {matName} Order Now
                              </span>
                              <div className="flex items-center gap-1 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: { ...pForm, mode: 'order' },
                                    }))
                                  }
                                  className={`px-2 py-0.5 rounded font-semibold ${
                                    pForm.mode === 'order'
                                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  Vendor
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: {
                                        ...pForm,
                                        mode: 'inv',
                                        invQty:
                                          pForm.invQty ||
                                          (isTrackedStock && bookStockQty > 0 ? String(bookStockQty) : ''),
                                      },
                                    }))
                                  }
                                  className={`px-2 py-0.5 rounded font-semibold ${
                                    pForm.mode === 'inv'
                                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  Own Inventory
                                </button>
                              </div>
                            </div>

                            {pForm.mode === 'order' ? (
                              <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <select
                                    value={pForm.vendorId}
                                    onChange={(e) =>
                                      setPendingForms((prev) => ({
                                        ...prev,
                                        [fieldKey]: { ...pForm, vendorId: e.target.value },
                                      }))
                                    }
                                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                                  >
                                    <option value="">Choose vendor</option>
                                    {pVendorChoices.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.name} ({v.days}d)
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="number"
                                    min="1"
                                    inputMode="numeric"
                                    value={pForm.qty}
                                    onChange={(e) =>
                                      setPendingForms((prev) => ({
                                        ...prev,
                                        [fieldKey]: { ...pForm, qty: e.target.value },
                                      }))
                                    }
                                    placeholder="Order qty"
                                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                                  />
                                </div>
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await placePendingMaterialOrder(liveItem.id, k, idx, {
                                          key: k,
                                          label: matName,
                                          mode: 'order',
                                          vendorId: pForm.vendorId,
                                          qty: Number(pForm.qty) || 0,
                                        });
                                      } catch (err) {
                                        showToast(
                                          formatFirestoreErrorMessage(err, 'Failed to place order'),
                                          'error'
                                        );
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold"
                                  >
                                    Place Order
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="number"
                                  min="1"
                                  inputMode="numeric"
                                  value={pForm.invQty}
                                  onChange={(e) =>
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: { ...pForm, invQty: e.target.value },
                                    }))
                                  }
                                  placeholder={`Available qty (min ${liveItem.qty})`}
                                  className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await placePendingMaterialOrder(liveItem.id, k, idx, {
                                        key: k,
                                        label: matName,
                                        mode: 'inv',
                                        qty: liveItem.qty,
                                        invAvailable: Number(pForm.invQty) || 0,
                                      });
                                    } catch (err) {
                                      showToast(
                                        formatFirestoreErrorMessage(err, 'Failed to use inventory'),
                                        'error'
                                      );
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold"
                                >
                                  Use Inventory
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {!m.inv && !m.pendingOrder && (
                          <>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full transition-all ${
                                  pnd === 0
                                    ? 'bg-emerald-600'
                                    : late
                                      ? 'bg-red-600'
                                      : 'bg-sky-600'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div
                              className={`text-xs tabular-nums ${
                                late
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Ordered {formatShortDate(m.od)} · Expected {formatShortDate(m.ed)}
                              {late ? ' (Overdue)' : ''}
                            </div>
                          </>
                        )}

                        {!m.inv && !m.pendingOrder && active && can('material') && pnd > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="number"
                              min="1"
                              inputMode="numeric"
                              value={receiptInputs[fieldKey] || ''}
                              onChange={(e) =>
                                setReceiptInputs((prev) => ({
                                  ...prev,
                                  [fieldKey]: e.target.value,
                                }))
                              }
                              placeholder="Received qty"
                              className="w-32 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const q = Number(receiptInputs[fieldKey]) || 0;
                                try {
                                  await recordMaterialReceipt(liveItem.id, k, idx, q);
                                  if (q > 0) {
                                    setReceiptInputs((prev) => ({ ...prev, [fieldKey]: '' }));
                                  }
                                } catch (err) {
                                  showToast(
                                    formatFirestoreErrorMessage(err, 'Failed to save material receipt'),
                                    'error'
                                  );
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                            >
                              Save receipt
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await closeMaterialShort(liveItem.id, k, idx);
                                } catch (err) {
                                  showToast(
                                    formatFirestoreErrorMessage(err, 'Failed to close material short'),
                                    'error'
                                  );
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              Close short
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {active && canManageMats && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAddMat((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add another packing material
                  </button>

                  {showAddMat && (
                    <div className="mt-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <select
                          value={extraMatKey}
                          onChange={(e) => setExtraMatKey(e.target.value as MaterialKey)}
                          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {MATERIAL_TYPES.map((m) => (
                            <option key={m.key} value={m.key}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={extraMatMode}
                          onChange={(e) => setExtraMatMode(e.target.value as 'order' | 'inv')}
                          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="order">Order from Vendor</option>
                          <option value="inv">Own Inventory</option>
                        </select>
                      </div>

                      {extraMatMode === 'order' ? (
                        <div className="grid grid-cols-2 gap-3">
                          <select
                            value={extraVendorId}
                            onChange={(e) => setExtraVendorId(e.target.value)}
                            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            <option value="">Choose vendor</option>
                            {extraVendorChoices.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.days}d)
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            value={extraQty}
                            onChange={(e) => setExtraQty(e.target.value)}
                            placeholder="Order qty"
                            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                          />
                        </div>
                      ) : (
                        <input
                          type="number"
                          value={extraInvQty}
                          onChange={(e) => setExtraInvQty(e.target.value)}
                          placeholder={`Inventory available (min ${liveItem.qty})`}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                        />
                      )}

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleSaveExtraMaterial}
                          className="px-3.5 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold"
                        >
                          Add material
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAddMat(false)}
                          className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* More Options (Edit / Move Stage Back / Admin Priority / Cancel) */}
          {active && (can('order') || can('admin') || can('design') || can('production')) && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <span>Edit Order, Priority & Stage Controls</span>
                {showMoreOptions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showMoreOptions && (
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-5 bg-slate-50/50 dark:bg-slate-950/30">
                  {can('order') && (
                    <div className="space-y-3">
                      {!editing ? (
                        <button
                          type="button"
                          onClick={startEditOrder}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Order Details
                        </button>
                      ) : (
                        <div className="space-y-3">
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Edit Order Item
                          </div>
                          <div className="grid grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              value={editProduct}
                              onChange={(e) => setEditProduct(e.target.value)}
                              placeholder="Product name"
                              className="col-span-2 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <select
                              value={editSec}
                              onChange={(e) => setEditSec(e.target.value)}
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              {[...new Set([...activeSectionNames, liveItem.sec])].map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              placeholder="Quantity"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                            />
                            {canViewValues && (
                              <>
                                <input
                                  type="number"
                                  value={editMrp}
                                  onChange={(e) => setEditMrp(e.target.value)}
                                  placeholder="MRP"
                                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                                />
                                <input
                                  type="number"
                                  value={editRate}
                                  onChange={(e) => setEditRate(e.target.value)}
                                  placeholder="Rate"
                                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                                />
                              </>
                            )}
                            <input
                              type="text"
                              value={editPack}
                              onChange={(e) => setEditPack(e.target.value)}
                              placeholder="Packing details"
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                            />
                            <input
                              type="text"
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              placeholder="Reason for edit (optional)"
                              className="col-span-2 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          {activeSiblingsCount > 1 && (
                            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={applyDateToOrder}
                                onChange={(e) => setApplyDateToOrder(e.target.checked)}
                              />
                              Apply dispatch date to all {activeSiblingsCount} active items of {liveItem.ord}
                            </label>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void handleSaveEdit()}
                              className="px-3 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              {savingEdit ? 'Saving...' : 'Save changes'}
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => setEditing(false)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {liveItem.stage >= 1 && (can('admin') || can('design') || can('production')) && (
                    <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5" />
                        Move Back to Earlier Stage
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={revertStage}
                          onChange={(e) => setRevertStage(Number(e.target.value))}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {STAGES.slice(0, liveItem.stage).map((stName, idx) => (
                            <option key={stName} value={idx}>
                              {stName}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={revertReason}
                          onChange={(e) => setRevertReason(e.target.value)}
                          placeholder="Reason (required)"
                          className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={handleRevertStage}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                        >
                          Move back
                        </button>
                      </div>
                    </div>
                  )}

                  {can('admin') && (
                    <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Priority Override (Admin)
                        </span>
                        <select
                          value={liveItem.pr || ''}
                          onChange={async (e) => {
                            try {
                              await setManualPriority(
                                liveItem.id,
                                e.target.value as '' | 'Critical' | 'High' | 'Medium' | 'Low'
                              );
                            } catch (err) {
                              showToast(
                                formatFirestoreErrorMessage(err, 'Failed to change priority'),
                                'error'
                              );
                            }
                          }}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="">Auto</option>
                          <option value="Critical">Critical</option>
                          <option value="High">High</option>
                          <option value="Medium">Medium</option>
                          <option value="Low">Low</option>
                        </select>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancelling (required)"
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={handleCancelOrder}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shrink-0"
                        >
                          Cancel Order
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Chronological Timeline */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Activity History</h3>
            <div className="space-y-3">
              {[...liveItem.tl].reverse().map((ev, idx) => (
                <div
                  key={`${ev.t}_${idx}`}
                  className="relative pl-5 pb-3 border-l border-slate-200 dark:border-slate-800 last:pb-0"
                >
                  <span
                    className={`absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full ${
                      idx === 0 && !liveItem.cancel
                        ? 'bg-sky-600 dark:bg-sky-400'
                        : 'bg-emerald-600 dark:bg-emerald-500'
                    }`}
                  />
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {ev.act}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatShortDate(ev.t)} {formatTime(ev.t)} · {ev.by}
                  </div>
                  {ev.note && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {ev.note}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* Photo Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-60 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            className="absolute top-4 right-4 p-2 rounded-lg bg-white/10 text-white hover:bg-white/20"
            aria-label="Close photo"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxSrc}
            alt="Full preview"
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
