import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { DAYS_OF_WEEK, validateScheduleEntry } from '../shared/timetableEngine';
import type { DayOfWeek, ScheduleEntry, TimetableOptions } from '../types/timetable';

interface EntryFormModalProps {
  isOpen: boolean;
  editingEntry: ScheduleEntry | null;
  prefillSlot: { day: DayOfWeek; startTime: string; endTime: string } | null;
  options: TimetableOptions;
  onClose: () => void;
  onSubmit: (
    values: Omit<ScheduleEntry, 'id'>,
    editingId?: string,
  ) => Promise<void>;
}

const TIME_SLOTS = [
  { value: '09:00', label: '9:00 AM' },
  { value: '10:00', label: '10:00 AM' },
  { value: '11:00', label: '11:00 AM' },
  { value: '12:00', label: '12:00 PM' },
  { value: '13:00', label: '1:00 PM' },
  { value: '14:00', label: '2:00 PM' },
  { value: '15:00', label: '3:00 PM' },
  { value: '16:00', label: '4:00 PM' },
];

export function EntryFormModal({
  isOpen,
  editingEntry,
  prefillSlot,
  options,
  onClose,
  onSubmit,
}: EntryFormModalProps) {
  const [subject, setSubject] = useState('');
  const [faculty, setFaculty] = useState('');
  const [room, setRoom] = useState('');
  const [batch, setBatch] = useState('');
  const [day, setDay] = useState<DayOfWeek>('Monday');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingEntry) {
      setSubject(editingEntry.subject);
      setFaculty(editingEntry.faculty);
      setRoom(editingEntry.room);
      setBatch(editingEntry.batch);
      setDay(editingEntry.day);
      setStartTime(editingEntry.startTime);
      setEndTime(editingEntry.endTime);
    } else if (prefillSlot) {
      setSubject('');
      setFaculty('');
      setRoom('');
      setBatch('');
      setDay(prefillSlot.day);
      setStartTime(prefillSlot.startTime);
      setEndTime(prefillSlot.endTime);
    } else {
      setSubject('');
      setFaculty('');
      setRoom('');
      setBatch('');
      setDay('Monday');
      setStartTime('09:00');
      setEndTime('10:00');
    }
  }, [isOpen, editingEntry, prefillSlot]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload: Omit<ScheduleEntry, 'id'> = {
      subject: subject.trim(),
      faculty: faculty.trim(),
      room: room.trim(),
      batch: batch.trim(),
      day,
      startTime,
      endTime,
    };

    const validationError = validateScheduleEntry(payload);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(payload, editingEntry?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs dark:bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2
            id="entry-modal-title"
            className="text-lg font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingEntry ? 'Edit Class Entry' : 'Add New Class Entry'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close class entry form"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="entry-subject"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Subject Name
            </label>
            <input
              id="entry-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Operating Systems"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="entry-faculty"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Faculty Name
              </label>
              <input
                id="entry-faculty"
                type="text"
                required
                list="faculty-suggestions"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                placeholder="e.g., Dr. Ananya Rao"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <datalist id="faculty-suggestions">
                {options.faculty.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="entry-room"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Room / Lab
              </label>
              <input
                id="entry-room"
                type="text"
                required
                list="room-suggestions"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g., LH-101 or CS-Lab-1"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <datalist id="room-suggestions">
                {options.rooms.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="entry-batch"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Student Batch / Section
              </label>
              <input
                id="entry-batch"
                type="text"
                required
                list="batch-suggestions"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                placeholder="e.g., CSE-3A"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <datalist id="batch-suggestions">
                {options.batches.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="entry-day"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Day of Week
              </label>
              <select
                id="entry-day"
                value={day}
                onChange={(e) => setDay(e.target.value as DayOfWeek)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {DAYS_OF_WEEK.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="entry-start"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Start Time
              </label>
              <select
                id="entry-start"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {TIME_SLOTS.slice(0, -1).map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="entry-end"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                End Time
              </label>
              <select
                id="entry-end"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {TIME_SLOTS.slice(1).map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              {submitting
                ? 'Saving...'
                : editingEntry
                  ? 'Save Changes'
                  : 'Add Class'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
