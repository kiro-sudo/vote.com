'use client';

import type { Language } from '@/lib/types';

interface LanguageSwitcherProps {
  language: Language;
  onChange: (lang: Language) => void;
  variant?: 'light' | 'dark';
}

export function LanguageSwitcher({
  language,
  onChange,
}: LanguageSwitcherProps) {
  return (
    <div
      className="inline-flex items-center p-1 rounded-[12px] bg-[#F1F5F9] border border-[#E2E8F0]"
      role="group"
      aria-label="Language selection"
    >
      <button
        type="button"
        onClick={() => onChange('en')}
        className={`min-h-[40px] px-3 py-1.5 text-sm font-semibold rounded-[8px] transition-colors whitespace-nowrap shrink-0 ${
          language === 'en'
            ? 'bg-[#3B82F6] text-white shadow-sm'
            : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => onChange('my')}
        className={`min-h-[40px] px-3 py-1.5 text-sm font-semibold rounded-[8px] transition-colors whitespace-nowrap shrink-0 ${
          language === 'my'
            ? 'bg-[#3B82F6] text-white shadow-sm'
            : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
        }`}
      >
        မြန်မာ
      </button>
    </div>
  );
}
