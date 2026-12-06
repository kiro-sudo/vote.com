'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  History,
  Layers,
  Mail,
  Search,
  UserCheck,
  Users,
  Vote,
} from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import {
  fetchParticipationsForAdmin,
  recordAuditLog,
  subscribeAllUsers,
  subscribeAllVotingHistoryForAdmin,
} from '@/lib/voting-service';
import type {
  AdminRecord,
  ElectionRecord,
  Language,
  ParticipationRecord,
  UserProfile,
  VotedCandidateSnapshot,
  VotingHistoryRecord,
  VotingMode,
} from '@/lib/types';

interface VoterHistoryViewProps {
  language: Language;
  admin: AdminRecord;
  elections: ElectionRecord[];
}

interface UnifiedAdminHistoryRow {
  rowKey: string;
  isLegacy: boolean;
  voterUid: string;
  voterName: string;
  voterEmail: string;
  accountRemoved: boolean;
  electionId: string;
  electionTitleEn: string;
  electionTitleMy: string;
  votingMode: VotingMode;
  votedCandidates: VotedCandidateSnapshot[];
  legacyVoteCount?: number;
  castAt: unknown;
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date }).toDate().getTime();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  return 0;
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

function escapeCsvCell(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function VoterHistoryView({ language, admin, elections }: VoterHistoryViewProps) {
  const t = getDictionary(language);
  const [historyRecords, setHistoryRecords] = useState<VotingHistoryRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [participations, setParticipations] = useState<ParticipationRecord[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedElectionId, setSelectedElectionId] = useState<string>('all');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const electionsKey = elections.map((e) => e.id).join(',');

  useEffect(() => {
    const unsubUsers = subscribeAllUsers(setUsers);
    const unsubHistory = subscribeAllVotingHistoryForAdmin(
      (records) => {
        setHistoryRecords(records);
        setHistoryLoaded(true);
        setErrorMessage(null);
      },
      (err) => {
        setHistoryLoaded(true);
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load voter history.');
      }
    );
    return () => {
      unsubUsers();
      unsubHistory();
    };
  }, []);

  useEffect(() => {
    if (!electionsKey) return;
    let active = true;
    const ids = electionsKey.split(',').filter(Boolean);
    fetchParticipationsForAdmin(ids)
      .then((list) => {
        if (active) setParticipations(list);
      })
      .catch(() => {
        if (active) setParticipations([]);
      });
    return () => {
      active = false;
    };
  }, [electionsKey]);

  const activeParticipations = useMemo(
    () => (electionsKey ? participations : []),
    [electionsKey, participations]
  );

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(u.uid, u);
    }
    return map;
  }, [users]);

  const electionMap = useMemo(() => {
    const map = new Map<string, ElectionRecord>();
    for (const el of elections) {
      map.set(el.id, el);
    }
    return map;
  }, [elections]);

  const unifiedRows = useMemo<UnifiedAdminHistoryRow[]>(() => {
    const recordedCountsByPair = new Map<string, number>();

    const rows: UnifiedAdminHistoryRow[] = historyRecords.map((rec) => {
      const pairKey = `${rec.electionId}::${rec.voterUid}`;
      const candCount = Array.isArray(rec.votedCandidates) ? rec.votedCandidates.length : 0;
      recordedCountsByPair.set(pairKey, (recordedCountsByPair.get(pairKey) ?? 0) + candCount);

      const userProfile = userMap.get(rec.voterUid);
      const electionObj = electionMap.get(rec.electionId);

      return {
        rowKey: `hist-${rec.voterUid}-${rec.historyId}`,
        isLegacy: false,
        voterUid: rec.voterUid,
        voterName: userProfile?.fullName || t.admin.voterHistoryDeletedAccountLabel,
        voterEmail: userProfile ? (rec.voterEmail || userProfile.email || '—') : '—',
        accountRemoved: !userProfile,
        electionId: rec.electionId,
        electionTitleEn: electionObj?.titleEn || rec.electionTitleEn,
        electionTitleMy: electionObj?.titleMy || rec.electionTitleMy || rec.electionTitleEn,
        votingMode: rec.votingMode || electionObj?.votingMode || 'simple',
        votedCandidates: rec.votedCandidates ?? [],
        castAt: rec.castAt,
      };
    });

    // Include legacy participation entries that lack detailed voting_history receipts
    for (const p of activeParticipations) {
      if (!p.voteCount || p.voteCount <= 0) continue;
      const pairKey = `${p.electionId}::${p.userId}`;
      const recordedCount = recordedCountsByPair.get(pairKey) ?? 0;
      if (p.voteCount > recordedCount) {
        const userProfile = userMap.get(p.userId);
        const electionObj = electionMap.get(p.electionId);
        rows.push({
          rowKey: `legacy-${p.electionId}-${p.userId}`,
          isLegacy: true,
          voterUid: p.userId,
          voterName: userProfile?.fullName || t.admin.voterHistoryDeletedAccountLabel,
          voterEmail: userProfile?.email || '—',
          accountRemoved: !userProfile,
          electionId: p.electionId,
          electionTitleEn: electionObj?.titleEn || p.electionId,
          electionTitleMy: electionObj?.titleMy || electionObj?.titleEn || p.electionId,
          votingMode: electionObj?.votingMode === 'category' ? 'category' : 'simple',
          votedCandidates: [],
          legacyVoteCount: p.voteCount - recordedCount,
          castAt: p.updatedAt,
        });
      }
    }

    rows.sort((a, b) => getTimestampMillis(b.castAt) - getTimestampMillis(a.castAt));
    return rows;
  }, [historyRecords, activeParticipations, userMap, electionMap, t.admin.voterHistoryDeletedAccountLabel]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (selectedElectionId !== 'all' && row.electionId !== selectedElectionId) {
        return false;
      }
      if (!q) return true;
      const candidateMatch = row.votedCandidates.some(
        (c) =>
          c.candidateNameEn.toLowerCase().includes(q) ||
          c.candidateNameMy.toLowerCase().includes(q) ||
          (c.categoryNameEn ?? '').toLowerCase().includes(q) ||
          (c.categoryNameMy ?? '').toLowerCase().includes(q)
      );
      return (
        row.voterName.toLowerCase().includes(q) ||
        row.voterEmail.toLowerCase().includes(q) ||
        row.voterUid.toLowerCase().includes(q) ||
        row.electionTitleEn.toLowerCase().includes(q) ||
        row.electionTitleMy.toLowerCase().includes(q) ||
        candidateMatch
      );
    });
  }, [unifiedRows, selectedElectionId, search]);

  const uniqueVoterCount = useMemo(() => {
    return new Set(filteredRows.map((r) => r.voterUid)).size;
  }, [filteredRows]);

  const uniqueElectionCount = useMemo(() => {
    return new Set(filteredRows.map((r) => r.electionId)).size;
  }, [filteredRows]);

  async function handleExportCsv() {
    if (filteredRows.length === 0) return;
    const header = [
      'Voter Name',
      'Voter Gmail / Email',
      'Voter UID',
      'Election ID',
      'Election Title',
      'Voting Mode',
      'Voted Candidate(s)',
      'Categories',
      'Record Type',
      'Date Cast',
    ];

    const lines = filteredRows.map((row) => {
      const electionTitle =
        language === 'my'
          ? row.electionTitleMy || row.electionTitleEn
          : row.electionTitleEn || row.electionTitleMy;
      const votedNames = row.isLegacy
        ? `${t.admin.voterHistoryLegacyNote} (${row.legacyVoteCount ?? 1})`
        : row.votedCandidates
            .map((c) => (language === 'my' ? c.candidateNameMy || c.candidateNameEn : c.candidateNameEn || c.candidateNameMy))
            .join('; ');
      const categories = row.isLegacy
        ? ''
        : row.votedCandidates
            .map((c) => (language === 'my' ? c.categoryNameMy || c.categoryNameEn || '' : c.categoryNameEn || c.categoryNameMy || ''))
            .filter(Boolean)
            .join('; ');

      return [
        escapeCsvCell(row.voterName),
        escapeCsvCell(row.voterEmail),
        escapeCsvCell(row.voterUid),
        escapeCsvCell(row.electionId),
        escapeCsvCell(electionTitle),
        escapeCsvCell(row.votingMode),
        escapeCsvCell(votedNames),
        escapeCsvCell(categories),
        escapeCsvCell(row.isLegacy ? 'legacy_participation' : 'ballot_receipt'),
        escapeCsvCell(formatDateTimeValue(row.castAt, language)),
      ];
    });

    const csv = [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `votecom-voter-history-${selectedElectionId}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    await recordAuditLog({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'EXPORT_VOTER_HISTORY',
      targetType: 'results',
      targetId: selectedElectionId === 'all' ? 'all_elections' : selectedElectionId,
      ...(selectedElectionId !== 'all' ? { electionId: selectedElectionId } : {}),
      details: `Exported ${filteredRows.length} voter history rows (scope=${selectedElectionId})`,
    });
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
            {t.admin.voterHistoryTitle}
          </h2>
          <p className="text-base text-[#475569] mt-1">{t.admin.voterHistorySubtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredRows.length === 0}
          className="skylearn-btn-primary min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] disabled:opacity-50 shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          {t.admin.voterHistoryExportBtn}
        </button>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-[#DBEAFE]/55 border border-[#3B82F6]/30 rounded-[20px] p-5 shadow-[0_4px_16px_rgba(59,130,246,0.06)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#1D4ED8]">{t.admin.voterHistoryMetricRecords}</p>
            <History className="w-5 h-5 text-[#3B82F6] shrink-0" />
          </div>
          <p className="font-display text-[34px] leading-tight font-bold text-[#1D4ED8] font-mono-num tabular-nums mt-2">
            {filteredRows.length}
          </p>
        </div>
        <div className="bg-[#DCFCE7]/55 border border-[#22C55E]/40 rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#16A34A]">{t.admin.voterHistoryMetricVoters}</p>
            <Users className="w-5 h-5 text-[#16A34A] shrink-0" />
          </div>
          <p className="font-display text-[34px] leading-tight font-bold text-[#16A34A] font-mono-num tabular-nums mt-2">
            {uniqueVoterCount}
          </p>
        </div>
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#475569]">{t.admin.voterHistoryMetricElections}</p>
            <Vote className="w-5 h-5 text-[#3B82F6] shrink-0" />
          </div>
          <p className="font-display text-[34px] leading-tight font-bold text-[#0F172A] font-mono-num tabular-nums mt-2">
            {uniqueElectionCount}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
        <div className="md:col-span-7 relative">
          <Search className="w-5 h-5 text-[#94A3B8] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.admin.voterHistorySearchPlaceholder}
            className="w-full min-h-[48px] pl-11 pr-4 py-2.5 text-base bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] text-[#0F172A] focus:outline-none focus:bg-[#FFFFFF] focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6]"
          />
        </div>

        <div className="md:col-span-5">
          <select
            value={selectedElectionId}
            onChange={(e) => setSelectedElectionId(e.target.value)}
            aria-label={t.admin.selectElectionLabel}
            className="w-full min-h-[48px] px-4 py-2.5 text-base font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-[16px] text-[#0F172A] focus:outline-none focus:bg-[#FFFFFF] focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6]"
          >
            <option value="all">{t.admin.allElectionsOption}</option>
            {elections.map((el) => (
              <option key={el.id} value={el.id}>
                {language === 'my' ? el.titleMy || el.titleEn : el.titleEn || el.titleMy}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-[16px] bg-[#FEE2E2] border border-[#F87171] text-sm font-medium text-[#B91C1C]">
          {t.common.errorPrefix}: {errorMessage}
        </div>
      )}

      {/* Records List / Table */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.03)]">
        {!historyLoaded ? (
          <div className="p-10 text-center text-base text-[#475569]">{t.common.loading}</div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-8 h-8 text-[#94A3B8] mx-auto" />
            <p className="text-base font-medium text-[#475569]">{t.admin.voterHistoryNoRecords}</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#E2E8F0]">
              {filteredRows.map((row) => {
                const electionTitle =
                  language === 'my'
                    ? row.electionTitleMy || row.electionTitleEn
                    : row.electionTitleEn || row.electionTitleMy;
                return (
                  <div key={row.rowKey} className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-bold text-[#0F172A] break-words">
                            {row.voterName}
                          </span>
                          {row.accountRemoved && (
                            <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-bold text-[#475569]">
                              {t.admin.voterHistoryDeletedAccountLabel}
                            </span>
                          )}
                        </div>
                        <p className="inline-flex items-center gap-1.5 text-sm text-[#475569] font-mono-num break-all mt-1">
                          <Mail className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
                          <span>{row.voterEmail}</span>
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] font-mono-num shrink-0">
                        <Clock className="w-3.5 h-3.5 text-[#94A3B8]" />
                        {formatDateTimeValue(row.castAt, language)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#0F172A]">{electionTitle}</span>
                      {row.votingMode === 'category' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold">
                          <Layers className="w-3 h-3" />
                          {t.admin.votingModeCategory}
                        </span>
                      )}
                    </div>

                    {row.isLegacy ? (
                      <div className="p-3 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-[#475569]">
                        {t.admin.voterHistoryLegacyNote} ({row.legacyVoteCount ?? 1})
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {row.votedCandidates.map((cand, idx) => {
                          const candName =
                            language === 'my'
                              ? cand.candidateNameMy || cand.candidateNameEn
                              : cand.candidateNameEn || cand.candidateNameMy;
                          const catName =
                            language === 'my'
                              ? cand.categoryNameMy || cand.categoryNameEn
                              : cand.categoryNameEn || cand.categoryNameMy;
                          return (
                            <span
                              key={`${row.rowKey}-c-${cand.candidateId}-${idx}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] bg-[#DCFCE7] border border-[#22C55E]/40 text-[#15803D] text-sm font-bold"
                            >
                              <UserCheck className="w-4 h-4 shrink-0" />
                              {catName && (
                                <span className="text-xs font-bold text-[#1D4ED8] bg-[#FFFFFF] px-2 py-0.5 rounded-full">
                                  {catName}
                                </span>
                              )}
                              <span>{candName}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold uppercase tracking-wider text-[#475569]">
                    <th className="py-3.5 px-5">{t.admin.voterHistoryVoterCol}</th>
                    <th className="py-3.5 px-5">{t.admin.voterHistoryEmailCol}</th>
                    <th className="py-3.5 px-5">{t.admin.voterHistoryElectionCol}</th>
                    <th className="py-3.5 px-5">{t.admin.voterHistoryVotedForCol}</th>
                    <th className="py-3.5 px-5 whitespace-nowrap">{t.admin.voterHistoryTimeCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {filteredRows.map((row) => {
                    const electionTitle =
                      language === 'my'
                        ? row.electionTitleMy || row.electionTitleEn
                        : row.electionTitleEn || row.electionTitleMy;
                    return (
                      <tr key={row.rowKey} className="hover:bg-[#F8FAFC]/80 align-top transition-colors">
                        <td className="py-4 px-5">
                          <div className="font-bold text-[#0F172A]">{row.voterName}</div>
                          {row.accountRemoved && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-bold text-[#475569]">
                              {t.admin.voterHistoryDeletedAccountLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-5">
                          <span className="inline-flex items-center gap-1.5 font-mono-num text-[#334155] break-all">
                            <Mail className="w-4 h-4 text-[#3B82F6] shrink-0" />
                            {row.voterEmail}
                          </span>
                        </td>
                        <td className="py-4 px-5">
                          <div className="font-bold text-[#0F172A]">{electionTitle}</div>
                          {row.votingMode === 'category' && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold">
                              <Layers className="w-3 h-3" />
                              {t.admin.votingModeCategory}
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-5">
                          {row.isLegacy ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-medium text-[#475569]">
                              {t.admin.voterHistoryLegacyNote} ({row.legacyVoteCount ?? 1})
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {row.votedCandidates.map((cand, idx) => {
                                const candName =
                                  language === 'my'
                                    ? cand.candidateNameMy || cand.candidateNameEn
                                    : cand.candidateNameEn || cand.candidateNameMy;
                                const catName =
                                  language === 'my'
                                    ? cand.categoryNameMy || cand.categoryNameEn
                                    : cand.categoryNameEn || cand.categoryNameMy;
                                return (
                                  <span
                                    key={`${row.rowKey}-d-${cand.candidateId}-${idx}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[12px] bg-[#DCFCE7] border border-[#22C55E]/40 text-[#15803D] font-bold"
                                  >
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    {catName && (
                                      <span className="text-xs font-bold text-[#1D4ED8] bg-[#FFFFFF] px-2 py-0.5 rounded-full">
                                        {catName}
                                      </span>
                                    )}
                                    <span>{candName}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-5 font-mono-num text-[#475569] whitespace-nowrap">
                          {formatDateTimeValue(row.castAt, language)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
