import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  ClipboardList,
  Database,
  Factory,
  History,
  IndianRupee,
  LayoutDashboard,
  Package,
  Plus,
  Receipt,
  Repeat2,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { NavPage, OrderItem, STAGES } from '../types/factory';
import { formatShortDate } from '../lib/factoryLogic';

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Pages' | 'Orders' | 'Parties' | 'Products' | 'Vendors';
  title: string;
  subtitle: string;
  icon: typeof Search;
  keywords: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenNewOrder,
  onOpenRepeatOrder,
  onSelectOrderItem,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: NavPage) => void;
  onOpenNewOrder: () => void;
  onOpenRepeatOrder: () => void;
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const { scopedOrders, parties, products, vendors, can, canViewValues } = useFactory();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    if (can('order')) {
      items.push(
        {
          id: 'act-new-order',
          group: 'Actions',
          title: 'Create New Order',
          subtitle: 'Add a fresh customer or own-company order',
          icon: Plus,
          keywords: 'new order create add entry',
          onSelect: () => {
            onClose();
            onOpenNewOrder();
          },
        },
        {
          id: 'act-repeat-order',
          group: 'Actions',
          title: 'Repeat Order',
          subtitle: 'Reorder an existing product with previous details',
          icon: Repeat2,
          keywords: 'repeat reorder again duplicate',
          onSelect: () => {
            onClose();
            onOpenRepeatOrder();
          },
        }
      );
    }

    const pages: { id: NavPage; title: string; subtitle: string; icon: typeof Search; show?: boolean; kw?: string }[] = [
      { id: 'dashboard', title: 'Dashboard', subtitle: 'Operations overview and urgent alerts', icon: LayoutDashboard, kw: 'home overview kpi' },
      { id: 'pending', title: 'Pending Orders', subtitle: 'Party-wise orders in progress', icon: ClipboardList, kw: 'active queue pending' },
      { id: 'parties', title: 'Active Parties', subtitle: 'Live customer order directory', icon: Building2, kw: 'clients customers directory' },
      { id: 'planning', title: 'Production Planning', subtitle: 'Schedule ready batches and line allocation', icon: Factory, kw: 'schedule batch line' },
      { id: 'mat-all', title: 'All Packing Materials', subtitle: 'Track pending labels, outers, bottles, caps, tubes', icon: Boxes, kw: 'pm material check receipt' },
      { id: 'stock-l', title: 'Label Stock', subtitle: 'Book vs physical label ledger', icon: Package, kw: 'inventory label' },
      { id: 'stock-o', title: 'Outer Stock', subtitle: 'Book vs physical outer box ledger', icon: Package, kw: 'inventory outer box' },
      { id: 'bills', title: 'Vendor Bills', subtitle: 'Record and reconcile supplier invoices', icon: Receipt, show: can('material'), kw: 'invoice payment bill' },
      { id: 'vendor-history', title: 'Vendor History', subtitle: 'Supplier order and receipt timeline', icon: Truck, show: can('material'), kw: 'supplier history ledger' },
      { id: 'reports', title: 'Reports', subtitle: 'Stage analytics, delays, and CSV export', icon: BarChart3, kw: 'analytics delay export csv chart' },
      { id: 'work-log', title: "Today's Work Log", subtitle: 'Audit trail of team updates and events', icon: History, kw: 'audit log activity trail' },
      { id: 'sales', title: 'Sales', subtitle: 'Monthly revenue charts and party breakdown', icon: TrendingUp, show: canViewValues, kw: 'revenue turnover money chart' },
      { id: 'masters', title: 'Masters', subtitle: 'Parties, products, sections, and vendors', icon: Settings, show: can('masters') || can('party'), kw: 'catalog setup product party vendor' },
      { id: 'team', title: 'Team Access', subtitle: 'Manage staff logins and permissions', icon: ShieldCheck, show: can('admin'), kw: 'users staff roles password' },
      { id: 'backup', title: 'Backup & Restore', subtitle: 'Export or import factory data JSON', icon: Database, show: can('admin'), kw: 'json restore download' },
    ];

    pages
      .filter((p) => p.show !== false)
      .forEach((p) => {
        items.push({
          id: `page-${p.id}`,
          group: 'Pages',
          title: p.title,
          subtitle: p.subtitle,
          icon: p.icon,
          keywords: `${p.title} ${p.subtitle} ${p.kw || ''}`,
          onSelect: () => {
            onClose();
            onNavigate(p.id);
          },
        });
      });

    // Recent/active orders first
    scopedOrders
      .filter((o) => !o.cancel)
      .slice(0, 120)
      .forEach((o) => {
        items.push({
          id: `ord-${o.id}`,
          group: 'Orders',
          title: `${o.product}${o.pack ? ` · ${o.pack}` : ''}`,
          subtitle: `${o.ord} · ${o.party} · ${STAGES[o.stage] || 'Active'}${o.d ? ` · ${formatShortDate(o.d)}` : ''}`,
          icon: IndianRupee,
          keywords: `${o.ord} ${o.party} ${o.product} ${o.sec} ${o.brand || ''}`,
          onSelect: () => {
            onClose();
            onSelectOrderItem(o);
          },
        });
      });

    parties.slice(0, 100).forEach((p) => {
      items.push({
        id: `pty-${p.id}`,
        group: 'Parties',
        title: p.name,
        subtitle: [p.city, p.person, p.mobile].filter(Boolean).join(' · ') || 'Customer party',
        icon: Users,
        keywords: `${p.name} ${p.city || ''} ${p.person || ''} ${p.mobile || ''}`,
        onSelect: () => {
          onClose();
          onNavigate('parties');
        },
      });
    });

    products.slice(0, 100).forEach((pr) => {
      items.push({
        id: `prd-${pr.id}`,
        group: 'Products',
        title: pr.name,
        subtitle: [pr.sec, pr.pack, pr.brand].filter(Boolean).join(' · ') || 'Catalog product',
        icon: Package,
        keywords: `${pr.name} ${pr.sec} ${pr.pack || ''} ${pr.brand || ''}`,
        onSelect: () => {
          onClose();
          onNavigate(can('masters') ? 'masters' : 'pending');
        },
      });
    });

    vendors.slice(0, 80).forEach((v) => {
      items.push({
        id: `vnd-${v.id}`,
        group: 'Vendors',
        title: v.name,
        subtitle: [v.mat, v.city, v.mobile].filter(Boolean).join(' · ') || 'Material vendor',
        icon: Truck,
        keywords: `${v.name} ${v.mat || ''} ${v.city || ''} ${v.mobile || ''}`,
        onSelect: () => {
          onClose();
          onNavigate(can('material') ? 'vendor-history' : 'masters');
        },
      });
    });

    return items;
  }, [scopedOrders, parties, products, vendors, can, canViewValues, onClose, onNavigate, onOpenNewOrder, onOpenRepeatOrder, onSelectOrderItem]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems.filter((i) => i.group === 'Actions' || i.group === 'Pages').slice(0, 14);
    }
    const tokens = q.split(/\s+/);
    const scored: { item: PaletteItem; score: number }[] = [];
    for (const item of allItems) {
      const hay = `${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
      if (!tokens.every((t) => hay.includes(t))) continue;
      const titleLower = item.title.toLowerCase();
      let score = 0;
      if (titleLower === q) score += 100;
      else if (titleLower.startsWith(q)) score += 60;
      else if (titleLower.includes(q)) score += 30;
      if (item.group === 'Actions') score += 20;
      if (item.group === 'Pages') score += 15;
      if (item.group === 'Orders') score += 10;
      scored.push({ item, score });
    }
    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map((s) => s.item);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/60 backdrop-blur-xs p-3 pt-[10vh] sm:pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search orders, parties, products, vendors, or jump to a page..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex items-center rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400"
          >
            Esc
          </button>
        </div>

        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No matches found for &ldquo;{query}&rdquo;. Try searching by order number, party name, or product.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              return (
                <div key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-3 pt-2 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                      isSelected
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-sky-700 text-white dark:bg-sky-600'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{item.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <ArrowRight
                      className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                        isSelected ? 'opacity-100 text-sky-700 dark:text-sky-400' : 'opacity-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Use ↑ ↓ arrows to navigate · Enter to open</span>
          <span className="font-mono">Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
}
