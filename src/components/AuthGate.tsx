import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Factory,
  Lock,
  LogOut,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import loginHeroImg from '../assets/images/factory_login_hero_1798279798262.jpg';

const LOGIN_HIGHLIGHTS = [
  'End-to-end tracking from New Order to Dispatch',
  'Physical packing material check sheets with product photos',
  'Live sync between factory desktop and mobile floor apps',
];

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    authReady,
    firebaseUser,
    profile,
    signInWithGoogle,
    signInWithMobilePassword,
    signOutUser,
  } = useFactory();
  const [signingIn, setSigningIn] = useState(false);
  const [staffSigningIn, setStaffSigningIn] = useState(false);
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="w-full max-w-xs flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-sky-700/10 dark:bg-sky-500/15 flex items-center justify-center">
            <Factory className="w-6 h-6 text-sky-700 dark:text-sky-400 animate-pulse" />
          </div>
          <div className="text-center space-y-1">
            <p className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Dolgy Factory Planner
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Loading your workspace...
            </p>
          </div>
          <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full w-1/2 rounded-full bg-sky-700 dark:bg-sky-500 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    const handleGoogleLogin = async () => {
      setErr('');
      setSigningIn(true);
      try {
        await signInWithGoogle();
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Google sign-in was cancelled or failed.');
      } finally {
        setSigningIn(false);
      }
    };

    const handleStaffLogin = async (e: React.FormEvent) => {
      e.preventDefault();
      setErr('');
      setStaffSigningIn(true);
      try {
        await signInWithMobilePassword(loginPhone, loginPassword);
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Invalid mobile number or password.');
      } finally {
        setStaffSigningIn(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left desktop brand visual */}
        <div className="hidden lg:flex lg:col-span-7 relative overflow-hidden bg-slate-900">
          <img
            src={loginHeroImg}
            alt="Modern pharmaceutical and cosmetic manufacturing bottling line"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/35" />

          <div className="relative z-10 flex flex-col justify-between p-12 text-white w-full">
            <div className="inline-flex items-center gap-2.5 font-display font-bold text-base tracking-tight">
              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center border border-white/20">
                <Factory className="w-5 h-5 text-white" />
              </div>
              Dolgy Factory Planner
            </div>

            <div className="max-w-lg space-y-6">
              <div className="space-y-3">
                <h2 className="text-4xl font-display font-bold tracking-tight leading-[1.12] text-balance">
                  Every order, material check, and dispatch in one place.
                </h2>
                <p className="text-sm text-slate-200 leading-relaxed max-w-md">
                  Built for fast-moving manufacturing teams managing multi-item customer orders, packing material stock, vendor bills, and production queues.
                </p>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/15">
                {LOGIN_HIGHLIGHTS.map((item) => (
                  <div key={item} className="flex items-center gap-2.5 text-sm text-slate-100">
                    <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right sign-in panel */}
        <div className="lg:col-span-5 flex items-center justify-center p-4 sm:p-8 lg:p-12">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
            <div className="space-y-1.5">
              <div className="inline-flex lg:hidden items-center gap-2 text-sky-700 dark:text-sky-400 font-display font-bold text-sm tracking-wide">
                <Factory className="w-5 h-5" />
                Dolgy Factory Planner
              </div>
              <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white tracking-tight text-balance">
                Sign in to your workspace
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Live sync across desktop Chrome and mobile devices.
              </p>
            </div>

            {err && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {err}
              </div>
            )}

            {/* Option 1: Log in with Mobile Number */}
            <form onSubmit={handleStaffLogin} className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Smartphone className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                Log in with Mobile Number
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-600/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={staffSigningIn || signingIn}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {staffSigningIn ? 'Signing in...' : 'Log in with Mobile Number'}
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="shrink mx-3 text-[11px] font-semibold text-slate-400">
                Or continue with
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            {/* Option 2: Open with Google Account */}
            <button
              type="button"
              disabled={signingIn || staffSigningIn}
              onClick={handleGoogleLogin}
              className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {signingIn ? 'Opening Google...' : 'Open with Google Account (Admin)'}
            </button>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Role-based access controlled from Admin Panel</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (profile && (!profile.active || profile.role === 'Pending')) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-amber-700 dark:text-amber-400">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {profile.role === 'Pending' ? 'Admin approval required' : 'Access currently paused'}
            </h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            You are signed in as{' '}
            <strong className="font-semibold text-slate-900 dark:text-white">
              {profile.phone || profile.email}
            </strong>
            . Only the main Admin Google account (<strong>contact@encyclo.co.in</strong>) opens Admin Panel directly. Staff should sign out and use <strong>Log in with Mobile Number</strong>, or ask Admin to activate this account.
          </p>
          <button
            type="button"
            onClick={signOutUser}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
