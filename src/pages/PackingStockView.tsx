import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  History,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { NavPage, PackingStock, PackingStockLog, StockMaterialType } from '../types/factory';
import { formatShortDate, formatTime, getPackingStockId, isActiveItem } from '../lib/factoryLogic';
import { ProductThumb } from '../components/ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';

type StockFilter = 'all' | 'in_stock' | 'zero' | 'wastage' | 'active_orders';

export function PackingStockView({
  materialType,
  onNavigate,
}: {
  materialType: StockMaterialType;
  onNavigate: (page: NavPage) => void;
}) {
  const {
    packingStocks,
    products,
    orders: allOrders,
    scopedOrders: orders,
    workspaceScope,
    getOrderType,
    can,
    reconcilePackingStock,
    addManualStockReceipt,
    deletePackingStock,
    showToast,
  } = useFactory();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');

  // Check / Set Physical Stock modal state
  const [checkModalProduct, setCheckModalProduct] = useState<string | null>(null);
  const [checkMode, setCheckMode] = useState<'check' | 'add'>('check');
  const [physicalInput, setPhysicalInput] = useState('');
  const [checkNote, setCheckNote] = useState('');
  const [savingCheck, setSavingCheck] = useState(false);

  // Add New / Unlisted Product Stock modal state
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newProductSearch, setNewProductSearch] = useState('');
  const [newProductName, setNewProductName] = useState('');
  const [newActionType, setNewActionType] = useState<'opening' | 'receipt'>('opening');
  const [newQty, setNewQty] = useState('');
  const [newNote, setNewNote] = useState('');

  // History modal state
  const [historyStock, setHistoryStock] = useState<PackingStock | null>(null);

  // Admin-only delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<{
    stock: PackingStock;
    current: number;
    otherQty: number;
    hasOtherActivity: boolean;
  } | null>(null);
  const [deletingStock, setDeletingStock] = useState(false);

  const isLabel = materialType === 'l';
  const matName = isLabel ? 'Label' : 'Outer';
  const otherMatName = isLabel ? 'Outer' : 'Label';
  const isAdmin = can('admin');
  const canEditStock =
    can('material') || can('production') || can('order') || can('design') || can('admin');

  // Map normalized product name -> representative order (for ProductThumb photo) & active order count
  const productOrderMeta = useMemo(() => {
    const map = new Map<
      string,
      { thumbItem: (typeof orders)[number]; activeCount: number; totalOrderedQty: number }
    >();
    const sortedOrders = [...orders].sort((a, b) => {
      if (a.hasPhoto !== b.hasPhoto) return a.hasPhoto ? -1 : 1;
      if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
      return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
    });
    for (const o of sortedOrders) {
      const key = getPackingStockId(o.product);
      const existing = map.get(key);
      const activeUses =
        isActiveItem(o) && (isLabel ? Boolean(o.mat?.l?.length || o.l) : Boolean(o.mat?.o?.length || o.o));
      if (!existing) {
        map.set(key, {
          thumbItem: o,
          activeCount: activeUses ? 1 : 0,
          totalOrderedQty: activeUses ? o.qty : 0,
        });
      } else if (activeUses) {
        existing.activeCount += 1;
        existing.totalOrderedQty += o.qty;
      }
    }
    return map;
  }, [isLabel, orders]);

  // Scope packingStocks cleanly between Third-Party and Encyclo Group
  const scopedPackingStocks = useMemo(() => {
    if (workspaceScope === 'all') return packingStocks;
    const ownProductIds = new Set(
      allOrders.filter((o) => getOrderType(o) === 'own').map((o) => getPackingStockId(o.product))
    );
    const tpProductIds = new Set(
      allOrders.filter((o) => getOrderType(o) === 'third_party').map((o) => getPackingStockId(o.product))
    );
    const activeScopedProductIds = new Set(orders.map((o) => getPackingStockId(o.product)));
    return packingStocks.filter((s) => {
      if (workspaceScope === 'own') return activeScopedProductIds.has(s.id);
      if (ownProductIds.has(s.id) && !tpProductIds.has(s.id)) return false;
      return true;
    });
  }, [allOrders, getOrderType, orders, packingStocks, workspaceScope]);

  // Known product catalog for quick-pick when adding stock
  const knownProductNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const o of orders) {
      const prod = (o.product || '').trim();
      if (prod) {
        const k = getPackingStockId(prod);
        if (!seen.has(k)) seen.set(k, prod);
      }
    }
    if (workspaceScope !== 'own') {
      for (const p of products) {
        const pName = (p.name || '').trim();
        if (p.active && pName) {
          const k = getPackingStockId(pName);
          if (!seen.has(k)) seen.set(k, pName);
        }
      }
    }
    for (const s of scopedPackingStocks) {
      const sProd = (s.product || '').trim();
      if (sProd) {
        seen.set(s.id, sProd);
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [orders, products, scopedPackingStocks, workspaceScope]);

  const filteredKnownProducts = useMemo(() => {
    const q = newProductSearch.trim().toLowerCase();
    const list = q
      ? knownProductNames.filter((n) => n.toLowerCase().includes(q))
      : knownProductNames;
    return list.slice(0, 20);
  }, [knownProductNames, newProductSearch]);

  // Rows relevant to this material tab (any stock, receipt, dispatch, wastage, or check on this type)
  const stockRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedPackingStocks
      .map((s) => {
        const current = isLabel ? s.labelStock : s.outerStock;
        const received = isLabel ? s.labelReceivedTotal : s.outerReceivedTotal;
        const dispatched = isLabel ? s.labelDispatchedTotal : s.outerDispatchedTotal;
        const wastage = isLabel ? s.labelWastageTotal : s.outerWastageTotal;
        const lastCheckAt = isLabel ? s.lastLabelCheckAt : s.lastOuterCheckAt;
        const lastCheckBy = isLabel ? s.lastLabelCheckBy : s.lastOuterCheckBy;
        const hasActivityForType =
          current > 0 ||
          received > 0 ||
          dispatched > 0 ||
          wastage > 0 ||
          Boolean(lastCheckAt) ||
          (s.logs || []).some((l) => l.type === materialType);
        const meta = productOrderMeta.get(s.id);
        return {
          stock: s,
          current,
          received,
          dispatched,
          wastage,
          lastCheckAt,
          lastCheckBy,
          hasActivityForType,
          thumbItem: meta?.thumbItem,
          activeCount: meta?.activeCount || 0,
          activeOrderedQty: meta?.totalOrderedQty || 0,
        };
      })
      .filter((r) => {
        if (!r.hasActivityForType) return false;
        if (q && !r.stock.product.toLowerCase().includes(q)) return false;
        if (filter === 'in_stock') return r.current > 0;
        if (filter === 'zero') return r.current === 0;
        if (filter === 'wastage') return r.wastage > 0;
        if (filter === 'active_orders') return r.activeCount > 0;
        return true;
      })
      .sort((a, b) => {
        if (b.current !== a.current) return b.current - a.current;
        return a.stock.product.localeCompare(b.stock.product);
      });
  }, [filter, isLabel, materialType, productOrderMeta, query, scopedPackingStocks]);

  const kpis = useMemo(() => {
    let tracked = 0;
    let totalCurrent = 0;
    let totalReceived = 0;
    let totalDispatched = 0;
    let totalWastage = 0;
    for (const s of scopedPackingStocks) {
      const cur = isLabel ? s.labelStock : s.outerStock;
      const rcv = isLabel ? s.labelReceivedTotal : s.outerReceivedTotal;
      const dsp = isLabel ? s.labelDispatchedTotal : s.outerDispatchedTotal;
      const wst = isLabel ? s.labelWastageTotal : s.outerWastageTotal;
      const hasAct =
        cur > 0 ||
        rcv > 0 ||
        dsp > 0 ||
        wst > 0 ||
        Boolean(isLabel ? s.lastLabelCheckAt : s.lastOuterCheckAt) ||
        (s.logs || []).some((l) => l.type === materialType);
      if (!hasAct) continue;
      tracked++;
      totalCurrent += cur;
      totalReceived += rcv;
      totalDispatched += dsp;
      totalWastage += wst;
    }
    const consumedBase = totalDispatched + totalWastage;
    const wastagePct = consumedBase > 0 ? ((totalWastage / consumedBase) * 100).toFixed(1) : '0.0';
    return { tracked, totalCurrent, totalReceived, totalDispatched, totalWastage, wastagePct };
  }, [isLabel, materialType, scopedPackingStocks]);

  const labelTrackedCount = useMemo(
    () =>
      scopedPackingStocks.filter(
        (s) =>
          s.labelStock > 0 ||
          s.labelReceivedTotal > 0 ||
          s.labelDispatchedTotal > 0 ||
          s.labelWastageTotal > 0 ||
          Boolean(s.lastLabelCheckAt)
      ).length,
    [scopedPackingStocks]
  );

  const outerTrackedCount = useMemo(
    () =>
      scopedPackingStocks.filter(
        (s) =>
          s.outerStock > 0 ||
          s.outerReceivedTotal > 0 ||
          s.outerDispatchedTotal > 0 ||
          s.outerWastageTotal > 0 ||
          Boolean(s.lastOuterCheckAt)
      ).length,
    [scopedPackingStocks]
  );

  const activeCheckStock = useMemo(() => {
    if (!checkModalProduct) return null;
    const id = getPackingStockId(checkModalProduct);
    return packingStocks.find((s) => s.id === id) || null;
  }, [checkModalProduct, packingStocks]);

  const activeCheckBookQty = activeCheckStock
    ? isLabel
      ? activeCheckStock.labelStock
      : activeCheckStock.outerStock
    : 0;

  const parsedPhysical = Number(physicalInput);
  const validPhysical = physicalInput.trim() !== '' && Number.isFinite(parsedPhysical) && parsedPhysical >= 0;
  const roundedPhysical = validPhysical ? Math.round(parsedPhysical) : 0;
  const diffWastage = validPhysical && checkMode === 'check' && activeCheckStock
    ? Math.max(0, activeCheckBookQty - roundedPhysical)
    : 0;
  const diffExcess = validPhysical && checkMode === 'check' && activeCheckStock
    ? Math.max(0, roundedPhysical - activeCheckBookQty)
    : 0;

  const openCheckModal = (productName: string, mode: 'check' | 'add', currentQty: number) => {
    setCheckModalProduct(productName);
    setCheckMode(mode);
    setPhysicalInput(mode === 'check' ? String(currentQty) : '');
    setCheckNote('');
  };

  const openDeleteModal = (stock: PackingStock, current: number) => {
    const otherQty = isLabel ? stock.outerStock : stock.labelStock;
    const otherReceived = isLabel ? stock.outerReceivedTotal : stock.labelReceivedTotal;
    const otherDispatched = isLabel ? stock.outerDispatchedTotal : stock.labelDispatchedTotal;
    const otherWastage = isLabel ? stock.outerWastageTotal : stock.labelWastageTotal;
    const otherCheckAt = isLabel ? stock.lastOuterCheckAt : stock.lastLabelCheckAt;
    const otherType = isLabel ? 'o' : 'l';
    const hasOtherActivity =
      otherQty > 0 ||
      otherReceived > 0 ||
      otherDispatched > 0 ||
      otherWastage > 0 ||
      Boolean(otherCheckAt) ||
      (stock.logs || []).some((l) => l.type === otherType);

    setDeleteTarget({
      stock,
      current,
      otherQty,
      hasOtherActivity,
    });
  };

  const handleConfirmDelete = async (scope: StockMaterialType | 'all') => {
    if (!deleteTarget || !isAdmin) return;
    setDeletingStock(true);
    try {
      await deletePackingStock(deleteTarget.stock.id, scope);
      if (historyStock?.id === deleteTarget.stock.id) {
        setHistoryStock(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not delete stock item'), 'error');
    } finally {
      setDeletingStock(false);
    }
  };

  const handleSaveCheckModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkModalProduct) return;
    if (!validPhysical) {
      showToast('Enter a valid quantity (0 or more).', 'error');
      return;
    }
    setSavingCheck(true);
    try {
      if (checkMode === 'add') {
        if (roundedPhysical <= 0) {
          showToast('Enter a received quantity greater than 0.', 'error');
          setSavingCheck(false);
          return;
        }
        await addManualStockReceipt({
          productName: checkModalProduct,
          type: materialType,
          qty: roundedPhysical,
          note: checkNote,
        });
      } else {
        await reconcilePackingStock({
          productName: checkModalProduct,
          type: materialType,
          physicalQty: roundedPhysical,
          note: checkNote,
        });
      }
      setCheckModalProduct(null);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Could not update stock'), 'error');
    } finally {
      setSavingCheck(false);
    }
  };

  const handleSaveNewItemStock = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newProductName.trim();
    if (!name) {
      showToast('Select or enter a product name.', 'error');
      return;
    }
    const q = Math.round(Number(newQty));
    if (!Number.isFinite(q) || q < 0 || (newActionType === 'receipt' && q <= 0)) {
      showToast(
        newActionType === 'receipt' ? 'Enter a valid quantity greater than 0.' : 'Enter a valid quantity (0 or more).',
        'error'
      );
      return;
    }
    setSavingCheck(true);
    try {
      if (newActionType === 'receipt') {
        await addManualStockReceipt({
          productName: name,
          type: materialType,
          qty: q,
          note: newNote,
        });
      } else {
        await reconcilePackingStock({
          productName: name,
          type: materialType,
          physicalQty: q,
          note: newNote,
        });
      }
      setAddItemOpen(false);
      setNewProductSearch('');
      setNewProductName('');
      setNewQty('');
      setNewNote('');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to save stock'), 'error');
    } finally {
      setSavingCheck(false);
    }
  };

  const renderLogKindBadge = (log: PackingStockLog) => {
    if (log.kind === 'receipt') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          <ArrowDownLeft className="w-3 h-3" />
          Received
        </span>
      );
    }
    if (log.kind === 'dispatch') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
          <ArrowUpRight className="w-3 h-3" />
          Dispatched
        </span>
      );
    }
    if (log.kind === 'opening') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Boxes className="w-3 h-3" />
          Opening Set
        </span>
      );
    }
    if (log.kind === 'revert') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
          Dispatch Reverted
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        <ClipboardCheck className="w-3 h-3" />
        Physical Check
      </span>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + Material Switch Tabs */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
              {matName} Stock &amp; Wastage
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Automatically adds on {matName.toLowerCase()} receipt, deducts on order dispatch, and logs wastage when physical stock is checked.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => onNavigate('stock-l')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors tabular-nums ${
                isLabel
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Label Stock ({labelTrackedCount})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('stock-o')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors tabular-nums ${
                !isLabel
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Outer Stock ({outerTrackedCount})
            </button>
          </div>
        </div>

        {canEditStock && (
          <button
            type="button"
            onClick={() => {
              setNewActionType('opening');
              setNewProductSearch('');
              setNewProductName('');
              setNewQty('');
              setNewNote('');
              setAddItemOpen(true);
            }}
            className="h-10 inline-flex items-center gap-2 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs sm:text-sm font-bold transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Add / Check Item Stock
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
            Items Tracked
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-display text-slate-900 dark:text-white tabular-nums mt-0.5">
            {kpis.tracked.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#EEFBF0] dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/50 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">
            Current {matName} Stock
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-display text-[#2D8B19] dark:text-emerald-400 tabular-nums mt-0.5">
            {kpis.totalCurrent.toLocaleString()}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Received (+)
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-display text-slate-900 dark:text-white tabular-nums mt-0.5">
            +{kpis.totalReceived.toLocaleString()}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Dispatched (-)
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-display text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
            -{kpis.totalDispatched.toLocaleString()}
          </div>
        </div>
        <div className={`col-span-2 lg:col-span-1 border shadow-[0_2px_10px_rgba(15,23,42,0.02)] rounded-2xl p-3.5 sm:p-4 ${kpis.totalWastage > 0 ? 'bg-[#FFF8EB] dark:bg-amber-950/30 border-amber-200/60 dark:border-amber-900/50' : 'bg-white dark:bg-slate-900 border-slate-200/70 dark:border-slate-800'}`}>
          <div className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">
            Wastage Logged
          </div>
          <div
            className={`text-xl sm:text-2xl font-extrabold font-display tabular-nums mt-0.5 ${
              kpis.totalWastage > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {kpis.totalWastage.toLocaleString()}
            {kpis.totalWastage > 0 && (
              <span className="ml-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                ({kpis.wastagePct}%)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${matName.toLowerCase()} by product name...`}
            className="w-full h-10 pl-10 pr-4 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
          />
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as StockFilter)}
          className="h-10 px-4 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
        >
          <option value="all">All Tracked Items</option>
          <option value="in_stock">In Stock (&gt; 0)</option>
          <option value="zero">Zero Stock (0)</option>
          <option value="wastage">Has Wastage Logged</option>
          <option value="active_orders">Needed in Active Orders</option>
        </select>
      </div>

      {/* Empty State vs Table */}
      {stockRows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl py-14 px-6 text-center space-y-3">
          <Boxes className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            No {matName.toLowerCase()} stock records match yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {matName} stock updates automatically whenever you record a {matName.toLowerCase()} receipt or dispatch an order. You can also enter opening/physical stock right now.
          </p>
          {canEditStock && (
            <button
              type="button"
              onClick={() => setAddItemOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2D8B19] hover:bg-[#257314] text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add {matName} Opening Stock
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FAFBFD] dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Product</th>
                  <th className="text-right px-4 py-3 font-semibold">In Stock</th>
                  <th className="text-right px-4 py-3 font-semibold">Received (+)</th>
                  <th className="text-right px-4 py-3 font-semibold">Dispatched (-)</th>
                  <th className="text-right px-4 py-3 font-semibold">Wastage</th>
                  <th className="text-left px-4 py-3 font-semibold">Last Physical Check</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stockRows.map((r) => {
                  const baseConsumed = r.dispatched + r.wastage;
                  const pct = baseConsumed > 0 ? ((r.wastage / baseConsumed) * 100).toFixed(1) : null;
                  return (
                    <tr
                      key={r.stock.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {r.thumbItem && (
                            <div className="w-10 h-10 rounded-xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                              <ProductThumb item={r.thumbItem} size="sm" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {r.stock.product}
                            </div>
                            {r.activeCount > 0 && (
                              <div className="text-[11px] font-semibold text-[#2D8B19] dark:text-emerald-400 tabular-nums">
                                {r.activeCount} active order{r.activeCount > 1 ? 's' : ''} ({r.activeOrderedQty.toLocaleString()} pcs)
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span
                          className={`text-base font-extrabold ${
                            r.current > 0
                              ? 'text-[#2D8B19] dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {r.current.toLocaleString()}
                        </span>
                        <span className="text-xs text-slate-400 ml-1">pcs</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        +{r.received.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-sky-700 dark:text-sky-400">
                        -{r.dispatched.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {r.wastage > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            {r.wastage.toLocaleString()}
                            {pct ? ` (${pct}%)` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {r.lastCheckAt ? (
                          <div>
                            <div className="font-medium text-slate-700 dark:text-slate-200">
                              {formatShortDate(r.lastCheckAt)} · {formatTime(r.lastCheckAt)}
                            </div>
                            {r.lastCheckBy && <div className="truncate max-w-[160px]">{r.lastCheckBy}</div>}
                          </div>
                        ) : (
                          <span>Not checked yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canEditStock && (
                            <>
                              <button
                                type="button"
                                onClick={() => openCheckModal(r.stock.product, 'check', r.current)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold shadow-xs"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                Physical Check
                              </button>
                              <button
                                type="button"
                                onClick={() => openCheckModal(r.stock.product, 'add', r.current)}
                                title={`Add ${matName.toLowerCase()} receipt`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setHistoryStock(r.stock)}
                            title="View stock ledger"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(r.stock, r.current)}
                              title={`Delete product from ${matName.toLowerCase()} stock (Admin only)`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-red-200 dark:border-red-900/70 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {stockRows.map((r) => (
              <div key={r.stock.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {r.thumbItem && (
                      <div className="w-12 h-12 rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                        <ProductThumb item={r.thumbItem} size="sm" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {r.stock.product}
                      </div>
                      {r.lastCheckAt && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Checked {formatShortDate(r.lastCheckAt)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div
                      className={`text-lg font-extrabold font-display ${
                        r.current > 0
                          ? 'text-[#2D8B19] dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {r.current.toLocaleString()}
                    </div>
                    <div className="text-[10.5px] text-slate-500">in stock</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 py-2 border-y border-slate-100 dark:border-slate-800 text-xs tabular-nums">
                  <div className="pr-2">
                    <span className="text-slate-500 block text-[11px]">Received</span>
                    <span className="font-bold text-slate-900 dark:text-white">+{r.received.toLocaleString()}</span>
                  </div>
                  <div className="px-2">
                    <span className="text-slate-500 block text-[11px]">Dispatched</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      -{r.dispatched.toLocaleString()}
                    </span>
                  </div>
                  <div className="pl-2">
                    <span className="text-slate-500 block text-[11px]">Wastage</span>
                    <span
                      className={`font-bold ${
                        r.wastage > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {r.wastage.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {canEditStock && (
                    <>
                      <button
                        type="button"
                        onClick={() => openCheckModal(r.stock.product, 'check', r.current)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-[#2D8B19] hover:bg-[#257314] text-white text-xs font-bold shadow-xs"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Physical Check
                      </button>
                      <button
                        type="button"
                        onClick={() => openCheckModal(r.stock.product, 'add', r.current)}
                        className="h-9 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold"
                      >
                        + Add
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setHistoryStock(r.stock)}
                    className="h-9 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    History
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openDeleteModal(r.stock, r.current)}
                      title={`Delete product from ${matName.toLowerCase()} stock`}
                      className="h-9 px-3 rounded-full border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Physical Check / Add Stock Modal */}
      {checkModalProduct && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {checkMode === 'add'
                    ? `Add ${matName} Stock (+)`
                    : `Physical ${matName} Check`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {checkModalProduct}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckModalProduct(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCheckModal} className="p-5 space-y-4">
              {checkMode === 'check' ? (
                <>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-sm">
                    <span className="text-slate-600 dark:text-slate-300">
                      System Book Stock (expected):
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                      {activeCheckBookQty.toLocaleString()} pcs
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Physical Stock Count Found (pcs) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      autoFocus
                      value={physicalInput}
                      onChange={(e) => setPhysicalInput(e.target.value)}
                      placeholder="Enter physical count on shelf"
                      className="w-full px-3.5 py-2.5 text-base font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  {validPhysical && activeCheckStock && (
                    <div
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        diffWastage > 0
                          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                          : diffExcess > 0
                            ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900 text-sky-900 dark:text-sky-200'
                            : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                      }`}
                    >
                      {diffWastage > 0 ? (
                        <>
                          <div className="font-bold flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5" />
                            Wastage Detected: {diffWastage.toLocaleString()} pcs
                          </div>
                          <div>
                            Expected {activeCheckBookQty.toLocaleString()} pcs, found{' '}
                            {roundedPhysical.toLocaleString()} pcs. Stock will update to{' '}
                            {roundedPhysical.toLocaleString()} pcs and {diffWastage.toLocaleString()} pcs will be logged as wastage.
                          </div>
                        </>
                      ) : diffExcess > 0 ? (
                        <>
                          <div className="font-bold">
                            +{diffExcess.toLocaleString()} pcs Extra vs Book Stock
                          </div>
                          <div>
                            Stock will be updated from {activeCheckBookQty.toLocaleString()} to{' '}
                            {roundedPhysical.toLocaleString()} pcs (0 wastage).
                          </div>
                        </>
                      ) : (
                        <div className="font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Matches System Stock ({roundedPhysical.toLocaleString()} pcs · 0 wastage)
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Quantity to Add to {matName} Stock (pcs) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    inputMode="numeric"
                    autoFocus
                    value={physicalInput}
                    onChange={(e) => setPhysicalInput(e.target.value)}
                    placeholder="e.g. 1000"
                    className="w-full px-3.5 py-2.5 text-base font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:border-sky-600 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Current stock: {activeCheckBookQty.toLocaleString()} pcs
                    {validPhysical && roundedPhysical > 0
                      ? ` -> New stock: ${(activeCheckBookQty + roundedPhysical).toLocaleString()} pcs`
                      : ''}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Note / Wastage Reason (Optional)
                </label>
                <input
                  type="text"
                  value={checkNote}
                  onChange={(e) => setCheckNote(e.target.value)}
                  placeholder={
                    checkMode === 'add'
                      ? 'e.g. Opening stock / extra received'
                      : 'e.g. Damaged labels / pre-order physical count'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckModalProduct(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCheck}
                  className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {savingCheck
                    ? 'Saving...'
                    : checkMode === 'add'
                      ? `Add ${matName} Stock`
                      : 'Save Physical Count'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Check Unlisted Item Stock Modal */}
      {addItemOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Add / Check {matName} Stock
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pick a product or type its name to record opening / physical {matName.toLowerCase()} stock.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddItemOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewItemStock} className="p-5 space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Product Name *
                </label>
                <input
                  type="text"
                  value={newProductName}
                  onChange={(e) => {
                    setNewProductName(e.target.value);
                    setNewProductSearch(e.target.value);
                  }}
                  placeholder="Type to search or enter product name..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:border-sky-600 focus:outline-none"
                />
                {filteredKnownProducts.length > 0 && (
                  <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredKnownProducts.map((pName) => {
                      const st = packingStocks.find((s) => s.id === getPackingStockId(pName));
                      const cur = st ? (isLabel ? st.labelStock : st.outerStock) : 0;
                      return (
                        <button
                          key={pName}
                          type="button"
                          onClick={() => {
                            setNewProductName(pName);
                            setNewProductSearch('');
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/30 ${
                            newProductName.toLowerCase() === pName.toLowerCase()
                              ? 'bg-sky-50 dark:bg-sky-950/40 font-semibold'
                              : ''
                          }`}
                        >
                          <span className="truncate">{pName}</span>
                          {st && (
                            <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                              Stock: {cur.toLocaleString()}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setNewActionType('opening')}
                  className={`py-1.5 rounded-md font-semibold ${
                    newActionType === 'opening'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Set Physical Count
                </button>
                <button
                  type="button"
                  onClick={() => setNewActionType('receipt')}
                  className={`py-1.5 rounded-md font-semibold ${
                    newActionType === 'receipt'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Add Receipt (+)
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {newActionType === 'receipt' ? `Received ${matName} Qty *` : `Physical ${matName} Qty *`}
                </label>
                <input
                  type="number"
                  min={newActionType === 'receipt' ? '1' : '0'}
                  inputMode="numeric"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  placeholder="Enter quantity in pcs"
                  className="w-full px-3.5 py-2 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Remark (Optional)
                </label>
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="e.g. Store shelf physical count"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddItemOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCheck}
                  className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {savingCheck ? 'Saving...' : 'Save Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Ledger / History Modal */}
      {historyStock && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 w-full max-w-2xl max-h-[88vh] rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {historyStock.product} — {matName} Stock Ledger
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Current Stock:{' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {(isLabel ? historyStock.labelStock : historyStock.outerStock).toLocaleString()} pcs
                  </strong>{' '}
                  · Total Wastage:{' '}
                  <strong className="text-amber-700 dark:text-amber-400">
                    {(isLabel ? historyStock.labelWastageTotal : historyStock.outerWastageTotal).toLocaleString()} pcs
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStock(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 divide-y divide-slate-100 dark:divide-slate-800">
              {(() => {
                const typeLogs = (historyStock.logs || [])
                  .filter((l) => l.type === materialType)
                  .slice()
                  .reverse();
                if (!typeLogs.length) {
                  return (
                    <div className="py-12 text-center text-sm text-slate-500">
                      No {matName.toLowerCase()} stock transactions recorded yet.
                    </div>
                  );
                }
                return typeLogs.map((log, idx) => (
                  <div key={`${log.t}_${idx}`} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderLogKindBadge(log)}
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatShortDate(log.t)} · {formatTime(log.t)} · {log.by}
                        </span>
                      </div>
                      {log.kind === 'check' && (
                        <div className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          Book: {log.bookQty.toLocaleString()} → Physical:{' '}
                          {(log.physicalQty ?? 0).toLocaleString()} pcs
                          {log.wastage ? (
                            <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-400">
                              ({log.wastage.toLocaleString()} pcs wastage)
                            </span>
                          ) : log.excess ? (
                            <span className="ml-1.5 font-semibold text-sky-700 dark:text-sky-400">
                              (+{log.excess.toLocaleString()} extra)
                            </span>
                          ) : (
                            <span className="ml-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                              (Matched)
                            </span>
                          )}
                        </div>
                      )}
                      {log.note && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">{log.note}</div>
                      )}
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div
                        className={`text-sm font-bold ${
                          log.delta > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : log.delta < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {log.delta > 0 ? `+${log.delta.toLocaleString()}` : log.delta.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Bal:{' '}
                        {(log.kind === 'check' ? log.physicalQty ?? log.bookQty : log.bookQty).toLocaleString()}
                      </div>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Admin-only Delete Product Stock Modal */}
      {isAdmin && deleteTarget && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    Delete from Stock
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {deleteTarget.stock.product}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingStock}
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-900 dark:text-red-200 space-y-1.5">
                <div className="font-semibold">
                  Are you sure you want to remove &ldquo;{deleteTarget.stock.product}&rdquo; from {matName} Stock?
                </div>
                <div className="tabular-nums text-red-800/90 dark:text-red-300/90">
                  Current {matName} Stock: <strong>{deleteTarget.current.toLocaleString()} pcs</strong>
                </div>
                {deleteTarget.hasOtherActivity && (
                  <div className="pt-1 text-amber-800 dark:text-amber-300 font-medium tabular-nums">
                    This product also has {otherMatName} Stock ({deleteTarget.otherQty.toLocaleString()} pcs). You can remove only {matName} Stock or delete both completely.
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingStock}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                {deleteTarget.hasOtherActivity ? (
                  <>
                    <button
                      type="button"
                      disabled={deletingStock}
                      onClick={() => void handleConfirmDelete(materialType)}
                      className="px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 hover:bg-red-100 text-xs font-semibold disabled:opacity-60"
                    >
                      {deletingStock ? 'Deleting...' : `Remove ${matName} Only`}
                    </button>
                    <button
                      type="button"
                      disabled={deletingStock}
                      onClick={() => void handleConfirmDelete('all')}
                      className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      {deletingStock ? 'Deleting...' : 'Delete Both (Label & Outer)'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={deletingStock}
                    onClick={() => void handleConfirmDelete('all')}
                    className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {deletingStock ? 'Deleting...' : 'Delete Product Stock'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
