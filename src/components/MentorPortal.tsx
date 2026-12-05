import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  RefreshCw,
  Search,
  Trophy,
  Upload,
  User,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../api';
import {
  AchievementItem,
  ClubItem,
  CollegeSettings,
  LeaderboardRow,
  NotificationItem,
  UserProfile,
  formatDate,
  formatDateTime,
} from '../types';
import { extractIdentifiersFromRows, parseSpreadsheetFile } from '../utils/spreadsheet';
import {
  ConfirmModal,
  ErrorBanner,
  LeaderboardTable,
  NotificationList,
  SkeletonRows,
  StatusText,
} from './CommonUI';

type MentorSection = 'dashboard' | 'review' | 'members' | 'leaderboard' | 'profile';

interface MentorPortalProps {
  user: UserProfile;
  settings: CollegeSettings;
  activeSection: MentorSection;
  onNavigate: (section: MentorSection) => void;
  onOpenPublicLeaderboard: (token: string) => void;
  onNotifySuccess: (msg: string) => void;
}

export function MentorPortal({
  user,
  settings,
  activeSection,
  onNavigate,
  onOpenPublicLeaderboard,
  onNotifySuccess,
}: MentorPortalProps) {
  const [totalPending, setTotalPending] = useState(0);
  const [assignedClubs, setAssignedClubs] = useState<ClubItem[]>([]);
  const [latestDecisions, setLatestDecisions] = useState<AchievementItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [reviews, setReviews] = useState<AchievementItem[]>([]);
  const [reviewsTotal, setReviewsTotal] = useState(0);
  const [reviewLimit, setReviewLimit] = useState(5);
  const [filterStatus, setFilterStatus] = useState('Pending');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterClubId, setFilterClubId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [decisionTarget, setDecisionTarget] = useState<{
    achievement: AchievementItem;
    mode: 'Approved' | 'Rejected';
  } | null>(null);
  const [scoreInput, setScoreInput] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [decisionSubmitting, setDecisionSubmitting] = useState(false);

  const [selectedClubId, setSelectedClubId] = useState<string>('');
  const [members, setMembers] = useState<any[]>([]);
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [singleStudentId, setSingleStudentId] = useState('');
  const [removeTarget, setRemoveTarget] = useState<any | null>(null);

  const [bulkAction, setBulkAction] = useState<'add' | 'remove'>('add');
  const [bulkText, setBulkText] = useState('');
  const [bulkPreview, setBulkPreview] = useState<string[] | null>(null);
  const [bulkResult, setBulkResult] = useState<{
    succeeded: Array<{ identifier: string; studentName: string; pwId: string }>;
    failed: Array<{ identifier: string; reason: string }>;
  } | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);

  const [boardType, setBoardType] = useState<'overall' | 'club'>('overall');
  const [boardClubId, setBoardClubId] = useState('');
  const [boardRows, setBoardRows] = useState<LeaderboardRow[]>([]);
  const [publicLinkToken, setPublicLinkToken] = useState<string | null>(null);

  const [profileClubs, setProfileClubs] = useState<ClubItem[]>([]);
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
      const [dash, notif] = await Promise.all([
        apiRequest<any>('/mentor/dashboard'),
        apiRequest<{ notifications: NotificationItem[] }>('/notifications'),
      ]);
      setTotalPending(dash.totalPending || 0);
      setAssignedClubs(dash.assignedClubs || []);
      setLatestDecisions(dash.latestDecisions || []);
      setNotifications(notif.notifications || []);
      if (dash.assignedClubs?.length > 0) {
        if (!selectedClubId) setSelectedClubId(String(dash.assignedClubs[0].id));
        if (!boardClubId) setBoardClubId(String(dash.assignedClubs[0].id));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load mentor dashboard.');
    } finally {
      setLoading(false);
    }
  }, [selectedClubId, boardClubId]);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set('status', filterStatus);
      if (filterCategory) params.set('category', filterCategory);
      if (filterDate) params.set('submissionDate', filterDate);
      if (filterClubId) params.set('clubId', filterClubId);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      params.set('sort', sortOrder);
      params.set('limit', String(reviewLimit));
      params.set('offset', '0');

      const data = await apiRequest<{ achievements: AchievementItem[]; total: number }>(
        `/mentor/achievements?${params.toString()}`,
      );
      setReviews(data.achievements || []);
      setReviewsTotal(data.total || 0);
    } catch (err: any) {
      setError(err?.message || 'Unable to load achievement review queue.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterCategory, filterDate, filterClubId, searchQuery, sortOrder, reviewLimit]);

  const loadMembers = useCallback(async () => {
    if (!selectedClubId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ members: any[]; availableStudents: any[] }>(
        `/mentor/clubs/${selectedClubId}/members`,
      );
      setMembers(data.members || []);
      setAvailableStudents(data.availableStudents || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load club members.');
    } finally {
      setLoading(false);
    }
  }, [selectedClubId]);

  const loadLeaderboard = useCallback(async () => {
    if (boardType === 'club' && !boardClubId) return;
    setLoading(true);
    setError('');
    try {
      const q =
        boardType === 'club'
          ? `?type=club&clubId=${encodeURIComponent(boardClubId)}`
          : '?type=overall';
      const data = await apiRequest<{ rows: LeaderboardRow[]; publicLinkToken: string | null }>(
        `/mentor/leaderboard${q}`,
      );
      setBoardRows(data.rows || []);
      setPublicLinkToken(data.publicLinkToken || null);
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
      const data = await apiRequest<{ assignedClubs: ClubItem[] }>('/mentor/profile');
      setProfileClubs(data.assignedClubs || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load mentor profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    setError('');
    if (activeSection === 'dashboard') loadDashboard();
    else if (activeSection === 'review') loadReviews();
    else if (activeSection === 'members') loadMembers();
    else if (activeSection === 'leaderboard') loadLeaderboard();
    else if (activeSection === 'profile') loadProfile();
  }, [activeSection, loadDashboard, loadReviews, loadMembers, loadLeaderboard, loadProfile]);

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
      setError(err?.message || 'Failed to update notifications.');
    }
  };

  const handleSubmitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget || decisionSubmitting) return;
    setError('');
    setDecisionSubmitting(true);
    try {
      await apiRequest(`/mentor/achievements/${decisionTarget.achievement.id}/decision`, {
        method: 'POST',
        body: {
          decision: decisionTarget.mode,
          score: decisionTarget.mode === 'Approved' ? Number(scoreInput) : undefined,
          rejectionReason: decisionTarget.mode === 'Rejected' ? rejectReason : undefined,
        },
      });
      setDecisionTarget(null);
      setScoreInput('');
      setRejectReason('');
      onNotifySuccess(
        decisionTarget.mode === 'Approved'
          ? 'Achievement approved and points awarded.'
          : 'Achievement rejected and student notified.',
      );
      await Promise.all([loadReviews(), loadDashboard()]);
    } catch (err: any) {
      setError(err?.message || 'Unable to record decision.');
    } finally {
      setDecisionSubmitting(false);
    }
  };

  const handleAddSingleMember = async () => {
    if (!selectedClubId || !singleStudentId) return;
    setError('');
    try {
      const student = availableStudents.find((s) => String(s.id) === singleStudentId);
      if (!student) return;
      const res = await apiRequest<any>(`/mentor/clubs/${selectedClubId}/members/bulk`, {
        method: 'POST',
        body: { action: 'add', identifiers: [student.institutional_id] },
      });
      if (res.failed?.length > 0) {
        setError(res.failed[0].reason);
      } else {
        setSingleStudentId('');
        onNotifySuccess(`${student.full_name} added to club.`);
        await loadMembers();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to add member.');
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!selectedClubId || !removeTarget) return;
    setError('');
    try {
      await apiRequest(`/mentor/clubs/${selectedClubId}/members/bulk`, {
        method: 'POST',
        body: { action: 'remove', identifiers: [removeTarget.institutional_id] },
      });
      onNotifySuccess(`${removeTarget.full_name} removed. Historical points remain preserved.`);
      setRemoveTarget(null);
      await loadMembers();
    } catch (err: any) {
      setError(err?.message || 'Failed to remove member.');
    }
  };

  const handleBulkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const rows = await parseSpreadsheetFile(file);
      const ids = extractIdentifiersFromRows(rows);
      if (ids.length === 0) {
        setError('No valid PW IDs or college emails were detected in the uploaded spreadsheet.');
        return;
      }
      setBulkPreview(ids);
      setBulkResult(null);
    } catch {
      setError('Could not read the uploaded CSV/XLSX file.');
    }
    e.target.value = '';
  };

  const handlePrepareBulkText = () => {
    const ids = bulkText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length === 0) {
      setError('Enter at least one PW ID or college email to preview.');
      return;
    }
    setBulkPreview(ids);
    setBulkResult(null);
  };

  const executeBulkMembership = async (identifiers: string[]) => {
    if (!selectedClubId || identifiers.length === 0) return;
    setBulkRunning(true);
    setError('');
    try {
      const res = await apiRequest<any>(`/mentor/clubs/${selectedClubId}/members/bulk`, {
        method: 'POST',
        body: { action: bulkAction, identifiers },
      });
      setBulkResult(res);
      setBulkPreview(null);
      setBulkText('');
      if (res.succeeded?.length > 0) {
        onNotifySuccess(
          `${bulkAction === 'add' ? 'Added' : 'Removed'} ${res.succeeded.length} student(s).`,
        );
        await loadMembers();
      }
    } catch (err: any) {
      setError(err?.message || 'Bulk operation failed.');
    } finally {
      setBulkRunning(false);
    }
  };

  const handleCopyPublicLink = () => {
    if (!publicLinkToken) return;
    const url = `${window.location.origin}/?publicLeaderboard=${encodeURIComponent(publicLinkToken)}`;
    navigator.clipboard?.writeText(url);
    onNotifySuccess('Public leaderboard link copied to clipboard.');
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
      onNotifySuccess('Password updated successfully.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  const formattedPending = String(totalPending).padStart(2, '0');

  return (
    <div className="space-y-6">
      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            if (activeSection === 'dashboard') loadDashboard();
            if (activeSection === 'review') loadReviews();
            if (activeSection === 'members') loadMembers();
            if (activeSection === 'leaderboard') loadLeaderboard();
            if (activeSection === 'profile') loadProfile();
          }}
          onDismiss={() => setError('')}
        />
      )}

      {/* 6.1 MENTOR DASHBOARD */}
      {activeSection === 'dashboard' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 space-y-6">
            {/* Hero Priority Banner */}
            <div className="ui-hero rounded-2xl p-7 lg:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="pointer-events-none absolute -top-24 -right-12 w-72 h-72 rounded-full ui-hero-glow" />
              <div className="relative z-10 max-w-md">
                <div className="text-xs font-semibold text-accent">Priority Queue</div>
                <h1 className="mt-1.5 text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                  Pending Review
                </h1>
                <p className="mt-2.5 text-sm text-ink-secondary leading-relaxed">
                  Shared club decisions are finalized on a first-to-record basis. Verify achievement category caps before approving scores.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('review')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs rounded-xl ui-btn-primary whitespace-nowrap"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    Process Queue ({formattedPending})
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('members')}
                    className="ui-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap"
                  >
                    <Users className="w-4 h-4 text-accent" />
                    Manage Members
                  </button>
                </div>
              </div>

              <div className="relative z-10 text-left sm:text-right shrink-0 border-t sm:border-t-0 sm:border-l border-subtle pt-4 sm:pt-0 sm:pl-8">
                <div className="text-xs font-medium text-ink-muted">Awaiting Decision</div>
                <div className="font-display font-extrabold text-5xl lg:text-6xl font-mono tabular-nums text-accent leading-none mt-1.5">
                  {formattedPending}
                </div>
              </div>
            </div>

            {/* Assigned Clubs + Latest Three Decisions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <div className="pb-2.5 mb-3.5 border-b border-subtle flex items-center justify-between">
                  <span className="text-sm font-display font-bold text-ink">Assigned Clubs</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('members')}
                    className="ui-link text-xs font-semibold text-accent"
                  >
                    Manage All
                  </button>
                </div>
                {assignedClubs.length === 0 ? (
                  <div className="ui-surface rounded-2xl p-5 text-sm text-ink-muted">
                    No clubs currently assigned.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {assignedClubs.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setFilterClubId(String(c.id));
                          setFilterStatus('Pending');
                          onNavigate('review');
                        }}
                        className="ui-surface-interactive w-full text-left rounded-xl px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-ink truncate">{c.name}</div>
                          <div className="mt-0.5 text-xs text-ink-muted font-mono">
                            {String(c.memberCount ?? 0).padStart(2, '0')} Active Members · {c.category}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-bold text-accent shrink-0">
                          {c.pendingCount} pending
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="pb-2.5 mb-3.5 border-b border-subtle flex items-center justify-between">
                  <span className="text-sm font-display font-bold text-ink">Latest Three Decisions</span>
                </div>
                {latestDecisions.length === 0 ? (
                  <div className="ui-surface rounded-2xl p-5 text-sm text-ink-muted">
                    No recent approval or rejection decisions recorded.
                  </div>
                ) : (
                  <div className="ui-surface rounded-2xl overflow-hidden divide-y divide-subtle">
                    {latestDecisions.map((d) => (
                      <div key={d.id} className="p-4 ui-row-hover">
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-sm font-medium text-ink leading-snug">{d.title}</div>
                          <span
                            className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                              d.status === 'Approved'
                                ? 'text-accent'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {d.status === 'Approved' ? `+${d.score} pts` : 'Rejected'}
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs text-ink-muted flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-ink-secondary">
                            {d.student_name} (<span className="font-mono">{d.student_pw_id}</span>)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{d.club_name_snapshot}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Notification Stream Rail */}
          <div className="xl:col-span-4 space-y-4">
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
      )}

      {/* 6.2 ACHIEVEMENT REVIEW */}
      {activeSection === 'review' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
              Achievement Review
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Review submissions for your assigned clubs · Approval requires a whole-number score (On-campus 0–20 · Off-campus 0–50).
            </p>
          </div>

          <div className="ui-surface rounded-2xl p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
            <div className="md:col-span-2 relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setReviewLimit(5);
                }}
                placeholder="Search student name or PW ID..."
                className="w-full pl-10 pr-3 py-2 text-sm rounded-xl ui-input"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setReviewLimit(5);
              }}
              className="px-3 py-2 text-sm rounded-xl ui-input"
            >
              <option value="">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              aria-label="Filter by category"
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value);
                setReviewLimit(5);
              }}
              className="px-3 py-2 text-sm rounded-xl ui-input"
            >
              <option value="">All Categories</option>
              <option value="On-campus">On-campus</option>
              <option value="Off-campus">Off-campus</option>
            </select>

            <input
              type="date"
              aria-label="Filter by submission date"
              value={filterDate}
              onChange={(e) => {
                setFilterDate(e.target.value);
                setReviewLimit(5);
              }}
              className="px-3 py-2 text-sm font-mono rounded-xl ui-input"
            />

            <select
              aria-label="Sort order"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="px-3 py-2 text-sm rounded-xl ui-input"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>

            {assignedClubs.length > 1 && (
              <div className="md:col-span-6 flex flex-wrap items-center gap-2 pt-2 border-t border-subtle text-xs text-ink-muted">
                <span className="font-medium">Club scope:</span>
                <div className="inline-flex flex-wrap items-center gap-1 ui-tab-group">
                  <button
                    type="button"
                    onClick={() => setFilterClubId('')}
                    className={`ui-tab px-3 py-1 text-xs font-medium ${
                      filterClubId === '' ? 'ui-tab-active' : 'ui-tab-inactive'
                    }`}
                  >
                    All Assigned
                  </button>
                  {assignedClubs.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setFilterClubId(String(c.id))}
                      className={`ui-tab px-3 py-1 text-xs font-medium ${
                        filterClubId === String(c.id) ? 'ui-tab-active' : 'ui-tab-inactive'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="ui-surface rounded-2xl overflow-hidden divide-y divide-subtle">
            {loading ? (
              <SkeletonRows rows={4} />
            ) : reviews.length === 0 ? (
              <div className="p-10 text-center text-sm text-ink-muted">
                No achievement requests match the active filters.
              </div>
            ) : (
              reviews.map((ach) => (
                <div
                  key={ach.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 ui-row-hover"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <StatusText status={ach.status} />
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-ink">{ach.student_name}</span>
                      <span className="font-mono text-accent">({ach.student_pw_id})</span>
                      <span aria-hidden="true">·</span>
                      <span>{ach.club_name_snapshot}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {ach.category} (max {ach.category === 'On-campus' ? 20 : 50})
                      </span>
                    </div>

                    <h3 className="mt-1.5 text-base font-display font-bold text-ink">
                      {ach.title}
                    </h3>
                    <p className="mt-1 text-sm text-ink-secondary leading-relaxed">{ach.description}</p>

                    <div className="mt-2 text-xs text-ink-muted font-mono tabular-nums flex flex-wrap gap-3">
                      <span>Achieved: {formatDate(ach.achievement_date, settings)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Submitted: {formatDateTime(ach.submission_date, settings)}</span>
                      {ach.reviewed_by_name_snapshot && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Decided by {ach.reviewed_by_name_snapshot}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {ach.status === 'Pending' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setDecisionTarget({ achievement: ach, mode: 'Approved' });
                            setScoreInput('');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl ui-btn-primary whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve & Score
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDecisionTarget({ achievement: ach, mode: 'Rejected' });
                            setRejectReason('');
                          }}
                          className="ui-btn-danger inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    ) : (
                      <div className="text-right font-mono tabular-nums text-sm font-bold text-accent">
                        {ach.status === 'Approved' ? `+${ach.score} pts` : ach.status}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {reviews.length < reviewsTotal && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setReviewLimit((l) => l + 5)}
                className="ui-btn-accent-soft px-5 py-2 text-xs font-semibold rounded-xl"
              >
                View More ({reviewsTotal - reviews.length} remaining)
              </button>
            </div>
          )}

          {decisionTarget && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleSubmitDecision}
                className="ui-modal-card rounded-2xl max-w-md w-full p-6 space-y-4"
              >
                <h3 className="text-lg font-display font-bold text-ink">
                  {decisionTarget.mode === 'Approved'
                    ? 'Approve & Assign Score'
                    : 'Reject Achievement Request'}
                </h3>
                <div className="text-xs text-ink-secondary ui-surface-subtle rounded-xl p-3.5">
                  <div className="font-semibold text-ink">{decisionTarget.achievement.title}</div>
                  <div className="mt-1 font-mono text-accent">
                    {decisionTarget.achievement.student_name} · {decisionTarget.achievement.category}
                  </div>
                </div>

                {decisionTarget.mode === 'Approved' ? (
                  <div>
                    <label htmlFor="mentor-score" className="block text-xs font-medium text-ink-secondary">
                      Whole-Number Score (0 to {decisionTarget.achievement.category === 'On-campus' ? 20 : 50})
                    </label>
                    <input
                      id="mentor-score"
                      type="number"
                      required
                      min={0}
                      max={decisionTarget.achievement.category === 'On-campus' ? 20 : 50}
                      step={1}
                      value={scoreInput}
                      onChange={(e) => setScoreInput(e.target.value)}
                      placeholder="Enter whole number (0 is valid)"
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="mentor-reject" className="block text-xs font-medium text-ink-secondary">
                      Rejection Reason (optional)
                    </label>
                    <textarea
                      id="mentor-reject"
                      rows={3}
                      maxLength={600}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Optionally explain why this request was rejected..."
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setDecisionTarget(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={decisionSubmitting}
                    className={`px-5 py-2 text-xs font-display font-bold rounded-xl disabled:opacity-50 min-h-[40px] ${
                      decisionTarget.mode === 'Approved'
                        ? 'ui-btn-primary'
                        : 'bg-rose-600 text-white hover:bg-rose-700 active:scale-[0.98] shadow-sm'
                    }`}
                  >
                    {decisionSubmitting
                      ? 'Saving...'
                      : decisionTarget.mode === 'Approved'
                        ? 'Confirm Approval'
                        : 'Confirm Rejection'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* 6.3 CLUB MEMBER MANAGEMENT */}
      {activeSection === 'members' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                Club Member Management
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Add or remove existing students individually or via CSV/XLSX bulk upload. Historical points remain preserved after removal.
              </p>
            </div>

            <select
              aria-label="Select assigned club"
              value={selectedClubId}
              onChange={(e) => {
                setSelectedClubId(e.target.value);
                setBulkPreview(null);
                setBulkResult(null);
              }}
              className="px-3.5 py-2 text-sm font-medium rounded-xl ui-input"
            >
              {assignedClubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <div className="ui-surface rounded-2xl p-5">
                <h2 className="text-sm font-display font-bold text-ink">
                  Add Individual Existing Student
                </h2>
                <div className="mt-3 flex flex-col sm:flex-row gap-3">
                  <select
                    aria-label="Select student to add"
                    value={singleStudentId}
                    onChange={(e) => setSingleStudentId(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm rounded-xl ui-input"
                  >
                    <option value="">Select an existing student account...</option>
                    {availableStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.institutional_id}) — {s.department}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddSingleMember}
                    disabled={!singleStudentId}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs rounded-xl ui-btn-primary whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    Add Member
                  </button>
                </div>
              </div>

              <div className="ui-surface rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-subtle flex items-center justify-between">
                  <h2 className="text-sm font-display font-bold text-ink">
                    Active Club Members ({members.length})
                  </h2>
                </div>
                {loading && members.length === 0 ? (
                  <SkeletonRows rows={4} />
                ) : members.length === 0 ? (
                  <div className="p-8 text-center text-sm text-ink-muted">
                    No active members in this club yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="ui-table-head text-xs font-medium">
                          <th className="py-3 px-4">Student</th>
                          <th className="py-3 px-4">PW ID</th>
                          <th className="py-3 px-4 text-right">Club Points</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-subtle">
                        {members.map((m) => (
                          <tr key={m.id} className="ui-row-hover">
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-ink">{m.full_name}</div>
                              <div className="text-xs text-ink-muted">{m.department}</div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-ink-secondary">
                              {m.institutional_id}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-accent">
                              {m.clubPoints}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(m)}
                                className="ui-link text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 ui-surface rounded-2xl p-5 space-y-4 self-start">
              <h2 className="text-sm font-display font-bold text-ink">
                Bulk Add / Remove via CSV or XLSX
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Upload a CSV or Excel sheet containing a <span className="font-mono font-semibold text-accent">PW ID</span> or{' '}
                <span className="font-mono font-semibold text-accent">College Email</span> column, or paste identifiers below. Only existing student accounts are processed.
              </p>

              <div className="grid grid-cols-2 gap-1 ui-tab-group">
                <button
                  type="button"
                  onClick={() => setBulkAction('add')}
                  className={`ui-tab py-1.5 text-xs font-medium ${
                    bulkAction === 'add' ? 'ui-tab-active' : 'ui-tab-inactive'
                  }`}
                >
                  Bulk Add
                </button>
                <button
                  type="button"
                  onClick={() => setBulkAction('remove')}
                  className={`ui-tab py-1.5 text-xs font-medium ${
                    bulkAction === 'remove' ? 'ui-tab-active' : 'ui-tab-inactive'
                  }`}
                >
                  Bulk Remove
                </button>
              </div>

              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-subtle rounded-xl p-5 cursor-pointer hover:border-emerald-500/50 ui-surface-subtle transition-colors">
                <Upload className="w-5 h-5 text-accent" />
                <span className="text-xs font-medium text-ink">Choose CSV or XLSX file</span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleBulkFileChange}
                  className="hidden"
                />
              </label>

              <div>
                <label htmlFor="bulk-paste" className="block text-xs font-medium text-ink-secondary">
                  Or paste PW IDs / College Emails
                </label>
                <textarea
                  id="bulk-paste"
                  rows={3}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'PW2025011\nPW2025012'}
                  className="mt-1.5 w-full px-3 py-2 text-xs font-mono rounded-xl ui-input"
                />
                <button
                  type="button"
                  onClick={handlePrepareBulkText}
                  className="mt-2.5 ui-btn-secondary px-4 py-1.5 text-xs font-semibold rounded-xl"
                >
                  Preview Entries
                </button>
              </div>

              {bulkPreview && (
                <div className="border border-emerald-500/35 ui-surface-subtle rounded-xl p-4 space-y-3">
                  <div className="text-xs font-semibold text-accent">
                    Preview ({bulkPreview.length} identifier{bulkPreview.length === 1 ? '' : 's'} queued to{' '}
                    {bulkAction})
                  </div>
                  <div className="max-h-32 overflow-y-auto text-xs font-mono text-ink-secondary space-y-1">
                    {bulkPreview.map((id, i) => (
                      <div key={`${id}-${i}`}>
                        {i + 1}. {id}
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkRunning}
                      onClick={() => executeBulkMembership(bulkPreview)}
                      className="px-4 py-1.5 text-xs rounded-xl ui-btn-primary"
                    >
                      {bulkRunning ? 'Running...' : `Confirm Bulk ${bulkAction === 'add' ? 'Add' : 'Remove'}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkPreview(null)}
                      className="px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}

              {bulkResult && (
                <div className="ui-surface-subtle rounded-xl p-4 space-y-3 text-xs">
                  <div className="font-mono font-semibold text-ink">
                    Report: <span className="text-accent">{bulkResult.succeeded.length} succeeded</span> ·{' '}
                    <span className="text-rose-600 dark:text-rose-400">{bulkResult.failed.length} failed</span>
                  </div>
                  {bulkResult.failed.length > 0 && (
                    <div className="space-y-2">
                      <ul className="space-y-1 text-rose-700 dark:text-rose-300 max-h-36 overflow-y-auto">
                        {bulkResult.failed.map((f, idx) => (
                          <li key={idx}>
                            <span className="font-mono font-bold">{f.identifier}</span>: {f.reason}
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        disabled={bulkRunning}
                        onClick={() =>
                          executeBulkMembership(bulkResult.failed.map((f) => f.identifier))
                        }
                        className="ui-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry Failed Rows ({bulkResult.failed.length})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <ConfirmModal
            open={Boolean(removeTarget)}
            title="Remove Student From Club?"
            description={`Remove ${removeTarget?.full_name} (${removeTarget?.institutional_id}) from active membership? Their historical club points and achievements will remain preserved.`}
            confirmLabel="Remove Member"
            destructive
            onConfirm={handleConfirmRemoveMember}
            onCancel={() => setRemoveTarget(null)}
          />
        </div>
      )}

      {/* 6.4 MENTOR LEADERBOARD */}
      {activeSection === 'leaderboard' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                Mentor Leaderboard
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                View Overall College standings and club-wise leaderboards for your assigned clubs.
              </p>
            </div>

            {publicLinkToken && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPublicLink}
                  className="ui-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Live Public Link
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPublicLeaderboard(publicLinkToken)}
                  className="ui-btn-accent-soft inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  Open Live View
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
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
                Assigned Club Leaderboard
              </button>
            </div>

            {boardType === 'club' && (
              <select
                aria-label="Select assigned club"
                value={boardClubId}
                onChange={(e) => setBoardClubId(e.target.value)}
                className="px-3.5 py-2 text-sm rounded-xl ui-input"
              >
                {assignedClubs.map((c) => (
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
            <LeaderboardTable rows={boardRows} />
          )}
        </div>
      )}

      {/* 6.5 MENTOR PROFILE */}
      {activeSection === 'profile' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
              Mentor Profile
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Administrative profile details are managed by College Administration.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              <div className="ui-surface rounded-2xl p-6">
                <div>
                  <h2 className="text-xl font-display font-extrabold text-ink">{user.full_name}</h2>
                  <div className="mt-1 text-sm font-mono font-semibold text-accent">{user.institutional_id}</div>
                  <div className="mt-0.5 text-sm text-ink-secondary">{user.email}</div>
                  <div className="mt-1.5 text-xs text-ink-muted">{user.department}</div>
                </div>
              </div>

              <div className="ui-surface rounded-2xl p-6">
                <h3 className="text-sm font-display font-bold text-ink">Assigned Clubs</h3>
                {profileClubs.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-muted">No active club assignments.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-subtle">
                    {profileClubs.map((c) => (
                      <li key={c.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-medium text-ink">{c.name}</div>
                          <div className="text-xs text-ink-muted">{c.category}</div>
                        </div>
                        <div className="text-xs font-mono tabular-nums text-accent">
                          Assigned {formatDate(c.assigned_at, settings)}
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
                <div>
                  <label htmlFor="m-cur-pw" className="block text-xs font-medium text-ink-secondary">
                    Current Password
                  </label>
                  <input
                    id="m-cur-pw"
                    type="password"
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl ui-input"
                  />
                </div>
                <div>
                  <label htmlFor="m-new-pw" className="block text-xs font-medium text-ink-secondary">
                    New Password
                  </label>
                  <input
                    id="m-new-pw"
                    type="password"
                    required
                    minLength={8}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl ui-input"
                  />
                </div>
                <div>
                  <label htmlFor="m-conf-pw" className="block text-xs font-medium text-ink-secondary">
                    Confirm New Password
                  </label>
                  <input
                    id="m-conf-pw"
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
                  {pwSaving ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export const MENTOR_NAV_ITEMS: Array<{
  id: MentorSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'review', label: 'Achievement Review', icon: ClipboardCheck },
  { id: 'members', label: 'Club Registry', icon: Users },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'profile', label: 'Mentor Profile', icon: User },
];
