import { useState } from 'react';
import { FactoryProvider, useFactory } from './context/FactoryContext';
import { DrilldownState, NavPage, OrderItem } from './types/factory';
import { getTodayActionItems } from './lib/factoryLogic';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { ToastStack } from './components/ToastStack';
import { NewOrderModal } from './components/NewOrderModal';
import { MaterialOrderModal } from './components/MaterialOrderModal';
import { OrderDrilldownModal } from './components/OrderDrilldownModal';
import { OrderItemDrawer } from './components/OrderItemDrawer';
import { DashboardView } from './pages/DashboardView';
import { MaterialTrackingView } from './pages/MaterialTrackingView';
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
  const { orders, can, canViewValues } = useFactory();
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [selectedOrderItem, setSelectedOrderItem] = useState<OrderItem | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [materialModalItem, setMaterialModalItem] = useState<OrderItem | null>(null);

  const handleOpenFullOrder = (ord: string) => {
    const items = orders.filter((x) => x.ord === ord && !x.cancel);
    setDrilldown({
      title: `Order ${ord}`,
      items,
      hideValues: !canViewValues,
    });
  };

  const handleOpenTodayQueue = () => {
    const queue = getTodayActionItems(orders);
    setDrilldown({
      title: "Today's Action Queue",
      items: queue.map((q) => q.item),
    });
  };

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return (
          <DashboardView
            onNavigate={setActivePage}
            onOpenNewOrder={() => setNewOrderOpen(true)}
            onSelectOrderItem={setSelectedOrderItem}
            onOpenDrilldown={setDrilldown}
          />
        );
      case 'pending':
        return <PendingOrdersView onSelectOrderItem={setSelectedOrderItem} />;
      case 'parties':
        return <ActivePartiesView onOpenDrilldown={setDrilldown} />;
      case 'planning':
        return <ProductionPlanningView onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-l':
      case 'mat-s':
        return <MaterialTrackingView materialFilter="l" onSelectOrderItem={setSelectedOrderItem} />;
      case 'mat-o':
        return <MaterialTrackingView materialFilter="o" onSelectOrderItem={setSelectedOrderItem} />;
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
      case 'bills':
        return can('material') ? (
          <VendorBillView />
        ) : (
          <DashboardView
            onNavigate={setActivePage}
            onOpenNewOrder={() => setNewOrderOpen(true)}
            onSelectOrderItem={setSelectedOrderItem}
            onOpenDrilldown={setDrilldown}
          />
        );
      case 'vendor-history':
        return can('material') ? (
          <VendorHistoryView />
        ) : (
          <DashboardView
            onNavigate={setActivePage}
            onOpenNewOrder={() => setNewOrderOpen(true)}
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
        return <MastersView onOpenDrilldown={setDrilldown} onNavigate={setActivePage} />;
      case 'team':
        return <TeamAccessView />;
      case 'backup':
        return <BackupView />;
    }
  };

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setActivePage}
      onOpenNewOrder={() => setNewOrderOpen(true)}
      onOpenOrderItem={setSelectedOrderItem}
      onOpenTodayQueue={handleOpenTodayQueue}
    >
      {renderPage()}

      <NewOrderModal
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        onOrderCreated={(ordId) => {
          setNewOrderOpen(false);
          setActivePage('dashboard');
          const created = orders.filter((x) => x.ord === ordId);
          if (created.length === 1) {
            setSelectedOrderItem(created[0]);
          }
        }}
      />

      <OrderDrilldownModal
        drilldown={drilldown}
        onClose={() => setDrilldown(null)}
        onSelectOrderItem={(it) => setSelectedOrderItem(it)}
      />

      <OrderItemDrawer
        item={selectedOrderItem}
        onClose={() => setSelectedOrderItem(null)}
        onOpenMaterialModal={(it) => setMaterialModalItem(it)}
        onOpenFullOrder={handleOpenFullOrder}
      />

      <MaterialOrderModal
        item={materialModalItem}
        onClose={() => setMaterialModalItem(null)}
      />
    </AppShell>
  );
}

export default function App() {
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
