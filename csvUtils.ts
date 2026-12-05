import {
  DAYS_OF_WEEK,
  normalizeTime,
  validateScheduleEntry,
  type DayOfWeek,
  type ScheduleEntry,
} from './timetableEngine.ts';

export interface CsvParseResult {
  entries: Omit<ScheduleEntry, 'id'>[];
  errors: string[];
}

const DAY_LOOKUP: Record<string, DayOfWeek> = {
  mon: 'Monday',
  monday: 'Monday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  tuesday: 'Tuesday',
  wed: 'Wednesday',
  wednesday: 'Wednesday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  thursday: 'Thursday',
  fri: 'Friday',
  friday: 'Friday',
};

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function parseTimetableCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { entries: [], errors: ['CSV file is empty.'] };
  }

  const headerCells = splitCsvLine(lines[0]).map((h) =>
    h.toLowerCase().replace(/[^a-z]/g, ''),
  );

  const findCol = (aliases: string[]) =>
    headerCells.findIndex((h) => aliases.includes(h));

  const subjectIdx = findCol(['subject', 'course', 'coursename']);
  const facultyIdx = findCol(['faculty', 'facultyname', 'instructor', 'professor']);
  const roomIdx = findCol(['room', 'roomlab', 'classroom', 'lab']);
  const batchIdx = findCol(['batch', 'section', 'studentbatch', 'studentbatchsection']);
  const dayIdx = findCol(['day', 'dayofweek']);
  const startIdx = findCol(['starttime', 'start', 'from']);
  const endIdx = findCol(['endtime', 'end', 'to']);

  if (
    subjectIdx === -1 ||
    facultyIdx === -1 ||
    roomIdx === -1 ||
    batchIdx === -1 ||
    dayIdx === -1 ||
    startIdx === -1 ||
    endIdx === -1
  ) {
    return {
      entries: [],
      errors: [
        'Missing required CSV headers. Expected: Subject,Faculty,Room,Batch,Day,StartTime,EndTime',
      ],
    };
  }

  const entries: Omit<ScheduleEntry, 'id'>[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const row = splitCsvLine(lines[i]);
    const rowNum = i + 1;

    const rawDay = (row[dayIdx] ?? '').trim().toLowerCase();
    const resolvedDay =
      DAY_LOOKUP[rawDay] ??
      DAYS_OF_WEEK.find((d) => d.toLowerCase() === rawDay);

    if (!resolvedDay) {
      errors.push(`Row ${rowNum}: Invalid day "${row[dayIdx] ?? ''}".`);
      continue;
    }

    const candidate: Omit<ScheduleEntry, 'id'> = {
      subject: (row[subjectIdx] ?? '').trim(),
      faculty: (row[facultyIdx] ?? '').trim(),
      room: (row[roomIdx] ?? '').trim(),
      batch: (row[batchIdx] ?? '').trim(),
      day: resolvedDay,
      startTime: normalizeTime(row[startIdx] ?? ''),
      endTime: normalizeTime(row[endIdx] ?? ''),
    };

    const validationError = validateScheduleEntry(candidate);
    if (validationError) {
      errors.push(`Row ${rowNum}: ${validationError}`);
      continue;
    }

    entries.push(candidate);
  }

  return { entries, errors };
}

export function serializeTimetableCsv(entries: ScheduleEntry[]): string {
  const header = 'Subject,Faculty,Room,Batch,Day,StartTime,EndTime';
  const rows = entries.map((e) =>
    [
      escapeCsvCell(e.subject),
      escapeCsvCell(e.faculty),
      escapeCsvCell(e.room),
      escapeCsvCell(e.batch),
      escapeCsvCell(e.day),
      escapeCsvCell(e.startTime),
      escapeCsvCell(e.endTime),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

export function generateSampleCsv(): string {
  return [
    'Subject,Faculty,Room,Batch,Day,StartTime,EndTime',
    'Machine Learning,Dr. Ananya Rao,LH-101,CSE-3A,Tuesday,14:00,15:00',
    'Software Engineering,Prof. Priya Kulkarni,LH-102,CSE-3B,Wednesday,11:00,12:00',
    'Microprocessors Lab,Dr. Siddharth Nair,CS-Lab-1,CSE-3A,Thursday,15:00,16:00',
  ].join('\n');
}
