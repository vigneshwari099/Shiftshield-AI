import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import {
  ExtractedInstructionDraft,
  HandoverInstructionRecord,
  InstructionConfirmationStatus,
  SeverityLevel,
  VerificationOutcome,
} from '../shared/types';
import { IntegrityRing } from './IntegrityRing';
import { calculateIntegrityMetrics } from '../shared/vhipEngine';

interface IntelligencePanelProps {
  activeDraft: ExtractedInstructionDraft | null;
  confirmedDrafts: ExtractedInstructionDraft[];
  activeHandoverInstructions?: HandoverInstructionRecord[];
  isSampleContext?: boolean;
  onConfirmDraft?: () => void;
  onClearDraft?: () => void;
}

function severityLabel(severity: SeverityLevel): { text: string; colorClass: string } {
  switch (severity) {
    case SeverityLevel.CRITICAL:
      return { text: 'Critical priority', colorClass: 'text-[#EF7777]' };
    case SeverityLevel.HIGH:
      return { text: 'High priority', colorClass: 'text-[#E8B96E]' };
    case SeverityLevel.MEDIUM:
      return { text: 'Medium priority', colorClass: 'text-[#DCA46B]' };
    default:
      return { text: 'Standard priority', colorClass: 'text-[#A5B2AA]' };
  }
}

function engineLabel(engine: 'gemini_ai' | 'local_rule_engine' | 'sample_data'): string {
  if (engine === 'gemini_ai') return 'Gemini AI (Validated JSON)';
  if (engine === 'sample_data') return 'Sample Demonstration Data';
  return 'Local Deterministic Rules';
}

export const IntelligencePanel: React.FC<IntelligencePanelProps> = ({
  activeDraft,
  confirmedDrafts,
  activeHandoverInstructions,
  isSampleContext = false,
  onConfirmDraft,
  onClearDraft,
}) => {
  const integrity = activeHandoverInstructions
    ? calculateIntegrityMetrics(activeHandoverInstructions)
    : {
        total: confirmedDrafts.length + (activeDraft ? 1 : 0),
        acknowledged: confirmedDrafts.length,
        escalated: 0,
        pending: activeDraft ? 1 : 0,
      };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F5F2EA]">Shift Intelligence</h2>
          {isSampleContext && (
            <span className="text-xs font-medium text-[#E8B96E]">Sample Mode</span>
          )}
        </div>
        <p className="mt-1 text-xs text-[#A5B2AA]">
          Structured equipment facts extracted from confirmed voice conversation.
        </p>
      </div>

      {/* Active Draft Extraction View */}
      {activeDraft ? (
        <div className="border-t border-[#35413A] pt-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs text-[#A5B2AA]">Equipment Identifier</p>
              <p className="mt-0.5 text-lg font-semibold font-mono-tech text-[#DCA46B]">
                {activeDraft.machineId ?? 'Pending clarification'}
              </p>
            </div>
            <span className={`text-xs font-medium ${severityLabel(activeDraft.severity).colorClass}`}>
              {severityLabel(activeDraft.severity).text}
            </span>
          </div>

          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs text-[#A5B2AA]">Work Area</p>
              <p className="mt-0.5 text-[#F5F2EA]">{activeDraft.workArea ?? 'Not specified'}</p>
            </div>

            <div>
              <p className="text-xs text-[#A5B2AA]">Operational Issue</p>
              <p className="mt-0.5 text-[#F5F2EA]">
                {activeDraft.operationalIssue ?? 'Awaiting issue details'}
              </p>
            </div>

            <div>
              <p className="text-xs text-[#A5B2AA]">Responsible Team & Pending Action</p>
              <p className="mt-0.5 text-[#F5F2EA]">
                {activeDraft.pendingAction ?? activeDraft.responsibleTeam ?? 'Not specified yet'}
              </p>
            </div>

            <div className="rounded-lg border border-[#35413A] bg-[#2C3630] p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#E8B96E]">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Critical Restriction</span>
              </div>
              <p className="mt-1 text-sm text-[#F5F2EA]">
                {activeDraft.criticalRestriction ?? 'No specific restriction stated yet.'}
              </p>
            </div>
          </div>

          {/* Unboxed clean metadata */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A5B2AA]">
            <span>{engineLabel(activeDraft.processingEngine)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {activeDraft.confirmationStatus === InstructionConfirmationStatus.CLARIFICATION_REQUIRED
                ? 'Clarification required'
                : activeDraft.confirmationStatus === InstructionConfirmationStatus.AWAITING_CONFIRMATION
                  ? 'Awaiting worker confirmation'
                  : 'Confirmed'}
            </span>
          </div>

          {activeDraft.confirmationStatus === InstructionConfirmationStatus.AWAITING_CONFIRMATION &&
            onConfirmDraft && (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onConfirmDraft}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-[#DCA46B] text-[#151A19] text-sm font-semibold hover:bg-[#e5b37e] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Confirm Instruction
                </button>
                {onClearDraft && (
                  <button
                    type="button"
                    onClick={onClearDraft}
                    className="min-h-[42px] px-3 py-2 rounded-lg border border-[#35413A] text-xs font-medium text-[#A5B2AA] hover:text-[#F5F2EA] hover:border-[#A5B2AA]/50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Discard
                  </button>
                )}
              </div>
            )}
        </div>
      ) : activeHandoverInstructions && activeHandoverInstructions.length > 0 ? (
        <div className="border-t border-[#35413A] pt-5 space-y-4">
          <p className="text-xs font-medium text-[#A5B2AA]">
            Active Handover Instructions ({activeHandoverInstructions.length})
          </p>
          <div className="divide-y divide-[#35413A]">
            {activeHandoverInstructions.map((inst) => {
              const isAck =
                inst.verificationStatus === VerificationOutcome.CORRECT ||
                inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED;
              const isEsc =
                inst.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
              return (
                <div key={inst.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tech text-sm font-semibold text-[#DCA46B]">
                      {inst.machineId}
                    </span>
                    <span
                      className={`flex items-center gap-1 text-xs ${
                        isAck
                          ? 'text-[#79C6A3]'
                          : isEsc
                            ? 'text-[#EF7777]'
                            : 'text-[#A5B2AA]'
                      }`}
                    >
                      {isAck ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : isEsc ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isAck
                          ? 'Acknowledged'
                          : isEsc
                            ? 'Escalated'
                            : 'Pending V-HIP'}
                      </span>
                    </span>
                  </div>
                  <p className="text-sm text-[#F5F2EA]">{inst.operationalIssue}</p>
                  <p className="text-xs text-[#E8B96E]">{inst.criticalRestriction}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="border-t border-[#35413A] pt-5 text-sm text-[#A5B2AA]">
          Speak or dictate a shift handover instruction to extract machine ID, operational issue,
          pending actions, and safety restrictions here.
        </div>
      )}

      {/* Confirmed instructions staged for saving */}
      {confirmedDrafts.length > 0 && (
        <div className="border-t border-[#35413A] pt-5 space-y-3">
          <p className="text-xs font-medium text-[#79C6A3]">
            Confirmed & Staged ({confirmedDrafts.length})
          </p>
          <div className="divide-y divide-[#35413A]">
            {confirmedDrafts.map((item) => (
              <div key={item.tempId} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-sm font-semibold text-[#F5F2EA]">
                    {item.machineId}
                  </span>
                  <span className="text-xs text-[#79C6A3]">Confirmed</span>
                </div>
                <p className="mt-0.5 text-xs text-[#A5B2AA]">{item.criticalRestriction ?? item.operationalIssue}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Integrity Ring */}
      <div className="border-t border-[#35413A] pt-5">
        <IntegrityRing
          acknowledged={integrity.acknowledged}
          total={integrity.total}
          escalated={integrity.escalated}
        />
      </div>
    </div>
  );
};
