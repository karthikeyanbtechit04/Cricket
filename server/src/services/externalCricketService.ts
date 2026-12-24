export type ExternalMatchType = 't20' | 'odi' | 'test' | 'other';

export interface ParsedInningsScore {
  inning: string;
  runs: number;
  wickets: number;
  overs: number;
  oversText: string;
  legalBalls: number;
  runRate: number;
}

export interface ExternalLiveMatch {
  id: string;
  name: string;
  matchType: ExternalMatchType;
  matchTypeLabel: string;
  status: string;
  venue: string;
  dateTimeGMT: string | null;
  isLive: boolean;
  matchStarted: boolean;
  matchEnded: boolean;
  teams: string[];
  teamShorts: string[];
  scores: ParsedInningsScore[];
  latestScore: ParsedInningsScore | null;
  targetRuns: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  source: 'cricapi';
}

export interface LiveMatchesSnapshot {
  configured: boolean;
  provider: 'cricapi';
  lastUpdated: string | null;
  stale: boolean;
  error: string | null;
  matches: ExternalLiveMatch[];
  counts: {
    all: number;
    live: number;
    t20: number;
    odi: number;
    test: number;
  };
}

interface RawCricApiScore {
  r?: number;
  w?: number;
  o?: number;
  inning?: string;
}

interface RawCricApiMatch {
  id?: string;
  name?: string;
  matchType?: string;
  status?: string;
  venue?: string;
  dateTimeGMT?: string;
  teams?: string[];
  teamInfo?: { name?: string; shortname?: string }[];
  score?: RawCricApiScore[];
  matchStarted?: boolean;
  matchEnded?: boolean;
}

/**
 * Converts cricket decimal overs (e.g. 14.3 = 14 overs + 3 balls) into exact legal balls.
 */
export function oversDecimalToBalls(overs: number): number {
  if (!Number.isFinite(overs) || overs <= 0) return 0;
  const completedOvers = Math.floor(overs);
  const rawBalls = Math.round((overs - completedOvers) * 10);
  const balls = Math.max(0, Math.min(5, rawBalls));
  return completedOvers * 6 + balls;
}

export function formatOversFromBalls(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function normalizeMatchType(raw?: string): ExternalMatchType {
  const val = (raw ?? '').toLowerCase().trim();
  if (val.includes('t20') || val.includes('t10') || val.includes('hundred')) return 't20';
  if (val.includes('odi') || val.includes('list a')) return 'odi';
  if (val.includes('test') || val.includes('fc')) return 'test';
  return 'other';
}

function matchTypeLabel(raw?: string, normalized: ExternalMatchType = 'other'): string {
  const trimmed = (raw ?? '').trim().toUpperCase();
  if (trimmed) return trimmed;
  if (normalized === 't20') return 'T20';
  if (normalized === 'odi') return 'ODI';
  if (normalized === 'test') return 'TEST';
  return 'MATCH';
}

function maxOversForFormat(matchType: ExternalMatchType): number | null {
  if (matchType === 't20') return 20;
  if (matchType === 'odi') return 50;
  return null;
}

function fallbackShortName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
  return name.slice(0, 3).toUpperCase();
}

export function normalizeCricApiMatch(raw: RawCricApiMatch): ExternalLiveMatch | null {
  if (!raw.id || !raw.name) return null;

  const matchType = normalizeMatchType(raw.matchType);
  const teams = Array.isArray(raw.teams) ? raw.teams.filter(Boolean) : [];
  const teamShorts = teams.map((teamName) => {
    const info = raw.teamInfo?.find(
      (ti) => ti.name && ti.name.toLowerCase() === teamName.toLowerCase()
    );
    return info?.shortname ? info.shortname.toUpperCase() : fallbackShortName(teamName);
  });

  const scores: ParsedInningsScore[] = (Array.isArray(raw.score) ? raw.score : []).map((s) => {
    const runs = Number(s.r ?? 0);
    const wickets = Number(s.w ?? 0);
    const oversNum = Number(s.o ?? 0);
    const legalBalls = oversDecimalToBalls(oversNum);
    const runRate = legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0;
    return {
      inning: String(s.inning ?? 'Innings'),
      runs,
      wickets,
      overs: oversNum,
      oversText: formatOversFromBalls(legalBalls),
      legalBalls,
      runRate,
    };
  });

  const latestScore = scores.length > 0 ? scores[scores.length - 1] : null;
  const matchStarted = Boolean(raw.matchStarted);
  const matchEnded = Boolean(raw.matchEnded);
  const isLive = matchStarted && !matchEnded;

  // Compute chase target / required run rate for limited-overs 2nd innings
  let targetRuns: number | null = null;
  let requiredRuns: number | null = null;
  let ballsRemaining: number | null = null;
  let requiredRunRate: number | null = null;

  const formatOvers = maxOversForFormat(matchType);
  if (formatOvers && scores.length === 2 && isLive) {
    targetRuns = scores[0].runs + 1;
    requiredRuns = Math.max(0, targetRuns - scores[1].runs);
    ballsRemaining = Math.max(0, formatOvers * 6 - scores[1].legalBalls);
    if (ballsRemaining > 0 && requiredRuns > 0) {
      requiredRunRate = Number(((requiredRuns * 6) / ballsRemaining).toFixed(2));
    }
  }

  return {
    id: String(raw.id),
    name: String(raw.name),
    matchType,
    matchTypeLabel: matchTypeLabel(raw.matchType, matchType),
    status: String(raw.status ?? (isLive ? 'Match in progress' : 'Scheduled')),
    venue: String(raw.venue ?? ''),
    dateTimeGMT: raw.dateTimeGMT ?? null,
    isLive,
    matchStarted,
    matchEnded,
    teams,
    teamShorts,
    scores,
    latestScore,
    targetRuns,
    requiredRuns,
    ballsRemaining,
    requiredRunRate,
    source: 'cricapi',
  };
}

function buildCounts(matches: ExternalLiveMatch[]) {
  return {
    all: matches.length,
    live: matches.filter((m) => m.isLive).length,
    t20: matches.filter((m) => m.matchType === 't20').length,
    odi: matches.filter((m) => m.matchType === 'odi').length,
    test: matches.filter((m) => m.matchType === 'test').length,
  };
}

export interface ExternalCricketService {
  readonly isConfigured: boolean;
  getSnapshot(filter?: string, forceRefresh?: boolean): Promise<LiveMatchesSnapshot>;
}

export function createExternalCricketService(options: {
  apiKey?: string;
  pollMs?: number;
}): ExternalCricketService {
  const apiKey = options.apiKey?.trim() || undefined;
  const pollMs = Math.max(15_000, options.pollMs ?? 60_000);
  const manualCooldownMs = 15_000;

  let cachedMatches: ExternalLiveMatch[] = [];
  let lastFetchedAt = 0;
  let lastError: string | null = null;
  let inflight: Promise<void> | null = null;

  async function refreshFromApi(): Promise<void> {
    if (!apiKey) return;
    if (inflight) {
      await inflight;
      return;
    }

    inflight = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const url = `https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(
          apiKey
        )}&offset=0`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`Cricket API returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          status?: string;
          reason?: string;
          data?: RawCricApiMatch[];
        };
        if (json.status !== 'success') {
          throw new Error(json.reason || 'Cricket API returned non-success status');
        }

        const normalized = (Array.isArray(json.data) ? json.data : [])
          .map(normalizeCricApiMatch)
          .filter((m): m is ExternalLiveMatch => m !== null)
          // Prioritize live matches first, then most recently started
          .sort((a, b) => Number(b.isLive) - Number(a.isLive));

        cachedMatches = normalized;
        lastFetchedAt = Date.now();
        lastError = null;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Failed to fetch live cricket scores';
      } finally {
        clearTimeout(timer);
        inflight = null;
      }
    })();

    await inflight;
  }

  return {
    isConfigured: Boolean(apiKey),

    async getSnapshot(filter = 'all', forceRefresh = false): Promise<LiveMatchesSnapshot> {
      if (!apiKey) {
        return {
          configured: false,
          provider: 'cricapi',
          lastUpdated: null,
          stale: false,
          error: null,
          matches: [],
          counts: { all: 0, live: 0, t20: 0, odi: 0, test: 0 },
        };
      }

      const ageMs = Date.now() - lastFetchedAt;
      const shouldFetch =
        lastFetchedAt === 0 ||
        ageMs >= pollMs ||
        (forceRefresh && ageMs >= manualCooldownMs);

      if (shouldFetch) {
        await refreshFromApi();
      }

      const normalizedFilter = filter.toLowerCase().trim();
      const filtered = cachedMatches.filter((m) => {
        if (normalizedFilter === 'live') return m.isLive;
        if (normalizedFilter === 't20') return m.matchType === 't20';
        if (normalizedFilter === 'odi') return m.matchType === 'odi';
        if (normalizedFilter === 'test') return m.matchType === 'test';
        return true;
      });

      return {
        configured: true,
        provider: 'cricapi',
        lastUpdated: lastFetchedAt > 0 ? new Date(lastFetchedAt).toISOString() : null,
        stale: lastError !== null && cachedMatches.length > 0,
        error: lastError,
        matches: filtered,
        counts: buildCounts(cachedMatches),
      };
    },
  };
}
