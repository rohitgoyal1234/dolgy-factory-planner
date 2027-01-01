import { useMemo, useState } from 'react';
import { Building2, MessageCircle, Search } from 'lucide-react';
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
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">Active Parties</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            All customers with open orders in the factory, sorted by nearest dispatch deadline.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search party..."
            className="w-full h-10 pl-10 pr-4 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:border-[#2D8B19] focus:outline-none transition-colors"
          />
        </div>
      </div>

      {partyGroups.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] rounded-2xl py-14 text-center space-y-2">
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
              className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden"
            >
              <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 bg-[#FAFBFD] dark:bg-slate-950/30">
                <div>
                  <h2 className="font-extrabold text-slate-900 dark:text-white font-display">
                    {pg.party}
                    {workspaceScope === 'all' &&
                      pg.orderCards.some((c) => c.pendingItems.some((it) => getOrderType(it) === 'own')) && (
                        <span className="ml-1.5 text-xs font-semibold text-[#2D8B19] dark:text-emerald-400">
                          · Own Company
                        </span>
                      )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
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
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap transition-colors"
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
                    className="text-xs font-bold text-[#2D8B19] dark:text-emerald-400 hover:underline whitespace-nowrap"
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
                    {/* Mobile Blinkit-clean order row */}
                    <div className="sm:hidden flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-[#F4F6FA] dark:bg-slate-800 flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[14.5px] text-slate-900 dark:text-white truncate">{oc.ord}</span>
                          <PriorityLabel priority={oc.topPriority} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                          {oc.pendingItems.length}/{oc.totalInOrd} pending · Ordered {oc.orderDate}
                        </div>
                        <div className="pt-0.5 flex items-center gap-2.5">
                          <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500 pb-0.5">
                            Inspect items
                          </span>
                          {canViewValues && (
                            <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                              {formatINR(oc.val, true)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`min-w-[66px] h-9 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center ${
                            oc.minDays < 0 ? 'bg-red-600' : 'bg-[#2D8B19] dark:bg-emerald-600'
                          }`}
                        >
                          {oc.minDays < 0 ? `${-oc.minDays}d late` : 'Open'}
                        </span>
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                          {formatShortDate(oc.earliestDate)}
                        </span>
                      </div>
                    </div>

                    {/* Desktop Row (Blinkit-clean style) */}
                    <div className="hidden sm:flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0">
                          <Building2 className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5">
                            <span className="font-bold text-sm text-slate-900 dark:text-white">{oc.ord}</span>
                            <PriorityLabel priority={oc.topPriority} />
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex items-center gap-2">
                            <span>Ordered {oc.orderDate} · {oc.pendingItems.length} of {oc.totalInOrd} items pending</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300 border-b border-dotted border-slate-400 dark:border-slate-500">
                              Inspect items
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-5 shrink-0">
                        {canViewValues && (
                          <div className="text-right tabular-nums">
                            <div className="text-xs text-slate-400">Pending value</div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {formatINR(oc.val, true)}
                            </div>
                          </div>
                        )}
                        <div className="flex flex-col items-end gap-1 min-w-[92px]">
                          <span
                            className={`h-8 px-3.5 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center tabular-nums whitespace-nowrap ${
                              oc.minDays < 0 ? 'bg-red-600' : 'bg-[#2D8B19] dark:bg-emerald-600'
                            }`}
                          >
                            {oc.minDays < 0 ? `${-oc.minDays}d late` : oc.minDays === 0 ? 'Today' : `${oc.minDays}d left`}
                          </span>
                          <span className="text-[11.5px] font-bold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {oc.earliestDate === oc.latestDate
                              ? formatShortDate(oc.earliestDate)
                              : `${formatShortDate(oc.earliestDate)} – ${formatShortDate(oc.latestDate)}`}
                          </span>
                        </div>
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
