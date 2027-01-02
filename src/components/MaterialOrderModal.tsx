import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  ImagePlus,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { MaterialChoiceInput, useFactory } from '../context/FactoryContext';
import {
  MaterialKey,
  OrderItem,
} from '../types/factory';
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
  rackQty: string;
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
    materialTypes,
    saveMaterialType,
    getProductPackingStock,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    moveToAwaitingMaterials,
    sendOrderToPackingCheck,
    showToast,
  } = useFactory();

  const [designPhoto, setDesignPhoto] = useState('');
  const [sampleRefPhoto, setSampleRefPhoto] = useState('');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState('');
  const [photoChanged, setPhotoChanged] = useState(false);
  const [delayReason, setDelayReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingToCheck, setSendingToCheck] = useState(false);
  const [error, setError] = useState('');
  const [showNewMatInput, setShowNewMatInput] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [savingNewMat, setSavingNewMat] = useState(false);

  const emptyRow: MatFormState = {
    selected: false,
    mode: 'order',
    vendorId: '',
    qty: '',
    invAvailable: '',
    rackQty: '',
  };

  const [matState, setMatState] = useState<Record<string, MatFormState>>({
    l: { ...emptyRow, selected: true },
    o: { ...emptyRow, selected: true },
  });

  const productStock = item ? getProductPackingStock(item.product) : undefined;

  useEffect(() => {
    if (!item) return;
    setError('');
    setPhotoChanged(false);
    setDelayReason(item.delayWhy || '');

    const currentStock = getProductPackingStock(item.product);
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
      const alwaysDefault = ['l', 'o', 'b', 'c'].includes(key);
      const selected = existingKeys.length
        ? existingKeys.includes(key)
        : alwaysDefault || savedList.includes(labelName.toLowerCase());

      // Pre-fill rack count from saved physical check OR existing Label/Outer stock
      const defaultRackNum =
        typeof existing?.rackQty === 'number'
          ? existing.rackQty
          : key === 'l' && currentStock && (currentStock.labelStock > 0 || currentStock.lastLabelCheckAt)
            ? currentStock.labelStock
            : key === 'o' && currentStock && (currentStock.outerStock > 0 || currentStock.lastOuterCheckAt)
              ? currentStock.outerStock
              : undefined;

      const rackQtyStr = defaultRackNum !== undefined ? String(defaultRackNum) : '';
      const autoShortfall =
        defaultRackNum !== undefined ? Math.max(0, item.qty - defaultRackNum) : item.qty;

      if (existing && !existing.pendingOrder) {
        if (existing.inv) {
          return {
            selected,
            mode: 'inv',
            vendorId: '',
            qty: qtyStr,
            invAvailable: String(existing.rc?.[0]?.q || existing.qty || item.qty),
            rackQty: rackQtyStr || String(existing.rc?.[0]?.q || existing.qty || item.qty),
          };
        }
        return {
          selected,
          mode: 'order',
          vendorId: existing.vid || '',
          qty: String(existing.qty || item.qty),
          invAvailable: defaultRackNum !== undefined ? String(defaultRackNum) : '',
          rackQty: rackQtyStr,
        };
      }

      // For items waiting for check/order: pre-select Own Inventory if enough rack stock, else Order Now with shortfall
      const hasEnoughOnRack = defaultRackNum !== undefined && defaultRackNum >= item.qty;
      return {
        selected,
        mode: existing?.pendingOrder ? 'later' : hasEnoughOnRack ? 'inv' : 'order',
        vendorId: '',
        qty: autoShortfall > 0 ? String(autoShortfall) : qtyStr,
        invAvailable: defaultRackNum !== undefined && defaultRackNum > 0 ? String(defaultRackNum) : '',
        rackQty: rackQtyStr,
      };
    };

    const nextState: Record<string, MatFormState> = {};
    for (const mt of materialTypes) {
      nextState[mt.key] = buildMatRow(mt.key, mt.label);
    }
    for (const ek of existingKeys) {
      if (!nextState[ek]) {
        nextState[ek] = buildMatRow(ek, item.mat?.[ek]?.[0]?.type || ek);
      }
    }
    setMatState(nextState);

    // Load finalized product design artwork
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

  const lateDays = getDesignDelayDays(item);
  const selectedKeys = materialTypes.filter(({ key }) => matState[key]?.selected).map((m) => m.key);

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

  const handleRackQtyChange = (key: MaterialKey, raw: string) => {
    const trimmed = raw.trim();
    const parsed = trimmed === '' ? NaN : Number(trimmed);
    const hasNum = Number.isFinite(parsed) && parsed >= 0;
    const count = hasNum ? Math.round(parsed) : 0;
    const shortfall = hasNum ? Math.max(0, item.qty - count) : item.qty;

    setMatState((prev) => {
      const cur = prev[key] || { ...emptyRow, selected: true, qty: String(item.qty) };
      const next: MatFormState = { ...cur, rackQty: raw };
      if (hasNum) {
        if (count >= item.qty) {
          // Enough on rack! Auto-set to Own Inventory if it was pending/order
          next.invAvailable = String(count);
          if (cur.mode === 'order' && !cur.vendorId) {
            next.mode = 'inv';
          }
        } else {
          // Short! Auto-fill exact order qty
          next.invAvailable = count > 0 ? String(count) : '';
          next.qty = String(shortfall);
          if (cur.mode === 'inv') {
            next.mode = 'order';
          }
        }
      }
      return { ...prev, [key]: next };
    });
  };

  const buildRackCountsMap = () => {
    const rackCounts: Partial<Record<MaterialKey, number>> = {};
    for (const key of selectedKeys) {
      const raw = (matState[key]?.rackQty || '').trim();
      if (raw === '') continue;
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) {
        rackCounts[key] = Math.round(n);
      }
    }
    return rackCounts;
  };

  const handleSendToCheckOnly = async () => {
    setError('');
    if (!designPhoto && !item.hasPhoto) {
      const msg = 'Final Design Artwork photo is mandatory before sending to packing check.';
      setError(msg);
      showToast(msg, 'error');
      return;
    }
    if (!selectedKeys.length) {
      const msg = 'Tick at least one packing material (Label, Outer, Bottle, Cap, etc.).';
      setError(msg);
      return;
    }
    setSendingToCheck(true);
    try {
      await sendOrderToPackingCheck(item.id, selectedKeys, designPhoto, delayReason, {
        photoChanged,
        rackCounts: buildRackCountsMap(),
      });
      onClose();
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Failed to send to packing check.'));
    } finally {
      setSendingToCheck(false);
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
    for (const { key, label } of materialTypes) {
      const st = matState[key];
      if (!st?.selected) continue;
      const rawRack = st.rackQty.trim();
      const rackNum =
        rawRack !== '' && Number.isFinite(Number(rawRack)) && Number(rawRack) >= 0
          ? Math.round(Number(rawRack))
          : undefined;
      const matchingVendors = activeVendors.filter((v) => vendorSupplies(v.mat, label));
      const vendorList = matchingVendors.length ? matchingVendors : activeVendors;
      const resolvedVendorId = st.vendorId || (vendorList.length === 1 ? vendorList[0].id : '');
      chosen.push({
        key,
        label,
        mode: st.mode,
        vendorId: resolvedVendorId,
        qty: Number(st.qty) || 0,
        invAvailable: Number(st.invAvailable) || 0,
        ...(rackNum !== undefined ? { rackQty: rackNum } : {}),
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
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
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
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                Packing Check &amp; Material Order
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {item.product} · {item.id} · Order Qty:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {item.qty.toLocaleString()} pcs
                </strong>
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Design Delay Warning if > 7 days */}
          {lateDays > 0 && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 space-y-2">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400 font-semibold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Delay Risk: Design is {lateDays} day{lateDays > 1 ? 's' : ''} late
              </div>
              <input
                type="text"
                value={delayReason}
                onChange={(e) => setDelayReason(e.target.value)}
                placeholder="Reason for design delay (required)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {/* Final Design Artwork Photo (Always Mandatory) */}
          <div
            className={`p-3.5 rounded-xl border space-y-2 ${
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
                    ? 'Updated'
                    : 'Saved artwork loaded'
                  : item.hasPhoto
                    ? 'On file'
                    : 'Mandatory'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-600 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                <ImagePlus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <span>{designPhoto ? 'Edit / Replace Photo' : 'Upload Artwork Photo *'}</span>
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
                  onClick={() => {
                    setLightboxSrc(designPhoto);
                    setLightboxTitle('Final Design Artwork');
                  }}
                  className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white cursor-zoom-in"
                />
              )}
              {!designPhoto && sampleRefPhoto && (
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <img
                    src={sampleRefPhoto}
                    alt="Sample reference"
                    className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 opacity-80"
                  />
                  <span>Sample reference</span>
                </div>
              )}
            </div>
          </div>

          {/* Step 1: Select Materials */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              1. Is Product Me Kya-Kya Lagega?
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              {materialTypes.map(({ key, label }) => {
                const checked = Boolean(matState[key]?.selected);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setMatState((prev) => {
                        const cur = prev[key] || { ...emptyRow, qty: String(item.qty) };
                        return {
                          ...prev,
                          [key]: { ...cur, selected: !cur.selected },
                        };
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      checked
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-600 dark:border-sky-600'
                        : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {checked ? `✓ ${label}` : label}
                  </button>
                );
              })}

              {!showNewMatInput ? (
                <button
                  type="button"
                  onClick={() => setShowNewMatInput(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-dashed border-emerald-500 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Name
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
                          setMatState((prev) => ({
                            ...prev,
                            [k]: { ...(prev[k] || { ...emptyRow, qty: String(item.qty) }), selected: true },
                          }));
                          setNewMatName('');
                          setShowNewMatInput(false);
                        } catch (err) {
                          showToast(formatFirestoreErrorMessage(err, 'Could not add material name'), 'error');
                        } finally {
                          setSavingNewMat(false);
                        }
                      }
                    }}
                    placeholder="e.g. Foil, Dropper"
                    className="w-36 px-2.5 py-1.5 text-xs rounded-lg border border-emerald-500 bg-white dark:bg-slate-950 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingNewMat || !newMatName.trim()}
                    onClick={async () => {
                      setSavingNewMat(true);
                      try {
                        const k = await saveMaterialType({ label: newMatName.trim() });
                        setMatState((prev) => ({
                          ...prev,
                          [k]: { ...(prev[k] || { ...emptyRow, qty: String(item.qty) }), selected: true },
                        }));
                        setNewMatName('');
                        setShowNewMatInput(false);
                      } catch (err) {
                        showToast(formatFirestoreErrorMessage(err, 'Could not add material name'), 'error');
                      } finally {
                        setSavingNewMat(false);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#2D8B19] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingNewMat ? '...' : 'Add'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewMatInput(false);
                      setNewMatName('');
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Direct Physical Check (Available Qty -> Auto Order Qty, Zero Extra Photos) */}
          {selectedKeys.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  2. Available Quantity Dalen — Order Qty Apne Aap Calculate Hoga
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Order Need: <strong>{item.qty.toLocaleString()} pcs</strong>
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {materialTypes.filter(({ key }) => matState[key]?.selected).map(({ key, label }) => {
                  const st = matState[key] || { ...emptyRow, selected: true, qty: String(item.qty) };
                  const trimmedRack = st.rackQty.trim();
                  const parsedRack = trimmedRack === '' ? NaN : Number(trimmedRack);
                  const hasCount = Number.isFinite(parsedRack) && parsedRack >= 0;
                  const countVal = hasCount ? Math.round(parsedRack) : 0;
                  const shortfall = hasCount ? Math.max(0, item.qty - countVal) : 0;
                  const isReady = hasCount && shortfall === 0;
                  const isStockedType = key === 'l' || key === 'o';
                  const sysStock =
                    isStockedType && productStock
                      ? key === 'l'
                        ? productStock.labelStock
                        : productStock.outerStock
                      : undefined;

                  return (
                    <div
                      key={key}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Required: <strong>{item.qty.toLocaleString()} pcs</strong>
                          {isStockedType && sysStock !== undefined
                            ? ` · Last stock record: ${sysStock.toLocaleString()} pcs`
                            : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 sm:shrink-0">
                        <div className="w-36">
                          <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                            Available Qty
                          </label>
                          <input
                            type="number"
                            min="0"
                            inputMode="numeric"
                            value={st.rackQty}
                            onChange={(e) => handleRackQtyChange(key, e.target.value)}
                            placeholder="Enter qty"
                            className="w-full px-3 py-2 text-sm font-bold tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                          />
                        </div>

                        <div className="w-40 text-right">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
                            Auto Order Qty
                          </div>
                          {!hasCount ? (
                            <div className="text-xs font-medium text-slate-400">
                              Available qty dalen
                            </div>
                          ) : isReady ? (
                            <div className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Ready ✓ (0 order)
                            </div>
                          ) : (
                            <div>
                              <div className="text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">
                                Order {shortfall.toLocaleString()} pcs
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setMatState((prev) => ({
                                    ...prev,
                                    [key]: {
                                      ...prev[key],
                                      mode: 'order',
                                      qty: String(shortfall),
                                    },
                                  }))
                                }
                                className="text-[10px] font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                              >
                                Fill PO Qty ↓
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 3: Action / Vendor PO Details */}
          <div className="space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              3. Order Place Karein (Ya &ldquo;Send to Material Check&rdquo; Se Baad Me Karein)
            </div>

            <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              {materialTypes.filter(({ key }) => matState[key]?.selected).map(({ key, label }) => {
                const st = matState[key] || emptyRow;
                const matchingVendors = activeVendors.filter((v) => vendorSupplies(v.mat, label));
                const vendorList = matchingVendors.length ? matchingVendors : activeVendors;
                const selectedVendor = activeVendors.find((v) => v.id === st.vendorId);
                const leadDays = selectedVendor?.days || 15;
                const expectedIso = isoDate(todayMidnightMs() + leadDays * DAY_MS);

                const trimmedRack = st.rackQty.trim();
                const parsedRack = trimmedRack === '' ? NaN : Number(trimmedRack);
                const hasCount = Number.isFinite(parsedRack) && parsedRack >= 0;
                const shortfall = hasCount ? Math.max(0, item.qty - Math.round(parsedRack)) : 0;

                return (
                  <div key={key} className="pt-3 first:pt-0 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {label}
                      </span>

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
                                invAvailable: prev[key].invAvailable || prev[key].rackQty || '',
                              },
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                            st.mode === 'inv'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Ready (Own Stock)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMatState((prev) => ({
                              ...prev,
                              [key]: { ...prev[key], mode: 'later' },
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                            st.mode === 'later'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Later / Check
                        </button>
                      </div>
                    </div>

                    {st.mode === 'order' ? (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <select
                            value={st.vendorId || (vendorList.length === 1 ? vendorList[0].id : '')}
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
                          <div className="relative">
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
                              placeholder="Qty to order"
                              className="w-full px-3 py-2 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                            />
                            {hasCount && shortfall > 0 && Number(st.qty) !== shortfall && (
                              <button
                                type="button"
                                onClick={() =>
                                  setMatState((prev) => ({
                                    ...prev,
                                    [key]: { ...prev[key], qty: String(shortfall) },
                                  }))
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline"
                              >
                                Use {shortfall.toLocaleString()}
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Expected delivery: {formatShortDate(expectedIso)} ({leadDays} days)
                        </p>
                      </div>
                    ) : st.mode === 'inv' ? (
                      <div className="flex flex-wrap items-center gap-3">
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
                          className="w-48 px-3 py-2 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                        />
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Needed: {item.qty.toLocaleString()} pcs
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 rounded-lg px-3 py-2">
                        Designing se nikal kar <strong>Packing Check</strong> list me chala jaega — count &amp; PO baad me easily dal sakte hain.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={sendingToCheck || submitting}
              onClick={() => void handleSendToCheckOnly()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-semibold disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingToCheck
                ? 'Sending...'
                : item.stage <= 1
                  ? 'Send to Material Check'
                  : 'Save Counts Only'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || sendingToCheck}
                className="px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save & Order Materials'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Photo Zoom Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-70 bg-slate-950/85 flex items-center justify-center p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <div className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {lightboxTitle}
              </span>
              <button
                type="button"
                onClick={() => setLightboxSrc(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxSrc}
              alt={lightboxTitle}
              className="w-full max-h-[75vh] object-contain bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
