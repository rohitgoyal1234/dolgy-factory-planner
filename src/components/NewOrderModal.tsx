import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ImagePlus, Plus, RotateCcw, Search, Trash2, UserPlus, X } from 'lucide-react';
import { NewOrderItemInput, useFactory } from '../context/FactoryContext';
import { CompanyType, DEFAULT_DISPATCH_DAYS, ENCYCLO_COMPANIES, MaterialKey, OrderItem } from '../types/factory';
import { addDaysIso, compressImageFile, formatINR, isoDate, todayMidnightMs, toTitleCase } from '../lib/factoryLogic';
import { ProductThumb } from './ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';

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
  designPhoto: string;
  reusedDesignPhoto?: string;
  reusedRefPhoto?: string;
  loadedPhotoForProduct?: string;
  materialKeys?: MaterialKey[];
}

interface RepeatProductEntry {
  key: string;
  name: string;
  sec: string;
  party: string;
  qty: number;
  rate: number;
  mrp: number;
  pack: string;
  designPhotoOrderId: string;
  refPhotoOrderId: string;
  materialKeys: MaterialKey[];
  lastOrderedAt: number;
}

const LABEL_TO_KEY: Record<string, MaterialKey> = {
  label: 'l',
  outer: 'o',
  sleeve: 's',
  tube: 't',
  bottle: 'b',
  cap: 'c',
  jar: 'j',
};

function makeEmptyItem(key: number, defaultSec: string, dispatchDate: string): DraftItem {
  return {
    key,
    productName: '',
    sec: defaultSec,
    qty: '',
    rate: '',
    mrp: '',
    pack: '',
    dispatchDate,
    refPhoto: '',
    designPhoto: '',
  };
}

export function NewOrderModal({
  open,
  initialMode = 'new',
  prefillItem = null,
  onClose,
  onOrderCreated,
}: {
  open: boolean;
  initialMode?: 'new' | 'repeat';
  prefillItem?: OrderItem | null;
  onClose: () => void;
  onOrderCreated: (ordId: string, createdItems: OrderItem[], isRepeatMode: boolean) => void;
}) {
  const {
    parties,
    ownParties,
    thirdPartyParties,
    workspaceScope,
    ownCompanyFilter,
    getPartyType,
    products,
    orders,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
    activeSectionNames,
    canViewValues,
    createOrder,
    quickAddParty,
    fetchOrderMedia,
    findSavedProductDesignPhoto,
    showToast,
  } = useFactory();

  const todayIso = isoDate(todayMidnightMs());
  const defaultDispatch = useMemo(() => addDaysIso(todayIso, DEFAULT_DISPATCH_DAYS), [todayIso]);
  const defaultSec = activeSectionNames[0] || 'Syrup';

  const [mode, setMode] = useState<'new' | 'repeat'>(initialMode);
  const [orderFor, setOrderFor] = useState<CompanyType>(workspaceScope === 'own' ? 'own' : 'third_party');
  const [partyInput, setPartyInput] = useState('');
  const [orderDate, setOrderDate] = useState(todayIso);
  const [masterDate, setMasterDate] = useState(defaultDispatch);
  const [dispatchEditedManually, setDispatchEditedManually] = useState(false);
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [qpName, setQpName] = useState('');
  const [qpMobile, setQpMobile] = useState('');
  const [qpCity, setQpCity] = useState('');
  const [qpSaving, setQpSaving] = useState(false);

  const [repeatSearch, setRepeatSearch] = useState('');
  const [repeatDropdownOpen, setRepeatDropdownOpen] = useState(false);
  const [activeRowSearchKey, setActiveRowSearchKey] = useState<number | null>(null);
  const [autoFillSource, setAutoFillSource] = useState('');
  const [loadingPhotoRowKey, setLoadingPhotoRowKey] = useState<number | null>(null);
  const repeatBoxRef = useRef<HTMLDivElement>(null);

  const [counter, setCounter] = useState(1);
  const [items, setItems] = useState<DraftItem[]>([
    makeEmptyItem(1, defaultSec, defaultDispatch),
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const freshToday = isoDate(todayMidnightMs());
    const freshDispatch = addDaysIso(freshToday, DEFAULT_DISPATCH_DAYS);
    const defaultOrderFor: CompanyType = workspaceScope === 'own' ? 'own' : 'third_party';
    const matchedOwnFilter = ENCYCLO_COMPANIES.find(
      (c) => c.name.toLowerCase() === ownCompanyFilter.trim().toLowerCase()
    );
    if (prefillItem) {
      const preParty = prefillItem.party || '';
      const isOwnPrefill =
        prefillItem.companyType === 'own' ||
        ENCYCLO_COMPANIES.some((c) => c.name.toLowerCase() === preParty.trim().toLowerCase());
      const preSec = activeSectionNames.includes(prefillItem.sec) ? prefillItem.sec : defaultSec;
      const preKeys = prefillItem.mat ? (Object.keys(prefillItem.mat) as MaterialKey[]) : [];
      setMode('repeat');
      setOrderFor(isOwnPrefill ? 'own' : 'third_party');
      setPartyInput(preParty);
      setOrderDate(freshToday);
      setMasterDate(freshDispatch);
      setDispatchEditedManually(false);
      setShowQuickParty(false);
      setQpName('');
      setQpMobile('');
      setQpCity('');
      setRepeatSearch(prefillItem.product);
      setRepeatDropdownOpen(false);
      setActiveRowSearchKey(null);
      setAutoFillSource(`${prefillItem.product} (${prefillItem.party} · Cloned from ${prefillItem.ord})`);
      setLoadingPhotoRowKey(null);
      setCounter(1);
      setItems([
        {
          ...makeEmptyItem(1, preSec, freshDispatch),
          productName: prefillItem.product,
          sec: preSec,
          qty: String(prefillItem.qty || ''),
          rate: prefillItem.rate ? String(prefillItem.rate) : '',
          mrp: prefillItem.mrp ? String(prefillItem.mrp) : '',
          pack: prefillItem.pack || '',
          materialKeys: preKeys.length ? preKeys : undefined,
        },
      ]);
      setError('');
      return;
    }

    setMode(initialMode);
    setOrderFor(defaultOrderFor);
    setPartyInput(
      defaultOrderFor === 'own' && matchedOwnFilter && initialMode !== 'repeat'
        ? matchedOwnFilter.name
        : ''
    );
    setOrderDate(freshToday);
    setMasterDate(freshDispatch);
    setDispatchEditedManually(false);
    setShowQuickParty(false);
    setQpName('');
    setQpMobile('');
    setQpCity('');
    setRepeatSearch('');
    setRepeatDropdownOpen(false);
    setActiveRowSearchKey(null);
    setAutoFillSource('');
    setLoadingPhotoRowKey(null);
    setCounter(1);
    setItems([makeEmptyItem(1, defaultSec, freshDispatch)]);
    setError('');
  }, [open, initialMode, prefillItem, activeSectionNames, defaultSec, workspaceScope, ownCompanyFilter]);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (repeatBoxRef.current && !repeatBoxRef.current.contains(e.target as Node)) {
        setRepeatDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const activeParties = useMemo(() => parties.filter((p) => p.active), [parties]);
  const activeThirdPartyParties = useMemo(
    () => thirdPartyParties.filter((p) => p.active),
    [thirdPartyParties]
  );
  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const repeatCatalog = useMemo<RepeatProductEntry[]>(() => {
    const map = new Map<string, RepeatProductEntry>();

    // Seed from active Product Master first
    for (const p of activeProducts) {
      const k = p.name.trim().toLowerCase();
      if (!k) continue;
      const pkKeys = (p.pk || '')
        .toLowerCase()
        .split(',')
        .map((s) => LABEL_TO_KEY[s.trim()])
        .filter((mk): mk is MaterialKey => Boolean(mk));
      map.set(k, {
        key: k,
        name: p.name.trim(),
        sec: p.sec || defaultSec,
        party: '',
        qty: 0,
        rate: p.rate || 0,
        mrp: p.mrp || 0,
        pack: [p.pack, p.cont].filter(Boolean).join(' ').trim(),
        designPhotoOrderId: '',
        refPhotoOrderId: '',
        materialKeys: pkKeys,
        lastOrderedAt: 0,
      });
    }

    // Enrich with latest historical order data (non-cancelled preferred, sorted newest first)
    const sortedOrders = [...orders].sort((a, b) => {
      if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
      return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
    });

    for (const o of sortedOrders) {
      const k = o.product.trim().toLowerCase();
      if (!k) continue;
      const ordTime = o.tl?.[0]?.t || 0;
      const existing = map.get(k);
      const ordMatKeys = o.mat ? (Object.keys(o.mat) as MaterialKey[]) : [];

      if (!existing) {
        map.set(k, {
          key: k,
          name: o.product.trim(),
          sec: o.sec || defaultSec,
          party: o.party || '',
          qty: o.qty || 0,
          rate: o.rate || 0,
          mrp: o.mrp || 0,
          pack: o.pack || '',
          designPhotoOrderId: o.hasPhoto ? o.id : '',
          refPhotoOrderId: o.hasRef ? o.id : '',
          materialKeys: ordMatKeys,
          lastOrderedAt: ordTime,
        });
      } else {
        if (!existing.party && o.party) existing.party = o.party;
        if (!existing.qty && o.qty) existing.qty = o.qty;
        if (o.rate && (!existing.lastOrderedAt || ordTime >= existing.lastOrderedAt)) {
          existing.rate = o.rate;
        }
        if (o.mrp && (!existing.lastOrderedAt || ordTime >= existing.lastOrderedAt)) {
          existing.mrp = o.mrp;
        }
        if (o.pack && !existing.pack) existing.pack = o.pack;
        if (o.sec && (!existing.lastOrderedAt || ordTime >= existing.lastOrderedAt)) {
          existing.sec = o.sec;
        }
        if (!existing.designPhotoOrderId && o.hasPhoto) {
          existing.designPhotoOrderId = o.id;
        }
        if (!existing.refPhotoOrderId && o.hasRef) {
          existing.refPhotoOrderId = o.id;
        }
        if (!existing.materialKeys.length && ordMatKeys.length) {
          existing.materialKeys = ordMatKeys;
        }
        if (ordTime > existing.lastOrderedAt) {
          existing.lastOrderedAt = ordTime;
        }
      }
    }

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [activeProducts, defaultSec, orders]);

  const filteredRepeatCatalog = useMemo(() => {
    const q = repeatSearch.trim().toLowerCase();
    if (!q) return repeatCatalog;
    return repeatCatalog.filter((entry) =>
      `${entry.name} ${entry.party} ${entry.sec} ${entry.pack}`.toLowerCase().includes(q)
    );
  }, [repeatCatalog, repeatSearch]);

  const prevPartyProducts = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      set.add(`${o.party}||${o.product}`.toLowerCase());
    }
    return set;
  }, [orders]);

  const ownPhotoLookupKey = items
    .map((it) => `${it.key}:${it.productName.trim().toLowerCase()}`)
    .join('|');

  useEffect(() => {
    if (!open || (orderFor !== 'own' && mode !== 'repeat')) return;
    const pendingRows = items.filter((it) => {
      const name = it.productName.trim();
      if (!name) return false;
      return (it.loadedPhotoForProduct || '').toLowerCase() !== name.toLowerCase();
    });
    if (!pendingRows.length) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      pendingRows.forEach((row) => {
        const targetName = row.productName.trim();
        setLoadingPhotoRowKey(row.key);
        findSavedProductDesignPhoto(targetName, partyInput)
          .then((savedDesign) => {
            if (cancelled) return;
            setItems((prev) =>
              prev.map((cur) => {
                if (cur.key !== row.key) return cur;
                if (cur.productName.trim().toLowerCase() !== targetName.toLowerCase()) return cur;
                return {
                  ...cur,
                  reusedDesignPhoto: savedDesign || undefined,
                  loadedPhotoForProduct: targetName,
                };
              })
            );
          })
          .catch(() => {
            if (cancelled) return;
            setItems((prev) =>
              prev.map((cur) =>
                cur.key === row.key &&
                cur.productName.trim().toLowerCase() === targetName.toLowerCase()
                  ? { ...cur, loadedPhotoForProduct: targetName }
                  : cur
              )
            );
          })
          .finally(() => {
            if (!cancelled) {
              setLoadingPhotoRowKey((cur) => (cur === row.key ? null : cur));
            }
          });
      });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [findSavedProductDesignPhoto, mode, open, orderFor, ownPhotoLookupKey, partyInput]);

  if (!open) return null;

  const preloadRowPhotos = (
    rowKey: number,
    productName: string,
    designPhotoOrderId: string,
    refPhotoOrderId: string
  ) => {
    setLoadingPhotoRowKey(rowKey);
    Promise.all([
      findSavedProductDesignPhoto(productName).catch(() => ''),
      designPhotoOrderId ? fetchOrderMedia(designPhotoOrderId).catch(() => null) : Promise.resolve(null),
      refPhotoOrderId && refPhotoOrderId !== designPhotoOrderId
        ? fetchOrderMedia(refPhotoOrderId).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([permanentDesign, designMedia, refMedia]) => {
        const finalDesign = permanentDesign || designMedia?.designPhoto || refMedia?.designPhoto || '';
        const finalRef = designMedia?.refPhoto || refMedia?.refPhoto || '';
        setItems((prev) =>
          prev.map((it) =>
            it.key === rowKey
              ? {
                  ...it,
                  reusedDesignPhoto: finalDesign || undefined,
                  reusedRefPhoto: finalRef || it.reusedRefPhoto,
                  loadedPhotoForProduct: productName.trim(),
                }
              : it
          )
        );
      })
      .finally(() => {
        setLoadingPhotoRowKey((cur) => (cur === rowKey ? null : cur));
      });
  };

  const handleSelectRepeatProduct = (
    entry: RepeatProductEntry,
    targetRowKey?: number,
    autoFillParty = true
  ) => {
    const rowKey = targetRowKey ?? items[0]?.key;
    if (!rowKey) return;

    if (autoFillParty && entry.party) {
      const legacyMapped =
        entry.party.trim().toLowerCase() === 'encyclo wellness'
          ? 'Encyclo Wellness Pvt. Ltd.'
          : entry.party;
      const matchedEncyclo = ENCYCLO_COMPANIES.find(
        (c) => c.name.toLowerCase() === legacyMapped.trim().toLowerCase()
      );
      const matchedActiveParty = activeParties.find(
        (p) => p.name.toLowerCase() === legacyMapped.trim().toLowerCase()
      );
      const nextParty = matchedEncyclo
        ? matchedEncyclo.name
        : matchedActiveParty
          ? matchedActiveParty.name
          : entry.party;
      setPartyInput(nextParty);
      setOrderFor(
        matchedEncyclo || getPartyType(matchedActiveParty || { name: nextParty }) === 'own'
          ? 'own'
          : 'third_party'
      );
    }

    const nextSec = activeSectionNames.includes(entry.sec) ? entry.sec : defaultSec;

    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== rowKey) return it;
        return {
          ...it,
          productName: entry.name,
          sec: nextSec,
          qty: entry.qty > 0 ? String(entry.qty) : it.qty,
          rate: entry.rate > 0 ? String(entry.rate) : it.rate,
          mrp: entry.mrp > 0 ? String(entry.mrp) : it.mrp,
          pack: entry.pack || it.pack,
          reusedDesignPhoto: undefined,
          reusedRefPhoto: undefined,
          materialKeys: entry.materialKeys.length ? entry.materialKeys : undefined,
        };
      })
    );

    if (targetRowKey == null) {
      setRepeatSearch(entry.name);
      setRepeatDropdownOpen(false);
    } else {
      setActiveRowSearchKey(null);
    }

    setAutoFillSource(
      entry.party
        ? `${entry.name} (${entry.party}${entry.qty > 0 ? ` · Last qty ${entry.qty.toLocaleString()}` : ''})`
        : entry.name
    );

    preloadRowPhotos(rowKey, entry.name, entry.designPhotoOrderId, entry.refPhotoOrderId);
  };

  const handleOrderDateChange = (nextOrderDate: string) => {
    setOrderDate(nextOrderDate);
    if (!dispatchEditedManually && /^\d{4}-\d{2}-\d{2}$/.test(nextOrderDate)) {
      const nextAutoDispatch = addDaysIso(nextOrderDate, DEFAULT_DISPATCH_DAYS);
      const prevMaster = masterDate;
      setMasterDate(nextAutoDispatch);
      setItems((prev) =>
        prev.map((it) =>
          it.dispatchDate === prevMaster ? { ...it, dispatchDate: nextAutoDispatch } : it
        )
      );
    }
  };

  const handleMasterDateChange = (nextDate: string, isAutoReset = false) => {
    setDispatchEditedManually(!isAutoReset);
    setMasterDate(nextDate);
    setItems((prev) => prev.map((it) => ({ ...it, dispatchDate: nextDate })));
  };

  const addItemRow = () => {
    const nextKey = counter + 1;
    setCounter(nextKey);
    setItems((prev) => [...prev, makeEmptyItem(nextKey, defaultSec, masterDate)]);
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
          const prodLower = nextVal.trim().toLowerCase();
          if ((updated.loadedPhotoForProduct || '').toLowerCase() !== prodLower) {
            updated.reusedDesignPhoto = undefined;
            updated.reusedRefPhoto = undefined;
            updated.loadedPhotoForProduct = undefined;
          }
          const matched = activeProducts.find(
            (p) => p.name.toLowerCase() === prodLower
          );
          if (matched) {
            if (activeSectionNames.includes(matched.sec)) updated.sec = matched.sec;
            const packText = [matched.pack, matched.cont].filter(Boolean).join(' ');
            if (packText && !updated.pack) updated.pack = packText;
            if (matched.mrp && !updated.mrp) updated.mrp = String(matched.mrp);
            if (matched.rate && !updated.rate) updated.rate = String(matched.rate);
          }
          if (mode === 'repeat' && prodLower) {
            const catMatch = repeatCatalog.find((e) => e.key === prodLower);
            if (catMatch) {
              preloadRowPhotos(key, catMatch.name, catMatch.designPhotoOrderId, catMatch.refPhotoOrderId);
            }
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

  const handleDesignPhotoUpload = async (key: number, file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 800, 100_000, 150_000);
      setItems((prev) => prev.map((it) => (it.key === key ? { ...it, designPhoto: compressed } : it)));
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
      await quickAddParty(qpName, qpMobile, qpCity, orderFor);
      setPartyInput(qpName.trim());
      setQpName('');
      setQpMobile('');
      setQpCity('');
      setShowQuickParty(false);
    } catch (e) {
      setError(formatFirestoreErrorMessage(e, 'Failed to save party.'));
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
      const isRepeatMode = mode === 'repeat';
      const isOwnOrder = orderFor === 'own';

      const parsed: NewOrderItemInput[] = await Promise.all(
        items.map(async (it, idx) => {
          const prodName = it.productName.trim();
          let resolvedSavedDesign = it.reusedDesignPhoto;
          if ((isOwnOrder || isRepeatMode) && !it.designPhoto && !resolvedSavedDesign && prodName) {
            resolvedSavedDesign = await findSavedProductDesignPhoto(prodName, partyInput).catch(() => '');
          }
          if (isOwnOrder && !it.designPhoto && !resolvedSavedDesign) {
            throw new Error(
              `Item ${idx + 1}${prodName ? ` (${prodName})` : ''}: Final Design Artwork photo is mandatory for Encyclo Group orders. Upload it once — it will stay saved for all future orders.`
            );
          }
          return {
            productName: prodName,
            sec: it.sec,
            qty: Number(it.qty) || 0,
            rate: Number(it.rate) || 0,
            mrp: Number(it.mrp) || 0,
            pack: it.pack.trim(),
            dispatchDate: it.dispatchDate || masterDate,
            refPhoto: it.refPhoto,
            designPhoto: isOwnOrder ? it.designPhoto || undefined : undefined,
            reusedDesignPhoto: isOwnOrder || isRepeatMode ? resolvedSavedDesign : undefined,
            reusedRefPhoto: isRepeatMode ? it.reusedRefPhoto : undefined,
            materialKeys: isOwnOrder || isRepeatMode ? it.materialKeys : undefined,
          };
        })
      );

      const res = await createOrder(partyInput, masterDate, parsed, {
        isRepeatMode,
        orderDate,
      });
      onClose();
      onOrderCreated(res.ordId, res.items, isRepeatMode);
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Could not save order.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Header + Mode Switch */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {mode === 'repeat' ? 'Create Repeat Order' : 'Create New Order'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {orderFor === 'own'
                  ? 'Encyclo Group order — Final Design Photo is mandatory once (saved permanently) & moves directly to Inventory Check'
                  : mode === 'repeat'
                    ? 'Search a product to auto-fill details, edit if needed, and go straight to Awaiting Materials'
                    : 'Select party, dispatch date, and add one or more products'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setMode('new');
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  mode === 'new'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                New Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('repeat');
                  setError('');
                  setRepeatDropdownOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  mode === 'repeat'
                    ? 'bg-sky-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Repeat Order
              </button>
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
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Repeat Order Quick Product Search */}
          {mode === 'repeat' && (
            <div
              ref={repeatBoxRef}
              className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5" />
                  Search Product to Auto-Fill ({repeatCatalog.length} products)
                </label>
                <div className="flex items-center gap-3">
                  {hasMoreOrders && (
                    <button
                      type="button"
                      disabled={loadingMoreOrders}
                      onClick={() => void loadMoreOrders()}
                      className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline disabled:opacity-60"
                    >
                      {loadingMoreOrders ? 'Loading...' : 'Load older orders'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRepeatDropdownOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    {repeatDropdownOpen ? 'Hide list' : 'Show all products'}
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={repeatSearch}
                  onFocus={() => setRepeatDropdownOpen(true)}
                  onChange={(e) => {
                    setRepeatSearch(e.target.value);
                    setRepeatDropdownOpen(true);
                  }}
                  placeholder="Type to search product name or party..."
                  className="w-full pl-9 pr-9 py-2.5 text-sm rounded-lg border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none text-slate-900 dark:text-white"
                />
                {repeatSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setRepeatSearch('');
                      setRepeatDropdownOpen(true);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {repeatDropdownOpen && (
                  <div className="mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRepeatCatalog.length > 0 ? (
                      filteredRepeatCatalog.map((entry) => (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() => handleSelectRepeatProduct(entry, items[0]?.key, true)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-sky-50 dark:hover:bg-sky-950/40 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ProductThumb
                              mediaOrderId={entry.designPhotoOrderId || entry.refPhotoOrderId}
                              productName={entry.name}
                              subtitle={entry.party || entry.sec}
                              preferFinal={Boolean(entry.designPhotoOrderId)}
                              size="sm"
                              enableZoom={false}
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {entry.name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {entry.party ? `${entry.party} · ` : ''}
                                {entry.sec}
                                {entry.qty > 0 ? ` · Last qty: ${entry.qty.toLocaleString()}` : ''}
                                {entry.pack ? ` · ${entry.pack}` : ''}
                              </div>
                            </div>
                          </div>
                          {canViewValues && entry.rate > 0 && (
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                              {formatINR(entry.rate, true)}/pc
                            </span>
                          )}
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-4 text-xs text-center text-slate-500 dark:text-slate-400">
                        No matching saved product found. You can still type details manually below.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {autoFillSource && (
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Loaded <span className="font-semibold">{autoFillSource}</span> — all fields below are editable. Saving skips Designing & goes to Awaiting Materials.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Order Classification: Third Party vs Own Company (Encyclo Group) */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Order Type
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Keep Third-Party customer orders and Encyclo Group own-brand runs separate
              </div>
            </div>
            <div className="inline-flex p-1 rounded-lg bg-slate-200/80 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setOrderFor('third_party');
                  if (
                    ENCYCLO_COMPANIES.some(
                      (c) => c.name.toLowerCase() === partyInput.trim().toLowerCase()
                    ) ||
                    ownParties.some(
                      (p) => p.name.toLowerCase() === partyInput.trim().toLowerCase()
                    )
                  ) {
                    setPartyInput('');
                  }
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  orderFor === 'third_party'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Third Party
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderFor('own');
                  setShowQuickParty(false);
                  const matchedInput = ENCYCLO_COMPANIES.find(
                    (c) => c.name.toLowerCase() === partyInput.trim().toLowerCase()
                  );
                  if (!matchedInput) {
                    const matchedFilter = ENCYCLO_COMPANIES.find(
                      (c) => c.name.toLowerCase() === ownCompanyFilter.trim().toLowerCase()
                    );
                    setPartyInput(matchedFilter ? matchedFilter.name : '');
                  }
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  orderFor === 'own'
                    ? 'bg-white dark:bg-slate-900 text-sky-800 dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Encyclo Group (Own)
              </button>
            </div>
          </div>

          {/* Step 1: Party, Receiving Date & Dispatch Date */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {orderFor === 'own' ? '1. Own Company (Encyclo Group)' : '1. Party / Customer'}
                </label>
                {orderFor === 'third_party' && (
                  <button
                    type="button"
                    onClick={() => setShowQuickParty((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showQuickParty ? 'Cancel' : 'Quick add party'}
                  </button>
                )}
              </div>
              {orderFor === 'own' ? (
                <select
                  value={
                    ENCYCLO_COMPANIES.find(
                      (c) => c.name.toLowerCase() === partyInput.trim().toLowerCase()
                    )?.name || ''
                  }
                  onChange={(e) => setPartyInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-sky-600 focus:outline-none"
                >
                  <option value="">Select Encyclo company...</option>
                  {ENCYCLO_COMPANIES.map((comp) => (
                    <option key={comp.id} value={comp.name}>
                      {comp.name}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input
                    type="text"
                    list="order-party-list"
                    value={partyInput}
                    onChange={(e) => setPartyInput(toTitleCase(e.target.value))}
                    placeholder="Type to search third-party customer..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none"
                  />
                  <datalist id="order-party-list">
                    {activeThirdPartyParties.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </>
              )}
            </div>

            <div className="md:col-span-3">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  2. Order Receiving Date
                </label>
                {orderDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => handleOrderDateChange(todayIso)}
                    className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    Today
                  </button>
                )}
              </div>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => handleOrderDateChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none tabular-nums"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Auto-set to today (editable)
              </p>
            </div>

            <div className="md:col-span-4">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  3. Order Dispatch Date
                </label>
                {dispatchEditedManually && (
                  <button
                    type="button"
                    onClick={() =>
                      handleMasterDateChange(
                        addDaysIso(orderDate, DEFAULT_DISPATCH_DAYS),
                        true
                      )
                    }
                    className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    Reset (+{DEFAULT_DISPATCH_DAYS}d)
                  </button>
                )}
              </div>
              <input
                type="date"
                value={masterDate}
                onChange={(e) => handleMasterDateChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none tabular-nums"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {orderFor === 'own' || mode === 'repeat'
                  ? 'No Designing phase — moves straight to Inventory Check & Materials'
                  : `Default +${DEFAULT_DISPATCH_DAYS}d (7d design + 20d material + 7d prod)`}
              </p>
            </div>
          </div>

          {showQuickParty && orderFor === 'third_party' && (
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
                const isRepeatDetected =
                  partyInput.trim() &&
                  it.productName.trim() &&
                  prevPartyProducts.has(
                    `${partyInput.trim()}||${it.productName.trim()}`.toLowerCase()
                  );
                const lineVal = (Number(it.qty) || 0) * (Number(it.rate) || 0);
                const previewPhoto = it.refPhoto || it.reusedDesignPhoto || it.reusedRefPhoto || '';

                const rowMatchingProducts =
                  mode === 'repeat' && activeRowSearchKey === it.key
                    ? repeatCatalog.filter((entry) => {
                        const q = it.productName.trim().toLowerCase();
                        return !q || `${entry.name} ${entry.party} ${entry.sec}`.toLowerCase().includes(q);
                      })
                    : [];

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

                    {orderFor !== 'own' && mode === 'new' && isRepeatDetected && (
                      <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-medium text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Repeat item detected for {partyInput} — artwork design is already completed.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('repeat');
                            const match = repeatCatalog.find(
                              (e) => e.key === it.productName.trim().toLowerCase()
                            );
                            if (match) {
                              preloadRowPhotos(
                                it.key,
                                match.name,
                                match.designPhotoOrderId,
                                match.refPhotoOrderId
                              );
                            }
                          }}
                          className="font-bold underline text-amber-900 dark:text-amber-200"
                        >
                          Switch to Repeat Order (skip Design)
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="sm:col-span-2 lg:col-span-1 relative">
                        <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Product Name *
                        </label>
                        <input
                          type="text"
                          list={mode === 'new' ? 'order-product-list' : undefined}
                          value={it.productName}
                          onFocus={() => {
                            if (mode === 'repeat') setActiveRowSearchKey(it.key);
                          }}
                          onBlur={() => {
                            if (mode === 'repeat') {
                              setTimeout(() => {
                                setActiveRowSearchKey((cur) => (cur === it.key ? null : cur));
                              }, 150);
                            }
                          }}
                          onChange={(e) => {
                            updateItemField(it.key, 'productName', e.target.value);
                            if (mode === 'repeat') setActiveRowSearchKey(it.key);
                          }}
                          placeholder="Type or select product"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        {mode === 'repeat' && activeRowSearchKey === it.key && (
                          <div className="absolute left-0 right-0 top-full mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg z-30 divide-y divide-slate-100 dark:divide-slate-800">
                            {rowMatchingProducts.length > 0 ? (
                              rowMatchingProducts.map((entry) => (
                                <button
                                  key={entry.key}
                                  type="button"
                                  onMouseDown={(ev) => {
                                    ev.preventDefault();
                                    handleSelectRepeatProduct(
                                      entry,
                                      it.key,
                                      idx === 0 && !partyInput.trim()
                                    );
                                  }}
                                  className="w-full px-3 py-2 text-left hover:bg-sky-50 dark:hover:bg-sky-950/40 flex items-center gap-2.5"
                                >
                                  <ProductThumb
                                    mediaOrderId={entry.designPhotoOrderId || entry.refPhotoOrderId}
                                    productName={entry.name}
                                    preferFinal={Boolean(entry.designPhotoOrderId)}
                                    size="xs"
                                    enableZoom={false}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                      {entry.name}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      {entry.party ? `${entry.party} · ` : ''}
                                      {entry.sec}
                                      {entry.qty > 0 ? ` · ${entry.qty.toLocaleString()} pcs` : ''}
                                    </div>
                                  </div>
                                </button>
                              ))
                            ) : (
                              <div className="px-3 py-2 text-xs text-slate-500">
                                No matching saved product
                              </div>
                            )}
                          </div>
                        )}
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
                          {orderFor === 'own' ? 'Internal Rate (₹ / pc, optional)' : 'Rate (₹ / pc) *'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={it.rate}
                          onChange={(e) => updateItemField(it.key, 'rate', e.target.value)}
                          placeholder={orderFor === 'own' ? 'Optional (0 for in-house)' : 'e.g. 28'}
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

                    {orderFor === 'own' ? (
                      (() => {
                        const ownDesignSrc = it.designPhoto || it.reusedDesignPhoto || '';
                        return (
                          <div
                            className={`p-3.5 rounded-xl border space-y-2.5 ${
                              ownDesignSrc
                                ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                                : 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                Final Design Artwork Photo *
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  ownDesignSrc
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {it.designPhoto
                                  ? '✓ Photo ready (stays permanent)'
                                  : it.reusedDesignPhoto
                                    ? '✓ Saved artwork loaded (stays permanent)'
                                    : loadingPhotoRowKey === it.key
                                      ? 'Checking saved artwork...'
                                      : 'Mandatory — upload once, saved forever'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-600 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                                <ImagePlus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                                <span>
                                  {ownDesignSrc
                                    ? 'Edit / Change Photo'
                                    : 'Upload Final Design Photo *'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    void handleDesignPhotoUpload(it.key, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                              </label>

                              {ownDesignSrc && (
                                <div className="flex items-center gap-2.5">
                                  <img
                                    src={ownDesignSrc}
                                    alt="Final design artwork"
                                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                                  />
                                  {it.designPhoto && (
                                    <button
                                      type="button"
                                      onClick={() => updateItemField(it.key, 'designPhoto', '')}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <X className="w-3 h-3" />
                                      {it.reusedDesignPhoto ? 'Revert to saved' : 'Remove'}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              No Designing stage for Encyclo Group — saving opens Inventory Check &amp; Material Order directly.
                            </p>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="flex flex-wrap items-center gap-4 pt-1">
                        <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-600 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                          <ImagePlus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                          <span>
                            {mode === 'repeat'
                              ? previewPhoto
                                ? 'Change / replace photo (optional)'
                                : loadingPhotoRowKey === it.key
                                  ? 'Loading previous final photo...'
                                  : 'Upload photo (optional for repeat order)'
                              : it.refPhoto
                                ? 'Change sample photo (optional)'
                                : 'Upload sample photo (optional)'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              void handlePhotoUpload(it.key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {previewPhoto && (
                          <div className="flex items-center gap-2.5">
                            <img
                              src={previewPhoto}
                              alt="Product preview"
                              className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                            />
                            {it.refPhoto && (
                              <button
                                type="button"
                                onClick={() => updateItemField(it.key, 'refPhoto', '')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <X className="w-3 h-3" />
                                Remove
                              </button>
                            )}
                            {mode === 'repeat' && !it.refPhoto && (
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                {it.reusedDesignPhoto
                                  ? '✓ Final approved design photo auto-loaded'
                                  : '✓ Previous sample photo auto-loaded'}
                              </span>
                            )}
                          </div>
                        )}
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

          {/* Sticky Mobile & Desktop Footer */}
          <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
              {canViewValues
                ? `Total Order Value: ${formatINR(totalOrderValue, true)} · ${items.length} item(s)`
                : `${items.length} item(s) in order`}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl sm:rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting
                  ? 'Saving Order...'
                  : orderFor === 'own' || mode === 'repeat'
                    ? 'Save & Check Inventory'
                    : 'Save Order'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
