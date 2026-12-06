'use client';

import { useState } from 'react';
import { AlertCircle, CheckCircle2, Send } from 'lucide-react';
import {
  isValidTelegramUsernameInput,
  normalizeTelegramUsername,
  resolveTelegramSupport,
} from '@/lib/config';
import { getDictionary } from '@/lib/i18n';
import { saveSystemSettings } from '@/lib/voting-service';
import type { AdminRecord, Language, SystemSettingsRecord } from '@/lib/types';
import { AuditLogsView } from './AuditLogsView';

interface SettingsViewProps {
  language: Language;
  admin: AdminRecord;
  settings: SystemSettingsRecord | null;
  onUpdated: (next: SystemSettingsRecord) => void;
}

export function SettingsView({ language, admin, settings, onUpdated }: SettingsViewProps) {
  const t = getDictionary(language);
  const [subTab, setSubTab] = useState<'general' | 'activity'>('general');
  const [platformNameDraft, setPlatformNameDraft] = useState<string | null>(null);
  const [supportTelegramDraft, setSupportTelegramDraft] = useState<string | null>(null);
  const [defaultLanguageDraft, setDefaultLanguageDraft] = useState<Language | null>(null);
  const [maintenanceModeDraft, setMaintenanceModeDraft] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const platformName = platformNameDraft ?? settings?.platformName ?? 'Vote.com';
  const supportTelegram = supportTelegramDraft ?? settings?.supportTelegram ?? '';
  const defaultLanguage = defaultLanguageDraft ?? settings?.defaultLanguage ?? 'en';
  const maintenanceMode = maintenanceModeDraft ?? settings?.maintenanceMode ?? false;

  const previewTelegram = resolveTelegramSupport(
    isValidTelegramUsernameInput(supportTelegram) ? supportTelegram : settings?.supportTelegram
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg('');
    setErrorMsg('');

    if (!isValidTelegramUsernameInput(supportTelegram)) {
      setErrorMsg(t.admin.invalidTelegramUsername);
      return;
    }

    const normalized = normalizeTelegramUsername(supportTelegram);
    const storedTelegram = normalized ? `@${normalized}` : '';

    setBusy(true);
    try {
      await saveSystemSettings(admin, {
        platformName,
        defaultLanguage,
        maintenanceMode,
        supportTelegram: storedTelegram,
      });
      setPlatformNameDraft(null);
      setSupportTelegramDraft(null);
      setDefaultLanguageDraft(null);
      setMaintenanceModeDraft(null);
      onUpdated({
        id: 'global',
        platformName,
        defaultLanguage,
        maintenanceMode,
        supportTelegram: storedTelegram,
        updatedBy: admin.uid,
      });
      setSavedMsg(t.admin.settingsSaved);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
          {t.admin.settingsTitle}
        </h2>

        <div className="inline-flex items-center p-1.5 bg-[#F1F5F9] border border-[#E2E8F0] rounded-[16px] self-start gap-1">
          <button
            type="button"
            onClick={() => setSubTab('general')}
            className={`min-h-[40px] px-4 py-1.5 text-sm font-bold rounded-[12px] transition-colors cursor-pointer ${
              subTab === 'general'
                ? 'bg-[#3B82F6] text-white shadow-sm'
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
            }`}
          >
            {t.admin.settingsTabGeneral}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('activity')}
            className={`min-h-[40px] px-4 py-1.5 text-sm font-bold rounded-[12px] transition-colors cursor-pointer ${
              subTab === 'activity'
                ? 'bg-[#3B82F6] text-white shadow-sm'
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
            }`}
          >
            {t.admin.settingsTabActivity}
          </button>
        </div>
      </div>

      {subTab === 'general' ? (
        <form
          onSubmit={handleSubmit}
          className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-6 sm:p-8 space-y-6 max-w-xl shadow-[0_4px_16px_rgba(15,23,42,0.03)]"
        >
          {savedMsg && (
            <div className="p-4 rounded-[14px] bg-[#DCFCE7] border border-[#22C55E]/50 text-sm font-bold text-[#16A34A] flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-4 rounded-[14px] bg-[#FEE2E2] border border-[#F87171]/60 text-sm font-bold text-[#B91C1C] flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-[#0F172A] mb-2">
              {t.admin.platformNameLabel}
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={platformName}
              onChange={(e) => setPlatformNameDraft(e.target.value)}
              className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
            />
          </div>

          <div>
            <label
              htmlFor="support-telegram-input"
              className="block text-sm font-bold text-[#0F172A] mb-2"
            >
              {t.admin.supportTelegramLabel}
            </label>
            <input
              id="support-telegram-input"
              type="text"
              maxLength={64}
              value={supportTelegram}
              onChange={(e) => {
                setSupportTelegramDraft(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder={t.admin.supportTelegramPlaceholder}
              className="w-full min-h-[48px] px-4 py-2.5 text-base font-mono-num bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
            />
            <p className="mt-2 text-xs leading-relaxed text-[#475569]">
              {t.admin.supportTelegramHint}
            </p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-mono-num font-semibold text-[#3B82F6]">
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>{previewTelegram.url}</span>
            </p>
          </div>

          <div>
            <label className="block text-sm font-bold text-[#0F172A] mb-2">
              {t.admin.defaultLanguageLabel}
            </label>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguageDraft(e.target.value as Language)}
              className="w-full sm:w-auto min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
            >
              <option value="en">English</option>
              <option value="my">မြန်မာ</option>
            </select>
          </div>

          <label className="flex items-start gap-3 cursor-pointer py-2 px-4 rounded-[14px] bg-[#FFFFFF] border border-[#E2E8F0]">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceModeDraft(e.target.checked)}
              className="w-5 h-5 mt-0.5 rounded accent-[#3B82F6]"
            />
            <span className="text-base font-medium text-[#0F172A]">
              {t.admin.maintenanceModeLabel}
            </span>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="skylearn-btn-primary min-h-[52px] px-6 py-3 text-base font-bold disabled:opacity-50"
          >
            {busy ? t.common.saving : t.admin.saveSettingsBtn}
          </button>
        </form>
      ) : (
        <AuditLogsView language={language} />
      )}
    </div>
  );
}
