import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  AuthSessionUser,
  EvidenceFindingStatus,
  HandoverRecord,
  HandoverStatus,
  NavSectionId,
  UserRole,
  VerificationOutcome,
} from '../shared/types';
import { evaluateCriticalBlockingGate } from '../shared/vhipEngine';
import { IntegrityGauge } from '../components/IntegrityGauge';
import {
  AlertBanner,
  Button,
  compactInputClass,
  EmptyState,
  PageHeader,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';
import {
  approveTransferApi,
  submitSupervisorReviewApi,
} from '../services/apiClient';

interface ReviewPageProps {
  handovers: HandoverRecord[];
  activeHandover: HandoverRecord | null;
  authSession: AuthSessionUser | null;
  onSelectHandover: (id: string) => void;
  onRefreshAll: (handoverId?: string) => Promise<void>;
  onOpenEvidence: (ids: string[], title?: string) => void;
  onNavigate: (section: NavSectionId) => void;
}

function formatOutcome(outcome: VerificationOutcome): string {
  switch (outcome) {
    case VerificationOutcome.CORRECT:
      return 'Verified';
    case VerificationOutcome.MANUALLY_ACKNOWLEDGED:
      return 'Supervisor acknowledged';
    case VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED:
      return 'Supervisor review required';
    case VerificationOutcome.INCORRECT:
      return 'Needs correction';
    case VerificationOutcome.AMBIGUOUS:
      return 'Unclear response';
    default:
      return 'Pending verification';
  }
}

/**
 * Evidence-Based Supervisor Review & Approvals Workspace.
 * Clearly distinguishes outgoing claims, enterprise evidence contradictions,
 * missing obligations, incoming verification responses, blocking gates, and server-enforced sign-off.
 */
export const ReviewPage: React.FC<ReviewPageProps> = ({
  handovers,
  activeHandover,
  authSession,
  onSelectHandover,
  onRefreshAll,
  onOpenEvidence,
  onNavigate,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState(
    'Reviewed handover evidence with incoming shift. Underlying maintenance and QA holds remain active.'
  );
  const [busy, setBusy] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    tone: 'success' | 'critical';
    text: string;
  } | null>(null);

  const isSupervisor = authSession?.role === UserRole.SUPERVISOR;
  const gate = activeHandover ? evaluateCriticalBlockingGate(activeHandover) : null;
  const isTransferred = activeHandover?.status === HandoverStatus.TRANSFERRED;

  const runSupervisorAction = async (
    action: 'add_note' | 'request_reverification' | 'manual_acknowledge',
    instructionId?: string
  ) => {
    if (!activeHandover) return;
    setBusy(true);
    setStatusFeedback(null);
    try {
      const res = await submitSupervisorReviewApi(activeHandover.id, {
        instructionId,
        action,
        note: reviewNote.trim() || 'Supervisor reviewed handover evidence.',
      });
      setStatusFeedback({ tone: 'success', text: res.message });
      await onRefreshAll(activeHandover.id);
    } catch (err) {
      setStatusFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Action rejected by server.',
      });
      await onRefreshAll(activeHandover.id);
    } finally {
      setBusy(false);
    }
  };

  const runTransferDecision = async (decision: 'approve' | 'reject') => {
    if (!activeHandover) return;
    setBusy(true);
    setStatusFeedback(null);
    try {
      const res = await approveTransferApi(activeHandover.id, {
        decision,
        supervisorNote: reviewNote.trim() || 'Supervisor decision recorded.',
      });
      setStatusFeedback({ tone: 'success', text: res.message });
      await onRefreshAll(activeHandover.id);
    } catch (err) {
      setStatusFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Transfer approval blocked.',
      });
      await onRefreshAll(activeHandover.id);
    } finally {
      setBusy(false);
    }
  };

  const requiredNextAction = (() => {
    if (!activeHandover || !gate) return null;
    if (isTransferred) {
      return {
        tone: 'success' as const,
        headline: 'Shift handover completed and signed off.',
        detail: activeHandover.responsibilityTransfer?.supervisorName
          ? `Approved by ${activeHandover.responsibilityTransfer.supervisorName}. Underlying plant holds remain managed by owning teams.`
          : 'Responsibility transfer recorded.',
      };
    }
    if (!gate.canComplete) {
      return {
        tone: 'critical' as const,
        headline: `${gate.unresolvedCriticalConditions.length} blocking condition${
          gate.unresolvedCriticalConditions.length === 1 ? '' : 's'
        } must clear before transfer.`,
        detail:
          'Complete incoming understanding checks in Live Handover or record item-level supervisor action below.',
      };
    }
    return {
      tone: 'copper' as const,
      headline: 'All critical obligations verified. Ready for supervisor sign-off.',
      detail: isSupervisor
        ? 'Review outgoing claims, enterprise evidence, and incoming responses below, then authorize transfer.'
        : 'Final sign-off requires an authorized Supervisor account.',
    };
  })();

  const allFindings = activeHandover?.evidenceFindings ?? [];
  const contradictions = allFindings.filter(
    (f) => f.status === EvidenceFindingStatus.CONTRADICTED
  );
  const missingObligations = allFindings.filter(
    (f) => f.status === EvidenceFindingStatus.MISSING_OBLIGATION
  );
  const blockingFindings = [...contradictions, ...missingObligations];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Human-in-the-Loop Governance"
        title="Supervisor Review & Approvals"
        subtitle={
          activeHandover
            ? `${activeHandover.shiftLabel} · ${activeHandover.outgoingWorkerName} → ${
                activeHandover.incomingWorkerName ?? 'Incoming shift'
              }`
            : 'Inspect outgoing claims, enterprise evidence, incoming understanding checks, and transfer sign-off.'
        }
        actions={
          handovers.length > 1 ? (
            <select
              aria-label="Select handover to review"
              value={activeHandover?.id ?? ''}
              onChange={(e) => onSelectHandover(e.target.value)}
              className={`${compactInputClass} max-w-xs cursor-pointer`}
            >
              {handovers.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.shiftLabel} ({new Date(h.createdAt).toLocaleDateString()})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {!activeHandover ? (
        <Surface padding="lg" className="max-w-lg mx-auto">
          <EmptyState
            title="No active handover to review"
            description="Start a live shift handover or return to Home to select an operational record."
            action={
              <Button variant="primary" size="md" onClick={() => onNavigate('home')}>
                Return to Home
              </Button>
            }
          />
        </Surface>
      ) : (
        <>
          {/* Integrity Summary & Blocking Gate Status */}
          <Surface padding="lg" className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-4 flex flex-col items-center md:border-r md:border-[#2B3831] md:pr-6">
              <IntegrityGauge
                instructions={activeHandover.instructions}
                blockedCount={gate?.unresolvedCriticalConditions.length ?? 0}
              />
              <p className="mt-2 text-[11px] text-[#83948A] text-center">
                Tracks handover communication accountability only.
              </p>
            </div>

            <div className="md:col-span-8 space-y-4">
              {requiredNextAction && (
                <div className="space-y-1.5">
                  <StatusIndicator
                    tone={requiredNextAction.tone}
                    label={
                      isTransferred
                        ? 'Transfer approved'
                        : gate?.canComplete
                          ? 'Gate cleared'
                          : 'Transfer blocked'
                    }
                  />
                  <h2 className="text-base font-semibold text-[#F4F2ED]">
                    {requiredNextAction.headline}
                  </h2>
                  <p className="text-xs text-[#A9B8B0] leading-relaxed">
                    {requiredNextAction.detail}
                  </p>
                </div>
              )}

              {!isTransferred && !gate?.canComplete && (
                <Button variant="secondary" size="sm" onClick={() => onNavigate('handover')}>
                  <span>Open Verification in Handover</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </Surface>

          {/* Evidence Reconciliation: Contradictions & Missing Obligations */}
          {blockingFindings.length > 0 && (
            <Surface padding="none" className="divide-y divide-[#2B3831]">
              <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#F4F2ED]">
                    Enterprise Evidence Findings
                  </h2>
                  <p className="text-xs text-[#83948A] mt-0.5">
                    Outgoing claim contradictions and proactively discovered omitted holds.
                  </p>
                </div>
                <span className="text-xs text-[#83948A] tabular-nums">
                  {contradictions.length} contradictions · {missingObligations.length} omitted holds
                </span>
              </div>

              {blockingFindings.map((finding) => {
                const isContradiction = finding.status === EvidenceFindingStatus.CONTRADICTED;
                return (
                  <div
                    key={finding.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isContradiction ? (
                          <ShieldAlert className="w-4 h-4 text-[#EF7777] shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-[#E9B66C] shrink-0" />
                        )}
                        <span className="text-sm font-semibold text-[#F4F2ED]">
                          {finding.summary}
                        </span>
                        <StatusIndicator
                          tone={isContradiction ? 'critical' : 'warning'}
                          label={isContradiction ? 'Contradicted claim' : 'Missing obligation'}
                        />
                      </div>
                      <p className="text-xs text-[#A9B8B0] leading-relaxed">{finding.rationale}</p>
                    </div>

                    {finding.evidenceIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenEvidence(finding.evidenceIds, finding.summary)}
                        className="text-xs font-mono-tech text-[#DFA76E] hover:underline inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{finding.evidenceIds.join(', ')}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </Surface>
          )}

          {/* Obligations & Incoming Understanding Verification Results */}
          <Surface padding="none" className="divide-y divide-[#2B3831]">
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#F4F2ED]">
                  Obligations & Incoming Responses
                </h2>
                <p className="text-xs text-[#83948A] mt-0.5">
                  Expand any item to inspect outgoing claims, incoming answers, and evidence links.
                </p>
              </div>
              <span className="text-xs text-[#83948A] tabular-nums">
                {activeHandover.instructions.length} items
              </span>
            </div>

            {activeHandover.instructions.map((inst) => {
              const verified =
                inst.verificationStatus === VerificationOutcome.CORRECT ||
                inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED;
              const escalated =
                inst.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
              const isOpen = expandedId === inst.id;

              const attempts = (activeHandover.verificationAttempts ?? []).filter(
                (a) => a.instructionId === inst.id
              );
              const escalations = (activeHandover.escalations ?? []).filter(
                (e) => e.instructionId === inst.id
              );

              return (
                <div key={inst.id} className="px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : inst.id)}
                    aria-expanded={isOpen}
                    className="w-full text-left flex items-start justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="text-sm font-semibold text-[#F4F2ED]">
                          {inst.machineId}
                        </span>
                        <StatusIndicator
                          tone={verified ? 'success' : escalated ? 'critical' : 'warning'}
                          label={formatOutcome(inst.verificationStatus)}
                        />
                        {inst.evidenceIds && inst.evidenceIds.length > 0 && (
                          <span className="font-mono-tech text-[#83948A]">
                            {inst.evidenceIds.join(', ')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#A9B8B0] leading-relaxed">
                        {inst.criticalRestriction}
                      </p>
                    </div>

                    <span className="text-[#83948A] shrink-0 mt-0.5">
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="mt-4 pt-4 border-t border-[#2B3831] space-y-4 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <p className="text-[#83948A]">Responsible owner</p>
                          <p className="text-[#F4F2ED] font-medium mt-0.5">{inst.responsibleTeam}</p>
                        </div>
                        <div>
                          <p className="text-[#83948A]">Outgoing claim / record</p>
                          <p className="text-[#C7D2CC] mt-0.5">{inst.confirmedSummary}</p>
                        </div>
                        <div>
                          <p className="text-[#83948A]">Enterprise evidence</p>
                          {inst.evidenceIds && inst.evidenceIds.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => onOpenEvidence(inst.evidenceIds || [], inst.machineId)}
                              className="mt-0.5 text-[#DFA76E] hover:underline inline-flex items-center gap-1.5 cursor-pointer font-mono-tech"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Inspect {inst.evidenceIds.join(', ')}</span>
                            </button>
                          ) : (
                            <p className="text-[#83948A] mt-0.5">No linked documents</p>
                          )}
                        </div>
                      </div>

                      {attempts.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[#83948A] font-medium">
                            Incoming Employee Responses ({attempts.length})
                          </p>
                          <div className="space-y-2">
                            {attempts.map((att) => (
                              <div
                                key={att.id}
                                className="rounded-xl border border-[#2B3831] bg-[#151E19] px-3.5 py-3 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-[#F4F2ED] font-semibold">
                                    {att.workerName}
                                  </span>
                                  <StatusIndicator
                                    tone={
                                      att.outcome === VerificationOutcome.CORRECT
                                        ? 'success'
                                        : 'critical'
                                    }
                                    label={formatOutcome(att.outcome)}
                                  />
                                </div>
                                <p className="text-[#F4F2ED]/90">&ldquo;{att.workerResponse}&rdquo;</p>
                                <p className="text-[#A9B8B0]">{att.rationale}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {escalations.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[#83948A] font-medium">Escalation Record</p>
                          {escalations.map((esc) => (
                            <div
                              key={esc.id}
                              className="rounded-xl border border-[#2B3831] bg-[#151E19] px-3.5 py-2.5 text-[#C7D2CC]"
                            >
                              <p>{esc.reason}</p>
                              <p className="text-[11px] text-[#83948A] mt-0.5">
                                Status: {esc.status.replace(/_/g, ' ')}
                                {esc.supervisorName ? ` · Reviewed by ${esc.supervisorName}` : ''}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {!isTransferred && isSupervisor && (
                        <div className="pt-1 flex flex-wrap items-center gap-2.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runSupervisorAction('request_reverification', inst.id)}
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-[#DFA76E]" />
                            <span>Request Re-Verification</span>
                          </Button>
                          <Button
                            type="button"
                            variant="success"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runSupervisorAction('manual_acknowledge', inst.id)}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Manual Acknowledgment</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </Surface>

          {/* Server-Enforced Supervisor Sign-Off Gate */}
          <Surface padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#DFA76E] shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F4F2ED]">Supervisor Sign-Off</h2>
                  <p className="text-xs text-[#A9B8B0]">
                    {isSupervisor
                      ? `Signed in as ${authSession?.name} (Authorized Supervisor)`
                      : `Signed in as ${authSession?.name ?? 'Employee'} · Final sign-off requires an authorized Supervisor login`}
                  </p>
                </div>
              </div>
              {isTransferred && <StatusIndicator tone="success" label="Signed off" />}
            </div>

            {statusFeedback && (
              <AlertBanner
                tone={statusFeedback.tone}
                message={statusFeedback.text}
                onDismiss={() => setStatusFeedback(null)}
              />
            )}

            {!isTransferred && isSupervisor && (
              <div className="space-y-3">
                <textarea
                  rows={2}
                  aria-label="Supervisor review note"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full rounded-xl border border-[#2B3831] bg-[#101715] px-3.5 py-2.5 text-xs text-[#F4F2ED] focus:outline-none focus:border-[#DFA76E]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      type="button"
                      variant="success"
                      size="md"
                      loading={busy}
                      onClick={() => void runTransferDecision('approve')}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Approve Transfer</span>
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="md"
                      disabled={busy}
                      onClick={() => void runTransferDecision('reject')}
                    >
                      Reject
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      disabled={busy}
                      onClick={() => void runSupervisorAction('add_note')}
                    >
                      Save Note
                    </Button>
                  </div>

                  <p className="text-[11px] text-[#83948A]">
                    Sign-off confirms handover accountability only; underlying plant holds remain
                    locked.
                  </p>
                </div>
              </div>
            )}
          </Surface>
        </>
      )}
    </div>
  );
};
