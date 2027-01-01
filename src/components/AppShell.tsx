import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  Building2,
  CalendarClock,
  ClipboardCheck,
  DatabaseBackup,
  Factory,
  FileSpreadsheet,
  FileText,
  History,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  SunMedium,
  Users,
  X,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { ENCYCLO_COMPANIES, NavPage, OrderItem, WorkspaceScope } from '../types/factory';
import { computePriority, getItemStatusText, isActiveItem } from '../lib/factoryLogic';
import { PriorityLabel } from './PriorityLabel';
import { ProductThumb } from './ProductThumb';
import { MobileInstallBanner, OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  digest: 'Morning Digest',
  pending: 'Pending Orders',
  parties: 'Active Parties',
  planning: 'Production Planning',
  'mat-l': 'Label Pending',
  'mat-o': 'Outer Pending',
  'mat-s': 'Label Pending',
  'mat-t': 'Tube Pending',
  'mat-b': 'Bottle Pending',
  'mat-c': 'Cap Pending',
  'mat-j': 'Jar Pending',
  'mat-all': 'All Pending Materials',
  'stock-l': 'Label Stock',
  'stock-o': 'Outer Stock',
  bills: 'Vendor Bill Entry',
  'vendor-history': 'Vendor History',
  reports: 'Daily & Pending Reports',
  'work-log': "Today's Work Log",
  sales: 'Total Sales',
  masters: 'Masters',
  team: 'Team & Access',
  backup: 'Backup & Restore',
};

export function AppShell({
  activePage,
  canGoBack = false,
  previousPage = null,
  onGoBack,
  onNavigate,
  onOpenNewOrder,
  onOpenRepeatOrder,
  onOpenOrderItem,
  onOpenTodayQueue,
  onOpenCommandPalette,
  children,
}: {
  activePage: NavPage;
  canGoBack?: boolean;
  previousPage?: NavPage | null;
  onGoBack?: () => void;
  onNavigate: (page: NavPage) => void;
  onOpenNewOrder: () => void;
  onOpenRepeatOrder?: () => void;
  onOpenOrderItem: (item: OrderItem) => void;
  onOpenTodayQueue: () => void;
  onOpenCommandPalette?: () => void;
  children: React.ReactNode;
}) {
  const {
    profile,
    can,
    orders,
    scopedOrders,
    ownParties,
    workspaceScope,
    setWorkspaceScope,
    ownCompanyFilter,
    setOwnCompanyFilter,
    getOrderType,
    darkMode,
    toggleDarkMode,
    signOutUser,
  } = useFactory();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (onOpenCommandPalette) return; // Handled globally by CommandPalette
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenCommandPalette]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const workspaceStats = useMemo(() => {
    let thirdPartyActive = 0;
    let ownActive = 0;
    const byOwnCompany: Record<string, number> = {};

    for (const c of ENCYCLO_COMPANIES) {
      byOwnCompany[c.name] = 0;
    }
    for (const p of ownParties) {
      if (
        p.active &&
        p.id !== 'pty_encyclo_wellness' &&
        p.id !== 'pty_encyclo_essentials' &&
        p.name.trim().toLowerCase() !== 'encyclo essentials' &&
        byOwnCompany[p.name] === undefined
      ) {
        byOwnCompany[p.name] = 0;
      }
    }

    for (const o of orders) {
      if (!isActiveItem(o)) continue;
      if (getOrderType(o) === 'own') {
        ownActive++;
        const key =
          o.party.trim().toLowerCase() === 'encyclo wellness'
            ? 'Encyclo Wellness Pvt. Ltd.'
            : o.party;
        byOwnCompany[key] = (byOwnCompany[key] || 0) + 1;
      } else {
        thirdPartyActive++;
      }
    }

    const ownCompanies = Object.keys(byOwnCompany);
    return {
      thirdPartyActive,
      ownActive,
      allActive: thirdPartyActive + ownActive,
      byOwnCompany,
      ownCompanies,
    };
  }, [getOrderType, orders, ownParties]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return scopedOrders
      .filter((o) =>
        `${o.product} ${o.party} ${o.ord} ${o.id} ${o.sec} ${getItemStatusText(o)}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);
  }, [scopedOrders, searchQuery]);

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        title: 'Operations',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
          { id: 'digest', label: 'Morning Digest', icon: SunMedium, visible: true },
          { id: 'pending', label: 'Pending Orders', icon: CalendarClock, visible: true },
          { id: 'parties', label: 'Active Parties', icon: Building2, visible: true },
          { id: 'planning', label: 'Production Planning', icon: Layers, visible: true },
        ],
      },
      {
        title: 'Packing & Vendors',
        items: [
          { id: 'bills', label: 'Vendor Bill Entry', icon: Receipt, visible: can('material') },
          { id: 'mat-l', label: 'Label Pending', icon: Package, visible: can('material') },
          { id: 'mat-o', label: 'Outer Pending', icon: Package, visible: can('material') },
          { id: 'mat-t', label: 'Tube Pending', icon: Package, visible: can('material') },
          { id: 'mat-b', label: 'Bottle Pending', icon: Package, visible: can('material') },
          { id: 'mat-c', label: 'Cap Pending', icon: Package, visible: can('material') },
          { id: 'mat-j', label: 'Jar Pending', icon: Package, visible: can('material') },
          { id: 'mat-all', label: 'All Materials', icon: ClipboardCheck, visible: can('material') },
          { id: 'vendor-history', label: 'Vendor History', icon: History, visible: can('material') },
        ],
      },
      {
        title: 'Packing Stock',
        items: [
          {
            id: 'stock-l',
            label: 'Label Stock',
            icon: Boxes,
            visible: true,
          },
          {
            id: 'stock-o',
            label: 'Outer Stock',
            icon: Boxes,
            visible: true,
          },
        ],
      },
      {
        title: 'Reports & Insights',
        items: [
          { id: 'reports', label: 'Daily & Pending Reports', icon: FileText, visible: true },
          { id: 'work-log', label: "Today's Work Log", icon: FileSpreadsheet, visible: true },
          { id: 'sales', label: 'Total Sales', icon: BarChart3, visible: can('values') },
        ],
      },
      {
        title: 'Setup',
        items: [
          { id: 'masters', label: 'Masters', icon: Users, visible: can('masters') || can('party') },
          { id: 'team', label: 'Team & Access', icon: ShieldCheck, visible: can('admin') },
          { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup, visible: can('admin') },
        ],
      },
    ],
    [can]
  );

  const handleSelectNav = (id: NavPage) => {
    onNavigate(id);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <Factory className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0" />
        <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
          Dolgy Factory
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => i.visible);
          if (!visibleItems.length) return null;
          return (
            <div key={group.title} className="space-y-1">
              <div className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-slate-500">
                {group.title}
              </div>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 lg:py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <div className="px-2 py-1.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {profile?.name || 'Admin'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {profile?.phone ? `${profile.role} · ${profile.phone}` : profile?.role || 'Team'}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Toggle theme"
            title="Switch light/dark theme"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
        <button
          type="button"
          onClick={signOutUser}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] lg:bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-20">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 z-50">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-24 lg:pb-0">
        {/* Mobile App Header (Blinkit-clean floating pill style — Desktop untouched) */}
        <header className="lg:hidden sticky top-0 z-20 bg-[#F4F6FA]/95 dark:bg-slate-950/95 backdrop-blur-md">
          <div className="h-[60px] px-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {canGoBack && onGoBack ? (
                <button
                  type="button"
                  onClick={onGoBack}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-slate-800 dark:text-slate-100 active:scale-95 transition-transform shrink-0"
                  aria-label="Go back"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.06)] shrink-0 active:scale-95 transition-transform"
                  aria-label="Dolgy Factory Home"
                >
                  <Factory className="w-5 h-5 text-[#2D8B19] dark:text-emerald-400 shrink-0" />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="font-display font-bold text-[18px] leading-tight tracking-tight text-slate-900 dark:text-white truncate">
                  {activePage === 'dashboard' ? 'Dolgy Factory' : PAGE_TITLES[activePage]}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen((v) => {
                    const next = !v;
                    if (next) {
                      setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
                    } else {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }
                    return next;
                  });
                }}
                className="w-10 h-10 flex items-center justify-center rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-slate-800 dark:text-slate-100 active:scale-95 transition-transform"
                aria-label="Search orders"
              >
                {mobileSearchOpen ? <X className="w-[18px] h-[18px]" /> : <Search className="w-[18px] h-[18px]" />}
              </button>
              {can('order') && onOpenRepeatOrder ? (
                <button
                  type="button"
                  onClick={onOpenRepeatOrder}
                  className="h-10 px-3.5 flex items-center gap-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-slate-900 dark:text-white text-xs font-bold active:scale-95 transition-transform whitespace-nowrap"
                  aria-label="Repeat order"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#2D8B19] dark:text-emerald-400" />
                  <span>Repeat</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-slate-700 dark:text-slate-200 active:scale-95 transition-transform"
                  aria-label="Toggle theme"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          {mobileSearchOpen && (
            <div className="px-3 pb-3 relative">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search product, party, order ID..."
                  className="w-full pl-10 pr-10 py-2.5 text-base rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {searchQuery.trim() && (
                <div className="absolute left-3 right-3 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl z-40 max-h-[60vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResults.length > 0 ? (
                    searchResults.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setMobileSearchOpen(false);
                          setSearchOpen(false);
                          setSearchQuery('');
                          onOpenOrderItem(o);
                        }}
                        className="w-full px-3.5 py-3 text-left active:bg-slate-50 dark:active:bg-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ProductThumb item={o} size="sm" enableZoom={false} />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {o.product}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {o.party} · {o.qty.toLocaleString()} pcs
                            </div>
                          </div>
                        </div>
                        <PriorityLabel priority={computePriority(o)} />
                      </button>
                    ))
                  ) : (
                    <div className="p-5 text-center text-xs text-slate-500 space-y-2">
                      <div>
                        No match in{' '}
                        <span className="font-semibold">
                          {workspaceScope === 'own'
                            ? ownCompanyFilter === 'ALL'
                              ? 'Encyclo Group'
                              : ownCompanyFilter
                            : workspaceScope === 'third_party'
                              ? 'Third Party'
                              : 'All Factory'}
                        </span>
                      </div>
                      {workspaceScope !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setWorkspaceScope('all')}
                          className="font-semibold text-sky-700 dark:text-sky-400 underline"
                        >
                          Search in All Factory
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </header>

        {/* Desktop Top Bar (Untouched) */}
        <header className="hidden lg:flex sticky top-0 z-10 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-8 items-center justify-between gap-8">
          {/* Zone 1: Page Breadcrumb / Back & Mobile Menu Trigger */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {canGoBack && onGoBack && (
              <button
                type="button"
                onClick={onGoBack}
                title={previousPage ? `Back to ${PAGE_TITLES[previousPage]}` : 'Go back'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Back</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0 min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors hidden sm:inline"
              >
                Factory
              </button>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate max-w-[140px] sm:max-w-none">
                {PAGE_TITLES[activePage]}
              </span>
            </div>
          </div>

          {/* Zone 2: Global Search (opens Ctrl+K Command Palette) */}
          <div ref={searchBoxRef} className="relative flex-1 max-w-md hidden sm:block">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search orders, parties, products..."
                className="w-full pl-9 pr-16 py-2 text-sm rounded-lg bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors"
              />
              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  className="absolute right-2 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                  title="Open quick search (Ctrl+K)"
                >
                  Ctrl+K
                </button>
              )}
            </div>

            {searchOpen && searchQuery.trim() && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden z-30 max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {searchResults.length > 0 ? (
                  searchResults.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        onOpenOrderItem(o);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProductThumb item={o} size="xs" enableZoom={false} />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {o.product}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {o.id} · {o.party}
                            {workspaceScope === 'all' && getOrderType(o) === 'own' ? ' · Own' : ''} · {getItemStatusText(o)}
                          </div>
                        </div>
                      </div>
                      <PriorityLabel priority={computePriority(o)} />
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                    <div>
                      No matching orders in{' '}
                      <span className="font-semibold">
                        {workspaceScope === 'own'
                          ? ownCompanyFilter === 'ALL'
                            ? 'Encyclo Group'
                            : ownCompanyFilter
                          : workspaceScope === 'third_party'
                            ? 'Third Party'
                            : 'All Factory'}
                      </span>
                      .
                    </div>
                    {workspaceScope !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setWorkspaceScope('all')}
                        className="font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                      >
                        Search in All Factory
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            {can('order') && onOpenRepeatOrder && (
              <button
                type="button"
                onClick={onOpenRepeatOrder}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                <span className="hidden sm:inline">Repeat Order</span>
                <span className="sm:hidden">Repeat</span>
              </button>
            )}
            {can('order') && (
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                New Order
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-3.5 sm:px-4 lg:px-8 py-3.5 lg:py-6">
          {/* Clean Workspace Switcher: Single scrollable row on mobile, unchanged on desktop */}
          <div className="mb-4 lg:mb-5 pb-3 lg:pb-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div
                className="flex lg:inline-flex items-center gap-1 p-1 rounded-xl lg:rounded-lg bg-slate-200/75 dark:bg-slate-800/90 overflow-x-auto no-scrollbar w-full lg:w-auto"
                role="tablist"
                aria-label="Workspace View"
              >
                {(
                  [
                    { id: 'third_party', label: 'Third Party', count: workspaceStats.thirdPartyActive },
                    { id: 'own', label: 'Encyclo Group', count: workspaceStats.ownActive },
                    { id: 'all', label: 'All Factory', count: workspaceStats.allActive },
                  ] as { id: WorkspaceScope; label: string; count: number }[]
                ).map((tab) => {
                  const active = workspaceScope === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setWorkspaceScope(tab.id)}
                      className={`flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-2.5 lg:px-3 py-2 lg:py-1.5 rounded-lg lg:rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`tabular-nums text-[11px] ${
                          active ? 'text-sky-700 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="hidden lg:block text-xs text-slate-500 dark:text-slate-400">
                {workspaceScope === 'third_party' && 'Customer / Third-Party manufacturing orders'}
                {workspaceScope === 'own' && 'Own brands — Encyclo Group internal manufacturing'}
                {workspaceScope === 'all' && 'Combined factory floor — Third Party + Encyclo Group'}
              </div>
            </div>

            {workspaceScope === 'own' && (
              <div className="flex overflow-x-auto no-scrollbar lg:flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOwnCompanyFilter('ALL')}
                  className={`px-2.5 py-1.5 lg:py-1 rounded-lg lg:rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    ownCompanyFilter === 'ALL'
                      ? 'border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  All Encyclo ({workspaceStats.ownActive})
                </button>
                {workspaceStats.ownCompanies.map((compName) => {
                  const selected = ownCompanyFilter.toLowerCase() === compName.toLowerCase();
                  const cnt = workspaceStats.byOwnCompany[compName] || 0;
                  return (
                    <button
                      key={compName}
                      type="button"
                      onClick={() => setOwnCompanyFilter(compName)}
                      className={`px-2.5 py-1.5 lg:py-1 rounded-lg lg:rounded-md text-xs font-medium border transition-colors tabular-nums whitespace-nowrap shrink-0 ${
                        selected
                          ? 'border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {compName} ({cnt})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {children}
        </main>
      </div>

      {/* Mobile Bottom App Navigation Bar (Blinkit-clean Style) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] px-1.5 pt-1.5 pb-safe">
        <div className="grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activePage === 'dashboard'
                ? 'text-[#2D8B19] dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] leading-tight">Home</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectNav('pending')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activePage === 'pending'
                ? 'text-[#2D8B19] dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            <CalendarClock className="w-5 h-5" />
            <span className="text-[10px] leading-tight">Orders</span>
          </button>

          {can('order') ? (
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="flex flex-col items-center justify-center -mt-3"
              aria-label="New Order"
            >
              <span className="w-11 h-11 rounded-2xl bg-[#2D8B19] dark:bg-emerald-600 text-white shadow-md shadow-emerald-900/20 flex items-center justify-center active:scale-95 transition-transform">
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-[10px] font-bold text-[#2D8B19] dark:text-emerald-400 mt-0.5 leading-tight">
                Order
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenTodayQueue}
              className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-slate-500 dark:text-slate-400 font-medium"
            >
              <ClipboardCheck className="w-5 h-5" />
              <span className="text-[10px] leading-tight">Today</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleSelectNav(can('material') ? 'mat-all' : 'planning')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activePage === 'mat-all' ||
              activePage.startsWith('mat-') ||
              (!can('material') && activePage === 'planning')
                ? 'text-[#2D8B19] dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            {can('material') ? <Package className="w-5 h-5" /> : <Layers className="w-5 h-5" />}
            <span className="text-[10px] leading-tight">
              {can('material') ? 'Materials' : 'Plan'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-slate-500 dark:text-slate-400 font-medium"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] leading-tight">Menu</span>
          </button>
        </div>
      </nav>
      <MobileInstallBanner />
      <OfflineIndicator />
    </div>
  );
}
