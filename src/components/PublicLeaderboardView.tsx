import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../api';
import { LeaderboardRow } from '../types';
import { CollegeLogo, LeaderboardTable, SkeletonRows } from './CommonUI';

interface PublicLeaderboardViewProps {
  token: string;
  onExit: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
}

function KickerLaurel({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 28"
      fill="none"
      aria-hidden="true"
      className={`w-4 h-4 shrink-0 ${flip ? 'scale-x-[-1]' : ''}`}
    >
      <g fill={flip ? '#C4B5FD' : '#FDE047'}>
        <path d="M13 4C9 3 6 1 6 0C10 0 13 2 14 4Z" />
        <path d="M10 10C6 9 3 6 3 3C7 4 10 6 11 10Z" />
        <path d="M9 17C5 16 2 13 2 10C6 10 9 13 10 17Z" />
        <path d="M12 23C8 23 5 21 4 18C8 18 11 20 13 23Z" />
        <path d="M19 27C15 28 11 27 9 24C13 23 17 24 20 27Z" />
      </g>
    </svg>
  );
}

export function PublicLeaderboardView({
  token,
  onExit,
}: PublicLeaderboardViewProps) {
  const [data, setData] = useState<{
    scopeType: string;
    title: string;
    clubCategory: string | null;
    collegeName: string;
    collegeLogoUrl: string;
    academicYear: string;
    updatedAt: string;
    rows: LeaderboardRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchBoard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<any>(`/public/leaderboard/${encodeURIComponent(token)}`, {
        skipAuth: true,
      });
      setData(res);
    } catch (err: any) {
      setData(null);
      setError(err?.message || 'This public leaderboard link is invalid or has been revoked.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchBoard();
    const timer = setInterval(fetchBoard, 30000);
    return () => clearInterval(timer);
  }, [fetchBoard]);

  return (
    <div className="live-neon-page flex flex-col">
      <header className="live-neon-header px-5 lg:px-10 py-3.5 flex items-center justify-between gap-6 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <CollegeLogo
            logoUrl={data?.collegeLogoUrl}
            collegeName={data?.collegeName || 'PW Institute of Innovation'}
            size="sm"
          />
          <span className="font-display italic font-semibold text-white text-xl truncate drop-shadow-[0_0_12px_rgba(139,92,246,0.4)]">
            {data?.collegeName || 'PW Institute of Innovation'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onExit}
            className="live-neon-btn-ghost inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono font-semibold rounded-xl whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Portal
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-5 lg:px-8 py-8 sm:py-10 space-y-6 ui-view-enter">
        {loading && !data ? (
          <div className="live-neon-table-card">
            <SkeletonRows rows={6} />
          </div>
        ) : error ? (
          <div className="live-neon-table-card border-rose-500/40 p-10 text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
            <h1 className="text-lg font-display font-bold text-white">Link Unavailable</h1>
            <p className="text-sm text-indigo-200/80 max-w-md mx-auto">{error}</p>
            <button
              type="button"
              onClick={onExit}
              className="mt-2 inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-mono font-semibold rounded-xl live-neon-btn"
            >
              Return to Sign In
            </button>
          </div>
        ) : data ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 px-1">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-indigo-200/90 flex flex-wrap items-center gap-2">
                  <KickerLaurel />
                  <span>Live Public Standings</span>
                  <span aria-hidden="true" className="text-violet-400">·</span>
                  <span>AY {data.academicYear}</span>
                  {data.clubCategory && (
                    <>
                      <span aria-hidden="true" className="text-violet-400">·</span>
                      <span>{data.clubCategory}</span>
                    </>
                  )}
                  <KickerLaurel flip />
                </div>
                <h1 className="mt-2 text-3xl sm:text-5xl font-display font-bold tracking-[-0.025em] live-neon-title">
                  {data.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={fetchBoard}
                className="live-neon-btn inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-mono font-semibold rounded-xl whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <LeaderboardTable rows={data.rows} variant="neon" />

            <p className="text-xs text-indigo-300/65 text-center pt-1">
              View-only institutional leaderboard · Only Rank, Student Name, and approved Score are displayed.
            </p>
          </>
        ) : null}
      </main>
    </div>
  );
}
