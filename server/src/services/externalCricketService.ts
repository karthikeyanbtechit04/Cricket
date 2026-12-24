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

export interface VideoLink {
  label: string;
  url: string;
  kind: 'stream' | 'official' | 'highlights';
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
  isUpcoming: boolean;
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
  videoLinks: VideoLink[];
  source: 'cricapi';
}

export interface ExternalMatchDetails extends ExternalLiveMatch {
  tossWinner: string | null;
  tossChoice: string | null;
  matchWinner: string | null;
  bbbEnabled: boolean;
  hasSquad: boolean;
  detailSource: 'match_info' | 'cached_list';
  detailError: string | null;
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
    upcoming: number;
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
  tossWinner?: string;
  tossChoice?: string;
  matchWinner?: string;
  bbbEnabled?: boolean;
  hasSquad?: boolean;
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

export function buildOfficialVideoLinks(matchName: string): VideoLink[] {
  const lower = matchName.toLowerCase();
  const query = encodeURIComponent(`${matchName} live cricket`);
  const links: VideoLink[] = [
    {
      label: 'YouTube Live',
      url: `https://www.youtube.com/results?search_query=${query}&sp=EgJAAQ%253D%253D`,
      kind: 'stream',
    },
  ];

  if (
    lower.includes('vijay hazare') ||
    lower.includes('ranji') ||
    lower.includes('syed mushtaq') ||
    lower.includes('india') ||
    lower.includes('bcci')
  ) {
    links.push({
      label: 'JioHotstar',
      url: 'https://www.hotstar.com/in/sports/cricket',
      kind: 'official',
    });
    links.push({
      label: 'BCCI.tv',
      url: 'https://www.bcci.tv/',
      kind: 'official',
    });
  } else {
    links.push({
      label: 'JioHotstar',
      url: 'https://www.hotstar.com/in/sports/cricket',
      kind: 'official',
    });
    links.push({
      label: 'FanCode',
      url: 'https://www.fancode.com/cricket',
      kind: 'official',
    });
  }

  links.push({
    label: 'Match Highlights',
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${matchName} highlights`)}`,
    kind: 'highlights',
  });

  return links;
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
  const isUpcoming = !matchStarted && !matchEnded;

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
    status: String(raw.status ?? (isLive ? 'Match in progress' : isUpcoming ? 'Upcoming match' : 'Completed')),
    venue: String(raw.venue ?? ''),
    dateTimeGMT: raw.dateTimeGMT ?? null,
    isLive,
    isUpcoming,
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
    videoLinks: buildOfficialVideoLinks(String(raw.name)),
    source: 'cricapi',
  };
}

function buildCounts(matches: ExternalLiveMatch[]) {
  return {
    all: matches.length,
    live: matches.filter((m) => m.isLive).length,
    upcoming: matches.filter((m) => m.isUpcoming).length,
    t20: matches.filter((m) => m.matchType === 't20').length,
    odi: matches.filter((m) => m.matchType === 'odi').length,
    test: matches.filter((m) => m.matchType === 'test').length,
  };
}

export interface ExternalCricketService {
  readonly isConfigured: boolean;
  getSnapshot(filter?: string, forceRefresh?: boolean): Promise<LiveMatchesSnapshot>;
  getMatchDetails(matchId: string): Promise<ExternalMatchDetails | null>;
}

export function createExternalCricketService(options: {
  apiKey?: string;
  pollMs?: number;
}): ExternalCricketService {
  const apiKey = options.apiKey?.trim() || undefined;
  const pollMs = Math.max(15_000, options.pollMs ?? 60_000);
  const upcomingPollMs = Math.max(300_000, pollMs * 5); // Future matches rarely change; refresh every 5+ min
  const manualCooldownMs = 15_000;
  const detailCacheMs = 60_000;

  let cachedLive: ExternalLiveMatch[] = [];
  let cachedUpcoming: ExternalLiveMatch[] = [];
  let lastLiveFetchedAt = 0;
  let lastUpcomingFetchedAt = 0;
  let lastError: string | null = null;
  let inflight: Promise<void> | null = null;

  const detailCache = new Map<string, { at: number; data: ExternalMatchDetails }>();

  async function fetchCricApiList(endpoint: 'currentMatches' | 'matches'): Promise<RawCricApiMatch[]> {
    if (!apiKey) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://api.cricapi.com/v1/${endpoint}?apikey=${encodeURIComponent(
        apiKey
      )}&offset=0`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Cricket API (${endpoint}) returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        status?: string;
        reason?: string;
        data?: RawCricApiMatch[];
      };
      if (json.status !== 'success') {
        throw new Error(json.reason || `Cricket API (${endpoint}) returned non-success status`);
      }
      return Array.isArray(json.data) ? json.data : [];
    } finally {
      clearTimeout(timer);
    }
  }

  function getMergedLiveAndUpcoming(): ExternalLiveMatch[] {
    const byId = new Map<string, ExternalLiveMatch>();
    for (const m of cachedLive) {
      if (m.isLive || m.isUpcoming) byId.set(m.id, m);
    }
    for (const m of cachedUpcoming) {
      if (!byId.has(m.id) && m.isUpcoming) byId.set(m.id, m);
    }

    return Array.from(byId.values()).sort((a, b) => {
      if (a.isLive !== b.isLive) return Number(b.isLive) - Number(a.isLive);
      const tA = a.dateTimeGMT ? Date.parse(a.dateTimeGMT) : Number.MAX_SAFE_INTEGER;
      const tB = b.dateTimeGMT ? Date.parse(b.dateTimeGMT) : Number.MAX_SAFE_INTEGER;
      return tA - tB;
    });
  }

  async function refreshLists(includeUpcoming: boolean): Promise<void> {
    if (!apiKey) return;
    if (inflight) {
      await inflight;
      return;
    }

    inflight = (async () => {
      try {
        const liveRaw = await fetchCricApiList('currentMatches');
        cachedLive = liveRaw
          .map(normalizeCricApiMatch)
          .filter((m): m is ExternalLiveMatch => m !== null && !m.matchEnded);
        lastLiveFetchedAt = Date.now();
        lastError = null;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Failed to fetch live cricket scores';
      }

      if (includeUpcoming) {
        try {
          const upRaw = await fetchCricApiList('matches');
          const now = Date.now() - 2 * 60 * 60 * 1000; // ignore matches long past
          cachedUpcoming = upRaw
            .map(normalizeCricApiMatch)
            .filter((m): m is ExternalLiveMatch => {
              if (!m || !m.isUpcoming) return false;
              if (!m.dateTimeGMT) return true;
              const ts = Date.parse(m.dateTimeGMT);
              return Number.isNaN(ts) || ts >= now;
            });
          lastUpcomingFetchedAt = Date.now();
        } catch (err) {
          if (!lastError) {
            lastError = err instanceof Error ? err.message : 'Failed to fetch upcoming matches';
          }
        }
      }

      inflight = null;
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
          counts: { all: 0, live: 0, upcoming: 0, t20: 0, odi: 0, test: 0 },
        };
      }

      const now = Date.now();
      const liveAge = now - lastLiveFetchedAt;
      const upcomingAge = now - lastUpcomingFetchedAt;
      const shouldFetchLive =
        lastLiveFetchedAt === 0 ||
        liveAge >= pollMs ||
        (forceRefresh && liveAge >= manualCooldownMs);
      const shouldFetchUpcoming =
        lastUpcomingFetchedAt === 0 ||
        upcomingAge >= upcomingPollMs ||
        (forceRefresh && upcomingAge >= manualCooldownMs);

      if (shouldFetchLive || shouldFetchUpcoming) {
        await refreshLists(shouldFetchUpcoming);
      }

      const merged = getMergedLiveAndUpcoming();
      const normalizedFilter = filter.toLowerCase().trim();
      const filtered = merged.filter((m) => {
        if (normalizedFilter === 'live') return m.isLive;
        if (normalizedFilter === 'upcoming') return m.isUpcoming;
        if (normalizedFilter === 't20') return m.matchType === 't20';
        if (normalizedFilter === 'odi') return m.matchType === 'odi';
        if (normalizedFilter === 'test') return m.matchType === 'test';
        return true;
      });

      return {
        configured: true,
        provider: 'cricapi',
        lastUpdated: lastLiveFetchedAt > 0 ? new Date(lastLiveFetchedAt).toISOString() : null,
        stale: lastError !== null && merged.length > 0,
        error: lastError,
        matches: filtered,
        counts: buildCounts(merged),
      };
    },

    async getMatchDetails(matchId: string): Promise<ExternalMatchDetails | null> {
      const cached = detailCache.get(matchId);
      if (cached && Date.now() - cached.at < detailCacheMs) {
        return cached.data;
      }

      const fromList = getMergedLiveAndUpcoming().find((m) => m.id === matchId) ?? null;

      if (!apiKey) {
        return null;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const url = `https://api.cricapi.com/v1/match_info?apikey=${encodeURIComponent(
          apiKey
        )}&id=${encodeURIComponent(matchId)}`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`Cricket API (match_info) returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          status?: string;
          reason?: string;
          data?: RawCricApiMatch;
        };
        if (json.status !== 'success' || !json.data) {
          throw new Error(json.reason || 'Match details unavailable');
        }

        const base = normalizeCricApiMatch(json.data);
        if (!base) throw new Error('Invalid match details payload');

        const details: ExternalMatchDetails = {
          ...base,
          tossWinner: json.data.tossWinner ?? null,
          tossChoice: json.data.tossChoice ?? null,
          matchWinner: json.data.matchWinner ?? null,
          bbbEnabled: Boolean(json.data.bbbEnabled),
          hasSquad: Boolean(json.data.hasSquad),
          detailSource: 'match_info',
          detailError: null,
        };
        detailCache.set(matchId, { at: Date.now(), data: details });
        return details;
      } catch (err) {
        if (!fromList) return null;
        return {
          ...fromList,
          tossWinner: null,
          tossChoice: null,
          matchWinner: null,
          bbbEnabled: false,
          hasSquad: false,
          detailSource: 'cached_list',
          detailError: err instanceof Error ? err.message : 'Unable to fetch extra details',
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
