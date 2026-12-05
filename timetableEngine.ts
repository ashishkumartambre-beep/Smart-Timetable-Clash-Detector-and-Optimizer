export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
];

export const SCHEDULE_START_MINUTES = 9 * 60; // 09:00
export const SCHEDULE_END_MINUTES = 16 * 60; // 16:00
export const FACULTY_OVERLOAD_HOURS = 16;

export interface ScheduleEntry {
  id: string;
  subject: string;
  faculty: string;
  room: string;
  batch: string;
  day: DayOfWeek;
  startTime: string; // HH:mm 24-hour format e.g. "09:00"
  endTime: string; // HH:mm 24-hour format e.g. "10:00"
}

export type ClashType = 'faculty' | 'room' | 'batch';

export interface ClashRecord {
  id: string;
  type: ClashType;
  day: DayOfWeek;
  overlapStart: string;
  overlapEnd: string;
  resourceName: string;
  entryA: ScheduleEntry;
  entryB: ScheduleEntry;
  description: string;
}

export interface OptimizationSuggestion {
  id: string;
  targetEntryId: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  room: string;
  isSameDay: boolean;
  gapMinutes: number;
  score: number;
  reason: string;
}

export interface FacultyWorkload {
  faculty: string;
  totalHours: number;
  classCount: number;
  isOverloaded: boolean;
  daysActive: DayOfWeek[];
}

export interface RoomUtilization {
  room: string;
  bookedHours: number;
  availableHours: number;
  occupancyPercent: number;
  classCount: number;
}

export interface TimetableSummary {
  totalClasses: number;
  activeClashes: number;
  clashesByType: Record<ClashType, number>;
  totalRooms: number;
  freeRoomsCount: number;
  overloadedFacultyCount: number;
}

/**
 * Parses "HH:mm" into minutes since midnight. Returns null if invalid.
 */
export function parseTimeToMinutes(timeStr: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

/**
 * Normalizes "H:mm" or "HH:mm" to zero-padded "HH:mm".
 */
export function normalizeTime(timeStr: string): string {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return timeStr.trim();
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats minutes since midnight into "HH:mm".
 */
export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats "HH:mm" 24-hour string into readable 12-hour string (e.g. "9:00 AM", "2:00 PM").
 */
export function formatTime12h(timeStr: string): string {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return timeStr;
  const hours24 = Math.floor(mins / 60);
  const minutes = mins % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
}

/**
 * Returns true if two half-open intervals [startA, endA) and [startB, endB) overlap.
 * Adjacent classes (e.g. 10:00-11:00 and 11:00-12:00) do NOT overlap.
 */
export function intervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && startB < endA;
}

/**
 * Validates a schedule entry's required fields and time bounds.
 */
export function validateScheduleEntry(
  input: Omit<ScheduleEntry, 'id'>,
): string | null {
  if (!input.subject?.trim()) return 'Subject name is required.';
  if (!input.faculty?.trim()) return 'Faculty name is required.';
  if (!input.room?.trim()) return 'Classroom or lab is required.';
  if (!input.batch?.trim()) return 'Student batch/section is required.';
  if (!DAYS_OF_WEEK.includes(input.day)) {
    return 'Day must be Monday through Friday.';
  }

  const start = parseTimeToMinutes(input.startTime);
  const end = parseTimeToMinutes(input.endTime);
  if (start === null || end === null) {
    return 'Start time and end time must use HH:mm format.';
  }
  if (end <= start) {
    return 'End time must be after start time.';
  }
  if (start < SCHEDULE_START_MINUTES || end > SCHEDULE_END_MINUTES) {
    return 'Classes must fall within college hours (9:00 AM to 4:00 PM).';
  }
  return null;
}

/**
 * Scans all entries pairwise and categorizes conflicts into:
 * 1) Faculty Clash
 * 2) Classroom/Lab Clash
 * 3) Student Batch Clash
 */
export function detectClashes(entries: ScheduleEntry[]): ClashRecord[] {
  const clashes: ClashRecord[] = [];
  const sorted = [...entries].sort((a, b) => {
    const dayDiff = DAYS_OF_WEEK.indexOf(a.day) - DAYS_OF_WEEK.indexOf(b.day);
    if (dayDiff !== 0) return dayDiff;
    return (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0);
  });

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const startA = parseTimeToMinutes(a.startTime);
    const endA = parseTimeToMinutes(a.endTime);
    if (startA === null || endA === null) continue;

    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (a.day !== b.day) continue;

      const startB = parseTimeToMinutes(b.startTime);
      const endB = parseTimeToMinutes(b.endTime);
      if (startB === null || endB === null) continue;

      if (!intervalsOverlap(startA, endA, startB, endB)) continue;

      const overlapStart = minutesToTime(Math.max(startA, startB));
      const overlapEnd = minutesToTime(Math.min(endA, endB));
      const timeWindow = `${a.day} ${formatTime12h(overlapStart)}–${formatTime12h(overlapEnd)}`;

      if (a.faculty.trim().toLowerCase() === b.faculty.trim().toLowerCase()) {
        clashes.push({
          id: `clash-faculty-${a.id}-${b.id}`,
          type: 'faculty',
          day: a.day,
          overlapStart,
          overlapEnd,
          resourceName: a.faculty.trim(),
          entryA: a,
          entryB: b,
          description: `${a.faculty.trim()} is double-booked for ${a.subject} (${a.batch}) and ${b.subject} (${b.batch}) on ${timeWindow}.`,
        });
      }

      if (a.room.trim().toLowerCase() === b.room.trim().toLowerCase()) {
        clashes.push({
          id: `clash-room-${a.id}-${b.id}`,
          type: 'room',
          day: a.day,
          overlapStart,
          overlapEnd,
          resourceName: a.room.trim(),
          entryA: a,
          entryB: b,
          description: `${a.room.trim()} is double-booked for ${a.subject} (${a.batch}) and ${b.subject} (${b.batch}) on ${timeWindow}.`,
        });
      }

      if (a.batch.trim().toLowerCase() === b.batch.trim().toLowerCase()) {
        clashes.push({
          id: `clash-batch-${a.id}-${b.id}`,
          type: 'batch',
          day: a.day,
          overlapStart,
          overlapEnd,
          resourceName: a.batch.trim(),
          entryA: a,
          entryB: b,
          description: `Batch ${a.batch.trim()} has overlapping classes (${a.subject} and ${b.subject}) on ${timeWindow}.`,
        });
      }
    }
  }

  return clashes;
}

/**
 * Checks whether placing an entry at (day, startMinutes, endMinutes, room)
 * is completely free for its faculty, room, and student batch.
 */
function isSlotConflictFree(
  target: ScheduleEntry,
  day: DayOfWeek,
  startMin: number,
  endMin: number,
  room: string,
  otherEntries: ScheduleEntry[],
): boolean {
  const facultyKey = target.faculty.trim().toLowerCase();
  const batchKey = target.batch.trim().toLowerCase();
  const roomKey = room.trim().toLowerCase();

  for (const other of otherEntries) {
    if (other.day !== day) continue;
    const oStart = parseTimeToMinutes(other.startTime);
    const oEnd = parseTimeToMinutes(other.endTime);
    if (oStart === null || oEnd === null) continue;
    if (!intervalsOverlap(startMin, endMin, oStart, oEnd)) continue;

    if (other.faculty.trim().toLowerCase() === facultyKey) return false;
    if (other.room.trim().toLowerCase() === roomKey) return false;
    if (other.batch.trim().toLowerCase() === batchKey) return false;
  }

  return true;
}

/**
 * Computes how well a candidate slot fits alongside the batch and faculty's
 * existing classes on that day (lower gap minutes = tighter, better schedule).
 */
function computeDailyGapMinutes(
  target: ScheduleEntry,
  day: DayOfWeek,
  startMin: number,
  endMin: number,
  otherEntries: ScheduleEntry[],
): number {
  const batchKey = target.batch.trim().toLowerCase();
  const facultyKey = target.faculty.trim().toLowerCase();

  const relatedDayIntervals = otherEntries
    .filter(
      (e) =>
        e.day === day &&
        (e.batch.trim().toLowerCase() === batchKey ||
          e.faculty.trim().toLowerCase() === facultyKey),
    )
    .map((e) => ({
      start: parseTimeToMinutes(e.startTime) ?? 0,
      end: parseTimeToMinutes(e.endTime) ?? 0,
    }));

  if (relatedDayIntervals.length === 0) {
    // Empty day for both batch & faculty: slight penalty compared to adjacent slots
    return 90;
  }

  let minGap = Infinity;
  for (const interval of relatedDayIntervals) {
    if (interval.end <= startMin) {
      minGap = Math.min(minGap, startMin - interval.end);
    } else if (endMin <= interval.start) {
      minGap = Math.min(minGap, interval.start - endMin);
    }
  }
  return Number.isFinite(minGap) ? minGap : 60;
}

/**
 * Analyzes all available free slots across Mon-Fri (9:00 AM - 4:00 PM) where
 * the Faculty, Classroom, AND Student Batch are simultaneously free.
 * Returns top `limit` (default 3) suggestions prioritizing same-day shifts and minimal gaps.
 */
export function suggestAlternatives(
  targetEntryId: string,
  entries: ScheduleEntry[],
  limit = 3,
): OptimizationSuggestion[] {
  const target = entries.find((e) => e.id === targetEntryId);
  if (!target) return [];

  const origStart = parseTimeToMinutes(target.startTime);
  const origEnd = parseTimeToMinutes(target.endTime);
  if (origStart === null || origEnd === null || origEnd <= origStart) return [];

  const duration = origEnd - origStart;
  const otherEntries = entries.filter((e) => e.id !== targetEntryId);
  const origDayIndex = DAYS_OF_WEEK.indexOf(target.day);

  // Use 30-min steps if original uses :30, otherwise prefer 60-min hour boundaries first
  const step = origStart % 60 !== 0 || duration % 60 !== 0 ? 30 : 60;

  const candidates: OptimizationSuggestion[] = [];

  for (const day of DAYS_OF_WEEK) {
    for (
      let startMin = SCHEDULE_START_MINUTES;
      startMin + duration <= SCHEDULE_END_MINUTES;
      startMin += step
    ) {
      const endMin = startMin + duration;
      if (day === target.day && startMin === origStart) continue;

      if (
        !isSlotConflictFree(target, day, startMin, endMin, target.room, otherEntries)
      ) {
        continue;
      }

      const isSameDay = day === target.day;
      const dayDistance = Math.abs(DAYS_OF_WEEK.indexOf(day) - origDayIndex);
      const timeShiftMinutes = Math.abs(startMin - origStart);
      const gapMinutes = computeDailyGapMinutes(
        target,
        day,
        startMin,
        endMin,
        otherEntries,
      );

      // Strongly prefer regular teaching hours over the 13:00-14:00 lunch window
      // while keeping 13:00-14:00 as a valid fallback when all other slots are occupied
      const overlapsLunch = intervalsOverlap(startMin, endMin, 13 * 60, 14 * 60);

      // Higher score = better recommendation
      let score = 1000;
      if (isSameDay) score += 250;
      score -= dayDistance * 45;
      score -= Math.round(gapMinutes * 1.1);
      score -= Math.round(timeShiftMinutes * 0.15);
      if (overlapsLunch) score -= 280;

      const reasonParts: string[] = [];
      if (isSameDay) {
        reasonParts.push('Same-day shift');
      } else {
        reasonParts.push(`${dayDistance}-day shift`);
      }
      if (gapMinutes === 0) {
        reasonParts.push('back-to-back with existing class (0 min gap)');
      } else if (gapMinutes <= 60) {
        reasonParts.push(`minimal ${gapMinutes} min gap`);
      } else {
        reasonParts.push('all resources simultaneously free');
      }

      candidates.push({
        id: `opt-${targetEntryId}-${day}-${minutesToTime(startMin)}`,
        targetEntryId,
        day,
        startTime: minutesToTime(startMin),
        endTime: minutesToTime(endMin),
        room: target.room,
        isSameDay,
        gapMinutes,
        score,
        reason: `${reasonParts.join(' · ')} — ${target.faculty}, ${target.room}, and ${target.batch} are all free.`,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit);
}

/**
 * Computes faculty workload hours, room utilization percentages, and summary KPIs.
 */
export function computeAnalytics(
  entries: ScheduleEntry[],
  knownRooms: string[] = [],
  knownFaculty: string[] = [],
): {
  summary: TimetableSummary;
  facultyWorkload: FacultyWorkload[];
  roomUtilization: RoomUtilization[];
} {
  const clashes = detectClashes(entries);
  const clashesByType: Record<ClashType, number> = {
    faculty: 0,
    room: 0,
    batch: 0,
  };
  for (const clash of clashes) {
    clashesByType[clash.type] += 1;
  }

  const facultyMap = new Map<
    string,
    { faculty: string; totalMinutes: number; classCount: number; days: Set<DayOfWeek> }
  >();
  for (const f of knownFaculty) {
    const trimmed = f.trim();
    if (trimmed) {
      facultyMap.set(trimmed.toLowerCase(), {
        faculty: trimmed,
        totalMinutes: 0,
        classCount: 0,
        days: new Set(),
      });
    }
  }

  const roomMap = new Map<
    string,
    { room: string; bookedMinutes: number; classCount: number }
  >();
  for (const r of knownRooms) {
    const trimmed = r.trim();
    if (trimmed) {
      roomMap.set(trimmed.toLowerCase(), {
        room: trimmed,
        bookedMinutes: 0,
        classCount: 0,
      });
    }
  }

  for (const entry of entries) {
    const start = parseTimeToMinutes(entry.startTime);
    const end = parseTimeToMinutes(entry.endTime);
    const durationMin = start !== null && end !== null && end > start ? end - start : 60;

    const fKey = entry.faculty.trim().toLowerCase();
    const existingF = facultyMap.get(fKey) ?? {
      faculty: entry.faculty.trim(),
      totalMinutes: 0,
      classCount: 0,
      days: new Set<DayOfWeek>(),
    };
    existingF.totalMinutes += durationMin;
    existingF.classCount += 1;
    existingF.days.add(entry.day);
    facultyMap.set(fKey, existingF);

    const rKey = entry.room.trim().toLowerCase();
    const existingR = roomMap.get(rKey) ?? {
      room: entry.room.trim(),
      bookedMinutes: 0,
      classCount: 0,
    };
    existingR.bookedMinutes += durationMin;
    existingR.classCount += 1;
    roomMap.set(rKey, existingR);
  }

  const facultyWorkload: FacultyWorkload[] = Array.from(facultyMap.values())
    .map((item) => {
      const totalHours = Number((item.totalMinutes / 60).toFixed(1));
      return {
        faculty: item.faculty,
        totalHours,
        classCount: item.classCount,
        isOverloaded: totalHours > FACULTY_OVERLOAD_HOURS,
        daysActive: DAYS_OF_WEEK.filter((d) => item.days.has(d)),
      };
    })
    .sort((a, b) => b.totalHours - a.totalHours);

  // Weekly available hours per room: 5 days * 7 hours (9 AM - 4 PM) = 35 hours
  const weeklyAvailableHours =
    (DAYS_OF_WEEK.length * (SCHEDULE_END_MINUTES - SCHEDULE_START_MINUTES)) / 60;

  const roomUtilization: RoomUtilization[] = Array.from(roomMap.values())
    .map((item) => {
      const bookedHours = Number((item.bookedMinutes / 60).toFixed(1));
      const occupancyPercent = Math.min(
        100,
        Math.round((bookedHours / weeklyAvailableHours) * 100),
      );
      return {
        room: item.room,
        bookedHours,
        availableHours: weeklyAvailableHours,
        occupancyPercent,
        classCount: item.classCount,
      };
    })
    .sort((a, b) => b.occupancyPercent - a.occupancyPercent);

  // Calculate rooms that have at least 50% weekly availability or are currently free at a reference slot.
  // More specifically for a timetable overview: count rooms not involved in room clashes and < 100% booked,
  // or rooms currently free in the busiest slot. Let's compute rooms that are free during the peak slot
  // OR rooms with available weekly capacity: let's define `freeRoomsCount` cleanly as rooms with < 60%
  // peak occupancy or free at current/next slot? Better: count how many rooms are available in the
  // current/peak teaching hour (e.g. rooms free across the majority of slots, or rooms with free capacity
  // right now). Wait: let's compute how many rooms have ZERO active clashes and open slots today, OR
  // even clearer: count rooms free in the busiest overlap hour (or at 9 AM Monday if static), wait —
  // let's make `freeRoomsCount` deterministic: count rooms that are free on average or currently free
  // during the selected/peak slot, and clearly label the KPI card (e.g., "Available Rooms" = rooms with
  // < 100% weekly booking and zero room clashes, or free slots). Wait: the prompt says:
  // "clear status cards for Total Classes, Active Clashes, and Free Rooms".
  // If there are 4 rooms total, showing "4 Rooms (128 free hrs)" or counting rooms free at a given slot
  // vs rooms without room conflicts: let's compute `freeRoomsCount` as rooms not booked at the current
  // hour (if within Mon-Fri 9-16) or rooms free in the next upcoming slot, OR rooms with >= 50% open hours!
  // Wait: to keep unit tests and UI 100% deterministic regardless of wall-clock time, let's compute
  // `freeRoomsCount` as the number of rooms that have NO active room clashes and have open slots
  // available (e.g. bookedHours < availableHours), AND also expose total rooms so the card can show
  // e.g. "3 / 4" or "4" with subtitle "Free weekly capacity" — wait: if CS-Lab-1 has a room clash,
  // 3 of 4 rooms are conflict-free with open slots! Wait: what if we show rooms free at the busiest
  // slot or conflict-free rooms? Let's check: if 1 room has a room clash (CS-Lab-1), then 3 of 4 rooms
  // have zero conflicts, and all 4 have free hours across the week. Even better: let's compute how many
  // rooms are free right at Monday 09:00? No, deterministic "Rooms Without Clashes" or "Free Rooms (Avg Slot)"?
  // Wait: let's compute `freeRoomsCount` as rooms that have at least 15 free hours/week AND zero room clashes,
  // or even simpler: count rooms not currently occupied in the peak slot? Let's check how many rooms are
  // occupied at peak slot in demoData: at Monday 10:00 we have LH-101, LH-102, CS-Lab-2 -> 1 free room!
  // Wait: if someone resolves all clashes, maybe 1 or 2 rooms are free at peak. What if `freeRoomsCount`
  // counts rooms with zero active room-clashes AND available capacity (`bookedHours < availableHours`),
  // while the card also lets you see "of 4 rooms" and "X open room-hrs/wk"? Let's check:
  // If CS-Lab-1 has a clash, `3 / 4` rooms are clash-free & available; once resolved, `4 / 4`! That responds
  // immediately when you fix the room clash! Let's document that clearly in the card subtext ("Conflict-free rooms with open slots").
  const clashedRoomKeys = new Set(
    clashes.filter((c) => c.type === 'room').map((c) => c.resourceName.toLowerCase()),
  );
  const freeRoomsCount = roomUtilization.filter(
    (r) =>
      r.bookedHours < r.availableHours &&
      !clashedRoomKeys.has(r.room.toLowerCase()),
  ).length;

  return {
    summary: {
      totalClasses: entries.length,
      activeClashes: clashes.length,
      clashesByType,
      totalRooms: roomUtilization.length,
      freeRoomsCount,
      overloadedFacultyCount: facultyWorkload.filter((f) => f.isOverloaded).length,
    },
    facultyWorkload,
    roomUtilization,
  };
}
