'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL, getDictionary } from '@/lib/i18n';
import {
  deleteUserFirestoreAccount,
  setUserAccountStatus,
  setVoterElectionEligibility,
  subscribeAdmins,
  subscribeAllUsers,
  subscribeEligibleVoters,
} from '@/lib/voting-service';
import type {
  AdminRecord,
  ElectionRecord,
  EligibleVoterRecord,
  Language,
  UserProfile,
} from '@/lib/types';

interface VoterManagerProps {
  language: Language;
  admin: AdminRecord;
  elections: ElectionRecord[];
}

function formatDateValue(ts: unknown, language: Language): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(language === 'my' ? 'en-GB' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTimeValue(ts: unknown, language: Language): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(language === 'my' ? 'en-GB' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function VoterManager({ language, admin, elections }: VoterManagerProps) {
  const t = getDictionary(language);
  const isSuperAdmin = admin.role === 'super_admin';

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [adminsList, setAdminsList] = useState<AdminRecord[]>([]);
  const [search, setSearch] = useState('');
  const [selectedElectionId, setSelectedElectionId] = useState<string>('');
  const [eligState, setEligState] = useState<{
    electionId: string;
    list: EligibleVoterRecord[];
  } | null>(null);

  const [detailUser, setDetailUser] = useState<UserProfile | null>(null);
  const [confirmDisableUser, setConfirmDisableUser] = useState<UserProfile | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserProfile | null>(null);
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const activeElectionId = selectedElectionId || elections[0]?.id || '';
  const eligList = useMemo(
    () => (eligState?.electionId === activeElectionId ? eligState.list : []),
    [eligState, activeElectionId]
  );

  useEffect(() => {
    const unsub = subscribeAllUsers(setUsers);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const unsub = subscribeAdmins(setAdminsList);
    return () => unsub();
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!activeElectionId) return;
    const id = activeElectionId;
    const unsub = subscribeEligibleVoters(id, (list) => setEligState({ electionId: id, list }));
    return () => unsub();
  }, [activeElectionId]);

  const adminByUid = useMemo(() => {
    const map = new Map<string, AdminRecord>();
    for (const a of adminsList) {
      map.set(a.uid, a);
    }
    return map;
  }, [adminsList]);

  const eligMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const r of eligList) {
      map.set(r.userId, r.eligible);
    }
    return map;
  }, [eligList]);

  const selectedElection = elections.find((e) => e.id === activeElectionId) || null;

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, search]);

  function isProtectedUser(u: UserProfile): boolean {
    if (u.uid === admin.uid) return true;
    if (u.email.trim().toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) return true;
    const adm = adminByUid.get(u.uid);
    return adm?.role === 'super_admin';
  }

  function getRoleLabel(u: UserProfile): string {
    if (u.email.trim().toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) {
      return t.admin.superAdminRole;
    }
    const adm = adminByUid.get(u.uid);
    if (adm?.role === 'super_admin') return t.admin.superAdminRole;
    if (adm?.role === 'election_admin') return t.admin.electionAdminRole;
    return t.admin.roleVoter;
  }

  async function handleAccountToggle(u: UserProfile) {
    if (isProtectedUser(u)) return;
    setFeedback(null);
    if (u.status === 'active') {
      setConfirmDisableUser(u);
    } else {
      setBusyUid(u.uid);
      try {
        await setUserAccountStatus(admin, u.uid, 'active', u.fullName);
        setFeedback({ type: 'success', message: `${t.admin.userEnabledSuccess} (${u.email})` });
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to enable account.',
        });
      } finally {
        setBusyUid(null);
      }
    }
  }

  async function handleConfirmDisable() {
    if (!confirmDisableUser) return;
    const target = confirmDisableUser;
    setFeedback(null);
    setBusyUid(target.uid);
    try {
      await setUserAccountStatus(admin, target.uid, 'disabled', target.fullName);
      setConfirmDisableUser(null);
      setFeedback({ type: 'success', message: `${t.admin.userDisabledSuccess} (${target.email})` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to disable account.',
      });
    } finally {
      setBusyUid(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!confirmDeleteUser || !isSuperAdmin || !deleteAcknowledged) return;
    const target = confirmDeleteUser;
    setFeedback(null);
    setBusyUid(target.uid);
    try {
      await deleteUserFirestoreAccount(
        admin,
        target,
        elections.map((e) => e.id)
      );
      setConfirmDeleteUser(null);
      setDeleteAcknowledged(false);
      if (detailUser?.uid === target.uid) setDetailUser(null);
      setFeedback({ type: 'success', message: `${t.admin.userDeletedSuccess} (${target.email})` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to delete account.',
      });
    } finally {
      setBusyUid(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
            {t.admin.votersTitle}
          </h2>
          <span className="px-3 py-0.5 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-bold font-mono-num text-[#475569]">
            {filteredUsers.length} / {users.length}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.admin.searchVotersPlaceholder}
              className="w-full sm:w-72 min-h-[48px] pl-10 pr-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] placeholder:text-[#94A3B8] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
            />
          </div>
          {elections.length > 0 && (
            <select
              value={activeElectionId}
              onChange={(e) => setSelectedElectionId(e.target.value)}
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
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-[16px] border text-sm font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#DCFCE7] border-[#22C55E]/50 text-[#16A34A]'
              : 'bg-[#FEE2E2] border-[#F87171] text-[#B91C1C]'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label={t.common.close}
            className="opacity-80 hover:opacity-100 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {filteredUsers.length === 0 ? (
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-12 text-center text-base text-[#475569]">
          {t.common.noData}
        </div>
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-4">
            {filteredUsers.map((u) => {
              const explicitElig = eligMap.get(u.uid);
              const isCurrentlyEligible =
                selectedElection?.eligibilityMode === 'restricted'
                  ? explicitElig === true
                  : explicitElig !== false;
              const isProtected = isProtectedUser(u);
              const isBusy = busyUid === u.uid;

              return (
                <div
                  key={u.uid}
                  className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 space-y-3 shadow-[0_4px_16px_rgba(15,23,42,0.03)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-[#0F172A] truncate">{u.fullName}</p>
                      <p className="text-xs text-[#475569] font-mono-num break-all">{u.email}</p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                        u.status === 'active'
                          ? 'bg-[#DCFCE7] text-[#16A34A]'
                          : 'bg-[#FEE2E2] text-[#B91C1C]'
                      }`}
                    >
                      {u.status === 'active' ? t.admin.statusActive : t.admin.statusDisabled}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                    <span className="font-medium">
                      {u.authProvider === 'google' ? t.auth.providerGoogle : t.auth.providerPassword}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#16A34A] font-bold">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#3B82F6]" />
                      {u.emailVerified ? t.auth.emailVerifiedBadge : 'Unverified'}
                    </span>
                    <span className="font-mono-num">
                      {t.admin.voterCreatedCol}: {formatDateValue(u.createdAt, language)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E2E8F0]">
                    <button
                      type="button"
                      onClick={() => setDetailUser(u)}
                      className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#3B82F6]" />
                      {t.admin.viewDetailsBtn}
                    </button>

                    {selectedElection && (
                      <button
                        type="button"
                        onClick={() =>
                          setVoterElectionEligibility(
                            admin,
                            selectedElection.id,
                            u.uid,
                            !isCurrentlyEligible
                          )
                        }
                        className={`flex-1 min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-[12px] border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                          isCurrentlyEligible
                            ? 'text-[#16A34A] border-[#22C55E]/50 bg-[#DCFCE7] hover:bg-[#BBF7D0]/70'
                            : 'text-[#B91C1C] border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70'
                        }`}
                      >
                        {isCurrentlyEligible ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.admin.grantEligibilityBtn}
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            {t.admin.revokeEligibilityBtn}
                          </>
                        )}
                      </button>
                    )}

                    {isProtected ? (
                      <span className="text-xs font-bold text-[#475569] px-2 py-1">
                        {t.admin.protectedAccountLabel}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAccountToggle(u)}
                          className={`min-h-[42px] px-3.5 py-1.5 text-xs font-bold rounded-[12px] border transition-colors disabled:opacity-50 cursor-pointer ${
                            u.status === 'active'
                              ? 'text-[#B91C1C] border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70'
                              : 'text-[#16A34A] border-[#22C55E]/50 bg-[#DCFCE7] hover:bg-[#BBF7D0]/70'
                          }`}
                        >
                          {u.status === 'active'
                            ? t.admin.disableAccountBtn
                            : t.admin.enableAccountBtn}
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDeleteAcknowledged(false);
                              setConfirmDeleteUser(u);
                            }}
                            className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FFFFFF] hover:bg-[#FEE2E2] rounded-[12px] inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.admin.deleteAccountBtn}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto bg-[#FFFFFF]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-xs font-bold text-[#475569] uppercase tracking-wider">
                    <th className="py-3.5 px-4">{t.admin.voterNameCol}</th>
                    <th className="py-3.5 px-4">{t.admin.voterEmailCol}</th>
                    <th className="py-3.5 px-4">{t.admin.voterProviderCol}</th>
                    <th className="py-3.5 px-4">{t.admin.voterVerifiedCol}</th>
                    <th className="py-3.5 px-4">{t.admin.voterCreatedCol}</th>
                    <th className="py-3.5 px-4">{t.admin.voterStatusCol}</th>
                    {selectedElection && (
                      <th className="py-3.5 px-4">{t.admin.eligibleForElectionCol}</th>
                    )}
                    <th className="py-3.5 px-4 text-right">{t.admin.voterActionsCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {filteredUsers.map((u) => {
                    const explicitElig = eligMap.get(u.uid);
                    const isCurrentlyEligible =
                      selectedElection?.eligibilityMode === 'restricted'
                        ? explicitElig === true
                        : explicitElig !== false;
                    const isProtected = isProtectedUser(u);
                    const isBusy = busyUid === u.uid;

                    return (
                      <tr key={u.uid} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3.5 px-4 font-bold text-[#0F172A]">{u.fullName}</td>
                        <td className="py-3.5 px-4 text-xs font-mono-num text-[#475569]">{u.email}</td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#0F172A]">
                          {u.authProvider === 'google'
                            ? t.auth.providerGoogle
                            : t.auth.providerPassword}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <span className="inline-flex items-center gap-1 text-[#16A34A] font-bold">
                            <ShieldCheck className="w-3.5 h-3.5 text-[#3B82F6]" />
                            {u.emailVerified ? t.auth.emailVerifiedBadge : 'Unverified'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono-num text-[#475569] whitespace-nowrap">
                          {formatDateValue(u.createdAt, language)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-bold">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full ${
                              u.status === 'active'
                                ? 'bg-[#DCFCE7] text-[#16A34A]'
                                : 'bg-[#FEE2E2] text-[#B91C1C]'
                            }`}
                          >
                            {u.status === 'active' ? t.admin.statusActive : t.admin.statusDisabled}
                          </span>
                        </td>
                        {selectedElection && (
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                setVoterElectionEligibility(
                                  admin,
                                  selectedElection.id,
                                  u.uid,
                                  !isCurrentlyEligible
                                )
                              }
                              className={`min-h-[38px] px-3 py-1 text-xs font-bold rounded-[12px] border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isCurrentlyEligible
                                  ? 'text-[#16A34A] border-[#22C55E]/50 bg-[#DCFCE7] hover:bg-[#BBF7D0]/70'
                                  : 'text-[#B91C1C] border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70'
                              }`}
                            >
                              {isCurrentlyEligible ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {t.admin.grantEligibilityBtn}
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  {t.admin.revokeEligibilityBtn}
                                </>
                              )}
                            </button>
                          </td>
                        )}
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailUser(u)}
                              className="min-h-[38px] px-3 py-1 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#3B82F6]" />
                              {t.admin.viewDetailsBtn}
                            </button>

                            {isProtected ? (
                              <span className="text-xs font-bold text-[#475569] px-2">
                                {t.admin.protectedAccountLabel}
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleAccountToggle(u)}
                                  className={`min-h-[38px] px-3 py-1 text-xs font-bold rounded-[12px] border transition-colors disabled:opacity-50 cursor-pointer ${
                                    u.status === 'active'
                                      ? 'text-[#B91C1C] border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70'
                                      : 'text-[#16A34A] border-[#22C55E]/50 bg-[#DCFCE7] hover:bg-[#BBF7D0]/70'
                                  }`}
                                >
                                  {u.status === 'active'
                                    ? t.admin.disableAccountBtn
                                    : t.admin.enableAccountBtn}
                                </button>
                                {isSuperAdmin && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setDeleteAcknowledged(false);
                                      setConfirmDeleteUser(u);
                                    }}
                                    className="min-h-[38px] px-3 py-1 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FFFFFF] hover:bg-[#FEE2E2] rounded-[12px] inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    {t.admin.deleteAccountBtn}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* User Account Details Modal */}
      {detailUser && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.12)] p-6 sm:p-7 max-w-md w-full max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-[#0F172A]">
                  {t.admin.userDetailsTitle}
                </h3>
                <p className="text-xs text-[#475569] mt-0.5 font-mono-num break-all">
                  {detailUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                aria-label={t.common.close}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] divide-y divide-[#E2E8F0] text-sm">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.voterNameCol}</span>
                <span className="text-[#0F172A] font-bold text-right">{detailUser.fullName}</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.userUidLabel}</span>
                <span className="text-[#0F172A] font-mono-num text-xs text-right break-all">
                  {detailUser.uid}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.accountRoleLabel}</span>
                <span className="text-[#0F172A] font-bold text-right">{getRoleLabel(detailUser)}</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.voterStatusCol}</span>
                <span
                  className={`font-bold text-right ${
                    detailUser.status === 'active' ? 'text-[#16A34A]' : 'text-[#B91C1C]'
                  }`}
                >
                  {detailUser.status === 'active' ? t.admin.statusActive : t.admin.statusDisabled}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.voterProviderCol}</span>
                <span className="text-[#0F172A] font-medium text-right">
                  {detailUser.authProvider === 'google'
                    ? t.auth.providerGoogle
                    : t.auth.providerPassword}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.verificationLevelLabel}</span>
                <span className="text-[#1D4ED8] font-mono-num font-bold text-right">
                  {detailUser.identityVerificationLevel}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.languageLabel}</span>
                <span className="text-[#0F172A] font-mono-num text-right uppercase font-bold">
                  {detailUser.language}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.registeredAtLabel}</span>
                <span className="text-[#0F172A] font-mono-num text-xs text-right">
                  {formatDateTimeValue(detailUser.createdAt, language)}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#475569]">{t.admin.lastUpdatedLabel}</span>
                <span className="text-[#0F172A] font-mono-num text-xs text-right">
                  {formatDateTimeValue(detailUser.updatedAt, language)}
                </span>
              </div>
            </div>

            <div className="bg-[#DBEAFE]/60 border border-[#3B82F6]/30 rounded-[14px] p-3.5 flex items-start gap-2.5 text-xs font-medium text-[#1E3A8A]">
              <Lock className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
              <span>{t.admin.detailsPrivacyNote}</span>
            </div>

            <button
              type="button"
              onClick={() => setDetailUser(null)}
              className="w-full min-h-[48px] px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Disabling Account */}
      {confirmDisableUser && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.12)] p-6 sm:p-7 max-w-sm w-full">
            <p className="font-display text-lg font-bold text-[#0F172A] mb-1">
              {confirmDisableUser.fullName}
            </p>
            <p className="text-xs font-mono-num text-[#475569] mb-4 break-all">
              {confirmDisableUser.email}
            </p>
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[16px] p-4 mb-5">
              <p className="text-sm font-bold text-[#B91C1C] leading-relaxed">
                {t.admin.confirmDisableVoter}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={busyUid === confirmDisableUser.uid}
                onClick={handleConfirmDisable}
                className="flex-1 min-h-[48px] px-4 py-2 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-[16px] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {t.admin.disableAccountBtn}
              </button>
              <button
                type="button"
                disabled={busyUid === confirmDisableUser.uid}
                onClick={() => setConfirmDisableUser(null)}
                className="min-h-[48px] px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Super-Admin-Only Permanent Deletion */}
      {confirmDeleteUser && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.14)] p-6 sm:p-7 max-w-md w-full max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-[14px] bg-[#FEE2E2] border border-[#F87171] text-[#B91C1C] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-[#0F172A]">
                  {t.admin.confirmDeleteUserTitle}
                </h3>
                <p className="text-sm text-[#0F172A] font-bold mt-0.5 truncate">
                  {confirmDeleteUser.fullName}
                </p>
                <p className="text-xs font-mono-num text-[#475569] break-all">
                  {confirmDeleteUser.email}
                </p>
              </div>
            </div>

            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[14px] p-3.5 text-sm font-medium text-[#B91C1C] leading-relaxed">
              {t.admin.confirmDeleteUserWarning}
            </div>

            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] p-4 space-y-3 text-xs">
              <div>
                <p className="font-bold text-[#0F172A] mb-1">
                  {t.admin.confirmDeleteUserRemovalsTitle}
                </p>
                <ul className="space-y-1 text-[#475569] list-disc pl-4">
                  {t.admin.confirmDeleteUserRemovals.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="pt-2.5 border-t border-[#E2E8F0]">
                <p className="font-bold text-[#16A34A] mb-1">
                  {t.admin.confirmDeleteUserPreservedTitle}
                </p>
                <ul className="space-y-1 text-[#475569] list-disc pl-4">
                  {t.admin.confirmDeleteUserPreserved.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="bg-[#DBEAFE]/60 border border-[#3B82F6]/30 rounded-[14px] p-3.5 text-xs font-medium text-[#1E3A8A] leading-relaxed">
              {t.admin.starterTierAuthNotice}
            </div>

            <label className="flex items-start gap-2.5 text-sm font-medium text-[#0F172A] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deleteAcknowledged}
                onChange={(e) => setDeleteAcknowledged(e.target.checked)}
                className="mt-1 w-4 h-4 accent-[#DC2626]"
              />
              <span>{t.admin.confirmDeleteUserCheckbox}</span>
            </label>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                disabled={!deleteAcknowledged || busyUid === confirmDeleteUser.uid}
                onClick={handleConfirmPermanentDelete}
                className="flex-1 min-h-[48px] px-4 py-2 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-[16px] transition-colors disabled:opacity-40 cursor-pointer"
              >
                {busyUid === confirmDeleteUser.uid
                  ? t.common.loading
                  : t.admin.confirmDeleteUserSubmitBtn}
              </button>
              <button
                type="button"
                disabled={busyUid === confirmDeleteUser.uid}
                onClick={() => {
                  setConfirmDeleteUser(null);
                  setDeleteAcknowledged(false);
                }}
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
