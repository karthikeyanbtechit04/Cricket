import { useEffect, useState } from 'react';
import { Award, Lock, Trophy } from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  AuthUser,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
} from '../types';

interface PredictionPanelProps {
  match: MatchSummary | null;
  token: string | null;
  user: AuthUser | null;
  liveLeaderboard: LeaderboardEntry[] | null;
  onRequireLogin: () => void;
}

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: '0-5', label: '0–5', hint: 'Quiet over' },
  { value: '6-10', label: '6–10', hint: 'Steady over' },
  { value: '11+', label: '11+', hint: 'Big over!' },
];

export function PredictionPanel({
  match,
  token,
  user,
  liveLeaderboard,
  onRequireLogin,
}: PredictionPanelProps) {
  const [selectedInnings, setSelectedInnings] = useState(1);
  const [selectedOver, setSelectedOver] = useState(2);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [submitting, setSubmitting] = useState<PredictionBucket | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!match) return;
    setSelectedInnings(match.currentInnings);
    const nextOpen =
      match.legalBalls % 6 === 0 ? match.currentOver : match.currentOver + 1;
    if (nextOpen <= match.oversPerInnings) {
      setSelectedOver(nextOpen);
    } else if (match.currentInnings === 1) {
      setSelectedInnings(2);
      setSelectedOver(1);
    }
  }, [match?.currentLoopId, match?.currentInnings, match?.currentOver, match?.oversPerInnings]);

  useEffect(() => {
    if (!match) return;
    api
      .leaderboard(match.id)
      .then((res) => setLeaderboard(res.leaderboard))
      .catch(() => {});
  }, [match?.id, match?.currentOver]);

  useEffect(() => {
    if (liveLeaderboard) {
      setLeaderboard(liveLeaderboard);
    }
  }, [liveLeaderboard]);

  useEffect(() => {
    if (!match || !token) {
      setMyPredictions([]);
      return;
    }
    api
      .myPredictions(match.id, token)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [match?.id, match?.currentLoopId, match?.currentOver, token]);

  if (!match) {
    return (
      <div className="rounded-2xl border border-pitch-700/80 bg-pitch-900 p-4 text-sm text-slate-400">
        Loading predictions…
      </div>
    );
  }

  const overs = Array.from({ length: match.oversPerInnings }, (_, i) => i + 1);
  const isLocked = (inn: number, ov: number): boolean => {
    if (match.status === 'completed') return true;
    if (inn < match.currentInnings) return true;
    if (inn === match.currentInnings) {
      const curOv = Math.floor(match.legalBalls / 6) + 1;
      if (ov < curOv) return true;
      if (ov === curOv && match.legalBalls % 6 !== 0) return true;
    }
    return false;
  };

  const existingForSelection = myPredictions.find(
    (p) => p.innings === selectedInnings && p.over === selectedOver
  );
  const selectionLocked = isLocked(selectedInnings, selectedOver);

  const handleSubmit = async (bucket: PredictionBucket) => {
    setMessage(null);
    if (!token || !user) {
      onRequireLogin();
      return;
    }
    setSubmitting(bucket);
    try {
      const res = await api.predict(match.id, token, {
        innings: selectedInnings,
        over: selectedOver,
        bucket,
      });
      setMyPredictions((prev) => [...prev, res.prediction]);
      setMessage({
        kind: 'ok',
        text: `Locked in "${bucket}" for Inn ${selectedInnings}, Over ${selectedOver}!`,
      });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save prediction',
      });
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="Over predictions"
        className="glass-panel rounded-3xl border border-pitch-700/80 p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">Predict Over Runs</h2>
          </div>
          <span className="text-[11px] text-slate-400">10 exact · 3 adjacent</span>
        </div>

        {/* Innings + Over selectors */}
        <div className="flex items-center gap-2 mb-3">
          {[1, 2].map((inn) => (
            <button
              key={inn}
              type="button"
              onClick={() => setSelectedInnings(inn)}
              disabled={inn < match.currentInnings}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition border ${
                selectedInnings === inn
                  ? 'bg-turf-500/20 text-turf-400 border-turf-500/40'
                  : 'bg-pitch-850 text-slate-400 border-pitch-700 hover:text-slate-200'
              } disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              Inn {inn}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {overs.map((ov) => {
            const locked = isLocked(selectedInnings, ov);
            const picked = myPredictions.find(
              (p) => p.innings === selectedInnings && p.over === ov
            );
            return (
              <button
                key={ov}
                type="button"
                onClick={() => setSelectedOver(ov)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums border transition ${
                  selectedOver === ov
                    ? 'bg-amber-400 text-pitch-950 border-amber-300'
                    : picked
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : locked
                        ? 'bg-pitch-850 text-slate-500 border-pitch-800'
                        : 'bg-pitch-800 text-slate-200 border-pitch-700 hover:border-slate-500'
                }`}
              >
                {locked && <Lock className="h-3 w-3" aria-hidden="true" />}
                Ov {ov}
              </button>
            );
          })}
        </div>

        {/* Bucket buttons */}
        <div className="grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => {
            const isPicked = existingForSelection?.bucket === b.value;
            const disabled = Boolean(existingForSelection) || selectionLocked || submitting !== null;
            return (
              <button
                key={b.value}
                type="button"
                disabled={disabled}
                onClick={() => handleSubmit(b.value)}
                className={`rounded-xl border px-2 py-3 text-center transition ${
                  isPicked
                    ? 'bg-turf-500/20 border-turf-400 text-turf-300'
                    : 'bg-pitch-850 border-pitch-700 text-white hover:border-amber-400/70 hover:bg-pitch-800'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <div className="text-base font-extrabold tabular-nums">
                  {submitting === b.value ? '…' : b.label}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">{b.hint}</div>
              </button>
            );
          })}
        </div>

        {!user && (
          <p className="mt-2.5 text-xs text-slate-400">
            <button
              type="button"
              onClick={onRequireLogin}
              className="text-turf-400 font-semibold hover:underline"
            >
              Sign in
            </button>{' '}
            to lock in predictions and climb the leaderboard.
          </p>
        )}

        {selectionLocked && !existingForSelection && (
          <p className="mt-2 text-xs text-amber-300/90 flex items-center gap-1">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Over {selectedOver} is locked. Pick an upcoming over.
          </p>
        )}

        {message && (
          <p
            role="status"
            className={`mt-2 text-xs font-medium ${
              message.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {message.text}
          </p>
        )}

        {/* User's current loop predictions */}
        {myPredictions.length > 0 && (
          <div className="mt-3 pt-3 border-t border-pitch-800 space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Your picks (this loop)
            </div>
            {myPredictions.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between text-xs bg-pitch-850 rounded-lg px-2.5 py-1.5"
              >
                <span className="text-slate-300 tabular-nums">
                  Inn {p.innings} Ov {p.over}: <strong className="text-white">{p.bucket}</strong>
                </span>
                {p.pointsAwarded !== null ? (
                  <span
                    className={`font-bold tabular-nums ${
                      p.pointsAwarded === 10
                        ? 'text-turf-400'
                        : p.pointsAwarded === 3
                          ? 'text-amber-300'
                          : 'text-slate-400'
                    }`}
                  >
                    +{p.pointsAwarded} pts ({p.actualRuns})
                  </span>
                ) : (
                  <span className="text-slate-500">Pending</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Live Leaderboard */}
      <section
        aria-label="Prediction leaderboard"
        className="glass-panel rounded-3xl border border-pitch-700/80 p-4 sm:p-5"
      >
        <div className="flex items-center gap-2 mb-3">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Live Leaderboard</h2>
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">
            No predictions scored yet — be the first on the board!
          </p>
        ) : (
          <ol className="space-y-1.5">
            {leaderboard.slice(0, 10).map((entry) => (
              <li
                key={entry.userId}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs ${
                  entry.userId === user?.id
                    ? 'bg-turf-500/15 border border-turf-500/35'
                    : 'bg-pitch-850'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 text-center font-extrabold tabular-nums ${
                      entry.rank === 1
                        ? 'text-amber-400'
                        : entry.rank === 2
                          ? 'text-slate-200'
                          : entry.rank === 3
                            ? 'text-amber-600'
                            : 'text-slate-500'
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  <span className="truncate font-medium text-slate-100">{entry.name}</span>
                </div>
                <span className="font-bold text-emerald-300 tabular-nums shrink-0">
                  {entry.points} pts
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
