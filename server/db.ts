import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AuditEventRecord,
  DemoWorker,
  EscalationRecord,
  HandoverInstructionRecord,
  HandoverRecord,
  HandoverStatus,
  SeverityLevel,
  SpeechProviderId,
  SupervisorSummary,
  SupportedLanguage,
  UserRole,
  VerificationAttemptRecord,
  VerificationOutcome,
} from '../src/shared/types';
import { generateVerificationQuestion, MAX_COMPREHENSION_ATTEMPTS } from '../src/shared/vhipEngine';

export interface CreateHandoverInput {
  clientRequestId: string;
  shiftLabel: string;
  facilityArea: string;
  outgoingWorkerName: string;
  incomingWorkerName?: string | null;
  language: SupportedLanguage;
  isSample?: boolean;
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

export class ShiftShieldDatabase {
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

      CREATE INDEX IF NOT EXISTS idx_handovers_created_at ON handovers(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_instructions_handover_id ON handover_instructions(handover_id);
      CREATE INDEX IF NOT EXISTS idx_attempts_handover_id ON verification_attempts(handover_id);
      CREATE INDEX IF NOT EXISTS idx_escalations_handover_id ON escalations(handover_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_events(created_at DESC);
    `);
  }

  private seedDemoWorkers(): void {
    const countRow = this.db.prepare('SELECT COUNT(*) as count FROM demo_workers').get() as { count: number };
    if (countRow.count > 0) return;

    const insert = this.db.prepare(`
      INSERT INTO demo_workers (id, name, role, badge_code, shift_label, facility_area)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const workers: DemoWorker[] = [
      {
        id: 'worker-out-01',
        name: 'Murugan K.',
        role: UserRole.OUTGOING_WORKER,
        badgeCode: 'OP-1042',
        shiftLabel: 'Shift A (06:00 - 14:00)',
        facilityArea: 'Spinning Floor — Bay B',
      },
      {
        id: 'worker-in-01',
        name: 'Priya S.',
        role: UserRole.INCOMING_WORKER,
        badgeCode: 'OP-2087',
        shiftLabel: 'Shift B (14:00 - 22:00)',
        facilityArea: 'Spinning Floor — Bay B',
      },
      {
        id: 'worker-sup-01',
        name: 'Rajeshwari N.',
        role: UserRole.SUPERVISOR,
        badgeCode: 'SUP-019',
        shiftLabel: 'Floor Operations Lead',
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

  public createHandover(input: CreateHandoverInput): { handover: HandoverRecord; duplicatePrevented: boolean } {
    // Idempotency check to prevent duplicate submissions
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
        id, client_request_id, shift_label, facility_area, outgoing_worker_name,
        incoming_worker_name, language, status, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertInstruction = this.db.prepare(`
      INSERT INTO handover_instructions (
        id, handover_id, sequence_number, machine_id, work_area, operational_issue,
        severity, responsible_team, pending_action, critical_restriction,
        original_transcript, confirmed_summary, language, processing_engine,
        input_source, verification_question, verification_status,
        comprehension_attempts, recognition_failures, acknowledged_by, acknowledged_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, NULL, ?)
    `);

    const insertAudit = this.db.prepare(`
      INSERT INTO audit_events (id, handover_id, actor_role, actor_name, event_type, summary, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      insertHandover.run(
        handoverId,
        input.clientRequestId,
        input.shiftLabel,
        input.facilityArea,
        input.outgoingWorkerName,
        input.incomingWorkerName ?? null,
        input.language,
        HandoverStatus.PENDING_BRIEFING,
        input.isSample ? 1 : 0,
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
          now
        );
      });

      insertAudit.run(
        `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        handoverId,
        UserRole.OUTGOING_WORKER,
        input.outgoingWorkerName,
        'HANDOVER_CONFIRMED_AND_SAVED',
        `Saved handover ${handoverId} with ${input.instructions.length} confirmed instruction(s).${input.isSample ? ' [SAMPLE DATA]' : ''}`,
        JSON.stringify({
          machines: input.instructions.map((i) => i.machineId),
          isSample: Boolean(input.isSample),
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
  }): HandoverRecord[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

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
        // Keep previous pending status on audio recognition failure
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

      if (mustEscalate) {
        const escId = `ESC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const reason = `Instruction for ${instructionRow.machine_id} reached ${nextCompAttempts} unresolved comprehension attempt(s). Last rationale: ${input.rationale}`;
        this.db
          .prepare(
            `INSERT INTO escalations (id, handover_id, instruction_id, reason, status, supervisor_name, supervisor_note, resolved_at, created_at)
             VALUES (?, ?, ?, ?, 'open', NULL, NULL, NULL, ?)`
          )
          .run(escId, input.handoverId, input.instructionId, reason, now);

        createdEscalation = {
          id: escId,
          handoverId: input.handoverId,
          instructionId: input.instructionId,
          reason,
          status: 'open',
          supervisorName: null,
          supervisorNote: null,
          resolvedAt: null,
          createdAt: now,
        };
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
        .prepare(
          `UPDATE handovers SET status = ?, incoming_worker_name = ?, updated_at = ? WHERE id = ?`
        )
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
        // Reset status to pending so incoming worker can attempt again, WITHOUT deleting previous attempts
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
        // Clearly attributed to supervisor; never erases prior failed verification attempts
        const attributedName = `${input.supervisorName} (Supervisor manual acknowledgment)`;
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

      // Recompute parent handover status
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
        request_reverification: `Supervisor requested another verification attempt. Note: ${input.note}`,
        manual_acknowledge: `Supervisor recorded manual communication acknowledgment (prior failed attempts preserved). Note: ${input.note}`,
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

  public getSupervisorSummary(): SupervisorSummary {
    const totalHandovers = (this.db.prepare('SELECT COUNT(*) as c FROM handovers').get() as { c: number }).c;
    const pendingHandovers = (
      this.db
        .prepare("SELECT COUNT(*) as c FROM handovers WHERE status IN ('pending_briefing', 'verification_in_progress')")
        .get() as { c: number }
    ).c;
    const acknowledgedHandovers = (
      this.db.prepare("SELECT COUNT(*) as c FROM handovers WHERE status = 'acknowledged'").get() as { c: number }
    ).c;
    const unresolvedInstructions = (
      this.db
        .prepare(
          "SELECT COUNT(*) as c FROM handover_instructions WHERE verification_status NOT IN ('correct', 'manually_acknowledged')"
        )
        .get() as { c: number }
    ).c;
    const escalatedCases = (
      this.db.prepare("SELECT COUNT(*) as c FROM escalations WHERE status = 'open'").get() as { c: number }
    ).c;
    const totalVerificationAttempts = (
      this.db.prepare('SELECT COUNT(*) as c FROM verification_attempts').get() as { c: number }
    ).c;

    const auditRows = this.db
      .prepare('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 40')
      .all() as Array<Record<string, unknown>>;

    return {
      totalHandovers,
      pendingHandovers,
      acknowledgedHandovers,
      unresolvedInstructions,
      escalatedCases,
      totalVerificationAttempts,
      recentAuditEvents: auditRows.map(this.mapAuditRow),
    };
  }

  private hydrateHandoverRow(row: Record<string, unknown>, includeChildren: boolean): HandoverRecord {
    const handoverId = String(row.id);
    const instRows = this.db
      .prepare('SELECT * FROM handover_instructions WHERE handover_id = ? ORDER BY sequence_number ASC')
      .all(handoverId) as Array<Record<string, unknown>>;

    const instructions: HandoverInstructionRecord[] = instRows.map((i) => ({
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
      createdAt: String(i.created_at),
    }));

    const record: HandoverRecord = {
      id: handoverId,
      clientRequestId: String(row.client_request_id),
      shiftLabel: String(row.shift_label),
      facilityArea: String(row.facility_area),
      outgoingWorkerName: String(row.outgoing_worker_name),
      incomingWorkerName: row.incoming_worker_name ? String(row.incoming_worker_name) : null,
      language: row.language as SupportedLanguage,
      status: row.status as HandoverStatus,
      isSample: Boolean(row.is_sample),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      instructions,
    };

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
      record.escalations = escRows.map((e) => ({
        id: String(e.id),
        handoverId: String(e.handover_id),
        instructionId: String(e.instruction_id),
        reason: String(e.reason),
        status: e.status as 'open' | 'reverification_requested' | 'manually_acknowledged',
        supervisorName: e.supervisor_name ? String(e.supervisor_name) : null,
        supervisorNote: e.supervisor_note ? String(e.supervisor_note) : null,
        resolvedAt: e.resolved_at ? String(e.resolved_at) : null,
        createdAt: String(e.created_at),
      }));

      const auditRows = this.db
        .prepare('SELECT * FROM audit_events WHERE handover_id = ? ORDER BY created_at DESC')
        .all(handoverId) as Array<Record<string, unknown>>;
      record.auditEvents = auditRows.map(this.mapAuditRow);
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
