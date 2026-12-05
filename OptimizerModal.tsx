import { useEffect, useState } from 'react';
import { ArrowRight, CalendarCheck, Loader2, X } from 'lucide-react';
import { formatTime12h } from '../shared/timetableEngine';
import { fetchSuggestions } from '../services/timetableApi';
import type {
  ClashRecord,
  OptimizationSuggestion,
  ScheduleEntry,
} from '../types/timetable';

interface OptimizerModalProps {
  clash: ClashRecord | null;
  initialEntryId: string | null;
  onClose: () => void;
  onApplyFix: (suggestion: OptimizationSuggestion) => Promise<void>;
}

export function OptimizerModal({
  clash,
  initialEntryId,
  onClose,
  onApplyFix,
}: OptimizerModalProps) {
  const [selectedEntryId, setSelectedEntryId] = useState<string>('');
  const [suggestions, setSuggestions] = useState<OptimizationSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clash) return;
    setSelectedEntryId(initialEntryId ?? clash.entryB.id);
  }, [clash, initialEntryId]);

  useEffect(() => {
    if (!clash || !selectedEntryId) return;
    let cancelled = false;

    setLoading(true);
    setError(null);

    fetchSuggestions(selectedEntryId)
      .then((res) => {
        if (!cancelled) {
          setSuggestions(res.suggestions);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load suggestions.');
          setSuggestions([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clash, selectedEntryId]);

  if (!clash) return null;

  const targetEntry: ScheduleEntry =
    clash.entryA.id === selectedEntryId ? clash.entryA : clash.entryB;

  const handleApply = async (suggestion: OptimizationSuggestion) => {
    setApplyingId(suggestion.id);
    setError(null);
    try {
      await onApplyFix(suggestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply fix.');
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs dark:bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="optimizer-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="optimizer-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Auto-Optimize Schedule Clash
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {clash.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close optimizer modal"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {/* Choose which conflicting class to move */}
          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Select class to reschedule
            </span>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[clash.entryA, clash.entryB].map((entry) => {
                const isSelected = entry.id === selectedEntryId;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedEntryId(entry.id)}
                    className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 text-slate-900 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-slate-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-medium">{entry.subject}</div>
                    <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {entry.batch} · {entry.faculty} · {entry.room}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      Currently {entry.day} {formatTime12h(entry.startTime)}–
                      {formatTime12h(entry.endTime)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conflict-free Suggestions */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top Conflict-Free Slots for {targetEntry.subject}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {targetEntry.faculty} · {targetEntry.room} · {targetEntry.batch}{' '}
                free
              </span>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            {loading ? (
              <div className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-8 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                Scanning weekly availability across faculty, room, and batch...
              </div>
            ) : suggestions.length === 0 ? (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300">
                No single slot keeps {targetEntry.faculty}, {targetEntry.room},
                and {targetEntry.batch} simultaneously free. Try switching to
                the other conflicting class above or editing the room assignment.
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                {suggestions.map((suggestion, index) => (
                  <div
                    key={suggestion.id}
                    data-testid={`suggestion-option-${index}`}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CalendarCheck
                          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {suggestion.day}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-slate-300 dark:text-slate-600"
                        >
                          ·
                        </span>
                        <span className="font-mono text-sm font-medium text-indigo-700 tabular-nums dark:text-indigo-300">
                          {formatTime12h(suggestion.startTime)}–
                          {formatTime12h(suggestion.endTime)}
                        </span>
                        {suggestion.isSameDay && (
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300">
                            Same-Day Shift
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {suggestion.reason}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={applyingId !== null}
                      onClick={() => handleApply(suggestion)}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                    >
                      {applyingId === suggestion.id ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Applying...
                        </>
                      ) : (
                        <>
                          Apply Fix
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
