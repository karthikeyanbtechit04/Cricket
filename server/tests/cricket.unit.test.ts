import { describe, expect, it } from 'vitest';
import {
  applyBallToState,
  buildTemplateCommentary,
  calculateRunRate,
  createInitialInningsState,
  formatOvers,
} from '../src/cricket/engine.js';
import { DEMO_TEAM_A, DEMO_TEAM_B } from '../src/cricket/rosters.js';
import { ReplaySession } from '../src/realtime/wsServer.js';
import type { BallDTO } from '../src/services/matchService.js';
import type { RealtimeMessage } from '../src/realtime/eventBus.js';

function makeBall(seq: number): BallDTO {
  return {
    type: 'ball',
    seq,
    matchId: 'demo',
    loopId: 1,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ballInOver: ((seq - 1) % 6) + 1,
    isLegal: true,
    battingTeam: DEMO_TEAM_A.name,
    bowlingTeam: DEMO_TEAM_B.name,
    batter: DEMO_TEAM_A.batters[0],
    nonStriker: DEMO_TEAM_A.batters[1],
    bowler: DEMO_TEAM_B.bowlers[0],
    runsBatter: 1,
    runsExtras: 0,
    totalRuns: 1,
    extraType: 'none',
    isWicket: false,
    wicketType: null,
    dismissedBatter: null,
    teamScore: seq,
    teamWickets: 0,
    legalBalls: seq,
    overs: formatOvers(seq),
    runRate: calculateRunRate(seq, seq),
    eventLabel: '1',
    commentary: `Ball ${seq}`,
    commentarySource: 'template',
    createdAt: new Date().toISOString(),
  };
}

describe('Cricket engine unit tests', () => {
  it('formats overs using legal balls only and computes accurate run rate', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(11)).toBe('1.5');
    expect(formatOvers(30)).toBe('5.0');

    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(12, 6)).toBe(12);
    expect(calculateRunRate(15, 9)).toBe(10);
    expect(calculateRunRate(10, 4)).toBe(15);
  });

  it('does not count wides or no-balls as legal balls, rotates strike properly', () => {
    let state = createInitialInningsState(
      1,
      2,
      DEMO_TEAM_A.name,
      DEMO_TEAM_B.name,
      null
    );
    const opener1 = state.striker;
    const opener2 = state.nonStriker;

    // Wide adds 1 run but 0 legal balls
    const wide = applyBallToState(state, {
      runsBatter: 0,
      runsExtras: 1,
      extraType: 'wide',
      isWicket: false,
      wicketType: null,
    });
    expect(wide.isLegal).toBe(false);
    expect(wide.teamScore).toBe(1);
    expect(wide.legalBallsInInnings).toBe(0);
    expect(wide.oversText).toBe('0.0');
    state = wide.nextState;

    // No-ball with 1 run off bat adds 2 runs, 0 legal balls, rotates strike
    const nb = applyBallToState(state, {
      runsBatter: 1,
      runsExtras: 1,
      extraType: 'noball',
      isWicket: false,
      wicketType: null,
    });
    expect(nb.isLegal).toBe(false);
    expect(nb.totalRuns).toBe(2);
    expect(nb.teamScore).toBe(3);
    expect(nb.legalBallsInInnings).toBe(0);
    expect(nb.nextState.striker).toBe(opener2);
    expect(nb.nextState.nonStriker).toBe(opener1);
    state = nb.nextState;

    // Legal dot ball increments legalBalls to 1
    const dot = applyBallToState(state, {
      runsBatter: 0,
      runsExtras: 0,
      extraType: 'none',
      isWicket: false,
      wicketType: null,
    });
    expect(dot.isLegal).toBe(true);
    expect(dot.legalBallsInInnings).toBe(1);
    expect(dot.oversText).toBe('0.1');
    expect(dot.runRate).toBe(18);
  });

  it('transitions innings 1 -> innings 2 -> match completion accurately', () => {
    let state = createInitialInningsState(
      1,
      1, // 1-over match
      DEMO_TEAM_A.name,
      DEMO_TEAM_B.name,
      null
    );

    // 6 fours in innings 1 = 24 runs -> target 25
    let last;
    for (let i = 0; i < 6; i++) {
      last = applyBallToState(state, {
        runsBatter: 4,
        runsExtras: 0,
        extraType: 'none',
        isWicket: false,
        wicketType: null,
      });
      state = last.nextState;
    }

    expect(last!.overCompleted).toBe(true);
    expect(last!.inningsCompleted).toBe(true);
    expect(last!.matchCompleted).toBe(false);
    expect(last!.nextTargetRuns).toBe(25);
    expect(state.innings).toBe(2);
    expect(state.battingTeam).toBe(DEMO_TEAM_B.name);
    expect(state.teamScore).toBe(0);
    expect(state.legalBalls).toBe(0);

    // 4 sixes (24) + 1 single (25) chases target on ball 0.5
    for (let i = 0; i < 4; i++) {
      last = applyBallToState(state, {
        runsBatter: 6,
        runsExtras: 0,
        extraType: 'none',
        isWicket: false,
        wicketType: null,
      });
      state = last.nextState;
    }
    expect(last!.matchCompleted).toBe(false);

    last = applyBallToState(state, {
      runsBatter: 1,
      runsExtras: 0,
      extraType: 'none',
      isWicket: false,
      wicketType: null,
    });
    expect(last.matchCompleted).toBe(true);
    expect(last.winnerText).toContain(`${DEMO_TEAM_B.name} won by 10 wickets`);
  });

  it('builds deterministic template commentary for wickets, boundaries, and extras', () => {
    const w = buildTemplateCommentary({
      seq: 1,
      bowlerName: 'Tejas Reddy',
      batterName: 'Aarav Mehta',
      runsBatter: 0,
      runsExtras: 0,
      extraType: 'none',
      isWicket: true,
      wicketType: 'bowled',
      oversText: '0.1',
      teamScore: 0,
      teamWickets: 1,
    });
    expect(w).toContain('Tejas Reddy');
    expect(w).toContain('Aarav Mehta');
    expect(w.toLowerCase()).toContain('bowled');

    const six = buildTemplateCommentary({
      seq: 3,
      bowlerName: 'Tejas Reddy',
      batterName: 'Aarav Mehta',
      runsBatter: 6,
      runsExtras: 0,
      extraType: 'none',
      isWicket: false,
      wicketType: null,
      oversText: '0.2',
      teamScore: 6,
      teamWickets: 1,
    });
    expect(six).toContain('SIX');
  });
});

describe('ReplaySession buffer-replay-flush unit tests', () => {
  it('buffers live balls during DB replay and delivers strictly ascending with zero gaps or duplicates', () => {
    const sent: RealtimeMessage[] = [];
    const session = new ReplaySession(3, { send: (msg) => sent.push(msg) });

    // Live broadcasts arrive BEFORE DB replay finishes (including overlapping seq 5 and new seq 6, 7)
    session.handleIncoming(makeBall(5));
    session.handleIncoming(makeBall(6));
    session.handleIncoming(makeBall(7));
    expect(sent).toHaveLength(0); // Still buffered!

    // DB returns balls 4 and 5 (after since=3)
    session.completeReplay([makeBall(4), makeBall(5)]);
    expect(session.currentState).toBe('live');

    // Duplicate/stale live event arrives after flipping to live
    session.handleIncoming(makeBall(6));
    session.handleIncoming(makeBall(8));
    session.handleIncoming(makeBall(7)); // out of order duplicate

    const seqs = sent
      .filter((m): m is Extract<RealtimeMessage, { type: 'ball' }> => m.type === 'ball')
      .map((m) => m.seq);

    expect(seqs).toEqual([4, 5, 6, 7, 8]);
    expect(session.cursorSeq).toBe(8);
  });
});
