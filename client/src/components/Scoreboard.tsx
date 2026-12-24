import { Sparkles, Users } from 'lucide-react';
import type { BallDTO, InningsSummaryDTO, MatchSummary } from '../types';

interface ScoreboardProps {
  match: MatchSummary | null;
  balls: BallDTO[];
  onlineCount: number;
  summary: InningsSummaryDTO | null;
}

function ballBadgeClass(ball: BallDTO): string {
  if (ball.isWicket) return 'bg-rose-500 text-white border-rose-400';
  if (ball.runsBatter === 6) return 'bg-amber-500 text-pitch-950 border-amber-300';
  if (ball.runsBatter === 4) return 'bg-turf-500 text-pitch-950 border-turf-400';
  if (ball.extraType !== 'none') return 'bg-sky-500/25 text-sky-200 border-sky-400/40';
  if (ball.totalRuns === 0) return 'bg-pitch-800 text-slate-400 border-pitch-700';
  return 'bg-pitch-700 text-slate-100 border-slate-600/60';
}

export function Scoreboard({ match, balls, onlineCount, summary }: ScoreboardProps) {
  if (!match) {
    return (
      <section
        aria-label="Loading scoreboard"
        className="rounded-2xl border border-pitch-700/80 bg-pitch-900 p-4 sm:p-5 animate-pulse"
      >
        <div className="flex justify-between mb-4">
          <div className="h-4 w-36 rounded bg-pitch-800" />
          <div className="h-4 w-20 rounded bg-pitch-800" />
        </div>
        <div className="h-10 w-44 rounded bg-pitch-800 mb-3" />
        <div className="h-4 w-60 rounded bg-pitch-800" />
      </section>
    );
  }

  const loopBalls = balls.filter((b) => b.loopId === match.currentLoopId);
  const currentInningsBalls = loopBalls.filter((b) => b.innings === match.currentInnings);
  const latestBall = currentInningsBalls[currentInningsBalls.length - 1];
  const recentBalls = currentInningsBalls.slice(-8);

  const battingShort =
    match.battingTeam === match.teamA ? match.teamAShort : match.teamBShort;
  const bowlingShort =
    match.bowlingTeam === match.teamA ? match.teamAShort : match.teamBShort;

  return (
    <section
      aria-label="Live scoreboard"
      aria-live="polite"
      className="relative overflow-hidden rounded-2xl border border-pitch-700/90 bg-gradient-to-br from-pitch-850 via-pitch-900 to-[#08121B] p-4 sm:p-5 shadow-xl shadow-black/40"
    >
      {/* Subtle stadium floodlight glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-turf-500/10 blur-3xl"
      />

      {/* Top row: Match meta + live online count */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-rose-300 border border-rose-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
            {match.status === 'completed' ? 'Loop End' : 'Live'}
          </span>
          <span className="truncate text-xs text-slate-400">
            Inn {match.currentInnings} · {match.oversPerInnings} ov · Loop #{match.loopNumber}
          </span>
        </div>

        <span
          className="inline-flex items-center gap-1 rounded-full bg-pitch-800 px-2.5 py-0.5 text-xs font-medium text-emerald-300 border border-pitch-700 tabular-nums"
          title="Fans watching right now"
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {onlineCount} online
        </span>
      </div>

      {/* Teams & headline score */}
      <div className="relative flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
            <span className="rounded bg-turf-500/20 px-1.5 py-0.5 text-xs font-bold text-turf-400">
              {battingShort}
            </span>
            <span className="truncate">{match.battingTeam}</span>
            <span className="text-slate-500 text-xs">vs {bowlingShort}</span>
          </div>

          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white tabular-nums">
              {match.teamScore}/{match.teamWickets}
            </span>
            <span className="text-lg font-semibold text-slate-300 tabular-nums">
              ({match.overs})
            </span>
            <span className="text-xs font-medium text-slate-400 tabular-nums">
              {match.legalBalls}/{match.oversPerInnings * 6} balls
            </span>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Run Rate</div>
          <div className="text-xl sm:text-2xl font-bold text-amber-400 tabular-nums">
            {match.runRate.toFixed(2)}
          </div>
          {match.targetRuns !== null && match.currentInnings === 2 && (() => {
            const need = Math.max(0, match.targetRuns - match.teamScore);
            const left = Math.max(0, match.oversPerInnings * 6 - match.legalBalls);
            const rrr = left > 0 && need > 0 ? ((need * 6) / left).toFixed(2) : null;
            return (
              <div className="text-[11px] text-emerald-300 tabular-nums mt-0.5">
                Target {match.targetRuns}
                {rrr ? ` · RRR ${rrr}` : ''}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Status text */}
      {match.statusText && (
        <p className="relative mt-2.5 text-xs sm:text-sm font-medium text-emerald-300/95">
          {match.statusText}
        </p>
      )}

      {/* Crease info */}
      {latestBall && (
        <div className="relative mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 border-t border-pitch-700/70 pt-2.5">
          <span>
            <span className="text-slate-500">Bat: </span>
            <span className="font-medium text-slate-100">{latestBall.batter}</span>
            <span className="text-turf-400">*</span>
            <span className="text-slate-500"> / {latestBall.nonStriker}</span>
          </span>
          <span>
            <span className="text-slate-500">Bowl: </span>
            <span className="font-medium text-slate-100">{latestBall.bowler}</span>
          </span>
        </div>
      )}

      {/* Recent ball ticker */}
      <div className="relative mt-3 flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
        <span className="text-[11px] uppercase tracking-wider text-slate-500 shrink-0 mr-1">
          Recent
        </span>
        {recentBalls.length === 0 ? (
          <span className="text-xs text-slate-500">Waiting for first delivery…</span>
        ) : (
          recentBalls.map((b) => (
            <span
              key={b.seq}
              title={`Over ${b.over}.${b.ballInOver} — ${b.commentary}`}
              className={`inline-flex h-7 min-w-[1.85rem] shrink-0 items-center justify-center rounded-full border px-1.5 text-xs font-bold tabular-nums animate-popIn ${ballBadgeClass(
                b
              )}`}
            >
              {b.eventLabel}
            </span>
          ))
        )}
      </div>

      {/* Optional AI innings summary banner */}
      {summary && (
        <div className="relative mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 mb-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Innings {summary.innings} Summary · {summary.battingTeam} {summary.score}/{summary.wickets} ({summary.overs})
            <span className="ml-auto text-[10px] uppercase tracking-wider opacity-75">
              {summary.source}
            </span>
          </div>
          <ul className="space-y-1 text-xs text-slate-200 list-disc list-inside">
            {summary.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
