import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  MessageSquare,
  Send,
  ShieldAlert,
  Smile,
  Users,
  Volume2,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { AuthUser, ChatMessageDTO } from '../types';

interface ChatPanelProps {
  matchId: string;
  token: string | null;
  user: AuthUser | null;
  latestChat: ChatMessageDTO | null;
  onlineCount?: number;
  fullPage?: boolean;
  externalMessageRef?: React.MutableRefObject<((text: string) => Promise<void>) | null>;
  onRequireLogin: () => void;
}

const EMOJI_GRID = [
  '🏏', '🔥', '🎉', '👏', '💥', '⚡',
  'SIX', 'FOUR', 'OUT', '🏆', '❤️', '😂',
  '😮', '🙌', '💪', '🎯', '🚀', '✨',
];

const QUICK_CHEERS = [
  'What a shot! 🔥',
  'SIX!! 💥🚀',
  'FOUR! 👏',
  'WICKET! 🎉',
  'Let’s gooo! 🏏',
];

const AVATAR_COLORS = [
  'from-turf-400 to-emerald-700',
  'from-amber-400 to-orange-600',
  'from-sky-400 to-blue-700',
  'from-rose-400 to-pink-700',
  'from-violet-400 to-purple-700',
];

function playBellChime(volumePercent: number): void {
  if (volumePercent <= 0 || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.12);
    const vol = Math.min(0.25, (volumePercent / 100) * 0.2);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Ignore autoplay blocks
  }
}

function avatarColorFor(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function ChatPanel({
  matchId,
  token,
  user,
  latestChat,
  onlineCount = 0,
  fullPage = false,
  externalMessageRef,
  onRequireLogin,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [bellEnabled, setBellEnabled] = useState(true);
  const [bellVolume, setBellVolume] = useState(60);
  const [reactions, setReactions] = useState<Record<number, Record<string, number>>>({});
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .chatHistory(matchId)
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [matchId]);

  useEffect(() => {
    if (!latestChat) return;
    setMessages((prev) => {
      if (prev.some((m) => m.id === latestChat.id)) return prev;
      if (bellEnabled && latestChat.userId !== user?.id) {
        playBellChime(bellVolume);
      }
      return [...prev, latestChat].slice(-120);
    });
  }, [latestChat, bellEnabled, bellVolume, user?.id]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const sendMessageText = async (raw: string) => {
    setError(null);
    if (!token || !user) {
      onRequireLogin();
      return;
    }
    const trimmed = raw.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      const res = await api.sendChat(matchId, token, trimmed);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setRemaining(res.remaining);
      setText('');
      setEmojiOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not send message. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (externalMessageRef) {
      externalMessageRef.current = sendMessageText;
    }
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await sendMessageText(text);
  };

  const insertToken = (tok: string) => {
    const val = tok === 'SIX' ? '6️⃣ ' : tok === 'FOUR' ? '4️⃣ ' : tok === 'OUT' ? 'OUT! 💥 ' : tok;
    setText((prev) => (prev + val).slice(0, 300));
  };

  const addReaction = (messageId: number, emoji: string) => {
    setReactions((prev) => {
      const current = prev[messageId] ?? {};
      return {
        ...prev,
        [messageId]: {
          ...current,
          [emoji]: (current[emoji] ?? 0) + 1,
        },
      };
    });
  };

  return (
    <section
      aria-label="Live fan chat room"
      className={`glass-panel flex flex-col rounded-3xl border border-pitch-700/80 overflow-hidden ${
        fullPage ? 'h-[calc(100vh-125px)] min-h-[540px]' : 'h-[420px]'
      }`}
    >
      {/* Header with Online Count + Bell Alert Range */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-pitch-700/70 bg-pitch-900/70">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-turf-500/15 border border-turf-500/35">
            <MessageSquare className="h-4 w-4 text-turf-400" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-white">Fun Fan Chat</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 tabular-nums">
                <Users className="h-3 w-3" aria-hidden="true" />
                {onlineCount} online
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {remaining !== null ? `${remaining} msgs left / 10s` : 'Max 5 / 10s · AI moderated · React with emojis!'}
            </p>
          </div>
        </div>

        {/* Bell Alert Toggle + Range Slider */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setBellOpen((o) => !o)}
            aria-label="Bell alert volume settings"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
              bellEnabled
                ? 'bg-amber-500/15 border-amber-400/35 text-amber-300 hover:bg-amber-500/25'
                : 'bg-pitch-850 border-pitch-700 text-slate-400 hover:text-white'
            }`}
          >
            {bellEnabled ? (
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="tabular-nums">{bellEnabled ? `${bellVolume}%` : 'Muted'}</span>
          </button>
        </div>

        {bellOpen && (
          <div className="absolute right-4 top-14 z-20 w-60 rounded-2xl border border-pitch-700 bg-pitch-900 p-3.5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                Bell Alert Range
              </span>
              <button
                type="button"
                onClick={() => setBellEnabled((e) => !e)}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  bellEnabled ? 'bg-turf-500 text-pitch-950' : 'bg-pitch-700 text-slate-300'
                }`}
              >
                {bellEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={bellEnabled ? bellVolume : 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBellVolume(v);
                  setBellEnabled(v > 0);
                }}
                aria-label="Bell notification volume range"
                className="w-full accent-amber-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 tabular-nums">
                <span>Silent</span>
                <span>{bellVolume}%</span>
                <span>Loud</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => playBellChime(bellVolume)}
              className="w-full rounded-xl bg-amber-500/20 border border-amber-400/35 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/30"
            >
              Test Bell Sound 🔔
            </button>
          </div>
        )}
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 thin-scroll">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-slate-400 gap-2 py-12">
            <span className="text-4xl">🏏</span>
            <p className="text-sm font-semibold text-slate-200">Welcome to the Fan Chat Room!</p>
            <p className="text-xs max-w-xs">
              Drop a cheer, tap an emoji, or share your own custom score from the side panel.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = user?.id === m.userId;
            const msgReacts = reactions[m.id] ?? {};
            return (
              <div
                key={m.id}
                className={`flex items-start gap-2.5 animate-popIn ${mine ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-black text-white shadow ${avatarColorFor(
                    m.userName
                  )}`}
                >
                  {m.userName.slice(0, 2).toUpperCase()}
                </div>

                <div className={`max-w-[82%] space-y-1 ${mine ? 'items-end flex flex-col' : ''}`}>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span
                      className={`font-bold ${
                        m.userRole === 'admin' ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {m.userName}
                    </span>
                    {m.userRole === 'admin' && (
                      <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {formatTime(m.createdAt)}
                    </span>
                  </div>

                  <div
                    className={`rounded-2xl px-3.5 py-2 text-sm leading-snug break-words border ${
                      mine
                        ? 'bg-turf-500/15 border-turf-500/35 text-white rounded-tr-sm'
                        : 'bg-pitch-850/90 border-pitch-700/70 text-slate-100 rounded-tl-sm'
                    }`}
                  >
                    {m.text}
                  </div>

                  {/* Quick emoji reactions row */}
                  <div className="flex flex-wrap items-center gap-1">
                    {['🔥', '👏', '😂', '🏏'].map((em) => {
                      const count = msgReacts[em] ?? 0;
                      return (
                        <button
                          key={em}
                          type="button"
                          onClick={() => addReaction(m.id, em)}
                          className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] transition ${
                            count > 0
                              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                              : 'bg-pitch-900/60 border-pitch-800 text-slate-400 hover:border-pitch-600'
                          }`}
                        >
                          <span>{em}</span>
                          {count > 0 && <span className="tabular-nums font-bold">{count}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Quick Cheer Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll px-3 pt-2 pb-1 border-t border-pitch-800/80 bg-pitch-950/40">
        {QUICK_CHEERS.map((cheer) => (
          <button
            key={cheer}
            type="button"
            disabled={sending}
            onClick={() => void sendMessageText(cheer)}
            className="shrink-0 rounded-full border border-pitch-700 bg-pitch-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-turf-400/60 hover:text-white transition"
          >
            {cheer}
          </button>
        ))}
      </div>

      {/* Emoji Picker Drawer */}
      {emojiOpen && (
        <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5 px-3 py-2 border-t border-pitch-800 bg-pitch-900/95">
          {EMOJI_GRID.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => insertToken(em)}
              className="rounded-xl border border-pitch-700 bg-pitch-850 py-1.5 text-sm font-bold text-white hover:border-amber-400/60 hover:bg-pitch-800 transition"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 flex items-start gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-pitch-700/70 bg-pitch-900/80 p-3"
      >
        <button
          type="button"
          onClick={() => setEmojiOpen((o) => !o)}
          aria-label="Toggle emoji picker"
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
            emojiOpen
              ? 'bg-amber-400 text-pitch-950 border-amber-300'
              : 'bg-pitch-850 text-amber-300 border-pitch-700 hover:border-amber-400/60'
          }`}
        >
          <Smile className="h-5 w-5" aria-hidden="true" />
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder={user ? 'Type a cheer, emoji, or match banter…' : 'Sign in to join fan chat…'}
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-xl border border-pitch-700 bg-pitch-950/70 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label="Send message"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-turf-400 to-turf-500 text-pitch-950 font-semibold shadow-lg shadow-turf-500/25 hover:brightness-110 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
