import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  History,
  KeyRound,
  Plus,
  Search,
  Upload,
  UserPlus,
} from 'lucide-react';
import { apiRequest } from '../api';
import {
  AchievementItem,
  ActivityItem,
  ClubItem,
  CollegeSettings,
  NotificationItem,
  formatDate,
  formatDateTime,
} from '../types';
import { extractIdentifiersFromRows, parseSpreadsheetFile } from '../utils/spreadsheet';
import { ConfirmModal, ErrorBanner, NotificationList, SkeletonRows, StatusText } from './CommonUI';

interface AdminModuleProps {
  section: 'dashboard' | 'students' | 'clubs' | 'mentors' | 'achievements';
  settings: CollegeSettings;
  onNotifySuccess: (msg: string) => void;
}

export function AdminManagementModules({ section, settings, onNotifySuccess }: AdminModuleProps) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 7.1 Control Center
  const [stats, setStats] = useState<any>(null);
  const [recentActivities, setRecentActivities] = useState<ActivityItem[]>([]);
  const [allActivities, setAllActivities] = useState<ActivityItem[] | null>(null);
  const [showAllActivities, setShowAllActivities] = useState(false);
  const [pendingTasks, setPendingTasks] = useState<Array<{ taskName: string; count: number }>>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // 7.2 Student Management
  const [students, setStudents] = useState<any[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState('');
  const [studentClubFilter, setStudentClubFilter] = useState('');
  const [selectedStudentDetail, setSelectedStudentDetail] = useState<any | null>(null);
  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [stForm, setStForm] = useState({
    institutionalId: '',
    email: '',
    fullName: '',
    department: 'School of Technology',
    batchYear: '2026-2030',
    password: '',
  });
  const [editingStudent, setEditingStudent] = useState<any | null>(null);
  const [resetPwTarget, setResetPwTarget] = useState<{ id: number; name: string } | null>(null);
  const [resetPwVal, setResetPwVal] = useState('');
  const [studentClubToAdd, setStudentClubToAdd] = useState('');
  const [bulkStudentReport, setBulkStudentReport] = useState<any | null>(null);

  // 7.3 Club Management
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [showCreateClub, setShowCreateClub] = useState(false);
  const [clubForm, setClubForm] = useState({ name: '', description: '', category: '' });
  const [editingClub, setEditingClub] = useState<ClubItem | null>(null);
  const [deleteClubTarget, setDeleteClubTarget] = useState<ClubItem | null>(null);
  const [clubDrawer, setClubDrawer] = useState<ClubItem | null>(null);
  const [clubMembers, setClubMembers] = useState<any[]>([]);
  const [clubBulkIds, setClubBulkIds] = useState('');
  const [clubBulkAction, setClubBulkAction] = useState<'add' | 'remove'>('add');
  const [assignMentorId, setAssignMentorId] = useState('');
  const [replaceMentorTarget, setReplaceMentorTarget] = useState<number | null>(null);

  // 7.4 Mentor Management
  const [mentors, setMentors] = useState<any[]>([]);
  const [showCreateMentor, setShowCreateMentor] = useState(false);
  const [mentorForm, setMentorForm] = useState({
    institutionalId: '',
    email: '',
    fullName: '',
    department: 'Faculty',
    password: '',
    clubIds: [] as number[],
  });
  const [editingMentor, setEditingMentor] = useState<any | null>(null);
  const [reassignModal, setReassignModal] = useState<{
    mentor: any;
    mode: 'deactivate' | 'delete';
    reassignments: Record<string, string>;
  } | null>(null);

  // 7.5 Achievement Management
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [achAudits, setAchAudits] = useState<any[]>([]);
  const [achFilters, setAchFilters] = useState({
    status: '',
    clubId: '',
    category: '',
    achievementDate: '',
    search: '',
  });
  const [editApprovedAch, setEditApprovedAch] = useState<{
    id: number;
    title: string;
    description: string;
    category: 'On-campus' | 'Off-campus';
    achievementDate: string;
    score: string;
    auditReason: string;
  } | null>(null);

  const loadClubs = useCallback(async () => {
    try {
      const data = await apiRequest<{ clubs: ClubItem[] }>('/admin/clubs');
      setClubs(data.clubs || []);
    } catch {
      // surfaced by primary loader
    }
  }, []);

  const loadMentors = useCallback(async () => {
    try {
      const data = await apiRequest<{ mentors: any[] }>('/admin/mentors');
      setMentors(data.mentors || []);
    } catch {
      // surfaced by primary loader
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dash, notif] = await Promise.all([
        apiRequest<any>('/admin/dashboard'),
        apiRequest<{ notifications: NotificationItem[] }>('/notifications'),
      ]);
      setStats(dash.statistics);
      setRecentActivities(dash.recentActivities || []);
      setPendingTasks(dash.pendingTasks || []);
      setNotifications(notif.notifications || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load control center.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      if (studentSearch.trim()) p.set('search', studentSearch.trim());
      if (studentStatusFilter) p.set('status', studentStatusFilter);
      if (studentClubFilter) p.set('clubId', studentClubFilter);
      const data = await apiRequest<{ students: any[] }>(`/admin/students?${p.toString()}`);
      setStudents(data.students || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load students.');
    } finally {
      setLoading(false);
    }
  }, [studentSearch, studentStatusFilter, studentClubFilter]);

  const loadStudentDetail = async (id: number) => {
    setError('');
    try {
      const data = await apiRequest<any>(`/admin/students/${id}`);
      setSelectedStudentDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load student details.');
    }
  };

  const loadAchievements = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      if (achFilters.status) p.set('status', achFilters.status);
      if (achFilters.clubId) p.set('clubId', achFilters.clubId);
      if (achFilters.category) p.set('category', achFilters.category);
      if (achFilters.achievementDate) p.set('achievementDate', achFilters.achievementDate);
      if (achFilters.search.trim()) p.set('search', achFilters.search.trim());
      const data = await apiRequest<{ achievements: AchievementItem[]; audits: any[] }>(
        `/admin/achievements?${p.toString()}`,
      );
      setAchievements(data.achievements || []);
      setAchAudits(data.audits || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load achievements.');
    } finally {
      setLoading(false);
    }
  }, [achFilters]);

  useEffect(() => {
    loadClubs();
    loadMentors();
  }, [loadClubs, loadMentors]);

  useEffect(() => {
    setError('');
    setSelectedStudentDetail(null);
    if (section === 'dashboard') loadDashboard();
    if (section === 'students') loadStudents();
    if (section === 'clubs') loadClubs();
    if (section === 'mentors') loadMentors();
    if (section === 'achievements') loadAchievements();
  }, [section, loadDashboard, loadStudents, loadClubs, loadMentors, loadAchievements]);

  const activeClubs = clubs.filter((c) => !c.is_deleted);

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

  // Student CRUD handlers
  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/students', { method: 'POST', body: stForm });
      setStForm({
        institutionalId: '',
        email: '',
        fullName: '',
        department: 'School of Technology',
        batchYear: '2026-2030',
        password: '',
      });
      setShowCreateStudent(false);
      onNotifySuccess('Student registered successfully.');
      await loadStudents();
    } catch (err: any) {
      setError(err?.message || 'Could not register student.');
    }
  };

  const handleBulkStudentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const rows = await parseSpreadsheetFile(file);
      const res = await apiRequest<any>('/admin/students/bulk', {
        method: 'POST',
        body: { rows },
      });
      setBulkStudentReport(res);
      if (res.succeeded?.length > 0) {
        onNotifySuccess(`Bulk registered ${res.succeeded.length} student(s).`);
        await loadStudents();
      }
    } catch (err: any) {
      setError(err?.message || 'Bulk registration failed.');
    }
    e.target.value = '';
  };

  const handleSaveStudentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setError('');
    try {
      await apiRequest(`/admin/students/${editingStudent.id}`, {
        method: 'PATCH',
        body: {
          institutionalId: editingStudent.institutional_id,
          email: editingStudent.email,
          fullName: editingStudent.full_name,
          department: editingStudent.department,
          batchYear: editingStudent.batch_year,
        },
      });
      const editedId = editingStudent.id;
      setEditingStudent(null);
      onNotifySuccess('Student record updated (PW ID & email changes logged in audit history).');
      await loadStudents();
      if (selectedStudentDetail?.student?.id === editedId) {
        await loadStudentDetail(editedId);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update student details.');
    }
  };

  const handleToggleStudentStatus = async (student: any) => {
    setError('');
    try {
      await apiRequest(`/admin/students/${student.id}/status`, {
        method: 'POST',
        body: { isActive: student.is_active !== 1 },
      });
      onNotifySuccess(
        student.is_active === 1
          ? `${student.full_name} deactivated and active sessions invalidated.`
          : `${student.full_name} reactivated.`,
      );
      await loadStudents();
      if (selectedStudentDetail?.student?.id === student.id) await loadStudentDetail(student.id);
    } catch (err: any) {
      setError(err?.message || 'Failed to change account status.');
    }
  };

  const handleResetStudentPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwTarget) return;
    setError('');
    try {
      await apiRequest(`/admin/students/${resetPwTarget.id}/reset-password`, {
        method: 'POST',
        body: { newPassword: resetPwVal },
      });
      onNotifySuccess(`Password reset for ${resetPwTarget.name}; existing sessions invalidated.`);
      setResetPwTarget(null);
      setResetPwVal('');
    } catch (err: any) {
      setError(err?.message || 'Password reset failed.');
    }
  };

  const handleStudentClubMembership = async (studentId: number, clubId: number, action: 'add' | 'remove') => {
    setError('');
    try {
      await apiRequest(`/admin/students/${studentId}/clubs`, {
        method: 'POST',
        body: { clubId, action },
      });
      onNotifySuccess(action === 'add' ? 'Club membership added.' : 'Club membership removed.');
      await loadStudentDetail(studentId);
      await loadStudents();
    } catch (err: any) {
      setError(err?.message || 'Could not update club membership.');
    }
  };

  // Club CRUD handlers
  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/clubs', { method: 'POST', body: clubForm });
      setClubForm({ name: '', description: '', category: '' });
      setShowCreateClub(false);
      onNotifySuccess('Club created.');
      await loadClubs();
    } catch (err: any) {
      setError(err?.message || 'Failed to create club.');
    }
  };

  const handleUpdateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClub) return;
    setError('');
    try {
      await apiRequest(`/admin/clubs/${editingClub.id}`, {
        method: 'PATCH',
        body: {
          name: editingClub.name,
          description: editingClub.description,
          category: editingClub.category,
        },
      });
      setEditingClub(null);
      onNotifySuccess('Club details updated.');
      await loadClubs();
    } catch (err: any) {
      setError(err?.message || 'Failed to update club.');
    }
  };

  const handleDeleteClub = async () => {
    if (!deleteClubTarget) return;
    setError('');
    try {
      await apiRequest(`/admin/clubs/${deleteClubTarget.id}`, { method: 'DELETE' });
      onNotifySuccess(`Club "${deleteClubTarget.name}" deleted. Historical achievement references remain preserved.`);
      setDeleteClubTarget(null);
      if (clubDrawer?.id === deleteClubTarget.id) setClubDrawer(null);
      await loadClubs();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete club.');
    }
  };

  const openClubDrawer = async (club: ClubItem) => {
    setClubDrawer(club);
    setAssignMentorId('');
    setReplaceMentorTarget(null);
    try {
      const data = await apiRequest<{ members: any[] }>(`/admin/clubs/${club.id}/members`);
      setClubMembers(data.members || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load club members.');
    }
  };

  const handleAdminClubBulkMembers = async (identifiers: string[], action: 'add' | 'remove') => {
    if (!clubDrawer || identifiers.length === 0) return;
    setError('');
    try {
      const res = await apiRequest<any>(`/admin/clubs/${clubDrawer.id}/members/bulk`, {
        method: 'POST',
        body: { action, identifiers },
      });
      setClubBulkIds('');
      onNotifySuccess(
        `Processed membership update: ${res.succeeded?.length || 0} succeeded, ${res.failed?.length || 0} failed.`,
      );
      await openClubDrawer(clubDrawer);
      await loadClubs();
    } catch (err: any) {
      setError(err?.message || 'Membership update failed.');
    }
  };

  const handleClubMentorChange = async (action: 'add' | 'replace' | 'remove', mentorId: number, replaceId?: number | null) => {
    if (!clubDrawer) return;
    setError('');
    try {
      await apiRequest(`/admin/clubs/${clubDrawer.id}/mentors`, {
        method: 'POST',
        body: { action, mentorId, replaceMentorId: replaceId || undefined },
      });
      onNotifySuccess('Club mentor assignment updated.');
      setAssignMentorId('');
      setReplaceMentorTarget(null);
      const refreshed = await apiRequest<{ clubs: ClubItem[] }>('/admin/clubs');
      setClubs(refreshed.clubs || []);
      const updatedClub = refreshed.clubs.find((c) => c.id === clubDrawer.id);
      if (updatedClub) setClubDrawer(updatedClub);
      await loadMentors();
    } catch (err: any) {
      setError(err?.message || 'Mentor assignment failed.');
    }
  };

  // Mentor CRUD handlers
  const handleCreateMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/mentors', { method: 'POST', body: mentorForm });
      setMentorForm({
        institutionalId: '',
        email: '',
        fullName: '',
        department: 'Faculty',
        password: '',
        clubIds: [],
      });
      setShowCreateMentor(false);
      onNotifySuccess('Mentor account created.');
      await Promise.all([loadMentors(), loadClubs()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to create mentor.');
    }
  };

  const handleSaveMentorEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMentor) return;
    setError('');
    try {
      await apiRequest(`/admin/mentors/${editingMentor.id}`, {
        method: 'PATCH',
        body: {
          institutionalId: editingMentor.institutional_id,
          email: editingMentor.email,
          fullName: editingMentor.full_name,
          department: editingMentor.department,
        },
      });
      setEditingMentor(null);
      onNotifySuccess('Mentor details updated.');
      await loadMentors();
    } catch (err: any) {
      setError(err?.message || 'Failed to update mentor.');
    }
  };

  const handleConfirmMentorReassignStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignModal) return;
    setError('');
    try {
      const mapped: Record<string, number> = {};
      for (const [cid, mid] of Object.entries(reassignModal.reassignments)) {
        mapped[cid] = Number(mid);
      }
      await apiRequest(`/admin/mentors/${reassignModal.mentor.id}/reassign-and-status`, {
        method: 'POST',
        body: { mode: reassignModal.mode, reassignments: mapped },
      });
      onNotifySuccess(
        reassignModal.mode === 'deactivate'
          ? 'Clubs reassigned and mentor deactivated.'
          : 'Clubs reassigned and mentor account deleted (historical records preserved).',
      );
      setReassignModal(null);
      await Promise.all([loadMentors(), loadClubs()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to reassign clubs and update mentor.');
    }
  };

  const handleReactivateMentor = async (mentor: any) => {
    setError('');
    try {
      await apiRequest(`/admin/mentors/${mentor.id}/reassign-and-status`, {
        method: 'POST',
        body: { mode: 'reactivate' },
      });
      onNotifySuccess(`${mentor.full_name} reactivated.`);
      await loadMentors();
    } catch (err: any) {
      setError(err?.message || 'Failed to reactivate mentor.');
    }
  };

  // Approved Achievement Edit handler (SRS 7.5)
  const handleSaveApprovedAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editApprovedAch) return;
    setError('');
    try {
      await apiRequest(`/admin/achievements/${editApprovedAch.id}`, {
        method: 'PATCH',
        body: {
          title: editApprovedAch.title,
          description: editApprovedAch.description,
          category: editApprovedAch.category,
          achievementDate: editApprovedAch.achievementDate,
          score: Number(editApprovedAch.score),
          auditReason: editApprovedAch.auditReason,
        },
      });
      setEditApprovedAch(null);
      onNotifySuccess('Approved achievement modified and recorded in audit trail.');
      await loadAchievements();
    } catch (err: any) {
      setError(err?.message || 'Failed to update approved achievement.');
    }
  };

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* 7.1 COLLEGE CONTROL CENTER (Strictly NO performance charts per SRS 7.1) */}
      {section === 'dashboard' && (
        <div className="space-y-6">
          <div className="ui-hero rounded-2xl p-6 sm:p-8 flex flex-wrap items-end justify-between gap-6">
            <div className="pointer-events-none absolute -top-24 -right-12 w-72 h-72 rounded-full ui-hero-glow" />
            <div className="relative z-10">
              <div className="text-xs font-semibold text-accent flex flex-wrap items-center gap-2">
                <span>Institutional Command</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">AY {settings.academic_year}</span>
              </div>
              <h1 className="mt-1.5 text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                College Control Center
              </h1>
              <p className="mt-1.5 text-sm text-ink-secondary">
                {settings.college_name} · Centralized oversight of students, clubs, mentors, and verified achievements.
              </p>
            </div>
            {stats && (
              <div className="relative z-10 flex items-baseline gap-6 font-mono">
                <div className="text-right">
                  <div className="text-xs font-sans font-medium text-ink-muted">Total Points</div>
                  <div className="mt-0.5 text-3xl font-display font-extrabold tabular-nums text-accent">
                    {stats.totalPointsAwarded}
                  </div>
                </div>
                <div className="text-right pl-6 border-l border-subtle">
                  <div className="text-xs font-sans font-medium text-ink-muted">Pending Queue</div>
                  <div className="mt-0.5 text-3xl font-display font-extrabold tabular-nums text-ink">
                    {String(stats.pendingAchievements).padStart(2, '0')}
                  </div>
                </div>
              </div>
            )}
          </div>

          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="ui-surface rounded-2xl p-5">
                <div className="text-xs font-medium text-ink-muted">Registered Students</div>
                <div className="mt-2 text-3xl font-display font-extrabold font-mono tabular-nums text-ink">
                  {stats.totalStudents}
                </div>
                <div className="mt-1 text-xs text-ink-muted font-mono tabular-nums">
                  {stats.activeStudents} active
                </div>
              </div>
              <div className="ui-surface rounded-2xl p-5">
                <div className="text-xs font-medium text-ink-muted">Clubs & Mentors</div>
                <div className="mt-2 text-3xl font-display font-extrabold font-mono tabular-nums text-ink">
                  {stats.totalClubs}
                </div>
                <div className="mt-1 text-xs text-ink-muted font-mono tabular-nums">
                  {stats.totalMentors} mentors assigned
                </div>
              </div>
              <div className="ui-surface rounded-2xl p-5">
                <div className="text-xs font-medium text-ink-muted">Approved Achievements</div>
                <div className="mt-2 text-3xl font-display font-extrabold font-mono tabular-nums text-accent">
                  {stats.approvedAchievements}
                </div>
                <div className="mt-1 text-xs text-ink-muted font-mono tabular-nums">
                  {stats.totalAchievements} total submissions
                </div>
              </div>
              <div className="ui-surface rounded-2xl p-5">
                <div className="text-xs font-medium text-ink-muted">Total Points Awarded</div>
                <div className="mt-2 text-3xl font-display font-extrabold font-mono tabular-nums text-accent">
                  {stats.totalPointsAwarded}
                </div>
                <div className="mt-1 text-xs text-ink-muted font-mono tabular-nums">
                  {stats.pendingAchievements} pending mentor review
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Recent Activities (latest 20 + View All Activities) */}
            <div className="lg:col-span-7 ui-surface rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-subtle flex items-center justify-between gap-4">
                <h2 className="text-sm font-display font-bold text-ink">
                  {showAllActivities ? 'All Institutional Activities' : 'Recent Activities (Latest 20)'}
                </h2>
                {showAllActivities ? (
                  <button
                    type="button"
                    onClick={() => setShowAllActivities(false)}
                    className="text-xs font-semibold text-accent ui-link whitespace-nowrap"
                  >
                    Back to Latest 20
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      setShowAllActivities(true);
                      const data = await apiRequest<{ activities: ActivityItem[] }>('/admin/activities');
                      setAllActivities(data.activities || []);
                    }}
                    className="text-xs font-semibold text-accent ui-link whitespace-nowrap"
                  >
                    View All Activities →
                  </button>
                )}
              </div>

              {loading && recentActivities.length === 0 ? (
                <SkeletonRows rows={5} />
              ) : (
                <ul className="divide-y divide-subtle max-h-[520px] overflow-y-auto">
                  {(showAllActivities ? allActivities || [] : recentActivities).map((act) => (
                    <li key={act.id} className="px-5 py-3.5 ui-row-hover">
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

            {/* Pending Tasks (Task names & pending counts ONLY per SRS 7.1) + Admin Notifications */}
            <div className="lg:col-span-5 space-y-6">
              <div className="ui-surface rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-subtle">
                  <h2 className="text-sm font-display font-bold text-ink">Pending Tasks</h2>
                </div>
                <ul className="divide-y divide-subtle">
                  {pendingTasks.map((t) => (
                    <li
                      key={t.taskName}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm ui-row-hover"
                    >
                      <span className="text-ink-secondary">{t.taskName}</span>
                      <span className="font-mono tabular-nums font-bold text-accent">
                        {String(t.count).padStart(2, '0')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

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

      {/* 7.2 STUDENT MANAGEMENT */}
      {section === 'students' && (
        <div className="space-y-6">
          {selectedStudentDetail ? (
            /* Consolidated Student Details Page + PW ID & College Email Audit History */
            <div className="space-y-6">
              <button
                type="button"
                onClick={() => setSelectedStudentDetail(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent ui-link"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Student Directory
              </button>

              <div className="ui-hero rounded-2xl p-6 sm:p-7 flex flex-wrap items-start justify-between gap-4">
                <div className="pointer-events-none absolute -top-20 -right-12 w-60 h-60 rounded-full ui-hero-glow" />
                <div className="relative z-10">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <StatusText status={selectedStudentDetail.student.is_active === 1 ? 'Active' : 'Inactive'} />
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-ink">{selectedStudentDetail.student.institutional_id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedStudentDetail.student.email}</span>
                  </div>
                  <h2 className="mt-2 text-2xl font-display font-extrabold text-ink tracking-tight">
                    {selectedStudentDetail.student.full_name}
                  </h2>
                  <div className="mt-1 text-sm text-ink-secondary">
                    {selectedStudentDetail.student.department} · Batch {selectedStudentDetail.student.batch_year}
                  </div>
                </div>
                <div className="relative z-10 flex flex-wrap items-center gap-6">
                  <div className="text-right">
                    <div className="text-xs font-medium text-ink-muted">Total Points</div>
                    <div className="text-2xl font-mono tabular-nums font-bold text-ink">
                      {selectedStudentDetail.totalPoints}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-medium text-ink-muted">College Rank</div>
                    <div className="text-2xl font-mono tabular-nums font-bold text-accent">
                      #{selectedStudentDetail.rank}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingStudent({ ...selectedStudentDetail.student })}
                    className="ui-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-accent" />
                    Edit Details
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Club Memberships */}
                <div className="lg:col-span-5 ui-surface rounded-2xl p-5 space-y-4">
                  <h3 className="text-sm font-display font-bold text-ink">Club Memberships</h3>
                  <div className="flex gap-2">
                    <select
                      aria-label="Add student to club"
                      value={studentClubToAdd}
                      onChange={(e) => setStudentClubToAdd(e.target.value)}
                      className="ui-input flex-1 px-3 py-2 text-xs rounded-xl"
                    >
                      <option value="">Select club to add...</option>
                      {activeClubs.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!studentClubToAdd}
                      onClick={() => {
                        handleStudentClubMembership(
                          selectedStudentDetail.student.id,
                          Number(studentClubToAdd),
                          'add',
                        );
                        setStudentClubToAdd('');
                      }}
                      className="ui-btn-primary px-4 py-2 text-xs rounded-xl disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                  <ul className="divide-y divide-subtle text-sm">
                    {selectedStudentDetail.clubs.map((c: any) => (
                      <li key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-ink">{c.name}</div>
                          <div className="text-xs text-ink-muted">{c.category}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleStudentClubMembership(selectedStudentDetail.student.id, c.id, 'remove')
                          }
                          className="text-xs font-semibold text-rose-600 dark:text-rose-400 ui-link"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Audit History for PW ID & College Email Changes */}
                <div className="lg:col-span-7 ui-surface rounded-2xl p-5">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-accent" />
                    <h3 className="text-sm font-display font-bold text-ink">
                      Identity & Account Audit History (PW ID & College Email)
                    </h3>
                  </div>
                  {selectedStudentDetail.identityAudit.length === 0 ? (
                    <p className="mt-4 text-xs text-ink-muted">No audit entries recorded yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-subtle text-xs">
                      {selectedStudentDetail.identityAudit.map((a: any) => (
                        <li key={a.id} className="py-2.5">
                          <div className="font-mono font-semibold text-ink">
                            {a.action} {a.field_changed ? `(${a.field_changed})` : ''}
                          </div>
                          {a.old_value && a.new_value && (
                            <div className="mt-0.5 font-mono text-accent">
                              {a.old_value} → {a.new_value}
                            </div>
                          )}
                          <div className="mt-0.5 text-ink-muted">
                            {a.details} · by {a.actor_name} · {formatDateTime(a.created_at, settings)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Achievements Table */}
              <div className="ui-surface rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-subtle">
                  <h3 className="text-sm font-display font-bold text-ink">
                    Student Achievement Records ({selectedStudentDetail.achievements.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="ui-table-head text-xs font-medium">
                        <th className="py-3 px-4">Title</th>
                        <th className="py-3 px-4">Club</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {selectedStudentDetail.achievements.map((a: any) => (
                        <tr key={a.id} className="ui-row-hover">
                          <td className="py-3 px-4 font-medium text-ink">{a.title}</td>
                          <td className="py-3 px-4 text-ink-secondary">{a.club_name_snapshot}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-ink-secondary">
                            {formatDate(a.achievement_date, settings)}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={a.status} />
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-accent">
                            {a.status === 'Approved' ? `${a.score} pts` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Student Directory List */
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                    Student Management
                  </h1>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Register individual or bulk students, manage account access, reset passwords, and inspect identity audit trails.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="ui-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5 text-accent" />
                    Bulk CSV / XLSX
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleBulkStudentFile}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCreateStudent((v) => !v)}
                    className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Register Student
                  </button>
                </div>
              </div>

              {bulkStudentReport && (
                <div className="ui-surface rounded-2xl p-4 text-xs space-y-2">
                  <div className="font-mono font-semibold text-ink">
                    Bulk Registration Result: <span className="text-accent">{bulkStudentReport.succeeded.length} created</span> ·{' '}
                    <span className="text-rose-600 dark:text-rose-400">{bulkStudentReport.failed.length} failed</span>
                  </div>
                  {bulkStudentReport.failed.length > 0 && (
                    <ul className="text-rose-700 dark:text-rose-400 font-mono space-y-0.5 max-h-32 overflow-y-auto">
                      {bulkStudentReport.failed.map((f: any, idx: number) => (
                        <li key={idx}>
                          Row {f.rowNumber} ({f.identifier}): {f.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {showCreateStudent && (
                <form
                  onSubmit={handleCreateStudent}
                  className="ui-surface ui-view-enter rounded-2xl p-6 grid grid-cols-1 md:grid-cols-3 gap-4"
                >
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">PW ID (Unique)</label>
                    <input
                      required
                      value={stForm.institutionalId}
                      onChange={(e) => setStForm({ ...stForm, institutionalId: e.target.value })}
                      placeholder="PW2026001"
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Full Name</label>
                    <input
                      required
                      value={stForm.fullName}
                      onChange={(e) => setStForm({ ...stForm, fullName: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">College Email (Unique)</label>
                    <input
                      type="email"
                      required
                      value={stForm.email}
                      onChange={(e) => setStForm({ ...stForm, email: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">School / Department</label>
                    <input
                      value={stForm.department}
                      onChange={(e) => setStForm({ ...stForm, department: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Batch</label>
                    <input
                      value={stForm.batchYear}
                      onChange={(e) => setStForm({ ...stForm, batchYear: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Initial Password (min 8)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={stForm.password}
                      onChange={(e) => setStForm({ ...stForm, password: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                  <div className="md:col-span-3 flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateStudent(false)}
                      className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                    >
                      Cancel
                    </button>
                    <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                      Create Student Account
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Filter Row */}
              <div className="ui-surface rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 relative">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search by student name, PW ID, or email..."
                    className="ui-input w-full pl-10 pr-3 py-2 text-sm rounded-xl"
                  />
                </div>
                <select
                  aria-label="Filter by status"
                  value={studentStatusFilter}
                  onChange={(e) => setStudentStatusFilter(e.target.value)}
                  className="ui-input px-3 py-2 text-sm rounded-xl"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Deactivated</option>
                </select>
                <select
                  aria-label="Filter by club"
                  value={studentClubFilter}
                  onChange={(e) => setStudentClubFilter(e.target.value)}
                  className="ui-input px-3 py-2 text-sm rounded-xl"
                >
                  <option value="">All Clubs</option>
                  {activeClubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Students Table */}
              <div className="ui-surface rounded-2xl overflow-hidden">
                {loading && students.length === 0 ? (
                  <SkeletonRows rows={6} />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="ui-table-head text-xs font-medium">
                          <th className="py-3 px-4">Student</th>
                          <th className="py-3 px-4">PW ID</th>
                          <th className="py-3 px-4">Clubs</th>
                          <th className="py-3 px-4 text-right">Points</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-subtle">
                        {students.map((s) => (
                          <tr key={s.id} className="ui-row-hover">
                            <td className="py-3.5 px-4">
                              <button
                                type="button"
                                onClick={() => loadStudentDetail(s.id)}
                                className="font-semibold text-ink hover:text-accent ui-link text-left"
                              >
                                {s.full_name}
                              </button>
                              <div className="text-xs text-ink-muted">{s.email}</div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-ink-secondary">{s.institutional_id}</td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-ink-secondary">{s.clubCount}</td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-accent">
                              {s.totalPoints}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusText status={s.is_active === 1 ? 'Active' : 'Inactive'} />
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-3 text-xs font-semibold">
                                <button
                                  type="button"
                                  onClick={() => setEditingStudent({ ...s })}
                                  className="text-ink-secondary hover:text-ink"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setResetPwTarget({ id: s.id, name: s.full_name })}
                                  className="text-accent ui-link"
                                >
                                  Reset PW
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleStudentStatus(s)}
                                  className={
                                    s.is_active === 1
                                      ? 'text-rose-600 dark:text-rose-400 ui-link'
                                      : 'text-accent ui-link'
                                  }
                                >
                                  {s.is_active === 1 ? 'Deactivate' : 'Activate'}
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
            </>
          )}

          {/* Edit Student Modal */}
          {editingStudent && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveStudentEdit}
                className="ui-modal-card rounded-2xl max-w-md w-full p-6 space-y-4"
              >
                <h3 className="text-lg font-display font-bold text-ink">Edit Student Record</h3>
                <p className="text-xs text-ink-secondary">
                  Changes to PW ID or College Email are automatically logged to the Student Audit History.
                </p>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">PW ID</label>
                  <input
                    required
                    value={editingStudent.institutional_id}
                    onChange={(e) => setEditingStudent({ ...editingStudent, institutional_id: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm font-mono rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">College Email</label>
                  <input
                    type="email"
                    required
                    value={editingStudent.email}
                    onChange={(e) => setEditingStudent({ ...editingStudent, email: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Full Name</label>
                  <input
                    required
                    value={editingStudent.full_name}
                    onChange={(e) => setEditingStudent({ ...editingStudent, full_name: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Department</label>
                    <input
                      value={editingStudent.department}
                      onChange={(e) => setEditingStudent({ ...editingStudent, department: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Batch</label>
                    <input
                      value={editingStudent.batch_year}
                      onChange={(e) => setEditingStudent({ ...editingStudent, batch_year: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingStudent(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Reset Student Password Modal */}
          {resetPwTarget && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleResetStudentPassword}
                className="ui-modal-card rounded-2xl max-w-md w-full p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-accent" />
                  <h3 className="text-base font-display font-bold text-ink">
                    Reset Password for {resetPwTarget.name}
                  </h3>
                </div>
                <p className="text-xs text-ink-secondary">
                  Resetting a password immediately invalidates all active sessions for this student.
                </p>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPwVal}
                  onChange={(e) => setResetPwVal(e.target.value)}
                  placeholder="Enter new password (min 8 characters)"
                  className="ui-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                />
                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setResetPwTarget(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                    Confirm Reset
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* 7.3 CLUB MANAGEMENT */}
      {section === 'clubs' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                Club Management
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Create and administer institutional clubs, manually entered categories, mentor assignments, and memberships.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateClub((v) => !v)}
              className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Create Club
            </button>
          </div>

          {showCreateClub && (
            <form
              onSubmit={handleCreateClub}
              className="ui-surface ui-view-enter rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              <div>
                <label className="block text-xs font-medium text-ink-secondary">Club Name</label>
                <input
                  required
                  value={clubForm.name}
                  onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">Category (Manually Entered)</label>
                <input
                  required
                  value={clubForm.category}
                  onChange={(e) => setClubForm({ ...clubForm, category: e.target.value })}
                  placeholder="e.g., Cybersecurity, Applied AI, Literature"
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-ink-secondary">Description</label>
                <textarea
                  required
                  rows={2}
                  value={clubForm.description}
                  onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div className="md:col-span-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateClub(false)}
                  className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                >
                  Cancel
                </button>
                <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                  Create Club
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className={`${clubDrawer ? 'lg:col-span-7' : 'lg:col-span-12'} ui-surface rounded-2xl overflow-hidden divide-y divide-subtle`}>
              {clubs.map((c) => (
                <div key={c.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ui-row-hover">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span className="font-semibold text-accent">{c.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{c.memberCount} members</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums font-medium text-ink">{c.totalPoints} pts</span>
                      {c.is_deleted === 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">
                            Archived (Historical records preserved)
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-display font-bold text-ink">{c.name}</h3>
                    <p className="mt-1 text-xs text-ink-secondary leading-relaxed">{c.description}</p>
                    {c.mentors && c.mentors.length > 0 && (
                      <div className="mt-2 text-xs text-ink-muted">
                        Mentors: <span className="text-ink-secondary font-medium">{c.mentors.map((m) => m.full_name).join(', ')}</span>
                      </div>
                    )}
                  </div>
                  {c.is_deleted !== 1 && (
                    <div className="flex items-center gap-3 text-xs font-semibold shrink-0">
                      <button
                        type="button"
                        onClick={() => openClubDrawer(c)}
                        className="text-accent ui-link whitespace-nowrap"
                      >
                        Manage Roster & Mentors
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingClub({ ...c })}
                        className="text-ink-secondary hover:text-ink"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteClubTarget(c)}
                        className="text-rose-600 dark:text-rose-400 ui-link"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {clubDrawer && (
              <div className="lg:col-span-5 ui-surface ui-view-enter rounded-2xl p-5 space-y-5 self-start">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-accent">{clubDrawer.category}</div>
                    <h3 className="mt-0.5 text-base font-display font-bold text-ink">{clubDrawer.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setClubDrawer(null)}
                    className="text-xs font-medium text-ink-muted hover:text-ink"
                  >
                    Close
                  </button>
                </div>

                {/* Mentor Assignment (Add / Replace / Remove) */}
                <div className="pt-4 border-t border-subtle space-y-3">
                  <div className="text-xs font-semibold text-ink">
                    Assigned Mentors ({clubDrawer.mentors?.length || 0})
                  </div>
                  <ul className="divide-y divide-subtle text-xs">
                    {(clubDrawer.mentors || []).map((m) => (
                      <li key={m.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="text-ink-secondary">
                          <span className="font-medium text-ink">{m.full_name}</span>{' '}
                          <span className="font-mono text-ink-muted">({m.institutional_id})</span>
                        </span>
                        <div className="flex items-center gap-2.5 font-semibold">
                          <button
                            type="button"
                            onClick={() => setReplaceMentorTarget(m.id)}
                            className="text-accent ui-link"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClubMentorChange('remove', m.id)}
                            className="text-rose-600 dark:text-rose-400 ui-link"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <select
                      aria-label="Assign mentor"
                      value={assignMentorId}
                      onChange={(e) => setAssignMentorId(e.target.value)}
                      className="ui-input flex-1 px-3 py-1.5 text-xs rounded-xl"
                    >
                      <option value="">
                        {replaceMentorTarget ? 'Select replacement mentor...' : 'Assign additional mentor...'}
                      </option>
                      {mentors
                        .filter((m) => m.is_active === 1)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.full_name} ({m.institutional_id})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!assignMentorId}
                      onClick={() =>
                        handleClubMentorChange(
                          replaceMentorTarget ? 'replace' : 'add',
                          Number(assignMentorId),
                          replaceMentorTarget,
                        )
                      }
                      className="ui-btn-primary px-3.5 py-1.5 text-xs rounded-xl disabled:opacity-40"
                    >
                      {replaceMentorTarget ? 'Replace' : 'Assign'}
                    </button>
                  </div>
                </div>

                {/* Members & Bulk Roster */}
                <div className="pt-4 border-t border-subtle space-y-3">
                  <div className="text-xs font-semibold text-ink">
                    Active Members ({clubMembers.length})
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={clubBulkAction}
                      onChange={(e) => setClubBulkAction(e.target.value as 'add' | 'remove')}
                      className="ui-input px-2.5 py-1.5 text-xs rounded-xl"
                    >
                      <option value="add">Add PW IDs</option>
                      <option value="remove">Remove PW IDs</option>
                    </select>
                    <input
                      value={clubBulkIds}
                      onChange={(e) => setClubBulkIds(e.target.value)}
                      placeholder="PW2025011, PW2025012"
                      className="ui-input flex-1 px-2.5 py-1.5 text-xs font-mono rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleAdminClubBulkMembers(
                          clubBulkIds.split(/[,\n;\s]+/).filter(Boolean),
                          clubBulkAction,
                        )
                      }
                      className="ui-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-xl"
                    >
                      Apply
                    </button>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent ui-link cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Import CSV/XLSX member list ({clubBulkAction})
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const rows = await parseSpreadsheetFile(file);
                        const ids = extractIdentifiersFromRows(rows);
                        await handleAdminClubBulkMembers(ids, clubBulkAction);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <ul className="divide-y divide-subtle max-h-52 overflow-y-auto text-xs">
                    {clubMembers.map((m) => (
                      <li key={m.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-medium text-ink">{m.full_name}</span>{' '}
                          <span className="font-mono text-ink-muted">({m.institutional_id})</span>
                        </div>
                        <span className="font-mono tabular-nums font-bold text-accent">
                          {m.clubPoints} pts
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {editingClub && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleUpdateClub}
                className="ui-modal-card rounded-2xl max-w-md w-full p-6 space-y-4"
              >
                <h3 className="text-lg font-display font-bold text-ink">Edit Club</h3>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Club Name</label>
                  <input
                    required
                    value={editingClub.name}
                    onChange={(e) => setEditingClub({ ...editingClub, name: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Category</label>
                  <input
                    required
                    value={editingClub.category}
                    onChange={(e) => setEditingClub({ ...editingClub, category: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Description</label>
                  <textarea
                    required
                    rows={3}
                    value={editingClub.description}
                    onChange={(e) => setEditingClub({ ...editingClub, description: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingClub(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                    Save Club
                  </button>
                </div>
              </form>
            </div>
          )}

          <ConfirmModal
            open={Boolean(deleteClubTarget)}
            title="Delete Club?"
            description={`Delete "${deleteClubTarget?.name}"? Active memberships and its public link will close, while all historical achievement records and awarded student points remain permanently preserved.`}
            confirmLabel="Delete Club"
            destructive
            onConfirm={handleDeleteClub}
            onCancel={() => setDeleteClubTarget(null)}
          />
        </div>
      )}

      {/* 7.4 MENTOR MANAGEMENT */}
      {section === 'mentors' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
                Mentor Management
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Create mentor accounts, assign multiple clubs, and safely reassign club ownership before deactivation or deletion.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateMentor((v) => !v)}
              className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Mentor Account
            </button>
          </div>

          {showCreateMentor && (
            <form
              onSubmit={handleCreateMentor}
              className="ui-surface ui-view-enter rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              <div>
                <label className="block text-xs font-medium text-ink-secondary">Unique Mentor ID</label>
                <input
                  required
                  value={mentorForm.institutionalId}
                  onChange={(e) => setMentorForm({ ...mentorForm, institutionalId: e.target.value })}
                  placeholder="MNT-105"
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm font-mono rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">Full Name</label>
                <input
                  required
                  value={mentorForm.fullName}
                  onChange={(e) => setMentorForm({ ...mentorForm, fullName: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">College Email</label>
                <input
                  type="email"
                  required
                  value={mentorForm.email}
                  onChange={(e) => setMentorForm({ ...mentorForm, email: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">Initial Password (min 8)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={mentorForm.password}
                  onChange={(e) => setMentorForm({ ...mentorForm, password: e.target.value })}
                  className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-ink-secondary">Assign Initial Clubs</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {activeClubs.map((c) => {
                    const checked = mentorForm.clubIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border rounded-xl cursor-pointer transition-colors ${
                          checked
                            ? 'border-emerald-500 bg-emerald-500/12 text-accent'
                            : 'border-subtle ui-surface-subtle text-ink-secondary hover:border-emerald-500/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          className="accent-emerald-600"
                          onChange={() => {
                            setMentorForm({
                              ...mentorForm,
                              clubIds: checked
                                ? mentorForm.clubIds.filter((id) => id !== c.id)
                                : [...mentorForm.clubIds, c.id],
                            });
                          }}
                        />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="md:col-span-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateMentor(false)}
                  className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                >
                  Cancel
                </button>
                <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                  Create Mentor
                </button>
              </div>
            </form>
          )}

          <div className="ui-surface rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="ui-table-head text-xs font-medium">
                    <th className="py-3 px-4">Mentor</th>
                    <th className="py-3 px-4">Mentor ID</th>
                    <th className="py-3 px-4">Assigned Clubs</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {mentors.map((m) => (
                    <tr key={m.id} className="ui-row-hover">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-ink">{m.full_name}</div>
                        <div className="text-xs text-ink-muted">{m.email}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-ink-secondary">{m.institutional_id}</td>
                      <td className="py-3.5 px-4 text-xs text-ink-secondary">
                        {m.assignedClubs.length > 0
                          ? m.assignedClubs.map((c: any) => c.name).join(', ')
                          : 'Unassigned'}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText status={m.is_active === 1 ? 'Active' : 'Inactive'} />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-3 text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => setEditingMentor({ ...m })}
                            className="text-ink-secondary hover:text-ink"
                          >
                            Edit
                          </button>
                          {m.is_active === 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setReassignModal({ mentor: m, mode: 'deactivate', reassignments: {} })
                              }
                              className="text-amber-700 dark:text-amber-400 ui-link"
                            >
                              Deactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleReactivateMentor(m)}
                              className="text-accent ui-link"
                            >
                              Reactivate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setReassignModal({ mentor: m, mode: 'delete', reassignments: {} })
                            }
                            className="text-rose-600 dark:text-rose-400 ui-link"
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

          {editingMentor && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveMentorEdit}
                className="ui-modal-card rounded-2xl max-w-md w-full p-6 space-y-4"
              >
                <h3 className="text-lg font-display font-bold text-ink">Edit Mentor Details</h3>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Mentor ID</label>
                  <input
                    required
                    value={editingMentor.institutional_id}
                    onChange={(e) => setEditingMentor({ ...editingMentor, institutional_id: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm font-mono rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Full Name</label>
                  <input
                    required
                    value={editingMentor.full_name}
                    onChange={(e) => setEditingMentor({ ...editingMentor, full_name: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">College Email</label>
                  <input
                    type="email"
                    required
                    value={editingMentor.email}
                    onChange={(e) => setEditingMentor({ ...editingMentor, email: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingMentor(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                    Save Mentor
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Mandatory Reassign-All-Clubs Modal before Mentor Deactivation / Deletion (SRS 7.4) */}
          {reassignModal && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleConfirmMentorReassignStatus}
                className="ui-modal-card rounded-2xl max-w-lg w-full p-6 space-y-4"
              >
                <h3 className="text-lg font-display font-bold text-ink">
                  {reassignModal.mode === 'deactivate' ? 'Deactivate Mentor' : 'Permanently Delete Mentor'}:{' '}
                  {reassignModal.mentor.full_name}
                </h3>
                {reassignModal.mentor.assignedClubs.length > 0 ? (
                  <>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      Institutional policy requires all assigned clubs to be reassigned to an active replacement mentor before{' '}
                      {reassignModal.mode === 'deactivate' ? 'deactivation' : 'permanent deletion'}. Historical review records remain preserved.
                    </p>
                    <div className="space-y-3">
                      {reassignModal.mentor.assignedClubs.map((c: any) => (
                        <div key={c.id} className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-sm font-medium text-ink">{c.name}</span>
                          <select
                            required
                            value={reassignModal.reassignments[String(c.id)] || ''}
                            onChange={(e) =>
                              setReassignModal({
                                ...reassignModal,
                                reassignments: {
                                  ...reassignModal.reassignments,
                                  [String(c.id)]: e.target.value,
                                },
                              })
                            }
                            className="ui-input px-3 py-1.5 text-xs rounded-xl"
                          >
                            <option value="">Select replacement mentor...</option>
                            {mentors
                              .filter((other) => other.id !== reassignModal.mentor.id && other.is_active === 1)
                              .map((other) => (
                                <option key={other.id} value={other.id}>
                                  {other.full_name} ({other.institutional_id})
                                </option>
                              ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-ink-secondary">
                    This mentor has no active club assignments. Confirm to proceed while preserving historical records.
                  </p>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setReassignModal(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-display font-bold text-white bg-rose-600 rounded-xl hover:bg-rose-700 active:scale-[0.98] min-h-[40px]"
                  >
                    Confirm & {reassignModal.mode === 'deactivate' ? 'Deactivate' : 'Delete'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* 7.5 ACHIEVEMENT MANAGEMENT (Admin can ONLY edit Approved achievements; every edit audited) */}
      {section === 'achievements' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-ink tracking-tight">
              Achievement Management
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Inspect all college achievements. Administrators may only modify Approved records (with mandatory audit reason); Pending, Rejected, and Cancelled records remain locked.
            </p>
          </div>

          <div className="ui-surface rounded-2xl p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              value={achFilters.search}
              onChange={(e) => setAchFilters({ ...achFilters, search: e.target.value })}
              placeholder="Search title, student, PW ID..."
              className="ui-input px-3.5 py-2 text-sm rounded-xl"
            />
            <select
              value={achFilters.status}
              onChange={(e) => setAchFilters({ ...achFilters, status: e.target.value })}
              className="ui-input px-3 py-2 text-sm rounded-xl"
            >
              <option value="">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <select
              value={achFilters.clubId}
              onChange={(e) => setAchFilters({ ...achFilters, clubId: e.target.value })}
              className="ui-input px-3 py-2 text-sm rounded-xl"
            >
              <option value="">All Clubs</option>
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={achFilters.category}
              onChange={(e) => setAchFilters({ ...achFilters, category: e.target.value })}
              className="ui-input px-3 py-2 text-sm rounded-xl"
            >
              <option value="">All Categories</option>
              <option value="On-campus">On-campus</option>
              <option value="Off-campus">Off-campus</option>
            </select>
            <input
              type="date"
              value={achFilters.achievementDate}
              onChange={(e) => setAchFilters({ ...achFilters, achievementDate: e.target.value })}
              className="ui-input px-3 py-2 text-sm font-mono rounded-xl"
            />
          </div>

          <div className="ui-surface rounded-2xl overflow-hidden">
            {loading && achievements.length === 0 ? (
              <SkeletonRows rows={6} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="ui-table-head text-xs font-medium">
                      <th className="py-3 px-4">Achievement & Student</th>
                      <th className="py-3 px-4">Club</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Achieved</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Score</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {achievements.map((a) => (
                      <tr key={a.id} className="ui-row-hover">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-ink">{a.title}</div>
                          <div className="text-xs text-ink-muted">
                            {a.student_name} (<span className="font-mono text-ink-secondary">{a.student_pw_id}</span>)
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink-secondary">{a.club_name_snapshot}</td>
                        <td className="py-3.5 px-4 text-xs text-ink-secondary">{a.category}</td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-ink-secondary">
                          {formatDate(a.achievement_date, settings)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={a.status} />
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-accent">
                          {a.status === 'Approved' ? `${a.score} pts` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {a.status === 'Approved' ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEditApprovedAch({
                                  id: a.id,
                                  title: a.title,
                                  description: a.description,
                                  category: a.category,
                                  achievementDate: a.achievement_date,
                                  score: String(a.score ?? 0),
                                  auditReason: '',
                                })
                              }
                              className="text-xs font-semibold text-accent ui-link whitespace-nowrap"
                            >
                              Edit Approved
                            </button>
                          ) : (
                            <span className="text-xs text-ink-muted">Read-only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Achievement Modification Audit Trail */}
          <div className="ui-surface rounded-2xl p-5">
            <h2 className="text-sm font-display font-bold text-ink">
              Achievement Modification Audit Trail
            </h2>
            {achAudits.length === 0 ? (
              <p className="mt-3 text-xs text-ink-muted">
                No administrative modifications to approved achievements yet.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-subtle text-xs">
                {achAudits.map((au) => (
                  <li key={au.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-ink">Record #{au.entity_id}</span> ·{' '}
                      <span className="font-mono text-accent">
                        {au.field_changed}: {au.old_value} → {au.new_value}
                      </span>{' '}
                      · <span className="text-ink-secondary">Reason: {au.details}</span>
                    </div>
                    <div className="text-ink-muted font-mono tabular-nums">
                      {au.actor_name} · {formatDateTime(au.created_at, settings)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {editApprovedAch && (
            <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveApprovedAchievement}
                className="ui-modal-card rounded-2xl max-w-lg w-full p-6 space-y-4"
              >
                <h3 className="text-lg font-display font-bold text-ink">Edit Approved Achievement</h3>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Title</label>
                  <input
                    required
                    value={editApprovedAch.title}
                    onChange={(e) => setEditApprovedAch({ ...editApprovedAch, title: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Category</label>
                    <select
                      value={editApprovedAch.category}
                      onChange={(e) =>
                        setEditApprovedAch({
                          ...editApprovedAch,
                          category: e.target.value as 'On-campus' | 'Off-campus',
                        })
                      }
                      className="ui-input mt-1.5 w-full px-2.5 py-2 text-sm rounded-xl"
                    >
                      <option value="On-campus">On-campus</option>
                      <option value="Off-campus">Off-campus</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">
                      Score (0–{editApprovedAch.category === 'On-campus' ? 20 : 50})
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={editApprovedAch.category === 'On-campus' ? 20 : 50}
                      step={1}
                      value={editApprovedAch.score}
                      onChange={(e) => setEditApprovedAch({ ...editApprovedAch, score: e.target.value })}
                      className="ui-input mt-1.5 w-full px-3 py-2 text-sm font-mono rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">Achievement Date</label>
                    <input
                      type="date"
                      required
                      value={editApprovedAch.achievementDate}
                      onChange={(e) =>
                        setEditApprovedAch({ ...editApprovedAch, achievementDate: e.target.value })
                      }
                      className="ui-input mt-1.5 w-full px-2.5 py-2 text-sm font-mono rounded-xl"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Description</label>
                  <textarea
                    required
                    rows={2}
                    value={editApprovedAch.description}
                    onChange={(e) => setEditApprovedAch({ ...editApprovedAch, description: e.target.value })}
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary">Mandatory Audit Reason</label>
                  <input
                    required
                    value={editApprovedAch.auditReason}
                    onChange={(e) => setEditApprovedAch({ ...editApprovedAch, auditReason: e.target.value })}
                    placeholder="e.g., Score recalibrated per Academic Council rubric review"
                    className="ui-input mt-1.5 w-full px-3.5 py-2 text-sm rounded-xl"
                  />
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditApprovedAch(null)}
                    className="ui-btn-secondary px-4 py-2 text-xs font-medium rounded-xl"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ui-btn-primary px-5 py-2 text-xs rounded-xl">
                    Save & Log Audit
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
