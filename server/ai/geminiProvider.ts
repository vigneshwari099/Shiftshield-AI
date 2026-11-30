import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import {
  ExtractedInstructionDraft,
  InstructionConfirmationStatus,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
  VerificationOutcome,
} from '../../src/shared/types';
import { buildSpokenConfirmationSummary } from '../../src/shared/localExtractor';

export const GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const AI_TIMEOUT_MS = 14000;

export interface AiProviderStatus {
  provider: 'gemini';
  configured: boolean;
  textModel: string;
  transcriptionModel: string;
  statusMessage: string;
}

const ExtractedPayloadSchema = z.object({
  machineId: z.string().nullable(),
  workArea: z.string().nullable(),
  operationalIssue: z.string().nullable(),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  responsibleTeam: z.string().nullable(),
  pendingAction: z.string().nullable(),
  criticalRestriction: z.string().nullable(),
  needsClarification: z.boolean(),
  clarificationPrompt: z.string().nullable(),
  spokenSummary: z.string(),
});

const SemanticEvalSchema = z.object({
  verdict: z.enum(['correct', 'incorrect', 'ambiguous']),
  rationale: z.string(),
  contradictionDetected: z.boolean(),
});

function getConfiguredApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

export function getAiProviderStatus(): AiProviderStatus {
  const key = getConfiguredApiKey();
  if (!key) {
    return {
      provider: 'gemini',
      configured: false,
      textModel: GEMINI_TEXT_MODEL,
      transcriptionModel: GEMINI_TRANSCRIBE_MODEL,
      statusMessage:
        'GEMINI_API_KEY is not configured. Running in Standard Key-Free Mode using the deterministic local rule engine.',
    };
  }
  return {
    provider: 'gemini',
    configured: true,
    textModel: GEMINI_TEXT_MODEL,
    transcriptionModel: GEMINI_TRANSCRIBE_MODEL,
    statusMessage: 'Server-side Gemini AI provider is configured and available for AI-Enhanced Mode.',
  };
}

function createClient(): GoogleGenAI | null {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function extractInstructionWithGemini(params: {
  transcript: string;
  language: SupportedLanguage;
  inputSource: SpeechProviderId;
  existingDraft?: ExtractedInstructionDraft | null;
}): Promise<{ draft: ExtractedInstructionDraft; providerStatus: string } | { error: string }> {
  const ai = createClient();
  if (!ai) {
    return { error: 'GEMINI_API_KEY is not configured on the server.' };
  }

  try {
    const contextHint = params.existingDraft
      ? `Existing partial draft: ${JSON.stringify({
          machineId: params.existingDraft.machineId,
          workArea: params.existingDraft.workArea,
          operationalIssue: params.existingDraft.operationalIssue,
          responsibleTeam: params.existingDraft.responsibleTeam,
          pendingAction: params.existingDraft.pendingAction,
          criticalRestriction: params.existingDraft.criticalRestriction,
        })}. Only update fields mentioned in the new transcript; do not erase unrelated existing fields.`
      : 'No prior draft exists.';

    const prompt = [
      `Language context: ${params.language}`,
      contextHint,
      `Worker transcript: "${params.transcript}"`,
      'Extract structured industrial shift handover details accurately. Preserve machine identifiers, numbers, and safety restrictions verbatim.',
      'If machineId or operationalIssue is missing or unclear, set needsClarification=true and ask a concise clarificationPrompt instead of guessing.',
      'Never authorize equipment operation.',
    ].join('\n');

    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_TEXT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are ShiftShield Voice AI structured extractor for Indian industrial shift handovers (English, Tamil, Tanglish, Hindi, Hinglish). Return strictly valid JSON matching the schema. Never fabricate missing machine numbers or safety clearances.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              machineId: { type: Type.STRING, nullable: true },
              workArea: { type: Type.STRING, nullable: true },
              operationalIssue: { type: Type.STRING, nullable: true },
              severity: { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
              responsibleTeam: { type: Type.STRING, nullable: true },
              pendingAction: { type: Type.STRING, nullable: true },
              criticalRestriction: { type: Type.STRING, nullable: true },
              needsClarification: { type: Type.BOOLEAN },
              clarificationPrompt: { type: Type.STRING, nullable: true },
              spokenSummary: { type: Type.STRING },
            },
            required: [
              'severity',
              'needsClarification',
              'spokenSummary',
            ],
          },
        },
      }),
      AI_TIMEOUT_MS,
      'Gemini structured extraction'
    );

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return { error: 'Gemini returned an empty response.' };
    }

    const parsedJson = JSON.parse(rawText);
    const validated = ExtractedPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      return { error: 'Gemini returned JSON that did not match the ShiftShield validation schema.' };
    }

    const data = validated.data;
    const missingFields: string[] = [];
    if (!data.machineId) missingFields.push('machineId');
    if (!data.operationalIssue && !data.criticalRestriction) missingFields.push('operationalIssue');

    const needsClarification = data.needsClarification || missingFields.length > 0;
    const now = new Date().toISOString();

    const draft: ExtractedInstructionDraft = {
      tempId: params.existingDraft?.tempId ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      machineId: data.machineId,
      workArea: data.workArea,
      operationalIssue: data.operationalIssue,
      severity: data.severity as SeverityLevel,
      responsibleTeam: data.responsibleTeam,
      pendingAction: data.pendingAction,
      criticalRestriction: data.criticalRestriction,
      originalTranscript: params.existingDraft
        ? `${params.existingDraft.originalTranscript} | Update: ${params.transcript}`
        : params.transcript,
      language: params.language,
      timestamp: now,
      confirmationStatus: needsClarification
        ? InstructionConfirmationStatus.CLARIFICATION_REQUIRED
        : InstructionConfirmationStatus.AWAITING_CONFIRMATION,
      processingEngine: 'gemini_ai',
      missingFields,
      clarificationPrompt: needsClarification
        ? data.clarificationPrompt ??
          'Please clarify the machine identifier and the exact operational issue or safety restriction.'
        : null,
      spokenSummary: '',
      inputSource: params.inputSource,
    };

    draft.spokenSummary = needsClarification
      ? draft.clarificationPrompt!
      : data.spokenSummary.endsWith('?')
        ? data.spokenSummary
        : buildSpokenConfirmationSummary(draft);

    return {
      draft,
      providerStatus: `Extracted via Gemini (${GEMINI_TEXT_MODEL}) with Zod schema validation.`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown Gemini extraction error';
    return { error: message };
  }
}

export async function translateBriefingWithGemini(params: {
  text: string;
  targetLanguage: SupportedLanguage;
}): Promise<{ translatedText: string; translated: true } | { error: string; translated: false }> {
  const ai = createClient();
  if (!ai) {
    return {
      translated: false,
      error: 'GEMINI_API_KEY is not configured. Translation unavailable; displaying original confirmed text.',
    };
  }

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_TEXT_MODEL,
        contents: `Translate this industrial shift handover briefing into ${params.targetLanguage}. Preserve machine identifiers (e.g. Machine 05), numbers, and safety restrictions accurately without softening warnings.\n\nText:\n${params.text}`,
        config: {
          systemInstruction:
            'You are a precision industrial shift translator. Output ONLY the translated briefing text. Never add commentary or weaken safety restrictions.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      AI_TIMEOUT_MS,
      'Gemini translation'
    );

    const out = (response.text ?? '').trim();
    if (!out) {
      return { translated: false, error: 'Translation model returned empty output.' };
    }
    return { translated: true, translatedText: out };
  } catch (err) {
    return {
      translated: false,
      error: err instanceof Error ? err.message : 'Translation request failed.',
    };
  }
}

export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType: string;
  language: SupportedLanguage;
}): Promise<{ transcript: string; model: string } | { error: string }> {
  const ai = createClient();
  if (!ai) {
    return { error: 'GEMINI_API_KEY is not configured. Audio-based AI transcription requires a server API key.' };
  }

  try {
    const audioPart = {
      inlineData: {
        mimeType: params.mimeType,
        data: params.audioBase64,
      },
    };
    const textPart = {
      text: `Transcribe this industrial shift handover audio accurately. Expected language context: ${params.language}. Preserve machine numbers, equipment names, Tamil/Tanglish/Hindi/English technical terms verbatim. If the audio is silent or unintelligible due to noise, return [INAUDIBLE].`,
    };

    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_TRANSCRIBE_MODEL,
        contents: { parts: [audioPart, textPart] },
      }),
      AI_TIMEOUT_MS,
      'Gemini audio transcription'
    );

    const transcript = (response.text ?? '').trim();
    if (!transcript) {
      return { error: 'Audio transcription returned empty text.' };
    }
    return { transcript, model: GEMINI_TRANSCRIBE_MODEL };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Audio transcription failed.' };
  }
}

export async function evaluateVhipSemanticallyWithGemini(params: {
  machineId: string;
  criticalRestriction: string;
  question: string;
  workerResponse: string;
}): Promise<{ outcome: VerificationOutcome; rationale: string } | { error: string }> {
  const ai = createClient();
  if (!ai) {
    return { error: 'GEMINI_API_KEY is not configured.' };
  }

  try {
    const prompt = [
      `Machine: ${params.machineId}`,
      `Confirmed critical restriction: "${params.criticalRestriction}"`,
      `Verification question asked: "${params.question}"`,
      `Incoming worker response: "${params.workerResponse}"`,
      'Evaluate whether the worker response accurately demonstrates comprehension of the safety/operational restriction.',
      'Rules: Reject bare "yes/ok" or vague "later" as ambiguous. Reject contradictory statements (such as restarting BEFORE inspection) as incorrect and set contradictionDetected=true.',
    ].join('\n');

    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_TEXT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a strict industrial communication comprehension evaluator. Output valid JSON only. When uncertain, return ambiguous so human review occurs.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING, enum: ['correct', 'incorrect', 'ambiguous'] },
              rationale: { type: Type.STRING },
              contradictionDetected: { type: Type.BOOLEAN },
            },
            required: ['verdict', 'rationale', 'contradictionDetected'],
          },
        },
      }),
      AI_TIMEOUT_MS,
      'Gemini V-HIP evaluation'
    );

    const raw = (response.text ?? '').trim();
    const parsed = SemanticEvalSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { error: 'Invalid JSON schema returned by Gemini semantic evaluator.' };
    }

    const { verdict, rationale, contradictionDetected } = parsed.data;
    if (contradictionDetected || verdict === 'incorrect') {
      return { outcome: VerificationOutcome.INCORRECT, rationale };
    }
    if (verdict === 'correct') {
      return { outcome: VerificationOutcome.CORRECT, rationale };
    }
    return { outcome: VerificationOutcome.AMBIGUOUS, rationale };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Semantic evaluation failed.' };
  }
}
