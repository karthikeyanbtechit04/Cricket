import { useEffect, useState } from 'react';
import { Activity, KeyRound, Radio, RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { ExternalLiveMatch, LiveMatchesSnapshot, MatchSummary } from '../types';

type MatchFilter = 'all' | 'live' | 't20' | 'odi' | 'test';

interface LiveMatchesStripProps {
  demoMatch: MatchSummary | null;
}

const FILTER_TABS: { id: MatchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live Now' },
  { id: 't20', label: 'T20' },
  { id: 'odi', label: 'ODI' },
  { id: 'test', label: 'Test' },
];

export function LiveMatchesStrip({ demoMatch }: LiveMatchesStripProps) {
  const [filter, setFilter] = useState<MatchFilter>('all');
  const [snapshot, setSnapshot] = useState<LiveMatchesSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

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

  const selectedMatch: ExternalLiveMatch | null =
    snapshot?.matches.find((m) => m.id === selectedMatchId) ?? null;

  const counts = snapshot?.counts ?? { all: 0, live: 0, t20: 0, odi: 0, test: 0 };

  return (
    <section
      aria-label="Live match types and real-time scores"
      className="rounded-2xl border border-pitch-700/80 bg-pitch-900/95 p-3.5 sm:p-4 space-y-3"
    >
      {/* Header + Format Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-turf-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">Match Types & Live Scores</h2>
          {snapshot?.configured && (
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              LIVE API
            </span>
          )}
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
            className="inline-flex items-center gap-1 rounded-lg border border-pitch-700 bg-pitch-850 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-turf-500/50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Match Type Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
        {FILTER_TABS.map(({ id, label }) => {
          const active = filter === id;
          const badgeCount = counts[id] + (id === 'all' || id === 'live' || id === 't20' ? (demoMatch ? 1 : 0) : 0);
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                setSelectedMatchId(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'bg-turf-500 text-pitch-950 border-turf-400'
                  : 'bg-pitch-850 text-slate-300 border-pitch-700 hover:border-slate-500 hover:text-white'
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

      {/* Error notice if API rate-limited or unreachable */}
      {snapshot?.error && (
        <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          Live API notice: {snapshot.error}
          {snapshot.stale ? ' (showing last cached scores)' : ''}
        </p>
      )}

      {/* Horizontal cards row: Real API live matches + Demo match */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {/* Always-live WebSocket Demo card (matches All, Live Now, T20) */}
        {(filter === 'all' || filter === 'live' || filter === 't20') && demoMatch && (
          <div className="rounded-xl border border-turf-500/40 bg-gradient-to-br from-turf-500/10 to-pitch-850 p-3 text-left">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                Live · WS
              </span>
              <span className="text-[10px] font-semibold uppercase text-turf-400">
                T5 DEMO
              </span>
            </div>
            <div className="truncate text-xs font-semibold text-white">{demoMatch.title}</div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <div className="text-lg font-extrabold text-white tabular-nums">
                {demoMatch.teamScore}/{demoMatch.teamWickets}{' '}
                <span className="text-xs font-semibold text-slate-300">
                  ({demoMatch.overs} ov · {demoMatch.legalBalls}b)
                </span>
              </div>
              <div className="text-xs font-bold text-amber-400 tabular-nums">
                RR {demoMatch.runRate.toFixed(2)}
              </div>
            </div>
            <div className="mt-1 truncate text-[11px] text-emerald-300/90">
              {demoMatch.statusText}
            </div>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && (
          <div className="rounded-xl border border-pitch-700 bg-pitch-850 p-3 animate-pulse">
            <div className="h-3 w-24 rounded bg-pitch-700 mb-2" />
            <div className="h-5 w-40 rounded bg-pitch-700 mb-2" />
            <div className="h-3 w-32 rounded bg-pitch-700" />
          </div>
        )}

        {/* Real-world Cricket API match cards */}
        {snapshot?.matches.slice(0, 8).map((m) => {
          const isSelected = selectedMatchId === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMatchId(isSelected ? null : m.id)}
              className={`rounded-xl border p-3 text-left transition ${
                isSelected
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-pitch-700 bg-pitch-850 hover:border-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    m.isLive
                      ? 'bg-rose-500/20 text-rose-300'
                      : m.matchEnded
                        ? 'bg-pitch-700 text-slate-300'
                        : 'bg-sky-500/20 text-sky-300'
                  }`}
                >
                  {m.isLive && <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />}
                  {m.isLive ? 'Live' : m.matchEnded ? 'Final' : 'Upcoming'}
                </span>
                <span className="text-[10px] font-bold uppercase text-amber-300">
                  {m.matchTypeLabel}
                </span>
              </div>

              <div className="truncate text-xs font-semibold text-white">{m.name}</div>

              {m.latestScore ? (
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <div className="text-lg font-extrabold text-white tabular-nums">
                    {m.latestScore.runs}/{m.latestScore.wickets}{' '}
                    <span className="text-xs font-semibold text-slate-300">
                      ({m.latestScore.oversText} ov · {m.latestScore.legalBalls}b)
                    </span>
                  </div>
                  <div className="text-xs font-bold text-amber-400 tabular-nums shrink-0">
                    RR {m.latestScore.runRate.toFixed(2)}
                  </div>
                </div>
              ) : (
                <div className="mt-1.5 text-xs text-slate-400">Toss / First ball awaited</div>
              )}

              <div className="mt-1 truncate text-[11px] text-emerald-300/90">
                {m.requiredRunRate !== null && m.requiredRuns !== null && m.ballsRemaining !== null
                  ? `Need ${m.requiredRuns} in ${m.ballsRemaining}b · RRR ${m.requiredRunRate.toFixed(2)}`
                  : m.status}
              </div>
            </button>
          );
        })}

        {/* Honest setup card when CRICKET_API_KEY is not configured yet */}
        {!loading && snapshot && !snapshot.configured && (
          <div className="rounded-xl border border-dashed border-amber-400/40 bg-amber-500/5 p-3 sm:col-span-1 lg:col-span-2 flex items-start gap-2.5">
            <KeyRound className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-semibold text-amber-300">
                Connect Real Live Matches (T20, ODI, Test)
              </div>
              <p className="leading-relaxed">
                Get a free API key from{' '}
                <a
                  href="https://cricketdata.org"
                  target="_blank"
                  rel="noreferrer"
                  className="text-turf-400 underline hover:text-turf-300"
                >
                  cricketdata.org
                </a>
                , paste <code className="rounded bg-pitch-800 px-1 py-0.5 text-amber-200">CRICKET_API_KEY=your_key</code> into <code className="rounded bg-pitch-800 px-1 py-0.5">.env</code>, and restart — live international/IPL scores with balls, CRR & RRR will appear here instantly.
              </p>
            </div>
          </div>
        )}

        {/* Empty filter state when API is configured */}
        {!loading && snapshot?.configured && snapshot.matches.length === 0 && (filter === 'odi' || filter === 'test') && (
          <div className="rounded-xl border border-pitch-700 bg-pitch-850 p-3 text-xs text-slate-400 flex items-center gap-2">
            <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
            No {filter.toUpperCase()} matches returned by the live API right now.
          </div>
        )}
      </div>

      {/* Expanded live scorecard for selected API match */}
      {selectedMatch && (
        <div className="rounded-xl border border-amber-400/40 bg-pitch-950/70 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-white">{selectedMatch.name}</div>
              {selectedMatch.venue && (
                <div className="text-[11px] text-slate-400">{selectedMatch.venue}</div>
              )}
            </div>
            <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              {selectedMatch.matchTypeLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {selectedMatch.scores.map((sc, i) => (
              <div
                key={i}
                className="rounded-lg border border-pitch-700 bg-pitch-900 px-3 py-2 flex items-center justify-between"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] text-slate-400">{sc.inning}</div>
                  <div className="text-base font-extrabold text-white tabular-nums">
                    {sc.runs}/{sc.wickets}{' '}
                    <span className="text-xs font-medium text-slate-300">
                      ({sc.oversText} ov · {sc.legalBalls} balls)
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase text-slate-500">CRR</div>
                  <div className="text-sm font-bold text-amber-400 tabular-nums">
                    {sc.runRate.toFixed(2)}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-emerald-300 font-medium">{selectedMatch.status}</span>
            {selectedMatch.requiredRunRate !== null && (
              <span className="rounded-lg bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300 tabular-nums">
                Target {selectedMatch.targetRuns} · RRR {selectedMatch.requiredRunRate.toFixed(2)} ({selectedMatch.ballsRemaining} balls left)
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
