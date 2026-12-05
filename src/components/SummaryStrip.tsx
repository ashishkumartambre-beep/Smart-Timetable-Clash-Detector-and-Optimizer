import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  DoorOpen,
} from 'lucide-react';
import type {
  ActiveTab,
  RoomUtilization,
  TimetableSummary,
} from '../types/timetable';

interface SummaryStripProps {
  summary: TimetableSummary;
  roomUtilization: RoomUtilization[];
  batchCount: number;
  readOnly?: boolean;
  canViewAnalytics?: boolean;
  onNavigate?: (tab: ActiveTab) => void;
}

export function SummaryStrip({
  summary,
  roomUtilization,
  batchCount,
  readOnly = false,
  canViewAnalytics = true,
  onNavigate,
}: SummaryStripProps) {
  const totalOpenRoomHours = roomUtilization.reduce(
    (acc, r) => acc + Math.max(0, r.availableHours - r.bookedHours),
    0,
  );
  const totalAvailableHours = roomUtilization.reduce(
    (acc, r) => acc + r.availableHours,
    0,
  );
  const totalBookedHours = Math.max(0, totalAvailableHours - totalOpenRoomHours);
  const overallRoomOccupancy =
    totalAvailableHours > 0
      ? Math.min(100, Math.round((totalBookedHours / totalAvailableHours) * 100))
      : 0;

  return (
    <section
      aria-label="Timetable Status Summary"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* Total Classes */}
      <button
        type="button"
        onClick={() => onNavigate?.('grid')}
        className="group rounded-xl border border-slate-200/90 bg-white px-5 py-4 text-left shadow-xs transition-all hover:border-indigo-300 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Classes
          </span>
          <div className="flex items-center gap-1.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <ArrowUpRight
              className="h-3.5 w-3.5 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-500 dark:text-slate-600 dark:group-hover:text-indigo-400"
              aria-hidden="true"
            />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2.5">
          <span
            data-testid="kpi-total-classes"
            className="font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
          >
            {summary.totalClasses}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            across {batchCount} {batchCount === 1 ? 'section' : 'sections'}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Monday–Friday · 9:00 AM to 4:00 PM
        </p>
      </button>

      {/* Active Clashes */}
      <button
        type="button"
        onClick={() => onNavigate?.('inspector')}
        className={`group rounded-xl border px-5 py-4 text-left shadow-xs transition-all hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
          summary.activeClashes > 0
            ? 'border-rose-200/90 bg-rose-50/45 hover:border-rose-300 dark:border-rose-500/40 dark:bg-rose-950/30 dark:hover:border-rose-400/60'
            : 'border-emerald-200/90 bg-emerald-50/45 hover:border-emerald-300 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:hover:border-emerald-400/60'
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-medium ${
              summary.activeClashes > 0
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            Active Clashes
          </span>
          <div className="flex items-center gap-1.5">
            {summary.activeClashes > 0 ? (
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-100/80 text-rose-600 dark:bg-rose-950/80 dark:text-rose-400">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100/80 text-emerald-600 dark:bg-emerald-950/80 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            )}
            <ArrowUpRight
              className={`h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                summary.activeClashes > 0
                  ? 'text-rose-300 group-hover:text-rose-600 dark:text-rose-700 dark:group-hover:text-rose-400'
                  : 'text-emerald-300 group-hover:text-emerald-600 dark:text-emerald-700 dark:group-hover:text-emerald-400'
              }`}
              aria-hidden="true"
            />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2.5">
          <span
            data-testid="kpi-active-clashes"
            className={`font-display text-3xl font-bold tracking-tight tabular-nums ${
              summary.activeClashes > 0
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {summary.activeClashes}
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {summary.activeClashes === 0
              ? 'Conflict-free schedule'
              : `${summary.clashesByType.faculty} Faculty · ${summary.clashesByType.room} Room · ${summary.clashesByType.batch} Batch`}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {summary.activeClashes > 0
            ? readOnly
              ? 'View conflict details in Classes & Clashes'
              : 'Click to inspect & Auto-Optimize clashes'
            : 'Ready for CSV or PDF export'}
        </p>
      </button>

      {/* Free Rooms */}
      <button
        type="button"
        onClick={() => onNavigate?.(canViewAnalytics ? 'analytics' : 'export')}
        className="group rounded-xl border border-slate-200/90 bg-white px-5 py-4 text-left shadow-xs transition-all hover:border-indigo-300 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Free Rooms
          </span>
          <div className="flex items-center gap-1.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
              <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <ArrowUpRight
              className="h-3.5 w-3.5 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-500 dark:text-slate-600 dark:group-hover:text-indigo-400"
              aria-hidden="true"
            />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2.5">
          <span
            data-testid="kpi-free-rooms"
            className="font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
          >
            {summary.freeRoomsCount} / {summary.totalRooms}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            conflict-free with open slots
          </span>
        </div>
        <div className="mt-2 flex items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all dark:bg-indigo-500"
              style={{ width: `${overallRoomOccupancy}%` }}
            />
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {totalOpenRoomHours.toFixed(1)}h free
          </span>
        </div>
      </button>
    </section>
  );
}
