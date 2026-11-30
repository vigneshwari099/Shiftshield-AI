import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  DemoWorker,
  HandoverRecord,
  HandoverStatus,
  SupervisorSummary,
  VerificationOutcome,
} from '../shared/types';
import { apiClient } from '../services/apiClient';

interface SupervisorPageProps {
  activeWorker: DemoWorker;
}

export const SupervisorPage: React.FC<SupervisorPageProps> = ({ activeWorker }) => {
  const [summary, setSummary] = useState<SupervisorSummary | null>(null);
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [selectedHandover, setSelectedHandover] = useState<HandoverRecord | null>(null);
  const [selectedInstructionId, setSelectedInstructionId] = useState<string>('');
  const [reviewNote, setReviewNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSupervisorData = useCallback(async (keepSelectedId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [sumData, listData] = await Promise.all([
        apiClient.getSupervisorSummary(),
        apiClient.listHandovers(),
      ]);
      setSummary(sumData);
      setHandovers(listData.handovers);

      const targetId =
        keepSelectedId ??
        listData.handovers.find((h) => h.status === HandoverStatus.SUPERVISOR_REVIEW_REQUIRED)?.id ??
        listData.handovers[0]?.id;

      if (targetId) {
        const { handover } = await apiClient.getHandover(targetId);
        setSelectedHandover(handover);
        const escalatedInst =
          handover.instructions.find(
            (i) => i.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
          ) ?? handover.instructions[0];
        setSelectedInstructionId(escalatedInst?.id ?? '');
      } else {
        setSelectedHandover(null);
        setSelectedInstructionId('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load supervisor records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSupervisorData();
  }, [loadSupervisorData]);

  const handleSelectHandover = async (id: string) => {
    setFeedback(null);
    setError(null);
    try {
      const { handover } = await apiClient.getHandover(id);
      setSelectedHandover(handover);
      const firstEsc =
        handover.instructions.find(
          (i) => i.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
        ) ?? handover.instructions[0];
      setSelectedInstructionId(firstEsc?.id ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open handover details.');
    }
  };

  const handleSupervisorAction = async (
    action: 'add_note' | 'request_reverification' | 'manual_acknowledge'
  ) => {
    if (!selectedHandover) return;
    if (reviewNote.trim().length < 2) {
      setError('Please enter a brief supervisor review note before recording this action.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await apiClient.submitSupervisorReview(selectedHandover.id, {
        instructionId: selectedInstructionId || undefined,
        supervisorName: activeWorker.name,
        action,
        note: reviewNote.trim(),
      });
      setSelectedHandover(res.handover);
      setReviewNote('');
      setFeedback(
        action === 'manual_acknowledge'
          ? `Manual communication acknowledgment attributed to ${activeWorker.name}. All prior failed verification attempts remain preserved in the audit record.`
          : action === 'request_reverification'
            ? 'Another V-HIP verification attempt has been requested for the incoming worker.'
            : 'Supervisor review note recorded.'
      );
      await loadSupervisorData(selectedHandover.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Supervisor review action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const metrics = [
    { label: 'Total Handovers', value: summary?.totalHandovers ?? 0, tone: 'text-[#F5F2EA]' },
    { label: 'Pending', value: summary?.pendingHandovers ?? 0, tone: 'text-[#E8B96E]' },
    { label: 'Acknowledged', value: summary?.acknowledgedHandovers ?? 0, tone: 'text-[#79C6A3]' },
    { label: 'Unresolved Instructions', value: summary?.unresolvedInstructions ?? 0, tone: 'text-[#DCA46B]' },
    { label: 'Open Escalations', value: summary?.escalatedCases ?? 0, tone: 'text-[#EF7777]' },
    { label: 'Verification Attempts', value: summary?.totalVerificationAttempts ?? 0, tone: 'text-[#F5F2EA]' },
  ];

  return (
    <div className="space-y-6">
      <div className="border-b border-[#35413A] pb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EA]">
            Supervisor Oversight Workspace
          </h1>
          <p className="mt-1 text-sm text-[#A5B2AA]">
            Review actual stored shift handovers, escalated comprehension failures, and audit trails. No equipment control or restart authorization is performed here.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSupervisorData(selectedHandover?.id)}
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#232B28] text-xs font-medium text-[#F5F2EA] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Records</span>
        </button>
      </div>

      {/* Real SQLite Counts Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {metrics.map((m) => (
          <div key={m.label} className="rounded-xl border border-[#35413A] bg-[#232B28] p-4">
            <p className="text-xs text-[#A5B2AA] leading-snug">{m.label}</p>
            <p className={`mt-2 text-2xl font-semibold font-mono-tech tabular-nums ${m.tone}`}>
              {loading ? '—' : m.value}
            </p>
          </div>
        ))}
      </section>

      {error && (
        <p className="text-sm text-[#EF7777] flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {feedback && (
        <p className="text-sm text-[#79C6A3] flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </p>
      )}

      {/* Handover Queue + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <section className="lg:col-span-5 rounded-xl border border-[#35413A] bg-[#232B28] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#35413A]">
            <h2 className="text-sm font-semibold text-[#F5F2EA]">Stored Handover Queue</h2>
          </div>

          {handovers.length === 0 ? (
            <p className="p-4 text-xs text-[#A5B2AA]">No handovers saved in SQLite yet.</p>
          ) : (
            <div className="divide-y divide-[#35413A] max-h-[520px] overflow-y-auto">
              {handovers.map((h) => {
                const selected = selectedHandover?.id === h.id;
                const isEsc = h.status === HandoverStatus.SUPERVISOR_REVIEW_REQUIRED;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => void handleSelectHandover(h.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      selected ? 'bg-[#2C3630]' : 'hover:bg-[#19201E]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-xs font-semibold text-[#DCA46B]">
                        {h.id}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isEsc
                            ? 'text-[#EF7777]'
                            : h.status === HandoverStatus.ACKNOWLEDGED
                              ? 'text-[#79C6A3]'
                              : 'text-[#E8B96E]'
                        }`}
                      >
                        {h.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[#F5F2EA] truncate">
                      {h.instructions.map((i) => i.machineId).join(', ')}
                    </p>
                    <p className="mt-1 text-xs text-[#A5B2AA]">
                      {h.outgoingWorkerName} · {new Date(h.createdAt).toLocaleString()}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Review Detail */}
        <section className="lg:col-span-7 rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-5">
          {!selectedHandover ? (
            <p className="text-sm text-[#A5B2AA]">
              Select a handover from the queue to review transcripts, worker verification attempts, and escalations.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#35413A] pb-4">
                <div>
                  <h2 className="text-base font-semibold text-[#F5F2EA]">
                    Handover <span className="font-mono-tech text-[#DCA46B]">{selectedHandover.id}</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-[#A5B2AA]">
                    Outgoing: {selectedHandover.outgoingWorkerName} · Incoming:{' '}
                    {selectedHandover.incomingWorkerName ?? 'Not yet assigned'} ·{' '}
                    {selectedHandover.facilityArea}
                  </p>
                </div>
                {selectedHandover.isSample && (
                  <span className="text-xs font-medium text-[#E8B96E]">Sample Data</span>
                )}
              </div>

              {/* Instructions & Original/Confirmed Transcripts */}
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#A5B2AA]">Confirmed Instructions</p>
                {selectedHandover.instructions.map((inst) => (
                  <div
                    key={inst.id}
                    className={`rounded-lg border p-3.5 space-y-1.5 text-xs ${
                      selectedInstructionId === inst.id
                        ? 'border-[#DCA46B] bg-[#19201E]'
                        : 'border-[#35413A] bg-[#19201E]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedInstructionId(inst.id)}
                        className="font-mono-tech text-sm font-semibold text-[#DCA46B] hover:underline cursor-pointer"
                      >
                        {inst.machineId}
                      </button>
                      <span
                        className={`font-medium ${
                          inst.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
                            ? 'text-[#EF7777]'
                            : inst.verificationStatus === VerificationOutcome.CORRECT ||
                                inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
                              ? 'text-[#79C6A3]'
                              : 'text-[#E8B96E]'
                        }`}
                      >
                        {inst.verificationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-sm text-[#F5F2EA]">{inst.confirmedSummary}</p>
                    <p className="text-[#E8B96E]">Restriction: {inst.criticalRestriction}</p>
                    <p className="text-[#A5B2AA]">
                      Original transcript: &ldquo;{inst.originalTranscript}&rdquo;
                    </p>
                    {inst.acknowledgedBy && (
                      <p className="text-[#79C6A3]">Acknowledged by: {inst.acknowledgedBy}</p>
                    )}
                  </div>
                ))}
              </div>

              {/* Worker Answers & Clarification Attempts */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#A5B2AA]">
                  Worker Verification Answers ({selectedHandover.verificationAttempts?.length ?? 0})
                </p>
                {!selectedHandover.verificationAttempts || selectedHandover.verificationAttempts.length === 0 ? (
                  <p className="text-xs text-[#A5B2AA]">No verification attempts recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#35413A] rounded-lg border border-[#35413A] bg-[#19201E] px-3.5">
                    {selectedHandover.verificationAttempts.map((att) => (
                      <div key={att.id} className="py-2.5 text-xs space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="font-medium text-[#F5F2EA]">
                            {att.workerName} ·{' '}
                            <span
                              className={
                                att.outcome === VerificationOutcome.CORRECT
                                  ? 'text-[#79C6A3]'
                                  : att.outcome === VerificationOutcome.INCORRECT ||
                                      att.outcome === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
                                    ? 'text-[#EF7777]'
                                    : 'text-[#E8B96E]'
                              }
                            >
                              {att.outcome.replace(/_/g, ' ')}
                            </span>
                          </span>
                          <span className="font-mono-tech text-[#A5B2AA]">
                            {new Date(att.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-[#A5B2AA]">Q: {att.questionText}</p>
                        <p className="text-[#F5F2EA]">A: &ldquo;{att.workerResponse}&rdquo;</p>
                        <p className="text-[#A5B2AA]/80">{att.rationale}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Open Escalations */}
              {selectedHandover.escalations && selectedHandover.escalations.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#EF7777] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Escalation Records ({selectedHandover.escalations.length})</span>
                  </p>
                  <div className="space-y-2">
                    {selectedHandover.escalations.map((esc) => (
                      <div
                        key={esc.id}
                        className="rounded-lg border border-[#EF7777]/40 bg-[#19201E] p-3 text-xs space-y-1"
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-mono-tech text-[#F5F2EA]">{esc.id}</span>
                          <span className="text-[#E8B96E]">{esc.status.replace(/_/g, ' ')}</span>
                        </div>
                        <p className="text-[#F5F2EA]">{esc.reason}</p>
                        {esc.supervisorNote && (
                          <p className="text-[#79C6A3]">
                            Supervisor ({esc.supervisorName}): {esc.supervisorNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Supervisor Action Form */}
              <div className="pt-4 border-t border-[#35413A] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label htmlFor="sup-note" className="text-xs font-medium text-[#F5F2EA]">
                      Supervisor Action (Attributed to {activeWorker.name})
                    </label>
                    <p className="text-[11px] text-[#A5B2AA]">
                      Editable &amp; Wispr Flow compatible — focus the field below and activate your Wispr Flow hotkey or type directly.
                    </p>
                  </div>
                  {selectedHandover.instructions.length > 1 && (
                    <select
                      aria-label="Target instruction for supervisor action"
                      value={selectedInstructionId}
                      onChange={(e) => setSelectedInstructionId(e.target.value)}
                      className="min-h-[40px] rounded-md border border-[#35413A] bg-[#151A19] px-2.5 py-1 text-xs font-mono-tech text-[#F5F2EA]"
                    >
                      {selectedHandover.instructions.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.machineId}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <textarea
                  id="sup-note"
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Dictate with Wispr Flow or enter review note (e.g., 'Conducted direct verbal briefing at machine bay with incoming operator; restriction understood.')"
                  className="w-full rounded-lg border border-[#35413A] bg-[#151A19] px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-[#A5B2AA]/60 focus:border-[#DCA46B]"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSupervisorAction('add_note')}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#35413A] bg-[#2C3630] text-xs font-medium text-[#F5F2EA] hover:border-[#DCA46B] cursor-pointer"
                  >
                    Add Review Note
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSupervisorAction('request_reverification')}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#E8B96E]/60 text-xs font-medium text-[#E8B96E] hover:bg-[#E8B96E]/10 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Request Re-Verification</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSupervisorAction('manual_acknowledge')}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-xs font-semibold hover:bg-[#e5b37e] flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>Manual Communication Acknowledgment</span>
                  </button>
                </div>

                <p className="text-[11px] text-[#A5B2AA]">
                  Manual acknowledgment records verbal communication sign-off attributed to the supervisor, preserves all prior failed attempts, and never authorizes machinery operation or restart.
                </p>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Chronological Activity Timeline */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#F5F2EA]">Chronological Activity Timeline</h2>
        {!summary?.recentAuditEvents || summary.recentAuditEvents.length === 0 ? (
          <p className="text-xs text-[#A5B2AA]">No audit events recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#35413A]">
            {summary.recentAuditEvents.map((ev) => (
              <div key={ev.id} className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-2 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-[#F5F2EA]">{ev.summary}</p>
                  <p className="text-[#A5B2AA]">
                    {ev.actorName} ({ev.actorRole.replace(/_/g, ' ')})
                    {ev.handoverId ? ` · ${ev.handoverId}` : ''}
                  </p>
                </div>
                <span className="font-mono-tech text-[#A5B2AA] shrink-0">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
