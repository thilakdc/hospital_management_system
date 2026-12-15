import React, { useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import type { DepartmentLoad, HourlyForecastPoint } from '../types/hospital';

interface CrowdChartsProps {
  departments: DepartmentLoad[];
  hourlyForecast: HourlyForecastPoint[];
}

export const CrowdCharts: React.FC<CrowdChartsProps> = ({ departments, hourlyForecast }) => {
  const { isDark } = useTheme();
  const [hoveredHourIdx, setHoveredHourIdx] = useState<number | null>(null);

  const width = 620;
  const height = 220;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    40,
    ...hourlyForecast.map((p) => Math.max(p.historical_avg, p.predicted_arrivals))
  );

  const ptsHist = hourlyForecast.map((p, i) => {
    const x = padL + (i / Math.max(1, hourlyForecast.length - 1)) * plotW;
    const y = padT + plotH - (p.historical_avg / maxVal) * plotH;
    return { x, y, ...p };
  });

  const ptsPred = hourlyForecast.map((p, i) => {
    const x = padL + (i / Math.max(1, hourlyForecast.length - 1)) * plotW;
    const y = padT + plotH - (p.predicted_arrivals / maxVal) * plotH;
    return { x, y, ...p };
  });

  const histPath = ptsHist
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const predPath = ptsPred
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const predArea =
    ptsPred.length > 0
      ? `${predPath} L ${ptsPred[ptsPred.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${ptsPred[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoveredHourIdx !== null ? ptsPred[hoveredHourIdx] : null;

  const gridLineStroke = isDark ? '#334155' : '#E2E8F0';
  const peakRectFill = isDark ? '#450A0A' : '#FEF2F2';
  const peakRectOpacity = isDark ? 0.55 : 0.75;
  const pointStroke = isDark ? '#0F172A' : '#FFFFFF';
  const predStroke = isDark ? '#38BDF8' : '#0284C7';
  const histStroke = isDark ? '#64748B' : '#94A3B8';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hourly Arrivals &amp; Peak Demand Forecast
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Historical hourly patient load compared against projected arrival demand
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-4 rounded-sm bg-slate-400 dark:bg-slate-500" />
              Historical Avg
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-4 rounded-sm bg-sky-600 dark:bg-sky-400" />
              Predicted Load
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600 dark:bg-red-500" />
              Peak Window
            </span>
          </div>
        </div>

        <div className="relative mt-4">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-56 w-full select-none"
            role="img"
            aria-label="Hourly patient arrivals and predicted peak hours chart"
          >
            {[0, 10, 20, 30, 40].map((tick) => {
              const y = padT + plotH - (tick / maxVal) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke={gridLineStroke}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[10px] dark:fill-slate-500"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {ptsPred.map((p) =>
              p.is_peak_hour ? (
                <rect
                  key={`peak-${p.hour}`}
                  x={p.x - 16}
                  y={padT}
                  width={32}
                  height={plotH}
                  fill={peakRectFill}
                  opacity={peakRectOpacity}
                />
              ) : null
            )}

            {predArea && <path d={predArea} fill={predStroke} opacity={isDark ? 0.14 : 0.08} />}
            {histPath && (
              <path
                d={histPath}
                fill="none"
                stroke={histStroke}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            )}
            {predPath && <path d={predPath} fill="none" stroke={predStroke} strokeWidth={2.5} />}

            {ptsPred.map((p, idx) => (
              <g key={p.hour}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hoveredHourIdx === idx ? 5.5 : p.is_peak_hour ? 4 : 3}
                  fill={p.is_peak_hour ? '#DC2626' : predStroke}
                  stroke={pointStroke}
                  strokeWidth={1.5}
                />
                <text
                  x={p.x}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400"
                >
                  {p.hour.slice(0, 2)}h
                </text>
                <rect
                  x={p.x - 18}
                  y={padT}
                  width={36}
                  height={plotH + 20}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredHourIdx(idx)}
                  onMouseLeave={() => setHoveredHourIdx(null)}
                />
              </g>
            ))}
          </svg>

          {hovered && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {hovered.hour}
              </span>
              <span>Historical: {hovered.historical_avg} pts/hr</span>
              <span>Predicted: {hovered.predicted_arrivals} pts/hr</span>
              <span>Expected Wait: {hovered.expected_wait_minutes} min</span>
              <span
                className={
                  hovered.is_peak_hour
                    ? 'font-semibold text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }
              >
                {hovered.is_peak_hour ? 'Peak Demand Window' : 'Standard Flow'}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Department Load vs. Capacity
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Active patients in queue and consultation relative to department limits
        </p>

        <div className="mt-4 space-y-3.5">
          {departments.map((dept) => {
            const barColor =
              dept.crowd_level === 'High'
                ? 'bg-red-600 dark:bg-red-500'
                : dept.crowd_level === 'Moderate'
                  ? 'bg-amber-500'
                  : 'bg-emerald-600 dark:bg-emerald-500';
            const textColor =
              dept.crowd_level === 'High'
                ? 'text-red-700 dark:text-red-400'
                : dept.crowd_level === 'Moderate'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400';

            return (
              <div key={dept.department_id}>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {dept.name}
                  </span>
                  <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                    <span className="text-slate-600 dark:text-slate-400">
                      {dept.active_count}/{dept.max_capacity}
                    </span>
                    <span className={`font-semibold ${textColor}`}>{dept.utilization_pct}%</span>
                  </div>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${Math.min(100, dept.utilization_pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
