import {
  ExtractedInstructionDraft,
  InstructionConfirmationStatus,
  SeverityLevel,
  SpeechProviderId,
  SupportedLanguage,
} from './types';

export type OutgoingIntent =
  | 'confirm'
  | 'reject'
  | 'repeat'
  | 'add_another'
  | 'finish_handover'
  | 'correct_machine'
  | 'new_instruction';

export interface LocalExtractionResult {
  intent: OutgoingIntent;
  draft: ExtractedInstructionDraft;
  correctionApplied?: {
    field: 'machineId';
    previousValue: string | null;
    newValue: string;
  };
  ruleNotes: string[];
}

const WORD_TO_NUMBER: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  // Tamil transliterated & script numbers
  onnu: '1',
  onru: '1',
  rendu: '2',
  irandu: '2',
  moonu: '3',
  naalu: '4',
  naangu: '4',
  anju: '5',
  ainthu: '5',
  aaru: '6',
  ezhu: '7',
  ettu: '8',
  onbathu: '9',
  pathu: '10',
  'நான்கு': '4',
  'ஐந்து': '5',
  'மூன்று': '3',
  'இரண்டு': '2',
  'ஒன்று': '1',
  // Hindi transliterated & script numbers
  ek: '1',
  do: '2',
  teen: '3',
  chaar: '4',
  char: '4',
  paanch: '5',
  panch: '5',
  chhe: '6',
  saat: '7',
  aath: '8',
  nau: '9',
  das: '10',
  'चार': '4',
  'पांच': '5',
  'पाँच': '5',
};

function padMachineNumber(rawNum: string): string {
  const cleaned = rawNum.trim().toLowerCase();
  const mapped = WORD_TO_NUMBER[cleaned] ?? cleaned;
  if (/^\d+$/.test(mapped)) {
    const n = parseInt(mapped, 10);
    return n < 10 ? `0${n}` : `${n}`;
  }
  return mapped.toUpperCase();
}

export function extractMachineIdentifier(text: string): string | null {
  const normalized = text.trim();
  const patterns: RegExp[] = [
    /(?:machine|machin|loom|press|boiler|conveyor|cnc|lathe|compressor|motor|unit|line|bay|pump|reactor|mixer|furnace|கருவி|இயந்திரம்|மெஷின்|मशीन)\s*(?:number|no\.?|#|-|\s)?\s*([a-zA-Z]?\d{1,3}[a-zA-Z]?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|onnu|rendu|moonu|naalu|anju|aaru|ezhu|ettu|ek|do|teen|chaar|char|paanch|panch|நான்கு|ஐந்து|மூன்று|இரண்டு|ஒன்று|चार|पांच|पाँच)/i,
    /\b(M|MC|L|B|P|CNC)[-\s]?(\d{1,3})\b/i,
  ];

  for (const regex of patterns) {
    const match = normalized.match(regex);
    if (match) {
      if (match[2]) {
        const prefix = match[1].toUpperCase();
        return `${prefix}-${padMachineNumber(match[2])}`;
      }
      const rawPrefixMatch = match[0].match(
        /^(machine|machin|loom|press|boiler|conveyor|cnc|lathe|compressor|motor|unit|line|bay|pump|reactor|mixer|furnace|கருவி|இயந்திரம்|மெஷின்|मशीन)/i
      );
      let label = 'Machine';
      if (rawPrefixMatch) {
        const p = rawPrefixMatch[1].toLowerCase();
        if (['loom', 'press', 'boiler', 'conveyor', 'cnc', 'lathe', 'compressor', 'motor', 'pump', 'reactor', 'mixer', 'furnace'].includes(p)) {
          label = p === 'cnc' ? 'CNC' : p.charAt(0).toUpperCase() + p.slice(1);
        } else if (['line', 'bay', 'unit'].includes(p)) {
          label = p.charAt(0).toUpperCase() + p.slice(1);
        }
      }
      return `${label} ${padMachineNumber(match[1])}`;
    }
  }
  return null;
}

export function detectMachineCorrection(text: string): { fromMachine: string | null; toMachine: string } | null {
  const lower = text.toLowerCase();

  // Pattern 1: "Change machine four to machine five" / "update machine 4 to 5"
  const changeToMatch = text.match(
    /(?:change|correct|update|switch|replace)\s+(?:machine|loom|press|unit|boiler|line)?\s*(?:number|no\.?)?\s*([a-z0-9]+)?\s*(?:to|into|with)\s+(?:machine|loom|press|unit|boiler|line)?\s*(?:number|no\.?)?\s*([a-z0-9]+)/i
  );
  if (changeToMatch && changeToMatch[2]) {
    const toNum = padMachineNumber(changeToMatch[2]);
    const fromNum = changeToMatch[1] ? `Machine ${padMachineNumber(changeToMatch[1])}` : null;
    return { fromMachine: fromNum, toMachine: `Machine ${toNum}` };
  }

  // Pattern 2: Tanglish / Tamil "Machine four illa, machine five" / "Machine 4 illai machine 5" / "மெஷின் 4 இல்ல மெஷின் 5"
  const tanglishNegationMatch = text.match(
    /(?:machine|loom|press|unit|மெஷின்|இயந்திரம்)\s*(?:number|no\.?)?\s*([a-z0-9\u0B80-\u0BFF]+)\s*(?:illa|illai|ille|not|nahi|nahin|இல்லை|இல்ல|नहीं)[,\s]*(?:it(?:'s| is)?|actually|athu)?\s*(?:machine|loom|press|unit|மெஷின்|இயந்திரம்)?\s*(?:number|no\.?)?\s*([a-z0-9\u0B80-\u0BFF]+)/i
  );
  if (tanglishNegationMatch && tanglishNegationMatch[2]) {
    return {
      fromMachine: `Machine ${padMachineNumber(tanglishNegationMatch[1])}`,
      toMachine: `Machine ${padMachineNumber(tanglishNegationMatch[2])}`,
    };
  }

  // Pattern 3: "Not machine four, machine five" / "no, machine five"
  const notMachineMatch = text.match(
    /(?:not|no,?\s*not|actually|sorry,?\s*it(?:'s| is))\s*(?:machine|loom|press|unit)?\s*(?:number|no\.?)?\s*([a-z0-9]+)?[,\s]+(?:it(?:'s| is)\s+)?(?:machine|loom|press|unit)\s*(?:number|no\.?)?\s*([a-z0-9]+)/i
  );
  if (notMachineMatch && notMachineMatch[2]) {
    return {
      fromMachine: notMachineMatch[1] ? `Machine ${padMachineNumber(notMachineMatch[1])}` : null,
      toMachine: `Machine ${padMachineNumber(notMachineMatch[2])}`,
    };
  }

  // Pattern 4: Hinglish "machine 4 nahi, machine 5 hai"
  if (/(?:nahi|nahin|illa|illai|not)/.test(lower)) {
    const allMatches = [...text.matchAll(/(?:machine|loom|press|unit)\s*(?:number|no\.?)?\s*([a-z0-9]+)/gi)];
    if (allMatches.length >= 2) {
      return {
        fromMachine: `Machine ${padMachineNumber(allMatches[0][1])}`,
        toMachine: `Machine ${padMachineNumber(allMatches[allMatches.length - 1][1])}`,
      };
    }
  }

  return null;
}

export function detectOutgoingIntent(
  transcript: string,
  hasActiveDraft: boolean,
  isAwaitingConfirmation: boolean,
  isConfirmedStage: boolean
): OutgoingIntent {
  const lower = transcript.trim().toLowerCase();

  if (hasActiveDraft) {
    const correction = detectMachineCorrection(transcript);
    if (correction) {
      return 'correct_machine';
    }
  }

  if (/\b(repeat|say again|read back|thirumba sollu|marupadiyum sollu|dobara bolo|phir se bolo)\b/i.test(lower)) {
    return 'repeat';
  }

  if (/\b(add another|another instruction|one more|next machine|innoru|innum onnu|aur ek)\b/i.test(lower)) {
    return 'add_another';
  }

  if (isConfirmedStage) {
    if (/^(no|nope|nothing else|done|that's all|thats all|save|finish|complete|illa|illai|pothum|nahi|bas)\b/i.test(lower)) {
      return 'finish_handover';
    }
    if (/^(yes|yeah|haan|aama|ama)\b/i.test(lower) && lower.split(/\s+/).length <= 3) {
      return 'add_another';
    }
  }

  if (isAwaitingConfirmation) {
    if (/^(yes|yeah|yep|confirm|confirmed|correct|right|ok|okay|save it|sari|seri|aama|ama|ஆமாம்|சரி|haan|han|sahi|theek hai|हाँ|सही)\b/i.test(lower)) {
      return 'confirm';
    }
    if (/^(no|nope|wrong|incorrect|cancel|illa|illai|thappu|இல்லை|nahi|galat)\b/i.test(lower)) {
      return 'reject';
    }
  }

  return 'new_instruction';
}

function extractWorkArea(text: string): string | null {
  const lower = text.toLowerCase();
  const areaPatterns: Array<[RegExp, string]> = [
    [/\b(spinning|spinning floor|spinning bay)\b/i, 'Spinning Floor'],
    [/\b(weaving|loom shed|weaving section)\b/i, 'Weaving Section'],
    [/\b(dyeing|dye house)\b/i, 'Dyeing Unit'],
    [/\b(packaging|packing|dispatch)\b/i, 'Packaging & Dispatch'],
    [/\b(assembly|assembly line)\b/i, 'Assembly Line'],
    [/\b(warehouse|storage bay|loading dock)\b/i, 'Warehouse & Loading Bay'],
    [/\b(boiler room|utility|compressor room)\b/i, 'Utility & Boiler Room'],
    [/\b(cnc|machining|fabrication|welding)\b/i, 'Machining Shop'],
    [/\b(?:bay|zone|section|hall|line)\s*([a-z0-9]+)\b/i, ''],
  ];

  for (const [pattern, label] of areaPatterns) {
    const match = lower.match(pattern);
    if (match) {
      if (label) return label;
      return `${match[0].charAt(0).toUpperCase()}${match[0].slice(1)}`;
    }
  }
  return null;
}

function extractOperationalIssue(text: string): { issue: string | null; severity: SeverityLevel } {
  const lower = text.toLowerCase();

  const issueMatchers: Array<{ pattern: RegExp; issue: string; severity: SeverityLevel }> = [
    {
      pattern: /(overheat|overheating|too hot|high temp|temperature high|heat aaguthu|overheating aaguthu|அதிக வெப்பம்|சூடாகிறது|garam ho raha|ज्यादा गर्म)/i,
      issue: 'Machine is overheating',
      severity: SeverityLevel.CRITICAL,
    },
    {
      pattern: /(oil leak|coolant leak|hydraulic leak|gas leak|steam leak|leakage|leaking|ஒழுகுகிறது|leak aaguthu|leak ho raha)/i,
      issue: 'Fluid or pressure leakage detected',
      severity: SeverityLevel.CRITICAL,
    },
    {
      pattern: /(spark|short circuit|electrical fault|smoke|burning smell|fire|tripped|breaker trip|புகை|தீப்பொறி)/i,
      issue: 'Electrical fault or smoke warning',
      severity: SeverityLevel.CRITICAL,
    },
    {
      pattern: /(vibration|vibrating|bearing noise|grinding noise|unusual noise|jammed|jam aaguthu|stuck|சத்தம்|அதிர்வு)/i,
      issue: 'Abnormal mechanical vibration or jam',
      severity: SeverityLevel.HIGH,
    },
    {
      pattern: /(pressure drop|low pressure|high pressure|valve stuck|sensor fault|alarm|error code)/i,
      issue: 'Pressure or sensor fault alarm',
      severity: SeverityLevel.HIGH,
    },
    {
      pattern: /(belt loose|belt worn|alignment|calibration|thread break|yarn break|slow speed)/i,
      issue: 'Mechanical alignment or calibration issue',
      severity: SeverityLevel.MEDIUM,
    },
  ];

  for (const matcher of issueMatchers) {
    if (matcher.pattern.test(lower)) {
      return { issue: matcher.issue, severity: matcher.severity };
    }
  }

  return { issue: null, severity: SeverityLevel.MEDIUM };
}

function extractResponsibleTeam(text: string): string | null {
  const lower = text.toLowerCase();
  if (/(maintenance|maintanance|பராமரிப்பு|मेंटीनेंस|मेंटेनेंस)/i.test(lower)) return 'Maintenance Team';
  if (/(electrical|electrician|மின்சார)/i.test(lower)) return 'Electrical Team';
  if (/(technician|tech team|தொழில்நுட்ப|टेक्नीशियन)/i.test(lower)) return 'Technician Team';
  if (/(quality|qa|qc|inspection)/i.test(lower)) return 'Quality Inspection Team';
  if (/(safety|ehs|fire safety)/i.test(lower)) return 'Safety Team';
  if (/(supervisor|shift lead|manager|மேற்பார்வையாளர்)/i.test(lower)) return 'Shift Supervisor';
  return null;
}

function extractPendingAction(text: string, team: string | null): string | null {
  const lower = text.toLowerCase();
  if (/(inform panniten|informed|notified|called|reported|தெரிவித்துவிட்டேன்|bata diya|inform kar diya)/i.test(lower)) {
    const target = team ?? 'Maintenance Team';
    if (/(technician|inspection|check|inspect|பரிசோதனை|जांच)/i.test(lower)) {
      return `${target} informed; awaiting technician inspection`;
    }
    return `${target} has been informed; awaiting follow-up`;
  }
  if (/(awaiting|waiting for|pending|needs|check panra|check karne|inspect|replace|tighten|cool down)/i.test(lower)) {
    if (/(technician|check|inspect)/i.test(lower)) {
      return 'Awaiting technician inspection before resuming operation';
    }
    if (/(cool down|cooling)/i.test(lower)) {
      return 'Allow equipment to cool down and verify temperature reading';
    }
    if (/(replace|spare|part)/i.test(lower)) {
      return 'Awaiting spare part replacement and verification';
    }
  }
  return null;
}

function extractCriticalRestriction(text: string, machineId: string | null): string | null {
  const lower = text.toLowerCase();
  const target = machineId ?? 'the machine';

  const hasDontRestart = /(do not restart|don't restart|dont restart|restart panna koodathu|restart pannakoodathu|start panna koodathu|start mat karna|restart mat karna|இயக்க வேண்டாம்|மறுதொடக்கம் செய்ய வேண்டாம்|चालू मत करना)/i.test(
    lower
  );
  const hasUntilTechCheck = /(until\s+(?:the\s+)?technician|till\s+(?:the\s+)?technician|technician\s+(?:completes|checks|check|inspection)|tech check|inspection|technician varra varaikkum|check panra varaikkum|பரிசோதிக்கும் வரை|टेक्नीशियन चेक)/i.test(
    lower
  );

  if (hasDontRestart && hasUntilTechCheck) {
    return `Do not restart ${target} until technician inspection is completed`;
  }
  if (hasDontRestart) {
    return `Do not restart ${target} until cleared by maintenance`;
  }
  if (/(do not open|don't open|open panna koodathu|mat kholna|திறக்க வேண்டாம்)/i.test(lower)) {
    if (/(cool|pressure|zero|depressur)/i.test(lower)) {
      return `Do not open ${target} until pressure and temperature reach safe levels`;
    }
    return `Do not open ${target} without authorized inspection`;
  }
  if (/(do not touch|lockout|tagout|loto|keep off|isolated|power off|switch off|off-la irukkattum)/i.test(lower)) {
    return `Keep ${target} isolated and powered off until inspection`;
  }
  if (/(do not exceed|max speed|half speed|reduce speed|limit)/i.test(lower)) {
    return `Operate ${target} only within reduced speed/load limits until verified`;
  }
  return null;
}

export function buildSpokenConfirmationSummary(draft: ExtractedInstructionDraft): string {
  const parts: string[] = [];
  if (draft.machineId && draft.operationalIssue) {
    const issuePhrase = draft.operationalIssue.replace(/^Machine\s+/i, '');
    parts.push(`${draft.machineId} ${issuePhrase.charAt(0).toLowerCase()}${issuePhrase.slice(1)}.`);
  } else if (draft.machineId) {
    parts.push(`${draft.machineId} reported.`);
  }

  if (draft.pendingAction) {
    parts.push(`${draft.pendingAction}.`);
  } else if (draft.responsibleTeam) {
    parts.push(`${draft.responsibleTeam} is assigned.`);
  }

  if (draft.criticalRestriction) {
    parts.push(`${draft.criticalRestriction}.`);
  }

  parts.push('Is this correct?');
  return parts.join(' ');
}

export function runLocalRuleExtraction(
  transcript: string,
  language: SupportedLanguage,
  inputSource: SpeechProviderId,
  existingDraft?: ExtractedInstructionDraft | null,
  currentStateAwaitingConfirmation = false,
  currentStateConfirmed = false
): LocalExtractionResult {
  const cleanTranscript = transcript.trim();
  const now = new Date().toISOString();
  const ruleNotes: string[] = ['Processed locally via deterministic ShiftShield rule engine (no external AI required).'];

  const intent = detectOutgoingIntent(
    cleanTranscript,
    Boolean(existingDraft),
    currentStateAwaitingConfirmation,
    currentStateConfirmed
  );

  // Handle targeted spoken machine correction without altering unrelated fields
  if (intent === 'correct_machine' && existingDraft) {
    const correction = detectMachineCorrection(cleanTranscript);
    if (correction) {
      const previousMachine = existingDraft.machineId;
      const updatedRestriction =
        existingDraft.criticalRestriction && previousMachine
          ? existingDraft.criticalRestriction.replace(
              new RegExp(previousMachine.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
              correction.toMachine
            )
          : existingDraft.criticalRestriction;

      const updatedDraft: ExtractedInstructionDraft = {
        ...existingDraft,
        machineId: correction.toMachine,
        criticalRestriction: updatedRestriction,
        timestamp: now,
        confirmationStatus: InstructionConfirmationStatus.AWAITING_CONFIRMATION,
        missingFields: existingDraft.missingFields.filter((f) => f !== 'machineId'),
        clarificationPrompt: null,
        spokenSummary: '',
      };
      updatedDraft.spokenSummary = buildSpokenConfirmationSummary(updatedDraft);
      ruleNotes.push(`Targeted correction applied to machineId only (${previousMachine ?? 'none'} -> ${correction.toMachine}).`);

      return {
        intent: 'correct_machine',
        draft: updatedDraft,
        correctionApplied: {
          field: 'machineId',
          previousValue: previousMachine,
          newValue: correction.toMachine,
        },
        ruleNotes,
      };
    }
  }

  // If confirming or rejecting an existing draft, return it with updated status
  if (existingDraft && (intent === 'confirm' || intent === 'reject' || intent === 'repeat' || intent === 'add_another' || intent === 'finish_handover')) {
    const updatedDraft: ExtractedInstructionDraft = {
      ...existingDraft,
      confirmationStatus:
        intent === 'confirm'
          ? InstructionConfirmationStatus.CONFIRMED
          : intent === 'reject'
            ? InstructionConfirmationStatus.CLARIFICATION_REQUIRED
            : existingDraft.confirmationStatus,
    };
    return {
      intent,
      draft: updatedDraft,
      ruleNotes,
    };
  }

  // If existing draft is awaiting missing fields (clarification), merge newly supplied fields without wiping known ones
  const isFillingClarification =
    Boolean(existingDraft) && existingDraft?.confirmationStatus === InstructionConfirmationStatus.CLARIFICATION_REQUIRED;

  const extractedMachine = extractMachineIdentifier(cleanTranscript) ?? (isFillingClarification ? existingDraft!.machineId : null);
  const extractedArea = extractWorkArea(cleanTranscript) ?? (isFillingClarification ? existingDraft!.workArea : null);
  const { issue: newIssue, severity: newSeverity } = extractOperationalIssue(cleanTranscript);
  const extractedIssue = newIssue ?? (isFillingClarification ? existingDraft!.operationalIssue : null);
  const extractedTeam = extractResponsibleTeam(cleanTranscript) ?? (isFillingClarification ? existingDraft!.responsibleTeam : null);
  const extractedPending =
    extractPendingAction(cleanTranscript, extractedTeam) ?? (isFillingClarification ? existingDraft!.pendingAction : null);
  const extractedRestriction =
    extractCriticalRestriction(cleanTranscript, extractedMachine) ??
    (isFillingClarification ? existingDraft!.criticalRestriction : null);

  const combinedTranscript = isFillingClarification
    ? `${existingDraft!.originalTranscript} | Clarification: ${cleanTranscript}`
    : cleanTranscript;

  const missingFields: string[] = [];
  if (!extractedMachine) missingFields.push('machineId');
  if (!extractedIssue && !extractedRestriction) missingFields.push('operationalIssue');

  const needsClarification = missingFields.length > 0;
  let clarificationPrompt: string | null = null;

  if (!extractedMachine && !extractedIssue && !extractedRestriction) {
    clarificationPrompt =
      'I could not identify the machine number or operational issue from that statement. Please state the machine identifier, the issue, and any safety restriction.';
  } else if (!extractedMachine) {
    clarificationPrompt = 'Which machine number or work area does this instruction apply to?';
  } else if (!extractedIssue && !extractedRestriction) {
    clarificationPrompt = `What operational issue or safety restriction should the incoming shift know for ${extractedMachine}?`;
  }

  const severity =
    extractedRestriction && newSeverity === SeverityLevel.MEDIUM
      ? SeverityLevel.HIGH
      : isFillingClarification && existingDraft!.severity === SeverityLevel.CRITICAL
        ? SeverityLevel.CRITICAL
        : newSeverity;

  const draft: ExtractedInstructionDraft = {
    tempId: existingDraft?.tempId ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    machineId: extractedMachine,
    workArea: extractedArea,
    operationalIssue: extractedIssue,
    severity,
    responsibleTeam: extractedTeam,
    pendingAction: extractedPending,
    criticalRestriction: extractedRestriction,
    originalTranscript: combinedTranscript,
    language,
    timestamp: now,
    confirmationStatus: needsClarification
      ? InstructionConfirmationStatus.CLARIFICATION_REQUIRED
      : InstructionConfirmationStatus.AWAITING_CONFIRMATION,
    processingEngine: 'local_rule_engine',
    missingFields,
    clarificationPrompt,
    spokenSummary: '',
    inputSource,
  };

  draft.spokenSummary = needsClarification ? clarificationPrompt! : buildSpokenConfirmationSummary(draft);

  return {
    intent: 'new_instruction',
    draft,
    ruleNotes,
  };
}
