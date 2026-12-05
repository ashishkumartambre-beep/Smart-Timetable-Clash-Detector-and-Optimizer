import crypto from 'node:crypto';

export type UserRole = 'admin' | 'faculty' | 'student';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** For faculty users, matches their faculty name in the schedule (e.g. "Dr. Ananya Rao") */
  facultyName?: string;
  /** For student users, matches their section/batch (e.g. "CSE-3A") */
  batch?: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  facultyName?: string;
  batch?: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface SessionTokenPayload {
  sub: string;
  role: UserRole;
  name: string;
  email: string;
  facultyName?: string;
  batch?: string;
  exp: number;
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Hashes a password with a per-user 16-byte random salt using Node's scrypt.
 * Format: "<saltHex>:<derivedKeyHex>"
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored "<saltHex>:<derivedKeyHex>" hash
 * using constant-time comparison.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const expectedBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

/**
 * Constant-time comparison of two secret strings (hashed to fixed 32-byte digests
 * so differing string lengths do not leak timing information).
 */
export function timingSafeSecretMatch(provided: string, expected: string): boolean {
  if (!expected) return false;
  const digestA = crypto.createHash('sha256').update(provided).digest();
  const digestB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Signs a session payload with HMAC-SHA256.
 */
export function signSessionToken(
  user: PublicUser,
  secret: string,
  ttlMs = TOKEN_TTL_MS,
): string {
  const payload: SessionTokenPayload = {
    sub: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    facultyName: user.facultyName,
    batch: user.batch,
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
    'base64url',
  );
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 signed session token and checks expiration.
 */
export function verifySessionToken(
  token: string,
  secret: string,
): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const bufProvided = Buffer.from(providedSig, 'utf-8');
  const bufExpected = Buffer.from(expectedSig, 'utf-8');
  if (bufProvided.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufProvided, bufExpected)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf-8'),
    ) as SessionTokenPayload;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    ...(user.facultyName ? { facultyName: user.facultyName } : {}),
    ...(user.batch ? { batch: user.batch } : {}),
    ...(user.createdAt ? { createdAt: user.createdAt } : {}),
    ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
  };
}

export interface StoredResetToken {
  id: string;
  userId: string;
  email: string;
  role: 'faculty' | 'student';
  tokenHash: string;
  expiresAt: number;
  used: boolean;
  createdAt: string;
}

const RESET_TOKEN_TTL_MS = 1000 * 60 * 15; // 15 minutes

export function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function createResetTokenPayload(ttlMs = RESET_TOKEN_TTL_MS): {
  rawToken: string;
  tokenHash: string;
  expiresAt: number;
} {
  const rawToken = crypto.randomBytes(24).toString('base64url');
  return {
    rawToken,
    tokenHash: hashResetToken(rawToken),
    expiresAt: Date.now() + ttlMs,
  };
}

export function verifyResetTokenRecord(
  rawToken: string,
  record: StoredResetToken,
): boolean {
  if (!rawToken.trim()) return false;
  if (record.used) return false;
  if (record.expiresAt <= Date.now()) return false;

  const providedHash = Buffer.from(hashResetToken(rawToken), 'hex');
  const expectedHash = Buffer.from(record.tokenHash, 'hex');
  if (providedHash.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(providedHash, expectedHash);
}
