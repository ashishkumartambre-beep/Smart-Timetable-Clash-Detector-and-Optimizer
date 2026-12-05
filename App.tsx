import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, CheckCircle2, LogOut, Plus, X } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { AutoSaveIndicator } from './components/AutoSaveIndicator';
import { BackendRecordsView } from './components/BackendRecordsView';
import { ClashDetectorPanel } from './components/ClashDetectorPanel';
import { CsvImportModal } from './components/CsvImportModal';
import { EntryFormModal } from './components/EntryFormModal';
import { ExportPrintView } from './components/ExportPrintView';
import { OptimizerModal } from './components/OptimizerModal';
import { ScheduleTable } from './components/ScheduleTable';
import { SummaryStrip } from './components/SummaryStrip';
import { ThemeToggle } from './components/ThemeToggle';
import { TimetableAssistantWidget } from './components/TimetableAssistantWidget';
import { WeeklyGridView } from './components/WeeklyGridView';
import { WorkloadAnalyticsView } from './components/WorkloadAnalyticsView';
import {
  applyOptimizationFix,
  createEntry,
  deleteEntry,
  fetchAuthStatus,
  fetchTimetable,
  importCsv,
  resetDemoTimetable,
  setAuthToken,
  updateEntry,
} from './services/timetableApi';
import { generateSampleCsv } from './shared/csvUtils';
import type {
  ActiveTab,
  AuthResponse,
  AuthStatusResponse,
  AutoSaveSource,
  ClashRecord,
  DayOfWeek,
  OptimizationSuggestion,
  PublicUser,
  ScheduleEntry,
  TimetablePayload,
} from './types/timetable';

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem('timetable-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('timetable-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [isDark]);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => !prev);
  }, []);

  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [data, setData] = useState<TimetablePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('inspector');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [recordsRefreshSignal, setRecordsRefreshSignal] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Modal states (Coordinator only)
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ScheduleEntry | null>(null);
  const [prefillSlot, setPrefillSlot] = useState<{
    day: DayOfWeek;
    startTime: string;
    endTime: string;
  } | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [activeClash, setActiveClash] = useState<ClashRecord | null>(null);
  const [preferredEntryId, setPreferredEntryId] = useState<string | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setAuthError(null);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to reach server.',
      );
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const applyTimetableSnapshot = useCallback((payload: TimetablePayload) => {
    setData(payload);
    setLastSavedAt(payload.lastSavedAt ?? new Date().toISOString());
  }, []);

  const loadTimetableData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const payload = await fetchTimetable();
      setData(payload);
      setLastSavedAt(payload.lastSavedAt ?? null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load timetable data.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleAuthenticated = (auth: AuthResponse) => {
    setAuthToken(auth.token);
    setUser(auth.user);
    setToastMessage(null);
    // Route Faculty and Students directly to their personalized Weekly Grid view
    setActiveTab(auth.user.role === 'admin' ? 'inspector' : 'grid');
    loadTimetableData();
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setData(null);
    setLastSavedAt(null);
    setToastMessage(null);
    setActiveClash(null);
    setEntryModalOpen(false);
    setCsvModalOpen(false);
    loadAuthStatus();
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setRecordsRefreshSignal((prev) => prev + 1);
  };

  const isCoordinator = user?.role === 'admin';

  // Role-filtered views for Faculty & Student personal context
  const relevantClashes = useMemo(() => {
    if (!data || !user) return [];
    if (user.role === 'admin') return data.clashes;
    if (user.role === 'faculty' && user.facultyName) {
      const target = user.facultyName.trim().toLowerCase();
      return data.clashes.filter(
        (c) =>
          c.entryA.faculty.trim().toLowerCase() === target ||
          c.entryB.faculty.trim().toLowerCase() === target,
      );
    }
    if (user.role === 'student' && user.batch) {
      const target = user.batch.trim().toLowerCase();
      return data.clashes.filter(
        (c) =>
          c.entryA.batch.trim().toLowerCase() === target ||
          c.entryB.batch.trim().toLowerCase() === target,
      );
    }
    return data.clashes;
  }, [data, user]);

  const personalSummaryLine = useMemo(() => {
    if (!data || !user) return '';
    if (user.role === 'admin') {
      return 'CSE 3rd Semester · Automated conflict scanning across faculty, classrooms, and student batches';
    }
    if (user.role === 'faculty') {
      const myLoad = data.facultyWorkload.find(
        (f) =>
          f.faculty.trim().toLowerCase() ===
          (user.facultyName ?? '').trim().toLowerCase(),
      );
      const hrs = myLoad ? `${myLoad.totalHours.toFixed(1)} hrs/week` : '0.0 hrs/week';
      return `Faculty Portal · ${user.facultyName} · Assigned load: ${hrs}${myLoad?.isOverloaded ? ' (Overload >16h)' : ''}`;
    }
    const myClassesCount = data.entries.filter(
      (e) =>
        e.batch.trim().toLowerCase() === (user.batch ?? '').trim().toLowerCase(),
    ).length;
    return `Student Portal · Section ${user.batch} · ${myClassesCount} weekly sessions`;
  }, [data, user]);

  const handleOpenAddModal = () => {
    setEditingEntry(null);
    setPrefillSlot(null);
    setEntryModalOpen(true);
  };

  const handleAddAtSlot = (
    day: DayOfWeek,
    startTime: string,
    endTime: string,
  ) => {
    if (!isCoordinator) return;
    setEditingEntry(null);
    setPrefillSlot({ day, startTime, endTime });
    setEntryModalOpen(true);
  };

  const handleEditEntry = (entry: ScheduleEntry) => {
    if (!isCoordinator) return;
    setEditingEntry(entry);
    setPrefillSlot(null);
    setEntryModalOpen(true);
  };

  const handleSaveEntry = async (
    values: Omit<ScheduleEntry, 'id'>,
    editingId?: string,
  ) => {
    if (editingId) {
      const res = await updateEntry(editingId, values);
      applyTimetableSnapshot(res.timetable);
      showToast(`Updated "${values.subject}" in the timetable.`);
    } else {
      const res = await createEntry(values);
      applyTimetableSnapshot(res.timetable);
      showToast(`Added "${values.subject}" to the timetable.`);
    }
  };

  const handleDeleteEntry = async (entry: ScheduleEntry) => {
    try {
      const res = await deleteEntry(entry.id);
      applyTimetableSnapshot(res.timetable);
      showToast(`Removed "${entry.subject}" (${entry.batch}).`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to delete schedule entry.',
      );
    }
  };

  const handleImportCsv = async (
    csvText: string,
    mode: 'append' | 'replace',
  ): Promise<string[]> => {
    const res = await importCsv(csvText, mode);
    applyTimetableSnapshot(res.timetable);
    showToast(`Imported ${res.addedCount} class entries from CSV.`);
    return res.errors;
  };

  const handleDownloadSampleCsv = () => {
    const csv = generateSampleCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'sample-timetable.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleResetDemo = async () => {
    try {
      const res = await resetDemoTimetable();
      applyTimetableSnapshot(res.timetable);
      showToast(
        'Restored CSE 3rd Sem demo dataset with 3 intentional clashes.',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to reset demo dataset.',
      );
    }
  };

  const handleOpenOptimizer = (
    clash: ClashRecord,
    entryIdToOptimize: string,
  ) => {
    if (!isCoordinator) return;
    setActiveClash(clash);
    setPreferredEntryId(entryIdToOptimize);
  };

  const handleApplyFix = async (suggestion: OptimizationSuggestion) => {
    const res = await applyOptimizationFix({
      entryId: suggestion.targetEntryId,
      day: suggestion.day,
      startTime: suggestion.startTime,
      endTime: suggestion.endTime,
    });
    applyTimetableSnapshot(res.timetable);
    setActiveClash(null);
    setPreferredEntryId(null);
    showToast(
      `Rescheduled "${res.applied.subject}" to ${res.applied.day}. Active clashes: ${res.timetable.summary.activeClashes}.`,
    );
  };

  const handleAutoSavePersisted = useCallback(
    (payload: TimetablePayload, savedAt: string, source: AutoSaveSource) => {
      setData(payload);
      setLastSavedAt(savedAt);
      setRecordsRefreshSignal((prev) => prev + 1);
      if (source === 'manual') {
        setToastMessage(
          `Saved timetable checkpoint (${payload.entries.length} classes) to backend database.`,
        );
      }
    },
    [],
  );

  const handlePeriodicSync = useCallback((payload: TimetablePayload) => {
    setData(payload);
    setLastSavedAt(payload.lastSavedAt ?? new Date().toISOString());
  }, []);

  // Loading auth status on initial boot
  if (!authStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        {authError ? (
          <div className="rounded-xl border border-rose-200 bg-white px-6 py-6 text-center shadow-xs dark:border-rose-500/40 dark:bg-slate-900">
            <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
              {authError}
            </p>
            <button
              type="button"
              onClick={loadAuthStatus}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 dark:hover:bg-indigo-500"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="text-sm text-slate-600 dark:text-slate-400">
            Loading portal...
          </div>
        )}
      </div>
    );
  }

  // Unauthenticated view -> Sign In / Register / Coordinator Setup
  if (!user) {
    return (
      <AuthScreen
        authStatus={authStatus}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const navItems: { id: ActiveTab; label: string; count?: number }[] =
    user.role === 'student'
      ? [
          { id: 'grid', label: 'My Timetable' },
          {
            id: 'inspector',
            label: 'Classes & Clashes',
            count: relevantClashes.length || undefined,
          },
          { id: 'export', label: 'Export & Print' },
          { id: 'records', label: 'My Records' },
        ]
      : user.role === 'faculty'
        ? [
            { id: 'grid', label: 'My Schedule' },
            {
              id: 'inspector',
              label: 'Classes & Clashes',
              count: relevantClashes.length || undefined,
            },
            { id: 'analytics', label: 'Workload & Rooms' },
            { id: 'export', label: 'Export & Print' },
            { id: 'records', label: 'My Records' },
          ]
        : [
            {
              id: 'inspector',
              label: 'Clash Inspector',
              count: relevantClashes.length || undefined,
            },
            { id: 'grid', label: 'Weekly Grid' },
            { id: 'analytics', label: 'Workload & Rooms' },
            { id: 'export', label: 'Export & Print' },
            { id: 'records', label: 'Records & Logs' },
          ];

  const roleDisplay =
    user.role === 'admin'
      ? 'Coordinator'
      : user.role === 'faculty'
        ? 'Faculty'
        : `Student · ${user.batch}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sticky Three-Zone Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3 sm:px-6 lg:px-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab(isCoordinator ? 'inspector' : 'grid');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white dark:bg-indigo-500">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg">
              Timetable Optimizer
            </span>
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-1 rounded-xl bg-slate-100/80 p-1 md:flex dark:bg-slate-800/80"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-900 dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 tabular-nums dark:bg-rose-950/80 dark:text-rose-300">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            {isCoordinator ? (
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 dark:hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Class
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:text-sm"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <nav
          aria-label="Mobile sections"
          className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden dark:border-slate-800"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:px-8">
        {/* Page Heading + Signed-In Account Strip */}
        <div className="no-print flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 sm:flex-row sm:items-end dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Smart Timetable Clash Detector &amp; Optimizer
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {personalSummaryLine}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span
              data-testid="signed-in-user"
              className="font-medium text-slate-800 dark:text-slate-200"
            >
              {user.name}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span>{roleDisplay}</span>
            {isCoordinator && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline dark:text-indigo-400"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </>
            )}
            <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
          </div>
        </div>

        {/* Feedback Toast */}
        {toastMessage && (
          <div
            role="status"
            className="no-print flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/75 px-4 py-3 text-sm text-indigo-900 shadow-xs dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
        ) : loadError && !data ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-6 py-8 text-center dark:border-rose-500/40 dark:bg-rose-950/50"
          >
            <p className="text-sm font-medium text-rose-800 dark:text-rose-200">
              {loadError}
            </p>
            <button
              type="button"
              onClick={loadTimetableData}
              className="mt-4 rounded-lg bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800"
            >
              Retry Loading
            </button>
          </div>
        ) : data ? (
          <>
            <AutoSaveIndicator
              entries={data.entries}
              isCoordinator={isCoordinator}
              lastSavedAt={lastSavedAt}
              onPersisted={handleAutoSavePersisted}
              onSynced={handlePeriodicSync}
            />

            <div className="no-print">
              <SummaryStrip
                summary={data.summary}
                roomUtilization={data.roomUtilization}
                batchCount={data.options.batches.length}
                readOnly={!isCoordinator}
                canViewAnalytics={user.role !== 'student'}
                onNavigate={setActiveTab}
              />
            </div>

            {activeTab === 'inspector' && (
              <div className="space-y-6">
                <ClashDetectorPanel
                  clashes={relevantClashes}
                  readOnly={!isCoordinator}
                  onOptimize={handleOpenOptimizer}
                  onGoToExport={() => setActiveTab('export')}
                />
                <ScheduleTable
                  entries={data.entries}
                  clashes={data.clashes}
                  readOnly={!isCoordinator}
                  initialSearch={
                    user.role === 'faculty'
                      ? (user.facultyName ?? '')
                      : user.role === 'student'
                        ? (user.batch ?? '')
                        : ''
                  }
                  onEdit={handleEditEntry}
                  onDelete={handleDeleteEntry}
                  onOpenCsvModal={() => setCsvModalOpen(true)}
                  onDownloadSampleCsv={handleDownloadSampleCsv}
                  onResetDemo={handleResetDemo}
                  onAddFirst={handleOpenAddModal}
                />
              </div>
            )}

            {activeTab === 'grid' && (
              <WeeklyGridView
                entries={data.entries}
                clashes={data.clashes}
                options={data.options}
                readOnly={!isCoordinator}
                initialDimension={
                  user.role === 'faculty' ? 'faculty' : 'batch'
                }
                initialValue={
                  user.role === 'faculty'
                    ? user.facultyName
                    : user.role === 'student'
                      ? user.batch
                      : undefined
                }
                onEditEntry={handleEditEntry}
                onAddAtSlot={handleAddAtSlot}
                onResolveClash={handleOpenOptimizer}
              />
            )}

            {activeTab === 'analytics' && (
              <WorkloadAnalyticsView
                facultyWorkload={data.facultyWorkload}
                roomUtilization={data.roomUtilization}
              />
            )}

            {activeTab === 'export' && (
              <ExportPrintView
                entries={data.entries}
                clashes={data.clashes}
                options={data.options}
                defaultBatch={user.role === 'student' ? (user.batch ?? 'ALL') : 'ALL'}
              />
            )}

            {activeTab === 'records' && (
              <BackendRecordsView refreshSignal={recordsRefreshSignal} />
            )}
          </>
        ) : null}
      </main>

      {/* AI Timetable Assistant Widget */}
      {user && data && (
        <TimetableAssistantWidget
          user={user}
          activeClashesCount={data.summary.activeClashes}
          isCoordinator={isCoordinator}
          onApplyFix={handleApplyFix}
          onRecordsChanged={() =>
            setRecordsRefreshSignal((prev) => prev + 1)
          }
        />
      )}

      {/* Coordinator Modals */}
      {isCoordinator && data && (
        <>
          <EntryFormModal
            isOpen={entryModalOpen}
            editingEntry={editingEntry}
            prefillSlot={prefillSlot}
            options={data.options}
            onClose={() => setEntryModalOpen(false)}
            onSubmit={handleSaveEntry}
          />

          <CsvImportModal
            isOpen={csvModalOpen}
            onClose={() => setCsvModalOpen(false)}
            onImport={handleImportCsv}
            onDownloadSample={handleDownloadSampleCsv}
          />

          <OptimizerModal
            clash={activeClash}
            initialEntryId={preferredEntryId}
            onClose={() => {
              setActiveClash(null);
              setPreferredEntryId(null);
            }}
            onApplyFix={handleApplyFix}
          />
        </>
      )}
    </div>
  );
}
