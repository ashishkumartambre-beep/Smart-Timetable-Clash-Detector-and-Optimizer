import {
  normalizeTime,
  validateScheduleEntry,
  type DayOfWeek,
  type ScheduleEntry,
} from './timetableEngine.ts';

export const AUTO_SAVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_AUTOSAVE_ENTRIES = 1000;

export type AutoSaveSource = 'periodic' | 'manual';

export interface AutoSaveMeta {
  lastSavedAt: string;
  source: AutoSaveSource;
  savedByEmail: string;
  savedByName: string;
  entryCount: number;
}

export interface AutoSaveValidationResult {
  valid: boolean;
  entries: ScheduleEntry[];
  error?: string;
}

const MAX_FIELD_LENGTH = 160;

/**
 * Validates and normalizes a complete timetable snapshot submitted for
 * periodic or manual backend persistence.
 */
export function validateAutoSavePayload(
  rawEntries: unknown,
): AutoSaveValidationResult {
  if (!Array.isArray(rawEntries)) {
    return {
      valid: false,
      entries: [],
      error: 'Timetable entries payload must be an array.',
    };
  }

  if (rawEntries.length > MAX_AUTOSAVE_ENTRIES) {
    return {
      valid: false,
      entries: [],
      error: `Timetable exceeds maximum allowed limit of ${MAX_AUTOSAVE_ENTRIES} entries.`,
    };
  }

  const normalized: ScheduleEntry[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawEntries.length; i++) {
    const item = rawEntries[i];
    if (!item || typeof item !== 'object') {
      return {
        valid: false,
        entries: [],
        error: `Entry at index ${i} is malformed.`,
      };
    }

    const record = item as Record<string, unknown>;
    const rawId = typeof record.id === 'string' ? record.id.trim() : '';
    const subject = String(record.subject ?? '').trim();
    const faculty = String(record.faculty ?? '').trim();
    const room = String(record.room ?? '').trim();
    const batch = String(record.batch ?? '').trim();
    const day = record.day as DayOfWeek;
    const startTime = normalizeTime(String(record.startTime ?? ''));
    const endTime = normalizeTime(String(record.endTime ?? ''));

    if (
      subject.length > MAX_FIELD_LENGTH ||
      faculty.length > MAX_FIELD_LENGTH ||
      room.length > MAX_FIELD_LENGTH ||
      batch.length > MAX_FIELD_LENGTH
    ) {
      return {
        valid: false,
        entries: [],
        error: `Entry "${subject.slice(0, 32) || `#${i + 1}`}" exceeds maximum field length of ${MAX_FIELD_LENGTH} characters.`,
      };
    }

    const candidate: Omit<ScheduleEntry, 'id'> = {
      subject,
      faculty,
      room,
      batch,
      day,
      startTime,
      endTime,
    };

    const validationError = validateScheduleEntry(candidate);
    if (validationError) {
      return {
        valid: false,
        entries: [],
        error: `Entry ${i + 1}: ${validationError}`,
      };
    }

    const safeId =
      rawId && /^[\w-]{2,64}$/.test(rawId) && !seenIds.has(rawId)
        ? rawId
        : `cls-auto-${i + 1}`;
    seenIds.add(safeId);

    normalized.push({
      id: safeId,
      ...candidate,
    });
  }

  return {
    valid: true,
    entries: normalized,
  };
}

/**
 * Formats a remaining duration in milliseconds into "M:SS" countdown text.
 */
export function formatCountdownMmSs(remainingMs: number): string {
  const safeSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formats an ISO timestamp as concise local clock time (e.g. "9:38 PM").
 */
export function formatAutoSaveClock(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}
