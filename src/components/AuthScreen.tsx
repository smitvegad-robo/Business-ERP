import React, { useEffect, useState } from 'react';
import { ArrowRight, Building2, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import {
  getLoginLockoutRemainingMs,
  MAX_FAILED_LOGIN_ATTEMPTS,
  readLoginRateLimit,
} from '../utils/security';

export function AuthScreen() {
  const { signInWithEmail, t, isBusy, authError, clearAuthError } = useErp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(() =>
    Math.ceil(getLoginLockoutRemainingMs() / 1000)
  );
  const [failedAttempts, setFailedAttempts] = useState<number>(() => readLoginRateLimit().failedAttempts);

  useEffect(() => {
    const syncRateState = () => {
      const state = readLoginRateLimit();
      setFailedAttempts(state.failedAttempts);
      setLockoutSeconds(Math.ceil(getLoginLockoutRemainingMs() / 1000));
    };
    syncRateState();
    const timer = window.setInterval(syncRateState, 1000);
    return () => window.clearInterval(timer);
  }, [authError, isBusy]);

  const isLockedOut = lockoutSeconds > 0;
  const attemptsRemaining = Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - failedAttempts);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isBusy) return;
    await signInWithEmail(email, password);
    setPassword('');
    const nextState = readLoginRateLimit();
    setFailedAttempts(nextState.failedAttempts);
    setLockoutSeconds(Math.ceil(getLoginLockoutRemainingMs() / 1000));
  };

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-sm p-7 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 mx-auto rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Building2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Priya Electricals
          </h1>
          <p className="text-sm text-slate-500">
            {t('auth.signInSubtitle')}
          </p>
        </div>

        {isLockedOut && (
          <div
            role="alert"
            data-testid="login-lockout-banner"
            className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900"
          >
            Too many failed attempts. Try again in{' '}
            <span className="font-mono tabular-nums font-semibold">{lockoutSeconds}s</span>.
          </div>
        )}

        {authError && !isLockedOut && (
          <div
            role="alert"
            data-testid="auth-error-alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 space-y-1"
          >
            <p>{authError}</p>
            {failedAttempts >= 2 && attemptsRemaining > 0 && (
              <p className="text-red-600/90">
                {attemptsRemaining} attempt{attemptsRemaining === 1 ? '' : 's'} remaining before temporary cooldown.
              </p>
            )}
          </div>
        )}

        <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-4" noValidate>
          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('auth.email')}
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                autoComplete="username"
                maxLength={254}
                required
                disabled={isBusy || isLockedOut}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (authError) clearAuthError();
                }}
                placeholder="name@company.com"
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('auth.password')}
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                maxLength={128}
                required
                disabled={isBusy || isLockedOut}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (authError) clearAuthError();
                }}
                placeholder={t('auth.passwordPlaceholder')}
                className="w-full pl-9 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy || isLockedOut}
            data-testid="email-signin-btn"
            className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap mt-2"
          >
            <span>
              {isLockedOut
                ? `Try Again in ${lockoutSeconds}s`
                : isBusy
                  ? t('auth.signingIn')
                  : t('auth.signIn')}
            </span>
            {!isLockedOut && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
          </button>
        </form>
      </div>
    </main>
  );
}
