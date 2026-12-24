import type { Pool, RowDataPacket } from 'mysql2/promise';
import { formatOvers } from '../cricket/engine.js';
import type { EventBus } from '../realtime/eventBus.js';
import type { LlmClient } from './llmClient.js';

export interface InningsSummaryDTO {
  innings: number;
  battingTeam: string;
  score: number;
  wickets: number;
  overs: string;
  highlights: string[];
  source: 'ai' | 'template';
}

interface SummaryAggregates {
  innings: number;
  battingTeam: string;
  score: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  fours: number;
  sixes: number;
  topBatter: { name: string; runs: number; balls: number } | null;
  topBowler: { name: string; wickets: number; runs: number } | null;
  bestOver: { over: number; runs: number } | null;
}

export function buildTemplateSummaryHighlights(agg: SummaryAggregates): string[] {
  const h1 = agg.topBatter
    ? `${agg.topBatter.name} led the batting with ${agg.topBatter.runs} off ${agg.topBatter.balls} balls.`
    : `${agg.battingTeam} posted ${agg.score}/${agg.wickets} in ${agg.overs} overs.`;

  const h2 = agg.topBowler && agg.topBowler.wickets > 0
    ? `${agg.topBowler.name} topped the wickets column with ${agg.topBowler.wickets}/${agg.topBowler.runs}.`
    : `Boundary count finished at ${agg.fours} fours and ${agg.sixes} sixes.`;

  const h3 = agg.bestOver
    ? `Over ${agg.bestOver.over} was the biggest swing, yielding ${agg.bestOver.runs} runs.`
    : `Final innings total: ${agg.score}/${agg.wickets} (${agg.overs} overs).`;

  return [h1, h2, h3];
}

export async function generateAndStoreInningsSummary(
  pool: Pool,
  eventBus: EventBus,
  llmClient: LlmClient | undefined,
  ctx: { matchId: string; loopId: number; innings: number; battingTeam: string }
): Promise<InningsSummaryDTO | null> {
  const [totRows] = await pool.query<RowDataPacket[]>(
    `SELECT COALESCE(MAX(team_score), 0) AS score,
            COALESCE(MAX(team_wickets), 0) AS wickets,
            COALESCE(MAX(legal_balls_in_innings), 0) AS legal_balls,
            COALESCE(SUM(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END), 0) AS fours,
            COALESCE(SUM(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END), 0) AS sixes
     FROM balls
     WHERE match_id = ? AND loop_id = ? AND innings = ?`,
    [ctx.matchId, ctx.loopId, ctx.innings]
  );

  const legalBalls = Number(totRows[0]?.legal_balls ?? 0);
  if (legalBalls === 0 && Number(totRows[0]?.score ?? 0) === 0) return null;

  const [topBatRows] = await pool.query<RowDataPacket[]>(
    `SELECT batter_name, SUM(runs_batter) AS runs,
            SUM(CASE WHEN extra_type != 'wide' THEN 1 ELSE 0 END) AS balls
     FROM balls
     WHERE match_id = ? AND loop_id = ? AND innings = ?
     GROUP BY batter_name
     ORDER BY runs DESC, balls ASC
     LIMIT 1`,
    [ctx.matchId, ctx.loopId, ctx.innings]
  );

  const [topBowlRows] = await pool.query<RowDataPacket[]>(
    `SELECT bowler_name, SUM(is_wicket) AS wickets,
            SUM(CASE WHEN extra_type IN ('none','wide','noball') THEN total_runs ELSE 0 END) AS runs
     FROM balls
     WHERE match_id = ? AND loop_id = ? AND innings = ?
     GROUP BY bowler_name
     ORDER BY wickets DESC, runs ASC
     LIMIT 1`,
    [ctx.matchId, ctx.loopId, ctx.innings]
  );

  const [bestOverRows] = await pool.query<RowDataPacket[]>(
    `SELECT over_number, SUM(total_runs) AS runs
     FROM balls
     WHERE match_id = ? AND loop_id = ? AND innings = ?
     GROUP BY over_number
     ORDER BY runs DESC
     LIMIT 1`,
    [ctx.matchId, ctx.loopId, ctx.innings]
  );

  const agg: SummaryAggregates = {
    innings: ctx.innings,
    battingTeam: ctx.battingTeam,
    score: Number(totRows[0].score),
    wickets: Number(totRows[0].wickets),
    legalBalls,
    overs: formatOvers(legalBalls),
    fours: Number(totRows[0].fours),
    sixes: Number(totRows[0].sixes),
    topBatter: topBatRows[0]
      ? {
          name: String(topBatRows[0].batter_name),
          runs: Number(topBatRows[0].runs),
          balls: Number(topBatRows[0].balls),
        }
      : null,
    topBowler: topBowlRows[0]
      ? {
          name: String(topBowlRows[0].bowler_name),
          wickets: Number(topBowlRows[0].wickets),
          runs: Number(topBowlRows[0].runs),
        }
      : null,
    bestOver: bestOverRows[0]
      ? {
          over: Number(bestOverRows[0].over_number),
          runs: Number(bestOverRows[0].runs),
        }
      : null,
  };

  let highlights = buildTemplateSummaryHighlights(agg);
  let source: 'ai' | 'template' = 'template';

  if (llmClient && llmClient.isConfigured) {
    try {
      const raw = await llmClient.generate({
        systemPrompt:
          'Write exactly 3 concise cricket innings highlight bullets (max 18 words each) using ONLY the verified stats JSON provided. Reply strictly as JSON: {"highlights":["...","...","..."]}. Do not invent numbers.',
        userPrompt: `Innings stats: ${JSON.stringify(agg)}`,
        temperature: 0.4,
        maxTokens: 160,
        jsonMode: true,
        timeoutMs: 3000,
      });
      if (raw) {
        const parsed = JSON.parse(raw) as { highlights?: unknown };
        if (
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          parsed.highlights.every((x) => typeof x === 'string' && x.trim().length > 5)
        ) {
          highlights = parsed.highlights.map((x) => x.trim());
          source = 'ai';
        }
      }
    } catch {
      // Fall back to template highlights
    }
  }

  const summary: InningsSummaryDTO = {
    innings: agg.innings,
    battingTeam: agg.battingTeam,
    score: agg.score,
    wickets: agg.wickets,
    overs: agg.overs,
    highlights,
    source,
  };

  const [loopRows] = await pool.query<RowDataPacket[]>(
    'SELECT summary_json FROM match_loops WHERE id = ? LIMIT 1',
    [ctx.loopId]
  );

  let existing: InningsSummaryDTO[] = [];
  const rawJson = loopRows[0]?.summary_json;
  if (rawJson) {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (Array.isArray(parsed)) {
      existing = parsed.filter((s: InningsSummaryDTO) => s.innings !== ctx.innings);
    }
  }
  existing.push(summary);
  existing.sort((a, b) => a.innings - b.innings);

  await pool.query('UPDATE match_loops SET summary_json = ? WHERE id = ?', [
    JSON.stringify(existing),
    ctx.loopId,
  ]);

  await eventBus.publish(ctx.matchId, {
    type: 'innings_summary',
    matchId: ctx.matchId,
    loopId: ctx.loopId,
    innings: ctx.innings,
    summary: { ...summary },
  });

  return summary;
}

export async function getCurrentLoopSummaries(
  pool: Pool,
  matchId: string
): Promise<InningsSummaryDTO[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ml.summary_json
     FROM matches m
     INNER JOIN match_loops ml ON ml.id = m.current_loop_id
     WHERE m.id = ?
     LIMIT 1`,
    [matchId]
  );
  const rawJson = rows[0]?.summary_json;
  if (!rawJson) return [];
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    return Array.isArray(parsed) ? (parsed as InningsSummaryDTO[]) : [];
  } catch {
    return [];
  }
}
