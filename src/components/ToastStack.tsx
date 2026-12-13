import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';

export function ToastStack() {
  const { toasts, dismissToast } = useFactory();
  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-70 flex flex-col gap-2 w-[92vw] max-w-md pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-lg border border-slate-800 dark:border-slate-200 text-sm font-medium"
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          ) : t.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-400 dark:text-red-600 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-sky-400 dark:text-sky-600 shrink-0" />
          )}
          <span className="flex-1">{t.text}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="p-1 opacity-70 hover:opacity-100 transition-opacity"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
