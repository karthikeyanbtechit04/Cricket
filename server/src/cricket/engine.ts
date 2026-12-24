import { getRosterByTeamName } from './rosters.js';

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';

export interface BallOutcome {
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
}

export interface InningsState {
  innings: 1 | 2;
  oversPerInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  teamScore: number;
  teamWickets: number;
  legalBalls: number;
  targetRuns: number | null;
  striker: string;
  nonStriker: string;
  nextBatterIndex: number;
  bowler: string;
}

export interface AppliedBallResult {
  isLegal: boolean;
  overNumber: number; // 1-based over in which this ball was bowled
  ballInOver: number; // legal count 1..6 (0 if wide/noball before first legal ball of over)
  totalRuns: number;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  batterName: string;
  nonStrikerName: string;
  bowlerName: string;
  battingTeam: string;
  bowlingTeam: string;
  teamScore: number;
  teamWickets: number;
  legalBallsInInnings: number;
  oversText: string;
  runRate: number;
  eventLabel: string;
  overCompleted: boolean;
  inningsCompleted: boolean;
  matchCompleted: boolean;
  nextTargetRuns: number | null;
  nextState: InningsState;
  winnerText: string | null;
}

export interface HistoricalBallForReplay {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  batterName: string;
  nonStrikerName: string;
  bowlerName: string;
  isLegal: boolean;
  isWicket: boolean;
  dismissedBatter: string | null;
  runsBatter: number;
  runsExtras: number;
  totalRuns: number;
  extraType: ExtraType;
  teamScore: number;
  teamWickets: number;
  legalBallsInInnings: number;
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completedOvers}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  const rr = (runs * 6) / legalBalls;
  return Number(rr.toFixed(2));
}

export function getBowlerForOver(bowlingTeam: string, overNumber: number): string {
  const roster = getRosterByTeamName(bowlingTeam);
  const index = (Math.max(1, overNumber) - 1) % roster.bowlers.length;
  return roster.bowlers[index];
}

export function createInitialInningsState(
  innings: 1 | 2,
  oversPerInnings: number,
  battingTeam: string,
  bowlingTeam: string,
  targetRuns: number | null
): InningsState {
  const roster = getRosterByTeamName(battingTeam);
  return {
    innings,
    oversPerInnings,
    battingTeam,
    bowlingTeam,
    teamScore: 0,
    teamWickets: 0,
    legalBalls: 0,
    targetRuns,
    striker: roster.batters[0],
    nonStriker: roster.batters[1],
    nextBatterIndex: 2,
    bowler: getBowlerForOver(bowlingTeam, 1),
  };
}

/**
 * Reconstructs striker, non-striker, next batter index, and bowler strictly from
 * the balls already stored for the current loop + innings so restarts resume cleanly.
 */
export function reconstructInningsState(
  innings: 1 | 2,
  oversPerInnings: number,
  battingTeam: string,
  bowlingTeam: string,
  targetRuns: number | null,
  inningsBalls: HistoricalBallForReplay[]
): InningsState {
  let state = createInitialInningsState(
    innings,
    oversPerInnings,
    battingTeam,
    bowlingTeam,
    targetRuns
  );

  for (const ball of inningsBalls) {
    const applied = applyBallToState(state, {
      runsBatter: ball.runsBatter,
      runsExtras: ball.runsExtras,
      extraType: ball.extraType,
      isWicket: ball.isWicket,
      wicketType: null,
    });
    state = applied.nextState;
  }

  return state;
}

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run out', 'stumped'] as const;

export function generateBallOutcome(rng: () => number = Math.random): BallOutcome {
  const roll = rng();
  if (roll < 0.28) {
    return { runsBatter: 0, runsExtras: 0, extraType: 'none', isWicket: false, wicketType: null };
  }
  if (roll < 0.56) {
    return { runsBatter: 1, runsExtras: 0, extraType: 'none', isWicket: false, wicketType: null };
  }
  if (roll < 0.69) {
    return { runsBatter: 2, runsExtras: 0, extraType: 'none', isWicket: false, wicketType: null };
  }
  if (roll < 0.72) {
    return { runsBatter: 3, runsExtras: 0, extraType: 'none', isWicket: false, wicketType: null };
  }
  if (roll < 0.83) {
    return { runsBatter: 4, runsExtras: 0, extraType: 'none', isWicket: false, wicketType: null };
  }
  if (roll < 0.90) {
    return { runsBatter: 6, runsExtras: 0, extraType: 'none', isWicket: false, wicketType: null };
  }
  if (roll < 0.945) {
    const wIdx = Math.floor(rng() * WICKET_TYPES.length);
    return {
      runsBatter: 0,
      runsExtras: 0,
      extraType: 'none',
      isWicket: true,
      wicketType: WICKET_TYPES[wIdx],
    };
  }
  if (roll < 0.97) {
    return { runsBatter: 0, runsExtras: 1, extraType: 'wide', isWicket: false, wicketType: null };
  }
  if (roll < 0.985) {
    const bonus = rng() < 0.35 ? 1 : 0;
    return {
      runsBatter: bonus,
      runsExtras: 1,
      extraType: 'noball',
      isWicket: false,
      wicketType: null,
    };
  }
  if (roll < 0.993) {
    return { runsBatter: 0, runsExtras: 1, extraType: 'bye', isWicket: false, wicketType: null };
  }
  return { runsBatter: 0, runsExtras: 1, extraType: 'legbye', isWicket: false, wicketType: null };
}

function buildEventLabel(outcome: BallOutcome): string {
  if (outcome.isWicket) return 'W';
  if (outcome.extraType === 'wide') return outcome.runsExtras > 1 ? `Wd+${outcome.runsExtras - 1}` : 'Wd';
  if (outcome.extraType === 'noball') return outcome.runsBatter > 0 ? `Nb+${outcome.runsBatter}` : 'Nb';
  if (outcome.extraType === 'bye') return `B${outcome.runsExtras}`;
  if (outcome.extraType === 'legbye') return `LB${outcome.runsExtras}`;
  return String(outcome.runsBatter);
}

export function applyBallToState(state: InningsState, outcome: BallOutcome): AppliedBallResult {
  const isLegal = outcome.extraType !== 'wide' && outcome.extraType !== 'noball';
  const overNumber = Math.floor(state.legalBalls / 6) + 1;
  const legalBallsInInnings = state.legalBalls + (isLegal ? 1 : 0);
  const ballInOver = isLegal ? ((legalBallsInInnings - 1) % 6) + 1 : state.legalBalls % 6;

  const totalRuns = outcome.runsBatter + outcome.runsExtras;
  const teamScore = state.teamScore + totalRuns;
  const teamWickets = state.teamWickets + (outcome.isWicket ? 1 : 0);

  const oversText = formatOvers(legalBallsInInnings);
  const runRate = calculateRunRate(teamScore, legalBallsInInnings);
  const eventLabel = buildEventLabel(outcome);

  const overCompleted = isLegal && legalBallsInInnings % 6 === 0;
  const maxLegalBalls = state.oversPerInnings * 6;
  const chaseAchieved =
    state.innings === 2 && state.targetRuns !== null && teamScore >= state.targetRuns;
  const allOut = teamWickets >= 10;
  const oversFinished = legalBallsInInnings >= maxLegalBalls;

  const inningsCompleted = chaseAchieved || allOut || oversFinished;
  const matchCompleted = state.innings === 2 && inningsCompleted;

  // Update batters/strike
  let striker = state.striker;
  let nonStriker = state.nonStriker;
  let nextBatterIndex = state.nextBatterIndex;
  const dismissedBatter = outcome.isWicket ? state.striker : null;

  const battingRoster = getRosterByTeamName(state.battingTeam);
  if (outcome.isWicket && !allOut) {
    striker =
      battingRoster.batters[nextBatterIndex] ??
      `Batter ${nextBatterIndex + 1}`;
    nextBatterIndex += 1;
  } else {
    // Rotate strike on odd running runs (bat runs, byes, legbyes — wides only if extra > 1)
    const ranRuns =
      outcome.extraType === 'none' || outcome.extraType === 'noball'
        ? outcome.runsBatter
        : outcome.extraType === 'bye' || outcome.extraType === 'legbye'
          ? outcome.runsExtras
          : 0;
    if (ranRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }
  }

  // End of over strike swap
  if (overCompleted && !inningsCompleted) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  let nextState: InningsState;
  let nextTargetRuns = state.targetRuns;
  let winnerText: string | null = null;

  if (inningsCompleted && state.innings === 1) {
    nextTargetRuns = teamScore + 1;
    nextState = createInitialInningsState(
      2,
      state.oversPerInnings,
      state.bowlingTeam,
      state.battingTeam,
      nextTargetRuns
    );
  } else if (matchCompleted) {
    const target = state.targetRuns ?? 0;
    if (teamScore >= target) {
      const wicketsLeft = Math.max(0, 10 - teamWickets);
      winnerText = `${state.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (teamScore === target - 1) {
      winnerText = 'Match tied!';
    } else {
      const margin = target - 1 - teamScore;
      winnerText = `${state.bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
    nextState = {
      ...state,
      teamScore,
      teamWickets,
      legalBalls: legalBallsInInnings,
      striker,
      nonStriker,
      nextBatterIndex,
    };
  } else {
    const nextOverNumber = Math.floor(legalBallsInInnings / 6) + 1;
    nextState = {
      ...state,
      teamScore,
      teamWickets,
      legalBalls: legalBallsInInnings,
      striker,
      nonStriker,
      nextBatterIndex,
      bowler: getBowlerForOver(state.bowlingTeam, nextOverNumber),
    };
  }

  return {
    isLegal,
    overNumber,
    ballInOver,
    totalRuns,
    runsBatter: outcome.runsBatter,
    runsExtras: outcome.runsExtras,
    extraType: outcome.extraType,
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType,
    dismissedBatter,
    batterName: state.striker,
    nonStrikerName: state.nonStriker,
    bowlerName: state.bowler,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    teamScore,
    teamWickets,
    legalBallsInInnings,
    oversText,
    runRate,
    eventLabel,
    overCompleted,
    inningsCompleted,
    matchCompleted,
    nextTargetRuns,
    nextState,
    winnerText,
  };
}

export function buildTemplateCommentary(ball: {
  seq: number;
  bowlerName: string;
  batterName: string;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  oversText: string;
  teamScore: number;
  teamWickets: number;
}): string {
  const variant = ball.seq % 3;

  if (ball.isWicket) {
    const mode = ball.wicketType ? ` (${ball.wicketType})` : '';
    const lines = [
      `OUT! ${ball.bowlerName} strikes${mode}! ${ball.batterName} has to walk back at ${ball.teamScore}/${ball.teamWickets}.`,
      `WICKET! Huge breakthrough by ${ball.bowlerName} — ${ball.batterName} dismissed${mode}.`,
      `Gone! ${ball.batterName} falls${mode} off ${ball.bowlerName}. Score moves to ${ball.teamScore}/${ball.teamWickets}.`,
    ];
    return lines[variant];
  }

  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowlerName} drifting down the leg side; extra run to the batting side.`;
  }
  if (ball.extraType === 'noball') {
    return ball.runsBatter > 0
      ? `No-ball! Overstepped by ${ball.bowlerName}, and ${ball.batterName} collects ${ball.runsBatter} off the bat.`
      : `No-ball called against ${ball.bowlerName}. Free extra run added to the total.`;
  }
  if (ball.extraType === 'bye') {
    return `${ball.runsExtras} bye taken as ${ball.batterName} misses and the batters scamper through.`;
  }
  if (ball.extraType === 'legbye') {
    return `Deflected off the pad for ${ball.runsExtras} leg-bye against ${ball.bowlerName}.`;
  }

  if (ball.runsBatter === 6) {
    const lines = [
      `SIX! ${ball.batterName} launches ${ball.bowlerName} high over the ropes! Total ${ball.teamScore}/${ball.teamWickets}.`,
      `MAXIMUM! Clean strike from ${ball.batterName}, sailing straight into the crowd.`,
      `Dispatched! ${ball.batterName} sends ${ball.bowlerName} into orbit for six.`,
    ];
    return lines[variant];
  }

  if (ball.runsBatter === 4) {
    const lines = [
      `FOUR! ${ball.batterName} threads the gap off ${ball.bowlerName} — racing to the fence.`,
      `Boundary! Crisp timing from ${ball.batterName} finds the rope past cover.`,
      `FOUR runs! ${ball.batterName} punishes ${ball.bowlerName} with a textbook stroke.`,
    ];
    return lines[variant];
  }

  if (ball.runsBatter === 0) {
    const lines = [
      `Dot ball. Tight line from ${ball.bowlerName}, defended solidly by ${ball.batterName}.`,
      `No run. ${ball.bowlerName} keeps the pressure on at ${ball.oversText}.`,
      `Swing and a miss — good comeback delivery from ${ball.bowlerName}.`,
    ];
    return lines[variant];
  }

  if (ball.runsBatter === 1) {
    return `${ball.batterName} nudges ${ball.bowlerName} into the gap for a quick single.`;
  }

  return `${ball.batterName} pushes hard off ${ball.bowlerName} and comes back for ${ball.runsBatter} runs.`;
}
