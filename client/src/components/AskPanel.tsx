import { type FormEvent, useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { api, ApiError } from '../api';

interface AskPanelProps {
  matchId: string;
}

interface QAItem {
  id: number;
  question: string;
  answer: string;
  source?: string;
  intent?: string;
}

const SUGGESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Show last 6 balls',
  'Most wickets?',
  'Boundaries count?',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QAItem[]>([]);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const nextIdRef = useRef(1);

  const voiceSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setError(null);
    setLoading(true);
    try {
      const res = await api.ask(matchId, trimmed);
      setHistory((prev) => [
        {
          id: nextIdRef.current++,
          question: trimmed,
          answer: res.answer,
          source: res.source,
          intent: res.intent,
        },
        ...prev,
      ].slice(0, 12));
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const toggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setError('Could not capture voice. Please try typing your question.');
    };
    rec.onend = () => {
      setListening(false);
    };

    recognitionRef.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  };

  return (
    <section
      aria-label="Ask the match"
      className="glass-panel rounded-3xl border border-pitch-700/80 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Ask the Match</h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          Verified DB stats only
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask score, top scorer, over 2…"
          aria-label="Ask a question about the live match"
          maxLength={300}
          className="min-w-0 flex-1 rounded-xl border border-pitch-700 bg-pitch-850 px-3 py-2 text-sm text-white placeholder:text-slate-500"
        />
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
              listening
                ? 'bg-rose-500 border-rose-400 text-white animate-pulse'
                : 'bg-pitch-800 border-pitch-700 text-slate-200 hover:border-amber-400/60'
            }`}
          >
            {listening ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-pitch-950 font-semibold hover:bg-amber-300 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void submitQuestion(s)}
            className="rounded-full border border-pitch-700 bg-pitch-850 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-400/50 hover:text-white transition"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}

      {loading && (
        <p className="text-xs text-slate-400 animate-pulse">Querying live match database…</p>
      )}

      {history.length > 0 && (
        <div className="space-y-2 max-h-60 overflow-y-auto thin-scroll pr-0.5">
          {history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-pitch-800 bg-pitch-850 p-2.5 text-xs space-y-1"
            >
              <div className="font-medium text-amber-300">Q: {item.question}</div>
              <div className="text-slate-100 leading-relaxed">{item.answer}</div>
              {item.source && (
                <div className="text-[10px] text-slate-500">
                  {item.source === 'refused'
                    ? 'Out of scope — refused safely'
                    : `Intent: ${item.intent} · ${item.source}`}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
