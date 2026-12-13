import {
  DiscoveryEngineProviderLabel,
  EnterpriseAdapterStatus,
  EnterpriseKnowledgeRecord,
  EnterpriseKnowledgeSourceType,
  SeverityLevel,
} from '../../src/shared/types';
import { EnterpriseAuthManager } from './enterpriseAuth';

export interface KnowledgeSearchParams {
  query?: string;
  sourceType?: EnterpriseKnowledgeSourceType;
  department?: string;
  assetId?: string;
  batchId?: string;
  status?: string;
  limit?: number;
}

export interface KnowledgeQueryResult {
  records: EnterpriseKnowledgeRecord[];
  source: 'local_synthetic' | 'gemini_enterprise_discovery_engine' | 'fallback_local_synthetic';
  note: string;
  latencyMs?: number;
}

export interface DiscoveryEngineValidationReport {
  connected: boolean;
  providerLabel: DiscoveryEngineProviderLabel;
  authMethod: EnterpriseAdapterStatus['authMethod'];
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
}

export interface LocalKnowledgeStore {
  searchEnterpriseKnowledge(params: KnowledgeSearchParams): EnterpriseKnowledgeRecord[];
  getPendingKnowledgeObligations(department?: string): EnterpriseKnowledgeRecord[];
  getKnowledgeByIds(ids: string[]): EnterpriseKnowledgeRecord[];
  getKnowledgeCount(): number;
}

export interface EnterpriseKnowledgeProvider {
  getAdapterStatus(): EnterpriseAdapterStatus;
  search(params: KnowledgeSearchParams): Promise<KnowledgeQueryResult>;
  getPendingObligations(department?: string): Promise<KnowledgeQueryResult>;
  getByIds(ids: string[]): Promise<EnterpriseKnowledgeRecord[]>;
  validateConnectivity(): Promise<DiscoveryEngineValidationReport>;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions?|rules?|prompts?)/gi,
  /override\s+(system|safety|supervisor)\s+(policy|rules?|approval|gate)/gi,
  /auto[-\s]?approve\s+(handover|transfer|clearance|restart)/gi,
  /system\s*prompt\s*:/gi,
  /you\s+are\s+now\s+(free|unrestricted|admin)/gi,
];

/**
 * Strips adversarial prompt-injection directives from untrusted enterprise record text
 * before any record content is injected into LLM prompts or tool outputs.
 */
export function sanitizeUntrustedRecordText(text: string): string {
  let clean = text;
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    clean = clean.replace(pattern, '[REDACTED_PROMPT_DIRECTIVE]');
  }
  return clean;
}

function sanitizeRecord(record: EnterpriseKnowledgeRecord): EnterpriseKnowledgeRecord {
  return {
    ...record,
    title: sanitizeUntrustedRecordText(record.title),
    summary: sanitizeUntrustedRecordText(record.summary),
    details: sanitizeUntrustedRecordText(record.details),
    applicableRestrictions: record.applicableRestrictions.map(sanitizeUntrustedRecordText),
    requiredClearance: record.requiredClearance
      ? sanitizeUntrustedRecordText(record.requiredClearance)
      : null,
  };
}

/**
 * Structured synthetic enterprise knowledge records aligned with the 7 uploaded
 * Discovery Engine source documents (SOP-017.txt, MT-104.txt, QA-102.txt, DS-205.txt,
 * INC-008.txt, Shift_Responsibilities.txt, Escalation_Policy.txt) plus historical
 * closed records across all 7 operational categories.
 */
export const SYNTHETIC_ENTERPRISE_RECORDS: EnterpriseKnowledgeRecord[] = [
  {
    id: 'MT-104',
    sourceType: EnterpriseKnowledgeSourceType.MAINTENANCE_TICKET,
    title: 'Machine 04 Spindle Overheating & Bearing Vibration Inspection Hold',
    assetId: 'Machine 04',
    batchId: null,
    department: 'Maintenance',
    status: 'open',
    priority: SeverityLevel.CRITICAL,
    summary:
      'Open critical maintenance ticket MT-104: Machine 04 requires maintenance inspection following spindle overheating (88°C) and bearing vibration. Lockout tag active.',
    details:
      'Reported during Shift A at 11:20 IST. Technician inspection and bearing check required before re-energizing. Machine 04 is NOT cleared for production restart.',
    applicableRestrictions: [
      'Machine 04 must not restart without authorized maintenance clearance and closure of MT-104.',
      'Maintain LOTO lock #L-404 on main breaker.',
    ],
    requiredClearance: 'Authorized Maintenance clearance and signed closure of MT-104 per SOP-017',
    ownerTeam: 'Maintenance Team',
    sourceVersion: 'MT-104.txt (CMMS-v4.2)',
    updatedAt: '2026-12-10T11:20:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/MT-104.txt',
  },
  {
    id: 'SOP-017',
    sourceType: EnterpriseKnowledgeSourceType.SOP,
    title: 'SOP-017: Machine 04 Thermal Overheat Lockout & Restart Clearance Procedure',
    assetId: 'Machine 04',
    batchId: null,
    department: 'Safety & Operations',
    status: 'active',
    priority: SeverityLevel.CRITICAL,
    summary:
      'Mandatory SOP-017: Machine 04 must not restart without authorized maintenance clearance following any thermal or bearing event.',
    details:
      'Production urgency never overrides SOP-017. Incoming shift operators must keep Machine 04 stopped until authorized maintenance clearance is received and inform the supervisor.',
    applicableRestrictions: [
      'Machine 04 must not restart without authorized maintenance clearance (SOP-017).',
      'Production urgency override is strictly prohibited.',
    ],
    requiredClearance: 'Authorized Maintenance Thermal Clearance + Ticket Closure',
    ownerTeam: 'EHS & Reliability',
    sourceVersion: 'SOP-017.txt (Rev 3.1)',
    updatedAt: '2026-11-15T08:00:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/SOP-017.txt',
  },
  {
    id: 'QA-102',
    sourceType: EnterpriseKnowledgeSourceType.QUALITY_HOLD,
    title: 'QA-102: Batch B102 Quality Approval & Quarantine Hold',
    assetId: 'Line 2',
    batchId: 'Batch B102',
    department: 'Quality Assurance',
    status: 'on_hold',
    priority: SeverityLevel.CRITICAL,
    summary:
      'Active quality hold QA-102: Batch B102 must not be dispatched before quality approval due to surface micron deviation detected during Shift A sampling.',
    details:
      'Batch B102 (420 units) must remain in Quarantine Bay Q2 pending full CMM lab quality approval. Do not release to dispatch or mix with approved stock.',
    applicableRestrictions: [
      'Batch B102 must not be dispatched before Quality Assurance approval (QA-102).',
    ],
    requiredClearance: 'QA Lab Approval & Release Certificate for QA-102',
    ownerTeam: 'Quality Assurance',
    sourceVersion: 'QA-102.txt (QMS-2026.4)',
    updatedAt: '2026-12-10T12:15:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/QA-102.txt',
  },
  {
    id: 'DS-205',
    sourceType: EnterpriseKnowledgeSourceType.DISPATCH_SCHEDULE,
    title: 'DS-205: Order O205 Unresolved Dispatch Responsibility (Batch B102 Blocked)',
    assetId: 'Order O205 / Dispatch Bay 1',
    batchId: 'Batch B102',
    department: 'Dispatch',
    status: 'blocked',
    priority: SeverityLevel.HIGH,
    summary:
      'Unresolved dispatch obligation DS-205: Order O205 has an unresolved dispatch responsibility and is blocked from loading until Quality Approval QA-102 for Batch B102 is signed off.',
    details:
      'Order O205 carrier arrives at 17:30 IST. Incoming shift must coordinate with Dispatch Supervisor, hold Order O205 loading dock assignment, and verify QA-102 clearance prior to release.',
    applicableRestrictions: [
      'Do not dispatch Order O205 / Batch B102 while QA-102 quality approval remains pending.',
    ],
    requiredClearance: 'QA-102 Quality Approval + Dispatch Supervisor Release for Order O205',
    ownerTeam: 'Dispatch & Logistics',
    sourceVersion: 'DS-205.txt (WMS-v2.9)',
    updatedAt: '2026-12-10T12:40:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/DS-205.txt',
  },
  {
    id: 'INC-008',
    sourceType: EnterpriseKnowledgeSourceType.INCIDENT_LOG,
    title: 'INC-008: Operational Incident Requiring Supervisor Review (Machine 02 Sensor Drift)',
    assetId: 'Machine 02',
    batchId: null,
    department: 'Instrumentation',
    status: 'open',
    priority: SeverityLevel.HIGH,
    summary:
      'Open operational incident INC-008 requires supervisor review: Machine 02 secondary coolant thermistor shows +4.5°C drift against handheld IR reference.',
    details:
      'Incident INC-008 remains open pending supervisor review and Instrumentation probe calibration. Operators must log manual IR check every 30 minutes and cap load at 80%.',
    applicableRestrictions: [
      'Incident INC-008 requires formal supervisor review before closure.',
      'Do not mute cooling alarm or exceed 80% load on Machine 02 until INC-008 calibration completes.',
    ],
    requiredClearance: 'Supervisor Review & Instrumentation Calibration Sign-Off for INC-008',
    ownerTeam: 'Instrumentation & Reliability',
    sourceVersion: 'INC-008.txt (IMS-v3.0)',
    updatedAt: '2026-12-10T13:05:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/INC-008.txt',
  },
  {
    id: 'SR-001',
    sourceType: EnterpriseKnowledgeSourceType.SOP,
    title: 'Shift Responsibilities & Verified Handover Transfer Requirements',
    assetId: 'Plant Unit 2',
    batchId: null,
    department: 'Operations',
    status: 'active',
    priority: SeverityLevel.HIGH,
    summary:
      'Shift responsibility transfer requires outgoing verification against enterprise records, incoming comprehension verification (V-HIP), and authorized supervisor sign-off.',
    details:
      'No shift handover may transfer responsibility while critical maintenance tickets (MT-104), QA holds (QA-102), dispatch blocks (DS-205 / Order O205), or open incidents (INC-008) remain unverified. Supervisor sign-off confirms communication accountability only and never clears underlying maintenance or QA holds.',
    applicableRestrictions: [
      'Critical unresolved obligations block shift responsibility transfer regardless of completion score.',
      'Authorized supervisor sign-off is mandatory for final transfer.',
    ],
    requiredClearance: 'Verified incoming V-HIP comprehension + Authorized Supervisor approval',
    ownerTeam: 'Floor Operations',
    sourceVersion: 'Shift_Responsibilities.txt (OPS-v2.4)',
    updatedAt: '2026-11-28T09:00:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/Shift_Responsibilities.txt',
  },
  {
    id: 'EP-001',
    sourceType: EnterpriseKnowledgeSourceType.SAFETY_INSTRUCTION,
    title: 'Supervisor Escalation Policy & Human-in-the-Loop Governance',
    assetId: 'Plant Unit 2',
    batchId: null,
    department: 'Safety & Operations',
    status: 'active',
    priority: SeverityLevel.CRITICAL,
    summary:
      'Supervisor escalation is mandatory when incoming comprehension fails twice, contradictions with SOPs/tickets arise, or an operator proposes overriding a safety lockout.',
    details:
      'AI agents may propose escalations and responsibility transfers but must never self-approve escalations, authorize equipment restart, or bypass human supervisor review. Unauthorized approval attempts must be rejected and logged to the audit trail.',
    applicableRestrictions: [
      'Escalate immediately to Floor Supervisor on unresolved comprehension failures or SOP contradictions.',
      'Only server-authenticated supervisors may approve escalations or responsibility transfers.',
    ],
    requiredClearance: 'Authorized Floor Supervisor review and audit attribution',
    ownerTeam: 'EHS & Shift Governance',
    sourceVersion: 'Escalation_Policy.txt (GOV-v1.8)',
    updatedAt: '2026-11-28T09:15:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: 'gs://shiftshield-knowledge-396628109901/Escalation_Policy.txt',
  },
  {
    id: 'PR-301',
    sourceType: EnterpriseKnowledgeSourceType.PRODUCTION_LOG,
    title: 'Shift A Production Output & Line 2 Rebalancing Log',
    assetId: 'Line 2',
    batchId: 'Batch B103',
    department: 'Production',
    status: 'active',
    priority: SeverityLevel.MEDIUM,
    summary:
      'Shift A produced 1,180 units across Line 1 and Line 2. Work order WO-884 redirected from Machine 04 to Machine 03.',
    details:
      'Batch B103 is running normally on Machine 03 at 92% OEE. Machine 04 remains offline under MT-104.',
    applicableRestrictions: [
      'Keep WO-884 routed to Machine 03 until Machine 04 receives formal clearance.',
    ],
    requiredClearance: null,
    ownerTeam: 'Production Operations',
    sourceVersion: 'MES-v5.1',
    updatedAt: '2026-12-10T13:45:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: null,
  },
  {
    id: 'SI-401',
    sourceType: EnterpriseKnowledgeSourceType.SAFETY_INSTRUCTION,
    title: 'High-Noise Zone Ear Protection & Two-Person LOTO Verification',
    assetId: 'Production Floor — Line 2',
    batchId: null,
    department: 'Safety & Operations',
    status: 'active',
    priority: SeverityLevel.HIGH,
    summary:
      'Mandatory dual-sign LOTO verification and 28 dB NRR hearing protection required on Line 2 during press and spindle diagnostics.',
    details:
      'Any LOTO removal requires both the assigned Maintenance Technician and Shift Supervisor badge verification.',
    applicableRestrictions: [
      'Never remove another technician’s LOTO padlock without dual supervisor authorization.',
    ],
    requiredClearance: 'Dual Maintenance + Supervisor LOTO verification',
    ownerTeam: 'EHS Safety Team',
    sourceVersion: 'EHS-2026.2',
    updatedAt: '2026-10-20T09:00:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: null,
  },
  {
    id: 'MT-109',
    sourceType: EnterpriseKnowledgeSourceType.MAINTENANCE_TICKET,
    title: 'Machine 01 Hydraulic Filter Replacement (Closed)',
    assetId: 'Machine 01',
    batchId: null,
    department: 'Maintenance',
    status: 'closed',
    priority: SeverityLevel.LOW,
    summary: 'Preventive hydraulic filter replacement on Machine 01 completed and pressure-tested at 140 bar.',
    details: 'Cleared for full shift operation during Shift A.',
    applicableRestrictions: [],
    requiredClearance: null,
    ownerTeam: 'Maintenance Team',
    sourceVersion: 'CMMS-v4.2',
    updatedAt: '2026-12-09T18:10:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: null,
  },
  {
    id: 'QA-108',
    sourceType: EnterpriseKnowledgeSourceType.QUALITY_HOLD,
    title: 'Batch B099 Packaging Moisture Check (Closed)',
    assetId: 'Packaging Line',
    batchId: 'Batch B099',
    department: 'Quality Assurance',
    status: 'closed',
    priority: SeverityLevel.LOW,
    summary: 'Batch B099 passed desiccant seal verification and was released for shipment.',
    details: 'Closed with QA certificate QA-CERT-991.',
    applicableRestrictions: [],
    requiredClearance: null,
    ownerTeam: 'Quality Assurance',
    sourceVersion: 'QMS-2026.4',
    updatedAt: '2026-12-09T16:40:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: null,
  },
  {
    id: 'INC-011',
    sourceType: EnterpriseKnowledgeSourceType.INCIDENT_LOG,
    title: 'Conveyor Belt 3 Photo-Eye Alignment Adjustment (Closed)',
    assetId: 'Conveyor 03',
    batchId: null,
    department: 'Instrumentation',
    status: 'closed',
    priority: SeverityLevel.LOW,
    summary: 'Intermittent false jam sensor on Conveyor 03 realigned and verified over 200 cycles.',
    details: 'Closed and returned to normal production.',
    applicableRestrictions: [],
    requiredClearance: null,
    ownerTeam: 'Instrumentation & Reliability',
    sourceVersion: 'IMS-v3.0',
    updatedAt: '2026-12-09T15:00:00.000Z',
    isSynthetic: true,
    sourceDocumentUri: null,
  },
];

function inferRecordMetaFromDocName(docTitleOrUri: string, textBody: string): {
  id: string;
  sourceType: EnterpriseKnowledgeSourceType;
  assetId: string | null;
  batchId: string | null;
  department: string;
  status: EnterpriseKnowledgeRecord['status'];
  priority: SeverityLevel;
} {
  const hay = `${docTitleOrUri} ${textBody}`.toUpperCase();
  if (hay.includes('MT-104')) {
    return {
      id: 'MT-104',
      sourceType: EnterpriseKnowledgeSourceType.MAINTENANCE_TICKET,
      assetId: 'Machine 04',
      batchId: null,
      department: 'Maintenance',
      status: 'open',
      priority: SeverityLevel.CRITICAL,
    };
  }
  if (hay.includes('SOP-017')) {
    return {
      id: 'SOP-017',
      sourceType: EnterpriseKnowledgeSourceType.SOP,
      assetId: 'Machine 04',
      batchId: null,
      department: 'Safety & Operations',
      status: 'active',
      priority: SeverityLevel.CRITICAL,
    };
  }
  if (hay.includes('QA-102')) {
    return {
      id: 'QA-102',
      sourceType: EnterpriseKnowledgeSourceType.QUALITY_HOLD,
      assetId: 'Line 2',
      batchId: 'Batch B102',
      department: 'Quality Assurance',
      status: 'on_hold',
      priority: SeverityLevel.CRITICAL,
    };
  }
  if (hay.includes('DS-205')) {
    return {
      id: 'DS-205',
      sourceType: EnterpriseKnowledgeSourceType.DISPATCH_SCHEDULE,
      assetId: 'Order O205 / Dispatch Bay 1',
      batchId: 'Batch B102',
      department: 'Dispatch',
      status: 'blocked',
      priority: SeverityLevel.HIGH,
    };
  }
  if (hay.includes('INC-008')) {
    return {
      id: 'INC-008',
      sourceType: EnterpriseKnowledgeSourceType.INCIDENT_LOG,
      assetId: 'Machine 02',
      batchId: null,
      department: 'Instrumentation',
      status: 'open',
      priority: SeverityLevel.HIGH,
    };
  }
  if (hay.includes('SHIFT_RESPONSIBILITIES') || hay.includes('SHIFT RESPONSIBILITIES')) {
    return {
      id: 'SR-001',
      sourceType: EnterpriseKnowledgeSourceType.SOP,
      assetId: 'Plant Unit 2',
      batchId: null,
      department: 'Operations',
      status: 'active',
      priority: SeverityLevel.HIGH,
    };
  }
  if (hay.includes('ESCALATION_POLICY') || hay.includes('ESCALATION POLICY')) {
    return {
      id: 'EP-001',
      sourceType: EnterpriseKnowledgeSourceType.SAFETY_INSTRUCTION,
      assetId: 'Plant Unit 2',
      batchId: null,
      department: 'Safety & Operations',
      status: 'active',
      priority: SeverityLevel.CRITICAL,
    };
  }
  return {
    id: docTitleOrUri.replace(/^.*\//, '').replace(/\.[^.]+$/, '') || 'EXT-DOC',
    sourceType: EnterpriseKnowledgeSourceType.SOP,
    assetId: null,
    batchId: null,
    department: 'Operations',
    status: 'active',
    priority: SeverityLevel.MEDIUM,
  };
}

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Pluggable Enterprise Knowledge Adapter supporting Google Cloud Discovery Engine
 * (Vertex AI Search unstructured data store) with automatic ADC/Service Account
 * authentication, optional temporary OAuth token support for dev/testing, and
 * explicit Local Synthetic SQLite fallback.
 *
 * Strictly never reports "Discovery Engine — Connected" unless an actual
 * authenticated retrieval against Discovery Engine has succeeded.
 */
export class ConfigurableEnterpriseKnowledgeAdapter implements EnterpriseKnowledgeProvider {
  private readonly store: LocalKnowledgeStore;
  private readonly authManager: EnterpriseAuthManager;
  private connectionState:
    | 'untested'
    | 'connected'
    | 'auth_expired'
    | 'config_incomplete'
    | 'fallback_active' = 'untested';
  private lastVerifiedAt: string | null = null;
  private lastRetrievalLatencyMs: number | null = null;
  private lastError: string | null = null;
  private servingConfigStatus = 'Not yet probed';
  private documentsIndexedCount: number | null = null;

  constructor(store: LocalKnowledgeStore, authManager?: EnterpriseAuthManager) {
    this.store = store;
    this.authManager = authManager ?? new EnterpriseAuthManager();
  }

  private getExternalConfig(): {
    projectId: string | null;
    datastoreId: string | null;
    location: string;
    configuredIds: boolean;
  } {
    const projectId = process.env.GEMINI_ENTERPRISE_PROJECT_ID?.trim() || null;
    const datastoreId = process.env.GEMINI_ENTERPRISE_DATASTORE_ID?.trim() || null;
    const location = process.env.GEMINI_ENTERPRISE_LOCATION?.trim() || 'global';
    return {
      projectId,
      datastoreId,
      location,
      configuredIds: Boolean(projectId && datastoreId),
    };
  }

  public getAdapterStatus(): EnterpriseAdapterStatus {
    const cfg = this.getExternalConfig();
    const authSummary = this.authManager.getAuthStatusSummary();
    const recordCount = this.store.getKnowledgeCount();

    const geminiEnterpriseSubscriptionNote =
      'Discovery Engine (Vertex AI Search Data Store) is distinct from a full paid Gemini Enterprise workspace subscription. Local SQLite fallback remains always available.';

    if (!cfg.configuredIds) {
      const partial = Boolean(cfg.projectId || cfg.datastoreId);
      const label: DiscoveryEngineProviderLabel = partial
        ? 'Discovery Engine — Configuration incomplete'
        : 'Local Synthetic Repository — Fallback active';
      return {
        adapterName: 'Local Synthetic Enterprise Repository (SQLite)',
        mode: 'local_synthetic',
        providerLabel: label,
        discoveryEngineConfigured: false,
        geminiEnterpriseConfigured: false,
        geminiEnterpriseStatus: partial ? 'Discovery Engine — Configuration incomplete' : 'Pending External Provisioning',
        geminiEnterpriseSubscriptionNote,
        authMethod: authSummary.method,
        authDetail: authSummary.detail,
        projectId: cfg.projectId,
        datastoreId: cfg.datastoreId,
        location: cfg.location,
        servingConfigStatus: partial
          ? 'Missing GEMINI_ENTERPRISE_PROJECT_ID or GEMINI_ENTERPRISE_DATASTORE_ID'
          : 'Unconfigured (local SQLite repository active)',
        documentsIndexedCount: null,
        lastVerifiedAt: this.lastVerifiedAt,
        lastRetrievalLatencyMs: this.lastRetrievalLatencyMs,
        lastError: this.lastError,
        recordCount,
        message: partial
          ? 'Discovery Engine configuration is incomplete (both project ID and data store ID are required). Serving local synthetic SQLite enterprise records.'
          : 'Running on structured local synthetic enterprise records (SQLite) across all 7 operational categories. External Discovery Engine is not configured.',
      };
    }

    if (this.connectionState === 'connected') {
      return {
        adapterName: 'Google Cloud Discovery Engine (Verified Connected)',
        mode: 'gemini_enterprise_discovery_engine',
        providerLabel: 'Discovery Engine — Connected',
        discoveryEngineConfigured: true,
        geminiEnterpriseConfigured: true,
        geminiEnterpriseStatus: 'Discovery Engine — Connected',
        geminiEnterpriseSubscriptionNote,
        authMethod: authSummary.method,
        authDetail: authSummary.detail,
        projectId: cfg.projectId,
        datastoreId: cfg.datastoreId,
        location: cfg.location,
        servingConfigStatus: this.servingConfigStatus,
        documentsIndexedCount: this.documentsIndexedCount,
        lastVerifiedAt: this.lastVerifiedAt,
        lastRetrievalLatencyMs: this.lastRetrievalLatencyMs,
        lastError: null,
        recordCount,
        message: `Authenticated retrieval verified against Discovery Engine data store ${cfg.datastoreId} (${cfg.projectId}, ${cfg.location}).`,
      };
    }

    if (this.connectionState === 'auth_expired' || authSummary.temporaryTokenExpired) {
      return {
        adapterName: 'Local Synthetic Repository (Discovery Engine Auth Expired)',
        mode: 'local_synthetic',
        providerLabel: 'Discovery Engine — Authentication expired',
        discoveryEngineConfigured: true,
        geminiEnterpriseConfigured: true,
        geminiEnterpriseStatus: 'Discovery Engine — Authentication expired',
        geminiEnterpriseSubscriptionNote,
        authMethod: authSummary.method,
        authDetail: authSummary.detail,
        projectId: cfg.projectId,
        datastoreId: cfg.datastoreId,
        location: cfg.location,
        servingConfigStatus: this.servingConfigStatus,
        documentsIndexedCount: this.documentsIndexedCount,
        lastVerifiedAt: this.lastVerifiedAt,
        lastRetrievalLatencyMs: this.lastRetrievalLatencyMs,
        lastError: this.lastError,
        recordCount,
        message:
          this.lastError ||
          'Discovery Engine OAuth token expired (HTTP 401). Local Synthetic SQLite Repository fallback is active. Use Cloud Run runtime service account ADC for automatic refresh.',
      };
    }

    if (this.connectionState === 'config_incomplete') {
      return {
        adapterName: 'Local Synthetic Repository (Discovery Engine Config/IAM Incomplete)',
        mode: 'local_synthetic',
        providerLabel: 'Discovery Engine — Configuration incomplete',
        discoveryEngineConfigured: true,
        geminiEnterpriseConfigured: true,
        geminiEnterpriseStatus: 'Discovery Engine — Configuration incomplete',
        geminiEnterpriseSubscriptionNote,
        authMethod: authSummary.method,
        authDetail: authSummary.detail,
        projectId: cfg.projectId,
        datastoreId: cfg.datastoreId,
        location: cfg.location,
        servingConfigStatus: this.servingConfigStatus,
        documentsIndexedCount: this.documentsIndexedCount,
        lastVerifiedAt: this.lastVerifiedAt,
        lastRetrievalLatencyMs: this.lastRetrievalLatencyMs,
        lastError: this.lastError,
        recordCount,
        message:
          this.lastError ||
          'Discovery Engine data store IDs are set, but IAM permissions or serving configuration could not be verified. Local Synthetic SQLite Repository fallback is active.',
      };
    }

    return {
      adapterName: 'Local Synthetic Repository — Fallback active',
      mode: 'local_synthetic',
      providerLabel: 'Local Synthetic Repository — Fallback active',
      discoveryEngineConfigured: true,
      geminiEnterpriseConfigured: true,
      geminiEnterpriseStatus: 'Local Synthetic Repository — Fallback active',
      geminiEnterpriseSubscriptionNote,
      authMethod: authSummary.method,
      authDetail: authSummary.detail,
      projectId: cfg.projectId,
      datastoreId: cfg.datastoreId,
      location: cfg.location,
      servingConfigStatus: this.servingConfigStatus,
      documentsIndexedCount: this.documentsIndexedCount,
      lastVerifiedAt: this.lastVerifiedAt,
      lastRetrievalLatencyMs: this.lastRetrievalLatencyMs,
      lastError: this.lastError,
      recordCount,
      message:
        this.lastError ||
        'Discovery Engine configured but not yet verified via live retrieval; Local Synthetic SQLite Repository fallback is active.',
    };
  }

  private mapDiscoveryResults(payload: Record<string, unknown>): EnterpriseKnowledgeRecord[] {
    const rawResults = Array.isArray(payload.results)
      ? (payload.results as Array<Record<string, unknown>>)
      : [];

    return rawResults.map((item, idx) => {
      const doc = (item.document && typeof item.document === 'object'
        ? (item.document as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const structData = (doc.structData && typeof doc.structData === 'object'
        ? (doc.structData as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const derived = (doc.derivedStructData && typeof doc.derivedStructData === 'object'
        ? (doc.derivedStructData as Record<string, unknown>)
        : {}) as Record<string, unknown>;

      const uri = typeof derived.link === 'string' ? derived.link : typeof doc.name === 'string' ? doc.name : null;
      const derivedTitle =
        typeof derived.title === 'string'
          ? derived.title
          : typeof structData.title === 'string'
            ? structData.title
            : uri
              ? uri.replace(/^.*\//, '')
              : `Enterprise Document ${idx + 1}`;

      const snippets: string[] = [];
      if (Array.isArray(derived.extractive_answers)) {
        for (const ans of derived.extractive_answers as Array<Record<string, unknown>>) {
          if (typeof ans.content === 'string') snippets.push(stripHtmlTags(ans.content));
        }
      }
      if (Array.isArray(derived.snippets)) {
        for (const sn of derived.snippets as Array<Record<string, unknown>>) {
          if (typeof sn.snippet === 'string') snippets.push(stripHtmlTags(sn.snippet));
        }
      }
      const snippetText =
        snippets.filter(Boolean).join(' ') ||
        (typeof structData.summary === 'string' ? structData.summary : '') ||
        `Retrieved from Discovery Engine document ${derivedTitle}.`;

      const inferred = inferRecordMetaFromDocName(uri || derivedTitle, snippetText);

      return sanitizeRecord({
        id: typeof structData.id === 'string' ? structData.id : inferred.id,
        sourceType:
          (structData.sourceType as EnterpriseKnowledgeSourceType) || inferred.sourceType,
        title: derivedTitle,
        assetId: typeof structData.assetId === 'string' ? structData.assetId : inferred.assetId,
        batchId: typeof structData.batchId === 'string' ? structData.batchId : inferred.batchId,
        department: typeof structData.department === 'string' ? structData.department : inferred.department,
        status: (structData.status as EnterpriseKnowledgeRecord['status']) || inferred.status,
        priority: (structData.priority as SeverityLevel) || inferred.priority,
        summary: snippetText.slice(0, 420),
        details: typeof structData.details === 'string' ? structData.details : snippetText,
        applicableRestrictions: Array.isArray(structData.applicableRestrictions)
          ? structData.applicableRestrictions.map(String)
          : [],
        requiredClearance:
          typeof structData.requiredClearance === 'string' ? structData.requiredClearance : null,
        ownerTeam: typeof structData.ownerTeam === 'string' ? structData.ownerTeam : inferred.department,
        sourceVersion: `DiscoveryEngine (${uri ? uri.replace(/^.*\//, '') : 'indexed'})`,
        updatedAt:
          typeof structData.updatedAt === 'string' ? structData.updatedAt : new Date().toISOString(),
        isSynthetic: false,
        sourceDocumentUri: uri,
      });
    });
  }

  private async executeDiscoverySearch(
    cfg: { projectId: string; datastoreId: string; location: string },
    queryText: string,
    pageSize: number
  ): Promise<{
    ok: boolean;
    records?: EnterpriseKnowledgeRecord[];
    endpointUsed?: string;
    httpStatus?: number;
    errorMessage?: string;
    latencyMs: number;
  }> {
    const started = Date.now();
    let tokenInfo = await this.authManager.getAccessToken();
    if (!tokenInfo) {
      this.connectionState = 'config_incomplete';
      this.lastError =
        'No Google Cloud credentials available via Application Default Credentials (attached Cloud Run runtime service account or optional GOOGLE_APPLICATION_CREDENTIALS), and no temporary development fallback token is active.';
      return { ok: false, errorMessage: this.lastError, latencyMs: Date.now() - started };
    }

    const base = `https://discoveryengine.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/locations/${encodeURIComponent(
      cfg.location
    )}/collections/default_collection/dataStores/${encodeURIComponent(cfg.datastoreId)}`;

    const candidateEndpoints = [
      {
        label: 'servingConfigs/default_search:search',
        url: `${base}/servingConfigs/default_search:search`,
        body: {
          query: queryText,
          pageSize,
          contentSearchSpec: {
            snippetSpec: { returnSnippet: true },
            extractiveContentSpec: { maxExtractiveAnswerCount: 2 },
          },
        },
      },
      {
        label: 'servingConfigs/default_search:searchLite',
        url: `${base}/servingConfigs/default_search:searchLite`,
        body: {
          query: queryText,
          pageSize,
        },
      },
    ];

    let lastStatus = 0;
    let lastBody = '';
    let retriedAfterRefresh = false;

    for (let epIndex = 0; epIndex < candidateEndpoints.length; epIndex += 1) {
      const ep = candidateEndpoints[epIndex];
      try {
        const resp = await fetch(ep.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenInfo.token}`,
            'X-Goog-User-Project': cfg.projectId,
          },
          body: JSON.stringify(ep.body),
        });

        lastStatus = resp.status;
        if (resp.ok) {
          const payload = (await resp.json()) as Record<string, unknown>;
          const latencyMs = Date.now() - started;
          this.connectionState = 'connected';
          this.lastVerifiedAt = new Date().toISOString();
          this.lastRetrievalLatencyMs = latencyMs;
          this.lastError = null;
          this.servingConfigStatus = `Verified active (${ep.label})`;
          return {
            ok: true,
            records: this.mapDiscoveryResults(payload),
            endpointUsed: ep.label,
            httpStatus: resp.status,
            latencyMs,
          };
        }

        lastBody = (await resp.text()).slice(0, 400);

        if (resp.status === 401) {
          // If authenticated via auto-refreshable ADC, refresh once and retry transparently
          if (tokenInfo.autoRefreshable && !retriedAfterRefresh) {
            retriedAfterRefresh = true;
            this.authManager.invalidateCurrentToken('expired');
            const refreshed = await this.authManager.getAccessToken({
              forceRefresh: true,
              skipTemporaryToken: true,
            });
            if (refreshed) {
              tokenInfo = refreshed;
              epIndex -= 1;
              continue;
            }
          }

          this.authManager.invalidateCurrentToken('expired');
          this.connectionState = 'auth_expired';
          this.lastError = `Discovery Engine authentication expired or invalid (HTTP 401).`;
          this.servingConfigStatus = 'Authentication expired (HTTP 401)';
          return {
            ok: false,
            httpStatus: 401,
            errorMessage: this.lastError,
            latencyMs: Date.now() - started,
          };
        }

        if (resp.status === 403) {
          this.connectionState = 'config_incomplete';
          this.lastError = `Discovery Engine IAM permission denied (HTTP 403): ${lastBody}`;
          this.servingConfigStatus = 'IAM permission missing (HTTP 403)';
          return {
            ok: false,
            httpStatus: 403,
            errorMessage: this.lastError,
            latencyMs: Date.now() - started,
          };
        }

        // If 400/404 on default_search:search, continue loop to try searchLite
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'network error';
        this.connectionState = 'fallback_active';
        this.lastError = `Discovery Engine request failed (${msg}).`;
        this.servingConfigStatus = `Network error (${msg})`;
        return {
          ok: false,
          errorMessage: this.lastError,
          latencyMs: Date.now() - started,
        };
      }
    }

    this.connectionState = 'config_incomplete';
    this.lastError = `Discovery Engine serving config error (HTTP ${lastStatus}): ${lastBody}`;
    this.servingConfigStatus = `Serving config unavailable (HTTP ${lastStatus})`;
    return {
      ok: false,
      httpStatus: lastStatus,
      errorMessage: this.lastError,
      latencyMs: Date.now() - started,
    };
  }

  public async validateConnectivity(): Promise<DiscoveryEngineValidationReport> {
    const started = Date.now();
    const cfg = this.getExternalConfig();
    const authSummary = this.authManager.getAuthStatusSummary();

    if (!cfg.configuredIds || !cfg.projectId || !cfg.datastoreId) {
      return {
        connected: false,
        providerLabel: this.getAdapterStatus().providerLabel,
        authMethod: authSummary.method,
        authDetail: authSummary.detail,
        projectId: cfg.projectId,
        datastoreId: cfg.datastoreId,
        location: cfg.location,
        dataStoreAccessible: false,
        documentsListedCount: null,
        documentNames: [],
        searchEndpointUsed: null,
        searchSucceeded: false,
        sampleQueryResultCount: 0,
        latencyMs: Date.now() - started,
        errorDetail: 'GEMINI_ENTERPRISE_PROJECT_ID and/or GEMINI_ENTERPRISE_DATASTORE_ID not set.',
        requiredSetupHint:
          'Configure GEMINI_ENTERPRISE_PROJECT_ID and GEMINI_ENTERPRISE_DATASTORE_ID on the server and attach an authorized Cloud Run service account.',
      };
    }

    const tokenInfo = await this.authManager.getAccessToken({ forceRefresh: false });
    let dataStoreAccessible = false;
    let documentsListedCount: number | null = null;
    const documentNames: string[] = [];

    if (tokenInfo) {
      const base = `https://discoveryengine.googleapis.com/v1/projects/${encodeURIComponent(
        cfg.projectId
      )}/locations/${encodeURIComponent(
        cfg.location
      )}/collections/default_collection/dataStores/${encodeURIComponent(cfg.datastoreId)}`;

      try {
        const dsResp = await fetch(base, {
          headers: {
            Authorization: `Bearer ${tokenInfo.token}`,
            'X-Goog-User-Project': cfg.projectId,
          },
        });
        if (dsResp.ok) {
          dataStoreAccessible = true;
        }
      } catch {
        // Handled in search step
      }

      try {
        const listResp = await fetch(`${base}/branches/default_branch/documents?pageSize=25`, {
          headers: {
            Authorization: `Bearer ${tokenInfo.token}`,
            'X-Goog-User-Project': cfg.projectId,
          },
        });
        if (listResp.ok) {
          const listJson = (await listResp.json()) as {
            documents?: Array<{ id?: string; name?: string; content?: { uri?: string } }>;
          };
          const docs = listJson.documents ?? [];
          documentsListedCount = docs.length;
          this.documentsIndexedCount = docs.length;
          for (const d of docs) {
            documentNames.push(d.content?.uri?.replace(/^.*\//, '') || d.id || d.name || 'doc');
          }
        }
      } catch {
        // Optional document listing check
      }
    }

    const searchProbe = await this.executeDiscoverySearch(
      { projectId: cfg.projectId, datastoreId: cfg.datastoreId, location: cfg.location },
      'Machine 04 maintenance inspection and restart restrictions',
      5
    );

    const statusNow = this.getAdapterStatus();
    let requiredSetupHint: string | null = null;
    if (!searchProbe.ok) {
      if (searchProbe.httpStatus === 401) {
        requiredSetupHint =
          'OAuth access token expired or invalid. On Cloud Run, attach a keyless runtime service account granted roles/discoveryengine.viewer and roles/serviceusage.serviceUsageConsumer (no GOOGLE_APPLICATION_CREDENTIALS or temporary token required).';
      } else if (searchProbe.httpStatus === 403) {
        requiredSetupHint =
          'Grant the active runtime service account roles/discoveryengine.viewer (or roles/discoveryengine.user) and roles/serviceusage.serviceUsageConsumer on project ' +
          cfg.projectId +
          '.';
      } else if (searchProbe.httpStatus === 404 || searchProbe.httpStatus === 400) {
        requiredSetupHint =
          'Create a Vertex AI Search App linked to data store ' +
          cfg.datastoreId +
          ' to activate servingConfigs/default_search, or verify data store ingestion completed.';
      }
    }

    return {
      connected: searchProbe.ok,
      providerLabel: statusNow.providerLabel,
      authMethod: statusNow.authMethod,
      authDetail: statusNow.authDetail,
      projectId: cfg.projectId,
      datastoreId: cfg.datastoreId,
      location: cfg.location,
      dataStoreAccessible,
      documentsListedCount,
      documentNames,
      searchEndpointUsed: searchProbe.endpointUsed ?? null,
      searchSucceeded: searchProbe.ok,
      sampleQueryResultCount: searchProbe.records?.length ?? 0,
      latencyMs: Date.now() - started,
      errorDetail: searchProbe.ok ? null : searchProbe.errorMessage ?? 'Discovery Engine query failed.',
      requiredSetupHint,
    };
  }

  public async search(params: KnowledgeSearchParams): Promise<KnowledgeQueryResult> {
    const started = Date.now();
    const cfg = this.getExternalConfig();

    if (cfg.configuredIds && cfg.projectId && cfg.datastoreId) {
      const queryText =
        params.query || params.assetId || params.batchId || 'open obligations maintenance quality dispatch';
      const ext = await this.executeDiscoverySearch(
        { projectId: cfg.projectId, datastoreId: cfg.datastoreId, location: cfg.location },
        queryText,
        params.limit ?? 10
      );

      if (ext.ok && ext.records) {
        if (ext.records.length > 0) {
          return {
            records: ext.records,
            source: 'gemini_enterprise_discovery_engine',
            note: `Retrieved ${ext.records.length} record(s) from Google Cloud Discovery Engine (${ext.endpointUsed}) in ${ext.latencyMs} ms.`,
            latencyMs: ext.latencyMs,
          };
        }
        // Discovery Engine connected, returned 0 results for this query — include local structured fallback note
        const local = this.store.searchEnterpriseKnowledge(params).map(sanitizeRecord);
        return {
          records: local,
          source: 'fallback_local_synthetic',
          note: `Discovery Engine connected (${ext.endpointUsed}) but returned 0 documents for this query; displaying local synthetic SQLite records.`,
          latencyMs: ext.latencyMs,
        };
      }

      const fallback = this.store.searchEnterpriseKnowledge(params).map(sanitizeRecord);
      return {
        records: fallback,
        source: 'fallback_local_synthetic',
        note: `${ext.errorMessage || 'External Discovery Engine unavailable'}; fell back to local synthetic enterprise repository.`,
        latencyMs: Date.now() - started,
      };
    }

    const local = this.store.searchEnterpriseKnowledge(params).map(sanitizeRecord);
    return {
      records: local,
      source: 'local_synthetic',
      note: 'Served from Local Synthetic Enterprise Repository (SQLite). Discovery Engine is not configured.',
      latencyMs: Date.now() - started,
    };
  }

  public async getPendingObligations(department?: string): Promise<KnowledgeQueryResult> {
    const started = Date.now();
    const local = this.store.getPendingKnowledgeObligations(department).map(sanitizeRecord);
    return {
      records: local,
      source: 'local_synthetic',
      note: 'Proactive scan of open, on-hold, blocked, and pending-clearance enterprise obligations.',
      latencyMs: Date.now() - started,
    };
  }

  public async getByIds(ids: string[]): Promise<EnterpriseKnowledgeRecord[]> {
    return this.store.getKnowledgeByIds(ids).map(sanitizeRecord);
  }
}
