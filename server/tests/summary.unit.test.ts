import { describe, expect, it } from 'vitest';
import { buildTemplateSummaryHighlights } from '../src/ai/summaryService.js';

describe('Innings summary highlights unit tests', () => {
  it('builds exactly 3 grounded highlights from innings aggregates', () => {
    const highlights = buildTemplateSummaryHighlights({
      innings: 1,
      battingTeam: 'Mumbai Mavericks',
      score: 54,
      wickets: 2,
      legalBalls: 30,
      overs: '5.0',
      fours: 4,
      sixes: 2,
      topBatter: { name: 'Aarav Mehta', runs: 28, balls: 14 },
      topBowler: { name: 'Tejas Reddy', wickets: 2, runs: 12 },
      bestOver: { over: 4, runs: 16 },
    });

    expect(highlights).toHaveLength(3);
    expect(highlights[0]).toContain('Aarav Mehta');
    expect(highlights[0]).toContain('28');
    expect(highlights[1]).toContain('Tejas Reddy');
    expect(highlights[1]).toContain('2/12');
    expect(highlights[2]).toContain('Over 4');
    expect(highlights[2]).toContain('16');
  });

  it('handles zero-wicket innings cleanly without inventing bowler wickets', () => {
    const highlights = buildTemplateSummaryHighlights({
      innings: 1,
      battingTeam: 'Chennai Chargers',
      score: 41,
      wickets: 0,
      legalBalls: 30,
      overs: '5.0',
      fours: 3,
      sixes: 1,
      topBatter: { name: 'Karthik Subramanian', runs: 21, balls: 15 },
      topBowler: { name: 'Harsh Iyer', wickets: 0, runs: 9 },
      bestOver: { over: 2, runs: 12 },
    });

    expect(highlights).toHaveLength(3);
    expect(highlights[1]).toContain('3 fours and 1 sixes');
  });
});
