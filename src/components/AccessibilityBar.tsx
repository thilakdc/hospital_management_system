import React from 'react';
import { Contrast, Globe, PauseCircle, Volume2, VolumeX } from 'lucide-react';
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
      className="border-b border-[#CBE6F5] bg-[#E8F4FC] text-[#04395E] dark:border-sky-900/70 dark:bg-[#071926] dark:text-sky-100"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-6">
        <div className="flex items-center gap-2 font-medium text-[#04395E] dark:text-sky-200">
          <span className="inline-flex h-2 w-2 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
          <span className="font-bold text-red-700 dark:text-red-400">{t('emergencyBannerTitle')}</span>
          <span className="hidden md:inline text-[#075B8E] dark:text-sky-200/80">
            · {t('emergencyBannerSub')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Font Scale */}
          <div className="inline-flex items-center rounded-lg border border-[#CBE6F5] bg-white p-0.5 dark:border-sky-800 dark:bg-sky-950">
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
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                  fontScale === btn.id
                    ? 'bg-[#04395E] text-white dark:bg-[#075B8E]'
                    : 'text-[#04395E] hover:bg-[#E8F4FC] dark:text-sky-200 dark:hover:bg-sky-900'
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
                ? 'border-[#04395E] bg-[#04395E] text-white'
                : 'border-[#CBE6F5] bg-white text-[#04395E] hover:bg-[#E8F4FC] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
            }`}
          >
            <Contrast className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('highContrast')}</span>
          </button>

          {/* Reduced Motion */}
          <button
            type="button"
            onClick={toggleReducedMotion}
            aria-pressed={reducedMotion}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
              reducedMotion
                ? 'border-[#04395E] bg-[#04395E] text-white'
                : 'border-[#CBE6F5] bg-white text-[#04395E] hover:bg-[#E8F4FC] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
            }`}
          >
            <PauseCircle className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t('reducedMotion')}</span>
          </button>

          {/* Read Aloud */}
          <button
            type="button"
            onClick={() => (isSpeaking ? stopSpeaking() : speakText(summary))}
            aria-pressed={isSpeaking}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition-colors ${
              isSpeaking
                ? 'border-red-600 bg-red-600 text-white'
                : 'border-[#CBE6F5] bg-white text-[#04395E] hover:bg-[#E8F4FC] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
            }`}
          >
            {isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            <span>{isSpeaking ? t('stopReading') : t('readAloud')}</span>
          </button>

          {/* Language Switcher */}
          <label className="inline-flex items-center gap-1 rounded-lg border border-[#CBE6F5] bg-white px-2 py-0.5 font-semibold text-[#04395E] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200">
            <Globe className="h-3.5 w-3.5 text-[#0D9488] dark:text-teal-400" />
            <span className="sr-only">Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              aria-label="Select website language"
              className="bg-transparent text-xs font-semibold focus:outline-none"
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
