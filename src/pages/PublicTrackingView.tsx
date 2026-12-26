import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Factory,
  PackageCheck,
  Truck,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { PublicTrackingDoc, STAGES } from '../types/factory';
import { daysUntilDispatch, formatShortDate, formatTime } from '../lib/factoryLogic';

export function PublicTrackingView({ trackingId }: { trackingId: string }) {
  const [data, setData] = useState<PublicTrackingDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(trackingId)) {
      setError('Invalid tracking link.');
      setLoading(false);
      return;
    }
    getDoc(doc(db, 'publicTracking', trackingId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setError('Tracking details not found. Please request an updated link.');
        } else {
          setData(snap.data() as PublicTrackingDoc);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setError('Could not load tracking status right now. Please try again shortly.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trackingId]);

  const progressPct = data ? Math.round(((Math.max(0, Math.min(6, data.stage)) + 1) / 7) * 100) : 0;
  const dd = data
    ? daysUntilDispatch({ d: data.d, stage: data.stage, cancel: data.cancel } as Parameters<
        typeof daysUntilDispatch
      >[0])
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-700 dark:bg-sky-600 flex items-center justify-center text-white shrink-0">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">Live Order Tracking</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Real-time production &amp; dispatch status
              </div>
            </div>
          </div>
          {data && (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
              {data.ord}
            </span>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Loading live order status...
            </div>
          </div>
        ) : error || !data ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
            <h1 className="text-base font-bold">{error || 'Tracking unavailable'}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Please verify the link or contact the factory team for a fresh tracking link.
            </p>
          </div>
        ) : (
          <>
            {/* Summary Card */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {data.party}
                  </div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                    {data.product}
                  </h1>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums">
                    {data.pack && <span>{data.pack}</span>}
                    {data.brand && <span>· {data.brand}</span>}
                    <span>· Qty: {data.qty.toLocaleString('en-IN')} pcs</span>
                    {data.stage >= 5 && data.finalQty && data.finalQty !== data.qty && (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        · Ready: {data.finalQty.toLocaleString('en-IN')} pcs
                      </span>
                    )}
                  </div>
                </div>

                {data.cancel ? (
                  <span className="text-xs font-bold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-1.5 rounded-lg">
                    Cancelled
                  </span>
                ) : data.stage === 6 ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-1.5 rounded-lg">
                    <PackageCheck className="w-3.5 h-3.5" />
                    Dispatched
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 px-3 py-1.5 rounded-lg">
                    <Clock className="w-3.5 h-3.5" />
                    {STAGES[data.stage] || 'In Progress'}
                  </span>
                )}
              </div>

              {!data.cancel && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700 dark:text-slate-200">
                      Overall Progress
                    </span>
                    <span className="text-sky-700 dark:text-sky-400 tabular-nums">
                      {data.stage === 6 ? '100%' : `${progressPct}%`}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        data.stage === 6 ? 'bg-emerald-600' : 'bg-sky-600'
                      }`}
                      style={{ width: `${data.stage === 6 ? 100 : progressPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <CalendarClock className="w-4 h-4 text-slate-400 shrink-0" />
                    {data.stage === 6 ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Order has been dispatched from the factory.
                      </span>
                    ) : (
                      <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                        Expected Dispatch:{' '}
                        <strong>{formatShortDate(data.d)}</strong>{' '}
                        <span
                          className={
                            dd < 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          (
                          {dd < 0
                            ? `${-dd} day${-dd === 1 ? '' : 's'} delayed`
                            : dd === 0
                              ? 'Scheduled today'
                              : `in ${dd} day${dd === 1 ? '' : 's'}`}
                          )
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {data.delayWhy && !data.cancel && data.stage < 6 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Schedule Note:</strong> {data.delayWhy}
                </div>
              )}
            </section>

            {/* Dispatch Logistics Card */}
            {(data.transportName || data.lrNo || data.invoiceNo || data.dispatchNote) && (
              <section className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/70 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  <Truck className="w-4 h-4" />
                  Dispatch &amp; Transport Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {data.transportName && (
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Transport</span>
                      <span className="font-bold text-slate-900 dark:text-white text-sm">
                        {data.transportName}
                      </span>
                    </div>
                  )}
                  {data.lrNo && (
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">LR / Bilti No.</span>
                      <span className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                        {data.lrNo}
                      </span>
                    </div>
                  )}
                  {data.invoiceNo && (
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Invoice No.</span>
                      <span className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                        {data.invoiceNo}
                      </span>
                    </div>
                  )}
                </div>
                {data.dispatchNote && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-2">
                    {data.dispatchNote}
                  </p>
                )}
              </section>
            )}

            {/* Milestone Timeline */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Order Tracking Timeline
              </h2>
              <div className="space-y-0">
                {(data.steps || []).map((step, idx) => {
                  const isLast = idx === data.steps.length - 1;
                  const done = step.state === 'done';
                  const active = step.state === 'active';
                  return (
                    <div key={`${step.label}_${idx}`} className="flex gap-3.5">
                      <div className="flex flex-col items-center">
                        <div className="mt-0.5 shrink-0">
                          {done ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          ) : active ? (
                            <div className="w-5 h-5 rounded-full bg-sky-600 ring-4 ring-sky-100 dark:ring-sky-950 flex items-center justify-center">
                              <div className="w-2 h-2 rounded-full bg-white" />
                            </div>
                          ) : (
                            <Circle className="w-5 h-5 text-slate-300 dark:text-slate-700" />
                          )}
                        </div>
                        {!isLast && (
                          <div
                            className={`w-0.5 flex-1 min-h-[28px] my-1 ${
                              done ? 'bg-emerald-500/70' : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        )}
                      </div>
                      <div className={`pb-5 min-w-0 flex-1 ${isLast ? 'pb-1' : ''}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              done || active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {step.label}
                          </span>
                          {step.date && (
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                              {step.date}
                            </span>
                          )}
                        </div>
                        {step.detail && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {step.detail}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Latest Activity */}
            {data.latestUpdateText && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Latest Update
                  {data.latestUpdateAt
                    ? ` · ${formatShortDate(data.latestUpdateAt)}, ${formatTime(data.latestUpdateAt)}`
                    : ''}
                </div>
                <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                  {data.latestUpdateText}
                </div>
              </section>
            )}

            <div className="text-center text-[11px] text-slate-400 pt-2">
              This is a read-only tracking snapshot shared by the factory team.
            </div>
          </>
        )}
      </main>
    </div>
  );
}
