import { useCallback, useEffect, useRef, useState } from 'react';
import { FactoryProvider, useFactory } from './context/FactoryContext';
import { DrilldownState, NavPage, OrderItem } from './types/factory';
import { getTodayActionItems, hasPendingMaterialCheck } from './lib/factoryLogic';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { ToastStack } from './components/ToastStack';
import { NewOrderModal } from './components/NewOrderModal';
import { MaterialOrderModal } from './components/MaterialOrderModal';
import { OrderDrilldownModal } from './components/OrderDrilldownModal';
import { OrderItemDrawer } from './components/OrderItemDrawer';
import { MaterialCheckPage } from './components/MaterialCheckPage';
import { CommandPalette } from './components/CommandPalette';
import { BulkOrderImportModal } from './components/BulkOrderImportModal';
import { DashboardView } from './pages/DashboardView';
import { DigestView } from './pages/DigestView';
import { PublicTrackingView } from './pages/PublicTrackingView';
import { MaterialTrackingView } from './pages/MaterialTrackingView';
import { PackingStockView } from './pages/PackingStockView';
import { VendorBillView } from './pages/VendorBillView';
import { VendorHistoryView } from './pages/VendorHistoryView';
import { ProductionPlanningView } from './pages/ProductionPlanningView';
import { PendingOrdersView } from './pages/PendingOrdersView';
import { ActivePartiesView } from './pages/ActivePartiesView';
import { ReportsView } from './pages/ReportsView';
import { TodayWorkView } from './pages/TodayWorkView';
import { SalesView } from './pages/SalesView';
import { MastersView } from './pages/MastersView';
import { TeamAccessView } from './pages/TeamAccessView';
import { BackupView } from './pages/BackupView';

function FactoryWorkspace() {
  const { orders, scopedOrders, workspaceScope, ownCompanyFilter, can, canViewValues } = useFactory();
  const [pageHistory, setPageHistory] = useState<NavPage[]>(['dashboard']);
  const [selectedOrderItem, setSelectedOrderItem] = useState<OrderItem | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [orderModalMode, setOrderModalMode] = useState<'new' | 'repeat' | null>(null);
  const [prefillOrderItem, setPrefillOrderItem] = useState<OrderItem | null>(null);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [materialModalItem, setMaterialModalItem] = useState<OrderItem | null>(null);
  const [materialCheckItem, setMaterialCheckItem] = useState<OrderItem | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activePage = pageHistory[pageHistory.length - 1] || 'dashboard';
  const previousPage: NavPage | null =
    pageHistory.length > 1
      ? pageHistory[pageHistory.length - 2]
      : activePage !== 'dashboard'
        ? 'dashboard'
        : null;
  const canGoBack = pageHistory.length > 1 || activePage !== 'dashboard';

  const navigateTo = useCallback((nextPage: NavPage) => {
    setPageHistory((prev) => {
      const current = prev[prev.length - 1] || 'dashboard';
      if (current === nextPage) return prev;
      try {
        window.history.pushState({ page: nextPage }, '');
      } catch {
        // Ignore history restrictions in embedded frames
      }
      return [...prev.slice(-29), nextPage];
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goBack = useCallback(() => {
    setPageHistory((prev) => {
      if (prev.length > 1) return prev.slice(0, -1);
      return ['dashboard'];
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const overlaysRef = useRef({
    material: false,
    checkPage: false,
    drawer: false,
    drilldown: false,
    orderModal: false,
    bulkImport: false,
  });
  overlaysRef.current = {
    material: Boolean(materialModalItem),
    checkPage: Boolean(materialCheckItem),
    drawer: Boolean(selectedOrderItem),
    drilldown: Boolean(drilldown),
    orderModal: orderModalMode !== null,
    bulkImport: bulkImportOpen,
  };

  useEffect(() => {
    const onPopState = () => {
      const ov = overlaysRef.current;
      if (ov.bulkImport) {
        setBulkImportOpen(false);
        try {
          window.history.pushState({ overlay: 'kept' }, '');
        } catch {
          // Ignore
        }
        return;
      }
      if (ov.material) {
        setMaterialModalItem(null);
        try {
          window.history.pushState({ overlay: 'kept' }, '');
        } catch {
          // Ignore
        }
        return;
      }
      if (ov.checkPage) {
        setMaterialCheckItem(null);
        try {
          window.history.pushState({ overlay: 'kept' }, '');
        } catch {
          // Ignore
        }
        return;
      }
      if (ov.orderModal) {
        setOrderModalMode(null);
        setPrefillOrderItem(null);
        try {
          window.history.pushState({ overlay: 'kept' }, '');
        } catch {
          // Ignore
        }
        return;
      }
      if (ov.drawer) {
        setSelectedOrderItem(null);
        try {
          window.history.pushState({ overlay: 'kept' }, '');
        } catch {
          // Ignore
        }
        return;
      }
      if (ov.drilldown) {
        setDrilldown(null);
        try {
          window.history.pushState({ overlay: 'kept' }, '');
        } catch {
          // Ignore
        }
        return;
      }
      setPageHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : ['dashboard']));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleOpenFullOrder = (ord: string) => {
    const items = orders.filter((x) => x.ord === ord && !x.cancel);
    setDrilldown({
      title: `Order ${ord}`,
      items,
      hideValues: !canViewValues,
    });
  };

  const handleOpenTodayQueue = () => {
    const queue = getTodayActionItems(scopedOrders);
    const scopeSuffix =
      workspaceScope === 'own'
        ? ownCompanyFilter === 'ALL'
          ? ' · Encyclo Group'
          : ` · ${ownCompanyFilter}`
        : workspaceScope === 'third_party'
          ? ' · Third Party'
          : '';
    setDrilldown({
      title: `Today's Action Queue${scopeSuffix}`,
      items: queue.map((q) => q.item),
    });
  };

  const handleSelectOrderItem = useCallback((it: OrderItem) => {
    if (hasPendingMaterialCheck(it)) {
      setMaterialCheckItem(it);
    } else {
      setSelectedOrderItem(it);
    }
  }, []);

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return (
          <DashboardView
            onNavigate={navigateTo}
            onOpenNewOrder={() => setOrderModalMode('new')}
            onOpenRepeatOrder={() => setOrderModalMode('repeat')}
            onSelectOrderItem={handleSelectOrderItem}
            onOpenDrilldown={setDrilldown}
          />
        );
      case 'digest':
        return (
          <DigestView
            onSelectOrderItem={handleSelectOrderItem}
            onNavigate={navigateTo}
          />
        );
      case 'pending':
        return (
          <PendingOrdersView
            onSelectOrderItem={handleSelectOrderItem}
            onOpenBulkImport={() => setBulkImportOpen(true)}
          />
        );
      case 'parties':
        return <ActivePartiesView onOpenDrilldown={setDrilldown} />;
      case 'planning':
        return <ProductionPlanningView onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-l':
      case 'mat-s':
        return <MaterialTrackingView materialFilter="l" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-o':
        return <MaterialTrackingView materialFilter="o" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-i':
        return <MaterialTrackingView materialFilter="i" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-t':
        return <MaterialTrackingView materialFilter="t" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-b':
        return <MaterialTrackingView materialFilter="b" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-c':
        return <MaterialTrackingView materialFilter="c" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-j':
        return <MaterialTrackingView materialFilter="j" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-all':
        return <MaterialTrackingView materialFilter="all" onSelectOrderItem={setSelectedOrderItem} />;
      case 'stock-l':
        return <PackingStockView materialType="l" onNavigate={navigateTo} />;
      case 'stock-o':
        return <PackingStockView materialType="o" onNavigate={navigateTo} />;
      case 'bills':
        return can('material') ? (
          <VendorBillView />
        ) : (
          <DashboardView
            onNavigate={navigateTo}
            onOpenNewOrder={() => setOrderModalMode('new')}
            onOpenRepeatOrder={() => setOrderModalMode('repeat')}
            onSelectOrderItem={setSelectedOrderItem}
            onOpenDrilldown={setDrilldown}
          />
        );
      case 'vendor-history':
        return can('material') ? (
          <VendorHistoryView />
        ) : (
          <DashboardView
            onNavigate={navigateTo}
            onOpenNewOrder={() => setOrderModalMode('new')}
            onOpenRepeatOrder={() => setOrderModalMode('repeat')}
            onSelectOrderItem={setSelectedOrderItem}
            onOpenDrilldown={setDrilldown}
          />
        );
      case 'reports':
        return <ReportsView onSelectOrderItem={setSelectedOrderItem} />;
      case 'work-log':
        return <TodayWorkView onSelectOrderItem={setSelectedOrderItem} />;
      case 'sales':
        return <SalesView onOpenDrilldown={setDrilldown} />;
      case 'masters':
        return <MastersView onOpenDrilldown={setDrilldown} onNavigate={navigateTo} />;
      case 'team':
        return <TeamAccessView />;
      case 'backup':
        return <BackupView />;
    }
  };

  return (
    <AppShell
      activePage={activePage}
      canGoBack={canGoBack}
      previousPage={previousPage}
      onGoBack={goBack}
      onNavigate={navigateTo}
      onOpenNewOrder={() => setOrderModalMode('new')}
      onOpenRepeatOrder={() => setOrderModalMode('repeat')}
      onOpenOrderItem={setSelectedOrderItem}
      onOpenTodayQueue={handleOpenTodayQueue}
      onOpenCommandPalette={() => setCommandOpen(true)}
    >
      {renderPage()}

      <NewOrderModal
        open={orderModalMode !== null}
        initialMode={orderModalMode || 'new'}
        prefillItem={prefillOrderItem}
        onClose={() => {
          setOrderModalMode(null);
          setPrefillOrderItem(null);
        }}
        onOrderCreated={(_ordId, createdItems, isRepeatMode) => {
          setOrderModalMode(null);
          setPrefillOrderItem(null);
          navigateTo('dashboard');
          if (createdItems.length === 1) {
            setSelectedOrderItem(createdItems[0]);
          }
          if ((isRepeatMode || createdItems[0]?.stage === 2) && createdItems.length > 0) {
            setSelectedOrderItem(createdItems[0]);
            setMaterialModalItem(createdItems[0]);
          }
        }}
      />

      <BulkOrderImportModal
        open={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
      />

      <OrderDrilldownModal
        drilldown={drilldown}
        onClose={() => setDrilldown(null)}
        onSelectOrderItem={(it) => {
          const isOtherStage = Boolean(
            drilldown?.stageFilter && drilldown.stageFilter !== 'mat_check',
          );
          if (drilldown?.stageFilter === 'mat_check' || (!isOtherStage && hasPendingMaterialCheck(it))) {
            setMaterialCheckItem(it);
          } else {
            setSelectedOrderItem(it);
          }
        }}
      />

      <MaterialCheckPage
        item={materialCheckItem}
        onClose={() => setMaterialCheckItem(null)}
        onOpenFullDrawer={(it) => {
          setMaterialCheckItem(null);
          setSelectedOrderItem(it);
        }}
      />

      <OrderItemDrawer
        item={selectedOrderItem}
        onClose={() => setSelectedOrderItem(null)}
        onOpenMaterialModal={(it) => setMaterialModalItem(it)}
        onOpenFullOrder={handleOpenFullOrder}
        onRepeatOrder={(it) => {
          setSelectedOrderItem(null);
          setPrefillOrderItem(it);
          setOrderModalMode('repeat');
        }}
      />

      <MaterialOrderModal
        item={materialModalItem}
        onClose={() => setMaterialModalItem(null)}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={navigateTo}
        onOpenNewOrder={() => setOrderModalMode('new')}
        onOpenRepeatOrder={() => setOrderModalMode('repeat')}
        onSelectOrderItem={handleSelectOrderItem}
      />
    </AppShell>
  );
}

export default function App() {
  const trackParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('track')?.trim() || ''
      : '';

  if (trackParam) {
    return (
      <ErrorBoundary>
        <PublicTrackingView trackingId={trackParam} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <FactoryProvider>
        <AuthGate>
          <FactoryWorkspace />
        </AuthGate>
        <ToastStack />
      </FactoryProvider>
    </ErrorBoundary>
  );
}
