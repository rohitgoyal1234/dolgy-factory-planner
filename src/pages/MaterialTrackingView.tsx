import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { MaterialKey, OrderItem } from '../types/factory';
import {
  PACKING_MATERIAL_GROUPS,
  PRIORITY_RANK,
  collectMaterialEntries,
  computePriority,
  daysUntilDispatch,
  formatShortDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getMaterialSortRank,
  getMaterialStatusLabel,
  isMaterialOverdue,
  vendorSupplies,
} from '../lib/factoryLogic';
import { MaterialStateLabel } from '../components/PriorityLabel';
import { ProductThumb } from '../components/ProductThumb';
import { formatFirestoreErrorMessage } from '../lib/firebase';

export function MaterialTrackingView({
  materialFilter,
  onSelectOrderItem,
}: {
  materialFilter: MaterialKey | 'all';
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const {
    orders,
    vendors,
    can,
    recordMaterialReceipt,
    closeMaterialShort,
    placePendingMaterialOrder,
    showToast,
  } = useFactory();
  const [statusTab, setStatusTab] = useState<'Pending' | 'Late' | 'Received' | 'All'>('Pending');
  const [vendorFilter, setVendorFilter] = useState('');
  const [matTypeFilter, setMatTypeFilter] = useState<'all' | 'l+s' | 'o' | 'b' | 'c' | 't' | 'j'>('all');
  const [sortBy, setSortBy] = useState<'ed' | 'vendor' | 'material' | 'priority' | 'dispatch' | 'party'>('ed');
  const [search, setSearch] = useState('');
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});
  const [poVendorInputs, setPoVendorInputs] = useState<Record<string, string>>({});
  const [poQtyInputs, setPoQtyInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    setVendorFilter('');
    setMatTypeFilter('all');
  }, [materialFilter]);

  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);

  const allEntries = useMemo(
    () =>
      collectMaterialEntries(orders, materialFilter === 'l' ? 'l+s' : materialFilter).filter(
        (e) => !e.item.cancel
      ),
    [materialFilter, orders]
  );

  const vendorNames = useMemo(
    () => [...new Set(allEntries.map((e) => e.mat.vendor))].sort(),
    [allEntries]
  );

  const counts = useMemo(
    () => ({
      Pending: allEntries.filter((e) => getMaterialPendingQty(e.mat) > 0).length,
      Late: allEntries.filter((e) => isMaterialOverdue(e.mat)).length,
      Received: allEntries.filter((e) => getMaterialPendingQty(e.mat) === 0).length,
      All: allEntries.length,
    }),
    [allEntries]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const vendorKey = (v: string) =>
      !v || v === 'To be ordered later' ? '~~~~' : v.toLowerCase();
    const activeGroup =
      materialFilter === 'all' && matTypeFilter !== 'all'
        ? PACKING_MATERIAL_GROUPS.find((g) => g.id === matTypeFilter)
        : undefined;

    return allEntries
      .filter((e) => {
        if (activeGroup && !activeGroup.keys.includes(e.key)) return false;
        if (vendorFilter && e.mat.vendor !== vendorFilter) return false;
        if (
          q &&
          !`${e.item.product} ${e.item.party} ${e.item.id} ${e.mat.vendor}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        if (statusTab === 'Pending') return getMaterialPendingQty(e.mat) > 0;
        if (statusTab === 'Late') return isMaterialOverdue(e.mat);
        if (statusTab === 'Received') return getMaterialPendingQty(e.mat) === 0;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'material') {
          return (
            getMaterialSortRank(a.key) - getMaterialSortRank(b.key) ||
            a.mat.ed.localeCompare(b.mat.ed) ||
            a.item.party.localeCompare(b.item.party)
          );
        }
        if (sortBy === 'vendor') {
          return (
            vendorKey(a.mat.vendor).localeCompare(vendorKey(b.mat.vendor)) ||
            a.mat.ed.localeCompare(b.mat.ed) ||
            a.item.party.localeCompare(b.item.party)
          );
        }
        if (sortBy === 'priority') {
          return (
            PRIORITY_RANK[computePriority(a.item)] - PRIORITY_RANK[computePriority(b.item)] ||
            a.mat.ed.localeCompare(b.mat.ed)
          );
        }
        if (sortBy === 'dispatch') {
          return (
            daysUntilDispatch(a.item) - daysUntilDispatch(b.item) ||
            a.mat.ed.localeCompare(b.mat.ed)
          );
        }
        if (sortBy === 'party') {
          return (
            a.item.party.localeCompare(b.item.party) ||
            a.mat.ed.localeCompare(b.mat.ed)
          );
        }
        return a.mat.ed.localeCompare(b.mat.ed);
      });
  }, [allEntries, matTypeFilter, materialFilter, search, sortBy, statusTab, vendorFilter]);

  const totalPendingQty = useMemo(
    () => filtered.reduce((sum, e) => sum + getMaterialPendingQty(e.mat), 0),
    [filtered]
  );

  const title =
    materialFilter === 'l'
      ? 'Label Pending'
      : materialFilter === 'o'
        ? 'Outer Pending'
        : materialFilter === 's'
          ? 'Sleeve Pending'
          : materialFilter === 't'
            ? 'Tube Pending'
            : materialFilter === 'b'
              ? 'Bottle Pending'
              : materialFilter === 'c'
                ? 'Cap Pending'
                : materialFilter === 'j'
                  ? 'Jar Pending'
                  : 'All Packing Materials';

  const canEditMat = can('material');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {filtered.length} order{filtered.length === 1 ? '' : 's'}
            {materialFilter === 'l' ? ' · Includes Label & Sleeve' : ''} ·{' '}
            {totalPendingQty.toLocaleString()} pieces pending delivery
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          {(['Pending', 'Late', 'Received', 'All'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors tabular-nums ${
                statusTab === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab} ({counts[tab]})
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, party, vendor, or order ID..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          />
        </div>
        {materialFilter === 'all' && (
          <select
            value={matTypeFilter}
            onChange={(e) =>
              setMatTypeFilter(e.target.value as 'all' | 'l+s' | 'o' | 'b' | 'c' | 't' | 'j')
            }
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <option value="all">All Packing Materials</option>
            {PACKING_MATERIAL_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        )}
        <select
          value={vendorFilter}
          onChange={(e) => setVendorFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <option value="">All Vendors</option>
          {vendorNames.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) =>
            setSortBy(
              e.target.value as 'ed' | 'vendor' | 'material' | 'priority' | 'dispatch' | 'party'
            )
          }
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <option value="ed">Sort: Expected Date</option>
          <option value="material">Sort: Packing Material (Label, Outer, Bottle, Cap...)</option>
          <option value="vendor">Sort: Vendor (A to Z)</option>
          <option value="priority">Sort: Most Urgent</option>
          <option value="dispatch">Sort: Earliest Dispatch</option>
          <option value="party">Sort: Party (A to Z)</option>
        </select>
      </div>

      {/* Entries List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No packing material orders match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((entry) => {
            const { item, mat, index, key } = entry;
            const rowKey = `${item.id}_${key}_${index}`;
            const rcv = getMaterialReceivedQty(mat);
            const pnd = getMaterialPendingQty(mat);
            const late = isMaterialOverdue(mat);
            const statusLbl = getMaterialStatusLabel(mat);
            const matName = getMaterialDisplayName(item, key);

            return (
              <div
                key={rowKey}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductThumb item={item} size="lg" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectOrderItem(item)}
                        className="text-sm font-bold text-slate-900 dark:text-white hover:text-sky-700 dark:hover:text-sky-400 text-left truncate block max-w-full"
                      >
                        {item.product}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.party} · {item.id} · {matName}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <MaterialStateLabel label={statusLbl} />
                  </div>
                </div>

                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Vendor: {mat.vendor}
                </div>

                <div className="grid grid-cols-3 gap-3 py-2 border-y border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {mat.pendingOrder ? 'Required' : 'Ordered'}
                    </span>
                    <span className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                      {(mat.pendingOrder ? mat.req : mat.qty).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Received</span>
                    <span className="font-bold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {rcv.toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Pending</span>
                    <span className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                      {pnd.toLocaleString()}
                    </span>
                  </div>
                </div>

                {mat.pendingOrder ? (
                  <div className="space-y-2.5">
                    <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                      Order Pending — marked Order Later, PO not placed yet
                    </div>
                    {(canEditMat || (can('design') && item.stage <= 2)) && (() => {
                      const matching = activeVendors.filter((v) => vendorSupplies(v.mat, matName));
                      const vList = matching.length ? matching : activeVendors;
                      return (
                        <div className="space-y-2 pt-1">
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={poVendorInputs[rowKey] || ''}
                              onChange={(e) =>
                                setPoVendorInputs((prev) => ({ ...prev, [rowKey]: e.target.value }))
                              }
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="">Choose vendor</option>
                              {vList.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name} ({v.days}d)
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min="1"
                              inputMode="numeric"
                              value={poQtyInputs[rowKey] ?? String(item.qty)}
                              onChange={(e) =>
                                setPoQtyInputs((prev) => ({ ...prev, [rowKey]: e.target.value }))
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
                                  await placePendingMaterialOrder(item.id, key, index, {
                                    key,
                                    label: matName,
                                    mode: 'order',
                                    vendorId: poVendorInputs[rowKey] || '',
                                    qty: Number(poQtyInputs[rowKey] ?? item.qty) || 0,
                                  });
                                } catch (err) {
                                  showToast(
                                    formatFirestoreErrorMessage(err, 'Failed to place order'),
                                    'error'
                                  );
                                }
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold"
                            >
                              Place Order Now
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <>
                    <div
                      className={`text-xs tabular-nums ${
                        late
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Ordered {formatShortDate(mat.od)} · Expected {formatShortDate(mat.ed)}
                      {late ? ' (Overdue)' : ''}
                    </div>

                    {pnd > 0 && canEditMat && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="number"
                          min="1"
                          inputMode="numeric"
                          value={qtyInputs[rowKey] || ''}
                          onChange={(e) =>
                            setQtyInputs((prev) => ({ ...prev, [rowKey]: e.target.value }))
                          }
                          placeholder="Received now"
                          className="flex-1 min-w-[110px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setQtyInputs((prev) => ({ ...prev, [rowKey]: String(pnd) }))
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Full
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const q = Number(qtyInputs[rowKey]) || 0;
                            try {
                              await recordMaterialReceipt(item.id, key, index, q);
                              if (q > 0) {
                                setQtyInputs((prev) => ({ ...prev, [rowKey]: '' }));
                              }
                            } catch (err) {
                              showToast(
                                formatFirestoreErrorMessage(err, 'Failed to save material receipt'),
                                'error'
                              );
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 text-white text-xs font-semibold"
                        >
                          Receive
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await closeMaterialShort(item.id, key, index);
                            } catch (err) {
                              showToast(
                                formatFirestoreErrorMessage(err, 'Failed to close material short'),
                                'error'
                              );
                            }
                          }}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white underline ml-auto"
                        >
                          No more coming
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
