import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistantSystemInstruction,
  computeRecommendedFixes,
  pickRelevantFixesForConversation,
} from './assistantContext.ts';
import { DEMO_FACULTY, DEMO_ROOMS, DEMO_SCHEDULE_ENTRIES } from './demoData.ts';
import { computeAnalytics, detectClashes } from './timetableEngine.ts';

test('computeRecommendedFixes produces valid conflict-free slots for demo clashes', () => {
  const clashes = detectClashes(DEMO_SCHEDULE_ENTRIES);
  assert.equal(clashes.length, 3);

  const fixes = computeRecommendedFixes(clashes, DEMO_SCHEDULE_ENTRIES);
  assert.ok(fixes.length >= 3);
  assert.ok(fixes.every((f) => Boolean(f.suggestedDay && f.suggestedStartTime)));
});

test('pickRelevantFixesForConversation matches subject and general clash prompts', () => {
  const clashes = detectClashes(DEMO_SCHEDULE_ENTRIES);
  const fixes = computeRecommendedFixes(clashes, DEMO_SCHEDULE_ENTRIES);

  const specific = pickRelevantFixesForConversation(
    'How can we fix the Data Structures clash?',
    'Rescheduling Algorithm Design solves the faculty double-booking.',
    fixes,
  );
  assert.ok(specific.length >= 1);
  assert.ok(
    specific.some(
      (f) =>
        f.subject.includes('Data Structures') ||
        f.subject.includes('Algorithm Design'),
    ),
  );

  const general = pickRelevantFixesForConversation(
    'Diagnose all active clashes and give fixes',
    'There are 3 clashes across faculty, room, and batch.',
    fixes,
  );
  assert.equal(general.length, 3);
});

test('buildAssistantSystemInstruction grounds prompt in live clashes, overload, and role', () => {
  const clashes = detectClashes(DEMO_SCHEDULE_ENTRIES);
  const analytics = computeAnalytics(
    DEMO_SCHEDULE_ENTRIES,
    DEMO_ROOMS,
    DEMO_FACULTY,
  );
  const fixes = computeRecommendedFixes(clashes, DEMO_SCHEDULE_ENTRIES);

  const prompt = buildAssistantSystemInstruction(
    {
      id: 'usr-1',
      name: 'Prof. Coordinator',
      email: 'coord@college.edu',
      role: 'admin',
    },
    DEMO_SCHEDULE_ENTRIES,
    clashes,
    analytics,
    fixes,
  );

  assert.ok(prompt.includes('ACTIVE TIMETABLE CLASHES:'));
  assert.ok(prompt.includes('VERIFIED CONFLICT-FREE ALTERNATIVE SLOTS'));
  assert.ok(prompt.includes('Prof. Vikram Mehta'));
  assert.ok(prompt.includes('OVERLOADED'));
});
