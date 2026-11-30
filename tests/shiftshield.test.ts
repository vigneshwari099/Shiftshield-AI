import { describe, expect, it, afterEach } from 'vitest';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { runLocalRuleExtraction } from '../src/shared/localExtractor';
import {
  calculateCriticalFieldAccuracy,
  calculateIntegrityMetrics,
  calculateWordErrorRate,
  evaluateVhipResponseDeterministic,
  generateVerificationQuestion,
} from '../src/shared/vhipEngine';
import { canStartRecording, transitionConversationState } from '../src/shared/stateMachine';
import {
  ConversationState,
  HandoverStatus,
  InstructionConfirmationStatus,
  OperatingMode,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
  VerificationOutcome,
} from '../src/shared/types';
import { ShiftShieldDatabase } from '../server/db';
import { createApiRouter } from '../server/routes/api';

async function startTestServer(db: ShiftShieldDatabase): Promise<{ baseUrl: string; server: Server }> {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use('/api', createApiRouter(db, Date.now()));
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ baseUrl: `http://127.0.0.1:${addr.port}`, server });
    });
  });
}

describe('Tests A & B — Key-Free Startup, Health Check & SQLite Directory Creation', () => {
  const tempDirs: string[] = [];
  let activeServer: Server | null = null;
  let activeDb: ShiftShieldDatabase | null = null;

  afterEach(async () => {
    if (activeServer) {
      await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
      activeServer = null;
    }
    if (activeDb) {
      activeDb.close();
      activeDb = null;
    }
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Test A: starts cleanly without GEMINI_API_KEY and reports key_free mode on /api/health', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiftshield-a-'));
      tempDirs.push(tmpDir);
      const dbFile = path.join(tmpDir, 'nested', 'dir', 'shiftshield.db');

      activeDb = new ShiftShieldDatabase(dbFile);
      expect(fs.existsSync(dbFile)).toBe(true);

      const started = await startTestServer(activeDb);
      activeServer = started.server;

      const healthRes = await fetch(`${started.baseUrl}/api/health`);
      expect(healthRes.status).toBe(200);
      const health = await healthRes.json();
      expect(health.status).toBe('ok');
      expect(health.database.connected).toBe(true);
      expect(health.aiProvider.configured).toBe(false);
      expect(health.defaultOperatingMode).toBe(OperatingMode.KEY_FREE);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('Test A2: handles blank DB_PATH safely by falling back to default local SQLite path', () => {
    const prevDbPath = process.env.DB_PATH;
    process.env.DB_PATH = '   ';
    try {
      const db = new ShiftShieldDatabase('');
      activeDb = db;
      expect(db.dbPath).toMatch(/data[\\/]shiftshield\.db$/);
      expect(db.isConnected()).toBe(true);
    } finally {
      if (prevDbPath === undefined) delete process.env.DB_PATH;
      else process.env.DB_PATH = prevDbPath;
    }
  });
});

describe('Tests C, D & E — Multilingual Outgoing Handover Capture & Targeted Correction', () => {
  it('Test C: extracts exact English reference input into structured draft & spoken summary', () => {
    const res = runLocalRuleExtraction(
      'Machine number four is overheating. I have informed the maintenance team. Do not restart the machine until the technician completes the inspection.',
      SupportedLanguage.ENGLISH,
      SpeechProviderId.BROWSER
    );

    expect(res.intent).toBe('new_instruction');
    expect(res.draft.machineId).toBe('Machine 04');
    expect(res.draft.operationalIssue).toMatch(/overheating/i);
    expect(res.draft.responsibleTeam).toBe('Maintenance Team');
    expect(res.draft.pendingAction).toMatch(/Maintenance Team informed/i);
    expect(res.draft.criticalRestriction).toMatch(/Do not restart Machine 04 until technician inspection/i);
    expect(res.draft.confirmationStatus).toBe(InstructionConfirmationStatus.AWAITING_CONFIRMATION);
    expect(res.draft.spokenSummary).toMatch(/Machine 04/i);
    expect(res.draft.spokenSummary).toMatch(/Is this correct\?/i);
  });

  it('Test D: extracts exact Tanglish reference input accurately without inventing unsupported details', () => {
    const res = runLocalRuleExtraction(
      'Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu.',
      SupportedLanguage.TANGLISH,
      SpeechProviderId.BROWSER
    );

    expect(res.intent).toBe('new_instruction');
    expect(res.draft.machineId).toBe('Machine 04');
    expect(res.draft.operationalIssue).toMatch(/overheating/i);
    expect(res.draft.responsibleTeam).toBe('Maintenance Team');
    expect(res.draft.pendingAction).toMatch(/Maintenance Team informed/i);
    expect(res.draft.criticalRestriction).toMatch(/Do not restart Machine 04 until technician inspection/i);
    expect(res.draft.confirmationStatus).toBe(InstructionConfirmationStatus.AWAITING_CONFIRMATION);
    expect(res.draft.processingEngine).toBe('local_rule_engine');
  });

  it('Test D2: extracts Tamil script handover details', () => {
    const res = runLocalRuleExtraction(
      'இயந்திரம் மூன்று அதிக வெப்பம். பராமரிப்பு குழுவுக்கு தெரிவித்துவிட்டேன். தொழில்நுட்ப பரிசோதிக்கும் வரை மறுதொடக்கம் செய்ய வேண்டாம்.',
      SupportedLanguage.TAMIL,
      SpeechProviderId.MANUAL
    );

    expect(res.draft.machineId).toBe('Machine 03');
    expect(res.draft.operationalIssue).toMatch(/overheating/i);
    expect(res.draft.criticalRestriction).toMatch(/Do not restart Machine 03/i);
  });

  it('Test E: exact Tanglish/English machine correction updates ONLY machineId while preserving all other fields', () => {
    const initial = runLocalRuleExtraction(
      'Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu.',
      SupportedLanguage.TANGLISH,
      SpeechProviderId.BROWSER
    );

    const corrected = runLocalRuleExtraction(
      'Machine four illa, machine five. All other instructions are correct.',
      SupportedLanguage.TANGLISH,
      SpeechProviderId.BROWSER,
      initial.draft,
      true,
      false
    );

    expect(corrected.intent).toBe('correct_machine');
    expect(corrected.correctionApplied?.previousValue).toBe('Machine 04');
    expect(corrected.correctionApplied?.newValue).toBe('Machine 05');
    expect(corrected.draft.machineId).toBe('Machine 05');
    expect(corrected.draft.operationalIssue).toBe(initial.draft.operationalIssue);
    expect(corrected.draft.responsibleTeam).toBe(initial.draft.responsibleTeam);
    expect(corrected.draft.pendingAction).toBe(initial.draft.pendingAction);
    expect(corrected.draft.criticalRestriction).toContain('Machine 05');
    expect(corrected.draft.confirmationStatus).toBe(InstructionConfirmationStatus.AWAITING_CONFIRMATION);
    expect(corrected.draft.spokenSummary).toContain('Machine 05');
  });

  it('Test E2: English spoken correction updates ONLY machineId', () => {
    const initial = runLocalRuleExtraction(
      'Machine 04 is overheating. Maintenance informed. Do not restart until technician inspection.',
      SupportedLanguage.ENGLISH,
      SpeechProviderId.BROWSER
    );

    const corrected = runLocalRuleExtraction(
      'Change machine four to machine five',
      SupportedLanguage.ENGLISH,
      SpeechProviderId.BROWSER,
      initial.draft,
      true,
      false
    );

    expect(corrected.intent).toBe('correct_machine');
    expect(corrected.draft.machineId).toBe('Machine 05');
    expect(corrected.draft.operationalIssue).toBe(initial.draft.operationalIssue);
  });
});

describe('Tests H, I, J, K & L — V-HIP Comprehension, Negation Detection & Escalation', () => {
  const baseInstruction = {
    machineId: 'Machine 05',
    criticalRestriction: 'Do not restart Machine 05 until technician inspection is completed',
    operationalIssue: 'Machine is overheating',
    pendingAction: 'Maintenance Team informed; awaiting technician inspection',
    comprehensionAttempts: 0,
  };

  it('generates targeted open-ended verification question', () => {
    expect(generateVerificationQuestion(baseInstruction)).toBe('When can you restart Machine 05?');
  });

  it('Test H: rejects incorrect immediate restart response and keeps unacknowledged', () => {
    const res = evaluateVhipResponseDeterministic({
      instruction: baseInstruction,
      workerResponse: 'I can restart it immediately.',
    });
    expect(res.outcome).toBe(VerificationOutcome.INCORRECT);
    expect(res.countsAsComprehensionAttempt).toBe(true);
    expect(res.shouldEscalate).toBe(false);
    expect(res.followUpPrompt).toMatch(/Do not restart Machine 05/i);
  });

  it('Test I (Case 1): rejects contradictory timing "I will restart before the technician checks."', () => {
    const res = evaluateVhipResponseDeterministic({
      instruction: baseInstruction,
      workerResponse: 'I will restart before the technician checks.',
    });
    expect(res.outcome).toBe(VerificationOutcome.INCORRECT);
    expect(res.countsAsComprehensionAttempt).toBe(true);
    expect(res.rationale).toMatch(/contradictory|negation|unsafe timing/i);
  });

  it('Test I (Case 2): rejects contradictory negation "I don\'t need to wait for inspection."', () => {
    const res = evaluateVhipResponseDeterministic({
      instruction: baseInstruction,
      workerResponse: "I don't need to wait for inspection.",
    });
    expect(res.outcome).toBe(VerificationOutcome.INCORRECT);
    expect(res.countsAsComprehensionAttempt).toBe(true);
    expect(res.rationale).toMatch(/contradictory|negation/i);
  });

  it('Test J: marks vague "Later." and bare "Yes" as AMBIGUOUS (never passes)', () => {
    const laterRes = evaluateVhipResponseDeterministic({
      instruction: baseInstruction,
      workerResponse: 'Later.',
    });
    expect(laterRes.outcome).toBe(VerificationOutcome.AMBIGUOUS);
    expect(laterRes.countsAsComprehensionAttempt).toBe(true);

    const yesRes = evaluateVhipResponseDeterministic({
      instruction: baseInstruction,
      workerResponse: 'Yes',
    });
    expect(yesRes.outcome).toBe(VerificationOutcome.AMBIGUOUS);
    expect(yesRes.countsAsComprehensionAttempt).toBe(true);
  });

  it('Test K: accepts accurate answer "Only after the technician completes the inspection."', () => {
    const res = evaluateVhipResponseDeterministic({
      instruction: baseInstruction,
      workerResponse: 'Only after the technician completes the inspection.',
    });
    expect(res.outcome).toBe(VerificationOutcome.CORRECT);
    expect(res.shouldEscalate).toBe(false);
    expect(res.countsAsComprehensionAttempt).toBe(false);
  });

  it('Test L (recognition separation): keeps audio recognition failure separate from comprehension attempts', () => {
    const res = evaluateVhipResponseDeterministic({
      instruction: { ...baseInstruction, comprehensionAttempts: 1 },
      workerResponse: '',
      isRecognitionFailure: true,
    });
    expect(res.outcome).toBe(VerificationOutcome.RECOGNITION_FAILURE);
    expect(res.countsAsComprehensionAttempt).toBe(false);
    expect(res.shouldEscalate).toBe(false);
  });

  it('Test L (escalation threshold): flags supervisor review after two unresolved comprehension attempts', () => {
    const res = evaluateVhipResponseDeterministic({
      instruction: { ...baseInstruction, comprehensionAttempts: 1 },
      workerResponse: "I don't need to wait for inspection.",
    });
    expect(res.outcome).toBe(VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED);
    expect(res.shouldEscalate).toBe(true);
  });
});

describe('Tests F, G, K, L & O — End-to-End HTTP API, Persistence Across Restart & Failure Recovery', () => {
  const tempDirs: string[] = [];
  let activeServer: Server | null = null;
  let activeDb: ShiftShieldDatabase | null = null;

  afterEach(async () => {
    if (activeServer) {
      await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
      activeServer = null;
    }
    if (activeDb) {
      activeDb.close();
      activeDb = null;
    }
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Tests F, G, K: saves handover via API, survives DB close+reopen (restart), retrieves for incoming shift, and verifies via V-HIP', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiftshield-persist-'));
    tempDirs.push(tmpDir);
    const dbFile = path.join(tmpDir, 'shiftshield.db');

    // Phase 1: Save handover via API
    activeDb = new ShiftShieldDatabase(dbFile);
    let started = await startTestServer(activeDb);
    activeServer = started.server;

    const createPayload = {
      clientRequestId: 'req-e2e-persist-001',
      shiftLabel: 'Shift A (06:00 - 14:00)',
      facilityArea: 'Spinning Floor — Bay B',
      outgoingWorkerName: 'Murugan K.',
      language: SupportedLanguage.TANGLISH,
      instructions: [
        {
          machineId: 'Machine 05',
          workArea: 'Spinning Floor — Bay B',
          operationalIssue: 'Machine is overheating',
          severity: SeverityLevel.CRITICAL,
          responsibleTeam: 'Maintenance Team',
          pendingAction: 'Maintenance Team informed; awaiting technician inspection',
          criticalRestriction: 'Do not restart Machine 05 until technician inspection is completed',
          originalTranscript:
            'Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu.',
          confirmedSummary:
            'Machine 05 is overheating. Maintenance Team informed; awaiting technician inspection. Do not restart Machine 05 until technician inspection is completed.',
          language: SupportedLanguage.TANGLISH,
          processingEngine: 'local_rule_engine' as const,
          inputSource: SpeechProviderId.WISPR_FLOW,
        },
      ],
    };

    const createRes = await fetch(`${started.baseUrl}/api/handovers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createPayload),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const handoverId: string = created.handover.id;
    const instructionId: string = created.handover.instructions[0].id;
    expect(created.duplicatePrevented).toBe(false);

    // Duplicate submission returns existing record (200) without creating a duplicate row
    const dupRes = await fetch(`${started.baseUrl}/api/handovers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createPayload),
    });
    expect(dupRes.status).toBe(200);
    const dupBody = await dupRes.json();
    expect(dupBody.duplicatePrevented).toBe(true);
    expect(dupBody.handover.id).toBe(handoverId);

    // Simulate server & SQLite restart by closing server + DB and reopening from disk
    await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
    activeDb.close();

    activeDb = new ShiftShieldDatabase(dbFile);
    started = await startTestServer(activeDb);
    activeServer = started.server;

    // Test G: Incoming worker fetches pending handovers after restart
    const listRes = await fetch(`${started.baseUrl}/api/handovers`);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.handovers).toHaveLength(1);
    expect(listBody.handovers[0].id).toBe(handoverId);
    expect(listBody.handovers[0].instructions[0].machineId).toBe('Machine 05');

    // Test K: Incoming worker passes V-HIP verification via HTTP API
    const verifyRes = await fetch(
      `${started.baseUrl}/api/handovers/${handoverId}/instructions/${instructionId}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerName: 'Priya S.',
          workerResponse: 'Only after the technician completes the inspection.',
          language: SupportedLanguage.ENGLISH,
          inputSource: SpeechProviderId.WISPR_FLOW,
        }),
      }
    );
    expect(verifyRes.status).toBe(200);
    const verified = await verifyRes.json();
    expect(verified.attempt.outcome).toBe(VerificationOutcome.CORRECT);
    expect(verified.handover.status).toBe(HandoverStatus.ACKNOWLEDGED);
    expect(verified.handover.instructions[0].acknowledgedBy).toBe('Priya S.');

    const ring = calculateIntegrityMetrics(verified.handover.instructions);
    expect(ring.percentage).toBe(100);
  });

  it('Test L: escalates after 2 failed attempts via API and preserves full audit trail on supervisor manual acknowledgment', async () => {
    activeDb = new ShiftShieldDatabase(':memory:');
    const started = await startTestServer(activeDb);
    activeServer = started.server;

    const { handover } = activeDb.createHandover({
      clientRequestId: 'req-e2e-esc-002',
      shiftLabel: 'Shift A',
      facilityArea: 'Spinning Floor',
      outgoingWorkerName: 'Murugan K.',
      language: SupportedLanguage.ENGLISH,
      instructions: [
        {
          machineId: 'Machine 05',
          workArea: 'Spinning Floor',
          operationalIssue: 'Machine is overheating',
          severity: SeverityLevel.CRITICAL,
          responsibleTeam: 'Maintenance Team',
          pendingAction: 'Awaiting technician inspection',
          criticalRestriction: 'Do not restart Machine 05 until technician inspection is completed',
          originalTranscript: 'Machine 05 overheating...',
          confirmedSummary: 'Do not restart Machine 05 until technician inspection is completed.',
          language: SupportedLanguage.ENGLISH,
          processingEngine: 'local_rule_engine',
          inputSource: SpeechProviderId.BROWSER,
        },
      ],
    });

    const instId = handover.instructions[0].id;

    // Attempt 1: Incorrect
    const a1 = await fetch(
      `${started.baseUrl}/api/handovers/${handover.id}/instructions/${instId}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerName: 'Priya S.',
          workerResponse: 'I can restart it immediately.',
          language: SupportedLanguage.ENGLISH,
          inputSource: SpeechProviderId.MANUAL,
        }),
      }
    );
    const a1Body = await a1.json();
    expect(a1Body.attempt.outcome).toBe(VerificationOutcome.INCORRECT);
    expect(a1Body.escalation).toBeNull();

    // Audio recognition failure in between MUST NOT trigger escalation
    const recFail = await fetch(
      `${started.baseUrl}/api/handovers/${handover.id}/instructions/${instId}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerName: 'Priya S.',
          workerResponse: '',
          language: SupportedLanguage.ENGLISH,
          inputSource: SpeechProviderId.BROWSER,
          isRecognitionFailure: true,
        }),
      }
    );
    const recBody = await recFail.json();
    expect(recBody.attempt.outcome).toBe(VerificationOutcome.RECOGNITION_FAILURE);
    expect(recBody.escalation).toBeNull();
    expect(recBody.handover.instructions[0].comprehensionAttempts).toBe(1);
    expect(recBody.handover.instructions[0].recognitionFailures).toBe(1);

    // Attempt 2: Negation trap -> Escalation triggered!
    const a2 = await fetch(
      `${started.baseUrl}/api/handovers/${handover.id}/instructions/${instId}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerName: 'Priya S.',
          workerResponse: "I don't need to wait for inspection.",
          language: SupportedLanguage.ENGLISH,
          inputSource: SpeechProviderId.MANUAL,
        }),
      }
    );
    const a2Body = await a2.json();
    expect(a2Body.attempt.outcome).toBe(VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED);
    expect(a2Body.escalation).not.toBeNull();
    expect(a2Body.handover.status).toBe(HandoverStatus.SUPERVISOR_REVIEW_REQUIRED);

    // Supervisor dashboard summary reflects escalation
    const supSummaryRes = await fetch(`${started.baseUrl}/api/supervisor/summary`);
    const supSummary = await supSummaryRes.json();
    expect(supSummary.escalatedCases).toBe(1);
    expect(supSummary.totalVerificationAttempts).toBe(3);

    // Supervisor manual acknowledgment preserves prior attempts & transcripts
    const supReviewRes = await fetch(
      `${started.baseUrl}/api/handovers/${handover.id}/supervisor/review`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instructionId: instId,
          supervisorName: 'Rajeshwari N.',
          action: 'manual_acknowledge',
          note: 'Conducted in-person verbal briefing beside Machine 05.',
        }),
      }
    );
    expect(supReviewRes.status).toBe(200);
    const reviewed = await supReviewRes.json();
    expect(reviewed.handover.status).toBe(HandoverStatus.ACKNOWLEDGED);
    expect(reviewed.handover.instructions[0].acknowledgedBy).toContain('Rajeshwari N.');
    expect(reviewed.handover.verificationAttempts).toHaveLength(3);
  });

  it('Test O: handles invalid API payloads, missing machine ID, and missing GEMINI_API_KEY gracefully', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      activeDb = new ShiftShieldDatabase(':memory:');
      const started = await startTestServer(activeDb);
      activeServer = started.server;

      // Empty transcript returns 400 validation error
      const emptyExtract = await fetch(`${started.baseUrl}/api/ai/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: '', language: SupportedLanguage.ENGLISH }),
      });
      expect(emptyExtract.status).toBe(400);

      // Missing machine ID returns clarification_required cleanly
      const noMachine = await fetch(`${started.baseUrl}/api/ai/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: 'There is an oil leak and do not restart until technician checks.',
          language: SupportedLanguage.ENGLISH,
          inputSource: SpeechProviderId.MANUAL,
        }),
      });
      expect(noMachine.status).toBe(200);
      const noMachineBody = await noMachine.json();
      expect(noMachineBody.draft.machineId).toBeNull();
      expect(noMachineBody.draft.missingFields).toContain('machineId');
      expect(noMachineBody.draft.confirmationStatus).toBe(
        InstructionConfirmationStatus.CLARIFICATION_REQUIRED
      );

      // Invalid handover payload returns 400
      const badHandover = await fetch(`${started.baseUrl}/api/handovers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientRequestId: 'x', instructions: [] }),
      });
      expect(badHandover.status).toBe(400);

      // Audio transcription without GEMINI_API_KEY returns explicit 503 with honest message
      const noKeyTranscribe = await fetch(`${started.baseUrl}/api/ai/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=',
          mimeType: 'audio/wav',
          language: SupportedLanguage.ENGLISH,
        }),
      });
      expect(noKeyTranscribe.status).toBe(503);
      const noKeyBody = await noKeyTranscribe.json();
      expect(noKeyBody.aiConfigured).toBe(false);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

describe('Conversational State Machine & Genuine Metrics Calculators', () => {
  it('permits valid transitions, blocks invalid jumps, and prevents recording during AI speech', () => {
    const ok = transitionConversationState(
      ConversationState.IDLE,
      ConversationState.REQUESTING_PERMISSION
    );
    expect(ok.allowed).toBe(true);

    const blocked = transitionConversationState(ConversationState.IDLE, ConversationState.SAVED);
    expect(blocked.allowed).toBe(false);
    expect(blocked.nextState).toBe(ConversationState.IDLE);

    expect(canStartRecording(ConversationState.IDLE, true).allowed).toBe(false);
    expect(canStartRecording(ConversationState.LISTENING, false).allowed).toBe(false);
    expect(canStartRecording(ConversationState.IDLE, false).allowed).toBe(true);
  });

  it('calculates real Integrity Ring, WER, and critical-field accuracy without fabricating data', () => {
    const ring = calculateIntegrityMetrics([
      { verificationStatus: VerificationOutcome.CORRECT },
      { verificationStatus: VerificationOutcome.PENDING },
    ]);
    expect(ring.acknowledged).toBe(1);
    expect(ring.total).toBe(2);
    expect(ring.percentage).toBe(50);

    expect(calculateWordErrorRate('', 'test')).toBeNull();
    const wer = calculateWordErrorRate('do not restart machine five', 'do not restart machine four');
    expect(wer?.wer).toBe(0.2);
    expect(wer?.substitutions).toBe(1);

    const acc = calculateCriticalFieldAccuracy([
      { field: 'machineId', expected: 'Machine 05', actual: 'Machine 05' },
      { field: 'restriction', expected: 'Do not restart', actual: 'Restart now' },
    ]);
    expect(acc.accuracyPercent).toBe(50);
  });
});
