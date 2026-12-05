import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from './api';
import { auth } from './lib/firebase';
import { AdminAnalyticsAndSettings } from './components/AdminAnalyticsAndSettings';
import { AdminManagementModules } from './components/AdminManagementModules';
import { AuthScreen } from './components/AuthScreen';
import { AvatarView, CollegeLogo, SuccessToast, ThemeToggle } from './components/CommonUI';
import { MENTOR_NAV_ITEMS, MentorPortal } from './components/MentorPortal';
import { PublicLeaderboardView } from './components/PublicLeaderboardView';
import { STUDENT_NAV_ITEMS, StudentPortal } from './components/StudentPortal';
import { CollegeSettings, UserProfile } from './types';

type AdminSection =
  | 'dashboard'
  | 'students'
  | 'clubs'
  | 'mentors'
  | 'achievements'
  | 'analytics'
  | 'settings';

const ADMIN_NAV_ITEMS: Array<{
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Control Center', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'clubs', label: 'Clubs', icon: Building2 },
  { id: 'mentors', label: 'Mentors', icon: Users },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'analytics', label: 'Leaderboard & Analytics', icon: BarChart3 },
  { id: 'settings', label: 'System & Security', icon: Settings },
];

const DEFAULT_SETTINGS: CollegeSettings = {
  college_name: 'PW Institute of Innovation',
  college_logo_url: 'https://dfhe5ze0n4pxu.cloudfront.net/College/Logos/Logo-1716901053314.png',
  academic_year: '2026-2027',
  date_format: 'DD/MM/YYYY',
  time_format: '12h',
  timezone: 'Asia/Kolkata',
  retention_days: 365,
};

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem('pwioi_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  } catch {
    return 'dark';
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [settings, setSettings] = useState<CollegeSettings>(DEFAULT_SETTINGS);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [publicToken, setPublicToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('publicLeaderboard');
  });

  const [studentSection, setStudentSection] = useState<'dashboard' | 'achievements' | 'leaderboard' | 'profile'>('dashboard');
  const [mentorSection, setMentorSection] = useState<'dashboard' | 'review' | 'members' | 'leaderboard' | 'profile'>('dashboard');
  const [adminSection, setAdminSection] = useState<AdminSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('pwioi_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const showSuccess = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(''), 4200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    apiRequest<{ settings: CollegeSettings }>('/public/settings', { skipAuth: true })
      .then((res) => {
        if (res?.settings) setSettings(res.settings);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setToastMessage('Your session ended. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const openPublicLeaderboard = (token: string) => {
    setPublicToken(token);
    const url = new URL(window.location.href);
    url.searchParams.set('publicLeaderboard', token);
    window.history.replaceState({}, '', url.toString());
  };

  const exitPublicLeaderboard = () => {
    setPublicToken(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('publicLeaderboard');
    window.history.replaceState({}, '', url.toString());
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setStudentSection('dashboard');
    setMentorSection('dashboard');
    setAdminSection('dashboard');
    setMobileNavOpen(false);
  };

  if (publicToken) {
    return (
      <PublicLeaderboardView
        token={publicToken}
        onExit={exitPublicLeaderboard}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen
          settings={settings}
          theme={theme}
          onToggleTheme={toggleTheme}
          onAuthenticated={(u) => {
            setUser(u);
            setStudentSection('dashboard');
            setMentorSection('dashboard');
            setAdminSection('dashboard');
          }}
          onOpenPublicLeaderboard={openPublicLeaderboard}
        />
        <SuccessToast message={toastMessage} onClose={() => setToastMessage('')} />
      </>
    );
  }

  const portalLabel =
    user.role === 'student'
      ? 'Student Portal'
      : user.role === 'mentor'
        ? 'Club Mentor Portal'
        : 'Admin Portal';

  const navItems =
    user.role === 'student'
      ? STUDENT_NAV_ITEMS
      : user.role === 'mentor'
        ? MENTOR_NAV_ITEMS
        : ADMIN_NAV_ITEMS;

  const activeNavId =
    user.role === 'student'
      ? studentSection
      : user.role === 'mentor'
        ? mentorSection
        : adminSection;

  const activeNavLabel = navItems.find((i) => i.id === activeNavId)?.label || 'Dashboard';

  const handleSelectNav = (id: string) => {
    if (user.role === 'student') setStudentSection(id as any);
    else if (user.role === 'mentor') setMentorSection(id as any);
    else setAdminSection(id as AdminSection);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-72 ui-sidebar shrink-0 sticky top-0 h-screen justify-between">
        <div className="flex flex-col min-h-0 flex-1">
          {/* Institutional Brand Block */}
          <div className="px-6 py-5 border-b border-subtle">
            <div className="flex items-center gap-3">
              <CollegeLogo logoUrl={settings.college_logo_url} collegeName={settings.college_name} size="sm" />
              <div className="min-w-0">
                <div className="font-display italic font-semibold text-lg tracking-normal text-ink truncate leading-tight">
                  {settings.college_name}
                </div>
                <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-accent truncate mt-0.5">
                  {portalLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Portal Navigation" className="flex-1 px-4 py-5 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`ui-nav-btn group w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-xl border whitespace-nowrap text-left ${
                    active
                      ? 'ui-nav-btn-active'
                      : 'text-ink-secondary border-transparent hover:bg-[var(--surface-hover)] hover:text-ink'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                      active ? 'text-accent' : 'text-ink-muted group-hover:text-brown'
                    }`}
                  />
                  <span className="truncate flex-1">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account Footer */}
        <div className="p-4 border-t border-subtle">
          <div className="flex items-center gap-3 px-1">
            {user.role === 'student' && (
              <AvatarView avatarId={user.avatar_id} name={user.full_name} size="sm" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink truncate">{user.full_name}</div>
              <div className="text-xs font-mono text-ink-muted truncate">
                {user.institutional_id}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3.5 ui-btn-secondary group w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
          >
            <span>Sign Out</span>
            <ArrowRight className="w-3.5 h-3.5 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 ui-modal-backdrop"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] ui-sidebar h-full flex flex-col z-10 shadow-2xl">
            <div className="px-5 py-4 border-b border-subtle flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <CollegeLogo logoUrl={settings.college_logo_url} collegeName={settings.college_name} size="sm" />
                <div className="min-w-0">
                  <div className="font-display italic font-semibold text-lg text-ink truncate leading-tight">
                    {portalLabel}
                  </div>
                  <div className="font-mono text-[11px] text-accent truncate">
                    {user.institutional_id}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-[var(--surface-hover)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Navigation" className="flex-1 p-3.5 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNavId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`ui-nav-btn w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-xl border text-left ${
                      active
                        ? 'ui-nav-btn-active'
                        : 'text-ink-secondary border-transparent hover:bg-[var(--surface-hover)] hover:text-ink'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-accent' : 'text-ink-muted'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-subtle">
              <button
                type="button"
                onClick={handleLogout}
                className="ui-btn-secondary w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-semibold rounded-xl"
              >
                <span>Sign Out</span>
                <ArrowRight className="w-3.5 h-3.5 text-accent" />
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Glass Top Bar */}
        <header className="ui-glass px-5 lg:px-8 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-ink-secondary hover:text-ink rounded-lg hover:bg-[var(--surface-hover)] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline font-mono text-xs uppercase tracking-[0.1em] text-ink-muted whitespace-nowrap">
                {portalLabel}
              </span>
              <span className="hidden sm:inline text-ink-muted" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-lg text-ink truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline font-mono text-xs text-ink-muted whitespace-nowrap">
              AY {settings.academic_year}
            </span>
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 px-5 lg:px-8 py-7 max-w-7xl w-full mx-auto">
          <div key={`${user.role}-${activeNavId}`} className="ui-view-enter">
            {user.role === 'student' && (
              <StudentPortal
                user={user}
                settings={settings}
                activeSection={studentSection}
                onNavigate={setStudentSection}
                onUserUpdated={setUser}
                onNotifySuccess={showSuccess}
              />
            )}

            {user.role === 'mentor' && (
              <MentorPortal
                user={user}
                settings={settings}
                activeSection={mentorSection}
                onNavigate={setMentorSection}
                onOpenPublicLeaderboard={openPublicLeaderboard}
                onNotifySuccess={showSuccess}
              />
            )}

            {user.role === 'admin' &&
              (adminSection === 'analytics' || adminSection === 'settings' ? (
                <AdminAnalyticsAndSettings
                  section={adminSection}
                  settings={settings}
                  theme={theme}
                  onSettingsUpdated={setSettings}
                  onOpenPublicLeaderboard={openPublicLeaderboard}
                  onNotifySuccess={showSuccess}
                />
              ) : (
                <AdminManagementModules
                  section={adminSection}
                  settings={settings}
                  onNotifySuccess={showSuccess}
                />
              ))}
          </div>
        </main>
      </div>

      <SuccessToast message={toastMessage} onClose={() => setToastMessage('')} />
    </div>
  );
}
