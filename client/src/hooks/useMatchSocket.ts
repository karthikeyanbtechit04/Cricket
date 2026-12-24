import { useEffect, useRef, useState } from 'react';
import type {
  BallDTO,
  ChatMessageDTO,
  InningsSummaryDTO,
  LeaderboardEntry,
  MatchSummary,
} from '../types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

const CACHE_KEY_MATCH = 'krikbuzz_cached_match_v1';
const CACHE_KEY_BALLS = 'krikbuzz_cached_balls_v1';

interface UseMatchSocketResult {
  match: MatchSummary | null;
  balls: BallDTO[];
  onlineCount: number;
  connectionState: ConnectionState;
  lastSeq: number;
  latestChat: ChatMessageDTO | null;
  liveLeaderboard: LeaderboardEntry[] | null;
  latestSummary: InningsSummaryDTO | null;
  catchUpCount: number;
}

function readCachedMatch(): MatchSummary | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY_MATCH);
    return raw ? (JSON.parse(raw) as MatchSummary) : null;
  } catch {
    return null;
  }
}

function readCachedBalls(): BallDTO[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY_BALLS);
    return raw ? (JSON.parse(raw) as BallDTO[]) : [];
  } catch {
    return [];
  }
}

export function useMatchSocket(matchId: string): UseMatchSocketResult {
  const [match, setMatch] = useState<MatchSummary | null>(() => readCachedMatch());
  const [balls, setBalls] = useState<BallDTO[]>(() => readCachedBalls());
  const [onlineCount, setOnlineCount] = useState(0);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [lastSeq, setLastSeq] = useState(0);
  const [latestChat, setLatestChat] = useState<ChatMessageDTO | null>(null);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LeaderboardEntry[] | null>(null);
  const [latestSummary, setLatestSummary] = useState<InningsSummaryDTO | null>(null);
  const [catchUpCount, setCatchUpCount] = useState(0);

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const reconnectAttemptRef = useRef(0);
  const unmountedRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    let ws: WebSocket | null = null;

    const connect = () => {
      if (unmountedRef.current) return;

      if (!navigator.onLine) {
        setConnectionState('offline');
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
        return;
      }

      setConnectionState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
        matchId
      )}&since=${since}`;

      ws = new WebSocket(wsUrl);
      let replayedInThisConn = 0;

      ws.onopen = () => {
        if (unmountedRef.current) return;
        reconnectAttemptRef.current = 0;
        setConnectionState('live');
      };

      ws.onmessage = (event) => {
        if (unmountedRef.current) return;
        try {
          const msg = JSON.parse(event.data) as Record<string, unknown>;
          const type = msg.type;

          if (type === 'snapshot') {
            const snapMatch = msg.match as MatchSummary;
            setMatch(snapMatch);
            setOnlineCount(Number(msg.onlineCount ?? 0));
            try {
              localStorage.setItem(CACHE_KEY_MATCH, JSON.stringify(snapMatch));
            } catch {
              // Ignore quota errors
            }
            return;
          }

          if (type === 'presence') {
            setOnlineCount(Number(msg.onlineCount ?? 0));
            return;
          }

          if (type === 'loop_started') {
            setMatch((prev) =>
              prev
                ? {
                    ...prev,
                    currentLoopId: Number(msg.loopId),
                    loopNumber: Number(msg.loopNumber),
                    currentInnings: 1,
                    currentOver: 1,
                    legalBalls: 0,
                    overs: '0.0',
                    teamScore: 0,
                    teamWickets: 0,
                    runRate: 0,
                    battingTeam: prev.teamA,
                    bowlingTeam: prev.teamB,
                    targetRuns: null,
                    status: 'live',
                    statusText: `${prev.teamA} batting — Loop #${Number(msg.loopNumber)}`,
                  }
                : prev
            );
            setLatestSummary(null);
            return;
          }

          if (type === 'ball') {
            const ball = msg as unknown as BallDTO;
            // Strict dedup: never accept duplicate or regressing seq
            if (seenSeqsRef.current.has(ball.seq) || ball.seq <= lastSeqRef.current) {
              return;
            }
            seenSeqsRef.current.add(ball.seq);
            lastSeqRef.current = ball.seq;
            setLastSeq(ball.seq);

            if (since > 0) {
              replayedInThisConn += 1;
              if (replayedInThisConn <= 10) {
                setCatchUpCount(replayedInThisConn);
              }
            }

            setBalls((prev) => {
              const next = [...prev, ball].slice(-120);
              try {
                localStorage.setItem(CACHE_KEY_BALLS, JSON.stringify(next.slice(-30)));
              } catch {
                // Ignore quota errors
              }
              return next;
            });

            setMatch((prev) => {
              if (!prev) return prev;
              const oversPerInnings = prev.oversPerInnings;
              const maxLegal = oversPerInnings * 6;
              const innEnded =
                ball.legalBalls >= maxLegal ||
                ball.teamWickets >= 10 ||
                (ball.innings === 2 &&
                  prev.targetRuns !== null &&
                  ball.teamScore >= prev.targetRuns);

              let nextStatusText = `${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets} (${ball.overs})`;
              if (ball.innings === 2 && prev.targetRuns !== null) {
                const need = Math.max(0, prev.targetRuns - ball.teamScore);
                const ballsLeft = Math.max(0, maxLegal - ball.legalBalls);
                nextStatusText =
                  ball.teamScore >= prev.targetRuns
                    ? `${ball.battingTeam} won by ${Math.max(0, 10 - ball.teamWickets)} wickets`
                    : `${ball.battingTeam} need ${need} from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}`;
              }

              const nextMatch: MatchSummary =
                innEnded && ball.innings === 1
                  ? {
                      ...prev,
                      currentLoopId: ball.loopId,
                      currentInnings: 2,
                      currentOver: 1,
                      legalBalls: 0,
                      overs: '0.0',
                      teamScore: 0,
                      teamWickets: 0,
                      runRate: 0,
                      battingTeam: ball.bowlingTeam,
                      bowlingTeam: ball.battingTeam,
                      targetRuns: ball.teamScore + 1,
                      lastSeq: ball.seq,
                      statusText: `${ball.bowlingTeam} need ${ball.teamScore + 1} runs in ${oversPerInnings} overs`,
                    }
                  : {
                      ...prev,
                      currentLoopId: ball.loopId,
                      currentInnings: ball.innings,
                      currentOver: Math.floor(ball.legalBalls / 6) + 1,
                      legalBalls: ball.legalBalls,
                      overs: ball.overs,
                      teamScore: ball.teamScore,
                      teamWickets: ball.teamWickets,
                      runRate: ball.runRate,
                      battingTeam: ball.battingTeam,
                      bowlingTeam: ball.bowlingTeam,
                      lastSeq: ball.seq,
                      status: innEnded && ball.innings === 2 ? 'completed' : 'live',
                      statusText: nextStatusText,
                    };

              try {
                localStorage.setItem(CACHE_KEY_MATCH, JSON.stringify(nextMatch));
              } catch {
                // Ignore
              }
              return nextMatch;
            });
            return;
          }

          if (type === 'commentary_update') {
            const seq = Number(msg.seq);
            const commentary = String(msg.commentary);
            const commentarySource = msg.commentarySource === 'ai' ? 'ai' : 'template';
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === seq ? { ...b, commentary, commentarySource } : b
              )
            );
            return;
          }

          if (type === 'chat') {
            setLatestChat(msg.message as ChatMessageDTO);
            return;
          }

          if (type === 'leaderboard') {
            setLiveLeaderboard(msg.leaderboard as LeaderboardEntry[]);
            return;
          }

          if (type === 'innings_summary') {
            setLatestSummary(msg.summary as InningsSummaryDTO);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        reconnectAttemptRef.current += 1;
        setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        const delay = Math.min(10000, 600 * Math.pow(1.6, Math.min(reconnectAttemptRef.current, 6)));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      connect();
    };
    const handleOffline = () => {
      setConnectionState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      ws?.close();
    };
  }, [matchId]);

  return {
    match,
    balls,
    onlineCount,
    connectionState,
    lastSeq,
    latestChat,
    liveLeaderboard,
    latestSummary,
    catchUpCount,
  };
}
