import React from 'react';
import { Contrast, Globe, PauseCircle, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { useAccessibilityLanguage, type FontScaleMode } from '../context/AccessibilityLanguageContext';
import { LANGUAGE_LABELS, type SupportedLanguage } from '../lib/i18n';

interface AccessibilityBarProps {
  pageSummaryText?: string;
}

export const AccessibilityBar: React.FC<AccessibilityBarProps> = ({ pageSummaryText }) => {
  const {
    language,
    setLanguage,
    t,
    fontScale,
    setFontScale,
    highContrast,
    toggleHighContrast,
    reducedMotion,
    toggleReducedMotion,
    isSpeaking,
    speakText,
    stopSpeaking,
  } = useAccessibilityLanguage();

  const summary =
    pageSummaryText ||
    `${t('brandName')}. ${t('heroTitle')}. ${t('emergencyBannerTitle')}.`;

  return (
    <div
      role="region"
      aria-label="Language and Accessibility Controls"
      className="border-b border-emerald-200/80 bg-[#F0FDF4] text-[#064E3B] dark:border-emerald-900/70 dark:bg-[#071B12] dark:text-emerald-100"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-[11px] sm:px-6">
        <div className="flex items-center gap-2 font-medium text-[#14532D] dark:text-emerald-200">
          <Sparkles className="h-3.5 w-3.5 text-[#BE185D] dark:text-pink-400 shrink-0" />
          <span className="font-semibold">{t('emergencyBannerTitle')}</span>
          <span className="hidden md:inline text-[#14532D]/75 dark:text-emerald-200/75">
            · {t('emergencyBannerSub')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Font Scale */}
          <div className="inline-flex items-center rounded-lg border border-emerald-200 bg-white p-0.5 dark:border-emerald-800 dark:bg-emerald-950">
            <span className="sr-only">{t('fontSize')}</span>
            {([
              { id: 'normal', label: 'A' },
              { id: 'large', label: 'A+' },
              { id: 'xlarge', label: 'A++' },
            ] as Array<{ id: FontScaleMode; label: string }>).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFontScale(btn.id)}
                aria-pressed={fontScale === btn.id}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                  fontScale === btn.id
                    ? 'bg-[#14532D] text-white dark:bg-emerald-600'
                    : 'text-[#14532D] hover:bg-emerald-50 dark:text-emerald-200 dark:hover:bg-emerald-900'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* High Contrast */}
          <button
            type="button"
            onClick={toggleHighContrast}
            aria-pressed={highContrast}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
              highContrast
                ? 'border-[#BE185D] bg-[#FDF2F8] text-[#9D174D]'
                : 'border-emerald-200 bg-white text-[#14532D] hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
            }`}
          >
            <Contrast className="h-3 w-3" />
            <span className="hidden sm:inline">{t('highContrast')}</span>
          </button>

          {/* Reduced Motion */}
          <button
            type="button"
            onClick={toggleReducedMotion}
            aria-pressed={reducedMotion}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
              reducedMotion
                ? 'border-[#14532D] bg-[#14532D] text-white'
                : 'border-emerald-200 bg-white text-[#14532D] hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
            }`}
          >
            <PauseCircle className="h-3 w-3" />
            <span className="hidden lg:inline">{t('reducedMotion')}</span>
          </button>

          {/* Read Aloud */}
          <button
            type="button"
            onClick={() => (isSpeaking ? stopSpeaking() : speakText(summary))}
            aria-pressed={isSpeaking}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
              isSpeaking
                ? 'border-[#BE185D] bg-[#BE185D] text-white'
                : 'border-emerald-200 bg-white text-[#14532D] hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
            }`}
          >
            {isSpeaking ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
            <span>{isSpeaking ? t('stopReading') : t('readAloud')}</span>
          </button>

          {/* Language Switcher */}
          <label className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-0.5 font-semibold text-[#14532D] dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            <Globe className="h-3 w-3 text-[#15803D] dark:text-emerald-400" />
            <span className="sr-only">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              aria-label="Select website language"
              className="bg-transparent text-[11px] font-semibold focus:outline-none"
            >
              {(['en', 'kn', 'hi'] as SupportedLanguage[]).map((code) => (
                <option key={code} value={code} className="text-slate-900">
                  {LANGUAGE_LABELS[code].native}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
};
