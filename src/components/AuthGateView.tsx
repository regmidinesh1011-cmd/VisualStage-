import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  FIREBASE_PROJECT_ID,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGooglePopup,
  signOutCreator,
  signUpWithEmail,
} from '../firebase';
import { evaluatePasswordStrength, formatErrorMessage } from '../lib/validation';
import type { AppTheme, UserProfile } from '../types';
import { ThemeSwitcher } from './ThemeSwitcher';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthGateViewProps {
  pendingVerificationUser: User | null;
  lockedProfile: UserProfile | null;
  theme: AppTheme;
  onChangeTheme: (next: AppTheme) => void;
  onRefreshVerification: () => Promise<void>;
}

function mapFirebaseAuthError(err: unknown): { message: string; needsProviderEnable: boolean } {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return {
      message:
        'Email & Password sign-in is not yet enabled in your Firebase project. Use "Continue with Google" below, or enable Email/Password in Firebase Console > Authentication > Sign-in method.',
      needsProviderEnable: true,
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message: 'Google sign-in popup was closed before completing authentication.',
      needsProviderEnable: false,
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      message: 'Invalid email or password. Please check your credentials and try again.',
      needsProviderEnable: false,
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      message: 'An account with this email already exists. Switch to Sign In to continue.',
      needsProviderEnable: false,
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      message: 'Too many authentication attempts. Wait a moment before retrying for account protection.',
      needsProviderEnable: false,
    };
  }
  return {
    message: msg.replace(/^Firebase:\s*/i, ''),
    needsProviderEnable: false,
  };
}

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  pendingVerificationUser,
  lockedProfile,
  theme,
  onChangeTheme,
  onRefreshVerification,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);

  const strength = evaluatePasswordStrength(password);

  // 1. Locked Account Gate
  if (lockedProfile) {
    return (
      <div className="min-h-screen vs-canvas flex flex-col justify-center p-6">
        <div className="fixed top-4 right-6">
          <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />
        </div>
        <div className="max-w-md w-full mx-auto rounded-xl border border-red-500/40 vs-surface p-8 space-y-5">
          <div className="flex items-center gap-3 vs-accent-red">
            <Lock className="w-6 h-6 shrink-0" />
            <div>
              <h1 className="text-lg font-bold vs-text">Account Access Locked</h1>
              <p className="text-xs vs-text-muted">{lockedProfile.email}</p>
            </div>
          </div>
          <p className="text-sm vs-text-secondary leading-relaxed">
            This VisualStage creator account has been locked by an administrator. Workspace data
            and API studio endpoints remain protected until an administrator restores access.
          </p>
          <button
            type="button"
            onClick={() => signOutCreator(lockedProfile.uid)}
            className="w-full py-2.5 rounded-lg vs-elevated border text-sm font-semibold vs-text cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // 2. Unverified Email Gate
  if (pendingVerificationUser) {
    return (
      <div className="min-h-screen vs-canvas flex flex-col justify-center p-6">
        <div className="fixed top-4 right-6">
          <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />
        </div>
        <div className="max-w-md w-full mx-auto rounded-xl border vs-surface p-8 space-y-5">
          <div className="flex items-center gap-3">
            <MailCheck className="w-6 h-6 vs-accent-amber shrink-0" />
            <div>
              <h1 className="text-lg font-bold vs-text">Verify Your Email Address</h1>
              <p className="text-xs vs-text-muted">{pendingVerificationUser.email}</p>
            </div>
          </div>

          <p className="text-sm vs-text-secondary leading-relaxed">
            VisualStage security rules require verified email ownership before unlocking channel
            analytics, custom skills, or API endpoints. Check your inbox and click the verification
            link we sent.
          </p>

          {infoMessage && (
            <div className="rounded-lg border vs-alert-success px-3.5 py-2.5 text-xs">
              {infoMessage}
            </div>
          )}
          {errorMessage && (
            <div className="rounded-lg border vs-alert-error px-3.5 py-2.5 text-xs">
              {errorMessage}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={async () => {
                setIsSubmitting(true);
                setErrorMessage('');
                try {
                  await onRefreshVerification();
                } catch (err) {
                  setErrorMessage(
                    formatErrorMessage(err, 'Verification check failed.')
                  );
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-sm font-semibold text-white cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" /> I Verified — Enter Studio
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={async () => {
                setIsSubmitting(true);
                setErrorMessage('');
                setInfoMessage('');
                try {
                  await resendVerificationEmail(pendingVerificationUser);
                  setInfoMessage('Verification email sent. Check your inbox or spam folder.');
                } catch (err) {
                  setErrorMessage(mapFirebaseAuthError(err).message);
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="w-full py-2.5 rounded-lg vs-elevated border text-xs font-semibold cursor-pointer"
            >
              Resend Verification Email
            </button>

            <button
              type="button"
              onClick={() => signOutCreator()}
              className="w-full py-2 text-xs vs-text-muted hover:vs-text cursor-pointer"
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setIsSubmitting(true);
    setErrorMessage('');
    setInfoMessage('');
    setNeedsProviderEnable(false);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMessage(mapped.message);
      setNeedsProviderEnable(mapped.needsProviderEnable);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setInfoMessage('');
    setNeedsProviderEnable(false);

    if (!email.trim()) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setIsSubmitting(true);
      try {
        await sendPasswordReset(email);
        setInfoMessage('Password reset instructions sent if an account exists for that email.');
      } catch (err) {
        const mapped = mapFirebaseAuthError(err);
        setErrorMessage(mapped.message);
        setNeedsProviderEnable(mapped.needsProviderEnable);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setErrorMessage('Please enter your creator or studio name.');
        return;
      }
      if (!strength.isAcceptable) {
        setErrorMessage(
          'Password must be at least 8 characters and include uppercase, lowercase, and a number.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(displayName, email, password);
        setInfoMessage(
          'Account created. Please check your inbox and verify your email to enter VisualStage.'
        );
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMessage(mapped.message);
      setNeedsProviderEnable(mapped.needsProviderEnable);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen vs-canvas flex flex-col justify-center px-6 py-10">
      <div className="max-w-5xl w-full mx-auto flex justify-end mb-6">
        <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />
      </div>

      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Column: VisualStage Brand & Security Posture */}
        <div className="lg:col-span-6 space-y-6">
          <div>
            <div className="text-2xl font-bold tracking-tight vs-text font-display">
              VisualStage
            </div>
            <h1 className="text-3xl md:text-4xl font-bold vs-text tracking-tight mt-4 text-balance">
              Creator Studio & Security Access Gate
            </h1>
            <p className="text-sm md:text-base vs-text-muted mt-3 leading-relaxed">
              Sign in or create your verified VisualStage account to access YouTube channel
              intelligence, custom 3D presenter skills, Gemini voice synthesis, and live internet
              video production.
            </p>
          </div>

          <div className="border-t vs-border pt-5 space-y-3.5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 vs-accent-emerald mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold vs-text">Verified Session Guard</div>
                <p className="text-xs vs-text-muted mt-0.5">
                  Every studio analysis, storyboard script, and voiceover request is signed with a
                  verified session token.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 vs-accent-sky mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold vs-text">
                  Isolated Creator Storage & Role Control
                </div>
                <p className="text-xs vs-text-muted mt-0.5">
                  Custom skills, channel audits, and security logs are isolated per verified
                  account with strict database access rules.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <KeyRound className="w-4 h-4 vs-accent-amber mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold vs-text">
                  Immutable Account Activity Audit
                </div>
                <p className="text-xs vs-text-muted mt-0.5">
                  Review sign-ins, session verifications, and security events inside the in-app
                  Security Center.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Login / Sign Up Card */}
        <div className="lg:col-span-6">
          <div className="rounded-xl border vs-surface p-6 md:p-8 space-y-5 shadow-sm">
            {/* Mode Switcher */}
            <div className="flex items-center border-b vs-border">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setErrorMessage('');
                  setInfoMessage('');
                }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  mode === 'signin'
                    ? 'border-red-500 vs-text'
                    : 'border-transparent vs-text-muted hover:vs-text'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMessage('');
                  setInfoMessage('');
                }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'border-red-500 vs-text'
                    : 'border-transparent vs-text-muted hover:vs-text'
                }`}
              >
                Create Account
              </button>
              {mode === 'reset' && (
                <span className="pb-3 px-4 text-sm font-semibold border-b-2 border-red-500 vs-text">
                  Reset Password
                </span>
              )}
            </div>

            {/* Primary Google OAuth Button */}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg vs-btn-contrast disabled:opacity-60 text-sm font-semibold transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Continue with Google
            </button>

            <div className="flex items-center gap-3 text-xs vs-text-subtle">
              <div className="h-px flex-1 vs-border border-t" />
              <span>or use email credentials</span>
              <div className="h-px flex-1 vs-border border-t" />
            </div>

            {/* Email / Password Form */}
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                    Creator or Channel Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. DRnp Sports Studio"
                    className="w-full rounded-lg border vs-input px-3.5 py-2.5 text-sm focus:outline-none focus:border-red-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="w-full rounded-lg border vs-input px-3.5 py-2.5 text-sm focus:outline-none focus:border-red-500"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium vs-text-secondary">Password</label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setErrorMessage('');
                          setInfoMessage('');
                        }}
                        className="text-xs vs-text-muted hover:vs-text cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-lg border vs-input pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 vs-text-muted hover:vs-text cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <>
                  {/* Live Password Policy Meter */}
                  <div className="space-y-2 rounded-lg border vs-inset p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="vs-text-muted">Password Strength</span>
                      <span
                        className={`font-semibold ${
                          strength.score >= 4
                            ? 'vs-accent-emerald'
                            : strength.score >= 3
                              ? 'vs-accent-amber'
                              : 'vs-accent-red'
                        }`}
                      >
                        {strength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-sm ${
                            strength.score >= step + 1
                              ? strength.score >= 4
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                              : 'vs-elevated'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] vs-text-muted pt-1">
                      <span className={strength.checks.minLength ? 'vs-accent-emerald' : ''}>
                        • 8+ characters
                      </span>
                      <span className={strength.checks.uppercase ? 'vs-accent-emerald' : ''}>
                        • Uppercase letter
                      </span>
                      <span className={strength.checks.lowercase ? 'vs-accent-emerald' : ''}>
                        • Lowercase letter
                      </span>
                      <span className={strength.checks.number ? 'vs-accent-emerald' : ''}>
                        • Number (0-9)
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-lg border vs-input px-3.5 py-2.5 text-sm focus:outline-none focus:border-red-500"
                    />
                  </div>
                </>
              )}

              {errorMessage && (
                <div className="rounded-lg border vs-alert-error px-3.5 py-2.5 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 vs-accent-red shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                  {needsProviderEnable && (
                    <div className="pt-2 border-t border-red-500/20 vs-text-secondary space-y-1">
                      <div className="font-semibold vs-text">
                        How to enable Email/Password login in Firebase Console:
                      </div>
                      <p>
                        1. Open Firebase Console Authentication Providers for project{' '}
                        <span className="font-mono vs-text">{FIREBASE_PROJECT_ID}</span>.
                      </p>
                      <p>
                        2. Select <strong>Email/Password</strong>, toggle <strong>Enable</strong>,
                        and click Save.
                      </p>
                      <a
                        href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block vs-accent-sky underline"
                      >
                        Open Firebase Sign-in Providers Console
                      </a>
                    </div>
                  )}
                </div>
              )}

              {infoMessage && (
                <div className="rounded-lg border vs-alert-success px-3.5 py-2.5 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 vs-accent-emerald shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {mode === 'signup' ? (
                  <>
                    <UserPlus className="w-4 h-4" />
                    {isSubmitting ? 'Creating Account...' : 'Create Verified Account'}
                  </>
                ) : mode === 'reset' ? (
                  <>
                    <KeyRound className="w-4 h-4" />
                    {isSubmitting ? 'Sending Link...' : 'Send Password Reset Email'}
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    {isSubmitting ? 'Signing In...' : 'Sign In to VisualStage'}
                  </>
                )}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMessage('');
                    setInfoMessage('');
                  }}
                  className="w-full py-1.5 text-xs vs-text-muted hover:vs-text cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
