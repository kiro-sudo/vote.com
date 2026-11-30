'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Vote,
  Users,
  UserCheck,
  Shield,
  BarChart3,
  Settings,
  ArrowLeft,
  Menu,
  X,
  Activity,
  Zap,
  LogOut,
  AlertTriangle,
  History,
} from 'lucide-react';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL, getDictionary } from '@/lib/i18n';
import { subscribeAllElectionsForAdmin, subscribeAllUsers } from '@/lib/voting-service';
import type {
  AdminRecord,
  ElectionRecord,
  Language,
  SystemSettingsRecord,
  UserProfile,
} from '@/lib/types';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { ElectionManager } from './ElectionManager';
import { CandidateManager } from './CandidateManager';
import { VoterManager } from './VoterManager';
import { VoterHistoryView } from './VoterHistoryView';
import { AdminManager } from './AdminManager';
import { ResultsView } from './ResultsView';
import { SettingsView } from './SettingsView';

interface AdminDashboardProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  admin: AdminRecord;
  settings: SystemSettingsRecord | null;
  onUpdateSettings: (next: SystemSettingsRecord) => void;
  onExitAdmin: () => void;
  onSignOut: () => Promise<void>;
}

type AdminTab =
  | 'overview'
  | 'elections'
  | 'candidates'
  | 'voters'
  | 'voterHistory'
  | 'results'
  | 'admins'
  | 'settings';

function buildSmoothAreaPath(points: { x: number; y: number }[], baselineY: number) {
  if (points.length === 0) return { line: '', area: '' };
  if (points.length === 1) {
    const p = points[0];
    const line = `M 0 ${p.y} L ${p.x} ${p.y}`;
    const area = `${line} L ${p.x} ${baselineY} L 0 ${baselineY} Z`;
    return { line, area };
  }
  let line = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    line += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  const last = points[points.length - 1];
  const area = `${line} L ${last.x} ${baselineY} L ${points[0].x} ${baselineY} Z`;
  return { line, area };
}

export function AdminDashboard({
  language,
  onChangeLanguage,
  admin,
  settings,
  onUpdateSettings,
  onExitAdmin,
  onSignOut,
}: AdminDashboardProps) {
  const t = getDictionary(language);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [elections, setElections] = useState<ElectionRecord[]>([]);
  const [usersCount, setUsersCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isBootstrapped =
    admin.email.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();
  const isSuper = admin.role === 'super_admin';

  const canViewElections =
    isSuper ||
    admin.permissions.viewElection ||
    admin.permissions.editElection ||
    admin.permissions.startVoting ||
    admin.permissions.stopVoting;
  const canManageCandidates = isSuper || admin.permissions.manageCandidates;
  const canManageVoters = isSuper || admin.permissions.manageVoters;
  const canViewResults =
    isSuper || admin.permissions.viewResults || admin.permissions.exportResults;

  useEffect(() => {
    const unsub = subscribeAllElectionsForAdmin(admin, isBootstrapped, setElections);
    return () => unsub();
  }, [admin, isBootstrapped]);

  useEffect(() => {
    if (!canManageVoters) return;
    const unsub = subscribeAllUsers((list: UserProfile[]) => setUsersCount(list.length));
    return () => unsub();
  }, [canManageVoters]);

  // Strict 7-section admin navigation
  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; visible: boolean }[] = [
    {
      id: 'overview',
      label: t.admin.menuOverview,
      icon: <LayoutDashboard className="w-5 h-5 shrink-0" />,
      visible: true,
    },
    {
      id: 'elections',
      label: t.admin.menuElections,
      icon: <Vote className="w-5 h-5 shrink-0" />,
      visible: canViewElections,
    },
    {
      id: 'candidates',
      label: t.admin.menuCandidates,
      icon: <UserCheck className="w-5 h-5 shrink-0" />,
      visible: canManageCandidates,
    },
    {
      id: 'voters',
      label: t.admin.menuVoters,
      icon: <Users className="w-5 h-5 shrink-0" />,
      visible: canManageVoters,
    },
    {
      id: 'voterHistory',
      label: t.admin.menuVoterHistory,
      icon: <History className="w-5 h-5 shrink-0" />,
      visible: isSuper,
    },
    {
      id: 'results',
      label: t.admin.menuResults,
      icon: <BarChart3 className="w-5 h-5 shrink-0" />,
      visible: canViewResults,
    },
    {
      id: 'admins',
      label: t.admin.menuAdmins,
      icon: <Shield className="w-5 h-5 shrink-0" />,
      visible: isSuper,
    },
    {
      id: 'settings',
      label: t.admin.menuSettings,
      icon: <Settings className="w-5 h-5 shrink-0" />,
      visible: isSuper,
    },
  ];

  const visibleNavItems = navItems.filter((n) => n.visible);
  const totalBallots = elections.reduce((acc, el) => acc + (el.totalVotes || 0), 0);
  const activeElectionsCount = elections.filter((el) => el.status === 'active').length;

  const overviewChart = useMemo(() => {
    const w = 640;
    const h = 210;
    const padX = 28;
    const padTop = 20;
    const padBottom = 34;
    const baselineY = h - padBottom;
    const usableH = baselineY - padTop;
    const slice = elections.slice(0, 8);
    const maxVotes = Math.max(1, ...slice.map((e) => e.totalVotes || 0));

    const pts = slice.map((el, idx) => {
      const x =
        slice.length === 1
          ? w / 2
          : padX + (idx / (slice.length - 1)) * (w - padX * 2);
      const y = baselineY - ((el.totalVotes || 0) / maxVotes) * usableH;
      return {
        x,
        y,
        votes: el.totalVotes || 0,
        label: (language === 'my' ? el.titleMy || el.titleEn : el.titleEn || el.titleMy).slice(0, 14),
      };
    });

    const chartPts =
      pts.length === 1
        ? [{ x: padX, y: baselineY }, { x: w - padX, y: pts[0].y }]
        : pts;
    const { line, area } = buildSmoothAreaPath(chartPts, baselineY);
    return { w, h, padX, padTop, baselineY, pts, line, area, maxVotes };
  }, [elections, language]);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col bg-[#F8FAFC] border-r border-[#E2E8F0] text-[#0F172A] shrink-0">
        <div className="h-[72px] px-5 flex items-center justify-between gap-2 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-[#DBEAFE] border border-[#3B82F6]/20 text-[#3B82F6] flex items-center justify-center shrink-0">
              <Vote className="w-5 h-5" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] truncate">
              {t.brand}
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold whitespace-nowrap">
            {isSuper ? t.admin.superAdminRole : t.admin.electionAdminRole}
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1.5">
          {visibleNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full min-h-[48px] flex items-center gap-3 px-4 py-2.5 text-[15px] font-bold rounded-[16px] transition-all text-left cursor-pointer ${
                activeTab === item.id
                  ? 'bg-[#3B82F6] text-white shadow-[0_4px_12px_rgba(59,130,246,0.22)]'
                  : 'text-[#475569] hover:bg-[#FFFFFF] hover:text-[#0F172A] border border-transparent hover:border-[#E2E8F0]'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-[#E2E8F0] space-y-2.5 bg-[#F8FAFC]">
          <div className="px-2 text-xs font-medium text-[#475569] font-mono-num truncate">
            {admin.email}
          </div>
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#3B82F6]" />
            {t.nav.publicPortal}
          </button>
          <button
            type="button"
            onClick={() => onSignOut()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-[#B91C1C] bg-[#FEE2E2] border border-[#F87171]/60 hover:bg-[#FECACA]/70 rounded-[16px] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {t.nav.signOut}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#FFFFFF]">
        {/* Top Toolbar */}
        <header className="h-[72px] bg-[#F8FAFC]/95 backdrop-blur-sm border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden min-h-[48px] min-w-[48px] flex items-center justify-center rounded-[14px] border border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
              aria-label={t.nav.menu}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] truncate">
              {t.admin.portalTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageSwitcher language={language} onChange={onChangeLanguage} />
            <button
              type="button"
              onClick={onExitAdmin}
              className="lg:hidden min-h-[44px] px-3.5 py-2 text-sm font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[14px] whitespace-nowrap cursor-pointer"
            >
              {t.nav.publicPortal}
            </button>
          </div>
        </header>

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#F8FAFC] text-[#0F172A] p-4 space-y-1.5 border-b border-[#E2E8F0]">
            {visibleNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full min-h-[48px] flex items-center gap-3 px-4 py-2.5 text-[15px] font-bold rounded-[16px] text-left cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-[#3B82F6] text-white'
                    : 'text-[#475569] hover:bg-[#FFFFFF] hover:text-[#0F172A]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
            <div className="pt-2.5 mt-2.5 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[48px] flex items-center gap-3 px-4 py-2.5 text-[15px] font-bold text-[#B91C1C] bg-[#FEE2E2] border border-[#F87171]/60 rounded-[16px] text-left transition-colors cursor-pointer"
              >
                <LogOut className="w-5 h-5 shrink-0" />
                <span>{t.nav.signOut}</span>
              </button>
            </div>
          </div>
        )}

        {/* Workspace Viewport */}
        <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
                  {t.admin.overviewTitle}
                </h2>
                <p className="text-base text-[#475569] mt-1.5">{t.admin.overviewSubtitle}</p>
              </div>

              {/* 12-Column KPI Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
                  <p className="text-sm font-bold text-[#475569]">{t.admin.metricElections}</p>
                  <p className="font-display text-[36px] leading-tight font-bold text-[#0F172A] font-mono-num tabular-nums mt-2">
                    {elections.length}
                  </p>
                </div>
                <div className="lg:col-span-3 bg-[#DCFCE7]/55 border border-[#22C55E]/40 rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#16A34A]">
                      {t.admin.metricActiveElections}
                    </p>
                    <Activity className="w-5 h-5 text-[#16A34A] shrink-0" />
                  </div>
                  <p className="font-display text-[36px] leading-tight font-bold text-[#16A34A] font-mono-num tabular-nums mt-2">
                    {activeElectionsCount}
                  </p>
                </div>
                <div className="lg:col-span-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
                  <p className="text-sm font-bold text-[#475569]">
                    {t.admin.metricRegisteredVoters}
                  </p>
                  <p className="font-display text-[36px] leading-tight font-bold text-[#0F172A] font-mono-num tabular-nums mt-2">
                    {canManageVoters ? usersCount : '—'}
                  </p>
                </div>
                <div className="lg:col-span-3 bg-[#DBEAFE]/55 border border-[#3B82F6]/30 rounded-[20px] p-5 shadow-[0_4px_16px_rgba(59,130,246,0.06)]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#1D4ED8]">
                      {t.admin.metricTotalBallots}
                    </p>
                    <Zap className="w-5 h-5 text-[#3B82F6] shrink-0" />
                  </div>
                  <p className="font-display text-[36px] leading-tight font-bold text-[#1D4ED8] font-mono-num tabular-nums mt-2">
                    {totalBallots}
                  </p>
                </div>
              </div>

              {/* 8-Column Smooth Area Chart + 4-Column Status & Quick Actions Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-6 flex flex-col shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between gap-4 mb-4">
                    <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                      {t.admin.metricTotalBallots}
                    </h3>
                    <span className="px-3 py-1 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold font-mono-num">
                      {elections.length} {t.admin.metricElections}
                    </span>
                  </div>

                  {elections.length === 0 ? (
                    <div className="flex-1 min-h-[200px] flex items-center justify-center text-base text-[#475569]">
                      {t.common.noData}
                    </div>
                  ) : (
                    <div className="w-full overflow-hidden bg-[#FFFFFF] border border-[#E2E8F0] rounded-[16px] p-3">
                      <svg
                        viewBox={`0 0 ${overviewChart.w} ${overviewChart.h}`}
                        className="w-full h-56"
                        role="img"
                        aria-label={t.admin.metricTotalBallots}
                      >
                        <defs>
                          <linearGradient id="overviewAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#22C55E" stopOpacity="0.04" />
                          </linearGradient>
                        </defs>

                        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                          const y =
                            overviewChart.padTop +
                            ratio * (overviewChart.baselineY - overviewChart.padTop);
                          return (
                            <line
                              key={ratio}
                              x1={overviewChart.padX}
                              x2={overviewChart.w - overviewChart.padX}
                              y1={y}
                              y2={y}
                              stroke="#E2E8F0"
                              strokeWidth="1"
                            />
                          );
                        })}

                        {overviewChart.area && (
                          <path d={overviewChart.area} fill="url(#overviewAreaGrad)" />
                        )}
                        {overviewChart.line && (
                          <path
                            d={overviewChart.line}
                            fill="none"
                            stroke="#3B82F6"
                            strokeWidth="3"
                            strokeLinecap="round"
                          />
                        )}

                        {overviewChart.pts.map((pt, i) => (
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
                              y={overviewChart.h - 10}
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
                  )}
                </div>

                <div className="lg:col-span-4 space-y-5">
                  {settings?.maintenanceMode ? (
                    <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[20px] p-5">
                      <div className="flex items-center gap-2 text-base font-bold text-[#B91C1C]">
                        <AlertTriangle className="w-5 h-5 shrink-0" />
                        <span>{t.elections.maintenanceTitle}</span>
                      </div>
                      <p className="text-sm text-[#B91C1C] mt-1.5 leading-relaxed">
                        {t.elections.maintenanceBody}
                      </p>
                    </div>
                  ) : (
                    <div className="bg-[#DCFCE7] border border-[#22C55E]/50 rounded-[20px] p-5">
                      <div className="flex items-center gap-2 text-base font-bold text-[#16A34A]">
                        <Activity className="w-5 h-5 shrink-0" />
                        <span>{t.elections.statusActive}</span>
                      </div>
                      <p className="text-sm text-[#16A34A] mt-1.5 font-mono-num font-bold">
                        {activeElectionsCount} / {elections.length} {t.admin.menuElections}
                      </p>
                    </div>
                  )}

                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
                    <h3 className="font-display text-base font-bold text-[#0F172A] mb-3.5">
                      {t.admin.quickActionsTitle}
                    </h3>
                    <div className="flex flex-col gap-2.5">
                      {canViewElections && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('elections')}
                          className="skylearn-btn-primary w-full min-h-[48px] inline-flex items-center gap-2.5 px-4 py-2.5 text-[15px] font-bold"
                        >
                          <Vote className="w-5 h-5 shrink-0" />
                          {t.admin.menuElections}
                        </button>
                      )}
                      {canManageCandidates && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('candidates')}
                          className="w-full min-h-[48px] inline-flex items-center gap-2.5 px-4 py-2.5 text-[15px] font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
                        >
                          <UserCheck className="w-5 h-5 text-[#3B82F6] shrink-0" />
                          {t.admin.menuCandidates}
                        </button>
                      )}
                      {canManageVoters && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('voters')}
                          className="w-full min-h-[48px] inline-flex items-center gap-2.5 px-4 py-2.5 text-[15px] font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
                        >
                          <Users className="w-5 h-5 text-[#3B82F6] shrink-0" />
                          {t.admin.menuVoters}
                        </button>
                      )}
                      {canViewResults && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('results')}
                          className="w-full min-h-[48px] inline-flex items-center gap-2.5 px-4 py-2.5 text-[15px] font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
                        >
                          <BarChart3 className="w-5 h-5 text-[#16A34A] shrink-0" />
                          {t.admin.menuResults}
                        </button>
                      )}
                      {isSuper && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('voterHistory')}
                          className="w-full min-h-[48px] inline-flex items-center gap-2.5 px-4 py-2.5 text-[15px] font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors cursor-pointer"
                        >
                          <History className="w-5 h-5 text-[#3B82F6] shrink-0" />
                          {t.admin.menuVoterHistory}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'elections' && canViewElections && (
            <ElectionManager language={language} admin={admin} elections={elections} />
          )}

          {activeTab === 'candidates' && canManageCandidates && (
            <CandidateManager language={language} admin={admin} elections={elections} />
          )}

          {activeTab === 'voters' && canManageVoters && (
            <VoterManager language={language} admin={admin} elections={elections} />
          )}

          {activeTab === 'voterHistory' && isSuper && (
            <VoterHistoryView language={language} admin={admin} elections={elections} />
          )}

          {activeTab === 'results' && canViewResults && (
            <ResultsView language={language} admin={admin} elections={elections} />
          )}

          {activeTab === 'admins' && isSuper && (
            <AdminManager language={language} currentAdmin={admin} elections={elections} />
          )}

          {activeTab === 'settings' && isSuper && (
            <SettingsView
              language={language}
              admin={admin}
              settings={settings}
              onUpdated={onUpdateSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}
