import { SupportedLanguage } from './types';

export interface SampleScenario {
  id: string;
  label: string;
  language: SupportedLanguage;
  description: string;
  outgoingUtterance: string;
  correctionUtterance?: string;
  sampleCorrectAnswer: string;
  sampleIncorrectAnswer: string;
  sampleAmbiguousAnswer: string;
  isSample: true;
}

/**
 * Clearly labelled sample scenarios for evaluators exploring ShiftShield Voice AI
 * without microphone access. Never presented as live speech or real AI output.
 */
export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: 'sample-tanglish-overheat',
    label: 'Tanglish — Machine 04 Overheating + Spoken Correction',
    language: SupportedLanguage.TANGLISH,
    description: 'Sample demonstration script showing Tanglish shift handover with maintenance escalation and restart restriction.',
    outgoingUtterance:
      'Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum restart panna koodathu.',
    correctionUtterance: 'Machine four illa, machine five.',
    sampleCorrectAnswer: 'After the technician checks it.',
    sampleIncorrectAnswer: 'I will restart before the technician checks.',
    sampleAmbiguousAnswer: 'Later.',
    isSample: true,
  },
  {
    id: 'sample-english-hydraulic',
    label: 'English — Press 02 Hydraulic Leak',
    language: SupportedLanguage.ENGLISH,
    description: 'Sample demonstration script for a hydraulic pressure leak in the assembly line.',
    outgoingUtterance:
      'Press number two in Assembly Line has an oil leak. Maintenance team has been informed. Do not restart Press 02 until technician inspection is completed.',
    correctionUtterance: 'Change machine two to machine three.',
    sampleCorrectAnswer: 'Only after technician inspection is completed.',
    sampleIncorrectAnswer: 'Immediately.',
    sampleAmbiguousAnswer: 'Yes.',
    isSample: true,
  },
  {
    id: 'sample-tamil-boiler',
    label: 'Tamil — Boiler 03 High Temperature',
    language: SupportedLanguage.TAMIL,
    description: 'Sample demonstration script in Tamil script for boiler room handover.',
    outgoingUtterance:
      'இயந்திரம் மூன்று அதிக வெப்பம். பராமரிப்பு குழுவுக்கு தெரிவித்துவிட்டேன். தொழில்நுட்ப பரிசோதிக்கும் வரை மறுதொடக்கம் செய்ய வேண்டாம்.',
    sampleCorrectAnswer: 'தொழில்நுட்ப பரிசோதனைக்கு பிறகு.',
    sampleIncorrectAnswer: 'Immediately.',
    sampleAmbiguousAnswer: 'Later.',
    isSample: true,
  },
  {
    id: 'sample-hinglish-loom',
    label: 'Hinglish — Loom 07 Bearing Vibration',
    language: SupportedLanguage.HINGLISH,
    description: 'Sample demonstration script in Hindi-English mixed speech for weaving section.',
    outgoingUtterance:
      'Loom number seven in Weaving Section has abnormal vibration. Maintenance team ko inform kar diya. Technician check ke baad hi start karna, start mat karna.',
    sampleCorrectAnswer: 'Technician check ke baad start karenge.',
    sampleIncorrectAnswer: 'Abhi turant start kar denge.',
    sampleAmbiguousAnswer: 'Baad mein.',
    isSample: true,
  },
];

export const DIAGNOSTIC_TEST_SCENARIOS: Array<{ id: number; title: string; category: string; expectedBehavior: string }> = [
  { id: 1, title: 'English handover', category: 'Extraction', expectedBehavior: 'Extracts machine ID, issue, pending action, and restriction; requests spoken confirmation.' },
  { id: 2, title: 'Tamil handover', category: 'Extraction', expectedBehavior: 'Captures Tamil script/speech, preserves machine ID and safety restriction.' },
  { id: 3, title: 'Tanglish handover', category: 'Extraction', expectedBehavior: 'Interprets mixed Tamil-English speech (e.g., overheating aaguthu / restart panna koodathu).' },
  { id: 4, title: 'Incorrect machine identifier', category: 'Clarification', expectedBehavior: 'When machine ID is missing or unclear, enters clarification_required instead of guessing.' },
  { id: 5, title: 'Spoken machine correction', category: 'Correction', expectedBehavior: 'Updates only machineId ("Machine four illa, machine five"), preserves other fields, re-confirms.' },
  { id: 6, title: 'Incorrect comprehension response', category: 'V-HIP', expectedBehavior: 'Rejects "Immediately" or "before technician checks", explains original restriction, re-asks.' },
  { id: 7, title: 'Ambiguous response', category: 'V-HIP', expectedBehavior: 'Rejects bare "Yes" or "Later" for open-ended question; requests targeted clarification.' },
  { id: 8, title: 'Correct comprehension response', category: 'V-HIP', expectedBehavior: 'Acknowledges instruction when worker accurately states required condition ("After technician checks it").' },
  { id: 9, title: 'Two unsuccessful verification attempts', category: 'Escalation', expectedBehavior: 'Auto-flags instruction as supervisor_review_required and creates open escalation record.' },
  { id: 10, title: 'Missing API key', category: 'Key-Free Mode', expectedBehavior: 'Loads cleanly in Standard Key-Free Mode using local deterministic engine; displays provider status.' },
  { id: 11, title: 'Microphone permission denied', category: 'Error Recovery', expectedBehavior: 'Shows clear recovery guidance and offers Wispr Flow dictation or manual fallback without losing draft.' },
  { id: 12, title: 'Application restart with saved records', category: 'Persistence', expectedBehavior: 'SQLite records persist across server/container restarts.' },
  { id: 13, title: 'Duplicate submission prevention', category: 'Idempotency', expectedBehavior: 'Repeated save requests with same clientRequestId return existing handover without creating duplicates.' },
  { id: 14, title: 'Industrial background noise', category: 'NoiseShield', expectedBehavior: 'Displays measured RMS/clipping/silence status; prompts safe repetition closer to microphone when unclear.' },
  { id: 15, title: 'Unsupported speech provider', category: 'Fallback', expectedBehavior: 'Gracefully handles unsupported Browser SpeechRecognition and switches to Wispr Flow / Manual / Audio AI.' },
];
