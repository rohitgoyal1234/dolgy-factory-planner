import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  FileDown,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  Plus,
  RotateCcw,
  Share2,
  Truck,
  X,
} from 'lucide-react';
import {
  buildPublicTrackingUrl,
  buildWhatsAppHref,
  copyTextSafely,
  formatOrderStatusMessage,
} from '../lib/shareUtils';
import { MaterialChoiceInput, useFactory } from '../context/FactoryContext';
import {
  MATERIAL_TYPES,
  MaterialKey,
  OrderItem,
  OrderMedia,
  STAGES,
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
  getFinalDispatchQty,
  getItemStatusText,
  getItemValue,
  getMaterialCheckSummary,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getMaterialStatusLabel,
  getNextStepGuidance,
  getOrderDateLabel,
  getPlannedBatchQty,
  getProductionWastage,
  getReceiptNote,
  hasPendingMaterialCheck,
  isActiveItem,
  isMaterialOverdue,
  isUrgentItem,
  vendorSupplies,
} from '../lib/factoryLogic';
import { MaterialStateLabel, PriorityLabel } from './PriorityLabel';
import { ProductThumb } from './ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { generatePackingCheckPdf } from '../lib/packingCheckPdf';

export function OrderItemDrawer({
  item,
  onClose,
  onOpenMaterialModal,
  onOpenFullOrder,
  onRepeatOrder,
}: {
  item: OrderItem | null;
  onClose: () => void;
  onOpenMaterialModal: (item: OrderItem) => void;
  onOpenFullOrder: (ord: string) => void;
  onRepeatOrder?: (item: OrderItem) => void;
}) {
  const {
    orders,
    parties,
    products,
    vendors,
    activeSectionNames,
    can,
    canViewValues,
    getOrderType,
    getProductPackingStock,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    sendOrderToPackingCheck,
    savePackingCheckQty,
    advanceOrderStage,
    saveDispatchDetails,
    publishPublicTracking,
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
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState('');
  const [delayReasonInput, setDelayReasonInput] = useState('');
  const [receiptInputs, setReceiptInputs] = useState<Record<string, string>>({});
  const [batchQtyInput, setBatchQtyInput] = useState('');
  const [showFinalQtyPrompt, setShowFinalQtyPrompt] = useState(false);
  const [finalQtyInput, setFinalQtyInput] = useState('');
  const [prodFinishRemark, setProdFinishRemark] = useState('');
  const [submittingFinalQty, setSubmittingFinalQty] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showSharePreview, setShowSharePreview] = useState(false);
  const [publishingLink, setPublishingLink] = useState(false);
  const [transportInput, setTransportInput] = useState('');
  const [lrInput, setLrInput] = useState('');
  const [invoiceInput, setInvoiceInput] = useState('');
  const [dispatchNoteInput, setDispatchNoteInput] = useState('');
  const [savingDispatch, setSavingDispatch] = useState(false);
  const [editingDispatch, setEditingDispatch] = useState(false);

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

  // Direct inline Available Qty -> Auto Order state for pendingOrder items
  const [pendingForms, setPendingForms] = useState<
    Record<
      string,
      {
        availQty: string;
        mode: 'order' | 'inv';
        vendorId: string;
        qty: string;
        invQty: string;
        saving?: boolean;
      }
    >
  >({});

  // Optional re-check state for already ordered items
  const [drawerRackCheck, setDrawerRackCheck] = useState<{
    openFieldKey: string | null;
    physicalQty: string;
    note: string;
    saving: boolean;
  }>({ openFieldKey: null, physicalQty: '', note: '', saving: false });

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
    setPendingForms({});
    setEditing(false);
    setSavingEdit(false);
    setSavingStage(false);
    setShowAddMat(false);
    setDrawerRackCheck({ openFieldKey: null, physicalQty: '', note: '', saving: false });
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
    setTransportInput(cur.transportName || '');
    setLrInput(cur.lrNo || '');
    setInvoiceInput(cur.invoiceNo || '');
    setDispatchNoteInput(cur.dispatchNote || '');
    setEditingDispatch(false);
    setSavingDispatch(false);
    setPublishingLink(false);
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
          const permanentPhoto = await findSavedProductDesignPhoto(cur.product, cur.party).catch(
            () => ''
          );
          if (cancelled) return;
          if (permanentPhoto) {
            setMedia({
              itemId: cur.id,
              refPhoto: m?.refPhoto,
              designPhoto: permanentPhoto,
              updatedBy: m?.updatedBy || '',
            });
            return;
          }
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
  }, [fetchOrderMedia, findSavedProductDesignPhoto, liveItem?.id, liveItem?.hasPhoto, liveItem?.hasRef, liveItem?.stage, liveItem?.rep]);

  if (!liveItem) return null;

  const active = isActiveItem(liveItem);
  const d = daysUntilDispatch(liveItem);
  const priority = computePriority(liveItem);
  const statusText = getItemStatusText(liveItem);
  const delayDays = getDesignDelayDays(liveItem);
  const orderSiblings = orders.filter((x) => x.ord === liveItem.ord);
  const activeSiblingsCount = orderSiblings.filter(isActiveItem).length;

  const canAdvanceCurrent = can(liveItem.stage <= 1 ? 'design' : 'production');
  const canManageMats =
    can('material') ||
    (can('design') && liveItem.stage <= 2) ||
    (can('order') && (Boolean(liveItem.rep) || getOrderType(liveItem) === 'own') && liveItem.stage <= 2);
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
      } else if (liveItem.stage === 5) {
        await advanceOrderStage(liveItem.id, '', undefined, undefined, {
          transportName: transportInput,
          lrNo: lrInput,
          invoiceNo: invoiceInput,
          dispatchNote: dispatchNoteInput,
        });
      } else {
        await advanceOrderStage(liveItem.id);
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to update stage'), 'error');
    } finally {
      setSavingStage(false);
    }
  };

  const handleSaveDispatchMeta = async () => {
    setSavingDispatch(true);
    try {
      await saveDispatchDetails(liveItem.id, {
        transportName: transportInput,
        lrNo: lrInput,
        invoiceNo: invoiceInput,
        dispatchNote: dispatchNoteInput,
      });
      setEditingDispatch(false);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to save dispatch details'), 'error');
    } finally {
      setSavingDispatch(false);
    }
  };

  const handlePublishAndCopyTracking = async (openWhatsAppAfter = false) => {
    setPublishingLink(true);
    try {
      const { url } = await publishPublicTracking(liveItem);
      const ok = await copyTextSafely(url);
      showToast(
        ok
          ? 'Live tracking link updated & copied!'
          : `Tracking link ready: ${url}`,
        'success'
      );
      if (openWhatsAppAfter) {
        const matchedParty = parties.find(
          (p) => p.name.trim().toLowerCase() === liveItem.party.trim().toLowerCase()
        );
        const clientPhone = matchedParty?.wa || matchedParty?.mobile || '';
        const msg = formatOrderStatusMessage(liveItem, false, url);
        await copyTextSafely(msg);
        showToast(
          clientPhone
            ? `Tracking link generated — WhatsApp summary ready for ${liveItem.party}`
            : 'Tracking link generated & WhatsApp message copied',
          'success'
        );
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not publish tracking link'), 'error');
    } finally {
      setPublishingLink(false);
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
      const isOwn = getOrderType(liveItem) === 'own';
      const canMoveToCheck =
        liveItem.stage <= 1 &&
        !liveItem.cancel &&
        (can('design') || can('material') || (can('order') && (Boolean(liveItem.rep) || isOwn)));

      if (canMoveToCheck) {
        // Always auto-include Label, Outer, Bottle, and Cap + any extra saved material on the product master (e.g. Tube, Jar, Sleeve)
        const prod = products.find(
          (p) => p.name.trim().toLowerCase() === liveItem.product.trim().toLowerCase()
        );
        const savedLabels = (prod?.pk || 'Label, Outer, Bottle, Cap')
          .toLowerCase()
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const baseKeys: MaterialKey[] = ['l', 'o', 'b', 'c'];
        for (const m of MATERIAL_TYPES) {
          if (savedLabels.includes(m.label.toLowerCase()) && !baseKeys.includes(m.key)) {
            baseKeys.push(m.key);
          }
        }

        await sendOrderToPackingCheck(liveItem.id, baseKeys, compressed, delayReasonInput, {
          photoChanged: true,
        });
        setMedia((prev) => ({
          ...(prev || { itemId: liveItem.id, updatedBy: '' }),
          designPhoto: compressed,
        }));
        showToast('Final design saved — moved to Material Check (Label, Outer, Bottle, Cap)!', 'success');
      } else {
        await replaceDesignPhoto(liveItem.id, compressed);
        setMedia((prev) => ({
          ...(prev || { itemId: liveItem.id, updatedBy: '' }),
          designPhoto: compressed,
        }));
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not save design artwork photo'), 'error');
    } finally {
      setUploadingDesignPhoto(false);
    }
  };

  const handleDownloadCheckPdf = async () => {
    setGeneratingPdf(true);
    try {
      let photo = finalDesignSrc;
      if (!photo) {
        const own = await fetchOrderMedia(liveItem.id).catch(() => null);
        photo = own?.designPhoto || '';
      }
      if (!photo) {
        photo = await findSavedProductDesignPhoto(liveItem.product, liveItem.party).catch(() => '');
      }
      const res = await generatePackingCheckPdf(
        [
          {
            item: liveItem,
            designPhoto: photo,
            packingStock: getProductPackingStock(liveItem.product),
          },
        ],
        {
          title: liveItem.product,
          scopeLabel: getOrderType(liveItem) === 'own' ? 'Own Company' : 'Third Party',
        }
      );
      showToast(`Check sheet PDF ready (${res.fileName})`, 'success');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not generate Check Sheet PDF'), 'error');
    } finally {
      setGeneratingPdf(false);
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
        <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="mt-0.5 min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <ProductThumb item={liveItem} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                  {liveItem.product}
                </h2>
                <PriorityLabel priority={priority} />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {liveItem.party}
                {getOrderType(liveItem) === 'own' ? ' · Own Company' : ''} · {liveItem.id} · Ordered{' '}
                {getOrderDateLabel(liveItem)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Close inspector"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 sm:pb-6 space-y-5 sm:space-y-6">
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

            {(() => {
              const matchedParty = parties.find(
                (p) => p.name.trim().toLowerCase() === liveItem.party.trim().toLowerCase()
              );
              const clientPhone = matchedParty?.wa || matchedParty?.mobile || '';
              const trackingMessage = formatOrderStatusMessage(liveItem, false);
              return (
                <div className="pt-2 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={buildWhatsAppHref(trackingMessage, clientPhone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={
                        clientPhone
                          ? `Send tracking update to ${liveItem.party} (${clientPhone})`
                          : 'Send tracking update on WhatsApp'
                      }
                      className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      WhatsApp Update
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextSafely(trackingMessage);
                        showToast(
                          ok ? 'Tracking update copied for WhatsApp' : 'Could not copy automatically',
                          ok ? 'success' : 'error'
                        );
                      }}
                      className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      Copy Summary
                    </button>
                    <button
                      type="button"
                      disabled={publishingLink}
                      onClick={() => void handlePublishAndCopyTracking(false)}
                      className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-950/70 text-sky-800 dark:text-sky-300 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      {publishingLink
                        ? 'Syncing...'
                        : liveItem.trackingId
                          ? 'Refresh & Copy Link'
                          : 'Create Tracking Link'}
                    </button>
                    {liveItem.trackingId && (
                      <a
                        href={buildPublicTrackingUrl(liveItem.trackingId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        title="Open public client tracking page"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </a>
                    )}
                    {onRepeatOrder && can('order') && (
                      <button
                        type="button"
                        onClick={() => onRepeatOrder(liveItem)}
                        className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        Repeat Order
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSharePreview((v) => !v)}
                      className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors whitespace-nowrap"
                    >
                      {showSharePreview ? 'Hide Preview' : 'Preview'}
                      {showSharePreview ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  {showSharePreview && (
                    <pre className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-sans overflow-x-auto">
                      {trackingMessage}
                    </pre>
                  )}
                </div>
              );
            })()}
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
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2.5 text-emerald-800 dark:text-emerald-300">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-sm font-semibold">
                  <Check className="w-5 h-5 shrink-0" />
                  Dispatched to customer — order completed.
                </div>
                {(can('production') || can('order') || can('admin')) && !editingDispatch && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransportInput(liveItem.transportName || '');
                      setLrInput(liveItem.lrNo || '');
                      setInvoiceInput(liveItem.invoiceNo || '');
                      setDispatchNoteInput(liveItem.dispatchNote || '');
                      setEditingDispatch(true);
                    }}
                    className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap"
                  >
                    {(liveItem.transportName || liveItem.lrNo || liveItem.invoiceNo) ? 'Edit LR/Inv' : '+ Add LR/Inv'}
                  </button>
                )}
              </div>
              {liveItem.finalQty && (
                <div className="pl-7 text-xs font-medium tabular-nums flex flex-wrap gap-x-3 gap-y-1">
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
              {(liveItem.transportName || liveItem.lrNo || liveItem.invoiceNo || liveItem.dispatchNote) && !editingDispatch && (
                <div className="mt-1 p-3 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/70 dark:border-emerald-800/70 text-xs text-slate-800 dark:text-slate-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                    <Truck className="w-3.5 h-3.5" />
                    Dispatch Logistics
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                    {liveItem.transportName && <span>Transport: <strong>{liveItem.transportName}</strong></span>}
                    {liveItem.lrNo && <span>LR / Bilti: <strong>{liveItem.lrNo}</strong></span>}
                    {liveItem.invoiceNo && <span>Invoice: <strong>{liveItem.invoiceNo}</strong></span>}
                  </div>
                  {liveItem.dispatchNote && <div className="text-slate-600 dark:text-slate-400">{liveItem.dispatchNote}</div>}
                </div>
              )}
              {editingDispatch && (
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 space-y-2 text-slate-900 dark:text-white">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={transportInput}
                      onChange={(e) => setTransportInput(e.target.value)}
                      placeholder="Transport Name (e.g. VRL)"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={lrInput}
                      onChange={(e) => setLrInput(e.target.value)}
                      placeholder="LR / Bilti Number"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={invoiceInput}
                      onChange={(e) => setInvoiceInput(e.target.value)}
                      placeholder="Invoice Number"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={dispatchNoteInput}
                      onChange={(e) => setDispatchNoteInput(e.target.value)}
                      placeholder="Vehicle / Note (optional)"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingDispatch(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingDispatch}
                      onClick={() => void handleSaveDispatchMeta()}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      {savingDispatch ? 'Saving...' : 'Save Logistics'}
                    </button>
                  </div>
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
                <div className="space-y-2.5">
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
                  {canAdvanceCurrent && (
                    <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <Truck className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                        Dispatch Details (optional — added to client tracking)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={transportInput}
                          onChange={(e) => setTransportInput(e.target.value)}
                          placeholder="Transport Name (e.g. VRL)"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={lrInput}
                          onChange={(e) => setLrInput(e.target.value)}
                          placeholder="LR / Bilti No."
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={invoiceInput}
                          onChange={(e) => setInvoiceInput(e.target.value)}
                          placeholder="Invoice No."
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={dispatchNoteInput}
                          onChange={(e) => setDispatchNoteInput(e.target.value)}
                          placeholder="Vehicle / Note (optional)"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>
                    </div>
                  )}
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
                  View-only for your role — ask Admin to enable{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {liveItem.stage <= 1
                      ? 'Design & move to Awaiting Materials'
                      : 'Production & dispatch steps'}
                  </strong>{' '}
                  permission if you need to update this stage.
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
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Awaiting Artwork',
                        'Client Approval',
                        'Vendor Delay',
                        'Raw Material Short',
                        'Machine Maintenance',
                      ].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={async () => {
                            setDelayReasonInput(tag);
                            try {
                              await saveDesignDelayReason(liveItem.id, tag);
                            } catch (err) {
                              showToast(formatFirestoreErrorMessage(err, 'Failed to save reason'), 'error');
                            }
                          }}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            liveItem.delayWhy === tag
                              ? 'bg-red-700 text-white border-red-700'
                              : 'bg-white dark:bg-slate-950 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-950/60'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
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

          {/* Product Image / Final Design Artwork (Single Clean Product Photo) */}
          <div className="space-y-3">
            {finalDesignSrc ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950">
                <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Product Design Image
                  </span>
                  {canUploadDesignPhoto && (
                    <label className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer">
                      {uploadingDesignPhoto
                        ? 'Saving...'
                        : liveItem.stage <= 1
                          ? 'Replace & Move to Check'
                          : 'Edit / Replace'}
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
                  alt={`${liveItem.product} design`}
                  onClick={() => {
                    setLightboxTitle(`${liveItem.product} — Product Design`);
                    setLightboxSrc(finalDesignSrc);
                  }}
                  className="w-full max-h-64 object-contain p-2 cursor-zoom-in"
                />
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                      {liveItem.stage <= 1 ? 'Upload Final Design Artwork' : 'Product Design Image Missing'}
                    </div>
                    <p className="text-[11px] text-amber-800/90 dark:text-amber-300/80">
                      {liveItem.stage <= 1
                        ? 'Upload karte hi yeh product Designing se hat kar seedha Material Check & Order me chala jayega.'
                        : 'Add the approved product image so staff can verify quickly.'}
                    </p>
                  </div>
                  {canUploadDesignPhoto && (
                    <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold cursor-pointer shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>
                        {uploadingDesignPhoto
                          ? 'Uploading...'
                          : liveItem.stage <= 1
                            ? 'Upload Final Design'
                            : 'Add Product Image'}
                      </span>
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
                  onClick={() => {
                    setLightboxTitle(`${liveItem.product} — Sample Reference`);
                    setLightboxSrc(sampleRefSrc);
                  }}
                  className="w-full max-h-40 object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-zoom-in"
                />
              </div>
            )}
          </div>

          {/* Packing Material Check & Orders (Clean, Direct Available Qty -> Auto Order Qty, Zero Extra Photos) */}
          {(matKeys.length > 0 || (active && liveItem.stage === 2 && canManageMats)) && (
            <div className="space-y-3">
              {(() => {
                const matSummary = getMaterialCheckSummary(liveItem);
                const needsCheck = hasPendingMaterialCheck(liveItem);
                return (
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {needsCheck ? 'Packing Material Check & Order' : 'Packing Materials'}
                      </h3>
                      {matSummary.total > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {[
                            matSummary.toCheck > 0 ? `${matSummary.toCheck} to check/order` : '',
                            matSummary.waiting > 0 ? `${matSummary.waiting} waiting from vendor` : '',
                            matSummary.ready > 0 ? `${matSummary.ready} ready` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={generatingPdf}
                        onClick={() => void handleDownloadCheckPdf()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-60"
                      >
                        <FileDown className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                        {generatingPdf ? 'Preparing PDF...' : 'Check Sheet PDF'}
                      </button>
                      {active && liveItem.stage === 2 && canManageMats && needsCheck && (
                        <button
                          type="button"
                          onClick={() => onOpenMaterialModal(liveItem)}
                          className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                        >
                          Bulk Check / Order
                        </button>
                      )}
                      {liveItem.stage >= 2 && liveItem.stage <= 4 && !needsCheck && (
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
                );
              })()}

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
                    const isTrackedStock = (k === 'l' || k === 'o') && idx === 0;
                    const prodStock = isTrackedStock ? getProductPackingStock(liveItem.product) : undefined;
                    const bookStockQty = prodStock
                      ? k === 'l'
                        ? prodStock.labelStock
                        : prodStock.outerStock
                      : 0;

                    const hasRackCount = typeof m.rackQty === 'number';
                    const savedRackCount = hasRackCount ? m.rackQty! : 0;
                    const matchingVendors = activeVendors.filter((v) => vendorSupplies(v.mat, matName));
                    const pVendorChoices = matchingVendors.length ? matchingVendors : activeVendors;
                    const autoVendorId = pVendorChoices.length === 1 ? pVendorChoices[0].id : '';

                    const defaultAvailStr = hasRackCount
                      ? String(savedRackCount)
                      : isTrackedStock && prodStock && (bookStockQty > 0 || prodStock.lastLabelCheckAt || prodStock.lastOuterCheckAt)
                        ? String(bookStockQty)
                        : '';

                    const pForm = pendingForms[fieldKey] || {
                      availQty: defaultAvailStr,
                      mode:
                        defaultAvailStr !== '' && Number(defaultAvailStr) >= m.req ? 'inv' : 'order',
                      vendorId: autoVendorId,
                      qty:
                        defaultAvailStr !== ''
                          ? String(Math.max(0, m.req - Math.round(Number(defaultAvailStr) || 0)))
                          : String(m.req),
                      invQty: defaultAvailStr,
                    };

                    const availTrimmed = pForm.availQty.trim();
                    const parsedAvail = availTrimmed === '' ? NaN : Number(availTrimmed);
                    const hasAvailInput = availTrimmed !== '' && Number.isFinite(parsedAvail) && parsedAvail >= 0;
                    const availNum = hasAvailInput ? Math.round(parsedAvail) : 0;
                    const autoOrderQty = hasAvailInput ? Math.max(0, m.req - availNum) : m.req;
                    const isAvailReady = hasAvailInput && autoOrderQty === 0;

                    const isRackCheckOpen = drawerRackCheck.openFieldKey === fieldKey;
                    const parsedDrawerPhys = Number(drawerRackCheck.physicalQty);
                    const validDrawerPhys =
                      drawerRackCheck.physicalQty.trim() !== '' &&
                      Number.isFinite(parsedDrawerPhys) &&
                      parsedDrawerPhys >= 0;
                    const roundedDrawerPhys = validDrawerPhys ? Math.round(parsedDrawerPhys) : 0;
                    const previewShortfall = validDrawerPhys ? Math.max(0, m.req - roundedDrawerPhys) : 0;

                    return (
                      <div
                        key={fieldKey}
                        className={`p-3.5 rounded-xl border space-y-3 ${
                          m.pendingOrder
                            ? isAvailReady
                              ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/30 dark:bg-emerald-950/15'
                              : hasAvailInput && autoOrderQty > 0
                                ? 'border-amber-300 dark:border-amber-800/70 bg-amber-50/30 dark:bg-amber-950/15'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {matName}
                              </span>
                              {!m.pendingOrder && (
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  · {m.vendor}
                                </span>
                              )}
                              {!m.pendingOrder && hasRackCount && (
                                <span
                                  className={`text-[11px] font-semibold tabular-nums ${
                                    savedRackCount >= m.req
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  (Counted {savedRackCount.toLocaleString()})
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {m.pendingOrder
                                ? `Required: ${m.req.toLocaleString()} pcs${isTrackedStock && prodStock ? ` · Last stock record: ${bookStockQty.toLocaleString()} pcs` : ''}`
                                : m.inv
                                  ? `Own stock ready: ${rcv.toLocaleString()} pcs (needed ${m.req.toLocaleString()})`
                                  : `Ordered ${m.qty.toLocaleString()} · Received ${rcv.toLocaleString()}${getReceiptNote(m)} · Pending ${pnd.toLocaleString()}`}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <MaterialStateLabel
                              label={
                                m.pendingOrder
                                  ? isAvailReady
                                    ? 'Ready ✓'
                                    : hasAvailInput
                                      ? `Order ${autoOrderQty.toLocaleString()}`
                                      : 'Check Pending'
                                  : statusLbl
                              }
                            />
                            {!m.pendingOrder && active && canManageMats && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDrawerRackCheck((prev) =>
                                    prev.openFieldKey === fieldKey
                                      ? { openFieldKey: null, physicalQty: '', note: '', saving: false }
                                      : {
                                          openFieldKey: fieldKey,
                                          physicalQty: hasRackCount
                                            ? String(savedRackCount)
                                            : isTrackedStock && prodStock
                                              ? String(bookStockQty)
                                              : '',
                                          note: '',
                                          saving: false,
                                        }
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                {isRackCheckOpen ? 'Close' : 'Re-check'}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* DIRECT FIRST-OPTION PHYSICAL CHECK -> AUTO ORDER QTY (for pendingOrder rows) */}
                        {m.pendingOrder && active && canManageMats && (
                          <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                            {/* Step A: Available Qty -> Instant Auto Calculation */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                                  Available Quantity (Rack / Godown)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  inputMode="numeric"
                                  value={pForm.availQty}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const num = raw.trim() === '' ? NaN : Number(raw);
                                    const valid = Number.isFinite(num) && num >= 0;
                                    const count = valid ? Math.round(num) : 0;
                                    const short = valid ? Math.max(0, m.req - count) : m.req;
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: {
                                        ...pForm,
                                        availQty: raw,
                                        mode: valid && short === 0 ? 'inv' : 'order',
                                        qty: valid && short > 0 ? String(short) : String(m.req),
                                        invQty: valid ? String(count) : '',
                                      },
                                    }));
                                  }}
                                  placeholder="Kitni quantity available hai?"
                                  className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                                />
                              </div>

                              <div
                                className={`px-3 py-2 rounded-lg border text-xs tabular-nums min-h-[40px] flex items-center ${
                                  !hasAvailInput
                                    ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400'
                                    : isAvailReady
                                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-semibold'
                                      : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-bold'
                                }`}
                              >
                                {!hasAvailInput ? (
                                  <span>Need {m.req.toLocaleString()} pcs — enter available qty</span>
                                ) : isAvailReady ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    Ready ✓ — Order ki zarurat nahi
                                  </span>
                                ) : (
                                  <span>
                                    Ab {autoOrderQty.toLocaleString()} pcs order karni hai
                                    <span className="font-normal text-[11px] block opacity-85">
                                      (Need {m.req.toLocaleString()} − Available {availNum.toLocaleString()})
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Step B: Instant 1-Click Action (Use Own Stock if ready, OR Vendor + Auto Qty if short) */}
                            {hasAvailInput && isAvailReady ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={Boolean(pForm.saving)}
                                  onClick={async () => {
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: { ...pForm, saving: true },
                                    }));
                                    try {
                                      if (!hasRackCount || savedRackCount !== availNum) {
                                        await savePackingCheckQty(liveItem.id, k, idx, availNum);
                                      }
                                      await placePendingMaterialOrder(liveItem.id, k, idx, {
                                        key: k,
                                        label: matName,
                                        mode: 'inv',
                                        qty: m.req,
                                        invAvailable: availNum,
                                      });
                                    } catch (err) {
                                      showToast(
                                        formatFirestoreErrorMessage(err, 'Failed to confirm stock'),
                                        'error'
                                      );
                                      setPendingForms((prev) => ({
                                        ...prev,
                                        [fieldKey]: { ...pForm, saving: false },
                                      }));
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 text-white text-xs font-semibold disabled:opacity-60"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  {pForm.saving
                                    ? 'Saving...'
                                    : `Use Own Stock (${availNum.toLocaleString()} pcs Ready)`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingForms((prev) => ({
                                      ...prev,
                                      [fieldKey]: { ...pForm, mode: 'order' },
                                    }))
                                  }
                                  className="text-[11px] font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 underline"
                                >
                                  Order extra instead
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-2 pt-0.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <select
                                    value={pForm.vendorId || autoVendorId}
                                    onChange={(e) =>
                                      setPendingForms((prev) => ({
                                        ...prev,
                                        [fieldKey]: { ...pForm, vendorId: e.target.value },
                                      }))
                                    }
                                    className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                                  >
                                    <option value="">Choose vendor</option>
                                    {pVendorChoices.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.name} ({v.days}d)
                                      </option>
                                    ))}
                                  </select>
                                  <div className="relative">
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
                                      className="w-full px-2.5 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                                    />
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none">
                                      PO Qty
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {hasAvailInput ? (
                                    <button
                                      type="button"
                                      disabled={Boolean(pForm.saving)}
                                      onClick={async () => {
                                        setPendingForms((prev) => ({
                                          ...prev,
                                          [fieldKey]: { ...pForm, saving: true },
                                        }));
                                        try {
                                          await savePackingCheckQty(liveItem.id, k, idx, availNum);
                                        } catch (err) {
                                          showToast(
                                            formatFirestoreErrorMessage(err, 'Failed to save count'),
                                            'error'
                                          );
                                        } finally {
                                          setPendingForms((prev) => ({
                                            ...prev,
                                            [fieldKey]: { ...pForm, saving: false },
                                          }));
                                        }
                                      }}
                                      className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 underline disabled:opacity-60"
                                    >
                                      Save Count Only ({availNum.toLocaleString()})
                                    </button>
                                  ) : (
                                    <span />
                                  )}
                                  <button
                                    type="button"
                                    disabled={Boolean(pForm.saving)}
                                    onClick={async () => {
                                      const vendorId = pForm.vendorId || autoVendorId;
                                      const orderQty = Number(pForm.qty) || 0;
                                      setPendingForms((prev) => ({
                                        ...prev,
                                        [fieldKey]: { ...pForm, saving: true },
                                      }));
                                      try {
                                        if (hasAvailInput && (!hasRackCount || savedRackCount !== availNum)) {
                                          await savePackingCheckQty(liveItem.id, k, idx, availNum);
                                        }
                                        await placePendingMaterialOrder(liveItem.id, k, idx, {
                                          key: k,
                                          label: matName,
                                          mode: 'order',
                                          vendorId,
                                          qty: orderQty,
                                        });
                                      } catch (err) {
                                        showToast(
                                          formatFirestoreErrorMessage(err, 'Failed to place order'),
                                          'error'
                                        );
                                        setPendingForms((prev) => ({
                                          ...prev,
                                          [fieldKey]: { ...pForm, saving: false },
                                        }));
                                      }
                                    }}
                                    className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold tabular-nums disabled:opacity-60"
                                  >
                                    {pForm.saving
                                      ? 'Ordering...'
                                      : `Order ${(Number(pForm.qty) || 0).toLocaleString()} pcs`}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Optional Re-check panel for already ordered/ready items */}
                        {!m.pendingOrder && isRackCheckOpen && (
                          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                Available {matName} Qty (Physical Re-check)
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                Order Need: <strong>{m.req.toLocaleString()} pcs</strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="number"
                                min="0"
                                inputMode="numeric"
                                autoFocus
                                value={drawerRackCheck.physicalQty}
                                onChange={(e) =>
                                  setDrawerRackCheck((prev) => ({ ...prev, physicalQty: e.target.value }))
                                }
                                placeholder="Available qty"
                                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                              />
                              <input
                                type="text"
                                value={drawerRackCheck.note}
                                onChange={(e) =>
                                  setDrawerRackCheck((prev) => ({ ...prev, note: e.target.value }))
                                }
                                placeholder="Note (optional)"
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                            </div>
                            {validDrawerPhys && (
                              <div className="text-xs tabular-nums">
                                {previewShortfall === 0 ? (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                    Ready ✓ — {roundedDrawerPhys.toLocaleString()} pcs available.
                                  </span>
                                ) : (
                                  <span className="text-red-600 dark:text-red-400 font-semibold">
                                    Short by {previewShortfall.toLocaleString()} pcs (Need {m.req.toLocaleString()} − Available {roundedDrawerPhys.toLocaleString()}).
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setDrawerRackCheck({ openFieldKey: null, physicalQty: '', note: '', saving: false })
                                }
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={drawerRackCheck.saving || !validDrawerPhys}
                                onClick={async () => {
                                  if (!validDrawerPhys) return;
                                  setDrawerRackCheck((prev) => ({ ...prev, saving: true }));
                                  try {
                                    await savePackingCheckQty(
                                      liveItem.id,
                                      k,
                                      idx,
                                      roundedDrawerPhys,
                                      drawerRackCheck.note.trim() || undefined
                                    );
                                    setDrawerRackCheck({ openFieldKey: null, physicalQty: '', note: '', saving: false });
                                  } catch (err) {
                                    showToast(
                                      formatFirestoreErrorMessage(err, 'Failed to save count'),
                                      'error'
                                    );
                                    setDrawerRackCheck((prev) => ({ ...prev, saving: false }));
                                  }
                                }}
                                className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
                              >
                                {drawerRackCheck.saving ? 'Saving...' : 'Save Count'}
                              </button>
                            </div>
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
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setShowAddMat((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add another packing material
                  </button>
                  {(() => {
                    const defaultFour: MaterialKey[] = ['l', 'o', 'b', 'c'];
                    const missingFour = defaultFour.filter((dk) => !matKeys.includes(dk));
                    if (!missingFour.length) return null;
                    const names = missingFour
                      .map((dk) => MATERIAL_TYPES.find((m) => m.key === dk)?.label || dk.toUpperCase())
                      .join(', ');
                    return (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await sendOrderToPackingCheck(
                              liveItem.id,
                              [...matKeys, ...missingFour],
                              finalDesignSrc,
                              delayReasonInput,
                              { photoChanged: false }
                            );
                            showToast(`Added ${names} for physical check`, 'success');
                          } catch (err) {
                            showToast(
                              formatFirestoreErrorMessage(err, 'Could not add missing materials'),
                              'error'
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Missing ({names})
                      </button>
                    );
                  })()}
                </div>
              )}

              {active && canManageMats && (
                <div>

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
          className="fixed inset-0 z-60 bg-black/85 flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => {
            setLightboxSrc(null);
            setLightboxTitle('');
          }}
        >
          <button
            type="button"
            onClick={() => {
              setLightboxSrc(null);
              setLightboxTitle('');
            }}
            className="absolute top-4 right-4 p-2 rounded-lg bg-white/10 text-white hover:bg-white/20"
            aria-label="Close photo"
          >
            <X className="w-6 h-6" />
          </button>
          {lightboxTitle && (
            <div className="text-sm font-semibold text-white text-center px-10">
              {lightboxTitle}
            </div>
          )}
          <img
            src={lightboxSrc}
            alt={lightboxTitle || 'Full preview'}
            className="max-w-full max-h-[82vh] rounded-xl object-contain bg-white/5"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
