import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  formatTime12h,
  parseTimeToMinutes,
} from '../shared/timetableEngine';
import type { ClashRecord, ScheduleEntry } from '../types/timetable';

interface ScheduleTableProps {
  entries: ScheduleEntry[];
  clashes: ClashRecord[];
  readOnly?: boolean;
  initialSearch?: string;
  onEdit: (entry: ScheduleEntry) => void;
  onDelete: (entry: ScheduleEntry) => void;
  onOpenCsvModal: () => void;
  onDownloadSampleCsv: () => void;
  onResetDemo: () => void;
  onAddFirst: () => void;
}

export function ScheduleTable({
  entries,
  clashes,
  readOnly = false,
  initialSearch = '',
  onEdit,
  onDelete,
  onOpenCsvModal,
  onDownloadSampleCsv,
  onResetDemo,
  onAddFirst,
}: ScheduleTableProps) {
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [dayFilter, setDayFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'clashing'>('all');

  const clashedIds = useMemo(() => {
    const map = new Map<string, ClashRecord[]>();
    for (const clash of clashes) {
      for (const id of [clash.entryA.id, clash.entryB.id]) {
        const list = map.get(id) ?? [];
        list.push(clash);
        map.set(id, list);
      }
    }
    return map;
  }, [clashes]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...entries]
      .filter((entry) => {
        if (dayFilter !== 'ALL' && entry.day !== dayFilter) return false;
        if (statusFilter === 'clashing' && !clashedIds.has(entry.id)) {
          return false;
        }
        if (!q) return true;
        return (
          entry.subject.toLowerCase().includes(q) ||
          entry.faculty.toLowerCase().includes(q) ||
          entry.room.toLowerCase().includes(q) ||
          entry.batch.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dayDiff =
          DAYS_OF_WEEK.indexOf(a.day) - DAYS_OF_WEEK.indexOf(b.day);
        if (dayDiff !== 0) return dayDiff;
        return (
          (parseTimeToMinutes(a.startTime) ?? 0) -
          (parseTimeToMinutes(b.startTime) ?? 0)
        );
      });
  }, [entries, searchQuery, dayFilter, statusFilter, clashedIds]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || dayFilter !== 'ALL' || statusFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setDayFilter('ALL');
    setStatusFilter('all');
  };

  return (
    <section
      aria-label="Master Schedule Entries"
      className="rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Schedule Directory
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing{' '}
            <span className="font-mono font-medium text-slate-700 tabular-nums dark:text-slate-300">
              {filteredEntries.length}
            </span>{' '}
            of{' '}
            <span className="font-mono tabular-nums">{entries.length}</span>{' '}
            scheduled classes
          </p>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenCsvModal}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={onDownloadSampleCsv}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Sample CSV
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Demo
            </button>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-800/40">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search classes by subject, faculty, room, or batch"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search subject, faculty, room..."
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter schedule by day"
            value={dayFilter}
            onChange={(e) => setDayFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Days (Mon–Fri)</option>
            {DAYS_OF_WEEK.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all ${
                statusFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              All Entries
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('clashing')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all ${
                statusFilter === 'clashing'
                  ? 'bg-white text-rose-700 shadow-xs dark:bg-slate-900 dark:text-rose-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Clashes Only
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No matching classes found
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {entries.length === 0
              ? 'Add your first class entry or import a CSV schedule to begin.'
              : 'Try clearing your search query or switching the day filter.'}
          </p>
          {entries.length === 0 && !readOnly ? (
            <button
              type="button"
              onClick={onAddFirst}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Add First Class
            </button>
          ) : (
            hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Show All {entries.length} Classes
              </button>
            )
          )}
        </div>
      ) : (
        <div className="smooth-scroll-region overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/75 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-5 py-3">Subject</th>
                <th className="px-4 py-3">Faculty</th>
                <th className="px-4 py-3">Room / Lab</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Day</th>
                <th className="px-4 py-3">Time Slot</th>
                {!readOnly && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEntries.map((entry) => {
                const entryClashes = clashedIds.get(entry.id) ?? [];
                const hasClash = entryClashes.length > 0;
                return (
                  <tr
                    key={entry.id}
                    className={`transition-colors ${
                      hasClash
                        ? 'bg-rose-50/45 hover:bg-rose-50/80 dark:bg-rose-950/30 dark:hover:bg-rose-950/45'
                        : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span>{entry.subject}</span>
                        {hasClash && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-300">
                            <AlertTriangle
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            Clash
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {entry.faculty}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700 dark:text-slate-300">
                      {entry.room}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {entry.batch}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {entry.day}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap dark:text-slate-300">
                      {formatTime12h(entry.startTime)}–
                      {formatTime12h(entry.endTime)}
                    </td>
                    {!readOnly && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(entry)}
                            aria-label={`Edit ${entry.subject} (${entry.batch}, ${entry.day})`}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-indigo-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-300"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(entry)}
                            aria-label={`Delete ${entry.subject} (${entry.batch}, ${entry.day})`}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
