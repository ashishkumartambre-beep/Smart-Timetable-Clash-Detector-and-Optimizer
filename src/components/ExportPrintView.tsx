import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Printer } from 'lucide-react';
import {
  DAYS_OF_WEEK,
  formatTime12h,
  parseTimeToMinutes,
} from '../shared/timetableEngine';
import { serializeTimetableCsv } from '../shared/csvUtils';
import type { ClashRecord, ScheduleEntry, TimetableOptions } from '../types/timetable';

interface ExportPrintViewProps {
  entries: ScheduleEntry[];
  clashes: ClashRecord[];
  options: TimetableOptions;
  defaultBatch?: string;
}

export function ExportPrintView({
  entries,
  clashes,
  options,
  defaultBatch = 'ALL',
}: ExportPrintViewProps) {
  const [filterBatch, setFilterBatch] = useState<string>(defaultBatch);

  const exportEntries = useMemo(() => {
    return entries
      .filter((e) => filterBatch === 'ALL' || e.batch === filterBatch)
      .sort((a, b) => {
        const dayDiff =
          DAYS_OF_WEEK.indexOf(a.day) - DAYS_OF_WEEK.indexOf(b.day);
        if (dayDiff !== 0) return dayDiff;
        return (
          (parseTimeToMinutes(a.startTime) ?? 0) -
          (parseTimeToMinutes(b.startTime) ?? 0)
        );
      });
  }, [entries, filterBatch]);

  const handleDownloadCsv = () => {
    const csv = serializeTimetableCsv(exportEntries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix =
      filterBatch === 'ALL'
        ? 'all-batches'
        : filterBatch.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.href = url;
    link.setAttribute('download', `timetable-${suffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <section aria-label="Export and Print Timetable" className="space-y-5">
      {/* Controls bar (hidden on print) */}
      <div className="no-print flex flex-col justify-between gap-4 rounded-xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs lg:flex-row lg:items-center dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            One-Click Timetable Export
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Export the finalized schedule as a clean CSV spreadsheet or print-ready
            PDF sheet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter export by batch"
            value={filterBatch}
            onChange={(e) => setFilterBatch(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Student Sections</option>
            {options.batches.map((batch) => (
              <option key={batch} value={batch}>
                {batch}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download CSV
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Status Notice (hidden on print) */}
      {clashes.length > 0 ? (
        <div className="no-print flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Note: There are still{' '}
            <strong className="font-mono tabular-nums">{clashes.length}</strong>{' '}
            active clashes in the schedule. Resolve them in the Clash Inspector
            before publishing a final timetable.
          </span>
        </div>
      ) : (
        <div className="no-print flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Schedule verified with 0 clashes. Ready for official distribution.
          </span>
        </div>
      )}

      {/* Printable Clean Timetable Sheet */}
      <div className="print-only-clean rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end dark:border-slate-800">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Academic Weekly Timetable
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scope: {filterBatch === 'ALL' ? 'All Sections' : filterBatch} ·
              Monday–Friday (9:00 AM – 4:00 PM)
            </p>
          </div>
          <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Total Sessions: {exportEntries.length}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                <th className="px-3 py-2 font-semibold">Day</th>
                <th className="px-3 py-2 font-semibold">Time</th>
                <th className="px-3 py-2 font-semibold">Batch</th>
                <th className="px-3 py-2 font-semibold">Subject</th>
                <th className="px-3 py-2 font-semibold">Faculty</th>
                <th className="px-3 py-2 font-semibold">Room / Lab</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {exportEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                    {entry.day}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-700 tabular-nums whitespace-nowrap dark:text-slate-300">
                    {formatTime12h(entry.startTime)}–
                    {formatTime12h(entry.endTime)}
                  </td>
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                    {entry.batch}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                    {entry.subject}
                  </td>
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                    {entry.faculty}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                    {entry.room}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
