import { useEffect, useMemo, useState } from 'react';
import { Edit3, Save, X } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { CompanyType, MaterialKey, OrderItem, STAGES } from '../types/factory';
import { formatShortDate, isActiveItem } from '../lib/factoryLogic';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function ModifyOrderModal({
  item,
  open,
  onClose,
}: {
  item: OrderItem | null;
  open: boolean;
  onClose: () => void;
}) {
  const {
    orders,
    parties,
    products,
    activeSectionNames,
    can,
    canViewValues,
    getOrderType,
    updateOrderDetails,
    showToast,
  } = useFactory();

  const [party, setParty] = useState('');
  const [brand, setBrand] = useState('');
  const [companyType, setCompanyType] = useState<CompanyType>('third_party');
  const [rep, setRep] = useState(false);
  const [product, setProduct] = useState('');
  const [sec, setSec] = useState('');
  const [qty, setQty] = useState('');
  const [batchQty, setBatchQty] = useState('');
  const [finalQty, setFinalQty] = useState('');
  const [mrp, setMrp] = useState('');
  const [rate, setRate] = useState('');
  const [pack, setPack] = useState('');
  const [dispatchDate, setDispatchDate] = useState('');
  const [transportName, setTransportName] = useState('');
  const [lrNo, setLrNo] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [dispatchNote, setDispatchNote] = useState('');
  const [reason, setReason] = useState('');
  const [applyDateToOrder, setApplyDateToOrder] = useState(false);
  const [applyPartyToOrder, setApplyPartyToOrder] = useState(false);
  const [syncMaterialQty, setSyncMaterialQty] = useState(true);
  const [saving, setSaving] = useState(false);

  const liveItem = item ? orders.find((o) => o.id === item.id) || item : null;

  useEffect(() => {
    if (!open || !liveItem) return;
    setParty(liveItem.party || '');
    setBrand(liveItem.brand || '');
    setCompanyType(getOrderType(liveItem));
    setRep(Boolean(liveItem.rep));
    setProduct(liveItem.product || '');
    setSec(liveItem.sec || '');
    setQty(String(liveItem.qty || ''));
    setBatchQty(
      liveItem.batchQty && liveItem.batchQty > 0 && liveItem.batchQty !== liveItem.qty
        ? String(liveItem.batchQty)
        : ''
    );
    setFinalQty(liveItem.finalQty && liveItem.finalQty > 0 ? String(liveItem.finalQty) : '');
    setMrp(liveItem.mrp ? String(liveItem.mrp) : '');
    setRate(liveItem.rate ? String(liveItem.rate) : '');
    setPack(liveItem.pack || '');
    setDispatchDate(liveItem.d || '');
    setTransportName(liveItem.transportName || '');
    setLrNo(liveItem.lrNo || '');
    setInvoiceNo(liveItem.invoiceNo || '');
    setDispatchNote(liveItem.dispatchNote || '');
    setReason('');
    setApplyDateToOrder(false);
    setApplyPartyToOrder(false);
    setSyncMaterialQty(true);
    setSaving(false);
  }, [open, liveItem?.id]);

  const activePartyNames = useMemo(
    () =>
      [...new Set([...parties.filter((p) => p.active).map((p) => p.name), ...(liveItem ? [liveItem.party] : [])])].sort(),
    [parties, liveItem]
  );

  const activeProductNames = useMemo(
    () =>
      [...new Set([...products.filter((p) => p.active).map((p) => p.name), ...(liveItem ? [liveItem.product] : [])])].sort(),
    [products, liveItem]
  );

  const sectionOptions = useMemo(
    () => [...new Set([...activeSectionNames, ...(liveItem?.sec ? [liveItem.sec] : [])])],
    [activeSectionNames, liveItem]
  );

  const activeSiblingsCount = useMemo(() => {
    if (!liveItem) return 0;
    return orders.filter((x) => x.ord === liveItem.ord && isActiveItem(x)).length;
  }, [orders, liveItem]);

  const isAdmin = can('admin');

  const changedLabels = useMemo(() => {
    if (!liveItem) return [];
    const list: string[] = [];
    if (party.trim() !== liveItem.party) list.push('Party');
    if (brand.trim() !== (liveItem.brand || '')) list.push('Brand');
    if (companyType !== getOrderType(liveItem)) list.push('Company Type');
    if (rep !== Boolean(liveItem.rep)) list.push('Order Type');
    if (product.trim() !== liveItem.product) list.push('Product Name');
    if (sec !== liveItem.sec) list.push('Section');
    if (Math.round(Number(qty) || 0) !== liveItem.qty) list.push('Quantity');
    const bVal = batchQty.trim() === '' ? null : Math.round(Number(batchQty) || 0);
    const prevBatch =
      liveItem.batchQty && liveItem.batchQty > 0 && liveItem.batchQty !== liveItem.qty
        ? liveItem.batchQty
        : null;
    if (bVal !== prevBatch) list.push('Batch Qty');
    if (liveItem.stage >= 5 && isAdmin) {
      const fVal = finalQty.trim() === '' ? null : Math.round(Number(finalQty) || 0);
      if (fVal !== (liveItem.finalQty ?? null)) list.push('Final Qty');
    }
    if (canViewValues) {
      if ((Number(mrp) || 0) !== (liveItem.mrp || 0)) list.push('MRP');
      if ((Number(rate) || 0) !== (liveItem.rate || 0)) list.push('Rate');
    }
    if (pack.trim() !== (liveItem.pack || '')) list.push('Packing');
    if (dispatchDate !== liveItem.d) list.push('Dispatch Date');
    if (liveItem.stage >= 5) {
      if (transportName.trim() !== (liveItem.transportName || '')) list.push('Transport');
      if (lrNo.trim() !== (liveItem.lrNo || '')) list.push('LR / Bilti No');
      if (invoiceNo.trim() !== (liveItem.invoiceNo || '')) list.push('Invoice No');
      if (dispatchNote.trim() !== (liveItem.dispatchNote || '')) list.push('Dispatch Note');
    }
    return list;
  }, [
    liveItem,
    party,
    brand,
    companyType,
    getOrderType,
    rep,
    product,
    sec,
    qty,
    batchQty,
    finalQty,
    isAdmin,
    canViewValues,
    mrp,
    rate,
    pack,
    dispatchDate,
    transportName,
    lrNo,
    invoiceNo,
    dispatchNote,
  ]);

  if (!open || !liveItem) return null;

  const canModify = !liveItem.cancel && (isAdmin || (can('order') && liveItem.stage < 6));
  const parsedQty = Math.round(Number(qty) || 0);
  const qtyIsChanged = parsedQty > 0 && parsedQty !== liveItem.qty;
  const parsedBatchVal = batchQty.trim() === '' ? null : Math.round(Number(batchQty) || 0);
  const effBatchPreview = parsedBatchVal && parsedBatchVal > 0 ? parsedBatchVal : parsedQty;
  const parsedFinalVal = finalQty.trim() === '' ? null : Math.round(Number(finalQty) || 0);
  const wastagePreview =
    liveItem.stage >= 5 && parsedFinalVal && parsedFinalVal > 0 && effBatchPreview > 0
      ? Math.max(0, effBatchPreview - parsedFinalVal)
      : null;

  const matSyncSummary = (() => {
    const mat = liveItem.mat;
    if (!mat) return { total: 0, pendingCount: 0, syncableCount: 0, receivedLockedCount: 0, hasStaleMatReq: false };
    let total = 0;
    let pendingCount = 0;
    let syncableCount = 0;
    let receivedLockedCount = 0;
    let hasStaleMatReq = false;
    for (const k of Object.keys(mat) as MaterialKey[]) {
      const list = mat[k] || [];
      for (const m of list) {
        total += 1;
        if ((m.req || 0) !== liveItem.qty) {
          hasStaleMatReq = true;
        }
        if (m.pendingOrder) {
          pendingCount += 1;
          if (typeof m.rackQty === 'number') {
            const expShort = Math.max(0, liveItem.qty - m.rackQty);
            const expVendor =
              expShort === 0
                ? 'Rack ready — confirm use'
                : `Order ${expShort.toLocaleString()} pcs`;
            if (m.vendor !== expVendor) hasStaleMatReq = true;
          }
        } else if (m.inv) {
          syncableCount += 1;
          if ((m.qty || 0) !== liveItem.qty) hasStaleMatReq = true;
        } else if (list.length === 1 && !m.locked && !m.closed && (m.rc || []).length === 0) {
          syncableCount += 1;
        } else {
          receivedLockedCount += 1;
        }
      }
    }
    return { total, pendingCount, syncableCount, receivedLockedCount, hasStaleMatReq };
  })();

  const lineValue = canViewValues && parsedQty > 0 && Number(rate) > 0 ? parsedQty * Number(rate) : 0;

  const handleSelectParty = (nextPartyName: string) => {
    setParty(nextPartyName);
    const matched = parties.find((p) => p.name.trim().toLowerCase() === nextPartyName.trim().toLowerCase());
    if (matched?.companyType === 'own' || matched?.companyType === 'third_party') {
      setCompanyType(matched.companyType);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canModify) {
      showToast('You do not have permission to modify this order.', 'error');
      return;
    }
    if (!party.trim()) {
      showToast('Party / customer name is required.', 'error');
      return;
    }
    if (!product.trim()) {
      showToast('Product name is required.', 'error');
      return;
    }
    if (!parsedQty || parsedQty <= 0) {
      showToast('Enter a valid quantity greater than 0.', 'error');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dispatchDate)) {
      showToast('Select a valid dispatch date.', 'error');
      return;
    }

    setSaving(true);
    try {
      await updateOrderDetails(
        liveItem.id,
        {
          party: party.trim(),
          brand: brand.trim(),
          companyType,
          rep,
          product: product.trim(),
          sec,
          qty: parsedQty,
          batchQty: batchQty.trim() === '' ? null : Math.round(Number(batchQty) || 0),
          ...(liveItem.stage >= 5 && isAdmin
            ? { finalQty: finalQty.trim() === '' ? null : Math.round(Number(finalQty) || 0) }
            : {}),
          mrp: canViewValues ? Number(mrp) || 0 : liveItem.mrp || 0,
          rate: canViewValues ? Number(rate) || 0 : liveItem.rate || 0,
          pack: pack.trim(),
          d: dispatchDate,
          syncMaterialQty,
          ...(liveItem.stage >= 5
            ? {
                transportName: transportName.trim(),
                lrNo: lrNo.trim(),
                invoiceNo: invoiceNo.trim(),
                dispatchNote: dispatchNote.trim(),
              }
            : {}),
        },
        reason.trim(),
        applyDateToOrder,
        applyPartyToOrder
      );
      onClose();
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not modify order'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[95vh] sm:max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                Modify Order
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {liveItem.ord} · {liveItem.id} · Stage: {STAGES[liveItem.stage] || ''}
                {liveItem.trackingId ? ' · Live link auto-syncs' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Close modify order"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
            {liveItem.stage >= 6 && isAdmin && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
                This order is already <strong>Dispatched</strong>. As Admin, all changes will be recorded in Activity History.
              </div>
            )}

            {/* Section 1: Product & Party */}
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Product & Party Details
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    list="modify-product-list"
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                    placeholder="Enter product name"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  />
                  <datalist id="modify-product-list">
                    {activeProductNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Party / Customer *
                  </label>
                  <input
                    type="text"
                    required
                    list="modify-party-list"
                    value={party}
                    onChange={(e) => handleSelectParty(e.target.value)}
                    placeholder="Select or enter party"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  />
                  <datalist id="modify-party-list">
                    {activePartyNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Brand Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="e.g. Encyclo Wellness"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Section *
                  </label>
                  <select
                    value={sec}
                    onChange={(e) => setSec(e.target.value)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  >
                    {sectionOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Packing Details
                  </label>
                  <input
                    type="text"
                    value={pack}
                    onChange={(e) => setPack(e.target.value)}
                    placeholder="e.g. 200ml Bottle + Box"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Company Type
                  </label>
                  <select
                    value={companyType}
                    onChange={(e) => setCompanyType(e.target.value as CompanyType)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  >
                    <option value="third_party">Third Party</option>
                    <option value="own">Own Company</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Order Type
                  </label>
                  <select
                    value={rep ? 'repeat' : 'new'}
                    onChange={(e) => setRep(e.target.value === 'repeat')}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                  >
                    <option value="new">New Order (Design Stage)</option>
                    <option value="repeat">Repeat Order</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Section 2: Quantity, Pricing & Date */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Quantity, Pricing & Dispatch Date
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Order Qty (pcs) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    inputMode="numeric"
                    value={qty}
                    onChange={(e) => {
                      const next = e.target.value;
                      setQty(next);
                      const prevRounded = Math.round(Number(qty) || 0);
                      const bRounded = Math.round(Number(batchQty) || 0);
                      if (
                        batchQty.trim() !== '' &&
                        (bRounded === prevRounded || bRounded === liveItem.qty)
                      ) {
                        setBatchQty('');
                      }
                    }}
                    placeholder="e.g. 1000"
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm font-semibold rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Batch Qty (Optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    inputMode="numeric"
                    value={batchQty}
                    onChange={(e) => setBatchQty(e.target.value)}
                    placeholder={parsedQty > 0 ? `Same (${parsedQty.toLocaleString()})` : 'Same as Order Qty'}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums focus:border-sky-600 focus:outline-none"
                  />
                  {parsedBatchVal !== null && parsedBatchVal > 0 && parsedBatchVal !== parsedQty && (
                    <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                      <span>Override active</span>
                      <button
                        type="button"
                        onClick={() => setBatchQty('')}
                        className="font-semibold underline"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {liveItem.stage >= 5 && isAdmin && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Final Ready Qty
                    </label>
                    <input
                      type="number"
                      min="1"
                      inputMode="numeric"
                      value={finalQty}
                      onChange={(e) => setFinalQty(e.target.value)}
                      placeholder="Finished pcs"
                      className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                )}

                {canViewValues && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        MRP (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={mrp}
                        onChange={(e) => setMrp(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Rate (₹ / pc)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Dispatch Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={dispatchDate}
                    onChange={(e) => setDispatchDate(e.target.value)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              {canViewValues && lineValue > 0 && (
                <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">
                    Updated Order Value ({parsedQty.toLocaleString()} × ₹{Number(rate).toFixed(2)})
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    ₹{lineValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </strong>
                </div>
              )}

              {(qtyIsChanged || matSyncSummary.hasStaleMatReq) && (
                <div
                  className={`p-3 rounded-xl border space-y-2 text-xs ${
                    !qtyIsChanged && matSyncSummary.hasStaleMatReq
                      ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/70 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <div className="font-semibold">
                    {qtyIsChanged
                      ? `Auto-sync on Quantity Change (${liveItem.qty.toLocaleString()} → ${parsedQty.toLocaleString()} pcs):`
                      : `Packing material required qty is out of sync with Order Qty (${parsedQty.toLocaleString()} pcs) — Save to sync now.`}
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] leading-relaxed">
                    {qtyIsChanged && canViewValues && <li>Order Value &amp; Sales reports recalculate automatically.</li>}
                    {matSyncSummary.total > 0 && (
                      <li>
                        All packing material required qty updates to <strong>{parsedQty.toLocaleString()} pcs</strong>
                        {matSyncSummary.pendingCount > 0
                          ? ` (${matSyncSummary.pendingCount} pending check/PO updated).`
                          : '.'}
                      </li>
                    )}
                    {qtyIsChanged && wastagePreview !== null && (
                      <li>
                        Production wastage recalculates to <strong>{wastagePreview.toLocaleString()} pcs</strong> (Batch {effBatchPreview.toLocaleString()} − Ready {parsedFinalVal!.toLocaleString()}).
                      </li>
                    )}
                    {qtyIsChanged && liveItem.stage === 6 && (
                      <li>
                        Dispatched packing &amp; container stock will auto-adjust by the qty difference.
                      </li>
                    )}
                    {liveItem.trackingId && <li>Public tracking link updates automatically.</li>}
                    {matSyncSummary.receivedLockedCount > 0 && (
                      <li className="text-amber-800 dark:text-amber-300">
                        {matSyncSummary.receivedLockedCount} already received/locked material PO
                        {matSyncSummary.receivedLockedCount > 1 ? 's' : ''} won&apos;t change PO qty (only required qty updates).
                      </li>
                    )}
                  </ul>
                  {matSyncSummary.syncableCount > 0 && (
                    <label className="flex items-center gap-2 pt-1 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncMaterialQty}
                        onChange={(e) => setSyncMaterialQty(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#2D8B19]"
                      />
                      Also update unreceived vendor PO &amp; own-inventory qty ({matSyncSummary.syncableCount}{' '}
                      {matSyncSummary.syncableCount === 1 ? 'item' : 'items'})
                    </label>
                  )}
                </div>
              )}

              {activeSiblingsCount > 1 && (
                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyDateToOrder}
                      onChange={(e) => setApplyDateToOrder(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-sky-700"
                    />
                    Apply dispatch date ({dispatchDate ? formatShortDate(dispatchDate) : '-'}) to all {activeSiblingsCount} active items in {liveItem.ord}
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyPartyToOrder}
                      onChange={(e) => setApplyPartyToOrder(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-sky-700"
                    />
                    Apply party name ({party || '-'}) to all {activeSiblingsCount} active items in {liveItem.ord}
                  </label>
                </div>
              )}
            </div>

            {/* Section 3: Dispatch Logistics (Stage >= 5) */}
            {liveItem.stage >= 5 && (
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Dispatch Logistics (LR / Invoice)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Transport Name
                    </label>
                    <input
                      type="text"
                      value={transportName}
                      onChange={(e) => setTransportName(e.target.value)}
                      placeholder="e.g. VRL Logistics"
                      className="w-full px-3 py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      LR / Bilti No.
                    </label>
                    <input
                      type="text"
                      value={lrNo}
                      onChange={(e) => setLrNo(e.target.value)}
                      placeholder="LR number"
                      className="w-full px-3 py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Invoice No.
                    </label>
                    <input
                      type="text"
                      value={invoiceNo}
                      onChange={(e) => setInvoiceNo(e.target.value)}
                      placeholder="Invoice number"
                      className="w-full px-3 py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Vehicle / Dispatch Note
                    </label>
                    <input
                      type="text"
                      value={dispatchNote}
                      onChange={(e) => setDispatchNote(e.target.value)}
                      placeholder="Optional note"
                      className="w-full px-3 py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Section 4: Modification Reason */}
            <div className="space-y-1.5 pt-4 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Reason / Note for Modification (Optional)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Client increased qty / corrected MRP / spelling fix"
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
              />
            </div>

            {changedLabels.length > 0 && (
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-xs text-sky-900 dark:text-sky-200">
                <strong>{changedLabels.length} field{changedLabels.length > 1 ? 's' : ''} changed:</strong>{' '}
                {changedLabels.join(', ')}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-end gap-2.5 shrink-0 pb-safe">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[42px] sm:min-h-0 px-4 py-2 rounded-xl sm:rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm sm:text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                !canModify ||
                (changedLabels.length === 0 && !applyDateToOrder && !applyPartyToOrder && !matSyncSummary.hasStaleMatReq)
              }
              className="min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5 px-5 py-2 rounded-xl sm:rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-sm sm:text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              <Save className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              {saving ? 'Saving...' : !qtyIsChanged && matSyncSummary.hasStaleMatReq && changedLabels.length === 0 ? 'Sync & Save' : 'Save Modifications'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
