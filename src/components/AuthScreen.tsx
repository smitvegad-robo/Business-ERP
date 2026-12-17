import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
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
    sendPasswordReset,
    t,
    isBusy,
    authError,
    clearAuthError,
    activeInvite,
    clearActiveInvite,
  } = useErp();

  const isInviteActive = activeInvite.status === 'valid' && Boolean(activeInvite.invite);
  const invitedEmail = isInviteActive ? activeInvite.invite?.email || '' : '';

  const [email, setEmail] = useState(() => invitedEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  // Clear any previously stored login lockout keys from localStorage and sessionStorage
  useEffect(() => {
    clearLoginRateLimit();
  }, []);

  // Sync email input with the validated pending invite
  useEffect(() => {
    if (activeInvite.status === 'valid' && activeInvite.invite) {
      setEmail(activeInvite.invite.email);
      setIsForgotPassword(false);
      setResetNotice(null);
    }
  }, [activeInvite.status, activeInvite.invite]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || activeInvite.status === 'loading') return;

    if (isInviteActive) {
      await signUpWithEmail(invitedEmail, password);
      setPassword('');
      return;
    }

    if (isForgotPassword) {
      setResetNotice(null);
      const res = await sendPasswordReset(email);
      if (res.ok && res.message) {
        setResetNotice(res.message);
      }
      return;
    }

    await signInWithEmail(email, password);
    setPassword('');
  };

  const handleOpenForgotPassword = () => {
    setIsForgotPassword(true);
    setPassword('');
    setResetNotice(null);
    if (authError) clearAuthError();
  };

  const handleBackToSignIn = () => {
    setIsForgotPassword(false);
    setResetNotice(null);
    if (authError) clearAuthError();
  };

  const handleDismissInvite = () => {
    clearActiveInvite();
    setEmail('');
    setPassword('');
    setIsForgotPassword(false);
    setResetNotice(null);
    if (authError) clearAuthError();
  };

  const isAlreadyAcceptedInvite =
    activeInvite.status === 'invalid' &&
    Boolean(activeInvite.errorMessage?.includes('already been accepted'));
  const hideFormForBrokenInvite =
    activeInvite.status === 'invalid' && !isAlreadyAcceptedInvite;

  const subtitleText = isInviteActive
    ? t('auth.signUpSubtitle')
    : hideFormForBrokenInvite
      ? 'Invitation unavailable'
      : isForgotPassword
        ? 'Reset your password'
        : t('auth.signInSubtitle');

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
          <p data-testid="auth-subtitle" className="text-sm text-slate-500">
            {subtitleText}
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

        {isForgotPassword && !isInviteActive && !hideFormForBrokenInvite && (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
            Enter your registered email ID. A password reset link will be sent only if your email matches an active account.
          </p>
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
              Sign in with an existing account
            </button>
          </div>
        )}

        {resetNotice && (
          <div
            role="status"
            data-testid="reset-success-alert"
            className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-start gap-2 break-words"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed break-words">{resetNotice}</p>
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

        {!hideFormForBrokenInvite && (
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
                    setResetNotice(null);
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

            {!isForgotPassword && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                    {t('auth.password')}
                  </label>
                  {!isInviteActive && (
                    <button
                      type="button"
                      disabled={isBusy || activeInvite.status === 'loading'}
                      data-testid="forgot-password-btn"
                      onClick={handleOpenForgotPassword}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline disabled:opacity-50"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isInviteActive ? 'new-password' : 'current-password'}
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
            )}

            <button
              type="submit"
              disabled={isBusy || activeInvite.status === 'loading'}
              data-testid={isForgotPassword && !isInviteActive ? 'send-reset-btn' : 'email-signin-btn'}
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap mt-2"
            >
              <span>
                {isBusy
                  ? isInviteActive
                    ? t('auth.creatingAccount')
                    : isForgotPassword
                      ? 'Sending reset link...'
                      : t('auth.signingIn')
                  : isInviteActive
                    ? t('auth.signUp')
                    : isForgotPassword
                      ? 'Send Reset Link'
                      : t('auth.signIn')}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        )}

        {isForgotPassword && !isInviteActive && !hideFormForBrokenInvite && (
          <div className="pt-2 border-t border-slate-100 text-center">
            <button
              type="button"
              disabled={isBusy}
              data-testid="back-to-signin-btn"
              onClick={handleBackToSignIn}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline inline-flex items-center gap-1 disabled:opacity-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Sign In</span>
            </button>
          </div>
        )}

        {isInviteActive && (
          <div className="pt-2 border-t border-slate-100 text-center">
            <button
              type="button"
              disabled={isBusy}
              data-testid="clear-invite-btn"
              onClick={handleDismissInvite}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline disabled:opacity-50"
            >
              Not {invitedEmail}? Sign in instead
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
