import {
  AlertCircle,
  CheckCircle2,
  DoorClosed,
  Sparkles,
  UserX,
  Users,
} from 'lucide-react';
import { formatTime12h } from '../shared/timetableEngine';
import type { ClashRecord, ClashType } from '../types/timetable';

interface ClashDetectorPanelProps {
  clashes: ClashRecord[];
  readOnly?: boolean;
  onOptimize: (clash: ClashRecord, preferredEntryId: string) => void;
  onGoToExport: () => void;
}

const CLASH_META: Record<
  ClashType,
  {
    label: string;
    badgeClass: string;
    icon: typeof UserX;
  }
> = {
  faculty: {
    label: 'Faculty Clash',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-500/40',
    icon: UserX,
  },
  room: {
    label: 'Classroom/Lab Clash',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-500/40',
    icon: DoorClosed,
  },
  batch: {
    label: 'Student Batch Clash',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-500/40',
    icon: Users,
  },
};

export function ClashDetectorPanel({
  clashes,
  readOnly = false,
  onOptimize,
  onGoToExport,
}: ClashDetectorPanelProps) {
  if (clashes.length === 0) {
    return (
      <section
        aria-label="Clash Detection Results"
        className="rounded-xl border border-emerald-200/90 bg-white px-6 py-6 shadow-xs dark:border-emerald-500/40 dark:bg-slate-900"
      >
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Schedule Verified: 0 Active Clashes
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Every faculty member, classroom/lab, and student batch has
                non-overlapping assignments across the week.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToExport}
            className="shrink-0 whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Export Clean Timetable
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Detected Timetable Clashes" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Detected Timetable Clashes
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {readOnly
              ? 'Conflicts detected in the schedule. Contact the Academic Coordinator to reschedule.'
              : 'Conflicts are grouped by faculty, classroom/lab, and student batch. Use Auto-Optimize to find slots where all three are free.'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <AlertCircle
            className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400"
            aria-hidden="true"
          />
          <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {clashes.length}
          </span>{' '}
          {clashes.length === 1 ? 'conflict' : 'conflicts'} detected
        </div>
      </div>

      <div className="space-y-3">
        {clashes.map((clash) => {
          const meta = CLASH_META[clash.type];
          const Icon = meta.icon;

          return (
            <article
              key={clash.id}
              data-testid={`clash-card-${clash.type}`}
              className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {meta.label}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {clash.resourceName}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-slate-300 dark:text-slate-700"
                    >
                      ·
                    </span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      {clash.day}, {formatTime12h(clash.overlapStart)}–
                      {formatTime12h(clash.overlapEnd)}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-200">
                    {clash.description}
                  </p>

                  {/* Split comparison row without nested card borders */}
                  <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-3 sm:grid-cols-2 sm:gap-6 sm:divide-x sm:divide-slate-200 dark:border-slate-800 dark:sm:divide-slate-800">
                    <div className="min-w-0 text-xs">
                      <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        Conflicting Session A
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                        {clash.entryA.subject}
                      </div>
                      <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                        {clash.entryA.batch} · {clash.entryA.faculty} ·{' '}
                        <span className="font-mono">{clash.entryA.room}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {formatTime12h(clash.entryA.startTime)}–
                        {formatTime12h(clash.entryA.endTime)}
                      </div>
                    </div>

                    <div className="min-w-0 text-xs sm:pl-6">
                      <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        Conflicting Session B
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                        {clash.entryB.subject}
                      </div>
                      <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                        {clash.entryB.batch} · {clash.entryB.faculty} ·{' '}
                        <span className="font-mono">{clash.entryB.room}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {formatTime12h(clash.entryB.startTime)}–
                        {formatTime12h(clash.entryB.endTime)}
                      </div>
                    </div>
                  </div>
                </div>

                {!readOnly && (
                  <div className="flex shrink-0 items-center gap-2 lg:flex-col lg:items-end">
                    <button
                      type="button"
                      onClick={() => onOptimize(clash, clash.entryB.id)}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Resolve / Auto-Optimize
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
