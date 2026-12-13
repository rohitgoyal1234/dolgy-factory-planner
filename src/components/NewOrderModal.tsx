import { useMemo, useState } from 'react';
import { ImagePlus, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { NewOrderItemInput, useFactory } from '../context/FactoryContext';
import { DAY_MS, compressImageFile, formatINR, isoDate, todayMidnightMs, toTitleCase } from '../lib/factoryLogic';

interface DraftItem {
  key: number;
  productName: string;
  sec: string;
  qty: string;
  rate: string;
  mrp: string;
  pack: string;
  dispatchDate: string;
  refPhoto: string;
}

export function NewOrderModal({
  open,
  onClose,
  onOrderCreated,
}: {
  open: boolean;
  onClose: () => void;
  onOrderCreated: (ordId: string) => void;
}) {
  const {
    parties,
    products,
    orders,
    activeSectionNames,
    canViewValues,
    createOrder,
    quickAddParty,
    showToast,
  } = useFactory();

  const defaultDispatch = useMemo(() => isoDate(todayMidnightMs() + 45 * DAY_MS), []);
  const [partyInput, setPartyInput] = useState('');
  const [masterDate, setMasterDate] = useState(defaultDispatch);
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [qpName, setQpName] = useState('');
  const [qpMobile, setQpMobile] = useState('');
  const [qpCity, setQpCity] = useState('');
  const [qpSaving, setQpSaving] = useState(false);

  const [counter, setCounter] = useState(1);
  const [items, setItems] = useState<DraftItem[]>([
    {
      key: 1,
      productName: '',
      sec: activeSectionNames[0] || 'Syrup',
      qty: '',
      rate: '',
      mrp: '',
      pack: '',
      dispatchDate: defaultDispatch,
      refPhoto: '',
    },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const activeParties = useMemo(() => parties.filter((p) => p.active), [parties]);
  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const prevPartyProducts = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      set.add(`${o.party}||${o.product}`.toLowerCase());
    }
    return set;
  }, [orders]);

  if (!open) return null;

  const handleMasterDateChange = (nextDate: string) => {
    setMasterDate(nextDate);
    setItems((prev) => prev.map((it) => ({ ...it, dispatchDate: nextDate })));
  };

  const addItemRow = () => {
    const nextKey = counter + 1;
    setCounter(nextKey);
    setItems((prev) => [
      ...prev,
      {
        key: nextKey,
        productName: '',
        sec: activeSectionNames[0] || 'Syrup',
        qty: '',
        rate: '',
        mrp: '',
        pack: '',
        dispatchDate: masterDate,
        refPhoto: '',
      },
    ]);
  };

  const removeItemRow = (key: number) => {
    if (items.length <= 1) {
      showToast('An order needs at least one item.', 'info');
      return;
    }
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const updateItemField = (key: number, field: keyof DraftItem, val: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        const nextVal = field === 'productName' || field === 'pack' ? toTitleCase(val) : val;
        const updated = { ...it, [field]: nextVal };

        if (field === 'productName') {
          const matched = activeProducts.find(
            (p) => p.name.toLowerCase() === nextVal.trim().toLowerCase()
          );
          if (matched) {
            if (activeSectionNames.includes(matched.sec)) updated.sec = matched.sec;
            const packText = [matched.pack, matched.cont].filter(Boolean).join(' ');
            if (packText && !updated.pack) updated.pack = packText;
            if (matched.mrp && !updated.mrp) updated.mrp = String(matched.mrp);
            if (matched.rate && !updated.rate) updated.rate = String(matched.rate);
          }
        }
        return updated;
      })
    );
  };

  const handlePhotoUpload = async (key: number, file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 600, 60_000, 95_000);
      setItems((prev) => prev.map((it) => (it.key === key ? { ...it, refPhoto: compressed } : it)));
    } catch {
      showToast('Could not process this image. Please try another photo.', 'error');
    }
  };

  const handleSaveQuickParty = async () => {
    setError('');
    if (!qpName.trim()) {
      setError('Enter the new party name.');
      return;
    }
    setQpSaving(true);
    try {
      await quickAddParty(qpName, qpMobile, qpCity);
      setPartyInput(qpName.trim());
      setQpName('');
      setQpMobile('');
      setQpCity('');
      setShowQuickParty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save party.');
    } finally {
      setQpSaving(false);
    }
  };

  const totalOrderValue = items.reduce(
    (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.rate) || 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const parsed: NewOrderItemInput[] = items.map((it) => ({
        productName: it.productName.trim(),
        sec: it.sec,
        qty: Number(it.qty) || 0,
        rate: Number(it.rate) || 0,
        mrp: Number(it.mrp) || 0,
        pack: it.pack.trim(),
        dispatchDate: it.dispatchDate || masterDate,
        refPhoto: it.refPhoto,
      }));
      const ordId = await createOrder(partyInput, masterDate, parsed);
      onClose();
      onOrderCreated(ordId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Create New Order</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select party, dispatch date, and add one or more products
            </p>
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Step 1: Party & Dispatch */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  1. Party / Customer
                </label>
                <button
                  type="button"
                  onClick={() => setShowQuickParty((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {showQuickParty ? 'Cancel new party' : 'Quick add party'}
                </button>
              </div>
              <input
                type="text"
                list="order-party-list"
                value={partyInput}
                onChange={(e) => setPartyInput(toTitleCase(e.target.value))}
                placeholder="Type to search party..."
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none"
              />
              <datalist id="order-party-list">
                {activeParties.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                2. Order Dispatch Date
              </label>
              <input
                type="date"
                value={masterDate}
                onChange={(e) => handleMasterDateChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          {showQuickParty && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Add New Party to Master
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="Party name *"
                  value={qpName}
                  onChange={(e) => setQpName(toTitleCase(e.target.value))}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Mobile (optional)"
                  value={qpMobile}
                  onChange={(e) => setQpMobile(e.target.value)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  placeholder="City (optional)"
                  value={qpCity}
                  onChange={(e) => setQpCity(toTitleCase(e.target.value))}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <button
                type="button"
                disabled={qpSaving}
                onClick={handleSaveQuickParty}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                {qpSaving ? 'Saving...' : 'Save & Select Party'}
              </button>
            </div>
          )}

          {/* Step 3: Items */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                3. Order Items ({items.length})
              </h3>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Another Item
              </button>
            </div>

            <datalist id="order-product-list">
              {activeProducts.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>

            <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((it, idx) => {
                const isRepeat =
                  partyInput.trim() &&
                  it.productName.trim() &&
                  prevPartyProducts.has(
                    `${partyInput.trim()}||${it.productName.trim()}`.toLowerCase()
                  );
                const lineVal = (Number(it.qty) || 0) * (Number(it.rate) || 0);

                return (
                  <div key={it.key} className="pt-4 first:pt-0 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Item {idx + 1}
                        {canViewValues && lineVal > 0 && (
                          <span className="ml-2 text-slate-900 dark:text-white font-mono-num">
                            · {formatINR(lineVal, true)}
                          </span>
                        )}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItemRow(it.key)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>

                    {isRepeat && (
                      <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-medium text-amber-800 dark:text-amber-300">
                        Repeat item detected for {partyInput} — artwork design is already completed. Only packing material order will be required.
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="sm:col-span-2 lg:col-span-1">
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Product Name *
                        </label>
                        <input
                          type="text"
                          list="order-product-list"
                          value={it.productName}
                          onChange={(e) => updateItemField(it.key, 'productName', e.target.value)}
                          placeholder="Type or select product"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Section *
                        </label>
                        <select
                          value={it.sec}
                          onChange={(e) => updateItemField(it.key, 'sec', e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          {activeSectionNames.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Quantity (pcs) *
                        </label>
                        <input
                          type="number"
                          min="1"
                          inputMode="numeric"
                          value={it.qty}
                          onChange={(e) => updateItemField(it.key, 'qty', e.target.value)}
                          placeholder="e.g. 5000"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Rate (₹ / pc) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={it.rate}
                          onChange={(e) => updateItemField(it.key, 'rate', e.target.value)}
                          placeholder="e.g. 28"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          MRP (₹, optional)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={it.mrp}
                          onChange={(e) => updateItemField(it.key, 'mrp', e.target.value)}
                          placeholder="e.g. 120"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Packing Size (optional)
                        </label>
                        <input
                          type="text"
                          value={it.pack}
                          onChange={(e) => updateItemField(it.key, 'pack', e.target.value)}
                          placeholder="e.g. 100ml Bottle"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>
                    </div>

                    {/* Sample photo upload */}
                    <div className="flex items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-600 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                        <ImagePlus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                        <span>{it.refPhoto ? 'Change sample photo' : 'Upload sample photo (required) *'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handlePhotoUpload(it.key, e.target.files?.[0])}
                        />
                      </label>
                      {it.refPhoto && (
                        <img
                          src={it.refPhoto}
                          alt="Sample preview"
                          className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                        />
                      )}
                    </div>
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

          {/* Footer */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
              {canViewValues
                ? `Total Order Value: ${formatINR(totalOrderValue, true)} · ${items.length} item(s)`
                : `${items.length} item(s) in order`}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Saving Order...' : 'Save Order'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
