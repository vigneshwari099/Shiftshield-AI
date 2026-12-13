import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Mic,
  Users,
} from 'lucide-react';
import {
  AuthSessionUser,
  HandoverRecord,
  HandoverStatus,
  HealthResponse,
  NavSectionId,
  normalizeUserRole,
  ShiftRecord,
  SupervisorSummary,
  UserRole,
  VerificationOutcome,
} from '../shared/types';
import { IntegrityGauge } from '../components/IntegrityGauge';
import { LivingVoiceOrb } from '../components/LivingVoiceOrb';
import {
  Avatar,
  Button,
  EmptyState,
  PageHeader,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';

interface HomePageProps {
  health: HealthResponse | null;
  authSession: AuthSessionUser;
  assignedShifts: ShiftRecord[];
  activeHandover: HandoverRecord | null;
  supervisorSummary: SupervisorSummary | null;
  onStartOrResumeHandover: () => void;
  onNavigate: (section: NavSectionId) => void;
}

function formatHandoverStatus(status: HandoverStatus): string {
  switch (status) {
    case HandoverStatus.TRANSFERRED:
      return 'Responsibility transferred';
    case HandoverStatus.SUPERVISOR_REVIEW_REQUIRED:
      return 'Supervisor review required';
    case HandoverStatus.ACKNOWLEDGED:
      return 'Verified and ready for transfer';
    case HandoverStatus.VERIFICATION_IN_PROGRESS:
      return 'Verification in progress';
    default:
      return 'Pending incoming briefing';
  }
}

/**
 * Role-Aware Operational Home / Dashboard.
 * Cleanly distinguishes Employee Home, Supervisor Command Centre, and Administrator Overview.
 */
export const HomePage: React.FC<HomePageProps> = ({
  health,
  authSession,
  assignedShifts,
  activeHandover,
  supervisorSummary,
  onStartOrResumeHandover,
  onNavigate,
}) => {
  const role = normalizeUserRole(authSession.role);
  const isSupervisor = role === UserRole.SUPERVISOR;
  const isAdmin = role === UserRole.ADMIN;
  const isDemo = Boolean(authSession.isDemo);

  const primaryShift = assignedShifts[0] ?? null;
  const isAssignedIncoming = Boolean(
    primaryShift && primaryShift.incomingEmployeeId === authSession.userId
  );
  const isAssignedOutgoing = Boolean(
    primaryShift && primaryShift.outgoingEmployeeId === authSession.userId
  );

  const instructions = activeHandover?.instructions ?? [];
  const totalInst = instructions.length;
  const verifiedInst = instructions.filter(
    (i) =>
      i.verificationStatus === VerificationOutcome.CORRECT ||
      i.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
  ).length;

  const summaryTotalInst = supervisorSummary?.totalInstructions ?? totalInst;
  const summaryVerifiedInst = supervisorSummary?.verifiedInstructions ?? verifiedInst;

  const gaugeTotal = activeHandover ? totalInst : summaryTotalInst;
  const gaugeVerified = activeHandover ? verifiedInst : summaryVerifiedInst;

  const hasIncompleteHandover = Boolean(
    activeHandover && activeHandover.status !== HandoverStatus.TRANSFERRED
  );

  const pendingResponsibilities = supervisorSummary?.unresolvedInstructions ?? 0;
  const criticalIssues = supervisorSummary?.criticalUnresolvedIssues ?? 0;
  const pendingApprovals = supervisorSummary?.pendingSupervisorApprovals ?? 0;
  const recentActivity = (supervisorSummary?.recentAuditEvents ?? []).slice(0, 6);
  const liveConfigured = Boolean(health?.geminiLive.configured);

  const shiftRoleText =
    isAssignedIncoming && !isAssignedOutgoing
      ? 'Incoming employee'
      : isAssignedOutgoing
        ? 'Outgoing employee'
        : 'Assigned operator';

  // ==================== ADMINISTRATOR OVERVIEW ====================
  if (isAdmin) {
    const adminCards: Array<{
      id: NavSectionId;
      title: string;
      description: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      {
        id: 'employees',
        title: 'Employee Management',
        description: 'Provision accounts, assign operational roles, and manage access.',
        icon: Users,
      },
      {
        id: 'shifts',
        title: 'Shift Management',
        description: 'Schedule production lines and assign outgoing, incoming, and supervisor leads.',
        icon: CalendarClock,
      },
      {
        id: 'knowledge',
        title: 'Enterprise Knowledge',
        description: 'Maintain SOPs, maintenance holds, and quality directives grounded in search.',
        icon: Database,
      },
      {
        id: 'diagnostics',
        title: 'System Diagnostics',
        description: 'Inspect Gemini Live, Discovery Engine indexing, ADC, and authentication health.',
        icon: Activity,
      },
    ];

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow={isDemo ? 'Isolated Demo Workspace' : 'Enterprise Governance'}
          title={`Welcome, ${authSession.name.split(' ')[0]}`}
          subtitle="Manage operational personnel, shift schedules, enterprise knowledge sources, and live system readiness."
          actions={
            <Button variant="primary" size="md" onClick={() => onNavigate('employees')}>
              <span>Manage Employees</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          }
        />

        {/* Operational KPI Strip */}
        <section
          aria-label="Workspace operational totals"
          className="rounded-2xl border border-[#2B3831] bg-[#1B2520] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#2B3831]"
        >
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Pending responsibilities</p>
            <p className="mt-1.5 text-2xl font-semibold text-[#F4F2ED] tabular-nums">
              {pendingResponsibilities}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Critical unresolved</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                criticalIssues > 0 ? 'text-[#EF7777]' : 'text-[#F4F2ED]'
              }`}
            >
              {criticalIssues}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Pending approvals</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                pendingApprovals > 0 ? 'text-[#E9B66C]' : 'text-[#F4F2ED]'
              }`}
            >
              {pendingApprovals}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Verified items</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                summaryVerifiedInst > 0 ? 'text-[#6BC69A]' : 'text-[#F4F2ED]'
              }`}
            >
              {summaryVerifiedInst}
            </p>
          </div>
        </section>

        {/* Admin Governance Destination Cards */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {adminCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="text-left rounded-2xl border border-[#2B3831] bg-[#1B2520] hover:border-[#34443B] hover:bg-[#212E28] p-5 transition-colors flex items-start justify-between gap-4 cursor-pointer group"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-[#DFA76E] shrink-0" />
                    <h2 className="text-sm font-semibold text-[#F4F2ED]">{card.title}</h2>
                  </div>
                  <p className="text-xs text-[#A9B8B0] leading-relaxed">{card.description}</p>
                </div>
                <ArrowRight className="w-4 h-4 text-[#83948A] group-hover:text-[#DFA76E] shrink-0 mt-1 transition-colors" />
              </button>
            );
          })}
        </section>

        {/* Recent Audit Trail */}
        <Surface padding="md" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F4F2ED]">Recent Operational Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('diagnostics')}
              className="text-xs font-medium text-[#DFA76E] hover:underline cursor-pointer"
            >
              System diagnostics
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <EmptyState
              title="No recorded activity yet"
              description="Provision employee accounts and schedule shifts to begin live operational handovers."
            />
          ) : (
            <div className="divide-y divide-[#2B3831] border-t border-[#2B3831]">
              {recentActivity.map((ev) => (
                <div
                  key={ev.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[#F4F2ED] truncate">{ev.summary}</p>
                    <p className="text-[#83948A]">
                      {ev.actorName}
                      {ev.handoverId ? ` · ${ev.handoverId}` : ''}
                    </p>
                  </div>
                  <span className="text-[#83948A] font-mono-tech text-[11px] shrink-0 tabular-nums">
                    {new Date(ev.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    );
  }

  // ==================== SUPERVISOR COMMAND CENTRE ====================
  if (isSupervisor) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow={isDemo ? 'Demo Command Centre' : 'Supervisor Operations'}
          title={
            pendingApprovals > 0
              ? `${pendingApprovals} handover${pendingApprovals === 1 ? '' : 's'} awaiting approval`
              : criticalIssues > 0
                ? `${criticalIssues} critical condition${criticalIssues === 1 ? '' : 's'} open`
                : 'All monitored shifts clear'
          }
          subtitle="Monitor live shift readiness, resolve critical safety escalations, and authorize verified responsibility transfers."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="secondary" size="md" onClick={() => onNavigate('escalations')}>
                <AlertTriangle className="w-4 h-4 text-[#E9B66C]" />
                <span>Escalations</span>
              </Button>
              <Button variant="primary" size="md" onClick={() => onNavigate('review')}>
                <ClipboardCheck className="w-4 h-4" />
                <span>Approval Queue</span>
              </Button>
            </div>
          }
        />

        {/* KPI Strip */}
        <section
          aria-label="Supervisor operational metrics"
          className="rounded-2xl border border-[#2B3831] bg-[#1B2520] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#2B3831]"
        >
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Pending approvals</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                pendingApprovals > 0 ? 'text-[#E9B66C]' : 'text-[#F4F2ED]'
              }`}
            >
              {pendingApprovals}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Critical unresolved</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                criticalIssues > 0 ? 'text-[#EF7777]' : 'text-[#F4F2ED]'
              }`}
            >
              {criticalIssues}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Open obligations</p>
            <p className="mt-1.5 text-2xl font-semibold text-[#F4F2ED] tabular-nums">
              {pendingResponsibilities}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#83948A]">Verified items</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                summaryVerifiedInst > 0 ? 'text-[#6BC69A]' : 'text-[#F4F2ED]'
              }`}
            >
              {summaryVerifiedInst}
            </p>
          </div>
        </section>

        {/* Verification Integrity & Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Surface padding="lg" className="lg:col-span-7 flex flex-col sm:flex-row items-center gap-6">
            <IntegrityGauge
              acknowledged={gaugeVerified}
              total={gaugeTotal}
              blockedCount={criticalIssues}
            />
            <div className="space-y-3 flex-1 min-w-0 text-center sm:text-left">
              <div className="space-y-1">
                <p className="text-xs text-[#83948A]">
                  {activeHandover ? `Active handover · ${activeHandover.id}` : 'Floor readiness'}
                </p>
                <h2 className="text-lg font-semibold text-[#F4F2ED]">
                  {activeHandover
                    ? formatHandoverStatus(activeHandover.status)
                    : 'No active handover in queue'}
                </h2>
                <p className="text-xs text-[#A9B8B0] leading-relaxed">
                  Human-in-the-loop sign-off enforces that all critical safety obligations and
                  incoming comprehension checks clear before responsibility transfers.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
                <Button variant="primary" size="sm" onClick={() => onNavigate('review')}>
                  <span>Inspect Active Review</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('analytics')}>
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Analytics & ROI</span>
                </Button>
              </div>
            </div>
          </Surface>

          <Surface padding="md" className="lg:col-span-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F4F2ED]">Monitored Shifts</h2>
              <button
                type="button"
                onClick={() => onNavigate('shift_monitoring')}
                className="text-xs text-[#DFA76E] hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>
            {assignedShifts.length === 0 ? (
              <p className="text-xs text-[#83948A] py-4">
                No shifts are currently assigned under your supervision.
              </p>
            ) : (
              <div className="divide-y divide-[#2B3831] border-t border-[#2B3831]">
                {assignedShifts.slice(0, 3).map((shift) => (
                  <div key={shift.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F4F2ED] truncate">
                        {shift.shiftName}
                      </p>
                      <p className="text-[11px] text-[#83948A] truncate">
                        {shift.productionLine} · {shift.startTime}–{shift.endTime}
                      </p>
                    </div>
                    <StatusIndicator
                      tone={shift.status === 'active' ? 'success' : 'copper'}
                      label={shift.status.replace(/_/g, ' ')}
                    />
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>

        {/* Recent Operational Activity */}
        <Surface padding="md" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F4F2ED]">Recent Operational Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs text-[#DFA76E] hover:underline cursor-pointer"
            >
              Handover history
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <EmptyState
              title="No recorded activity yet"
              description="Verification attempts, escalations, and sign-off events appear here automatically."
            />
          ) : (
            <div className="divide-y divide-[#2B3831] border-t border-[#2B3831]">
              {recentActivity.map((ev) => (
                <div
                  key={ev.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[#F4F2ED] truncate">{ev.summary}</p>
                    <p className="text-[#83948A]">
                      {ev.actorName}
                      {ev.handoverId ? ` · ${ev.handoverId}` : ''}
                    </p>
                  </div>
                  <span className="text-[#83948A] font-mono-tech text-[11px] shrink-0 tabular-nums">
                    {new Date(ev.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    );
  }

  // ==================== EMPLOYEE HOME ====================
  const employeeHeadline = hasIncompleteHandover
    ? isAssignedIncoming
      ? 'Incoming handover ready for verification'
      : formatHandoverStatus(activeHandover!.status)
    : activeHandover
      ? 'Latest shift handover verified'
      : primaryShift
        ? `${primaryShift.shiftName} ready`
        : 'Ready for your next shift handover';

  const employeeSubtitle = hasIncompleteHandover
    ? isAssignedIncoming
      ? 'Review critical shift obligations and confirm your operational understanding before transfer.'
      : 'Continue your live voice handover, reconcile safety holds, and submit for incoming verification.'
    : primaryShift
      ? `You are assigned as ${shiftRoleText} on ${primaryShift.productionLine} (${primaryShift.startTime}–${primaryShift.endTime}).`
      : 'Start a live voice handover to reconcile spoken shift updates against enterprise SOPs and active holds.';

  const employeeCtaLabel = hasIncompleteHandover
    ? isAssignedIncoming
      ? 'Verify Incoming Handover'
      : 'Resume Live Handover'
    : 'Start Live Handover';

  return (
    <div className="space-y-6">
      {/* Clean Shift Context Bar (Zero technical diagnostics clutter) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#2B3831]">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={authSession.name} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#F4F2ED] truncate">
              {authSession.name}
              {authSession.employeeId && (
                <span className="ml-2 text-xs font-mono-tech font-normal text-[#83948A]">
                  {authSession.employeeId}
                </span>
              )}
            </p>
            <p className="text-xs text-[#A9B8B0] truncate">
              {primaryShift
                ? `${primaryShift.shiftName} · ${primaryShift.productionLine} · ${shiftRoleText}`
                : `${authSession.shiftLabel} · ${authSession.facilityArea}`}
            </p>
          </div>
        </div>

        <StatusIndicator
          tone={!health ? 'neutral' : liveConfigured ? 'success' : 'warning'}
          label={
            !health
              ? 'Checking voice readiness'
              : liveConfigured
                ? 'Voice handover ready'
                : 'Text handover ready'
          }
        />
      </div>

      {/* Flagship Employee Operational Hero */}
      <Surface padding="lg">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#DFA76E]">
                {activeHandover ? `Active Handover · ${activeHandover.id}` : 'Shift Handover'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F2ED] [text-wrap:balance]">
                {employeeHeadline}
              </h1>
              <p className="text-sm text-[#A9B8B0] max-w-lg leading-relaxed">{employeeSubtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <IntegrityGauge
                acknowledged={gaugeVerified}
                total={gaugeTotal}
                blockedCount={criticalIssues}
              />

              <div className="space-y-3">
                <Button variant="primary" size="lg" onClick={onStartOrResumeHandover}>
                  <Mic className="w-4 h-4" />
                  <span>{employeeCtaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>

                <div className="flex flex-wrap items-center gap-4 text-xs text-[#A9B8B0]">
                  <button
                    type="button"
                    onClick={() => onNavigate('my_shift')}
                    className="hover:text-[#DFA76E] transition-colors cursor-pointer"
                  >
                    My Shift
                  </button>
                  <span aria-hidden="true" className="text-[#2B3831]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('responsibilities')}
                    className="hover:text-[#DFA76E] transition-colors cursor-pointer"
                  >
                    My Responsibilities
                  </button>
                  <span aria-hidden="true" className="text-[#2B3831]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('how_it_works')}
                    className="hover:text-[#DFA76E] transition-colors cursor-pointer"
                  >
                    How It Works
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center justify-center lg:border-l lg:border-[#2B3831] lg:pl-6">
            <LivingVoiceOrb
              orbState="idle"
              analyser={null}
              durationMs={0}
              compact
              minimal
              onPrimaryAction={onStartOrResumeHandover}
            />
            <p className="mt-1 text-xs text-[#83948A]">
              Tap orb to {hasIncompleteHandover ? 'resume voice session' : 'start voice handover'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Persisted Operational Indicators */}
      <section
        aria-label="Shift operational metrics"
        className="rounded-2xl border border-[#2B3831] bg-[#1B2520] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#2B3831]"
      >
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Pending responsibilities</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#F4F2ED] tabular-nums">
            {pendingResponsibilities}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Critical holds</p>
          <p
            className={`mt-1.5 text-2xl font-semibold tabular-nums ${
              criticalIssues > 0 ? 'text-[#EF7777]' : 'text-[#F4F2ED]'
            }`}
          >
            {criticalIssues}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Awaiting approval</p>
          <p
            className={`mt-1.5 text-2xl font-semibold tabular-nums ${
              pendingApprovals > 0 ? 'text-[#E9B66C]' : 'text-[#F4F2ED]'
            }`}
          >
            {pendingApprovals}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#83948A]">Verified items</p>
          <p
            className={`mt-1.5 text-2xl font-semibold tabular-nums ${
              summaryVerifiedInst > 0 ? 'text-[#6BC69A]' : 'text-[#F4F2ED]'
            }`}
          >
            {summaryVerifiedInst}
          </p>
        </div>
      </section>

      {/* Recent Operational Activity */}
      <Surface padding="md" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F4F2ED]">Recent Operational Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-[#DFA76E] hover:underline cursor-pointer"
          >
            View history
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="w-5 h-5" />}
            title="No recorded activity yet"
            description="Start a live handover to verify safety obligations, incoming understanding, and transfer sign-offs."
          />
        ) : (
          <div className="divide-y divide-[#2B3831] border-t border-[#2B3831]">
            {recentActivity.map((ev) => (
              <div
                key={ev.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[#F4F2ED] truncate">{ev.summary}</p>
                  <p className="text-[#83948A]">
                    {ev.actorName}
                    {ev.handoverId ? ` · ${ev.handoverId}` : ''}
                  </p>
                </div>
                <span className="text-[#83948A] font-mono-tech text-[11px] shrink-0 tabular-nums">
                  {new Date(ev.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
};
