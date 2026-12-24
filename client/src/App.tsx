import { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  LogOut,
  MessageSquare,
  Play,
  Radio,
  Sparkles,
  Trophy,
  UserCircle,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import { AskPanel } from './components/AskPanel';
import { AuthModal } from './components/AuthModal';
import { BallFeed } from './components/BallFeed';
import { ChatPanel } from './components/ChatPanel';
import { LiveMatchesStrip } from './components/LiveMatchesStrip';
import { MatchDetailsModal } from './components/MatchDetailsModal';
import { PredictionPanel } from './components/PredictionPanel';
import { Scoreboard } from './components/Scoreboard';
import { useMatchSocket } from './hooks/useMatchSocket';
import type { AuthUser, ExternalLiveMatch, InningsSummaryDTO } from './types';

const MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz_auth_token_v1';

type PageView = 'live' | 'arena';
type MobileTab = 'feed' | 'predict' | 'chat' | 'ask';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function App() {
  const [view, setView] = useState<PageView>('live');
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [tab, setTab] = useState<MobileTab>('feed');
  const [simBusy, setSimBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [fetchedSummary, setFetchedSummary] = useState<InningsSummaryDTO | null>(null);
  const [selectedLiveMatch, setSelectedLiveMatch] = useState<ExternalLiveMatch | null>(null);

  const {
    match,
    balls,
    onlineCount,
    connectionState,
    latestChat,
    liveLeaderboard,
    latestSummary,
  } = useMatchSocket(MATCH_ID);

  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }
    api
      .me(token)
      .then((res) => setUser(res.user))
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
      });
  }, [token]);

  useEffect(() => {
    setFetchedSummary(null);
    api
      .summaries(MATCH_ID)
      .then((res) => {
        if (res.summaries.length > 0) {
          setFetchedSummary(res.summaries[res.summaries.length - 1]);
        } else {
          setFetchedSummary(null);
        }
      })
      .catch(() => {
        setFetchedSummary(null);
      });
  }, [match?.currentLoopId, match?.currentInnings]);

  const handleAuth = (newToken: string, newUser: AuthUser) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  };

  const handleAdminSimulate = async (count: number) => {
    if (!token) return;
    setSimBusy(true);
    try {
      await api.simulate(MATCH_ID, token, count);
    } finally {
      setSimBusy(false);
    }
  };

  const handleEnablePush = async () => {
    setPushStatus(null);
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('Push notifications are not supported on this browser.');
      return;
    }
    try {
      const { publicKey } = await api.vapidPublicKey();
      if (!publicKey) {
        setPushStatus('Push keys are not configured on this server.');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushStatus('Notification permission denied.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      await api.subscribePush(MATCH_ID, sub.toJSON(), token);
      setPushStatus('Wicket alerts enabled!');
    } catch {
      setPushStatus('Could not enable wicket alerts.');
    }
  };

  const activeSummary = latestSummary ?? fetchedSummary;

  const statusPill =
    connectionState === 'live' ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-turf-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-turf-400 border border-turf-500/30">
        <Radio className="h-3 w-3" aria-hidden="true" />
        Live
      </span>
    ) : connectionState === 'reconnecting' ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-400/35 animate-pulse">
        Reconnecting…
      </span>
    ) : connectionState === 'offline' ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-700/60 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 border border-slate-600">
        <WifiOff className="h-3 w-3" aria-hidden="true" />
        Offline
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-pitch-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
        Connecting…
      </span>
    );

  return (
    <div className="min-h-screen text-slate-100 pb-20 lg:pb-10">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-pitch-700/70 bg-pitch-950/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-turf-400 to-emerald-700 font-black text-pitch-950 shadow-lg shadow-turf-500/25">
              K
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-white">
                Krikbuzz <span className="text-turf-400">Live</span>
              </div>
              <div className="hidden sm:block truncate text-[11px] text-slate-400">
                {view === 'live'
                  ? 'Real-time live scores & future matches'
                  : 'Fan predictions, chat & Ask AI arena'}
              </div>
            </div>
          </div>

          {/* Primary View Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-pitch-700/80 bg-pitch-900/90 p-1">
            <button
              type="button"
              onClick={() => setView('live')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                view === 'live'
                  ? 'bg-turf-500 text-pitch-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Live Scores
            </button>
            <button
              type="button"
              onClick={() => setView('arena')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                view === 'arena'
                  ? 'bg-amber-400 text-pitch-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Fan Arena
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden md:block">{statusPill}</div>
            <button
              type="button"
              onClick={handleEnablePush}
              title="Enable wicket push alerts"
              aria-label="Enable wicket push notifications"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-pitch-700 bg-pitch-900 text-slate-300 hover:border-amber-400/50 hover:text-amber-300"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
            </button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="hidden sm:inline text-xs font-medium text-slate-200 max-w-[110px] truncate">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-pitch-700 bg-pitch-900 px-2 text-xs text-slate-300 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-turf-500 px-2.5 text-xs font-bold text-pitch-950 hover:bg-turf-400"
              >
                <UserCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-3 pt-4 sm:px-5 space-y-4">
        {pushStatus && (
          <div
            role="status"
            className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-center justify-between"
          >
            <span>{pushStatus}</span>
            <button
              type="button"
              onClick={() => setPushStatus(null)}
              className="text-amber-300 hover:underline ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Default View: 100% REAL API Live & Future Matches ONLY */}
        {view === 'live' ? (
          <LiveMatchesStrip onSelectMatch={setSelectedLiveMatch} />
        ) : (
          /* Secondary View: Hackathon Demo WS / Predictions / Chat / Ask AI */
          <>
            {user?.role === 'admin' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2">
                <span className="text-xs font-semibold text-amber-300">
                  Admin Simulator Controls
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={simBusy}
                    onClick={() => void handleAdminSimulate(1)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-bold text-pitch-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" /> +1 Ball
                  </button>
                  <button
                    type="button"
                    disabled={simBusy}
                    onClick={() => void handleAdminSimulate(6)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-pitch-900 px-2.5 py-1 text-xs font-bold text-amber-300 hover:bg-pitch-800 disabled:opacity-50"
                  >
                    +6 Balls
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 space-y-4">
                <Scoreboard
                  match={match}
                  balls={balls}
                  onlineCount={onlineCount}
                  summary={activeSummary}
                />

                <div className={tab === 'feed' ? 'block' : 'hidden lg:block'}>
                  <BallFeed balls={balls} currentLoopId={match?.currentLoopId} />
                </div>

                <div className={tab === 'ask' ? 'block lg:block' : 'hidden lg:block'}>
                  <AskPanel matchId={MATCH_ID} />
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className={tab === 'predict' ? 'block' : 'hidden lg:block'}>
                  <PredictionPanel
                    match={match}
                    token={token}
                    user={user}
                    liveLeaderboard={liveLeaderboard}
                    onRequireLogin={() => setAuthOpen(true)}
                  />
                </div>

                <div className={tab === 'chat' ? 'block' : 'hidden lg:block'}>
                  <ChatPanel
                    matchId={MATCH_ID}
                    token={token}
                    user={user}
                    latestChat={latestChat}
                    onRequireLogin={() => setAuthOpen(true)}
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (shown in Fan Arena view) */}
      {view === 'arena' && (
        <nav
          aria-label="Match sections"
          className="fixed bottom-0 inset-x-0 z-30 border-t border-pitch-800 bg-pitch-950/95 backdrop-blur-md lg:hidden"
        >
          <div className="grid grid-cols-4 h-16">
            {(
              [
                { id: 'feed', label: 'Feed', Icon: Activity },
                { id: 'predict', label: 'Predict', Icon: Trophy },
                { id: 'chat', label: 'Chat', Icon: MessageSquare },
                { id: 'ask', label: 'Ask AI', Icon: Sparkles },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                    active ? 'text-turf-400' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onAuth={handleAuth} />
      <MatchDetailsModal
        match={selectedLiveMatch}
        onClose={() => setSelectedLiveMatch(null)}
      />
    </div>
  );
}
