import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, RefreshCw, Save } from 'lucide-react';
import { autoSaveTimetable, fetchTimetable } from '../services/timetableApi';
import {
  AUTO_SAVE_INTERVAL_MS,
  formatAutoSaveClock,
  formatCountdownMmSs,
  type AutoSaveSource,
} from '../shared/autoSaveUtils';
import type { ScheduleEntry, TimetablePayload } from '../types/timetable';

interface AutoSaveIndicatorProps {
  entries: ScheduleEntry[];
  isCoordinator: boolean;
  lastSavedAt: string | null;
  onPersisted: (
    payload: TimetablePayload,
    savedAt: string,
    source: AutoSaveSource,
  ) => void;
  onSynced: (payload: TimetablePayload) => void;
}

export function AutoSaveIndicator({
  entries,
  isCoordinator,
  lastSavedAt,
  onPersisted,
  onSynced,
}: AutoSaveIndicatorProps) {
  const [remainingMs, setRemainingMs] = useState<number>(AUTO_SAVE_INTERVAL_MS);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle',
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTriggerSource, setLastTriggerSource] =
    useState<AutoSaveSource | null>(null);

  const entriesRef = useRef(entries);
  const isCoordinatorRef = useRef(isCoordinator);
  const onPersistedRef = useRef(onPersisted);
  const onSyncedRef = useRef(onSynced);
  const nextRunAtRef = useRef<number>(Date.now() + AUTO_SAVE_INTERVAL_MS);
  const inFlightRef = useRef(false);

  entriesRef.current = entries;
  isCoordinatorRef.current = isCoordinator;
  onPersistedRef.current = onPersisted;
  onSyncedRef.current = onSynced;

  // Reset the 5-minute countdown cleanly whenever a save completes externally
  useEffect(() => {
    nextRunAtRef.current = Date.now() + AUTO_SAVE_INTERVAL_MS;
    setRemainingMs(AUTO_SAVE_INTERVAL_MS);
  }, [lastSavedAt, isCoordinator]);

  const executeCheckpoint = useCallback(async (source: AutoSaveSource) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setStatus('saving');
    setErrorMessage(null);

    try {
      if (isCoordinatorRef.current) {
        const res = await autoSaveTimetable(entriesRef.current, source);
        setLastTriggerSource(source);
        setStatus('saved');
        nextRunAtRef.current = Date.now() + AUTO_SAVE_INTERVAL_MS;
        setRemainingMs(AUTO_SAVE_INTERVAL_MS);
        onPersistedRef.current(res.timetable, res.savedAt, source);
      } else {
        const payload = await fetchTimetable();
        setLastTriggerSource(source);
        setStatus('saved');
        nextRunAtRef.current = Date.now() + AUTO_SAVE_INTERVAL_MS;
        setRemainingMs(AUTO_SAVE_INTERVAL_MS);
        onSyncedRef.current(payload);
      }
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Auto-save failed. Check server connection.',
      );
      // Retry in 60 seconds automatically if periodic checkpoint fails
      nextRunAtRef.current = Date.now() + 60_000;
      setRemainingMs(60_000);
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      const diff = nextRunAtRef.current - Date.now();
      if (diff <= 0) {
        setRemainingMs(0);
        void executeCheckpoint('periodic');
      } else {
        setRemainingMs(diff);
      }
    };

    const intervalId = window.setInterval(tick, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [executeCheckpoint]);

  const savedClock = formatAutoSaveClock(lastSavedAt);
  const countdownText = formatCountdownMmSs(remainingMs);

  return (
    <div
      data-testid="autosave-bar"
      aria-live="polite"
      className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
        {status === 'error' ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {errorMessage}
          </span>
        ) : status === 'saving' ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-300">
            <RefreshCw
              className="h-3.5 w-3.5 shrink-0 animate-spin"
              aria-hidden="true"
            />
            {isCoordinator
              ? 'Saving timetable snapshot to backend...'
              : 'Refreshing timetable snapshot...'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            {isCoordinator
              ? '5-min Auto-Save Enabled'
              : '5-min Auto-Sync Enabled'}
          </span>
        )}

        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
          ·
        </span>

        <span
          data-testid="autosave-countdown"
          className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400"
        >
          <Clock className="h-3 w-3 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          Next {isCoordinator ? 'save' : 'sync'} in {countdownText}
        </span>

        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
          ·
        </span>

        <span
          data-testid="autosave-last-saved"
          className="text-slate-500 dark:text-slate-400"
        >
          {savedClock
            ? `${lastTriggerSource === 'periodic' ? 'Auto-saved' : 'Last saved'} at ${savedClock}`
            : 'Synced with backend store'}
        </span>
      </div>

      <button
        type="button"
        data-testid="autosave-now-btn"
        onClick={() => void executeCheckpoint('manual')}
        disabled={status === 'saving'}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        {isCoordinator ? (
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {status === 'saving'
          ? isCoordinator
            ? 'Saving...'
            : 'Syncing...'
          : isCoordinator
            ? 'Save Now'
            : 'Sync Now'}
      </button>
    </div>
  );
}
