import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createResetTokenPayload,
  hashPassword,
  isValidEmail,
  sanitizeUser,
  signSessionToken,
  timingSafeSecretMatch,
  verifyPassword,
  verifyResetTokenRecord,
  verifySessionToken,
} from './authUtils';

const TEST_SECRET = 'test-signing-secret-for-unit-tests-only';

test('hashPassword and verifyPassword validate matching passwords and reject wrong ones', () => {
  const hash = hashPassword('CampusPass#2026');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('CampusPass#2026', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);
  assert.equal(verifyPassword('CampusPass#2026', 'malformed'), false);
});

test('signSessionToken and verifySessionToken roundtrip and reject tampering or expiry', () => {
  const token = signSessionToken(
    {
      id: 'usr-1',
      name: 'Dr. Ananya Rao',
      email: 'ananya@college.edu',
      role: 'faculty',
      facultyName: 'Dr. Ananya Rao',
    },
    TEST_SECRET,
  );

  const verified = verifySessionToken(token, TEST_SECRET);
  assert.ok(verified);
  assert.equal(verified.role, 'faculty');
  assert.equal(verified.facultyName, 'Dr. Ananya Rao');

  // Tamper payload
  const [payload, sig] = token.split('.');
  const tampered = `${payload}x.${sig}`;
  assert.equal(verifySessionToken(tampered, TEST_SECRET), null);

  // Wrong secret
  assert.equal(verifySessionToken(token, 'other-secret'), null);

  // Expired token
  const expiredToken = signSessionToken(
    {
      id: 'usr-2',
      name: 'Student',
      email: 'stu@college.edu',
      role: 'student',
      batch: 'CSE-3A',
    },
    TEST_SECRET,
    -1000,
  );
  assert.equal(verifySessionToken(expiredToken, TEST_SECRET), null);
});

test('sanitizeUser strips passwordHash', () => {
  const clean = sanitizeUser({
    id: 'usr-3',
    name: 'Coordinator',
    email: 'coord@college.edu',
    role: 'admin',
    passwordHash: 'salt:secret-hash',
    createdAt: '2026-12-04T00:00:00Z',
  });
  assert.equal('passwordHash' in clean, false);
  assert.equal(clean.role, 'admin');
});

test('timingSafeSecretMatch and isValidEmail behave as expected', () => {
  assert.equal(timingSafeSecretMatch('my-pass', 'my-pass'), true);
  assert.equal(timingSafeSecretMatch('my-pass', 'other'), false);
  assert.equal(timingSafeSecretMatch('', ''), false);
  assert.equal(isValidEmail('faculty@university.edu'), true);
  assert.equal(isValidEmail('not-an-email'), false);
});

test('reset token creation and verification enforce expiry, single-use, and hash match', () => {
  const { rawToken, tokenHash, expiresAt } = createResetTokenPayload();
  assert.ok(rawToken.length >= 24);
  assert.notEqual(rawToken, tokenHash);

  const validRecord = {
    id: 'rst-1',
    userId: 'usr-1',
    email: 'stu@college.edu',
    role: 'student' as const,
    tokenHash,
    expiresAt,
    used: false,
    createdAt: new Date().toISOString(),
  };

  assert.equal(verifyResetTokenRecord(rawToken, validRecord), true);
  assert.equal(verifyResetTokenRecord('wrong-token', validRecord), false);
  assert.equal(
    verifyResetTokenRecord(rawToken, { ...validRecord, used: true }),
    false,
  );
  assert.equal(
    verifyResetTokenRecord(rawToken, { ...validRecord, expiresAt: Date.now() - 1 }),
    false,
  );
});
