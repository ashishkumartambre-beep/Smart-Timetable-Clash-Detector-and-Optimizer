import type {
  AuthResponse,
  AuthStatusResponse,
  AutoSaveResponse,
  AutoSaveSource,
  BackendRecordsResponse,
  ChatMessageRecord,
  DayOfWeek,
  OptimizationSuggestion,
  RecommendedFix,
  ScheduleEntry,
  TimetablePayload,
} from '../types/timetable';

// Session token kept strictly in JS memory (never persisted in Web Storage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

function buildHeaders(hasJsonBody = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryToken) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Server returned an unexpected response.');
    }
  }
  if (!res.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Auth API
// ---------------------------------------------------------------------------

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status');
  return handleResponse<AuthStatusResponse>(res);
}

export async function loginWithCredentials(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ mode: 'credentials', ...payload }),
  });
  return handleResponse<AuthResponse>(res);
}

export async function loginWithPasscode(
  passcode: string,
): Promise<AuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ mode: 'passcode', passcode }),
  });
  return handleResponse<AuthResponse>(res);
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
  role: 'faculty' | 'student';
  facultyName?: string;
  batch?: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse<AuthResponse>(res);
}

export async function claimCoordinatorAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/claim-admin', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse<AuthResponse>(res);
}

export async function requestPasswordReset(payload: {
  email: string;
  role: 'faculty' | 'student';
  profileMatch: string;
}): Promise<{
  issued: boolean;
  message: string;
  expiresInMinutes: number;
  verificationToken?: string;
}> {
  const res = await fetch('/api/auth/forgot-password', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function confirmPasswordReset(payload: {
  token: string;
  newPassword: string;
}): Promise<{
  email: string;
  message: string;
}> {
  const res = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// ---------------------------------------------------------------------------
// Timetable API
// ---------------------------------------------------------------------------

export async function fetchTimetable(): Promise<TimetablePayload> {
  const res = await fetch('/api/timetable', {
    headers: buildHeaders(false),
  });
  return handleResponse<TimetablePayload>(res);
}

export async function createEntry(
  input: Omit<ScheduleEntry, 'id'>,
): Promise<{ created: ScheduleEntry; timetable: TimetablePayload }> {
  const res = await fetch('/api/timetable/entries', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(input),
  });
  return handleResponse(res);
}

export async function updateEntry(
  id: string,
  input: Omit<ScheduleEntry, 'id'>,
): Promise<{ updated: ScheduleEntry; timetable: TimetablePayload }> {
  const res = await fetch(`/api/timetable/entries/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: buildHeaders(true),
    body: JSON.stringify(input),
  });
  return handleResponse(res);
}

export async function deleteEntry(
  id: string,
): Promise<{ deletedId: string; timetable: TimetablePayload }> {
  const res = await fetch(`/api/timetable/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: buildHeaders(false),
  });
  return handleResponse(res);
}

export async function importCsv(
  csvText: string,
  mode: 'append' | 'replace',
): Promise<{
  addedCount: number;
  errors: string[];
  timetable: TimetablePayload;
}> {
  const res = await fetch('/api/timetable/import-csv', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ csvText, mode }),
  });
  return handleResponse(res);
}

export async function fetchSuggestions(entryId: string): Promise<{
  entry: ScheduleEntry;
  suggestions: OptimizationSuggestion[];
}> {
  const res = await fetch(
    `/api/timetable/suggestions/${encodeURIComponent(entryId)}`,
    {
      headers: buildHeaders(false),
    },
  );
  return handleResponse(res);
}

export async function applyOptimizationFix(payload: {
  entryId: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
}): Promise<{ applied: ScheduleEntry; timetable: TimetablePayload }> {
  const res = await fetch('/api/timetable/apply-fix', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function resetDemoTimetable(): Promise<{
  timetable: TimetablePayload;
}> {
  const res = await fetch('/api/timetable/reset-demo', {
    method: 'POST',
    headers: buildHeaders(false),
  });
  return handleResponse(res);
}

export async function autoSaveTimetable(
  entries: ScheduleEntry[],
  source: AutoSaveSource = 'periodic',
): Promise<AutoSaveResponse> {
  const res = await fetch('/api/timetable/autosave', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ entries, source }),
  });
  return handleResponse<AutoSaveResponse>(res);
}

// ---------------------------------------------------------------------------
// Backend Records & Audit Trail API
// ---------------------------------------------------------------------------

export async function fetchBackendRecords(): Promise<BackendRecordsResponse> {
  const res = await fetch('/api/records', {
    headers: buildHeaders(false),
  });
  return handleResponse<BackendRecordsResponse>(res);
}

// ---------------------------------------------------------------------------
// AI Timetable Assistant API
// ---------------------------------------------------------------------------

export async function fetchAssistantHistory(): Promise<{
  messages: ChatMessageRecord[];
  suggestedActions: RecommendedFix[];
}> {
  const res = await fetch('/api/assistant/history', {
    headers: buildHeaders(false),
  });
  return handleResponse(res);
}

export async function sendAssistantMessage(message: string): Promise<{
  userMessage: ChatMessageRecord;
  assistantMessage: ChatMessageRecord;
  activeClashes: number;
}> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ message }),
  });
  return handleResponse(res);
}

export async function clearAssistantHistory(): Promise<{ cleared: boolean }> {
  const res = await fetch('/api/assistant/history', {
    method: 'DELETE',
    headers: buildHeaders(false),
  });
  return handleResponse(res);
}
