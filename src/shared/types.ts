export enum UserRole {
  EMPLOYEE = 'employee',
  SUPERVISOR = 'supervisor',
  ADMIN = 'admin',
  // Legacy read-compatibility aliases for pre-migration SQLite audit/worker rows
  OUTGOING_WORKER = 'outgoing_worker',
  INCOMING_WORKER = 'incoming_worker',
}

export type CanonicalRole = UserRole.EMPLOYEE | UserRole.SUPERVISOR | UserRole.ADMIN;

export function normalizeUserRole(role: string | UserRole): CanonicalRole {
  if (role === UserRole.ADMIN || role === 'admin') return UserRole.ADMIN;
  if (role === UserRole.SUPERVISOR || role === 'supervisor') return UserRole.SUPERVISOR;
  return UserRole.EMPLOYEE;
}

export type WorkspaceMode = 'live' | 'demo';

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
  DEMO_SCENARIO = 'demo_scenario',
}

export enum SpeechProviderId {
  GEMINI_LIVE = 'gemini_live',
  MANUAL = 'manual',
  DEMO_SCENARIO = 'demo_scenario',
  // Retained solely for reading historical SQLite records without data loss
  BROWSER = 'browser',
  AUDIO_AI = 'audio_ai',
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

export type LiveConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting';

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
  TRANSFERRED = 'transferred',
  SUPERVISOR_REVIEW_REQUIRED = 'supervisor_review_required',
}

export enum EnterpriseKnowledgeSourceType {
  SOP = 'sop',
  MAINTENANCE_TICKET = 'maintenance_ticket',
  INCIDENT_LOG = 'incident_log',
  QUALITY_HOLD = 'quality_hold',
  DISPATCH_SCHEDULE = 'dispatch_schedule',
  PRODUCTION_LOG = 'production_log',
  SAFETY_INSTRUCTION = 'safety_instruction',
}

export enum EvidenceFindingStatus {
  VERIFIED = 'verified',
  CONTRADICTED = 'contradicted',
  MISSING_OBLIGATION = 'missing_obligation',
  UNVERIFIED_CLAIM = 'unverified_claim',
  INSUFFICIENT_EVIDENCE = 'insufficient_evidence',
  RESOLVED_OBLIGATION = 'resolved_obligation',
}

export type PrimaryNavSectionId = 'home' | 'handover' | 'review' | 'history';

export type SecondaryNavSectionId =
  | 'my_shift'
  | 'responsibilities'
  | 'how_it_works'
  | 'profile'
  | 'shift_monitoring'
  | 'escalations'
  | 'analytics'
  | 'employees'
  | 'shifts'
  | 'knowledge'
  | 'diagnostics'
  | 'admin';

export type NavSectionId = PrimaryNavSectionId | SecondaryNavSectionId;

export type HipStageId =
  | 'hip_discover'
  | 'hip_verify'
  | 'hip_challenge'
  | 'hip_transfer'
  | 'hip_learn';

export interface EnterpriseKnowledgeRecord {
  id: string;
  sourceType: EnterpriseKnowledgeSourceType;
  title: string;
  assetId: string | null;
  batchId: string | null;
  department: string;
  status: 'open' | 'on_hold' | 'pending_clearance' | 'blocked' | 'active' | 'closed';
  priority: SeverityLevel;
  summary: string;
  details: string;
  applicableRestrictions: string[];
  requiredClearance: string | null;
  ownerTeam: string;
  sourceVersion: string;
  updatedAt: string;
  isSynthetic: boolean;
  sourceDocumentUri?: string | null;
}

export interface EvidenceFindingRecord {
  id: string;
  handoverId: string | null;
  claimText: string;
  status: EvidenceFindingStatus;
  severity: SeverityLevel;
  summary: string;
  rationale: string;
  evidenceIds: string[];
  blocking: boolean;
  createdAt: string;
}

export interface ToolExecutionRecord {
  id: string;
  handoverId: string | null;
  toolName: string;
  callId: string;
  argsJson: string;
  resultJson: string;
  status: 'succeeded' | 'rejected' | 'error' | 'cancelled';
  actorName: string;
  actorRole: string;
  latencyMs: number;
  createdAt: string;
}

export interface ResponsibilityTransferRecord {
  id: string;
  handoverId: string;
  outgoingWorkerName: string;
  incomingWorkerName: string;
  status: 'pending_supervisor_approval' | 'blocked_unresolved_critical' | 'approved' | 'rejected';
  unresolvedConditions: string[];
  summary: string;
  proposedBy: string;
  proposedAt: string;
  supervisorName: string | null;
  supervisorNote: string | null;
  approvedAt: string | null;
}

export interface HipLearningGapRecord {
  id: string;
  handoverId: string;
  machineId: string;
  department: string;
  gapCategory: string;
  description: string;
  occurrenceCount: number;
  lastSeenAt: string;
}

export interface BenchmarkRunRecord {
  id: string;
  mode: 'manual_baseline' | 'ai_assisted';
  scenarioLabel: string;
  handoverDurationMinutes: number;
  obligationsExpected: number;
  obligationsDiscovered: number;
  contradictionsExpected: number;
  contradictionsCaught: number;
  comprehensionVerifiedCount: number;
  comprehensionTotalCount: number;
  interruptionLatencyMs: number | null;
  voiceResponseLatencyMs: number | null;
  notes: string;
  createdAt: string;
}

export interface EmployeeRecord {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  role: CanonicalRole;
  department: string;
  productionLine: string;
  status: 'active' | 'inactive';
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftRecord {
  id: string;
  shiftName: string;
  department: string;
  productionLine: string;
  startTime: string;
  endTime: string;
  outgoingEmployeeId: string | null;
  outgoingEmployeeName: string | null;
  incomingEmployeeId: string | null;
  incomingEmployeeName: string | null;
  supervisorId: string | null;
  supervisorName: string | null;
  status: 'scheduled' | 'active' | 'handover_in_progress' | 'completed';
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  adminSetupRequired: boolean;
  demoEnabled: boolean;
  session: AuthSessionUser | null;
  assignedShifts: ShiftRecord[];
}

export interface DemoWorker {
  id: string;
  name: string;
  role: UserRole;
  badgeCode: string;
  shiftLabel: string;
  facilityArea: string;
  demoPersona?: 'outgoing_employee' | 'incoming_employee' | 'supervisor' | 'admin';
}

export interface AuthSessionUser {
  sessionId?: string;
  userId: string;
  employeeId?: string;
  email?: string;
  name: string;
  role: UserRole;
  badgeCode: string;
  department?: string;
  productionLine?: string;
  shiftLabel: string;
  facilityArea: string;
  issuedAt: string;
  expiresAt: string;
  demoMode: boolean;
  isDemo?: boolean;
  demoNamespace?: string | null;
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
  evidenceIds?: string[];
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
  evidenceIds?: string[];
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
  evidenceIds?: string[];
  assignedRole?: string;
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
  shiftId?: string | null;
  shiftLabel: string;
  facilityArea: string;
  outgoingEmployeeId?: string | null;
  outgoingWorkerName: string;
  incomingEmployeeId?: string | null;
  incomingWorkerName: string | null;
  supervisorId?: string | null;
  demoSessionId?: string | null;
  language: SupportedLanguage;
  status: HandoverStatus;
  isSample: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  instructions: HandoverInstructionRecord[];
  verificationAttempts?: VerificationAttemptRecord[];
  escalations?: EscalationRecord[];
  auditEvents?: AuditEventRecord[];
  evidenceFindings?: EvidenceFindingRecord[];
  responsibilityTransfer?: ResponsibilityTransferRecord | null;
}

export interface ConversationEntry {
  id: string;
  speaker: 'system' | 'worker' | 'notice' | 'tool';
  text: string;
  timestamp: string;
  language?: SupportedLanguage;
  source?: SpeechProviderId | 'sample';
  engine?: 'gemini_live' | 'gemini_ai' | 'local_rule_engine' | 'deterministic_vhip' | 'sample_data';
  evidenceIds?: string[];
}

export type LivingVoiceOrbState =
  | 'idle'
  | 'connecting'
  | 'requesting_permission'
  | 'listening'
  | 'silence_detected'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'awaiting_confirmation'
  | 'success'
  | 'error_or_clarification';

export interface NoiseShieldSettings {
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  voiceName?: string;
}

export type DiscoveryEngineProviderLabel =
  | 'Discovery Engine — Connected'
  | 'Discovery Engine — Authentication expired'
  | 'Discovery Engine — Configuration incomplete'
  | 'Local Synthetic Repository — Fallback active';

export interface EnterpriseAdapterStatus {
  adapterName: string;
  mode: 'local_synthetic' | 'gemini_enterprise_discovery_engine';
  providerLabel: DiscoveryEngineProviderLabel;
  discoveryEngineConfigured: boolean;
  geminiEnterpriseConfigured: boolean;
  geminiEnterpriseStatus:
    | 'Pending External Provisioning'
    | 'Discovery Engine — Connected'
    | 'Discovery Engine — Authentication expired'
    | 'Discovery Engine — Configuration incomplete'
    | 'Local Synthetic Repository — Fallback active';
  geminiEnterpriseSubscriptionNote: string;
  authMethod: 'runtime_adc' | 'service_account_json' | 'temporary_oauth_token' | 'none';
  authDetail: string;
  projectId: string | null;
  datastoreId: string | null;
  location: string | null;
  servingConfigStatus: string;
  documentsIndexedCount: number | null;
  lastVerifiedAt: string | null;
  lastRetrievalLatencyMs: number | null;
  lastError: string | null;
  recordCount: number;
  message: string;
}

export interface GeminiLiveStatus {
  configured: boolean;
  provider: 'gemini_developer_api' | 'vertex_ai' | 'unconfigured';
  model: string;
  configuredModelRaw?: string | null;
  normalizationNotice?: string | null;
  apiVersion: string;
  endpoint: string;
  websocketPath: string;
  bargeInSupported: boolean;
  fallbackAvailable: boolean;
  statusMessage: string;
}

export interface EnvValidationEntry {
  name: string;
  configured: boolean;
  isSecret: boolean;
  requiredFor: string;
  status: 'configured' | 'optional_unset' | 'missing_required' | 'normalized';
  detail: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  database: {
    connected: boolean;
    path: string;
    persistenceNotice: string;
    handoverCount: number;
  };
  aiProvider: {
    provider: 'gemini';
    configured: boolean;
    textModel: string;
    statusMessage: string;
  };
  geminiLive: GeminiLiveStatus;
  enterpriseKnowledge: EnterpriseAdapterStatus;
  envValidation?: EnvValidationEntry[];
  defaultOperatingMode: OperatingMode;
}

export interface SupervisorSummary {
  workspace?: 'live' | 'demo' | 'all';
  totalHandovers: number;
  pendingHandovers: number;
  acknowledgedHandovers: number;
  transferredHandovers: number;
  unresolvedInstructions: number;
  escalatedCases: number;
  totalVerificationAttempts: number;
  contradictionsDetected: number;
  missingObligationsDiscovered: number;
  unauthorizedActionsBlocked: number;
  pendingSupervisorApprovals?: number;
  criticalUnresolvedIssues?: number;
  correctVerificationAttempts?: number;
  incorrectVerificationAttempts?: number;
  ambiguousVerificationAttempts?: number;
  evidenceTraceabilityPercent?: number | null;
  handoverCompletionRatePercent?: number | null;
  avgCompletionMinutes?: number | null;
  avgToolLatencyMs?: number | null;
  totalInstructions?: number;
  verifiedInstructions?: number;
  recentAuditEvents: AuditEventRecord[];
  learningGaps: HipLearningGapRecord[];
}

export const LANGUAGE_LABELS: Record<
  SupportedLanguage,
  { name: string; nativeLabel: string; recognitionLang: string; priority: 'Primary' | 'Secondary' }
> = {
  [SupportedLanguage.ENGLISH]: {
    name: 'English (India)',
    nativeLabel: 'English',
    recognitionLang: 'en-IN',
    priority: 'Primary',
  },
  [SupportedLanguage.TAMIL]: {
    name: 'Tamil',
    nativeLabel: 'தமிழ்',
    recognitionLang: 'ta-IN',
    priority: 'Primary',
  },
  [SupportedLanguage.TANGLISH]: {
    name: 'Tanglish (Tamil + English)',
    nativeLabel: 'Tanglish',
    recognitionLang: 'en-IN',
    priority: 'Primary',
  },
  [SupportedLanguage.HINDI]: {
    name: 'Hindi',
    nativeLabel: 'हिन्दी',
    recognitionLang: 'hi-IN',
    priority: 'Secondary',
  },
  [SupportedLanguage.HINGLISH]: {
    name: 'Hinglish (Hindi + English)',
    nativeLabel: 'Hinglish',
    recognitionLang: 'en-IN',
    priority: 'Secondary',
  },
};

export const STATE_LABELS: Record<ConversationState, string> = {
  [ConversationState.IDLE]: 'Ready',
  [ConversationState.REQUESTING_PERMISSION]: 'Requesting microphone',
  [ConversationState.LISTENING]: 'Listening',
  [ConversationState.PROCESSING]: 'Processing',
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

export const LIVE_STATE_LABELS: Record<LiveConnectionState, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  listening: 'Listening',
  processing: 'Processing',
  speaking: 'Speaking',
  interrupted: 'Interrupted',
  reconnecting: 'Reconnecting',
};

export const KNOWLEDGE_SOURCE_LABELS: Record<EnterpriseKnowledgeSourceType, string> = {
  [EnterpriseKnowledgeSourceType.SOP]: 'Standard Operating Procedure',
  [EnterpriseKnowledgeSourceType.MAINTENANCE_TICKET]: 'Maintenance Ticket',
  [EnterpriseKnowledgeSourceType.INCIDENT_LOG]: 'Incident Log',
  [EnterpriseKnowledgeSourceType.QUALITY_HOLD]: 'Quality Hold',
  [EnterpriseKnowledgeSourceType.DISPATCH_SCHEDULE]: 'Dispatch Schedule',
  [EnterpriseKnowledgeSourceType.PRODUCTION_LOG]: 'Production Log',
  [EnterpriseKnowledgeSourceType.SAFETY_INSTRUCTION]: 'Safety Instruction',
};
