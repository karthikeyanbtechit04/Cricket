import { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  PlayCircle,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { ExternalLiveMatch, ExternalMatchDetails } from '../types';

interface MatchDetailsModalProps {
  match: ExternalLiveMatch | null;
  onClose: () => void;
}

function formatIST(dateTimeGMT: string | null): string {
  if (!dateTimeGMT) return 'Time TBA';
  const normalized = dateTimeGMT.endsWith('Z') ? dateTimeGMT : `${dateTimeGMT}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return dateTimeGMT;
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }) + ' IST';
}

export function MatchDetailsModal({ match, onClose }: MatchDetailsModalProps) {
  const [details, setDetails] = useState<ExternalMatchDetails | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!match) {
      setDetails(null);
      return;
    }

    setDetails(null);
    setLoading(true);
    api
      .liveMatchDetails(match.id)
      .then((res) => setDetails(res.match))
      .catch(() => setDetails(null))
      .finally(() => setLoading(false));
  }, [match?.id]);

  useEffect(() => {
    if (!match) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [match, onClose]);

  if (!match) return null;

  const view = details ?? match;
  const tossText =
    details?.tossWinner && details?.tossChoice
      ? `${details.tossWinner} won the toss and opted to ${details.tossChoice}`
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${view.name} match details`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto thin-scroll rounded-t-3xl sm:rounded-3xl border border-pitch-700 glass-panel animate-modalIn"
      >
        {/* Top Banner */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-pitch-700/80 bg-pitch-900/95 backdrop-blur-md px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              {view.isLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 px-2.5 py-0.5 text-[11px] font-bold uppercase text-rose-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                  Live Match
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/35 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-300">
                  <Calendar className="h-3 w-3" aria-hidden="true" />
                  Upcoming
                </span>
              )}
              <span className="rounded-full bg-pitch-800 border border-pitch-700 px-2.5 py-0.5 text-[11px] font-bold uppercase text-turf-400">
                {view.matchTypeLabel}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-white leading-snug">
              {view.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close match details"
            className="shrink-0 rounded-xl border border-pitch-700 bg-pitch-850 p-2 text-slate-300 hover:bg-pitch-800 hover:text-white transition"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Teams Header */}
          {view.teams.length >= 2 && (
            <div className="grid grid-cols-3 items-center gap-2 rounded-2xl border border-pitch-700/80 bg-pitch-950/60 p-4 text-center">
              <div>
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-turf-500/15 border border-turf-500/30 text-sm font-black text-turf-400">
                  {view.teamShorts[0] ?? 'T1'}
                </div>
                <div className="mt-1.5 text-xs sm:text-sm font-bold text-white truncate">
                  {view.teams[0]}
                </div>
              </div>
              <div className="text-xs font-black uppercase tracking-widest text-slate-500">
                VS
              </div>
              <div>
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-400/30 text-sm font-black text-amber-300">
                  {view.teamShorts[1] ?? 'T2'}
                </div>
                <div className="mt-1.5 text-xs sm:text-sm font-bold text-white truncate">
                  {view.teams[1]}
                </div>
              </div>
            </div>
          )}

          {/* Status & Toss */}
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 space-y-1.5">
            <div className="text-sm font-bold text-emerald-300">{view.status}</div>
            {tossText && (
              <div className="text-xs text-slate-200 flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                {tossText}
              </div>
            )}
            {loading && !tossText && (
              <div className="text-[11px] text-slate-400 animate-pulse">
                Loading full match info (toss & venue)…
              </div>
            )}
          </div>

          {/* Scorecards */}
          {view.scores.length > 0 ? (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Innings Scorecard
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {view.scores.map((sc, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-pitch-700 bg-pitch-950/65 p-4 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs text-slate-400">{sc.inning}</div>
                      <div className="mt-1 text-2xl font-black text-white tabular-nums">
                        {sc.runs}/{sc.wickets}
                      </div>
                      <div className="text-xs text-slate-300 tabular-nums mt-0.5">
                        {sc.oversText} overs · {sc.legalBalls} balls
                      </div>
                    </div>
                    <div className="text-right shrink-0 rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-amber-300/80">
                        CRR
                      </div>
                      <div className="text-lg font-extrabold text-amber-400 tabular-nums">
                        {sc.runRate.toFixed(2)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {view.targetRuns !== null && view.requiredRuns !== null && view.ballsRemaining !== null && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-xl border border-pitch-700 bg-pitch-900/90 p-2.5 text-center">
                    <div className="text-[10px] uppercase text-slate-400">Target</div>
                    <div className="text-base font-extrabold text-white tabular-nums">
                      {view.targetRuns}
                    </div>
                  </div>
                  <div className="rounded-xl border border-pitch-700 bg-pitch-900/90 p-2.5 text-center">
                    <div className="text-[10px] uppercase text-slate-400">Need Runs</div>
                    <div className="text-base font-extrabold text-emerald-300 tabular-nums">
                      {view.requiredRuns}
                    </div>
                  </div>
                  <div className="rounded-xl border border-pitch-700 bg-pitch-900/90 p-2.5 text-center">
                    <div className="text-[10px] uppercase text-slate-400">Balls Left</div>
                    <div className="text-base font-extrabold text-sky-300 tabular-nums">
                      {view.ballsRemaining}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-center">
                    <div className="text-[10px] uppercase text-amber-300">Req RR</div>
                    <div className="text-base font-extrabold text-amber-400 tabular-nums">
                      {view.requiredRunRate !== null ? view.requiredRunRate.toFixed(2) : '—'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-pitch-700 bg-pitch-950/50 p-4 text-sm text-slate-300">
              Match has not started yet. Check the schedule below and use the live video links when coverage begins.
            </div>
          )}

          {/* Match Info: Venue & Date/Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-300">
            <div className="flex items-start gap-2 rounded-xl border border-pitch-700/70 bg-pitch-950/50 p-3">
              <MapPin className="h-4 w-4 text-turf-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Venue</div>
                <div className="font-medium text-slate-100 mt-0.5">
                  {view.venue || 'Venue TBA'}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-pitch-700/70 bg-pitch-950/50 p-3">
              <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Schedule</div>
                <div className="font-medium text-slate-100 mt-0.5">
                  {formatIST(view.dateTimeGMT)}
                </div>
              </div>
            </div>
          </div>

          {/* Live Video & Broadcast Links */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Tv className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Live Video & Official Broadcast Links
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {view.videoLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    link.kind === 'stream'
                      ? 'bg-rose-500/20 border-rose-400/40 text-rose-200 hover:bg-rose-500/30'
                      : link.kind === 'highlights'
                        ? 'bg-amber-500/15 border-amber-400/35 text-amber-200 hover:bg-amber-500/25'
                        : 'bg-turf-500/15 border-turf-500/35 text-turf-300 hover:bg-turf-500/25'
                  }`}
                >
                  <PlayCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{link.label}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                </a>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              Links open official broadcasters or YouTube Live search in a new tab (live TV rights vary by region and tournament).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
