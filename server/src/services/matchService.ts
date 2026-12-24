import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { AppConfig } from '../config.js';
import {
  applyBallToState,
  buildTemplateCommentary,
  createInitialInningsState,
  formatOvers,
  calculateRunRate,
  generateBallOutcome,
  reconstructInningsState,
  type ExtraType,
  type HistoricalBallForReplay,
} from '../cricket/engine.js';
import { DEMO_TEAM_A, DEMO_TEAM_B } from '../cricket/rosters.js';
import type { EventBus } from '../realtime/eventBus.js';

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  oversPerInnings: number;
  status: 'upcoming' | 'live' | 'completed';
  isDemo: boolean;
  currentLoopId: number;
  loopNumber: number;
  currentInnings: number;
  currentOver: number;
  legalBalls: number;
  overs: string;
  teamScore: number;
  teamWickets: number;
  runRate: number;
  battingTeam: string;
  bowlingTeam: string;
  targetRuns: number | null;
  lastSeq: number;
  tossText: string | null;
  statusText: string | null;
  updatedAt: string;
}

export interface BallDTO {
  type: 'ball';
  seq: number;
  matchId: string;
  loopId: number;
  innings: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBatter: number;
  runsExtras: number;
  totalRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  teamScore: number;
  teamWickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  eventLabel: string;
  commentary: string;
  commentarySource: 'template' | 'ai';
  createdAt: string;
}

export interface OverCompletedContext {
  matchId: string;
  loopId: number;
  innings: number;
  overNumber: number;
}

export interface InningsCompletedContext {
  matchId: string;
  loopId: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
}

export interface AdvanceBallHooks {
  onOverCompleted?: (conn: PoolConnection, ctx: OverCompletedContext) => Promise<void>;
  onBallCommitted?: (ball: BallDTO, match: MatchSummary) => void;
  onOverCommitted?: (ctx: OverCompletedContext) => Promise<void>;
  onInningsCommitted?: (ctx: InningsCompletedContext) => void;
  onLoopStarted?: (matchId: string, loopId: number, loopNumber: number) => void;
}

interface MatchRow extends RowDataPacket {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  team_a_short: string;
  team_b_short: string;
  overs_per_innings: number;
  status: 'upcoming' | 'live' | 'completed';
  is_demo: number;
  current_loop_id: number | null;
  loop_number?: number | null;
  current_innings: number;
  current_over: number;
  legal_balls_in_innings: number;
  team_score: number;
  team_wickets: number;
  batting_team: string;
  bowling_team: string;
  target_runs: number | null;
  last_seq: number;
  toss_text: string | null;
  status_text: string | null;
  updated_at: Date | string;
}

interface BallRow extends RowDataPacket {
  seq: number;
  match_id: string;
  loop_id: number;
  innings: number;
  over_number: number;
  ball_in_over: number;
  is_legal: number;
  batting_team: string;
  bowling_team: string;
  batter_name: string;
  non_striker_name: string;
  bowler_name: string;
  runs_batter: number;
  runs_extras: number;
  total_runs: number;
  extra_type: ExtraType;
  is_wicket: number;
  wicket_type: string | null;
  dismissed_batter: string | null;
  team_score: number;
  team_wickets: number;
  legal_balls_in_innings: number;
  overs_text: string;
  run_rate: string | number;
  event_label: string;
  commentary: string;
  commentary_source: 'template' | 'ai';
  created_at: Date | string;
}

function mapMatchRow(row: MatchRow): MatchSummary {
  const legalBalls = Number(row.legal_balls_in_innings);
  const teamScore = Number(row.team_score);
  return {
    id: row.id,
    title: row.title,
    teamA: row.team_a,
    teamB: row.team_b,
    teamAShort: row.team_a_short,
    teamBShort: row.team_b_short,
    oversPerInnings: Number(row.overs_per_innings),
    status: row.status,
    isDemo: Boolean(row.is_demo),
    currentLoopId: Number(row.current_loop_id ?? 0),
    loopNumber: Number(row.loop_number ?? 1),
    currentInnings: Number(row.current_innings),
    currentOver: Number(row.current_over),
    legalBalls,
    overs: formatOvers(legalBalls),
    teamScore,
    teamWickets: Number(row.team_wickets),
    runRate: calculateRunRate(teamScore, legalBalls),
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    targetRuns: row.target_runs === null ? null : Number(row.target_runs),
    lastSeq: Number(row.last_seq),
    tossText: row.toss_text,
    statusText: row.status_text,
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export function mapBallRow(row: BallRow): BallDTO {
  return {
    type: 'ball',
    seq: Number(row.seq),
    matchId: row.match_id,
    loopId: Number(row.loop_id),
    innings: Number(row.innings),
    over: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    isLegal: Boolean(row.is_legal),
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    batter: row.batter_name,
    nonStriker: row.non_striker_name,
    bowler: row.bowler_name,
    runsBatter: Number(row.runs_batter),
    runsExtras: Number(row.runs_extras),
    totalRuns: Number(row.total_runs),
    extraType: row.extra_type,
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type,
    dismissedBatter: row.dismissed_batter,
    teamScore: Number(row.team_score),
    teamWickets: Number(row.team_wickets),
    legalBalls: Number(row.legal_balls_in_innings),
    overs: row.overs_text,
    runRate: Number(row.run_rate),
    eventLabel: row.event_label,
    commentary: row.commentary,
    commentarySource: row.commentary_source,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export async function ensureDemoMatch(pool: Pool, config: AppConfig): Promise<MatchSummary> {
  const matchId = config.demoMatchId;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existing] = await conn.query<MatchRow[]>(
      'SELECT * FROM matches WHERE id = ? FOR UPDATE',
      [matchId]
    );

    if (existing.length === 0) {
      await conn.query(
        `INSERT INTO matches (
          id, title, team_a, team_b, team_a_short, team_b_short, overs_per_innings,
          status, is_demo, current_innings, current_over, legal_balls_in_innings,
          team_score, team_wickets, batting_team, bowling_team, target_runs, last_seq,
          toss_text, status_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'live', 1, 1, 1, 0, 0, 0, ?, ?, NULL, 0, ?, ?)`,
        [
          matchId,
          `${DEMO_TEAM_A.name} vs ${DEMO_TEAM_B.name}`,
          DEMO_TEAM_A.name,
          DEMO_TEAM_B.name,
          DEMO_TEAM_A.shortName,
          DEMO_TEAM_B.shortName,
          config.demoOversPerInnings,
          DEMO_TEAM_A.name,
          DEMO_TEAM_B.name,
          `${DEMO_TEAM_A.name} won the toss and elected to bat`,
          `${DEMO_TEAM_A.name} batting — Innings 1`,
        ]
      );

      const [loopRes] = await conn.query<ResultSetHeader>(
        'INSERT INTO match_loops (match_id, loop_number) VALUES (?, 1)',
        [matchId]
      );

      await conn.query('UPDATE matches SET current_loop_id = ? WHERE id = ?', [
        loopRes.insertId,
        matchId,
      ]);
    } else if (existing[0].current_loop_id === null) {
      const [loopRes] = await conn.query<ResultSetHeader>(
        'INSERT INTO match_loops (match_id, loop_number) VALUES (?, 1)',
        [matchId]
      );
      await conn.query('UPDATE matches SET current_loop_id = ? WHERE id = ?', [
        loopRes.insertId,
        matchId,
      ]);
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const match = await getMatchById(pool, matchId);
  if (!match) {
    throw new Error(`Failed to load demo match ${matchId}`);
  }
  return match;
}

export async function getMatches(pool: Pool): Promise<MatchSummary[]> {
  const [rows] = await pool.query<MatchRow[]>(
    `SELECT m.*, ml.loop_number
     FROM matches m
     LEFT JOIN match_loops ml ON ml.id = m.current_loop_id
     ORDER BY m.is_demo DESC, m.created_at ASC`
  );
  return rows.map(mapMatchRow);
}

export async function getMatchById(pool: Pool, matchId: string): Promise<MatchSummary | null> {
  const [rows] = await pool.query<MatchRow[]>(
    `SELECT m.*, ml.loop_number
     FROM matches m
     LEFT JOIN match_loops ml ON ml.id = m.current_loop_id
     WHERE m.id = ?
     LIMIT 1`,
    [matchId]
  );
  if (rows.length === 0) return null;
  return mapMatchRow(rows[0]);
}

export async function getBallsSince(
  pool: Pool,
  matchId: string,
  sinceSeq: number
): Promise<BallDTO[]> {
  const safeSince = Number.isFinite(sinceSeq) && sinceSeq > 0 ? Math.floor(sinceSeq) : 0;
  const [rows] = await pool.query<BallRow[]>(
    `SELECT * FROM balls
     WHERE match_id = ? AND seq > ?
     ORDER BY seq ASC`,
    [matchId, safeSince]
  );
  return rows.map(mapBallRow);
}

export async function advanceMatchBall(
  pool: Pool,
  matchId: string,
  eventBus: EventBus,
  hooks: AdvanceBallHooks = {},
  rng: () => number = Math.random
): Promise<{ ball: BallDTO; match: MatchSummary }> {
  const conn = await pool.getConnection();
  let committedBall: BallDTO;
  let committedMatch: MatchSummary;
  let overCompletedCtx: OverCompletedContext | null = null;
  let inningsCompletedCtx: InningsCompletedContext | null = null;
  let startedNewLoop: { loopId: number; loopNumber: number } | null = null;

  try {
    await conn.beginTransaction();

    const [matchRows] = await conn.query<MatchRow[]>(
      `SELECT m.*, ml.loop_number
       FROM matches m
       LEFT JOIN match_loops ml ON ml.id = m.current_loop_id
       WHERE m.id = ?
       FOR UPDATE`,
      [matchId]
    );

    if (matchRows.length === 0) {
      throw new Error(`MATCH_NOT_FOUND:${matchId}`);
    }

    const matchRow = matchRows[0];
    let loopId = Number(matchRow.current_loop_id ?? 0);
    let loopNumber = Number(matchRow.loop_number ?? 1);
    let currentInnings = (Number(matchRow.current_innings) === 2 ? 2 : 1) as 1 | 2;
    let battingTeam = matchRow.batting_team;
    let bowlingTeam = matchRow.bowling_team;
    let targetRuns = matchRow.target_runs === null ? null : Number(matchRow.target_runs);
    const oversPerInnings = Number(matchRow.overs_per_innings);

    // Loop forever: if previous loop completed, open a brand-new loop WITHOUT resetting last_seq
    if (matchRow.status === 'completed' || loopId === 0) {
      const [maxLoopRows] = await conn.query<RowDataPacket[]>(
        'SELECT COALESCE(MAX(loop_number), 0) AS max_num FROM match_loops WHERE match_id = ?',
        [matchId]
      );
      loopNumber = Number(maxLoopRows[0].max_num) + 1;
      const [newLoop] = await conn.query<ResultSetHeader>(
        'INSERT INTO match_loops (match_id, loop_number) VALUES (?, ?)',
        [matchId, loopNumber]
      );
      loopId = Number(newLoop.insertId);
      currentInnings = 1;
      battingTeam = matchRow.team_a;
      bowlingTeam = matchRow.team_b;
      targetRuns = null;
      startedNewLoop = { loopId, loopNumber };

      await conn.query(
        `UPDATE matches
         SET current_loop_id = ?, current_innings = 1, current_over = 1,
             legal_balls_in_innings = 0, team_score = 0, team_wickets = 0,
             batting_team = ?, bowling_team = ?, target_runs = NULL,
             status = 'live', status_text = ?
         WHERE id = ?`,
        [loopId, battingTeam, bowlingTeam, `${battingTeam} batting — Loop #${loopNumber}`, matchId]
      );
    }

    // Reconstruct active innings state strictly from the active loop + innings
    const [ballHistRows] = await conn.query<BallRow[]>(
      `SELECT innings, batting_team, bowling_team, batter_name, non_striker_name,
              bowler_name, is_legal, is_wicket, dismissed_batter, runs_batter,
              runs_extras, total_runs, extra_type, team_score, team_wickets,
              legal_balls_in_innings
       FROM balls
       WHERE match_id = ? AND loop_id = ? AND innings = ?
       ORDER BY seq ASC`,
      [matchId, loopId, currentInnings]
    );

    const history: HistoricalBallForReplay[] = ballHistRows.map((r) => ({
      innings: Number(r.innings),
      battingTeam: r.batting_team,
      bowlingTeam: r.bowling_team,
      batterName: r.batter_name,
      nonStrikerName: r.non_striker_name,
      bowlerName: r.bowler_name,
      isLegal: Boolean(r.is_legal),
      isWicket: Boolean(r.is_wicket),
      dismissedBatter: r.dismissed_batter,
      runsBatter: Number(r.runs_batter),
      runsExtras: Number(r.runs_extras),
      totalRuns: Number(r.total_runs),
      extraType: r.extra_type,
      teamScore: Number(r.team_score),
      teamWickets: Number(r.team_wickets),
      legalBallsInInnings: Number(r.legal_balls_in_innings),
    }));

    const state =
      history.length > 0
        ? reconstructInningsState(
            currentInnings,
            oversPerInnings,
            battingTeam,
            bowlingTeam,
            targetRuns,
            history
          )
        : createInitialInningsState(
            currentInnings,
            oversPerInnings,
            battingTeam,
            bowlingTeam,
            targetRuns
          );

    const outcome = generateBallOutcome(rng);
    const applied = applyBallToState(state, outcome);
    const nextSeq = Number(matchRow.last_seq) + 1;

    const templateCommentary = buildTemplateCommentary({
      seq: nextSeq,
      bowlerName: applied.bowlerName,
      batterName: applied.batterName,
      runsBatter: applied.runsBatter,
      runsExtras: applied.runsExtras,
      extraType: applied.extraType,
      isWicket: applied.isWicket,
      wicketType: applied.wicketType,
      oversText: applied.oversText,
      teamScore: applied.teamScore,
      teamWickets: applied.teamWickets,
    });

    await conn.query(
      `INSERT INTO balls (
        match_id, loop_id, seq, innings, over_number, ball_in_over, is_legal,
        batting_team, bowling_team, batter_name, non_striker_name, bowler_name,
        runs_batter, runs_extras, total_runs, extra_type, is_wicket, wicket_type,
        dismissed_batter, team_score, team_wickets, legal_balls_in_innings,
        overs_text, run_rate, event_label, commentary, commentary_source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'template')`,
      [
        matchId,
        loopId,
        nextSeq,
        currentInnings,
        applied.overNumber,
        applied.ballInOver,
        applied.isLegal ? 1 : 0,
        applied.battingTeam,
        applied.bowlingTeam,
        applied.batterName,
        applied.nonStrikerName,
        applied.bowlerName,
        applied.runsBatter,
        applied.runsExtras,
        applied.totalRuns,
        applied.extraType,
        applied.isWicket ? 1 : 0,
        applied.wicketType,
        applied.dismissedBatter,
        applied.teamScore,
        applied.teamWickets,
        applied.legalBallsInInnings,
        applied.oversText,
        applied.runRate,
        applied.eventLabel,
        templateCommentary,
      ]
    );

    const [insertedRows] = await conn.query<BallRow[]>(
      'SELECT * FROM balls WHERE match_id = ? AND seq = ? LIMIT 1',
      [matchId, nextSeq]
    );
    committedBall = mapBallRow(insertedRows[0]);

    let nextMatchStatus: 'live' | 'completed' = 'live';
    let nextInnings = currentInnings;
    let nextOver = Math.floor(applied.legalBallsInInnings / 6) + 1;
    let nextLegalBalls = applied.legalBallsInInnings;
    let nextTeamScore = applied.teamScore;
    let nextTeamWickets = applied.teamWickets;
    let nextBattingTeam = applied.battingTeam;
    let nextBowlingTeam = applied.bowlingTeam;
    let nextTarget = applied.nextTargetRuns;
    let statusText = `${applied.battingTeam} ${applied.teamScore}/${applied.teamWickets} (${applied.oversText})`;

    if (applied.inningsCompleted && currentInnings === 1) {
      inningsCompletedCtx = {
        matchId,
        loopId,
        innings: 1,
        battingTeam: applied.battingTeam,
        bowlingTeam: applied.bowlingTeam,
      };
      nextInnings = 2;
      nextOver = 1;
      nextLegalBalls = 0;
      nextTeamScore = 0;
      nextTeamWickets = 0;
      nextBattingTeam = applied.bowlingTeam;
      nextBowlingTeam = applied.battingTeam;
      statusText = `${nextBattingTeam} need ${nextTarget} runs in ${oversPerInnings} overs`;
    } else if (applied.matchCompleted) {
      inningsCompletedCtx = {
        matchId,
        loopId,
        innings: 2,
        battingTeam: applied.battingTeam,
        bowlingTeam: applied.bowlingTeam,
      };
      nextMatchStatus = 'completed';
      statusText = applied.winnerText ?? 'Match completed';
      await conn.query(
        'UPDATE match_loops SET ended_at = CURRENT_TIMESTAMP, winner_text = ? WHERE id = ?',
        [statusText, loopId]
      );
    } else if (currentInnings === 2 && nextTarget !== null) {
      const need = Math.max(0, nextTarget - nextTeamScore);
      const ballsLeft = Math.max(0, oversPerInnings * 6 - nextLegalBalls);
      statusText = `${nextBattingTeam} need ${need} from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}`;
    }

    await conn.query(
      `UPDATE matches
       SET current_loop_id = ?, current_innings = ?, current_over = ?,
           legal_balls_in_innings = ?, team_score = ?, team_wickets = ?,
           batting_team = ?, bowling_team = ?, target_runs = ?,
           last_seq = ?, status = ?, status_text = ?
       WHERE id = ?`,
      [
        loopId,
        nextInnings,
        nextOver,
        nextLegalBalls,
        nextTeamScore,
        nextTeamWickets,
        nextBattingTeam,
        nextBowlingTeam,
        nextTarget,
        nextSeq,
        nextMatchStatus,
        statusText,
        matchId,
      ]
    );

    if (applied.overCompleted || applied.inningsCompleted) {
      overCompletedCtx = {
        matchId,
        loopId,
        innings: currentInnings,
        overNumber: applied.overNumber,
      };
      if (hooks.onOverCompleted) {
        await hooks.onOverCompleted(conn, overCompletedCtx);
      }
    }

    const [updatedMatchRows] = await conn.query<MatchRow[]>(
      `SELECT m.*, ml.loop_number
       FROM matches m
       LEFT JOIN match_loops ml ON ml.id = m.current_loop_id
       WHERE m.id = ?
       LIMIT 1`,
      [matchId]
    );
    committedMatch = mapMatchRow(updatedMatchRows[0]);

    // CRITICAL: Commit to MySQL BEFORE broadcasting (save-then-broadcast)
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  if (startedNewLoop) {
    await eventBus.publish(matchId, {
      type: 'loop_started',
      matchId,
      loopId: startedNewLoop.loopId,
      loopNumber: startedNewLoop.loopNumber,
    });
    hooks.onLoopStarted?.(matchId, startedNewLoop.loopId, startedNewLoop.loopNumber);
  }

  // Broadcast live ball ONLY after commit succeeded
  await eventBus.publish(matchId, { ...committedBall });

  if (overCompletedCtx && hooks.onOverCommitted) {
    await hooks.onOverCommitted(overCompletedCtx);
  }
  if (inningsCompletedCtx && hooks.onInningsCommitted) {
    hooks.onInningsCommitted(inningsCompletedCtx);
  }
  hooks.onBallCommitted?.(committedBall, committedMatch);

  return { ball: committedBall, match: committedMatch };
}
