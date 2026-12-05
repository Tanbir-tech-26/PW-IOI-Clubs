import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../api';
import { CollegeSettings, LeaderboardRow, formatDateTime } from '../types';
import {
  exportAnalyticsExcel,
  exportAnalyticsPDF,
  exportLeaderboardCSV,
  exportLeaderboardExcel,
} from '../utils/spreadsheet';
import { ConfirmModal, ErrorBanner, LeaderboardTable, StatusText } from './CommonUI';

interface AdminAnalyticsSettingsProps {
  section: 'analytics' | 'settings';
  settings: CollegeSettings;
  theme?: 'light' | 'dark';
  onSettingsUpdated: (settings: CollegeSettings) => void;
  onOpenPublicLeaderboard: (token: string) => void;
  onNotifySuccess: (msg: string) => void;
}

export function AdminAnalyticsAndSettings({
  section,
  settings,
  theme = 'light',
  onSettingsUpdated,
  onOpenPublicLeaderboard,
  onNotifySuccess,
}: AdminAnalyticsSettingsProps) {
  const isDark = theme === 'dark';
  const chartColors = isDark
    ? {
        forest: '#43b075',
        walnut: '#cf925e',
        gold: '#e8b954',
        muted: '#7d6e5e',
        grid: 'rgba(224, 198, 168, 0.1)',
        axis: 'rgba(224, 198, 168, 0.24)',
        tick: '#cfc2b1',
        tooltipBg: '#1b1713',
        tooltipBorder: 'rgba(224, 198, 168, 0.22)',
        tooltipInk: '#f4eee2',
      }
    : {
        forest: '#1d5e3b',
        walnut: '#8c5a34',
        gold: '#c28a24',
        muted: '#9b8876',
        grid: 'rgba(94, 66, 43, 0.12)',
        axis: 'rgba(94, 66, 43, 0.28)',
        tick: '#58473a',
        tooltipBg: '#faf6ee',
        tooltipBorder: 'rgba(94, 66, 43, 0.22)',
        tooltipInk: '#241b15',
      };

  const chartTooltipStyle = {
    backgroundColor: chartColors.tooltipBg,
    border: `1px solid ${chartColors.tooltipBorder}`,
    borderRadius: '10px',
    color: chartColors.tooltipInk,
    fontSize: '12px',
    boxShadow: '0 10px 24px -6px rgba(36, 24, 15, 0.2)',
  };

  const chartAxisTick = {
    fill: chartColors.tick,
    fontSize: 11,
    fontFamily: '"JetBrains Mono", monospace',
  };

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 7.6 Analytics & Leaderboards
  const [range, setRange] = useState<'30d' | '6m' | 'academic_year' | 'custom'>('academic_year');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [clubA, setClubA] = useState('');
  const [clubB, setClubB] = useState('');
  const [leaderboardScope, setLeaderboardScope] = useState<'overall' | 'club'>('overall');
  const [leaderboardClubId, setLeaderboardClubId] = useState('');
  const [analyticsData, setAnalyticsData] = useState<any>(null);

  // 7.7 System & Security Settings (5 sub-modules)
  const [settingsTab, setSettingsTab] = useState<
    'college' | 'admins' | 'security' | 'data' | 'preferences'
  >('college');
  const [settingsBundle, setSettingsBundle] = useState<any>(null);
  const [cfgForm, setCfgForm] = useState<CollegeSettings>(settings);
  const [newAdminForm, setNewAdminForm] = useState({
    institutionalId: '',
    fullName: '',
    email: '',
    department: 'Administration',
    password: '',
  });
  const [resetAdminTarget, setResetAdminTarget] = useState<any | null>(null);
  const [resetAdminPw, setResetAdminPw] = useState('');
  const [backupNotes, setBackupNotes] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<any | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      p.set('range', range);
      if (range === 'custom') {
        p.set('startDate', customStart);
        p.set('endDate', customEnd);
      }
      if (clubA) p.set('clubA', clubA);
      if (clubB) p.set('clubB', clubB);
      if (leaderboardScope === 'club' && leaderboardClubId) {
        p.set('leaderboardClubId', leaderboardClubId);
      }
      const data = await apiRequest<any>(`/admin/analytics?${p.toString()}`);
      setAnalyticsData(data);
      if (!clubA && data.selectedClubA) setClubA(String(data.selectedClubA));
      if (!clubB && data.selectedClubB) setClubB(String(data.selectedClubB));
      if (!leaderboardClubId && data.clubs?.[0]) setLeaderboardClubId(String(data.clubs[0].id));
    } catch (err: any) {
      setError(err?.message || 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd, clubA, clubB, leaderboardScope, leaderboardClubId]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<any>('/admin/settings');
      setSettingsBundle(data);
      if (data.settings) setCfgForm(data.settings);
    } catch (err: any) {
      setError(err?.message || 'Unable to load system settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setError('');
    if (section === 'analytics') loadAnalytics();
    if (section === 'settings') loadSettings();
  }, [section, loadAnalytics, loadSettings]);

  const activePublicLink = analyticsData?.publicLinks?.find((l: any) =>
    leaderboardScope === 'overall'
      ? l.scope_type === 'overall'
      : l.scope_type === 'club' && String(l.club_id) === String(leaderboardClubId),
  );

  const handleGeneratePublicLink = async () => {
    setError('');
    try {
      await apiRequest('/admin/public-links/generate', {
        method: 'POST',
        body: {
          scopeType: leaderboardScope,
          clubId: leaderboardScope === 'club' ? Number(leaderboardClubId) : undefined,
        },
      });
      onNotifySuccess('Active public leaderboard link generated (previous link revoked).');
      await loadAnalytics();
    } catch (err: any) {
      setError(err?.message || 'Could not generate link.');
    }
  };

  const handleRevokePublicLink = async () => {
    setError('');
    try {
      await apiRequest('/admin/public-links/revoke', {
        method: 'POST',
        body: {
          scopeType: leaderboardScope,
          clubId: leaderboardScope === 'club' ? Number(leaderboardClubId) : undefined,
        },
      });
      onNotifySuccess('Public leaderboard link revoked immediately.');
      await loadAnalytics();
    } catch (err: any) {
      setError(err?.message || 'Could not revoke link.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest<{ settings: CollegeSettings }>('/admin/settings', {
        method: 'PATCH',
        body: cfgForm,
      });
      onSettingsUpdated(res.settings);
      onNotifySuccess('Settings saved successfully.');
      await loadSettings();
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings.');
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/admins', { method: 'POST', body: newAdminForm });
      setNewAdminForm({
        institutionalId: '',
        fullName: '',
        email: '',
        department: 'Administration',
        password: '',
      });
      onNotifySuccess('Admin account created.');
      await loadSettings();
    } catch (err: any) {
      setError(err?.message || 'Failed to create admin account.');
    }
  };

  const handleCreateBackup = async () => {
    setError('');
    try {
      await apiRequest('/admin/backups', {
        method: 'POST',
        body: { notes: backupNotes || 'Manual institutional backup' },
      });
      setBackupNotes('');
      onNotifySuccess('Manual database backup created and stored securely.');
      await loadSettings();
    } catch (err: any) {
      setError(err?.message || 'Manual backup failed.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    setError('');
    try {
      const res = await apiRequest<any>(`/admin/backups/${restoreTarget.id}/restore`, {
        method: 'POST',
      });
      setRestoreTarget(null);
      onNotifySuccess(
        `Database restored. Safety snapshot created: ${res.safetyBackup?.filename || 'saved'}.`,
      );
      await loadSettings();
    } catch (err: any) {
      setError(err?.message || 'Database restoration failed.');
    } finally {
      setRestoring(false);
    }
  };

  const handleApplyRetention = async () => {
    setError('');
    try {
      const res = await apiRequest<any>('/admin/retention/apply', { method: 'POST' });
      onNotifySuccess(
        `Retention policy applied (${res.retentionDays} days): cleared ${res.deletedNotifications} dismissed notification(s) and ${res.deletedExpiredSessions} expired session(s).`,
      );
      await loadSettings();
    } catch (err: any) {
      setError(err?.message || 'Failed to apply retention policy.');
    }
  };

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* 7.6 LEADERBOARD & ANALYTICS */}
      {section === 'analytics' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
                Institutional Telemetry · Rankings
              </div>
              <h1 className="mt-1 text-3xl sm:text-4xl font-display font-semibold tracking-tight text-ink">
                Leaderboard & Institutional Analytics
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Track monthly growth, On-campus vs Off-campus performance, two-club comparisons, exports, and public links.
              </p>
            </div>
            {analyticsData && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    exportAnalyticsExcel({
                      collegeName: settings.college_name,
                      dateRangeLabel: `${analyticsData.dateWindow.startIso} to ${analyticsData.dateWindow.endIso}`,
                      monthlyGrowth: analyticsData.monthlyGrowth,
                      categoryBreakdown: analyticsData.categoryBreakdown,
                      clubComparison: analyticsData.clubComparison,
                    })
                  }
                  className="ui-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono font-semibold rounded-xl whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportAnalyticsPDF({
                      collegeName: settings.college_name,
                      academicYear: settings.academic_year,
                      dateRangeLabel: `${analyticsData.dateWindow.startIso} to ${analyticsData.dateWindow.endIso}`,
                      monthlyGrowth: analyticsData.monthlyGrowth,
                      categoryBreakdown: analyticsData.categoryBreakdown,
                      clubComparison: analyticsData.clubComparison,
                    })
                  }
                  className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            )}
          </div>

          {/* Date Range Filter Bar */}
          <div className="ui-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex flex-wrap items-center gap-1 ui-tab-group">
              {[
                { id: '30d', label: 'Last 30 Days' },
                { id: '6m', label: 'Last 6 Months' },
                { id: 'academic_year', label: 'Current Academic Year' },
                { id: 'custom', label: 'Custom Range' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id as any)}
                  className={`ui-tab px-3 py-1.5 text-xs whitespace-nowrap ${
                    range === opt.id ? 'ui-tab-active' : 'ui-tab-inactive'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {range === 'custom' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="ui-input px-2.5 py-1.5 rounded-xl font-mono"
                />
                <span className="font-mono text-ink-muted">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="ui-input px-2.5 py-1.5 rounded-xl font-mono"
                />
              </div>
            )}
          </div>

          {loading && !analyticsData && (
            <div className="ui-surface rounded-2xl p-10 text-center text-sm font-mono text-ink-muted">
              Loading analytics...
            </div>
          )}

          {analyticsData && (
            <>
              {/* Charts Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. Monthly Achievement Growth */}
                <div className="ui-surface rounded-2xl p-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
                    01 · Growth Velocity
                  </div>
                  <h2 className="mt-1 text-lg font-display font-semibold text-ink">
                    Monthly Achievement Growth & Points Awarded
                  </h2>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={analyticsData.monthlyGrowth}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                        <XAxis dataKey="month" tick={chartAxisTick} stroke={chartColors.axis} />
                        <YAxis tick={chartAxisTick} stroke={chartColors.axis} />
                        <Tooltip
                          contentStyle={chartTooltipStyle}
                          labelStyle={{ color: chartColors.forest, fontFamily: '"JetBrains Mono", monospace' }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11, fontFamily: '"JetBrains Mono", monospace' }} />
                        <Line
                          type="monotone"
                          dataKey="pointsAwarded"
                          name="Points Awarded"
                          stroke={chartColors.forest}
                          strokeWidth={2.5}
                          dot={{ r: 3.5, fill: chartColors.forest }}
                        />
                        <Line
                          type="monotone"
                          dataKey="approvedCount"
                          name="Approved Count"
                          stroke={chartColors.walnut}
                          strokeWidth={2}
                          dot={{ r: 3.5, fill: chartColors.walnut }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 2. Student Participation Trends */}
                <div className="ui-surface rounded-2xl p-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
                    02 · Active Engagement
                  </div>
                  <h2 className="mt-1 text-lg font-display font-semibold text-ink">
                    Student Participation Trends (Unique Active Students / Month)
                  </h2>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsData.monthlyGrowth}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                        <XAxis dataKey="month" tick={chartAxisTick} stroke={chartColors.axis} />
                        <YAxis tick={chartAxisTick} stroke={chartColors.axis} allowDecimals={false} />
                        <Tooltip
                          contentStyle={chartTooltipStyle}
                          labelStyle={{ color: chartColors.forest, fontFamily: '"JetBrains Mono", monospace' }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11, fontFamily: '"JetBrains Mono", monospace' }} />
                        <Bar dataKey="uniqueStudents" name="Unique Students" fill={chartColors.forest} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="totalSubmissions" name="Total Submissions" fill={chartColors.walnut} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 3. On-campus vs Off-campus Performance */}
                <div className="ui-surface rounded-2xl p-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
                    03 · Category Split
                  </div>
                  <h2 className="mt-1 text-lg font-display font-semibold text-ink">
                    On-campus vs Off-campus Performance
                  </h2>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsData.categoryBreakdown}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                        <XAxis dataKey="category" tick={chartAxisTick} stroke={chartColors.axis} />
                        <YAxis tick={chartAxisTick} stroke={chartColors.axis} />
                        <Tooltip
                          contentStyle={chartTooltipStyle}
                          labelStyle={{ color: chartColors.forest, fontFamily: '"JetBrains Mono", monospace' }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11, fontFamily: '"JetBrains Mono", monospace' }} />
                        <Bar dataKey="totalPoints" name="Total Points" fill={chartColors.forest} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="approvedCount" name="Approved Achievements" fill={chartColors.gold} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 4. Two-Club Points Comparison (SRS 7.6: Exactly two clubs at a time) */}
                <div className="ui-surface rounded-2xl p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
                        04 · Head-to-Head
                      </div>
                      <h2 className="mt-1 text-lg font-display font-semibold text-ink">
                        Club-wise Points Comparison (2 Clubs)
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        aria-label="Compare Club A"
                        value={clubA}
                        onChange={(e) => setClubA(e.target.value)}
                        className="ui-input px-2.5 py-1 rounded-xl max-w-[145px] text-xs"
                      >
                        {analyticsData.clubs.map((c: any) => (
                          <option key={c.id} value={c.id} disabled={String(c.id) === clubB}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <span className="font-mono text-[10px] uppercase text-ink-muted">vs</span>
                      <select
                        aria-label="Compare Club B"
                        value={clubB}
                        onChange={(e) => setClubB(e.target.value)}
                        className="ui-input px-2.5 py-1 rounded-xl max-w-[145px] text-xs"
                      >
                        {analyticsData.clubs.map((c: any) => (
                          <option key={c.id} value={c.id} disabled={String(c.id) === clubA}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsData.clubComparison}>
                        <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                        <XAxis dataKey="clubName" tick={chartAxisTick} stroke={chartColors.axis} />
                        <YAxis tick={chartAxisTick} stroke={chartColors.axis} />
                        <Tooltip
                          contentStyle={chartTooltipStyle}
                          labelStyle={{ color: chartColors.forest, fontFamily: '"JetBrains Mono", monospace' }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11, fontFamily: '"JetBrains Mono", monospace' }} />
                        <Bar dataKey="onCampusPoints" name="On-campus Pts" fill={chartColors.walnut} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="offCampusPoints" name="Off-campus Pts" fill={chartColors.forest} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Live Leaderboards + Exports + Public Link Management (SRS 8) */}
              <div className="ui-surface rounded-2xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-1 ui-tab-group">
                      <button
                        type="button"
                        onClick={() => setLeaderboardScope('overall')}
                        className={`ui-tab px-3 py-1.5 text-xs whitespace-nowrap ${
                          leaderboardScope === 'overall' ? 'ui-tab-active' : 'ui-tab-inactive'
                        }`}
                      >
                        Overall College Leaderboard
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeaderboardScope('club')}
                        className={`ui-tab px-3 py-1.5 text-xs whitespace-nowrap ${
                          leaderboardScope === 'club' ? 'ui-tab-active' : 'ui-tab-inactive'
                        }`}
                      >
                        Club-wise Leaderboard
                      </button>
                    </div>
                    {leaderboardScope === 'club' && (
                      <select
                        value={leaderboardClubId}
                        onChange={(e) => setLeaderboardClubId(e.target.value)}
                        className="ui-input px-3 py-1.5 text-xs rounded-xl"
                      >
                        {analyticsData.clubs.map((c: any) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportLeaderboardCSV(
                          analyticsData.leaderboardRows as LeaderboardRow[],
                          `leaderboard_${leaderboardScope}.csv`,
                        )
                      }
                      className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-xl whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-accent" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportLeaderboardExcel(
                          analyticsData.leaderboardRows as LeaderboardRow[],
                          leaderboardScope === 'overall' ? 'Overall Leaderboard' : 'Club Leaderboard',
                          `leaderboard_${leaderboardScope}.xlsx`,
                        )
                      }
                      className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-xl whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
                      Export Excel
                    </button>
                  </div>
                </div>

                {/* Public Link Controls (1 active link per leaderboard: Copy, Revoke, Regenerate) */}
                <div className="ui-surface-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-mono font-semibold text-ink">
                      <Link2 className="w-4 h-4 text-accent" />
                      Public Leaderboard Access · No Login Required · Zero PII
                    </div>
                    {activePublicLink ? (
                      <div className="mt-1.5 text-xs font-mono text-accent truncate">
                        {`${window.location.origin}/?publicLeaderboard=${activePublicLink.token}`}
                      </div>
                    ) : (
                      <div className="mt-1 text-xs text-ink-muted">
                        No active public link for this leaderboard. Generate one to share live standings.
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activePublicLink ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/?publicLeaderboard=${activePublicLink.token}`;
                            navigator.clipboard?.writeText(url);
                            onNotifySuccess('Public leaderboard URL copied.');
                          }}
                          className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPublicLeaderboard(activePublicLink.token)}
                          className="ui-btn-accent-soft inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold rounded-lg whitespace-nowrap"
                        >
                          Open Live
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleGeneratePublicLink}
                          className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Regenerate
                        </button>
                        <button
                          type="button"
                          onClick={handleRevokePublicLink}
                          className="ui-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Revoke
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleGeneratePublicLink}
                        className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs rounded-xl whitespace-nowrap"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Generate Public Link
                      </button>
                    )}
                  </div>
                </div>

                <LeaderboardTable rows={analyticsData.leaderboardRows || []} showPodium={false} />
              </div>
            </>
          )}
        </div>
      )}

      {/* 7.7 SYSTEM & SECURITY SETTINGS (5 Modules) */}
      {section === 'settings' && (
        <div className="space-y-6">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
              Governance · Infrastructure
            </div>
            <h1 className="mt-1 text-3xl sm:text-4xl font-display font-semibold tracking-tight text-ink">
              System & Security Settings
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Configure college branding, administrator accounts, security governance, manual backups & restoration, and system formatting preferences.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 ui-tab-group w-fit">
            {[
              { id: 'college', label: 'College Configuration' },
              { id: 'admins', label: 'Admin Accounts' },
              { id: 'security', label: 'Security & Access' },
              { id: 'data', label: 'Data Management' },
              { id: 'preferences', label: 'System Preferences' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSettingsTab(t.id as any)}
                className={`ui-tab px-3.5 py-1.5 text-xs whitespace-nowrap ${
                  settingsTab === t.id ? 'ui-tab-active' : 'ui-tab-inactive'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* 1. College Configuration */}
          {settingsTab === 'college' && (
            <form
              onSubmit={handleSaveSettings}
              className="ui-surface rounded-2xl p-6 max-w-2xl space-y-4"
            >
              <h2 className="text-xl font-display font-semibold text-ink">
                College Configuration
              </h2>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  College Name
                </label>
                <input
                  required
                  value={cfgForm.college_name}
                  onChange={(e) => setCfgForm({ ...cfgForm, college_name: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  College Logo URL / Asset Path
                </label>
                <input
                  value={cfgForm.college_logo_url}
                  onChange={(e) => setCfgForm({ ...cfgForm, college_logo_url: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm font-mono rounded-xl"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  Academic Year
                </label>
                <input
                  required
                  value={cfgForm.academic_year}
                  onChange={(e) => setCfgForm({ ...cfgForm, academic_year: e.target.value })}
                  placeholder="2026-2027"
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm font-mono rounded-xl"
                />
              </div>
              <button
                type="submit"
                className="ui-btn-primary px-5 py-2.5 text-xs rounded-xl"
              >
                Save College Configuration
              </button>
            </form>
          )}

          {/* 2. Admin Account Management */}
          {settingsTab === 'admins' && settingsBundle && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateAdmin}
                className="ui-surface rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
              >
                <div className="md:col-span-3">
                  <h2 className="text-lg font-display font-semibold text-ink">
                    Create Administrator Account
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    All Admin accounts share equal institutional administrative permissions (no Primary/Super Admin tier).
                  </p>
                </div>
                <input
                  required
                  placeholder="Admin ID (e.g. ADM-003)"
                  value={newAdminForm.institutionalId}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, institutionalId: e.target.value })}
                  className="ui-input px-3 py-2 text-sm font-mono rounded-xl"
                />
                <input
                  required
                  placeholder="Full Name"
                  value={newAdminForm.fullName}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, fullName: e.target.value })}
                  className="ui-input px-3 py-2 text-sm rounded-xl"
                />
                <input
                  type="email"
                  required
                  placeholder="College Email"
                  value={newAdminForm.email}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, email: e.target.value })}
                  className="ui-input px-3 py-2 text-sm rounded-xl"
                />
                <input
                  placeholder="Department"
                  value={newAdminForm.department}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, department: e.target.value })}
                  className="ui-input px-3 py-2 text-sm rounded-xl"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Initial Password (min 8)"
                  value={newAdminForm.password}
                  onChange={(e) => setNewAdminForm({ ...newAdminForm, password: e.target.value })}
                  className="ui-input px-3 py-2 text-sm rounded-xl"
                />
                <button
                  type="submit"
                  className="ui-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs rounded-xl"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Create Admin
                </button>
              </form>

              <div className="ui-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="ui-table-head text-[11px] uppercase tracking-wider">
                        <th className="py-3.5 px-4">Admin</th>
                        <th className="py-3.5 px-4">Admin ID</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {settingsBundle.admins.map((a: any) => (
                        <tr key={a.id} className="ui-row-hover">
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-ink">{a.full_name}</div>
                            <div className="text-xs text-ink-muted">{a.email}</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-ink-secondary">{a.institutional_id}</td>
                          <td className="py-3.5 px-4">
                            <StatusText status={a.is_active === 1 ? 'Active' : 'Inactive'} />
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-3.5 text-xs font-mono">
                              <button
                                type="button"
                                onClick={() => setResetAdminTarget(a)}
                                className="ui-link text-accent font-semibold"
                              >
                                Reset PW
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiRequest(`/admin/admins/${a.id}/status`, {
                                      method: 'POST',
                                      body: { isActive: a.is_active !== 1 },
                                    });
                                    onNotifySuccess('Admin account status updated.');
                                    await loadSettings();
                                  } catch (err: any) {
                                    setError(err?.message || 'Status change failed.');
                                  }
                                }}
                                className="ui-link text-brown font-semibold"
                              >
                                {a.is_active === 1 ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiRequest(`/admin/admins/${a.id}`, { method: 'DELETE' });
                                    onNotifySuccess('Admin account deleted.');
                                    await loadSettings();
                                  } catch (err: any) {
                                    setError(err?.message || 'Delete failed.');
                                  }
                                }}
                                className="ui-link text-rose-700 dark:text-rose-400 font-semibold"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {resetAdminTarget && (
                <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        await apiRequest(`/admin/admins/${resetAdminTarget.id}/reset-password`, {
                          method: 'POST',
                          body: { newPassword: resetAdminPw },
                        });
                        setResetAdminTarget(null);
                        setResetAdminPw('');
                        onNotifySuccess('Admin password reset; active sessions invalidated.');
                      } catch (err: any) {
                        setError(err?.message || 'Reset failed.');
                      }
                    }}
                    className="ui-modal-card rounded-2xl max-w-md w-full p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-accent" />
                      <h3 className="text-xl font-display font-semibold text-ink">
                        Reset Password for {resetAdminTarget.full_name}
                      </h3>
                    </div>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={resetAdminPw}
                      onChange={(e) => setResetAdminPw(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      className="ui-input w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setResetAdminTarget(null)}
                        className="ui-btn-secondary px-4 py-2 text-xs font-mono rounded-lg"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="ui-btn-primary px-4 py-2 text-xs rounded-lg"
                      >
                        Confirm Reset
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* 3. Security & Access Control */}
          {settingsTab === 'security' && settingsBundle && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="ui-surface rounded-2xl p-5">
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold text-ink">
                    <Shield className="w-4 h-4 text-accent" />
                    Server-Side RBAC & Sessions
                  </div>
                  <p className="mt-2.5 text-xs text-ink-secondary leading-relaxed">
                    Every API route verifies an active database-backed Bearer session and enforces Student, Club Mentor, or Admin role boundaries server-side.
                  </p>
                  <div className="mt-3 pt-3 border-t border-subtle text-xs font-mono tabular-nums text-accent font-semibold">
                    Active Sessions: {settingsBundle.activeSessionsCount}
                  </div>
                </div>
                <div className="ui-surface rounded-2xl p-5">
                  <div className="font-mono text-xs font-semibold text-ink">
                    Credential & Login Hardening
                  </div>
                  <p className="mt-2.5 text-xs text-ink-secondary leading-relaxed">
                    Passwords use salted scrypt hashing with timing-safe verification. Login errors are generic to prevent account enumeration.
                  </p>
                </div>
                <div className="ui-surface rounded-2xl p-5">
                  <div className="font-mono text-xs font-semibold text-ink">
                    Session Invalidation
                  </div>
                  <p className="mt-2.5 text-xs text-ink-secondary leading-relaxed">
                    Account deactivation and password resets immediately revoke all existing sessions for the affected user.
                  </p>
                </div>
              </div>

              <div className="ui-surface rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-subtle bg-[var(--surface-subtle)]">
                  <h2 className="text-base font-display font-semibold text-ink">
                    Institutional Security & Operations Audit Log
                  </h2>
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-subtle text-xs">
                  {settingsBundle.recentAudits.map((au: any) => (
                    <div key={au.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 ui-row-hover">
                      <div>
                        <span className="font-mono font-semibold text-accent">{au.action}</span>{' '}
                        <span className="text-ink-muted">·</span>{' '}
                        <span className="text-ink-secondary">{au.details}</span>
                      </div>
                      <div className="font-mono tabular-nums text-ink-muted">
                        {au.actor_name} · {formatDateTime(au.created_at, settings)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. Data Management (Manual backups only, restoration with mandatory safety backup, export, retention) */}
          {settingsTab === 'data' && settingsBundle && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 ui-surface rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-accent" />
                    <h2 className="text-lg font-display font-semibold text-ink">
                      Manual Database Backup & Full Data Export
                    </h2>
                  </div>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Create on-demand verified snapshots stored on the server. Routine automatic scheduled backups are excluded by institutional specification.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      value={backupNotes}
                      onChange={(e) => setBackupNotes(e.target.value)}
                      placeholder="Optional snapshot note (e.g., End of Fall Semester)"
                      className="ui-input flex-1 px-3 py-2 text-xs rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={handleCreateBackup}
                      className="ui-btn-primary px-4 py-2 text-xs rounded-xl whitespace-nowrap"
                    >
                      Create Manual Backup
                    </button>
                  </div>
                  <div className="pt-3 border-t border-subtle">
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthenticatedFile('/admin/export-data', 'pw_ioi_ecosystem_export.json')
                      }
                      className="ui-link text-xs font-mono font-semibold text-accent"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Complete Institutional Data Export (JSON)
                    </button>
                  </div>
                </div>

                {/* Retention Policy */}
                <div className="lg:col-span-5 ui-surface rounded-2xl p-5 space-y-4">
                  <h2 className="text-lg font-display font-semibold text-ink">
                    Data Retention & Cleanup Policy
                  </h2>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Configure retention duration for dismissed notifications and expired sessions. Historical achievements, scores, and audit trails are always preserved.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={30}
                      max={3650}
                      value={cfgForm.retention_days ?? 365}
                      onChange={(e) =>
                        setCfgForm({ ...cfgForm, retention_days: Number(e.target.value) })
                      }
                      className="ui-input w-28 px-3 py-2 text-xs font-mono rounded-xl"
                    />
                    <span className="text-xs font-mono text-ink-muted">days</span>
                    <button
                      type="button"
                      onClick={handleSaveSettings}
                      className="ui-btn-secondary px-3 py-2 text-xs font-mono rounded-xl"
                    >
                      Save Policy
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyRetention}
                    className="ui-btn-accent-soft px-3.5 py-2 text-xs font-mono font-semibold rounded-xl"
                  >
                    Run Retention Cleanup Now
                  </button>
                </div>
              </div>

              {/* Stored Backups Table with Download & Manual Restoration */}
              <div className="ui-surface rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-subtle bg-[var(--surface-subtle)]">
                  <h2 className="text-base font-display font-semibold text-ink">
                    Secure Backup Storage ({settingsBundle.backups.length})
                  </h2>
                </div>
                {settingsBundle.backups.length === 0 ? (
                  <div className="p-8 text-center text-sm text-ink-muted">
                    No backups stored yet. Create a manual backup above.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="ui-table-head text-[11px] uppercase tracking-wider">
                          <th className="py-3.5 px-4">Snapshot File</th>
                          <th className="py-3.5 px-4">Type</th>
                          <th className="py-3.5 px-4">Created By</th>
                          <th className="py-3.5 px-4 text-right">Size</th>
                          <th className="py-3.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-subtle">
                        {settingsBundle.backups.map((b: any) => (
                          <tr key={b.id} className="ui-row-hover">
                            <td className="py-3.5 px-4">
                              <div className="font-mono font-semibold text-ink">{b.filename}</div>
                              <div className="text-ink-muted">
                                {b.notes} · {formatDateTime(b.created_at, settings)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-ink-secondary">
                              {b.backup_type === 'pre_restore_safety' ? 'Pre-restore Safety' : 'Manual'}
                            </td>
                            <td className="py-3.5 px-4 text-ink-secondary">{b.created_by_name}</td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-ink-secondary">
                              {Math.max(1, Math.round(b.size_bytes / 1024))} KB
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-3.5 font-mono">
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadAuthenticatedFile(
                                      `/admin/backups/${b.id}/download`,
                                      b.filename,
                                    )
                                  }
                                  className="ui-link text-accent font-semibold"
                                >
                                  Download
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRestoreTarget(b)}
                                  className="ui-link text-rose-700 dark:text-rose-400 font-semibold"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Restore
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <ConfirmModal
                open={Boolean(restoreTarget)}
                title="Confirm Manual Data Restoration"
                description={`Restore the database from "${restoreTarget?.filename}"? The server will automatically create a pre-restore safety backup before replacing current records.`}
                confirmLabel="Create Safety Backup & Restore"
                destructive
                loading={restoring}
                onConfirm={handleConfirmRestore}
                onCancel={() => setRestoreTarget(null)}
              />
            </div>
          )}

          {/* 5. System Preferences */}
          {settingsTab === 'preferences' && (
            <form
              onSubmit={handleSaveSettings}
              className="ui-surface rounded-2xl p-6 max-w-2xl space-y-4"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-accent" />
                <h2 className="text-xl font-display font-semibold text-ink">
                  System Preferences
                </h2>
              </div>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  Date Format
                </label>
                <select
                  value={cfgForm.date_format}
                  onChange={(e) => setCfgForm({ ...cfgForm, date_format: e.target.value as any })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 01/12/2026)</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 12/01/2026)</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-12-01)</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  Time Format
                </label>
                <select
                  value={cfgForm.time_format}
                  onChange={(e) => setCfgForm({ ...cfgForm, time_format: e.target.value as any })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                >
                  <option value="12h">12-hour clock (AM/PM)</option>
                  <option value="24h">24-hour clock</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  System Timezone
                </label>
                <select
                  value={cfgForm.timezone}
                  onChange={(e) => setCfgForm({ ...cfgForm, timezone: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST, UTC+5:30)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York (ET)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                  <option value="Europe/London">Europe/London (GMT/BST)</option>
                </select>
              </div>
              <button
                type="submit"
                className="ui-btn-primary px-5 py-2.5 text-xs rounded-xl"
              >
                Save Preferences
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
