import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearAssistantHistory,
  fetchAssistantHistory,
  sendAssistantMessage,
} from '../services/timetableApi';
import { formatTime12h } from '../shared/timetableEngine';
import type {
  ChatMessageRecord,
  OptimizationSuggestion,
  PublicUser,
  RecommendedFix,
} from '../types/timetable';

interface TimetableAssistantWidgetProps {
  user: PublicUser;
  activeClashesCount: number;
  isCoordinator: boolean;
  onApplyFix: (suggestion: OptimizationSuggestion) => Promise<void>;
  onRecordsChanged: () => void;
}

function renderInlineSegments(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong
          key={idx}
          className="font-semibold text-slate-950 dark:text-white"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <span key={idx} className="italic text-slate-700 dark:text-slate-300">
          {part.slice(1, -1)}
        </span>
      );
    }
    return part;
  });
}

function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }
        if (line.startsWith('### ') || line.startsWith('## ')) {
          const heading = line.replace(/^#{2,3}\s+/, '');
          return (
            <div
              key={idx}
              className="pt-1 text-xs font-semibold text-slate-950 dark:text-white"
            >
              {renderInlineSegments(heading)}
            </div>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          const itemText = line.slice(2);
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span
                aria-hidden="true"
                className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-indigo-500 dark:bg-indigo-400"
              />
              <span>{renderInlineSegments(itemText)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineSegments(line)}</p>;
      })}
    </div>
  );
}

export function TimetableAssistantWidget({
  user,
  activeClashesCount,
  isCoordinator,
  onApplyFix,
  onRecordsChanged,
}: TimetableAssistantWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [applyingFixId, setApplyingFixId] = useState<string | null>(null);
  const [appliedFixIds, setAppliedFixIds] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingHistory(true);
    setError(null);
    fetchAssistantHistory()
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load assistant history.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, isOpen]);

  const starterPrompts =
    user.role === 'student'
      ? [
          `Are there any clashes or gaps in ${user.batch ?? 'my'} schedule?`,
          'Which day is heaviest for our section and how can it improve?',
          'What free hours can we use for extra lab practice?',
        ]
      : user.role === 'faculty'
        ? [
            `Check any timetable clashes affecting ${user.facultyName ?? 'me'}`,
            'Compare my weekly teaching hours with other faculty members',
            'Suggest the cleanest conflict-free time to move an overlapping lecture',
          ]
        : [
            'Diagnose all active clashes and give the best conflict-free fixes',
            'How can we reduce Prof. Vikram Mehta’s >16h weekly overload?',
            'Which classrooms have the lowest utilization for extra labs?',
          ];

  const handleSend = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    setInput('');

    // Optimistic user bubble
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessageRecord = {
      id: tempId,
      userId: user.id,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const res = await sendAssistantMessage(trimmed);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.userMessage,
        res.assistantMessage,
      ]);
      onRecordsChanged();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to get a response from AI Timetable Assistant.',
      );
      setInput(trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSend(input);
  };

  const handleClear = async () => {
    try {
      await clearAssistantHistory();
      setMessages([]);
      setAppliedFixIds({});
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to clear chat history.',
      );
    }
  };

  const handleApplyRecommendedFix = async (fix: RecommendedFix) => {
    if (!isCoordinator || applyingFixId) return;
    setApplyingFixId(fix.id);
    setError(null);
    try {
      await onApplyFix({
        id: fix.id,
        targetEntryId: fix.entryId,
        day: fix.suggestedDay,
        startTime: fix.suggestedStartTime,
        endTime: fix.suggestedEndTime,
        room: fix.room,
        isSameDay: fix.isSameDay,
        gapMinutes: 0,
        score: 100,
        reason: fix.reason,
      });
      setAppliedFixIds((prev) => ({ ...prev, [fix.id]: true }));
      onRecordsChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to apply recommended fix.',
      );
    } finally {
      setApplyingFixId(null);
    }
  };

  return (
    <div className="no-print fixed bottom-5 right-5 z-40">
      {!isOpen ? (
        <button
          type="button"
          data-testid="ai-assistant-toggle"
          onClick={() => setIsOpen(true)}
          className="inline-flex items-center gap-2.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg ring-1 ring-slate-900/10 transition-all hover:-translate-y-0.5 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:bg-indigo-600 dark:ring-white/15 dark:hover:bg-indigo-500"
        >
          <Sparkles className="h-4 w-4 text-indigo-300 dark:text-indigo-100" aria-hidden="true" />
          <span>AI Timetable Assistant</span>
          {activeClashesCount > 0 && (
            <span className="rounded-md bg-rose-500 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
              {activeClashesCount}
            </span>
          )}
        </button>
      ) : (
        <section
          aria-label="AI Timetable Assistant"
          data-testid="ai-assistant-panel"
          className="flex h-[560px] max-h-[calc(100vh-3rem)] w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/80">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white dark:bg-indigo-500">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AI Timetable Assistant
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Diagnoses clashes &amp; recommends verified free slots
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear assistant chat history"
                  className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close AI Timetable Assistant"
                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="smooth-scroll-region flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            {loadingHistory ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                Loading conversation history...
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-4 py-2">
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-3.5 text-xs leading-relaxed text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-100">
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Ask about any timetable issue
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">
                    I inspect the live weekly timetable, active clashes (
                    {activeClashesCount}), faculty load, and room occupancy to
                    suggest verified conflict-free fixes.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Suggested questions
                  </div>
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-950/40"
                    >
                      <span>{prompt}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    data-testid={`chat-bubble-${msg.role}`}
                    className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white whitespace-pre-wrap dark:bg-indigo-500'
                        : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-100'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <FormattedAssistantText text={msg.text} />
                    ) : (
                      msg.text
                    )}
                  </div>

                  {msg.role === 'assistant' &&
                    msg.recommendedFixes &&
                    msg.recommendedFixes.length > 0 && (
                      <div className="mt-2 w-full max-w-[92%] space-y-1.5">
                        {msg.recommendedFixes.map((fix) => {
                          const isDone = appliedFixIds[fix.id];
                          return (
                            <div
                              key={fix.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] dark:border-emerald-500/40 dark:bg-emerald-950/40"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1 font-semibold text-emerald-900 dark:text-emerald-200">
                                  <CalendarCheck
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {fix.subject} ({fix.batch})
                                  </span>
                                </div>
                                <div className="mt-0.5 font-mono text-slate-700 dark:text-slate-300">
                                  Move to {fix.suggestedDay}{' '}
                                  {formatTime12h(fix.suggestedStartTime)}–
                                  {formatTime12h(fix.suggestedEndTime)}
                                </div>
                              </div>

                              {isCoordinator && (
                                <button
                                  type="button"
                                  disabled={
                                    isDone || applyingFixId === fix.id
                                  }
                                  onClick={() => handleApplyRecommendedFix(fix)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                                >
                                  {isDone ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3" />
                                      Applied
                                    </>
                                  ) : applyingFixId === fix.id ? (
                                    'Applying...'
                                  ) : (
                                    'Apply Fix'
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                Analyzing timetable &amp; checking conflict-free slots...
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {error}
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              type="text"
              aria-label="Ask AI Timetable Assistant"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Describe a clash, gap, or load issue..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message to AI Assistant"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
