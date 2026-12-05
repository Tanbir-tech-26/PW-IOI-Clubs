export type UserRole = 'student' | 'mentor' | 'admin';

export interface UserProfile {
  id: number;
  role: UserRole;
  institutional_id: string;
  email: string;
  full_name: string;
  department: string;
  batch_year: string;
  avatar_id: string;
  is_active: number;
}

export interface CollegeSettings {
  college_name: string;
  college_logo_url: string;
  academic_year: string;
  date_format: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  time_format: '12h' | '24h';
  timezone: string;
  retention_days?: number;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  category: string;
  is_read: number;
  created_at: string;
}

export interface ActivityItem {
  id: number;
  actor_name: string;
  scope?: string;
  action_type: string;
  summary: string;
  created_at: string;
}

export interface ClubItem {
  id: number;
  name: string;
  description: string;
  category: string;
  is_deleted?: number;
  deleted_at?: string | null;
  joined_at?: string;
  assigned_at?: string;
  memberCount?: number;
  mentorCount?: number;
  pendingCount?: number;
  approvedCount?: number;
  totalPoints?: number;
  mentors?: Array<{ id: number; institutional_id: string; full_name: string }>;
}

export interface AchievementItem {
  id: number;
  student_id?: number;
  student_name?: string;
  student_pw_id?: string;
  student_department?: string;
  club_id: number;
  club_name_snapshot: string;
  title: string;
  description: string;
  category: 'On-campus' | 'Off-campus';
  achievement_date: string;
  submission_date: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  score: number | null;
  rejection_reason: string | null;
  reviewed_by_name_snapshot: string | null;
  reviewed_at: string | null;
  cancelled_at?: string | null;
}

export interface LeaderboardRow {
  rank: number;
  studentName: string;
  avatarId?: string;
  score: number;
  isCurrentUser?: boolean;
}

export const AVATAR_SPRITE_URL = '/assets/aistudio/Anime_Avatar_Character_Grid_c4fee94e.png';
export const AVATAR_SPRITE_WIDTH = 1024;
export const AVATAR_SPRITE_HEIGHT = 1536;

export interface PredefinedAvatar {
  id: string;
  label: string;
  spriteRect: { x: number; y: number; size: number };
  bgClass: string;
  initials: string;
}

function spriteCell(x0: number, x1: number, y0: number, y1: number) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const size = Math.min(x1 - x0, y1 - y0) - 6;
  return {
    x: Number((cx - size / 2).toFixed(1)),
    y: Number((cy - size / 2).toFixed(1)),
    size: Number(size.toFixed(1)),
  };
}

export const PREDEFINED_AVATARS: PredefinedAvatar[] = [
  // Row 1
  { id: 'avatar_1', label: 'Azure Scholar', spriteRect: spriteCell(11, 207, 24, 217), bgClass: 'bg-sky-900 text-white', initials: 'AS' },
  { id: 'avatar_2', label: 'Sakura Spark', spriteRect: spriteCell(216, 410, 25, 217), bgClass: 'bg-pink-900 text-white', initials: 'SS' },
  { id: 'avatar_3', label: 'Violet Analyst', spriteRect: spriteCell(417, 609, 25, 217), bgClass: 'bg-violet-900 text-white', initials: 'VA' },
  { id: 'avatar_4', label: 'Emerald Coder', spriteRect: spriteCell(616, 808, 24, 217), bgClass: 'bg-emerald-900 text-white', initials: 'EC' },
  { id: 'avatar_5', label: 'Solar Optimist', spriteRect: spriteCell(816, 1011, 24, 217), bgClass: 'bg-amber-900 text-white', initials: 'SO' },
  // Row 2
  { id: 'avatar_6', label: 'Iris Visionary', spriteRect: spriteCell(12, 208, 255, 449), bgClass: 'bg-indigo-900 text-white', initials: 'IV' },
  { id: 'avatar_7', label: 'Mint Acoustic', spriteRect: spriteCell(216, 410, 255, 449), bgClass: 'bg-teal-900 text-white', initials: 'MA' },
  { id: 'avatar_8', label: 'Golden Muse', spriteRect: spriteCell(417, 609, 255, 448), bgClass: 'bg-amber-800 text-white', initials: 'GM' },
  { id: 'avatar_9', label: 'Cobalt Thinker', spriteRect: spriteCell(617, 808, 254, 448), bgClass: 'bg-blue-900 text-white', initials: 'CT' },
  { id: 'avatar_10', label: 'Blossom Wink', spriteRect: spriteCell(817, 1011, 254, 448), bgClass: 'bg-rose-900 text-white', initials: 'BW' },
  // Row 3
  { id: 'avatar_11', label: 'Coral Trailblazer', spriteRect: spriteCell(12, 208, 490, 685), bgClass: 'bg-orange-900 text-white', initials: 'CT' },
  { id: 'avatar_12', label: 'Lavender Beats', spriteRect: spriteCell(215, 409, 491, 684), bgClass: 'bg-purple-900 text-white', initials: 'LB' },
  { id: 'avatar_13', label: 'Lime Inventor', spriteRect: spriteCell(417, 610, 490, 684), bgClass: 'bg-lime-900 text-white', initials: 'LI' },
  { id: 'avatar_14', label: 'Orchid Strategist', spriteRect: spriteCell(616, 810, 490, 686), bgClass: 'bg-fuchsia-900 text-white', initials: 'OS' },
  { id: 'avatar_15', label: 'Cerulean Pioneer', spriteRect: spriteCell(817, 1012, 490, 685), bgClass: 'bg-sky-950 text-white', initials: 'CP' },
  // Row 4
  { id: 'avatar_16', label: 'Jade Researcher', spriteRect: spriteCell(11, 209, 721, 919), bgClass: 'bg-emerald-950 text-white', initials: 'JR' },
  { id: 'avatar_17', label: 'Starburst Joy', spriteRect: spriteCell(216, 411, 721, 919), bgClass: 'bg-amber-900 text-white', initials: 'SJ' },
  { id: 'avatar_18', label: 'Petal Prodigy', spriteRect: spriteCell(417, 611, 721, 919), bgClass: 'bg-pink-900 text-white', initials: 'PP' },
  { id: 'avatar_19', label: 'Aqua Architect', spriteRect: spriteCell(617, 810, 721, 919), bgClass: 'bg-cyan-900 text-white', initials: 'AA' },
  { id: 'avatar_20', label: 'Sky Mentor', spriteRect: spriteCell(816, 1011, 721, 919), bgClass: 'bg-blue-900 text-white', initials: 'SM' },
  // Row 5
  { id: 'avatar_21', label: 'Indigo Ace', spriteRect: spriteCell(12, 210, 956, 1156), bgClass: 'bg-indigo-950 text-white', initials: 'IA' },
  { id: 'avatar_22', label: 'Amethyst Grace', spriteRect: spriteCell(217, 411, 957, 1155), bgClass: 'bg-purple-900 text-white', initials: 'AG' },
  { id: 'avatar_23', label: 'Sunbeam Maverick', spriteRect: spriteCell(417, 611, 957, 1155), bgClass: 'bg-yellow-900 text-white', initials: 'SM' },
  { id: 'avatar_24', label: 'Clover Peace', spriteRect: spriteCell(616, 810, 956, 1156), bgClass: 'bg-green-900 text-white', initials: 'CP' },
  { id: 'avatar_25', label: 'Sapphire Fellow', spriteRect: spriteCell(817, 1012, 956, 1155), bgClass: 'bg-blue-950 text-white', initials: 'SF' },
  // Row 6
  { id: 'avatar_26', label: 'Horizon Dreamer', spriteRect: spriteCell(12, 209, 1197, 1395), bgClass: 'bg-sky-900 text-white', initials: 'HD' },
  { id: 'avatar_27', label: 'Lagoon Builder', spriteRect: spriteCell(217, 410, 1198, 1396), bgClass: 'bg-teal-900 text-white', initials: 'LB' },
  { id: 'avatar_28', label: 'Lilac Enigma', spriteRect: spriteCell(417, 610, 1198, 1396), bgClass: 'bg-violet-950 text-white', initials: 'LE' },
  { id: 'avatar_29', label: 'Amber Catalyst', spriteRect: spriteCell(618, 811, 1198, 1396), bgClass: 'bg-orange-900 text-white', initials: 'AC' },
  { id: 'avatar_30', label: 'Rose Luminary', spriteRect: spriteCell(817, 1012, 1197, 1396), bgClass: 'bg-rose-900 text-white', initials: 'RL' },
];

export function formatDate(
  input: string | null | undefined,
  settings?: Partial<CollegeSettings>,
): string {
  if (!input) return '—';
  const d = input.length === 10 ? new Date(`${input}T00:00:00Z`) : new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const fmt = settings?.date_format || 'DD/MM/YYYY';
  if (fmt === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (fmt === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTime(
  input: string | null | undefined,
  settings?: Partial<CollegeSettings>,
): string {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  const datePart = formatDate(input, settings);
  const hour12 = (settings?.time_format || '12h') === '12h';
  try {
    const timePart = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12,
      timeZone: settings?.timezone || 'Asia/Kolkata',
    }).format(d);
    return `${datePart} · ${timePart}`;
  } catch {
    return `${datePart} · ${d.toTimeString().slice(0, 5)}`;
  }
}
