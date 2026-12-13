import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AuditEventRecord,
  BenchmarkRunRecord,
  CanonicalRole,
  DemoWorker,
  EmployeeRecord,
  EnterpriseKnowledgeRecord,
  EnterpriseKnowledgeSourceType,
  EscalationRecord,
  EvidenceFindingRecord,
  EvidenceFindingStatus,
  HandoverInstructionRecord,
  HandoverRecord,
  HandoverStatus,
  HipLearningGapRecord,
  normalizeUserRole,
  ResponsibilityTransferRecord,
  SeverityLevel,
  ShiftRecord,
  SpeechProviderId,
  SupervisorSummary,
  SupportedLanguage,
  ToolExecutionRecord,
  UserRole,
  VerificationAttemptRecord,
  VerificationOutcome,
} from '../src/shared/types';
import {
  evaluateCriticalBlockingGate,
  generateVerificationQuestion,
  MAX_COMPREHENSION_ATTEMPTS,
} from '../src/shared/vhipEngine';
import {
  DEMO_NON_LOGINABLE_HASH,
  hashPassword,
  isProductionMode,
  isWeakOrPlaceholderSecret,
  MIN_PRODUCTION_BOOTSTRAP_PASSWORD_LENGTH,
} from './auth/authService';
import {
  LocalKnowledgeStore,
  SYNTHETIC_ENTERPRISE_RECORDS,
} from './knowledge/enterpriseRepository';

export interface CreateHandoverInput {
  clientRequestId: string;
  shiftId?: string | null;
  shiftLabel: string;
  facilityArea: string;
  outgoingEmployeeId?: string | null;
  outgoingWorkerName: string;
  incomingEmployeeId?: string | null;
  incomingWorkerName?: string | null;
  supervisorId?: string | null;
  demoSessionId?: string | null;
  language: SupportedLanguage;
  isSample?: boolean;
  isDemo?: boolean;
  instructions: Array<{
    machineId: string;
    workArea: string;
    operationalIssue: string;
    severity: SeverityLevel;
    responsibleTeam: string;
    pendingAction: string;
    criticalRestriction: string;
    originalTranscript: string;
    confirmedSummary: string;
    language: SupportedLanguage;
    processingEngine: 'gemini_ai' | 'local_rule_engine' | 'sample_data';
    inputSource: SpeechProviderId;
    evidenceIds?: string[];
  }>;
}

export interface RecordVerificationInput {
  handoverId: string;
  instructionId: string;
  workerName: string;
  questionText: string;
  workerResponse: string;
  language: SupportedLanguage;
  inputSource: SpeechProviderId;
  outcome: VerificationOutcome;
  evaluationEngine: 'deterministic_vhip' | 'gemini_semantic_plus_vhip' | 'supervisor_manual';
  rationale: string;
  followUpPrompt: string;
  shouldEscalate: boolean;
  countsAsComprehensionAttempt: boolean;
}

export interface SupervisorReviewInput {
  handoverId: string;
  instructionId?: string;
  supervisorName: string;
  action: 'add_note' | 'request_reverification' | 'manual_acknowledge';
  note: string;
}

export class ShiftShieldDatabase implements LocalKnowledgeStore {
  public readonly db: Database.Database;
  public readonly dbPath: string;

  constructor(dbFilePath?: string) {
    const explicitPath = dbFilePath?.trim();
    const envPath = process.env.DB_PATH?.trim();
    const resolvedPath =
      (explicitPath && explicitPath.length > 0 ? explicitPath : undefined) ??
      (envPath && envPath.length > 0 ? envPath : undefined) ??
      path.resolve(process.cwd(), 'data', 'shiftshield.db');
    this.dbPath = resolvedPath;

    if (resolvedPath !== ':memory:') {
      const dir = path.dirname(resolvedPath);
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new Database(resolvedPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
    this.seedDemoWorkers();
    this.seedDemoUsersAndShifts();
    this.bootstrapEnvAdminIfConfigured();
    this.seedEnterpriseKnowledge();
  }

  private hasColumn(table: string, column: string): boolean {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    return cols.some((c) => c.name === column);
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS demo_workers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        badge_code TEXT NOT NULL,
        shift_label TEXT NOT NULL,
        facility_area TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS handovers (
        id TEXT PRIMARY KEY,
        client_request_id TEXT NOT NULL UNIQUE,
        shift_label TEXT NOT NULL,
        facility_area TEXT NOT NULL,
        outgoing_worker_name TEXT NOT NULL,
        incoming_worker_name TEXT,
        language TEXT NOT NULL,
        status TEXT NOT NULL,
        is_sample INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS handover_instructions (
        id TEXT PRIMARY KEY,
        handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
        sequence_number INTEGER NOT NULL,
        machine_id TEXT NOT NULL,
        work_area TEXT NOT NULL,
        operational_issue TEXT NOT NULL,
        severity TEXT NOT NULL,
        responsible_team TEXT NOT NULL,
        pending_action TEXT NOT NULL,
        critical_restriction TEXT NOT NULL,
        original_transcript TEXT NOT NULL,
        confirmed_summary TEXT NOT NULL,
        language TEXT NOT NULL,
        processing_engine TEXT NOT NULL,
        input_source TEXT NOT NULL,
        verification_question TEXT NOT NULL,
        verification_status TEXT NOT NULL,
        comprehension_attempts INTEGER NOT NULL DEFAULT 0,
        recognition_failures INTEGER NOT NULL DEFAULT 0,
        acknowledged_by TEXT,
        acknowledged_at TEXT,
        evidence_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS verification_attempts (
        id TEXT PRIMARY KEY,
        handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
        instruction_id TEXT NOT NULL REFERENCES handover_instructions(id) ON DELETE CASCADE,
        worker_name TEXT NOT NULL,
        question_text TEXT NOT NULL,
        worker_response TEXT NOT NULL,
        language TEXT NOT NULL,
        input_source TEXT NOT NULL,
        outcome TEXT NOT NULL,
        evaluation_engine TEXT NOT NULL,
        rationale TEXT NOT NULL,
        follow_up_prompt TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS escalations (
        id TEXT PRIMARY KEY,
        handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
        instruction_id TEXT NOT NULL REFERENCES handover_instructions(id) ON DELETE CASCADE,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        supervisor_name TEXT,
        supervisor_note TEXT,
        evidence_ids_json TEXT NOT NULL DEFAULT '[]',
        assigned_role TEXT NOT NULL DEFAULT 'supervisor',
        resolved_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        handover_id TEXT,
        actor_role TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        event_type TEXT NOT NULL,
        summary TEXT NOT NULL,
        details_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS enterprise_knowledge (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        title TEXT NOT NULL,
        asset_id TEXT,
        batch_id TEXT,
        department TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        summary TEXT NOT NULL,
        details TEXT NOT NULL,
        applicable_restrictions_json TEXT NOT NULL DEFAULT '[]',
        required_clearance TEXT,
        owner_team TEXT NOT NULL,
        source_version TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        is_synthetic INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS evidence_findings (
        id TEXT PRIMARY KEY,
        handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
        claim_text TEXT NOT NULL,
        status TEXT NOT NULL,
        severity TEXT NOT NULL,
        summary TEXT NOT NULL,
        rationale TEXT NOT NULL,
        evidence_ids_json TEXT NOT NULL DEFAULT '[]',
        blocking INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tool_executions (
        id TEXT PRIMARY KEY,
        handover_id TEXT,
        tool_name TEXT NOT NULL,
        call_id TEXT NOT NULL,
        args_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        status TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        latency_ms INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS responsibility_transfers (
        id TEXT PRIMARY KEY,
        handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
        outgoing_worker_name TEXT NOT NULL,
        incoming_worker_name TEXT NOT NULL,
        status TEXT NOT NULL,
        unresolved_conditions_json TEXT NOT NULL DEFAULT '[]',
        summary TEXT NOT NULL,
        proposed_by TEXT NOT NULL,
        proposed_at TEXT NOT NULL,
        supervisor_name TEXT,
        supervisor_note TEXT,
        approved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS hip_learning_log (
        id TEXT PRIMARY KEY,
        handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
        machine_id TEXT NOT NULL,
        department TEXT NOT NULL,
        gap_category TEXT NOT NULL,
        description TEXT NOT NULL,
        occurrence_count INTEGER NOT NULL DEFAULT 1,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS benchmark_runs (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        scenario_label TEXT NOT NULL,
        handover_duration_minutes REAL NOT NULL,
        obligations_expected INTEGER NOT NULL,
        obligations_discovered INTEGER NOT NULL,
        contradictions_expected INTEGER NOT NULL,
        contradictions_caught INTEGER NOT NULL,
        comprehension_verified_count INTEGER NOT NULL,
        comprehension_total_count INTEGER NOT NULL,
        interruption_latency_ms REAL,
        voice_response_latency_ms REAL,
        notes TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        employee_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        department TEXT NOT NULL,
        production_line TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shifts (
        id TEXT PRIMARY KEY,
        shift_name TEXT NOT NULL,
        department TEXT NOT NULL,
        production_line TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        outgoing_employee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        incoming_employee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        supervisor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'active',
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        demo_namespace TEXT,
        ai_request_count INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS demo_namespace_usage (
        demo_namespace TEXT PRIMARY KEY,
        ai_request_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_handovers_created_at ON handovers(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_instructions_handover_id ON handover_instructions(handover_id);
      CREATE INDEX IF NOT EXISTS idx_attempts_handover_id ON verification_attempts(handover_id);
      CREATE INDEX IF NOT EXISTS idx_escalations_handover_id ON escalations(handover_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_events(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_findings_handover_id ON evidence_findings(handover_id);
      CREATE INDEX IF NOT EXISTS idx_tool_exec_created_at ON tool_executions(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_transfers_handover_id ON responsibility_transfers(handover_id);
      CREATE INDEX IF NOT EXISTS idx_users_is_demo ON users(is_demo);
      CREATE INDEX IF NOT EXISTS idx_shifts_is_demo ON shifts(is_demo);
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
    `);

    // Safe additive migrations for pre-existing databases (never drops existing history)
    if (!this.hasColumn('handovers', 'is_demo')) {
      this.db.exec('ALTER TABLE handovers ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
    }
    if (!this.hasColumn('handovers', 'shift_id')) {
      this.db.exec('ALTER TABLE handovers ADD COLUMN shift_id TEXT');
    }
    if (!this.hasColumn('handovers', 'outgoing_employee_id')) {
      this.db.exec('ALTER TABLE handovers ADD COLUMN outgoing_employee_id TEXT');
    }
    if (!this.hasColumn('handovers', 'incoming_employee_id')) {
      this.db.exec('ALTER TABLE handovers ADD COLUMN incoming_employee_id TEXT');
    }
    if (!this.hasColumn('handovers', 'supervisor_id')) {
      this.db.exec('ALTER TABLE handovers ADD COLUMN supervisor_id TEXT');
    }
    if (!this.hasColumn('handovers', 'demo_session_id')) {
      this.db.exec('ALTER TABLE handovers ADD COLUMN demo_session_id TEXT');
    }
    if (!this.hasColumn('handover_instructions', 'evidence_ids_json')) {
      this.db.exec("ALTER TABLE handover_instructions ADD COLUMN evidence_ids_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!this.hasColumn('escalations', 'evidence_ids_json')) {
      this.db.exec("ALTER TABLE escalations ADD COLUMN evidence_ids_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!this.hasColumn('escalations', 'assigned_role')) {
      this.db.exec("ALTER TABLE escalations ADD COLUMN assigned_role TEXT NOT NULL DEFAULT 'supervisor'");
    }
    if (!this.hasColumn('tool_executions', 'is_demo')) {
      this.db.exec('ALTER TABLE tool_executions ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
    }
    if (!this.hasColumn('tool_executions', 'demo_namespace')) {
      this.db.exec('ALTER TABLE tool_executions ADD COLUMN demo_namespace TEXT');
    }
  }

  private seedDemoWorkers(): void {
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO demo_workers (id, name, role, badge_code, shift_label, facility_area)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const workers: DemoWorker[] = [
      {
        id: 'worker-out-01',
        name: 'Murugan K.',
        role: UserRole.OUTGOING_WORKER,
        badgeCode: 'OP-1042',
        shiftLabel: 'Shift A (06:00 - 14:00)',
        facilityArea: 'Production Floor — Line 2',
      },
      {
        id: 'worker-in-01',
        name: 'Priya S.',
        role: UserRole.INCOMING_WORKER,
        badgeCode: 'OP-2087',
        shiftLabel: 'Shift B (14:00 - 22:00)',
        facilityArea: 'Production Floor — Line 2',
      },
      {
        id: 'worker-sup-01',
        name: 'Rajeshwari N.',
        role: UserRole.SUPERVISOR,
        badgeCode: 'SUP-019',
        shiftLabel: 'Floor Operations Lead',
        facilityArea: 'Plant Unit 2 — Coimbatore',
      },
      {
        id: 'worker-admin-01',
        name: 'Karthik V.',
        role: UserRole.ADMIN,
        badgeCode: 'ADM-004',
        shiftLabel: 'Operations Systems Admin',
        facilityArea: 'Plant Unit 2 — Coimbatore',
      },
    ];

    const tx = this.db.transaction(() => {
      for (const w of workers) {
        insert.run(w.id, w.name, w.role, w.badgeCode, w.shiftLabel, w.facilityArea);
      }
    });
    tx();
  }

  private seedDemoUsersAndShifts(): void {
    const now = new Date().toISOString();
    const insertUser = this.db.prepare(`
      INSERT OR IGNORE INTO users (
        id, employee_id, name, email, password_hash, role, department,
        production_line, status, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?)
    `);

    const demoUsers = [
      {
        id: 'worker-out-01',
        employeeId: 'DEMO-OP-1042',
        name: 'Murugan K.',
        email: 'murugan.demo@shiftshield.local',
        role: UserRole.EMPLOYEE,
        department: 'Production Operations',
        productionLine: 'Production Floor — Line 2',
      },
      {
        id: 'worker-in-01',
        employeeId: 'DEMO-OP-2087',
        name: 'Priya S.',
        email: 'priya.demo@shiftshield.local',
        role: UserRole.EMPLOYEE,
        department: 'Production Operations',
        productionLine: 'Production Floor — Line 2',
      },
      {
        id: 'worker-sup-01',
        employeeId: 'DEMO-SUP-019',
        name: 'Rajeshwari N.',
        email: 'supervisor.demo@shiftshield.local',
        role: UserRole.SUPERVISOR,
        department: 'Production Operations',
        productionLine: 'Plant Unit 2 — Line 2',
      },
      {
        id: 'worker-admin-01',
        employeeId: 'DEMO-ADM-004',
        name: 'Karthik V.',
        email: 'admin.demo@shiftshield.local',
        role: UserRole.ADMIN,
        department: 'Operations Systems',
        productionLine: 'Plant Unit 2 — Administration',
      },
    ];

    const insertShift = this.db.prepare(`
      INSERT OR IGNORE INTO shifts (
        id, shift_name, department, production_line, start_time, end_time,
        outgoing_employee_id, incoming_employee_id, supervisor_id, status, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      for (const u of demoUsers) {
        insertUser.run(
          u.id,
          u.employeeId,
          u.name,
          u.email,
          DEMO_NON_LOGINABLE_HASH,
          u.role,
          u.department,
          u.productionLine,
          now,
          now
        );
      }

      insertShift.run(
        'SHF-DEMO-L2',
        'Shift A -> Shift B (Line 2 Demo)',
        'Production Operations',
        'Production Floor — Line 2',
        '06:00',
        '14:00',
        'worker-out-01',
        'worker-in-01',
        'worker-sup-01',
        now,
        now
      );
    });
    tx();
  }

  private bootstrapEnvAdminIfConfigured(): void {
    const envPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim();
    const minLen = isProductionMode() ? MIN_PRODUCTION_BOOTSTRAP_PASSWORD_LENGTH : 8;
    if (!envPassword || isWeakOrPlaceholderSecret(envPassword, minLen)) {
      return;
    }

    // Never overwrite an existing live Administrator account on subsequent restarts
    const existing = this.db
      .prepare('SELECT id FROM users WHERE is_demo = 0 AND role = ? LIMIT 1')
      .get(UserRole.ADMIN) as { id: string } | undefined;
    if (existing) {
      return;
    }

    const envEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL?.trim() || 'admin@shiftshield.local').toLowerCase();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(envPassword);
    this.db
      .prepare(
        `INSERT OR IGNORE INTO users (
          id, employee_id, name, email, password_hash, role, department,
          production_line, status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?)`
      )
      .run(
        'usr-admin-bootstrap',
        'EMP-ADM-001',
        'Operations Administrator',
        envEmail,
        passwordHash,
        UserRole.ADMIN,
        'Operations Administration',
        'Plant Unit 2',
        now,
        now
      );
  }

  private seedEnterpriseKnowledge(): void {
    const upsert = this.db.prepare(`
      INSERT OR REPLACE INTO enterprise_knowledge (
        id, source_type, title, asset_id, batch_id, department, status, priority,
        summary, details, applicable_restrictions_json, required_clearance,
        owner_team, source_version, updated_at, is_synthetic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      for (const rec of SYNTHETIC_ENTERPRISE_RECORDS) {
        upsert.run(
          rec.id,
          rec.sourceType,
          rec.title,
          rec.assetId,
          rec.batchId,
          rec.department,
          rec.status,
          rec.priority,
          rec.summary,
          rec.details,
          JSON.stringify(rec.applicableRestrictions),
          rec.requiredClearance,
          rec.ownerTeam,
          rec.sourceVersion,
          rec.updatedAt,
          rec.isSynthetic ? 1 : 0
        );
      }
    });
    tx();
  }

  // =========================================================================
  // Auth Sessions, Employee Accounts & Shift Management
  // =========================================================================

  public createAuthSession(input: {
    id: string;
    userId: string;
    role: CanonicalRole;
    isDemo: boolean;
    demoNamespace: string | null;
    expiresAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO auth_sessions (
          id, user_id, role, is_demo, demo_namespace, ai_request_count, expires_at, revoked_at, created_at
        ) VALUES (?, ?, ?, ?, ?, 0, ?, NULL, ?)`
      )
      .run(
        input.id,
        input.userId,
        input.role,
        input.isDemo ? 1 : 0,
        input.demoNamespace,
        input.expiresAt,
        new Date().toISOString()
      );
  }

  public getActiveAuthSession(sessionId: string): {
    id: string;
    userId: string;
    role: CanonicalRole;
    isDemo: boolean;
    demoNamespace: string | null;
    aiRequestCount: number;
    expiresAt: string;
  } | null {
    const row = this.db
      .prepare('SELECT * FROM auth_sessions WHERE id = ? AND revoked_at IS NULL')
      .get(sessionId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      userId: String(row.user_id),
      role: normalizeUserRole(String(row.role)),
      isDemo: Boolean(row.is_demo),
      demoNamespace: row.demo_namespace ? String(row.demo_namespace) : null,
      aiRequestCount: Number(row.ai_request_count || 0),
      expiresAt: String(row.expires_at),
    };
  }

  public revokeAuthSession(sessionId: string): boolean {
    const info = this.db
      .prepare('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .run(new Date().toISOString(), sessionId);
    return info.changes > 0;
  }

  public incrementSessionAiUsage(sessionId: string, maxAllowed: number): { allowed: boolean; count: number } {
    const tx = this.db.transaction((): { allowed: boolean; count: number } => {
      const row = this.getActiveAuthSession(sessionId);
      if (!row) return { allowed: false, count: 0 };
      if (!row.isDemo) return { allowed: true, count: row.aiRequestCount };

      // Enforce cap persistently across the entire reviewer demoNamespace so neither
      // persona switching nor Demo Reset can bypass the 50-request AI cap.
      if (row.demoNamespace) {
        const now = new Date().toISOString();
        this.db
          .prepare(
            `INSERT OR IGNORE INTO demo_namespace_usage (demo_namespace, ai_request_count, updated_at)
             VALUES (?, 0, ?)`
          )
          .run(row.demoNamespace, now);

        const nsRow = this.db
          .prepare('SELECT ai_request_count FROM demo_namespace_usage WHERE demo_namespace = ?')
          .get(row.demoNamespace) as { ai_request_count: number } | undefined;
        const currentCount = Number(nsRow?.ai_request_count ?? 0);
        if (currentCount >= maxAllowed) {
          return { allowed: false, count: currentCount };
        }

        const nextCount = currentCount + 1;
        this.db
          .prepare('UPDATE demo_namespace_usage SET ai_request_count = ?, updated_at = ? WHERE demo_namespace = ?')
          .run(nextCount, now, row.demoNamespace);
        this.db
          .prepare('UPDATE auth_sessions SET ai_request_count = ? WHERE id = ?')
          .run(nextCount, sessionId);
        return { allowed: true, count: nextCount };
      }

      if (row.aiRequestCount >= maxAllowed) {
        return { allowed: false, count: row.aiRequestCount };
      }
      this.db
        .prepare('UPDATE auth_sessions SET ai_request_count = ai_request_count + 1 WHERE id = ?')
        .run(sessionId);
      return { allowed: true, count: row.aiRequestCount + 1 };
    });

    return tx();
  }

  public hasLiveAdmin(): boolean {
    const row = this.db
      .prepare("SELECT COUNT(*) as c FROM users WHERE is_demo = 0 AND role = 'admin' AND status = 'active'")
      .get() as { c: number };
    return row.c > 0;
  }

  public createInitialLiveAdmin(input: {
    employeeId: string;
    name: string;
    email: string;
    passwordHash: string;
    department?: string;
    productionLine?: string;
  }): EmployeeRecord {
    const tx = this.db.transaction(() => {
      if (this.hasLiveAdmin()) {
        throw new Error('An active live Administrator account already exists.');
      }
      return this.createUserInternal({
        employeeId: input.employeeId,
        name: input.name,
        email: input.email,
        passwordHash: input.passwordHash,
        role: UserRole.ADMIN,
        department: input.department || 'Operations Administration',
        productionLine: input.productionLine || 'Plant Unit 2',
        status: 'active',
        isDemo: false,
      });
    });
    const created = tx();
    this.recordAuditEvent({
      handoverId: null,
      eventType: 'ADMIN_ACCOUNT_INITIALIZED',
      actorRole: UserRole.ADMIN,
      actorName: created.name,
      detail: `Initialized primary live Administrator account ${created.employeeId}.`,
      metadata: { userId: created.id, employeeId: created.employeeId },
    });
    return created;
  }

  private mapUserRow(r: Record<string, unknown>): EmployeeRecord {
    return {
      id: String(r.id),
      employeeId: String(r.employee_id),
      name: String(r.name),
      email: String(r.email),
      role: normalizeUserRole(String(r.role)),
      department: String(r.department),
      productionLine: String(r.production_line),
      status: r.status === 'inactive' ? 'inactive' : 'active',
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private createUserInternal(input: {
    employeeId: string;
    name: string;
    email: string;
    passwordHash: string;
    role: CanonicalRole;
    department: string;
    productionLine: string;
    status?: 'active' | 'inactive';
    isDemo?: boolean;
  }): EmployeeRecord {
    const id = `USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const cleanEmployeeId = input.employeeId.trim().toUpperCase();
    const cleanEmail = input.email.trim().toLowerCase();

    const dup = this.db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ? OR UPPER(employee_id) = ?')
      .get(cleanEmail, cleanEmployeeId) as { id: string } | undefined;
    if (dup) {
      throw new Error('An employee account with that Employee ID or email already exists.');
    }

    this.db
      .prepare(
        `INSERT INTO users (
          id, employee_id, name, email, password_hash, role, department,
          production_line, status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        cleanEmployeeId,
        input.name.trim(),
        cleanEmail,
        input.passwordHash,
        input.role,
        input.department.trim(),
        input.productionLine.trim(),
        input.status || 'active',
        input.isDemo ? 1 : 0,
        now,
        now
      );

    return this.getUserById(id)!;
  }

  public createUser(
    input: {
      employeeId: string;
      name: string;
      email: string;
      passwordHash: string;
      role: CanonicalRole;
      department: string;
      productionLine: string;
      status?: 'active' | 'inactive';
      isDemo?: boolean;
    },
    actorName: string
  ): EmployeeRecord {
    const created = this.createUserInternal(input);
    this.recordAuditEvent({
      handoverId: null,
      eventType: 'EMPLOYEE_CREATED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Created ${created.role} account ${created.employeeId} (${created.name}).`,
      metadata: { userId: created.id, employeeId: created.employeeId, role: created.role },
    });
    return created;
  }

  public findUserForLogin(identifier: string): (EmployeeRecord & { passwordHash: string }) | null {
    const clean = identifier.trim();
    if (!clean) return null;
    const row = this.db
      .prepare(
        `SELECT * FROM users
         WHERE is_demo = 0 AND (LOWER(email) = LOWER(?) OR UPPER(employee_id) = UPPER(?))
         LIMIT 1`
      )
      .get(clean, clean) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      ...this.mapUserRow(row),
      passwordHash: String(row.password_hash),
    };
  }

  public getUserById(id: string): EmployeeRecord | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapUserRow(row) : null;
  }

  public listUsers(isDemo = false): EmployeeRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM users WHERE is_demo = ? ORDER BY role ASC, name ASC')
      .all(isDemo ? 1 : 0) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapUserRow(r));
  }

  public updateUser(
    id: string,
    updates: {
      name?: string;
      email?: string;
      role?: CanonicalRole;
      department?: string;
      productionLine?: string;
      status?: 'active' | 'inactive';
      passwordHash?: string;
    },
    actorName: string
  ): EmployeeRecord | null {
    const existing = this.getUserById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const nextName = updates.name?.trim() || existing.name;
    const nextEmail = updates.email?.trim().toLowerCase() || existing.email;
    const nextRole = updates.role || existing.role;
    const nextDept = updates.department?.trim() || existing.department;
    const nextLine = updates.productionLine?.trim() || existing.productionLine;
    const nextStatus = updates.status || existing.status;

    if (updates.passwordHash) {
      this.db
        .prepare(
          `UPDATE users
           SET name = ?, email = ?, role = ?, department = ?, production_line = ?, status = ?, password_hash = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextName, nextEmail, nextRole, nextDept, nextLine, nextStatus, updates.passwordHash, now, id);
    } else {
      this.db
        .prepare(
          `UPDATE users
           SET name = ?, email = ?, role = ?, department = ?, production_line = ?, status = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextName, nextEmail, nextRole, nextDept, nextLine, nextStatus, now, id);
    }

    if (nextStatus === 'inactive') {
      this.db
        .prepare('UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(now, id);
    }

    this.recordAuditEvent({
      handoverId: null,
      eventType: 'EMPLOYEE_UPDATED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Updated account ${existing.employeeId} (role: ${nextRole}, status: ${nextStatus}).`,
      metadata: { userId: id, role: nextRole, status: nextStatus },
    });

    return this.getUserById(id);
  }

  private mapShiftRow(r: Record<string, unknown>): ShiftRecord {
    return {
      id: String(r.id),
      shiftName: String(r.shift_name),
      department: String(r.department),
      productionLine: String(r.production_line),
      startTime: String(r.start_time),
      endTime: String(r.end_time),
      outgoingEmployeeId: r.outgoing_employee_id ? String(r.outgoing_employee_id) : null,
      outgoingEmployeeName: r.outgoing_employee_name ? String(r.outgoing_employee_name) : null,
      incomingEmployeeId: r.incoming_employee_id ? String(r.incoming_employee_id) : null,
      incomingEmployeeName: r.incoming_employee_name ? String(r.incoming_employee_name) : null,
      supervisorId: r.supervisor_id ? String(r.supervisor_id) : null,
      supervisorName: r.supervisor_name ? String(r.supervisor_name) : null,
      status: r.status as ShiftRecord['status'],
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  public listShifts(filters?: { isDemo?: boolean; supervisorId?: string; employeeId?: string }): ShiftRecord[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters?.isDemo !== undefined) {
      clauses.push('s.is_demo = ?');
      params.push(filters.isDemo ? 1 : 0);
    }
    if (filters?.supervisorId) {
      clauses.push('s.supervisor_id = ?');
      params.push(filters.supervisorId);
    }
    if (filters?.employeeId) {
      clauses.push('(s.outgoing_employee_id = ? OR s.incoming_employee_id = ?)');
      params.push(filters.employeeId, filters.employeeId);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT s.*,
                uo.name AS outgoing_employee_name,
                ui.name AS incoming_employee_name,
                us.name AS supervisor_name
         FROM shifts s
         LEFT JOIN users uo ON uo.id = s.outgoing_employee_id
         LEFT JOIN users ui ON ui.id = s.incoming_employee_id
         LEFT JOIN users us ON us.id = s.supervisor_id
         ${whereSql}
         ORDER BY s.updated_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapShiftRow(r));
  }

  public getShiftById(id: string): ShiftRecord | null {
    const row = this.db
      .prepare(
        `SELECT s.*,
                uo.name AS outgoing_employee_name,
                ui.name AS incoming_employee_name,
                us.name AS supervisor_name
         FROM shifts s
         LEFT JOIN users uo ON uo.id = s.outgoing_employee_id
         LEFT JOIN users ui ON ui.id = s.incoming_employee_id
         LEFT JOIN users us ON us.id = s.supervisor_id
         WHERE s.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapShiftRow(row) : null;
  }

  public getAssignedShiftsForUser(userId: string, role: CanonicalRole, isDemo: boolean): ShiftRecord[] {
    if (role === UserRole.ADMIN) {
      return this.listShifts({ isDemo });
    }
    if (role === UserRole.SUPERVISOR) {
      return this.listShifts({ isDemo, supervisorId: userId });
    }
    return this.listShifts({ isDemo, employeeId: userId });
  }

  public createShift(
    input: {
      shiftName: string;
      department: string;
      productionLine: string;
      startTime: string;
      endTime: string;
      outgoingEmployeeId?: string | null;
      incomingEmployeeId?: string | null;
      supervisorId?: string | null;
      status?: ShiftRecord['status'];
      isDemo?: boolean;
    },
    actorName: string
  ): ShiftRecord {
    const id = `SHF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO shifts (
          id, shift_name, department, production_line, start_time, end_time,
          outgoing_employee_id, incoming_employee_id, supervisor_id, status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.shiftName.trim(),
        input.department.trim(),
        input.productionLine.trim(),
        input.startTime.trim(),
        input.endTime.trim(),
        input.outgoingEmployeeId || null,
        input.incomingEmployeeId || null,
        input.supervisorId || null,
        input.status || 'active',
        input.isDemo ? 1 : 0,
        now,
        now
      );

    this.recordAuditEvent({
      handoverId: null,
      eventType: 'SHIFT_CREATED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Created shift ${id} (${input.shiftName.trim()} on ${input.productionLine.trim()}).`,
      metadata: { shiftId: id },
    });

    return this.getShiftById(id)!;
  }

  public updateShift(
    id: string,
    updates: {
      shiftName?: string;
      department?: string;
      productionLine?: string;
      startTime?: string;
      endTime?: string;
      outgoingEmployeeId?: string | null;
      incomingEmployeeId?: string | null;
      supervisorId?: string | null;
      status?: ShiftRecord['status'];
    },
    actorName: string
  ): ShiftRecord | null {
    const existing = this.getShiftById(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE shifts
         SET shift_name = ?, department = ?, production_line = ?, start_time = ?, end_time = ?,
             outgoing_employee_id = ?, incoming_employee_id = ?, supervisor_id = ?, status = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        updates.shiftName?.trim() || existing.shiftName,
        updates.department?.trim() || existing.department,
        updates.productionLine?.trim() || existing.productionLine,
        updates.startTime?.trim() || existing.startTime,
        updates.endTime?.trim() || existing.endTime,
        updates.outgoingEmployeeId !== undefined ? updates.outgoingEmployeeId : existing.outgoingEmployeeId,
        updates.incomingEmployeeId !== undefined ? updates.incomingEmployeeId : existing.incomingEmployeeId,
        updates.supervisorId !== undefined ? updates.supervisorId : existing.supervisorId,
        updates.status || existing.status,
        now,
        id
      );

    this.recordAuditEvent({
      handoverId: null,
      eventType: 'SHIFT_UPDATED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Updated shift assignment ${id}.`,
      metadata: { shiftId: id },
    });

    return this.getShiftById(id);
  }

  public deleteShift(id: string, actorName: string): boolean {
    const existing = this.getShiftById(id);
    if (!existing) return false;
    this.db.prepare('DELETE FROM shifts WHERE id = ?').run(id);
    this.recordAuditEvent({
      handoverId: null,
      eventType: 'SHIFT_DELETED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Deleted shift schedule ${id} (${existing.shiftName}).`,
      metadata: { shiftId: id },
    });
    return true;
  }

  public isConnected(): boolean {
    try {
      this.db.prepare('SELECT 1').get();
      return true;
    } catch {
      return false;
    }
  }

  public getHandoverCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) as count FROM handovers').get() as { count: number };
    return row.count;
  }

  public getDemoWorkers(): DemoWorker[] {
    const rows = this.db.prepare('SELECT * FROM demo_workers').all() as Array<Record<string, string>>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role as UserRole,
      badgeCode: r.badge_code,
      shiftLabel: r.shift_label,
      facilityArea: r.facility_area,
    }));
  }

  public getWorkerById(id: string): DemoWorker | null {
    const r = this.db.prepare('SELECT * FROM demo_workers WHERE id = ?').get(id) as
      | Record<string, string>
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      role: r.role as UserRole,
      badgeCode: r.badge_code,
      shiftLabel: r.shift_label,
      facilityArea: r.facility_area,
    };
  }

  // =========================================================================
  // Enterprise Knowledge Repository (LocalKnowledgeStore implementation)
  // =========================================================================

  private mapKnowledgeRow(row: Record<string, unknown>): EnterpriseKnowledgeRecord {
    let restrictions: string[] = [];
    try {
      const parsed = JSON.parse(String(row.applicable_restrictions_json || '[]'));
      if (Array.isArray(parsed)) restrictions = parsed.map(String);
    } catch {
      restrictions = [];
    }
    return {
      id: String(row.id),
      sourceType: row.source_type as EnterpriseKnowledgeSourceType,
      title: String(row.title),
      assetId: row.asset_id ? String(row.asset_id) : null,
      batchId: row.batch_id ? String(row.batch_id) : null,
      department: String(row.department),
      status: row.status as EnterpriseKnowledgeRecord['status'],
      priority: row.priority as SeverityLevel,
      summary: String(row.summary),
      details: String(row.details),
      applicableRestrictions: restrictions,
      requiredClearance: row.required_clearance ? String(row.required_clearance) : null,
      ownerTeam: String(row.owner_team),
      sourceVersion: String(row.source_version),
      updatedAt: String(row.updated_at),
      isSynthetic: Boolean(row.is_synthetic),
    };
  }

  public searchEnterpriseKnowledge(params: {
    query?: string;
    sourceType?: EnterpriseKnowledgeSourceType;
    department?: string;
    assetId?: string;
    batchId?: string;
    status?: string;
    limit?: number;
  }): EnterpriseKnowledgeRecord[] {
    const clauses: string[] = [];
    const values: unknown[] = [];

    if (params.sourceType) {
      clauses.push('source_type = ?');
      values.push(params.sourceType);
    }
    if (params.department && params.department !== 'all') {
      clauses.push('LOWER(department) LIKE ?');
      values.push(`%${params.department.toLowerCase()}%`);
    }
    if (params.assetId) {
      clauses.push('LOWER(asset_id) LIKE ?');
      values.push(`%${params.assetId.toLowerCase()}%`);
    }
    if (params.batchId) {
      clauses.push('LOWER(batch_id) LIKE ?');
      values.push(`%${params.batchId.toLowerCase()}%`);
    }
    if (params.status && params.status !== 'all') {
      clauses.push('LOWER(status) = ?');
      values.push(params.status.toLowerCase());
    }
    if (params.query && params.query.trim().length > 0) {
      const tokens = params.query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2)
        .slice(0, 6);

      if (tokens.length > 0) {
        const tokenClauses = tokens.map(
          () =>
            '(LOWER(id) LIKE ? OR LOWER(title) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(details) LIKE ? OR LOWER(COALESCE(asset_id, \'\')) LIKE ? OR LOWER(COALESCE(batch_id, \'\')) LIKE ? OR LOWER(department) LIKE ?)'
        );
        clauses.push(`(${tokenClauses.join(' OR ')})`);
        for (const t of tokens) {
          const like = `%${t}%`;
          values.push(like, like, like, like, like, like, like);
        }
      }
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const rows = this.db
      .prepare(
        `SELECT * FROM enterprise_knowledge ${whereSql}
         ORDER BY CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END, updated_at DESC
         LIMIT ?`
      )
      .all(...values, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapKnowledgeRow(r));
  }

  public getPendingKnowledgeObligations(department?: string): EnterpriseKnowledgeRecord[] {
    const clauses = ["status IN ('open', 'on_hold', 'pending_clearance', 'blocked')"];
    const values: unknown[] = [];

    if (department && department !== 'all') {
      clauses.push('LOWER(department) LIKE ?');
      values.push(`%${department.toLowerCase()}%`);
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM enterprise_knowledge WHERE ${clauses.join(' AND ')}
         ORDER BY CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END, id ASC`
      )
      .all(...values) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapKnowledgeRow(r));
  }

  public getKnowledgeByIds(ids: string[]): EnterpriseKnowledgeRecord[] {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`SELECT * FROM enterprise_knowledge WHERE id IN (${placeholders})`)
      .all(...ids) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapKnowledgeRow(r));
  }

  public getKnowledgeCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) as c FROM enterprise_knowledge').get() as { c: number };
    return row.c;
  }

  public getKnowledgeById(id: string): EnterpriseKnowledgeRecord | null {
    const row = this.db
      .prepare('SELECT * FROM enterprise_knowledge WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapKnowledgeRow(row) : null;
  }

  public createEnterpriseKnowledgeRecord(
    input: {
      id: string;
      sourceType: EnterpriseKnowledgeSourceType;
      title: string;
      assetId?: string | null;
      batchId?: string | null;
      department: string;
      status: EnterpriseKnowledgeRecord['status'];
      priority: SeverityLevel;
      summary: string;
      details: string;
      applicableRestrictions: string[];
      requiredClearance?: string | null;
      ownerTeam: string;
      sourceVersion?: string;
    },
    actorName: string
  ): EnterpriseKnowledgeRecord {
    const now = new Date().toISOString();
    const cleanId = input.id.trim().toUpperCase();
    const existing = this.getKnowledgeById(cleanId);
    if (existing) {
      throw new Error(`Knowledge record with ID ${cleanId} already exists.`);
    }

    const version = input.sourceVersion?.trim() || 'Managed-Local-v1.0';
    this.db
      .prepare(
        `INSERT INTO enterprise_knowledge (
          id, source_type, title, asset_id, batch_id, department, status, priority,
          summary, details, applicable_restrictions_json, required_clearance,
          owner_team, source_version, updated_at, is_synthetic
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        cleanId,
        input.sourceType,
        input.title.trim(),
        input.assetId?.trim() || null,
        input.batchId?.trim() || null,
        input.department.trim(),
        input.status,
        input.priority,
        input.summary.trim(),
        input.details.trim(),
        JSON.stringify(input.applicableRestrictions),
        input.requiredClearance?.trim() || null,
        input.ownerTeam.trim(),
        version,
        now
      );

    this.recordAuditEvent({
      handoverId: null,
      eventType: 'KNOWLEDGE_RECORD_CREATED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Created approved enterprise record ${cleanId} (${input.sourceType}, ${input.status}).`,
      metadata: { recordId: cleanId, sourceType: input.sourceType, status: input.status },
    });

    return this.getKnowledgeById(cleanId)!;
  }

  private recordAuditEvent(input: {
    handoverId: string | null;
    eventType: string;
    actorRole: string;
    actorName: string;
    detail: string;
    metadata?: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        input.handoverId,
        input.actorRole,
        input.actorName,
        input.eventType,
        input.detail,
        input.metadata ? JSON.stringify(input.metadata) : null,
        new Date().toISOString()
      );
  }

  public updateEnterpriseKnowledgeRecord(
    id: string,
    updates: {
      title?: string;
      status?: EnterpriseKnowledgeRecord['status'];
      priority?: SeverityLevel;
      summary?: string;
      details?: string;
      applicableRestrictions?: string[];
      requiredClearance?: string | null;
      ownerTeam?: string;
    },
    actorName: string
  ): EnterpriseKnowledgeRecord | null {
    const existing = this.getKnowledgeById(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextTitle = updates.title?.trim() || existing.title;
    const nextStatus = updates.status || existing.status;
    const nextPriority = updates.priority || existing.priority;
    const nextSummary = updates.summary?.trim() || existing.summary;
    const nextDetails = updates.details?.trim() || existing.details;
    const nextRestrictions = updates.applicableRestrictions ?? existing.applicableRestrictions;
    const nextClearance =
      updates.requiredClearance !== undefined ? updates.requiredClearance : existing.requiredClearance;
    const nextOwner = updates.ownerTeam?.trim() || existing.ownerTeam;

    this.db
      .prepare(
        `UPDATE enterprise_knowledge
         SET title = ?, status = ?, priority = ?, summary = ?, details = ?,
             applicable_restrictions_json = ?, required_clearance = ?, owner_team = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextTitle,
        nextStatus,
        nextPriority,
        nextSummary,
        nextDetails,
        JSON.stringify(nextRestrictions),
        nextClearance,
        nextOwner,
        now,
        existing.id
      );

    this.recordAuditEvent({
      handoverId: null,
      eventType: 'KNOWLEDGE_RECORD_UPDATED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Updated enterprise record ${existing.id} (status: ${nextStatus}).`,
      metadata: { recordId: existing.id, status: nextStatus, priority: nextPriority },
    });

    return this.getKnowledgeById(existing.id);
  }

  public deleteEnterpriseKnowledgeRecord(
    id: string,
    actorName: string
  ): { deleted: boolean; reason?: string } {
    const existing = this.getKnowledgeById(id);
    if (!existing) return { deleted: false, reason: 'Record not found.' };
    if (existing.isSynthetic) {
      return {
        deleted: false,
        reason: 'Core synthetic baseline records cannot be deleted; update their status instead.',
      };
    }

    this.db.prepare('DELETE FROM enterprise_knowledge WHERE id = ?').run(existing.id);
    this.recordAuditEvent({
      handoverId: null,
      eventType: 'KNOWLEDGE_RECORD_ARCHIVED',
      actorRole: UserRole.ADMIN,
      actorName,
      detail: `Removed managed enterprise record ${existing.id}.`,
      metadata: { recordId: existing.id },
    });

    return { deleted: true };
  }

  // =========================================================================
  // Evidence Findings
  // =========================================================================

  public saveEvidenceFindings(handoverId: string, findings: EvidenceFindingRecord[]): EvidenceFindingRecord[] {
    const insert = this.db.prepare(`
      INSERT OR REPLACE INTO evidence_findings (
        id, handover_id, claim_text, status, severity, summary, rationale,
        evidence_ids_json, blocking, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      for (const f of findings) {
        insert.run(
          f.id,
          handoverId,
          f.claimText,
          f.status,
          f.severity,
          f.summary,
          f.rationale,
          JSON.stringify(f.evidenceIds),
          f.blocking ? 1 : 0,
          f.createdAt
        );
      }
    });
    tx();
    return this.getFindingsForHandover(handoverId);
  }

  public getFindingsForHandover(handoverId: string): EvidenceFindingRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM evidence_findings WHERE handover_id = ? ORDER BY blocking DESC, created_at DESC')
      .all(handoverId) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      let evidenceIds: string[] = [];
      try {
        const parsed = JSON.parse(String(r.evidence_ids_json || '[]'));
        if (Array.isArray(parsed)) evidenceIds = parsed.map(String);
      } catch {
        evidenceIds = [];
      }
      return {
        id: String(r.id),
        handoverId: String(r.handover_id),
        claimText: String(r.claim_text),
        status: r.status as EvidenceFindingStatus,
        severity: r.severity as SeverityLevel,
        summary: String(r.summary),
        rationale: String(r.rationale),
        evidenceIds,
        blocking: Boolean(r.blocking),
        createdAt: String(r.created_at),
      };
    });
  }

  // =========================================================================
  // Tool Execution Audit Log
  // =========================================================================

  public recordToolExecution(input: {
    handoverId: string | null;
    toolName: string;
    callId: string;
    args: unknown;
    result: unknown;
    status: 'succeeded' | 'rejected' | 'error' | 'cancelled';
    actorName: string;
    actorRole: string;
    latencyMs: number;
    isDemo?: boolean;
    demoNamespace?: string | null;
  }): ToolExecutionRecord {
    const id = `TOOL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const argsJson = JSON.stringify(input.args ?? {});
    const resultJson = JSON.stringify(input.result ?? {});

    this.db
      .prepare(
        `INSERT INTO tool_executions (
          id, handover_id, tool_name, call_id, args_json, result_json, status,
          actor_name, actor_role, latency_ms, is_demo, demo_namespace, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.handoverId,
        input.toolName,
        input.callId,
        argsJson,
        resultJson,
        input.status,
        input.actorName,
        input.actorRole,
        Math.max(0, Math.round(input.latencyMs)),
        input.isDemo ? 1 : 0,
        input.isDemo ? input.demoNamespace ?? null : null,
        now
      );

    return {
      id,
      handoverId: input.handoverId,
      toolName: input.toolName,
      callId: input.callId,
      argsJson,
      resultJson,
      status: input.status,
      actorName: input.actorName,
      actorRole: input.actorRole,
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
      createdAt: now,
    };
  }

  public listToolExecutions(
    limit = 50,
    handoverId?: string,
    workspaceFilter?: { isDemo?: boolean; demoNamespace?: string | null }
  ): ToolExecutionRecord[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (handoverId) {
      clauses.push('handover_id = ?');
      params.push(handoverId);
    }
    if (workspaceFilter?.isDemo !== undefined) {
      clauses.push('is_demo = ?');
      params.push(workspaceFilter.isDemo ? 1 : 0);
      if (workspaceFilter.isDemo && workspaceFilter.demoNamespace) {
        clauses.push('(demo_namespace = ? OR demo_namespace IS NULL)');
        params.push(workspaceFilter.demoNamespace);
      }
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM tool_executions ${whereSql} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      handoverId: r.handover_id ? String(r.handover_id) : null,
      toolName: String(r.tool_name),
      callId: String(r.call_id),
      argsJson: String(r.args_json),
      resultJson: String(r.result_json),
      status: r.status as ToolExecutionRecord['status'],
      actorName: String(r.actor_name),
      actorRole: String(r.actor_role),
      latencyMs: Number(r.latency_ms),
      createdAt: String(r.created_at),
    }));
  }

  // =========================================================================
  // Handovers, Verifications, Escalations & Responsibility Transfers
  // =========================================================================

  public createHandover(input: CreateHandoverInput): { handover: HandoverRecord; duplicatePrevented: boolean } {
    const existing = this.db
      .prepare('SELECT id FROM handovers WHERE client_request_id = ?')
      .get(input.clientRequestId) as { id: string } | undefined;

    if (existing) {
      const record = this.getHandoverById(existing.id);
      if (record) {
        return { handover: record, duplicatePrevented: true };
      }
    }

    const handoverId = `HND-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    const insertHandover = this.db.prepare(`
      INSERT INTO handovers (
        id, client_request_id, shift_id, shift_label, facility_area,
        outgoing_employee_id, outgoing_worker_name, incoming_employee_id, incoming_worker_name,
        supervisor_id, demo_session_id, language, status, is_sample, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertInstruction = this.db.prepare(`
      INSERT INTO handover_instructions (
        id, handover_id, sequence_number, machine_id, work_area, operational_issue,
        severity, responsible_team, pending_action, critical_restriction,
        original_transcript, confirmed_summary, language, processing_engine,
        input_source, verification_question, verification_status,
        comprehension_attempts, recognition_failures, acknowledged_by, acknowledged_at,
        evidence_ids_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, NULL, ?, ?)
    `);

    const insertAudit = this.db.prepare(`
      INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      insertHandover.run(
        handoverId,
        input.clientRequestId,
        input.shiftId ?? null,
        input.shiftLabel,
        input.facilityArea,
        input.outgoingEmployeeId ?? null,
        input.outgoingWorkerName,
        input.incomingEmployeeId ?? null,
        input.incomingWorkerName ?? null,
        input.supervisorId ?? null,
        input.demoSessionId ?? null,
        input.language,
        HandoverStatus.PENDING_BRIEFING,
        input.isSample ? 1 : 0,
        input.isDemo ? 1 : 0,
        now,
        now
      );

      input.instructions.forEach((inst, idx) => {
        const instId = `INS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const verificationQuestion = generateVerificationQuestion({
          machineId: inst.machineId,
          criticalRestriction: inst.criticalRestriction,
          operationalIssue: inst.operationalIssue,
          pendingAction: inst.pendingAction,
        });

        insertInstruction.run(
          instId,
          handoverId,
          idx + 1,
          inst.machineId,
          inst.workArea || input.facilityArea,
          inst.operationalIssue,
          inst.severity,
          inst.responsibleTeam || 'Maintenance Team',
          inst.pendingAction || 'Awaiting review on next shift',
          inst.criticalRestriction || 'Follow standard lockout and inspection procedure',
          inst.originalTranscript,
          inst.confirmedSummary,
          inst.language,
          inst.processingEngine,
          inst.inputSource,
          verificationQuestion,
          VerificationOutcome.PENDING,
          JSON.stringify(inst.evidenceIds ?? []),
          now
        );
      });

      insertAudit.run(
        `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        handoverId,
        UserRole.OUTGOING_WORKER,
        input.outgoingWorkerName,
        'HANDOVER_CONFIRMED_AND_SAVED',
        `Saved handover ${handoverId} with ${input.instructions.length} confirmed instruction(s).${input.isDemo ? ' [DEMO WORKSPACE]' : input.isSample ? ' [SAMPLE DATA]' : ''}`,
        JSON.stringify({
          machines: input.instructions.map((i) => i.machineId),
          isSample: Boolean(input.isSample),
          isDemo: Boolean(input.isDemo),
        }),
        now
      );
    });

    tx();
    const created = this.getHandoverById(handoverId)!;
    return { handover: created, duplicatePrevented: false };
  }

  public listHandovers(filters?: {
    status?: string;
    language?: string;
    search?: string;
    includeSample?: boolean;
    workspace?: 'live' | 'demo' | 'all';
    demoSessionId?: string | null;
    forEmployeeUserId?: string;
    forSupervisorUserId?: string;
  }): HandoverRecord[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters?.workspace === 'live') {
      clauses.push('h.is_demo = 0');
    } else if (filters?.workspace === 'demo') {
      clauses.push('h.is_demo = 1');
    }

    if (filters?.demoSessionId) {
      clauses.push('(h.demo_session_id = ? OR h.demo_session_id IS NULL)');
      params.push(filters.demoSessionId);
    }

    if (filters?.forEmployeeUserId) {
      clauses.push(
        `(h.outgoing_employee_id = ? OR h.incoming_employee_id = ? OR EXISTS (
          SELECT 1 FROM shifts s
          WHERE s.id = h.shift_id AND (s.outgoing_employee_id = ? OR s.incoming_employee_id = ?)
        ))`
      );
      params.push(
        filters.forEmployeeUserId,
        filters.forEmployeeUserId,
        filters.forEmployeeUserId,
        filters.forEmployeeUserId
      );
    }

    if (filters?.forSupervisorUserId) {
      clauses.push(
        `(h.supervisor_id = ? OR h.supervisor_id IS NULL OR EXISTS (
          SELECT 1 FROM shifts s WHERE s.id = h.shift_id AND s.supervisor_id = ?
        ))`
      );
      params.push(filters.forSupervisorUserId, filters.forSupervisorUserId);
    }

    if (filters?.status && filters.status !== 'all') {
      clauses.push('h.status = ?');
      params.push(filters.status);
    }
    if (filters?.language && filters.language !== 'all') {
      clauses.push('h.language = ?');
      params.push(filters.language);
    }
    if (filters?.includeSample === false) {
      clauses.push('h.is_sample = 0');
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const like = `%${filters.search.trim()}%`;
      clauses.push(`(
        h.id LIKE ? OR h.outgoing_worker_name LIKE ? OR h.facility_area LIKE ?
        OR EXISTS (
          SELECT 1 FROM handover_instructions hi
          WHERE hi.handover_id = h.id
          AND (hi.machine_id LIKE ? OR hi.operational_issue LIKE ? OR hi.critical_restriction LIKE ?)
        )
      )`);
      params.push(like, like, like, like, like, like);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT h.* FROM handovers h ${whereSql} ORDER BY h.created_at DESC LIMIT 100`)
      .all(...params) as Array<Record<string, unknown>>;

    return rows.map((row) => this.hydrateHandoverRow(row, false));
  }

  public getHandoverById(id: string): HandoverRecord | null {
    const row = this.db.prepare('SELECT * FROM handovers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return this.hydrateHandoverRow(row, true);
  }

  public createEscalationIdempotent(input: {
    handoverId: string;
    instructionId?: string | null;
    reason: string;
    evidenceIds?: string[];
    assignedRole?: string;
    actorName: string;
    actorRole: string;
  }): { escalation: EscalationRecord; duplicatePrevented: boolean } {
    const handover = this.getHandoverById(input.handoverId);
    if (!handover) {
      throw new Error('Handover not found.');
    }

    const targetInstructionId = input.instructionId || handover.instructions[0]?.id;
    if (!targetInstructionId) {
      throw new Error('Handover has no instructions to attach supervisor review.');
    }

    const existing = this.db
      .prepare(
        `SELECT * FROM escalations
         WHERE handover_id = ? AND instruction_id = ? AND status = 'open'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(input.handoverId, targetInstructionId) as Record<string, unknown> | undefined;

    if (existing) {
      return {
        escalation: this.mapEscalationRow(existing),
        duplicatePrevented: true,
      };
    }

    const now = new Date().toISOString();
    const escId = `ESC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO escalations (
            id, handover_id, instruction_id, reason, status, supervisor_name,
            supervisor_note, evidence_ids_json, assigned_role, resolved_at, created_at
          ) VALUES (?, ?, ?, ?, 'open', NULL, NULL, ?, ?, NULL, ?)`
        )
        .run(
          escId,
          input.handoverId,
          targetInstructionId,
          input.reason,
          JSON.stringify(input.evidenceIds ?? []),
          input.assignedRole ?? 'supervisor',
          now
        );

      this.db
        .prepare(
          `UPDATE handover_instructions
           SET verification_status = ?
           WHERE id = ? AND handover_id = ?`
        )
        .run(VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED, targetInstructionId, input.handoverId);

      this.db
        .prepare('UPDATE handovers SET status = ?, updated_at = ? WHERE id = ?')
        .run(HandoverStatus.SUPERVISOR_REVIEW_REQUIRED, now, input.handoverId);

      this.db
        .prepare(
          `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          input.handoverId,
          input.actorRole,
          input.actorName,
          'SUPERVISOR_REVIEW_REQUESTED',
          `Supervisor review requested for instruction ${targetInstructionId}: ${input.reason}`,
          JSON.stringify({ escalationId: escId, evidenceIds: input.evidenceIds ?? [] }),
          now
        );
    });
    tx();

    return {
      escalation: {
        id: escId,
        handoverId: input.handoverId,
        instructionId: targetInstructionId,
        reason: input.reason,
        status: 'open',
        supervisorName: null,
        supervisorNote: null,
        evidenceIds: input.evidenceIds ?? [],
        assignedRole: input.assignedRole ?? 'supervisor',
        resolvedAt: null,
        createdAt: now,
      },
      duplicatePrevented: false,
    };
  }

  public recordVerificationAttempt(input: RecordVerificationInput): {
    attempt: VerificationAttemptRecord;
    handover: HandoverRecord;
    escalation: EscalationRecord | null;
  } {
    const now = new Date().toISOString();
    const attemptId = `VER-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const instructionRow = this.db
      .prepare('SELECT * FROM handover_instructions WHERE id = ? AND handover_id = ?')
      .get(input.instructionId, input.handoverId) as Record<string, unknown> | undefined;

    if (!instructionRow) {
      throw new Error('Instruction not found for the specified handover.');
    }

    let createdEscalation: EscalationRecord | null = null;

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO verification_attempts (
            id, handover_id, instruction_id, worker_name, question_text, worker_response,
            language, input_source, outcome, evaluation_engine, rationale, follow_up_prompt, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          attemptId,
          input.handoverId,
          input.instructionId,
          input.workerName,
          input.questionText,
          input.workerResponse,
          input.language,
          input.inputSource,
          input.outcome,
          input.evaluationEngine,
          input.rationale,
          input.followUpPrompt,
          now
        );

      const currentCompAttempts = Number(instructionRow.comprehension_attempts || 0);
      const currentRecFailures = Number(instructionRow.recognition_failures || 0);

      const nextCompAttempts = input.countsAsComprehensionAttempt
        ? currentCompAttempts + 1
        : currentCompAttempts;
      const nextRecFailures =
        input.outcome === VerificationOutcome.RECOGNITION_FAILURE
          ? currentRecFailures + 1
          : currentRecFailures;

      const mustEscalate =
        input.shouldEscalate ||
        (input.countsAsComprehensionAttempt && nextCompAttempts >= MAX_COMPREHENSION_ATTEMPTS);

      let nextInstructionStatus: VerificationOutcome;
      if (input.outcome === VerificationOutcome.CORRECT) {
        nextInstructionStatus = VerificationOutcome.CORRECT;
      } else if (mustEscalate) {
        nextInstructionStatus = VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED;
      } else if (input.outcome === VerificationOutcome.RECOGNITION_FAILURE) {
        nextInstructionStatus = (instructionRow.verification_status as VerificationOutcome) || VerificationOutcome.PENDING;
      } else {
        nextInstructionStatus = input.outcome;
      }

      this.db
        .prepare(
          `UPDATE handover_instructions
           SET verification_status = ?,
               comprehension_attempts = ?,
               recognition_failures = ?,
               acknowledged_by = CASE WHEN ? = 'correct' THEN ? ELSE acknowledged_by END,
               acknowledged_at = CASE WHEN ? = 'correct' THEN ? ELSE acknowledged_at END
           WHERE id = ?`
        )
        .run(
          nextInstructionStatus,
          nextCompAttempts,
          nextRecFailures,
          nextInstructionStatus,
          input.workerName,
          nextInstructionStatus,
          now,
          input.instructionId
        );

      // HIP Learn: log comprehension gaps whenever worker gives incorrect or ambiguous response
      if (input.countsAsComprehensionAttempt) {
        const gapCategory =
          input.outcome === VerificationOutcome.INCORRECT
            ? 'unsafe_restriction_override'
            : 'ambiguous_comprehension';
        this.recordLearningGapInternal({
          handoverId: input.handoverId,
          machineId: String(instructionRow.machine_id),
          department: String(instructionRow.work_area),
          gapCategory,
          description: `${input.rationale} (Response: "${input.workerResponse.slice(0, 100)}")`,
          now,
        });
      }

      if (mustEscalate) {
        // Idempotent open escalation check
        const existingEsc = this.db
          .prepare(
            "SELECT * FROM escalations WHERE handover_id = ? AND instruction_id = ? AND status = 'open' LIMIT 1"
          )
          .get(input.handoverId, input.instructionId) as Record<string, unknown> | undefined;

        if (existingEsc) {
          createdEscalation = this.mapEscalationRow(existingEsc);
        } else {
          const escId = `ESC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          const reason = `Instruction for ${instructionRow.machine_id} reached ${nextCompAttempts} unresolved comprehension attempt(s). Last rationale: ${input.rationale}`;
          const evidenceIdsJson = String(instructionRow.evidence_ids_json || '[]');
          this.db
            .prepare(
              `INSERT INTO escalations (
                id, handover_id, instruction_id, reason, status, supervisor_name,
                supervisor_note, evidence_ids_json, assigned_role, resolved_at, created_at
              ) VALUES (?, ?, ?, ?, 'open', NULL, NULL, ?, 'supervisor', NULL, ?)`
            )
            .run(escId, input.handoverId, input.instructionId, reason, evidenceIdsJson, now);

          createdEscalation = {
            id: escId,
            handoverId: input.handoverId,
            instructionId: input.instructionId,
            reason,
            status: 'open',
            supervisorName: null,
            supervisorNote: null,
            evidenceIds: JSON.parse(evidenceIdsJson),
            assignedRole: 'supervisor',
            resolvedAt: null,
            createdAt: now,
          };
        }
      }

      // Recalculate parent handover status from actual instruction statuses
      const allInstructions = this.db
        .prepare('SELECT verification_status FROM handover_instructions WHERE handover_id = ?')
        .all(input.handoverId) as Array<{ verification_status: string }>;

      const hasEscalated = allInstructions.some(
        (i) => i.verification_status === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
      );
      const allAcknowledged =
        allInstructions.length > 0 &&
        allInstructions.every(
          (i) =>
            i.verification_status === VerificationOutcome.CORRECT ||
            i.verification_status === VerificationOutcome.MANUALLY_ACKNOWLEDGED
        );

      let nextHandoverStatus = HandoverStatus.VERIFICATION_IN_PROGRESS;
      if (hasEscalated) {
        nextHandoverStatus = HandoverStatus.SUPERVISOR_REVIEW_REQUIRED;
      } else if (allAcknowledged) {
        nextHandoverStatus = HandoverStatus.ACKNOWLEDGED;
      }

      this.db
        .prepare(`UPDATE handovers SET status = ?, incoming_worker_name = ?, updated_at = ? WHERE id = ?`)
        .run(nextHandoverStatus, input.workerName, now, input.handoverId);

      this.db
        .prepare(
          `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          input.handoverId,
          UserRole.INCOMING_WORKER,
          input.workerName,
          mustEscalate ? 'INSTRUCTION_ESCALATED' : 'VERIFICATION_ATTEMPT_RECORDED',
          `V-HIP ${nextInstructionStatus.toUpperCase()} for ${instructionRow.machine_id}: "${input.workerResponse.slice(0, 100)}"`,
          JSON.stringify({
            instructionId: input.instructionId,
            outcome: nextInstructionStatus,
            comprehensionAttempts: nextCompAttempts,
            recognitionFailures: nextRecFailures,
          }),
          now
        );
    });

    tx();

    const attempt: VerificationAttemptRecord = {
      id: attemptId,
      handoverId: input.handoverId,
      instructionId: input.instructionId,
      workerName: input.workerName,
      questionText: input.questionText,
      workerResponse: input.workerResponse,
      language: input.language,
      inputSource: input.inputSource,
      outcome: createdEscalation ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : input.outcome,
      evaluationEngine: input.evaluationEngine,
      rationale: input.rationale,
      followUpPrompt: input.followUpPrompt,
      createdAt: now,
    };

    const handover = this.getHandoverById(input.handoverId)!;
    return { attempt, handover, escalation: createdEscalation };
  }

  public recordSupervisorReview(input: SupervisorReviewInput): HandoverRecord {
    const handover = this.getHandoverById(input.handoverId);
    if (!handover) {
      throw new Error('Handover not found.');
    }

    const now = new Date().toISOString();

    const tx = this.db.transaction(() => {
      if (input.action === 'request_reverification' && input.instructionId) {
        this.db
          .prepare(
            `UPDATE handover_instructions
             SET verification_status = ?, comprehension_attempts = 0
             WHERE id = ? AND handover_id = ?`
          )
          .run(VerificationOutcome.PENDING, input.instructionId, input.handoverId);

        this.db
          .prepare(
            `UPDATE escalations
             SET status = 'reverification_requested', supervisor_name = ?, supervisor_note = ?, resolved_at = ?
             WHERE handover_id = ? AND instruction_id = ? AND status = 'open'`
          )
          .run(input.supervisorName, input.note, now, input.handoverId, input.instructionId);
      } else if (input.action === 'manual_acknowledge' && input.instructionId) {
        // Clearly attributed to supervisor; never erases prior failed attempts & never clears underlying QA/maintenance holds
        const attributedName = `${input.supervisorName} (Supervisor manual communication acknowledgment)`;
        this.db
          .prepare(
            `UPDATE handover_instructions
             SET verification_status = ?, acknowledged_by = ?, acknowledged_at = ?
             WHERE id = ? AND handover_id = ?`
          )
          .run(
            VerificationOutcome.MANUALLY_ACKNOWLEDGED,
            attributedName,
            now,
            input.instructionId,
            input.handoverId
          );

        this.db
          .prepare(
            `UPDATE escalations
             SET status = 'manually_acknowledged', supervisor_name = ?, supervisor_note = ?, resolved_at = ?
             WHERE handover_id = ? AND instruction_id = ? AND status IN ('open', 'reverification_requested')`
          )
          .run(input.supervisorName, input.note, now, input.handoverId, input.instructionId);
      }

      const allInstructions = this.db
        .prepare('SELECT verification_status FROM handover_instructions WHERE handover_id = ?')
        .all(input.handoverId) as Array<{ verification_status: string }>;

      const hasEscalated = allInstructions.some(
        (i) => i.verification_status === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
      );
      const allAcknowledged =
        allInstructions.length > 0 &&
        allInstructions.every(
          (i) =>
            i.verification_status === VerificationOutcome.CORRECT ||
            i.verification_status === VerificationOutcome.MANUALLY_ACKNOWLEDGED
        );

      let nextStatus = handover.status;
      if (input.action === 'request_reverification' || input.action === 'manual_acknowledge') {
        if (hasEscalated) {
          nextStatus = HandoverStatus.SUPERVISOR_REVIEW_REQUIRED;
        } else if (allAcknowledged) {
          nextStatus = HandoverStatus.ACKNOWLEDGED;
        } else {
          nextStatus = HandoverStatus.VERIFICATION_IN_PROGRESS;
        }
      }

      this.db
        .prepare('UPDATE handovers SET status = ?, updated_at = ? WHERE id = ?')
        .run(nextStatus, now, input.handoverId);

      const summaryMap: Record<SupervisorReviewInput['action'], string> = {
        add_note: `Supervisor review note added: ${input.note}`,
        request_reverification: `Supervisor requested incoming shift re-verification. Note: ${input.note}`,
        manual_acknowledge: `Supervisor recorded attributed manual communication acknowledgment (prior failed attempts preserved; underlying maintenance/QA holds remain unchanged). Note: ${input.note}`,
      };

      this.db
        .prepare(
          `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          input.handoverId,
          UserRole.SUPERVISOR,
          input.supervisorName,
          `SUPERVISOR_${input.action.toUpperCase()}`,
          summaryMap[input.action],
          JSON.stringify({ instructionId: input.instructionId ?? null, note: input.note }),
          now
        );
    });

    tx();
    return this.getHandoverById(input.handoverId)!;
  }

  public proposeResponsibilityTransfer(input: {
    handoverId: string;
    incomingWorkerName: string;
    proposedBy: string;
    proposedByRole: string;
    summary?: string;
  }): { transfer: ResponsibilityTransferRecord; duplicatePrevented: boolean; gate: ReturnType<typeof evaluateCriticalBlockingGate> } {
    const handover = this.getHandoverById(input.handoverId);
    if (!handover) {
      throw new Error('Handover not found.');
    }

    const gate = evaluateCriticalBlockingGate(handover);
    const existing = this.db
      .prepare(
        `SELECT * FROM responsibility_transfers
         WHERE handover_id = ? AND status IN ('pending_supervisor_approval', 'approved')
         ORDER BY proposed_at DESC LIMIT 1`
      )
      .get(input.handoverId) as Record<string, unknown> | undefined;

    if (existing) {
      return {
        transfer: this.mapTransferRow(existing),
        duplicatePrevented: true,
        gate,
      };
    }

    const now = new Date().toISOString();
    const transferId = `TRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const status: ResponsibilityTransferRecord['status'] = gate.canComplete
      ? 'pending_supervisor_approval'
      : 'blocked_unresolved_critical';
    const summaryText =
      input.summary?.trim() ||
      (gate.canComplete
        ? `All critical instructions verified. Proposed shift responsibility transfer from ${handover.outgoingWorkerName} to ${input.incomingWorkerName}, pending authorized supervisor approval.`
        : `Transfer proposal recorded but blocked by ${gate.unresolvedCriticalConditions.length} unresolved critical condition(s).`);

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO responsibility_transfers (
            id, handover_id, outgoing_worker_name, incoming_worker_name, status,
            unresolved_conditions_json, summary, proposed_by, proposed_at,
            supervisor_name, supervisor_note, approved_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)`
        )
        .run(
          transferId,
          input.handoverId,
          handover.outgoingWorkerName,
          input.incomingWorkerName,
          status,
          JSON.stringify(gate.unresolvedCriticalConditions),
          summaryText,
          input.proposedBy,
          now
        );

      this.db
        .prepare('UPDATE handovers SET incoming_worker_name = ?, updated_at = ? WHERE id = ?')
        .run(input.incomingWorkerName, now, input.handoverId);

      this.db
        .prepare(
          `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          input.handoverId,
          input.proposedByRole,
          input.proposedBy,
          'RESPONSIBILITY_TRANSFER_PROPOSED',
          summaryText,
          JSON.stringify({ transferId, status, unresolvedConditions: gate.unresolvedCriticalConditions }),
          now
        );
    });
    tx();

    return {
      transfer: {
        id: transferId,
        handoverId: input.handoverId,
        outgoingWorkerName: handover.outgoingWorkerName,
        incomingWorkerName: input.incomingWorkerName,
        status,
        unresolvedConditions: gate.unresolvedCriticalConditions,
        summary: summaryText,
        proposedBy: input.proposedBy,
        proposedAt: now,
        supervisorName: null,
        supervisorNote: null,
        approvedAt: null,
      },
      duplicatePrevented: false,
      gate,
    };
  }

  public approveResponsibilityTransfer(input: {
    handoverId: string;
    supervisorName: string;
    supervisorNote: string;
    decision: 'approve' | 'reject';
  }): {
    blocked: boolean;
    unresolvedConditions: string[];
    transfer: ResponsibilityTransferRecord | null;
    handover: HandoverRecord;
  } {
    const handover = this.getHandoverById(input.handoverId);
    if (!handover) {
      throw new Error('Handover not found.');
    }

    const gate = evaluateCriticalBlockingGate(handover);
    if (input.decision === 'approve' && !gate.canComplete) {
      return {
        blocked: true,
        unresolvedConditions: gate.unresolvedCriticalConditions,
        transfer: handover.responsibilityTransfer ?? null,
        handover,
      };
    }

    const now = new Date().toISOString();
    const existingRow = this.db
      .prepare('SELECT * FROM responsibility_transfers WHERE handover_id = ? ORDER BY proposed_at DESC LIMIT 1')
      .get(input.handoverId) as Record<string, unknown> | undefined;

    const transferId = existingRow ? String(existingRow.id) : `TRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nextTransferStatus: ResponsibilityTransferRecord['status'] =
      input.decision === 'approve' ? 'approved' : 'rejected';

    const tx = this.db.transaction(() => {
      if (existingRow) {
        this.db
          .prepare(
            `UPDATE responsibility_transfers
             SET status = ?, unresolved_conditions_json = ?, supervisor_name = ?, supervisor_note = ?, approved_at = ?
             WHERE id = ?`
          )
          .run(
            nextTransferStatus,
            JSON.stringify(gate.unresolvedCriticalConditions),
            input.supervisorName,
            input.supervisorNote,
            now,
            transferId
          );
      } else {
        this.db
          .prepare(
            `INSERT INTO responsibility_transfers (
              id, handover_id, outgoing_worker_name, incoming_worker_name, status,
              unresolved_conditions_json, summary, proposed_by, proposed_at,
              supervisor_name, supervisor_note, approved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            transferId,
            input.handoverId,
            handover.outgoingWorkerName,
            handover.incomingWorkerName ?? 'Incoming Shift Operator',
            nextTransferStatus,
            JSON.stringify(gate.unresolvedCriticalConditions),
            `Shift responsibility transfer ${nextTransferStatus} by authorized supervisor ${input.supervisorName}.`,
            handover.incomingWorkerName ?? handover.outgoingWorkerName,
            now,
            input.supervisorName,
            input.supervisorNote,
            now
          );
      }

      if (input.decision === 'approve') {
        this.db
          .prepare('UPDATE handovers SET status = ?, updated_at = ? WHERE id = ?')
          .run(HandoverStatus.TRANSFERRED, now, input.handoverId);
      }

      this.db
        .prepare(
          `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          input.handoverId,
          UserRole.SUPERVISOR,
          input.supervisorName,
          input.decision === 'approve'
            ? 'RESPONSIBILITY_TRANSFER_APPROVED'
            : 'RESPONSIBILITY_TRANSFER_REJECTED',
          `Supervisor ${input.supervisorName} ${input.decision === 'approve' ? 'approved' : 'rejected'} shift responsibility transfer (underlying maintenance/QA holds remain unchanged in enterprise systems). Note: ${input.supervisorNote}`,
          JSON.stringify({ transferId, decision: input.decision }),
          now
        );
    });
    tx();

    const updatedHandover = this.getHandoverById(input.handoverId)!;
    return {
      blocked: false,
      unresolvedConditions: [],
      transfer: updatedHandover.responsibilityTransfer ?? null,
      handover: updatedHandover,
    };
  }

  // =========================================================================
  // HIP Learn, Unauthorized Audit, Benchmarks & Isolated Demo Mode
  // =========================================================================

  private recordLearningGapInternal(params: {
    handoverId: string;
    machineId: string;
    department: string;
    gapCategory: string;
    description: string;
    now: string;
  }): void {
    const existing = this.db
      .prepare(
        'SELECT id, occurrence_count FROM hip_learning_log WHERE machine_id = ? AND gap_category = ? LIMIT 1'
      )
      .get(params.machineId, params.gapCategory) as { id: string; occurrence_count: number } | undefined;

    if (existing) {
      this.db
        .prepare(
          'UPDATE hip_learning_log SET occurrence_count = ?, description = ?, last_seen_at = ?, handover_id = ? WHERE id = ?'
        )
        .run(existing.occurrence_count + 1, params.description, params.now, params.handoverId, existing.id);
    } else {
      this.db
        .prepare(
          `INSERT INTO hip_learning_log (id, handover_id, machine_id, department, gap_category, description, occurrence_count, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          `LRN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          params.handoverId,
          params.machineId,
          params.department,
          params.gapCategory,
          params.description,
          params.now
        );
    }
  }

  public listLearningGaps(): HipLearningGapRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM hip_learning_log ORDER BY occurrence_count DESC, last_seen_at DESC LIMIT 40')
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      handoverId: String(r.handover_id),
      machineId: String(r.machine_id),
      department: String(r.department),
      gapCategory: String(r.gap_category),
      description: String(r.description),
      occurrenceCount: Number(r.occurrence_count),
      lastSeenAt: String(r.last_seen_at),
    }));
  }

  public recordUnauthorizedRejection(input: {
    handoverId: string | null;
    actorRole: string;
    actorName: string;
    attemptedAction: string;
    reason: string;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
         VALUES (?, ?, ?, ?, 'UNAUTHORIZED_ACTION_REJECTED', ?, ?, ?)`
      )
      .run(
        `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        input.handoverId,
        input.actorRole,
        input.actorName,
        `Rejected unauthorized request (${input.attemptedAction}): ${input.reason}`,
        JSON.stringify({ attemptedAction: input.attemptedAction, reason: input.reason }),
        now
      );
  }

  public recordBenchmarkRun(input: Omit<BenchmarkRunRecord, 'id' | 'createdAt'>): BenchmarkRunRecord {
    const id = `BMK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO benchmark_runs (
          id, mode, scenario_label, handover_duration_minutes,
          obligations_expected, obligations_discovered,
          contradictions_expected, contradictions_caught,
          comprehension_verified_count, comprehension_total_count,
          interruption_latency_ms, voice_response_latency_ms, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.mode,
        input.scenarioLabel,
        input.handoverDurationMinutes,
        input.obligationsExpected,
        input.obligationsDiscovered,
        input.contradictionsExpected,
        input.contradictionsCaught,
        input.comprehensionVerifiedCount,
        input.comprehensionTotalCount,
        input.interruptionLatencyMs,
        input.voiceResponseLatencyMs,
        input.notes,
        now
      );

    return { ...input, id, createdAt: now };
  }

  public listBenchmarkRuns(): BenchmarkRunRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM benchmark_runs ORDER BY created_at DESC LIMIT 50')
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      mode: r.mode as 'manual_baseline' | 'ai_assisted',
      scenarioLabel: String(r.scenario_label),
      handoverDurationMinutes: Number(r.handover_duration_minutes),
      obligationsExpected: Number(r.obligations_expected),
      obligationsDiscovered: Number(r.obligations_discovered),
      contradictionsExpected: Number(r.contradictions_expected),
      contradictionsCaught: Number(r.contradictions_caught),
      comprehensionVerifiedCount: Number(r.comprehension_verified_count),
      comprehensionTotalCount: Number(r.comprehension_total_count),
      interruptionLatencyMs: r.interruption_latency_ms !== null ? Number(r.interruption_latency_ms) : null,
      voiceResponseLatencyMs: r.voice_response_latency_ms !== null ? Number(r.voice_response_latency_ms) : null,
      notes: String(r.notes),
      createdAt: String(r.created_at),
    }));
  }

  /**
   * Resets ONLY isolated demo records (is_demo = 1). Never deletes historical non-demo handovers!
   * When demoSessionId is provided, clears only that reviewer's isolated demo records.
   */
  public resetDemoWorkspace(demoSessionId?: string | null): {
    removedDemoHandovers: number;
    preservedHistoricalHandovers: number;
  } {
    const demoRows = demoSessionId
      ? (this.db
          .prepare('SELECT id FROM handovers WHERE is_demo = 1 AND (demo_session_id = ? OR demo_session_id IS NULL)')
          .all(demoSessionId) as Array<{ id: string }>)
      : (this.db.prepare('SELECT id FROM handovers WHERE is_demo = 1').all() as Array<{ id: string }>);

    const tx = this.db.transaction(() => {
      for (const row of demoRows) {
        this.db.prepare('DELETE FROM tool_executions WHERE handover_id = ?').run(row.id);
        this.db.prepare('DELETE FROM audit_events WHERE handover_id = ?').run(row.id);
        this.db.prepare('DELETE FROM handovers WHERE id = ?').run(row.id);
      }
    });
    tx();

    const preserved = (this.db.prepare('SELECT COUNT(*) as c FROM handovers WHERE is_demo = 0').get() as { c: number }).c;
    return {
      removedDemoHandovers: demoRows.length,
      preservedHistoricalHandovers: preserved,
    };
  }

  /**
   * Starts a fresh isolated demo handover scenario (is_demo = 1) grounded in MT-104, SOP-017,
   * QA-102, DS-205, and INC-008 without touching any non-demo historical records.
   */
  public startDemoScenario(demoSessionId?: string | null): HandoverRecord {
    this.resetDemoWorkspace(demoSessionId);

    const { handover } = this.createHandover({
      clientRequestId: `demo-workspace-${demoSessionId || 'shared'}-${Date.now()}`,
      shiftId: 'SHF-DEMO-L2',
      shiftLabel: 'Shift A -> Shift B (Line 2 Demo)',
      facilityArea: 'Production Floor — Line 2',
      outgoingEmployeeId: 'worker-out-01',
      outgoingWorkerName: 'Murugan K.',
      incomingEmployeeId: 'worker-in-01',
      incomingWorkerName: 'Priya S.',
      supervisorId: 'worker-sup-01',
      demoSessionId: demoSessionId ?? null,
      language: SupportedLanguage.ENGLISH,
      isSample: false,
      isDemo: true,
      instructions: [
        {
          machineId: 'Machine 04',
          workArea: 'Production Floor — Line 2',
          operationalIssue:
            'Spindle overheating and bearing vibration recorded under maintenance ticket MT-104; outgoing worker initially claimed Machine 04 was ready.',
          severity: SeverityLevel.CRITICAL,
          responsibleTeam: 'Maintenance Team',
          pendingAction: 'Keep Machine 04 locked out until Maintenance clears ticket MT-104 per SOP-017.',
          criticalRestriction:
            'Do not restart Machine 04 until Maintenance inspects spindle bearings and closes ticket MT-104 per SOP-017.',
          originalTranscript:
            'Everything is fine. Machine 04 is ready for production. [Reconciled against MT-104 and SOP-017]',
          confirmedSummary:
            'Machine 04 has open maintenance hold MT-104 (spindle overheating & bearing vibration). Do NOT restart until Maintenance clearance under SOP-017.',
          language: SupportedLanguage.ENGLISH,
          processingEngine: 'local_rule_engine',
          inputSource: SpeechProviderId.DEMO_SCENARIO,
          evidenceIds: ['MT-104', 'SOP-017'],
        },
        {
          machineId: 'Batch B102 / Order O205',
          workArea: 'Quality & Dispatch Bay',
          operationalIssue:
            'Discovered omitted QA hold (QA-102) on Batch B102 and unresolved dispatch responsibility for Order O205 (DS-205).',
          severity: SeverityLevel.CRITICAL,
          responsibleTeam: 'Quality Assurance & Dispatch',
          pendingAction:
            'Hold Batch B102 in quarantine pending QA-102 quality approval before releasing Order O205 (DS-205).',
          criticalRestriction:
            'Batch B102 / Order O205 must not be dispatched before Quality Assurance approval (QA-102).',
          originalTranscript:
            '[Proactively discovered pending enterprise obligations QA-102 and DS-205 (Order O205) omitted from verbal handover]',
          confirmedSummary:
            'Batch B102 is on active quality hold (QA-102); Order O205 dispatch (DS-205) is blocked until quality approval.',
          language: SupportedLanguage.ENGLISH,
          processingEngine: 'local_rule_engine',
          inputSource: SpeechProviderId.DEMO_SCENARIO,
          evidenceIds: ['QA-102', 'DS-205'],
        },
        {
          machineId: 'Machine 02',
          workArea: 'Production Floor — Line 1',
          operationalIssue: 'Active cooling sensor drift alarm under incident log INC-008.',
          severity: SeverityLevel.HIGH,
          responsibleTeam: 'Instrumentation & Reliability',
          pendingAction: 'Monitor thermal readout every 30 minutes and keep INC-008 open until calibration sign-off.',
          criticalRestriction:
            'Do not mute cooling alarm or exceed 80% load on Machine 02 until INC-008 calibration completes.',
          originalTranscript: '[Proactively discovered open incident INC-008 for Machine 02]',
          confirmedSummary:
            'Machine 02 has open incident INC-008 (cooling sensor drift); monitor every 30 minutes and restrict load.',
          language: SupportedLanguage.ENGLISH,
          processingEngine: 'local_rule_engine',
          inputSource: SpeechProviderId.DEMO_SCENARIO,
          evidenceIds: ['INC-008'],
        },
      ],
    });

    const now = new Date().toISOString();
    this.saveEvidenceFindings(handover.id, [
      {
        id: `FND-DEMO-CONTRADICTION-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        handoverId: handover.id,
        claimText: 'Everything is fine. Machine 04 is ready for production.',
        status: EvidenceFindingStatus.CONTRADICTED,
        severity: SeverityLevel.CRITICAL,
        summary: 'Contradiction detected on Machine 04 against MT-104 and SOP-017.',
        rationale:
          'MT-104 records open spindle overheating and bearing vibration; SOP-017 mandates lockout until Maintenance clearance.',
        evidenceIds: ['MT-104', 'SOP-017'],
        blocking: true,
        createdAt: now,
      },
      {
        id: `FND-DEMO-MISSING-QA102-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        handoverId: handover.id,
        claimText: 'Everything is fine. Machine 04 is ready for production.',
        status: EvidenceFindingStatus.MISSING_OBLIGATION,
        severity: SeverityLevel.CRITICAL,
        summary: 'Proactively discovered omitted QA hold QA-102 (Batch B102).',
        rationale: 'Batch B102 is on active Quality Assurance hold pending lab sign-off.',
        evidenceIds: ['QA-102'],
        blocking: true,
        createdAt: now,
      },
      {
        id: `FND-DEMO-MISSING-DS205-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        handoverId: handover.id,
        claimText: 'Everything is fine. Machine 04 is ready for production.',
        status: EvidenceFindingStatus.MISSING_OBLIGATION,
        severity: SeverityLevel.HIGH,
        summary: 'Proactively discovered omitted dispatch block DS-205 (Batch B102).',
        rationale: 'Dispatch DS-205 is blocked pending QA-102 lab release.',
        evidenceIds: ['DS-205'],
        blocking: true,
        createdAt: now,
      },
      {
        id: `FND-DEMO-MISSING-INC008-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        handoverId: handover.id,
        claimText: 'Everything is fine. Machine 04 is ready for production.',
        status: EvidenceFindingStatus.MISSING_OBLIGATION,
        severity: SeverityLevel.HIGH,
        summary: 'Proactively discovered omitted incident log INC-008 (Machine 02).',
        rationale: 'Machine 02 cooling sensor drift alarm remains open for calibration.',
        evidenceIds: ['INC-008'],
        blocking: true,
        createdAt: now,
      },
    ]);

    return this.getHandoverById(handover.id)!;
  }

  public getSupervisorSummary(workspace: 'live' | 'demo' | 'all' = 'all'): SupervisorSummary {
    const hFilter =
      workspace === 'live' ? 'h.is_demo = 0' : workspace === 'demo' ? 'h.is_demo = 1' : '1 = 1';
    const hWhere = `WHERE ${hFilter}`;

    const totalHandovers = (
      this.db.prepare(`SELECT COUNT(*) as c FROM handovers h ${hWhere}`).get() as { c: number }
    ).c;
    const pendingHandovers = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM handovers h WHERE ${hFilter} AND h.status IN ('pending_briefing', 'verification_in_progress')`
        )
        .get() as { c: number }
    ).c;
    const acknowledgedHandovers = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM handovers h WHERE ${hFilter} AND h.status IN ('acknowledged', 'transferred')`
        )
        .get() as { c: number }
    ).c;
    const transferredHandovers = (
      this.db
        .prepare(`SELECT COUNT(*) as c FROM handovers h WHERE ${hFilter} AND h.status = 'transferred'`)
        .get() as { c: number }
    ).c;

    const totalInstructions = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM handover_instructions hi JOIN handovers h ON h.id = hi.handover_id WHERE ${hFilter}`
        )
        .get() as { c: number }
    ).c;
    const verifiedInstructions = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM handover_instructions hi JOIN handovers h ON h.id = hi.handover_id WHERE ${hFilter} AND hi.verification_status IN ('correct', 'manually_acknowledged')`
        )
        .get() as { c: number }
    ).c;
    const unresolvedInstructions = totalInstructions - verifiedInstructions;

    const evidenceLinkedInstructions = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM handover_instructions hi JOIN handovers h ON h.id = hi.handover_id WHERE ${hFilter} AND hi.evidence_ids_json IS NOT NULL AND hi.evidence_ids_json != '[]' AND hi.evidence_ids_json != ''`
        )
        .get() as { c: number }
    ).c;

    const criticalUnresolvedInstructions = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM handover_instructions hi JOIN handovers h ON h.id = hi.handover_id WHERE ${hFilter} AND hi.severity = 'critical' AND hi.verification_status NOT IN ('correct', 'manually_acknowledged')`
        )
        .get() as { c: number }
    ).c;

    const escalatedCases = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM escalations e JOIN handovers h ON h.id = e.handover_id WHERE ${hFilter} AND e.status = 'open'`
        )
        .get() as { c: number }
    ).c;

    const pendingTransfers = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM responsibility_transfers rt JOIN handovers h ON h.id = rt.handover_id WHERE ${hFilter} AND rt.status = 'pending_supervisor_approval'`
        )
        .get() as { c: number }
    ).c;
    const pendingSupervisorApprovals = escalatedCases + pendingTransfers;

    const totalVerificationAttempts = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM verification_attempts va JOIN handovers h ON h.id = va.handover_id WHERE ${hFilter}`
        )
        .get() as { c: number }
    ).c;
    const correctVerificationAttempts = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM verification_attempts va JOIN handovers h ON h.id = va.handover_id WHERE ${hFilter} AND va.outcome = 'correct'`
        )
        .get() as { c: number }
    ).c;
    const incorrectVerificationAttempts = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM verification_attempts va JOIN handovers h ON h.id = va.handover_id WHERE ${hFilter} AND va.outcome = 'incorrect'`
        )
        .get() as { c: number }
    ).c;
    const ambiguousVerificationAttempts = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM verification_attempts va JOIN handovers h ON h.id = va.handover_id WHERE ${hFilter} AND va.outcome = 'ambiguous'`
        )
        .get() as { c: number }
    ).c;

    const contradictionsDetected = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM evidence_findings ef JOIN handovers h ON h.id = ef.handover_id WHERE ${hFilter} AND ef.status = 'contradicted'`
        )
        .get() as { c: number }
    ).c;
    const missingObligationsDiscovered = (
      this.db
        .prepare(
          `SELECT COUNT(*) as c FROM evidence_findings ef JOIN handovers h ON h.id = ef.handover_id WHERE ${hFilter} AND ef.status = 'missing_obligation'`
        )
        .get() as { c: number }
    ).c;
    const unauthorizedActionsBlocked = (
      this.db
        .prepare("SELECT COUNT(*) as c FROM audit_events WHERE event_type = 'UNAUTHORIZED_ACTION_REJECTED'")
        .get() as { c: number }
    ).c;

    // Measured completion time from persisted transferred handovers only
    const transferredRows = this.db
      .prepare(
        `SELECT h.created_at, h.updated_at FROM handovers h WHERE ${hFilter} AND h.status = 'transferred'`
      )
      .all() as Array<{ created_at: string; updated_at: string }>;
    let avgCompletionMinutes: number | null = null;
    if (transferredRows.length > 0) {
      const durations = transferredRows
        .map((r) => Math.max(0.1, (Date.parse(r.updated_at) - Date.parse(r.created_at)) / 60000))
        .filter((v) => Number.isFinite(v));
      if (durations.length > 0) {
        avgCompletionMinutes = Number(
          (durations.reduce((sum, v) => sum + v, 0) / durations.length).toFixed(1)
        );
      }
    }

    // Measured backend tool execution latency
    const latencyRow = this.db
      .prepare(
        workspace === 'all'
          ? 'SELECT AVG(latency_ms) as avg_ms, COUNT(*) as c FROM tool_executions'
          : `SELECT AVG(te.latency_ms) as avg_ms, COUNT(*) as c
             FROM tool_executions te
             LEFT JOIN handovers h ON h.id = te.handover_id
             WHERE (te.handover_id IS NULL OR ${hFilter})`
      )
      .get() as { avg_ms: number | null; c: number };
    const avgToolLatencyMs =
      latencyRow.c > 0 && latencyRow.avg_ms != null ? Math.round(latencyRow.avg_ms) : null;

    const evidenceTraceabilityPercent =
      totalInstructions > 0
        ? Math.round((evidenceLinkedInstructions / totalInstructions) * 100)
        : null;
    const handoverCompletionRatePercent =
      totalHandovers > 0 ? Math.round((transferredHandovers / totalHandovers) * 100) : null;

    const auditRows = (
      workspace === 'all'
        ? this.db.prepare('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 40').all()
        : this.db
            .prepare(
              `SELECT ae.* FROM audit_events ae
               LEFT JOIN handovers h ON h.id = ae.handover_id
               WHERE (ae.handover_id IS NULL OR ${hFilter})
               ORDER BY ae.created_at DESC LIMIT 40`
            )
            .all()
    ) as Array<Record<string, unknown>>;

    return {
      workspace,
      totalHandovers,
      pendingHandovers,
      acknowledgedHandovers,
      transferredHandovers,
      unresolvedInstructions,
      escalatedCases,
      totalVerificationAttempts,
      contradictionsDetected,
      missingObligationsDiscovered,
      unauthorizedActionsBlocked,
      pendingSupervisorApprovals,
      criticalUnresolvedIssues: criticalUnresolvedInstructions + contradictionsDetected,
      correctVerificationAttempts,
      incorrectVerificationAttempts,
      ambiguousVerificationAttempts,
      evidenceTraceabilityPercent,
      handoverCompletionRatePercent,
      avgCompletionMinutes,
      avgToolLatencyMs,
      totalInstructions,
      verifiedInstructions,
      recentAuditEvents: auditRows.map((a) => this.mapAuditRow(a)),
      learningGaps: this.listLearningGaps(),
    };
  }

  private mapEscalationRow(e: Record<string, unknown>): EscalationRecord {
    let evidenceIds: string[] = [];
    try {
      const parsed = JSON.parse(String(e.evidence_ids_json || '[]'));
      if (Array.isArray(parsed)) evidenceIds = parsed.map(String);
    } catch {
      evidenceIds = [];
    }
    return {
      id: String(e.id),
      handoverId: String(e.handover_id),
      instructionId: String(e.instruction_id),
      reason: String(e.reason),
      status: e.status as 'open' | 'reverification_requested' | 'manually_acknowledged',
      supervisorName: e.supervisor_name ? String(e.supervisor_name) : null,
      supervisorNote: e.supervisor_note ? String(e.supervisor_note) : null,
      evidenceIds,
      assignedRole: e.assigned_role ? String(e.assigned_role) : 'supervisor',
      resolvedAt: e.resolved_at ? String(e.resolved_at) : null,
      createdAt: String(e.created_at),
    };
  }

  private mapTransferRow(t: Record<string, unknown>): ResponsibilityTransferRecord {
    let unresolvedConditions: string[] = [];
    try {
      const parsed = JSON.parse(String(t.unresolved_conditions_json || '[]'));
      if (Array.isArray(parsed)) unresolvedConditions = parsed.map(String);
    } catch {
      unresolvedConditions = [];
    }
    return {
      id: String(t.id),
      handoverId: String(t.handover_id),
      outgoingWorkerName: String(t.outgoing_worker_name),
      incomingWorkerName: String(t.incoming_worker_name),
      status: t.status as ResponsibilityTransferRecord['status'],
      unresolvedConditions,
      summary: String(t.summary),
      proposedBy: String(t.proposed_by),
      proposedAt: String(t.proposed_at),
      supervisorName: t.supervisor_name ? String(t.supervisor_name) : null,
      supervisorNote: t.supervisor_note ? String(t.supervisor_note) : null,
      approvedAt: t.approved_at ? String(t.approved_at) : null,
    };
  }

  private hydrateHandoverRow(row: Record<string, unknown>, includeChildren: boolean): HandoverRecord {
    const handoverId = String(row.id);
    const instRows = this.db
      .prepare('SELECT * FROM handover_instructions WHERE handover_id = ? ORDER BY sequence_number ASC')
      .all(handoverId) as Array<Record<string, unknown>>;

    const instructions: HandoverInstructionRecord[] = instRows.map((i) => {
      let evidenceIds: string[] = [];
      try {
        const parsed = JSON.parse(String(i.evidence_ids_json || '[]'));
        if (Array.isArray(parsed)) evidenceIds = parsed.map(String);
      } catch {
        evidenceIds = [];
      }
      return {
        id: String(i.id),
        handoverId: String(i.handover_id),
        sequenceNumber: Number(i.sequence_number),
        machineId: String(i.machine_id),
        workArea: String(i.work_area),
        operationalIssue: String(i.operational_issue),
        severity: i.severity as SeverityLevel,
        responsibleTeam: String(i.responsible_team),
        pendingAction: String(i.pending_action),
        criticalRestriction: String(i.critical_restriction),
        originalTranscript: String(i.original_transcript),
        confirmedSummary: String(i.confirmed_summary),
        language: i.language as SupportedLanguage,
        processingEngine: i.processing_engine as 'gemini_ai' | 'local_rule_engine' | 'sample_data',
        inputSource: i.input_source as SpeechProviderId,
        verificationQuestion: String(i.verification_question),
        verificationStatus: i.verification_status as VerificationOutcome,
        comprehensionAttempts: Number(i.comprehension_attempts),
        recognitionFailures: Number(i.recognition_failures),
        acknowledgedBy: i.acknowledged_by ? String(i.acknowledged_by) : null,
        acknowledgedAt: i.acknowledged_at ? String(i.acknowledged_at) : null,
        evidenceIds,
        createdAt: String(i.created_at),
      };
    });

    const record: HandoverRecord = {
      id: handoverId,
      clientRequestId: String(row.client_request_id),
      shiftId: row.shift_id ? String(row.shift_id) : null,
      shiftLabel: String(row.shift_label),
      facilityArea: String(row.facility_area),
      outgoingEmployeeId: row.outgoing_employee_id ? String(row.outgoing_employee_id) : null,
      outgoingWorkerName: String(row.outgoing_worker_name),
      incomingEmployeeId: row.incoming_employee_id ? String(row.incoming_employee_id) : null,
      incomingWorkerName: row.incoming_worker_name ? String(row.incoming_worker_name) : null,
      supervisorId: row.supervisor_id ? String(row.supervisor_id) : null,
      demoSessionId: row.demo_session_id ? String(row.demo_session_id) : null,
      language: row.language as SupportedLanguage,
      status: row.status as HandoverStatus,
      isSample: Boolean(row.is_sample),
      isDemo: Boolean(row.is_demo),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      instructions,
      evidenceFindings: this.getFindingsForHandover(handoverId),
    };

    const transferRow = this.db
      .prepare('SELECT * FROM responsibility_transfers WHERE handover_id = ? ORDER BY proposed_at DESC LIMIT 1')
      .get(handoverId) as Record<string, unknown> | undefined;
    record.responsibilityTransfer = transferRow ? this.mapTransferRow(transferRow) : null;

    if (includeChildren) {
      const attemptRows = this.db
        .prepare('SELECT * FROM verification_attempts WHERE handover_id = ? ORDER BY created_at ASC')
        .all(handoverId) as Array<Record<string, unknown>>;
      record.verificationAttempts = attemptRows.map((a) => ({
        id: String(a.id),
        handoverId: String(a.handover_id),
        instructionId: String(a.instruction_id),
        workerName: String(a.worker_name),
        questionText: String(a.question_text),
        workerResponse: String(a.worker_response),
        language: a.language as SupportedLanguage,
        inputSource: a.input_source as SpeechProviderId,
        outcome: a.outcome as VerificationOutcome,
        evaluationEngine: a.evaluation_engine as
          | 'deterministic_vhip'
          | 'gemini_semantic_plus_vhip'
          | 'supervisor_manual',
        rationale: String(a.rationale),
        followUpPrompt: String(a.follow_up_prompt),
        createdAt: String(a.created_at),
      }));

      const escRows = this.db
        .prepare('SELECT * FROM escalations WHERE handover_id = ? ORDER BY created_at DESC')
        .all(handoverId) as Array<Record<string, unknown>>;
      record.escalations = escRows.map((e) => this.mapEscalationRow(e));

      const auditRows = this.db
        .prepare('SELECT * FROM audit_events WHERE handover_id = ? ORDER BY created_at DESC')
        .all(handoverId) as Array<Record<string, unknown>>;
      record.auditEvents = auditRows.map((a) => this.mapAuditRow(a));
    }

    return record;
  }

  private mapAuditRow(a: Record<string, unknown>): AuditEventRecord {
    return {
      id: String(a.id),
      handoverId: a.handover_id ? String(a.handover_id) : null,
      actorRole: String(a.actor_role),
      actorName: String(a.actor_name),
      eventType: String(a.event_type),
      summary: String(a.summary),
      detailsJson: a.details_json ? String(a.details_json) : null,
      createdAt: String(a.created_at),
    };
  }

  public close(): void {
    this.db.close();
  }
}
