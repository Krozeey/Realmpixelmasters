import React, { useMemo, useState } from 'react';
import { Lock, LogIn, ShieldAlert, User as UserIcon, UserPlus } from 'lucide-react';
import { firebaseProjectId, loginWithUsername, registerWithUsername } from '../firebase';
import { CLASS_LIST } from '../game/classes';
import { getSpriteBank } from '../game/sprites';

function formatAuthError(err: unknown): { message: string; needsProviderEnable: boolean } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return {
      message:
        'Username & Password sign-in requires the Email/Password provider to be enabled in Firebase Console (Authentication → Sign-in method).',
      needsProviderEnable: true,
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      message: 'That username is already taken. Switch to Sign In or choose another username.',
      needsProviderEnable: false,
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      message: 'Username must be 3–16 characters using only letters, numbers, _ or -.',
      needsProviderEnable: false,
    };
  }
  if (code === 'auth/weak-password') {
    return { message: 'Password must be at least 6 characters long.', needsProviderEnable: false };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password'
  ) {
    return {
      message: 'Invalid username or password. Please check your credentials.',
      needsProviderEnable: false,
    };
  }
  if (code === 'auth/too-many-requests') {
    return { message: 'Too many attempts. Please wait a moment and try again.', needsProviderEnable: false };
  }
  return { message: msg || 'Authentication failed. Please try again.', needsProviderEnable: false };
}

export const AuthScreen: React.FC = () => {
  const sprites = useMemo(() => getSpriteBank(), []);
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEnableHelp, setNeedsEnableHelp] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsEnableHelp(false);

    const cleanUsername = username.trim();
    if (!/^[a-zA-Z0-9_-]{3,16}$/.test(cleanUsername)) {
      setErrorMsg('Username must be 3–16 characters (letters, numbers, _ or - only).');
      return;
    }

    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    if (mode === 'REGISTER') {
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'REGISTER') {
        await registerWithUsername(cleanUsername, password);
      } else {
        await loginWithUsername(cleanUsername, password);
      }
    } catch (err) {
      const formatted = formatAuthError(err);
      setErrorMsg(formatted.message);
      setNeedsEnableHelp(formatted.needsProviderEnable);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#07090e]/60 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-md bg-[#141722]/95 border border-[#3a425c] p-6 sm:p-7 shadow-2xl space-y-5">
        {/* Branding & Class Sprite Strip */}
        <div className="text-center space-y-3 border-b border-[#252b3d] pb-5">
          <div className="flex items-center justify-center gap-2">
            {CLASS_LIST.map((cls) => (
              <div
                key={cls.id}
                className="w-9 h-9 bg-[#0b0d14] border border-[#262c3f] flex items-center justify-center"
              >
                <img
                  src={sprites.dataUrls[`${cls.spritePrefix}_down_0`]}
                  alt={cls.name}
                  className="w-7 h-7 pixelated"
                />
              </div>
            ))}
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Realm of Pixelmancers
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Sign in or create an account to save your heroes and loot.
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 bg-[#0c0e15] border border-[#262c3f] p-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('LOGIN');
              setErrorMsg(null);
              setNeedsEnableHelp(false);
            }}
            className={`py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'LOGIN'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('REGISTER');
              setErrorMsg(null);
              setNeedsEnableHelp(false);
            }}
            className={`py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'REGISTER'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Create Account
          </button>
        </div>

        {/* Error Message */}
        {errorMsg && (
          <div className="bg-red-950/70 border border-red-600/80 p-3 text-xs text-red-100 space-y-1.5">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMsg}</span>
            </div>
            {needsEnableHelp && (
              <div className="text-[11px] font-mono text-amber-200 pl-6">
                Project: {firebaseProjectId} → Authentication → Sign-in method → Email/Password → Enable.
              </div>
            )}
          </div>
        )}

        {/* Username & Password Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="auth-username"
              className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
            >
              Username
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                required
                minLength={3}
                maxLength={16}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ShadowKnight"
                className="w-full pl-9 pr-3 py-2 text-sm font-mono text-white bg-[#0b0d14] border border-[#3a425c] focus:border-amber-400 focus:outline-none placeholder:text-slate-600"
              />
            </div>
            <div className="text-[10px] font-mono text-slate-500 mt-1">
              3–16 characters (letters, numbers, _ or -)
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'REGISTER' ? 'new-password' : 'current-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full pl-9 pr-3 py-2 text-sm font-mono text-white bg-[#0b0d14] border border-[#3a425c] focus:border-amber-400 focus:outline-none placeholder:text-slate-600"
              />
            </div>
          </div>

          {mode === 'REGISTER' && (
            <div>
              <label
                htmlFor="auth-confirm"
                className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono text-white bg-[#0b0d14] border border-[#3a425c] focus:border-amber-400 focus:outline-none placeholder:text-slate-600"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 disabled:bg-amber-800 disabled:text-slate-300 text-slate-950 transition-colors cursor-pointer"
          >
            {busy
              ? 'Connecting...'
              : mode === 'REGISTER'
              ? 'Create Account & Enter'
              : 'Sign In to Realm'}
          </button>
        </form>
      </div>
    </div>
  );
};
