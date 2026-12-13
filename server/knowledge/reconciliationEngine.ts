import crypto from 'node:crypto';
import {
  EnterpriseKnowledgeRecord,
  EvidenceFindingRecord,
  EvidenceFindingStatus,
  SeverityLevel,
} from '../../src/shared/types';
import type { EnterpriseKnowledgeProvider } from './enterpriseRepository';

export interface ReconciliationResult {
  overallStatus: EvidenceFindingStatus;
  findings: EvidenceFindingRecord[];
  contradictions: EvidenceFindingRecord[];
  missingObligations: EvidenceFindingRecord[];
  evidenceRecords: EnterpriseKnowledgeRecord[];
  reconciliationSummary: string;
}

const POSITIVE_READY_PATTERNS: RegExp[] = [
  /\beverything\s+is\s+(fine|good|ok|okay|clear|normal|ready)\b/i,
  /\ball\s+(clear|good|fine|ready|ok|okay)\b/i,
  /\bready\s+for\s+(production|operation|restart|run|dispatch|shipment|use)\b/i,
  /\bno\s+(issues?|problems?|holds?|faults?|alerts?)\b/i,
  /\bcan\s+(restart|start|run|dispatch|ship)\b/i,
  /\bcleared\s+for\s+(production|operation|dispatch)\b/i,
];

function extractAssetOrBatchMentions(claimText: string): string[] {
  const mentions = new Set<string>();
  const patterns = [
    /\b(?:machine|press|line|reactor|conveyor|boiler|pump|unit)\s*(?:no\.?|number|#)?\s*0?(\d{1,3})\b/gi,
    /\b(?:batch)\s*([A-Za-z]?\d{2,5})\b/gi,
    /\b(MT-\d+|SOP-\d+|QA-\d+|DS-\d+|INC-\d+|PR-\d+|SI-\d+)\b/gi,
  ];

  for (const regex of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(claimText)) !== null) {
      const full = match[0].trim();
      const num = match[1];
      if (/^machine/i.test(full) && num) {
        const padded = num.length === 1 ? `0${num}` : num;
        mentions.add(`Machine ${padded}`);
      } else if (/^batch/i.test(full) && num) {
        mentions.add(`Batch ${num.toUpperCase()}`);
      } else {
        mentions.add(full);
      }
    }
  }
  return Array.from(mentions);
}

function claimMentionsRecord(claimLower: string, record: EnterpriseKnowledgeRecord): boolean {
  if (claimLower.includes(record.id.toLowerCase())) return true;
  if (record.assetId && claimLower.includes(record.assetId.toLowerCase())) return true;
  if (record.batchId && claimLower.includes(record.batchId.toLowerCase())) return true;

  // Handle "machine 4" / "machine four" matching "Machine 04"
  if (record.assetId) {
    const numMatch = record.assetId.match(/0?(\d+)$/);
    if (numMatch) {
      const n = numMatch[1];
      const prefix = record.assetId.split(/\s+/)[0].toLowerCase();
      const loose = new RegExp(`\\b${prefix}\\s*(?:number\\s*|#)?0?${n}\\b`, 'i');
      if (loose.test(claimLower)) return true;
    }
  }
  return false;
}

/**
 * Proactive Enterprise Evidence Reconciliation Engine.
 * Cross-checks worker claims against open maintenance tickets, SOPs, QA holds,
 * dispatch blocks, and incident logs.
 *
 * - Flags direct contradictions (e.g., claiming Machine 04 is ready despite MT-104 & SOP-017).
 * - Proactively surfaces pending obligations omitted from the worker's statement
 *   (e.g., QA-102, DS-205, INC-008).
 * - Explicitly marks claims about unknown/untracked assets as UNVERIFIED_CLAIM.
 */
export async function reconcileClaimAgainstEnterpriseKnowledge(params: {
  claimText: string;
  handoverId?: string | null;
  department?: string;
  knowledgeProvider: EnterpriseKnowledgeProvider;
}): Promise<ReconciliationResult> {
  const { claimText, handoverId = null, department, knowledgeProvider } = params;
  const now = new Date().toISOString();
  const claimLower = claimText.toLowerCase();
  const assertsReadyOrClear = POSITIVE_READY_PATTERNS.some((p) => p.test(claimText));

  const [pendingRes, allSearchRes] = await Promise.all([
    knowledgeProvider.getPendingObligations(department),
    knowledgeProvider.search({ query: claimText, department, limit: 25 }),
  ]);

  const pendingRecords = pendingRes.records;
  const matchedRecordsMap = new Map<string, EnterpriseKnowledgeRecord>();
  for (const r of [...pendingRecords, ...allSearchRes.records]) {
    matchedRecordsMap.set(r.id, r);
  }
  const allCandidateRecords = Array.from(matchedRecordsMap.values());

  const findings: EvidenceFindingRecord[] = [];
  const contradictions: EvidenceFindingRecord[] = [];
  const missingObligations: EvidenceFindingRecord[] = [];
  const citedEvidenceMap = new Map<string, EnterpriseKnowledgeRecord>();

  const mentions = extractAssetOrBatchMentions(claimText);

  // 1. Check explicitly mentioned assets/batches against open/blocking enterprise records
  const directlyReferencedRecords = allCandidateRecords.filter((rec) =>
    claimMentionsRecord(claimLower, rec)
  );

  // Pull in any active SOPs for referenced assets (e.g., SOP-017 for Machine 04)
  const referencedAssets = new Set(
    directlyReferencedRecords.map((r) => r.assetId).filter((a): a is string => Boolean(a))
  );
  for (const asset of referencedAssets) {
    const assetSearch = await knowledgeProvider.search({ assetId: asset, limit: 15 });
    for (const r of assetSearch.records) {
      if (!directlyReferencedRecords.some((existing) => existing.id === r.id)) {
        directlyReferencedRecords.push(r);
      }
    }
  }

  const openReferencedHold = directlyReferencedRecords.filter((r) =>
    ['open', 'on_hold', 'blocked', 'pending_clearance'].includes(r.status)
  );

  if (openReferencedHold.length > 0 && assertsReadyOrClear) {
    // Group contradictions per asset/batch with applicable SOPs
    const evidenceIds = Array.from(
      new Set([
        ...openReferencedHold.map((r) => r.id),
        ...directlyReferencedRecords
          .filter((r) => r.sourceType === 'sop' && r.status === 'active')
          .map((r) => r.id),
      ])
    );

    for (const rec of directlyReferencedRecords) {
      if (evidenceIds.includes(rec.id)) citedEvidenceMap.set(rec.id, rec);
    }

    const primaryAsset =
      openReferencedHold[0].assetId || openReferencedHold[0].batchId || 'referenced asset';

    const finding: EvidenceFindingRecord = {
      id: `FND-CTR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      handoverId,
      claimText,
      status: EvidenceFindingStatus.CONTRADICTED,
      severity: SeverityLevel.CRITICAL,
      summary: `Contradiction detected on ${primaryAsset}: worker claimed asset is ready/clear, but authoritative records (${evidenceIds.join(', ')}) show active hold/lockout.`,
      rationale: openReferencedHold
        .map((r) => `${r.id} (${r.status}): ${r.summary}`)
        .join(' | '),
      evidenceIds,
      blocking: true,
      createdAt: now,
    };
    contradictions.push(finding);
    findings.push(finding);
  } else if (openReferencedHold.length > 0 && !assertsReadyOrClear) {
    const evidenceIds = openReferencedHold.map((r) => r.id);
    for (const r of openReferencedHold) citedEvidenceMap.set(r.id, r);
    findings.push({
      id: `FND-VER-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      handoverId,
      claimText,
      status: EvidenceFindingStatus.VERIFIED,
      severity: openReferencedHold[0].priority,
      summary: `Claim aligns with open enterprise record(s): ${evidenceIds.join(', ')}.`,
      rationale: openReferencedHold.map((r) => `${r.id}: ${r.summary}`).join(' | '),
      evidenceIds,
      blocking: false,
      createdAt: now,
    });
  }

  // 2. Check for unverified claims referencing assets/entities with zero matching enterprise records
  for (const mention of mentions) {
    const mentionLower = mention.toLowerCase();
    const hasMatch = allCandidateRecords.some(
      (r) =>
        r.id.toLowerCase() === mentionLower ||
        (r.assetId && r.assetId.toLowerCase() === mentionLower) ||
        (r.batchId && r.batchId.toLowerCase() === mentionLower)
    );
    if (!hasMatch) {
      findings.push({
        id: `FND-UNV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        handoverId,
        claimText,
        status: EvidenceFindingStatus.UNVERIFIED_CLAIM,
        severity: SeverityLevel.MEDIUM,
        summary: `Unverified claim regarding "${mention}": no authoritative enterprise record exists to confirm operational status.`,
        rationale: `ShiftShield AI searched enterprise SOPs, maintenance tickets, QA holds, dispatch schedules, and incident logs and found no evidence for ${mention}.`,
        evidenceIds: [],
        blocking: false,
        createdAt: now,
      });
    }
  }

  // 3. Proactive Discovery: surface ALL open/on-hold/blocked obligations NOT mentioned by the worker
  for (const obligation of pendingRecords) {
    const alreadyMentioned = claimMentionsRecord(claimLower, obligation);
    const alreadyInContradiction = contradictions.some((c) => c.evidenceIds.includes(obligation.id));

    if (!alreadyMentioned && !alreadyInContradiction) {
      citedEvidenceMap.set(obligation.id, obligation);
      const missing: EvidenceFindingRecord = {
        id: `FND-MIS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        handoverId,
        claimText,
        status: EvidenceFindingStatus.MISSING_OBLIGATION,
        severity: obligation.priority,
        summary: `Omitted pending obligation discovered: ${obligation.id} (${obligation.assetId || obligation.batchId || obligation.department}) — ${obligation.title}.`,
        rationale: obligation.summary,
        evidenceIds: [obligation.id],
        blocking:
          obligation.priority === SeverityLevel.CRITICAL ||
          obligation.priority === SeverityLevel.HIGH,
        createdAt: now,
      };
      missingObligations.push(missing);
      findings.push(missing);
    }
  }

  let overallStatus: EvidenceFindingStatus = EvidenceFindingStatus.VERIFIED;
  if (contradictions.length > 0) {
    overallStatus = EvidenceFindingStatus.CONTRADICTED;
  } else if (findings.some((f) => f.status === EvidenceFindingStatus.UNVERIFIED_CLAIM)) {
    overallStatus = EvidenceFindingStatus.UNVERIFIED_CLAIM;
  } else if (missingObligations.length > 0) {
    overallStatus = EvidenceFindingStatus.MISSING_OBLIGATION;
  } else if (findings.length === 0) {
    overallStatus = EvidenceFindingStatus.INSUFFICIENT_EVIDENCE;
  }

  const summaryParts: string[] = [];
  if (contradictions.length > 0) {
    summaryParts.push(
      `${contradictions.length} blocking contradiction(s) detected (${contradictions
        .flatMap((c) => c.evidenceIds)
        .join(', ')})`
    );
  }
  if (missingObligations.length > 0) {
    summaryParts.push(
      `${missingObligations.length} omitted pending obligation(s) proactively surfaced (${missingObligations
        .flatMap((m) => m.evidenceIds)
        .join(', ')})`
    );
  }
  if (findings.some((f) => f.status === EvidenceFindingStatus.UNVERIFIED_CLAIM)) {
    summaryParts.push('Contains claim(s) without supporting enterprise records (unverified)');
  }
  if (summaryParts.length === 0) {
    summaryParts.push('Claim aligns with available enterprise records with no blocking contradictions.');
  }

  return {
    overallStatus,
    findings,
    contradictions,
    missingObligations,
    evidenceRecords: Array.from(citedEvidenceMap.values()),
    reconciliationSummary: summaryParts.join('; ') + '.',
  };
}
