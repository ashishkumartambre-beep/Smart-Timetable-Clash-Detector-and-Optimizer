import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { FACULTY_OVERLOAD_HOURS } from '../shared/timetableEngine';
import type { FacultyWorkload, RoomUtilization } from '../types/timetable';

interface WorkloadAnalyticsViewProps {
  facultyWorkload: FacultyWorkload[];
  roomUtilization: RoomUtilization[];
}

export function WorkloadAnalyticsView({
  facultyWorkload,
  roomUtilization,
}: WorkloadAnalyticsViewProps) {
  const overloadedCount = facultyWorkload.filter((f) => f.isOverloaded).length;

  return (
    <section
      aria-label="Faculty Workload and Room Utilization Analytics"
      className="grid grid-cols-1 gap-6 lg:grid-cols-2"
    >
      {/* Faculty Workload Panel */}
      <div className="rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Faculty Weekly Workload
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Assigned teaching hours per week · Overload threshold:{' '}
              <span className="font-mono tabular-nums">
                &gt; {FACULTY_OVERLOAD_HOURS} hrs/week
              </span>
            </p>
          </div>
          {overloadedCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 whitespace-nowrap shrink-0 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {overloadedCount} Overloaded
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Balanced
            </span>
          )}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {facultyWorkload.map((item) => {
            const percentOfCap = Math.min(
              100,
              Math.round((item.totalHours / 24) * 100),
            );
            return (
              <div key={item.faculty} className="px-5 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.faculty}
                      </span>
                      {item.isOverloaded && (
                        <span
                          data-testid={`overload-flag-${item.faculty}`}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
                        >
                          <AlertTriangle
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          Overload (&gt;16h)
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {item.classCount}
                      </span>{' '}
                      classes ·{' '}
                      {item.daysActive.length > 0
                        ? item.daysActive.map((d) => d.slice(0, 3)).join(', ')
                        : 'No classes assigned'}
                    </div>
                  </div>

                  <div className="text-right font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {item.totalHours.toFixed(1)} hrs
                  </div>
                </div>

                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      item.isOverloaded
                        ? 'bg-rose-600 dark:bg-rose-500'
                        : 'bg-indigo-600 dark:bg-indigo-500'
                    }`}
                    style={{ width: `${percentOfCap}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Room Utilization Panel */}
      <div className="rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Classroom &amp; Lab Utilization
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Weekly occupancy against{' '}
            <span className="font-mono tabular-nums">35 hrs/week</span>{' '}
            available window (Mon–Fri, 9 AM–4 PM)
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {roomUtilization.map((room) => (
            <div key={room.room} className="px-5 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {room.room}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {room.bookedHours.toFixed(1)}
                    </span>{' '}
                    / {room.availableHours} hrs booked ·{' '}
                    <span className="font-mono tabular-nums">
                      {room.classCount}
                    </span>{' '}
                    sessions
                  </div>
                </div>

                <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {room.occupancyPercent}%
                </div>
              </div>

              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    room.occupancyPercent >= 75
                      ? 'bg-amber-500'
                      : 'bg-indigo-600 dark:bg-indigo-500'
                  }`}
                  style={{ width: `${room.occupancyPercent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
