'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  Lock,
  Scale,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useLanguagePreference } from '@/hooks/use-language';
import { getDictionary } from '@/lib/i18n';
import { resolveTelegramSupport } from '@/lib/config';
import { loadSystemSettings } from '@/lib/voting-service';
import type { SystemSettingsRecord } from '@/lib/types';
import { SafeImage } from './SafeImage';
import { TrustPageShell } from './TrustPageShell';

export type TrustPageKind =
  | 'about'
  | 'voting-privacy'
  | 'privacy'
  | 'terms'
  | 'contact'
  | 'user-guide';

interface TrustPageContentProps {
  page: TrustPageKind;
}

export function TrustPageContent({ page }: TrustPageContentProps) {
  const [language, setLanguage] = useLanguagePreference();
  const [copiedTelegram, setCopiedTelegram] = useState(false);
  const [settings, setSettings] = useState<SystemSettingsRecord | null>(null);
  const t = getDictionary(language);
  const telegram = resolveTelegramSupport(settings?.supportTelegram);

  useEffect(() => {
    let cancelled = false;
    loadSystemSettings()
      .then((sys) => {
        if (!cancelled && sys) {
          setSettings(sys);
        }
      })
      .catch(() => {
        // Fallback to default support Telegram if settings not yet created
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCopyTelegram() {
    try {
      await navigator.clipboard.writeText(telegram.handle);
      setCopiedTelegram(true);
      window.setTimeout(() => setCopiedTelegram(false), 2000);
    } catch {
      setCopiedTelegram(false);
    }
  }

  if (page === 'user-guide') {
    const activePath = '/user-guide' as const;
    return (
      <TrustPageShell
        language={language}
        onChangeLanguage={setLanguage}
        activePath={activePath}
        platformName={settings?.platformName}
        supportTelegram={settings?.supportTelegram}
      >
        <article className="space-y-8">
          <header className="skylearn-card p-6 sm:p-8">
            <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
              <BookOpen className="w-7 h-7" />
            </div>
            <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
              {t.userGuide.pageTitle}
            </h1>
            <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
              {t.userGuide.pageSubtitle}
            </p>
          </header>

          <div className="space-y-6">
            {t.userGuide.sections.map((section) => (
              <section
                key={section.stepBadge}
                className="skylearn-card skylearn-card-interactive p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
              >
                <div className="md:col-span-5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-[18px] p-2 overflow-hidden">
                  <SafeImage
                    src={section.imageSrc}
                    alt={section.imageAlt}
                    kind="election"
                    className="w-full h-auto aspect-[4/3] object-contain rounded-[12px]"
                  />
                </div>
                <div className="md:col-span-7 space-y-3.5">
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-sm font-bold font-mono-num">
                    {section.stepBadge}
                  </span>
                  <h2 className="font-display text-[24px] leading-[32px] font-bold text-[#0F172A]">
                    {section.heading}
                  </h2>
                  <p className="font-reading text-[18px] leading-[28px] text-[#475569]">
                    {section.description}
                  </p>
                  <ul className="space-y-2.5 pt-1">
                    {section.points.map((point) => (
                      <li
                        key={point}
                        className="flex items-start gap-3 text-base leading-[24px] text-[#0F172A]"
                      >
                        <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-0.5" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
          </div>

          <section className="skylearn-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-[24px] leading-[32px] font-bold text-[#0F172A]">
                {t.userGuide.ctaTitle}
              </h2>
              <p className="text-base leading-[24px] text-[#475569]">
                {t.userGuide.ctaBody}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                href="/?view=account"
                className="min-h-[56px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors whitespace-nowrap"
              >
                {t.userGuide.ctaAccountBtn}
              </Link>
              <Link
                href="/"
                className="skylearn-btn-primary min-h-[56px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-semibold whitespace-nowrap"
              >
                <span>{t.userGuide.ctaElectionsBtn}</span>
                <ArrowRight className="w-5 h-5" />
              </Link>
            </div>
          </section>
        </article>
      </TrustPageShell>
    );
  }

  if (page === 'about') {
    const activePath = '/about' as const;
    return (
      <TrustPageShell
        language={language}
        onChangeLanguage={setLanguage}
        activePath={activePath}
        platformName={settings?.platformName}
        supportTelegram={settings?.supportTelegram}
      >
        <article className="space-y-8">
          <header className="skylearn-card p-6 sm:p-8">
            <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
              <Info className="w-7 h-7" />
            </div>
            <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
              {t.trust.about.title}
            </h1>
            <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
              {t.trust.about.subtitle}
            </p>
          </header>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="skylearn-card p-6">
              <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-3">
                {t.trust.about.whatIsTitle}
              </h2>
              <p className="text-base leading-[26px] text-[#475569]">
                {t.trust.about.whatIsBody}
              </p>
            </div>
            <div className="skylearn-card p-6">
              <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-3">
                {t.trust.about.whyExistsTitle}
              </h2>
              <p className="text-base leading-[26px] text-[#475569]">
                {t.trust.about.whyExistsBody}
              </p>
            </div>
          </section>

          <section className="skylearn-card p-6 sm:p-8">
            <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-5">
              {t.trust.about.servicesTitle}
            </h2>
            <ul className="space-y-4">
              {t.trust.about.servicesList.map((item) => (
                <li key={item} className="flex items-start gap-3.5 text-base leading-[26px] text-[#0F172A]">
                  <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-1" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="skylearn-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A]">
                {t.trust.about.operatorTitle}
              </h2>
              <p className="text-base leading-[26px] text-[#475569]">
                {t.trust.about.operatorBody}
              </p>
              <p className="text-base text-[#475569] pt-1">
                {t.trust.contact.telegramCardTitle}:{' '}
                <a
                  href={telegram.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold font-mono-num text-[#3B82F6] hover:text-[#1D4ED8] hover:underline break-all"
                >
                  {telegram.handle}
                </a>
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                href="/voting-privacy"
                className="min-h-[56px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors whitespace-nowrap"
              >
                {t.nav.votingPrivacy}
              </Link>
              <Link
                href="/contact"
                className="skylearn-btn-primary min-h-[56px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-semibold whitespace-nowrap"
              >
                {t.nav.contact}
                <ArrowRight className="w-5 h-5" />
              </Link>
            </div>
          </section>
        </article>
      </TrustPageShell>
    );
  }

  if (page === 'voting-privacy') {
    const activePath = '/voting-privacy' as const;
    const stepIcons = [UserCheck, Lock, Archive];

    return (
      <TrustPageShell
        language={language}
        onChangeLanguage={setLanguage}
        activePath={activePath}
        platformName={settings?.platformName}
        supportTelegram={settings?.supportTelegram}
      >
        <article className="space-y-8">
          <header className="skylearn-card p-6 sm:p-8">
            <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
              {t.trust.votingPrivacy.title}
            </h1>
            <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
              {t.trust.votingPrivacy.subtitle}
            </p>
          </header>

          <section className="space-y-5">
            <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A]">
              {t.trust.votingPrivacy.flowTitle}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {t.trust.votingPrivacy.flowSteps.map((step, index) => {
                const StepIcon = stepIcons[index] ?? Lock;
                return (
                  <div
                    key={step.title}
                    className="skylearn-card skylearn-card-interactive p-6 flex flex-col"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-4">
                      <StepIcon className="w-7 h-7" />
                    </div>
                    <h3 className="font-display text-[20px] leading-[28px] font-semibold text-[#0F172A] mb-2">
                      {step.title}
                    </h3>
                    <p className="text-base leading-[26px] text-[#475569]">{step.body}</p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="skylearn-card p-6 sm:p-8">
            <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-5">
              {t.trust.votingPrivacy.guaranteesTitle}
            </h2>
            <ul className="space-y-4">
              {t.trust.votingPrivacy.guarantees.map((item) => (
                <li key={item} className="flex items-start gap-3.5 text-base leading-[26px] text-[#0F172A]">
                  <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-1" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-4 skylearn-card p-6">
            <div className="flex flex-wrap items-center gap-6 text-base">
              <Link href="/privacy" className="font-semibold text-[#3B82F6] hover:underline">
                {t.nav.privacyPolicy}
              </Link>
              <Link href="/terms" className="font-semibold text-[#475569] hover:text-[#0F172A] hover:underline">
                {t.nav.termsOfService}
              </Link>
            </div>
            <Link
              href="/"
              className="skylearn-btn-primary min-h-[56px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-semibold"
            >
              {t.nav.elections}
              <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </article>
      </TrustPageShell>
    );
  }

  if (page === 'privacy') {
    const activePath = '/privacy' as const;
    return (
      <TrustPageShell
        language={language}
        onChangeLanguage={setLanguage}
        activePath={activePath}
        platformName={settings?.platformName}
        supportTelegram={settings?.supportTelegram}
      >
        <article className="space-y-8">
          <header className="skylearn-card p-6 sm:p-8">
            <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
              <FileText className="w-7 h-7" />
            </div>
            <p className="text-base font-medium font-mono-num text-[#475569] mb-2">{t.trust.lastUpdated}</p>
            <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
              {t.trust.privacy.title}
            </h1>
            <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
              {t.trust.privacy.subtitle}
            </p>
          </header>

          <div className="skylearn-card divide-y divide-[#E2E8F0]">
            {t.trust.privacy.sections.map((section) => (
              <section key={section.heading} className="p-6 sm:p-8 space-y-3">
                <h2 className="font-display text-[22px] leading-[30px] font-semibold text-[#0F172A]">
                  {section.heading}
                </h2>
                <div className="space-y-3">
                  {section.paragraphs.map((p) => (
                    <p key={p} className="font-reading text-[18px] leading-[30px] text-[#475569]">
                      {p}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <section className="skylearn-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-base text-[#475569]">
              <span className="font-semibold text-[#0F172A]">{t.trust.contact.telegramCardTitle}: </span>
              <a
                href={telegram.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold font-mono-num text-[#3B82F6] hover:underline break-all"
              >
                {telegram.handle}
              </a>
            </div>
            <Link
              href="/contact"
              className="min-h-[56px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors whitespace-nowrap"
            >
              {t.nav.contact}
            </Link>
          </section>
        </article>
      </TrustPageShell>
    );
  }

  if (page === 'terms') {
    const activePath = '/terms' as const;
    return (
      <TrustPageShell
        language={language}
        onChangeLanguage={setLanguage}
        activePath={activePath}
        platformName={settings?.platformName}
        supportTelegram={settings?.supportTelegram}
      >
        <article className="space-y-8">
          <header className="skylearn-card p-6 sm:p-8">
            <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
              <Scale className="w-7 h-7" />
            </div>
            <p className="text-base font-medium font-mono-num text-[#475569] mb-2">{t.trust.lastUpdated}</p>
            <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
              {t.trust.terms.title}
            </h1>
            <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
              {t.trust.terms.subtitle}
            </p>
          </header>

          <div className="skylearn-card divide-y divide-[#E2E8F0]">
            {t.trust.terms.sections.map((section) => (
              <section key={section.heading} className="p-6 sm:p-8 space-y-3">
                <h2 className="font-display text-[22px] leading-[30px] font-semibold text-[#0F172A]">
                  {section.heading}
                </h2>
                <div className="space-y-3">
                  {section.paragraphs.map((p) => (
                    <p key={p} className="font-reading text-[18px] leading-[30px] text-[#475569]">
                      {p}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </article>
      </TrustPageShell>
    );
  }

  const activePath = '/contact' as const;
  return (
    <TrustPageShell
      language={language}
      onChangeLanguage={setLanguage}
      activePath={activePath}
      platformName={settings?.platformName}
      supportTelegram={settings?.supportTelegram}
    >
      <article className="space-y-8">
        <header className="skylearn-card p-6 sm:p-8">
          <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
            <Send className="w-7 h-7" />
          </div>
          <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
            {t.trust.contact.title}
          </h1>
          <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
            {t.trust.contact.subtitle}
          </p>
        </header>

        <section className="skylearn-card p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-2">
              {t.trust.contact.telegramCardTitle}
            </h2>
            <p className="text-base leading-[26px] text-[#475569]">
              {t.trust.contact.telegramCardBody}
            </p>
          </div>

          <div className="bg-[#F1F5F9] border border-[#E2E8F0] rounded-[16px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-base font-mono-num font-semibold text-[#0F172A] break-all">
              {telegram.handle}
            </span>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleCopyTelegram}
                className="min-h-[56px] inline-flex items-center gap-2 px-4 py-2.5 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-[16px] transition-colors cursor-pointer"
              >
                {copiedTelegram ? (
                  <Check className="w-5 h-5 text-[#16A34A]" />
                ) : (
                  <Copy className="w-5 h-5 text-[#3B82F6]" />
                )}
                {telegram.handle}
              </button>
              <a
                href={telegram.url}
                target="_blank"
                rel="noopener noreferrer"
                className="skylearn-btn-primary min-h-[56px] inline-flex items-center gap-2 px-6 py-2.5 text-base font-semibold"
              >
                <Send className="w-5 h-5" />
                {t.trust.contact.openTelegramBtn}
              </a>
            </div>
          </div>
        </section>

        <section className="skylearn-card p-6 sm:p-8">
          <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A] mb-5">
            {t.trust.contact.topicsTitle}
          </h2>
          <ul className="space-y-4">
            {t.trust.contact.topics.map((topic) => (
              <li key={topic} className="flex items-start gap-3.5 text-base leading-[26px] text-[#0F172A]">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-1" />
                <span>{topic}</span>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </TrustPageShell>
  );
}
