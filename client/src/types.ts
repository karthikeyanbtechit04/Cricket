export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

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
  onlineCount?: number;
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
  extraType: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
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

export type PredictionBucket = '0-5' | '6-10' | '11+';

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

export interface ChatMessageDTO {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummaryDTO {
  innings: number;
  battingTeam: string;
  score: number;
  wickets: number;
  overs: string;
  highlights: string[];
  source: 'ai' | 'template';
}
