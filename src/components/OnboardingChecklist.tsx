import { useState } from 'react';
import { ArrowRight, CheckCircle2, Circle, X } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { NavPage } from '../types/factory';

const DISMISS_KEY = 'dolgy_onboarding_dismissed_v1';

export function OnboardingChecklist({
  onNavigate,
  onOpenNewOrder,
}: {
  onNavigate: (page: NavPage) => void;
  onOpenNewOrder: () => void;
}) {
  const { parties, products, orders, can } = useFactory();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const hasParties = parties.length > 0;
  const hasProducts = products.length > 0;
  const hasOrders = orders.length > 0;

  if (dismissed || (hasParties && hasProducts && hasOrders)) return null;

  const steps = [
    {
      id: 'masters',
      done: hasParties && hasProducts,
      title: 'Add parties and products',
      description: 'Set up your customer directory, product catalog, and packaging specs.',
      actionLabel: hasParties ? 'Add Product' : 'Open Masters',
      onClick: () => onNavigate('masters'),
      show: can('masters') || can('party'),
    },
    {
      id: 'order',
      done: hasOrders,
      title: 'Create your first order',
      description: 'Track artwork approval, packing material checks, and dispatch dates.',
      actionLabel: 'New Order',
      onClick: onOpenNewOrder,
      show: can('order'),
    },
    {
      id: 'team',
      done: false,
      title: 'Invite your team',
      description: 'Create mobile logins for designers, purchase staff, and floor planners.',
      actionLabel: 'Manage Team',
      onClick: () => onNavigate('team'),
      show: can('admin'),
    },
  ].filter((s) => s.show);

  if (steps.length === 0) return null;

  const completedCount = steps.filter((s) => s.done).length;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div className="rounded-xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/60 dark:bg-sky-950/30 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Get your workspace ready
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
            {completedCount} of {steps.length} setup steps completed
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-900/60 transition-colors"
          aria-label="Dismiss setup guide"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        {steps.map((step) => (
          <div
            key={step.id}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between gap-3"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                {step.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                )}
                <span
                  className={`text-xs font-bold ${
                    step.done
                      ? 'text-slate-400 line-through dark:text-slate-500'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {step.title}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pl-6">
                {step.description}
              </p>
            </div>
            {!step.done && (
              <button
                type="button"
                onClick={step.onClick}
                className="ml-6 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline w-fit"
              >
                {step.actionLabel}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
