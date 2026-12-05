import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  buildAssistantSystemInstruction,
  computeRecommendedFixes,
  pickRelevantFixesForConversation,
  type ActivityAction,
  type ActivityCategory,
  type ActivityLogRecord,
  type ChatMessageRecord,
} from './src/shared/assistantContext.ts';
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
} from './src/shared/authUtils.ts';
import {
  validateAutoSavePayload,
  type AutoSaveMeta,
  type AutoSaveSource,
} from './src/shared/autoSaveUtils.ts';
import { parseTimetableCsv } from './src/shared/csvUtils.ts';
import {
  DEMO_BATCHES,
  DEMO_FACULTY,
  DEMO_ROOMS,
  DEMO_SCHEDULE_ENTRIES,
} from './src/shared/demoData.ts';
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
} from './src/shared/timetableEngine.ts';

// Load variables from a local .env file (if present) before reading any config.
dotenv.config({ quiet: true });

const PORT = Number(process.env.PORT) || 3000;
// Bind to localhost only by default so the app is not reachable from other
// devices on your network. Set HOST=0.0.0.0 in .env to expose it deliberately.
const HOST = (process.env.HOST ?? '').trim() || '127.0.0.1';
// `npm start` passes --production to serve the built files from dist/.
// `npm run dev` (no flag) runs the Vite dev server with hot reload.
const IS_PRODUCTION =
  process.argv.includes('--production') || process.env.NODE_ENV === 'production';
const GEMINI_MODEL = (process.env.GEMINI_MODEL ?? '').trim() || 'gemini-4-hydrogen';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'timetable.json');
const AUTOSAVE_META_FILE = path.join(DATA_DIR, 'timetable-autosave-meta.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const RESET_TOKENS_FILE = path.join(DATA_DIR, 'reset-tokens.json');
const ACTIVITY_LOGS_FILE = path.join(DATA_DIR, 'activity-logs.json');
const CHAT_HISTORY_FILE = path.join(DATA_DIR, 'chat-history.json');

/**
 * Session signing key. Uses SESSION_SECRET from the environment when set;
 * otherwise generates a random key once and keeps it in data/.session-secret
 * so logins survive a server restart.
 */
function loadSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET ?? '').trim();
  if (fromEnv) return fromEnv;
  const secretFile = path.join(DATA_DIR, '.session-secret');
  try {
    const existing = fsSync.readFileSync(secretFile, 'utf-8').trim();
    if (existing) return existing;
  } catch {
    // No saved secret yet; create one below.
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fsSync.mkdirSync(DATA_DIR, { recursive: true });
    fsSync.writeFileSync(secretFile, generated, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // Read-only disk: fall back to an in-memory secret for this run.
  }
  return generated;
}

const SESSION_SECRET = loadSessionSecret();

// In-memory rate limit tracker for password reset attempts
const resetAttemptTracker = new Map<string, { count: number; resetAt: number }>();

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
}

/**
 * Ensures local JSON files exist (timetable seeded with CSE 3rd Sem demo,
 * users and reset-tokens initialized empty).
 */
async function ensureDataFiles(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(
      DATA_FILE,
      JSON.stringify(DEMO_SCHEDULE_ENTRIES, null, 2),
      'utf-8',
    );
  }
  try {
    await fs.access(USERS_FILE);
  } catch {
    await fs.writeFile(USERS_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
  try {
    await fs.access(RESET_TOKENS_FILE);
  } catch {
    await fs.writeFile(RESET_TOKENS_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
  try {
    await fs.access(ACTIVITY_LOGS_FILE);
  } catch {
    await fs.writeFile(ACTIVITY_LOGS_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
  try {
    await fs.access(CHAT_HISTORY_FILE);
  } catch {
    await fs.writeFile(CHAT_HISTORY_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
  try {
    await fs.access(AUTOSAVE_META_FILE);
  } catch {
    await fs.writeFile(AUTOSAVE_META_FILE, JSON.stringify(null, null, 2), 'utf-8');
  }
}

async function atomicWriteJson(filePath: string, payload: unknown): Promise<void> {
  await ensureDataFiles();
  const tmpFile = `${filePath}.${process.pid}.${crypto.randomUUID().slice(0, 6)}.tmp`;
  try {
    await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
    await fs.rename(tmpFile, filePath);
  } catch (err) {
    try {
      await fs.unlink(tmpFile);
    } catch {
      // Ignore cleanup failure
    }
    throw err;
  }
}

async function readEntries(): Promise<ScheduleEntry[]> {
  await ensureDataFiles();
  const raw = await fs.readFile(DATA_FILE, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed;
}

async function writeEntries(entries: ScheduleEntry[]): Promise<void> {
  await atomicWriteJson(DATA_FILE, entries);
}

async function readAutoSaveMeta(): Promise<AutoSaveMeta | null> {
  await ensureDataFiles();
  try {
    const raw = await fs.readFile(AUTOSAVE_META_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.lastSavedAt === 'string'
    ) {
      return parsed as AutoSaveMeta;
    }
    return null;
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
  const raw = await fs.readFile(USERS_FILE, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed;
}

async function writeUsers(users: StoredUser[]): Promise<void> {
  await ensureDataFiles();
  await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
}

async function readResetTokens(): Promise<StoredResetToken[]> {
  await ensureDataFiles();
  const raw = await fs.readFile(RESET_TOKENS_FILE, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed;
}

async function writeResetTokens(tokens: StoredResetToken[]): Promise<void> {
  await ensureDataFiles();
  // Prune expired or already-used tokens older than 1 hour to keep file tidy
  const now = Date.now();
  const active = tokens.filter(
    (t) => (!t.used && t.expiresAt > now) || now - t.expiresAt < 3600000,
  );
  await fs.writeFile(
    RESET_TOKENS_FILE,
    JSON.stringify(active, null, 2),
    'utf-8',
  );
}

async function readActivityLogs(): Promise<ActivityLogRecord[]> {
  await ensureDataFiles();
  const raw = await fs.readFile(ACTIVITY_LOGS_FILE, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed;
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
  // Keep latest 500 audit records in JSON store
  const updated = [record, ...existing].slice(0, 500);
  await fs.writeFile(
    ACTIVITY_LOGS_FILE,
    JSON.stringify(updated, null, 2),
    'utf-8',
  );
  return record;
}

async function readChatHistory(): Promise<ChatMessageRecord[]> {
  await ensureDataFiles();
  const raw = await fs.readFile(CHAT_HISTORY_FILE, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed;
}

async function writeChatHistory(messages: ChatMessageRecord[]): Promise<void> {
  await ensureDataFiles();
  // Retain up to 400 recent messages across sessions
  const trimmed = messages.slice(-400);
  await fs.writeFile(
    CHAT_HISTORY_FILE,
    JSON.stringify(trimmed, null, 2),
    'utf-8',
  );
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  // Treat the placeholder from .env.example as "not configured".
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key to the .env file and restart the server.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getAdminEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

/**
 * Builds the complete hydrated timetable payload including clashes,
 * summary KPIs, faculty workload, room utilization, and filter options.
 */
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

/**
 * Express middleware enforcing a valid Bearer session token.
 */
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

  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token, SESSION_SECRET);
  if (!payload) {
    res
      .status(401)
      .json({ error: 'Session expired or invalid. Please sign in again.' });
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

/**
 * Express middleware restricting timetable edits and optimization mutations
 * strictly to Coordinator/Admin accounts.
 */
function requireCoordinator(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({
      error:
        'Only Academic Coordinators can modify schedules or apply optimizations.',
    });
    return;
  }
  next();
}

async function startServer() {
  await ensureDataFiles();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // -------------------------------------------------------------------------
  // Authentication & Account Routes (/api/auth/*)
  // -------------------------------------------------------------------------

  /**
   * GET /api/auth/status
   * Returns non-sensitive auth readiness (whether Coordinator is claimed/configured)
   * and available faculty/batch directory choices for sign-up forms.
   */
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
      console.error('Failed to read auth status:', err);
      res.status(500).json({ error: 'Unable to check authentication status.' });
    }
  });

  /**
   * POST /api/auth/claim-admin
   * One-time first-run Coordinator/Admin bootstrap route when ADMIN_PASSCODE
   * is not configured and no admin account has been claimed yet.
   */
  app.post('/api/auth/claim-admin', async (req, res) => {
    try {
      if (getAdminEnvPasscode().length > 0) {
        res.status(403).json({
          error:
            'Coordinator passcode is configured by environment secret. Use Coordinator Passcode sign-in.',
        });
        return;
      }

      const users = await readUsers();
      if (users.some((u) => u.role === 'admin')) {
        res.status(409).json({
          error:
            'Coordinator account has already been claimed. Please sign in with your credentials.',
        });
        return;
      }

      const name = String(req.body?.name ?? '').trim();
      const email = normalizeEmail(String(req.body?.email ?? ''));
      const password = String(req.body?.password ?? '');

      if (!name) {
        res.status(400).json({ error: 'Coordinator name is required.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res
          .status(400)
          .json({ error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (users.some((u) => u.email === email)) {
        res.status(409).json({ error: 'An account with this email exists.' });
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
        summary: `Coordinator account set up by ${adminUser.name} (${adminUser.email})`,
      });
      const publicUser = sanitizeUser(adminUser);
      const token = signSessionToken(publicUser, SESSION_SECRET);

      res.status(201).json({ token, user: publicUser });
    } catch (err) {
      console.error('Failed to claim coordinator account:', err);
      res.status(500).json({ error: 'Unable to set up Coordinator account.' });
    }
  });

  /**
   * POST /api/auth/register
   * Registers a Faculty or Student account with scrypt password hashing.
   */
  app.post('/api/auth/register', async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const email = normalizeEmail(String(req.body?.email ?? ''));
      const password = String(req.body?.password ?? '');
      const role = req.body?.role;
      const facultyName = String(req.body?.facultyName ?? '').trim();
      const batch = String(req.body?.batch ?? '').trim();

      if (role !== 'faculty' && role !== 'student') {
        res.status(400).json({
          error: 'Registration role must be either Faculty or Student.',
        });
        return;
      }
      if (!name) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res
          .status(400)
          .json({ error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (role === 'faculty' && !facultyName) {
        res.status(400).json({
          error: 'Please select or enter your Faculty Name as listed in the timetable.',
        });
        return;
      }
      if (role === 'student' && !batch) {
        res.status(400).json({
          error: 'Please select or enter your Student Batch / Section.',
        });
        return;
      }

      const users = await readUsers();
      if (users.some((u) => u.email === email)) {
        res
          .status(409)
          .json({ error: 'An account with this email already exists.' });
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
      await recordActivity({
        category: 'auth',
        action: role === 'faculty' ? 'FACULTY_SIGNUP' : 'STUDENT_SETUP',
        actorEmail: newUser.email,
        actorName: newUser.name,
        actorRole: role,
        targetProfile: role === 'faculty' ? facultyName : batch,
        summary:
          role === 'faculty'
            ? `New faculty signup: ${newUser.name} linked to "${facultyName}" (${newUser.email})`
            : `New student setup: ${newUser.name} linked to section "${batch}" (${newUser.email})`,
      });
      const publicUser = sanitizeUser(newUser);
      const token = signSessionToken(publicUser, SESSION_SECRET);

      res.status(201).json({ token, user: publicUser });
    } catch (err) {
      console.error('Failed to register account:', err);
      res.status(500).json({ error: 'Unable to create account.' });
    }
  });

  /**
   * POST /api/auth/login
   * Authenticates either via Coordinator Passcode (if ADMIN_PASSCODE is set)
   * or email + password against data/users.json.
   */
  app.post('/api/auth/login', async (req, res) => {
    try {
      const mode = req.body?.mode === 'passcode' ? 'passcode' : 'credentials';

      if (mode === 'passcode') {
        const expectedPasscode = getAdminEnvPasscode();
        const providedPasscode = String(req.body?.passcode ?? '');
        if (!expectedPasscode) {
          res.status(400).json({
            error: 'Coordinator passcode is not configured on the server.',
          });
          return;
        }
        if (!timingSafeSecretMatch(providedPasscode, expectedPasscode)) {
          res.status(401).json({ error: 'Invalid Coordinator passcode.' });
          return;
        }
        const adminUser: PublicUser = {
          id: 'env-coordinator',
          name: 'Academic Coordinator',
          email: 'coordinator@college.local',
          role: 'admin',
        };
        await recordActivity({
          category: 'auth',
          action: 'USER_SIGNIN',
          actorEmail: adminUser.email,
          actorName: adminUser.name,
          actorRole: 'admin',
          summary: 'Academic Coordinator signed in via environment passcode',
        });
        const token = signSessionToken(adminUser, SESSION_SECRET);
        res.json({ token, user: adminUser });
        return;
      }

      const email = normalizeEmail(String(req.body?.email ?? ''));
      const password = String(req.body?.password ?? '');

      if (!isValidEmail(email) || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const users = await readUsers();
      const matched = users.find((u) => u.email === email);
      if (!matched || !verifyPassword(password, matched.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      // Configured ADMIN_PASSCODE overrides fallback claimed admin credentials
      if (matched.role === 'admin' && getAdminEnvPasscode().length > 0) {
        res.status(403).json({
          error:
            'Coordinator passcode is enforced by server configuration. Sign in with the Coordinator Passcode.',
        });
        return;
      }

      const lastLoginAt = new Date().toISOString();
      const updatedUser: StoredUser = { ...matched, lastLoginAt };
      await writeUsers(
        users.map((u) => (u.id === matched.id ? updatedUser : u)),
      );
      await recordActivity({
        category: 'auth',
        action: 'USER_SIGNIN',
        actorEmail: updatedUser.email,
        actorName: updatedUser.name,
        actorRole: updatedUser.role,
        targetProfile: updatedUser.facultyName ?? updatedUser.batch,
        summary: `${updatedUser.name} (${updatedUser.role}) signed in`,
      });

      const publicUser = sanitizeUser(updatedUser);
      const token = signSessionToken(publicUser, SESSION_SECRET);
      res.json({ token, user: publicUser });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  /**
   * POST /api/auth/forgot-password
   * Issues a single-use, 15-minute SHA-256-hashed verification token for a
   * matching Faculty or Student account (verifying email, role, and profile binding).
   */
  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const email = normalizeEmail(String(req.body?.email ?? ''));
      const role = req.body?.role;
      const profileMatch = String(req.body?.profileMatch ?? '').trim();

      if (role !== 'faculty' && role !== 'student') {
        res.status(400).json({
          error: 'Password reset is available for Faculty and Student accounts.',
        });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!profileMatch) {
        res.status(400).json({
          error:
            role === 'faculty'
              ? 'Please enter your Faculty Name to verify your account.'
              : 'Please enter your Student Batch / Section to verify your account.',
        });
        return;
      }

      const now = Date.now();
      const attemptKey = `req:${email}`;
      const tracker = resetAttemptTracker.get(attemptKey);
      if (tracker && tracker.resetAt > now && tracker.count >= 5) {
        res.status(429).json({
          error: 'Too many reset requests. Please wait 15 minutes and try again.',
        });
        return;
      }
      resetAttemptTracker.set(attemptKey, {
        count: tracker && tracker.resetAt > now ? tracker.count + 1 : 1,
        resetAt: tracker && tracker.resetAt > now ? tracker.resetAt : now + 15 * 60 * 1000,
      });

      const users = await readUsers();
      const matched = users.find((u) => {
        if (u.email !== email || u.role !== role) return false;
        const storedProfile =
          role === 'faculty' ? (u.facultyName ?? '') : (u.batch ?? '');
        return storedProfile.trim().toLowerCase() === profileMatch.toLowerCase();
      });

      if (!matched) {
        // Uniform non-enumerating response when no matching account exists
        res.json({
          issued: false,
          message:
            'If an account matches that email, role, and profile, a verification token has been generated.',
          expiresInMinutes: 15,
        });
        return;
      }

      const { rawToken, tokenHash, expiresAt } = createResetTokenPayload();
      const existingTokens = await readResetTokens();
      // Invalidate prior unused tokens for this user
      const updatedTokens = existingTokens.map((t) =>
        t.userId === matched.id ? { ...t, used: true } : t,
      );
      const newRecord: StoredResetToken = {
        id: `rst-${crypto.randomUUID().slice(0, 8)}`,
        userId: matched.id,
        email: matched.email,
        role,
        tokenHash,
        expiresAt,
        used: false,
        createdAt: new Date().toISOString(),
      };
      await writeResetTokens([...updatedTokens, newRecord]);
      await recordActivity({
        category: 'auth',
        action: 'PASSWORD_RESET_REQUESTED',
        actorEmail: matched.email,
        actorName: matched.name,
        actorRole: role,
        targetProfile: profileMatch,
        summary: `Password reset token generated for ${matched.name} (${role})`,
      });

      const smtpConfigured = Boolean(process.env.SMTP_HOST?.trim());
      res.json({
        issued: true,
        message:
          'Verification token generated. Enter the token below within 15 minutes to reset your password.',
        expiresInMinutes: 15,
        // Provide preview delivery only when external SMTP is not configured
        ...(smtpConfigured ? {} : { verificationToken: rawToken }),
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res
        .status(500)
        .json({ error: 'Unable to initiate password reset right now.' });
    }
  });

  /**
   * POST /api/auth/reset-password
   * Verifies the single-use reset token (SHA-256 constant-time check) and
   * updates the user's scrypt password hash in data/users.json.
   */
  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const token = String(req.body?.token ?? '').trim();
      const newPassword = String(req.body?.newPassword ?? '');

      if (!token) {
        res.status(400).json({ error: 'Verification token is required.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({
          error: 'New password must be at least 8 characters long.',
        });
        return;
      }

      const now = Date.now();
      const verifyKey = `verify:${req.ip ?? 'client'}`;
      const tracker = resetAttemptTracker.get(verifyKey);
      if (tracker && tracker.resetAt > now && tracker.count >= 10) {
        res.status(429).json({
          error: 'Too many failed token attempts. Please wait and try again.',
        });
        return;
      }

      const tokens = await readResetTokens();
      const matchedToken = tokens.find((record) =>
        verifyResetTokenRecord(token, record),
      );

      if (!matchedToken) {
        resetAttemptTracker.set(verifyKey, {
          count: tracker && tracker.resetAt > now ? tracker.count + 1 : 1,
          resetAt: tracker && tracker.resetAt > now ? tracker.resetAt : now + 15 * 60 * 1000,
        });
        res.status(400).json({
          error: 'Invalid, expired, or already-used verification token.',
        });
        return;
      }

      const users = await readUsers();
      const targetUser = users.find((u) => u.id === matchedToken.userId);
      if (!targetUser) {
        res.status(404).json({ error: 'Associated user account not found.' });
        return;
      }

      const updatedUsers = users.map((u) =>
        u.id === targetUser.id
          ? { ...u, passwordHash: hashPassword(newPassword) }
          : u,
      );
      const updatedTokens = tokens.map((t) =>
        t.id === matchedToken.id ? { ...t, used: true } : t,
      );

      await Promise.all([
        writeUsers(updatedUsers),
        writeResetTokens(updatedTokens),
      ]);
      await recordActivity({
        category: 'auth',
        action: 'PASSWORD_RESET_COMPLETED',
        actorEmail: targetUser.email,
        actorName: targetUser.name,
        actorRole: targetUser.role,
        targetProfile: targetUser.facultyName ?? targetUser.batch,
        summary: `Password reset verified and completed for ${targetUser.name}`,
      });

      res.json({
        email: targetUser.email,
        message: 'Password has been reset. You can now sign in.',
      });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Unable to reset password right now.' });
    }
  });

  /**
   * GET /api/auth/me
   * Returns the authenticated user profile from the verified Bearer session token.
   */
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // -------------------------------------------------------------------------
  // Protected Timetable API Routes (/api/timetable/*)
  // -------------------------------------------------------------------------

  /**
   * GET /api/timetable
   * Accessible to any authenticated Coordinator, Faculty, or Student user.
   */
  app.get('/api/timetable', requireAuth, async (_req, res) => {
    try {
      const [entries, meta] = await Promise.all([
        readEntries(),
        readAutoSaveMeta(),
      ]);
      res.json(buildTimetablePayload(entries, meta));
    } catch (err) {
      console.error('Failed to read timetable:', err);
      res.status(500).json({ error: 'Unable to load timetable data.' });
    }
  });

  /**
   * POST /api/timetable/entries
   * Coordinator-only: Validates and adds a new class entry.
   */
  app.post(
    '/api/timetable/entries',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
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

        const validationError = validateScheduleEntry(candidate);
        if (validationError) {
          res.status(400).json({ error: validationError });
          return;
        }

        const entries = await readEntries();
        const newEntry: ScheduleEntry = {
          id: `cls-${crypto.randomUUID().slice(0, 8)}`,
          ...candidate,
        };
        const updated = [...entries, newEntry];
        await writeEntries(updated);
        const actor = (req as AuthenticatedRequest).authUser!;
        const meta = buildAutoSaveMetaRecord(actor, updated.length, 'manual');
        await writeAutoSaveMeta(meta);
        await recordActivity({
          category: 'timetable',
          action: 'CLASS_CREATED',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          targetProfile: newEntry.batch,
          summary: `Added "${newEntry.subject}" (${newEntry.batch}, ${newEntry.faculty}, ${newEntry.room}) on ${newEntry.day} ${formatTime12h(newEntry.startTime)}–${formatTime12h(newEntry.endTime)}`,
        });

        res.status(201).json({
          created: newEntry,
          timetable: buildTimetablePayload(updated, meta),
        });
      } catch (err) {
        console.error('Failed to create entry:', err);
        res.status(500).json({ error: 'Unable to create schedule entry.' });
      }
    },
  );

  /**
   * PUT /api/timetable/entries/:id
   * Coordinator-only: Validates and updates an existing class entry.
   */
  app.put(
    '/api/timetable/entries/:id',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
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

        const validationError = validateScheduleEntry(candidate);
        if (validationError) {
          res.status(400).json({ error: validationError });
          return;
        }

        const entries = await readEntries();
        const index = entries.findIndex((e) => e.id === id);
        if (index === -1) {
          res.status(404).json({ error: 'Schedule entry not found.' });
          return;
        }

        const updatedEntry: ScheduleEntry = { id, ...candidate };
        const updated = entries.map((e) => (e.id === id ? updatedEntry : e));
        await writeEntries(updated);
        const actor = (req as AuthenticatedRequest).authUser!;
        const meta = buildAutoSaveMetaRecord(actor, updated.length, 'manual');
        await writeAutoSaveMeta(meta);
        await recordActivity({
          category: 'timetable',
          action: 'CLASS_UPDATED',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          targetProfile: updatedEntry.batch,
          summary: `Updated "${updatedEntry.subject}" (${updatedEntry.batch}, ${updatedEntry.room}) -> ${updatedEntry.day} ${formatTime12h(updatedEntry.startTime)}–${formatTime12h(updatedEntry.endTime)}`,
        });

        res.json({
          updated: updatedEntry,
          timetable: buildTimetablePayload(updated, meta),
        });
      } catch (err) {
        console.error('Failed to update entry:', err);
        res.status(500).json({ error: 'Unable to update schedule entry.' });
      }
    },
  );

  /**
   * DELETE /api/timetable/entries/:id
   * Coordinator-only: Removes an entry from the schedule.
   */
  app.delete(
    '/api/timetable/entries/:id',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
      try {
        const { id } = req.params;
        const entries = await readEntries();
        const target = entries.find((e) => e.id === id);
        if (!target) {
          res.status(404).json({ error: 'Schedule entry not found.' });
          return;
        }

        const updated = entries.filter((e) => e.id !== id);
        await writeEntries(updated);
        const actor = (req as AuthenticatedRequest).authUser!;
        const meta = buildAutoSaveMetaRecord(actor, updated.length, 'manual');
        await writeAutoSaveMeta(meta);
        await recordActivity({
          category: 'timetable',
          action: 'CLASS_DELETED',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          targetProfile: target.batch,
          summary: `Deleted "${target.subject}" (${target.batch}, ${target.day} ${formatTime12h(target.startTime)})`,
        });

        res.json({
          deletedId: id,
          timetable: buildTimetablePayload(updated, meta),
        });
      } catch (err) {
        console.error('Failed to delete entry:', err);
        res.status(500).json({ error: 'Unable to delete schedule entry.' });
      }
    },
  );

  /**
   * POST /api/timetable/import-csv
   * Coordinator-only: Bulk-imports schedule rows from CSV text.
   */
  app.post(
    '/api/timetable/import-csv',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
      try {
        const csvText = String(req.body?.csvText ?? '');
        const mode = req.body?.mode === 'replace' ? 'replace' : 'append';

        const parsed = parseTimetableCsv(csvText);
        if (parsed.entries.length === 0) {
          res.status(400).json({
            error:
              parsed.errors[0] ??
              'No valid schedule rows found in the CSV file.',
            errors: parsed.errors,
          });
          return;
        }

        const existing = mode === 'replace' ? [] : await readEntries();
        const imported: ScheduleEntry[] = parsed.entries.map((row) => ({
          id: `cls-${crypto.randomUUID().slice(0, 8)}`,
          ...row,
        }));
        const updated = [...existing, ...imported];
        await writeEntries(updated);
        const actor = (req as AuthenticatedRequest).authUser!;
        const meta = buildAutoSaveMetaRecord(actor, updated.length, 'manual');
        await writeAutoSaveMeta(meta);
        await recordActivity({
          category: 'timetable',
          action: 'CSV_IMPORTED',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          summary: `Bulk CSV import (${mode}): added ${imported.length} class entries (${parsed.errors.length} skipped)`,
        });

        res.status(201).json({
          addedCount: imported.length,
          errors: parsed.errors,
          timetable: buildTimetablePayload(updated, meta),
        });
      } catch (err) {
        console.error('Failed to import CSV:', err);
        res.status(500).json({ error: 'Unable to import CSV schedule.' });
      }
    },
  );

  /**
   * GET /api/timetable/suggestions/:entryId
   * Coordinator-only: Computes top 3 conflict-free alternative slots.
   */
  app.get(
    '/api/timetable/suggestions/:entryId',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
      try {
        const { entryId } = req.params;
        const entries = await readEntries();
        const target = entries.find((e) => e.id === entryId);
        if (!target) {
          res.status(404).json({ error: 'Target schedule entry not found.' });
          return;
        }

        const suggestions = suggestAlternatives(entryId, entries, 3);
        res.json({ entry: target, suggestions });
      } catch (err) {
        console.error('Failed to compute suggestions:', err);
        res
          .status(500)
          .json({ error: 'Unable to generate schedule optimizations.' });
      }
    },
  );

  /**
   * POST /api/timetable/apply-fix
   * Coordinator-only: Applies a selected conflict-free slot in one click.
   */
  app.post(
    '/api/timetable/apply-fix',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
      try {
        const entryId = String(req.body?.entryId ?? '');
        const day = req.body?.day as DayOfWeek;
        const startTime = normalizeTime(String(req.body?.startTime ?? ''));
        const endTime = normalizeTime(String(req.body?.endTime ?? ''));

        const entries = await readEntries();
        const target = entries.find((e) => e.id === entryId);
        if (!target) {
          res.status(404).json({ error: 'Schedule entry not found.' });
          return;
        }

        const patched: ScheduleEntry = {
          ...target,
          day,
          startTime,
          endTime,
        };
        const validationError = validateScheduleEntry(patched);
        if (validationError) {
          res.status(400).json({ error: validationError });
          return;
        }

        const updated = entries.map((e) => (e.id === entryId ? patched : e));
        await writeEntries(updated);
        const actor = (req as AuthenticatedRequest).authUser!;
        const meta = buildAutoSaveMetaRecord(actor, updated.length, 'manual');
        await writeAutoSaveMeta(meta);
        const payload = buildTimetablePayload(updated, meta);
        await recordActivity({
          category: 'timetable',
          action: 'CLASH_AUTO_OPTIMIZED',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          targetProfile: patched.batch,
          summary: `Auto-optimized "${patched.subject}" (${patched.batch}) from ${target.day} ${formatTime12h(target.startTime)} to ${patched.day} ${formatTime12h(patched.startTime)}. Active clashes remaining: ${payload.summary.activeClashes}`,
        });

        res.json({
          applied: patched,
          timetable: payload,
        });
      } catch (err) {
        console.error('Failed to apply optimization fix:', err);
        res.status(500).json({ error: 'Unable to apply schedule fix.' });
      }
    },
  );

  /**
   * POST /api/timetable/reset-demo
   * Coordinator-only: Restores the CSE 3rd Sem demo dataset.
   */
  app.post(
    '/api/timetable/reset-demo',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
      try {
        await writeEntries(DEMO_SCHEDULE_ENTRIES);
        const actor = (req as AuthenticatedRequest).authUser!;
        const meta = buildAutoSaveMetaRecord(
          actor,
          DEMO_SCHEDULE_ENTRIES.length,
          'manual',
        );
        await writeAutoSaveMeta(meta);
        await recordActivity({
          category: 'timetable',
          action: 'DEMO_RESET',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          summary: 'Restored CSE 3rd Sem demo dataset with 3 intentional clashes',
        });
        res.json({
          timetable: buildTimetablePayload(DEMO_SCHEDULE_ENTRIES, meta),
        });
      } catch (err) {
        console.error('Failed to reset demo dataset:', err);
        res.status(500).json({ error: 'Unable to reset demo data.' });
      }
    },
  );

  /**
   * POST /api/timetable/autosave
   * Coordinator-only: Atomically persists a validated timetable snapshot every
   * 5 minutes (or on manual checkpoint) and updates checkpoint metadata.
   */
  app.post(
    '/api/timetable/autosave',
    requireAuth,
    requireCoordinator,
    async (req, res) => {
      try {
        const validation = validateAutoSavePayload(req.body?.entries);
        if (!validation.valid) {
          res.status(400).json({ error: validation.error });
          return;
        }

        const source: AutoSaveSource =
          req.body?.source === 'manual' ? 'manual' : 'periodic';
        const actor = (req as AuthenticatedRequest).authUser!;

        await writeEntries(validation.entries);
        const meta = buildAutoSaveMetaRecord(
          actor,
          validation.entries.length,
          source,
        );
        await writeAutoSaveMeta(meta);

        await recordActivity({
          category: 'timetable',
          action: 'TIMETABLE_AUTOSAVED',
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: actor.role,
          summary:
            source === 'periodic'
              ? `Periodic 5-minute auto-save persisted ${validation.entries.length} schedule entries`
              : `Manual checkpoint save persisted ${validation.entries.length} schedule entries`,
        });

        res.json({
          savedAt: meta.lastSavedAt,
          source,
          entryCount: validation.entries.length,
          timetable: buildTimetablePayload(validation.entries, meta),
        });
      } catch (err) {
        console.error('Failed to auto-save timetable:', err);
        res.status(500).json({ error: 'Unable to auto-save timetable snapshot.' });
      }
    },
  );

  // -------------------------------------------------------------------------
  // Backend Records & Audit Trail API (/api/records)
  // -------------------------------------------------------------------------

  /**
   * GET /api/records
   * Coordinators receive the full directory of registered faculty/students
   * plus all backend activity logs. Faculty/Students receive their personal
   * account activity and directory counts without exposing other users' PII.
   */
  app.get(
    '/api/records',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const [users, logs] = await Promise.all([
          readUsers(),
          readActivityLogs(),
        ]);

        const stats = {
          totalUsers: users.length,
          facultyCount: users.filter((u) => u.role === 'faculty').length,
          studentCount: users.filter((u) => u.role === 'student').length,
          coordinatorCount: users.filter((u) => u.role === 'admin').length,
          totalEvents: logs.length,
          chatQueriesCount: logs.filter(
            (l) => l.action === 'AI_ASSISTANT_QUERY',
          ).length,
        };

        if (authUser.role === 'admin') {
          const registeredUsers = [...users]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map(sanitizeUser);
          res.json({
            scope: 'all',
            registeredUsers,
            activityLogs: logs,
            stats,
          });
          return;
        }

        const personalUsers = users
          .filter((u) => u.id === authUser.id)
          .map(sanitizeUser);
        const personalLogs = logs.filter(
          (l) => l.actorEmail.toLowerCase() === authUser.email.toLowerCase(),
        );
        res.json({
          scope: 'personal',
          registeredUsers: personalUsers,
          activityLogs: personalLogs,
          stats,
        });
      } catch (err) {
        console.error('Failed to read backend records:', err);
        res
          .status(500)
          .json({ error: 'Unable to load backend records right now.' });
      }
    },
  );

  // -------------------------------------------------------------------------
  // Server-Side Gemini AI Timetable Assistant API (/api/assistant/*)
  // -------------------------------------------------------------------------

  /**
   * GET /api/assistant/history
   * Returns saved conversation turns for the authenticated user and
   * verified conflict-free fixes for any currently active clashes.
   */
  app.get(
    '/api/assistant/history',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const [allMessages, entries] = await Promise.all([
          readChatHistory(),
          readEntries(),
        ]);
        const clashes = detectClashes(entries);
        const suggestedActions = computeRecommendedFixes(clashes, entries);
        const messages = allMessages.filter((m) => m.userId === authUser.id);
        res.json({ messages, suggestedActions });
      } catch (err) {
        console.error('Failed to load assistant history:', err);
        res
          .status(500)
          .json({ error: 'Unable to load AI assistant history.' });
      }
    },
  );

  /**
   * POST /api/assistant/chat
   * Grounds Gemini (gemini-4-hydrogen) on live timetable entries, active clashes,
   * faculty overload metrics, and verified conflict-free slots to diagnose
   * scheduling issues and propose actionable solutions.
   */
  app.post(
    '/api/assistant/chat',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const messageText = String(req.body?.message ?? '').trim();

        if (!messageText) {
          res.status(400).json({ error: 'Please enter a timetable question.' });
          return;
        }
        if (messageText.length > 1500) {
          res.status(400).json({
            error: 'Question is too long. Please keep it under 1,500 characters.',
          });
          return;
        }

        const ai = getGeminiClient();
        const [entries, allMessages] = await Promise.all([
          readEntries(),
          readChatHistory(),
        ]);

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
          model: GEMINI_MODEL,
          contents: [
            ...priorTurns,
            { role: 'user', parts: [{ text: messageText }] },
          ],
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const replyText = (response.text ?? '').trim();
        if (!replyText) {
          res.status(502).json({
            error: 'AI Assistant returned an empty response. Please try again.',
          });
          return;
        }

        const relevantFixes = pickRelevantFixesForConversation(
          messageText,
          replyText,
          verifiedFixes,
        );

        const nowIso = new Date().toISOString();
        const userMessage: ChatMessageRecord = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          userId: authUser.id,
          role: 'user',
          text: messageText,
          timestamp: nowIso,
        };
        const assistantMessage: ChatMessageRecord = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          userId: authUser.id,
          role: 'assistant',
          text: replyText,
          timestamp: new Date().toISOString(),
          ...(relevantFixes.length > 0
            ? { recommendedFixes: relevantFixes }
            : {}),
        };

        await writeChatHistory([...allMessages, userMessage, assistantMessage]);
        await recordActivity({
          category: 'assistant',
          action: 'AI_ASSISTANT_QUERY',
          actorEmail: authUser.email,
          actorName: authUser.name,
          actorRole: authUser.role,
          targetProfile: authUser.facultyName ?? authUser.batch,
          summary: `AI Assistant consulted (${authUser.role}): "${messageText.slice(0, 80)}${messageText.length > 80 ? '...' : ''}"`,
        });

        res.json({
          userMessage,
          assistantMessage,
          activeClashes: clashes.length,
        });
      } catch (err) {
        console.error('Gemini assistant error:', err);
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to reach AI Timetable Assistant.';
        const status =
          msg.includes('GEMINI_API_KEY') || msg.includes('API_KEY_INVALID')
            ? 500
            : 502;
        res.status(status).json({ error: msg });
      }
    },
  );

  /**
   * DELETE /api/assistant/history
   * Clears saved chat messages for the currently authenticated user.
   */
  app.delete(
    '/api/assistant/history',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const allMessages = await readChatHistory();
        const remaining = allMessages.filter((m) => m.userId !== authUser.id);
        await writeChatHistory(remaining);
        res.json({ cleared: true });
      } catch (err) {
        console.error('Failed to clear assistant history:', err);
        res
          .status(500)
          .json({ error: 'Unable to clear AI assistant history.' });
      }
    },
  );

  // -------------------------------------------------------------------------
  // Vite Dev Middleware / Production Static Assets
  // -------------------------------------------------------------------------
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fsSync.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error(
        'No production build found in dist/. Run "npm run build" first, or use "npm run dev".',
      );
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `Timetable Clash Detector (${IS_PRODUCTION ? 'production' : 'development'}) running at http://localhost:${PORT}`,
    );
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${PORT} is already in use. Close the other program using it, or set a different PORT in .env.`,
      );
    } else {
      console.error('Server error:', err);
    }
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
