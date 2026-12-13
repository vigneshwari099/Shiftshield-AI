import { Router } from 'express';
import { z } from 'zod';
import {
  AuthSessionUser,
  CanonicalRole,
  EnterpriseKnowledgeSourceType,
  HandoverRecord,
  normalizeUserRole,
  OperatingMode,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
  UserRole,
  VerificationOutcome,
} from '../../src/shared/types';
import { runLocalRuleExtraction } from '../../src/shared/localExtractor';
import {
  evaluateCriticalBlockingGate,
  evaluateVhipResponseDeterministic,
  generateVerificationQuestion,
  MAX_COMPREHENSION_ATTEMPTS,
} from '../../src/shared/vhipEngine';
import { summarizeBenchmarks } from '../../src/shared/roiCalculator';
import {
  extractInstructionWithGemini,
  evaluateVhipSemanticallyWithGemini,
  getAiProviderStatus,
  getGeminiLiveStatus,
  translateBriefingWithGemini,
} from '../ai/geminiProvider';
import {
  revokeLiveConnectionsForSession,
  revokeLiveConnectionsForUser,
} from '../ai/geminiLiveGateway';
import { executeShiftShieldTool, SHIFTSHIELD_TOOL_DECLARATIONS } from '../ai/geminiTools';
import {
  AuthenticatedRequest,
  canActorAccessHandover,
  clearSessionCookie,
  createPersistedSession,
  createRateLimiter,
  createRequireAuthMiddleware,
  createRequireRoleMiddleware,
  DEMO_MAX_AI_REQUESTS,
  extractRequestToken,
  hashPassword,
  isProductionMode,
  isSafeOriginForCookieMutation,
  setSessionCookie,
  verifyActiveSession,
  verifyPassword,
} from '../auth/authService';
import { getEnvironmentValidationReport } from '../config/envDiagnostics';
import type { ShiftShieldDatabase } from '../db';
import {
  ConfigurableEnterpriseKnowledgeAdapter,
  EnterpriseKnowledgeProvider,
  sanitizeUntrustedRecordText,
} from '../knowledge/enterpriseRepository';
import { reconcileClaimAgainstEnterpriseKnowledge } from '../knowledge/reconciliationEngine';

const LoginSchema = z.object({
  identifier: z.string().trim().min(2).max(160),
  password: z.string().min(1).max(200),
});

const SetupAdminSchema = z.object({
  employeeId: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'Employee ID may only contain letters, numbers, hyphens, and underscores.')
    .default('EMP-ADM-001'),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
  department: z.string().trim().min(2).max(120).optional().default('Operations Administration'),
  productionLine: z.string().trim().min(2).max(120).optional().default('Plant Unit 2'),
});

const DemoSessionSchema = z.object({
  workerId: z.enum(['worker-out-01', 'worker-in-01', 'worker-sup-01', 'worker-admin-01']),
  demoNamespace: z.string().trim().max(64).optional(),
});

const CanonicalRoleSchema = z.enum([UserRole.EMPLOYEE, UserRole.SUPERVISOR, UserRole.ADMIN]);

const CreateEmployeeSchema = z.object({
  employeeId: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'Employee ID may only contain letters, numbers, hyphens, and underscores.'),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
  role: CanonicalRoleSchema,
  department: z.string().trim().min(2).max(120),
  productionLine: z.string().trim().min(2).max(120),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

const UpdateEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(160).optional(),
  role: CanonicalRoleSchema.optional(),
  department: z.string().trim().min(2).max(120).optional(),
  productionLine: z.string().trim().min(2).max(120).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200).optional(),
});

const ShiftStatusSchema = z.enum(['scheduled', 'active', 'handover_in_progress', 'completed']);

const CreateShiftSchema = z.object({
  shiftName: z.string().trim().min(2).max(120),
  department: z.string().trim().min(2).max(120),
  productionLine: z.string().trim().min(2).max(120),
  startTime: z.string().trim().min(3).max(40),
  endTime: z.string().trim().min(3).max(40),
  outgoingEmployeeId: z.string().trim().max(80).nullable().optional(),
  incomingEmployeeId: z.string().trim().max(80).nullable().optional(),
  supervisorId: z.string().trim().max(80).nullable().optional(),
  status: ShiftStatusSchema.optional().default('active'),
});

const UpdateShiftSchema = CreateShiftSchema.partial();

const KnowledgeStatusSchema = z.enum([
  'open',
  'on_hold',
  'pending_clearance',
  'blocked',
  'active',
  'closed',
]);

const CreateKnowledgeRecordSchema = z.object({
  id: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'Document ID may only contain letters, numbers, hyphens, and underscores.'),
  sourceType: z.nativeEnum(EnterpriseKnowledgeSourceType),
  title: z.string().trim().min(3).max(200),
  assetId: z.string().trim().max(120).nullable().optional(),
  batchId: z.string().trim().max(120).nullable().optional(),
  department: z.string().trim().min(2).max(120),
  status: KnowledgeStatusSchema.default('active'),
  priority: z.nativeEnum(SeverityLevel).default(SeverityLevel.HIGH),
  summary: z.string().trim().min(5).max(800),
  details: z.string().trim().min(5).max(3000),
  applicableRestrictions: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
  requiredClearance: z.string().trim().max(300).nullable().optional(),
  ownerTeam: z.string().trim().min(2).max(120),
  sourceVersion: z.string().trim().max(80).optional(),
});

const UpdateKnowledgeRecordSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  status: KnowledgeStatusSchema.optional(),
  priority: z.nativeEnum(SeverityLevel).optional(),
  summary: z.string().trim().min(5).max(800).optional(),
  details: z.string().trim().min(5).max(3000).optional(),
  applicableRestrictions: z.array(z.string().trim().min(1).max(300)).max(12).optional(),
  requiredClearance: z.string().trim().max(300).nullable().optional(),
  ownerTeam: z.string().trim().min(2).max(120).optional(),
});

const ExtractRequestSchema = z.object({
  transcript: z.string().min(1).max(3000),
  language: z.nativeEnum(SupportedLanguage),
  inputSource: z.nativeEnum(SpeechProviderId).default(SpeechProviderId.MANUAL),
  preferAi: z.boolean().default(true),
  existingDraft: z.any().nullable().optional(),
  awaitingConfirmation: z.boolean().optional().default(false),
  confirmedStage: z.boolean().optional().default(false),
});

const TranslateRequestSchema = z.object({
  text: z.string().min(1).max(4000),
  targetLanguage: z.nativeEnum(SupportedLanguage),
});

const ReconcileClaimSchema = z.object({
  claimText: z.string().trim().min(2).max(2000),
  handoverId: z.string().trim().max(80).optional(),
  department: z.string().trim().max(120).optional(),
});

const ToolExecuteSchema = z.object({
  toolName: z.string().trim().min(2).max(80),
  args: z.record(z.string(), z.unknown()).default({}),
  callId: z.string().trim().max(80).optional(),
});

const CreateHandoverSchema = z.object({
  clientRequestId: z.string().min(4).max(128),
  shiftId: z.string().trim().max(80).nullable().optional(),
  shiftLabel: z.string().min(1).max(120).optional(),
  facilityArea: z.string().min(1).max(160).optional(),
  outgoingWorkerName: z.string().min(1).max(120).optional(),
  incomingWorkerName: z.string().max(120).nullable().optional(),
  language: z.nativeEnum(SupportedLanguage),
  isSample: z.boolean().optional().default(false),
  isDemo: z.boolean().optional(),
  instructions: z
    .array(
      z.object({
        machineId: z.string().min(1).max(80),
        workArea: z.string().max(120).default('General Floor'),
        operationalIssue: z.string().min(1).max(500),
        severity: z.nativeEnum(SeverityLevel),
        responsibleTeam: z.string().max(120).default('Maintenance Team'),
        pendingAction: z.string().max(500).default('Pending shift follow-up'),
        criticalRestriction: z.string().min(1).max(500),
        originalTranscript: z.string().min(1).max(3000),
        confirmedSummary: z.string().min(1).max(1000),
        language: z.nativeEnum(SupportedLanguage),
        processingEngine: z.enum(['gemini_ai', 'local_rule_engine', 'sample_data']),
        inputSource: z.nativeEnum(SpeechProviderId),
        evidenceIds: z.array(z.string().max(40)).max(12).optional().default([]),
      })
    )
    .min(1)
    .max(20),
});

const VerifyRequestSchema = z.object({
  workerName: z.string().min(1).max(120).optional(),
  workerResponse: z.string().max(2000),
  language: z.nativeEnum(SupportedLanguage),
  inputSource: z.nativeEnum(SpeechProviderId),
  isRecognitionFailure: z.boolean().optional().default(false),
  preferAiSemantic: z.boolean().optional().default(true),
});

const SupervisorReviewSchema = z.object({
  instructionId: z.string().min(1).max(80).optional(),
  supervisorName: z.string().min(1).max(120).optional(),
  action: z.enum(['add_note', 'request_reverification', 'manual_acknowledge']),
  note: z.string().min(2).max(1000),
});

const ProposeTransferSchema = z.object({
  incomingWorkerName: z.string().trim().min(1).max(120).optional(),
  summary: z.string().trim().max(600).optional(),
});

const ApproveTransferSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  supervisorNote: z.string().trim().min(2).max(1000),
});

const BenchmarkRunSchema = z.object({
  mode: z.enum(['manual_baseline', 'ai_assisted']),
  scenarioLabel: z.string().trim().min(2).max(160),
  handoverDurationMinutes: z.number().min(0.1).max(240),
  obligationsExpected: z.number().int().min(0).max(100),
  obligationsDiscovered: z.number().int().min(0).max(100),
  contradictionsExpected: z.number().int().min(0).max(100),
  contradictionsCaught: z.number().int().min(0).max(100),
  comprehensionVerifiedCount: z.number().int().min(0).max(100),
  comprehensionTotalCount: z.number().int().min(0).max(100),
  interruptionLatencyMs: z.number().min(0).max(30000).nullable().optional().default(null),
  voiceResponseLatencyMs: z.number().min(0).max(30000).nullable().optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

function canUserAccessHandover(
  db: ShiftShieldDatabase,
  user: AuthSessionUser,
  handover: HandoverRecord
): boolean {
  return canActorAccessHandover(db, user, handover);
}

export function createApiRouter(
  db: ShiftShieldDatabase,
  startedAtMs: number,
  knowledgeProviderArg?: EnterpriseKnowledgeProvider
): Router {
  const router = Router();
  const knowledgeProvider = knowledgeProviderArg ?? new ConfigurableEnterpriseKnowledgeAdapter(db);
  const requireAuth = createRequireAuthMiddleware(db);
  const requireSupervisor = createRequireRoleMiddleware(db, [UserRole.SUPERVISOR]);
  const requireAdmin = createRequireRoleMiddleware(db, [UserRole.ADMIN]);
  const requireLiveAdmin = createRequireRoleMiddleware(db, [UserRole.ADMIN], { disallowDemo: true });
  const writeRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 180, keyPrefix: 'write' });
  const loginRateLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 15, keyPrefix: 'login' });

  const enforceDemoAiCap = (req: AuthenticatedRequest, res: import('express').Response): boolean => {
    const user = req.authUser;
    if (!user || !user.isDemo || !user.sessionId) return true;
    const usage = db.incrementSessionAiUsage(user.sessionId, DEMO_MAX_AI_REQUESTS);
    if (!usage.allowed) {
      res.status(429).json({
        error: 'Demo Workspace AI usage limit reached for this session. Start a new demo session or sign in.',
      });
      return false;
    }
    return true;
  };

  // =========================================================================
  // Public Health & Auth Status (Zero Secrets, Zero Live PII)
  // =========================================================================

  router.get('/health', (_req, res) => {
    const dbConnected = db.isConnected();
    const aiProvider = getAiProviderStatus();
    const geminiLive = getGeminiLiveStatus();
    const enterpriseKnowledge = knowledgeProvider.getAdapterStatus();
    const handoverCount = dbConnected ? db.getHandoverCount() : 0;

    res.status(dbConnected ? 200 : 503).json({
      status: dbConnected ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      database: {
        connected: dbConnected,
        path: db.dbPath === ':memory:' ? ':memory:' : 'SQLite persistent storage',
        handoverCount,
        persistenceNotice:
          'Local SQLite WAL persistence is active. Stateless container platforms (such as Cloud Run) use ephemeral local storage unless backed by persistent volumes or managed Cloud SQL / Firestore.',
      },
      aiProvider,
      geminiLive,
      enterpriseKnowledge,
      envValidation: getEnvironmentValidationReport(),
      defaultOperatingMode: aiProvider.configured ? OperatingMode.AI_ENHANCED : OperatingMode.KEY_FREE,
    });
  });

  // Public list of synthetic demo personas only (never exposes live employees)
  router.get('/workers', (_req, res) => {
    try {
      res.json({
        workers: db.getDemoWorkers(),
        prototypeNotice:
          'Synthetic reviewer demo personas for the isolated Demo Workspace. Live accounts require credential login.',
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load demo personas.', detail: String(err) });
    }
  });

  // =========================================================================
  // Genuine Authentication, One-Time Admin Setup, Logout & Isolated Demo Sessions
  // =========================================================================

  router.get('/auth/status', (req, res) => {
    const { token } = extractRequestToken(req);
    const session = verifyActiveSession(db, token);
    const assignedShifts = session
      ? db.getAssignedShiftsForUser(session.userId, normalizeUserRole(session.role), Boolean(session.isDemo))
      : [];

    res.json({
      authenticated: Boolean(session),
      // Public unauthenticated admin initialization is strictly disabled in production
      adminSetupRequired: isProductionMode() ? false : !db.hasLiveAdmin(),
      demoEnabled: true,
      session: session ?? null,
      assignedShifts,
    });
  });

  router.post('/auth/setup-admin', loginRateLimiter, (req, res) => {
    if (isProductionMode()) {
      db.recordUnauthorizedRejection({
        handoverId: null,
        actorRole: 'unauthenticated',
        actorName: 'Public Caller',
        attemptedAction: 'POST /api/auth/setup-admin',
        reason: 'Public administrator initialization is strictly disabled in production.',
      });
      res.status(403).json({
        error:
          'Public administrator initialization is disabled in production. Configure ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD server-side.',
      });
      return;
    }

    if (db.hasLiveAdmin()) {
      res.status(409).json({
        error: 'Live Administrator account has already been initialized. Sign in using your credentials.',
      });
      return;
    }

    const parsed = SetupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid administrator setup payload.', issues: parsed.error.issues });
      return;
    }

    try {
      const passwordHash = hashPassword(parsed.data.password);
      const created = db.createInitialLiveAdmin({
        employeeId: parsed.data.employeeId,
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        department: parsed.data.department,
        productionLine: parsed.data.productionLine,
      });

      const { token, session, ttlMs } = createPersistedSession(db, {
        userId: created.id,
        employeeId: created.employeeId,
        email: created.email,
        name: created.name,
        role: created.role,
        badgeCode: created.employeeId,
        department: created.department,
        productionLine: created.productionLine,
        shiftLabel: 'Administrator Control',
        facilityArea: created.productionLine,
        isDemo: false,
      });

      setSessionCookie(req, res, token, ttlMs);
      res.status(201).json({
        token,
        session,
        assignedShifts: db.getAssignedShiftsForUser(created.id, created.role, false),
        message: 'Live Administrator account initialized.',
      });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Failed to initialize Administrator.' });
    }
  });

  router.post('/auth/login', loginRateLimiter, (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Employee ID/email and password are required.' });
      return;
    }

    const user = db.findUserForLogin(parsed.data.identifier);
    if (!user || user.status !== 'active' || !verifyPassword(parsed.data.password, user.passwordHash)) {
      db.recordUnauthorizedRejection({
        handoverId: null,
        actorRole: 'unauthenticated',
        actorName: parsed.data.identifier.slice(0, 60),
        attemptedAction: 'POST /api/auth/login',
        reason: 'Invalid employee credentials or inactive account.',
      });
      res.status(401).json({ error: 'Invalid employee ID, email, or password.' });
      return;
    }

    const assignedShifts = db.getAssignedShiftsForUser(user.id, user.role, false);
    const activeShift = assignedShifts[0] ?? null;

    const { token, session, ttlMs } = createPersistedSession(db, {
      userId: user.id,
      employeeId: user.employeeId,
      email: user.email,
      name: user.name,
      role: user.role,
      badgeCode: user.employeeId,
      department: user.department,
      productionLine: user.productionLine,
      shiftLabel: activeShift ? `${activeShift.shiftName} (${activeShift.startTime}-${activeShift.endTime})` : user.department,
      facilityArea: activeShift ? activeShift.productionLine : user.productionLine,
      isDemo: false,
    });

    setSessionCookie(req, res, token, ttlMs);
    res.json({
      token,
      session,
      assignedShifts,
    });
  });

  const handleDemoSessionCreate = (req: AuthenticatedRequest, res: import('express').Response) => {
    const parsed = DemoSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid demo persona selection.', issues: parsed.error.issues });
      return;
    }

    const demoUser = db.getUserById(parsed.data.workerId);
    if (!demoUser || !demoUser.isDemo) {
      res.status(404).json({ error: 'Synthetic demo identity not found.' });
      return;
    }

    // Preserve reviewer namespace if switching between demo personas inside an active demo session
    const existingToken = extractRequestToken(req).token;
    const existingSession = verifyActiveSession(db, existingToken);
    const demoNamespace =
      parsed.data.demoNamespace ||
      (existingSession?.isDemo ? existingSession.demoNamespace : null) ||
      undefined;

    const assignedShifts = db.getAssignedShiftsForUser(demoUser.id, demoUser.role, true);
    const activeShift = assignedShifts[0] ?? null;
    const shiftLabel =
      parsed.data.workerId === 'worker-out-01'
        ? 'Shift A (06:00 - 14:00) · Outgoing'
        : parsed.data.workerId === 'worker-in-01'
          ? 'Shift B (14:00 - 22:00) · Incoming'
          : activeShift
            ? `${activeShift.shiftName}`
            : demoUser.department;

    const { token, session, ttlMs } = createPersistedSession(db, {
      userId: demoUser.id,
      employeeId: demoUser.employeeId,
      email: demoUser.email,
      name: demoUser.name,
      role: demoUser.role,
      badgeCode: demoUser.employeeId,
      department: demoUser.department,
      productionLine: demoUser.productionLine,
      shiftLabel,
      facilityArea: demoUser.productionLine,
      isDemo: true,
      demoNamespace,
    });

    setSessionCookie(req, res, token, ttlMs);
    res.json({
      token,
      session,
      assignedShifts,
      notice:
        'Isolated Demo Workspace session started. Demo sessions cannot access live operational data or live administrative actions.',
    });
  };

  router.post('/auth/demo-session', writeRateLimiter, handleDemoSessionCreate);
  // Backward-compatible alias strictly restricted to synthetic demo personas
  router.post('/auth/session', writeRateLimiter, handleDemoSessionCreate);

  router.post('/auth/logout', (req, res) => {
    const { token, source } = extractRequestToken(req);
    if (source === 'cookie' && !isSafeOriginForCookieMutation(req)) {
      res.status(403).json({
        error: 'Cross-site logout request rejected.',
      });
      return;
    }
    const session = verifyActiveSession(db, token);
    if (session?.sessionId) {
      db.revokeAuthSession(session.sessionId);
      revokeLiveConnectionsForSession(session.sessionId);
    }
    clearSessionCookie(req, res);
    res.json({ loggedOut: true });
  });

  router.get('/auth/session', (req, res) => {
    const { token } = extractRequestToken(req);
    const session = verifyActiveSession(db, token);
    if (!session) {
      res.status(401).json({ authenticated: false, session: null });
      return;
    }
    const assignedShifts = db.getAssignedShiftsForUser(
      session.userId,
      normalizeUserRole(session.role),
      Boolean(session.isDemo)
    );
    res.json({ authenticated: true, session, assignedShifts });
  });

  // =========================================================================
  // Authenticated Shift Assignments
  // =========================================================================

  router.get('/shifts/my', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const role = normalizeUserRole(user.role);
    const shifts = db.getAssignedShiftsForUser(user.userId, role, Boolean(user.isDemo));
    res.json({ shifts });
  });

  // =========================================================================
  // Administrator Employee & Shift Management (Server-Enforced ADMIN Role)
  // =========================================================================

  router.get('/admin/employees', requireAdmin, (req: AuthenticatedRequest, res) => {
    const admin = req.authUser!;
    res.json({ employees: db.listUsers(Boolean(admin.isDemo)) });
  });

  router.post('/admin/employees', writeRateLimiter, requireLiveAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = CreateEmployeeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid employee account payload.', issues: parsed.error.issues });
      return;
    }

    const admin = req.authUser!;
    try {
      const passwordHash = hashPassword(parsed.data.password);
      const employee = db.createUser(
        {
          employeeId: parsed.data.employeeId,
          name: parsed.data.name,
          email: parsed.data.email,
          passwordHash,
          role: parsed.data.role as CanonicalRole,
          department: parsed.data.department,
          productionLine: parsed.data.productionLine,
          status: parsed.data.status,
          isDemo: false,
        },
        admin.name
      );
      res.status(201).json({ employee, message: `Account ${employee.employeeId} created.` });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Failed to create employee.' });
    }
  });

  router.patch('/admin/employees/:id', writeRateLimiter, requireLiveAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = UpdateEmployeeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid employee update payload.', issues: parsed.error.issues });
      return;
    }

    const target = db.getUserById(req.params.id);
    if (!target || target.isDemo) {
      res.status(404).json({ error: 'Live employee account not found.' });
      return;
    }

    const admin = req.authUser!;
    if (target.id === admin.userId && parsed.data.status === 'inactive') {
      res.status(400).json({ error: 'Administrators cannot deactivate their own active account.' });
      return;
    }

    const updated = db.updateUser(
      target.id,
      {
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role as CanonicalRole | undefined,
        department: parsed.data.department,
        productionLine: parsed.data.productionLine,
        status: parsed.data.status,
        passwordHash: parsed.data.password ? hashPassword(parsed.data.password) : undefined,
      },
      admin.name
    );

    if (parsed.data.status === 'inactive') {
      revokeLiveConnectionsForUser(target.id);
    }

    res.json({ employee: updated, message: `Updated account ${target.employeeId}.` });
  });

  router.get('/admin/shifts', requireAdmin, (req: AuthenticatedRequest, res) => {
    const admin = req.authUser!;
    res.json({ shifts: db.listShifts({ isDemo: Boolean(admin.isDemo) }) });
  });

  router.post('/admin/shifts', writeRateLimiter, requireAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = CreateShiftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shift schedule payload.', issues: parsed.error.issues });
      return;
    }

    const admin = req.authUser!;
    const shift = db.createShift(
      {
        ...parsed.data,
        isDemo: Boolean(admin.isDemo),
      },
      admin.name
    );
    res.status(201).json({ shift, message: `Shift ${shift.id} created.` });
  });

  router.patch('/admin/shifts/:id', writeRateLimiter, requireAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = UpdateShiftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shift update payload.', issues: parsed.error.issues });
      return;
    }

    const admin = req.authUser!;
    const existing = db.getShiftById(req.params.id);
    if (!existing || existing.isDemo !== Boolean(admin.isDemo)) {
      res.status(404).json({ error: 'Shift not found in current workspace.' });
      return;
    }

    const updated = db.updateShift(existing.id, parsed.data, admin.name);
    res.json({ shift: updated, message: `Shift ${existing.id} updated.` });
  });

  router.delete('/admin/shifts/:id', writeRateLimiter, requireAdmin, (req: AuthenticatedRequest, res) => {
    const admin = req.authUser!;
    const existing = db.getShiftById(req.params.id);
    if (!existing || existing.isDemo !== Boolean(admin.isDemo)) {
      res.status(404).json({ error: 'Shift not found in current workspace.' });
      return;
    }
    db.deleteShift(existing.id, admin.name);
    res.json({ deleted: true, id: existing.id });
  });

  // =========================================================================
  // Enterprise Knowledge Repository & Proactive Reconciliation
  // =========================================================================

  router.get('/knowledge', requireAuth, async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const sourceType =
        typeof req.query.sourceType === 'string' && req.query.sourceType !== 'all'
          ? (req.query.sourceType as EnterpriseKnowledgeSourceType)
          : undefined;
      const department = typeof req.query.department === 'string' ? req.query.department : undefined;
      const assetId = typeof req.query.assetId === 'string' ? req.query.assetId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;

      const result = await knowledgeProvider.search({
        query: q,
        sourceType,
        department,
        assetId,
        status,
        limit: 50,
      });

      res.json({
        records: result.records,
        source: result.source,
        note: result.note,
        adapterStatus: knowledgeProvider.getAdapterStatus(),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to search enterprise knowledge.', detail: String(err) });
    }
  });

  router.get('/knowledge/pending', requireAuth, async (req, res) => {
    try {
      const department = typeof req.query.department === 'string' ? req.query.department : undefined;
      const result = await knowledgeProvider.getPendingObligations(department);
      res.json({
        obligations: result.records,
        source: result.source,
        note: result.note,
        adapterStatus: knowledgeProvider.getAdapterStatus(),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to retrieve pending obligations.', detail: String(err) });
    }
  });

  // Live Administrator-only Enterprise Knowledge CRUD (Demo sessions cannot alter live enterprise knowledge)
  router.post('/knowledge', writeRateLimiter, requireLiveAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = CreateKnowledgeRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid enterprise knowledge payload.', issues: parsed.error.issues });
      return;
    }

    const admin = req.authUser!;
    try {
      const created = db.createEnterpriseKnowledgeRecord(
        {
          ...parsed.data,
          summary: sanitizeUntrustedRecordText(parsed.data.summary),
          details: sanitizeUntrustedRecordText(parsed.data.details),
          applicableRestrictions: parsed.data.applicableRestrictions.map((r) => sanitizeUntrustedRecordText(r)),
        },
        admin.name
      );
      res.status(201).json({
        record: created,
        message: `Approved enterprise record ${created.id} created by ${admin.name}.`,
      });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Failed to create enterprise knowledge record.',
      });
    }
  });

  router.patch('/knowledge/:id', writeRateLimiter, requireLiveAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = UpdateKnowledgeRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid enterprise knowledge update payload.', issues: parsed.error.issues });
      return;
    }

    const admin = req.authUser!;
    const updated = db.updateEnterpriseKnowledgeRecord(
      req.params.id,
      {
        ...parsed.data,
        summary: parsed.data.summary ? sanitizeUntrustedRecordText(parsed.data.summary) : undefined,
        details: parsed.data.details ? sanitizeUntrustedRecordText(parsed.data.details) : undefined,
        applicableRestrictions: parsed.data.applicableRestrictions
          ? parsed.data.applicableRestrictions.map((r) => sanitizeUntrustedRecordText(r))
          : undefined,
      },
      admin.name
    );

    if (!updated) {
      res.status(404).json({ error: 'Enterprise knowledge record not found.' });
      return;
    }

    res.json({
      record: updated,
      message: `Updated enterprise record ${updated.id}.`,
    });
  });

  router.delete('/knowledge/:id', writeRateLimiter, requireLiveAdmin, (req: AuthenticatedRequest, res) => {
    const admin = req.authUser!;
    const result = db.deleteEnterpriseKnowledgeRecord(req.params.id, admin.name);
    if (!result.deleted) {
      res.status(result.reason?.includes('not found') ? 404 : 400).json({
        error: result.reason || 'Failed to delete enterprise record.',
      });
      return;
    }
    res.json({
      deleted: true,
      id: req.params.id,
      message: `Removed managed enterprise record ${req.params.id}.`,
    });
  });

  router.post('/knowledge/validate', writeRateLimiter, requireAdmin, async (_req, res) => {
    try {
      if (knowledgeProvider instanceof ConfigurableEnterpriseKnowledgeAdapter) {
        const report = await knowledgeProvider.validateConnectivity();
        res.json({
          report,
          adapterStatus: knowledgeProvider.getAdapterStatus(),
        });
        return;
      }
      res.json({
        report: {
          connected: false,
          providerLabel: knowledgeProvider.getAdapterStatus().providerLabel,
          errorDetail: 'Active provider does not support Discovery Engine validation.',
        },
        adapterStatus: knowledgeProvider.getAdapterStatus(),
      });
    } catch (err) {
      res.status(500).json({
        error: 'Discovery Engine validation failed unexpectedly.',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  });

  router.post('/knowledge/reconcile', writeRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!enforceDemoAiCap(req, res)) return;
    const parsed = ReconcileClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid claim reconciliation payload.', issues: parsed.error.issues });
      return;
    }

    const user = req.authUser!;
    try {
      const result = await reconcileClaimAgainstEnterpriseKnowledge({
        claimText: parsed.data.claimText,
        handoverId: parsed.data.handoverId,
        department: parsed.data.department,
        knowledgeProvider,
      });

      if (parsed.data.handoverId) {
        const handover = db.getHandoverById(parsed.data.handoverId);
        if (handover && canUserAccessHandover(db, user, handover)) {
          db.saveEvidenceFindings(parsed.data.handoverId, result.findings);
        }
      }

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: 'Failed to reconcile claim against enterprise knowledge.', detail: String(err) });
    }
  });

  // =========================================================================
  // Gemini Tool Schemas & Authenticated Real Backend Tool Execution
  // =========================================================================

  router.get('/tools/schemas', requireAuth, (_req, res) => {
    res.json({
      count: SHIFTSHIELD_TOOL_DECLARATIONS.length,
      tools: SHIFTSHIELD_TOOL_DECLARATIONS,
    });
  });

  router.get('/tools/executions', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const limit = Math.min(Math.max(Number(req.query.limit || 40), 1), 100);
    const handoverId = typeof req.query.handoverId === 'string' ? req.query.handoverId : undefined;
    if (handoverId) {
      const target = db.getHandoverById(handoverId);
      if (target && !canUserAccessHandover(db, user, target)) {
        res.status(403).json({ error: 'Forbidden: you are not authorized to view tool history for this handover.' });
        return;
      }
    }
    res.json({
      executions: db.listToolExecutions(limit, handoverId, {
        isDemo: Boolean(user.isDemo),
        demoNamespace: user.isDemo ? user.demoNamespace ?? null : null,
      }),
    });
  });

  router.post('/tools/execute', writeRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!enforceDemoAiCap(req, res)) return;
    const parsed = ToolExecuteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid tool execution payload.', issues: parsed.error.issues });
      return;
    }

    const actor = req.authUser!;
    const result = await executeShiftShieldTool({
      callId: parsed.data.callId,
      name: parsed.data.toolName,
      args: parsed.data.args,
      db,
      knowledgeProvider,
      actor: {
        userId: actor.userId,
        name: actor.name,
        role: actor.role,
        isDemo: actor.isDemo,
        demoNamespace: actor.demoNamespace ?? undefined,
      },
    });

    res.status(result.ok ? 200 : 400).json(result);
  });

  // =========================================================================
  // Structured Extraction & Translation (Manual Text Fallback Support)
  // =========================================================================

  router.post('/ai/extract', writeRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!enforceDemoAiCap(req, res)) return;
    const parsed = ExtractRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid extraction request payload.', issues: parsed.error.issues });
      return;
    }

    const { transcript, language, inputSource, preferAi, existingDraft, awaitingConfirmation, confirmedStage } =
      parsed.data;

    const localResult = runLocalRuleExtraction(
      transcript,
      language,
      inputSource,
      existingDraft ?? null,
      awaitingConfirmation,
      confirmedStage
    );

    if (localResult.intent !== 'new_instruction') {
      res.json({
        ...localResult,
        aiUsed: false,
        providerStatus: 'Handled deterministically by local ShiftShield control/correction rules.',
      });
      return;
    }

    const aiStatus = getAiProviderStatus();
    if (preferAi && aiStatus.configured) {
      const geminiOut = await extractInstructionWithGemini({
        transcript,
        language,
        inputSource,
        existingDraft: existingDraft ?? null,
      });

      if (!('error' in geminiOut)) {
        res.json({
          intent: 'new_instruction',
          draft: geminiOut.draft,
          aiUsed: true,
          providerStatus: geminiOut.providerStatus,
          ruleNotes: ['Structured extraction completed via server-side Gemini AI with Zod validation.'],
        });
        return;
      }

      res.json({
        ...localResult,
        aiUsed: false,
        providerStatus: `Gemini AI unavailable (${geminiOut.error}). Fell back to deterministic local rule engine.`,
      });
      return;
    }

    res.json({
      ...localResult,
      aiUsed: false,
      providerStatus: aiStatus.configured
        ? 'Deterministic local rule engine selected.'
        : aiStatus.statusMessage,
    });
  });

  router.post('/ai/translate', writeRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!enforceDemoAiCap(req, res)) return;
    const parsed = TranslateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid translation request.', issues: parsed.error.issues });
      return;
    }

    const result = await translateBriefingWithGemini(parsed.data);
    if (result.translated) {
      res.json({
        translated: true,
        translatedText: result.translatedText,
        targetLanguage: parsed.data.targetLanguage,
        providerStatus: 'Translated via server-side Gemini AI.',
      });
    } else {
      res.json({
        translated: false,
        translatedText: parsed.data.text,
        targetLanguage: parsed.data.targetLanguage,
        providerStatus: result.error,
      });
    }
  });

  // =========================================================================
  // Handovers, V-HIP Verification, Transfers & Authorized Supervisor Review
  // =========================================================================

  router.get('/handovers', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const role = normalizeUserRole(user.role);
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const language = typeof req.query.language === 'string' ? req.query.language : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const includeSample = req.query.includeSample !== 'false';

      // Workspace isolation is strictly enforced server-side from the authenticated session
      const workspace: 'live' | 'demo' = user.isDemo ? 'demo' : 'live';

      const handovers = db.listHandovers({
        status,
        language,
        search,
        includeSample,
        workspace,
        demoSessionId: user.isDemo ? user.demoNamespace ?? null : null,
        forEmployeeUserId: role === UserRole.EMPLOYEE ? user.userId : undefined,
        forSupervisorUserId: role === UserRole.SUPERVISOR ? user.userId : undefined,
      });
      res.json({ handovers });
    } catch (err) {
      res.status(500).json({ error: 'Failed to retrieve handovers from SQLite.', detail: String(err) });
    }
  });

  router.post('/handovers', writeRateLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = CreateHandoverSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid handover payload.', issues: parsed.error.issues });
      return;
    }

    const user = req.authUser!;
    const userIsDemo = Boolean(user.isDemo);

    // Resolve shift assignment from DB (never allow cross-workspace shift spoofing)
    let resolvedShift = parsed.data.shiftId ? db.getShiftById(parsed.data.shiftId) : null;
    if (resolvedShift && resolvedShift.isDemo !== userIsDemo) {
      res.status(403).json({ error: 'Assigned shift does not belong to your active workspace.' });
      return;
    }
    if (!resolvedShift) {
      const assigned = db.getAssignedShiftsForUser(user.userId, normalizeUserRole(user.role), userIsDemo);
      resolvedShift = assigned.find((s) => s.outgoingEmployeeId === user.userId) ?? assigned[0] ?? null;
    }

    try {
      const { handover, duplicatePrevented } = db.createHandover({
        clientRequestId: parsed.data.clientRequestId,
        shiftId: resolvedShift?.id ?? null,
        shiftLabel:
          parsed.data.shiftLabel ||
          (resolvedShift
            ? `${resolvedShift.shiftName} (${resolvedShift.startTime}-${resolvedShift.endTime})`
            : user.shiftLabel || 'Assigned Shift'),
        facilityArea:
          parsed.data.facilityArea ||
          resolvedShift?.productionLine ||
          user.productionLine ||
          user.facilityArea ||
          'Production Floor',
        outgoingEmployeeId: user.userId,
        outgoingWorkerName: user.name,
        incomingEmployeeId: resolvedShift?.incomingEmployeeId ?? null,
        incomingWorkerName: parsed.data.incomingWorkerName ?? resolvedShift?.incomingEmployeeName ?? null,
        supervisorId: resolvedShift?.supervisorId ?? null,
        demoSessionId: userIsDemo ? user.demoNamespace ?? null : null,
        language: parsed.data.language,
        isSample: parsed.data.isSample,
        isDemo: userIsDemo,
        instructions: parsed.data.instructions,
      });

      res.status(duplicatePrevented ? 200 : 201).json({
        handover,
        duplicatePrevented,
        message: duplicatePrevented
          ? 'Duplicate submission prevented; returning existing saved handover record.'
          : 'Handover confirmed and saved to persistent SQLite storage.',
      });
    } catch (err) {
      res.status(500).json({ error: 'Database write failed while saving handover.', detail: String(err) });
    }
  });

  router.get('/handovers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const handover = db.getHandoverById(req.params.id);
      if (!handover) {
        res.status(404).json({ error: 'Handover record not found.' });
        return;
      }
      if (!canUserAccessHandover(db, user, handover)) {
        db.recordUnauthorizedRejection({
          handoverId: handover.id,
          actorRole: normalizeUserRole(user.role),
          actorName: user.name,
          attemptedAction: `GET /api/handovers/${handover.id}`,
          reason: 'User is not assigned to this shift handover or attempted cross-workspace access.',
        });
        res.status(403).json({ error: 'Forbidden: you are not authorized to access this shift handover.' });
        return;
      }
      const blockingGate = evaluateCriticalBlockingGate(handover);
      res.json({ handover, blockingGate });
    } catch (err) {
      res.status(500).json({ error: 'Failed to retrieve handover details.', detail: String(err) });
    }
  });

  router.post(
    '/handovers/:id/instructions/:instructionId/verify',
    writeRateLimiter,
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!enforceDemoAiCap(req, res)) return;
      const parsed = VerifyRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid verification payload.', issues: parsed.error.issues });
        return;
      }

      const user = req.authUser!;
      const handover = db.getHandoverById(req.params.id);
      if (!handover) {
        res.status(404).json({ error: 'Handover record not found.' });
        return;
      }
      if (!canUserAccessHandover(db, user, handover)) {
        db.recordUnauthorizedRejection({
          handoverId: handover.id,
          actorRole: normalizeUserRole(user.role),
          actorName: user.name,
          attemptedAction: `POST /api/handovers/${handover.id}/verify`,
          reason: 'Unauthorized user attempted incoming verification on unassigned handover.',
        });
        res.status(403).json({ error: 'Forbidden: you are not assigned to verify this shift handover.' });
        return;
      }

      // Prevent outgoing employee from self-verifying incoming understanding when a distinct incoming employee is assigned
      if (
        normalizeUserRole(user.role) === UserRole.EMPLOYEE &&
        handover.outgoingEmployeeId === user.userId &&
        handover.incomingEmployeeId &&
        handover.incomingEmployeeId !== user.userId
      ) {
        db.recordUnauthorizedRejection({
          handoverId: handover.id,
          actorRole: UserRole.EMPLOYEE,
          actorName: user.name,
          attemptedAction: `POST /api/handovers/${handover.id}/verify`,
          reason: 'Outgoing employee attempted to complete incoming employee understanding verification.',
        });
        res.status(403).json({
          error:
            'Outgoing employees cannot complete incoming understanding verification. The assigned incoming employee must sign in to verify understanding.',
        });
        return;
      }

      const instruction = handover.instructions.find((i) => i.id === req.params.instructionId);
      if (!instruction) {
        res.status(404).json({ error: 'Instruction not found in this handover.' });
        return;
      }

      const { workerResponse, language, inputSource, isRecognitionFailure, preferAiSemantic } = parsed.data;
      const verifiedByName = user.name;

      let evalResult = evaluateVhipResponseDeterministic({
        instruction,
        workerResponse,
        isRecognitionFailure,
      });

      const aiStatus = getAiProviderStatus();
      if (
        preferAiSemantic &&
        aiStatus.configured &&
        !isRecognitionFailure &&
        evalResult.outcome === VerificationOutcome.AMBIGUOUS &&
        workerResponse.trim().split(/\s+/).length >= 3
      ) {
        const aiEval = await evaluateVhipSemanticallyWithGemini({
          machineId: instruction.machineId,
          criticalRestriction: instruction.criticalRestriction,
          question: instruction.verificationQuestion,
          workerResponse,
        });

        if (!('error' in aiEval)) {
          const nextCompAttempts =
            instruction.comprehensionAttempts + (aiEval.outcome === VerificationOutcome.CORRECT ? 0 : 1);
          const escalate =
            aiEval.outcome !== VerificationOutcome.CORRECT && nextCompAttempts >= MAX_COMPREHENSION_ATTEMPTS;

          evalResult = {
            outcome: escalate ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : aiEval.outcome,
            rationale: aiEval.rationale,
            followUpPrompt:
              aiEval.outcome === VerificationOutcome.CORRECT
                ? `Acknowledged. Understanding for ${instruction.machineId} is verified.`
                : escalate
                  ? `Comprehension remains unresolved after ${MAX_COMPREHENSION_ATTEMPTS} attempts. Flagged ${instruction.machineId} for supervisor review.`
                  : aiEval.outcome === VerificationOutcome.INCORRECT
                    ? `Not correct. Reminder: ${instruction.criticalRestriction}. Let us verify again: ${generateVerificationQuestion(instruction)}`
                    : `Please clarify specifically how you will handle ${instruction.machineId}. Reminder: ${instruction.criticalRestriction}`,
            shouldEscalate: escalate,
            countsAsComprehensionAttempt: aiEval.outcome !== VerificationOutcome.CORRECT,
            evaluationEngine: 'gemini_semantic_plus_vhip',
          };
        }
      }

      try {
        const saved = db.recordVerificationAttempt({
          handoverId: handover.id,
          instructionId: instruction.id,
          workerName: verifiedByName,
          questionText: instruction.verificationQuestion,
          workerResponse: workerResponse.trim() || '[NO SPEECH CAPTURED]',
          language,
          inputSource,
          outcome: evalResult.outcome,
          evaluationEngine: evalResult.evaluationEngine,
          rationale: evalResult.rationale,
          followUpPrompt: evalResult.followUpPrompt,
          shouldEscalate: evalResult.shouldEscalate,
          countsAsComprehensionAttempt: evalResult.countsAsComprehensionAttempt,
        });

        res.json({
          ...saved,
          evaluation: evalResult,
          blockingGate: evaluateCriticalBlockingGate(saved.handover),
        });
      } catch (err) {
        res.status(500).json({ error: 'Failed to record verification attempt.', detail: String(err) });
      }
    }
  );

  // Server-authorized Supervisor Review (MUST have SUPERVISOR role + workspace match)
  router.post(
    '/handovers/:id/supervisor/review',
    writeRateLimiter,
    requireSupervisor,
    (req: AuthenticatedRequest, res) => {
      const parsed = SupervisorReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid supervisor review payload.', issues: parsed.error.issues });
        return;
      }

      const supervisorUser = req.authUser!;
      const existing = db.getHandoverById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Handover not found.' });
        return;
      }
      if (!canUserAccessHandover(db, supervisorUser, existing)) {
        res.status(403).json({ error: 'Forbidden: supervisor is not assigned to this workspace or shift.' });
        return;
      }

      try {
        const updated = db.recordSupervisorReview({
          handoverId: req.params.id,
          instructionId: parsed.data.instructionId,
          supervisorName: supervisorUser.name,
          action: parsed.data.action,
          note: parsed.data.note,
        });
        res.json({
          handover: updated,
          blockingGate: evaluateCriticalBlockingGate(updated),
          message: `Authorized supervisor review recorded by ${supervisorUser.name} (${supervisorUser.badgeCode}).`,
        });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to record supervisor review.' });
      }
    }
  );

  // Propose Responsibility Transfer (authenticated assigned user)
  router.post(
    '/handovers/:id/transfer/propose',
    writeRateLimiter,
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const parsed = ProposeTransferSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid transfer proposal payload.', issues: parsed.error.issues });
        return;
      }

      const actor = req.authUser!;
      const existing = db.getHandoverById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Handover not found.' });
        return;
      }
      if (!canUserAccessHandover(db, actor, existing)) {
        res.status(403).json({ error: 'Forbidden: you are not assigned to this shift handover.' });
        return;
      }

      try {
        const result = db.proposeResponsibilityTransfer({
          handoverId: req.params.id,
          incomingWorkerName: parsed.data.incomingWorkerName || existing.incomingWorkerName || actor.name,
          proposedBy: actor.name,
          proposedByRole: actor.role,
          summary: parsed.data.summary,
        });
        res.status(result.duplicatePrevented ? 200 : 201).json(result);
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Handover not found.' });
      }
    }
  );

  // Approve / Reject Responsibility Transfer (STRICTLY SUPERVISOR role + Critical Blocking Gate)
  router.post(
    '/handovers/:id/transfer/approve',
    writeRateLimiter,
    requireSupervisor,
    (req: AuthenticatedRequest, res) => {
      const parsed = ApproveTransferSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid transfer approval payload.', issues: parsed.error.issues });
        return;
      }

      const supervisor = req.authUser!;
      const existing = db.getHandoverById(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Handover not found.' });
        return;
      }
      if (!canUserAccessHandover(db, supervisor, existing)) {
        res.status(403).json({ error: 'Forbidden: supervisor is not assigned to this handover or workspace.' });
        return;
      }
      if (existing.outgoingEmployeeId === supervisor.userId) {
        res.status(403).json({ error: 'Self-approval is prohibited. A separate authorized supervisor must approve.' });
        return;
      }

      try {
        const result = db.approveResponsibilityTransfer({
          handoverId: req.params.id,
          supervisorName: supervisor.name,
          supervisorNote: parsed.data.supervisorNote,
          decision: parsed.data.decision,
        });

        if (result.blocked) {
          res.status(409).json({
            error:
              'Responsibility transfer is blocked because one or more critical obligations or instructions remain unresolved.',
            unresolvedConditions: result.unresolvedConditions,
            handover: result.handover,
          });
          return;
        }

        res.json({
          ...result,
          message:
            parsed.data.decision === 'approve'
              ? `Shift responsibility transfer approved by ${supervisor.name}. Note: underlying maintenance and QA holds remain active in enterprise systems.`
              : `Shift responsibility transfer rejected by ${supervisor.name}.`,
        });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Handover not found.' });
      }
    }
  );

  router.get('/supervisor/summary', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const workspace: 'live' | 'demo' = user.isDemo ? 'demo' : 'live';
      res.json(db.getSupervisorSummary(workspace));
    } catch (err) {
      res.status(500).json({ error: 'Failed to load supervisor summary.', detail: String(err) });
    }
  });

  // =========================================================================
  // Isolated Reviewer Demo Mode (Strictly scoped to Demo sessions & is_demo = 1)
  // =========================================================================

  router.post('/demo/start', writeRateLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (!user.isDemo) {
      res.status(403).json({ error: 'Demo scenario initialization is only available inside Demo Workspace sessions.' });
      return;
    }
    try {
      const handover = db.startDemoScenario(user.demoNamespace ?? null);
      res.status(201).json({
        handover,
        blockingGate: evaluateCriticalBlockingGate(handover),
        message:
          'Isolated reviewer demo scenario initialized (MT-104, SOP-017, QA-102, DS-205, INC-008). Live operational records remain untouched.',
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to initialize demo workspace.', detail: String(err) });
    }
  });

  router.post('/demo/reset', writeRateLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (!user.isDemo) {
      res.status(403).json({ error: 'Demo reset is only available inside Demo Workspace sessions.' });
      return;
    }
    try {
      const resetResult = db.resetDemoWorkspace(user.demoNamespace ?? null);
      res.json({
        ...resetResult,
        message: `Reset ${resetResult.removedDemoHandovers} isolated demo record(s); preserved ${resetResult.preservedHistoricalHandovers} Live record(s).`,
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to reset demo workspace.', detail: String(err) });
    }
  });

  // =========================================================================
  // Baseline Metrics & Quantified ROI Benchmarks
  // =========================================================================

  router.get('/benchmarks', requireAuth, (_req, res) => {
    try {
      const runs = db.listBenchmarkRuns();
      const summary = summarizeBenchmarks(runs);
      res.json({ runs, summary });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load benchmark runs.', detail: String(err) });
    }
  });

  router.post('/benchmarks', writeRateLimiter, requireAuth, (req, res) => {
    const parsed = BenchmarkRunSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid benchmark run payload.', issues: parsed.error.issues });
      return;
    }

    try {
      const created = db.recordBenchmarkRun(parsed.data);
      const runs = db.listBenchmarkRuns();
      res.status(201).json({
        run: created,
        summary: summarizeBenchmarks(runs),
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to save benchmark run.', detail: String(err) });
    }
  });

  return router;
}
