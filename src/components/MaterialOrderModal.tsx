import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardCheck, ImagePlus, X } from 'lucide-react';
import { MaterialChoiceInput, useFactory } from '../context/FactoryContext';
import { MATERIAL_TYPES, MaterialKey, OrderItem, StockMaterialType } from '../types/factory';
import {
  DAY_MS,
  compressImageFile,
  formatShortDate,
  getDesignDelayDays,
  isoDate,
  todayMidnightMs,
  vendorSupplies,
} from '../lib/factoryLogic';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface MatFormState {
  selected: boolean;
  mode: 'order' | 'inv' | 'later';
  vendorId: string;
  qty: string;
  invAvailable: string;
}

interface InlineStockCheckState {
  open: boolean;
  physicalQty: string;
  note: string;
  saving: boolean;
}

export function MaterialOrderModal({
  item,
  onClose,
}: {
  item: OrderItem | null;
  onClose: () => void;
}) {
  const {
    vendors,
    products,
    orders,
    getOrderType,
    getProductPackingStock,
    reconcilePackingStock,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    moveToAwaitingMaterials,
    showToast,
  } = useFactory();

  const [designPhoto, setDesignPhoto] = useState('');
  const [sampleRefPhoto, setSampleRefPhoto] = useState('');
  const [photoChanged, setPhotoChanged] = useState(false);
  const [delayReason, setDelayReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [matState, setMatState] = useState<Record<MaterialKey, MatFormState>>({
    l: { selected: true, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
    o: { selected: true, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
    s: { selected: false, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
    t: { selected: false, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
    b: { selected: false, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
    c: { selected: false, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
    j: { selected: false, mode: 'order', vendorId: '', qty: '', invAvailable: '' },
  });

  const [stockCheck, setStockCheck] = useState<Record<StockMaterialType, InlineStockCheckState>>({
    l: { open: false, physicalQty: '', note: '', saving: false },
    o: { open: false, physicalQty: '', note: '', saving: false },
  });

  const productStock = item ? getProductPackingStock(item.product) : undefined;

  useEffect(() => {
    if (!item) return;
    setError('');
    setPhotoChanged(false);
    setDelayReason(item.delayWhy || '');

    const currentStock = getProductPackingStock(item.product);
    setStockCheck({
      l: {
        open: false,
        physicalQty: currentStock ? String(currentStock.labelStock) : '',
        note: '',
        saving: false,
      },
      o: {
        open: false,
        physicalQty: currentStock ? String(currentStock.outerStock) : '',
        note: '',
        saving: false,
      },
    });

    // Pre-select packing materials from item.mat (for repeat orders) or Product Master
    const prod = products.find((p) => p.name.toLowerCase() === item.product.toLowerCase());
    const existingKeys = item.mat ? (Object.keys(item.mat) as MaterialKey[]) : [];
    const savedList = (prod?.pk || 'Label, Outer')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const qtyStr = String(item.qty);
    const buildMatRow = (key: MaterialKey, labelName: string): MatFormState => {
      const existing = item.mat?.[key]?.[0];
      const selected = existingKeys.length
        ? existingKeys.includes(key)
        : savedList.includes(labelName.toLowerCase());
      const defaultInv =
        key === 'l' && currentStock && currentStock.labelStock > 0
          ? String(currentStock.labelStock)
          : key === 'o' && currentStock && currentStock.outerStock > 0
            ? String(currentStock.outerStock)
            : '';

      if (existing && !existing.pendingOrder) {
        if (existing.inv) {
          return {
            selected,
            mode: 'inv',
            vendorId: '',
            qty: qtyStr,
            invAvailable: String(existing.rc?.[0]?.q || existing.qty || item.qty),
          };
        }
        return {
          selected,
          mode: 'order',
          vendorId: existing.vid || '',
          qty: String(existing.qty || item.qty),
          invAvailable: defaultInv,
        };
      }
      return {
        selected,
        mode: 'order',
        vendorId: '',
        qty: qtyStr,
        invAvailable: defaultInv,
      };
    };

    setMatState({
      l: buildMatRow('l', 'label'),
      o: buildMatRow('o', 'outer'),
      s: buildMatRow('s', 'sleeve'),
      t: buildMatRow('t', 'tube'),
      b: buildMatRow('b', 'bottle'),
      c: buildMatRow('c', 'cap'),
      j: buildMatRow('j', 'jar'),
    });

    // Load finalized design artwork from this item or an earlier finalized order of the same product (keep sample refPhoto separate)
    let cancelled = false;
    setDesignPhoto('');
    setSampleRefPhoto('');
    (async () => {
      const ownMedia = await fetchOrderMedia(item.id);
      if (!cancelled && ownMedia?.refPhoto) {
        setSampleRefPhoto(ownMedia.refPhoto);
      }
      if (!cancelled && ownMedia?.designPhoto) {
        setDesignPhoto(ownMedia.designPhoto);
        return;
      }
      const savedDesign = await findSavedProductDesignPhoto(item.product, item.party).catch(() => '');
      if (!cancelled && savedDesign) {
        setDesignPhoto(savedDesign);
        return;
      }
      const itemProdLower = item.product.trim().toLowerCase();
      const itemPartyLower = item.party.trim().toLowerCase();
      const candidates = orders
        .filter((o) => o.id !== item.id && o.hasPhoto && o.product.trim().toLowerCase() === itemProdLower)
        .sort((a, b) => {
          if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
          const aSameParty = a.party.trim().toLowerCase() === itemPartyLower ? 0 : 1;
          const bSameParty = b.party.trim().toLowerCase() === itemPartyLower ? 0 : 1;
          if (aSameParty !== bSameParty) return aSameParty - bSameParty;
          return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
        });

      for (const prevWithPhoto of candidates) {
        const prevMedia = await fetchOrderMedia(prevWithPhoto.id);
        if (!cancelled && prevMedia?.designPhoto) {
          setDesignPhoto(prevMedia.designPhoto);
          return;
        }
      }
      if (!cancelled) setDesignPhoto('');
    })();

    return () => {
      cancelled = true;
    };
  }, [fetchOrderMedia, findSavedProductDesignPhoto, item?.id]);

  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);

  if (!item) return null;

  const isOwnOrder = getOrderType(item) === 'own';
  const lateDays = getDesignDelayDays(item);

  const handlePhotoPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 800, 100_000, 150_000);
      setDesignPhoto(compressed);
      setPhotoChanged(true);
    } catch {
      showToast('Could not use this image. Try a smaller photo.', 'error');
    }
  };

  const handleSavePhysicalCheck = async (stockKey: StockMaterialType) => {
    const chk = stockCheck[stockKey];
    const parsed = Number(chk.physicalQty);
    if (chk.physicalQty.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      showToast('Enter a valid physical count (0 or more).', 'error');
      return;
    }
    const physicalQty = Math.round(parsed);
    setStockCheck((prev) => ({ ...prev, [stockKey]: { ...prev[stockKey], saving: true } }));
    try {
      await reconcilePackingStock({
        productName: item.product,
        type: stockKey,
        physicalQty,
        note: chk.note.trim() || `Physical check for ${item.ord}`,
        orderItemId: item.id,
      });
      setStockCheck((prev) => ({
        ...prev,
        [stockKey]: { open: false, physicalQty: String(physicalQty), note: '', saving: false },
      }));
      setMatState((prev) => ({
        ...prev,
        [stockKey]: {
          ...prev[stockKey],
          invAvailable: String(physicalQty),
        },
      }));
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to save physical count'), 'error');
      setStockCheck((prev) => ({ ...prev, [stockKey]: { ...prev[stockKey], saving: false } }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!designPhoto && !item.hasPhoto) {
      const msg = 'Final Design Artwork photo is mandatory. Please upload it before saving.';
      setError(msg);
      showToast(msg, 'error');
      return;
    }

    const chosen: MaterialChoiceInput[] = [];
    for (const { key, label } of MATERIAL_TYPES) {
      const st = matState[key];
      if (!st.selected) continue;
      chosen.push({
        key,
        label,
        mode: st.mode,
        vendorId: st.vendorId,
        qty: Number(st.qty) || 0,
        invAvailable: Number(st.invAvailable) || 0,
      });
    }

    setSubmitting(true);
    try {
      await moveToAwaitingMaterials(item.id, chosen, designPhoto, delayReason, { photoChanged });
      onClose();
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Failed to place packing material orders.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 w-full max-w-2xl h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                {(item.rep || isOwnOrder) && item.stage === 2
                  ? 'Check Inventory & Order Materials'
                  : 'Order Packing Materials'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {item.product} · {item.id} · Order qty {item.qty.toLocaleString()} pcs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Design Delay Warning if > 7 days */}
          {lateDays > 0 && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 space-y-2">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400 font-semibold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Delay Risk: Design is {lateDays} day{lateDays > 1 ? 's' : ''} late
              </div>
              <p className="text-xs text-red-700/90 dark:text-red-300">
                Design exceeded the 7-day target. Enter the reason before ordering materials:
              </p>
              <input
                type="text"
                value={delayReason}
                onChange={(e) => setDelayReason(e.target.value)}
                placeholder="Reason for design delay (required)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {(item.rep || isOwnOrder) && (
            <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 text-xs text-sky-900 dark:text-sky-200">
              <span className="font-semibold">
                {isOwnOrder ? 'Encyclo Group Order (Inventory Check & Materials):' : 'Repeat Order (Awaiting Materials):'}
              </span>{' '}
              Check <span className="font-semibold">Physical Check</span> to verify shelf stock &amp; log wastage, use{' '}
              <span className="font-semibold">Own Inventory</span>, or select{' '}
              <span className="font-semibold">Order Now</span> /{' '}
              <span className="font-semibold">Order Later</span>.
            </div>
          )}

          {/* Final Design Photo (Always Mandatory) */}
          <div
            className={`p-4 rounded-xl border space-y-2.5 ${
              designPhoto || item.hasPhoto
                ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-slate-900 dark:text-white">
                Final Design Artwork Photo *
              </label>
              <span
                className={`text-[11px] font-semibold ${
                  designPhoto || item.hasPhoto
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-800 dark:text-amber-300'
                }`}
              >
                {designPhoto
                  ? photoChanged
                    ? 'Uploaded'
                    : 'Approved artwork loaded'
                  : item.hasPhoto
                    ? 'Artwork on file'
                    : 'Required before ordering materials'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {(item.rep || isOwnOrder) && designPhoto
                ? 'Saved product design loaded automatically (stays permanent). Upload a new photo only if you want to edit/replace it.'
                : 'Production floor verifies against this approved final artwork before printing or packing.'}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-600 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                <ImagePlus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <span>{designPhoto ? 'Edit / Replace Final Design Photo' : 'Upload Final Design Artwork *'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePhotoPick(e.target.files?.[0])}
                />
              </label>
              {designPhoto && (
                <img
                  src={designPhoto}
                  alt="Final design"
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white"
                />
              )}
              {!designPhoto && sampleRefPhoto && (
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <img
                    src={sampleRefPhoto}
                    alt="Order sample reference"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 opacity-80"
                  />
                  <span>Order sample photo (upload final artwork separately)</span>
                </div>
              )}
            </div>
          </div>

          {/* Packing Material Checklist */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Packing Materials Required
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Place one material now (e.g. Label) and set others to <span className="font-semibold">Order Later</span> — no need to wait for all materials together.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {MATERIAL_TYPES.map(({ key, label }) => {
                const checked = matState[key].selected;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setMatState((prev) => ({
                        ...prev,
                        [key]: { ...prev[key], selected: !prev[key].selected },
                      }))
                    }
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                      checked
                        ? 'bg-sky-700 text-white border-sky-700 dark:bg-sky-600 dark:border-sky-600'
                        : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {checked ? `✓ ${label}` : label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Per-Material Details */}
          <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
            {MATERIAL_TYPES.map(({ key, label }) => {
              const st = matState[key];
              if (!st.selected) return null;

              const isTrackedStock = key === 'l' || key === 'o';
              const stockKey = key as StockMaterialType;
              const bookQty = isTrackedStock
                ? productStock
                  ? key === 'l'
                    ? productStock.labelStock
                    : productStock.outerStock
                  : 0
                : 0;
              const hasStockRecord = Boolean(productStock);
              const chk = isTrackedStock ? stockCheck[stockKey] : null;
              const parsedPhys = chk ? Number(chk.physicalQty) : NaN;
              const validPhys =
                Boolean(chk) && chk!.physicalQty.trim() !== '' && Number.isFinite(parsedPhys) && parsedPhys >= 0;
              const roundedPhys = validPhys ? Math.round(parsedPhys) : 0;
              const wastagePreview = hasStockRecord && validPhys ? Math.max(0, bookQty - roundedPhys) : 0;
              const excessPreview = hasStockRecord && validPhys ? Math.max(0, roundedPhys - bookQty) : 0;

              const matchingVendors = activeVendors.filter((v) => vendorSupplies(v.mat, label));
              const vendorList = matchingVendors.length ? matchingVendors : activeVendors;
              const selectedVendor = activeVendors.find((v) => v.id === st.vendorId);
              const leadDays = selectedVendor?.days || 15;
              const expectedIso = isoDate(todayMidnightMs() + leadDays * DAY_MS);

              return (
                <div key={key} className="pt-4 first:pt-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {label}
                      </span>
                      {isTrackedStock && (
                        <>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums ${
                              bookQty > 0
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {hasStockRecord
                              ? `Book Stock: ${bookQty.toLocaleString()} pcs`
                              : 'Stock: 0 (no record yet)'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setStockCheck((prev) => ({
                                ...prev,
                                [stockKey]: {
                                  ...prev[stockKey],
                                  open: !prev[stockKey].open,
                                  physicalQty: prev[stockKey].open
                                    ? prev[stockKey].physicalQty
                                    : hasStockRecord
                                      ? String(bookQty)
                                      : '',
                                },
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            {chk?.open ? 'Hide Physical Check' : 'Physical Check'}
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() =>
                          setMatState((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], mode: 'order' },
                          }))
                        }
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                          st.mode === 'order'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Order Now
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMatState((prev) => ({
                            ...prev,
                            [key]: {
                              ...prev[key],
                              mode: 'inv',
                              invAvailable:
                                prev[key].invAvailable ||
                                (isTrackedStock && bookQty > 0 ? String(bookQty) : ''),
                            },
                          }))
                        }
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                          st.mode === 'inv'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Own Inventory
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMatState((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], mode: 'later', locked: false },
                          }))
                        }
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                          st.mode === 'later'
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Order Later
                      </button>
                    </div>
                  </div>

                  {/* Inline Physical Check & Wastage Matching Box */}
                  {isTrackedStock && chk?.open && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          Physical {label} Count &amp; Wastage Match
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          System Book Stock: <strong>{bookQty.toLocaleString()} pcs</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="number"
                          min="0"
                          inputMode="numeric"
                          value={chk.physicalQty}
                          onChange={(e) =>
                            setStockCheck((prev) => ({
                              ...prev,
                              [stockKey]: { ...prev[stockKey], physicalQty: e.target.value },
                            }))
                          }
                          placeholder="Physical qty kept on shelf"
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                        />
                        <input
                          type="text"
                          value={chk.note}
                          onChange={(e) =>
                            setStockCheck((prev) => ({
                              ...prev,
                              [stockKey]: { ...prev[stockKey], note: e.target.value },
                            }))
                          }
                          placeholder="Wastage / check note (optional)"
                          className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>

                      {validPhys && (
                        <div className="text-[11px] tabular-nums">
                          {!hasStockRecord ? (
                            <span className="text-sky-700 dark:text-sky-400 font-semibold">
                              Opening {label.toLowerCase()} stock will be set to {roundedPhys.toLocaleString()} pcs.
                            </span>
                          ) : wastagePreview > 0 ? (
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              Wastage: {wastagePreview.toLocaleString()} pcs (Expected {bookQty.toLocaleString()}, Physical {roundedPhys.toLocaleString()})
                            </span>
                          ) : excessPreview > 0 ? (
                            <span className="text-sky-700 dark:text-sky-400 font-semibold">
                              +{excessPreview.toLocaleString()} pcs extra vs system stock ({bookQty.toLocaleString()} → {roundedPhys.toLocaleString()})
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Matches system book stock ({roundedPhys.toLocaleString()} pcs · 0 wastage)
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setStockCheck((prev) => ({
                              ...prev,
                              [stockKey]: { ...prev[stockKey], open: false },
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={chk.saving}
                          onClick={() => handleSavePhysicalCheck(stockKey)}
                          className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
                        >
                          {chk.saving ? 'Saving...' : 'Save Physical Count'}
                        </button>
                      </div>
                    </div>
                  )}

                  {st.mode === 'order' ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                            Vendor *
                          </label>
                          <select
                            value={st.vendorId}
                            onChange={(e) =>
                              setMatState((prev) => ({
                                ...prev,
                                [key]: { ...prev[key], vendorId: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value="">Choose vendor</option>
                            {vendorList.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.days}d)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                            Quantity to Order *
                          </label>
                          <input
                            type="number"
                            min="1"
                            inputMode="numeric"
                            value={st.qty}
                            onChange={(e) =>
                              setMatState((prev) => ({
                                ...prev,
                                [key]: { ...prev[key], qty: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                          />
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Order date: today · Expected delivery: {formatShortDate(expectedIso)} ({leadDays} days)
                      </p>
                    </div>
                  ) : st.mode === 'inv' ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs text-slate-500 dark:text-slate-400">
                          Available Inventory (needed: {item.qty.toLocaleString()} pcs) *
                        </label>
                        {isTrackedStock && bookQty > 0 && Number(st.invAvailable) !== bookQty && (
                          <button
                            type="button"
                            onClick={() =>
                              setMatState((prev) => ({
                                ...prev,
                                [key]: { ...prev[key], invAvailable: String(bookQty) },
                              }))
                            }
                            className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline tabular-nums"
                          >
                            Use Book Stock ({bookQty.toLocaleString()})
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        min="1"
                        inputMode="numeric"
                        value={st.invAvailable}
                        onChange={(e) =>
                          setMatState((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], invAvailable: e.target.value },
                          }))
                        }
                        placeholder={`At least ${item.qty.toLocaleString()}`}
                        className="w-full sm:w-64 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300">
                      Marked as <span className="font-semibold">Order Later</span> — required for production ({item.qty.toLocaleString()} pcs), you can place this vendor order anytime later without delaying today&apos;s orders.
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save & Order Materials'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

