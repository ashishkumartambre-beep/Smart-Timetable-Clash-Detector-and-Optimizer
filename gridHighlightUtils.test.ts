import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeHighlightOption,
  doesEntryMatchHighlight,
  encodeHighlightOption,
  resolveActiveHighlight,
} from './gridHighlightUtils';
import type { ScheduleEntry } from './timetableEngine';

const sampleEntry: ScheduleEntry = {
  id: 'cls-1',
  subject: 'Data Structures',
  faculty: 'Dr. Ananya Rao',
  room: 'LH-101',
  batch: 'CSE-3A',
  day: 'Monday',
  startTime: '09:00',
  endTime: '10:00',
};

test('encodeHighlightOption and decodeHighlightOption roundtrip cleanly', () => {
  assert.equal(encodeHighlightOption('auto'), 'auto');
  assert.equal(encodeHighlightOption('none'), 'none');
  assert.equal(
    encodeHighlightOption({ type: 'faculty', value: 'Dr. Ananya Rao' }),
    'faculty:Dr. Ananya Rao',
  );

  assert.equal(decodeHighlightOption('auto'), 'auto');
  assert.equal(decodeHighlightOption('none'), 'none');
  assert.deepEqual(decodeHighlightOption('room:CS-Lab-2'), {
    type: 'room',
    value: 'CS-Lab-2',
  });
  assert.equal(decodeHighlightOption('invalid:value'), 'auto');
});

test('resolveActiveHighlight follows selected filter in auto mode and supports explicit overrides', () => {
  assert.deepEqual(resolveActiveHighlight('batch', 'CSE-3A', 'auto'), {
    type: 'batch',
    value: 'CSE-3A',
  });
  assert.deepEqual(
    resolveActiveHighlight('faculty', 'Dr. Ananya Rao', 'auto'),
    {
      type: 'faculty',
      value: 'Dr. Ananya Rao',
    },
  );
  assert.equal(resolveActiveHighlight('all', '', 'auto'), null);
  assert.equal(resolveActiveHighlight('batch', 'CSE-3A', 'none'), null);
  assert.deepEqual(
    resolveActiveHighlight('all', '', { type: 'room', value: 'LH-101' }),
    { type: 'room', value: 'LH-101' },
  );
});

test('doesEntryMatchHighlight matches batch, faculty, and room case-insensitively', () => {
  assert.equal(
    doesEntryMatchHighlight(sampleEntry, { type: 'batch', value: 'cse-3a' }),
    true,
  );
  assert.equal(
    doesEntryMatchHighlight(sampleEntry, {
      type: 'faculty',
      value: 'Dr. Ananya Rao',
    }),
    true,
  );
  assert.equal(
    doesEntryMatchHighlight(sampleEntry, { type: 'room', value: 'LH-101' }),
    true,
  );
  assert.equal(
    doesEntryMatchHighlight(sampleEntry, { type: 'room', value: 'CS-Lab-2' }),
    false,
  );
  assert.equal(doesEntryMatchHighlight(sampleEntry, null), false);
});
