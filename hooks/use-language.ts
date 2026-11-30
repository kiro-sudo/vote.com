'use client';

import { useEffect, useState } from 'react';
import type { Language } from '@/lib/types';

export const LANG_STORAGE_KEY = 'votecom_lang';

export function useLanguagePreference(): [Language, (next: Language) => void] {
  const [language, setLanguage] = useState<Language>('en');

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'my') {
        setLanguage(saved);
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function updateLanguage(next: Language) {
    setLanguage(next);
    window.localStorage.setItem(LANG_STORAGE_KEY, next);
  }

  return [language, updateLanguage];
}
