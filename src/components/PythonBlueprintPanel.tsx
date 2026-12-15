import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, FolderTree } from 'lucide-react';
import { hospitalApi } from '../lib/api';
import type { PythonSourceFile } from '../types/hospital';

interface PythonBlueprintPanelProps {
  tableCounts: Record<string, number>;
}

const OOP_MAPPING = [
  { concept: 'Abstraction', implementation: 'Person(ABC) defines abstract get_role_summary() implemented across subclasses' },
  { concept: 'Inheritance', implementation: 'Patient(Person), EmergencyPatient(Patient), MedicalStaff(Person), Doctor & Nurse' },
  { concept: 'Polymorphism & Override', implementation: 'EmergencyPatient overrides calculate_priority() -> 1 and get_role_summary()' },
  { concept: 'Encapsulation', implementation: 'Private __passcode_hash and protected _medical_history / _db_path via @property' },
  { concept: 'Exception Handling', implementation: 'CapacityExceededError, DoubleBookingError, InvalidTriageError, ResourceUnavailableError' },
  { concept: 'Priority Queuing', implementation: 'QueueManager combines heapq min-heap priority ordering with queue.Queue FIFO' },
];

export const PythonBlueprintPanel: React.FC<PythonBlueprintPanelProps> = ({ tableCounts }) => {
  const [files, setFiles] = useState<PythonSourceFile[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    hospitalApi
      .getPythonBlueprint()
      .then((res) => {
        setFiles(res.files);
        if (res.files.length > 0) setSelectedPath(res.files[0].path);
      })
      .catch(() => setFiles([]));
  }, []);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];

  async function handleCopy() {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex items-center gap-2">
            <FolderTree className="h-4 w-4 text-sky-700" />
            <h3 className="text-base font-semibold text-slate-900">Python OOP Architecture Mapping</h3>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {OOP_MAPPING.map((row) => (
              <div key={row.concept} className="py-2.5 flex flex-col gap-0.5 sm:flex-row sm:gap-4">
                <span className="font-semibold text-slate-900 sm:w-40 shrink-0">{row.concept}</span>
                <span className="text-slate-600">{row.implementation}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-sky-700" />
            <h3 className="text-base font-semibold text-slate-900">Live SQLite3 Database Tables (11)</h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Real row counts from hospital_crowd.db synced with the Python SQLite schema
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {Object.entries(tableCounts).map(([table, count]) => (
              <div key={table} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="font-mono text-xs font-medium text-slate-700 truncate">{table}</div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">{count}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-4">
          <div className="px-2 py-1.5 text-xs font-semibold text-slate-500">Modular Python Files</div>
          <div className="mt-1 space-y-1">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setSelectedPath(f.path)}
                className={`w-full rounded-lg px-3 py-2 text-left transition-colors ${
                  activeFile?.path === f.path ? 'bg-sky-50 text-sky-900' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="font-mono text-xs font-semibold truncate">{f.path}</div>
                <div className="mt-0.5 text-xs text-slate-500 truncate">{f.title}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-950 text-slate-100 lg:col-span-8 overflow-hidden">
          {activeFile ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                <div>
                  <div className="font-mono text-xs font-semibold text-sky-300">{activeFile.path}</div>
                  <div className="text-xs text-slate-400">{activeFile.summary}</div>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </button>
              </div>
              <pre className="max-h-[540px] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
                <code>{activeFile.content}</code>
              </pre>
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-400">Loading Python source files...</div>
          )}
        </div>
      </div>
    </div>
  );
};
