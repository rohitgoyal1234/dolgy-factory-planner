import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

const INSTALL_BANNER_DISMISS_KEY = 'dolgy_install_banner_dismissed_v1';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showManualGuide, setShowManualGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        Install App
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowManualGuide(true)}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
        }`}
        title="Install on Android / Mobile"
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
        <span className="hidden sm:inline">{isIOS ? 'Install on iPhone' : 'Mobile App'}</span>
        <span className="sm:hidden">App</span>
      </button>

      {showManualGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Install on Mobile ({isIOS ? 'iPhone / iPad' : 'Android Chrome'})
            </h3>
            {isIOS ? (
              <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5">
                <li>
                  Open this URL in <strong>Safari</strong>.
                </li>
                <li>
                  Tap the <strong>Share</strong> icon in the bottom toolbar.
                </li>
                <li>
                  Tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5">
                <li>
                  Open the <strong>Shared App URL</strong> in <strong>Google Chrome</strong> on each Android mobile.
                </li>
                <li>
                  Tap the <strong>⋮ (three dots)</strong> menu at the top-right and choose{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
                <li>
                  Sign in with the same Google email and connect that phone&apos;s Mobile Number under{' '}
                  <strong>Mobile Sync</strong>.
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowManualGuide(false)}
              className="w-full rounded-lg bg-sky-700 hover:bg-sky-800 text-white py-2.5 text-sm font-semibold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Compact mobile install prompt that waits 10 seconds before appearing
 * and never returns once dismissed.
 */
export function MobileInstallBanner() {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [eligible, setEligible] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_BANNER_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!isInstallable || isInstalled || dismissed) return;
    const timer = window.setTimeout(() => setEligible(true), 10000);
    return () => window.clearTimeout(timer);
  }, [isInstallable, isInstalled, dismissed]);

  if (!eligible || !isInstallable || isInstalled || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(INSTALL_BANNER_DISMISS_KEY, '1');
    } catch {
      // Ignore
    }
  };

  return (
    <div className="lg:hidden fixed bottom-[76px] inset-x-3 z-40 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-lg px-3.5 py-2.5 flex items-center gap-3">
      <Smartphone className="w-4 h-4 shrink-0 text-sky-400 dark:text-sky-700" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold leading-tight truncate">Install Dolgy Factory App</div>
        <div className="text-[11px] text-slate-300 dark:text-slate-600 truncate">
          Faster floor access from your home screen
        </div>
      </div>
      <button
        type="button"
        onClick={install}
        className="shrink-0 px-3 py-1.5 rounded-lg bg-sky-600 dark:bg-sky-700 text-white text-xs font-semibold whitespace-nowrap"
      >
        Install
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        className="shrink-0 p-1 rounded-md text-slate-400 hover:text-white dark:hover:text-slate-900"
        aria-label="Dismiss install prompt"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef(false);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setShowBackOnline(false);
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setShowBackOnline(true);
      const t = window.setTimeout(() => setShowBackOnline(false), 3500);
      return () => window.clearTimeout(t);
    }
  }, [isOnline]);

  if (isOnline && !showBackOnline) return null;

  if (showBackOnline) {
    return (
      <div className="fixed bottom-20 lg:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        Back online — changes synced
      </div>
    );
  }

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      You&apos;re offline — updates will sync automatically once connected
    </div>
  );
}
