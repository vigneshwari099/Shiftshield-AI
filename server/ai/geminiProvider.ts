import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import {
  ExtractedInstructionDraft,
  GeminiLiveStatus,
  InstructionConfirmationStatus,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
  VerificationOutcome,
} from '../../src/shared/types';
import { buildSpokenConfirmationSummary } from '../../src/shared/localExtractor';

export const GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';
export const GEMINI_DEVELOPER_LIVE_MODEL = 'gemini-4-live';
export const GEMINI_VERTEX_LIVE_MODEL = 'gemini-live-2.5-flash-native-audio';
const AI_TIMEOUT_MS = 14000;

export interface AiProviderStatus {
  provider: 'gemini';
  configured: boolean;
  textModel: string;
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

export function getConfiguredApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

const DEVELOPER_INCOMPATIBLE_LIVE_MODELS = new Set([
  'gemini-live-2.5-flash-native-audio',
  'gemini-2.0-flash-live-001',
  'gemini-2.0-flash-exp',
]);

let cachedLiveClientKey: string | null = null;
let cachedLiveClient: GoogleGenAI | null = null;

/**
 * Explicitly validates Gemini Live API provider, endpoint, and model ID.
 * - Gemini Developer API (GEMINI_API_KEY) uses `gemini-4-live` (apiVersion: v1beta).
 * - Vertex AI (GEMINI_PROVIDER=vertex) uses `gemini-live-2.5-flash-native-audio`.
 * Automatically guards against Vertex-only model IDs being configured with Developer API.
 */
export function getGeminiLiveStatus(): GeminiLiveStatus {
  const apiKey = getConfiguredApiKey();
  const providerPref = (process.env.GEMINI_PROVIDER || 'developer').trim().toLowerCase();
  const explicitModel = process.env.GEMINI_LIVE_MODEL?.trim() || null;

  if (providerPref === 'vertex') {
    const project = process.env.GOOGLE_CLOUD_PROJECT?.trim();
    const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || 'us-central1';
    const model = explicitModel || GEMINI_VERTEX_LIVE_MODEL;
    const configured = Boolean(project);
    return {
      configured,
      provider: 'vertex_ai',
      model,
      configuredModelRaw: explicitModel,
      normalizationNotice: null,
      apiVersion: 'v1beta1',
      endpoint: `Vertex AI Live (${location})`,
      websocketPath: '/ws/live',
      bargeInSupported: true,
      fallbackAvailable: true,
      statusMessage: configured
        ? `Vertex AI Live configured for project ${project} using ${model}.`
        : 'GEMINI_PROVIDER=vertex selected, but GOOGLE_CLOUD_PROJECT is not configured. Using explicit manual text fallback.',
    };
  }

  let model = explicitModel || GEMINI_DEVELOPER_LIVE_MODEL;
  let normalizationNotice: string | null = null;
  if (explicitModel && DEVELOPER_INCOMPATIBLE_LIVE_MODELS.has(explicitModel.toLowerCase())) {
    model = GEMINI_DEVELOPER_LIVE_MODEL;
    normalizationNotice = `Configured GEMINI_LIVE_MODEL "${explicitModel}" is not supported on Gemini Developer API v1beta (returns WS 1008 NOT_FOUND); normalized to validated Developer API model "${GEMINI_DEVELOPER_LIVE_MODEL}".`;
  }

  return {
    configured: Boolean(apiKey),
    provider: apiKey ? 'gemini_developer_api' : 'unconfigured',
    model,
    configuredModelRaw: explicitModel,
    normalizationNotice,
    apiVersion: 'v1beta',
    endpoint: 'Gemini Developer API (BidiGenerateContent v1beta)',
    websocketPath: '/ws/live',
    bargeInSupported: true,
    fallbackAvailable: true,
    statusMessage: apiKey
      ? normalizationNotice
        ? `Server-side Gemini Live API ready on Developer API (${model}, v1beta). ${normalizationNotice}`
        : `Server-side Gemini Live API ready on Gemini Developer API (${model}, v1beta) with native 16kHz->24kHz audio and barge-in.`
      : 'GEMINI_API_KEY is not configured on the server. Live native audio is disabled; explicit Manual Text Fallback and deterministic evidence/V-HIP tools remain fully operational.',
  };
}

export function getAiProviderStatus(): AiProviderStatus {
  const key = getConfiguredApiKey();
  if (!key) {
    return {
      provider: 'gemini',
      configured: false,
      textModel: GEMINI_TEXT_MODEL,
      statusMessage:
        'GEMINI_API_KEY is not configured. Running with deterministic enterprise reconciliation, V-HIP verification, and explicit manual text fallback.',
    };
  }
  return {
    provider: 'gemini',
    configured: true,
    textModel: GEMINI_TEXT_MODEL,
    statusMessage: `Server-side Gemini AI (${GEMINI_TEXT_MODEL}) is configured alongside Gemini Live native audio.`,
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

/**
 * Dedicated module-scope Gemini Live API client pinned to apiVersion: 'v1beta'.
 * Required by @google/genai v3+ where default v1 returns HTTP 404 on BidiGenerateContent.
 */
export function createLiveGenAiClient(): GoogleGenAI | null {
  const status = getGeminiLiveStatus();
  if (!status.configured) return null;

  if (status.provider === 'vertex_ai') {
    const project = process.env.GOOGLE_CLOUD_PROJECT?.trim() || '';
    const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || 'us-central1';
    const cacheKey = `vertex:${project}:${location}`;
    if (cachedLiveClient && cachedLiveClientKey === cacheKey) {
      return cachedLiveClient;
    }
    cachedLiveClientKey = cacheKey;
    cachedLiveClient = new GoogleGenAI({
      vertexai: true,
      project,
      location,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    return cachedLiveClient;
  }

  const apiKey = getConfiguredApiKey();
  if (!apiKey) return null;
  const cacheKey = `dev:${apiKey.length}:${apiKey.slice(-6)}`;
  if (cachedLiveClient && cachedLiveClientKey === cacheKey) {
    return cachedLiveClient;
  }
  cachedLiveClientKey = cacheKey;
  cachedLiveClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedLiveClient;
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
      'Extract structured industrial shift handover details accurately. Preserve machine identifiers, batch IDs, ticket numbers, and safety restrictions verbatim.',
      'If machineId or operationalIssue is missing or unclear, set needsClarification=true and ask a concise clarificationPrompt instead of guessing.',
      'Never authorize equipment operation or override maintenance/QA holds.',
    ].join('\n');

    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_TEXT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are ShiftShield AI structured extractor for industrial shift handovers (English, Tamil, Tanglish, Hindi, Hinglish). Return strictly valid JSON matching the schema. Never fabricate missing machine numbers or safety clearances.',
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
            required: ['severity', 'needsClarification', 'spokenSummary'],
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
        contents: `Translate this industrial shift handover briefing into ${params.targetLanguage}. Preserve machine identifiers (e.g. Machine 04, Batch B102, MT-104, SOP-017), numbers, and safety restrictions accurately without softening warnings.\n\nText:\n${params.text}`,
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
      `Machine / Asset: ${params.machineId}`,
      `Confirmed critical restriction: "${params.criticalRestriction}"`,
      `Verification question asked: "${params.question}"`,
      `Incoming worker response: "${params.workerResponse}"`,
      'Evaluate whether the worker response accurately demonstrates comprehension of the safety/operational restriction.',
      'Rules: Reject bare "yes/ok" or vague "later" as ambiguous. Reject contradictory statements or urgency overrides (such as restarting for production urgency before clearance) as incorrect and set contradictionDetected=true.',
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
