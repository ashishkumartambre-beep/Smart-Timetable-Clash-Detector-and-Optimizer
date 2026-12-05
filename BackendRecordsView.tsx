import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CalendarClock,
  Database,
  GraduationCap,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { fetchBackendRecords } from '../services/timetableApi';
import type {
  ActivityCategory,
  BackendRecordsResponse,
  UserRole,
} from '../types/timetable';

interface BackendRecordsViewProps {
  refreshSignal: number;
}

const ROLE_BADGE: Record<UserRole, { label: string; className: string }> = {
  admin: {
    label: 'Coordinator',
    className:
      'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-300',
  },
  faculty: {
    label: 'Faculty',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  student: {
    label: 'Student',
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300',
  },
};

const CATEGORY_BADGE: Record<
  ActivityCategory,
  { label: string; className: string }
> = {
  auth: {
    label: 'Auth & Setup',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  timetable: {
    label: 'Timetable',
    className:
      'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-300',
  },
  assistant: {
    label: 'AI Assistant',
    className:
      'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-950/50 dark:text-violet-300',
  },
};

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function BackendRecordsView({ refreshSignal }: BackendRecordsViewProps) {
  const [records, setRecords] = useState<BackendRecordsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | ActivityCategory
  >('all');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBackendRecords();
      setRecords(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load backend records.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecords();
  }, [loadRecords, refreshSignal]);

  const filteredUsers = useMemo(() => {
    if (!records) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records.registeredUsers;
    return records.registeredUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.facultyName ?? '').toLowerCase().includes(q) ||
        (u.batch ?? '').toLowerCase().includes(q),
    );
  }, [records, searchQuery]);

  const filteredLogs = useMemo(() => {
    if (!records) return [];
    const q = searchQuery.trim().toLowerCase();
    return records.activityLogs.filter((log) => {
      if (categoryFilter !== 'all' && log.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.targetProfile ?? '').toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, categoryFilter]);

  if (loading && !records) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (error && !records) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-rose-200 bg-rose-50 px-6 py-8 text-center dark:border-rose-500/40 dark:bg-rose-950/50"
      >
        <p className="text-sm font-medium text-rose-800 dark:text-rose-200">
          {error}
        </p>
        <button
          type="button"
          onClick={loadRecords}
          className="mt-4 rounded-lg bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800"
        >
          Retry Loading Records
        </button>
      </div>
    );
  }

  if (!records) return null;

  return (
    <section
      aria-label="Backend Registration Records and Activity Logs"
      className="space-y-6"
    >
      {/* Metrics Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Faculty Signups</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {records.stats.facultyCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Student Setups</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {records.stats.studentCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Recorded Backend Events</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {records.stats.totalEvents}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>AI Assistant Queries</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400">
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {records.stats.chatQueriesCount}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search accounts or activity logs"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, section, or event..."
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: 'All Events' },
                { id: 'auth', label: 'Signups & Auth' },
                { id: 'timetable', label: 'Timetable' },
                { id: 'assistant', label: 'AI Chat' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all ${
                  categoryFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(searchQuery.trim() !== '' || categoryFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
              }}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
            >
              Reset Filters
            </button>
          )}

          <button
            type="button"
            onClick={loadRecords}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Registered Users Table */}
      <div className="rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {records.scope === 'all'
                ? 'Registered Faculty, Student & Coordinator Accounts'
                : 'My Account Registration Record'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Persisted on backend JSON storage with salted password hashing
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            {filteredUsers.length} {filteredUsers.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No registered account records match your current search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <th className="px-5 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Faculty / Section Profile</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Registered</th>
                  <th className="px-4 py-2.5">Last Sign-In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => {
                  const badge = ROLE_BADGE[u.role];
                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {u.name}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                        {u.facultyName ?? u.batch ?? 'Coordinator Admin'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {u.email}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {formatDateTime(u.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity & Audit Log Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Backend Activity &amp; Audit Trail
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chronological log of every signup, setup, schedule edit, optimization, and AI query
            </p>
          </div>
          <CalendarClock
            className="h-4 w-4 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No backend activity records match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <th className="px-5 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Event Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.map((log) => {
                  const cat = CATEGORY_BADGE[log.category];
                  return (
                    <tr
                      key={log.id}
                      data-testid={`activity-row-${log.action}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-5 py-2.5 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${cat.className}`}
                        >
                          {cat.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap dark:text-slate-300">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {log.actorName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {log.actorEmail}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
                        {log.summary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
