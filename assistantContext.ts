import type { PublicUser } from './authUtils.ts';
import {
  FACULTY_OVERLOAD_HOURS,
  formatTime12h,
  suggestAlternatives,
  type ClashRecord,
  type DayOfWeek,
  type FacultyWorkload,
  type RoomUtilization,
  type ScheduleEntry,
  type TimetableSummary,
} from './timetableEngine.ts';

export type ActivityCategory = 'auth' | 'timetable' | 'assistant';

export type ActivityAction =
  | 'COORDINATOR_SETUP'
  | 'FACULTY_SIGNUP'
  | 'STUDENT_SETUP'
  | 'USER_SIGNIN'
  | 'PASSWORD_RESET_REQUESTED'
  | 'PASSWORD_RESET_COMPLETED'
  | 'CLASS_CREATED'
  | 'CLASS_UPDATED'
  | 'CLASS_DELETED'
  | 'CSV_IMPORTED'
  | 'CLASH_AUTO_OPTIMIZED'
  | 'DEMO_RESET'
  | 'TIMETABLE_AUTOSAVED'
  | 'AI_ASSISTANT_QUERY';

export interface ActivityLogRecord {
  id: string;
  timestamp: string;
  category: ActivityCategory;
  action: ActivityAction;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  targetProfile?: string;
  summary: string;
}

export interface RecommendedFix {
  id: string;
  clashId: string;
  clashType: ClashRecord['type'];
  entryId: string;
  subject: string;
  batch: string;
  faculty: string;
  room: string;
  currentDay: DayOfWeek;
  currentStartTime: string;
  currentEndTime: string;
  suggestedDay: DayOfWeek;
  suggestedStartTime: string;
  suggestedEndTime: string;
  isSameDay: boolean;
  reason: string;
}

export interface ChatMessageRecord {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  recommendedFixes?: RecommendedFix[];
}

/**
 * Computes mathematically verified conflict-free slot recommendations
 * for each active clash so the AI assistant and Coordinator UI always
 * ground suggestions in real available time windows.
 */
export function computeRecommendedFixes(
  clashes: ClashRecord[],
  entries: ScheduleEntry[],
): RecommendedFix[] {
  const seen = new Set<string>();
  const fixes: RecommendedFix[] = [];

  for (const clash of clashes) {
    const candidates = [clash.entryB, clash.entryA];
    for (const target of candidates) {
      const suggestions = suggestAlternatives(target.id, entries, 2);
      for (const s of suggestions) {
        const key = `${target.id}|${s.day}|${s.startTime}|${s.endTime}`;
        if (seen.has(key)) continue;
        seen.add(key);
        fixes.push({
          id: `fix-${clash.id}-${s.id}`,
          clashId: clash.id,
          clashType: clash.type,
          entryId: target.id,
          subject: target.subject,
          batch: target.batch,
          faculty: target.faculty,
          room: target.room,
          currentDay: target.day,
          currentStartTime: target.startTime,
          currentEndTime: target.endTime,
          suggestedDay: s.day,
          suggestedStartTime: s.startTime,
          suggestedEndTime: s.endTime,
          isSameDay: s.isSameDay,
          reason: s.reason,
        });
      }
    }
  }

  return fixes;
}

/**
 * Selects verified fixes most relevant to the user's question or AI reply.
 */
export function pickRelevantFixesForConversation(
  userQuery: string,
  assistantReply: string,
  allFixes: RecommendedFix[],
): RecommendedFix[] {
  if (allFixes.length === 0) return [];
  const combined = `${userQuery} ${assistantReply}`.toLowerCase();

  const isGeneralClashPrompt =
    /\b(clash|clashes|conflict|conflicts|fix|resolve|optimize|reschedule|issue|issues|problem|problems|solution|solutions|all)\b/.test(
      combined,
    );

  const scored = allFixes.map((fix) => {
    let score = 0;
    if (combined.includes(fix.subject.toLowerCase())) score += 5;
    if (combined.includes(fix.faculty.toLowerCase())) score += 4;
    if (combined.includes(fix.batch.toLowerCase())) score += 4;
    if (combined.includes(fix.room.toLowerCase())) score += 3;
    if (combined.includes(fix.clashType.toLowerCase())) score += 2;
    if (fix.isSameDay) score += 1;
    return { fix, score };
  });

  const directMatches = scored
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.fix);

  const pool =
    directMatches.length > 0
      ? directMatches
      : isGeneralClashPrompt
        ? allFixes
        : [];

  // Keep at most 1 best fix per clashId (max 3 cards) to keep chat crisp
  const picked: RecommendedFix[] = [];
  const usedEntries = new Set<string>();
  const usedClashes = new Set<string>();

  for (const fix of pool) {
    if (usedClashes.has(fix.clashId) || usedEntries.has(fix.entryId)) continue;
    picked.push(fix);
    usedClashes.add(fix.clashId);
    usedEntries.add(fix.entryId);
    if (picked.length >= 3) break;
  }

  return picked;
}

/**
 * Builds a concise, grounded system prompt containing live timetable entries,
 * detected clashes, workload analytics, and verified conflict-free slots.
 */
export function buildAssistantSystemInstruction(
  user: PublicUser,
  entries: ScheduleEntry[],
  clashes: ClashRecord[],
  analytics: {
    summary: TimetableSummary;
    facultyWorkload: FacultyWorkload[];
    roomUtilization: RoomUtilization[];
  },
  verifiedFixes: RecommendedFix[],
): string {
  const roleLabel =
    user.role === 'admin'
      ? 'Academic Coordinator (can edit schedule & apply fixes directly)'
      : user.role === 'faculty'
        ? `Faculty Member (${user.facultyName ?? user.name}, read-only view)`
        : `Student (${user.batch ?? 'Unassigned Section'}, read-only view)`;

  const clashLines =
    clashes.length === 0
      ? ['None — 0 active clashes across the weekly timetable.']
      : clashes.map(
          (c, i) =>
            `${i + 1}. [${c.type.toUpperCase()} CLASH] ${c.day} ${formatTime12h(c.overlapStart)}-${formatTime12h(c.overlapEnd)} (${c.resourceName}): ${c.description}`,
        );

  const fixLines =
    verifiedFixes.length === 0
      ? ['No clashes requiring slot changes.']
      : verifiedFixes.map(
          (f) =>
            `- Reschedule "${f.subject}" (${f.batch}, ${f.faculty}, ${f.room}) from ${f.currentDay} ${formatTime12h(f.currentStartTime)}-${formatTime12h(f.currentEndTime)} -> ${f.suggestedDay} ${formatTime12h(f.suggestedStartTime)}-${formatTime12h(f.suggestedEndTime)} (${f.reason})`,
        );

  const overloadLines = analytics.facultyWorkload.map(
    (f) =>
      `- ${f.faculty}: ${f.totalHours.toFixed(1)} hrs/wk (${f.classCount} classes, days: ${f.daysActive.join(', ') || 'None'})${f.isOverloaded ? ` [OVERLOADED > ${FACULTY_OVERLOAD_HOURS}h]` : ''}`,
  );

  const roomLines = analytics.roomUtilization.map(
    (r) =>
      `- ${r.room}: ${r.bookedHours.toFixed(1)}/${r.availableHours} hrs (${r.occupancyPercent}% occupied, ${r.classCount} sessions)`,
  );

  const scheduleLines = entries.map(
    (e) =>
      `- ${e.day} ${formatTime12h(e.startTime)}-${formatTime12h(e.endTime)} | ${e.batch} | ${e.subject} | ${e.faculty} | ${e.room}`,
  );

  return [
    'You are the Timetable Assistant for a college academic scheduling portal ("Smart Timetable Clash Detector & Optimizer").',
    'Your job is to diagnose timetable issues (faculty double-bookings, classroom/lab collisions, student batch overlaps, faculty teaching overload >16 hrs/week, tight gaps, room balance) and propose clear, actionable, conflict-free solutions.',
    '',
    `CURRENT USER: ${user.name} (${roleLabel})`,
    `WEEKLY SUMMARY: ${analytics.summary.totalClasses} classes | ${analytics.summary.activeClashes} active clashes | ${analytics.summary.overloadedFacultyCount} overloaded faculty | ${analytics.summary.freeRoomsCount}/${analytics.summary.totalRooms} rooms with open slots`,
    '',
    'ACTIVE TIMETABLE CLASHES:',
    ...clashLines,
    '',
    'VERIFIED CONFLICT-FREE ALTERNATIVE SLOTS (Faculty + Room + Batch simultaneously free):',
    ...fixLines,
    '',
    'FACULTY WEEKLY WORKLOAD:',
    ...overloadLines,
    '',
    'CLASSROOM & LAB UTILIZATION:',
    ...roomLines,
    '',
    'FULL WEEKLY SCHEDULE (Mon-Fri, 9:00 AM - 4:00 PM):',
    ...scheduleLines,
    '',
    'RESPONSE RULES:',
    '- Be concise, accurate, and practical (use short headings or bullet points, under ~220 words unless asked for a detailed breakdown).',
    '- Always cite exact class names, batches, rooms, days, and 12-hour times from the data above.',
    '- When recommending a schedule fix, ONLY recommend slots verified in the list above (or explicitly compute a time/room where faculty, room, and batch have zero overlap in the schedule above).',
    '- If the user is Faculty or Student, note clearly when an Academic Coordinator approval/apply action is needed; if the user is Coordinator, remind them they can click "Apply Fix" directly on the suggested slot.',
    '- Do not use markdown tables; use clean bullet lists.',
  ].join('\n');
}
