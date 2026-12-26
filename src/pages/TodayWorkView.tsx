import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { OrderItem, TimelineEvent } from '../types/factory';
import { DAY_MS, formatShortDate, formatTime, isoDate, todayMidnightMs } from '../lib/factoryLogic';
import { ProductThumb } from '../components/ProductThumb';

interface WorkLogEntry {
  item: OrderItem;
  event: TimelineEvent;
}

export function TodayWorkView({
  onSelectOrderItem,
}: {
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const {
    scopedOrders: orders,
    workspaceScope,
    getOrderType,
    hasMoreOrders,
    loadingMoreOrders,
    loadMoreOrders,
  } = useFactory();
  const [selectedDate, setSelectedDate] = useState(isoDate(todayMidnightMs()));
  const [selectedUser, setSelectedUser] = useState<string>('ALL');

  const dayEvents = useMemo(() => {
    const out: WorkLogEntry[] = [];
    for (const item of orders) {
      for (const event of item.tl || []) {
        if (isoDate(event.t) === selectedDate) {
          out.push({ item, event });
        }
      }
    }
    return out.sort((a, b) => b.event.t - a.event.t);
  }, [orders, selectedDate]);

  const userOptions = useMemo(
    () => [...new Set(dayEvents.map((e) => e.event.by).filter(Boolean))].sort(),
    [dayEvents]
  );

  const filteredEvents = useMemo(() => {
    if (selectedUser === 'ALL') return dayEvents;
    return dayEvents.filter((e) => e.event.by === selectedUser);
  }, [dayEvents, selectedUser]);

  const shiftDate = (deltaDays: number) => {
    const ms = new Date(`${selectedDate}T00:00:00`).getTime() + deltaDays * DAY_MS;
    setSelectedDate(isoDate(ms));
    setSelectedUser('ALL');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Work Log</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Complete audit trail of orders created, design approvals, material receipts, and dispatches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => shiftDate(-1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              setSelectedUser('ALL');
            }}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
          />
          <button
            type="button"
            onClick={() => shiftDate(1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedDate(isoDate(todayMidnightMs()));
              setSelectedUser('ALL');
            }}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Today
          </button>

          <select
            value={selectedUser}
            onChange={(e) => setSelectedUser(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="ALL">All Team ({dayEvents.length})</option>
            {userOptions.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      {hasMoreOrders && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-amber-900 dark:text-amber-200">
            Showing activity from active + latest 500 historical orders.
          </span>
          <button
            type="button"
            disabled={loadingMoreOrders}
            onClick={() => void loadMoreOrders()}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 disabled:opacity-60"
          >
            {loadingMoreOrders ? 'Loading...' : 'Load 500 Older Orders'}
          </button>
        </div>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredEvents.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No activity recorded for {formatShortDate(selectedDate)}.
          </div>
        ) : (
          <>
          {/* Mobile Work Log Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredEvents.map((row, idx) => (
              <button
                key={`mob_${row.item.id}_${row.event.t}_${idx}`}
                type="button"
                onClick={() => onSelectOrderItem(row.item)}
                className="w-full p-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800/60 flex items-start gap-3"
              >
                <ProductThumb item={row.item} size="sm" enableZoom={false} />
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {row.item.product}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {formatTime(row.event.t)}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                    {row.event.act}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {row.event.by} · {row.event.note || `${row.event.from} → ${row.event.to}`}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Desktop Table (Untouched) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Team Member</th>
                  <th className="py-3 px-4">Product & Order</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEvents.map((row, idx) => (
                  <tr
                    key={`${row.item.id}_${row.event.t}_${idx}`}
                    onClick={() => onSelectOrderItem(row.item)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <td className="py-3 px-4 tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {formatTime(row.event.t)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.event.by}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProductThumb item={row.item} size="xs" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {row.item.product}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.item.party}
                            {workspaceScope === 'all' && getOrderType(row.item) === 'own' ? ' · Own' : ''} ·{' '}
                            {row.item.id}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200">
                      {row.event.act}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                      {row.event.note || `${row.event.from} -> ${row.event.to}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
