import { describe, expect, it } from 'vitest';
import {
  formatOversFromBalls,
  normalizeCricApiMatch,
  normalizeMatchType,
  oversDecimalToBalls,
} from '../src/services/externalCricketService.js';

describe('External Cricket API normalizer unit tests', () => {
  it('converts decimal overs to exact legal balls and formats cleanly', () => {
    expect(oversDecimalToBalls(0)).toBe(0);
    expect(oversDecimalToBalls(4.3)).toBe(27);
    expect(oversDecimalToBalls(19.5)).toBe(119);
    expect(oversDecimalToBalls(20)).toBe(120);
    expect(formatOversFromBalls(27)).toBe('4.3');
    expect(formatOversFromBalls(119)).toBe('19.5');
  });

  it('normalizes match types across T20, ODI, and Test', () => {
    expect(normalizeMatchType('t20')).toBe('t20');
    expect(normalizeMatchType('T10')).toBe('t20');
    expect(normalizeMatchType('odi')).toBe('odi');
    expect(normalizeMatchType('test')).toBe('test');
    expect(normalizeMatchType('custom')).toBe('other');
  });

  it('calculates exact balls, CRR, target, balls remaining, and RRR for a live T20 chase', () => {
    const match = normalizeCricApiMatch({
      id: 'ext-1',
      name: 'India vs Australia, 3rd T20I',
      matchType: 't20',
      status: 'India need 45 runs in 30 balls',
      venue: 'Chennai',
      matchStarted: true,
      matchEnded: false,
      teams: ['India', 'Australia'],
      teamInfo: [
        { name: 'India', shortname: 'IND' },
        { name: 'Australia', shortname: 'AUS' },
      ],
      score: [
        { r: 180, w: 6, o: 20, inning: 'Australia Inning 1' },
        { r: 136, w: 3, o: 15, inning: 'India Inning 1' },
      ],
    });

    expect(match).not.toBeNull();
    expect(match!.isLive).toBe(true);
    expect(match!.matchType).toBe('t20');
    expect(match!.scores[0].runRate).toBe(9);
    expect(match!.scores[1].legalBalls).toBe(90);
    expect(match!.scores[1].runRate).toBe(9.07);
    expect(match!.targetRuns).toBe(181);
    expect(match!.requiredRuns).toBe(45);
    expect(match!.ballsRemaining).toBe(30);
    expect(match!.requiredRunRate).toBe(9);
  });
});
