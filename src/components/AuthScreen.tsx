import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ArrowRight, ExternalLink, Eye, EyeOff, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { ApiError, apiRequest, setAuthToken } from '../api';
import { auth, googleAuthProvider } from '../lib/firebase';
import { CollegeSettings, UserProfile, UserRole } from '../types';
import { CollegeLogo, ErrorBanner, ThemeToggle } from './CommonUI';
import { ParametricLoginArt } from './ParametricLoginArt';

interface AuthScreenProps {
  settings: CollegeSettings;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onAuthenticated: (user: UserProfile, token: string) => void;
  onOpenPublicLeaderboard: (token: string) => void;
}

export function AuthScreen({
  settings,
  theme = 'dark',
  onToggleTheme,
  onAuthenticated,
  onOpenPublicLeaderboard,
}: AuthScreenProps) {
  const [needsBootstrap, setNeedsBootstrap] = useState<boolean | null>(null);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);

  const [adminPassword, setAdminPassword] = useState('');
  const [portalStarterPassword, setPortalStarterPassword] = useState('');
  const [bootstrapLoading, setBootstrapLoading] = useState(false);

  const [role, setRole] = useState<UserRole>('student');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const checkBootstrap = async () => {
    try {
      const data = await apiRequest<{ needsBootstrap: boolean; hasEnvPasscode: boolean }>(
        '/auth/bootstrap-status',
        { skipAuth: true },
      );
      setNeedsBootstrap(data.needsBootstrap);
      setHasEnvPasscode(data.hasEnvPasscode);
    } catch (err: any) {
      setError(err?.message || 'Unable to check server status.');
      setNeedsBootstrap(false);
    }
  };

  useEffect(() => {
    checkBootstrap();
  }, []);

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBootstrapLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/auth/bootstrap', {
        method: 'POST',
        skipAuth: true,
        body: {
          adminPassword,
          portalStarterPassword: portalStarterPassword || adminPassword,
        },
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Failed to complete initial setup.');
    } finally {
      setBootstrapLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: { identifier, password, role },
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      const res = await apiRequest<{ token: string; user: UserProfile }>('/auth/google', {
        method: 'POST',
        skipAuth: true,
        body: { idToken, role },
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        setError('');
      } else if (err instanceof ApiError) {
        await signOut(auth).catch(() => {});
        setError(err.message);
      } else {
        await signOut(auth).catch(() => {});
        setError('Unable to complete Google sign-in. Please try again or use your institutional ID.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const rolePlaceholder =
    role === 'student'
      ? 'PW ID or College Email (e.g. PW2025001)'
      : role === 'mentor'
        ? 'Mentor ID or College Email (e.g. MNT-101)'
        : 'Admin ID or College Email (e.g. ADM-001)';

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation Bar */}
      <header className="ui-glass px-5 lg:px-8 py-3.5 sticky top-0 z-20">
        <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <CollegeLogo logoUrl={settings.college_logo_url} collegeName={settings.college_name} size="sm" />
            <span className="font-display italic font-semibold text-ink text-xl tracking-normal truncate">
              {settings.college_name}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {onToggleTheme && <ThemeToggle theme={theme} onToggle={onToggleTheme} />}
            <button
              type="button"
              onClick={() => onOpenPublicLeaderboard('pwioi-overall-live-2026')}
              className="ui-btn-accent-soft inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Public Board</span>
              <span className="sm:hidden">Board</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 lg:px-8 py-10 lg:py-14">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch ui-view-enter">
          {/* Institutional Overview Hero */}
          <section className="lg:col-span-5 ui-hero rounded-2xl p-8 lg:p-9 flex flex-col justify-between">
            <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full ui-hero-glow" />
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-3">
                <CollegeLogo logoUrl={settings.college_logo_url} collegeName={settings.college_name} size="md" />
                <span className="font-mono text-xs font-medium text-accent">
                  AY {settings.academic_year}
                </span>
              </div>

              <div className="mt-7 font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
                Institutional Performance Platform
              </div>
              <h1 className="mt-2.5 text-4xl sm:text-5xl font-display font-semibold tracking-[-0.03em] text-ink leading-[0.98]">
                College Performance Ecosystem
              </h1>
              <p className="mt-4 text-sm text-ink-secondary leading-relaxed">
                Centralized platform for student achievement records, club mentorship, transparent scoring, live institutional leaderboards, and campus analytics.
              </p>
            </div>

            <ParametricLoginArt />
          </section>

          {/* Authentication / First-Run Setup Panel */}
          <section className="lg:col-span-7 ui-surface rounded-2xl p-7 sm:p-9 lg:p-10 flex flex-col justify-center">
            {needsBootstrap === null ? (
              <div className="py-12 text-center text-sm text-ink-muted">
                Initializing campus portal...
              </div>
            ) : needsBootstrap ? (
              <div>
                <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
                  <ShieldCheck className="w-4 h-4" />
                  <span>First-Run Institutional Setup</span>
                </div>
                <h2 className="mt-2 text-3xl font-display font-semibold tracking-[-0.02em] text-ink">
                  Claim Primary Admin Password
                </h2>
                <p className="mt-2 text-sm text-ink-secondary leading-relaxed">
                  Set your initial Administrator password for{' '}
                  <span className="font-mono font-semibold text-accent">ADM-001</span> and a starter password for the pre-seeded Student and Mentor campus directory accounts. This one-time setup locks immediately after submission.
                </p>

                {error && (
                  <div className="mt-5">
                    <ErrorBanner message={error} onDismiss={() => setError('')} />
                  </div>
                )}

                <form onSubmit={handleBootstrapSubmit} className="mt-6 space-y-5">
                  <div>
                    <label htmlFor="admin-pw" className="block text-xs font-medium text-ink-secondary">
                      Admin Password (ADM-001)
                    </label>
                    <input
                      id="admin-pw"
                      type="password"
                      required
                      minLength={8}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>

                  <div>
                    <label htmlFor="starter-pw" className="block text-xs font-medium text-ink-secondary">
                      Seeded Student & Mentor Starter Password (optional — defaults to Admin password)
                    </label>
                    <input
                      id="starter-pw"
                      type="password"
                      minLength={8}
                      value={portalStarterPassword}
                      onChange={(e) => setPortalStarterPassword(e.target.value)}
                      placeholder="Leave blank to use the same password across portals"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={bootstrapLoading}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm rounded-xl ui-btn-primary whitespace-nowrap"
                  >
                    <UserCheck className="w-4 h-4" />
                    {bootstrapLoading ? 'Initializing Ecosystem...' : 'Complete Setup & Enter Admin Portal'}
                  </button>
                </form>
              </div>
            ) : (
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
                  Authenticated Access
                </div>
                <h2 className="mt-1.5 text-3xl font-display font-semibold tracking-[-0.02em] text-ink">
                  Sign in to your portal
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Select your institutional role and authenticate with your college ID or email.
                </p>

                {/* Role Segmented Control */}
                <div className="mt-6 grid grid-cols-3 gap-1 ui-tab-group">
                  {(['student', 'mentor', 'admin'] as UserRole[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setRole(r);
                        setError('');
                      }}
                      className={`ui-tab py-2 px-3 text-xs font-medium whitespace-nowrap ${
                        role === r ? 'ui-tab-active' : 'ui-tab-inactive'
                      }`}
                    >
                      {r === 'student' ? 'Student' : r === 'mentor' ? 'Club Mentor' : 'Admin'}
                    </button>
                  ))}
                </div>

                {error && (
                  <div className="mt-5">
                    <ErrorBanner message={error} onDismiss={() => setError('')} />
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                  <div>
                    <label htmlFor="login-id" className="block text-xs font-medium text-ink-secondary">
                      {role === 'student'
                        ? 'PW ID or College Email'
                        : role === 'mentor'
                          ? 'Mentor ID or College Email'
                          : 'Admin ID or College Email'}
                    </label>
                    <input
                      id="login-id"
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={rolePlaceholder}
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-pw" className="block text-xs font-medium text-ink-secondary">
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="login-pw"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-11 text-sm rounded-xl ui-input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-ink-muted hover:text-accent transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading}
                    className="group w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm rounded-xl ui-btn-primary whitespace-nowrap mt-2"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {loading
                        ? 'Signing in...'
                        : `Enter ${role === 'student' ? 'Student' : role === 'mentor' ? 'Mentor' : 'Admin'} Portal`}
                    </span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                </form>

                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">or</span>
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading || googleLoading}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-medium rounded-xl ui-btn-secondary whitespace-nowrap"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                    />
                  </svg>
                  <span>{googleLoading ? 'Connecting with Google...' : 'Continue with Google'}</span>
                </button>

                {hasEnvPasscode && role === 'admin' && (
                  <p className="mt-4 text-xs text-ink-muted">
                    Primary Admin (ADM-001) sign-in is configured via environment passcode.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
