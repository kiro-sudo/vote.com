'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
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
  const [platformName, setPlatformName] = useState(settings?.platformName || 'Vote.com');
  const [defaultLanguage, setDefaultLanguage] = useState<Language>(
    settings?.defaultLanguage || 'en'
  );
  const [maintenanceMode, setMaintenanceMode] = useState(settings?.maintenanceMode ?? false);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg('');
    setBusy(true);
    try {
      await saveSystemSettings(admin, {
        platformName,
        defaultLanguage,
        maintenanceMode,
      });
      onUpdated({
        id: 'global',
        platformName,
        defaultLanguage,
        maintenanceMode,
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

          <div>
            <label className="block text-sm font-bold text-[#0F172A] mb-2">
              {t.admin.platformNameLabel}
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={platformName}
              onChange={(e) => setPlatformName(e.target.value)}
              className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-[#0F172A] mb-2">
              {t.admin.defaultLanguageLabel}
            </label>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as Language)}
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
              onChange={(e) => setMaintenanceMode(e.target.checked)}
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
