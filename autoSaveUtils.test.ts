import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTO_SAVE_INTERVAL_MS,
  formatAutoSaveClock,
  formatCountdownMmSs,
  MAX_AUTOSAVE_ENTRIES,
  validateAutoSavePayload,
} from './autoSaveUtils';
import { DEMO_SCHEDULE_ENTRIES } from './demoData';

test('AUTO_SAVE_INTERVAL_MS equals exactly 5 minutes (300,000 ms)', () => {
  assert.equal(AUTO_SAVE_INTERVAL_MS, 5 * 60 * 1000);
});

test('validateAutoSavePayload accepts valid schedule entries and normalizes time strings', () => {
  const result = validateAutoSavePayload([
    {
      id: 'cls-101',
      subject: '  Algorithms  ',
      faculty: 'Dr. Ananya Rao',
      room: 'LH-101',
      batch: 'CSE-3A',
      day: 'Monday',
      startTime: '9:00',
      endTime: '10:00',
    },
    ...DEMO_SCHEDULE_ENTRIES.slice(0, 3),
  ]);

  assert.equal(result.valid, true);
  assert.equal(result.entries.length, 4);
  assert.equal(result.entries[0].subject, 'Algorithms');
  assert.equal(result.entries[0].startTime, '09:00');
});

test('validateAutoSavePayload rejects malformed payloads, invalid hours, and oversized batches', () => {
  const nonArray = validateAutoSavePayload({ foo: 'bar' });
  assert.equal(nonArray.valid, false);
  assert.match(nonArray.error ?? '', /array/i);

  const outOfHours = validateAutoSavePayload([
    {
      id: 'cls-bad',
      subject: 'Late Class',
      faculty: 'Dr. Ananya Rao',
      room: 'LH-101',
      batch: 'CSE-3A',
      day: 'Monday',
      startTime: '18:00',
      endTime: '19:00',
    },
  ]);
  assert.equal(outOfHours.valid, false);
  assert.match(outOfHours.error ?? '', /9:00 AM to 4:00 PM/i);

  const oversized = validateAutoSavePayload(
    Array.from({ length: MAX_AUTOSAVE_ENTRIES + 1 }, () => DEMO_SCHEDULE_ENTRIES[0]),
  );
  assert.equal(oversized.valid, false);
  assert.match(oversized.error ?? '', /maximum allowed limit/i);
});

test('formatCountdownMmSs and formatAutoSaveClock format readable status strings', () => {
  assert.equal(formatCountdownMmSs(300_000), '5:00');
  assert.equal(formatCountdownMmSs(65_000), '1:05');
  assert.equal(formatCountdownMmSs(-100), '0:00');
  assert.equal(formatAutoSaveClock(null), null);
  assert.equal(formatAutoSaveClock('not-a-date'), null);
  assert.ok(formatAutoSaveClock('2026-12-04T21:38:00.000Z'));
});
