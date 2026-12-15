import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false, className = '' }) => {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-xs font-semibold text-[#183247] shadow-2xs transition-colors hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 ${className}`}
    >
      {isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span>{compact ? 'Light' : 'Light Mode'}</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-[#075B8E]" />
          <span>{compact ? 'Dark' : 'Dark Mode'}</span>
        </>
      )}
    </button>
  );
};
