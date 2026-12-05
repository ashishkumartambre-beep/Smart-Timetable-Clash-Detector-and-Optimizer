import type { ScheduleEntry } from './timetableEngine';

export type GridFilterDimension = 'batch' | 'faculty' | 'room' | 'all';
export type HighlightEntityType = 'batch' | 'faculty' | 'room';

export interface HighlightTarget {
  type: HighlightEntityType;
  value: string;
}

export type HighlightPreference = 'auto' | 'none' | HighlightTarget;

export function encodeHighlightOption(preference: HighlightPreference): string {
  if (preference === 'auto' || preference === 'none') {
    return preference;
  }
  return `${preference.type}:${preference.value}`;
}

export function decodeHighlightOption(raw: string): HighlightPreference {
  if (raw === 'auto' || raw === 'none') {
    return raw;
  }
  const colonIdx = raw.indexOf(':');
  if (colonIdx <= 0) {
    return 'auto';
  }
  const prefix = raw.slice(0, colonIdx);
  const value = raw.slice(colonIdx + 1).trim();
  if (
    !value ||
    (prefix !== 'batch' && prefix !== 'faculty' && prefix !== 'room')
  ) {
    return 'auto';
  }
  return { type: prefix, value };
}

export function resolveActiveHighlight(
  dimension: GridFilterDimension,
  activeFilterValue: string,
  preference: HighlightPreference,
): HighlightTarget | null {
  if (preference === 'none') {
    return null;
  }
  if (preference === 'auto') {
    if (dimension === 'all') {
      return null;
    }
    const trimmed = activeFilterValue.trim();
    return trimmed ? { type: dimension, value: trimmed } : null;
  }
  const trimmed = preference.value.trim();
  return trimmed ? { type: preference.type, value: trimmed } : null;
}

export function doesEntryMatchHighlight(
  entry: ScheduleEntry,
  target: HighlightTarget | null,
): boolean {
  if (!target) return false;
  const expected = target.value.trim().toLowerCase();
  if (!expected) return false;

  if (target.type === 'batch') {
    return entry.batch.trim().toLowerCase() === expected;
  }
  if (target.type === 'faculty') {
    return entry.faculty.trim().toLowerCase() === expected;
  }
  return entry.room.trim().toLowerCase() === expected;
}
