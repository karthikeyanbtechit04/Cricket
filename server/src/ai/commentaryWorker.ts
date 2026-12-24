import type { Pool } from 'mysql2/promise';
import type { EventBus } from '../realtime/eventBus.js';
import type { BallDTO } from '../services/matchService.js';
import type { LlmClient } from './llmClient.js';

export function sanitizeCommentaryLine(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 6 || cleaned.length > 240) {
    return null;
  }
  return cleaned;
}

export interface CommentaryWorkerOptions {
  pool: Pool;
  eventBus: EventBus;
  llmClient: LlmClient;
  timeoutMs?: number;
}

/**
 * Generates an optional AI one-liner asynchronously AFTER the ball is committed & broadcast.
 * Never throws and never blocks the live ball feed.
 */
export function createCommentaryWorker(options: CommentaryWorkerOptions) {
  const { pool, eventBus, llmClient, timeoutMs = 2000 } = options;

  return {
    schedule(ball: BallDTO): void {
      if (!llmClient.isConfigured) return;

      void (async () => {
        try {
          const facts = {
            batter: ball.batter,
            bowler: ball.bowler,
            battingTeam: ball.battingTeam,
            event: ball.eventLabel,
            runsBatter: ball.runsBatter,
            runsExtras: ball.runsExtras,
            extraType: ball.extraType,
            isWicket: ball.isWicket,
            wicketType: ball.wicketType,
            score: `${ball.teamScore}/${ball.teamWickets}`,
            overs: ball.overs,
          };

          const raw = await llmClient.generate({
            systemPrompt:
              'You are a crisp T20 cricket commentator. Write exactly ONE exciting sentence (max 22 words) describing ONLY the ball data JSON given. Do not invent career stats, speeds, distances, or other player names.',
            userPrompt: `Ball data: ${JSON.stringify(facts)}`,
            temperature: 0.6,
            maxTokens: 60,
            timeoutMs,
          });

          if (!raw) return;
          const line = sanitizeCommentaryLine(raw);
          if (!line) return;

          await pool.query(
            `UPDATE balls
             SET commentary = ?, commentary_source = 'ai'
             WHERE match_id = ? AND seq = ?`,
            [line, ball.matchId, ball.seq]
          );

          await eventBus.publish(ball.matchId, {
            type: 'commentary_update',
            matchId: ball.matchId,
            seq: ball.seq,
            commentary: line,
            commentarySource: 'ai',
          });
        } catch {
          // Never interrupt or fail the live feed if AI commentary errors out
        }
      })();
    },
  };
}
