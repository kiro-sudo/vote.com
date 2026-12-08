'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { User as FirebaseUser } from 'firebase/auth';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  Lock,
  Menu,
  ShieldCheck,
  Star,
  Timer,
  Vote,
  X,
} from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import {
  checkVoterEligibility,
  submitCategoryBallot,
  submitSecretBallot,
  subscribeCandidates,
  subscribeCategories,
  subscribeParticipation,
  subscribePublishedElections,
} from '@/lib/voting-service';
import type {
  AdminInviteRecord,
  AdminRecord,
  CandidateRecord,
  ElectionCategoryRecord,
  ElectionRecord,
  ElectionStatus,
  Language,
  ParticipationRecord,
  SystemSettingsRecord,
  UserProfile,
} from '@/lib/types';
import { LanguageSwitcher } from './LanguageSwitcher';
import { SafeImage } from './SafeImage';
import { AuthPanel } from './AuthPanel';
import { PublicFooter } from './PublicFooter';

interface PublicVotingAppProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  firebaseUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  adminRecord: AdminRecord | null;
  canSignOut: boolean;
  onSignOut: () => Promise<void>;
  pendingInvite: AdminInviteRecord | null;
  onClaimInvite: () => Promise<void>;
  onOpenAdmin: () => void;
  onRefreshAuth: () => Promise<boolean>;
  isRegistrationFlow?: boolean;
  onRegistrationFlowChange?: (active: boolean) => void;
  onAuthActionBusyChange?: (busy: boolean) => void;
  settings: SystemSettingsRecord | null;
}

type PublicView = 'elections' | 'ballot' | 'account' | 'submitted';

const CONFETTI_PIECES = [
  { left: '8%', delay: 0.0, color: '#3B82F6', rotate: 18 },
  { left: '15%', delay: 0.12, color: '#FBBF24', rotate: -24 },
  { left: '22%', delay: 0.05, color: '#22C55E', rotate: 32 },
  { left: '30%', delay: 0.18, color: '#A855F7', rotate: -15 },
  { left: '38%', delay: 0.08, color: '#3B82F6', rotate: 42 },
  { left: '46%', delay: 0.15, color: '#FBBF24', rotate: -35 },
  { left: '54%', delay: 0.03, color: '#22C55E', rotate: 22 },
  { left: '62%', delay: 0.2, color: '#A855F7', rotate: -28 },
  { left: '70%', delay: 0.09, color: '#3B82F6', rotate: 16 },
  { left: '78%', delay: 0.14, color: '#FBBF24', rotate: -18 },
  { left: '86%', delay: 0.06, color: '#22C55E', rotate: 36 },
  { left: '92%', delay: 0.17, color: '#A855F7', rotate: -30 },
];

export function PublicVotingApp({
  language,
  onChangeLanguage,
  firebaseUser,
  userProfile,
  adminRecord,
  canSignOut,
  onSignOut,
  pendingInvite,
  onClaimInvite,
  onOpenAdmin,
  onRefreshAuth,
  isRegistrationFlow = false,
  onRegistrationFlowChange,
  onAuthActionBusyChange,
  settings,
}: PublicVotingAppProps) {
  const t = getDictionary(language);
  const prefersReducedMotion = useReducedMotion();

  const [view, setView] = useState<PublicView>('elections');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [elections, setElections] = useState<ElectionRecord[]>([]);
  const [loadingElections, setLoadingElections] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | ElectionStatus>('all');
  const [selectedElectionId, setSelectedElectionId] = useState<string | null>(null);
  const [candState, setCandState] = useState<{
    electionId: string;
    list: CandidateRecord[];
  } | null>(null);
  const [catState, setCatState] = useState<{
    electionId: string;
    list: ElectionCategoryRecord[];
  } | null>(null);
  const [partState, setPartState] = useState<{
    key: string;
    record: ParticipationRecord | null;
  } | null>(null);
  const [eligState, setEligState] = useState<{
    key: string;
    eligible: boolean;
  } | null>(null);

  const [chosenCandidate, setChosenCandidate] = useState<CandidateRecord | null>(null);
  const [selectedByCategory, setSelectedByCategory] = useState<Record<string, string[]>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [voteError, setVoteError] = useState('');
  const [nowMs, setNowMs] = useState<number | null>(null);

  const selectedElection = useMemo(
    () => (selectedElectionId ? elections.find((e) => e.id === selectedElectionId) ?? null : null),
    [elections, selectedElectionId]
  );
  const isCategoryMode = selectedElection?.votingMode === 'category';

  const candidates = useMemo(
    () => (selectedElectionId && candState?.electionId === selectedElectionId ? candState.list : []),
    [selectedElectionId, candState]
  );
  const categories = useMemo(
    () => (selectedElectionId && catState?.electionId === selectedElectionId ? catState.list : []),
    [selectedElectionId, catState]
  );
  const loadingCandidates =
    Boolean(selectedElectionId) && candState?.electionId !== selectedElectionId;
  const loadingCategories =
    Boolean(selectedElectionId) && isCategoryMode && catState?.electionId !== selectedElectionId;

  const voterKey =
    selectedElectionId && firebaseUser?.uid && userProfile
      ? `${selectedElectionId}_${firebaseUser.uid}`
      : null;

  const participation = voterKey && partState?.key === voterKey ? partState.record : null;
  const isEligible = voterKey && eligState?.key === voterKey ? eligState.eligible : true;

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setNowMs(Date.now());
    });
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'account') {
        setView('account');
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const unsub = subscribePublishedElections(
      (items) => {
        setElections(items);
        setLoadingElections(false);
      },
      () => {
        setLoadingElections(false);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!selectedElectionId) return;
    const id = selectedElectionId;
    const unsubCand = subscribeCandidates(id, (items) => {
      setCandState({ electionId: id, list: items });
    });
    const unsubCat = subscribeCategories(id, (items) => {
      setCatState({ electionId: id, list: items });
    });
    return () => {
      unsubCand();
      unsubCat();
    };
  }, [selectedElectionId]);

  useEffect(() => {
    if (!selectedElection || !firebaseUser?.uid || !userProfile) return;
    const key = `${selectedElection.id}_${firebaseUser.uid}`;

    const unsubPart = subscribeParticipation(selectedElection.id, firebaseUser.uid, (rec) => {
      setPartState({ key, record: rec });
    });

    checkVoterEligibility(selectedElection, firebaseUser.uid)
      .then((ok) => setEligState({ key, eligible: ok }))
      .catch(() => setEligState({ key, eligible: false }));

    return () => unsubPart();
  }, [selectedElection, firebaseUser, userProfile]);

  const filteredElections = useMemo(() => {
    if (statusFilter === 'all') return elections;
    return elections.filter((e) => e.status === statusFilter);
  }, [elections, statusFilter]);

  function getElectionTitle(e: ElectionRecord) {
    return language === 'my' ? e.titleMy || e.titleEn : e.titleEn || e.titleMy;
  }

  function getElectionDesc(e: ElectionRecord) {
    return language === 'my' ? e.descriptionMy || e.descriptionEn : e.descriptionEn || e.descriptionMy;
  }

  function getCandidateName(c: CandidateRecord) {
    return language === 'my' ? c.nameMy || c.nameEn : c.nameEn || c.nameMy;
  }

  function getCandidateDesc(c: CandidateRecord) {
    return language === 'my' ? c.descriptionMy || c.descriptionEn : c.descriptionEn || c.descriptionMy;
  }

  function getCategoryName(cat: ElectionCategoryRecord) {
    return language === 'my' ? cat.nameMy || cat.nameEn : cat.nameEn || cat.nameMy;
  }

  function formatMsg(template: string, vars: Record<string, string | number>) {
    let out = template;
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
    return out;
  }

  function formatDateTime(iso: string) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(language === 'my' ? 'en-GB' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  function formatCountdown(elec: ElectionRecord): string | null {
    if (nowMs === null) return null;
    if (elec.status !== 'upcoming' && elec.status !== 'active') return null;

    const targetIso = elec.status === 'upcoming' ? elec.startAt : elec.endAt;
    if (!targetIso) return null;

    const targetMs = new Date(targetIso).getTime();
    if (Number.isNaN(targetMs)) return null;

    const prefix =
      elec.status === 'upcoming' ? t.elections.countdownStartsIn : t.elections.countdownEndsIn;
    const diffMs = targetMs - nowMs;

    if (diffMs <= 0) {
      return elec.status === 'upcoming'
        ? t.elections.countdownStartingSoon
        : t.elections.countdownEndingSoon;
    }

    const totalHours = Math.floor(diffMs / 3_600_000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;

    if (days > 0) {
      return `${prefix} ${days}${t.elections.countdownDayUnit} ${hours}${t.elections.countdownHourUnit}`;
    }
    if (hours > 0) {
      return `${prefix} ${hours}${t.elections.countdownHourUnit}`;
    }
    return `${prefix} ${t.elections.countdownUnderHour}`;
  }

  function renderStatusLabel(status: ElectionStatus) {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#16A34A] bg-[#DCFCE7] px-3 py-1 rounded-full whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
          {t.elections.statusActive}
        </span>
      );
    }
    if (status === 'upcoming') {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1D4ED8] bg-[#DBEAFE] px-3 py-1 rounded-full whitespace-nowrap">
          <Clock className="w-4 h-4 text-[#3B82F6] shrink-0" />
          {t.elections.statusUpcoming}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475569] bg-[#F1F5F9] px-3 py-1 rounded-full whitespace-nowrap">
        <Lock className="w-4 h-4 text-[#475569] shrink-0" />
        {t.elections.statusEnded}
      </span>
    );
  }

  function goToElections() {
    setSelectedElectionId(null);
    setChosenCandidate(null);
    setSelectedByCategory({});
    setConfirmOpen(false);
    setVoteError('');
    setMobileMenuOpen(false);
    setView('elections');
  }

  function goToAccount() {
    setMobileMenuOpen(false);
    setView('account');
  }

  function toggleCategoryCandidate(category: ElectionCategoryRecord, candidateId: string) {
    setVoteError('');
    setSelectedByCategory((prev) => {
      const current = prev[category.id] ?? [];
      if (current.includes(candidateId)) {
        return {
          ...prev,
          [category.id]: current.filter((id) => id !== candidateId),
        };
      }
      if (category.requiredSelections === 1) {
        return {
          ...prev,
          [category.id]: [candidateId],
        };
      }
      if (current.length >= category.requiredSelections) {
        setVoteError(
          formatMsg(t.voting.categoryMaxReachedError, {
            count: category.requiredSelections,
            category: getCategoryName(category),
          })
        );
        return prev;
      }
      return {
        ...prev,
        [category.id]: [...current, candidateId],
      };
    });
  }

  const totalCategoryRequired = useMemo(() => {
    if (!isCategoryMode) return 0;
    if (categories.length > 0) {
      return categories.reduce((sum, c) => sum + c.requiredSelections, 0);
    }
    return selectedElection?.votingLimit ?? 0;
  }, [isCategoryMode, categories, selectedElection]);

  const totalCategorySelected = useMemo(() => {
    if (!isCategoryMode) return 0;
    return categories.reduce((sum, c) => sum + (selectedByCategory[c.id]?.length ?? 0), 0);
  }, [isCategoryMode, categories, selectedByCategory]);

  const missingCategory = useMemo(() => {
    if (!isCategoryMode) return null;
    return (
      categories.find((c) => (selectedByCategory[c.id]?.length ?? 0) !== c.requiredSelections) ?? null
    );
  }, [isCategoryMode, categories, selectedByCategory]);

  const candidateById = useMemo(() => {
    const map = new Map<string, CandidateRecord>();
    for (const c of candidates) {
      map.set(c.id, c);
    }
    return map;
  }, [candidates]);

  function handleReviewCategoryVote() {
    if (missingCategory) {
      setVoteError(
        formatMsg(t.voting.missingCategorySelectionError, {
          count: missingCategory.requiredSelections,
          category: getCategoryName(missingCategory),
        })
      );
      return;
    }
    setVoteError('');
    setConfirmOpen(true);
  }

  async function handleConfirmVote() {
    if (!selectedElection || !firebaseUser) return;
    setVoteError('');
    setSubmitting(true);
    try {
      if (isCategoryMode) {
        if (missingCategory) {
          setVoteError(
            formatMsg(t.voting.missingCategorySelectionError, {
              count: missingCategory.requiredSelections,
              category: getCategoryName(missingCategory),
            })
          );
          setSubmitting(false);
          return;
        }
        await submitCategoryBallot({
          electionId: selectedElection.id,
          selections: selectedByCategory,
          userId: firebaseUser.uid,
        });
        setConfirmOpen(false);
        setSelectedByCategory({});
        setView('submitted');
      } else {
        if (!chosenCandidate) return;
        await submitSecretBallot({
          electionId: selectedElection.id,
          candidateId: chosenCandidate.id,
          userId: firebaseUser.uid,
        });
        setConfirmOpen(false);
        setChosenCandidate(null);
        setView('submitted');
      }
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'Unable to submit vote.');
    } finally {
      setSubmitting(false);
    }
  }

  const isFullyVerifiedVoter =
    Boolean(firebaseUser?.emailVerified) &&
    Boolean(userProfile?.emailVerified) &&
    userProfile?.status === 'active';

  const canAccessAdmin = Boolean(
    firebaseUser?.emailVerified &&
      adminRecord?.status === 'active' &&
      (adminRecord.role === 'super_admin' || adminRecord.role === 'election_admin') &&
      userProfile?.status !== 'disabled'
  );

  const votesUsed = participation?.voteCount ?? 0;
  const remainingVotes = selectedElection ? Math.max(0, selectedElection.votingLimit - votesUsed) : 0;
  const canVoteNow =
    Boolean(selectedElection) &&
    selectedElection?.status === 'active' &&
    isFullyVerifiedVoter &&
    isEligible &&
    remainingVotes > 0;

  const ballotStepPercent = confirmOpen ? 66 : 33;

  // Dedicated post-vote screen with Skylearn Sun Achievement Badge + 1.6s Confetti Celebration
  if (view === 'submitted') {
    return (
      <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] flex flex-col relative overflow-hidden">
        {!prefersReducedMotion && (
          <div className="pointer-events-none fixed inset-x-0 top-0 h-80 z-20 overflow-hidden" aria-hidden="true">
            {CONFETTI_PIECES.map((piece, idx) => (
              <motion.span
                key={idx}
                initial={{ y: -24, opacity: 1, rotate: 0, scale: 0.9 }}
                animate={{
                  y: 340,
                  opacity: [1, 1, 0],
                  rotate: piece.rotate * 4,
                  scale: 1,
                }}
                transition={{
                  duration: 1.6,
                  delay: piece.delay,
                  ease: 'easeOut',
                }}
                style={{ left: piece.left, backgroundColor: piece.color }}
                className="absolute top-0 w-3 h-3 rounded-sm"
              />
            ))}
          </div>
        )}

        <header className="bg-[#FFFFFF] border-b border-[#E2E8F0]">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-6 h-20 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-[14px] bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center shrink-0">
                <Vote className="w-5 h-5" />
              </span>
              <span className="font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
                {settings?.platformName || t.brand}
              </span>
            </div>
            <LanguageSwitcher language={language} onChange={onChangeLanguage} />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }}
            className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-8 sm:p-12 max-w-lg w-full text-center shadow-[0_8px_24px_rgba(15,23,42,0.06)]"
          >
            <motion.div
              initial={prefersReducedMotion ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.48, ease: [0.34, 1.56, 0.64, 1] }}
              className="w-20 h-20 rounded-full bg-[#FBBF24] text-[#FFFFFF] skylearn-reward-glow flex items-center justify-center mx-auto mb-6"
            >
              <Star className="w-10 h-10 fill-current" />
            </motion.div>
            <div className="inline-flex items-center gap-2 text-base font-bold text-[#16A34A] bg-[#DCFCE7] px-4 py-1.5 rounded-full mb-4">
              <CheckCircle2 className="w-5 h-5 text-[#22C55E]" />
              <span>{t.voting.stepDone}</span>
            </div>
            <h1 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-8">
              {t.voting.successMessage}
            </h1>
            <button
              type="button"
              onClick={goToElections}
              className="skylearn-btn-primary w-full sm:w-auto min-h-[64px] px-8 py-4 text-[20px] font-semibold"
            >
              {t.voting.returnElectionsBtn}
            </button>
          </motion.div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] flex flex-col">
      {/* Clean Single-Row 3-Zone Top Bar */}
      <header className="bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E2E8F0] sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-6 h-20 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={goToElections}
            className="flex items-center gap-3 text-left shrink-0 whitespace-nowrap"
          >
            <span className="w-10 h-10 rounded-[14px] bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center shrink-0">
              <Vote className="w-5 h-5" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              {settings?.platformName || t.brand}
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-base font-medium">
            <button
              type="button"
              onClick={goToElections}
              className={`min-h-[44px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                view === 'elections' || view === 'ballot'
                  ? 'text-[#3B82F6] font-bold underline underline-offset-8 decoration-2'
                  : 'text-[#475569] hover:text-[#3B82F6] hover:underline'
              }`}
            >
              {t.nav.elections}
            </button>
            <button
              type="button"
              onClick={goToAccount}
              className={`min-h-[44px] px-1 transition-colors whitespace-nowrap shrink-0 ${
                view === 'account'
                  ? 'text-[#3B82F6] font-bold underline underline-offset-8 decoration-2'
                  : 'text-[#475569] hover:text-[#3B82F6] hover:underline'
              }`}
            >
              {t.nav.account}
            </button>
            {canAccessAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[44px] px-1 text-[#16A34A] hover:text-[#3B82F6] font-bold transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.adminPortal}
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <LanguageSwitcher language={language} onChange={onChangeLanguage} />

            {firebaseUser ? (
              <button
                type="button"
                onClick={goToAccount}
                className="hidden md:inline-flex min-h-[48px] items-center px-5 py-2.5 text-base font-semibold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors whitespace-nowrap max-w-[180px] truncate"
              >
                {userProfile?.fullName || t.nav.account}
              </button>
            ) : (
              <button
                type="button"
                onClick={goToAccount}
                className="hidden md:inline-flex skylearn-btn-primary min-h-[48px] items-center px-5 py-2.5 text-base font-semibold whitespace-nowrap shrink-0"
              >
                {t.nav.signIn}
              </button>
            )}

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

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4 space-y-2">
            <button
              type="button"
              onClick={goToElections}
              className={`w-full min-h-[56px] px-4 rounded-[16px] text-left text-base font-medium ${
                view === 'elections' || view === 'ballot'
                  ? 'bg-[#DBEAFE] text-[#1D4ED8] font-bold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              {t.nav.elections}
            </button>
            <button
              type="button"
              onClick={goToAccount}
              className={`w-full min-h-[56px] px-4 rounded-[16px] text-left text-base font-medium ${
                view === 'account'
                  ? 'bg-[#DBEAFE] text-[#1D4ED8] font-bold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              {firebaseUser ? userProfile?.fullName || t.nav.account : t.nav.signIn}
            </button>
            {canAccessAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAdmin();
                }}
                className="w-full min-h-[56px] px-4 rounded-[16px] text-left text-base font-bold text-[#16A34A] bg-[#DCFCE7] hover:bg-[#DCFCE7]/80"
              >
                {t.nav.adminPortal}
              </button>
            )}
          </div>
        )}
      </header>

      {/* Pending Election Admin Invite Banner */}
      {pendingInvite && userProfile?.status !== 'disabled' && (
        <div className="bg-[#DBEAFE] border-b border-[#3B82F6]/30">
          <div className="max-w-[1280px] mx-auto px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-6 h-6 text-[#3B82F6] shrink-0 mt-0.5" />
              <div>
                <p className="text-base font-bold text-[#0F172A]">{t.admin.claimInviteTitle}</p>
                <p className="text-base text-[#1D4ED8]">{t.admin.claimInviteBody}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClaimInvite}
              className="skylearn-btn-primary min-h-[56px] px-6 py-3 text-base font-semibold whitespace-nowrap shrink-0"
            >
              {t.admin.claimInviteBtn}
            </button>
          </div>
        </div>
      )}

      {/* Account Disabled Global Banner */}
      {firebaseUser &&
        userProfile?.status === 'disabled' &&
        view !== 'account' &&
        !(settings?.maintenanceMode && !canAccessAdmin) && (
          <div className="max-w-[1280px] w-full mx-auto px-5 sm:px-6 pt-8">
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[20px] p-5 sm:p-6 flex items-start gap-3.5">
              <AlertCircle className="w-6 h-6 text-[#F87171] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-[#B91C1C]">
                  {t.auth.accountDisabledTitle}
                </h2>
                <p className="text-base text-[#B91C1C] mt-1">{t.auth.accountDisabledBody}</p>
              </div>
            </div>
          </div>
        )}

      {/* Main Content */}
      <main className="flex-1">
        {view === 'account' ? (
          <section className="max-w-[1280px] mx-auto px-5 sm:px-6 py-10 sm:py-12">
            <div className="mb-8">
              <button
                type="button"
                onClick={goToElections}
                className="inline-flex items-center gap-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors min-h-[56px]"
              >
                <ArrowLeft className="w-5 h-5" />
                {t.elections.backToList}
              </button>
            </div>
            <AuthPanel
              language={language}
              firebaseUser={firebaseUser}
              userProfile={userProfile}
              elections={elections}
              canSignOut={canSignOut}
              onSignOut={onSignOut}
              onRefreshAuth={onRefreshAuth}
              onAuthComplete={() => setView('elections')}
              onBackToElections={goToElections}
              defaultAdminSignIn={Boolean(settings?.maintenanceMode && !canAccessAdmin)}
              isRegistrationFlow={isRegistrationFlow}
              onRegistrationFlowChange={onRegistrationFlowChange}
              onAuthActionBusyChange={onAuthActionBusyChange}
            />
          </section>
        ) : settings?.maintenanceMode && !canAccessAdmin ? (
          <div className="max-w-2xl mx-auto px-5 sm:px-6 py-16">
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[28px] p-8 sm:p-10 text-center space-y-5 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <div className="w-16 h-16 rounded-2xl bg-[#FFFFFF] border border-[#F87171] text-[#F87171] flex items-center justify-center mx-auto">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#B91C1C]">
                {t.elections.maintenanceTitle}
              </h2>
              <p className="text-[18px] leading-[28px] text-[#B91C1C]">{t.elections.maintenanceBody}</p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={goToAccount}
                  className="min-h-[56px] inline-flex items-center justify-center gap-2.5 px-6 py-3 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-[16px] transition-colors"
                >
                  <Lock className="w-5 h-5 text-[#3B82F6]" />
                  {t.auth.adminSignInBtn}
                </button>
              </div>
            </div>
          </div>
        ) : view === 'ballot' && selectedElection ? (
          <section className="max-w-[1280px] mx-auto px-5 sm:px-6 py-10 sm:py-12">
            <button
              type="button"
              onClick={goToElections}
              className="inline-flex items-center gap-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors mb-6 min-h-[56px]"
            >
              <ArrowLeft className="w-5 h-5" />
              {t.elections.backToList}
            </button>

            {/* Step Progress Strip */}
            {selectedElection.status === 'active' && (
              <div className="skylearn-card p-5 sm:p-6 mb-8 space-y-4">
                <div className="grid grid-cols-3 gap-3 text-base font-semibold">
                  <div className={!confirmOpen ? 'text-[#3B82F6]' : 'text-[#16A34A]'}>
                    {t.voting.stepSelect}
                  </div>
                  <div
                    className={`text-center ${
                      confirmOpen ? 'text-[#3B82F6]' : 'text-[#475569]'
                    }`}
                  >
                    {t.voting.stepConfirm}
                  </div>
                  <div className="text-right text-[#475569]">{t.voting.stepDone}</div>
                </div>
                <div className="w-full h-2 bg-[#DBEAFE] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#22C55E] rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${ballotStepPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Election Header Card */}
            <div className="skylearn-card overflow-hidden mb-8">
              {selectedElection.imageUrl ? (
                <div className="w-full bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-center p-3 sm:p-5">
                  <SafeImage
                    src={selectedElection.imageUrl}
                    alt={getElectionTitle(selectedElection)}
                    kind="election"
                    className="max-w-full w-auto h-auto max-h-[520px] object-contain rounded-[14px]"
                  />
                </div>
              ) : null}
              <div className="p-6 sm:p-8">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-base text-[#475569] mb-4">
                  {renderStatusLabel(selectedElection.status)}
                  <span className="font-mono-num">
                    {t.elections.startLabel}: {formatDateTime(selectedElection.startAt)}
                  </span>
                  <span className="font-mono-num">
                    {t.elections.endLabel}: {formatDateTime(selectedElection.endAt)}
                  </span>
                </div>
                <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
                  {getElectionTitle(selectedElection)}
                </h1>
                <p className="text-[18px] leading-[28px] text-[#475569] max-w-3xl">
                  {getElectionDesc(selectedElection)}
                </p>
              </div>
            </div>

            {/* Status & Eligibility Gates */}
            {selectedElection.status === 'upcoming' && (
              <div className="bg-[#DBEAFE] border border-[#3B82F6]/30 rounded-[20px] p-6 mb-8 flex items-start gap-3.5 text-[18px] text-[#1D4ED8]">
                <Clock className="w-6 h-6 text-[#3B82F6] shrink-0 mt-0.5" />
                <span>{t.voting.upcomingNotice}</span>
              </div>
            )}

            {selectedElection.status === 'ended' && (
              <div className="skylearn-card p-6 mb-8 flex items-start gap-3.5 text-[18px] text-[#475569]">
                <Lock className="w-6 h-6 text-[#475569] shrink-0 mt-0.5" />
                <span>{t.voting.endedNotice}</span>
              </div>
            )}

            {selectedElection.status === 'active' && !firebaseUser && (
              <div className="bg-[#DBEAFE] border border-[#3B82F6]/30 rounded-[20px] p-6 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-[#0F172A]">
                    {t.voting.signInRequiredTitle}
                  </h2>
                  <p className="text-base text-[#1D4ED8] mt-1">{t.voting.signInRequiredBody}</p>
                </div>
                <button
                  type="button"
                  onClick={goToAccount}
                  className="skylearn-btn-primary min-h-[56px] px-6 py-3 text-base font-semibold whitespace-nowrap shrink-0"
                >
                  {t.nav.signIn}
                </button>
              </div>
            )}

            {selectedElection.status === 'active' &&
              firebaseUser &&
              userProfile?.status !== 'disabled' &&
              (!firebaseUser.emailVerified || !userProfile?.emailVerified) && (
                <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[20px] p-6 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-[22px] font-bold text-[#B91C1C]">
                      {t.voting.verifyNeededTitle}
                    </h2>
                    <p className="text-base text-[#B91C1C] mt-1">{t.voting.verifyNeededBody}</p>
                  </div>
                  <button
                    type="button"
                    onClick={goToAccount}
                    className="skylearn-btn-primary min-h-[56px] px-6 py-3 text-base font-semibold whitespace-nowrap shrink-0"
                  >
                    {t.nav.account}
                  </button>
                </div>
              )}

            {selectedElection.status === 'active' && isFullyVerifiedVoter && !isEligible && (
              <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[20px] p-6 mb-8 flex items-start gap-3.5">
                <AlertCircle className="w-6 h-6 text-[#F87171] shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-[22px] font-bold text-[#B91C1C]">
                    {t.voting.notEligibleTitle}
                  </h2>
                  <p className="text-base text-[#B91C1C] mt-1">{t.voting.notEligibleBody}</p>
                </div>
              </div>
            )}

            {selectedElection.status === 'active' &&
              isFullyVerifiedVoter &&
              isEligible &&
              remainingVotes === 0 && (
                <div className="bg-[#DCFCE7] border border-[#22C55E] rounded-[20px] p-6 mb-8 flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-[#FBBF24] text-[#FFFFFF] flex items-center justify-center shrink-0">
                    <Star className="w-6 h-6 fill-current" />
                  </div>
                  <div>
                    <h2 className="font-display text-[22px] font-bold text-[#16A34A]">
                      {t.voting.limitReachedTitle}
                    </h2>
                    <p className="text-base text-[#16A34A] mt-1">{t.voting.limitReachedBody}</p>
                  </div>
                </div>
              )}

            {canVoteNow && !isCategoryMode && (
              <div className="skylearn-card p-6 mb-8 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A]">
                    {t.voting.selectCandidate}
                  </h2>
                  <p className="text-[18px] leading-[28px] text-[#475569] mt-1">
                    {t.voting.selectHint}
                  </p>
                </div>
                <div className="text-base font-semibold text-[#475569] tabular-nums bg-[#DBEAFE] px-4 py-2 rounded-full">
                  {t.voting.votesRemainingLabel}:{' '}
                  <span className="font-mono-num font-bold text-[#1D4ED8] text-xl">
                    {remainingVotes}
                  </span>
                </div>
              </div>
            )}

            {canVoteNow && isCategoryMode && (
              <div className="skylearn-card p-6 mb-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-[24px] leading-[32px] font-semibold text-[#0F172A]">
                      {t.voting.selectCategoriesTitle}
                    </h2>
                    <p className="text-[18px] leading-[28px] text-[#475569] mt-1">
                      {t.voting.selectCategoriesHint}
                    </p>
                  </div>
                  <div className="text-base font-mono-num font-bold text-[#1D4ED8] bg-[#DBEAFE] px-4 py-2 rounded-full tabular-nums">
                    {formatMsg(t.voting.totalSelectionProgress, {
                      selected: totalCategorySelected,
                      required: totalCategoryRequired,
                    })}
                  </div>
                </div>

                {totalCategoryRequired > 0 && (
                  <div className="w-full h-2 bg-[#DBEAFE] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#22C55E] rounded-full transition-all duration-500 ease-out"
                      style={{
                        width: `${Math.min(100, (totalCategorySelected / totalCategoryRequired) * 100)}%`,
                      }}
                    />
                  </div>
                )}

                {categories.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-[#E2E8F0]">
                    {categories.map((cat) => {
                      const count = selectedByCategory[cat.id]?.length ?? 0;
                      const complete = count === cat.requiredSelections;
                      return (
                        <div
                          key={cat.id}
                          className={`rounded-[16px] border px-4 py-3 flex items-center justify-between gap-2 text-base ${
                            complete
                              ? 'bg-[#DCFCE7] border-[#22C55E] text-[#16A34A]'
                              : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#475569]'
                          }`}
                        >
                          <span className="font-semibold truncate">{getCategoryName(cat)}</span>
                          <span
                            className={`font-mono-num font-bold shrink-0 ${
                              complete ? 'text-[#16A34A]' : 'text-[#3B82F6]'
                            }`}
                          >
                            {formatMsg(t.voting.categoryRequirementBadge, {
                              selected: count,
                              required: cat.requiredSelections,
                            })}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {voteError && !confirmOpen && (
              <div className="mb-8 p-5 rounded-[20px] bg-[#FEE2E2] border border-[#F87171] text-base text-[#B91C1C] flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-[#F87171] shrink-0 mt-0.5" />
                <span>{voteError}</span>
              </div>
            )}

            {/* Candidates Grid (Simple vs Category-Grouped) */}
            {loadingCandidates || loadingCategories ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="skylearn-card p-6 h-80 animate-pulse bg-[#F1F5F9]"
                  />
                ))}
              </div>
            ) : candidates.length === 0 ? (
              <div className="skylearn-card p-12 text-center text-[18px] text-[#475569]">
                {t.common.noData}
              </div>
            ) : isCategoryMode && categories.length > 0 ? (
              <div className="space-y-12">
                {categories.map((cat) => {
                  const catCandidates = candidates.filter((c) => c.categoryId === cat.id);
                  const chosenIds = selectedByCategory[cat.id] ?? [];
                  const isComplete = chosenIds.length === cat.requiredSelections;

                  return (
                    <section key={cat.id} className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="w-10 h-10 rounded-[12px] bg-[#F3E8FF] text-[#A855F7] flex items-center justify-center shrink-0">
                            <Layers className="w-5 h-5" />
                          </span>
                          <h3 className="font-display text-[22px] leading-[30px] font-semibold text-[#0F172A]">
                            {formatMsg(t.voting.categorySelectPrompt, {
                              count: cat.requiredSelections,
                              category: getCategoryName(cat),
                            })}
                          </h3>
                        </div>
                        {canVoteNow && (
                          <span
                            className={`text-base font-mono-num font-bold px-3.5 py-1 rounded-full ${
                              isComplete
                                ? 'bg-[#DCFCE7] text-[#16A34A]'
                                : 'bg-[#DBEAFE] text-[#1D4ED8]'
                            }`}
                          >
                            {formatMsg(t.voting.categoryRequirementBadge, {
                              selected: chosenIds.length,
                              required: cat.requiredSelections,
                            })}
                          </span>
                        )}
                      </div>

                      {catCandidates.length === 0 ? (
                        <div className="skylearn-card p-8 text-center text-base text-[#475569]">
                          {t.common.noData}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
                          {catCandidates.map((cand) => {
                            const isChosen = chosenIds.includes(cand.id);
                            return (
                              <div
                                key={cand.id}
                                onClick={() => {
                                  if (canVoteNow) {
                                    toggleCategoryCandidate(cat, cand.id);
                                  }
                                }}
                                className={`rounded-[20px] overflow-hidden flex flex-col transition-all ${
                                  canVoteNow ? 'cursor-pointer skylearn-card-interactive' : ''
                                } ${
                                  isChosen
                                    ? 'skylearn-card-active'
                                    : 'skylearn-card'
                                }`}
                              >
                                <div className="w-full min-h-[200px] bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-center p-2.5 overflow-hidden relative">
                                  <SafeImage
                                    src={cand.photoUrl}
                                    alt={getCandidateName(cand)}
                                    fallbackLabel={getCandidateName(cand)}
                                    kind="candidate"
                                    className="max-w-full w-auto h-auto max-h-[380px] object-contain rounded-[12px]"
                                    fallbackClassName="w-full min-h-[180px] rounded-[12px]"
                                  />
                                  {isChosen && (
                                    <span className="absolute top-3 right-3 w-10 h-10 rounded-full bg-[#22C55E] text-white flex items-center justify-center shadow-md">
                                      <Check className="w-5 h-5" />
                                    </span>
                                  )}
                                </div>
                                <div className="p-6 flex-1 flex flex-col">
                                  <h4 className="font-display text-[22px] leading-[30px] font-bold text-[#0F172A] mb-2">
                                    {getCandidateName(cand)}
                                  </h4>
                                  <p className="text-base leading-[26px] text-[#475569] flex-1 mb-6">
                                    {getCandidateDesc(cand)}
                                  </p>
                                  {canVoteNow && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleCategoryCandidate(cat, cand.id);
                                      }}
                                      className={`w-full min-h-[56px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-[18px] font-semibold rounded-[16px] transition-all active:scale-[0.97] ${
                                        isChosen
                                          ? 'bg-[#22C55E] text-white'
                                          : 'bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#DBEAFE] hover:border-[#3B82F6] text-[#0F172A]'
                                      }`}
                                    >
                                      {isChosen ? (
                                        <>
                                          <Check className="w-5 h-5" />
                                          {t.voting.selectedLabel}
                                        </>
                                      ) : (
                                        <>
                                          <Vote className="w-5 h-5 text-[#3B82F6]" />
                                          {t.voting.chooseBtn}
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
                {candidates.map((cand) => {
                  const isChosen = chosenCandidate?.id === cand.id;

                  return (
                    <div
                      key={cand.id}
                      onClick={() => {
                        if (canVoteNow) {
                          setChosenCandidate(cand);
                          setVoteError('');
                        }
                      }}
                      className={`rounded-[20px] overflow-hidden flex flex-col transition-all ${
                        canVoteNow ? 'cursor-pointer skylearn-card-interactive' : ''
                      } ${isChosen ? 'skylearn-card-active' : 'skylearn-card'}`}
                    >
                      <div className="w-full min-h-[200px] bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-center p-2.5 overflow-hidden relative">
                        <SafeImage
                          src={cand.photoUrl}
                          alt={getCandidateName(cand)}
                          fallbackLabel={getCandidateName(cand)}
                          kind="candidate"
                          className="max-w-full w-auto h-auto max-h-[380px] object-contain rounded-[12px]"
                          fallbackClassName="w-full min-h-[180px] rounded-[12px]"
                        />
                        {isChosen && (
                          <span className="absolute top-3 right-3 w-10 h-10 rounded-full bg-[#22C55E] text-white flex items-center justify-center shadow-md">
                            <Check className="w-5 h-5" />
                          </span>
                        )}
                      </div>
                      <div className="p-6 flex-1 flex flex-col">
                        <h3 className="font-display text-[22px] leading-[30px] font-bold text-[#0F172A] mb-2">
                          {getCandidateName(cand)}
                        </h3>
                        <p className="text-base leading-[26px] text-[#475569] flex-1 mb-6">
                          {getCandidateDesc(cand)}
                        </p>
                        {canVoteNow && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setChosenCandidate(cand);
                              setVoteError('');
                            }}
                            className={`w-full min-h-[56px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-[18px] font-semibold rounded-[16px] transition-all active:scale-[0.97] ${
                              isChosen
                                ? 'bg-[#22C55E] text-white'
                                : 'bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#DBEAFE] hover:border-[#3B82F6] text-[#0F172A]'
                            }`}
                          >
                            {isChosen ? (
                              <>
                                <Check className="w-5 h-5" />
                                {t.voting.selectedLabel}
                              </>
                            ) : (
                              <>
                                <Vote className="w-5 h-5 text-[#3B82F6]" />
                                {t.voting.chooseBtn}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Next Step Bar: Simple Voting */}
            {canVoteNow && !isCategoryMode && chosenCandidate && (
              <div className="sticky bottom-4 mt-8 bg-[#FFFFFF] border-[3px] border-[#3B82F6] rounded-[20px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_12px_32px_rgba(59,130,246,0.15)]">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-[#475569]">{t.voting.selectedLabel}</p>
                  <p className="font-display text-[20px] font-bold text-[#0F172A] truncate">
                    {getCandidateName(chosenCandidate)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVoteError('');
                    setConfirmOpen(true);
                  }}
                  className="skylearn-btn-primary w-full sm:w-auto min-h-[56px] px-8 py-3 text-[18px] font-semibold shrink-0"
                >
                  {t.voting.continueBtn}
                </button>
              </div>
            )}

            {/* Next Step Bar: Category-Based Voting */}
            {canVoteNow && isCategoryMode && categories.length > 0 && (
              <div className="sticky bottom-4 mt-8 bg-[#FFFFFF] border-[3px] border-[#3B82F6] rounded-[20px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_12px_32px_rgba(59,130,246,0.15)]">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-[#1D4ED8]">
                    {formatMsg(t.voting.totalSelectionProgress, {
                      selected: totalCategorySelected,
                      required: totalCategoryRequired,
                    })}
                  </p>
                  <p className="text-base font-medium text-[#0F172A] truncate mt-0.5">
                    {categories
                      .map(
                        (cat) =>
                          `${getCategoryName(cat)}: ${selectedByCategory[cat.id]?.length ?? 0}/${cat.requiredSelections}`
                      )
                      .join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReviewCategoryVote}
                  className="skylearn-btn-primary w-full sm:w-auto min-h-[56px] px-8 py-3 text-[18px] font-semibold shrink-0"
                >
                  {t.voting.continueBtn}
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Bright Warm Intro Strip */}
            <section className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
              <div className="max-w-[1280px] mx-auto px-5 sm:px-6 py-12 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="max-w-2xl">
                  <h1 className="font-display text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-bold text-[#0F172A] mb-3">
                    {t.hero.title}
                  </h1>
                  <p className="text-[18px] leading-[28px] sm:text-[20px] sm:leading-[32px] text-[#475569]">
                    {t.hero.subtitle}
                  </p>
                </div>
                {!firebaseUser && (
                  <button
                    type="button"
                    onClick={goToAccount}
                    className="skylearn-btn-primary min-h-[64px] px-8 py-4 text-[20px] font-semibold whitespace-nowrap self-start sm:self-auto shrink-0"
                  >
                    {t.hero.ctaSignIn}
                  </button>
                )}
              </div>
            </section>

            {/* Compact User Guide Entry Point */}
            <section className="max-w-[1280px] mx-auto px-5 sm:px-6 pt-8">
              <div className="skylearn-card skylearn-card-interactive p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center shrink-0">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-[20px] leading-[28px] font-bold text-[#0F172A]">
                      {t.userGuide.bannerTitle}
                    </h2>
                    <p className="text-base leading-[24px] text-[#475569] mt-0.5">
                      {t.userGuide.bannerDescription}
                    </p>
                  </div>
                </div>
                <Link
                  href="/user-guide"
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-semibold text-[#3B82F6] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#3B82F6]/40 rounded-[16px] transition-colors whitespace-nowrap self-start sm:self-auto shrink-0"
                >
                  <span>{t.userGuide.bannerLink}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </div>
            </section>

            {/* Elections List Section */}
            <section className="max-w-[1280px] mx-auto px-5 sm:px-6 pt-8 pb-12">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 mb-8">
                <div>
                  <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A]">
                    {t.elections.heading}
                  </h2>
                  <p className="text-[18px] leading-[28px] text-[#475569] mt-1">
                    {t.elections.subheading}
                  </p>
                </div>

                <div
                  className="inline-flex items-center p-1.5 bg-[#F1F5F9] border border-[#E2E8F0] rounded-[16px] self-start overflow-x-auto max-w-full"
                  role="tablist"
                >
                  {(
                    [
                      ['all', t.elections.filterAll],
                      ['active', t.elections.filterActive],
                      ['upcoming', t.elections.filterUpcoming],
                      ['ended', t.elections.filterEnded],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      role="tab"
                      aria-selected={statusFilter === val}
                      onClick={() => setStatusFilter(val)}
                      className={`min-h-[44px] px-4 py-2 text-base font-semibold rounded-[12px] transition-colors whitespace-nowrap shrink-0 ${
                        statusFilter === val
                          ? 'bg-[#3B82F6] text-white shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {loadingElections ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="skylearn-card p-6 h-72 animate-pulse bg-[#F1F5F9]"
                    />
                  ))}
                </div>
              ) : filteredElections.length === 0 ? (
                <div className="skylearn-card p-12 text-center">
                  <div className="w-16 h-16 rounded-2xl bg-[#DBEAFE] text-[#3B82F6] flex items-center justify-center mx-auto mb-4">
                    <Vote className="w-8 h-8" />
                  </div>
                  <h3 className="font-display text-[24px] font-semibold text-[#0F172A] mb-2">
                    {t.elections.emptyTitle}
                  </h3>
                  <p className="text-[18px] text-[#475569] max-w-md mx-auto">
                    {t.elections.emptyBody}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
                  {filteredElections.map((elec) => {
                    const countdownText = formatCountdown(elec);

                    return (
                      <article
                        key={elec.id}
                        className="skylearn-card skylearn-card-interactive p-6 flex flex-col"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                          {renderStatusLabel(elec.status)}
                          {countdownText && (
                            <span
                              className={`inline-flex items-center gap-1.5 text-sm font-semibold font-mono-num tabular-nums ${
                                elec.status === 'active' ? 'text-[#16A34A]' : 'text-[#3B82F6]'
                              }`}
                            >
                              <Timer className="w-4 h-4 shrink-0" />
                              <span>{countdownText}</span>
                            </span>
                          )}
                        </div>

                        <h3 className="font-display text-[22px] leading-[30px] font-bold text-[#0F172A] mb-2">
                          {getElectionTitle(elec)}
                        </h3>
                        <p className="text-base leading-[26px] text-[#475569] line-clamp-3 mb-6 flex-1">
                          {getElectionDesc(elec)}
                        </p>

                        <div className="border-t border-[#E2E8F0] pt-4 mb-6 space-y-2 text-base text-[#475569]">
                          <div className="flex items-center gap-2 font-mono-num">
                            <Calendar className="w-4 h-4 text-[#3B82F6] shrink-0" />
                            <span>
                              {t.elections.startLabel}: {formatDateTime(elec.startAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 font-mono-num">
                            <Clock className="w-4 h-4 text-[#475569] shrink-0" />
                            <span>
                              {t.elections.endLabel}: {formatDateTime(elec.endAt)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedElectionId(elec.id);
                            setChosenCandidate(null);
                            setSelectedByCategory({});
                            setConfirmOpen(false);
                            setVoteError('');
                            setView('ballot');
                          }}
                          className={`w-full min-h-[56px] px-5 py-3 text-[18px] font-semibold rounded-[16px] transition-all active:scale-[0.97] ${
                            elec.status === 'active'
                              ? 'skylearn-btn-primary'
                              : 'bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0F172A]'
                          }`}
                        >
                          {t.elections.viewElectionBtn}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Step 2: Voting Confirmation Dialog */}
      {confirmOpen && selectedElection && (isCategoryMode || chosenCandidate) && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] max-w-lg w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto shadow-[0_24px_48px_rgba(15,23,42,0.12)]">
            <h3 className="font-display text-[28px] leading-[36px] font-bold text-[#0F172A] mb-2">
              {t.voting.confirmTitle}
            </h3>
            <p className="text-[18px] leading-[28px] text-[#475569] mb-5">
              {isCategoryMode ? t.voting.confirmCategoryPrompt : t.voting.confirmPrompt}
            </p>

            {isCategoryMode ? (
              <div className="space-y-3 mb-5">
                {categories.map((cat) => {
                  const chosenList = (selectedByCategory[cat.id] ?? [])
                    .map((id) => candidateById.get(id))
                    .filter((c): c is CandidateRecord => Boolean(c));
                  return (
                    <div
                      key={cat.id}
                      className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] p-4 space-y-2.5"
                    >
                      <p className="text-base font-bold text-[#3B82F6]">
                        {getCategoryName(cat)}
                      </p>
                      <div className="space-y-2">
                        {chosenList.map((cand) => (
                          <div key={cand.id} className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-[12px] overflow-hidden shrink-0 bg-[#F8FAFC] ring-2 ring-[#3B82F6] p-0.5 flex items-center justify-center">
                              <SafeImage
                                src={cand.photoUrl}
                                alt={getCandidateName(cand)}
                                fallbackLabel={getCandidateName(cand)}
                                kind="candidate"
                                className="w-full h-full object-contain rounded-[10px]"
                              />
                            </div>
                            <p className="text-base font-bold text-[#0F172A] truncate">
                              {getCandidateName(cand)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : chosenCandidate ? (
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] p-4 mb-5 flex items-center gap-4">
                <div className="w-16 h-16 rounded-[14px] overflow-hidden shrink-0 bg-[#F8FAFC] ring-2 ring-[#3B82F6] p-0.5 flex items-center justify-center">
                  <SafeImage
                    src={chosenCandidate.photoUrl}
                    alt={getCandidateName(chosenCandidate)}
                    fallbackLabel={getCandidateName(chosenCandidate)}
                    kind="candidate"
                    className="w-full h-full object-contain rounded-[10px]"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[18px] font-bold text-[#0F172A] truncate">
                    {getCandidateName(chosenCandidate)}
                  </p>
                  <p className="text-base text-[#475569] truncate">
                    {getElectionTitle(selectedElection)}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="bg-[#DBEAFE] border border-[#3B82F6]/30 rounded-[16px] p-4 mb-6 flex items-start gap-3 text-base text-[#1D4ED8] leading-relaxed">
              <Lock className="w-5 h-5 text-[#3B82F6] shrink-0 mt-0.5" />
              <span>{t.voting.confirmExplanation}</span>
            </div>

            {voteError && (
              <div className="mb-5 p-4 rounded-[16px] bg-[#FEE2E2] border border-[#F87171] text-base text-[#B91C1C] flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
                <span>{voteError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmVote}
                className="skylearn-btn-primary flex-1 min-h-[64px] px-6 py-4 text-[18px] font-semibold disabled:opacity-50"
              >
                {submitting ? t.voting.submittingBtn : t.voting.confirmSubmitBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="min-h-[64px] px-6 py-4 text-[18px] font-semibold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors"
              >
                {t.voting.cancelBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <PublicFooter
        language={language}
        platformName={settings?.platformName}
        supportTelegram={settings?.supportTelegram}
        onGoElections={goToElections}
        onGoAccount={goToAccount}
      />
    </div>
  );
}
