import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFactory } from '../context/FactoryContext';
import { MATERIAL_TYPES, MaterialKey, OrderItem, STAGES } from '../types/factory';
import { downloadCsv } from '../lib/exportCsv';
import {
  PRIORITY_RANK,
  buildDailyReportText,
  collectMaterialEntries,
  computePriority,
  daysUntilDispatch,
  formatShortDate,
  getDesignDelayDays,
  getDesignElapsedDays,
  getMaterialPendingQty,
  getMaterialReceivedQty,
  getMaterialStatusLabel,
  getProductionWastage,
  isoDate,
  todayMidnightMs,
} from '../lib/factoryLogic';
import { PriorityLabel } from '../components/PriorityLabel';
import { ProductThumb } from '../components/ProductThumb';

export function ReportsView({
  onSelectOrderItem,
}: {
  onSelectOrderItem: (item: OrderItem) => void;
}) {
  const {
    scopedOrders: orders,
    workspaceScope,
    ownCompanyFilter,
    getOrderType,
    canViewValues,
    showToast,
  } = useFactory();
  const [tab, setTab] = useState<'daily' | 'pending'>('daily');
  const [reportDate, setReportDate] = useState(isoDate(todayMidnightMs()));
  const [copied, setCopied] = useState(false);

  const scopeTitle =
    workspaceScope === 'third_party'
      ? 'Third Party'
      : workspaceScope === 'own'
        ? ownCompanyFilter === 'ALL'
          ? 'Encyclo Group'
          : ownCompanyFilter
        : 'All Factory';

  const whatsappText = useMemo(
    () => buildDailyReportText(orders, reportDate, scopeTitle),
    [orders, reportDate, scopeTitle]
  );

  const dailyByParty = useMemo(() => {
    const relevant = orders.filter(
      (o) =>
        !o.cancel &&
        (o.stage < 6 || o.tl.some((t) => isoDate(t.t) === reportDate && t.to === STAGES[6]))
    );
    const map: Record<string, OrderItem[]> = {};
    for (const o of relevant) {
      (map[o.party] = map[o.party] || []).push(o);
    }
    return Object.keys(map)
      .sort()
      .map((party) => ({
        party,
        items: map[party].sort(
          (a, b) =>
            PRIORITY_RANK[computePriority(a)] - PRIORITY_RANK[computePriority(b)] ||
            daysUntilDispatch(a) - daysUntilDispatch(b)
        ),
      }));
  }, [orders, reportDate]);

  const designPending = useMemo(
    () =>
      orders
        .filter((o) => !o.cancel && o.stage <= 1 && !o.rep)
        .sort((a, b) => getDesignElapsedDays(b) - getDesignElapsedDays(a)),
    [orders]
  );

  const repeatPending = useMemo(
    () =>
      orders
        .filter((o) => !o.cancel && o.stage <= 1 && o.rep)
        .sort((a, b) => daysUntilDispatch(a) - daysUntilDispatch(b)),
    [orders]
  );

  const matPendingByKey = useMemo(() => {
    return MATERIAL_TYPES.filter((mt) => mt.key !== 's').map((mt) => ({
      ...mt,
      label: mt.key === 'l' ? 'Label & Sleeve' : mt.label,
      entries: collectMaterialEntries(orders, mt.key === 'l' ? 'l+s' : mt.key).filter(
        (e) => !e.item.cancel && e.item.stage < 6 && getMaterialPendingQty(e.mat) > 0
      ),
    }));
  }, [orders]);

  const stageChartData = useMemo(() => {
    const shortLabels = ['New', 'Design', 'Materials', 'Ready Prod', 'In Prod', 'Ready Ship'];
    return [0, 1, 2, 3, 4, 5].map((stageIdx) => {
      const stageItems = orders.filter((o) => !o.cancel && o.stage === stageIdx);
      const overdue = stageItems.filter((o) => daysUntilDispatch(o) < 0).length;
      return {
        stage: shortLabels[stageIdx],
        fullStage: STAGES[stageIdx],
        active: stageItems.length,
        overdue,
      };
    });
  }, [orders]);

  const handleExportCsv = () => {
    const active = orders.filter((o) => !o.cancel && o.stage < 6);
    downloadCsv(
      `factory-pending-report-${reportDate}`,
      ['Order ID', 'Party', 'Product', 'Section', 'Pack', 'Qty', 'Stage', 'Dispatch Date', 'Days Left', 'Priority'],
      active.map((o) => [
        o.ord,
        o.party,
        o.product,
        o.sec,
        o.pack || '',
        o.qty,
        STAGES[o.stage] || '',
        o.d || '',
        daysUntilDispatch(o),
        computePriority(o),
      ])
    );
    showToast('Pending orders CSV exported', 'success');
  };

  const handleExportDispatchRegisterCsv = () => {
    const dispatched = orders.filter((o) => !o.cancel && o.stage === 6);
    if (dispatched.length === 0) {
      showToast('No dispatched orders found in this workspace yet.', 'info');
      return;
    }
    const headers = [
      'Dispatch Date',
      'Order ID',
      'Invoice No',
      'Party',
      'Product',
      'Section',
      'Pack',
      'Ordered Qty',
      'Dispatched Qty',
      ...(canViewValues ? ['Rate', 'Taxable Value'] : []),
      'Transport',
      'LR / Bilti No',
      'Dispatch Note',
    ];
    const rows = dispatched.map((o) => {
      const dispEntry = [...o.tl].reverse().find((t) => t.to === STAGES[6]);
      const dispDate = dispEntry ? isoDate(dispEntry.t) : o.d || '';
      const dispQty = o.finalQty || o.batchQty || o.qty;
      const rate = Number(o.rate) || 0;
      const value = dispQty * rate;
      return [
        dispDate,
        o.ord,
        o.invoiceNo || '',
        o.party,
        o.product,
        o.sec,
        o.pack || '',
        o.qty,
        dispQty,
        ...(canViewValues ? [rate || '', value ? Math.round(value * 100) / 100 : ''] : []),
        o.transportName || '',
        o.lrNo || '',
        o.dispatchNote || '',
      ];
    });
    downloadCsv(`dispatch-register-tally-${reportDate}`, headers, rows);
    showToast(`Dispatch Register exported (${dispatched.length} rows)`, 'success');
  };

  const handleCopyWhatsapp = async () => {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
      showToast('Daily report copied for WhatsApp', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Select the text box below and press Ctrl+C to copy.', 'info');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
            Reports
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Generate shareable WhatsApp daily updates or review every pending design and material order.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-full">
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-colors ${
              tab === 'daily'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Daily Report
          </button>
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`px-4 py-1.5 text-xs font-bold rounded-full transition-colors ${
              tab === 'pending'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Total Pending Report
          </button>
        </div>
      </div>

      {tab === 'daily' ? (
        <div className="space-y-4 sm:space-y-5">
          {/* WhatsApp Share Box */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Report Date
                </label>
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="h-9 px-3.5 text-xs font-semibold rounded-full border border-slate-200 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 tabular-nums focus:border-[#2D8B19] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Pending CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportDispatchRegisterCsv}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-[#EEFBF0] dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 text-[#2D8B19] dark:text-emerald-300 text-xs font-bold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Dispatch Register (Tally)
                </button>
                <button
                  type="button"
                  onClick={handleCopyWhatsapp}
                  className="h-9 inline-flex items-center gap-1.5 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold transition-colors shadow-xs"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied!' : 'Copy WhatsApp Report'}
                </button>
              </div>
            </div>

            <textarea
              readOnly
              value={whatsappText}
              rows={7}
              className="w-full px-4 py-3 text-xs font-mono rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-[#F5F6F8] dark:bg-slate-950 text-slate-800 dark:text-slate-200"
            />
          </section>

          {/* Pipeline & Bottleneck Chart */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                  Active Orders &amp; Delays by Stage
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Spot bottlenecks across production and material stages
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2D8B19]" />
                  Active
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                  Overdue
                </span>
              </div>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stageChartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                  <XAxis
                    dataKey="stage"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      `${Number(value) || 0} items`,
                      name === 'active' ? 'Active' : 'Overdue',
                    ]}
                    labelFormatter={(_, payload) =>
                      (payload?.[0]?.payload as { fullStage?: string } | undefined)?.fullStage || ''
                    }
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="active" fill="#2D8B19" radius={[6, 6, 0, 0]} maxBarSize={30} />
                  <Bar dataKey="overdue" fill="#dc2626" radius={[6, 6, 0, 0]} maxBarSize={30} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Party-wise Breakdown */}
          {dailyByParty.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl py-12 text-center text-sm text-slate-500">
              No active items or dispatches recorded for {formatShortDate(reportDate)}.
            </div>
          ) : (
            <div className="space-y-4">
              {dailyByParty.map((grp) => (
                <section
                  key={grp.party}
                  className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-[#FAFBFD] dark:bg-slate-950/30">
                    <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                      {grp.party}
                      {workspaceScope === 'all' && grp.items[0] && getOrderType(grp.items[0]) === 'own'
                        ? ' · Own Company'
                        : ''}
                    </h2>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {grp.items.length} item(s)
                    </span>
                  </div>
                  {/* Mobile Report Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {grp.items.map((o) => (
                      <button
                        key={`mob_${o.id}`}
                        type="button"
                        onClick={() => onSelectOrderItem(o)}
                        className="w-full p-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800/60 flex items-start gap-3"
                      >
                        <div className="w-11 h-11 rounded-xl bg-[#F5F6F8] dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                          <ProductThumb item={o} size="sm" enableZoom={false} />
                        </div>
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                            {o.product}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {o.sec} · {o.qty.toLocaleString()} pcs
                          </div>
                          <div className="text-xs font-semibold text-[#2D8B19] dark:text-emerald-400">
                            {o.stage === 6
                              ? 'Dispatched'
                              : o.stage <= 1
                                ? o.rep
                                  ? 'Repeat: Place packing order'
                                  : 'Design pending'
                                : o.stage === 2
                                  ? (Object.keys(o.mat || {}) as MaterialKey[])
                                      .map((k) => {
                                        const list = o.mat?.[k] || [];
                                        const pnd = list.reduce(
                                          (s, m) => s + getMaterialPendingQty(m),
                                          0
                                        );
                                        const name =
                                          MATERIAL_TYPES.find((t) => t.key === k)?.label || k;
                                        return pnd > 0 ? `${name} (${pnd} pending)` : `${name} ready`;
                                      })
                                      .join(' · ')
                                  : STAGES[o.stage]}
                          </div>
                        </div>
                        <PriorityLabel priority={computePriority(o)} />
                      </button>
                    ))}
                  </div>

                  {/* Desktop Report Table (Untouched) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {grp.items.map((o) => (
                          <tr
                            key={o.id}
                            onClick={() => onSelectOrderItem(o)}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                          >
                            <td className="py-2.5 px-4 w-28">
                              <PriorityLabel priority={computePriority(o)} />
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <ProductThumb item={o} size="xs" />
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {o.product}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    {o.id} · {o.sec} · {o.qty.toLocaleString()} pcs
                                    {o.batchQty && o.batchQty !== o.qty ? ` · Batch: ${o.batchQty.toLocaleString()}` : ''}
                                    {o.stage >= 5 && o.finalQty ? ` · Final: ${o.finalQty.toLocaleString()}` : ''}
                                    {o.stage >= 5 && getProductionWastage(o) > 0
                                      ? ` · Wastage: ${getProductionWastage(o).toLocaleString()}`
                                      : ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                              {o.stage === 6
                                ? 'Dispatched'
                                : o.stage <= 1
                                  ? o.rep
                                    ? 'Repeat: Place packing order'
                                    : 'Design pending'
                                  : o.stage === 2
                                    ? (Object.keys(o.mat || {}) as MaterialKey[])
                                        .map((k) => {
                                          const list = o.mat?.[k] || [];
                                          const pnd = list.reduce(
                                            (s, m) => s + getMaterialPendingQty(m),
                                            0
                                          );
                                          const name =
                                            MATERIAL_TYPES.find((t) => t.key === k)?.label || k;
                                          return pnd > 0 ? `${name} (${pnd} pending)` : `${name} ready`;
                                        })
                                        .join(' · ')
                                    : STAGES[o.stage]}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          {/* Design Pending */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/30 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                New Designs Pending ({designPending.length})
              </h2>
              <span className="text-xs font-semibold text-slate-500">7-day SLA tracked</span>
            </div>
            {designPending.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">All designs complete.</div>
            ) : (
              <>
              {/* Mobile Design Pending Cards */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {designPending.map((o) => {
                  const late = getDesignDelayDays(o);
                  const elapsed = getDesignElapsedDays(o);
                  return (
                    <button
                      key={`mob_dp_${o.id}`}
                      type="button"
                      onClick={() => onSelectOrderItem(o)}
                      className="w-full p-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800/60 flex items-start gap-3"
                    >
                      <ProductThumb item={o} size="sm" enableZoom={false} />
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {o.product}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {o.party} · {o.qty.toLocaleString()} pcs · {elapsed}d waiting
                        </div>
                        <div className={`text-xs font-semibold ${late > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`}>
                          {late > 0 ? `${late}d overdue${o.delayWhy ? ` (${o.delayWhy})` : ''}` : 'Within 7-day SLA'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table (Untouched) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Product & Party</th>
                      <th className="py-2.5 px-4 text-right">Qty</th>
                      <th className="py-2.5 px-4 text-right">Waiting</th>
                      <th className="py-2.5 px-4">SLA Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {designPending.map((o) => {
                      const late = getDesignDelayDays(o);
                      const elapsed = getDesignElapsedDays(o);
                      return (
                        <tr
                          key={o.id}
                          onClick={() => onSelectOrderItem(o)}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                        >
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProductThumb item={o} size="xs" />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-white">{o.product}</div>
                                <div className="text-xs text-slate-500">
                                  {o.party}
                                  {workspaceScope === 'all' && getOrderType(o) === 'own' ? ' · Own' : ''} · {o.id}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums">
                            {o.qty.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{elapsed}d</td>
                          <td className="py-2.5 px-4 text-xs">
                            {late > 0 ? (
                              <span className="font-semibold text-red-600 dark:text-red-400">
                                {late}d overdue{o.delayWhy ? ` (${o.delayWhy})` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-500">Within 7-day SLA</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>

          {/* Repeat Items Waiting */}
          {repeatPending.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/30 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                  Repeat Items Waiting Packing Order ({repeatPending.length})
                </h2>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {repeatPending.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onSelectOrderItem(o)}
                    className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProductThumb item={o} size="xs" />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {o.product}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {o.party}
                          {workspaceScope === 'all' && getOrderType(o) === 'own' ? ' · Own' : ''} · {o.id} ·{' '}
                          {o.qty.toLocaleString()} pcs
                        </div>
                      </div>
                    </div>
                    <PriorityLabel priority={computePriority(o)} />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Material Pending Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {matPendingByKey.map((group) => (
              <section
                key={group.key}
                className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-3 bg-[#FAFBFD] dark:bg-slate-950/30 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="font-extrabold font-display text-sm text-slate-900 dark:text-white">
                    {group.label} Pending ({group.entries.length})
                  </h3>
                </div>
                {group.entries.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">None pending</div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {group.entries.map((e, i) => (
                      <button
                        key={`${e.item.id}_${e.index}_${i}`}
                        type="button"
                        onClick={() => onSelectOrderItem(e.item)}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProductThumb item={e.item} size="xs" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {e.item.product}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {e.mat.vendor} · {e.item.party}
                              {workspaceScope === 'all' && getOrderType(e.item) === 'own' ? ' · Own' : ''} · Due{' '}
                              {formatShortDate(e.mat.ed)}
                            </div>
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {getMaterialPendingQty(e.mat).toLocaleString()} left
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {getMaterialReceivedQty(e.mat).toLocaleString()} / {e.mat.qty.toLocaleString()} ·{' '}
                            {getMaterialStatusLabel(e.mat)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
