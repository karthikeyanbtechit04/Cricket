import { useEffect, useState } from 'react';
import { ArrowLeftRight, RotateCcw, Send, Undo2, Zap } from 'lucide-react';

interface CustomBall {
  id: number;
  label: string;
  runs: number;
  isLegal: boolean;
  isWicket: boolean;
}

interface CustomMatchState {
  teamA: string;
  teamB: string;
  batting: 'A' | 'B';
  maxOvers: number;
  balls: CustomBall[];
  firstInnings: { team: string; score: number; wickets: number; overs: string } | null;
}

interface FanScoreCreatorProps {
  onShareToChat: (text: string) => Promise<void>;
  disabled?: boolean;
}

const STORAGE_KEY = 'krikbuzz_fan_custom_match_v1';

const DEFAULT_STATE: CustomMatchState = {
  teamA: 'My XI',
  teamB: 'Friends XI',
  batting: 'A',
  maxOvers: 5,
  balls: [],
  firstInnings: null,
};

function loadState(): CustomMatchState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<CustomMatchState>;
    return {
      teamA: typeof parsed.teamA === 'string' && parsed.teamA.trim() ? parsed.teamA : 'My XI',
      teamB: typeof parsed.teamB === 'string' && parsed.teamB.trim() ? parsed.teamB : 'Friends XI',
      batting: parsed.batting === 'B' ? 'B' : 'A',
      maxOvers: typeof parsed.maxOvers === 'number' && parsed.maxOvers >= 1 ? parsed.maxOvers : 5,
      balls: Array.isArray(parsed.balls) ? parsed.balls : [],
      firstInnings: parsed.firstInnings ?? null,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function ballStyle(ball: CustomBall): string {
  if (ball.isWicket) return 'bg-rose-500 text-white border-rose-400';
  if (ball.label === '6') return 'bg-amber-400 text-pitch-950 border-amber-300';
  if (ball.label === '4') return 'bg-turf-500 text-pitch-950 border-turf-400';
  if (!ball.isLegal) return 'bg-sky-500/25 text-sky-200 border-sky-400/40';
  if (ball.runs === 0) return 'bg-pitch-800 text-slate-300 border-pitch-700';
  return 'bg-pitch-700 text-white border-slate-500/50';
}

const BALL_BUTTONS: { label: string; runs: number; isLegal: boolean; isWicket: boolean; cls: string }[] = [
  { label: '0', runs: 0, isLegal: true, isWicket: false, cls: 'bg-pitch-850 hover:bg-pitch-800 text-slate-200 border-pitch-700' },
  { label: '1', runs: 1, isLegal: true, isWicket: false, cls: 'bg-pitch-800 hover:bg-pitch-700 text-white border-pitch-700' },
  { label: '2', runs: 2, isLegal: true, isWicket: false, cls: 'bg-pitch-800 hover:bg-pitch-700 text-white border-pitch-700' },
  { label: '3', runs: 3, isLegal: true, isWicket: false, cls: 'bg-pitch-800 hover:bg-pitch-700 text-white border-pitch-700' },
  { label: '4', runs: 4, isLegal: true, isWicket: false, cls: 'bg-turf-500/20 hover:bg-turf-500/30 text-turf-300 border-turf-500/40' },
  { label: '6', runs: 6, isLegal: true, isWicket: false, cls: 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/40' },
  { label: 'W', runs: 0, isLegal: true, isWicket: true, cls: 'bg-rose-500/25 hover:bg-rose-500/35 text-rose-200 border-rose-400/45' },
  { label: 'Wd', runs: 1, isLegal: false, isWicket: false, cls: 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-400/35' },
  { label: 'Nb', runs: 1, isLegal: false, isWicket: false, cls: 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border-indigo-400/35' },
];

export function FanScoreCreator({ onShareToChat, disabled }: FanScoreCreatorProps) {
  const [state, setState] = useState<CustomMatchState>(() => loadState());
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage errors
    }
  }, [state]);

  const score = state.balls.reduce((sum, b) => sum + b.runs, 0);
  const wickets = state.balls.reduce((sum, b) => sum + (b.isWicket ? 1 : 0), 0);
  const legalBalls = state.balls.reduce((sum, b) => sum + (b.isLegal ? 1 : 0), 0);
  const oversText = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? ((score * 6) / legalBalls).toFixed(2) : '0.00';
  const battingTeam = state.batting === 'A' ? state.teamA : state.teamB;
  const bowlingTeam = state.batting === 'A' ? state.teamB : state.teamA;
  const maxLegal = state.maxOvers * 6;
  const target = state.firstInnings ? state.firstInnings.score + 1 : null;
  const ballsLeft = Math.max(0, maxLegal - legalBalls);
  const need = target !== null ? Math.max(0, target - score) : null;
  const lastBall = state.balls[state.balls.length - 1] ?? null;

  const addBall = (btn: (typeof BALL_BUTTONS)[number]) => {
    if (wickets >= 10 || legalBalls >= maxLegal) return;
    setState((prev) => ({
      ...prev,
      balls: [
        ...prev.balls,
        {
          id: Date.now() + Math.random(),
          label: btn.label,
          runs: btn.runs,
          isLegal: btn.isLegal,
          isWicket: btn.isWicket,
        },
      ],
    }));
  };

  const undoBall = () => {
    setState((prev) => ({ ...prev, balls: prev.balls.slice(0, -1) }));
  };

  const switchInnings = () => {
    setState((prev) => ({
      ...prev,
      batting: prev.batting === 'A' ? 'B' : 'A',
      firstInnings: {
        team: prev.batting === 'A' ? prev.teamA : prev.teamB,
        score,
        wickets,
        overs: oversText,
      },
      balls: [],
    }));
  };

  const resetMatch = () => {
    setState((prev) => ({
      ...DEFAULT_STATE,
      teamA: prev.teamA,
      teamB: prev.teamB,
      maxOvers: prev.maxOvers,
    }));
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const lastTag = lastBall
        ? ` | Last ball: ${lastBall.isWicket ? 'OUT!' : lastBall.label === '6' ? 'SIX!' : lastBall.label === '4' ? 'FOUR!' : lastBall.label}`
        : '';
      const chaseTag =
        target !== null && need !== null ? ` | Need ${need} off ${ballsLeft}b` : '';
      const msg = `${battingTeam} ${score}/${wickets} (${oversText} ov, RR ${runRate}) vs ${bowlingTeam}${chaseTag}${lastTag}`;
      await onShareToChat(msg);
    } finally {
      setSharing(false);
    }
  };

  const inningsDone = wickets >= 10 || legalBalls >= maxLegal;

  return (
    <section
      aria-label="Fan custom ball and score creator"
      className="glass-panel rounded-3xl border border-pitch-700/80 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/35">
            <Zap className="h-4 w-4 text-amber-400" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-white">Create Your Own Score</h2>
            <p className="text-[11px] text-slate-400">Tap balls to build & share to chat</p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetMatch}
          title="Reset custom match"
          aria-label="Reset custom match"
          className="inline-flex items-center gap-1 rounded-lg border border-pitch-700 bg-pitch-900 px-2 py-1 text-[11px] text-slate-300 hover:border-rose-400/50 hover:text-rose-200 transition"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </button>
      </div>

      {/* Team Names & Overs */}
      <div className="grid grid-cols-5 gap-2">
        <input
          type="text"
          value={state.teamA}
          onChange={(e) => setState((prev) => ({ ...prev, teamA: e.target.value.slice(0, 18) }))}
          aria-label="Team A name"
          placeholder="Team A"
          className="col-span-2 rounded-xl border border-pitch-700 bg-pitch-950/70 px-2.5 py-1.5 text-xs font-semibold text-white"
        />
        <input
          type="text"
          value={state.teamB}
          onChange={(e) => setState((prev) => ({ ...prev, teamB: e.target.value.slice(0, 18) }))}
          aria-label="Team B name"
          placeholder="Team B"
          className="col-span-2 rounded-xl border border-pitch-700 bg-pitch-950/70 px-2.5 py-1.5 text-xs font-semibold text-white"
        />
        <select
          value={state.maxOvers}
          onChange={(e) => setState((prev) => ({ ...prev, maxOvers: Number(e.target.value) }))}
          aria-label="Match overs"
          className="col-span-1 rounded-xl border border-pitch-700 bg-pitch-950/70 px-1.5 py-1.5 text-xs font-bold text-amber-300"
        >
          {[1, 2, 5, 10, 20].map((ov) => (
            <option key={ov} value={ov}>
              {ov}ov
            </option>
          ))}
        </select>
      </div>

      {/* Live Custom Scoreboard */}
      <div className="rounded-2xl border border-turf-500/30 bg-gradient-to-br from-turf-500/10 via-pitch-950/80 to-pitch-900 p-3.5">
        <div className="flex items-center justify-between text-[11px] mb-1">
          <span className="font-bold text-turf-400 truncate">
            {battingTeam} batting
          </span>
          <span className="text-slate-400 tabular-nums">
            {legalBalls}/{maxLegal} balls
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div className="text-3xl font-black text-white tabular-nums">
            {score}/{wickets}
            <span className="ml-2 text-sm font-semibold text-slate-300">
              ({oversText})
            </span>
          </div>
          <div className="rounded-lg bg-amber-500/15 border border-amber-400/25 px-2.5 py-1 text-right">
            <div className="text-[9px] uppercase tracking-wider text-amber-300/80">RR</div>
            <div className="text-sm font-extrabold text-amber-400 tabular-nums">{runRate}</div>
          </div>
        </div>

        {state.firstInnings && (
          <div className="mt-1.5 text-[11px] text-emerald-300 font-medium tabular-nums">
            1st: {state.firstInnings.team} {state.firstInnings.score}/{state.firstInnings.wickets} ({state.firstInnings.overs}) · Need {need} in {ballsLeft}b
          </div>
        )}

        {/* Recent balls strip */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
          {state.balls.length === 0 ? (
            <span className="text-[11px] text-slate-500">Tap a ball below to start scoring…</span>
          ) : (
            state.balls.slice(-10).map((b) => (
              <span
                key={b.id}
                className={`inline-flex h-6 min-w-[1.6rem] shrink-0 items-center justify-center rounded-full border px-1 text-[11px] font-extrabold tabular-nums animate-popIn ${ballStyle(b)}`}
              >
                {b.label}
              </span>
            ))
          )}
        </div>
      </div>

      {/* Ball Creator Pad */}
      <div className="grid grid-cols-3 gap-2">
        {BALL_BUTTONS.map((btn) => (
          <button
            key={btn.label}
            type="button"
            disabled={inningsDone}
            onClick={() => addBall(btn)}
            className={`rounded-xl border py-2.5 text-sm font-black tabular-nums transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${btn.cls}`}
          >
            {btn.label}
          </button>
        ))}
      </div>

      {inningsDone && (
        <p className="text-xs font-semibold text-amber-300 text-center">
          Innings complete! Switch innings or reset.
        </p>
      )}

      {/* Action Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={undoBall}
          disabled={state.balls.length === 0}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-pitch-700 bg-pitch-900 py-2 text-xs font-bold text-slate-200 hover:bg-pitch-800 disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          Undo Ball
        </button>
        <button
          type="button"
          onClick={switchInnings}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          Switch Innings
        </button>
      </div>

      <button
        type="button"
        disabled={sharing || disabled}
        onClick={() => void handleShare()}
        className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-turf-400 to-turf-500 py-2.5 text-xs font-extrabold text-pitch-950 shadow-lg shadow-turf-500/25 hover:brightness-110 disabled:opacity-50 transition"
      >
        <Send className="h-3.5 w-3.5" aria-hidden="true" />
        {sharing ? 'Posting…' : 'Post My Score to Chat'}
      </button>
    </section>
  );
}
