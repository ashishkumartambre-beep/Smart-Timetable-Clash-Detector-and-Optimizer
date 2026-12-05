import type {
  ActivityAction,
  ActivityCategory,
  ActivityLogRecord,
  ChatMessageRecord,
  RecommendedFix,
} from '../shared/assistantContext';
import type { PublicUser, UserRole } from '../shared/authUtils';
import type { AutoSaveMeta, AutoSaveSource } from '../shared/autoSaveUtils';
import type {
  ClashRecord,
  ClashType,
  DayOfWeek,
  FacultyWorkload,
  OptimizationSuggestion,
  RoomUtilization,
  ScheduleEntry,
  TimetableSummary,
} from '../shared/timetableEngine';

export type {
  ActivityAction,
  ActivityCategory,
  ActivityLogRecord,
  AutoSaveMeta,
  AutoSaveSource,
  ChatMessageRecord,
  ClashRecord,
  ClashType,
  DayOfWeek,
  FacultyWorkload,
  OptimizationSuggestion,
  PublicUser,
  RecommendedFix,
  RoomUtilization,
  ScheduleEntry,
  TimetableSummary,
  UserRole,
};

export interface TimetableOptions {
  faculty: string[];
  rooms: string[];
  batches: string[];
  days: DayOfWeek[];
}

export interface TimetablePayload {
  entries: ScheduleEntry[];
  clashes: ClashRecord[];
  summary: TimetableSummary;
  facultyWorkload: FacultyWorkload[];
  roomUtilization: RoomUtilization[];
  options: TimetableOptions;
  lastSavedAt?: string | null;
  autoSaveMeta?: AutoSaveMeta | null;
}

export interface AutoSaveResponse {
  savedAt: string;
  source: AutoSaveSource;
  entryCount: number;
  timetable: TimetablePayload;
}

export interface AuthStatusResponse {
  adminClaimed: boolean;
  adminEnvConfigured: boolean;
  directoryOptions: {
    faculty: string[];
    batches: string[];
  };
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface BackendRecordsResponse {
  scope: 'all' | 'personal';
  registeredUsers: PublicUser[];
  activityLogs: ActivityLogRecord[];
  stats: {
    totalUsers: number;
    facultyCount: number;
    studentCount: number;
    coordinatorCount: number;
    totalEvents: number;
    chatQueriesCount: number;
  };
}

export type ActiveTab = 'inspector' | 'grid' | 'analytics' | 'export' | 'records';
