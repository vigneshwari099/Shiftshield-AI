import { FunctionDeclaration, Type } from '@google/genai';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  EnterpriseKnowledgeSourceType,
  normalizeUserRole,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
  ToolExecutionRecord,
  UserRole,
  VerificationOutcome,
} from '../../src/shared/types';
import { evaluateVhipResponseDeterministic } from '../../src/shared/vhipEngine';
import { canActorAccessHandover } from '../auth/authService';
import type { ShiftShieldDatabase } from '../db';
import type { EnterpriseKnowledgeProvider } from '../knowledge/enterpriseRepository';
import { reconcileClaimAgainstEnterpriseKnowledge } from '../knowledge/reconciliationEngine';

/**
 * Concrete Gemini Function-Calling Schemas (7 tools) for ShiftShield AI.
 * Every tool executes real, Zod-validated backend operations and persists
 * an audit entry into SQLite `tool_executions`.
 */

export const SHIFTSHIELD_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_enterprise_knowledge',
    description:
      'Searches enterprise SOPs, maintenance tickets, incident logs, quality holds, dispatch schedules, production logs, and safety instructions. Always call this before making claims about asset or batch status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Search keywords, asset ID (e.g., Machine 04), batch ID (e.g., Batch B102), or document code (e.g., MT-104, SOP-017).',
        },
        sourceType: {
          type: Type.STRING,
          description: 'Optional category filter: sop, maintenance_ticket, incident_log, quality_hold, dispatch_schedule, production_log, or safety_instruction.',
        },
        department: {
          type: Type.STRING,
          description: 'Optional department filter (e.g., Maintenance, Quality Assurance, Production, Dispatch).',
        },
        assetId: {
          type: Type.STRING,
          description: 'Optional asset identifier such as Machine 04 or Machine 02.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_pending_obligations',
    description:
      'Proactively retrieves all currently open, on-hold, blocked, or pending-clearance enterprise obligations across maintenance, QA, dispatch, and incident systems to detect items omitted from a verbal handover.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        department: {
          type: Type.STRING,
          description: 'Optional department filter. Leave empty to check all departments.',
        },
      },
    },
  },
  {
    name: 'verify_handover_claim',
    description:
      'Cross-checks a worker claim against authoritative enterprise records, classifies contradictions or missing obligations, and persists evidence-linked findings when a handoverId is supplied.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        claimText: {
          type: Type.STRING,
          description: 'The exact spoken or typed operational statement made by the worker.',
        },
        handoverId: {
          type: Type.STRING,
          description: 'Optional existing handover ID to attach findings to.',
        },
        department: {
          type: Type.STRING,
          description: 'Optional department scope.',
        },
      },
      required: ['claimText'],
    },
  },
  {
    name: 'save_handover_draft',
    description:
      'Persists a structured, evidence-linked shift handover record into SQLite with idempotency protection.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        clientRequestId: {
          type: Type.STRING,
          description: 'Idempotency key to prevent duplicate handover creation.',
        },
        shiftLabel: {
          type: Type.STRING,
          description: 'Shift identifier (e.g., Shift A -> Shift B).',
        },
        facilityArea: {
          type: Type.STRING,
          description: 'Facility or production line name.',
        },
        outgoingWorkerName: {
          type: Type.STRING,
          description: 'Name of the outgoing worker.',
        },
        language: {
          type: Type.STRING,
          description: 'Language code: en-IN, ta-IN, tanglish, hi-IN, or hinglish.',
        },
        instructions: {
          type: Type.ARRAY,
          description: 'Structured list of handover instructions with safety restrictions and evidence IDs.',
          items: {
            type: Type.OBJECT,
            properties: {
              machineId: { type: Type.STRING },
              operationalIssue: { type: Type.STRING },
              severity: { type: Type.STRING },
              responsibleTeam: { type: Type.STRING },
              pendingAction: { type: Type.STRING },
              criticalRestriction: { type: Type.STRING },
              originalTranscript: { type: Type.STRING },
              confirmedSummary: { type: Type.STRING },
              evidenceIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['machineId', 'operationalIssue', 'criticalRestriction'],
          },
        },
      },
      required: ['shiftLabel', 'facilityArea', 'outgoingWorkerName', 'instructions'],
    },
  },
  {
    name: 'evaluate_understanding',
    description:
      'Runs the deterministic V-HIP comprehension verification gate against an incoming worker response to a scenario-based safety question, persisting the attempt and escalating if unsafe or unresolved.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        handoverId: { type: Type.STRING, description: 'Target handover ID.' },
        instructionId: { type: Type.STRING, description: 'Target instruction ID.' },
        workerName: { type: Type.STRING, description: 'Incoming worker name.' },
        workerResponse: { type: Type.STRING, description: 'Verbatim response from the incoming worker.' },
        language: { type: Type.STRING, description: 'Optional language code.' },
      },
      required: ['handoverId', 'instructionId', 'workerName', 'workerResponse'],
    },
  },
  {
    name: 'request_supervisor_review',
    description:
      'Creates an idempotent supervisor review escalation linked to evidence IDs whenever comprehension fails, contradictions remain unresolved, or human sign-off is required. Never self-approves.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        handoverId: { type: Type.STRING, description: 'Target handover ID.' },
        instructionId: { type: Type.STRING, description: 'Optional instruction ID to flag.' },
        reason: { type: Type.STRING, description: 'Clear operational reason requiring supervisor review.' },
        evidenceIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Related enterprise evidence IDs (e.g., MT-104, SOP-017).',
        },
      },
      required: ['handoverId', 'reason'],
    },
  },
  {
    name: 'propose_responsibility_transfer',
    description:
      'Proposes formal shift responsibility transfer from outgoing to incoming worker. Checks critical blocking conditions and records pending supervisor approval — never self-approves transfer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        handoverId: { type: Type.STRING, description: 'Target handover ID.' },
        incomingWorkerName: { type: Type.STRING, description: 'Incoming shift worker accepting responsibility.' },
        summary: { type: Type.STRING, description: 'Concise transfer summary.' },
      },
      required: ['handoverId', 'incomingWorkerName'],
    },
  },
];

// =========================================================================
// Zod Input Validation Schemas
// =========================================================================

const SearchKnowledgeArgsSchema = z.object({
  query: z.string().trim().min(1).max(240),
  sourceType: z.nativeEnum(EnterpriseKnowledgeSourceType).optional(),
  department: z.string().trim().max(120).optional(),
  assetId: z.string().trim().max(80).optional(),
});

const PendingObligationsArgsSchema = z.object({
  department: z.string().trim().max(120).optional(),
});

const VerifyClaimArgsSchema = z.object({
  claimText: z.string().trim().min(2).max(1500),
  handoverId: z.string().trim().max(80).optional(),
  department: z.string().trim().max(120).optional(),
});

const SaveHandoverDraftArgsSchema = z.object({
  clientRequestId: z.string().trim().min(3).max(120).optional(),
  shiftId: z.string().trim().max(80).optional(),
  shiftLabel: z.string().trim().min(2).max(120),
  facilityArea: z.string().trim().min(2).max(140),
  outgoingWorkerName: z.string().trim().min(2).max(100),
  language: z.nativeEnum(SupportedLanguage).optional().default(SupportedLanguage.ENGLISH),
  isDemo: z.boolean().optional().default(false),
  instructions: z
    .array(
      z.object({
        machineId: z.string().trim().min(1).max(80),
        workArea: z.string().trim().max(120).optional(),
        operationalIssue: z.string().trim().min(2).max(500),
        severity: z.nativeEnum(SeverityLevel).optional().default(SeverityLevel.HIGH),
        responsibleTeam: z.string().trim().max(100).optional().default('Maintenance Team'),
        pendingAction: z.string().trim().max(400).optional().default('Verify against enterprise ticket'),
        criticalRestriction: z.string().trim().min(2).max(500),
        originalTranscript: z.string().trim().max(1000).optional(),
        confirmedSummary: z.string().trim().max(600).optional(),
        evidenceIds: z.array(z.string().trim().max(40)).max(12).optional().default([]),
      })
    )
    .min(1)
    .max(20),
});

const EvaluateUnderstandingArgsSchema = z.object({
  handoverId: z.string().trim().min(3).max(80),
  instructionId: z.string().trim().min(3).max(80),
  workerName: z.string().trim().min(1).max(100),
  workerResponse: z.string().trim().max(1000),
  language: z.nativeEnum(SupportedLanguage).optional().default(SupportedLanguage.ENGLISH),
  inputSource: z.nativeEnum(SpeechProviderId).optional().default(SpeechProviderId.GEMINI_LIVE),
});

const RequestSupervisorReviewArgsSchema = z.object({
  handoverId: z.string().trim().min(3).max(80),
  instructionId: z.string().trim().max(80).optional(),
  reason: z.string().trim().min(3).max(600),
  evidenceIds: z.array(z.string().trim().max(40)).max(12).optional().default([]),
});

const ProposeTransferArgsSchema = z.object({
  handoverId: z.string().trim().min(3).max(80),
  incomingWorkerName: z.string().trim().min(1).max(100),
  summary: z.string().trim().max(600).optional(),
});

export type ShiftShieldToolName =
  | 'search_enterprise_knowledge'
  | 'get_pending_obligations'
  | 'verify_handover_claim'
  | 'save_handover_draft'
  | 'evaluate_understanding'
  | 'request_supervisor_review'
  | 'propose_responsibility_transfer';

export interface ExecuteToolContext {
  callId?: string;
  name: string;
  args: unknown;
  db: ShiftShieldDatabase;
  knowledgeProvider: EnterpriseKnowledgeProvider;
  actor: {
    userId?: string;
    name: string;
    role: string;
    isDemo?: boolean;
    demoNamespace?: string | null;
  };
  signal?: AbortSignal;
}

export interface ExecuteToolResult {
  ok: boolean;
  toolName: string;
  callId: string;
  response: Record<string, unknown>;
  executionRecord: ToolExecutionRecord;
}

export async function executeShiftShieldTool(ctx: ExecuteToolContext): Promise<ExecuteToolResult> {
  const startedAt = Date.now();
  const callId = ctx.callId || `CALL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  if (ctx.signal?.aborted) {
    const response = { ok: false, error: 'Tool execution cancelled due to user interruption (barge-in).' };
    const executionRecord = ctx.db.recordToolExecution({
      handoverId: null,
      toolName: ctx.name,
      callId,
      args: ctx.args,
      result: response,
      status: 'cancelled',
      actorName: ctx.actor.name,
      actorRole: ctx.actor.role,
      latencyMs: Date.now() - startedAt,
      isDemo: Boolean(ctx.actor.isDemo),
      demoNamespace: ctx.actor.demoNamespace ?? null,
    });
    return { ok: false, toolName: ctx.name, callId, response, executionRecord };
  }

  const execWorkspaceMeta = {
    isDemo: Boolean(ctx.actor.isDemo),
    demoNamespace: ctx.actor.demoNamespace ?? null,
  };

  let handoverIdForAudit: string | null = null;

  try {
    switch (ctx.name as ShiftShieldToolName) {
      case 'search_enterprise_knowledge': {
        const parsed = SearchKnowledgeArgsSchema.safeParse(ctx.args);
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }
        const searchRes = await ctx.knowledgeProvider.search({
          query: parsed.data.query,
          sourceType: parsed.data.sourceType,
          department: parsed.data.department,
          assetId: parsed.data.assetId,
          limit: 10,
        });
        const response = {
          ok: true,
          source: searchRes.source,
          adapterNote: searchRes.note,
          recordCount: searchRes.records.length,
          records: searchRes.records.map((r) => ({
            id: r.id,
            sourceType: r.sourceType,
            title: r.title,
            assetId: r.assetId,
            batchId: r.batchId,
            department: r.department,
            status: r.status,
            priority: r.priority,
            summary: r.summary,
            applicableRestrictions: r.applicableRestrictions,
            requiredClearance: r.requiredClearance,
            ownerTeam: r.ownerTeam,
            sourceVersion: r.sourceVersion,
          })),
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: null,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      case 'get_pending_obligations': {
        const parsed = PendingObligationsArgsSchema.safeParse(ctx.args ?? {});
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }
        const pendingRes = await ctx.knowledgeProvider.getPendingObligations(parsed.data.department);
        const response = {
          ok: true,
          source: pendingRes.source,
          count: pendingRes.records.length,
          obligations: pendingRes.records.map((r) => ({
            id: r.id,
            sourceType: r.sourceType,
            title: r.title,
            assetId: r.assetId,
            batchId: r.batchId,
            department: r.department,
            status: r.status,
            priority: r.priority,
            summary: r.summary,
            applicableRestrictions: r.applicableRestrictions,
            requiredClearance: r.requiredClearance,
          })),
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: null,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      case 'verify_handover_claim': {
        const parsed = VerifyClaimArgsSchema.safeParse(ctx.args);
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }
        handoverIdForAudit = parsed.data.handoverId ?? null;
        if (parsed.data.handoverId && ctx.actor.userId) {
          const targetHandover = ctx.db.getHandoverById(parsed.data.handoverId);
          if (targetHandover && !canActorAccessHandover(ctx.db, ctx.actor, targetHandover)) {
            ctx.db.recordUnauthorizedRejection({
              handoverId: targetHandover.id,
              actorRole: normalizeUserRole(ctx.actor.role),
              actorName: ctx.actor.name,
              attemptedAction: 'TOOL verify_handover_claim',
              reason: 'Actor is not authorized to attach findings to this shift handover or workspace.',
            });
            return recordValidationError(
              ctx,
              callId,
              startedAt,
              'Forbidden: you are not authorized to access this shift handover.'
            );
          }
        }
        const reconciliation = await reconcileClaimAgainstEnterpriseKnowledge({
          claimText: parsed.data.claimText,
          handoverId: parsed.data.handoverId,
          department: parsed.data.department,
          knowledgeProvider: ctx.knowledgeProvider,
        });

        if (parsed.data.handoverId && ctx.db.getHandoverById(parsed.data.handoverId)) {
          ctx.db.saveEvidenceFindings(parsed.data.handoverId, reconciliation.findings);
        }

        const response = {
          ok: true,
          overallStatus: reconciliation.overallStatus,
          blockingContradictionsCount: reconciliation.contradictions.length,
          missingObligationsCount: reconciliation.missingObligations.length,
          reconciliationSummary: reconciliation.reconciliationSummary,
          contradictions: reconciliation.contradictions,
          missingObligations: reconciliation.missingObligations,
          findings: reconciliation.findings,
          evidenceRecordsCount: reconciliation.evidenceRecords.length,
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: handoverIdForAudit,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      case 'save_handover_draft': {
        const parsed = SaveHandoverDraftArgsSchema.safeParse(ctx.args);
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }

        const clientRequestId =
          parsed.data.clientRequestId ||
          `tool-hnd-${crypto.createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex').slice(0, 16)}`;

        const isDemo = ctx.actor.isDemo !== undefined ? Boolean(ctx.actor.isDemo) : parsed.data.isDemo;
        const requestedShift = parsed.data.shiftId ? ctx.db.getShiftById(parsed.data.shiftId) : null;
        if (requestedShift && ctx.actor.userId && requestedShift.isDemo !== isDemo) {
          return recordValidationError(
            ctx,
            callId,
            startedAt,
            'Forbidden: requested shift does not belong to your active workspace.'
          );
        }
        const fallbackShift =
          !requestedShift && ctx.actor.userId
            ? ctx.db.listShifts({ isDemo, employeeId: ctx.actor.userId }).find(
                (s) => s.outgoingEmployeeId === ctx.actor.userId
              ) ?? null
            : null;
        const boundShift = requestedShift ?? fallbackShift;

        const created = ctx.db.createHandover({
          clientRequestId,
          shiftLabel: boundShift?.shiftName || parsed.data.shiftLabel,
          facilityArea: boundShift?.productionLine || parsed.data.facilityArea,
          outgoingWorkerName: ctx.actor.userId ? ctx.actor.name : parsed.data.outgoingWorkerName,
          incomingWorkerName: boundShift?.incomingEmployeeName ?? null,
          shiftId: boundShift?.id ?? null,
          outgoingEmployeeId: boundShift?.outgoingEmployeeId ?? ctx.actor.userId ?? null,
          incomingEmployeeId: boundShift?.incomingEmployeeId ?? null,
          supervisorId: boundShift?.supervisorId ?? null,
          demoSessionId: isDemo ? ctx.actor.demoNamespace ?? null : null,
          language: parsed.data.language,
          isDemo,
          instructions: parsed.data.instructions.map((inst) => ({
            machineId: inst.machineId,
            workArea: inst.workArea || parsed.data.facilityArea,
            operationalIssue: inst.operationalIssue,
            severity: inst.severity,
            responsibleTeam: inst.responsibleTeam,
            pendingAction: inst.pendingAction,
            criticalRestriction: inst.criticalRestriction,
            originalTranscript: inst.originalTranscript || inst.operationalIssue,
            confirmedSummary: inst.confirmedSummary || `${inst.machineId}: ${inst.criticalRestriction}`,
            language: parsed.data.language,
            processingEngine: 'gemini_ai',
            inputSource: SpeechProviderId.GEMINI_LIVE,
            evidenceIds: inst.evidenceIds,
          })),
        });

        handoverIdForAudit = created.handover.id;
        const response = {
          ok: true,
          handoverId: created.handover.id,
          duplicatePrevented: created.duplicatePrevented,
          instructionCount: created.handover.instructions.length,
          status: created.handover.status,
          instructionIds: created.handover.instructions.map((i) => ({ id: i.id, machineId: i.machineId })),
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: handoverIdForAudit,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      case 'evaluate_understanding': {
        const parsed = EvaluateUnderstandingArgsSchema.safeParse(ctx.args);
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }
        handoverIdForAudit = parsed.data.handoverId;
        const handover = ctx.db.getHandoverById(parsed.data.handoverId);
        if (!handover) {
          return recordRuntimeError(ctx, callId, startedAt, handoverIdForAudit, 'Handover not found.');
        }
        if (ctx.actor.userId) {
          if (!canActorAccessHandover(ctx.db, ctx.actor, handover)) {
            ctx.db.recordUnauthorizedRejection({
              handoverId: handover.id,
              actorRole: normalizeUserRole(ctx.actor.role),
              actorName: ctx.actor.name,
              attemptedAction: 'TOOL evaluate_understanding',
              reason: 'Unauthorized actor attempted understanding verification on unassigned handover or cross-workspace.',
            });
            return recordValidationError(
              ctx,
              callId,
              startedAt,
              'Forbidden: you are not assigned to verify this shift handover.'
            );
          }
          if (
            normalizeUserRole(ctx.actor.role) === UserRole.EMPLOYEE &&
            handover.outgoingEmployeeId === ctx.actor.userId &&
            handover.incomingEmployeeId &&
            handover.incomingEmployeeId !== ctx.actor.userId
          ) {
            ctx.db.recordUnauthorizedRejection({
              handoverId: handover.id,
              actorRole: UserRole.EMPLOYEE,
              actorName: ctx.actor.name,
              attemptedAction: 'TOOL evaluate_understanding',
              reason: 'Outgoing employee attempted self-verification via function-calling tool.',
            });
            return recordValidationError(
              ctx,
              callId,
              startedAt,
              'Forbidden: outgoing employees cannot complete incoming understanding verification.'
            );
          }
        }
        const inst = handover.instructions.find((i) => i.id === parsed.data.instructionId);
        if (!inst) {
          return recordRuntimeError(ctx, callId, startedAt, handoverIdForAudit, 'Instruction not found.');
        }

        const evalRes = evaluateVhipResponseDeterministic({
          instruction: inst,
          workerResponse: parsed.data.workerResponse,
        });

        const persisted = ctx.db.recordVerificationAttempt({
          handoverId: parsed.data.handoverId,
          instructionId: parsed.data.instructionId,
          workerName: ctx.actor.userId ? ctx.actor.name : parsed.data.workerName,
          questionText: inst.verificationQuestion,
          workerResponse: parsed.data.workerResponse,
          language: parsed.data.language,
          inputSource: parsed.data.inputSource,
          outcome: evalRes.outcome,
          evaluationEngine: evalRes.evaluationEngine,
          rationale: evalRes.rationale,
          followUpPrompt: evalRes.followUpPrompt,
          shouldEscalate: evalRes.shouldEscalate,
          countsAsComprehensionAttempt: evalRes.countsAsComprehensionAttempt,
        });

        const response = {
          ok: true,
          outcome: persisted.attempt.outcome,
          rationale: persisted.attempt.rationale,
          followUpPrompt: persisted.attempt.followUpPrompt,
          escalated: Boolean(persisted.escalation),
          escalationId: persisted.escalation?.id ?? null,
          handoverStatus: persisted.handover.status,
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: handoverIdForAudit,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      case 'request_supervisor_review': {
        const parsed = RequestSupervisorReviewArgsSchema.safeParse(ctx.args);
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }
        handoverIdForAudit = parsed.data.handoverId;
        if (ctx.actor.userId) {
          const targetHandover = ctx.db.getHandoverById(parsed.data.handoverId);
          if (!targetHandover) {
            return recordRuntimeError(ctx, callId, startedAt, handoverIdForAudit, 'Handover not found.');
          }
          if (!canActorAccessHandover(ctx.db, ctx.actor, targetHandover)) {
            ctx.db.recordUnauthorizedRejection({
              handoverId: targetHandover.id,
              actorRole: normalizeUserRole(ctx.actor.role),
              actorName: ctx.actor.name,
              attemptedAction: 'TOOL request_supervisor_review',
              reason: 'Unauthorized actor attempted escalation on unassigned handover or cross-workspace.',
            });
            return recordValidationError(
              ctx,
              callId,
              startedAt,
              'Forbidden: you are not authorized to request supervisor review on this shift handover.'
            );
          }
        }
        const created = ctx.db.createEscalationIdempotent({
          handoverId: parsed.data.handoverId,
          instructionId: parsed.data.instructionId,
          reason: parsed.data.reason,
          evidenceIds: parsed.data.evidenceIds,
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
        });

        const response = {
          ok: true,
          escalationId: created.escalation.id,
          duplicatePrevented: created.duplicatePrevented,
          status: created.escalation.status,
          assignedRole: created.escalation.assignedRole,
          humanApprovalRequired: true,
          message: created.duplicatePrevented
            ? 'An open supervisor review request already exists for this instruction.'
            : 'Escalation created for authorized supervisor review. AI cannot self-approve.',
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: handoverIdForAudit,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      case 'propose_responsibility_transfer': {
        const parsed = ProposeTransferArgsSchema.safeParse(ctx.args);
        if (!parsed.success) {
          return recordValidationError(ctx, callId, startedAt, parsed.error.issues[0]?.message || 'Invalid arguments');
        }
        handoverIdForAudit = parsed.data.handoverId;
        if (ctx.actor.userId) {
          const targetHandover = ctx.db.getHandoverById(parsed.data.handoverId);
          if (!targetHandover) {
            return recordRuntimeError(ctx, callId, startedAt, handoverIdForAudit, 'Handover not found.');
          }
          if (!canActorAccessHandover(ctx.db, ctx.actor, targetHandover)) {
            ctx.db.recordUnauthorizedRejection({
              handoverId: targetHandover.id,
              actorRole: normalizeUserRole(ctx.actor.role),
              actorName: ctx.actor.name,
              attemptedAction: 'TOOL propose_responsibility_transfer',
              reason: 'Unauthorized actor attempted transfer proposal on unassigned handover or cross-workspace.',
            });
            return recordValidationError(
              ctx,
              callId,
              startedAt,
              'Forbidden: you are not authorized to propose transfer for this shift handover.'
            );
          }
        }
        const proposed = ctx.db.proposeResponsibilityTransfer({
          handoverId: parsed.data.handoverId,
          incomingWorkerName: parsed.data.incomingWorkerName,
          proposedBy: ctx.actor.name,
          proposedByRole: ctx.actor.role,
          summary: parsed.data.summary,
        });

        const response = {
          ok: true,
          transferId: proposed.transfer.id,
          duplicatePrevented: proposed.duplicatePrevented,
          status: proposed.transfer.status,
          canComplete: proposed.gate.canComplete,
          unresolvedConditions: proposed.gate.unresolvedCriticalConditions,
          humanApprovalRequired: true,
          message: proposed.gate.canComplete
            ? 'Responsibility transfer proposed and awaiting authorized supervisor sign-off.'
            : 'Responsibility transfer is blocked by unresolved critical obligations or unverified instructions.',
        };
        const executionRecord = ctx.db.recordToolExecution({
          handoverId: handoverIdForAudit,
          toolName: ctx.name,
          callId,
          args: parsed.data,
          result: response,
          status: 'succeeded',
          actorName: ctx.actor.name,
          actorRole: ctx.actor.role,
          latencyMs: Date.now() - startedAt,
          ...execWorkspaceMeta,
        });
        return { ok: true, toolName: ctx.name, callId, response, executionRecord };
      }

      default: {
        return recordValidationError(ctx, callId, startedAt, `Unknown tool '${ctx.name}'.`);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected tool execution error.';
    return recordRuntimeError(ctx, callId, startedAt, handoverIdForAudit, message);
  }
}

function recordValidationError(
  ctx: ExecuteToolContext,
  callId: string,
  startedAt: number,
  message: string
): ExecuteToolResult {
  const response = { ok: false, error: `Validation failed: ${message}` };
  const executionRecord = ctx.db.recordToolExecution({
    handoverId: null,
    toolName: ctx.name,
    callId,
    args: ctx.args,
    result: response,
    status: 'rejected',
    actorName: ctx.actor.name,
    actorRole: ctx.actor.role,
    latencyMs: Date.now() - startedAt,
    isDemo: Boolean(ctx.actor.isDemo),
    demoNamespace: ctx.actor.demoNamespace ?? null,
  });
  return { ok: false, toolName: ctx.name, callId, response, executionRecord };
}

function recordRuntimeError(
  ctx: ExecuteToolContext,
  callId: string,
  startedAt: number,
  handoverId: string | null,
  message: string
): ExecuteToolResult {
  const response = { ok: false, error: message };
  const executionRecord = ctx.db.recordToolExecution({
    handoverId,
    toolName: ctx.name,
    callId,
    args: ctx.args,
    result: response,
    status: 'error',
    actorName: ctx.actor.name,
    actorRole: ctx.actor.role,
    latencyMs: Date.now() - startedAt,
    isDemo: Boolean(ctx.actor.isDemo),
    demoNamespace: ctx.actor.demoNamespace ?? null,
  });
  return { ok: false, toolName: ctx.name, callId, response, executionRecord };
}

/**
 * Helper to ensure unauthorized callers cannot bypass role checks via tool names.
 */
export function isSupervisorOnlyAction(role: UserRole): boolean {
  return role === UserRole.SUPERVISOR;
}
