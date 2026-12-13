import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  ShieldAlert,
} from 'lucide-react';
import {
  AuthSessionUser,
  HandoverRecord,
  HandoverStatus,
  NavSectionId,
  normalizeUserRole,
  ShiftRecord,
  UserRole,
  VerificationOutcome,
} from '../shared/types';
import {
  Avatar,
  Button,
  EmptyState,
  PageHeader,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';

interface MyShiftPageProps {
  mode: 'my_shift' | 'responsibilities' | 'shift_monitoring' | 'escalations';
  authSession: AuthSessionUser;
  assignedShifts: ShiftRecord[];
  handovers: HandoverRecord[];
  onSelectHandover: (id: string) => Promise<void> | void;
  onNavigate: (section: NavSectionId) => void;
  onOpenEvidence: (ids: string[], title?: string) => void;
}

type ResponsibilityFilter =
  | 'all'
  | 'critical'
  | 'pending'
  | 'verified'
  | 'awaiting_approval'
  | 'completed';

/**
 * Refined Shift, Responsibilities, Shift Monitoring, and Escalations views.
 * All assignments and obligations reflect persisted server state.
 */
export const MyShiftPage: React.FC<MyShiftPageProps> = ({
  mode,
  authSession,
  assignedShifts,
  handovers,
  onSelectHandover,
  onNavigate,
  onOpenEvidence,
}) => {
  const role = normalizeUserRole(authSession.role);
  const [respFilter, setRespFilter] = useState<ResponsibilityFilter>('all');

  // ==================== SUPERVISOR ESCALATIONS ====================
  if (mode === 'escalations') {
    const escalatedItems = handovers.flatMap((h) =>
      (h.escalations ?? [])
        .filter((e) => e.status !== 'manually_acknowledged')
        .map((e) => ({ handover: h, escalation: e }))
    );

    const flaggedHandovers = handovers.filter(
      (h) =>
        h.status === HandoverStatus.SUPERVISOR_REVIEW_REQUIRED ||
        h.instructions.some(
          (i) => i.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
        )
    );

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Supervisor Attention Queue"
          title="Active Escalations"
          subtitle="Unresolved comprehension conflicts, contradicted operational claims, and critical holds requiring human sign-off."
          actions={
            <Button variant="primary" size="md" onClick={() => onNavigate('review')}>
              <span>Open Approval Queue</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          }
        />

        {escalatedItems.length === 0 && flaggedHandovers.length === 0 ? (
          <Surface padding="lg">
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5 text-[#6BC69A]" />}
              title="No open escalations"
              description="Failed incoming verification checks or contradicted safety claims will surface here automatically."
            />
          </Surface>
        ) : (
          <Surface padding="none" className="divide-y divide-[#2B3831]">
            {escalatedItems.map(({ handover, escalation }) => (
              <div
                key={escalation.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#212E28]/60 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StatusIndicator tone="critical" label="Critical escalation" />
                    <span className="text-xs font-mono-tech text-[#83948A]">{handover.id}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#F4F2ED]">{escalation.reason}</p>
                  <p className="text-xs text-[#A9B8B0]">
                    {handover.shiftLabel} · {handover.facilityArea} · Outgoing:{' '}
                    {handover.outgoingWorkerName}
                  </p>
                  {escalation.evidenceIds && escalation.evidenceIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenEvidence(escalation.evidenceIds!, escalation.reason)}
                      className="text-xs font-mono-tech text-[#DFA76E] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Evidence: {escalation.evidenceIds.join(', ')}</span>
                    </button>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await onSelectHandover(handover.id);
                    onNavigate('review');
                  }}
                  className="shrink-0"
                >
                  <span>Review & Sign Off</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}

            {escalatedItems.length === 0 &&
              flaggedHandovers.map((h) => (
                <div
                  key={h.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusIndicator tone="warning" label="Supervisor review required" />
                      <span className="text-xs font-mono-tech text-[#83948A]">{h.id}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#F4F2ED]">{h.shiftLabel}</p>
                    <p className="text-xs text-[#A9B8B0]">
                      {h.facilityArea} · Outgoing: {h.outgoingWorkerName}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await onSelectHandover(h.id);
                      onNavigate('review');
                    }}
                  >
                    <span>Open Review</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
          </Surface>
        )}
      </div>
    );
  }

  // ==================== MY RESPONSIBILITIES (EMPLOYEE) ====================
  if (mode === 'responsibilities') {
    const allItems = useMemo(
      () =>
        handovers.flatMap((h) =>
          h.instructions.map((inst) => {
            const isCompleted = h.status === HandoverStatus.TRANSFERRED;
            const isAwaitingApproval =
              !isCompleted &&
              (h.status === HandoverStatus.SUPERVISOR_REVIEW_REQUIRED ||
                inst.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED);
            const isVerified =
              inst.verificationStatus === VerificationOutcome.CORRECT ||
              inst.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED;
            const isCritical = inst.severity === 'critical' && !isCompleted;
            const isPending = !isVerified && !isAwaitingApproval && !isCompleted;

            return {
              handover: h,
              inst,
              isCompleted,
              isAwaitingApproval,
              isVerified,
              isCritical,
              isPending,
            };
          })
        ),
      [handovers]
    );

    const counts = {
      all: allItems.length,
      critical: allItems.filter((x) => x.isCritical).length,
      pending: allItems.filter((x) => x.isPending).length,
      verified: allItems.filter((x) => x.isVerified && !x.isCompleted).length,
      awaiting_approval: allItems.filter((x) => x.isAwaitingApproval).length,
      completed: allItems.filter((x) => x.isCompleted).length,
    };

    const filteredItems = allItems.filter((item) => {
      switch (respFilter) {
        case 'critical':
          return item.isCritical;
        case 'pending':
          return item.isPending;
        case 'verified':
          return item.isVerified && !item.isCompleted;
        case 'awaiting_approval':
          return item.isAwaitingApproval;
        case 'completed':
          return item.isCompleted;
        default:
          return true;
      }
    });

    const filterTabs: Array<{ id: ResponsibilityFilter; label: string; count: number }> = [
      { id: 'all', label: 'All', count: counts.all },
      { id: 'critical', label: 'Critical', count: counts.critical },
      { id: 'pending', label: 'Pending', count: counts.pending },
      { id: 'verified', label: 'Verified', count: counts.verified },
      { id: 'awaiting_approval', label: 'Awaiting Approval', count: counts.awaiting_approval },
      { id: 'completed', label: 'Completed', count: counts.completed },
    ];

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Operational Accountability"
          title="My Responsibilities"
          subtitle="Track critical restrictions, pending verification checks, supervisor approvals, and transferred shift obligations."
          actions={
            <Button variant="primary" size="md" onClick={() => onNavigate('handover')}>
              <span>Open Live Handover</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          }
        />

        {/* Segmented State Filters */}
        <div
          role="tablist"
          aria-label="Filter responsibilities by state"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#2B3831]"
        >
          {filterTabs.map((tab) => {
            const active = respFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRespFilter(tab.id)}
                className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                    : 'text-[#A9B8B0] hover:text-[#F4F2ED] border border-transparent'
                }`}
              >
                {tab.label}{' '}
                <span className="ml-1 font-mono-tech text-[11px] opacity-75 tabular-nums">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {filteredItems.length === 0 ? (
          <Surface padding="lg">
            <EmptyState
              title={
                allItems.length === 0
                  ? 'No assigned handover obligations yet'
                  : 'No responsibilities match this filter'
              }
              description={
                allItems.length === 0
                  ? 'When a handover is created for your shift, safety holds and obligations will be listed here.'
                  : 'Switch to another status filter to view your remaining shift items.'
              }
            />
          </Surface>
        ) : (
          <Surface padding="none" className="divide-y divide-[#2B3831]">
            {filteredItems.map(
              ({ handover, inst, isCompleted, isAwaitingApproval, isVerified }) => {
                const statusTone = isCompleted
                  ? 'success'
                  : isAwaitingApproval
                    ? 'warning'
                    : isVerified
                      ? 'success'
                      : inst.severity === 'critical'
                        ? 'critical'
                        : 'copper';

                const statusLabel = isCompleted
                  ? 'Completed'
                  : isAwaitingApproval
                    ? 'Awaiting approval'
                    : isVerified
                      ? 'Verified'
                      : inst.severity === 'critical'
                        ? 'Critical · Pending'
                        : 'Pending verification';

                return (
                  <div
                    key={inst.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-[#212E28]/50 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-sm font-semibold text-[#F4F2ED]">
                          {inst.machineId}
                        </span>
                        <StatusIndicator tone={statusTone} label={statusLabel} />
                        <span className="text-[11px] font-mono-tech text-[#83948A]">
                          {handover.shiftLabel}
                        </span>
                      </div>
                      <p className="text-xs text-[#F4F2ED]/90 leading-relaxed">
                        {inst.criticalRestriction}
                      </p>
                      <p className="text-xs text-[#A9B8B0]">{inst.pendingAction}</p>
                      {inst.evidenceIds && inst.evidenceIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenEvidence(inst.evidenceIds!, inst.machineId)}
                          className="text-xs font-mono-tech text-[#DFA76E] hover:underline inline-flex items-center gap-1.5 cursor-pointer pt-0.5"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Source: {inst.evidenceIds.join(', ')}</span>
                        </button>
                      )}
                    </div>

                    <Button
                      variant={isVerified || isCompleted ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={async () => {
                        await onSelectHandover(handover.id);
                        onNavigate('handover');
                      }}
                      className="shrink-0"
                    >
                      <span>{isVerified || isCompleted ? 'Inspect' : 'Verify Now'}</span>
                    </Button>
                  </div>
                );
              }
            )}
          </Surface>
        )}
      </div>
    );
  }

  // ==================== MY SHIFT (EMPLOYEE) / SHIFT MONITORING (SUPERVISOR) ====================
  const isMonitoring = mode === 'shift_monitoring' || role === UserRole.SUPERVISOR;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isMonitoring ? 'Live Floor Oversight' : 'Assigned Shift Schedule'}
        title={isMonitoring ? 'Shift Monitoring' : 'My Shift'}
        subtitle={
          isMonitoring
            ? 'Monitor assigned production lines, shift crew handoffs, and handover verification progress.'
            : 'View your shift window, crew handoff roster, and active handover readiness.'
        }
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={() => onNavigate(isMonitoring ? 'review' : 'handover')}
          >
            <span>{isMonitoring ? 'Open Approvals' : 'Open Live Handover'}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        }
      />

      {assignedShifts.length === 0 ? (
        <Surface padding="lg">
          <EmptyState
            icon={<CalendarClock className="w-5 h-5" />}
            title="No shift assigned yet"
            description="Ask your workspace administrator to assign you as an outgoing employee, incoming employee, or supervisor on a shift schedule."
          />
        </Surface>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {assignedShifts.map((shift) => {
            const isOutgoing = shift.outgoingEmployeeId === authSession.userId;
            const isIncoming = shift.incomingEmployeeId === authSession.userId;
            const shiftHandover = handovers.find((h) => h.shiftId === shift.id) ?? null;

            return (
              <Surface key={shift.id} padding="md" className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[11px] font-mono-tech text-[#DFA76E]">{shift.id}</p>
                    <h2 className="text-base font-semibold text-[#F4F2ED] truncate">
                      {shift.shiftName}
                    </h2>
                    <p className="text-xs text-[#A9B8B0]">{shift.productionLine}</p>
                  </div>
                  <StatusIndicator
                    tone={shift.status === 'active' ? 'success' : 'copper'}
                    label={shift.status.replace(/_/g, ' ')}
                  />
                </div>

                {/* Clean Visual Shift Timeline */}
                <div className="rounded-xl border border-[#2B3831] bg-[#151E19] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-mono-tech text-[#A9B8B0] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#DFA76E]" />
                      {shift.startTime}
                    </span>
                    <span className="text-[#83948A]">Handover window</span>
                    <span>{shift.endTime}</span>
                  </div>
                  <div className="relative h-1.5 rounded-full bg-[#24302A] overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-[#DFA76E]"
                      style={{
                        width:
                          shiftHandover?.status === HandoverStatus.TRANSFERRED
                            ? '100%'
                            : shiftHandover
                              ? '68%'
                              : '34%',
                      }}
                    />
                  </div>
                </div>

                {/* Crew Roster with Initials Avatars */}
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#83948A]">Outgoing Employee</span>
                    <div className="flex items-center gap-2">
                      {shift.outgoingEmployeeName && (
                        <Avatar name={shift.outgoingEmployeeName} size="sm" />
                      )}
                      <span className="text-[#F4F2ED] font-medium">
                        {shift.outgoingEmployeeName || 'Unassigned'}
                        {isOutgoing ? ' (You)' : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#83948A]">Incoming Employee</span>
                    <div className="flex items-center gap-2">
                      {shift.incomingEmployeeName && (
                        <Avatar name={shift.incomingEmployeeName} size="sm" />
                      )}
                      <span className="text-[#F4F2ED] font-medium">
                        {shift.incomingEmployeeName || 'Unassigned'}
                        {isIncoming ? ' (You)' : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#83948A]">Supervisor</span>
                    <div className="flex items-center gap-2">
                      {shift.supervisorName && <Avatar name={shift.supervisorName} size="sm" />}
                      <span className="text-[#F4F2ED] font-medium">
                        {shift.supervisorName || 'Unassigned'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Action */}
                <div className="pt-4 border-t border-[#2B3831] flex items-center justify-between gap-3">
                  <span className="text-xs text-[#A9B8B0] truncate">
                    {shiftHandover
                      ? `${shiftHandover.id} · ${shiftHandover.status.replace(/_/g, ' ')}`
                      : isOutgoing
                        ? 'Ready to initiate outgoing handover'
                        : isIncoming
                          ? 'Waiting for outgoing handover'
                          : 'No handover submitted yet'}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      if (shiftHandover) await onSelectHandover(shiftHandover.id);
                      onNavigate(isMonitoring ? 'review' : 'handover');
                    }}
                  >
                    <span>
                      {isMonitoring
                        ? 'Inspect'
                        : isOutgoing
                          ? 'Start Outgoing'
                          : isIncoming
                            ? 'Verify Incoming'
                            : 'Open'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Supervisor Active Handovers Compact Table */}
      {isMonitoring && handovers.length > 0 && (
        <Surface padding="none" className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2B3831] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F4F2ED]">Active Shift Handovers</h2>
            <span className="text-xs text-[#83948A] tabular-nums">{handovers.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#151E19] text-[#83948A] border-b border-[#2B3831]">
                <tr>
                  <th className="py-3 px-5 font-medium">Shift & Line</th>
                  <th className="py-3 px-4 font-medium">Handoff Crew</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B3831]">
                {handovers.slice(0, 8).map((h) => {
                  const tone =
                    h.status === HandoverStatus.TRANSFERRED
                      ? 'success'
                      : h.status === HandoverStatus.SUPERVISOR_REVIEW_REQUIRED
                        ? 'critical'
                        : 'copper';
                  return (
                    <tr key={h.id} className="hover:bg-[#212E28]/50 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-[#F4F2ED]">{h.shiftLabel}</p>
                        <p className="text-[11px] text-[#83948A]">{h.facilityArea}</p>
                      </td>
                      <td className="py-3.5 px-4 text-[#C7D2CC]">
                        {h.outgoingWorkerName}
                        {h.incomingWorkerName ? ` → ${h.incomingWorkerName}` : ''}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator tone={tone} label={h.status.replace(/_/g, ' ')} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await onSelectHandover(h.id);
                            onNavigate('review');
                          }}
                          className="text-xs font-semibold text-[#DFA76E] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Review →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      )}
    </div>
  );
};
