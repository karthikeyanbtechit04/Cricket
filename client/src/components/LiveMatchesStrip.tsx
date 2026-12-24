import { useEffect, useState } from 'react';
import {
  Activity,
  Calendar,
  ChevronRight,
  KeyRound,
  PlayCircle,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api';
import type { ExternalLiveMatch, LiveMatchesSnapshot } from '../types';

type MatchFilter = 'live' | 'upcoming' | 'all' | 't20' | 'odi' | 'test';

interface LiveMatchesStripProps {
  onSelectMatch: (match: ExternalLiveMatch) => void;
}

const FILTER_TABS: { id: MatchFilter; label: string }[] = [
  { id: 'live', label: 'Live Now' },
  { id: 'upcoming', label: 'Future Matches' },
  { id: 'all', label: 'Live + Future' },
  { id: 't20', label: 'T20' },
  { id: 'odi', label: 'ODI' },
  { id: 'test', label: 'Test' },
];

function formatShortIST(dateTimeGMT: string | null): string {
  if (!dateTimeGMT) return 'Date TBA';
  const normalized = dateTimeGMT.endsWith('Z') ? dateTimeGMT : `${dateTimeGMT}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return 'Date TBA';
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function LiveMatchesStrip({ onSelectMatch }: LiveMatchesStripProps) {
  const [filter, setFilter] = useState<MatchFilter>('live');
  const [snapshot, setSnapshot] = useState<LiveMatchesSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadSnapshot = async (activeFilter: MatchFilter, force = false) => {
    try {
      const data = force
        ? await api.refreshLiveMatches(activeFilter)
        : await api.liveMatches(activeFilter);
      setSnapshot(data);
    } catch {
      // Keep previous snapshot on transient failure
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadSnapshot(filter, false);
    const id = window.setInterval(() => {
      void loadSnapshot(filter, false);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [filter]);

  const handleRefresh = () => {
    setRefreshing(true);
    void loadSnapshot(filter, true);
  };

  const counts = snapshot?.counts ?? { all: 0, live: 0, upcoming: 0, t20: 0, odi: 0, test: 0 };
  const externalMatches = snapshot?.matches ?? [];

  return (
    <section
      aria-label="Real-time API live scores and future matches"
      className="glass-panel rounded-3xl border border-pitch-700/80 p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-400/35">
            <Radio className="h-4 w-4 text-rose-400" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                Real-Time Cricket Scores
              </h1>
              {snapshot?.configured && (
                <span className="rounded-full bg-turf-500/15 border border-turf-500/35 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-turf-400">
                  Live API Only
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              100% real API data — click any match for full scorecard, toss, venue & live video links
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {snapshot?.lastUpdated && (
            <span className="text-[11px] text-slate-400 tabular-nums hidden sm:inline">
              Updated {new Date(snapshot.lastUpdated).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-pitch-700 bg-pitch-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-turf-500/50 hover:text-white disabled:opacity-50 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Format Filter Pills (counts strictly from API) */}
      <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
        {FILTER_TABS.map(({ id, label }) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                active
                  ? 'bg-gradient-to-r from-turf-400 to-turf-500 text-pitch-950 border-turf-400 shadow-lg shadow-turf-500/25'
                  : 'bg-pitch-900/70 text-slate-300 border-pitch-700 hover:border-slate-500 hover:text-white'
              }`}
            >
              {label}
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                  active ? 'bg-pitch-950/20 text-pitch-950' : 'bg-pitch-800 text-slate-400'
                }`}
              >
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* API Error notice */}
      {snapshot?.error && (
        <p role="alert" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Live API notice: {snapshot.error}
          {snapshot.stale ? ' (showing last cached API scores)' : ''}
        </p>
      )}

      {/* Real-world API Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* Loading skeletons */}
        {loading &&
          Array.from({ length: 6 }, (_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-pitch-700 bg-pitch-900/70 p-4 animate-pulse"
            >
              <div className="h-4 w-20 rounded-full bg-pitch-700 mb-3" />
              <div className="h-5 w-48 rounded bg-pitch-700 mb-2" />
              <div className="h-7 w-36 rounded bg-pitch-700" />
            </div>
          ))}

        {/* Real API LIVE & UPCOMING match cards ONLY */}
        {!loading &&
          externalMatches.map((m) => {
            const watchUrl = m.videoLinks[0]?.url;
            return (
              <div
                key={m.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectMatch(m)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectMatch(m);
                  }
                }}
                className={`match-card cursor-pointer rounded-2xl border p-4 flex flex-col justify-between gap-3 text-left ${
                  m.isLive
                    ? 'border-pitch-700/90 hover:border-turf-400/60'
                    : 'border-amber-400/25 hover:border-amber-400/60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    {m.isLive ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/35 px-2.5 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                        Live
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                        <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                        Upcoming
                      </span>
                    )}
                    <span className="rounded-md bg-pitch-800 border border-pitch-700 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                      {m.matchTypeLabel}
                    </span>
                  </div>

                  <div className="text-sm font-bold text-white leading-snug line-clamp-2">
                    {m.name}
                  </div>

                  {m.latestScore ? (
                    <>
                      <div className="mt-3 flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black text-white tabular-nums">
                          {m.latestScore.runs}/{m.latestScore.wickets}
                          <span className="ml-1.5 text-xs font-semibold text-slate-300">
                            ({m.latestScore.oversText} ov · {m.latestScore.legalBalls}b)
                          </span>
                        </div>
                        <span className="rounded-lg bg-amber-500/15 border border-amber-400/25 px-2 py-0.5 text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                          RR {m.latestScore.runRate.toFixed(2)}
                        </span>
                      </div>

                      {m.scores.length >= 2 && (
                        <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          1st Inn: {m.scores[0].runs}/{m.scores[0].wickets} ({m.scores[0].oversText} ov)
                        </div>
                      )}

                      <div className="mt-1.5 text-xs font-medium text-emerald-300/95">
                        {m.requiredRunRate !== null && m.requiredRuns !== null && m.ballsRemaining !== null
                          ? `Need ${m.requiredRuns} in ${m.ballsRemaining}b · RRR ${m.requiredRunRate.toFixed(2)}`
                          : m.status}
                      </div>
                    </>
                  ) : (
                    <div className="mt-3 space-y-1">
                      <div className="text-xs font-semibold text-amber-300">
                        Starts {formatShortIST(m.dateTimeGMT)} IST
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {m.venue || m.status}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-pitch-700/60 pt-2.5 text-[11px]">
                  {watchUrl ? (
                    <a
                      href={watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-400/35 px-2.5 py-1 font-bold text-rose-200 hover:bg-rose-500/25 transition"
                    >
                      <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Watch Live
                    </a>
                  ) : (
                    <span />
                  )}
                  <span className="inline-flex items-center gap-0.5 font-semibold text-turf-400 hover:text-turf-300">
                    Match Details <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </div>
            );
          })}

        {/* Missing API key hint */}
        {!loading && snapshot && !snapshot.configured && (
          <div className="rounded-2xl border border-dashed border-amber-400/40 bg-amber-500/5 p-5 sm:col-span-2 lg:col-span-3 flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-bold text-amber-300">API Key Required for Real Live Scores</div>
              <p>
                Add <code className="rounded bg-pitch-800 px-1 py-0.5 text-amber-200">CRICKET_API_KEY</code> from{' '}
                <a href="https://cricketdata.org" target="_blank" rel="noreferrer" className="text-turf-400 underline">
                  cricketdata.org
                </a>{' '}
                into <code className="rounded bg-pitch-800 px-1 py-0.5">.env</code> and restart the server.
              </p>
            </div>
          </div>
        )}

        {/* Empty filter state */}
        {!loading && snapshot?.configured && externalMatches.length === 0 && (
          <div className="rounded-2xl border border-pitch-700 bg-pitch-900/70 p-6 text-sm text-slate-300 flex items-center justify-center gap-2 sm:col-span-2 lg:col-span-3">
            <Activity className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            No {filter === 'all' ? 'live or upcoming' : filter.toUpperCase()} matches returned by the API right now.
          </div>
        )}
      </div>
    </section>
  );
}
