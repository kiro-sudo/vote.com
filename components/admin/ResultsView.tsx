'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, Layers, Lock } from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import {
  recordAuditLog,
  subscribeCandidates,
  subscribeCategories,
  subscribeParticipationCount,
  subscribeTallies,
} from '@/lib/voting-service';
import type {
  AdminRecord,
  CandidateRecord,
  ElectionCategoryRecord,
  ElectionRecord,
  Language,
  TallyRecord,
} from '@/lib/types';

interface ResultsViewProps {
  language: Language;
  admin: AdminRecord;
  elections: ElectionRecord[];
}

export function ResultsView({ language, admin, elections }: ResultsViewProps) {
  const t = getDictionary(language);
  const [selectedElectionId, setSelectedElectionId] = useState<string>('');
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [categories, setCategories] = useState<ElectionCategoryRecord[]>([]);
  const [tallies, setTallies] = useState<TallyRecord[]>([]);
  const [participantCount, setParticipantCount] = useState(0);

  const activeElectionId = selectedElectionId || elections[0]?.id || '';
  const canExport = admin.role === 'super_admin' || admin.permissions.exportResults;

  useEffect(() => {
    if (!activeElectionId) return;
    const unsub1 = subscribeCandidates(activeElectionId, setCandidates);
    const unsub2 = subscribeTallies(activeElectionId, setTallies);
    const unsub3 = subscribeParticipationCount(activeElectionId, setParticipantCount);
    const unsub4 = subscribeCategories(activeElectionId, setCategories);
    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
    };
  }, [activeElectionId]);

  const selectedElection = elections.find((e) => e.id === activeElectionId) || null;
  const isCategoryMode = selectedElection?.votingMode === 'category';

  const tallyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const tr of tallies) {
      map.set(tr.candidateId, tr.voteCount || 0);
    }
    return map;
  }, [tallies]);

  const rows = useMemo(() => {
    const list = candidates.map((c) => ({
      candidate: c,
      votes: tallyMap.get(c.id) ?? 0,
    }));
    const total = list.reduce((acc, item) => acc + item.votes, 0);
    return {
      total,
      items: list
        .map((item) => ({
          ...item,
          pct: total > 0 ? (item.votes / total) * 100 : 0,
        }))
        .sort((a, b) => b.votes - a.votes),
    };
  }, [candidates, tallyMap]);

  const categorySections = useMemo(() => {
    if (!isCategoryMode || categories.length === 0) return [];
    return categories.map((cat) => {
      const catList = candidates
        .filter((c) => c.categoryId === cat.id)
        .map((c) => ({
          candidate: c,
          votes: tallyMap.get(c.id) ?? 0,
        }));
      const categoryTotal = catList.reduce((acc, item) => acc + item.votes, 0);
      return {
        category: cat,
        categoryTotal,
        items: catList
          .map((item) => ({
            ...item,
            pct: categoryTotal > 0 ? (item.votes / categoryTotal) * 100 : 0,
          }))
          .sort((a, b) => b.votes - a.votes),
      };
    });
  }, [isCategoryMode, categories, candidates, tallyMap]);

  function getCategoryLabel(cat: ElectionCategoryRecord) {
    return language === 'my' ? cat.nameMy || cat.nameEn : cat.nameEn || cat.nameMy;
  }

  async function handleExportCsv() {
    if (!selectedElection || !canExport) return;
    let header: string[];
    let lines: string[][];

    if (isCategoryMode && categorySections.length > 0) {
      header = [
        'Election ID',
        'Election Title (EN)',
        'Category ID',
        'Category Name (EN)',
        'Category Name (MY)',
        'Candidate ID',
        'Candidate Name (EN)',
        'Candidate Name (MY)',
        'Votes',
        'Category Share (%)',
      ];
      lines = categorySections.flatMap((sec) =>
        sec.items.map((r) => [
          selectedElection.id,
          `"${selectedElection.titleEn.replace(/"/g, '""')}"`,
          sec.category.id,
          `"${sec.category.nameEn.replace(/"/g, '""')}"`,
          `"${sec.category.nameMy.replace(/"/g, '""')}"`,
          r.candidate.id,
          `"${r.candidate.nameEn.replace(/"/g, '""')}"`,
          `"${r.candidate.nameMy.replace(/"/g, '""')}"`,
          String(r.votes),
          `${r.pct.toFixed(2)}%`,
        ])
      );
    } else {
      header = [
        'Election ID',
        'Election Title (EN)',
        'Candidate ID',
        'Candidate Name (EN)',
        'Candidate Name (MY)',
        'Votes',
        'Percentage',
      ];
      lines = rows.items.map((r) => [
        selectedElection.id,
        `"${selectedElection.titleEn.replace(/"/g, '""')}"`,
        r.candidate.id,
        `"${r.candidate.nameEn.replace(/"/g, '""')}"`,
        `"${r.candidate.nameMy.replace(/"/g, '""')}"`,
        String(r.votes),
        `${r.pct.toFixed(2)}%`,
      ]);
    }

    const csv = [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `votecom-results-${selectedElection.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    await recordAuditLog({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'EXPORT_RESULTS',
      targetType: 'results',
      targetId: selectedElection.id,
      electionId: selectedElection.id,
      details: `Exported aggregate CSV results for "${selectedElection.titleEn}"`,
    });
  }

  const areaChart = useMemo(() => {
    const w = 720;
    const h = 210;
    const padX = 36;
    const padTop = 20;
    const padBottom = 34;
    const baselineY = h - padBottom;
    const usableH = baselineY - padTop;
    const items = rows.items;
    const maxVotes = Math.max(1, ...items.map((r) => r.votes));

    const pts = items.map((r, idx) => {
      const x =
        items.length === 1
          ? w / 2
          : padX + (idx / (items.length - 1)) * (w - padX * 2);
      const y = baselineY - (r.votes / maxVotes) * usableH;
      const name = language === 'my' ? r.candidate.nameMy : r.candidate.nameEn;
      return { x, y, votes: r.votes, label: name.slice(0, 14) };
    });

    const chartPts =
      pts.length === 1
        ? [{ x: padX, y: baselineY }, { x: w - padX, y: pts[0].y }]
        : pts;

    let line = '';
    let area = '';
    if (chartPts.length > 0) {
      line = `M ${chartPts[0].x} ${chartPts[0].y}`;
      for (let i = 0; i < chartPts.length - 1; i++) {
        const p0 = chartPts[i];
        const p1 = chartPts[i + 1];
        const cx = (p0.x + p1.x) / 2;
        line += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
      const last = chartPts[chartPts.length - 1];
      area = `${line} L ${last.x} ${baselineY} L ${chartPts[0].x} ${baselineY} Z`;
    }
    return { w, h, padX, padTop, baselineY, pts, line, area };
  }, [rows.items, language]);

  function renderBreakdownTable(items: typeof rows.items) {
    if (items.length === 0) {
      return <div className="p-10 text-center text-base text-[#475569]">{t.common.noData}</div>;
    }

    return (
      <>
        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
          {items.map((r) => (
            <div key={r.candidate.id} className="p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-bold text-[#0F172A]">
                  {language === 'my' ? r.candidate.nameMy : r.candidate.nameEn}
                </p>
                <div className="text-right shrink-0">
                  <span className="text-base font-bold font-mono-num tabular-nums text-[#1D4ED8]">
                    {r.votes}
                  </span>{' '}
                  <span className="text-sm font-mono-num tabular-nums text-[#475569]">
                    ({r.pct.toFixed(1)}%)
                  </span>
                </div>
              </div>
              <div className="w-full h-2 bg-[#DBEAFE] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#3B82F6] to-[#22C55E] rounded-full transition-all duration-500 ease-out"
                  style={{ width: `${Math.min(100, r.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto bg-[#FFFFFF]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-xs font-bold text-[#475569] uppercase tracking-wider">
                <th className="py-3.5 px-5">{t.admin.candidateCol}</th>
                <th className="py-3.5 px-5 text-right">{t.admin.votesCol}</th>
                <th className="py-3.5 px-5 text-right">{t.admin.percentageCol}</th>
                <th className="py-3.5 px-5 w-60"> </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {items.map((r) => (
                <tr key={r.candidate.id} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="py-4 px-5 text-base font-bold text-[#0F172A]">
                    {language === 'my' ? r.candidate.nameMy : r.candidate.nameEn}
                  </td>
                  <td className="py-4 px-5 text-right font-mono-num tabular-nums text-base font-bold text-[#1D4ED8]">
                    {r.votes}
                  </td>
                  <td className="py-4 px-5 text-right font-mono-num tabular-nums text-sm font-bold text-[#475569]">
                    {r.pct.toFixed(1)}%
                  </td>
                  <td className="py-4 px-5">
                    <div className="w-full h-2 bg-[#DBEAFE] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#3B82F6] to-[#22C55E] rounded-full transition-all duration-500 ease-out"
                        style={{ width: `${Math.min(100, r.pct)}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
            {t.admin.resultsTitle}
          </h2>
          <p className="text-sm text-[#475569] mt-1.5 flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-[#3B82F6] shrink-0" />
            <span>{t.admin.resultsPrivacyNote}</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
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
          {canExport && selectedElection && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="skylearn-btn-primary min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-bold"
            >
              <Download className="w-4 h-4" />
              {t.admin.exportCsvBtn}
            </button>
          )}
        </div>
      </div>

      {/* Aggregate KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-[#DBEAFE]/55 border border-[#3B82F6]/30 rounded-[20px] p-5 shadow-[0_4px_16px_rgba(59,130,246,0.06)]">
          <p className="text-sm font-bold text-[#1D4ED8]">{t.admin.totalVotesMetric}</p>
          <p className="font-display text-[36px] leading-tight font-bold text-[#1D4ED8] font-mono-num tabular-nums mt-1.5">
            {rows.total}
          </p>
        </div>
        <div className="bg-[#DCFCE7]/55 border border-[#22C55E]/40 rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <p className="text-sm font-bold text-[#16A34A]">{t.admin.participantsMetric}</p>
          <p className="font-display text-[36px] leading-tight font-bold text-[#16A34A] font-mono-num tabular-nums mt-1.5">
            {participantCount}
          </p>
        </div>
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <p className="text-sm font-bold text-[#475569]">{t.admin.candidatesMetric}</p>
          <p className="font-display text-[36px] leading-tight font-bold text-[#0F172A] font-mono-num tabular-nums mt-1.5">
            {candidates.length}
          </p>
        </div>
      </div>

      {/* Smooth Area Visualization */}
      {rows.items.length > 0 && (
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[16px] p-3">
            <svg
              viewBox={`0 0 ${areaChart.w} ${areaChart.h}`}
              className="w-full h-52"
              role="img"
              aria-label={t.admin.resultsTitle}
            >
              <defs>
                <linearGradient id="resultsAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#22C55E" stopOpacity="0.04" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = areaChart.padTop + ratio * (areaChart.baselineY - areaChart.padTop);
                return (
                  <line
                    key={ratio}
                    x1={areaChart.padX}
                    x2={areaChart.w - areaChart.padX}
                    y1={y}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeWidth="1"
                  />
                );
              })}

              {areaChart.area && <path d={areaChart.area} fill="url(#resultsAreaGrad)" />}
              {areaChart.line && (
                <path
                  d={areaChart.line}
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              )}

              {areaChart.pts.map((pt, i) => (
                <g key={i}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4.5"
                    fill="#FFFFFF"
                    stroke="#3B82F6"
                    strokeWidth="2.5"
                  />
                  <text
                    x={pt.x}
                    y={areaChart.h - 10}
                    textAnchor="middle"
                    fill="#475569"
                    fontSize="11"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>
      )}

      {/* Results Breakdown: Category-Grouped OR Simple Flat */}
      {isCategoryMode && categorySections.length > 0 ? (
        <div className="space-y-6">
          {categorySections.map((sec) => (
            <div
              key={sec.category.id}
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]"
            >
              <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#F3E8FF]/65 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Layers className="w-5 h-5 text-[#A855F7] shrink-0" />
                  <h3 className="font-display text-lg font-bold text-[#0F172A]">
                    {getCategoryLabel(sec.category)}
                  </h3>
                </div>
                <div className="flex items-center gap-4 text-sm font-mono-num">
                  <span className="text-[#475569]">
                    {t.admin.categoryRequiredLabel}:{' '}
                    <strong className="text-[#0F172A]">{sec.category.requiredSelections}</strong>
                  </span>
                  <span className="text-[#475569]">
                    {t.admin.categoryTotalVotesLabel}:{' '}
                    <strong className="text-[#1D4ED8]">{sec.categoryTotal}</strong>
                  </span>
                </div>
              </div>
              {renderBreakdownTable(sec.items)}
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          {renderBreakdownTable(rows.items)}
        </div>
      )}
    </div>
  );
}
