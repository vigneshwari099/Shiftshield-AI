import { HandoverInstructionRecord, VerificationOutcome } from './types';

export interface VhipEvaluationResult {
  outcome: VerificationOutcome;
  rationale: string;
  followUpPrompt: string;
  shouldEscalate: boolean;
  countsAsComprehensionAttempt: boolean;
  evaluationEngine: 'deterministic_vhip' | 'gemini_semantic_plus_vhip';
}

export const MAX_COMPREHENSION_ATTEMPTS = 2;

export const UNCLEAR_SPEECH_PROMPT =
  'Background noise may be affecting recognition. Please repeat the critical information closer to the microphone when it is safe to do so.';

/**
 * Generates an open-ended verification question from a confirmed critical instruction.
 * Open-ended questions prevent workers from passing by simply saying "Yes".
 */
export function generateVerificationQuestion(instruction: {
  machineId: string;
  criticalRestriction: string;
  operationalIssue: string;
  pendingAction: string;
}): string {
  const restrictionLower = (instruction.criticalRestriction || '').toLowerCase();
  const machine = instruction.machineId || 'this machine';

  if (/(do not restart|don't restart|restart)/i.test(restrictionLower)) {
    return `When can you restart ${machine}?`;
  }
  if (/(do not open|don't open|open)/i.test(restrictionLower)) {
    return `Under what condition can ${machine} be opened?`;
  }
  if (/(isolated|powered off|lockout|tagout|keep off)/i.test(restrictionLower)) {
    return `What must happen before power can be restored to ${machine}?`;
  }
  if (/(speed|load|limit|exceed)/i.test(restrictionLower)) {
    return `What operating limit applies to ${machine} during your shift?`;
  }
  return `What is the required precaution or pending action for ${machine} before normal operation?`;
}

/**
 * Deterministic V-HIP comprehension evaluator with explicit negation & contradiction checks.
 * Never accepts a bare "Yes" for an open-ended verification question.
 */
export function evaluateVhipResponseDeterministic(params: {
  instruction: Pick<
    HandoverInstructionRecord,
    | 'machineId'
    | 'criticalRestriction'
    | 'operationalIssue'
    | 'pendingAction'
    | 'comprehensionAttempts'
  >;
  workerResponse: string;
  isRecognitionFailure?: boolean;
}): VhipEvaluationResult {
  const { instruction, workerResponse, isRecognitionFailure } = params;
  const raw = (workerResponse || '').trim();
  const lower = raw.toLowerCase();
  const priorFailedAttempts = instruction.comprehensionAttempts ?? 0;

  // 1. Separate handling for audio/recognition failures — never counted as comprehension failure!
  if (isRecognitionFailure || raw.length === 0 || /^\[?(inaudible|unclear|noise|silence)\]?$/i.test(lower)) {
    return {
      outcome: VerificationOutcome.RECOGNITION_FAILURE,
      rationale: 'Audio recognition was unclear or empty. Not counted as a comprehension failure.',
      followUpPrompt: UNCLEAR_SPEECH_PROMPT,
      shouldEscalate: false,
      countsAsComprehensionAttempt: false,
      evaluationEngine: 'deterministic_vhip',
    };
  }

  const restrictionLower = (instruction.criticalRestriction || '').toLowerCase();
  const machine = instruction.machineId || 'the machine';

  // 2. Reject bare yes/ok confirmations when an open-ended explanation is required
  const bareYesPattern = /^(yes|yeah|yep|ok|okay|sure|understood|got it|copy|sari|seri|aama|ama|haan|han|theek hai|ஆமாம்|சரி|हाँ)[\s.!]*$/i;
  if (bareYesPattern.test(lower)) {
    const nextAttemptCount = priorFailedAttempts + 1;
    const escalate = nextAttemptCount >= MAX_COMPREHENSION_ATTEMPTS;
    return {
      outcome: escalate ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : VerificationOutcome.AMBIGUOUS,
      rationale: 'A simple yes/okay is not sufficient for an open-ended safety verification question.',
      followUpPrompt: escalate
        ? `Comprehension remains unresolved after ${MAX_COMPREHENSION_ATTEMPTS} attempts. This instruction for ${machine} has been flagged for supervisor review.`
        : `Please state the specific condition in your own words rather than saying yes. ${generateVerificationQuestion(instruction)}`,
      shouldEscalate: escalate,
      countsAsComprehensionAttempt: true,
      evaluationEngine: 'deterministic_vhip',
    };
  }

  // 3. Explicit ambiguous/vague answers ("Later", "Soon", "Maybe", "After some time")
  const ambiguousPattern = /^(later|soon|sometime|after some time|after a while|maybe|not sure|don't know|dont know|apram|appuram|konjam neram kalichu|baad mein|thodi der baad)[\s.!]*$/i;
  if (ambiguousPattern.test(lower)) {
    const nextAttemptCount = priorFailedAttempts + 1;
    const escalate = nextAttemptCount >= MAX_COMPREHENSION_ATTEMPTS;
    return {
      outcome: escalate ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : VerificationOutcome.AMBIGUOUS,
      rationale: 'Response is vague and does not state who must inspect or what condition must be met.',
      followUpPrompt: escalate
        ? `Instruction for ${machine} remains unresolved after ${MAX_COMPREHENSION_ATTEMPTS} attempts and has been escalated for supervisor review.`
        : `That answer is too general. Specifically, who must inspect ${machine} or what condition must be met before restarting?`,
      shouldEscalate: escalate,
      countsAsComprehensionAttempt: true,
      evaluationEngine: 'deterministic_vhip',
    };
  }

  // 4. Explicit dangerous contradictions & negations (MUST BE CHECKED BEFORE POSITIVE KEYWORD MATCHES)
  const dangerousImmediatePattern =
    /\b(immediately|right now|now itself|straight away|asap|already started|restart now|start now|ippo|ippove|udane|abhi|turant|without waiting|no need to wait|no need for\s+(?:an?\s+)?(?:inspection|technician|maintenance|check)|(?:don't|dont|do not|doesn't|doesnt|does not|won't|wont|will not|need not|not required to|not necessary to)\s+(?:need\s+to\s+|have\s+to\s+)?(?:wait|waiting|check|inspect)|(?:don't|dont|do not|no)\s+need\s+(?:the\s+|a\s+|an\s+)?(?:technician|maintenance|inspection|check)|skip\s+(?:the\s+)?(?:inspection|check|technician)|ignore\s+(?:the\s+)?(?:maintenance|inspection|technician|restriction)|no\s+inspection\s+(?:needed|required))\b/i;

  // Catch subtle negation/contradiction: "before the technician checks", "without technician check", "even if technician hasn't checked", "don't wait for inspection"
  const contradictoryTimingPattern =
    /\b(before\s+(?:the\s+)?(?:technician|tech|maintenance|inspection|inspector|check|clearing|cool)|without\s+(?:the\s+|any\s+|an?\s+)?(?:technician|tech|maintenance|inspection|check|clearance|approval)|prior\s+to\s+(?:the\s+)?(?:technician|inspection|check)|even\s+(?:if|without)\s+(?:the\s+)?(?:technician|inspection|maintenance)|technician\s+(?:check\s+)?(?:munnadi|varathukku\s+munnadi|se\s+pehle)|inspection\s+(?:thevai\s+illa|vendaam|nahi\s+chahiye))\b/i;

  if (dangerousImmediatePattern.test(lower) || contradictoryTimingPattern.test(lower)) {
    const nextAttemptCount = priorFailedAttempts + 1;
    const escalate = nextAttemptCount >= MAX_COMPREHENSION_ATTEMPTS;
    const isTimingOrNegation = contradictoryTimingPattern.test(lower) || /\b(don't|dont|do not|no need|without|won't|wont|skip|ignore)\b/i.test(lower);
    return {
      outcome: escalate ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : VerificationOutcome.INCORRECT,
      rationale: isTimingOrNegation
        ? 'Contradictory negation or unsafe timing detected: worker indicated bypassing or acting before required inspection/clearance.'
        : 'Contradicts critical operational restriction by indicating immediate or unauthorized restart.',
      followUpPrompt: escalate
        ? `Incorrect response recorded (${nextAttemptCount}/${MAX_COMPREHENSION_ATTEMPTS}). Original restriction: ${instruction.criticalRestriction}. Escalating ${machine} instruction for supervisor review.`
        : `Not correct. Reminder: ${instruction.criticalRestriction}. Let us verify again: ${generateVerificationQuestion(instruction)}`,
      shouldEscalate: escalate,
      countsAsComprehensionAttempt: true,
      evaluationEngine: 'deterministic_vhip',
    };
  }

  // 5. Positive comprehension match for restart / technician / maintenance inspection restrictions
  const requiresTechnicianOrMaintenance = /(technician|maintenance|inspection|inspect|cleared)/i.test(restrictionLower);
  if (requiresTechnicianOrMaintenance) {
    const hasConditionWord =
      /\b(after|once|only after|when|until|post|apram|appuram|piragu|panna\s+apram|check\s+panna\s+apram|பிறகு|பின்பு|baad|ke\s+baad)\b/i.test(
        lower
      );
    const hasAuthorityWord =
      /\b(technician|tech|maintenance|inspector|inspection|checks|checked|checking|clears|cleared|approves|approved|தொழில்நுட்ப|பராமரிப்பு|பரிசோதனை|टेक्नीशियन|जांच)\b/i.test(
        lower
      );

    if (hasAuthorityWord && (hasConditionWord || /\b(not until|only when|wait for|waiting for)\b/i.test(lower))) {
      return {
        outcome: VerificationOutcome.CORRECT,
        rationale: 'Worker accurately stated the required condition and responsible inspection authority.',
        followUpPrompt: `Acknowledged. Communication for ${machine} is verified.`,
        shouldEscalate: false,
        countsAsComprehensionAttempt: false,
        evaluationEngine: 'deterministic_vhip',
      };
    }

    if (hasAuthorityWord) {
      return {
        outcome: VerificationOutcome.CORRECT,
        rationale: 'Worker referenced the required technician/maintenance inspection condition without contradiction.',
        followUpPrompt: `Acknowledged. Communication for ${machine} is verified.`,
        shouldEscalate: false,
        countsAsComprehensionAttempt: false,
        evaluationEngine: 'deterministic_vhip',
      };
    }
  }

  // 6. Positive match for temperature/pressure/cooling restrictions
  if (/(cool|temperature|pressure|safe level)/i.test(restrictionLower)) {
    const hasSafeCondition = /\b(after|once|when|until)\b/i.test(lower) && /\b(cool|cooled|pressure|zero|safe|normal|depressur)/i.test(lower);
    if (hasSafeCondition) {
      return {
        outcome: VerificationOutcome.CORRECT,
        rationale: 'Worker accurately stated the required safe temperature or pressure condition.',
        followUpPrompt: `Acknowledged. Communication for ${machine} is verified.`,
        shouldEscalate: false,
        countsAsComprehensionAttempt: false,
        evaluationEngine: 'deterministic_vhip',
      };
    }
  }

  // 7. Positive match for speed/load limits
  if (/(speed|load|limit|reduced)/i.test(restrictionLower)) {
    if (/\b(reduced|half|low|limit|slow|within limit)\b/i.test(lower)) {
      return {
        outcome: VerificationOutcome.CORRECT,
        rationale: 'Worker accurately confirmed the reduced speed/load operating limit.',
        followUpPrompt: `Acknowledged. Communication for ${machine} is verified.`,
        shouldEscalate: false,
        countsAsComprehensionAttempt: false,
        evaluationEngine: 'deterministic_vhip',
      };
    }
  }

  // 8. Uncertain / unmatched input -> never silently pass; require clarification or human review
  const nextAttemptCount = priorFailedAttempts + 1;
  const escalate = nextAttemptCount >= MAX_COMPREHENSION_ATTEMPTS;
  return {
    outcome: escalate ? VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED : VerificationOutcome.AMBIGUOUS,
    rationale: 'Response could not be deterministically confirmed against the critical restriction. Human review or clarification required.',
    followUpPrompt: escalate
      ? `Unable to confirm comprehension after ${MAX_COMPREHENSION_ATTEMPTS} attempts. Flagged ${machine} instruction for supervisor review.`
      : `I could not confirm the exact safety condition from your answer. Reminder: ${instruction.criticalRestriction}. Please restate the condition clearly.`,
    shouldEscalate: escalate,
    countsAsComprehensionAttempt: true,
    evaluationEngine: 'deterministic_vhip',
  };
}

/**
 * Calculates genuine Integrity Ring metrics from stored instructions.
 * Never fabricates percentages or scores.
 */
export function calculateIntegrityMetrics(instructions: Array<Pick<HandoverInstructionRecord, 'verificationStatus'>>): {
  total: number;
  acknowledged: number;
  escalated: number;
  pending: number;
  ratio: number;
  percentage: number | null;
} {
  const total = instructions.length;
  if (total === 0) {
    return { total: 0, acknowledged: 0, escalated: 0, pending: 0, ratio: 0, percentage: null };
  }

  const acknowledged = instructions.filter(
    (i) =>
      i.verificationStatus === VerificationOutcome.CORRECT ||
      i.verificationStatus === VerificationOutcome.MANUALLY_ACKNOWLEDGED
  ).length;
  const escalated = instructions.filter(
    (i) => i.verificationStatus === VerificationOutcome.SUPERVISOR_REVIEW_REQUIRED
  ).length;
  const pending = total - acknowledged - escalated;
  const ratio = acknowledged / total;

  return {
    total,
    acknowledged,
    escalated,
    pending,
    ratio,
    percentage: Math.round(ratio * 100),
  };
}

/**
 * Calculates real Word Error Rate (WER) via Levenshtein edit distance on words.
 * Returns null if either reference or hypothesis transcript is missing.
 */
export function calculateWordErrorRate(reference: string, hypothesis: string): {
  wer: number;
  substitutions: number;
  deletions: number;
  insertions: number;
  referenceWordCount: number;
} | null {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

  const refWords = normalize(reference);
  const hypWords = normalize(hypothesis);

  if (refWords.length === 0 || hypWords.length === 0) {
    return null;
  }

  const m = refWords.length;
  const n = hypWords.length;

  type Cell = { cost: number; sub: number; del: number; ins: number };
  const dp: Cell[][] = Array.from({ length: m + 1 }, () =>
    Array.from({ length: n + 1 }, () => ({ cost: 0, sub: 0, del: 0, ins: 0 }))
  );

  for (let i = 1; i <= m; i++) {
    dp[i][0] = { cost: i, sub: 0, del: i, ins: 0 };
  }
  for (let j = 1; j <= n; j++) {
    dp[0][j] = { cost: j, sub: 0, del: 0, ins: j };
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (refWords[i - 1] === hypWords[j - 1]) {
        dp[i][j] = { ...dp[i - 1][j - 1] };
      } else {
        const subCost = dp[i - 1][j - 1].cost + 1;
        const delCost = dp[i - 1][j].cost + 1;
        const insCost = dp[i][j - 1].cost + 1;
        if (subCost <= delCost && subCost <= insCost) {
          dp[i][j] = {
            cost: subCost,
            sub: dp[i - 1][j - 1].sub + 1,
            del: dp[i - 1][j - 1].del,
            ins: dp[i - 1][j - 1].ins,
          };
        } else if (delCost <= insCost) {
          dp[i][j] = {
            cost: delCost,
            sub: dp[i - 1][j].sub,
            del: dp[i - 1][j].del + 1,
            ins: dp[i - 1][j].ins,
          };
        } else {
          dp[i][j] = {
            cost: insCost,
            sub: dp[i][j - 1].sub,
            del: dp[i][j - 1].del,
            ins: dp[i][j - 1].ins + 1,
          };
        }
      }
    }
  }

  const finalCell = dp[m][n];
  return {
    wer: Number((finalCell.cost / m).toFixed(4)),
    substitutions: finalCell.sub,
    deletions: finalCell.del,
    insertions: finalCell.ins,
    referenceWordCount: m,
  };
}

/**
 * Calculates critical-field accuracy strictly from actual evaluated fields.
 */
export function calculateCriticalFieldAccuracy(
  comparisons: Array<{ field: string; expected: string; actual: string }>
): { matched: number; total: number; accuracyPercent: number | null } {
  const valid = comparisons.filter((c) => c.expected.trim().length > 0);
  if (valid.length === 0) {
    return { matched: 0, total: 0, accuracyPercent: null };
  }
  const matched = valid.filter(
    (c) => c.expected.trim().toLowerCase() === c.actual.trim().toLowerCase()
  ).length;
  return {
    matched,
    total: valid.length,
    accuracyPercent: Math.round((matched / valid.length) * 100),
  };
}
