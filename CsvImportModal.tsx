import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { generateSampleCsv } from '../shared/csvUtils';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (csvText: string, mode: 'append' | 'replace') => Promise<string[]>;
  onDownloadSample: () => void;
}

export function CsvImportModal({
  isOpen,
  onClose,
  onImport,
  onDownloadSample,
}: CsvImportModalProps) {
  const [csvText, setCsvText] = useState('');
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setError(null);
    setWarnings([]);
  };

  const handleUseSampleText = () => {
    setCsvText(generateSampleCsv());
    setError(null);
    setWarnings([]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) {
      setError('Please upload a CSV file or paste CSV rows.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setWarnings([]);
    try {
      const rowWarnings = await onImport(csvText, mode);
      if (rowWarnings.length > 0) {
        setWarnings(rowWarnings);
      } else {
        setCsvText('');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import CSV.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs dark:bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="csv-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Bulk Import Timetable CSV
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              Required headers: Subject, Faculty, Room, Batch, Day, StartTime,
              EndTime
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV import modal"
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

          {warnings.length > 0 && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300"
            >
              <p className="font-medium">
                Valid rows were imported, with skipped row warnings:
              </p>
              <ul className="mt-1 list-disc pl-4">
                {warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="csv-file-upload"
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Choose CSV File
              <input
                id="csv-file-upload"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUseSampleText}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Load Sample Rows
              </button>
              <button
                type="button"
                onClick={onDownloadSample}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download Sample CSV
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="csv-textarea"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              CSV Content Preview
            </label>
            <textarea
              id="csv-textarea"
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Subject,Faculty,Room,Batch,Day,StartTime,EndTime&#10;Machine Learning,Dr. Ananya Rao,LH-101,CSE-3A,Tuesday,14:00,15:00"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
            />
          </div>

          <fieldset className="flex items-center gap-6">
            <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Import Mode
            </legend>
            <label className="mt-1.5 inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="radio"
                name="import-mode"
                value="append"
                checked={mode === 'append'}
                onChange={() => setMode('append')}
                className="text-indigo-600 focus:ring-indigo-500"
              />
              Append to current schedule
            </label>
            <label className="mt-1.5 inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="radio"
                name="import-mode"
                value="replace"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
                className="text-indigo-600 focus:ring-indigo-500"
              />
              Replace entire schedule
            </label>
          </fieldset>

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
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Importing...' : 'Import Classes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
