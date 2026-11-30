import {
  DemoWorker,
  ExtractedInstructionDraft,
  HandoverRecord,
  HealthResponse,
  SeverityLevel,
  SpeechProviderId,
  SupervisorSummary,
  SupportedLanguage,
  VerificationAttemptRecord,
  EscalationRecord,
} from '../shared/types';
import { LocalExtractionResult } from '../shared/localExtractor';
import { VhipEvaluationResult } from '../shared/vhipEngine';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error('Network interruption: unable to reach ShiftShield backend server.');
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const errMsg =
      body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new Error(errMsg);
  }

  return body as T;
}

export const apiClient = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
  },

  getWorkers(): Promise<{ workers: DemoWorker[]; prototypeNotice: string }> {
    return requestJson('/api/workers');
  },

  extractInstruction(payload: {
    transcript: string;
    language: SupportedLanguage;
    inputSource: SpeechProviderId;
    preferAi: boolean;
    existingDraft?: ExtractedInstructionDraft | null;
    awaitingConfirmation?: boolean;
    confirmedStage?: boolean;
  }): Promise<LocalExtractionResult & { aiUsed: boolean; providerStatus: string }> {
    return requestJson('/api/ai/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  translateBriefing(payload: {
    text: string;
    targetLanguage: SupportedLanguage;
  }): Promise<{ translated: boolean; translatedText: string; targetLanguage: SupportedLanguage; providerStatus: string }> {
    return requestJson('/api/ai/translate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  transcribeAudio(payload: {
    audioBase64: string;
    mimeType: string;
    language: SupportedLanguage;
  }): Promise<{ transcript: string; model: string; providerStatus: string }> {
    return requestJson('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listHandovers(params?: {
    status?: string;
    language?: string;
    search?: string;
    includeSample?: boolean;
  }): Promise<{ handovers: HandoverRecord[] }> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.language) qs.set('language', params.language);
    if (params?.search) qs.set('search', params.search);
    if (params?.includeSample === false) qs.set('includeSample', 'false');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/api/handovers${suffix}`);
  },

  getHandover(id: string): Promise<{ handover: HandoverRecord }> {
    return requestJson(`/api/handovers/${encodeURIComponent(id)}`);
  },

  createHandover(payload: {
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
  }): Promise<{ handover: HandoverRecord; duplicatePrevented: boolean; message: string }> {
    return requestJson('/api/handovers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyInstruction(
    handoverId: string,
    instructionId: string,
    payload: {
      workerName: string;
      workerResponse: string;
      language: SupportedLanguage;
      inputSource: SpeechProviderId;
      isRecognitionFailure?: boolean;
      preferAiSemantic?: boolean;
    }
  ): Promise<{
    attempt: VerificationAttemptRecord;
    handover: HandoverRecord;
    escalation: EscalationRecord | null;
    evaluation: VhipEvaluationResult;
  }> {
    return requestJson(
      `/api/handovers/${encodeURIComponent(handoverId)}/instructions/${encodeURIComponent(instructionId)}/verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  submitSupervisorReview(
    handoverId: string,
    payload: {
      instructionId?: string;
      supervisorName: string;
      action: 'add_note' | 'request_reverification' | 'manual_acknowledge';
      note: string;
    }
  ): Promise<{ handover: HandoverRecord; message: string }> {
    return requestJson(`/api/handovers/${encodeURIComponent(handoverId)}/supervisor/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSupervisorSummary(): Promise<SupervisorSummary> {
    return requestJson('/api/supervisor/summary');
  },
};
