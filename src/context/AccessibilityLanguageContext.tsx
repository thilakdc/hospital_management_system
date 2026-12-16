import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { LANGUAGE_LABELS, translateKey, type SupportedLanguage } from '../lib/i18n';

export type FontScaleMode = 'normal' | 'large' | 'xlarge';

interface AccessibilityLanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: string) => string;
  fontScale: FontScaleMode;
  setFontScale: (mode: FontScaleMode) => void;
  highContrast: boolean;
  toggleHighContrast: () => void;
  reducedMotion: boolean;
  toggleReducedMotion: () => void;
  isSpeaking: boolean;
  speakText: (text: string) => void;
  stopSpeaking: () => void;
}

const AccessibilityLanguageContext = createContext<AccessibilityLanguageContextValue | null>(null);

const A11Y_STORAGE_KEY = 'lifepulse_a11y_prefs';

export const AccessibilityLanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>('en');
  const [fontScale, setFontScaleState] = useState<FontScaleMode>('normal');
  const [highContrast, setHighContrast] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(A11Y_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<{
          language: SupportedLanguage;
          fontScale: FontScaleMode;
          highContrast: boolean;
          reducedMotion: boolean;
        }>;
        if (parsed.language && ['en', 'kn', 'hi'].includes(parsed.language)) {
          setLanguageState(parsed.language);
        }
        if (parsed.fontScale && ['normal', 'large', 'xlarge'].includes(parsed.fontScale)) {
          setFontScaleState(parsed.fontScale);
        }
        if (typeof parsed.highContrast === 'boolean') setHighContrast(parsed.highContrast);
        if (typeof parsed.reducedMotion === 'boolean') setReducedMotion(parsed.reducedMotion);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        A11Y_STORAGE_KEY,
        JSON.stringify({ language, fontScale, highContrast, reducedMotion })
      );
    } catch {
      // ignore storage errors
    }

    const root = document.documentElement;
    root.lang = language;
    root.classList.remove('a11y-text-large', 'a11y-text-xlarge');
    if (fontScale === 'large') root.classList.add('a11y-text-large');
    if (fontScale === 'xlarge') root.classList.add('a11y-text-xlarge');
    root.classList.toggle('a11y-high-contrast', highContrast);
    root.classList.toggle('a11y-reduced-motion', reducedMotion);
  }, [language, fontScale, highContrast, reducedMotion]);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
  }, []);

  const setFontScale = useCallback((mode: FontScaleMode) => {
    setFontScaleState(mode);
  }, []);

  const toggleHighContrast = useCallback(() => {
    setHighContrast((prev) => !prev);
  }, []);

  const toggleReducedMotion = useCallback(() => {
    setReducedMotion((prev) => !prev);
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANGUAGE_LABELS[language].ttsLocale;
      utterance.rate = 0.96;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [language]
  );

  const t = useCallback((key: string) => translateKey(language, key), [language]);

  return (
    <AccessibilityLanguageContext.Provider
      value={{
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
      }}
    >
      {children}
    </AccessibilityLanguageContext.Provider>
  );
};

export function useAccessibilityLanguage() {
  const ctx = useContext(AccessibilityLanguageContext);
  if (!ctx) {
    throw new Error('useAccessibilityLanguage must be used within AccessibilityLanguageProvider');
  }
  return ctx;
}
