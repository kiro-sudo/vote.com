'use client';

import Link from 'next/link';
import { getDictionary } from '@/lib/i18n';
import { SUPPORT_EMAIL } from '@/lib/config';
import type { Language } from '@/lib/types';

interface PublicFooterProps {
  language: Language;
  platformName?: string;
  onGoElections?: () => void;
  onGoAccount?: () => void;
}

export function PublicFooter({
  language,
  platformName,
  onGoElections,
  onGoAccount,
}: PublicFooterProps) {
  const t = getDictionary(language);

  return (
    <footer className="bg-[#F8FAFC] border-t border-[#E2E8F0] mt-auto">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-6 py-8 flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-base text-[#475569]">
          {onGoElections ? (
            <button
              type="button"
              onClick={onGoElections}
              className="min-h-[40px] hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap"
            >
              {t.nav.elections}
            </button>
          ) : (
            <Link
              href="/"
              className="min-h-[40px] inline-flex items-center hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap"
            >
              {t.nav.elections}
            </Link>
          )}
          <Link
            href="/terms"
            className="min-h-[40px] inline-flex items-center hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap"
          >
            {t.nav.termsOfService}
          </Link>
          <Link
            href="/contact"
            className="min-h-[40px] inline-flex items-center hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap"
          >
            {t.nav.contact}
          </Link>
          {onGoAccount ? (
            <button
              type="button"
              onClick={onGoAccount}
              className="min-h-[40px] hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap"
            >
              {t.nav.account}
            </button>
          ) : (
            <Link
              href="/?view=account"
              className="min-h-[40px] inline-flex items-center hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap"
            >
              {t.nav.account}
            </Link>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-base text-[#475569] border-t border-[#E2E8F0] pt-5">
          <span>
            © {new Date().getFullYear()} {platformName || t.brand}
          </span>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-[#3B82F6] hover:text-[#1D4ED8] hover:underline transition-colors break-all font-mono-num"
          >
            {SUPPORT_EMAIL}
          </a>
        </div>
      </div>
    </footer>
  );
}
