import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CalendarRange,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  MailCheck,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  claimCoordinatorAccount,
  confirmPasswordReset,
  loginWithCredentials,
  loginWithPasscode,
  registerAccount,
  requestPasswordReset,
} from '../services/timetableApi';
import type { AuthResponse, AuthStatusResponse } from '../types/timetable';
import { ThemeToggle } from './ThemeToggle';

interface AuthScreenProps {
  authStatus: AuthStatusResponse;
  isDark: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
}

type AuthMode =
  | 'signin'
  | 'faculty-signup'
  | 'student-setup'
  | 'claim-admin'
  | 'passcode'
  | 'forgot-password';

export function AuthScreen({
  authStatus,
  isDark,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const showClaimTab =
    !authStatus.adminClaimed && !authStatus.adminEnvConfigured;

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [facultyName, setFacultyName] = useState(
    authStatus.directoryOptions.faculty[0] ?? '',
  );
  const [batch, setBatch] = useState(
    authStatus.directoryOptions.batches[0] ?? 'CSE-3A',
  );
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forgot Password state
  const [resetRole, setResetRole] = useState<'faculty' | 'student'>('student');
  const [resetProfileMatch, setResetProfileMatch] = useState(
    authStatus.directoryOptions.batches[0] ?? 'CSE-3A',
  );
  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [resetInfoMessage, setResetInfoMessage] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccessNotice(null);
    setShowPassword(false);
    setShowPasscode(false);
    if (next === 'forgot-password') {
      setResetStep('request');
      setPreviewToken(null);
      setResetInfoMessage(null);
      setTokenInput('');
      setNewPassword('');
      setConfirmNewPassword('');
    }
  };

  const handleResetRoleChange = (nextRole: 'faculty' | 'student') => {
    setResetRole(nextRole);
    setResetProfileMatch(
      nextRole === 'faculty'
        ? (authStatus.directoryOptions.faculty[0] ?? '')
        : (authStatus.directoryOptions.batches[0] ?? 'CSE-3A'),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'signin') {
        const res = await loginWithCredentials({ email, password });
        onAuthenticated(res);
      } else if (mode === 'passcode') {
        const res = await loginWithPasscode(passcode);
        onAuthenticated(res);
      } else if (mode === 'claim-admin') {
        const res = await claimCoordinatorAccount({ name, email, password });
        onAuthenticated(res);
      } else if (mode === 'faculty-signup') {
        const res = await registerAccount({
          name,
          email,
          password,
          role: 'faculty',
          facultyName,
        });
        onAuthenticated(res);
      } else if (mode === 'student-setup') {
        const res = await registerAccount({
          name,
          email,
          password,
          role: 'student',
          batch,
        });
        onAuthenticated(res);
      } else if (mode === 'forgot-password') {
        if (resetStep === 'request') {
          const res = await requestPasswordReset({
            email,
            role: resetRole,
            profileMatch: resetProfileMatch,
          });
          setResetInfoMessage(res.message);
          setPreviewToken(res.verificationToken ?? null);
          setResetStep('verify');
        } else {
          if (newPassword !== confirmNewPassword) {
            setError('New passwords do not match.');
            setSubmitting(false);
            return;
          }
          const res = await confirmPasswordReset({
            token: tokenInput,
            newPassword,
          });
          setEmail(res.email);
          setPassword('');
          setMode('signin');
          setSuccessNotice(res.message);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Authentication request failed.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:placeholder:text-slate-500';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs dark:bg-indigo-500">
              <CalendarRange className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Timetable Optimizer
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-xs font-medium text-slate-500 dark:text-slate-400 sm:inline">
              Academic Scheduling &amp; Clash Portal
            </span>
            <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-12">
        {/* Left Info Column */}
        <div className="space-y-7 lg:col-span-6">
          <div className="space-y-3.5">
            <p className="text-xs font-semibold tracking-wide text-indigo-600 dark:text-indigo-400">
              CSE Department · Academic Timetable Suite
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-4xl sm:leading-[1.15]">
              Role-Based College Timetable Portal
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-400">
              Sign in as a Faculty member, Student, or Academic Coordinator to
              inspect weekly schedules, resolve double-bookings, and balance
              classroom and teaching loads.
            </p>
          </div>

          <div className="divide-y divide-slate-200/80 border-t border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
            <div className="flex items-start gap-3.5 py-4">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200/70 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-300">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Faculty Schedule &amp; Workload View
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Register with your faculty name to track assigned lectures,
                  weekly teaching hours, and live clash alerts.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-4">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200/70 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-300">
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Student Section Timetable
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Link your account to your class section (such as{' '}
                  <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                    CSE-3A
                  </span>{' '}
                  or{' '}
                  <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                    CSE-3B
                  </span>
                  ) for a personalized weekly matrix and clean PDF/CSV exports.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-4">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200/70 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-300">
                <CalendarRange className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Coordinator Clash Optimizer &amp; AI Assistant
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Edit classes, bulk-import CSVs, resolve conflicts in one click,
                  and ask the built-in AI Timetable Assistant for verified slot
                  fixes.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200/80 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>
              <strong className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                {authStatus.directoryOptions.faculty.length}
              </strong>{' '}
              faculty profiles
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                {authStatus.directoryOptions.batches.length}
              </strong>{' '}
              student sections
            </span>
            <span aria-hidden="true">·</span>
            <span>Mon–Fri · 9:00 AM–4:00 PM</span>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7 lg:col-span-6">
          {mode === 'forgot-password' ? (
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Reset Faculty or Student Password
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Token-based verification · Valid for 15 minutes
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to Sign In
              </button>
            </div>
          ) : (
            <div
              role="tablist"
              aria-label="Authentication options"
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:flex sm:flex-wrap dark:bg-slate-800/90"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'faculty-signup'}
                onClick={() => switchMode('faculty-signup')}
                className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                  mode === 'faculty-signup'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Faculty Sign Up
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'student-setup'}
                onClick={() => switchMode('student-setup')}
                className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                  mode === 'student-setup'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Student Setup
              </button>
              {showClaimTab && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'claim-admin'}
                  onClick={() => switchMode('claim-admin')}
                  className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                    mode === 'claim-admin'
                      ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Coordinator Setup
                </button>
              )}
              {authStatus.adminEnvConfigured && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'passcode'}
                  onClick={() => switchMode('passcode')}
                  className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                    mode === 'passcode'
                      ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Coordinator Passcode
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'student-setup' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-3 text-xs leading-relaxed text-indigo-900 dark:border-indigo-500/35 dark:bg-indigo-950/50 dark:text-indigo-200">
                <GraduationCap
                  className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
                  aria-hidden="true"
                />
                <span>
                  Link your student account to a class section (such as CSE-3A
                  or CSE-3B) to open your personal weekly timetable and export
                  schedules.
                </span>
              </div>
            )}

            {mode === 'claim-admin' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-3 text-xs leading-relaxed text-indigo-900 dark:border-indigo-500/35 dark:bg-indigo-950/50 dark:text-indigo-200">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
                  aria-hidden="true"
                />
                <span>
                  First-time setup: Create the Academic Coordinator account to
                  manage classes and run the Auto-Optimizer. Once claimed, this
                  setup closes automatically.
                </span>
              </div>
            )}

            {successNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{successNotice}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            {/* FORGOT PASSWORD FLOW */}
            {mode === 'forgot-password' && resetStep === 'request' && (
              <>
                <div>
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Account Type
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleResetRoleChange('student')}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                        resetRole === 'student'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      Student
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetRoleChange('faculty')}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                        resetRole === 'faculty'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      Teacher (Faculty)
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Registered Email Address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@college.edu"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="reset-profile-match"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {resetRole === 'faculty'
                      ? 'Timetable Faculty Name'
                      : 'Student Batch / Section'}
                  </label>
                  <input
                    id="reset-profile-match"
                    type="text"
                    required
                    list={
                      resetRole === 'faculty'
                        ? 'auth-faculty-list'
                        : 'auth-batch-list'
                    }
                    value={resetProfileMatch}
                    onChange={(e) => setResetProfileMatch(e.target.value)}
                    placeholder={
                      resetRole === 'faculty'
                        ? 'e.g., Dr. Ananya Rao'
                        : 'e.g., CSE-3A'
                    }
                    className={inputClass}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 dark:hover:bg-indigo-500 disabled:opacity-60"
                >
                  {submitting ? 'Generating Token...' : 'Send Verification Token'}
                </button>
              </>
            )}

            {mode === 'forgot-password' && resetStep === 'verify' && (
              <>
                {resetInfoMessage && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <MailCheck
                      className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
                      aria-hidden="true"
                    />
                    <span>{resetInfoMessage}</span>
                  </div>
                )}

                {previewToken && (
                  <div
                    data-testid="reset-token-preview"
                    className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-3 dark:border-indigo-500/40 dark:bg-indigo-950/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-indigo-900 dark:text-indigo-200">
                        Verification Token (Local Delivery)
                      </span>
                      <button
                        type="button"
                        onClick={() => setTokenInput(previewToken)}
                        className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-indigo-300 dark:hover:bg-slate-700"
                      >
                        Use Token
                      </button>
                    </div>
                    <code className="mt-1.5 block break-all font-mono text-xs text-indigo-950 dark:text-indigo-100">
                      {previewToken}
                    </code>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reset-token-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Verification Token
                  </label>
                  <input
                    id="reset-token-input"
                    type="text"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Paste your 15-minute verification token"
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    New Password
                  </label>
                  <input
                    id="reset-new-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="reset-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className={inputClass}
                  />
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setResetStep('request');
                      setError(null);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Request Again
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 dark:hover:bg-indigo-500 disabled:opacity-60"
                  >
                    {submitting
                      ? 'Updating...'
                      : 'Verify Token & Reset Password'}
                  </button>
                </div>
              </>
            )}

            {/* SIGN IN / SIGN UP / SETUP FLOWS */}
            {mode !== 'forgot-password' && (
              <>
                {(mode === 'faculty-signup' ||
                  mode === 'student-setup' ||
                  mode === 'claim-admin') && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={
                        mode === 'claim-admin'
                          ? 'e.g., Prof. Ramesh Iyer'
                          : mode === 'faculty-signup'
                            ? 'e.g., Dr. Ananya Rao'
                            : 'e.g., Aarav Sharma'
                      }
                      className={inputClass}
                    />
                  </div>
                )}

                {mode === 'faculty-signup' && (
                  <div>
                    <label
                      htmlFor="auth-faculty-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Timetable Faculty Name
                    </label>
                    <input
                      id="auth-faculty-name"
                      type="text"
                      required
                      list="auth-faculty-list"
                      value={facultyName}
                      onChange={(e) => setFacultyName(e.target.value)}
                      placeholder="Select or enter your faculty name"
                      className={inputClass}
                    />
                  </div>
                )}

                {mode === 'student-setup' && (
                  <div>
                    <label
                      htmlFor="auth-batch"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Student Batch / Section
                    </label>
                    <input
                      id="auth-batch"
                      type="text"
                      required
                      list="auth-batch-list"
                      value={batch}
                      onChange={(e) => setBatch(e.target.value)}
                      placeholder="e.g., CSE-3A"
                      className={inputClass}
                    />
                  </div>
                )}

                {mode === 'passcode' ? (
                  <div>
                    <label
                      htmlFor="auth-passcode"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Coordinator Passcode
                    </label>
                    <div className="relative mt-1.5">
                      <KeyRound
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-passcode"
                        type={showPasscode ? 'text' : 'password'}
                        required
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Enter server coordinator passcode"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasscode((prev) => !prev)}
                        aria-label={
                          showPasscode ? 'Hide passcode' : 'Show passcode'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showPasscode ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="auth-email"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Email Address
                      </label>
                      <input
                        id="auth-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@college.edu"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Password
                        </label>
                        {mode === 'signin' && (
                          <button
                            type="button"
                            onClick={() => switchMode('forgot-password')}
                            className="text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-400"
                          >
                            Forgot Password?
                          </button>
                        )}
                      </div>
                      <div className="relative mt-1.5">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={mode === 'signin' ? 1 : 8}
                          autoComplete={
                            mode === 'signin'
                              ? 'current-password'
                              : 'new-password'
                          }
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            mode === 'signin'
                              ? 'Enter your password'
                              : 'Minimum 8 characters'
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:placeholder:text-slate-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? 'Hide password' : 'Show password'
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 dark:hover:bg-indigo-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'signin'
                      ? 'Sign In'
                      : mode === 'passcode'
                        ? 'Sign In as Coordinator'
                        : mode === 'claim-admin'
                          ? 'Create Coordinator Account'
                          : mode === 'student-setup'
                            ? 'Create Student Account'
                            : 'Register as Teacher'}
                </button>
              </>
            )}

            <datalist id="auth-faculty-list">
              {authStatus.directoryOptions.faculty.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <datalist id="auth-batch-list">
              {authStatus.directoryOptions.batches.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </form>
        </div>
      </main>
    </div>
  );
}
