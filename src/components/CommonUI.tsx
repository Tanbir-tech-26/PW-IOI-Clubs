import React, { useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  AVATAR_SPRITE_HEIGHT,
  AVATAR_SPRITE_URL,
  AVATAR_SPRITE_WIDTH,
  CollegeSettings,
  LeaderboardRow,
  NotificationItem,
  PREDEFINED_AVATARS,
  formatDateTime,
} from '../types';

export function ThemeToggle({
  theme,
  onToggle,
}: {
  theme: 'light' | 'dark';
  onToggle: () => void;
}) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className="ui-btn-secondary group inline-flex items-center gap-2 px-3 py-2 text-xs font-mono font-medium rounded-lg whitespace-nowrap shrink-0"
    >
      <span className="inline-flex items-center justify-center transition-transform duration-200 group-hover:rotate-12">
        {isDark ? (
          <Sun className="w-4 h-4 text-amber-300" />
        ) : (
          <Moon className="w-4 h-4 text-brown" />
        )}
      </span>
      <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="p-5 space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 rounded-lg ui-skeleton" />
      ))}
    </div>
  );
}

export function AvatarView({
  avatarId,
  name,
  size = 'md',
  className = '',
}: {
  avatarId?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'podium1' | 'podium2';
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const preset = PREDEFINED_AVATARS.find((a) => a.id === avatarId) || PREDEFINED_AVATARS[0];
  const dims =
    size === 'xs'
      ? 'w-7 h-7 text-[11px]'
      : size === 'sm'
        ? 'w-9 h-9 text-xs'
        : size === 'lg'
          ? 'w-14 h-14 text-base'
          : size === 'xl'
            ? 'w-20 h-20 text-lg'
            : size === 'podium1'
              ? 'w-[74px] h-[74px] sm:w-[92px] sm:h-[92px] text-lg'
              : size === 'podium2'
                ? 'w-[58px] h-[58px] sm:w-[74px] sm:h-[74px] text-base'
                : 'w-11 h-11 text-sm';

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  if (!imgFailed && preset.spriteRect) {
    const { x, y, size: cellSize } = preset.spriteRect;
    return (
      <div
        className={`${dims} rounded-full overflow-hidden shrink-0 border border-subtle bg-[#efe8da] dark:bg-[#231e19] select-none ${className}`}
        title={name}
      >
        <svg
          viewBox={`${x} ${y} ${cellSize} ${cellSize}`}
          className="w-full h-full block"
          role="img"
          aria-label={`${name} profile avatar`}
        >
          <image
            href={AVATAR_SPRITE_URL}
            width={AVATAR_SPRITE_WIDTH}
            height={AVATAR_SPRITE_HEIGHT}
            preserveAspectRatio="none"
            onError={() => setImgFailed(true)}
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${dims} bg-[var(--accent-soft)] text-accent rounded-full flex items-center justify-center font-display font-bold tracking-tight shrink-0 border border-[var(--accent-border)] ${className}`}
      aria-label={`${name} avatar`}
    >
      {initials || preset.initials}
    </div>
  );
}

export function CollegeLogo({
  logoUrl,
  collegeName,
  size = 'md',
}: {
  logoUrl?: string;
  collegeName: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const dims = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  const failed = Boolean(logoUrl && failedUrl === logoUrl);

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={`${collegeName} logo`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(logoUrl)}
        className={`${dims} rounded-xl object-contain p-1 border border-[var(--border-strong)] bg-[#faf6ee] shadow-xs shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center font-display font-bold text-xs shrink-0 shadow-xs`}
      aria-label={collegeName}
    >
      PW
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Approved: 'text-emerald-800 dark:text-emerald-400 font-semibold',
    Pending: 'text-amber-800 dark:text-amber-300 font-semibold',
    Rejected: 'text-rose-800 dark:text-rose-400 font-semibold',
    Cancelled: 'text-ink-muted font-medium',
    Active: 'text-emerald-800 dark:text-emerald-400 font-semibold',
    Inactive: 'text-ink-muted font-medium',
    success: 'text-emerald-800 dark:text-emerald-400 font-semibold',
    failed: 'text-rose-800 dark:text-rose-400 font-semibold',
  };
  return (
    <span className={`font-mono text-xs tracking-tight ${styles[status] || 'text-ink-secondary font-medium'}`}>
      {status}
    </span>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  onDismiss,
}: {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="ui-view-enter flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 bg-rose-50/90 dark:bg-rose-950/55 border border-rose-300/70 dark:border-rose-500/35 rounded-xl text-sm text-rose-950 dark:text-rose-200 shadow-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0 text-rose-700 dark:text-rose-400" />
        <span className="break-words">{message}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium text-rose-800 dark:text-rose-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="p-1.5 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-200/50 dark:hover:bg-rose-900/40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function SuccessToast({ message, onClose }: { message: string; onClose: () => void }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="ui-toast-enter fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3.5 ui-surface rounded-xl border-[var(--accent-border)] shadow-lg max-w-md"
      style={{ boxShadow: 'var(--shadow-lg), 0 0 24px -6px var(--glow-forest)' }}
    >
      <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />
      <span className="text-sm text-ink font-medium">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close message"
        className="p-1 rounded-md text-ink-muted hover:text-ink transition-colors ml-1"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 ui-modal-backdrop flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="ui-modal-card rounded-2xl max-w-md w-full p-6"
      >
        <h3 className="text-2xl font-display font-semibold text-ink">{title}</h3>
        <p className="mt-2 text-sm text-ink-secondary leading-relaxed">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="ui-btn-secondary px-4 py-2 text-xs font-mono font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 text-xs font-mono font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 disabled:opacity-50 min-h-[40px] ${
              destructive
                ? 'ui-btn-danger bg-rose-700 text-[#faf6ee] hover:bg-rose-800 border-rose-800/40'
                : 'ui-btn-primary'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function NotificationList({
  notifications,
  settings,
  onMarkRead,
  onMarkAllRead,
  onDismiss,
  onClearAll,
  compact = false,
}: {
  notifications: NotificationItem[];
  settings?: Partial<CollegeSettings>;
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
  onDismiss: (id: number) => void;
  onClearAll: () => void;
  compact?: boolean;
}) {
  const unread = notifications.filter((n) => n.is_read === 0).length;

  return (
    <div className="ui-surface rounded-2xl flex flex-col overflow-hidden">
      <div className="px-5 py-4 border-b border-subtle flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Bell className="w-4 h-4 text-accent" />
          <h3 className="text-base font-display font-semibold text-ink">
            Notifications {unread > 0 ? `(${unread})` : ''}
          </h3>
        </div>
        {notifications.length > 0 && (
          <div className="flex items-center gap-3.5 text-xs font-mono font-medium">
            {unread > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="ui-link text-accent whitespace-nowrap shrink-0"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClearAll}
              className="ui-link text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-ink-muted">
          You are all caught up. No active notifications.
        </div>
      ) : (
        <div className={`divide-y divide-subtle ${compact ? 'max-h-[440px] overflow-y-auto' : ''}`}>
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`px-5 py-4 transition-colors ${
                n.is_read === 0
                  ? 'bg-[var(--accent-soft)]'
                  : 'hover:bg-[var(--surface-hover)]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span className="font-mono tabular-nums">
                      {formatDateTime(n.created_at, settings)}
                    </span>
                    {n.is_read === 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-accent">Unread</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-ink">{n.title}</div>
                  <p className="mt-1 text-xs text-ink-secondary leading-relaxed">{n.body}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {n.is_read === 0 && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      title="Mark as read"
                      aria-label="Mark notification as read"
                      className="p-2 text-ink-muted hover:text-accent hover:bg-[var(--accent-soft)] rounded-lg transition-all active:scale-95"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDismiss(n.id)}
                    title="Dismiss notification"
                    aria-label="Dismiss notification"
                    className="p-2 text-ink-muted hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all active:scale-95"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   SCULPTED CHAMPIONSHIP SVGS — Crown, Avatar Laurel Wreath, Pedestal Laurels & Star
   ============================================================================ */
function PodiumCrown({ variant }: { variant: 'portal' | 'neon' }) {
  const isNeon = variant === 'neon';
  const gid = `crown-grad-${variant}`;
  const gemId = `crown-gem-${variant}`;

  return (
    <svg
      viewBox="0 0 80 58"
      fill="none"
      aria-hidden="true"
      className="ui-podium-crown w-12 h-9 sm:w-14 sm:h-11 shrink-0"
    >
      <defs>
        <linearGradient id={gid} x1="40" y1="6" x2="40" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF2A6" />
          <stop offset="52%" stopColor="#F0B429" />
          <stop offset="100%" stopColor="#9A630C" />
        </linearGradient>
        <linearGradient id={gemId} x1="40" y1="26" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isNeon ? '#F472B6' : '#3CC67E'} />
          <stop offset="100%" stopColor={isNeon ? '#9333EA' : '#144D2F'} />
        </linearGradient>
      </defs>
      <path
        d="M12 44L8 18L27 30L40 9L53 30L72 18L68 44C59 49 21 49 12 44Z"
        fill={`url(#${gid})`}
        stroke="#FFF6C4"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M12 43C21 47.5 59 47.5 68 43L66.5 49C57 53 23 53 13.5 49L12 43Z"
        fill="#8A570B"
      />
      <circle cx="8" cy="16" r="3.4" fill="#FFF7CC" />
      <circle cx="40" cy="7.5" r="4" fill="#FFF7CC" />
      <circle cx="72" cy="16" r="3.4" fill="#FFF7CC" />
      <polygon
        points="40,24 46.5,32.5 40,41 33.5,32.5"
        fill={`url(#${gemId})`}
        stroke="#FFF2A6"
        strokeWidth="1.1"
      />
      <circle cx="22.5" cy="36.5" r="2.4" fill="#FFF2B2" opacity="0.9" />
      <circle cx="57.5" cy="36.5" r="2.4" fill="#FFF2B2" opacity="0.9" />
    </svg>
  );
}

function AvatarLaurelWreath({
  place,
  variant,
}: {
  place: 1 | 2 | 3;
  variant: 'portal' | 'neon';
}) {
  const color =
    place === 1
      ? { hi: '#FFF2A6', mid: '#EAB308', lo: '#9A630C', glow: 'rgba(250, 204, 21, 0.52)' }
      : place === 2
        ? variant === 'neon'
          ? { hi: '#F1F5FF', mid: '#B6C6E8', lo: '#6476A6', glow: 'rgba(147, 197, 253, 0.45)' }
          : { hi: '#FAF6EE', mid: '#D4CBBF', lo: '#82776B', glow: 'rgba(220, 210, 194, 0.4)' }
        : { hi: '#FED7AA', mid: '#D4814A', lo: '#7F3F1B', glow: 'rgba(234, 138, 76, 0.42)' };

  const gid = `avatar-laurel-${variant}-${place}`;

  return (
    <svg
      viewBox="0 0 140 132"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute -inset-3.5 sm:-inset-4 w-[calc(100%+1.75rem)] h-[calc(100%+1.75rem)] sm:w-[calc(100%+2rem)] sm:h-[calc(100%+2rem)]"
      style={{ filter: `drop-shadow(0 0 10px ${color.glow})` }}
    >
      <defs>
        <linearGradient id={gid} x1="70" y1="12" x2="70" y2="122" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={color.hi} />
          <stop offset="55%" stopColor={color.mid} />
          <stop offset="100%" stopColor={color.lo} />
        </linearGradient>
      </defs>
      {/* Left laurel branch */}
      <g fill={`url(#${gid})`}>
        <path d="M24 34C18 31 14 25 14 19C20 21 25 26 26 33Z" />
        <path d="M18 49C11 46 7 40 7 33C13 35 19 41 20 48Z" />
        <path d="M16 66C9 63 5 57 5 50C11 52 17 58 18 65Z" />
        <path d="M19 83C12 81 8 76 7 69C13 70 19 75 21 82Z" />
        <path d="M27 98C20 97 15 93 13 86C20 86 26 90 29 97Z" />
        <path d="M39 111C32 111 26 108 23 102C30 101 37 104 41 110Z" />
        <path d="M55 119C48 121 41 119 37 114C44 112 51 113 56 118Z" />
      </g>
      {/* Right laurel branch (mirrored) */}
      <g fill={`url(#${gid})`} transform="translate(140, 0) scale(-1, 1)">
        <path d="M24 34C18 31 14 25 14 19C20 21 25 26 26 33Z" />
        <path d="M18 49C11 46 7 40 7 33C13 35 19 41 20 48Z" />
        <path d="M16 66C9 63 5 57 5 50C11 52 17 58 18 65Z" />
        <path d="M19 83C12 81 8 76 7 69C13 70 19 75 21 82Z" />
        <path d="M27 98C20 97 15 93 13 86C20 86 26 90 29 97Z" />
        <path d="M39 111C32 111 26 108 23 102C30 101 37 104 41 110Z" />
        <path d="M55 119C48 121 41 119 37 114C44 112 51 113 56 118Z" />
      </g>
    </svg>
  );
}

function PedestalLaurelEmblem({
  place,
  variant,
}: {
  place: 1 | 2 | 3;
  variant: 'portal' | 'neon';
}) {
  const isFirst = place === 1;
  const strokeColor =
    place === 1
      ? '#FDE68A'
      : place === 2
        ? variant === 'neon'
          ? '#DBEAFE'
          : '#EFE6D8'
        : '#FED7AA';

  const numberStyle =
    place === 1
      ? 'text-[#FFF4C2] drop-shadow-[0_2px_14px_rgba(250,204,21,0.55)]'
      : place === 2
        ? variant === 'neon'
          ? 'text-[#EBF3FF] drop-shadow-[0_2px_12px_rgba(147,197,253,0.45)]'
          : 'text-[#F5EFE6] drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]'
        : 'text-[#FFE0C2] drop-shadow-[0_2px_12px_rgba(234,138,76,0.45)]';

  return (
    <div className="relative inline-flex items-center justify-center select-none">
      {/* Left laurel sprig */}
      <svg
        viewBox="0 0 40 60"
        fill="none"
        aria-hidden="true"
        className={`${isFirst ? 'w-7 h-11 sm:w-9 sm:h-14' : 'w-6 h-9 sm:w-7 sm:h-11'} opacity-90`}
      >
        <g fill={strokeColor}>
          <path d="M22 10C16 9 12 5 12 1C17 2 21 5 23 10Z" />
          <path d="M16 20C10 18 6 14 6 9C11 11 16 14 17 20Z" />
          <path d="M14 31C8 29 5 25 5 20C10 21 15 25 16 31Z" />
          <path d="M17 42C11 41 7 37 7 32C12 33 17 36 18 42Z" />
          <path d="M25 52C19 52 14 49 13 44C19 44 24 47 26 52Z" />
          <path d="M35 58C29 59 24 57 22 53C28 52 33 54 36 58Z" />
        </g>
      </svg>

      <span
        className={`font-display font-bold leading-none -mx-1 sm:-mx-0.5 ${numberStyle} ${
          isFirst ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
        }`}
      >
        {place}
      </span>

      {/* Right laurel sprig (mirrored) */}
      <svg
        viewBox="0 0 40 60"
        fill="none"
        aria-hidden="true"
        className={`${isFirst ? 'w-7 h-11 sm:w-9 sm:h-14' : 'w-6 h-9 sm:w-7 sm:h-11'} opacity-90 scale-x-[-1]`}
      >
        <g fill={strokeColor}>
          <path d="M22 10C16 9 12 5 12 1C17 2 21 5 23 10Z" />
          <path d="M16 20C10 18 6 14 6 9C11 11 16 14 17 20Z" />
          <path d="M14 31C8 29 5 25 5 20C10 21 15 25 16 31Z" />
          <path d="M17 42C11 41 7 37 7 32C12 33 17 36 18 42Z" />
          <path d="M25 52C19 52 14 49 13 44C19 44 24 47 26 52Z" />
          <path d="M35 58C29 59 24 57 22 53C28 52 33 54 36 58Z" />
        </g>
      </svg>
    </div>
  );
}

function ScoreStar({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0 drop-shadow-[0_0_6px_rgba(250,204,21,0.65)]`}
    >
      <path
        d="M12 2.4L14.88 8.24L21.32 9.18L16.66 13.72L17.76 20.14L12 17.11L6.24 20.14L7.34 13.72L2.68 9.18L9.12 8.24L12 2.4Z"
        fill="#FACC15"
        stroke="#FEF08A"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Strict SRS Leaderboard: ONLY Rank, Student Name (with predefined Avatar), and Score.
// Supports both the Heritage Portal theme ('portal') and Cosmic Neon Live view ('neon').
export function LeaderboardTable({
  rows,
  outsideTop10Self,
  emptyMessage = 'No approved scores recorded for this leaderboard yet.',
  showPodium = true,
  variant = 'portal',
}: {
  rows: LeaderboardRow[];
  outsideTop10Self?: LeaderboardRow | null;
  emptyMessage?: string;
  showPodium?: boolean;
  variant?: 'portal' | 'neon';
}) {
  const isNeon = variant === 'neon';

  if (rows.length === 0) {
    return (
      <div
        className={
          isNeon
            ? 'live-neon-table-card px-6 py-14 text-center text-sm text-indigo-200/75'
            : 'ui-surface rounded-2xl px-6 py-12 text-center text-sm text-ink-muted'
        }
      >
        {emptyMessage}
      </div>
    );
  }

  const usePodium = showPodium && rows.length > 0;
  const podiumRows = usePodium ? rows.slice(0, 3) : [];
  // Show full ranked standings table below the podium so #1-#3 also appear with glowing rank medallions
  const tableRows = rows;

  // Arrange podium as [2nd (left), 1st (center), 3rd (right)]
  const podiumSlots: Array<{
    row: LeaderboardRow;
    place: 1 | 2 | 3;
    orderClass: string;
    plinthHeight: string;
  }> = [];
  if (podiumRows[1]) {
    podiumSlots.push({
      row: podiumRows[1],
      place: 2,
      orderClass: 'order-1',
      plinthHeight: 'h-24 sm:h-30',
    });
  }
  if (podiumRows[0]) {
    podiumSlots.push({
      row: podiumRows[0],
      place: 1,
      orderClass: 'order-2',
      plinthHeight: 'h-32 sm:h-40',
    });
  }
  if (podiumRows[2]) {
    podiumSlots.push({
      row: podiumRows[2],
      place: 3,
      orderClass: 'order-3',
      plinthHeight: 'h-20 sm:h-25',
    });
  }

  const renderRankBadge = (rank: number) => {
    if (rank === 1) return <span className="ui-rank-orb ui-rank-orb-1">1</span>;
    if (rank === 2) return <span className="ui-rank-orb ui-rank-orb-2">2</span>;
    if (rank === 3) return <span className="ui-rank-orb ui-rank-orb-3">3</span>;
    return (
      <span
        className={`w-[30px] inline-flex items-center justify-center font-mono tabular-nums text-sm font-semibold ${
          isNeon ? 'text-indigo-200/90' : 'text-ink-secondary'
        }`}
      >
        {rank}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 3D Championship Podium Showcase (Top 3 — ONLY Rank, Student Name + Avatar & Score) */}
      {usePodium && podiumSlots.length > 0 && (
        <div
          className={
            isNeon
              ? 'live-neon-stage px-3 sm:px-8 pt-8 sm:pt-10 pb-0'
              : 'ui-podium-stage rounded-2xl px-3 sm:px-8 pt-8 sm:pt-10 pb-0'
          }
        >
          {/* Atmospheric Sunburst / Cosmic Energy Backdrop */}
          <div className={isNeon ? 'live-neon-rays' : 'ui-podium-rays'} aria-hidden="true" />
          {isNeon && <div className="live-neon-arc" aria-hidden="true" />}

          <div
            className={`relative z-10 max-w-3xl mx-auto grid items-end gap-2 sm:gap-5 ${
              podiumSlots.length === 1
                ? 'grid-cols-1 max-w-xs'
                : podiumSlots.length === 2
                  ? 'grid-cols-2 max-w-lg'
                  : 'grid-cols-3'
            }`}
          >
            {podiumSlots.map(({ row, place, orderClass, plinthHeight }) => {
              const capClass = isNeon
                ? place === 1
                  ? 'live-neon-cap live-neon-cap-1'
                  : place === 2
                    ? 'live-neon-cap live-neon-cap-2'
                    : 'live-neon-cap live-neon-cap-3'
                : place === 1
                  ? 'ui-podium-cap ui-podium-cap-1'
                  : place === 2
                    ? 'ui-podium-cap ui-podium-cap-2'
                    : 'ui-podium-cap ui-podium-cap-3';

              const faceClass = isNeon
                ? place === 1
                  ? 'live-neon-face-1'
                  : place === 2
                    ? 'live-neon-face-2'
                    : 'live-neon-face-3'
                : place === 1
                  ? 'ui-podium-face-1'
                  : place === 2
                    ? 'ui-podium-face-2'
                    : 'ui-podium-face-3';

              const nameplateClass = isNeon
                ? place === 1
                  ? 'live-neon-nameplate-1'
                  : place === 2
                    ? 'live-neon-nameplate-2'
                    : 'live-neon-nameplate-3'
                : place === 1
                  ? 'ui-podium-nameplate ui-podium-nameplate-1'
                  : 'ui-podium-nameplate';

              const avatarRingClass =
                place === 1
                  ? 'border-[3px] border-amber-300 shadow-[0_0_26px_rgba(250,204,21,0.58)]'
                  : place === 2
                    ? isNeon
                      ? 'border-[2.5px] border-blue-200/90 shadow-[0_0_20px_rgba(147,197,253,0.45)]'
                      : 'border-[2.5px] border-[#d6ccbe] shadow-[0_0_16px_rgba(160,145,126,0.38)]'
                    : 'border-[2.5px] border-orange-300/90 shadow-[0_0_20px_rgba(234,138,76,0.45)]';

              return (
                <div
                  key={`${row.rank}-${row.studentName}`}
                  className={`ui-podium-col ${orderClass} flex flex-col items-center`}
                >
                  {/* Floating Crown on #1 */}
                  <div className="h-9 sm:h-11 mb-1 flex items-end justify-center">
                    {place === 1 && <PodiumCrown variant={variant} />}
                  </div>

                  {/* Circular Anime Avatar Medallion Wrapped in Laurel Wreath */}
                  <div className="relative z-20 -mb-4 sm:-mb-5 flex items-center justify-center">
                    <AvatarLaurelWreath place={place} variant={variant} />
                    <AvatarView
                      avatarId={row.avatarId}
                      name={row.studentName}
                      size={place === 1 ? 'podium1' : 'podium2'}
                      className={`relative z-10 ${avatarRingClass}`}
                    />
                  </div>

                  {/* Floating Nameplate (ONLY Student Name + optional (You) + Score) */}
                  <div
                    className={`relative z-10 w-[92%] sm:w-[88%] rounded-t-xl px-2.5 sm:px-3.5 pt-6 sm:pt-7 pb-3 text-center ${nameplateClass}`}
                  >
                    <div
                      className={`font-display font-bold leading-tight truncate ${
                        place === 1 ? 'text-base sm:text-xl' : 'text-sm sm:text-lg'
                      } ${isNeon ? 'text-white' : 'text-ink'}`}
                      title={row.studentName}
                    >
                      {row.studentName}
                    </div>
                    {row.isCurrentUser && (
                      <div
                        className={`mt-0.5 font-mono text-[10px] font-semibold ${
                          isNeon ? 'text-violet-300' : 'text-accent'
                        }`}
                      >
                        (You)
                      </div>
                    )}
                    <div
                      className={`mt-1.5 inline-flex items-center justify-center gap-1.5 font-mono tabular-nums font-bold ${
                        place === 1 ? 'text-xs sm:text-sm' : 'text-[11px] sm:text-xs'
                      } ${isNeon ? 'text-amber-200' : 'text-accent'}`}
                    >
                      <ScoreStar className={place === 1 ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-3.5 h-3.5'} />
                      <span>{row.score} pts</span>
                    </div>
                  </div>

                  {/* 3D Metallic Stepped Pedestal Block with Laurel-Flanked Rank */}
                  <div className="w-full">
                    <div className={capClass} aria-hidden="true" />
                    <div
                      className={`${faceClass} ${plinthHeight} w-full flex items-center justify-center relative`}
                    >
                      <PedestalLaurelEmblem place={place} variant={variant} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ranked Standings Table (Strictly Rank, Student Name + Avatar, Score) */}
      {tableRows.length > 0 && (
        <div className={isNeon ? 'live-neon-table-card' : 'ui-surface rounded-2xl overflow-hidden'}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className={
                    isNeon
                      ? 'live-neon-table-head text-[11px] uppercase tracking-[0.14em]'
                      : 'ui-table-head text-[11px] uppercase tracking-[0.12em]'
                  }
                >
                  <th className="py-3.5 px-5 w-24">#</th>
                  <th className="py-3.5 px-5">Student Name</th>
                  <th className="py-3.5 px-5 text-right w-40">Score</th>
                </tr>
              </thead>
              <tbody className={isNeon ? 'text-sm' : 'divide-y divide-subtle text-sm'}>
                {tableRows.map((row, idx) => {
                  const rowClass = isNeon
                    ? `live-neon-row ${row.rank === 1 || row.isCurrentUser ? 'live-neon-row-top' : ''}`
                    : `${
                        row.isCurrentUser
                          ? 'bg-[var(--accent-soft)]'
                          : row.rank === 1
                            ? 'bg-amber-500/[0.08] dark:bg-amber-400/[0.1]'
                            : row.rank === 2
                              ? 'bg-[var(--brown-soft)]'
                              : row.rank === 3
                                ? 'bg-orange-500/[0.06] dark:bg-orange-400/[0.08]'
                                : 'bg-transparent'
                      } ui-row-hover`;

                  const avatarBorder =
                    row.rank === 1
                      ? 'border-amber-400/80 shadow-[0_0_10px_rgba(250,204,21,0.38)]'
                      : row.rank === 2
                        ? isNeon
                          ? 'border-blue-200/70'
                          : 'border-[var(--brown-border)]'
                        : row.rank === 3
                          ? 'border-orange-300/75'
                          : isNeon
                            ? 'border-indigo-400/35'
                            : 'border-subtle';

                  return (
                    <tr key={`${row.rank}-${row.studentName}-${idx}`} className={rowClass}>
                      <td className="py-3.5 px-5">{renderRankBadge(row.rank)}</td>
                      <td className="py-3.5 px-5">
                        <div className="inline-flex items-center gap-3 min-w-0">
                          <AvatarView
                            avatarId={row.avatarId}
                            name={row.studentName}
                            size="sm"
                            className={`border-2 ${avatarBorder}`}
                          />
                          <span
                            className={`font-medium truncate ${
                              isNeon ? 'text-indigo-50' : 'text-ink'
                            }`}
                          >
                            {row.studentName}
                          </span>
                          {row.isCurrentUser && (
                            <span
                              className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold shrink-0 ${
                                isNeon
                                  ? 'bg-violet-500/35 text-violet-100 border border-violet-400/40'
                                  : 'bg-[var(--accent-soft)] text-accent border border-[var(--accent-border)]'
                              }`}
                            >
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div
                          className={`inline-flex items-center justify-end gap-1.5 font-mono tabular-nums font-bold ${
                            isNeon ? 'text-amber-200' : 'text-accent'
                          }`}
                        >
                          <ScoreStar className="w-3.5 h-3.5" />
                          <span>{row.score} pts</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {outsideTop10Self && (
        <div
          className={
            isNeon
              ? 'live-neon-table-card px-5 py-4 flex items-center justify-between gap-4'
              : 'ui-surface rounded-2xl border-[var(--accent-border)] px-5 py-4 flex items-center justify-between gap-4'
          }
          style={
            isNeon
              ? undefined
              : { boxShadow: 'var(--shadow-sm), 0 0 18px -6px var(--glow-forest)' }
          }
        >
          <div className="flex items-center gap-3 min-w-0">
            <AvatarView
              avatarId={outsideTop10Self.avatarId}
              name={outsideTop10Self.studentName}
              size="sm"
              className="border-2 border-[var(--accent-border)]"
            />
            <div className={`text-sm flex flex-wrap items-center gap-2 ${isNeon ? 'text-indigo-50' : 'text-ink'}`}>
              <span className={`font-mono text-xs font-semibold ${isNeon ? 'text-violet-300' : 'text-accent'}`}>
                Your Standing
              </span>
              <span aria-hidden="true" className={isNeon ? 'text-indigo-400/60' : 'text-ink-muted'}>
                ·
              </span>
              <span className="font-mono tabular-nums font-bold">
                Rank #{outsideTop10Self.rank}
              </span>
              <span aria-hidden="true" className={isNeon ? 'text-indigo-400/60' : 'text-ink-muted'}>
                ·
              </span>
              <span>{outsideTop10Self.studentName}</span>
            </div>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 font-mono tabular-nums font-bold text-sm shrink-0 ${
              isNeon ? 'text-amber-200' : 'text-accent'
            }`}
          >
            <ScoreStar className="w-3.5 h-3.5" />
            <span>{outsideTop10Self.score} pts</span>
          </div>
        </div>
      )}
    </div>
  );
}
