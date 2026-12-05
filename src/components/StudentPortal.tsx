import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  KeyRound,
  LayoutDashboard,
  Plus,
  Trophy,
  User,
  XCircle,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../api';
import {
  AchievementItem,
  ActivityItem,
  ClubItem,
  CollegeSettings,
  LeaderboardRow,
  NotificationItem,
  PREDEFINED_AVATARS,
  UserProfile,
  formatDate,
  formatDateTime,
} from '../types';
import {
  AvatarView,
  ConfirmModal,
  ErrorBanner,
  LeaderboardTable,
  NotificationList,
  SkeletonRows,
  StatusText,
} from './CommonUI';

type StudentSection = 'dashboard' | 'achievements' | 'leaderboard' | 'profile';

interface StudentPortalProps {
  user: UserProfile;
  settings: CollegeSettings;
  activeSection: StudentSection;
  onNavigate: (section: StudentSection) => void;
  onUserUpdated: (user: UserProfile) => void;
  onNotifySuccess: (msg: string) => void;
}

export function StudentPortal({
  user,
  settings,
  activeSection,
  onNavigate,
  onUserUpdated,
  onNotifySuccess,
}: StudentPortalProps) {
  const [summary, setSummary] = useState({
    totalPoints: 0,
    overallRank: 0,
    totalRankedStudents: 0,
    approvedAchievements: 0,
    pendingRequests: 0,
  });
  const [latestActivities, setLatestActivities] = useState<ActivityItem[]>([]);
  const [allActivities, setAllActivities] = useState<ActivityItem[] | null>(null);
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [showSubmitForm, setShowSubmitForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AchievementItem | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState<'On-campus' | 'Off-campus'>('On-campus');
  const [formClubId, setFormClubId] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));

  const [boardType, setBoardType] = useState<'overall' | 'club'>('overall');
  const [boardClubId, setBoardClubId] = useState('');
  const [top10, setTop10] = useState<LeaderboardRow[]>([]);
  const [outsideTop10Self, setOutsideTop10Self] = useState<LeaderboardRow | null>(null);

  const [profileData, setProfileData] = useState<{
    performance: any;
    myClubs: ClubItem[];
    history: AchievementItem[];
  } | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<any>('/student/dashboard');
      setSummary(data.summary);
      setLatestActivities(data.latestActivities || []);
      setNotifications(data.notifications || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadClubs = useCallback(async () => {
    try {
      const data = await apiRequest<{ clubs: ClubItem[] }>('/student/clubs');
      setClubs(data.clubs || []);
      if (data.clubs?.length > 0 && !formClubId) {
        setFormClubId(String(data.clubs[0].id));
      }
      if (data.clubs?.length > 0 && !boardClubId) {
        setBoardClubId(String(data.clubs[0].id));
      }
    } catch {
      // surfaced in section loader
    }
  }, [formClubId, boardClubId]);

  const loadAchievements = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = statusFilter !== 'All' ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const data = await apiRequest<{ achievements: AchievementItem[] }>(`/student/achievements${query}`);
      setAchievements(data.achievements || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load achievements.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const loadLeaderboard = useCallback(async () => {
    if (boardType === 'club' && !boardClubId) return;
    setLoading(true);
    setError('');
    try {
      const q =
        boardType === 'club'
          ? `?type=club&clubId=${encodeURIComponent(boardClubId)}`
          : '?type=overall';
      const data = await apiRequest<{ top10: LeaderboardRow[]; outsideTop10Self: LeaderboardRow | null }>(
        `/student/leaderboard${q}`,
      );
      setTop10(data.top10 || []);
      setOutsideTop10Self(data.outsideTop10Self || null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [boardType, boardClubId]);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<any>('/student/profile');
      setProfileData({
        performance: data.performance,
        myClubs: data.myClubs || [],
        history: data.history || [],
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClubs();
  }, [loadClubs]);

  useEffect(() => {
    setError('');
    if (activeSection === 'dashboard') loadDashboard();
    else if (activeSection === 'achievements') loadAchievements();
    else if (activeSection === 'leaderboard') loadLeaderboard();
    else if (activeSection === 'profile') loadProfile();
  }, [activeSection, loadDashboard, loadAchievements, loadLeaderboard, loadProfile]);

  const handleOpenAllActivity = async () => {
    setShowAllActivity(true);
    try {
      const data = await apiRequest<{ activities: ActivityItem[] }>('/student/activities');
      setAllActivities(data.activities || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load full activity log.');
    }
  };

  const handleNotificationAction = async (
    action: 'read' | 'read-all' | 'dismiss' | 'clear-all',
    id?: number,
  ) => {
    try {
      if (action === 'read' && id) await apiRequest(`/notifications/${id}/read`, { method: 'POST' });
      if (action === 'read-all') await apiRequest('/notifications/read-all', { method: 'POST' });
      if (action === 'dismiss' && id) await apiRequest(`/notifications/${id}/dismiss`, { method: 'POST' });
      if (action === 'clear-all') await apiRequest('/notifications/clear-all', { method: 'POST' });
      const data = await apiRequest<{ notifications: NotificationItem[] }>('/notifications');
      setNotifications(data.notifications || []);
    } catch (err: any) {
      setError(err?.message || 'Could not update notifications.');
    }
  };

  const handleSubmitAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/student/achievements', {
        method: 'POST',
        body: {
          title: formTitle,
          description: formDescription,
          category: formCategory,
          clubId: Number(formClubId),
          achievementDate: formDate,
        },
      });
      setFormTitle('');
      setFormDescription('');
      setFormCategory('On-campus');
      setFormDate(new Date().toISOString().slice(0, 10));
      setShowSubmitForm(false);
      onNotifySuccess('Achievement submitted for mentor review.');
      await loadAchievements();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit achievement. Your form entries were preserved.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      await apiRequest(`/student/achievements/${cancelTarget.id}/cancel`, { method: 'POST' });
      setCancelTarget(null);
      onNotifySuccess('Pending achievement request cancelled.');
      await loadAchievements();
    } catch (err: any) {
      setError(err?.message || 'Could not cancel achievement.');
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  const handleSelectAvatar = async (avatarId: string) => {
    setSavingAvatar(true);
    setError('');
    try {
      await apiRequest('/student/profile/avatar', {
        method: 'PATCH',
        body: { avatarId },
      });
      onUserUpdated({ ...user, avatar_id: avatarId });
      onNotifySuccess('Profile avatar updated.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update avatar.');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPw !== confirmPw) {
      setError('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await apiRequest<{ token: string }>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: curPw, newPassword: newPw },
      });
      if (res.token) setAuthToken(res.token);
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
      onNotifySuccess('Password updated successfully. Other active sessions were signed out.');
    } catch (err: any) {
      setError(err?.message || 'Failed to change password.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            if (activeSection === 'dashboard') loadDashboard();
            if (activeSection === 'achievements') loadAchievements();
            if (activeSection === 'leaderboard') loadLeaderboard();
            if (activeSection === 'profile') loadProfile();
          }}
          onDismiss={() => setError('')}
        />
      )}

      {/* 5.1 STUDENT DASHBOARD */}
      {activeSection === 'dashboard' && (
        <div className="space-y-6">
          {/* Hero Summary Banner */}
          <div className="ui-hero rounded-2xl p-7 lg:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full ui-hero-glow" />
            <div className="relative z-10 min-w-0">
              <div className="text-xs font-medium text-accent flex flex-wrap items-center gap-2">
                <span>Student Standing</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{user.institutional_id}</span>
              </div>
              <h1 className="mt-2 text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                {user.full_name}
              </h1>
              <p className="mt-2 text-sm text-ink-secondary max-w-lg leading-relaxed">
                Track approved performance points, monitor pending club reviews, and log on-campus or off-campus achievements.
              </p>
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('achievements');
                    setShowSubmitForm(true);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs rounded-xl ui-btn-primary whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Submit Achievement
                </button>
              </div>
            </div>

            <div className="relative z-10 flex items-end gap-8 shrink-0 border-t md:border-t-0 md:border-l border-subtle pt-5 md:pt-0 md:pl-8">
              <div>
                <div className="text-xs font-medium text-ink-muted">Total Points</div>
                <div className="mt-1 text-4xl sm:text-5xl font-display font-extrabold font-mono tabular-nums text-accent">
                  {summary.totalPoints}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-ink-muted">College Rank</div>
                <div className="mt-1 text-3xl sm:text-4xl font-display font-extrabold font-mono tabular-nums text-ink">
                  #{summary.overallRank || '—'}
                </div>
                <div className="mt-0.5 text-xs font-mono text-ink-muted">
                  of {summary.totalRankedStudents}
                </div>
              </div>
            </div>
          </div>

          {/* Secondary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="ui-surface rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-ink">Approved Achievements</div>
                <div className="mt-0.5 text-xs text-ink-muted">Verified by club mentors</div>
              </div>
              <div className="text-3xl font-display font-extrabold font-mono tabular-nums text-accent">
                {summary.approvedAchievements}
              </div>
            </div>
            <div className="ui-surface rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-ink">Pending Requests</div>
                <div className="mt-0.5 text-xs text-ink-muted">Awaiting mentor decision</div>
              </div>
              <div className="text-3xl font-display font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-300">
                {summary.pendingRequests}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Latest Five Activities + View All Activity */}
            <div className="lg:col-span-7 ui-surface rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-subtle flex items-center justify-between gap-4">
                <h2 className="text-sm font-display font-bold text-ink">
                  {showAllActivity ? 'All Activity' : 'Latest Five Activities'}
                </h2>
                {showAllActivity ? (
                  <button
                    type="button"
                    onClick={() => setShowAllActivity(false)}
                    className="ui-link text-xs font-semibold text-accent whitespace-nowrap"
                  >
                    Show Latest 5
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenAllActivity}
                    className="ui-link text-xs font-semibold text-accent whitespace-nowrap"
                  >
                    View All Activity
                  </button>
                )}
              </div>

              {loading && latestActivities.length === 0 ? (
                <SkeletonRows rows={4} />
              ) : (showAllActivity ? allActivities || [] : latestActivities).length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-ink-muted">
                  No recorded activities yet.
                </div>
              ) : (
                <ul className="divide-y divide-subtle">
                  {(showAllActivity ? allActivities || [] : latestActivities).map((act) => (
                    <li key={act.id} className="px-5 py-4 ui-row-hover">
                      <div className="text-sm text-ink">{act.summary}</div>
                      <div className="mt-1 text-xs text-ink-muted flex flex-wrap items-center gap-2">
                        <span>{act.actor_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDateTime(act.created_at, settings)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Dedicated Notification Section */}
            <div className="lg:col-span-5">
              <NotificationList
                notifications={notifications}
                settings={settings}
                onMarkRead={(id) => handleNotificationAction('read', id)}
                onMarkAllRead={() => handleNotificationAction('read-all')}
                onDismiss={(id) => handleNotificationAction('dismiss', id)}
                onClearAll={() => handleNotificationAction('clear-all')}
                compact
              />
            </div>
          </div>
        </div>
      )}

      {/* 5.2 STUDENT ACHIEVEMENTS */}
      {activeSection === 'achievements' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                Achievements
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Submit campus or external accomplishments under any college club · On-campus max 20 pts · Off-campus max 50 pts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSubmitForm((v) => !v)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs rounded-xl ui-btn-primary whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showSubmitForm ? 'Close Form' : 'New Achievement'}
            </button>
          </div>

          {showSubmitForm && (
            <form
              onSubmit={handleSubmitAchievement}
              className="ui-surface ui-view-enter rounded-2xl p-6 space-y-5"
            >
              <div>
                <h2 className="text-base font-display font-bold text-ink">
                  Submit Achievement Request
                </h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  All fields are mandatory. Supporting document uploads are excluded. You do not need to be a club member to submit under a club.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="ach-title" className="block text-xs font-medium text-ink-secondary">
                    Achievement Title
                  </label>
                  <input
                    id="ach-title"
                    type="text"
                    required
                    maxLength={180}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g., National Robotics Challenge Finalist"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>

                <div>
                  <label htmlFor="ach-category" className="block text-xs font-medium text-ink-secondary">
                    Category
                  </label>
                  <select
                    id="ach-category"
                    required
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as 'On-campus' | 'Off-campus')}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                  >
                    <option value="On-campus">On-campus (Maximum 20 points)</option>
                    <option value="Off-campus">Off-campus (Maximum 50 points)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="ach-club" className="block text-xs font-medium text-ink-secondary">
                    Related Club
                  </label>
                  <select
                    id="ach-club"
                    required
                    value={formClubId}
                    onChange={(e) => setFormClubId(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                  >
                    <option value="" disabled>
                      Select an institutional club
                    </option>
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ach-date" className="block text-xs font-medium text-ink-secondary">
                    Achievement Date
                  </label>
                  <input
                    id="ach-date"
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="ach-desc" className="block text-xs font-medium text-ink-secondary">
                    Description
                  </label>
                  <textarea
                    id="ach-desc"
                    required
                    rows={3}
                    maxLength={1500}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Describe your achievement, role, impact, and event details..."
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitForm(false)}
                  className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-xs rounded-xl ui-btn-primary"
                >
                  {submitting ? 'Submitting...' : 'Submit for Review'}
                </button>
              </div>
            </form>
          )}

          {/* Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex flex-wrap items-center gap-1 ui-tab-group">
              {['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`ui-tab px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    statusFilter === st ? 'ui-tab-active' : 'ui-tab-inactive'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="text-xs font-mono tabular-nums text-ink-muted">
              {achievements.length} record{achievements.length === 1 ? '' : 's'}
            </div>
          </div>

          {/* Achievements List */}
          <div className="ui-surface rounded-2xl overflow-hidden divide-y divide-subtle">
            {loading ? (
              <SkeletonRows rows={4} />
            ) : achievements.length === 0 ? (
              <div className="p-10 text-center text-sm text-ink-muted">
                No achievements match this filter.
              </div>
            ) : (
              achievements.map((ach) => (
                <div
                  key={ach.id}
                  className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4 ui-row-hover"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <StatusText status={ach.status} />
                      <span aria-hidden="true">·</span>
                      <span>{ach.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-ink-secondary font-medium">{ach.club_name_snapshot}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Achieved {formatDate(ach.achievement_date, settings)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Submitted {formatDate(ach.submission_date, settings)}
                      </span>
                    </div>

                    <h3 className="mt-1.5 text-base font-display font-bold text-ink">
                      {ach.title}
                    </h3>
                    <p className="mt-1 text-sm text-ink-secondary leading-relaxed">{ach.description}</p>

                    {ach.status === 'Approved' && ach.reviewed_by_name_snapshot && (
                      <div className="mt-2 text-xs text-accent font-medium">
                        Approved by {ach.reviewed_by_name_snapshot} ·{' '}
                        <span className="font-mono tabular-nums">{formatDateTime(ach.reviewed_at, settings)}</span>
                      </div>
                    )}

                    {ach.status === 'Rejected' && (
                      <div className="mt-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-500/35 rounded-xl px-3.5 py-2.5">
                        <span className="font-semibold text-rose-700 dark:text-rose-300">Rejection Feedback: </span>
                        {ach.rejection_reason || 'No additional feedback provided by reviewer.'}{' '}
                        <span className="text-ink-muted">
                          (Rejected requests cannot be edited or resubmitted; submit a new request if eligible.)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex md:flex-col items-end justify-between gap-2 shrink-0">
                    {ach.status === 'Approved' && (
                      <div className="text-right">
                        <div className="text-xs text-ink-muted">Awarded</div>
                        <div className="text-lg font-mono tabular-nums font-bold text-accent">
                          +{ach.score} pts
                        </div>
                      </div>
                    )}

                    {ach.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(ach)}
                        className="ui-btn-danger inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Request
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <ConfirmModal
            open={Boolean(cancelTarget)}
            title="Cancel Pending Request?"
            description={`Are you sure you want to cancel "${cancelTarget?.title}"? Cancelled records remain in your achievement history and cannot be undone.`}
            confirmLabel="Yes, Cancel Request"
            destructive
            loading={cancelling}
            onConfirm={handleConfirmCancel}
            onCancel={() => setCancelTarget(null)}
          />
        </div>
      )}

      {/* 5.3 STUDENT LEADERBOARD */}
      {activeSection === 'leaderboard' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
              Leaderboard
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Live Top 10 standings across the college and individual clubs. Rankings reflect approved achievement points only.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-1 ui-tab-group">
              <button
                type="button"
                onClick={() => setBoardType('overall')}
                className={`ui-tab px-4 py-1.5 text-xs font-medium whitespace-nowrap ${
                  boardType === 'overall' ? 'ui-tab-active' : 'ui-tab-inactive'
                }`}
              >
                Overall College Leaderboard
              </button>
              <button
                type="button"
                onClick={() => setBoardType('club')}
                className={`ui-tab px-4 py-1.5 text-xs font-medium whitespace-nowrap ${
                  boardType === 'club' ? 'ui-tab-active' : 'ui-tab-inactive'
                }`}
              >
                Club-wise Leaderboard
              </button>
            </div>

            {boardType === 'club' && (
              <select
                aria-label="Select Club"
                value={boardClubId}
                onChange={(e) => setBoardClubId(e.target.value)}
                className="px-3.5 py-2 text-sm rounded-xl ui-input"
              >
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {loading ? (
            <div className="ui-surface rounded-2xl overflow-hidden">
              <SkeletonRows rows={6} />
            </div>
          ) : (
            <LeaderboardTable rows={top10} outsideTop10Self={outsideTop10Self} />
          )}
        </div>
      )}

      {/* 5.4 STUDENT MY PROFILE */}
      {activeSection === 'profile' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
              My Profile
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Institutional record, predefined avatar selection, password security, clubs, and complete achievement history.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              <div className="ui-surface rounded-2xl p-6">
                <div className="flex items-start gap-5">
                  <AvatarView avatarId={user.avatar_id} name={user.full_name} size="xl" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xl font-display font-extrabold text-ink">{user.full_name}</h2>
                    <div className="mt-1 text-sm font-mono font-semibold text-accent">{user.institutional_id}</div>
                    <div className="mt-0.5 text-sm text-ink-secondary">{user.email}</div>
                    <div className="mt-2 text-xs text-ink-muted flex flex-wrap gap-2">
                      <span>{user.department || 'School of Technology'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Batch {user.batch_year || '2025-2029'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Read-only academic record</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-5 border-t border-subtle">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-ink-secondary">
                      Select Predefined Profile Avatar
                    </div>
                    <span className="text-[11px] font-mono text-ink-muted">
                      {PREDEFINED_AVATARS.length} presets
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-5 sm:grid-cols-6 gap-2.5">
                    {PREDEFINED_AVATARS.map((av) => {
                      const active = user.avatar_id === av.id;
                      return (
                        <button
                          key={av.id}
                          type="button"
                          disabled={savingAvatar}
                          onClick={() => handleSelectAvatar(av.id)}
                          title={av.label}
                          aria-label={`Select ${av.label} avatar`}
                          aria-pressed={active}
                          className={`group p-1.5 rounded-2xl border transition-all duration-200 flex flex-col items-center justify-center active:scale-95 ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/40 shadow-[0_0_16px_-4px_var(--glow-forest)]'
                              : 'border-subtle hover:border-[var(--accent-border)] hover:-translate-y-0.5 ui-surface-subtle'
                          }`}
                        >
                          <div className="transition-transform duration-200 group-hover:scale-105">
                            <AvatarView avatarId={av.id} name={av.label} size="md" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {profileData?.performance && (
                <div className="ui-surface rounded-2xl p-6">
                  <h3 className="text-sm font-display font-bold text-ink">
                    Overall Performance Summary
                  </h3>
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <div className="text-xs text-ink-muted">Total Points</div>
                      <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-accent">
                        {profileData.performance.totalPoints}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">College Rank</div>
                      <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-ink">
                        #{profileData.performance.overallRank}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">On-campus</div>
                      <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-ink">
                        {profileData.performance.onCampusPoints}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">Off-campus</div>
                      <div className="mt-1 text-2xl font-mono tabular-nums font-bold text-ink">
                        {profileData.performance.offCampusPoints}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 pt-4 border-t border-subtle text-xs font-mono tabular-nums text-ink-muted flex flex-wrap gap-3">
                    <span>Approved: {profileData.performance.approvedCount}</span>
                    <span aria-hidden="true">·</span>
                    <span>Pending: {profileData.performance.pendingCount}</span>
                    <span aria-hidden="true">·</span>
                    <span>Rejected: {profileData.performance.rejectedCount}</span>
                    <span aria-hidden="true">·</span>
                    <span>Cancelled: {profileData.performance.cancelledCount}</span>
                  </div>
                </div>
              )}

              <div className="ui-surface rounded-2xl p-6">
                <h3 className="text-sm font-display font-bold text-ink">My Clubs</h3>
                {!profileData || profileData.myClubs.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-muted">
                    You are not currently listed as an active member of any club. You can still submit achievements under any active college club.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-subtle">
                    {profileData.myClubs.map((c) => (
                      <li key={c.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-medium text-ink">{c.name}</div>
                          <div className="text-xs text-ink-muted">{c.category}</div>
                        </div>
                        <div className="text-xs font-mono tabular-nums text-accent">
                          Joined {formatDate(c.joined_at, settings)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <form
                onSubmit={handleChangePassword}
                className="ui-surface rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-display font-bold text-ink">Change Password</h3>
                </div>
                <p className="text-xs text-ink-secondary">
                  Verify your current password before setting a new one (minimum 8 characters).
                </p>

                <div>
                  <label htmlFor="st-cur-pw" className="block text-xs font-medium text-ink-secondary">
                    Current Password
                  </label>
                  <input
                    id="st-cur-pw"
                    type="password"
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl ui-input"
                  />
                </div>
                <div>
                  <label htmlFor="st-new-pw" className="block text-xs font-medium text-ink-secondary">
                    New Password
                  </label>
                  <input
                    id="st-new-pw"
                    type="password"
                    required
                    minLength={8}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl ui-input"
                  />
                </div>
                <div>
                  <label htmlFor="st-conf-pw" className="block text-xs font-medium text-ink-secondary">
                    Confirm New Password
                  </label>
                  <input
                    id="st-conf-pw"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl ui-input"
                  />
                </div>

                <button
                  type="submit"
                  disabled={pwSaving}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs rounded-xl ui-btn-primary"
                >
                  <Check className="w-4 h-4" />
                  {pwSaving ? 'Updating Password...' : 'Update Password'}
                </button>
              </form>
            </div>
          </div>

          <div className="ui-surface rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-subtle">
              <h3 className="text-sm font-display font-bold text-ink">
                Complete Achievement History
              </h3>
            </div>
            {!profileData || profileData.history.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">No achievement history found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="ui-table-head text-xs font-medium">
                      <th className="py-3 px-4">Achievement</th>
                      <th className="py-3 px-4">Club</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Achieved</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {profileData.history.map((h) => (
                      <tr key={h.id} className="ui-row-hover">
                        <td className="py-3.5 px-4 font-medium text-ink">{h.title}</td>
                        <td className="py-3.5 px-4 text-ink-secondary">{h.club_name_snapshot}</td>
                        <td className="py-3.5 px-4 text-ink-secondary">{h.category}</td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-ink-secondary">
                          {formatDate(h.achievement_date, settings)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={h.status} />
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-accent">
                          {h.status === 'Approved' ? `+${h.score} pts` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export const STUDENT_NAV_ITEMS: Array<{
  id: StudentSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'profile', label: 'My Profile', icon: User },
];
