import React, { useState } from 'react';
import { ArrowRight, ChevronRight, History, Search } from 'lucide-react';
import {
  HandoverRecord,
  HandoverStatus,
  NavSectionId,
  SupervisorSummary,
  VerificationOutcome,
} from '../shared/types';
import {
  Button,
  compactInputClass,
  EmptyState,
  PageHeader,
  SlideDrawer,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';

interface HandoverHistoryPageProps {
  handovers: HandoverRecord[];
  activeHandover: HandoverRecord | null;
  summary: SupervisorSummary | null;
  onSelectHandover: (id: string) => Promise<void> | void;
  onNavigate: (section: NavSectionId) => void;
}

function getStatusMeta(status: HandoverStatus): {
  label: string;
  tone: 'success' | 'warning' | 'critical' | 'copper' | 'neutral';
} {
  switch (status) {
    case HandoverStatus.TRANSFERRED:
      return { label: 'Completed', tone: 'success' };
    case HandoverStatus.ACKNOWLEDGED:
      return { label: 'Verified', tone: 'success' };
    case HandoverStatus.SUPERVISOR_REVIEW_REQUIRED:
      return { label: 'Needs review', tone: 'critical' };
    case HandoverStatus.VERIFICATION_IN_PROGRESS:
      return { label: 'In progress', tone: 'copper' };
    default:
      return { label: 'Pending', tone: 'neutral' };
  }
}

/**
 * Searchable Audit-Ready Handover History Table with Contextual Slide-Over Detail Drawer.
 */
export const HandoverHistoryPage: React.FC<HandoverHistoryPageProps> = ({
  handovers,
  activeHandover,
  summary,
  onSelectHandover,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);

  const filtered = handovers.filter((h) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      h.id.toLowerCase().includes(q) ||
      h.shiftLabel.toLowerCase().includes(q) ||
      h.outgoingWorkerName.toLowerCase().includes(q) ||
      (h.incomingWorkerName || '').toLowerCase().includes(q) ||
      (h.responsibilityTransfer?.supervisorName || '').toLowerCase().includes(q) ||
      h.instructions.some((i) => i.machineId.toLowerCase().includes(q))
    );
  });

  const handleOpenRecord = async (id: string) => {
    await onSelectHandover(id);
    setDetailOpen(true);
  };

  const auditEvents = activeHandover?.auditEvents ?? [];
  const findings = activeHandover?.evidenceFindings ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Audit & Compliance Log"
        title="Handover History"
        subtitle="Inspect completed and in-progress shift handovers, linked enterprise evidence, and immutable sign-off logs."
        actions={
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#83948A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shift, employee, or asset..."
              className={`${compactInputClass} pl-10 h-10`}
            />
          </div>
        }
      />

      {filtered.length === 0 ? (
        <Surface padding="lg">
          <EmptyState
            icon={<History className="w-5 h-5" />}
            title={handovers.length === 0 ? 'No saved handovers yet' : 'No matching handovers'}
            description={
              handovers.length === 0
                ? 'Persisted shift handovers and verification audit trails will appear here automatically.'
                : 'Try searching by a different shift name, employee, or equipment ID.'
            }
          />
        </Surface>
      ) : (
        <Surface padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#151E19] border-b border-[#2B3831] text-[#83948A]">
                <tr>
                  <th className="py-3 px-5 font-medium">Shift</th>
                  <th className="py-3 px-4 font-medium">Date & Time</th>
                  <th className="py-3 px-4 font-medium">Outgoing</th>
                  <th className="py-3 px-4 font-medium">Incoming</th>
                  <th className="py-3 px-4 font-medium">Integrity</th>
                  <th className="py-3 px-4 font-medium">Approver</th>
                  <th className="py-3 px-5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B3831]">
                {filtered.map((h) => {
                  const total = h.instructions.length;
                  const verified = h.instructions.filter(
                    (i) =>
                      i.verificationStatus === VerificationOutcome.CORRECT ||
                      i.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
                  ).length;
                  const meta = getStatusMeta(h.status);

                  return (
                    <tr
                      key={h.id}
                      onClick={() => void handleOpenRecord(h.id)}
                      className="hover:bg-[#212E28]/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-[#F4F2ED]">{h.shiftLabel}</p>
                        <p className="text-[11px] font-mono-tech text-[#83948A]">{h.id}</p>
                      </td>
                      <td className="py-3.5 px-4 text-[#A9B8B0] tabular-nums whitespace-nowrap">
                        {new Date(h.createdAt).toLocaleString([], {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3.5 px-4 text-[#F4F2ED]">{h.outgoingWorkerName}</td>
                      <td className="py-3.5 px-4 text-[#C7D2CC]">
                        {h.incomingWorkerName || 'Pending'}
                      </td>
                      <td className="py-3.5 px-4 font-mono-tech text-[#F4F2ED] tabular-nums">
                        {verified}/{total}
                      </td>
                      <td className="py-3.5 px-4 text-[#A9B8B0]">
                        {h.responsibilityTransfer?.supervisorName || '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <StatusIndicator tone={meta.tone} label={meta.label} />
                          <ChevronRight className="w-4 h-4 text-[#83948A]" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {/* Contextual Handover Audit Detail Drawer */}
      <SlideDrawer
        open={detailOpen && Boolean(activeHandover)}
        onClose={() => setDetailOpen(false)}
        title={activeHandover?.shiftLabel ?? 'Handover Detail'}
        subtitle={
          activeHandover
            ? `${activeHandover.id} · ${new Date(activeHandover.createdAt).toLocaleString()}`
            : undefined
        }
        widthClass="max-w-xl"
        footer={
          <div className="flex items-center justify-end">
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setDetailOpen(false);
                onNavigate('review');
              }}
            >
              <span>Open in Review</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        }
      >
        {activeHandover && (
          <div className="space-y-6 text-xs">
            {/* Transfer Summary */}
            {activeHandover.responsibilityTransfer && (
              <section className="rounded-xl border border-[#2B3831] bg-[#151E19] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#F4F2ED]">Responsibility Transfer</h3>
                  <StatusIndicator
                    tone={
                      activeHandover.responsibilityTransfer.status === 'approved'
                        ? 'success'
                        : 'warning'
                    }
                    label={activeHandover.responsibilityTransfer.status.replace(/_/g, ' ')}
                  />
                </div>
                {activeHandover.responsibilityTransfer.supervisorName && (
                  <p className="text-[#A9B8B0]">
                    Authorized by{' '}
                    <span className="text-[#F4F2ED] font-medium">
                      {activeHandover.responsibilityTransfer.supervisorName}
                    </span>
                  </p>
                )}
                {activeHandover.responsibilityTransfer.supervisorNote && (
                  <p className="text-[#C7D2CC] leading-relaxed">
                    {activeHandover.responsibilityTransfer.supervisorNote}
                  </p>
                )}
              </section>
            )}

            {/* Verified Instructions */}
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[#F4F2ED]">
                Shift Obligations ({activeHandover.instructions.length})
              </h3>
              <div className="divide-y divide-[#2B3831] border-y border-[#2B3831]">
                {activeHandover.instructions.map((inst) => (
                  <div key={inst.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F4F2ED]">{inst.machineId}</span>
                      <span className="text-[#A9B8B0] capitalize">
                        {inst.verificationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-[#A9B8B0] leading-relaxed">{inst.criticalRestriction}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Evidence Findings */}
            {findings.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#F4F2ED]">
                  Evidence Findings ({findings.length})
                </h3>
                <div className="divide-y divide-[#2B3831] border-y border-[#2B3831]">
                  {findings.map((f) => (
                    <div key={f.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#F4F2ED]">{f.summary}</span>
                        <span className="font-mono-tech text-[#DFA76E] shrink-0">
                          {f.evidenceIds.join(', ')}
                        </span>
                      </div>
                      <p className="text-[#A9B8B0] leading-relaxed">{f.rationale}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Immutable Audit Trail */}
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[#F4F2ED]">
                Audit Events ({auditEvents.length})
              </h3>
              {auditEvents.length === 0 ? (
                <p className="text-[#83948A]">No audit events recorded for this handover.</p>
              ) : (
                <div className="divide-y divide-[#2B3831] border-y border-[#2B3831]">
                  {auditEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 space-y-0.5">
                      <p
                        className={
                          ev.eventType === 'UNAUTHORIZED_ACTION_REJECTED'
                            ? 'text-[#EF7777] font-medium'
                            : 'text-[#F4F2ED]'
                        }
                      >
                        {ev.summary}
                      </p>
                      <p className="text-[11px] text-[#83948A] tabular-nums">
                        {ev.actorName} · {new Date(ev.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {summary && summary.learningGaps.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-[#F4F2ED]">Recurring Gaps</h3>
                <div className="divide-y divide-[#2B3831] border-y border-[#2B3831]">
                  {summary.learningGaps.map((gap) => (
                    <div key={gap.id} className="py-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#F4F2ED]">{gap.machineId}</span>
                        <span className="text-[#E9B66C] font-mono-tech tabular-nums">
                          {gap.occurrenceCount}×
                        </span>
                      </div>
                      <p className="text-[#A9B8B0] mt-0.5">{gap.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
