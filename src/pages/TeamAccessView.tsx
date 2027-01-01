import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import {
  EMPTY_PERMS,
  PERMISSION_LABELS,
  PermissionKey,
  Permissions,
  ROLE_PRESETS,
  UserProfile,
} from '../types/factory';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { formatFirestoreErrorMessage } from '../lib/firebase';

function buildPermsFromRole(role: string): Permissions {
  const keys = ROLE_PRESETS[role] || [];
  const next: Permissions = { ...EMPTY_PERMS };
  for (const k of keys) next[k] = true;
  return next;
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(lower),
    pick(digits),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function TeamAccessView() {
  const {
    profile,
    teamUsers,
    can,
    createEmployeeMobileLogin,
    updateTeamUser,
    toggleTeamUserActive,
    removeTeamUser,
    showToast,
  } = useFactory();

  // Create Mobile + Name + Password + Role state
  const [empName, setEmpName] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empPassword, setEmpPassword] = useState(() => generateStrongPassword());
  const [showEmpPassword, setShowEmpPassword] = useState(true);
  const [empRole, setEmpRole] = useState('Order Entry');
  const [empPerms, setEmpPerms] = useState<Permissions>(() => buildPermsFromRole('Order Entry'));
  const [creatingEmp, setCreatingEmp] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    phone: string;
    password: string;
    role: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Edit user modal state
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editPerms, setEditPerms] = useState<Permissions>({ ...EMPTY_PERMS });
  const [editActive, setEditActive] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  // Confirm remove user modal state
  const [confirmRemoveUser, setConfirmRemoveUser] = useState<UserProfile | null>(null);
  const [removingUser, setRemovingUser] = useState(false);

  if (!can('admin')) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl py-16 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
        <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          Admin permission required
        </div>
      </div>
    );
  }

  const pendingApprovals = teamUsers.filter((u) => u.role === 'Pending');
  const activeMembers = teamUsers.filter((u) => u.active && u.role !== 'Pending');
  const pausedMembers = teamUsers.filter((u) => !u.active && u.role !== 'Pending');

  const handleRolePresetChange = (role: string, target: 'staff' | 'edit') => {
    const next = buildPermsFromRole(role);
    if (target === 'staff') {
      setEmpRole(role);
      setEmpPerms(next);
    } else {
      setEditRole(role);
      setEditPerms(next);
    }
  };

  const handleCreateEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    setCreatingEmp(true);
    try {
      const { phone } = await createEmployeeMobileLogin({
        phone: empPhone,
        name: empName,
        password: empPassword,
        role: empRole,
        perms: empPerms,
      });
      setCreatedCredentials({
        name: empName.trim(),
        phone,
        password: empPassword,
        role: empRole,
      });
      setCopiedCreds(false);
      setEmpPhone('');
      setEmpName('');
      setEmpPassword(generateStrongPassword());
    } catch (err) {
      const message = formatFirestoreErrorMessage(err, 'Failed to create login');
      setCreateError(message);
      showToast(message, 'error');
    } finally {
      setCreatingEmp(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const appUrl = rawOrigin.startsWith('https://ais-dev-')
      ? rawOrigin.replace('https://ais-dev-', 'https://ais-pre-')
      : rawOrigin;
    const msg = [
      `Dolgy Factory Planner Login`,
      `Name: ${createdCredentials.name} (${createdCredentials.role})`,
      `Mobile No: ${createdCredentials.phone}`,
      `Password: ${createdCredentials.password}`,
      appUrl ? `App Link: ${appUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedCreds(true);
      showToast('Login details copied — share on WhatsApp', 'success');
    } catch {
      showToast('Could not copy automatically — please copy manually.', 'info');
    }
  };

  const openEdit = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditRole(u.role === 'Pending' ? 'Order Entry' : u.role);
    setEditPerms(u.role === 'Pending' ? buildPermsFromRole('Order Entry') : { ...EMPTY_PERMS, ...u.perms });
    setEditActive(u.role === 'Pending' ? true : u.active);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    try {
      await updateTeamUser(editingUser.uid, editName, editRole, editPerms, editActive);
      setEditingUser(null);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, 'Failed to update user'), 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveUser) return;
    setRemovingUser(true);
    try {
      await removeTeamUser(confirmRemoveUser.uid);
      if (editingUser?.uid === confirmRemoveUser.uid) {
        setEditingUser(null);
      }
      setConfirmRemoveUser(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove login access', 'error');
    } finally {
      setRemovingUser(false);
    }
  };

  const permKeys = Object.keys(PERMISSION_LABELS) as PermissionKey[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
            Team &amp; Access Control
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Create Mobile Number, Name, Password &amp; Role, and edit, pause, or remove login access anytime.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2D8B19] dark:text-emerald-300 bg-[#EEFBF0] dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900 px-3.5 py-2 rounded-full">
            <ShieldCheck className="w-4 h-4" />
            Live &amp; Secure
          </div>
        </div>
      </div>

      {/* One-time Share Credentials Card (Memory-only, never saved in DB) */}
      {createdCredentials && (
        <section className="bg-[#EEFBF0] dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-5 space-y-3 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#2D8B19] dark:text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              Login Created for {createdCredentials.name}
            </div>
            <button
              type="button"
              onClick={() => setCreatedCredentials(null)}
              className="text-xs font-bold text-[#2D8B19] dark:text-emerald-300 hover:underline"
            >
              Done / Hide Password
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-emerald-200/80 dark:border-emerald-900">
            <div>
              <div className="text-[11px] text-slate-500">Mobile Number</div>
              <div className="font-bold tabular-nums text-slate-900 dark:text-white">
                {createdCredentials.phone}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Password</div>
              <div className="font-bold font-mono text-slate-900 dark:text-white select-all">
                {createdCredentials.password}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Role</div>
              <div className="font-bold text-[#2D8B19] dark:text-emerald-400">
                {createdCredentials.role}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-emerald-900/80 dark:text-emerald-300">
              Share this Mobile Number and Password with the user. Passwords are encrypted and never saved in plain text.
            </p>
            <button
              type="button"
              onClick={handleCopyCredentials}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold transition-colors"
            >
              {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCreds ? 'Copied!' : 'Copy Login Details'}
            </button>
          </div>
        </section>
      )}

      {/* Pending Approvals Alert Section */}
      {pendingApprovals.length > 0 && (
        <section className="bg-[#FFF8EB] dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-5 space-y-3 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
          <div className="text-sm font-bold text-amber-900 dark:text-amber-300">
            Waiting for Approval ({pendingApprovals.length})
          </div>
          <div className="divide-y divide-amber-200/70 dark:divide-amber-900">
            {pendingApprovals.map((u) => (
              <div key={u.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{u.name}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">{u.phone || u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(u)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve &amp; Set Role
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveUser(u)}
                    className="inline-flex items-center gap-1 h-9 px-3.5 rounded-full bg-[#FFF3F3] dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-900/40 text-xs font-bold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create Login Form: Name + Mobile Number + Password + Role */}
      <form
        onSubmit={handleCreateEmployeeSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-[#EEFBF0] dark:bg-emerald-950/50 text-[#2D8B19] dark:text-emerald-400 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </span>
            Create Mobile Login (Name, Mobile No, Password &amp; Role)
          </h2>
        </div>

        {createError && (
          <div className="p-3.5 rounded-xl bg-[#FFF3F3] dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 space-y-1.5">
            <div className="font-semibold">{createError}</div>
            {createError.toLowerCase().includes('firebase console') && (
              <div className="text-red-700 dark:text-red-300">
                1. Open{' '}
                <a
                  href="https://console.firebase.google.com/project/gen-lang-client-0752264198/authentication/providers"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold"
                >
                  Firebase Console → Authentication → Sign-in method
                </a>
                <br />
                2. Click <strong>Add new provider</strong> (or <strong>Email/Password</strong>) → Turn <strong>Enable</strong> ON → Click <strong>Save</strong>.
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Name *
            </label>
            <input
              type="text"
              required
              value={empName}
              onChange={(e) => setEmpName(e.target.value)}
              placeholder="e.g. Ramesh Sharma"
              className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Mobile Number *
            </label>
            <input
              type="tel"
              inputMode="numeric"
              required
              value={empPhone}
              onChange={(e) => setEmpPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Password (min 6 chars) *
            </label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  type={showEmpPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={empPassword}
                  onChange={(e) => setEmpPassword(e.target.value)}
                  className="w-full pl-3 pr-8 py-2 text-sm font-mono rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowEmpPassword((p) => !p)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title={showEmpPassword ? 'Hide' : 'Show'}
                >
                  {showEmpPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setEmpPassword(generateStrongPassword())}
                className="h-10 w-10 flex items-center justify-center rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
                title="Generate new password"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Role *
            </label>
            <select
              value={empRole}
              onChange={(e) => handleRolePresetChange(e.target.value, 'staff')}
              className="w-full px-3 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] dark:focus:border-emerald-500 focus:outline-none"
            >
              {Object.keys(ROLE_PRESETS).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {permKeys.map((pk) => (
            <label
              key={pk}
              className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 p-2.5 rounded-xl bg-[#FAFBFD] dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 cursor-pointer hover:border-[#2D8B19]/40 transition-colors"
            >
              <input
                type="checkbox"
                checked={Boolean(empPerms[pk])}
                onChange={(e) => setEmpPerms((prev) => ({ ...prev, [pk]: e.target.checked }))}
                className="mt-0.5 accent-[#2D8B19]"
              />
              <span>{PERMISSION_LABELS[pk]}</span>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="submit"
            disabled={creatingEmp}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-60 transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            {creatingEmp ? 'Creating...' : 'Create Login & Role'}
          </button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Below you can <strong>Edit</strong>, <strong>Pause</strong>, or <strong>Remove</strong> any login anytime.
          </span>
        </div>
      </form>

      {/* Active Members List (Mobile Cards + Desktop Table) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-bold text-sm text-slate-900 dark:text-white">
            Active Team ({activeMembers.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Edit role or remove access live
          </span>
        </div>

        {/* Mobile Card View */}
        <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {activeMembers.map((u) => {
            const enabled = permKeys.filter((k) => u.perms?.[k]);
            return (
              <div key={u.uid} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {u.name} {u.uid === profile?.uid ? '(Main Admin)' : ''}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                      {u.phone || u.email}
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EEFBF0] dark:bg-emerald-950/50 text-xs font-bold text-[#2D8B19] dark:text-emerald-300">
                    {u.role}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {u.perms?.admin
                    ? 'Full Admin Access'
                    : enabled.length
                      ? enabled.join(', ')
                      : 'View Only'}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEdit(u)}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Access
                  </button>
                  {u.uid !== profile?.uid && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await toggleTeamUserActive(u.uid);
                          } catch (err) {
                            showToast(formatFirestoreErrorMessage(err, 'Failed to update employee status'), 'error');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#FFF8EB] dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-bold text-amber-800 dark:text-amber-300"
                      >
                        <PauseCircle className="w-3.5 h-3.5" />
                        Pause
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveUser(u)}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#FFF3F3] dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-bold text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table View */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#FAFBFD] dark:bg-slate-950/60">
              <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Login (Mobile / Google)</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Permissions</th>
                <th className="py-3 px-4 text-right">Edit / Remove Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeMembers.map((u) => {
                const enabled = permKeys.filter((k) => u.perms?.[k]);
                return (
                  <tr key={u.uid} className="hover:bg-[#FAFBFD] dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                      {u.name} {u.uid === profile?.uid ? '(Main Admin)' : ''}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {u.phone ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                          <Smartphone className="w-3.5 h-3.5 text-[#2D8B19] dark:text-emerald-400" />
                          {u.phone}
                        </span>
                      ) : (
                        u.email
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#EEFBF0] dark:bg-emerald-950/50 text-xs font-bold text-[#2D8B19] dark:text-emerald-300">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                      {u.perms?.admin
                        ? 'Full Admin Access'
                        : enabled.length
                          ? enabled.join(', ')
                          : 'View Only'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        {u.uid !== profile?.uid && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await toggleTeamUserActive(u.uid);
                                } catch (err) {
                                  showToast(formatFirestoreErrorMessage(err, 'Failed to update employee status'), 'error');
                                }
                              }}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#FFF8EB] dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-950/60"
                            >
                              <PauseCircle className="w-3.5 h-3.5" />
                              Pause
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveUser(u)}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#FFF3F3] dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Paused Members */}
      {pausedMembers.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.03)] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              Paused Logins ({pausedMembers.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pausedMembers.map((u) => (
              <div key={u.uid} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {u.name}{' '}
                    <span className="ml-1 inline-flex px-2 py-0.5 rounded-full bg-[#FFF8EB] dark:bg-amber-950/40 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                      Paused
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {u.phone || u.email} · Role: {u.role}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await toggleTeamUserActive(u.uid);
                      } catch (err) {
                        showToast(formatFirestoreErrorMessage(err, 'Failed to reactivate employee'), 'error');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-xs font-bold"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    Re-Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(u)}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#F5F6F8] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {u.uid !== profile?.uid && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveUser(u)}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#FFF3F3] dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Edit Login Access Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setEditingUser(null)}
          />
          <form
            onSubmit={handleSaveUser}
            className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Edit Login Access
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {editingUser.phone ? `Mobile: ${editingUser.phone}` : editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-2 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[#F5F6F8] dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Role *
                </label>
                <select
                  value={editRole}
                  onChange={(e) => handleRolePresetChange(e.target.value, 'edit')}
                  className="w-full px-3.5 py-2 text-sm rounded-full border border-slate-200/80 dark:border-slate-700 bg-[#F5F6F8] dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-950 focus:border-[#2D8B19] focus:outline-none"
                >
                  {Object.keys(ROLE_PRESETS).map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editingUser.uid !== profile?.uid && (
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="accent-[#2D8B19]"
                />
                Account Active (uncheck to Pause access immediately)
              </label>
            )}

            <div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Permissions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {permKeys.map((pk) => (
                  <label
                    key={pk}
                    className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 p-2.5 rounded-xl bg-[#FAFBFD] dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(editPerms[pk])}
                      onChange={(e) => setEditPerms((prev) => ({ ...prev, [pk]: e.target.checked }))}
                      className="accent-[#2D8B19]"
                    />
                    <span>{PERMISSION_LABELS[pk]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingUser}
                  className="h-10 px-5 rounded-full bg-[#2D8B19] hover:bg-[#257314] dark:bg-emerald-600 text-white text-sm font-bold disabled:opacity-60 transition-colors"
                >
                  {savingUser ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="h-10 px-5 rounded-full border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
              {editingUser.uid !== profile?.uid && (
                <button
                  type="button"
                  onClick={() => setConfirmRemoveUser(editingUser)}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-bold text-red-600 dark:text-red-400 hover:bg-[#FFF3F3] dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Login Access
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Confirm Remove Login Modal */}
      {confirmRemoveUser && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => !removingUser && setConfirmRemoveUser(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
              <span className="w-9 h-9 rounded-full bg-[#FFF3F3] dark:bg-red-950/50 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </span>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Remove Login Access?
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This will immediately remove login access for{' '}
              <strong className="text-slate-900 dark:text-white">{confirmRemoveUser.name}</strong> (
              <span className="tabular-nums">{confirmRemoveUser.phone || confirmRemoveUser.email}</span>).
              If you only want a temporary block, use <strong>Pause</strong> instead.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={removingUser}
                onClick={() => setConfirmRemoveUser(null)}
                className="h-10 px-5 rounded-full border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingUser}
                onClick={handleConfirmRemove}
                className="h-10 px-5 rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-60"
              >
                {removingUser ? 'Removing...' : 'Yes, Remove Access'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
