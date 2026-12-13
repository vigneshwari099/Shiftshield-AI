import {
  AuthSessionUser,
  AuthStatusResponse,
  BenchmarkRunRecord,
  CanonicalRole,
  DemoWorker,
  EmployeeRecord,
  EnterpriseAdapterStatus,
  EnterpriseKnowledgeRecord,
  EnterpriseKnowledgeSourceType,
  EvidenceFindingRecord,
  ExtractedInstructionDraft,
  HandoverRecord,
  HealthResponse,
  ResponsibilityTransferRecord,
  SeverityLevel,
  ShiftRecord,
  SpeechProviderId,
  SupervisorSummary,
  SupportedLanguage,
  ToolExecutionRecord,
  VerificationAttemptRecord,
  VerificationOutcome,
} from '../shared/types';
import type { BenchmarkSummary } from '../shared/roiCalculator';
import type { CriticalBlockingGateResult } from '../shared/vhipEngine';

// Held strictly in browser JS memory — never persisted to localStorage or sessionStorage.
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'ShiftShield-SPA',
    ...((options?.headers as Record<string, string>) || {}),
  };

  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      typeof data?.error === 'string' ? data.error : `Request failed with HTTP ${res.status}`
    ) as Error & { status?: number; payload?: unknown };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/api/health');
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiFetch<AuthStatusResponse>('/api/auth/status');
}

export async function setupInitialAdminApi(payload: {
  employeeId?: string;
  name: string;
  email: string;
  password: string;
  department?: string;
  productionLine?: string;
}): Promise<{
  token: string;
  session: AuthSessionUser;
  assignedShifts: ShiftRecord[];
  message: string;
}> {
  const res = await apiFetch<{
    token: string;
    session: AuthSessionUser;
    assignedShifts: ShiftRecord[];
    message: string;
  }>('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginApi(payload: {
  identifier: string;
  password: string;
}): Promise<{
  token: string;
  session: AuthSessionUser;
  assignedShifts: ShiftRecord[];
}> {
  const res = await apiFetch<{
    token: string;
    session: AuthSessionUser;
    assignedShifts: ShiftRecord[];
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function createDemoSessionApi(
  workerId: 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01',
  demoNamespace?: string | null
): Promise<{
  token: string;
  session: AuthSessionUser;
  assignedShifts: ShiftRecord[];
  notice: string;
}> {
  const res = await apiFetch<{
    token: string;
    session: AuthSessionUser;
    assignedShifts: ShiftRecord[];
    notice: string;
  }>('/api/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({
      workerId,
      ...(demoNamespace ? { demoNamespace } : {}),
    }),
  });
  setAuthToken(res.token);
  return res;
}

export async function logoutApi(): Promise<{ loggedOut: boolean }> {
  try {
    return await apiFetch<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken(null);
  }
}

export async function fetchWorkers(): Promise<{ workers: DemoWorker[]; prototypeNotice: string }> {
  return apiFetch<{ workers: DemoWorker[]; prototypeNotice: string }>('/api/workers');
}

export async function createDemoAuthSession(workerId: string): Promise<{
  token: string;
  session: AuthSessionUser;
  notice: string;
}> {
  return createDemoSessionApi(
    workerId as 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01'
  );
}

// =========================================================================
// Shifts & Admin Employee / Shift Management
// =========================================================================

export async function fetchMyShifts(): Promise<{ shifts: ShiftRecord[] }> {
  return apiFetch<{ shifts: ShiftRecord[] }>('/api/shifts/my');
}

export async function fetchAdminEmployees(): Promise<{ employees: EmployeeRecord[] }> {
  return apiFetch<{ employees: EmployeeRecord[] }>('/api/admin/employees');
}

export async function createAdminEmployeeApi(payload: {
  employeeId: string;
  name: string;
  email: string;
  password: string;
  role: CanonicalRole;
  department: string;
  productionLine: string;
  status?: 'active' | 'inactive';
}): Promise<{ employee: EmployeeRecord; message: string }> {
  return apiFetch('/api/admin/employees', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminEmployeeApi(
  id: string,
  payload: {
    name?: string;
    email?: string;
    role?: CanonicalRole;
    department?: string;
    productionLine?: string;
    status?: 'active' | 'inactive';
    password?: string;
  }
): Promise<{ employee: EmployeeRecord; message: string }> {
  return apiFetch(`/api/admin/employees/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminShifts(): Promise<{ shifts: ShiftRecord[] }> {
  return apiFetch<{ shifts: ShiftRecord[] }>('/api/admin/shifts');
}

export async function createAdminShiftApi(payload: {
  shiftName: string;
  department: string;
  productionLine: string;
  startTime: string;
  endTime: string;
  outgoingEmployeeId?: string | null;
  incomingEmployeeId?: string | null;
  supervisorId?: string | null;
  status?: ShiftRecord['status'];
}): Promise<{ shift: ShiftRecord; message: string }> {
  return apiFetch('/api/admin/shifts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminShiftApi(
  id: string,
  payload: Partial<{
    shiftName: string;
    department: string;
    productionLine: string;
    startTime: string;
    endTime: string;
    outgoingEmployeeId: string | null;
    incomingEmployeeId: string | null;
    supervisorId: string | null;
    status: ShiftRecord['status'];
  }>
): Promise<{ shift: ShiftRecord; message: string }> {
  return apiFetch(`/api/admin/shifts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminShiftApi(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch(`/api/admin/shifts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// =========================================================================
// Enterprise Knowledge & Reconciliation
// =========================================================================

export async function fetchKnowledgeRecords(filters?: {
  q?: string;
  sourceType?: EnterpriseKnowledgeSourceType | 'all';
  department?: string;
  status?: string;
}): Promise<{
  records: EnterpriseKnowledgeRecord[];
  source: string;
  note: string;
  adapterStatus: EnterpriseAdapterStatus;
}> {
  const params = new URLSearchParams();
  if (filters?.q) params.set('q', filters.q);
  if (filters?.sourceType && filters.sourceType !== 'all') params.set('sourceType', filters.sourceType);
  if (filters?.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  const qs = params.toString();
  return apiFetch(`/api/knowledge${qs ? `?${qs}` : ''}`);
}

export async function fetchPendingObligations(department?: string): Promise<{
  obligations: EnterpriseKnowledgeRecord[];
  source: string;
  note: string;
  adapterStatus: EnterpriseAdapterStatus;
}> {
  const qs = department ? `?department=${encodeURIComponent(department)}` : '';
  return apiFetch(`/api/knowledge/pending${qs}`);
}

export async function createKnowledgeRecordApi(payload: {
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
}): Promise<{ record: EnterpriseKnowledgeRecord; message: string }> {
  return apiFetch('/api/knowledge', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateKnowledgeRecordApi(
  id: string,
  payload: {
    title?: string;
    status?: EnterpriseKnowledgeRecord['status'];
    priority?: SeverityLevel;
    summary?: string;
    details?: string;
    applicableRestrictions?: string[];
    requiredClearance?: string | null;
    ownerTeam?: string;
  }
): Promise<{ record: EnterpriseKnowledgeRecord; message: string }> {
  return apiFetch(`/api/knowledge/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteKnowledgeRecordApi(
  id: string
): Promise<{ deleted: boolean; id: string; message: string }> {
  return apiFetch(`/api/knowledge/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function validateDiscoveryEngineApi(): Promise<{
  report: {
    connected: boolean;
    providerLabel: string;
    authMethod: string;
    authDetail: string;
    projectId: string | null;
    datastoreId: string | null;
    location: string | null;
    dataStoreAccessible: boolean;
    documentsListedCount: number | null;
    documentNames: string[];
    searchEndpointUsed: string | null;
    searchSucceeded: boolean;
    sampleQueryResultCount: number;
    latencyMs: number;
    errorDetail: string | null;
    requiredSetupHint: string | null;
  };
  adapterStatus: EnterpriseAdapterStatus;
}> {
  return apiFetch('/api/knowledge/validate', { method: 'POST' });
}

export async function reconcileClaimApi(payload: {
  claimText: string;
  handoverId?: string;
  department?: string;
}): Promise<{
  overallStatus: string;
  findings: EvidenceFindingRecord[];
  contradictions: EvidenceFindingRecord[];
  missingObligations: EvidenceFindingRecord[];
  evidenceRecords: EnterpriseKnowledgeRecord[];
  reconciliationSummary: string;
}> {
  return apiFetch('/api/knowledge/reconcile', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function executeToolApi(payload: {
  toolName: string;
  args: Record<string, unknown>;
  callId?: string;
}): Promise<{
  ok: boolean;
  toolName: string;
  callId: string;
  response: Record<string, unknown>;
  executionRecord: ToolExecutionRecord;
}> {
  return apiFetch('/api/tools/execute', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchToolExecutions(limit = 40, handoverId?: string): Promise<{
  executions: ToolExecutionRecord[];
}> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (handoverId) params.set('handoverId', handoverId);
  return apiFetch(`/api/tools/executions?${params.toString()}`);
}

export async function extractInstructionApi(payload: {
  transcript: string;
  language: SupportedLanguage;
  inputSource: SpeechProviderId;
  preferAi: boolean;
  existingDraft?: ExtractedInstructionDraft | null;
  awaitingConfirmation?: boolean;
  confirmedStage?: boolean;
}): Promise<{
  intent: string;
  draft: ExtractedInstructionDraft | null;
  aiUsed: boolean;
  providerStatus: string;
  ruleNotes: string[];
}> {
  return apiFetch('/api/ai/extract', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function translateBriefingApi(payload: {
  text: string;
  targetLanguage: SupportedLanguage;
}): Promise<{
  translated: boolean;
  translatedText: string;
  targetLanguage: SupportedLanguage;
  providerStatus: string;
}> {
  return apiFetch('/api/ai/translate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchHandovers(filters?: {
  status?: string;
  language?: string;
  search?: string;
  includeSample?: boolean;
  workspace?: 'live' | 'demo' | 'all';
}): Promise<{ handovers: HandoverRecord[] }> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.language && filters.language !== 'all') params.set('language', filters.language);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.includeSample === false) params.set('includeSample', 'false');
  if (filters?.workspace && filters.workspace !== 'all') params.set('workspace', filters.workspace);
  const qs = params.toString();
  return apiFetch(`/api/handovers${qs ? `?${qs}` : ''}`);
}

export async function fetchHandoverById(id: string): Promise<{
  handover: HandoverRecord;
  blockingGate: CriticalBlockingGateResult;
}> {
  return apiFetch(`/api/handovers/${encodeURIComponent(id)}`);
}

export async function createHandoverApi(payload: {
  clientRequestId: string;
  shiftId?: string | null;
  shiftLabel?: string;
  facilityArea?: string;
  outgoingWorkerName?: string;
  incomingWorkerName?: string | null;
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
}): Promise<{ handover: HandoverRecord; duplicatePrevented: boolean; message: string }> {
  return apiFetch('/api/handovers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyInstructionApi(
  handoverId: string,
  instructionId: string,
  payload: {
    workerName?: string;
    workerResponse: string;
    language: SupportedLanguage;
    inputSource: SpeechProviderId;
    isRecognitionFailure?: boolean;
    preferAiSemantic?: boolean;
  }
): Promise<{
  attempt: VerificationAttemptRecord;
  handover: HandoverRecord;
  escalation: unknown;
  blockingGate: CriticalBlockingGateResult;
  evaluation: {
    outcome: VerificationOutcome;
    rationale: string;
    followUpPrompt: string;
    shouldEscalate: boolean;
    countsAsComprehensionAttempt: boolean;
    evaluationEngine: string;
  };
}> {
  return apiFetch(
    `/api/handovers/${encodeURIComponent(handoverId)}/instructions/${encodeURIComponent(instructionId)}/verify`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function submitSupervisorReviewApi(
  handoverId: string,
  payload: {
    instructionId?: string;
    action: 'add_note' | 'request_reverification' | 'manual_acknowledge';
    note: string;
  }
): Promise<{ handover: HandoverRecord; blockingGate: CriticalBlockingGateResult; message: string }> {
  return apiFetch(`/api/handovers/${encodeURIComponent(handoverId)}/supervisor/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function proposeTransferApi(
  handoverId: string,
  payload: { incomingWorkerName?: string; summary?: string }
): Promise<{
  transfer: ResponsibilityTransferRecord;
  duplicatePrevented: boolean;
  gate: CriticalBlockingGateResult;
}> {
  return apiFetch(`/api/handovers/${encodeURIComponent(handoverId)}/transfer/propose`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function approveTransferApi(
  handoverId: string,
  payload: { decision: 'approve' | 'reject'; supervisorNote: string }
): Promise<{
  blocked: boolean;
  unresolvedConditions: string[];
  transfer: ResponsibilityTransferRecord | null;
  handover: HandoverRecord;
  message: string;
}> {
  return apiFetch(`/api/handovers/${encodeURIComponent(handoverId)}/transfer/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchSupervisorSummary(
  workspace: 'live' | 'demo' | 'all' = 'all'
): Promise<SupervisorSummary> {
  const qs = workspace !== 'all' ? `?workspace=${encodeURIComponent(workspace)}` : '';
  return apiFetch<SupervisorSummary>(`/api/supervisor/summary${qs}`);
}

export async function startDemoScenarioApi(): Promise<{
  handover: HandoverRecord;
  blockingGate: CriticalBlockingGateResult;
  message: string;
}> {
  return apiFetch('/api/demo/start', { method: 'POST' });
}

export async function resetDemoWorkspaceApi(): Promise<{
  removedDemoHandovers: number;
  preservedHistoricalHandovers: number;
  message: string;
}> {
  return apiFetch('/api/demo/reset', { method: 'POST' });
}

export async function fetchBenchmarks(): Promise<{
  runs: BenchmarkRunRecord[];
  summary: BenchmarkSummary;
}> {
  return apiFetch('/api/benchmarks');
}

export async function recordBenchmarkApi(payload: {
  mode: 'manual_baseline' | 'ai_assisted';
  scenarioLabel: string;
  handoverDurationMinutes: number;
  obligationsExpected: number;
  obligationsDiscovered: number;
  contradictionsExpected: number;
  contradictionsCaught: number;
  comprehensionVerifiedCount: number;
  comprehensionTotalCount: number;
  interruptionLatencyMs?: number | null;
  voiceResponseLatencyMs?: number | null;
  notes?: string;
}): Promise<{ run: BenchmarkRunRecord; summary: BenchmarkSummary }> {
  return apiFetch('/api/benchmarks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
