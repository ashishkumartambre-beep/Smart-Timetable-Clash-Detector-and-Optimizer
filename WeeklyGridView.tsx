import { useMemo, useState } from 'react';
import { AlertTriangle, Plus, Sparkles } from 'lucide-react';
import {
  decodeHighlightOption,
  doesEntryMatchHighlight,
  encodeHighlightOption,
  resolveActiveHighlight,
  type GridFilterDimension,
  type HighlightPreference,
} from '../shared/gridHighlightUtils';
import {
  DAYS_OF_WEEK,
  formatTime12h,
  intervalsOverlap,
  minutesToTime,
  parseTimeToMinutes,
} from '../shared/timetableEngine';
import type {
  ClashRecord,
  DayOfWeek,
  ScheduleEntry,
  TimetableOptions,
} from '../types/timetable';

interface WeeklyGridViewProps {
  entries: ScheduleEntry[];
  clashes: ClashRecord[];
  options: TimetableOptions;
  readOnly?: boolean;
  initialDimension?: GridFilterDimension;
  initialValue?: string;
  onEditEntry: (entry: ScheduleEntry) => void;
  onAddAtSlot: (day: DayOfWeek, startTime: string, endTime: string) => void;
  onResolveClash: (clash: ClashRecord, preferredEntryId: string) => void;
}

const HOURS = [9, 10, 11, 12, 13, 14, 15]; // 9:00 AM to 4:00 PM hourly slots

export function WeeklyGridView({
  entries,
  clashes,
  options,
  readOnly = false,
  initialDimension = 'batch',
  initialValue,
  onEditEntry,
  onAddAtSlot,
  onResolveClash,
}: WeeklyGridViewProps) {
  const [dimension, setDimension] =
    useState<GridFilterDimension>(initialDimension);
  const [selectedValue, setSelectedValue] = useState<string>(
    initialValue ?? options.batches[0] ?? 'CSE-3A',
  );
  const [highlightPreference, setHighlightPreference] =
    useState<HighlightPreference>('auto');

  const availableValues = useMemo(() => {
    if (dimension === 'batch') return options.batches;
    if (dimension === 'faculty') return options.faculty;
    if (dimension === 'room') return options.rooms;
    return [];
  }, [dimension, options]);

  const activeFilterValue = useMemo(() => {
    if (dimension === 'all') return '';
    if (availableValues.includes(selectedValue)) return selectedValue;
    return availableValues[0] ?? '';
  }, [dimension, availableValues, selectedValue]);

  const activeHighlight = useMemo(
    () =>
      resolveActiveHighlight(dimension, activeFilterValue, highlightPreference),
    [dimension, activeFilterValue, highlightPreference],
  );

  const handleDimensionChange = (nextDim: GridFilterDimension) => {
    const prevType = dimension;
    const prevVal = activeFilterValue;
    setDimension(nextDim);
    if (nextDim === 'batch') setSelectedValue(options.batches[0] ?? '');
    if (nextDim === 'faculty') setSelectedValue(options.faculty[0] ?? '');
    if (nextDim === 'room') setSelectedValue(options.rooms[0] ?? '');
    // Preserve tracked highlight when moving into All Classes from a filtered view
    if (
      nextDim === 'all' &&
      highlightPreference === 'auto' &&
      prevType !== 'all' &&
      prevVal
    ) {
      setHighlightPreference({ type: prevType, value: prevVal });
    }
  };

  const filteredEntries = useMemo(() => {
    if (dimension === 'all') return entries;
    return entries.filter((entry) => {
      if (dimension === 'batch') return entry.batch === activeFilterValue;
      if (dimension === 'faculty') return entry.faculty === activeFilterValue;
      if (dimension === 'room') return entry.room === activeFilterValue;
      return true;
    });
  }, [entries, dimension, activeFilterValue]);

  const clashByEntryId = useMemo(() => {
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

  const encodedHighlight = encodeHighlightOption(highlightPreference);

  return (
    <section aria-label="Interactive Weekly Timetable Grid" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs xl:flex-row xl:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Weekly Timetable Matrix
            </h2>
            <div className="hidden items-center gap-2.5 text-[11px] text-slate-500 sm:flex dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-indigo-500" aria-hidden="true" />
                Lecture
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-sky-500" aria-hidden="true" />
                Lab / Practical
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-rose-500" aria-hidden="true" />
                Conflict
              </span>
              {activeHighlight && (
                <span
                  data-testid="grid-highlight-legend"
                  className="inline-flex items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-300"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-xs border border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/35 shadow-[0_0_8px_rgba(99,102,241,0.55)] dark:border-indigo-400 dark:bg-indigo-950 dark:ring-indigo-400/45"
                    aria-hidden="true"
                  />
                  Tracking {activeHighlight.value}
                </span>
              )}
            </div>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {readOnly
              ? 'Filter or highlight a section, faculty member, or classroom. Highlighted schedules glow across the matrix.'
              : 'Filter or highlight a section, faculty, or room. Click any class to edit or click an empty slot to add.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Filter grid dimension"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            {(
              [
                { id: 'batch', label: 'Section' },
                { id: 'faculty', label: 'Faculty' },
                { id: 'room', label: 'Classroom' },
                { id: 'all', label: 'All Classes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleDimensionChange(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                  dimension === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {dimension !== 'all' && (
            <select
              aria-label={`Select ${dimension}`}
              value={activeFilterValue}
              onChange={(e) => setSelectedValue(e.target.value)}
              className={`max-w-[170px] rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all focus:border-indigo-500 focus:outline-none ${
                highlightPreference === 'auto' && activeHighlight
                  ? 'border-indigo-400 bg-white text-slate-900 ring-2 ring-indigo-500/20 shadow-[0_0_12px_rgba(99,102,241,0.2)] dark:border-indigo-400/80 dark:bg-slate-800 dark:text-slate-100 dark:ring-indigo-400/25 dark:shadow-[0_0_14px_rgba(129,140,248,0.24)]'
                  : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              {availableValues.map((val) => (
                <option key={val} value={val}>
                  {val}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Highlight faculty, room, or batch"
            data-testid="grid-highlight-select"
            value={
              dimension === 'all' && highlightPreference === 'auto'
                ? 'none'
                : encodedHighlight
            }
            onChange={(e) =>
              setHighlightPreference(decodeHighlightOption(e.target.value))
            }
            className={`max-w-[175px] rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all focus:border-indigo-500 focus:outline-none ${
              activeHighlight
                ? 'border-indigo-400 bg-white text-indigo-800 ring-2 ring-indigo-500/20 shadow-[0_0_12px_rgba(99,102,241,0.24)] dark:border-indigo-400/80 dark:bg-slate-800 dark:text-indigo-200 dark:ring-indigo-400/25 dark:shadow-[0_0_14px_rgba(129,140,248,0.28)]'
                : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {dimension !== 'all' && (
              <option value="auto">Highlight: Filter</option>
            )}
            <option value="none">Highlight: Off</option>
            <optgroup label="Student Batches / Sections">
              {options.batches.map((b) => (
                <option key={`batch:${b}`} value={`batch:${b}`}>
                  Batch: {b}
                </option>
              ))}
            </optgroup>
            <optgroup label="Faculty Members">
              {options.faculty.map((f) => (
                <option key={`faculty:${f}`} value={`faculty:${f}`}>
                  Faculty: {f}
                </option>
              ))}
            </optgroup>
            <optgroup label="Classrooms / Labs">
              {options.rooms.map((r) => (
                <option key={`room:${r}`} value={`room:${r}`}>
                  Room: {r}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {/* Weekly Matrix */}
      <div className="smooth-scroll-region overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[880px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-800/70">
              <th className="w-28 border-r border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                Time Slot
              </th>
              {DAYS_OF_WEEK.map((day) => (
                <th
                  key={day}
                  className="border-r border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700 last:border-r-0 dark:border-slate-800 dark:text-slate-200"
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/90 dark:divide-slate-800">
            {HOURS.map((hour) => {
              const slotStartMin = hour * 60;
              const slotEndMin = (hour + 1) * 60;
              const slotStartStr = minutesToTime(slotStartMin);
              const slotEndStr = minutesToTime(slotEndMin);
              const isLunchHour = hour === 13;

              return (
                <tr
                  key={hour}
                  className={
                    isLunchHour ? 'bg-slate-50/60 dark:bg-slate-800/25' : ''
                  }
                >
                  <td className="border-r border-slate-200 px-3.5 py-2.5 align-top font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap dark:border-slate-800 dark:text-slate-300">
                    <div className="font-medium">{formatTime12h(slotStartStr)}</div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500">
                      to {formatTime12h(slotEndStr)}
                    </div>
                    {isLunchHour && (
                      <div className="mt-1 font-sans text-[10px] font-medium text-slate-400 dark:text-slate-500">
                        Midday break
                      </div>
                    )}
                  </td>

                  {DAYS_OF_WEEK.map((day) => {
                    const cellEntries = filteredEntries.filter((entry) => {
                      if (entry.day !== day) return false;
                      const start = parseTimeToMinutes(entry.startTime);
                      const end = parseTimeToMinutes(entry.endTime);
                      if (start === null || end === null) return false;
                      return intervalsOverlap(slotStartMin, slotEndMin, start, end);
                    });

                    return (
                      <td
                        key={`${day}-${hour}`}
                        className="min-w-[155px] border-r border-slate-200/90 p-2 align-top last:border-r-0 dark:border-slate-800"
                      >
                        {cellEntries.length === 0 ? (
                          readOnly ? (
                            <div className="h-12" />
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onAddAtSlot(day, slotStartStr, slotEndStr)
                              }
                              aria-label={`Add class on ${day} at ${formatTime12h(slotStartStr)}`}
                              className="group flex h-12 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-transparent text-[11px] text-slate-400 transition-all hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 dark:text-slate-500 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
                            >
                              <Plus
                                className="h-3.5 w-3.5 opacity-25 transition-opacity group-hover:opacity-100"
                                aria-hidden="true"
                              />
                              <span className="opacity-0 transition-opacity group-hover:opacity-100">
                                Add
                              </span>
                            </button>
                          )
                        ) : (
                          <div className="space-y-2">
                            {cellEntries.map((entry) => {
                              const entryClashes =
                                clashByEntryId.get(entry.id) ?? [];
                              const hasClash = entryClashes.length > 0;
                              const isLab = entry.subject
                                .toLowerCase()
                                .includes('lab');
                              const isContinuation =
                                (parseTimeToMinutes(entry.startTime) ?? 0) <
                                slotStartMin;
                              const isHighlighted = doesEntryMatchHighlight(
                                entry,
                                activeHighlight,
                              );
                              const isDimmed =
                                activeHighlight !== null && !isHighlighted;

                              const cardVisualClasses = isHighlighted
                                ? hasClash
                                  ? 'border-rose-500 bg-rose-50 text-rose-950 ring-2 ring-rose-500/40 shadow-[0_0_16px_rgba(244,63,94,0.38)] dark:border-rose-400 dark:bg-rose-950/65 dark:text-rose-100 dark:ring-rose-400/50 dark:shadow-[0_0_18px_rgba(251,113,133,0.44)] print:ring-0 print:shadow-none'
                                  : isLab
                                    ? 'border-sky-500 bg-sky-50/90 text-slate-900 ring-2 ring-sky-500/35 shadow-[0_0_16px_rgba(14,165,233,0.36)] hover:border-sky-600 dark:border-sky-400 dark:bg-sky-950/50 dark:text-slate-100 dark:ring-sky-400/45 dark:shadow-[0_0_18px_rgba(56,189,248,0.42)] dark:hover:border-sky-300 print:ring-0 print:shadow-none'
                                    : 'border-indigo-500 bg-indigo-50/85 text-slate-900 ring-2 ring-indigo-500/35 shadow-[0_0_16px_rgba(99,102,241,0.38)] hover:border-indigo-600 dark:border-indigo-400 dark:bg-indigo-950/45 dark:text-slate-100 dark:ring-indigo-400/45 dark:shadow-[0_0_18px_rgba(129,140,248,0.44)] dark:hover:border-indigo-300 print:ring-0 print:shadow-none'
                                : hasClash
                                  ? 'border-rose-300 bg-rose-50/90 text-rose-950 dark:border-rose-500/50 dark:bg-rose-950/55 dark:text-rose-100'
                                  : isLab
                                    ? 'border-sky-200/90 bg-sky-50/75 text-slate-900 hover:border-sky-300 dark:border-sky-500/35 dark:bg-sky-950/35 dark:text-slate-100 dark:hover:border-sky-400/50'
                                    : 'border-indigo-200/80 bg-indigo-50/50 text-slate-900 hover:border-indigo-300 dark:border-indigo-500/30 dark:bg-indigo-950/30 dark:text-slate-100 dark:hover:border-indigo-400/50';

                              const highlightAttrClass =
                                'font-semibold text-indigo-700 dark:text-indigo-200';
                              const highlightClashAttrClass =
                                'font-semibold underline decoration-rose-400/70 underline-offset-2';

                              return (
                                <div
                                  key={entry.id}
                                  data-testid={
                                    hasClash
                                      ? `grid-clash-cell-${entry.id}`
                                      : `grid-cell-${entry.id}`
                                  }
                                  data-highlighted={
                                    isHighlighted ? 'true' : 'false'
                                  }
                                  data-dimmed={isDimmed ? 'true' : 'false'}
                                  className={`rounded-lg border px-2.5 py-2 text-xs transition-all ${cardVisualClasses} ${
                                    isDimmed ? 'opacity-45 hover:opacity-90' : ''
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-1.5">
                                    {readOnly ? (
                                      <span className="font-semibold leading-snug">
                                        {entry.subject}
                                        {isContinuation ? ' (cont.)' : ''}
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => onEditEntry(entry)}
                                        className="text-left font-semibold leading-snug hover:underline"
                                      >
                                        {entry.subject}
                                        {isContinuation ? ' (cont.)' : ''}
                                      </button>
                                    )}
                                    {hasClash && (
                                      <AlertTriangle
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </div>

                                  <div
                                    className={`mt-1 flex items-center gap-1.5 text-[11px] ${
                                      hasClash
                                        ? 'text-rose-800 dark:text-rose-200'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={
                                        isHighlighted &&
                                        activeHighlight?.type === 'batch'
                                          ? hasClash
                                            ? highlightClashAttrClass
                                            : highlightAttrClass
                                          : ''
                                      }
                                    >
                                      {entry.batch}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={`font-mono font-medium ${
                                        isHighlighted &&
                                        activeHighlight?.type === 'room'
                                          ? hasClash
                                            ? highlightClashAttrClass
                                            : highlightAttrClass
                                          : ''
                                      }`}
                                    >
                                      {entry.room}
                                    </span>
                                  </div>
                                  <div
                                    className={`truncate text-[11px] ${
                                      hasClash
                                        ? 'text-rose-700/90 dark:text-rose-200/80'
                                        : 'text-slate-500 dark:text-slate-400'
                                    } ${
                                      isHighlighted &&
                                      activeHighlight?.type === 'faculty'
                                        ? hasClash
                                          ? highlightClashAttrClass
                                          : highlightAttrClass
                                        : ''
                                    }`}
                                  >
                                    {entry.faculty}
                                  </div>

                                  {hasClash && !readOnly && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onResolveClash(entryClashes[0], entry.id)
                                      }
                                      className="mt-1.5 inline-flex w-full items-center justify-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-rose-700"
                                    >
                                      <Sparkles
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      Resolve Clash
                                    </button>
                                  )}
                                  {hasClash && readOnly && (
                                    <div className="mt-1.5 rounded bg-rose-100/90 px-2 py-0.5 text-[10px] font-medium text-rose-800 dark:bg-rose-900/70 dark:text-rose-200">
                                      Schedule Conflict
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
