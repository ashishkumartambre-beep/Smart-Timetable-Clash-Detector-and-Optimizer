import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAnalytics,
  detectClashes,
  intervalsOverlap,
  suggestAlternatives,
  validateScheduleEntry,
} from './timetableEngine';
import { DEMO_FACULTY, DEMO_ROOMS, DEMO_SCHEDULE_ENTRIES } from './demoData';
import { parseTimetableCsv, serializeTimetableCsv, generateSampleCsv } from './csvUtils';

test('intervalsOverlap treats adjacent boundaries as non-overlapping', () => {
  assert.equal(intervalsOverlap(540, 600, 600, 660), false);
  assert.equal(intervalsOverlap(540, 630, 600, 660), true);
});

test('demo dataset has exactly 3 intentional clashes (1 faculty, 1 room, 1 batch)', () => {
  const clashes = detectClashes(DEMO_SCHEDULE_ENTRIES);
  assert.equal(clashes.length, 3, `Expected 3 clashes, got ${clashes.length}: ${JSON.stringify(clashes.map(c => c.description))}`);

  const types = clashes.map((c) => c.type).sort();
  assert.deepEqual(types, ['batch', 'faculty', 'room']);
});

test('suggestAlternatives finds conflict-free slots and applying them clears all 3 clashes', () => {
  let entries = DEMO_SCHEDULE_ENTRIES.map((e) => ({ ...e }));

  for (let round = 0; round < 3; round++) {
    const clashes = detectClashes(entries);
    assert.ok(clashes.length > 0);
    const clash = clashes[0];
    const suggestions = suggestAlternatives(clash.entryB.id, entries, 3);
    assert.ok(
      suggestions.length >= 2,
      `Expected >=2 suggestions for ${clash.entryB.id}, got ${suggestions.length}`,
    );

    const best = suggestions[0];
    entries = entries.map((e) =>
      e.id === clash.entryB.id
        ? { ...e, day: best.day, startTime: best.startTime, endTime: best.endTime }
        : e,
    );

    const remainingClashes = detectClashes(entries);
    assert.equal(remainingClashes.length, clashes.length - 1);
  }

  assert.equal(detectClashes(entries).length, 0);
});

test('analytics accurately detects faculty overload (> 16 hrs/week) and room occupancy', () => {
  const { summary, facultyWorkload, roomUtilization } = computeAnalytics(
    DEMO_SCHEDULE_ENTRIES,
    DEMO_ROOMS,
    DEMO_FACULTY,
  );

  assert.equal(summary.totalClasses, DEMO_SCHEDULE_ENTRIES.length);
  assert.equal(summary.activeClashes, 3);
  assert.ok(summary.overloadedFacultyCount >= 1);

  const vikram = facultyWorkload.find((f) => f.faculty === 'Prof. Vikram Mehta');
  assert.ok(vikram);
  assert.ok(vikram.totalHours > 16);
  assert.equal(vikram.isOverloaded, true);

  assert.equal(roomUtilization.length, DEMO_ROOMS.length);
  for (const room of roomUtilization) {
    assert.ok(room.occupancyPercent >= 0 && room.occupancyPercent <= 100);
  }
});

test('validateScheduleEntry rejects out-of-hours and reversed times', () => {
  assert.ok(
    validateScheduleEntry({
      subject: 'Test',
      faculty: 'Dr. A',
      room: 'LH-101',
      batch: 'CSE-3A',
      day: 'Monday',
      startTime: '11:00',
      endTime: '10:00',
    }),
  );
  assert.ok(
    validateScheduleEntry({
      subject: 'Test',
      faculty: 'Dr. A',
      room: 'LH-101',
      batch: 'CSE-3A',
      day: 'Monday',
      startTime: '08:00',
      endTime: '09:00',
    }),
  );
  assert.equal(
    validateScheduleEntry({
      subject: 'Test',
      faculty: 'Dr. A',
      room: 'LH-101',
      batch: 'CSE-3A',
      day: 'Monday',
      startTime: '10:00',
      endTime: '11:00',
    }),
    null,
  );
});

test('CSV parser and serializer roundtrip cleanly', () => {
  const sample = generateSampleCsv();
  const parsed = parseTimetableCsv(sample);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.entries.length, 3);

  const csvOut = serializeTimetableCsv(
    parsed.entries.map((e, idx) => ({ ...e, id: `id-${idx}` })),
  );
  const reparsed = parseTimetableCsv(csvOut);
  assert.equal(reparsed.errors.length, 0);
  assert.equal(reparsed.entries.length, 3);
});
