import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  FileDown,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { buildWhatsAppHref, formatMaterialCheckMessage } from '../lib/shareUtils';
import { useFactory } from '../context/FactoryContext';
import { MaterialKey, OrderItem } from '../types/factory';
import {
  compressImageFile,
  daysUntilDispatch,
  formatShortDate,
  getItemStatusText,
  getMaterialCheckSummary,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getOrderDateLabel,
  getReceiptNote,
  hasPendingMaterialCheck,
  isActiveItem,
  isMaterialOverdue,
  isMaterialsComplete,
  vendorSupplies,
} from '../lib/factoryLogic';
import { generatePackingCheckPdf, getPendingSheetRows } from '../lib/packingCheckPdf';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface PendingRowState {
  availQty: string;
  vendorId: string;
  orderQty: string;
  saving?: boolean;
}

export function MaterialCheckPage({
  item,
  onClose,
  onOpenFullDrawer,
}: {
  item: OrderItem | null;
  onClose: () => void;
  onOpenFullDrawer: (item: OrderItem) => void;
}) {
  const {
    orders,
    vendors,
    materialTypes,
    saveMaterialType,
    can,
    getOrderType,
    getProductPackingStock,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    replaceDesignPhoto,
    addPendingMaterialToItem,
    removeMaterialFromItem,
    savePackingCheckQty,
    placePendingMaterialOrder,
    recordMaterialReceipt,
    advanceOrderStage,
    showToast,
  } = useFactory();

  const [designPhoto, setDesignPhoto] = useState('');
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [rowForms, setRowForms] = useState<Record<string, PendingRowState>>({});
  const [receiptInputs, setReceiptInputs] = useState<Record<string, string>>({});
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [addingKey, setAddingKey] = useState<MaterialKey | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [showNewMatInput, setShowNewMatInput] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [savingNewMat, setSavingNewMat] = useState(false);

  const liveItem = item ? orders.find((o) => o.id === item.id) || item : null;

  useEffect(() => {
    setRowForms({});
    setReceiptInputs({});
    setConfirmDeleteKey(null);
    setBusyKey(null);
  }, [liveItem?.id, liveItem?.qty]);

  useEffect(() => {
    if (!liveItem) return;
    let cancelled = false;
    setLoadingPhoto(true);
    setDesignPhoto('');
    (async () => {
      try {
        const own = await fetchOrderMedia(liveItem.id).catch(() => null);
        if (cancelled) return;
        if (own?.designPhoto) {
          setDesignPhoto(own.designPhoto);
          return;
        }
        const saved = await findSavedProductDesignPhoto(liveItem.product, liveItem.party).catch(
          () => ''
        );
        if (!cancelled && saved) {
          setDesignPhoto(saved);
        }
      } finally {
        if (!cancelled) setLoadingPhoto(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchOrderMedia, findSavedProductDesignPhoto, liveItem?.id, liveItem?.hasPhoto]);

  if (!liveItem) return null;

  const active = isActiveItem(liveItem);
  const isOwn = getOrderType(liveItem) === 'own';
  const canManageMats =
    can('material') ||
    (can('design') && liveItem.stage <= 2) ||
    (can('order') && (Boolean(liveItem.rep) || isOwn) && liveItem.stage <= 2);
  const activeVendors = vendors.filter((v) => v.active);

  const matKeys = Object.keys(liveItem.mat || {}) as MaterialKey[];
  const knownOrderedKeys = materialTypes.map((m) => m.key).filter((k) => matKeys.includes(k));
  const extraOrderKeys = matKeys.filter((k) => !knownOrderedKeys.includes(k));
  const orderedMatKeys = [...knownOrderedKeys, ...extraOrderKeys];
  const missingMatTypes = materialTypes.filter((m) => !matKeys.includes(m.key));
  const matSummary = getMaterialCheckSummary(liveItem);
  const needsCheck = hasPendingMaterialCheck(liveItem);
  const allReady = liveItem.stage === 2 && isMaterialsComplete(liveItem);
  const dd = daysUntilDispatch(liveItem);

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 800, 100_000, 150_000);
      await replaceDesignPhoto(liveItem.id, compressed);
      setDesignPhoto(compressed);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not upload product image'), 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      const res = await generatePackingCheckPdf(
        [
          {
            item: liveItem,
            designPhoto,
            packingStock: getProductPackingStock(liveItem.product),
          },
        ],
        {
          title: liveItem.product,
          scopeLabel: isOwn ? 'Own Company' : 'Third Party',
        }
      );
      showToast(`Check sheet PDF ready (${res.fileName})`, 'success');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not generate PDF'), 'error');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-55 bg-slate-100 dark:bg-slate-950 overflow-y-auto">
      {/* Sticky Top Action Bar */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {liveItem.product}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {getItemStatusText(liveItem)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={buildWhatsAppHref(formatMaterialCheckMessage(liveItem))}
              target="_blank"
              rel="noopener noreferrer"
              title="Share pending packing materials on WhatsApp"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
            <button
              type="button"
              disabled={generatingPdf || getPendingSheetRows(liveItem).length === 0}
              onClick={() => void handleDownloadPdf()}
              title={
                getPendingSheetRows(liveItem).length === 0
                  ? 'All packing materials are already ordered'
                  : 'Download PDF with pending packing materials only'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {generatingPdf
                  ? 'Preparing...'
                  : `Print Check PDF (${getPendingSheetRows(liveItem).length})`}
              </span>
              <span className="sm:hidden">PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenFullDrawer(liveItem)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
              title="Open full order details, timeline & edit"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Full Order</span>
            </button>
          </div>
        </div>
      </header>

      {/* PDF-Inspired Centered Sheet */}
      <main className="max-w-4xl mx-auto px-2.5 sm:px-6 py-3 sm:py-7 pb-24 sm:pb-14">
        <article className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden">
          {/* 1. Slate-900 Sheet Banner (Exact Match to PDF) */}
          <div className="bg-slate-900 dark:bg-slate-950 px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-white">
            <div>
              <h1 className="text-sm sm:text-base font-bold tracking-wide uppercase">
                Packing Material Physical Check Sheet
              </h1>
              <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                {isOwn ? 'Own Company' : 'Third Party'} · Order ID: {liveItem.id} · Ordered:{' '}
                {getOrderDateLabel(liveItem)}
              </p>
            </div>
            <div className="text-xs font-semibold text-slate-200 tabular-nums">
              {matSummary.total > 0
                ? [
                    matSummary.toCheck > 0 ? `${matSummary.toCheck} to check` : '',
                    matSummary.waiting > 0 ? `${matSummary.waiting} ordered` : '',
                    matSummary.ready > 0 ? `${matSummary.ready} ready` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'No materials added'}
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-6">
            {/* 2. Product Identity Strip + Prominent ORDER QTY Box */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
                  {liveItem.product}
                </h2>
                <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <span className="font-semibold">{liveItem.party}</span>
                  {liveItem.brand ? ` · Brand: ${liveItem.brand}` : ''}
                  {liveItem.sec ? ` · Sec: ${liveItem.sec}` : ''}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Dispatch: <strong className="text-slate-700 dark:text-slate-200">{formatShortDate(liveItem.d)}</strong>{' '}
                  <span className={dd < 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
                    ({dd < 0 ? `${-dd}d late` : dd === 0 ? 'today' : `${dd}d left`})
                  </span>
                  {liveItem.pack ? ` · Pack: ${liveItem.pack}` : ''}
                </div>
              </div>

              <div className="rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-6 py-3 text-center shrink-0">
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-700 dark:text-sky-400">
                  Order Qty
                </div>
                <div className="text-2xl font-extrabold text-sky-950 dark:text-sky-200 tabular-nums leading-tight mt-0.5">
                  {liveItem.qty.toLocaleString()} pcs
                </div>
              </div>
            </div>

            {/* 3. BIG Product Design Reference Image */}
            <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden">
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                  Product Design Reference Image
                </span>
                {active && (can('design') || can('material') || can('order')) && (
                  <label className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer">
                    {uploadingPhoto ? 'Uploading...' : designPhoto ? 'Replace Image' : 'Add Product Image'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingPhoto}
                      className="hidden"
                      onChange={(e) => {
                        void handlePhotoUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>

              {loadingPhoto ? (
                <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                  Loading product image...
                </div>
              ) : designPhoto ? (
                <div className="p-3 sm:p-5 flex flex-col items-center justify-center bg-white dark:bg-slate-950">
                  <img
                    src={designPhoto}
                    alt={`${liveItem.product} design`}
                    onClick={() => setLightboxOpen(true)}
                    className="max-h-96 w-auto max-w-full object-contain rounded-lg cursor-zoom-in"
                  />
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 mt-2">
                    Click image to zoom full screen
                  </span>
                </div>
              ) : (
                <div className="h-44 flex flex-col items-center justify-center gap-1.5 text-slate-400 px-4 text-center">
                  <ImageIcon className="w-8 h-8 opacity-50" />
                  <div className="text-sm font-semibold">Product Design Image Not Added</div>
                  <div className="text-xs">Upload the approved product artwork for easy floor check.</div>
                </div>
              )}
            </div>

            {/* 4. All Packing Materials Table (PDF-Inspired Rows + Direct Available Qty -> Auto Order + Add/Delete) */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-slate-900 dark:text-white">
                    Packing Material Check &amp; Order
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Available quantity likhte hi exact order quantity apne-aap calculate hogi.
                  </p>
                </div>
                {allReady && active && can('production') && (
                  <button
                    type="button"
                    disabled={advancing}
                    onClick={async () => {
                      setAdvancing(true);
                      try {
                        await advanceOrderStage(liveItem.id);
                      } catch (err) {
                        showToast(
                          formatFirestoreErrorMessage(err, 'Could not move to production'),
                          'error'
                        );
                      } finally {
                        setAdvancing(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {advancing ? 'Moving...' : 'Move to Ready to Make'}
                  </button>
                )}
              </div>

              {/* Clean Table Container */}
              <div className="rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden">
                {/* Desktop Column Header (PDF Style) */}
                <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-2.5 bg-slate-800 dark:bg-slate-950 text-white text-[11px] font-bold uppercase tracking-wide">
                  <div className="col-span-2">Material</div>
                  <div className="col-span-1 text-center">Need</div>
                  <div className="col-span-2">Available Qty</div>
                  <div className="col-span-2">Auto Order Qty</div>
                  <div className="col-span-4">Order / Vendor / Status</div>
                  <div className="col-span-1 text-right">Del</div>
                </div>

                {orderedMatKeys.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No packing materials added yet. Click any button below to add Label, Outer, Bottle, Cap, Tube, etc.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {orderedMatKeys.map((k) =>
                      (liveItem.mat?.[k] || []).map((m, idx) => {
                        const matName = getMaterialDisplayName(liveItem, k);
                        const reqQty = m.pendingOrder ? (liveItem.qty || m.req || 0) : (m.req || liveItem.qty || 0);
                        const fieldKey = `${k}_${idx}`;
                        const isTrackedStock = (k === 'l' || k === 'o') && idx === 0;
                        const prodStock = isTrackedStock ? getProductPackingStock(liveItem.product) : undefined;
                        const bookStockQty = prodStock
                          ? k === 'l'
                            ? prodStock.labelStock
                            : prodStock.outerStock
                          : 0;
                        const hasRackCount = typeof m.rackQty === 'number';
                        const savedRack = hasRackCount ? m.rackQty! : 0;

                        const matchingVendors = activeVendors.filter((v) => vendorSupplies(v.mat, matName));
                        const vendorChoices = matchingVendors.length ? matchingVendors : activeVendors;
                        const autoVendorId = vendorChoices.length === 1 ? vendorChoices[0].id : '';

                        const defaultAvail = hasRackCount
                          ? String(savedRack)
                          : isTrackedStock && prodStock && (bookStockQty > 0 || prodStock.lastLabelCheckAt || prodStock.lastOuterCheckAt)
                            ? String(bookStockQty)
                            : '';

                        const rowForm: PendingRowState = rowForms[fieldKey] || {
                          availQty: defaultAvail,
                          vendorId: autoVendorId,
                          orderQty:
                            defaultAvail !== ''
                              ? String(Math.max(0, reqQty - Math.round(Number(defaultAvail) || 0)))
                              : String(reqQty),
                        };

                        const trimmed = rowForm.availQty.trim();
                        const parsed = trimmed === '' ? NaN : Number(trimmed);
                        const hasAvail = trimmed !== '' && Number.isFinite(parsed) && parsed >= 0;
                        const availNum = hasAvail ? Math.round(parsed) : 0;
                        const autoOrder = hasAvail ? Math.max(0, reqQty - availNum) : reqQty;
                        const isReady = hasAvail && autoOrder === 0;

                        const rcv = getMaterialReceivedQty(m);
                        const pnd = getMaterialPendingQty(m);
                        const late = isMaterialOverdue(m);
                        const pct = Math.min(100, m.qty > 0 ? Math.round((rcv / m.qty) * 100) : 0);
                        const isDeleting = confirmDeleteKey === fieldKey;
                        const isBusy = busyKey === fieldKey;

                        return (
                          <div
                            key={fieldKey}
                            className={`p-3.5 md:px-4 md:py-3.5 transition-colors ${
                              m.pendingOrder
                                ? isReady
                                  ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                                  : hasAvail
                                    ? 'bg-amber-50/35 dark:bg-amber-950/15'
                                    : 'bg-white dark:bg-slate-900'
                                : 'bg-slate-50/40 dark:bg-slate-900'
                            }`}
                          >
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                              {/* Material Name */}
                              <div className="md:col-span-2 flex items-center justify-between md:block">
                                <div>
                                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                                    {matName}
                                  </div>
                                  {isTrackedStock && prodStock && (
                                    <div className="text-[10px] text-slate-400 tabular-nums">
                                      Old record: {bookStockQty.toLocaleString()}
                                    </div>
                                  )}
                                </div>
                                <span className="md:hidden text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                  Need: {reqQty.toLocaleString()} pcs
                                </span>
                              </div>

                              {/* Need */}
                              <div className="hidden md:block md:col-span-1 text-center text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                {reqQty.toLocaleString()}
                              </div>

                              {m.pendingOrder && active && canManageMats ? (
                                <>
                                  {/* Available Qty Input */}
                                  <div className="md:col-span-2">
                                    <label className="md:hidden block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                                      Available Qty
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      inputMode="numeric"
                                      value={rowForm.availQty}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        const n = raw.trim() === '' ? NaN : Number(raw);
                                        const valid = Number.isFinite(n) && n >= 0;
                                        const short = valid ? Math.max(0, reqQty - Math.round(n)) : reqQty;
                                        setRowForms((prev) => ({
                                          ...prev,
                                          [fieldKey]: {
                                            ...rowForm,
                                            availQty: raw,
                                            orderQty: String(short),
                                          },
                                        }));
                                      }}
                                      placeholder="Enter qty"
                                      className="w-full px-3 py-3 md:py-2 text-base md:text-sm font-bold tabular-nums rounded-xl md:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                                    />
                                  </div>

                                  {/* Auto Order Qty Result */}
                                  <div className="md:col-span-2">
                                    {!hasAvail ? (
                                      <span className="text-xs text-slate-400">Qty dalen</span>
                                    ) : isReady ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                                        Ready ✓
                                      </span>
                                    ) : (
                                      <div>
                                        <div className="text-xs font-extrabold text-red-600 dark:text-red-400 tabular-nums">
                                          Order {autoOrder.toLocaleString()} pcs
                                        </div>
                                        <div className="text-[10px] text-slate-500 tabular-nums">
                                          ({reqQty.toLocaleString()} − {availNum.toLocaleString()})
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Vendor + 1-Click Action */}
                                  <div className="md:col-span-4 space-y-1.5">
                                    {hasAvail && isReady ? (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          setBusyKey(fieldKey);
                                          try {
                                            if (!hasRackCount || savedRack !== availNum) {
                                              await savePackingCheckQty(liveItem.id, k, idx, availNum);
                                            }
                                            await placePendingMaterialOrder(liveItem.id, k, idx, {
                                              key: k,
                                              label: matName,
                                              mode: 'inv',
                                              qty: reqQty,
                                              invAvailable: availNum,
                                            });
                                          } catch (err) {
                                            showToast(
                                              formatFirestoreErrorMessage(err, 'Failed to confirm stock'),
                                              'error'
                                            );
                                          } finally {
                                            setBusyKey(null);
                                          }
                                        }}
                                        className="w-full sm:w-auto min-h-[44px] md:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 md:px-3.5 py-2.5 md:py-2 rounded-xl md:rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm md:text-xs font-semibold disabled:opacity-60"
                                      >
                                        <Check className="w-4 h-4 md:w-3.5 md:h-3.5" />
                                        {isBusy ? 'Saving...' : `Use Own Stock (${availNum.toLocaleString()})`}
                                      </button>
                                    ) : (
                                      <div className="space-y-2 md:space-y-1.5">
                                        <div className="flex flex-col sm:flex-row gap-2 md:gap-1.5">
                                          <select
                                            value={rowForm.vendorId || autoVendorId}
                                            onChange={(e) =>
                                              setRowForms((prev) => ({
                                                ...prev,
                                                [fieldKey]: { ...rowForm, vendorId: e.target.value },
                                              }))
                                            }
                                            className="flex-1 min-w-0 min-h-[42px] md:min-h-0 px-3 md:px-2.5 py-2 md:py-1.5 text-sm md:text-xs rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                                          >
                                            <option value="">Choose vendor</option>
                                            {vendorChoices.map((v) => (
                                              <option key={v.id} value={v.id}>
                                                {v.name} ({v.days}d)
                                              </option>
                                            ))}
                                          </select>
                                          <input
                                            type="number"
                                            min="1"
                                            inputMode="numeric"
                                            value={rowForm.orderQty}
                                            onChange={(e) =>
                                              setRowForms((prev) => ({
                                                ...prev,
                                                [fieldKey]: { ...rowForm, orderQty: e.target.value },
                                              }))
                                            }
                                            placeholder="PO Qty"
                                            className="w-full sm:w-24 min-h-[42px] md:min-h-0 px-3 md:px-2.5 py-2 md:py-1.5 text-sm md:text-xs font-bold tabular-nums rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                                          />
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          {hasAvail ? (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={async () => {
                                                setBusyKey(fieldKey);
                                                try {
                                                  await savePackingCheckQty(liveItem.id, k, idx, availNum);
                                                } catch (err) {
                                                  showToast(
                                                    formatFirestoreErrorMessage(err, 'Failed to save count'),
                                                    'error'
                                                  );
                                                } finally {
                                                  setBusyKey(null);
                                                }
                                              }}
                                              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 underline disabled:opacity-60"
                                            >
                                              Save Count Only
                                            </button>
                                          ) : (
                                            <span />
                                          )}
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={async () => {
                                              const vId = rowForm.vendorId || autoVendorId;
                                              const oQty = Number(rowForm.orderQty) || 0;
                                              setBusyKey(fieldKey);
                                              try {
                                                if (hasAvail && (!hasRackCount || savedRack !== availNum)) {
                                                  await savePackingCheckQty(liveItem.id, k, idx, availNum);
                                                }
                                                await placePendingMaterialOrder(liveItem.id, k, idx, {
                                                  key: k,
                                                  label: matName,
                                                  mode: 'order',
                                                  vendorId: vId,
                                                  qty: oQty,
                                                });
                                              } catch (err) {
                                                showToast(
                                                  formatFirestoreErrorMessage(err, 'Failed to place order'),
                                                  'error'
                                                );
                                              } finally {
                                                setBusyKey(null);
                                              }
                                            }}
                                            className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold tabular-nums disabled:opacity-60"
                                          >
                                            {isBusy
                                              ? 'Ordering...'
                                              : `Order ${(Number(rowForm.orderQty) || 0).toLocaleString()} pcs`}
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <>
                                  {/* Already Ordered or Ready Row */}
                                  <div className="md:col-span-2 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                                    {hasRackCount
                                      ? `${savedRack.toLocaleString()} pcs`
                                      : m.inv
                                        ? `${rcv.toLocaleString()} pcs`
                                        : '—'}
                                  </div>
                                  <div className="md:col-span-2 text-xs tabular-nums">
                                    {m.inv ? (
                                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                        Own Stock ✓
                                      </span>
                                    ) : pnd === 0 ? (
                                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                        Received ✓
                                      </span>
                                    ) : (
                                      <span
                                        className={`font-semibold ${
                                          late ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'
                                        }`}
                                      >
                                        Pending {pnd.toLocaleString()}
                                      </span>
                                    )}
                                  </div>
                                  <div className="md:col-span-4 space-y-1.5">
                                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                      {m.vendor}
                                      {!m.inv && (
                                        <span className="font-normal text-slate-500 ml-1.5 tabular-nums">
                                          · Ordered {m.qty.toLocaleString()} · Rcv {rcv.toLocaleString()}
                                          {getReceiptNote(m)}
                                        </span>
                                      )}
                                    </div>
                                    {!m.inv && (
                                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                        <div
                                          className={`h-full ${
                                            pnd === 0 ? 'bg-emerald-600' : late ? 'bg-red-600' : 'bg-sky-600'
                                          }`}
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                    )}
                                    {!m.inv && active && can('material') && pnd > 0 && (
                                      <div className="flex items-center gap-1.5 pt-0.5">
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
                                          className="w-28 px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                                        />
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={async () => {
                                            const q = Number(receiptInputs[fieldKey]) || 0;
                                            if (!(q > 0)) return;
                                            setBusyKey(fieldKey);
                                            try {
                                              await recordMaterialReceipt(liveItem.id, k, idx, q);
                                              setReceiptInputs((prev) => ({ ...prev, [fieldKey]: '' }));
                                            } catch (err) {
                                              showToast(
                                                formatFirestoreErrorMessage(err, 'Could not save receipt'),
                                                'error'
                                              );
                                            } finally {
                                              setBusyKey(null);
                                            }
                                          }}
                                          className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                                        >
                                          Save
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </>
                              )}

                              {/* Delete Button */}
                              <div className="md:col-span-1 flex md:justify-end">
                                {active && canManageMats && (
                                  isDeleting ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={async () => {
                                          setBusyKey(fieldKey);
                                          try {
                                            await removeMaterialFromItem(liveItem.id, k, idx);
                                            setConfirmDeleteKey(null);
                                          } catch (err) {
                                            showToast(
                                              formatFirestoreErrorMessage(err, 'Could not delete item'),
                                              'error'
                                            );
                                          } finally {
                                            setBusyKey(null);
                                          }
                                        }}
                                        className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold"
                                      >
                                        Yes
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(null)}
                                        className="px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[10px]"
                                      >
                                        No
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (m.pendingOrder) {
                                          setBusyKey(fieldKey);
                                          try {
                                            await removeMaterialFromItem(liveItem.id, k, idx);
                                          } catch (err) {
                                            showToast(
                                              formatFirestoreErrorMessage(err, 'Could not remove item'),
                                              'error'
                                            );
                                          } finally {
                                            setBusyKey(null);
                                          }
                                        } else {
                                          setConfirmDeleteKey(fieldKey);
                                        }
                                      }}
                                      title={`Delete ${matName}`}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Quick Add Any Packing Material Bar */}
              {active && canManageMats && (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300 mr-1">
                    Add Packing Material:
                  </span>
                  {missingMatTypes.map((mt) => (
                    <button
                      key={mt.key}
                      type="button"
                      disabled={addingKey === mt.key}
                      onClick={async () => {
                        setAddingKey(mt.key);
                        try {
                          await addPendingMaterialToItem(liveItem.id, mt.key);
                        } catch (err) {
                          showToast(
                            formatFirestoreErrorMessage(err, `Could not add ${mt.label}`),
                            'error'
                          );
                        } finally {
                          setAddingKey(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-600 hover:text-sky-700 dark:hover:text-sky-400 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {addingKey === mt.key ? 'Adding...' : mt.label}
                    </button>
                  ))}

                  {!showNewMatInput ? (
                    <button
                      type="button"
                      onClick={() => setShowNewMatInput(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-dashed border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-xs font-bold transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Material Name
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={newMatName}
                        onChange={(e) => setNewMatName(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!newMatName.trim() || savingNewMat) return;
                            setSavingNewMat(true);
                            try {
                              const k = await saveMaterialType({ label: newMatName.trim() });
                              await addPendingMaterialToItem(liveItem.id, k);
                              setNewMatName('');
                              setShowNewMatInput(false);
                            } catch (err) {
                              showToast(formatFirestoreErrorMessage(err, 'Could not add material'), 'error');
                            } finally {
                              setSavingNewMat(false);
                            }
                          }
                        }}
                        placeholder="e.g. Foil, Shrink, Leaflet"
                        className="w-40 px-2.5 py-1.5 text-xs rounded-lg border border-emerald-500 bg-white dark:bg-slate-950 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingNewMat || !newMatName.trim()}
                        onClick={async () => {
                          setSavingNewMat(true);
                          try {
                            const k = await saveMaterialType({ label: newMatName.trim() });
                            await addPendingMaterialToItem(liveItem.id, k);
                            setNewMatName('');
                            setShowNewMatInput(false);
                          } catch (err) {
                            showToast(formatFirestoreErrorMessage(err, 'Could not add material'), 'error');
                          } finally {
                            setSavingNewMat(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#2D8B19] text-white text-xs font-bold disabled:opacity-50"
                      >
                        {savingNewMat ? 'Adding...' : 'Add & Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewMatInput(false);
                          setNewMatName('');
                        }}
                        className="p-1.5 text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Completion Banner when all items ordered / ready */}
            {!needsCheck && liveItem.stage === 2 && (
              <div
                className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  allReady
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : 'border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200'
                }`}
              >
                <div className="flex items-center gap-2.5 text-sm font-semibold">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    {allReady
                      ? 'All packing materials are ready — you can move this item to Ready to Make.'
                      : 'All packing material orders are placed — this product is now in Waiting Material.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50"
                >
                  Done · Back to List
                </button>
              </div>
            )}
          </div>
        </article>
      </main>

      {/* Fullscreen Image Zoom Lightbox */}
      {lightboxOpen && designPhoto && (
        <div
          className="fixed inset-0 z-70 bg-black/90 flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute top-4 right-4 p-2 rounded-lg bg-white/10 text-white hover:bg-white/20"
            aria-label="Close image"
          >
            <X className="w-6 h-6" />
          </button>
          <div className="text-sm font-semibold text-white">{liveItem.product}</div>
          <img
            src={designPhoto}
            alt={liveItem.product}
            className="max-w-full max-h-[85vh] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
