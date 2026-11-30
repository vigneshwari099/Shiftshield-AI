export enum UserRole {
  OUTGOING_WORKER = 'outgoing_worker',
  INCOMING_WORKER = 'incoming_worker',
  SUPERVISOR = 'supervisor',
}

export enum SupportedLanguage {
  ENGLISH = 'en-IN',
  TAMIL = 'ta-IN',
  TANGLISH = 'ta-en',
  HINDI = 'hi-IN',
  HINGLISH = 'hi-en',
}

export enum OperatingMode {
  KEY_FREE = 'key_free',
  AI_ENHANCED = 'ai_enhanced',
  SAMPLE_DEMO = 'sample_demo',
}

export enum SpeechProviderId {
  BROWSER = 'browser',
  AUDIO_AI = 'audio_ai',
  WISPR_FLOW = 'wispr_flow',
  MANUAL = 'manual',
}

export enum ConversationState {
  IDLE = 'idle',
  REQUESTING_PERMISSION = 'requesting_permission',
  LISTENING = 'listening',
  PROCESSING = 'processing',
  CLARIFICATION_REQUIRED = 'clarification_required',
  AWAITING_CONFIRMATION = 'awaiting_confirmation',
  CONFIRMED = 'confirmed',
  SAVED = 'saved',
  BRIEFING = 'briefing',
  VERIFICATION_IN_PROGRESS = 'verification_in_progress',
  ACKNOWLEDGED = 'acknowledged',
  SUPERVISOR_REVIEW_REQUIRED = 'supervisor_review_required',
  ERROR = 'error',
}

export enum SeverityLevel {
  CRITICAL = 'critical',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export enum InstructionConfirmationStatus {
  DRAFT = 'draft',
  CLARIFICATION_REQUIRED = 'clarification_required',
  AWAITING_CONFIRMATION = 'awaiting_confirmation',
  CONFIRMED = 'confirmed',
}

export enum VerificationOutcome {
  PENDING = 'pending',
  CORRECT = 'correct',
  INCORRECT = 'incorrect',
  AMBIGUOUS = 'ambiguous',
  RECOGNITION_FAILURE = 'recognition_failure',
  SUPERVISOR_REVIEW_REQUIRED = 'supervisor_review_required',
  MANUALLY_ACKNOWLEDGED = 'manually_acknowledged',
}

export enum HandoverStatus {
  PENDING_BRIEFING = 'pending_briefing',
  VERIFICATION_IN_PROGRESS = 'verification_in_progress',
  ACKNOWLEDGED = 'acknowledged',
  SUPERVISOR_REVIEW_REQUIRED = 'supervisor_review_required',
}

export type NavSectionId =
  | 'voice_workspace'
  | 'incoming_shift'
  | 'integrity_review'
  | 'handover_history'
  | 'supervisor'
  | 'diagnostics'
  | 'settings';

export interface DemoWorker {
  id: string;
  name: string;
  role: UserRole;
  badgeCode: string;
  shiftLabel: string;
  facilityArea: string;
}

export interface ExtractedInstructionDraft {
  tempId: string;
  machineId: string | null;
  workArea: string | null;
  operationalIssue: string | null;
  severity: SeverityLevel;
  responsibleTeam: string | null;
  pendingAction: string | null;
  criticalRestriction: string | null;
  originalTranscript: string;
  language: SupportedLanguage;
  timestamp: string;
  confirmationStatus: InstructionConfirmationStatus;
  processingEngine: 'gemini_ai' | 'local_rule_engine' | 'sample_data';
  missingFields: string[];
  clarificationPrompt: string | null;
  spokenSummary: string;
  inputSource: SpeechProviderId;
}

export interface HandoverInstructionRecord {
  id: string;
  handoverId: string;
  sequenceNumber: number;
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
  verificationQuestion: string;
  verificationStatus: VerificationOutcome;
  comprehensionAttempts: number;
  recognitionFailures: number;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface VerificationAttemptRecord {
  id: string;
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
  createdAt: string;
}

export interface EscalationRecord {
  id: string;
  handoverId: string;
  instructionId: string;
  reason: string;
  status: 'open' | 'reverification_requested' | 'manually_acknowledged';
  supervisorName: string | null;
  supervisorNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AuditEventRecord {
  id: string;
  handoverId: string | null;
  actorRole: string;
  actorName: string;
  eventType: string;
  summary: string;
  detailsJson: string | null;
  createdAt: string;
}

export interface HandoverRecord {
  id: string;
  clientRequestId: string;
  shiftLabel: string;
  facilityArea: string;
  outgoingWorkerName: string;
  incomingWorkerName: string | null;
  language: SupportedLanguage;
  status: HandoverStatus;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  instructions: HandoverInstructionRecord[];
  verificationAttempts?: VerificationAttemptRecord[];
  escalations?: EscalationRecord[];
  auditEvents?: AuditEventRecord[];
}

export interface ConversationEntry {
  id: string;
  speaker: 'system' | 'worker' | 'notice';
  text: string;
  timestamp: string;
  language?: SupportedLanguage;
  source?: SpeechProviderId | 'sample';
  engine?: 'gemini_ai' | 'local_rule_engine' | 'deterministic_vhip' | 'sample_data';
}

export type LivingVoiceOrbState =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'silence_detected'
  | 'processing'
  | 'speaking'
  | 'awaiting_confirmation'
  | 'success'
  | 'error_or_clarification'
  | 'wispr_ready';

export interface NoiseShieldSettings {
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  dspVoiceBandFilter: boolean;
  autoSpeakResponses: boolean;
  continuousConversation: boolean;
  speechRate: number;
  consentTemporaryAudioPlayback: boolean;
}

export interface AudioMetricsSnapshot {
  rms: number;
  peak: number;
  isClipping: boolean;
  isSilent: boolean;
  speechActivityDetected: boolean;
  qualityWarning: string | null;
}

export interface AppliedAudioConstraints {
  supported: Record<string, boolean>;
  applied: {
    noiseSuppression?: boolean;
    echoCancellation?: boolean;
    autoGainControl?: boolean;
    sampleRate?: number;
    channelCount?: number;
    deviceId?: string;
    label?: string;
  } | null;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  database: {
    connected: boolean;
    path: string;
    handoverCount: number;
  };
  aiProvider: {
    provider: 'gemini';
    configured: boolean;
    textModel: string;
    transcriptionModel: string;
    statusMessage: string;
  };
  defaultOperatingMode: OperatingMode;
}

export interface SupervisorSummary {
  totalHandovers: number;
  pendingHandovers: number;
  acknowledgedHandovers: number;
  unresolvedInstructions: number;
  escalatedCases: number;
  totalVerificationAttempts: number;
  recentAuditEvents: AuditEventRecord[];
}

export const LANGUAGE_LABELS: Record<
  SupportedLanguage,
  { name: string; nativeLabel: string; recognitionLang: string; ttsLang: string; priority: 'Primary' | 'Secondary' }
> = {
  [SupportedLanguage.ENGLISH]: {
    name: 'English (India)',
    nativeLabel: 'English',
    recognitionLang: 'en-IN',
    ttsLang: 'en-IN',
    priority: 'Primary',
  },
  [SupportedLanguage.TAMIL]: {
    name: 'Tamil',
    nativeLabel: 'தமிழ்',
    recognitionLang: 'ta-IN',
    ttsLang: 'ta-IN',
    priority: 'Primary',
  },
  [SupportedLanguage.TANGLISH]: {
    name: 'Tanglish (Tamil + English)',
    nativeLabel: 'Tanglish',
    recognitionLang: 'en-IN',
    ttsLang: 'en-IN',
    priority: 'Primary',
  },
  [SupportedLanguage.HINDI]: {
    name: 'Hindi',
    nativeLabel: 'हिन्दी',
    recognitionLang: 'hi-IN',
    ttsLang: 'hi-IN',
    priority: 'Secondary',
  },
  [SupportedLanguage.HINGLISH]: {
    name: 'Hinglish (Hindi + English)',
    nativeLabel: 'Hinglish',
    recognitionLang: 'en-IN',
    ttsLang: 'en-IN',
    priority: 'Secondary',
  },
};

export const STATE_LABELS: Record<ConversationState, string> = {
  [ConversationState.IDLE]: 'Ready',
  [ConversationState.REQUESTING_PERMISSION]: 'Requesting microphone',
  [ConversationState.LISTENING]: 'Listening',
  [ConversationState.PROCESSING]: 'Processing speech',
  [ConversationState.CLARIFICATION_REQUIRED]: 'Clarification required',
  [ConversationState.AWAITING_CONFIRMATION]: 'Awaiting confirmation',
  [ConversationState.CONFIRMED]: 'Instruction confirmed',
  [ConversationState.SAVED]: 'Handover saved',
  [ConversationState.BRIEFING]: 'Delivering briefing',
  [ConversationState.VERIFICATION_IN_PROGRESS]: 'Verification in progress',
  [ConversationState.ACKNOWLEDGED]: 'Communication acknowledged',
  [ConversationState.SUPERVISOR_REVIEW_REQUIRED]: 'Supervisor review required',
  [ConversationState.ERROR]: 'Attention required',
};
