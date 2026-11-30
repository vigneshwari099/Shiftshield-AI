import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, Search } from 'lucide-react';
import {
  HandoverRecord,
  HandoverStatus,
  LANGUAGE_LABELS,
  SupportedLanguage,
  VerificationOutcome,
} from '../shared/types';
import { apiClient } from '../services/apiClient';
import { calculateIntegrityMetrics } from '../shared/vhipEngine';

interface HandoverHistoryPageProps {
  onOpenInIncoming: (handover: HandoverRecord) => void;
  onOpenInVerification: (handover: HandoverRecord) => void;
}

export const HandoverHistoryPage: React.FC<HandoverHistoryPageProps> = ({
  onOpenInIncoming,
  onOpenInVerification,
}) => {
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedDetail, setExpandedDetail] = useState<HandoverRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { handovers: rows } = await apiClient.listHandovers({
        status: statusFilter,
        language: languageFilter,
        search,
      });
      setHandovers(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to query handover history.');
    } finally {
      setLoading(false);
    }
  }, [languageFilter, search, statusFilter]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  const toggleExpand = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      setExpandedDetail(null);
      return;
    }
    setExpandedId(id);
    try {
      const { handover } = await apiClient.getHandover(id);
      setExpandedDetail(handover);
    } catch {
      setExpandedDetail(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#35413A] pb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EA]">Handover History</h1>
          <p className="mt-1 text-sm text-[#A5B2AA]">
            Persistent SQLite shift records with confirmed transcripts, V-HIP verification attempts, and audit trails.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchList()}
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#232B28] text-xs font-medium text-[#F5F2EA] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#A5B2AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search machine, worker, issue..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-[#35413A] bg-[#232B28] text-sm text-[#F5F2EA] placeholder:text-[#A5B2AA]/60"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[42px] rounded-lg border border-[#35413A] bg-[#232B28] px-3 text-sm text-[#F5F2EA] cursor-pointer"
        >
          <option value="all">All Statuses</option>
          <option value={HandoverStatus.PENDING_BRIEFING}>Pending Briefing</option>
          <option value={HandoverStatus.VERIFICATION_IN_PROGRESS}>Verification In Progress</option>
          <option value={HandoverStatus.ACKNOWLEDGED}>Acknowledged</option>
          <option value={HandoverStatus.SUPERVISOR_REVIEW_REQUIRED}>Supervisor Review Required</option>
        </select>

        <select
          aria-label="Filter by language"
          value={languageFilter}
          onChange={(e) => setLanguageFilter(e.target.value)}
          className="min-h-[42px] rounded-lg border border-[#35413A] bg-[#232B28] px-3 text-sm text-[#F5F2EA] cursor-pointer"
        >
          <option value="all">All Languages</option>
          {Object.values(SupportedLanguage).map((l) => (
            <option key={l} value={l}>
              {LANGUAGE_LABELS[l].name}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-sm text-[#EF7777]">{error}</p>}

      {loading ? (
        <div className="rounded-xl border border-[#35413A] bg-[#232B28] p-6 text-sm text-[#A5B2AA]">
          Querying SQLite records...
        </div>
      ) : handovers.length === 0 ? (
        <div className="rounded-xl border border-[#35413A] bg-[#232B28] p-6 text-sm text-[#A5B2AA]">
          No handovers match the current filter. Record a handover in Voice Workspace to populate persistent storage.
        </div>
      ) : (
        <div className="rounded-xl border border-[#35413A] bg-[#232B28] divide-y divide-[#35413A]">
          {handovers.map((h) => {
            const isOpen = expandedId === h.id;
            const metrics = calculateIntegrityMetrics(h.instructions);
            return (
              <div key={h.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono-tech text-sm font-semibold text-[#DCA46B]">
                        {h.id}
                      </span>
                      <span aria-hidden="true" className="text-[#35413A]">·</span>
                      <span className="text-sm font-medium text-[#F5F2EA]">
                        {h.instructions.map((i) => i.machineId).join(', ')}
                      </span>
                      {h.isSample && (
                        <>
                          <span aria-hidden="true" className="text-[#35413A]">·</span>
                          <span className="text-xs text-[#E8B96E]">Sample Data</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A5B2AA] tabular-nums">
                      <span>Outgoing: {h.outgoingWorkerName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{h.facilityArea}</span>
                      <span aria-hidden="true">·</span>
                      <span>{LANGUAGE_LABELS[h.language]?.nativeLabel ?? h.language}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tech">{new Date(h.createdAt).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        h.status === HandoverStatus.ACKNOWLEDGED
                          ? 'text-[#79C6A3]'
                          : h.status === HandoverStatus.SUPERVISOR_REVIEW_REQUIRED
                            ? 'text-[#EF7777]'
                            : 'text-[#E8B96E]'
                      }`}
                    >
                      {h.status.replace(/_/g, ' ')} ({metrics.acknowledged}/{metrics.total})
                    </span>
                    <button
                      type="button"
                      onClick={() => void toggleExpand(h.id)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#35413A] text-xs text-[#A5B2AA] hover:text-[#F5F2EA] flex items-center gap-1 cursor-pointer"
                    >
                      <span>Details</span>
                      {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {isOpen && expandedDetail && expandedDetail.id === h.id && (
                  <div className="pt-3 border-t border-[#35413A] space-y-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenInIncoming(expandedDetail)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2C3630] border border-[#35413A] text-xs font-medium text-[#DCA46B] hover:border-[#DCA46B] cursor-pointer"
                      >
                        Open in Incoming Shift
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInVerification(expandedDetail)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2C3630] border border-[#35413A] text-xs font-medium text-[#79C6A3] hover:border-[#79C6A3] cursor-pointer"
                      >
                        Open in V-HIP Review
                      </button>
                    </div>

                    <div className="space-y-3">
                      {expandedDetail.instructions.map((inst) => (
                        <div key={inst.id} className="rounded-lg border border-[#35413A] bg-[#19201E] p-3.5 space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono-tech text-sm font-semibold text-[#DCA46B]">
                              {inst.machineId}
                            </span>
                            <span className="text-[#A5B2AA]">
                              {inst.verificationStatus === VerificationOutcome.CORRECT ||
                              inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
                                ? `Acknowledged (${inst.acknowledgedBy ?? 'Worker'})`
                                : inst.verificationStatus.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-sm text-[#F5F2EA]">{inst.operationalIssue}</p>
                          <p className="text-[#E8B96E]">Restriction: {inst.criticalRestriction}</p>
                          <p className="text-[#A5B2AA]">Pending: {inst.pendingAction}</p>
                          <p className="text-[#A5B2AA]/80">
                            Original transcript: &ldquo;{inst.originalTranscript}&rdquo;
                          </p>
                        </div>
                      ))}
                    </div>

                    {expandedDetail.verificationAttempts && expandedDetail.verificationAttempts.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-[#A5B2AA]">
                          Verification Attempts ({expandedDetail.verificationAttempts.length})
                        </p>
                        <div className="divide-y divide-[#35413A] rounded-lg border border-[#35413A] bg-[#19201E] px-3.5">
                          {expandedDetail.verificationAttempts.map((a) => (
                            <div key={a.id} className="py-2.5 text-xs space-y-0.5">
                              <div className="flex justify-between gap-2">
                                <span className="text-[#F5F2EA] font-medium">
                                  {a.workerName} — {a.outcome.replace(/_/g, ' ')}
                                </span>
                                <span className="font-mono-tech text-[#A5B2AA]">
                                  {new Date(a.createdAt).toLocaleTimeString()}
                                </span>
                              </div>
                              <p className="text-[#A5B2AA]">&ldquo;{a.workerResponse}&rdquo;</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
