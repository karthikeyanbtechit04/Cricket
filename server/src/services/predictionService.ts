import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { HttpError } from '../middleware/errors.js';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export const BUCKET_ORDER: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function calculatePredictionPoints(
  predicted: PredictionBucket,
  actual: PredictionBucket
): number {
  const pIdx = BUCKET_ORDER.indexOf(predicted);
  const aIdx = BUCKET_ORDER.indexOf(actual);
  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export interface PredictionRecord {
  id: number;
  matchId: string;
  loopId: number;
  userId: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  scoredAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  points: number;
  exactHits: number;
  scoredCount: number;
  totalPredictions: number;
}

interface MatchLockRow extends RowDataPacket {
  id: string;
  status: 'upcoming' | 'live' | 'completed';
  current_loop_id: number | null;
  current_innings: number;
  current_over: number;
  legal_balls_in_innings: number;
  overs_per_innings: number;
}

interface PredictionRow extends RowDataPacket {
  id: number;
  match_id: string;
  loop_id: number;
  user_id: number;
  innings: number;
  over_number: number;
  bucket: PredictionBucket;
  actual_runs: number | null;
  actual_bucket: PredictionBucket | null;
  points_awarded: number | null;
  scored_at: Date | string | null;
  created_at: Date | string;
}

interface LeaderboardRow extends RowDataPacket {
  user_id: number;
  name: string;
  points: string | number;
  exact_hits: string | number;
  scored_count: string | number;
  total_predictions: string | number;
}

function mapPredictionRow(row: PredictionRow): PredictionRecord {
  return {
    id: Number(row.id),
    matchId: row.match_id,
    loopId: Number(row.loop_id),
    userId: Number(row.user_id),
    innings: Number(row.innings),
    over: Number(row.over_number),
    bucket: row.bucket,
    actualRuns: row.actual_runs === null ? null : Number(row.actual_runs),
    actualBucket: row.actual_bucket,
    pointsAwarded: row.points_awarded === null ? null : Number(row.points_awarded),
    scoredAt:
      row.scored_at === null
        ? null
        : row.scored_at instanceof Date
          ? row.scored_at.toISOString()
          : String(row.scored_at),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === 'ER_DUP_ENTRY'
  );
}

export function isOverUpcoming(
  match: {
    status: string;
    currentInnings: number;
    legalBallsInInnings: number;
    oversPerInnings: number;
  },
  innings: number,
  over: number
): { allowed: boolean; reason?: string } {
  if (match.status === 'completed') {
    return { allowed: false, reason: 'Match loop completed; wait for the next loop to start' };
  }
  if (innings < 1 || innings > 2) {
    return { allowed: false, reason: 'Innings must be 1 or 2' };
  }
  if (over < 1 || over > match.oversPerInnings) {
    return {
      allowed: false,
      reason: `Over must be between 1 and ${match.oversPerInnings}`,
    };
  }
  if (innings < match.currentInnings) {
    return { allowed: false, reason: `Innings ${innings} is already finished` };
  }
  if (innings === match.currentInnings) {
    // An over is locked the moment its first ball is bowled (legal or extra).
    // The DB check inside createPrediction also catches wides/no-balls before ball 1.
    const currentInProgressOver = Math.floor(match.legalBallsInInnings / 6) + 1;
    const hasLegalBallInCurrentOver = match.legalBallsInInnings % 6 !== 0;

    if (over < currentInProgressOver) {
      return { allowed: false, reason: `Over ${over} is already complete` };
    }
    if (over === currentInProgressOver && hasLegalBallInCurrentOver) {
      return { allowed: false, reason: `Over ${over} has already started and is locked` };
    }
  }
  return { allowed: true };
}

export async function createPrediction(
  pool: Pool,
  input: {
    matchId: string;
    userId: number;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }
): Promise<PredictionRecord> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock match row so concurrent ball advancement cannot slip past the lock check
    const [matchRows] = await conn.query<MatchLockRow[]>(
      `SELECT id, status, current_loop_id, current_innings, current_over,
              legal_balls_in_innings, overs_per_innings
       FROM matches
       WHERE id = ?
       FOR UPDATE`,
      [input.matchId]
    );

    if (matchRows.length === 0) {
      throw new HttpError(404, `Match '${input.matchId}' not found`);
    }

    const matchRow = matchRows[0];
    const loopId = Number(matchRow.current_loop_id ?? 0);
    if (loopId <= 0) {
      throw new HttpError(409, 'Match loop is not initialized yet');
    }

    const check = isOverUpcoming(
      {
        status: matchRow.status,
        currentInnings: Number(matchRow.current_innings),
        legalBallsInInnings: Number(matchRow.legal_balls_in_innings),
        oversPerInnings: Number(matchRow.overs_per_innings),
      },
      input.innings,
      input.over
    );
    if (!check.allowed) {
      throw new HttpError(409, check.reason ?? 'Over is locked for predictions');
    }

    // Also guard against a wide/no-ball having already been bowled in this over (legal_balls still 0 for over 1)
    const [existingBalls] = await conn.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt FROM balls
       WHERE match_id = ? AND loop_id = ? AND innings = ? AND over_number = ?`,
      [input.matchId, loopId, input.innings, input.over]
    );
    if (Number(existingBalls[0].cnt) > 0) {
      throw new HttpError(409, `Over ${input.over} has already started and is locked`);
    }

    let insertId: number;
    try {
      const [result] = await conn.query<ResultSetHeader>(
        `INSERT INTO predictions (match_id, loop_id, user_id, innings, over_number, bucket)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [input.matchId, loopId, input.userId, input.innings, input.over, input.bucket]
      );
      insertId = Number(result.insertId);
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new HttpError(
          409,
          `You already submitted a prediction for innings ${input.innings}, over ${input.over}`
        );
      }
      throw err;
    }

    const [createdRows] = await conn.query<PredictionRow[]>(
      'SELECT * FROM predictions WHERE id = ? LIMIT 1',
      [insertId]
    );

    await conn.commit();
    return mapPredictionRow(createdRows[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Scores all unscored predictions for a completed over inside an active transaction.
 * Uses `SELECT ... FOR UPDATE` + `scored_at IS NULL` so double-counting is impossible
 * even if called concurrently or retried.
 */
export async function scoreOverPredictionsTx(
  conn: PoolConnection,
  ctx: {
    matchId: string;
    loopId: number;
    innings: number;
    overNumber: number;
  }
): Promise<{ scoredCount: number; actualRuns: number; actualBucket: PredictionBucket }> {
  const [runRows] = await conn.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(total_runs), 0) AS total_runs
     FROM balls
     WHERE match_id = ? AND loop_id = ? AND innings = ? AND over_number = ?`,
    [ctx.matchId, ctx.loopId, ctx.innings, ctx.overNumber]
  );

  const actualRuns = Number(runRows[0]?.total_runs ?? 0);
  const actualBucket = bucketForRuns(actualRuns);

  const [pending] = await conn.query<PredictionRow[]>(
    `SELECT id, bucket
     FROM predictions
     WHERE match_id = ? AND loop_id = ? AND innings = ? AND over_number = ?
       AND scored_at IS NULL
     FOR UPDATE`,
    [ctx.matchId, ctx.loopId, ctx.innings, ctx.overNumber]
  );

  let scoredCount = 0;
  for (const row of pending) {
    const points = calculatePredictionPoints(row.bucket, actualBucket);
    const [updateResult] = await conn.query<ResultSetHeader>(
      `UPDATE predictions
       SET actual_runs = ?, actual_bucket = ?, points_awarded = ?, scored_at = CURRENT_TIMESTAMP
       WHERE id = ? AND scored_at IS NULL`,
      [actualRuns, actualBucket, points, row.id]
    );
    scoredCount += updateResult.affectedRows;
  }

  return { scoredCount, actualRuns, actualBucket };
}

export async function getLeaderboard(
  pool: Pool,
  matchId: string,
  limit = 50
): Promise<LeaderboardEntry[]> {
  const [rows] = await pool.query<LeaderboardRow[]>(
    `SELECT u.id AS user_id,
            u.name AS name,
            COALESCE(SUM(p.points_awarded), 0) AS points,
            COALESCE(SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
            COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS scored_count,
            COUNT(p.id) AS total_predictions
     FROM predictions p
     INNER JOIN users u ON u.id = p.user_id
     WHERE p.match_id = ?
     GROUP BY u.id, u.name
     ORDER BY points DESC, exact_hits DESC, u.name ASC
     LIMIT ?`,
    [matchId, Math.max(1, Math.min(100, Math.floor(limit)))]
  );

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: Number(row.user_id),
    name: row.name,
    points: Number(row.points),
    exactHits: Number(row.exact_hits),
    scoredCount: Number(row.scored_count),
    totalPredictions: Number(row.total_predictions),
  }));
}

export async function getUserPredictionsForMatch(
  pool: Pool,
  matchId: string,
  userId: number,
  loopId?: number
): Promise<PredictionRecord[]> {
  const params: unknown[] = [matchId, userId];
  let sql = `SELECT * FROM predictions WHERE match_id = ? AND user_id = ?`;
  if (loopId && loopId > 0) {
    sql += ' AND loop_id = ?';
    params.push(loopId);
  }
  sql += ' ORDER BY loop_id DESC, innings ASC, over_number ASC';

  const [rows] = await pool.query<PredictionRow[]>(sql, params);
  return rows.map(mapPredictionRow);
}
