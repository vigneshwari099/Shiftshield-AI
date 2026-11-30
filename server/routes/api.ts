import { Router } from 'express';
import { z } from 'zod';
import { ShiftShieldDatabase } from '../db';
import {
  evaluateVhipSemanticallyWithGemini,
  extractInstructionWithGemini,
  getAiProviderStatus,
  transcribeAudioWithGemini,
  translateBriefingWithGemini,
} from '../ai/geminiProvider';
import { runLocalRuleExtraction } from '../../src/shared/localExtractor';
import {
  evaluateVhipResponseDeterministic,
  generateVerificationQuestion,
  MAX_COMPREHENSION_ATTEMPTS,
} from '../../src/shared/vhipEngine';
import {
  OperatingMode,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
  VerificationOutcome,
} from '../../src/shared/types';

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

const TranscribeRequestSchema = z.object({
  audioBase64: z.string().min(16).max(12_000_000),
  mimeType: z.enum(['audio/wav', 'audio/webm', 'audio/mp3', 'audio/mpeg', 'audio/ogg']),
  language: z.nativeEnum(SupportedLanguage),
});

const CreateHandoverSchema = z.object({
  clientRequestId: z.string().min(4).max(128),
  shiftLabel: z.string().min(1).max(120),
  facilityArea: z.string().min(1).max(160),
  outgoingWorkerName: z.string().min(1).max(120),
  incomingWorkerName: z.string().max(120).nullable().optional(),
  language: z.nativeEnum(SupportedLanguage),
  isSample: z.boolean().optional().default(false),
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
      })
    )
    .min(1)
    .max(20),
});

const VerifyRequestSchema = z.object({
  workerName: z.string().min(1).max(120),
  workerResponse: z.string().max(2000),
  language: z.nativeEnum(SupportedLanguage),
  inputSource: z.nativeEnum(SpeechProviderId),
  isRecognitionFailure: z.boolean().optional().default(false),
  preferAiSemantic: z.boolean().optional().default(true),
});

const SupervisorReviewSchema = z.object({
  instructionId: z.string().min(1).max(80).optional(),
  supervisorName: z.string().min(1).max(120),
  action: z.enum(['add_note', 'request_reverification', 'manual_acknowledge']),
  note: z.string().min(2).max(1000),
});

export function createApiRouter(db: ShiftShieldDatabase, startedAtMs: number): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const dbConnected = db.isConnected();
    const aiProvider = getAiProviderStatus();
    const handoverCount = dbConnected ? db.getHandoverCount() : 0;

    res.status(dbConnected ? 200 : 503).json({
      status: dbConnected ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      database: {
        connected: dbConnected,
        path: db.dbPath === ':memory:' ? ':memory:' : 'SQLite persistent storage',
        handoverCount,
      },
      aiProvider,
      defaultOperatingMode: aiProvider.configured ? OperatingMode.AI_ENHANCED : OperatingMode.KEY_FREE,
    });
  });

  router.get('/workers', (_req, res) => {
    try {
      res.json({
        workers: db.getDemoWorkers(),
        prototypeNotice:
          'Role switching uses demonstration worker identities for prototype evaluation and is not production authorization.',
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load demo workers.', detail: String(err) });
    }
  });

  router.post('/ai/extract', async (req, res) => {
    const parsed = ExtractRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid extraction request payload.', issues: parsed.error.issues });
      return;
    }

    const { transcript, language, inputSource, preferAi, existingDraft, awaitingConfirmation, confirmedStage } =
      parsed.data;

    // Always run deterministic intent & targeted correction detection first
    const localResult = runLocalRuleExtraction(
      transcript,
      language,
      inputSource,
      existingDraft ?? null,
      awaitingConfirmation,
      confirmedStage
    );

    // Control intents (confirm, reject, repeat, add_another, finish_handover, targeted machine correction)
    // are always handled deterministically so AI can never silently overwrite unrelated fields or confirm records.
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

      // Explicit fallback to local deterministic rule engine on Gemini error/timeout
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
        ? 'Standard Key-Free Mode selected; processed locally using deterministic rules.'
        : aiStatus.statusMessage,
    });
  });

  router.post('/ai/translate', async (req, res) => {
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

  router.post('/ai/transcribe', async (req, res) => {
    const parsed = TranscribeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio transcription payload.', issues: parsed.error.issues });
      return;
    }

    const result = await transcribeAudioWithGemini(parsed.data);
    if ('error' in result) {
      res.status(503).json({
        error: result.error,
        aiConfigured: getAiProviderStatus().configured,
      });
      return;
    }

    res.json({
      transcript: result.transcript,
      model: result.model,
      providerStatus: `Audio transcribed via server-side ${result.model} using submitted audio buffer.`,
    });
  });

  router.get('/handovers', (req, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const language = typeof req.query.language === 'string' ? req.query.language : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const includeSample = req.query.includeSample !== 'false';

      const handovers = db.listHandovers({ status, language, search, includeSample });
      res.json({ handovers });
    } catch (err) {
      res.status(500).json({ error: 'Failed to retrieve handovers from SQLite.', detail: String(err) });
    }
  });

  router.post('/handovers', (req, res) => {
    const parsed = CreateHandoverSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid handover payload.', issues: parsed.error.issues });
      return;
    }

    try {
      const { handover, duplicatePrevented } = db.createHandover(parsed.data);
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

  router.get('/handovers/:id', (req, res) => {
    try {
      const handover = db.getHandoverById(req.params.id);
      if (!handover) {
        res.status(404).json({ error: 'Handover record not found.' });
        return;
      }
      res.json({ handover });
    } catch (err) {
      res.status(500).json({ error: 'Failed to retrieve handover details.', detail: String(err) });
    }
  });

  router.post('/handovers/:id/instructions/:instructionId/verify', async (req, res) => {
    const parsed = VerifyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification payload.', issues: parsed.error.issues });
      return;
    }

    const handover = db.getHandoverById(req.params.id);
    if (!handover) {
      res.status(404).json({ error: 'Handover record not found.' });
      return;
    }

    const instruction = handover.instructions.find((i) => i.id === req.params.instructionId);
    if (!instruction) {
      res.status(404).json({ error: 'Instruction not found in this handover.' });
      return;
    }

    const { workerName, workerResponse, language, inputSource, isRecognitionFailure, preferAiSemantic } =
      parsed.data;

    // 1. Always run deterministic V-HIP checks first (handles recognition failure, bare yes, negation, contradictions)
    let evalResult = evaluateVhipResponseDeterministic({
      instruction,
      workerResponse,
      isRecognitionFailure,
    });

    // 2. Only when deterministic check is ambiguous (never when contradiction/incorrect/recognition_failure!)
    //    optionally consult Gemini semantic evaluator in AI-Enhanced Mode.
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
        const nextCompAttempts = instruction.comprehensionAttempts + (aiEval.outcome === VerificationOutcome.CORRECT ? 0 : 1);
        const escalate = aiEval.outcome !== VerificationOutcome.CORRECT && nextCompAttempts >= MAX_COMPREHENSION_ATTEMPTS;

        evalResult = {
          outcome: escalate ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : aiEval.outcome,
          rationale: aiEval.rationale,
          followUpPrompt:
            aiEval.outcome === VerificationOutcome.CORRECT
              ? `Acknowledged. Communication for ${instruction.machineId} is verified.`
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
        workerName,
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
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to record verification attempt.', detail: String(err) });
    }
  });

  router.post('/handovers/:id/supervisor/review', (req, res) => {
    const parsed = SupervisorReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid supervisor review payload.', issues: parsed.error.issues });
      return;
    }

    try {
      const updated = db.recordSupervisorReview({
        handoverId: req.params.id,
        instructionId: parsed.data.instructionId,
        supervisorName: parsed.data.supervisorName,
        action: parsed.data.action,
        note: parsed.data.note,
      });
      res.json({
        handover: updated,
        message: 'Supervisor review recorded.',
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to record supervisor review.' });
    }
  });

  router.get('/supervisor/summary', (_req, res) => {
    try {
      res.json(db.getSupervisorSummary());
    } catch (err) {
      res.status(500).json({ error: 'Failed to load supervisor summary.', detail: String(err) });
    }
  });

  return router;
}
