import React, { useState } from 'react';
import { Download } from 'lucide-react';
import type { DashboardSnapshot } from '../types/hospital';

interface AnalyticsPanelProps {
  snapshot: DashboardSnapshot;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({ snapshot }) => {
  const [period, setPeriod] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily');

  const multiplier = period === 'Daily' ? 1 : period === 'Weekly' ? 6.4 : 26.8;
  const bottlenecks = [...snapshot.departments].sort(
    (a, b) => b.estimated_wait_minutes - a.estimated_wait_minutes
  );

  function downloadCsvReport() {
    const header = [
      'Department ID',
      'Department Name',
      'Active Patients',
      'Max Capacity',
      'Utilization (%)',
      'Est Wait (min)',
      'Crowd Level',
      'Period',
    ];
    const rows = snapshot.departments.map((d) => [
      d.department_id,
      d.name,
      Math.round(d.active_count * multiplier),
      Math.round(d.max_capacity * multiplier),
      d.utilization_pct,
      d.estimated_wait_minutes,
      d.crowd_level,
      period,
    ]);
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hospital_crowd_report_${period.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Crowd Reports & Peak Demand Forecasting</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Identify wait-time bottlenecks, evaluate peak hours, and export operational CSV reports.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['Daily', 'Weekly', 'Monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  period === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={downloadCsvReport}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 overflow-hidden">
          <h3 className="text-base font-semibold text-slate-900">Department Bottleneck Ranking</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Ranked by projected wait duration and active capacity pressure ({period} volume projection)
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5 text-right">{period} Volume</th>
                  <th className="px-4 py-2.5 text-right">Utilization</th>
                  <th className="px-4 py-2.5 text-right">Est. Wait</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bottlenecks.map((d) => (
                  <tr key={d.department_id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{d.name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {Math.round(d.active_count * multiplier)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {d.utilization_pct}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                      {d.estimated_wait_minutes} min
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      <span
                        className={
                          d.crowd_level === 'High'
                            ? 'text-red-700'
                            : d.crowd_level === 'Moderate'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }
                      >
                        {d.crowd_level} Crowd
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h3 className="text-base font-semibold text-slate-900">Predicted Peak Hours</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Time windows where expected patient arrivals exceed historical mean + 0.55 SD
          </p>

          <div className="mt-4 space-y-2.5">
            {snapshot.hourlyForecast.map((h) => (
              <div
                key={h.hour}
                className={`flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs ${
                  h.is_peak_hour ? 'border-red-200 bg-red-50/70' : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{h.hour}</span>
                  <span className={h.is_peak_hour ? 'font-semibold text-red-700' : 'text-slate-600'}>
                    {h.is_peak_hour ? 'Peak Demand Window' : 'Normal Flow'}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-slate-700">
                  {h.predicted_arrivals} pts/hr · {h.expected_wait_minutes}m wait
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
