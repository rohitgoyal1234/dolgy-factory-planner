import { useEffect, useMemo, useState } from 'react';
import { Check, FileDown, MessageCircle, Search, X } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { MaterialKey, OrderItem } from '../types/factory';
import { buildWhatsAppHref, formatVendorMaterialOrderMessage } from '../lib/shareUtils';
import {
  PACKING_MATERIAL_GROUPS,
  PRIORITY_RANK,
  collectMaterialEntries,
  computePriority,
  daysUntilDispatch,
  formatFullDate,
  formatShortDate,
  getMaterialDisplayName,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getMaterialSortRank,
  getMaterialStatusLabel,
  isMaterialOverdue,
  vendorSupplies,
} from '../lib/factoryLogic';
import { generateVendorPendingPdf } from '../lib/vendorPdf';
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
    scopedOrders: orders,
    workspaceScope,
    ownCompanyFilter,
    getOrderType,
    vendors,
    can,
    recordMaterialReceipt,
    bulkRecordMaterialReceipt,
    closeMaterialShort,
    placePendingMaterialOrder,
    showToast,
  } = useFactory();
  const [statusTab, setStatusTab] = useState<'Pending' | 'Late' | 'Received' | 'All'>('Pending');
  const [vendorFilter, setVendorFilter] = useState('');
  const [matTypeFilter, setMatTypeFilter] = useState<'all' | 'l+s' | 'o' | 'i' | 'b' | 'c' | 't' | 'j'>('all');
  const [sortBy, setSortBy] = useState<'ed' | 'vendor' | 'material' | 'priority' | 'dispatch' | 'party'>('ed');
  const [search, setSearch] = useState('');
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});
  const [poVendorInputs, setPoVendorInputs] = useState<Record<string, string>>({});
  const [poQtyInputs, setPoQtyInputs] = useState<Record<string, string>>({});
  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>({});
  const [bulkReceiving, setBulkReceiving] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfVendor, setPdfVendor] = useState('');
  const [pdfOverdueOnly, setPdfOverdueOnly] = useState(false);

  useEffect(() => {
    setVendorFilter('');
    setMatTypeFilter('all');
    setPdfModalOpen(false);
    setSelectedRows({});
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

  const activeGroupEntriesForPdf = useMemo(() => {
    const activeGroup =
      materialFilter === 'all' && matTypeFilter !== 'all'
        ? PACKING_MATERIAL_GROUPS.find((g) => g.id === matTypeFilter)
        : undefined;
    return allEntries.filter(
      (e) =>
        !e.mat.pendingOrder &&
        getMaterialPendingQty(e.mat) > 0 &&
        (!activeGroup || activeGroup.keys.includes(e.key))
    );
  }, [allEntries, matTypeFilter, materialFilter]);

  const pdfVendorSummaries = useMemo(() => {
    const map = new Map<string, { vendor: string; count: number; pendingQty: number; overdueCount: number }>();
    for (const e of activeGroupEntriesForPdf) {
      const name = e.mat.vendor || 'Unknown Vendor';
      const cur = map.get(name) || { vendor: name, count: 0, pendingQty: 0, overdueCount: 0 };
      cur.count += 1;
      cur.pendingQty += getMaterialPendingQty(e.mat);
      if (isMaterialOverdue(e.mat)) cur.overdueCount += 1;
      map.set(name, cur);
    }
    return [...map.values()].sort((a, b) => a.vendor.localeCompare(b.vendor));
  }, [activeGroupEntriesForPdf]);

  const pdfPreviewStats = useMemo(() => {
    const matched = activeGroupEntriesForPdf.filter((e) => {
      if (pdfVendor && e.mat.vendor !== pdfVendor) return false;
      if (pdfOverdueOnly && !isMaterialOverdue(e.mat)) return false;
      return true;
    });
    return {
      count: matched.length,
      totalPending: matched.reduce((s, e) => s + getMaterialPendingQty(e.mat), 0),
    };
  }, [activeGroupEntriesForPdf, pdfOverdueOnly, pdfVendor]);

  const openPdfExportModal = () => {
    const preselectedVendor =
      vendorFilter && vendorFilter !== 'To be ordered later' ? vendorFilter : '';
    setPdfVendor(preselectedVendor);
    setPdfOverdueOnly(statusTab === 'Late');
    setPdfModalOpen(true);
  };

  const pdfScopeLabel =
    workspaceScope === 'own'
      ? ownCompanyFilter === 'ALL'
        ? 'Encyclo Group'
        : ownCompanyFilter
      : workspaceScope === 'third_party'
        ? 'Third Party'
        : undefined;

  const handleDownloadVendorPdf = () => {
    try {
      const matchedVendor = pdfVendor
        ? vendors.find((v) => v.name.toLowerCase() === pdfVendor.toLowerCase())
        : undefined;
      const res = generateVendorPendingPdf({
        materialFilter,
        title,
        entries: activeGroupEntriesForPdf,
        vendorName: pdfVendor || undefined,
        vendorInfo: matchedVendor,
        overdueOnly: pdfOverdueOnly,
        scopeLabel: pdfScopeLabel,
      });
      setPdfModalOpen(false);
      showToast(
        `PDF downloaded (${res.count} item${res.count === 1 ? '' : 's'}, ${res.totalPending.toLocaleString()} pcs)`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate PDF.', 'error');
    }
  };

  const receivableFiltered = useMemo(
    () =>
      filtered.filter((e) => !e.mat.pendingOrder && getMaterialPendingQty(e.mat) > 0),
    [filtered]
  );

  const selectedReceivableEntries = useMemo(
    () =>
      receivableFiltered.filter(
        (e) => selectedRows[`${e.item.id}_${e.key}_${e.index}`]
      ),
    [receivableFiltered, selectedRows]
  );

  const vendorFollowUpRows = useMemo(() => {
    const map = new Map<
      string,
      {
        vendor: string;
        phone: string;
        entries: { item: OrderItem; matKey: MaterialKey; order: (typeof filtered)[number]['mat'] }[];
        overdueCount: number;
      }
    >();
    for (const e of activeGroupEntriesForPdf) {
      const name = e.mat.vendor || 'Unknown Vendor';
      const vObj = vendors.find((v) => v.name.toLowerCase() === name.toLowerCase());
      const cur = map.get(name) || {
        vendor: name,
        phone: vObj?.wa || vObj?.mobile || '',
        entries: [],
        overdueCount: 0,
      };
      cur.entries.push({ item: e.item, matKey: e.key, order: e.mat });
      if (isMaterialOverdue(e.mat)) cur.overdueCount += 1;
      map.set(name, cur);
    }
    return [...map.values()].sort((a, b) => b.overdueCount - a.overdueCount || b.entries.length - a.entries.length);
  }, [activeGroupEntriesForPdf, vendors]);

  const handleBulkReceiveSelected = async () => {
    if (selectedReceivableEntries.length === 0) return;
    setBulkReceiving(true);
    try {
      const payload = selectedReceivableEntries.map((e) => ({
        itemId: e.item.id,
        key: e.key,
        index: e.index,
        qty: getMaterialPendingQty(e.mat),
      }));
      const count = await bulkRecordMaterialReceipt(payload);
      if (count > 0) setSelectedRows({});
    } finally {
      setBulkReceiving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
            {title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {filtered.length} order{filtered.length === 1 ? '' : 's'}
            {materialFilter === 'l' ? ' · Includes Label & Sleeve' : ''} ·{' '}
            {totalPendingQty.toLocaleString()} pieces pending delivery
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={activeGroupEntriesForPdf.length === 0}
            onClick={openPdfExportModal}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold transition-colors disabled:opacity-50 shadow-xs"
          >
            <FileDown className="w-3.5 h-3.5" />
            Vendor PDF
          </button>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-full overflow-x-auto no-scrollbar max-w-full">
            {(['Pending', 'Late', 'Received', 'All'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusTab(tab)}
                className={`px-3 py-1.5 text-xs font-bold rounded-full transition-colors tabular-nums whitespace-nowrap shrink-0 ${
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
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, party, vendor, or order ID..."
            className="w-full h-10 pl-10 pr-4 text-sm rounded-full border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
          />
        </div>
        {materialFilter === 'all' && (
          <select
            value={matTypeFilter}
            onChange={(e) =>
              setMatTypeFilter(e.target.value as 'all' | 'l+s' | 'o' | 'b' | 'c' | 't' | 'j')
            }
            className="h-10 px-4 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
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
          className="h-10 px-4 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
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
          className="h-10 px-4 text-xs font-semibold rounded-full border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.03)] focus:border-[#2D8B19] focus:outline-none"
        >
          <option value="ed">Sort: Expected Date</option>
          <option value="material">Sort: Packing Material</option>
          <option value="vendor">Sort: Vendor (A to Z)</option>
          <option value="priority">Sort: Most Urgent</option>
          <option value="dispatch">Sort: Earliest Dispatch</option>
          <option value="party">Sort: Party (A to Z)</option>
        </select>
      </div>

      {/* Vendor 1-Click WhatsApp Follow-Up Strip */}
      {vendorFollowUpRows.length > 0 && statusTab !== 'Received' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
            Quick Follow-up:
          </span>
          {vendorFollowUpRows.slice(0, 8).map((vf) => {
            const msg = formatVendorMaterialOrderMessage(vf.vendor, vf.entries);
            return (
              <a
                key={vf.vendor}
                href={buildWhatsAppHref(msg, vf.phone)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Send WhatsApp follow-up to ${vf.vendor} (${vf.entries.length} pending)`}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition-colors whitespace-nowrap ${
                  vf.overdueCount > 0
                    ? 'border-amber-200 dark:border-amber-800 bg-[#FFF8EB] dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-950/70'
                    : 'border-emerald-200 dark:border-emerald-900 bg-[#EEFBF0] dark:bg-emerald-950/30 text-[#2D8B19] dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                {vf.vendor} ({vf.entries.length}
                {vf.overdueCount > 0 ? ` · ${vf.overdueCount} late` : ''})
              </a>
            );
          })}
        </div>
      )}

      {/* Bulk Receive Action Bar */}
      {canEditMat && receivableFiltered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] text-xs">
          <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={
                receivableFiltered.length > 0 &&
                selectedReceivableEntries.length === receivableFiltered.length
              }
              onChange={(e) => {
                if (e.target.checked) {
                  const all: Record<string, boolean> = {};
                  for (const r of receivableFiltered) {
                    all[`${r.item.id}_${r.key}_${r.index}`] = true;
                  }
                  setSelectedRows(all);
                } else {
                  setSelectedRows({});
                }
              }}
              className="rounded border-slate-300 dark:border-slate-600 accent-[#2D8B19]"
            />
            Select all receivable ({receivableFiltered.length})
          </label>
          {selectedReceivableEntries.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedRows({})}
                className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkReceiving}
                onClick={() => void handleBulkReceiveSelected()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold disabled:opacity-60 shadow-xs"
              >
                <Check className="w-3.5 h-3.5" />
                {bulkReceiving
                  ? 'Receiving...'
                  : `Receive Full (${selectedReceivableEntries.length})`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Entries List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No packing material orders match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
          {filtered.map((entry) => {
            const { item, mat, index, key } = entry;
            const rowKey = `${item.id}_${key}_${index}`;
            const rcv = getMaterialReceivedQty(mat);
            const pnd = getMaterialPendingQty(mat);
            const late = isMaterialOverdue(mat);
            const statusLbl = getMaterialStatusLabel(mat);
            const matName = getMaterialDisplayName(item, key);
            const canSelectRow = canEditMat && !mat.pendingOrder && pnd > 0;
            const isChecked = Boolean(selectedRows[rowKey]);

            return (
              <div
                key={rowKey}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 space-y-3 shadow-[0_2px_12px_rgba(15,23,42,0.03)] transition-colors ${
                  isChecked
                    ? 'border-[#2D8B19] ring-1 ring-[#2D8B19]/30 dark:border-emerald-500'
                    : 'border-slate-200/70 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {canSelectRow && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) =>
                          setSelectedRows((prev) => ({
                            ...prev,
                            [rowKey]: e.target.checked,
                          }))
                        }
                        aria-label={`Select ${item.product} ${matName}`}
                        className="rounded border-slate-300 dark:border-slate-600 accent-[#2D8B19] shrink-0"
                      />
                    )}
                    <div className="w-14 h-14 rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-1">
                      <ProductThumb item={item} size="md" />
                    </div>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectOrderItem(item)}
                        className="text-sm font-bold text-slate-900 dark:text-white hover:text-[#2D8B19] dark:hover:text-emerald-400 text-left truncate block max-w-full"
                      >
                        {item.product}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.party}
                        {workspaceScope === 'all' && getOrderType(item) === 'own' ? ' · Own' : ''} · {item.id} · {matName}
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
                      {(mat.pendingOrder ? item.qty || mat.req : mat.qty).toLocaleString()}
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
                              className="px-4 py-1.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold shadow-xs"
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
                      Order Date: {formatFullDate(mat.od)} · Expected: {formatShortDate(mat.ed)}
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
                          className="flex-1 min-w-[110px] h-10 md:h-9 px-3.5 text-sm rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setQtyInputs((prev) => ({ ...prev, [rowKey]: String(pnd) }))
                          }
                          className="h-10 md:h-9 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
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
                          className="h-10 md:h-9 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold shadow-xs"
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

      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setPdfModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Download Vendor Pending PDF
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {title} · Includes Date of Order, Pending Qty &amp; Expected Date
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Select Vendor
                </label>
                <select
                  value={pdfVendor}
                  onChange={(e) => setPdfVendor(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">
                    All Vendors ({activeGroupEntriesForPdf.length} items)
                  </option>
                  {pdfVendorSummaries.map((vs) => (
                    <option key={vs.vendor} value={vs.vendor}>
                      {vs.vendor} ({vs.count} item{vs.count === 1 ? '' : 's'} · {vs.pendingQty.toLocaleString()} pcs)
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pdfOverdueOnly}
                  onChange={(e) => setPdfOverdueOnly(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-sky-700"
                />
                Include overdue items only
              </label>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs tabular-nums flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  Items in PDF: <strong className="text-slate-900 dark:text-white">{pdfPreviewStats.count}</strong>
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  Pending Qty: <strong className="text-sky-700 dark:text-sky-400">{pdfPreviewStats.totalPending.toLocaleString()} pcs</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="px-4 py-2 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pdfPreviewStats.count === 0}
                onClick={handleDownloadVendorPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
