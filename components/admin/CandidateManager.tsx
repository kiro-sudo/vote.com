'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Upload, Lock, Layers, AlertTriangle } from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import { uploadPlatformImage } from '@/lib/storage-service';
import {
  createCandidate,
  deleteCandidate,
  subscribeCandidates,
  subscribeCategories,
  updateCandidate,
} from '@/lib/voting-service';
import type {
  AdminRecord,
  CandidateRecord,
  ElectionCategoryRecord,
  ElectionRecord,
  Language,
} from '@/lib/types';
import { SafeImage } from '../SafeImage';

interface CandidateManagerProps {
  language: Language;
  admin: AdminRecord;
  elections: ElectionRecord[];
}

export function CandidateManager({ language, admin, elections }: CandidateManagerProps) {
  const t = getDictionary(language);
  const [selectedElectionId, setSelectedElectionId] = useState<string>('');
  const [candState, setCandState] = useState<{
    electionId: string;
    list: CandidateRecord[];
  } | null>(null);
  const [catState, setCatState] = useState<{
    electionId: string;
    list: ElectionCategoryRecord[];
  } | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingHadCategoryId, setEditingHadCategoryId] = useState<string>('');
  const [nameEn, setNameEn] = useState('');
  const [nameMy, setNameMy] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [descriptionMy, setDescriptionMy] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [displayOrder, setDisplayOrder] = useState(0);
  const [categoryId, setCategoryId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmRemoveCand, setConfirmRemoveCand] = useState<CandidateRecord | null>(null);

  const activeElectionId = selectedElectionId || elections[0]?.id || '';
  const activeElection = elections.find((e) => e.id === activeElectionId) ?? null;
  const isCategoryMode = activeElection?.votingMode === 'category';
  const isStructureLocked = Boolean(
    activeElection && (activeElection.status !== 'upcoming' || (activeElection.totalVotes || 0) > 0)
  );

  const candidates = useMemo(
    () => (candState?.electionId === activeElectionId ? candState.list : []),
    [candState, activeElectionId]
  );
  const categories = useMemo(
    () => (catState?.electionId === activeElectionId ? catState.list : []),
    [catState, activeElectionId]
  );

  useEffect(() => {
    if (!activeElectionId) return;
    const id = activeElectionId;
    const unsubCands = subscribeCandidates(id, (list) => setCandState({ electionId: id, list }));
    const unsubCats = subscribeCategories(id, (list) => setCatState({ electionId: id, list }));
    return () => {
      unsubCands();
      unsubCats();
    };
  }, [activeElectionId]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, ElectionCategoryRecord>();
    for (const c of categories) {
      map.set(c.id, c);
    }
    return map;
  }, [categories]);

  const groupedCandidates = useMemo(() => {
    if (!isCategoryMode) return [];
    const groups = categories.map((cat) => ({
      category: cat,
      items: candidates.filter((c) => c.categoryId === cat.id),
    }));
    const validIds = new Set(categories.map((c) => c.id));
    const unassigned = candidates.filter((c) => !c.categoryId || !validIds.has(c.categoryId));
    return { groups, unassigned };
  }, [isCategoryMode, categories, candidates]);

  function getCategoryLabel(cat: ElectionCategoryRecord) {
    return language === 'my' ? cat.nameMy || cat.nameEn : cat.nameEn || cat.nameMy;
  }

  function openNew() {
    setEditingId(null);
    setEditingHadCategoryId('');
    setNameEn('');
    setNameMy('');
    setDescriptionEn('');
    setDescriptionMy('');
    setPhotoUrl('');
    setDisplayOrder(candidates.length);
    setCategoryId(isCategoryMode ? categories[0]?.id || '' : '');
    setErrorMsg('');
    setFormOpen(true);
  }

  function openEdit(c: CandidateRecord) {
    setEditingId(c.id);
    setEditingHadCategoryId(c.categoryId || '');
    setNameEn(c.nameEn);
    setNameMy(c.nameMy);
    setDescriptionEn(c.descriptionEn);
    setDescriptionMy(c.descriptionMy);
    setPhotoUrl(c.photoUrl);
    setDisplayOrder(c.displayOrder);
    setCategoryId(isCategoryMode ? c.categoryId || categories[0]?.id || '' : '');
    setErrorMsg('');
    setFormOpen(true);
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeElectionId) return;
    setErrorMsg('');
    setUploading(true);
    try {
      const res = await uploadPlatformImage(file, 'candidates', activeElectionId);
      setPhotoUrl(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      e.target.value = '';
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeElectionId) return;
    if (isCategoryMode && !categoryId) {
      setErrorMsg(t.admin.noCategoriesNotice);
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      if (editingId) {
        await updateCandidate(admin, activeElectionId, editingId, {
          nameEn,
          nameMy,
          descriptionEn,
          descriptionMy,
          photoUrl,
          displayOrder: Number(displayOrder) || 0,
          categoryId: isCategoryMode ? categoryId : undefined,
        });
      } else {
        await createCandidate(admin, activeElectionId, {
          nameEn,
          nameMy,
          descriptionEn,
          descriptionMy,
          photoUrl,
          displayOrder: Number(displayOrder) || 0,
          categoryId: isCategoryMode ? categoryId : undefined,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save candidate.');
    } finally {
      setBusy(false);
    }
  }

  const isCategorySelectDisabled =
    Boolean(editingId) && isStructureLocked && Boolean(editingHadCategoryId);

  function renderCandidateCard(c: CandidateRecord) {
    const cat = c.categoryId ? categoryMap.get(c.categoryId) : undefined;
    return (
      <div
        key={c.id}
        className="skylearn-card overflow-hidden flex flex-col"
      >
        <div className="w-full min-h-[190px] bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-center p-2.5 overflow-hidden">
          <SafeImage
            src={c.photoUrl}
            alt={c.nameEn}
            fallbackLabel={c.nameEn}
            kind="candidate"
            className="max-w-full w-auto h-auto max-h-[360px] object-contain rounded-[12px]"
            fallbackClassName="w-full min-h-[170px] rounded-[12px]"
          />
        </div>
        <div className="p-5 flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <h4 className="font-display text-lg font-bold text-[#0F172A]">
              {language === 'my' ? c.nameMy : c.nameEn}
            </h4>
            <span className="px-2 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-xs font-mono-num font-bold">
              #{c.displayOrder}
            </span>
          </div>
          {isCategoryMode && (
            <div className="mb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7E22CE] bg-[#F3E8FF] border border-[#A855F7]/25 px-2.5 py-1 rounded-full">
                <Layers className="w-3.5 h-3.5" />
                {cat ? getCategoryLabel(cat) : t.voting.unassignedCategoryLabel}
              </span>
            </div>
          )}
          <p className="text-sm text-[#475569] line-clamp-2 flex-1 mb-4">
            {language === 'my' ? c.descriptionMy : c.descriptionEn}
          </p>
          <div className="flex items-center gap-2.5 pt-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => openEdit(c)}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-[#3B82F6]" />
              {t.common.edit}
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemoveCand(c)}
              className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 text-sm font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              {t.admin.removeCandidateBtn}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
            {t.admin.candidatesTitle}
          </h2>
          {activeElection && (
            <p className="text-sm font-medium text-[#475569] mt-1">
              {isCategoryMode ? t.admin.votingModeCategory : t.admin.votingModeSimple}
            </p>
          )}
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {elections.length > 0 && (
            <select
              value={activeElectionId}
              onChange={(e) => {
                setSelectedElectionId(e.target.value);
                setFormOpen(false);
              }}
              aria-label={t.admin.selectElectionLabel}
              className="min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
            >
              {elections.map((el) => (
                <option key={el.id} value={el.id}>
                  {language === 'my' ? el.titleMy : el.titleEn}
                </option>
              ))}
            </select>
          )}
          {activeElectionId && (
            <button
              type="button"
              onClick={openNew}
              className="skylearn-btn-primary min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-bold"
            >
              <Plus className="w-5 h-5" />
              {t.admin.addCandidateBtn}
            </button>
          )}
        </div>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-6 sm:p-8 space-y-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)]"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <h3 className="font-display text-xl font-bold text-[#0F172A]">
              {editingId ? t.common.edit : t.admin.addCandidateBtn}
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

          {isCategoryMode && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-sm font-bold text-[#0F172A]">
                  {t.admin.candidateCategoryLabel}
                </label>
                {isCategorySelectDisabled && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#475569]">
                    <Lock className="w-3.5 h-3.5 text-[#3B82F6]" />
                    {t.admin.candidateCategoryLockedNotice}
                  </span>
                )}
              </div>
              {categories.length === 0 ? (
                <div className="p-4 rounded-[14px] bg-[#FEE2E2] border border-[#F87171] text-sm font-bold text-[#B91C1C]">
                  {t.admin.noCategoriesNotice}
                </div>
              ) : (
                <select
                  required
                  disabled={isCategorySelectDisabled}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE] disabled:opacity-60"
                >
                  <option value="">{t.admin.selectCategoryPlaceholder}</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {getCategoryLabel(cat)} ({cat.requiredSelections})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.candidateNameEn}
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.candidateNameMy}
              </label>
              <input
                type="text"
                required
                maxLength={320}
                value={nameMy}
                onChange={(e) => setNameMy(e.target.value)}
                className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.candidateDescEn}
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={descriptionEn}
                onChange={(e) => setDescriptionEn(e.target.value)}
                className="w-full px-4 py-3 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.candidateDescMy}
              </label>
              <textarea
                rows={3}
                maxLength={4000}
                value={descriptionMy}
                onChange={(e) => setDescriptionMy(e.target.value)}
                className="w-full px-4 py-3 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.candidatePhotoLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <label className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] cursor-pointer shrink-0">
                  <Upload className="w-4 h-4 text-[#3B82F6]" />
                  {uploading ? t.common.loading : t.admin.uploadImageBtn}
                  <input
                    type="file"
                    accept="image/webp,image/jpeg,image/png,image/avif,image/gif"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                <input
                  type="url"
                  value={photoUrl.startsWith('data:') ? '' : photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  placeholder={t.admin.imageUrlPlaceholder}
                  className="flex-1 min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] placeholder:text-[#94A3B8] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
                />
              </div>
              <p className="text-xs text-[#475569] mt-1.5">{t.admin.webpFormatHint}</p>
              {photoUrl && (
                <div className="flex items-center gap-3 p-3 mt-2.5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-[14px]">
                  <div className="w-24 h-20 rounded-[10px] overflow-hidden bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center p-1 shrink-0">
                    <SafeImage
                      src={photoUrl}
                      alt={nameEn || t.admin.candidatePhotoLabel}
                      fallbackLabel={nameEn}
                      kind="candidate"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-xs font-bold font-mono-num">
                      {photoUrl.startsWith('data:image/webp') || photoUrl.includes('.webp')
                        ? 'WebP'
                        : 'Image'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] rounded-[10px] cursor-pointer shrink-0"
                  >
                    {t.admin.removePhotoBtn}
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.displayOrderLabel}
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(Number(e.target.value) || 0)}
                className="w-full min-h-[48px] px-4 py-2.5 text-base font-mono-num bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={busy || uploading || (isCategoryMode && (!categoryId || categories.length === 0))}
              className="skylearn-btn-primary min-h-[52px] px-6 py-2.5 text-base font-bold disabled:opacity-50"
            >
              {busy ? t.common.saving : t.admin.saveCandidateBtn}
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[52px] px-5 py-2.5 text-base font-bold text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              {t.common.cancel}
            </button>
          </div>
        </form>
      )}

      {candidates.length === 0 ? (
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-12 text-center text-base text-[#475569]">
          {t.common.noData}
        </div>
      ) : isCategoryMode && !Array.isArray(groupedCandidates) ? (
        <div className="space-y-8">
          {groupedCandidates.groups.map(({ category, items }) => (
            <section key={category.id} className="space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                <div className="flex items-center gap-2.5">
                  <Layers className="w-5 h-5 text-[#A855F7]" />
                  <h3 className="font-display text-lg font-bold text-[#0F172A]">
                    {getCategoryLabel(category)}
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#F3E8FF] text-[#7E22CE] text-xs font-mono-num font-bold">
                  {t.admin.categoryRequiredLabel}: {category.requiredSelections}
                </span>
              </div>
              {items.length === 0 ? (
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-8 text-center text-sm text-[#475569]">
                  {t.common.noData}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {items.map((c) => renderCandidateCard(c))}
                </div>
              )}
            </section>
          ))}
          {groupedCandidates.unassigned.length > 0 && (
            <section className="space-y-4">
              <div className="border-b border-[#F87171]/50 pb-3">
                <h3 className="font-display text-lg font-bold text-[#B91C1C]">
                  {t.voting.unassignedCategoryLabel}
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {groupedCandidates.unassigned.map((c) => renderCandidateCard(c))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {candidates.map((c) => renderCandidateCard(c))}
        </div>
      )}

      {/* Confirmation Dialog for Removing Candidate */}
      {confirmRemoveCand && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.12)] p-6 sm:p-7 max-w-sm w-full space-y-5">
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[16px] p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <p className="text-sm font-bold text-[#B91C1C] leading-relaxed">
                {t.admin.confirmRemoveCandidate}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={async () => {
                  await deleteCandidate(
                    admin,
                    activeElectionId,
                    confirmRemoveCand.id,
                    confirmRemoveCand.nameEn
                  );
                  setConfirmRemoveCand(null);
                }}
                className="flex-1 min-h-[48px] px-4 py-2 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-[16px] transition-colors cursor-pointer"
              >
                {t.admin.removeCandidateBtn}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemoveCand(null)}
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
