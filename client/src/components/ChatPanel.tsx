import { type FormEvent, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../api';
import type { AuthUser, ChatMessageDTO } from '../types';

interface ChatPanelProps {
  matchId: string;
  token: string | null;
  user: AuthUser | null;
  latestChat: ChatMessageDTO | null;
  onRequireLogin: () => void;
}

export function ChatPanel({
  matchId,
  token,
  user,
  latestChat,
  onRequireLogin,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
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
      return [...prev, latestChat].slice(-100);
    });
  }, [latestChat]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token || !user) {
      onRequireLogin();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      const res = await api.sendChat(matchId, token, trimmed);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setRemaining(res.remaining);
      setText('');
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

  return (
    <section
      aria-label="Live fan chat"
      className="flex flex-col rounded-2xl border border-pitch-700/80 bg-pitch-900 overflow-hidden h-[420px]"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-pitch-700/70">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-turf-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Fan Chat</h2>
        </div>
        <span className="text-[11px] text-slate-400">
          {remaining !== null ? `${remaining} left / 10s` : 'Max 5 / 10s · Moderated'}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 thin-scroll">
        {messages.length === 0 ? (
          <p className="text-center text-xs text-slate-500 py-8">
            No messages yet. Drop a cheer for your team!
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="rounded-xl bg-pitch-850 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px]">
                <span
                  className={`font-semibold ${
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
              </div>
              <p className="mt-0.5 text-sm text-slate-100 break-words">{m.text}</p>
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-200"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-pitch-700/70 p-2.5">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder={user ? 'Say something…' : 'Sign in to chat…'}
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-xl border border-pitch-700 bg-pitch-850 px-3 py-2 text-sm text-white placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label="Send message"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-turf-500 text-pitch-950 font-semibold hover:bg-turf-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
