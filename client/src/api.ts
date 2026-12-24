import type {
  AuthUser,
  BallDTO,
  ChatMessageDTO,
  ExternalMatchDetails,
  InningsSummaryDTO,
  LeaderboardEntry,
  LiveMatchesSnapshot,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
} from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  }
  return body;
}

export const api = {
  health: () => requestJson<{ status: string }>('/api/health'),

  signup: (email: string, password: string, name: string) =>
    requestJson<{ token: string; user: AuthUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    requestJson<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => requestJson<{ user: AuthUser }>('/api/auth/me', {}, token),

  getMatches: () => requestJson<{ matches: MatchSummary[] }>('/api/matches'),

  getBallsSince: (matchId: string, since = 0) =>
    requestJson<{ balls: BallDTO[] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),

  simulate: (matchId: string, token: string, count = 1) =>
    requestJson<{ ball: BallDTO; balls: BallDTO[]; match: MatchSummary }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      { method: 'POST', body: JSON.stringify({ count }) },
      token
    ),

  predict: (
    matchId: string,
    token: string,
    payload: { innings: number; over: number; bucket: PredictionBucket }
  ) =>
    requestJson<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  myPredictions: (matchId: string, token: string) =>
    requestJson<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      {},
      token
    ),

  leaderboard: (matchId: string) =>
    requestJson<{ matchId: string; leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    ),

  chatHistory: (matchId: string) =>
    requestJson<{ messages: ChatMessageDTO[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat?limit=60`
    ),

  sendChat: (matchId: string, token: string, text: string) =>
    requestJson<{ message: ChatMessageDTO; remaining: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    ),

  ask: (matchId: string, question: string) =>
    requestJson<{ answer: string; intent?: string; source?: string }>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) }
    ),

  summaries: (matchId: string) =>
    requestJson<{ summaries: InningsSummaryDTO[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/summary`
    ),

  vapidPublicKey: () =>
    requestJson<{ publicKey: string | null }>('/api/push/vapid-public-key'),

  subscribePush: (matchId: string, subscription: PushSubscriptionJSON, token?: string | null) =>
    requestJson<{ ok: boolean }>(
      '/api/push/subscribe',
      { method: 'POST', body: JSON.stringify({ matchId, subscription }) },
      token
    ),

  liveMatches: (type = 'all') =>
    requestJson<LiveMatchesSnapshot>(
      `/api/live-matches?type=${encodeURIComponent(type)}`
    ),

  refreshLiveMatches: (type = 'all') =>
    requestJson<LiveMatchesSnapshot>(
      `/api/live-matches/refresh?type=${encodeURIComponent(type)}`,
      { method: 'POST' }
    ),

  liveMatchDetails: (matchId: string) =>
    requestJson<{ match: ExternalMatchDetails }>(
      `/api/live-matches/${encodeURIComponent(matchId)}`
    ),
};
