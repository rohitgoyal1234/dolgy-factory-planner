import { useMemo, useState } from 'react';
import { Building2, ChevronRight, MessageCircle, Search } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { DrilldownState, OrderItem } from '../types/factory';
import { buildWhatsAppHref, formatPartyCombinedTrackingMessage } from '../lib/shareUtils';
import {
  PRIORITY_RANK,
  computePriority,
  daysUntilDispatch,
  formatINR,
  formatShortDate,
  getItemValue,
  getOrderDateLabel,
  isActiveItem,
} from '../lib/factoryLogic';
import { PriorityLabel } from '../components/PriorityLabel';

export function ActivePartiesView({
  onOpenDrilldown,
}: {
  onOpenDrilldown: (state: DrilldownState) => void;
}) {
  const { scopedOrders: orders, parties, workspaceScope, getOrderType, canViewValues } = useFactory();
  const [searchText, setSearchText] = useState('');

  const partyGroups = useMemo(() => {
    const activeItems = orders.filter(isActiveItem);
    const byParty: Record<string, OrderItem[]> = {};
    for (const o of activeItems) {
      (byParty[o.party] = byParty[o.party] || []).push(o);
    }

    const q = searchText.trim().toLowerCase();
    return Object.keys(byParty)
      .filter((p) => !q || p.toLowerCase().includes(q))
      .map((party) => {
        const items = byParty[party];
        const allPartyOrders = orders.filter((x) => x.party === party && !x.cancel);
        const byOrd: Record<string, OrderItem[]> = {};
        for (const it of items) {
          (byOrd[it.ord] = byOrd[it.ord] || []).push(it);
        }

        const orderCards = Object.entries(byOrd)
          .map(([ord, list]) => {
            const totalInOrd = allPartyOrders.filter((x) => x.ord === ord).length;
            const sortedDates = [...list].map((x) => x.d).sort();
            const minDays = Math.min(...list.map(daysUntilDispatch));
            const topPriority = list
              .map(computePriority)
              .sort((a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b])[0];
            return {
              ord,
              pendingItems: list,
              totalInOrd,
              orderDate: getOrderDateLabel(list[0]),
              earliestDate: sortedDates[0],
              latestDate: sortedDates[sortedDates.length - 1],
              minDays,
              topPriority,
              val: list.reduce((s, x) => s + getItemValue(x), 0),
            };
          })
          .sort((a, b) => a.minDays - b.minDays);

        const minDays = Math.min(...orderCards.map((c) => c.minDays));
        return {
          party,
          orderCards,
          pendingCount: items.length,
          minDays,
        };
      })
      .sort((a, b) => a.minDays - b.minDays || a.party.localeCompare(b.party));
  }, [orders, searchText]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Active Parties</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            All customers with open orders in the factory, sorted by nearest dispatch deadline.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search party..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:border-sky-600 focus:outline-none"
          />
        </div>
      </div>

      {partyGroups.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-14 text-center space-y-2">
          <Building2 className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
            No active parties match your search.
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {partyGroups.map((pg) => (
            <section
              key={pg.party}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/60 dark:bg-slate-950/30">
                <div>
                  <h2 className="font-bold text-slate-900 dark:text-white">
                    {pg.party}
                    {workspaceScope === 'all' &&
                      pg.orderCards.some((c) => c.pendingItems.some((it) => getOrderType(it) === 'own')) && (
                        <span className="ml-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
                          · Own Company
                        </span>
                      )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {pg.orderCards.length} active order(s) · {pg.pendingCount} pending item(s)
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {(() => {
                    const matched = parties.find(
                      (p) => p.name.trim().toLowerCase() === pg.party.trim().toLowerCase()
                    );
                    const phone = matched?.wa || matched?.mobile || '';
                    const msg = formatPartyCombinedTrackingMessage(
                      pg.party,
                      pg.orderCards.flatMap((c) => c.pendingItems)
                    );
                    return (
                      <a
                        href={buildWhatsAppHref(msg, phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={
                          phone
                            ? `WhatsApp combined update to ${pg.party} (${phone})`
                            : `WhatsApp combined update for ${pg.party}`
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDrilldown({
                        title: `${pg.party} — Active Orders`,
                        items: pg.orderCards.flatMap((c) => c.pendingItems),
                      })
                    }
                    className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    Inspect all →
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pg.orderCards.map((oc) => (
                  <button
                    key={oc.ord}
                    type="button"
                    onClick={() =>
                      onOpenDrilldown({
                        title: `${pg.party} · ${oc.ord}`,
                        items: orders.filter((x) => x.ord === oc.ord && !x.cancel),
                      })
                    }
                    className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 active:bg-slate-50 dark:active:bg-slate-800/60 transition-colors"
                  >
                    {/* Mobile 2-row card */}
                    <div className="sm:hidden flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{oc.ord}</span>
                          <PriorityLabel priority={oc.topPriority} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {oc.pendingItems.length}/{oc.totalInOrd} pending · Ordered {oc.orderDate}
                        </div>
                        <div className="flex items-center gap-3 text-xs tabular-nums">
                          <span className={oc.minDays < 0 ? 'font-bold text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200 font-medium'}>
                            {oc.earliestDate === oc.latestDate
                              ? formatShortDate(oc.earliestDate)
                              : `${formatShortDate(oc.earliestDate)} – ${formatShortDate(oc.latestDate)}`}
                            {oc.minDays < 0 ? ` (${-oc.minDays}d late)` : ` (${oc.minDays}d)`}
                          </span>
                          {canViewValues && (
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatINR(oc.val, true)}
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                    </div>

                    {/* Desktop Row (Untouched) */}
                    <div className="hidden sm:flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{oc.ord}</span>
                          <PriorityLabel priority={oc.topPriority} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          Ordered {oc.orderDate} · {oc.pendingItems.length} of {oc.totalInOrd} items pending
                        </div>
                      </div>

                      <div className="flex items-center gap-5 shrink-0">
                        {canViewValues && (
                          <div className="text-right tabular-nums">
                            <div className="text-xs text-slate-400">Pending value</div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {formatINR(oc.val, true)}
                            </div>
                          </div>
                        )}
                        <div className="text-right tabular-nums">
                          <div className="text-sm font-medium text-slate-900 dark:text-white">
                            {oc.earliestDate === oc.latestDate
                              ? formatShortDate(oc.earliestDate)
                              : `${formatShortDate(oc.earliestDate)} – ${formatShortDate(oc.latestDate)}`}
                          </div>
                          <div
                            className={`text-xs ${
                              oc.minDays < 0
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {oc.minDays < 0 ? `${-oc.minDays}d late` : `${oc.minDays}d left`}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
