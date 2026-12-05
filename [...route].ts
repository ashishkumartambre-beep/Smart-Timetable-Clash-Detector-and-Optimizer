import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  buildAssistantSystemInstruction,
  computeRecommendedFixes,
  pickRelevantFixesForConversation,
  type ActivityAction,
  type ActivityCategory,
  type ActivityLogRecord,
  type ChatMessageRecord,
} from '../src/shared/assistantContext.js';
import {
  createResetTokenPayload,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  sanitizeUser,
  signSessionToken,
  timingSafeSecretMatch,
  verifyPassword,
  verifyResetTokenRecord,
  verifySessionToken,
  type PublicUser,
  type StoredResetToken,
  type StoredUser,
} from '../src/shared/authUtils.js';
import {
  validateAutoSavePayload,
  type AutoSaveMeta,
  type AutoSaveSource,
} from '../src/shared/autoSaveUtils.js';
import { parseTimetableCsv } from '../src/shared/csvUtils.js';
import {
  DEMO_BATCHES,
  DEMO_FACULTY,
  DEMO_ROOMS,
  DEMO_SCHEDULE_ENTRIES,
} from '../src/shared/demoData.js';
import {
  computeAnalytics,
  DAYS_OF_WEEK,
  detectClashes,
  formatTime12h,
  normalizeTime,
  suggestAlternatives,
  validateScheduleEntry,
  type DayOfWeek,
  type ScheduleEntry,
} from '../src/shared/timetableEngine.js';

// Vercel serverless functions can only write to /tmp
const IS_VERCEL = Boolean(process.env.VERCEL);
const SEED_DATA_DIR = path.join(process.cwd(), 'data');
const DATA_DIR = IS_VERCEL
  ? path.join('/tmp', 'data')
  : SEED_DATA_DIR;

const DATA_FILE = path.join(DATA_DIR, 'timetable.json');
const AUTOSAVE_META_FILE = path.join(DATA_DIR, 'timetable-autosave-meta.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const RESET_TOKENS_FILE = path.join(DATA_DIR, 'reset-tokens.json');
const ACTIVITY_LOGS_FILE = path.join(DATA_DIR, 'activity-logs.json');
const CHAT_HISTORY_FILE = path.join(DATA_DIR, 'chat-history.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET || 'smart-timetable-default-vercel-secret-key-2026';

const resetAttemptTracker = new Map<string, { count: number; resetAt: number }>();

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}

async function ensureDataFiles(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const defaults: Array<[string, unknown]> = [
    [DATA_FILE, DEMO_SCHEDULE_ENTRIES],
    [USERS_FILE, []],
    [RESET_TOKENS_FILE, []],
    [ACTIVITY_LOGS_FILE, []],
    [CHAT_HISTORY_FILE, []],
    [AUTOSAVE_META_FILE, null],
  ];
  for (const [filePath, initialData] of defaults) {
    try {
      await fs.access(filePath);
      continue;
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) {
        throw error;
      }
    }

    if (IS_VERCEL) {
      const seedFilePath = path.join(SEED_DATA_DIR, path.basename(filePath));
      try {
        await fs.copyFile(seedFilePath, filePath);
        continue;
      } catch (error) {
        if (!hasErrorCode(error, 'ENOENT')) {
          throw error;
        }
      }
    }

    await fs.writeFile(filePath, JSON.stringify(initialData, null, 2), 'utf-8');
  }
}

async function atomicWriteJson(filePath: string, payload: unknown): Promise<void> {
  await ensureDataFiles();
  const tmpFile = `${filePath}.${crypto.randomUUID().slice(0, 6)}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tmpFile, filePath);
}

async function readEntries(): Promise<ScheduleEntry[]> {
  await ensureDataFiles();
  const parsed = JSON.parse(await fs.readFile(DATA_FILE, 'utf-8'));
  return Array.isArray(parsed) ? parsed : [];
}

async function writeEntries(entries: ScheduleEntry[]): Promise<void> {
  await atomicWriteJson(DATA_FILE, entries);
}

async function readAutoSaveMeta(): Promise<AutoSaveMeta | null> {
  await ensureDataFiles();
  try {
    const parsed = JSON.parse(await fs.readFile(AUTOSAVE_META_FILE, 'utf-8'));
    return parsed && typeof parsed.lastSavedAt === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

async function writeAutoSaveMeta(meta: AutoSaveMeta): Promise<void> {
  await atomicWriteJson(AUTOSAVE_META_FILE, meta);
}

function buildAutoSaveMetaRecord(
  actor: PublicUser,
  entryCount: number,
  source: AutoSaveSource = 'manual',
): AutoSaveMeta {
  return {
    lastSavedAt: new Date().toISOString(),
    source,
    savedByEmail: actor.email,
    savedByName: actor.name,
    entryCount,
  };
}

async function readUsers(): Promise<StoredUser[]> {
  await ensureDataFiles();
  const parsed = JSON.parse(await fs.readFile(USERS_FILE, 'utf-8'));
  return Array.isArray(parsed) ? parsed : [];
}

async function writeUsers(users: StoredUser[]): Promise<void> {
  await atomicWriteJson(USERS_FILE, users);
}

async function readResetTokens(): Promise<StoredResetToken[]> {
  await ensureDataFiles();
  const parsed = JSON.parse(await fs.readFile(RESET_TOKENS_FILE, 'utf-8'));
  return Array.isArray(parsed) ? parsed : [];
}

async function writeResetTokens(tokens: StoredResetToken[]): Promise<void> {
  const now = Date.now();
  const active = tokens.filter(
    (t) => (!t.used && t.expiresAt > now) || now - t.expiresAt < 3600000,
  );
  await atomicWriteJson(RESET_TOKENS_FILE, active);
}

async function readActivityLogs(): Promise<ActivityLogRecord[]> {
  await ensureDataFiles();
  const parsed = JSON.parse(await fs.readFile(ACTIVITY_LOGS_FILE, 'utf-8'));
  return Array.isArray(parsed) ? parsed : [];
}

async function recordActivity(input: {
  category: ActivityCategory;
  action: ActivityAction;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  targetProfile?: string;
  summary: string;
}): Promise<ActivityLogRecord> {
  const existing = await readActivityLogs();
  const record: ActivityLogRecord = {
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...input,
  };
  await atomicWriteJson(ACTIVITY_LOGS_FILE, [record, ...existing].slice(0, 500));
  return record;
}

async function readChatHistory(): Promise<ChatMessageRecord[]> {
  await ensureDataFiles();
  const parsed = JSON.parse(await fs.readFile(CHAT_HISTORY_FILE, 'utf-8'));
  return Array.isArray(parsed) ? parsed : [];
}

async function writeChatHistory(messages: ChatMessageRecord[]): Promise<void> {
  await atomicWriteJson(CHAT_HISTORY_FILE, messages.slice(-400));
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Vercel Environment Variables.');
  }
  return new GoogleGenAI({ apiKey });
}

function getAdminEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function buildTimetablePayload(
  entries: ScheduleEntry[],
  autoSaveMeta: AutoSaveMeta | null = null,
) {
  const clashes = detectClashes(entries);
  const analytics = computeAnalytics(entries, DEMO_ROOMS, DEMO_FACULTY);
  const facultySet = new Set<string>(DEMO_FACULTY);
  const roomSet = new Set<string>(DEMO_ROOMS);
  const batchSet = new Set<string>(DEMO_BATCHES);

  for (const entry of entries) {
    if (entry.faculty.trim()) facultySet.add(entry.faculty.trim());
    if (entry.room.trim()) roomSet.add(entry.room.trim());
    if (entry.batch.trim()) batchSet.add(entry.batch.trim());
  }

  return {
    entries,
    clashes,
    summary: analytics.summary,
    facultyWorkload: analytics.facultyWorkload,
    roomUtilization: analytics.roomUtilization,
    options: {
      faculty: Array.from(facultySet).sort(),
      rooms: Array.from(roomSet).sort(),
      batches: Array.from(batchSet).sort(),
      days: DAYS_OF_WEEK,
    },
    lastSavedAt: autoSaveMeta?.lastSavedAt ?? null,
    autoSaveMeta,
  };
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const payload = verifySessionToken(
    header.slice('Bearer '.length).trim(),
    SESSION_SECRET,
  );
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = {
    id: payload.sub,
    name: payload.name,
    email: payload.email,
    role: payload.role,
    ...(payload.facultyName ? { facultyName: payload.facultyName } : {}),
    ...(payload.batch ? { batch: payload.batch } : {}),
  };
  next();
}

function requireCoordinator(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({
      error: 'Only Academic Coordinators can modify schedules or apply optimizations.',
    });
    return;
  }
  next();
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// --- AUTH ROUTES ---
app.get('/api/auth/status', async (_req, res) => {
  try {
    const [users, entries] = await Promise.all([readUsers(), readEntries()]);
    const adminClaimed = users.some((u) => u.role === 'admin');
    const adminEnvConfigured = getAdminEnvPasscode().length > 0;
    const facultySet = new Set<string>(DEMO_FACULTY);
    const batchSet = new Set<string>(DEMO_BATCHES);
    for (const e of entries) {
      if (e.faculty.trim()) facultySet.add(e.faculty.trim());
      if (e.batch.trim()) batchSet.add(e.batch.trim());
    }
    res.json({
      adminClaimed,
      adminEnvConfigured,
      directoryOptions: {
        faculty: Array.from(facultySet).sort(),
        batches: Array.from(batchSet).sort(),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

app.post('/api/auth/claim-admin', async (req, res) => {
  try {
    if (getAdminEnvPasscode().length > 0) {
      res.status(403).json({ error: 'Use Coordinator Passcode sign-in.' });
      return;
    }
    const users = await readUsers();
    if (users.some((u) => u.role === 'admin')) {
      res.status(409).json({ error: 'Coordinator account already claimed.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const email = normalizeEmail(String(req.body?.email ?? ''));
    const password = String(req.body?.password ?? '');
    if (!name || !isValidEmail(email) || password.length < 8) {
      res.status(400).json({ error: 'Valid name, email, and 8+ char password required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role: 'admin',
      passwordHash: hashPassword(password),
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    await writeUsers([...users, adminUser]);
    await recordActivity({
      category: 'auth',
      action: 'COORDINATOR_SETUP',
      actorEmail: adminUser.email,
      actorName: adminUser.name,
      actorRole: 'admin',
      summary: `Coordinator account set up by ${adminUser.name}`,
    });
    const publicUser = sanitizeUser(adminUser);
    res.status(201).json({
      token: signSessionToken(publicUser, SESSION_SECRET),
      user: publicUser,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to set up Coordinator account.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const email = normalizeEmail(String(req.body?.email ?? ''));
    const password = String(req.body?.password ?? '');
    const role = req.body?.role;
    const facultyName = String(req.body?.facultyName ?? '').trim();
    const batch = String(req.body?.batch ?? '').trim();

    if ((role !== 'faculty' && role !== 'student') || !name || !isValidEmail(email) || password.length < 8) {
      res.status(400).json({ error: 'Please fill all required fields correctly (8+ char password).' });
      return;
    }
    const users = await readUsers();
    if (users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role,
      ...(role === 'faculty' ? { facultyName } : {}),
      ...(role === 'student' ? { batch } : {}),
      passwordHash: hashPassword(password),
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    await writeUsers([...users, newUser]);
    const publicUser = sanitizeUser(newUser);
    res.status(201).json({
      token: signSessionToken(publicUser, SESSION_SECRET),
      user: publicUser,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to create account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    if (req.body?.mode === 'passcode') {
      const expected = getAdminEnvPasscode();
      const provided = String(req.body?.passcode ?? '');
      if (!expected || !timingSafeSecretMatch(provided, expected)) {
        res.status(401).json({ error: 'Invalid Coordinator passcode.' });
        return;
      }
      const adminUser: PublicUser = {
        id: 'env-coordinator',
        name: 'Academic Coordinator',
        email: 'coordinator@college.local',
        role: 'admin',
      };
      res.json({
        token: signSessionToken(adminUser, SESSION_SECRET),
        user: adminUser,
      });
      return;
    }

    const email = normalizeEmail(String(req.body?.email ?? ''));
    const password = String(req.body?.password ?? '');
    const users = await readUsers();
    const matched = users.find((u) => u.email === email);
    if (!matched || !verifyPassword(password, matched.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const updatedUser = { ...matched, lastLoginAt: new Date().toISOString() };
    await writeUsers(users.map((u) => (u.id === matched.id ? updatedUser : u)));
    const publicUser = sanitizeUser(updatedUser);
    res.json({
      token: signSessionToken(publicUser, SESSION_SECRET),
      user: publicUser,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const email = normalizeEmail(String(req.body?.email ?? ''));
    const role = req.body?.role;
    const profileMatch = String(req.body?.profileMatch ?? '').trim();
    const users = await readUsers();
    const matched = users.find((u) => {
      if (u.email !== email || u.role !== role) return false;
      const storedProfile = role === 'faculty' ? (u.facultyName ?? '') : (u.batch ?? '');
      return storedProfile.trim().toLowerCase() === profileMatch.toLowerCase();
    });
    if (!matched) {
      res.json({ issued: false, message: 'If an account matches, a token was generated.', expiresInMinutes: 15 });
      return;
    }
    const { rawToken, tokenHash, expiresAt } = createResetTokenPayload();
    const existing = await readResetTokens();
    await writeResetTokens([
      ...existing.map((t) => (t.userId === matched.id ? { ...t, used: true } : t)),
      {
        id: `rst-${crypto.randomUUID().slice(0, 8)}`,
        userId: matched.id,
        email: matched.email,
        role,
        tokenHash,
        expiresAt,
        used: false,
        createdAt: new Date().toISOString(),
      },
    ]);
    res.json({
      issued: true,
      message: 'Verification token generated.',
      expiresInMinutes: 15,
      verificationToken: rawToken,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to initiate password reset.' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const token = String(req.body?.token ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    if (!token || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid token and 8+ char password required.' });
      return;
    }
    const tokens = await readResetTokens();
    const matchedToken = tokens.find((r) => verifyResetTokenRecord(token, r));
    if (!matchedToken) {
      res.status(400).json({ error: 'Invalid or expired token.' });
      return;
    }
    const users = await readUsers();
    const target = users.find((u) => u.id === matchedToken.userId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await Promise.all([
      writeUsers(users.map((u) => (u.id === target.id ? { ...u, passwordHash: hashPassword(newPassword) } : u))),
      writeResetTokens(tokens.map((t) => (t.id === matchedToken.id ? { ...t, used: true } : t))),
    ]);
    res.json({ email: target.email, message: 'Password reset successful.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json({ user: req.authUser });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to load account details.' });
  }
});

// --- TIMETABLE ROUTES ---
app.get('/api/timetable', requireAuth, async (_req, res) => {
  try {
    const [entries, meta] = await Promise.all([readEntries(), readAutoSaveMeta()]);
    res.json(buildTimetablePayload(entries, meta));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to load timetable data.' });
  }
});

app.post('/api/timetable/entries', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body ?? {};
    const candidate: Omit<ScheduleEntry, 'id'> = {
      subject: String(body.subject ?? '').trim(),
      faculty: String(body.faculty ?? '').trim(),
      room: String(body.room ?? '').trim(),
      batch: String(body.batch ?? '').trim(),
      day: body.day as DayOfWeek,
      startTime: normalizeTime(String(body.startTime ?? '')),
      endTime: normalizeTime(String(body.endTime ?? '')),
    };
    const err = validateScheduleEntry(candidate);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const entries = await readEntries();
    const newEntry: ScheduleEntry = { id: `cls-${crypto.randomUUID().slice(0, 8)}`, ...candidate };
    const updated = [...entries, newEntry];
    await writeEntries(updated);
    const meta = buildAutoSaveMetaRecord(req.authUser!, updated.length, 'manual');
    await writeAutoSaveMeta(meta);
    res.status(201).json({ created: newEntry, timetable: buildTimetablePayload(updated, meta) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to create schedule entry.' });
  }
});

app.put('/api/timetable/entries/:id', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const body = req.body ?? {};
    const candidate: Omit<ScheduleEntry, 'id'> = {
      subject: String(body.subject ?? '').trim(),
      faculty: String(body.faculty ?? '').trim(),
      room: String(body.room ?? '').trim(),
      batch: String(body.batch ?? '').trim(),
      day: body.day as DayOfWeek,
      startTime: normalizeTime(String(body.startTime ?? '')),
      endTime: normalizeTime(String(body.endTime ?? '')),
    };
    const err = validateScheduleEntry(candidate);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const entries = await readEntries();
    if (!entries.some((e) => e.id === id)) {
      res.status(404).json({ error: 'Schedule entry not found.' });
      return;
    }
    const updatedEntry: ScheduleEntry = { id, ...candidate };
    const updated = entries.map((e) => (e.id === id ? updatedEntry : e));
    await writeEntries(updated);
    const meta = buildAutoSaveMetaRecord(req.authUser!, updated.length, 'manual');
    await writeAutoSaveMeta(meta);
    res.json({ updated: updatedEntry, timetable: buildTimetablePayload(updated, meta) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to update schedule entry.' });
  }
});

app.delete('/api/timetable/entries/:id', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const entries = await readEntries();
    const updated = entries.filter((e) => e.id !== id);
    await writeEntries(updated);
    const meta = buildAutoSaveMetaRecord(req.authUser!, updated.length, 'manual');
    await writeAutoSaveMeta(meta);
    res.json({ deletedId: id, timetable: buildTimetablePayload(updated, meta) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to delete schedule entry.' });
  }
});

app.post('/api/timetable/import-csv', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = parseTimetableCsv(String(req.body?.csvText ?? ''));
    if (parsed.entries.length === 0) {
      res.status(400).json({ error: parsed.errors[0] ?? 'No valid rows found.', errors: parsed.errors });
      return;
    }
    const existing = req.body?.mode === 'replace' ? [] : await readEntries();
    const imported: ScheduleEntry[] = parsed.entries.map((row) => ({
      id: `cls-${crypto.randomUUID().slice(0, 8)}`,
      ...row,
    }));
    const updated = [...existing, ...imported];
    await writeEntries(updated);
    const meta = buildAutoSaveMetaRecord(req.authUser!, updated.length, 'manual');
    await writeAutoSaveMeta(meta);
    res.status(201).json({ addedCount: imported.length, errors: parsed.errors, timetable: buildTimetablePayload(updated, meta) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to import CSV schedule.' });
  }
});

app.get('/api/timetable/suggestions/:entryId', requireAuth, requireCoordinator, async (req, res) => {
  try {
    const { entryId } = req.params;
    const entries = await readEntries();
    const target = entries.find((e) => e.id === entryId);
    if (!target) {
      res.status(404).json({ error: 'Target schedule entry not found.' });
      return;
    }
    res.json({ entry: target, suggestions: suggestAlternatives(entryId, entries, 3) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to generate schedule optimizations.' });
  }
});

app.post('/api/timetable/apply-fix', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    const entryId = String(req.body?.entryId ?? '');
    const entries = await readEntries();
    const target = entries.find((e) => e.id === entryId);
    if (!target) {
      res.status(404).json({ error: 'Schedule entry not found.' });
      return;
    }
    const patched: ScheduleEntry = {
      ...target,
      day: req.body?.day as DayOfWeek,
      startTime: normalizeTime(String(req.body?.startTime ?? '')),
      endTime: normalizeTime(String(req.body?.endTime ?? '')),
    };
    const updated = entries.map((e) => (e.id === entryId ? patched : e));
    await writeEntries(updated);
    const meta = buildAutoSaveMetaRecord(req.authUser!, updated.length, 'manual');
    await writeAutoSaveMeta(meta);
    res.json({ applied: patched, timetable: buildTimetablePayload(updated, meta) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to apply schedule fix.' });
  }
});

app.post('/api/timetable/reset-demo', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    await writeEntries(DEMO_SCHEDULE_ENTRIES);
    const meta = buildAutoSaveMetaRecord(req.authUser!, DEMO_SCHEDULE_ENTRIES.length, 'manual');
    await writeAutoSaveMeta(meta);
    res.json({ timetable: buildTimetablePayload(DEMO_SCHEDULE_ENTRIES, meta) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to reset demo data.' });
  }
});

app.post('/api/timetable/autosave', requireAuth, requireCoordinator, async (req: AuthenticatedRequest, res) => {
  try {
    const validation = validateAutoSavePayload(req.body?.entries);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const source: AutoSaveSource = req.body?.source === 'manual' ? 'manual' : 'periodic';
    await writeEntries(validation.entries);
    const meta = buildAutoSaveMetaRecord(req.authUser!, validation.entries.length, source);
    await writeAutoSaveMeta(meta);
    res.json({
      savedAt: meta.lastSavedAt,
      source,
      entryCount: validation.entries.length,
      timetable: buildTimetablePayload(validation.entries, meta),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to auto-save timetable snapshot.' });
  }
});

// --- RECORDS & AI ASSISTANT ROUTES ---
app.get('/api/records', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const authUser = req.authUser!;
    const [users, logs] = await Promise.all([readUsers(), readActivityLogs()]);
    const stats = {
      totalUsers: users.length,
      facultyCount: users.filter((u) => u.role === 'faculty').length,
      studentCount: users.filter((u) => u.role === 'student').length,
      coordinatorCount: users.filter((u) => u.role === 'admin').length,
      totalEvents: logs.length,
      chatQueriesCount: logs.filter((l) => l.action === 'AI_ASSISTANT_QUERY').length,
    };
    if (authUser.role === 'admin') {
      res.json({ scope: 'all', registeredUsers: users.map(sanitizeUser), activityLogs: logs, stats });
      return;
    }
    res.json({
      scope: 'personal',
      registeredUsers: users.filter((u) => u.id === authUser.id).map(sanitizeUser),
      activityLogs: logs.filter((l) => l.actorEmail.toLowerCase() === authUser.email.toLowerCase()),
      stats,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to load backend records.' });
  }
});

app.get('/api/assistant/history', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const [allMessages, entries] = await Promise.all([readChatHistory(), readEntries()]);
    const clashes = detectClashes(entries);
    res.json({
      messages: allMessages.filter((m) => m.userId === req.authUser!.id),
      suggestedActions: computeRecommendedFixes(clashes, entries),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to load AI assistant history.' });
  }
});

app.post('/api/assistant/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const authUser = req.authUser!;
    const messageText = String(req.body?.message ?? '').trim();
    if (!messageText) {
      res.status(400).json({ error: 'Please enter a timetable question.' });
      return;
    }
    const ai = getGeminiClient();
    const [entries, allMessages] = await Promise.all([readEntries(), readChatHistory()]);
    const clashes = detectClashes(entries);
    const analytics = computeAnalytics(entries, DEMO_ROOMS, DEMO_FACULTY);
    const verifiedFixes = computeRecommendedFixes(clashes, entries);
    const systemInstruction = buildAssistantSystemInstruction(
      authUser,
      entries,
      clashes,
      analytics,
      verifiedFixes,
    );
    const priorTurns = allMessages
      .filter((m) => m.userId === authUser.id)
      .slice(-8)
      .map((m) => ({
        role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts: [{ text: m.text }],
      }));
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [...priorTurns, { role: 'user', parts: [{ text: messageText }] }],
      config: { systemInstruction },
    });
    const replyText = (response.text ?? '').trim();
    const relevantFixes = pickRelevantFixesForConversation(messageText, replyText, verifiedFixes);
    const userMessage: ChatMessageRecord = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      userId: authUser.id,
      role: 'user',
      text: messageText,
      timestamp: new Date().toISOString(),
    };
    const assistantMessage: ChatMessageRecord = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      userId: authUser.id,
      role: 'assistant',
      text: replyText,
      timestamp: new Date().toISOString(),
      ...(relevantFixes.length > 0 ? { recommendedFixes: relevantFixes } : {}),
    };
    await writeChatHistory([...allMessages, userMessage, assistantMessage]);
    res.json({ userMessage, assistantMessage, activeClashes: clashes.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to reach AI Timetable Assistant.',
    });
  }
});

app.delete('/api/assistant/history', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const allMessages = await readChatHistory();
    await writeChatHistory(allMessages.filter((m) => m.userId !== req.authUser!.id));
    res.json({ cleared: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to clear AI assistant history.' });
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use(
  (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ): void => {
    if (res.headersSent) {
      return;
    }

    const statusCode =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof err.status === 'number' &&
      err.status >= 400 &&
      err.status < 600
        ? err.status
        : 500;
    if (statusCode >= 500) {
      console.error(err);
    }
    res.status(statusCode).json({
      error:
        statusCode === 400
          ? 'Invalid request body.'
          : 'Internal server error.',
    });
  },
);

export default app;
