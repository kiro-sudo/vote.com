'use client';

import { useEffect, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Play,
  Square,
  Eye,
  EyeOff,
  Upload,
  Lock,
  Layers,
  AlertTriangle,
} from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import { uploadPlatformImage } from '@/lib/storage-service';
import {
  createElection,
  deleteElection,
  getCategories,
  transitionElectionStatus,
  updateElectionDetails,
} from '@/lib/voting-service';
import {
  generateSafeId,
  MAX_CATEGORIES,
  MAX_CATEGORY_TOTAL_SELECTIONS,
} from '@/lib/validators';
import type {
  AdminRecord,
  ElectionCategoryInput,
  ElectionCategoryRecord,
  ElectionRecord,
  ElectionStatus,
  EligibilityMode,
  Language,
  VotingMode,
} from '@/lib/types';
import { SafeImage } from '../SafeImage';

interface ElectionManagerProps {
  language: Language;
  admin: AdminRecord;
  elections: ElectionRecord[];
}

interface ElectionFormState {
  id?: string;
  titleEn: string;
  titleMy: string;
  descriptionEn: string;
  descriptionMy: string;
  imageUrl: string;
  startAt: string;
  endAt: string;
  status: ElectionStatus;
  isPublished: boolean;
  votingLimit: number;
  votingMode: VotingMode;
  categories: ElectionCategoryInput[];
  isLockedStructure: boolean;
  eligibilityMode: EligibilityMode;
}

function makeEmptyCategory(displayOrder: number): ElectionCategoryInput {
  return {
    id: generateSafeId('cat'),
    nameEn: '',
    nameMy: '',
    requiredSelections: 1,
    displayOrder,
  };
}

function defaultFormState(): ElectionFormState {
  const now = new Date();
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  const end = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const toLocalInput = (d: Date) =>
    new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  return {
    titleEn: '',
    titleMy: '',
    descriptionEn: '',
    descriptionMy: '',
    imageUrl: '',
    startAt: toLocalInput(start),
    endAt: toLocalInput(end),
    status: 'upcoming',
    isPublished: false,
    votingLimit: 1,
    votingMode: 'simple',
    categories: [],
    isLockedStructure: false,
    eligibilityMode: 'all_verified',
  };
}

export function ElectionManager({ language, admin, elections }: ElectionManagerProps) {
  const t = getDictionary(language);
  const isSuper = admin.role === 'super_admin';
  const canEdit = isSuper || admin.permissions.editElection;
  const canStart = isSuper || admin.permissions.startVoting;
  const canStop = isSuper || admin.permissions.stopVoting;

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ElectionFormState>(defaultFormState);
  const [loadingFormCategories, setLoadingFormCategories] = useState(false);
  const [viewingElection, setViewingElection] = useState<ElectionRecord | null>(null);
  const [viewCatState, setViewCatState] = useState<{
    electionId: string;
    list: ElectionCategoryRecord[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const viewingElectionId = viewingElection?.id ?? '';
  const viewingElectionMode = viewingElection?.votingMode;

  useEffect(() => {
    if (!viewingElectionId || viewingElectionMode !== 'category') return;
    let active = true;
    getCategories(viewingElectionId)
      .then((list) => {
        if (active) setViewCatState({ electionId: viewingElectionId, list });
      })
      .catch(() => {
        if (active) setViewCatState({ electionId: viewingElectionId, list: [] });
      });
    return () => {
      active = false;
    };
  }, [viewingElectionId, viewingElectionMode]);

  const viewingCategories =
    viewingElection && viewCatState?.electionId === viewingElection.id ? viewCatState.list : [];

  function openCreate() {
    setForm(defaultFormState());
    setLoadingFormCategories(false);
    setErrorMsg('');
    setFormOpen(true);
  }

  async function openEdit(elec: ElectionRecord) {
    const mode: VotingMode = elec.votingMode === 'category' ? 'category' : 'simple';
    const isLocked = elec.status !== 'upcoming' || (elec.totalVotes || 0) > 0;

    setForm({
      id: elec.id,
      titleEn: elec.titleEn,
      titleMy: elec.titleMy,
      descriptionEn: elec.descriptionEn,
      descriptionMy: elec.descriptionMy,
      imageUrl: elec.imageUrl,
      startAt: elec.startAt,
      endAt: elec.endAt,
      status: elec.status,
      isPublished: elec.isPublished,
      votingLimit: elec.votingLimit,
      votingMode: mode,
      categories: [],
      isLockedStructure: isLocked,
      eligibilityMode: elec.eligibilityMode,
    });
    setErrorMsg('');
    setFormOpen(true);

    if (mode === 'category') {
      setLoadingFormCategories(true);
      try {
        const cats = await getCategories(elec.id);
        setForm((prev) =>
          prev.id === elec.id
            ? {
                ...prev,
                categories: cats.map((c, idx) => ({
                  id: c.id,
                  nameEn: c.nameEn,
                  nameMy: c.nameMy,
                  requiredSelections: c.requiredSelections,
                  displayOrder: Number.isInteger(c.displayOrder) ? c.displayOrder : idx,
                })),
              }
            : prev
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load voting categories.');
      } finally {
        setLoadingFormCategories(false);
      }
    } else {
      setLoadingFormCategories(false);
    }
  }

  function handleSelectVotingMode(nextMode: VotingMode) {
    if (form.isLockedStructure) return;
    setForm((prev) => {
      if (nextMode === 'category' && prev.categories.length === 0) {
        return {
          ...prev,
          votingMode: 'category',
          categories: [makeEmptyCategory(0), makeEmptyCategory(1)],
        };
      }
      return { ...prev, votingMode: nextMode };
    });
  }

  function handleAddCategory() {
    if (form.isLockedStructure || form.categories.length >= MAX_CATEGORIES) return;
    setForm((prev) => ({
      ...prev,
      categories: [...prev.categories, makeEmptyCategory(prev.categories.length)],
    }));
  }

  function handleUpdateCategory(idx: number, patch: Partial<ElectionCategoryInput>) {
    if (form.isLockedStructure) return;
    setForm((prev) => ({
      ...prev,
      categories: prev.categories.map((cat, i) => (i === idx ? { ...cat, ...patch } : cat)),
    }));
  }

  function handleRemoveCategory(idx: number) {
    if (form.isLockedStructure || form.categories.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      categories: prev.categories
        .filter((_, i) => i !== idx)
        .map((cat, i) => ({ ...cat, displayOrder: i })),
    }));
  }

  async function handleImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploading(true);
    try {
      const res = await uploadPlatformImage(file, 'elections', form.id || 'draft');
      setForm((prev) => ({ ...prev, imageUrl: res.url }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      e.target.value = '';
      setUploading(false);
    }
  }

  const totalCategorySelections = form.categories.reduce(
    (sum, c) => sum + (Number(c.requiredSelections) || 0),
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const normalizedCategories =
        form.votingMode === 'category'
          ? form.categories.map((c, idx) => ({
              id: c.id || generateSafeId('cat'),
              nameEn: c.nameEn.trim(),
              nameMy: c.nameMy.trim(),
              requiredSelections: Number(c.requiredSelections) || 1,
              displayOrder: idx,
            }))
          : undefined;

      const effectiveLimit =
        form.votingMode === 'category'
          ? (normalizedCategories ?? []).reduce((sum, c) => sum + c.requiredSelections, 0)
          : Number(form.votingLimit);

      if (form.id) {
        await updateElectionDetails(admin, form.id, {
          titleEn: form.titleEn,
          titleMy: form.titleMy,
          descriptionEn: form.descriptionEn,
          descriptionMy: form.descriptionMy,
          imageUrl: form.imageUrl,
          startAt: form.startAt,
          endAt: form.endAt,
          status: isSuper ? form.status : undefined,
          isPublished: form.isPublished,
          votingLimit: effectiveLimit,
          votingMode: form.votingMode,
          categories: normalizedCategories,
          eligibilityMode: form.eligibilityMode,
        });
      } else {
        await createElection(admin, {
          titleEn: form.titleEn,
          titleMy: form.titleMy,
          descriptionEn: form.descriptionEn,
          descriptionMy: form.descriptionMy,
          imageUrl: form.imageUrl,
          startAt: form.startAt,
          endAt: form.endAt,
          status: form.status,
          isPublished: form.isPublished,
          votingLimit: effectiveLimit,
          votingMode: form.votingMode,
          categories: normalizedCategories,
          eligibilityMode: form.eligibilityMode,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save election.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePublish(elec: ElectionRecord) {
    setBusy(true);
    try {
      await updateElectionDetails(admin, elec.id, {
        titleEn: elec.titleEn,
        titleMy: elec.titleMy,
        descriptionEn: elec.descriptionEn,
        descriptionMy: elec.descriptionMy,
        imageUrl: elec.imageUrl,
        startAt: elec.startAt,
        endAt: elec.endAt,
        status: isSuper ? elec.status : undefined,
        isPublished: !elec.isPublished,
        votingLimit: elec.votingLimit,
        eligibilityMode: elec.eligibilityMode,
      });
    } finally {
      setBusy(false);
    }
  }

  function renderStatusText(status: ElectionStatus) {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#16A34A] font-bold text-xs">
          {t.elections.statusActive}
        </span>
      );
    }
    if (status === 'upcoming') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] font-bold text-xs">
          {t.elections.statusUpcoming}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#475569] font-bold text-xs">
        {t.elections.statusEnded}
      </span>
    );
  }

  function renderActions(elec: ElectionRecord) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setViewingElection(elec)}
          className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-[#3B82F6]" />
          {t.admin.viewElectionBtn}
        </button>
        {canEdit && (
          <button
            type="button"
            onClick={() => handleTogglePublish(elec)}
            className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {elec.isPublished ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[#475569]" />
                {t.admin.unpublishBtn}
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-[#3B82F6]" />
                {t.admin.publishBtn}
              </>
            )}
          </button>
        )}
        {canStart && elec.status !== 'active' && (
          <button
            type="button"
            onClick={() => transitionElectionStatus(admin, elec.id, 'active')}
            className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#16A34A] border border-[#22C55E]/50 bg-[#DCFCE7] hover:bg-[#BBF7D0]/70 rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {t.admin.startVotingBtn}
          </button>
        )}
        {canStop && elec.status === 'active' && (
          <button
            type="button"
            onClick={() => transitionElectionStatus(admin, elec.id, 'ended')}
            className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            {t.admin.stopVotingBtn}
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => openEdit(elec)}
            className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#3B82F6]" />
            {t.admin.editElectionBtn}
          </button>
        )}
        {isSuper && (
          <button
            type="button"
            onClick={() => setConfirmDeleteId(elec.id)}
            className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t.admin.deleteElectionBtn}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
          {t.admin.electionsTitle}
        </h2>
        {isSuper && (
          <button
            type="button"
            onClick={openCreate}
            className="skylearn-btn-primary min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 text-[15px] font-bold self-start"
          >
            <Plus className="w-5 h-5" />
            {t.admin.createElectionBtn}
          </button>
        )}
      </div>

      {/* Grouped Add / Edit Election Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-6 sm:p-8 space-y-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)]"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <h3 className="font-display text-xl font-bold text-[#0F172A]">
              {form.id ? t.admin.editElectionBtn : t.admin.createElectionBtn}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-sm font-bold text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              {t.common.close}
            </button>
          </div>

          {errorMsg && (
            <div className="p-4 rounded-[14px] bg-[#FEE2E2] border border-[#F87171] text-sm font-bold text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {/* Group 1: Details */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              {t.admin.formGroupDetails}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.titleEnLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={form.titleEn}
                  onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                  className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.titleMyLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={400}
                  value={form.titleMy}
                  onChange={(e) => setForm({ ...form, titleMy: e.target.value })}
                  className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.descEnLabel}
                </label>
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={form.descriptionEn}
                  onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })}
                  className="w-full px-4 py-3 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.descMyLabel}
                </label>
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={form.descriptionMy}
                  onChange={(e) => setForm({ ...form, descriptionMy: e.target.value })}
                  className="w-full px-4 py-3 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>
            </div>
          </div>

          {/* Group 2: Schedule & Rules */}
          <div className="space-y-4 pt-5 border-t border-[#E2E8F0]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              {t.admin.formGroupSchedule}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.startAtLabel}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={form.startAt}
                  onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                  className="w-full min-h-[48px] px-4 py-2.5 text-base font-mono-num bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.endAtLabel}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={form.endAt}
                  onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                  className="w-full min-h-[48px] px-4 py-2.5 text-base font-mono-num bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>

              {form.votingMode === 'simple' ? (
                <div>
                  <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                    {t.admin.votingLimitLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    disabled={form.isLockedStructure}
                    value={form.votingLimit}
                    onChange={(e) => setForm({ ...form, votingLimit: Number(e.target.value) || 1 })}
                    className="w-full min-h-[48px] px-4 py-2.5 text-base font-mono-num bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE] disabled:opacity-50"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                    {t.admin.totalRequiredLabel}
                  </label>
                  <div className="min-h-[48px] px-4 py-2.5 flex items-center justify-between bg-[#FFFFFF] border border-[#E2E8F0] rounded-[12px]">
                    <span className="text-base font-mono-num font-bold text-[#1D4ED8]">
                      {totalCategorySelections}
                    </span>
                    <span className="text-xs font-mono-num text-[#475569]">
                      / {MAX_CATEGORY_TOTAL_SELECTIONS} max
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Voting Mode Selection */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-sm font-bold text-[#0F172A]">
                  {t.admin.votingModeLabel}
                </label>
                {form.isLockedStructure && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#475569]">
                    <Lock className="w-3.5 h-3.5 text-[#3B82F6]" />
                    {t.admin.votingStructureLockedNotice}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  disabled={form.isLockedStructure}
                  onClick={() => handleSelectVotingMode('simple')}
                  className={`text-left p-5 rounded-[16px] border-2 transition-all cursor-pointer ${
                    form.votingMode === 'simple'
                      ? 'bg-[#DBEAFE]/55 border-[#3B82F6] shadow-[0_8px_20px_rgba(59,130,246,0.12)]'
                      : 'bg-[#FFFFFF] border-[#E2E8F0] hover:border-[#94A3B8]'
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-[#0F172A]">
                      {t.admin.votingModeSimple}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 ${
                        form.votingMode === 'simple'
                          ? 'bg-[#3B82F6] border-[#3B82F6]'
                          : 'border-[#94A3B8]'
                      }`}
                    />
                  </div>
                  <p className="text-sm text-[#475569] mt-1">{t.admin.votingModeSimpleDesc}</p>
                </button>

                <button
                  type="button"
                  disabled={form.isLockedStructure}
                  onClick={() => handleSelectVotingMode('category')}
                  className={`text-left p-5 rounded-[16px] border-2 transition-all cursor-pointer ${
                    form.votingMode === 'category'
                      ? 'bg-[#DBEAFE]/55 border-[#3B82F6] shadow-[0_8px_20px_rgba(59,130,246,0.12)]'
                      : 'bg-[#FFFFFF] border-[#E2E8F0] hover:border-[#94A3B8]'
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-[#0F172A]">
                      {t.admin.votingModeCategory}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 ${
                        form.votingMode === 'category'
                          ? 'bg-[#3B82F6] border-[#3B82F6]'
                          : 'border-[#94A3B8]'
                      }`}
                    />
                  </div>
                  <p className="text-sm text-[#475569] mt-1">{t.admin.votingModeCategoryDesc}</p>
                </button>
              </div>
            </div>

            {/* Category Builder (Mode B) */}
            {form.votingMode === 'category' && (
              <div className="bg-[#F1F5F9] border border-[#E2E8F0] rounded-[16px] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h5 className="font-display text-base font-bold text-[#0F172A] flex items-center gap-2">
                      <Layers className="w-5 h-5 text-[#A855F7]" />
                      {t.admin.categoriesSectionTitle}
                    </h5>
                    <p className="text-sm text-[#475569] mt-0.5">{t.admin.categoryLimitNote}</p>
                  </div>
                  {!form.isLockedStructure && form.categories.length < MAX_CATEGORIES && (
                    <button
                      type="button"
                      onClick={handleAddCategory}
                      className="skylearn-btn-primary min-h-[40px] inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-bold self-start sm:self-auto"
                    >
                      <Plus className="w-4 h-4" />
                      {t.admin.addCategoryBtn}
                    </button>
                  )}
                </div>

                {loadingFormCategories ? (
                  <p className="text-sm text-[#475569] py-2">{t.common.loading}</p>
                ) : (
                  <div className="space-y-3">
                    {form.categories.map((cat, idx) => (
                      <div
                        key={cat.id}
                        className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[16px] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                      >
                        <div className="md:col-span-4">
                          <label className="block text-xs font-bold text-[#475569] mb-1">
                            {t.admin.categoryNameEnLabel}
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={120}
                            disabled={form.isLockedStructure}
                            value={cat.nameEn}
                            onChange={(e) => handleUpdateCategory(idx, { nameEn: e.target.value })}
                            placeholder="e.g. Male"
                            className="w-full min-h-[44px] px-3 py-2 text-base bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE] disabled:opacity-60"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs font-bold text-[#475569] mb-1">
                            {t.admin.categoryNameMyLabel}
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={240}
                            disabled={form.isLockedStructure}
                            value={cat.nameMy}
                            onChange={(e) => handleUpdateCategory(idx, { nameMy: e.target.value })}
                            placeholder="ဥပမာ - အမျိုးသား"
                            className="w-full min-h-[44px] px-3 py-2 text-base bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE] disabled:opacity-60"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-bold text-[#475569] mb-1">
                            {t.admin.categoryRequiredLabel}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={MAX_CATEGORY_TOTAL_SELECTIONS}
                            required
                            disabled={form.isLockedStructure}
                            value={cat.requiredSelections}
                            onChange={(e) =>
                              handleUpdateCategory(idx, {
                                requiredSelections: Math.max(
                                  1,
                                  Math.min(MAX_CATEGORY_TOTAL_SELECTIONS, Number(e.target.value) || 1)
                                ),
                              })
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-base font-mono-num bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE] disabled:opacity-60"
                          />
                        </div>
                        <div className="md:col-span-2 flex justify-end">
                          <button
                            type="button"
                            disabled={form.isLockedStructure || form.categories.length <= 1}
                            onClick={() => handleRemoveCategory(idx)}
                            className="w-full md:w-auto min-h-[44px] px-3 py-2 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] inline-flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.admin.removeCategoryBtn}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {totalCategorySelections > MAX_CATEGORY_TOTAL_SELECTIONS && (
                  <div className="p-3.5 rounded-[12px] bg-[#FEE2E2] border border-[#F87171] text-sm font-bold text-[#B91C1C]">
                    {t.admin.categoryLimitNote} ({totalCategorySelections}/{MAX_CATEGORY_TOTAL_SELECTIONS})
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                  {t.admin.eligibilityModeLabel}
                </label>
                <select
                  value={form.eligibilityMode}
                  onChange={(e) =>
                    setForm({ ...form, eligibilityMode: e.target.value as EligibilityMode })
                  }
                  className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                >
                  <option value="all_verified">{t.admin.eligibilityAll}</option>
                  <option value="restricted">{t.admin.eligibilityRestricted}</option>
                </select>
              </div>

              {isSuper && (
                <div>
                  <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                    {t.admin.statusFieldLabel}
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as ElectionStatus })}
                    className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                  >
                    <option value="upcoming">{t.elections.statusUpcoming}</option>
                    <option value="active">{t.elections.statusActive}</option>
                    <option value="ended">{t.elections.statusEnded}</option>
                  </select>
                </div>
              )}

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-3 text-base font-bold text-[#0F172A] cursor-pointer min-h-[48px] px-4 py-2 rounded-[12px] bg-[#FFFFFF] border border-[#E2E8F0] w-full">
                  <input
                    type="checkbox"
                    checked={form.isPublished}
                    onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                    className="w-5 h-5 rounded accent-[#3B82F6]"
                  />
                  {t.admin.publishedLabel}
                </label>
              </div>
            </div>
          </div>

          {/* Group 3: Media */}
          <div className="space-y-3 pt-5 border-t border-[#E2E8F0]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              {t.admin.formGroupMedia}
            </h4>
            <div className="flex flex-col sm:flex-row gap-3">
              <label className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] cursor-pointer shrink-0">
                <Upload className="w-4 h-4 text-[#3B82F6]" />
                {uploading ? t.common.loading : t.admin.uploadImageBtn}
                <input
                  type="file"
                  accept="image/webp,image/jpeg,image/png,image/avif,image/gif"
                  onChange={handleImageFile}
                  className="hidden"
                />
              </label>
              <input
                type="url"
                value={form.imageUrl.startsWith('data:') ? '' : form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                placeholder={t.admin.imageUrlPlaceholder}
                className="flex-1 min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] placeholder:text-[#94A3B8] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
            <p className="text-xs text-[#475569]">{t.admin.webpFormatHint}</p>
            {form.imageUrl && (
              <div className="flex items-center gap-3 p-3 bg-[#FFFFFF] border border-[#E2E8F0] rounded-[14px]">
                <div className="w-32 h-20 rounded-[10px] overflow-hidden bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center shrink-0">
                  <SafeImage
                    src={form.imageUrl}
                    alt={form.titleEn || t.admin.imageLabel}
                    kind="election"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-xs font-bold font-mono-num">
                    {form.imageUrl.startsWith('data:image/webp') || form.imageUrl.includes('.webp')
                      ? 'WebP'
                      : 'Image'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] rounded-[10px] cursor-pointer shrink-0"
                >
                  {t.admin.removePhotoBtn}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={busy || uploading}
              className="skylearn-btn-primary min-h-[52px] px-6 py-2.5 text-base font-bold disabled:opacity-50"
            >
              {busy ? t.common.saving : t.admin.saveElectionBtn}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[52px] px-5 py-2.5 text-base font-bold text-[#475569] hover:text-[#0F172A] rounded-[16px] cursor-pointer"
            >
              {t.common.cancel}
            </button>
          </div>
        </form>
      )}

      {/* Responsive Elections List: Mobile Cards + Desktop Table */}
      {elections.length === 0 ? (
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-12 text-center text-base text-[#475569]">
          {t.common.noData}
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="md:hidden space-y-4">
            {elections.map((elec) => (
              <div
                key={elec.id}
                className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 space-y-3 shadow-[0_4px_16px_rgba(15,23,42,0.03)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-[#0F172A]">
                      {language === 'my' ? elec.titleMy : elec.titleEn}
                    </h3>
                    <p className="text-sm text-[#475569] mt-1">
                      {elec.isPublished ? t.admin.publishedLabel : t.admin.draftLabel} ·{' '}
                      {elec.eligibilityMode === 'restricted'
                        ? t.admin.eligibilityRestricted
                        : t.admin.eligibilityAll}{' '}
                      ·{' '}
                      <span className={elec.votingMode === 'category' ? 'text-[#7E22CE] font-bold' : ''}>
                        {elec.votingMode === 'category'
                          ? `${t.admin.votingModeCategory} (${elec.categoryIds?.length ?? 0} ${t.admin.categoriesCountLabel})`
                          : t.admin.votingModeSimple}
                      </span>
                    </p>
                  </div>
                  <div className="shrink-0">{renderStatusText(elec.status)}</div>
                </div>

                <div className="text-xs font-mono-num text-[#475569] space-y-1 border-t border-[#E2E8F0] pt-3">
                  <div>
                    {t.elections.startLabel}: {elec.startAt.replace('T', ' ')}
                  </div>
                  <div>
                    {t.elections.endLabel}: {elec.endAt.replace('T', ' ')}
                  </div>
                  <div>
                    {t.admin.votesCol}:{' '}
                    <span className="font-bold text-[#1D4ED8]">{elec.totalVotes}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E2E8F0]">{renderActions(elec)}</div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto bg-[#FFFFFF]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-xs font-bold text-[#475569] uppercase tracking-wider">
                    <th className="py-3.5 px-5">{t.admin.electionsTitle}</th>
                    <th className="py-3.5 px-5">{t.admin.statusFieldLabel}</th>
                    <th className="py-3.5 px-5">{t.admin.formGroupSchedule}</th>
                    <th className="py-3.5 px-5 text-right">{t.admin.votesCol}</th>
                    <th className="py-3.5 px-5 text-right">{t.admin.voterActionsCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {elections.map((elec) => (
                    <tr key={elec.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-4 px-5">
                        <p className="text-base font-bold text-[#0F172A]">
                          {language === 'my' ? elec.titleMy : elec.titleEn}
                        </p>
                        <p className="text-xs text-[#475569] mt-0.5">
                          {elec.isPublished ? t.admin.publishedLabel : t.admin.draftLabel} ·{' '}
                          {elec.eligibilityMode === 'restricted'
                            ? t.admin.eligibilityRestricted
                            : t.admin.eligibilityAll}{' '}
                          ·{' '}
                          <span className={elec.votingMode === 'category' ? 'text-[#7E22CE] font-bold' : ''}>
                            {elec.votingMode === 'category'
                              ? `${t.admin.votingModeCategory} (${elec.categoryIds?.length ?? 0})`
                              : t.admin.votingModeSimple}
                          </span>
                        </p>
                      </td>
                      <td className="py-4 px-5">{renderStatusText(elec.status)}</td>
                      <td className="py-4 px-5 text-xs font-mono-num text-[#475569]">
                        <div>{elec.startAt.replace('T', ' ')}</div>
                        <div>{elec.endAt.replace('T', ' ')}</div>
                      </td>
                      <td className="py-4 px-5 text-right font-mono-num tabular-nums text-base font-bold text-[#1D4ED8]">
                        {elec.totalVotes}
                      </td>
                      <td className="py-4 px-5">
                        <div className="flex justify-end">{renderActions(elec)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Read-only View Election Details Modal */}
      {viewingElection && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.12)] p-6 sm:p-8 max-w-lg w-full space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
              <div>
                <div className="mb-1.5">{renderStatusText(viewingElection.status)}</div>
                <h3 className="font-display text-xl font-bold text-[#0F172A]">
                  {language === 'my' ? viewingElection.titleMy : viewingElection.titleEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingElection(null)}
                className="text-sm font-bold text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>
            <p className="text-base text-[#475569] leading-relaxed">
              {language === 'my' ? viewingElection.descriptionMy : viewingElection.descriptionEn}
            </p>
            <div className="grid grid-cols-2 gap-4 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] p-4">
              <div>
                <p className="text-xs font-bold text-[#475569]">{t.elections.startLabel}</p>
                <p className="font-mono-num font-bold text-[#0F172A] mt-0.5">
                  {viewingElection.startAt.replace('T', ' ')}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-[#475569]">{t.elections.endLabel}</p>
                <p className="font-mono-num font-bold text-[#0F172A] mt-0.5">
                  {viewingElection.endAt.replace('T', ' ')}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-[#475569]">{t.admin.votingModeLabel}</p>
                <p className="font-bold text-[#0F172A] mt-0.5">
                  {viewingElection.votingMode === 'category'
                    ? t.admin.votingModeCategory
                    : t.admin.votingModeSimple}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-[#475569]">{t.admin.votingLimitLabel}</p>
                <p className="font-mono-num font-bold text-[#0F172A] mt-0.5">
                  {viewingElection.votingLimit}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-[#475569]">{t.admin.votesCol}</p>
                <p className="font-mono-num font-bold text-[#1D4ED8] mt-0.5">
                  {viewingElection.totalVotes}
                </p>
              </div>
            </div>
            {viewingElection.votingMode === 'category' && viewingCategories.length > 0 && (
              <div className="bg-[#F3E8FF]/60 border border-[#A855F7]/30 rounded-[16px] p-4 space-y-2">
                <p className="text-xs font-bold text-[#7E22CE] uppercase tracking-wider">
                  {t.admin.categoriesSectionTitle}
                </p>
                <div className="space-y-1.5">
                  {viewingCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between text-sm text-[#0F172A] font-medium"
                    >
                      <span>{language === 'my' ? cat.nameMy || cat.nameEn : cat.nameEn}</span>
                      <span className="font-mono-num text-xs font-bold text-[#475569]">
                        {cat.requiredSelections} {t.admin.categoryRequiredLabel.toLowerCase()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setViewingElection(null)}
                className="min-h-[48px] px-5 py-2 text-sm font-bold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.12)] p-6 sm:p-7 max-w-sm w-full space-y-5">
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[16px] p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <p className="text-sm font-bold text-[#B91C1C] leading-relaxed">
                {t.admin.confirmDeleteElection}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={async () => {
                  await deleteElection(admin, confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="flex-1 min-h-[48px] px-4 py-2 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-[16px] transition-colors cursor-pointer"
              >
                {t.admin.deleteElectionBtn}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[48px] px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
