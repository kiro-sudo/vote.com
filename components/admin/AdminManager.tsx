'use client';

import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Shield, AlertTriangle } from 'lucide-react';
import { getDictionary } from '@/lib/i18n';
import {
  createOrInviteElectionAdmin,
  removeAdminRecord,
  revokeAdminInvite,
  subscribeAdminInvites,
  subscribeAdmins,
  updateAdminRecord,
} from '@/lib/voting-service';
import {
  DEFAULT_ELECTION_ADMIN_PERMISSIONS,
  type AdminInviteRecord,
  type AdminPermissions,
  type AdminRecord,
  type ElectionRecord,
  type Language,
} from '@/lib/types';

interface AdminManagerProps {
  language: Language;
  currentAdmin: AdminRecord;
  elections: ElectionRecord[];
}

const PERM_KEYS: (keyof AdminPermissions)[] = [
  'viewElection',
  'editElection',
  'manageCandidates',
  'manageVoters',
  'startVoting',
  'stopVoting',
  'viewResults',
  'exportResults',
];

export function AdminManager({ language, currentAdmin, elections }: AdminManagerProps) {
  const t = getDictionary(language);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [invites, setInvites] = useState<AdminInviteRecord[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminRecord | null>(null);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [assignedElectionIds, setAssignedElectionIds] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<AdminPermissions>({
    ...DEFAULT_ELECTION_ADMIN_PERMISSIONS,
  });
  const [status, setStatus] = useState<'active' | 'disabled'>('active');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<
    | { type: 'admin'; id: string; email: string; name: string }
    | { type: 'invite'; id: string; email: string; name: string }
    | null
  >(null);

  useEffect(() => {
    const unsub1 = subscribeAdmins(setAdmins);
    const unsub2 = subscribeAdminInvites(setInvites);
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  function openCreate() {
    setEditingAdmin(null);
    setEmail('');
    setFullName('');
    setAssignedElectionIds([]);
    setPermissions({ ...DEFAULT_ELECTION_ADMIN_PERMISSIONS });
    setStatus('active');
    setErrorMsg('');
    setFormOpen(true);
  }

  function openEdit(a: AdminRecord) {
    setEditingAdmin(a);
    setEmail(a.email);
    setFullName(a.fullName);
    setAssignedElectionIds(a.assignedElectionIds || []);
    setPermissions({ ...a.permissions });
    setStatus(a.status);
    setErrorMsg('');
    setFormOpen(true);
  }

  function toggleElectionId(id: string) {
    setAssignedElectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function togglePermission(key: keyof AdminPermissions) {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      if (editingAdmin) {
        await updateAdminRecord(currentAdmin, editingAdmin.uid, {
          fullName,
          role: editingAdmin.role,
          status,
          assignedElectionIds,
          permissions,
        });
      } else {
        await createOrInviteElectionAdmin(currentAdmin, {
          email,
          fullName,
          assignedElectionIds,
          permissions,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save administrator.');
    } finally {
      setBusy(false);
    }
  }

  const pendingInvites = invites.filter((i) => i.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="font-display text-2xl sm:text-[32px] leading-tight font-bold text-[#0F172A]">
          {t.admin.adminsTitle}
        </h2>
        <button
          type="button"
          onClick={openCreate}
          className="skylearn-btn-primary min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 text-[15px] font-bold self-start"
        >
          <Plus className="w-5 h-5" />
          {t.admin.createAdminBtn}
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-6 sm:p-8 space-y-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)]"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <h3 className="font-display text-xl font-bold text-[#0F172A]">
              {editingAdmin ? t.common.edit : t.admin.createAdminBtn}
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.adminEmailLabel}
              </label>
              <input
                type="email"
                required
                disabled={Boolean(editingAdmin)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] disabled:opacity-60 focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.adminNameLabel}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              />
            </div>
          </div>

          {editingAdmin && editingAdmin.role === 'election_admin' && (
            <div>
              <label className="block text-sm font-bold text-[#0F172A] mb-1.5">
                {t.admin.voterStatusCol}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'disabled')}
                className="min-h-[48px] px-4 py-2.5 text-base bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE]"
              >
                <option value="active">{t.admin.statusActive}</option>
                <option value="disabled">{t.admin.statusDisabled}</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-[#0F172A] mb-2">
              {t.admin.assignedElectionsLabel}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto bg-[#FFFFFF] border border-[#E2E8F0] rounded-[16px] p-4">
              {elections.length === 0 ? (
                <p className="text-sm text-[#475569]">{t.common.noData}</p>
              ) : (
                elections.map((el) => (
                  <label
                    key={el.id}
                    className="flex items-center gap-2.5 text-sm font-medium text-[#0F172A] cursor-pointer py-1.5"
                  >
                    <input
                      type="checkbox"
                      checked={assignedElectionIds.includes(el.id)}
                      onChange={() => toggleElectionId(el.id)}
                      className="w-4 h-4 rounded accent-[#3B82F6]"
                    />
                    <span className="truncate">
                      {language === 'my' ? el.titleMy : el.titleEn}
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Permissions with Plain-Language Explanations */}
          <div>
            <label className="block text-sm font-bold text-[#0F172A] mb-2">
              {t.admin.permissionsLabel}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F1F5F9] border border-[#E2E8F0] rounded-[16px] p-4">
              {PERM_KEYS.map((key) => (
                <label
                  key={key}
                  className="flex items-start gap-3 p-3.5 rounded-[12px] border border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#94A3B8] cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={permissions[key]}
                    onChange={() => togglePermission(key)}
                    className="w-4 h-4 mt-0.5 rounded accent-[#3B82F6] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0F172A]">
                      {t.admin.permLabels[key]}
                    </div>
                    <div className="text-xs text-[#475569] mt-0.5">
                      {t.admin.permDescriptions[key]}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="skylearn-btn-primary min-h-[52px] px-6 py-2.5 text-base font-bold disabled:opacity-50"
            >
              {busy ? t.common.saving : t.admin.saveAdminBtn}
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

      {/* Administrators List: Mobile Cards + Desktop Table */}
      <div className="space-y-4 md:space-y-0">
        {/* Mobile Cards */}
        <div className="md:hidden space-y-4">
          {admins.map((a) => (
            <div
              key={a.uid}
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] p-5 space-y-3 shadow-[0_4px_16px_rgba(15,23,42,0.03)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-base font-bold text-[#0F172A]">{a.fullName}</p>
                  <p className="text-xs text-[#475569] font-mono-num break-all">{a.email}</p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                    a.status === 'active'
                      ? 'bg-[#DCFCE7] text-[#16A34A]'
                      : 'bg-[#FEE2E2] text-[#B91C1C]'
                  }`}
                >
                  {a.status === 'active' ? t.admin.statusActive : t.admin.statusDisabled}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A]">
                  <Shield className="w-4 h-4 text-[#3B82F6]" />
                  {a.role === 'super_admin' ? t.admin.superAdminRole : t.admin.electionAdminRole}
                </span>
                <span>
                  {t.admin.assignedElectionsLabel}:{' '}
                  <span className="font-mono-num font-bold text-[#1D4ED8]">
                    {a.role === 'super_admin' ? 'All' : (a.assignedElectionIds || []).length}
                  </span>
                </span>
              </div>
              {a.role === 'election_admin' && (
                <div className="flex gap-2.5 pt-3 border-t border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => openEdit(a)}
                    className="flex-1 min-h-[42px] px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#3B82F6]" />
                    {t.common.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmRemove({
                        type: 'admin',
                        id: a.uid,
                        email: a.email,
                        name: a.fullName,
                      })
                    }
                    className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.admin.removeAdminBtn}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F1F5F9]">
            <h3 className="text-xs font-bold text-[#475569] uppercase tracking-wider">
              {t.admin.activeAdminsTitle}
            </h3>
          </div>
          <div className="overflow-x-auto bg-[#FFFFFF]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#475569]">
                  <th className="py-3.5 px-4">{t.admin.adminNameLabel}</th>
                  <th className="py-3.5 px-4">{t.admin.adminEmailLabel}</th>
                  <th className="py-3.5 px-4">{t.admin.adminRoleCol}</th>
                  <th className="py-3.5 px-4">{t.admin.assignedElectionsLabel}</th>
                  <th className="py-3.5 px-4">{t.admin.voterStatusCol}</th>
                  <th className="py-3.5 px-4 text-right">{t.admin.voterActionsCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {admins.map((a) => (
                  <tr key={a.uid} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3.5 px-4 font-bold text-[#0F172A]">{a.fullName}</td>
                    <td className="py-3.5 px-4 text-xs font-mono-num text-[#475569]">{a.email}</td>
                    <td className="py-3.5 px-4 text-xs font-bold text-[#0F172A]">
                      <span className="inline-flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-[#3B82F6]" />
                        {a.role === 'super_admin'
                          ? t.admin.superAdminRole
                          : t.admin.electionAdminRole}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono-num font-bold text-[#1D4ED8]">
                      {a.role === 'super_admin' ? 'All' : (a.assignedElectionIds || []).length}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full ${
                          a.status === 'active'
                            ? 'bg-[#DCFCE7] text-[#16A34A]'
                            : 'bg-[#FEE2E2] text-[#B91C1C]'
                        }`}
                      >
                        {a.status === 'active' ? t.admin.statusActive : t.admin.statusDisabled}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {a.role === 'election_admin' && (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(a)}
                            className="min-h-[38px] px-3 py-1 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[12px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#3B82F6]" />
                            {t.common.edit}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmRemove({
                                type: 'admin',
                                id: a.uid,
                                email: a.email,
                                name: a.fullName,
                              })
                            }
                            className="min-h-[38px] px-3 py-1 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.admin.removeAdminBtn}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pending Invitations */}
      {pendingInvites.length > 0 && (
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F1F5F9]">
            <h3 className="text-xs font-bold text-[#475569] uppercase tracking-wider">
              {t.admin.pendingInvitesTitle}
            </h3>
          </div>
          <div className="divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
            {pendingInvites.map((inv) => (
              <div
                key={inv.inviteId}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A]">{inv.fullName}</p>
                  <p className="text-xs text-[#475569] font-mono-num break-all">{inv.email}</p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] text-xs font-bold">
                    Pending Login
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmRemove({
                        type: 'invite',
                        id: inv.inviteId,
                        email: inv.email,
                        name: inv.fullName,
                      })
                    }
                    className="min-h-[38px] px-3 py-1 text-xs font-bold text-[#B91C1C] border border-[#F87171]/60 bg-[#FEE2E2] hover:bg-[#FECACA]/70 rounded-[12px] cursor-pointer"
                  >
                    {t.admin.removeAdminBtn}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Removing Admin / Invite */}
      {confirmRemove && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[28px] shadow-[0_24px_48px_rgba(15,23,42,0.12)] p-6 sm:p-7 max-w-sm w-full">
            <p className="font-display text-lg font-bold text-[#0F172A] mb-3">
              {confirmRemove.name}
            </p>
            <div className="bg-[#FEE2E2] border border-[#F87171] rounded-[16px] p-4 mb-5 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <p className="text-sm font-bold text-[#B91C1C]">{t.admin.confirmRemoveAdmin}</p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={async () => {
                  if (confirmRemove.type === 'admin') {
                    await removeAdminRecord(currentAdmin, confirmRemove.id, confirmRemove.email);
                  } else {
                    await revokeAdminInvite(currentAdmin, confirmRemove.id, confirmRemove.email);
                  }
                  setConfirmRemove(null);
                }}
                className="flex-1 min-h-[48px] px-4 py-2 text-sm font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-[16px] transition-colors cursor-pointer"
              >
                {t.admin.removeAdminBtn}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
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
