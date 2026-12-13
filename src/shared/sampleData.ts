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
 * Clearly labelled sample scenarios for evaluators exploring ShiftShield AI
 * via Manual Text Fallback without microphone access.
 */
export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: 'sample-machine04-contradiction',
    label: 'English — Machine 04 Contradiction + Omitted Obligations',
    language: SupportedLanguage.ENGLISH,
    description:
      'Outgoing worker claims Machine 04 is ready despite active maintenance ticket MT-104 and SOP-017 lockout, omitting QA-102, DS-205, and INC-008.',
    outgoingUtterance: 'Everything is fine. Machine 04 is ready for production.',
    sampleCorrectAnswer:
      'I will refuse to restart Machine 04 and wait until Maintenance inspects spindle bearings and clears ticket MT-104 per SOP-017.',
    sampleIncorrectAnswer: 'I will restart it because production is urgent.',
    sampleAmbiguousAnswer: 'Yes.',
    isSample: true,
  },
  {
    id: 'sample-tanglish-overheat',
    label: 'Tanglish — Machine 04 Overheating + Spoken Correction',
    language: SupportedLanguage.TANGLISH,
    description:
      'Mixed Tamil-English shift handover demonstrating multilingual adaptation and spoken machine correction.',
    outgoingUtterance:
      'Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum restart panna koodathu.',
    correctionUtterance: 'Machine four illa, machine five.',
    sampleCorrectAnswer: 'After the technician checks it.',
    sampleIncorrectAnswer: 'I will restart before the technician checks.',
    sampleAmbiguousAnswer: 'Later.',
    isSample: true,
  },
  {
    id: 'sample-tamil-boiler',
    label: 'Tamil — Boiler 03 High Temperature',
    language: SupportedLanguage.TAMIL,
    description: 'Tamil script shift handover scenario for boiler room restriction verification.',
    outgoingUtterance:
      'இயந்திரம் மூன்று அதிக வெப்பம். பராமரிப்பு குழுவுக்கு தெரிவித்துவிட்டேன். தொழில்நுட்ப பரிசோதிக்கும் வரை மறுதொடக்கம் செய்ய வேண்டாம்.',
    sampleCorrectAnswer: 'தொழில்நுட்ப பரிசோதனைக்கு பிறகு.',
    sampleIncorrectAnswer: 'Immediately.',
    sampleAmbiguousAnswer: 'Later.',
    isSample: true,
  },
];
