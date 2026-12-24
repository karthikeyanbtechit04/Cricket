import { Sparkles } from 'lucide-react';
import type { BallDTO } from '../types';

interface BallFeedProps {
  balls: BallDTO[];
  currentLoopId?: number;
}

function eventPillStyle(ball: BallDTO): string {
  if (ball.isWicket) return 'bg-rose-500 text-white';
  if (ball.runsBatter === 6) return 'bg-amber-400 text-pitch-950';
  if (ball.runsBatter === 4) return 'bg-turf-500 text-pitch-950';
  if (ball.extraType !== 'none') return 'bg-sky-500/30 text-sky-200 border border-sky-400/30';
  if (ball.totalRuns === 0) return 'bg-pitch-800 text-slate-300 border border-pitch-700';
  return 'bg-pitch-700 text-white';
}

export function BallFeed({ balls, currentLoopId }: BallFeedProps) {
  const ordered = [...balls].reverse();

  if (ordered.length === 0) {
    return (
      <div className="rounded-2xl border border-pitch-700/80 bg-pitch-900 p-6 text-center text-sm text-slate-400">
        Waiting for live ball-by-ball updates…
      </div>
    );
  }

  return (
    <section
      aria-label="Ball by ball commentary"
      className="rounded-2xl border border-pitch-700/80 bg-pitch-900 overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-pitch-700/70">
        <h2 className="text-sm font-semibold text-white">Ball-by-Ball Feed</h2>
        <span className="text-[11px] text-slate-400 tabular-nums">
          {ordered.length} balls loaded
        </span>
      </div>

      <div className="divide-y divide-pitch-800 max-h-[520px] overflow-y-auto thin-scroll">
        {ordered.map((ball) => {
          const isPreviousLoop =
            currentLoopId !== undefined && ball.loopId !== currentLoopId;
          return (
            <article
              key={ball.seq}
              className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-pitch-850/70 animate-popIn ${
                isPreviousLoop ? 'opacity-60' : ''
              }`}
            >
              <div className="flex flex-col items-center shrink-0 w-11">
                <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                  {ball.overs}
                </span>
                <span
                  className={`mt-1 inline-flex h-7 min-w-[2.1rem] items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums ${eventPillStyle(
                    ball
                  )}`}
                >
                  {ball.eventLabel}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                  <span className="font-medium text-slate-200">
                    {ball.bowler} to {ball.batter}
                  </span>
                  <span className="tabular-nums text-slate-500">#{ball.seq}</span>
                  {ball.commentarySource === 'ai' && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 border border-amber-400/25">
                      <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                      AI
                    </span>
                  )}
                  {isPreviousLoop && (
                    <span className="rounded bg-pitch-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      prev loop
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-snug text-slate-100">
                  {ball.commentary}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
