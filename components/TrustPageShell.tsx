'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Menu, Vote, X } from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import type { Language } from '@/lib/types';
import { LanguageSwitcher } from './LanguageSwitcher';
import { PublicFooter } from './PublicFooter';

interface TrustPageShellProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  activePath: '/about' | '/privacy' | '/terms' | '/voting-privacy' | '/contact' | '/user-guide';
  platformName?: string;
  supportTelegram?: string;
  children: React.ReactNode;
}

export function TrustPageShell({
  language,
  onChangeLanguage,
  activePath,
  platformName,
  supportTelegram,
  children,
}: TrustPageShellProps) {
  const t = getDictionary(language);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] flex flex-col">
      <header className="bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E2E8F0] sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-6 h-20 flex items-center justify-between gap-8">
          <Link href="/" className="flex items-center gap-3 shrink-0 whitespace-nowrap">
            <span className="w-10 h-10 rounded-[14px] bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center shrink-0">
              <Vote className="w-5 h-5" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              {t.brand}
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-base font-medium">
            <Link
              href="/"
              className="min-h-[44px] inline-flex items-center px-1 text-[#475569] hover:text-[#3B82F6] hover:underline transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.elections}
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <LanguageSwitcher language={language} onChange={onChangeLanguage} />

            <Link
              href="/?view=account"
              className="hidden md:inline-flex skylearn-btn-primary min-h-[48px] items-center px-5 py-2.5 text-base font-semibold whitespace-nowrap shrink-0"
            >
              {t.nav.signIn}
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={t.nav.menu}
              className="md:hidden min-h-[48px] min-w-[48px] flex items-center justify-center rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4 space-y-2">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="block w-full min-h-[56px] px-4 py-3.5 rounded-[16px] text-base font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              {t.nav.elections}
            </Link>
            <Link
              href="/user-guide"
              onClick={() => setMobileMenuOpen(false)}
              className={`block w-full min-h-[56px] px-4 py-3.5 rounded-[16px] text-base font-medium ${
                activePath === '/user-guide'
                  ? 'bg-[#DBEAFE] text-[#1D4ED8] font-bold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              {t.nav.userGuide}
            </Link>
            <Link
              href="/terms"
              onClick={() => setMobileMenuOpen(false)}
              className={`block w-full min-h-[56px] px-4 py-3.5 rounded-[16px] text-base font-medium ${
                activePath === '/terms'
                  ? 'bg-[#DBEAFE] text-[#1D4ED8] font-bold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              {t.nav.termsOfService}
            </Link>
            <Link
              href="/contact"
              onClick={() => setMobileMenuOpen(false)}
              className={`block w-full min-h-[56px] px-4 py-3.5 rounded-[16px] text-base font-medium ${
                activePath === '/contact'
                  ? 'bg-[#DBEAFE] text-[#1D4ED8] font-bold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              {t.nav.contact}
            </Link>
            <Link
              href="/?view=account"
              onClick={() => setMobileMenuOpen(false)}
              className="block w-full min-h-[56px] px-4 py-3.5 rounded-[16px] text-base font-semibold bg-[#3B82F6] text-white text-center"
            >
              {t.nav.signIn}
            </Link>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-5 sm:px-6 py-10 sm:py-12">
        <div className="mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors min-h-[56px]"
          >
            <ArrowLeft className="w-5 h-5" />
            {t.auth.backToElectionsBtn}
          </Link>
        </div>
        {children}
      </main>

      <PublicFooter
        language={language}
        platformName={platformName}
        supportTelegram={supportTelegram}
      />
    </div>
  );
}
