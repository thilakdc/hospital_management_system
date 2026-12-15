import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2, Play, Siren } from 'lucide-react';
import type { DepartmentLoad, QueueTokenRecord } from '../types/hospital';

interface QueuePanelProps {
  queue: QueueTokenRecord[];
  departments: DepartmentLoad[];
  onCallNext: (departmentId?: string) => Promise<void>;
  onCompleteToken: (tokenId: string) => Promise<void>;
  onEscalateToken: (tokenId: string) => Promise<void>;
}

export const QueuePanel: React.FC<QueuePanelProps> = ({
  queue,
  departments,
  onCallNext,
  onCompleteToken,
  onEscalateToken,
}) => {
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = selectedDept === 'ALL' ? queue : queue.filter((q) => q.department_id === selectedDept);
  const serving = filtered.filter((q) => q.status === 'Serving');
  const waiting = filtered.filter((q) => q.status === 'Waiting');

  async function handleCallNext() {
    setBusyId('CALL_NEXT');
    try {
      await onCallNext(selectedDept === 'ALL' ? undefined : selectedDept);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Smart Priority Queue Wallboard</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Tokens are ordered strictly by clinical priority (Emergency P1, Urgent P2, Normal P3) and arrival timestamp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            aria-label="Filter queue by department"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.name} ({d.waiting_count} waiting)
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busyId === 'CALL_NEXT' || waiting.length === 0}
            onClick={handleCallNext}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4" />
            Call Next Priority Token
          </button>
        </div>
      </div>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Currently Serving</h3>
          <span className="text-xs text-slate-500 tabular-nums">{serving.length} active consultations</span>
        </div>

        {serving.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No patients are currently in active consultation for this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {serving.map((tok) => {
              const isEmergency = tok.priority_label === 'Emergency';
              return (
                <div
                  key={tok.token_id}
                  className={`rounded-xl border p-4 ${
                    isEmergency
                      ? 'border-red-300 bg-red-50/70'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                        {tok.token_number}
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-900">{tok.patient_name}</div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {tok.department_name}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className={isEmergency ? 'font-semibold text-red-700' : 'text-slate-700'}>
                          {tok.priority_label}
                        </span>
                        {tok.doctor_name && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{tok.doctor_name}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === tok.token_id}
                      onClick={async () => {
                        setBusyId(tok.token_id);
                        try {
                          await onCompleteToken(tok.token_id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Complete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">Waiting Queue Sequence</h3>
          <span className="text-xs text-slate-500 tabular-nums">{waiting.length} waiting</span>
        </div>

        {waiting.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Waiting queue is clear. New check-ins will appear here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Token</th>
                  <th className="px-5 py-3">Patient</th>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3">Triage Priority</th>
                  <th className="px-5 py-3 text-right">Est. Wait</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {waiting.map((tok) => {
                  const priorityColor =
                    tok.priority_label === 'Emergency'
                      ? 'text-red-700 font-semibold'
                      : tok.priority_label === 'Urgent'
                        ? 'text-amber-700 font-medium'
                        : 'text-slate-700';

                  return (
                    <tr key={tok.token_id} className="hover:bg-slate-50/75">
                      <td className="px-5 py-3 font-mono font-semibold text-slate-900 tabular-nums">
                        {tok.token_number}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{tok.patient_name}</div>
                        <div className="text-xs text-slate-500">
                          {tok.patient_id} · Age {tok.age}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-slate-700">{tok.department_name}</td>
                      <td className={`px-5 py-3 ${priorityColor}`}>
                        {tok.priority_label === 'Emergency' ? 'Emergency · P1 Immediate' : `${tok.priority_label} · P${tok.priority_rank}`}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                        {tok.estimated_wait_minutes === 0 ? 'Immediate' : `${tok.estimated_wait_minutes} min`}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {tok.priority_label !== 'Emergency' ? (
                          <button
                            type="button"
                            disabled={busyId === tok.token_id}
                            onClick={async () => {
                              setBusyId(tok.token_id);
                              try {
                                await onEscalateToken(tok.token_id);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
                          >
                            <Siren className="h-3.5 w-3.5" />
                            Escalate P1
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            Top Priority
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
