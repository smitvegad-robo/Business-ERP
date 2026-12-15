import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  UserCheck,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { formatInviteBannerMessage } from '../utils/inviteLinks';
import { clearLoginRateLimit } from '../utils/security';

export function AuthScreen() {
  const {
    signInWithEmail,
    signUpWithEmail,
    t,
    isBusy,
    authError,
    clearAuthError,
    activeInvite,
    clearActiveInvite,
  } = useErp();

  const isInviteActive = activeInvite.status === 'valid' && Boolean(activeInvite.invite);
  const invitedEmail = activeInvite.invite?.email || '';

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>(() =>
    isInviteActive ? 'signup' : 'signin'
  );
  const [email, setEmail] = useState(() => invitedEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Clear any previously stored login lockout keys from localStorage and sessionStorage
  useEffect(() => {
    clearLoginRateLimit();
  }, []);

  // Auto-switch to Create Account and pre-fill/lock email when a valid pending invite is loaded
  useEffect(() => {
    if (activeInvite.status === 'valid' && activeInvite.invite) {
      setAuthMode('signup');
      setEmail(activeInvite.invite.email);
    }
  }, [activeInvite.status, activeInvite.invite]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    const effectiveEmail = isInviteActive ? invitedEmail : email;
    if (authMode === 'signup') {
      await signUpWithEmail(effectiveEmail, password);
    } else {
      await signInWithEmail(effectiveEmail, password);
    }
    setPassword('');
  };

  const toggleAuthMode = () => {
    if (isInviteActive) return;
    setAuthMode((prev) => (prev === 'signin' ? 'signup' : 'signin'));
    setPassword('');
    if (authError) clearAuthError();
  };

  const handleDismissInvite = () => {
    clearActiveInvite();
    setEmail('');
    setPassword('');
    setAuthMode('signin');
    if (authError) clearAuthError();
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
            {authMode === 'signup' ? t('auth.signUpSubtitle') : t('auth.signInSubtitle')}
          </p>
        </div>

        {activeInvite.status === 'loading' && (
          <div
            role="status"
            data-testid="invite-loading-banner"
            className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-2"
          >
            <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" aria-hidden="true" />
            <span>Verifying your invitation link...</span>
          </div>
        )}

        {isInviteActive && activeInvite.invite && (
          <div
            role="status"
            data-testid="invite-welcome-banner"
            className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1.5"
          >
            <div className="flex items-start gap-2">
              <UserCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-medium leading-relaxed break-words">
                {formatInviteBannerMessage(activeInvite.invite)}
              </p>
            </div>
          </div>
        )}

        {activeInvite.status === 'invalid' && activeInvite.errorMessage && (
          <div
            role="alert"
            data-testid="invite-invalid-banner"
            className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2 break-words"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-medium leading-relaxed">{activeInvite.errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={handleDismissInvite}
              className="text-xs font-semibold text-amber-900 underline hover:text-amber-950"
            >
              Dismiss and sign in normally
            </button>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            data-testid="auth-error-alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 space-y-1 break-words"
          >
            <p className="break-words">{authError}</p>
          </div>
        )}

        <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-4" noValidate>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                {t('auth.email')}
              </label>
              {isInviteActive && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>Locked to invite</span>
                </span>
              )}
            </div>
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
                readOnly={isInviteActive}
                aria-readonly={isInviteActive}
                disabled={isBusy || activeInvite.status === 'loading'}
                value={isInviteActive ? invitedEmail : email}
                onChange={(e) => {
                  if (isInviteActive) return;
                  setEmail(e.target.value);
                  if (authError) clearAuthError();
                }}
                placeholder="name@company.com"
                className={`w-full pl-9 pr-3 py-2.5 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50 ${
                  isInviteActive
                    ? 'bg-slate-100 border-slate-300 text-slate-700 cursor-not-allowed'
                    : 'bg-white border-slate-300'
                }`}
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
                autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                maxLength={128}
                required
                disabled={isBusy || activeInvite.status === 'loading'}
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
            disabled={isBusy || activeInvite.status === 'loading'}
            data-testid="email-signin-btn"
            className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap mt-2"
          >
            <span>
              {isBusy
                ? authMode === 'signup'
                  ? t('auth.creatingAccount')
                  : t('auth.signingIn')
                : authMode === 'signup'
                  ? isInviteActive
                    ? 'Activate Account'
                    : t('auth.signUp')
                  : t('auth.signIn')}
            </span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 text-center">
          {isInviteActive ? (
            <button
              type="button"
              disabled={isBusy}
              data-testid="clear-invite-btn"
              onClick={handleDismissInvite}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline disabled:opacity-50"
            >
              Not {invitedEmail}? Sign in with another account
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              data-testid="toggle-auth-mode-btn"
              onClick={toggleAuthMode}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline disabled:opacity-50"
            >
              {authMode === 'signup' ? t('auth.switchToSignIn') : t('auth.switchToSignUp')}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
