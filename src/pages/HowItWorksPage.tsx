import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  Mic,
  Play,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { HealthResponse, NavSectionId } from '../shared/types';
import { Button, PageHeader, Surface } from '../components/ui/Primitives';

interface HowItWorksPageProps {
  health: HealthResponse | null;
  isDemoWorkspace: boolean;
  demoBusy: boolean;
  onLaunchGuidedDemo?: () => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
}

const HIP_STAGES = [
  {
    id: 'discover',
    num: '01',
    name: 'Discover',
    code: 'HIP-Discover',
    headline: 'Surface open obligations automatically',
    summary:
      'Before the outgoing shift finishes speaking, ShiftShield checks active SOPs, open maintenance tickets, quality holds, and dispatch blocks so nothing stays hidden.',
    guardrail: 'Proactively flags omitted holds such as QA-102, DS-205, and INC-008.',
  },
  {
    id: 'verify',
    num: '02',
    name: 'Verify',
    code: 'HIP-Verify',
    headline: 'Reconcile spoken claims against plant records',
    summary:
      'Every statement made by the outgoing operator is checked against authoritative enterprise documentation to catch contradictions before responsibility moves.',
    guardrail: 'Verbal assurance never overrides an active lockout or maintenance hold.',
  },
  {
    id: 'challenge',
    num: '03',
    name: 'Challenge',
    code: 'HIP-Challenge',
    headline: 'Verify incoming employee understanding',
    summary:
      'Instead of accepting a passive “okay”, ShiftShield asks scenario-specific questions to confirm the incoming operator knows the exact safe action.',
    guardrail: 'Two failed comprehension attempts automatically escalate to a supervisor.',
  },
  {
    id: 'transfer',
    num: '04',
    name: 'Transfer',
    code: 'HIP-Transfer',
    headline: 'Gate responsibility on human sign-off',
    summary:
      'Responsibility transfer remains locked whenever a critical obligation or comprehension check is unresolved. Final authorization always requires a human supervisor.',
    guardrail: 'AI investigates and prepares evidence — it never self-approves a shift transfer.',
  },
  {
    id: 'learn',
    num: '05',
    name: 'Learn',
    code: 'HIP-Learn',
    headline: 'Capture recurring operational gaps',
    summary:
      'Repeated contradictions and missed checks are logged into operational memory so plant leaders can strengthen training and SOP clarity over time.',
    guardrail: 'Every analytics metric comes strictly from persisted shift records.',
  },
];

/**
 * Compact, Visual Product Guide showcasing the 5-Stage Handover Integrity Protocol (HIP v2).
 */
export const HowItWorksPage: React.FC<HowItWorksPageProps> = ({
  health,
  isDemoWorkspace,
  demoBusy,
  onLaunchGuidedDemo,
  onNavigate,
}) => {
  const [selectedStageId, setSelectedStageId] = useState<string>('discover');
  const activeStage = HIP_STAGES.find((s) => s.id === selectedStageId) ?? HIP_STAGES[0];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Handover Integrity Protocol (HIP v2)"
        title="How ShiftShield AI Works"
        subtitle="Beyond Handover. Verified Understanding. Five visual stages transform verbal shift updates into accountable, evidence-grounded transfers."
        actions={
          isDemoWorkspace && onLaunchGuidedDemo ? (
            <Button
              variant="primary"
              size="md"
              loading={demoBusy}
              onClick={() => void onLaunchGuidedDemo()}
            >
              {!demoBusy && <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{demoBusy ? 'Preparing Demo...' : 'Restart Demo Scenario'}</span>
            </Button>
          ) : (
            <Button variant="primary" size="md" onClick={() => onNavigate('handover')}>
              <span>Open Live Handover</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          )
        }
      />

      {/* Interactive 5-Stage Visual Protocol Flow: Discover → Verify → Challenge → Transfer → Learn */}
      <Surface padding="lg" className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {HIP_STAGES.map((stage) => {
            const active = stage.id === selectedStageId;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setSelectedStageId(stage.id)}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#DFA76E] bg-[#212E28]'
                    : 'border-[#2B3831] bg-[#151E19] hover:border-[#34443B]'
                }`}
              >
                <span className="font-mono-tech text-[11px] text-[#83948A]">{stage.num}</span>
                <p
                  className={`mt-1 text-sm font-semibold ${
                    active ? 'text-[#DFA76E]' : 'text-[#F4F2ED]'
                  }`}
                >
                  {stage.name}
                </p>
              </button>
            );
          })}
        </div>

        <div className="pt-5 border-t border-[#2B3831] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-2">
            <p className="font-mono-tech text-xs text-[#DFA76E]">{activeStage.code}</p>
            <h2 className="text-lg font-semibold text-[#F4F2ED]">{activeStage.headline}</h2>
            <p className="text-sm text-[#A9B8B0] leading-relaxed">{activeStage.summary}</p>
          </div>
          <div className="lg:col-span-5 rounded-xl border border-[#2B3831] bg-[#151E19] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#6BC69A]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Safety Guardrail</span>
            </div>
            <p className="text-xs text-[#C7D2CC] leading-relaxed">{activeStage.guardrail}</p>
          </div>
        </div>
      </Surface>

      {/* Core Operational Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Surface padding="md" className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2ED]">
            <Mic className="w-4 h-4 text-[#DFA76E]" />
            <span>Native Voice & Barge-In</span>
          </div>
          <p className="text-xs text-[#A9B8B0] leading-relaxed">
            Real-time bidirectional voice powered by Gemini Live ({health?.geminiLive.model ?? 'gemini-4-live'})
            with instant audio cancellation when an operator interrupts mid-sentence.
          </p>
        </Surface>

        <Surface padding="md" className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2ED]">
            <Database className="w-4 h-4 text-[#DFA76E]" />
            <span>Evidence-Grounded Retrieval</span>
          </div>
          <p className="text-xs text-[#A9B8B0] leading-relaxed">
            Checks spoken shift claims against indexed SOPs, maintenance tickets, and quality holds
            with transparent provenance between cloud search and local fallback records.
          </p>
        </Surface>

        <Surface padding="md" className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2ED]">
            <ShieldCheck className="w-4 h-4 text-[#6BC69A]" />
            <span>Human-Authorized Sign-Off</span>
          </div>
          <p className="text-xs text-[#A9B8B0] leading-relaxed">
            Server-enforced role governance blocks unresolved safety transfers until verified
            understanding and authorized supervisor approval are recorded.
          </p>
        </Surface>
      </div>

      {/* Traditional vs ShiftShield Comparison */}
      <Surface padding="md" className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="space-y-2">
          <p className="font-semibold text-[#83948A] flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Traditional Verbal Handover</span>
          </p>
          <ul className="space-y-1.5 text-[#A9B8B0] leading-relaxed">
            <li>• Relies on operator memory during hurried shift transitions.</li>
            <li>• Spoken claims are rarely cross-checked against active holds.</li>
            <li>• Accepts passive “understood” replies without testing comprehension.</li>
          </ul>
        </div>
        <div className="space-y-2 md:border-l md:border-[#2B3831] md:pl-6">
          <p className="font-semibold text-[#6BC69A] flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>ShiftShield AI (HIP v2)</span>
          </p>
          <ul className="space-y-1.5 text-[#F4F2ED] leading-relaxed">
            <li>• Reconciles live speech against enterprise records in real time.</li>
            <li>• Surfaces omitted quality holds and blocked dispatches automatically.</li>
            <li>• Verifies incoming understanding and records supervisor authorization.</li>
          </ul>
        </div>
      </Surface>
    </div>
  );
};
