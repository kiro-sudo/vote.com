'use client';

import { useEffect, useState } from 'react';
import { getDictionary } from '@/lib/i18n';
import { subscribeAuditLogs } from '@/lib/voting-service';
import type { AuditLogRecord, Language } from '@/lib/types';

interface AuditLogsViewProps {
  language: Language;
}

export function AuditLogsView({ language }: AuditLogsViewProps) {
  const t = getDictionary(language);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);

  useEffect(() => {
    const unsub = subscribeAuditLogs(setLogs);
    return () => unsub();
  }, []);

  function formatTimestamp(ts: unknown): string {
    if (!ts) return '—';
    if (
      typeof ts === 'object' &&
      ts !== null &&
      'toDate' in ts &&
      typeof (ts as { toDate: () => Date }).toDate === 'function'
    ) {
      return (ts as { toDate: () => Date }).toDate().toLocaleString();
    }
    return String(ts);
  }

  return (
    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.03)]">
      {logs.length === 0 ? (
        <div className="p-12 text-center text-base text-[#475569]">{t.admin.auditEmpty}</div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#E2E8F0] bg-[#FFFFFF]">
            {logs.map((log) => (
              <div key={log.id} className="p-5 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] font-mono-num font-bold text-xs">
                    {log.action}
                  </span>
                  <span className="font-mono-num text-xs text-[#475569]">
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>
                <p className="text-[#0F172A] font-medium">{log.details}</p>
                <p className="text-xs text-[#475569] font-mono-num break-all">{log.actorEmail}</p>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto bg-[#FFFFFF]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F1F5F9] text-xs font-bold text-[#475569] uppercase tracking-wider">
                  <th className="py-3.5 px-4">{t.admin.auditTimeCol}</th>
                  <th className="py-3.5 px-4">{t.admin.auditActorCol}</th>
                  <th className="py-3.5 px-4">{t.admin.auditActionCol}</th>
                  <th className="py-3.5 px-4">{t.admin.auditTargetCol}</th>
                  <th className="py-3.5 px-4">{t.admin.auditDetailsCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3.5 px-4 font-mono-num text-xs text-[#475569] whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-[#0F172A]">
                      <div className="font-bold font-mono-num text-xs">{log.actorEmail}</div>
                      <div className="text-xs text-[#475569]">{log.actorRole}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1D4ED8] font-mono-num font-bold text-xs">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-xs text-[#475569]">
                      {log.targetType} / {log.targetId}
                    </td>
                    <td className="py-3.5 px-4 text-[#0F172A]">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
