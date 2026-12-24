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
import type { ExternalLiveMatch, LiveMatchesSnapshot, MatchSummary } from '../types';

type MatchFilter = 'all' | 'live' | 'upcoming' | 't20' | 'odi' | 'test';

interface LiveMatchesStripProps {
  demoMatch: MatchSummary | null;
  onSelectMatch: (match: ExternalLiveMatch) => void;
}

const FILTER_TABS: { id: MatchFilter; label: string }[] = [
  { id: 'all', label: 'Live + Future' },
  { id: 'live', label: 'Live Now' },
  { id: 'upcoming', label: 'Future Matches' },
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

export function LiveMatchesStrip({ demoMatch, onSelectMatch }: LiveMatchesStripProps) {
  const [filter, setFilter] = useState<MatchFilter>('all');
  const [snapshot, setSnapshot] = useState<LiveMatchesSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAll, setShowAll] = useState(false);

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
  const visibleMatches = showAll ? externalMatches : externalMatches.slice(0, 8);
  const showDemoCard =
    Boolean(demoMatch) && (filter === 'all' || filter === 'live' || filter === 't20');

  return (
    <section
      aria-label="Live scores and future matches"
      className="glass-panel rounded-3xl border border-pitch-700/80 p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-400/30">
            <Radio className="h-4 w-4 text-rose-400" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                Live & Future Matches
              </h2>
              {snapshot?.configured && (
                <span className="rounded-full bg-turf-500/15 border border-turf-500/35 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-turf-400">
                  Live API
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Click any match card for full scorecard, toss, venue & live video links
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

      {/* Format Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
        {FILTER_TABS.map(({ id, label }) => {
          const active = filter === id;
          const badgeCount =
            counts[id] + (id === 'all' || id === 'live' || id === 't20' ? (demoMatch ? 1 : 0) : 0);
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                setShowAll(false);
              }}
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
                {badgeCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* API Error notice */}
      {snapshot?.error && (
        <p role="alert" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Live API notice: {snapshot.error}
          {snapshot.stale ? ' (showing cached scores)' : ''}
        </p>
      )}

      {/* Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* Always-live WebSocket Demo card */}
        {showDemoCard && demoMatch && (
          <div className="match-card rounded-2xl border border-turf-500/45 p-3.5 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/35 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                  Live · WS
                </span>
                <span className="rounded-md bg-turf-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-turf-400">
                  T5 Demo
                </span>
              </div>
              <div className="truncate text-sm font-bold text-white">{demoMatch.title}</div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <div className="text-2xl font-black text-white tabular-nums">
                  {demoMatch.teamScore}/{demoMatch.teamWickets}
                  <span className="ml-1.5 text-xs font-semibold text-slate-300">
                    ({demoMatch.overs} · {demoMatch.legalBalls}b)
                  </span>
                </div>
                <span className="rounded-lg bg-amber-500/15 border border-amber-400/25 px-2 py-0.5 text-xs font-extrabold text-amber-400 tabular-nums">
                  RR {demoMatch.runRate.toFixed(2)}
                </span>
              </div>
              <div className="mt-1.5 truncate text-xs text-emerald-300/95 font-medium">
                {demoMatch.statusText}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-pitch-700/60 pt-2 text-[11px]">
              <a
                href="#live-scoreboard"
                className="inline-flex items-center gap-1 font-semibold text-turf-400 hover:text-turf-300"
              >
                Live Ball Feed <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </a>
              <span className="text-slate-500 tabular-nums">Loop #{demoMatch.loopNumber}</span>
            </div>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && (
          <div className="rounded-2xl border border-pitch-700 bg-pitch-900/70 p-4 animate-pulse">
            <div className="h-4 w-24 rounded-full bg-pitch-700 mb-3" />
            <div className="h-5 w-44 rounded bg-pitch-700 mb-2" />
            <div className="h-7 w-32 rounded bg-pitch-700" />
          </div>
        )}

        {/* Real-world LIVE & UPCOMING match cards */}
        {visibleMatches.map((m) => {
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
              className={`match-card cursor-pointer rounded-2xl border p-3.5 flex flex-col justify-between gap-2 text-left ${
                m.isLive ? 'border-pitch-700/90 hover:border-turf-400/60' : 'border-amber-400/25 hover:border-amber-400/60'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  {m.isLive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/35 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                      Live
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                      <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                      Upcoming
                    </span>
                  )}
                  <span className="rounded-md bg-pitch-800 border border-pitch-700 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                    {m.matchTypeLabel}
                  </span>
                </div>

                <div className="truncate text-sm font-bold text-white">{m.name}</div>

                {m.latestScore ? (
                  <>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <div className="text-2xl font-black text-white tabular-nums">
                        {m.latestScore.runs}/{m.latestScore.wickets}
                        <span className="ml-1.5 text-xs font-semibold text-slate-300">
                          ({m.latestScore.oversText} · {m.latestScore.legalBalls}b)
                        </span>
                      </div>
                      <span className="rounded-lg bg-amber-500/15 border border-amber-400/25 px-2 py-0.5 text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                        RR {m.latestScore.runRate.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-1.5 truncate text-xs font-medium text-emerald-300/95">
                      {m.requiredRunRate !== null && m.requiredRuns !== null && m.ballsRemaining !== null
                        ? `Need ${m.requiredRuns} in ${m.ballsRemaining}b · RRR ${m.requiredRunRate.toFixed(2)}`
                        : m.status}
                    </div>
                  </>
                ) : (
                  <div className="mt-2.5 space-y-1">
                    <div className="text-xs font-semibold text-amber-300">
                      Starts {formatShortIST(m.dateTimeGMT)} IST
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {m.venue || m.status}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-pitch-700/60 pt-2 text-[11px]">
                {watchUrl ? (
                  <a
                    href={watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-400/35 px-2 py-0.5 font-bold text-rose-200 hover:bg-rose-500/25 transition"
                  >
                    <PlayCircle className="h-3 w-3" aria-hidden="true" />
                    Watch Live
                  </a>
                ) : (
                  <span />
                )}
                <span className="inline-flex items-center gap-0.5 font-semibold text-slate-300 hover:text-white">
                  Details <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </span>
              </div>
            </div>
          );
        })}

        {/* Missing API key hint */}
        {!loading && snapshot && !snapshot.configured && (
          <div className="rounded-2xl border border-dashed border-amber-400/40 bg-amber-500/5 p-4 sm:col-span-1 lg:col-span-2 flex items-start gap-2.5">
            <KeyRound className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-semibold text-amber-300">
                Connect Real Live & Upcoming Matches
              </div>
              <p>
                Add <code className="rounded bg-pitch-800 px-1 py-0.5 text-amber-200">CRICKET_API_KEY</code> from{' '}
                <a href="https://cricketdata.org" target="_blank" rel="noreferrer" className="text-turf-400 underline">
                  cricketdata.org
                </a>{' '}
                into <code className="rounded bg-pitch-800 px-1 py-0.5">.env</code> and restart.
              </p>
            </div>
          </div>
        )}

        {/* Empty filter state */}
        {!loading && snapshot?.configured && externalMatches.length === 0 && !showDemoCard && (
          <div className="rounded-2xl border border-pitch-700 bg-pitch-900/70 p-4 text-xs text-slate-400 flex items-center gap-2 sm:col-span-2 lg:col-span-3">
            <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
            No live or upcoming {filter.toUpperCase()} matches right now.
          </div>
        )}
      </div>

      {/* Show all / Show less toggle */}
      {externalMatches.length > 8 && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded-full border border-pitch-700 bg-pitch-900/80 px-4 py-1.5 text-xs font-semibold text-slate-200 hover:border-turf-400/50 hover:text-white transition"
          >
            {showAll ? 'Show fewer matches' : `Show all ${externalMatches.length} live & future matches`}
          </button>
        </div>
      )}
    </section>
  );
}
