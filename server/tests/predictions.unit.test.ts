import { describe, expect, it } from 'vitest';
import {
  bucketForRuns,
  calculatePredictionPoints,
  isOverUpcoming,
} from '../src/services/predictionService.js';

describe('Predictions unit tests', () => {
  it('maps over run totals into exact buckets', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');
  });

  it('awards 10 for exact, 3 for adjacent, and 0 for opposite bucket', () => {
    expect(calculatePredictionPoints('0-5', '0-5')).toBe(10);
    expect(calculatePredictionPoints('6-10', '6-10')).toBe(10);
    expect(calculatePredictionPoints('11+', '11+')).toBe(10);

    expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
    expect(calculatePredictionPoints('6-10', '0-5')).toBe(3);
    expect(calculatePredictionPoints('6-10', '11+')).toBe(3);
    expect(calculatePredictionPoints('11+', '6-10')).toBe(3);

    expect(calculatePredictionPoints('0-5', '11+')).toBe(0);
    expect(calculatePredictionPoints('11+', '0-5')).toBe(0);
  });

  it('locks overs strictly once started or completed and allows upcoming overs only', () => {
    // Before first ball of innings 1, over 1 and over 2 are open
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 0, oversPerInnings: 5 },
        1,
        1
      ).allowed
    ).toBe(true);
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 0, oversPerInnings: 5 },
        1,
        2
      ).allowed
    ).toBe(true);

    // After 1 legal ball in over 1, over 1 is locked, over 2 is open
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 1, oversPerInnings: 5 },
        1,
        1
      ).allowed
    ).toBe(false);
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 1, oversPerInnings: 5 },
        1,
        2
      ).allowed
    ).toBe(true);

    // During over 3 (12 legal balls bowled, currently 2.0), over 1 & 2 locked, over 3 locked? Wait: legalBalls=12 -> 2.0 -> over 3 hasn't started yet unless balls exist!
    // After 13 legal balls (2.1), over 3 is definitely locked, over 4 open.
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 13, oversPerInnings: 5 },
        1,
        3
      ).allowed
    ).toBe(false);
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 13, oversPerInnings: 5 },
        1,
        4
      ).allowed
    ).toBe(true);

    // Innings 2 allows predicting upcoming innings 2 overs while rejecting innings 1
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 2, legalBallsInInnings: 3, oversPerInnings: 5 },
        1,
        5
      ).allowed
    ).toBe(false);
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 2, legalBallsInInnings: 3, oversPerInnings: 5 },
        2,
        2
      ).allowed
    ).toBe(true);

    // Out-of-range over or completed match rejected
    expect(
      isOverUpcoming(
        { status: 'live', currentInnings: 1, legalBallsInInnings: 0, oversPerInnings: 5 },
        1,
        6
      ).allowed
    ).toBe(false);
    expect(
      isOverUpcoming(
        { status: 'completed', currentInnings: 2, legalBallsInInnings: 30, oversPerInnings: 5 },
        2,
        5
      ).allowed
    ).toBe(false);
  });
});
