import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  DemoWorker,
  LANGUAGE_LABELS,
  NoiseShieldSettings,
  OperatingMode,
  SpeechProviderId,
  SupportedLanguage,
  UserRole,
} from '../shared/types';
import { SPEECH_PROVIDERS } from '../speech/speechProviders';

interface SettingsPageProps {
  activeRole: UserRole;
  onChangeRole: (role: UserRole) => void;
  workers: DemoWorker[];
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  speechProvider: SpeechProviderId;
  onChangeSpeechProvider: (provider: SpeechProviderId) => void;
  operatingMode: OperatingMode;
  onChangeOperatingMode: (mode: OperatingMode) => void;
  aiConfigured: boolean;
  noiseShieldSettings: NoiseShieldSettings;
  onChangeNoiseShieldSettings: (next: NoiseShieldSettings) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  activeRole,
  onChangeRole,
  workers,
  language,
  onChangeLanguage,
  speechProvider,
  onChangeSpeechProvider,
  operatingMode,
  onChangeOperatingMode,
  aiConfigured,
  noiseShieldSettings,
  onChangeNoiseShieldSettings,
}) => {
  const [draftClearedMsg, setDraftClearedMsg] = useState<string | null>(null);

  const toggleSetting = (key: keyof NoiseShieldSettings) => {
    const current = noiseShieldSettings[key];
    if (typeof current === 'boolean') {
      onChangeNoiseShieldSettings({
        ...noiseShieldSettings,
        [key]: !current,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#35413A] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EA]">
          Workspace & NoiseShield Settings
        </h1>
        <p className="mt-1 text-sm text-[#A5B2AA]">
          Configure prototype role, language, speech recognition provider, NoiseShield Engine filters, and privacy boundaries.
        </p>
      </div>

      {/* Operating Modes */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#F5F2EA]">Operating Mode</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              mode: OperatingMode.KEY_FREE,
              title: 'Mode 1: Standard Key-Free',
              desc: 'Browser mic, SpeechRecognition, deterministic local rules, SQLite, and V-HIP without any API key.',
              disabled: false,
            },
            {
              mode: OperatingMode.AI_ENHANCED,
              title: 'Mode 2: AI-Enhanced',
              desc: aiConfigured
                ? 'Optional server-side Gemini extraction, translation, audio transcription, and semantic V-HIP evaluation.'
                : 'Requires server-side GEMINI_API_KEY (not currently configured).',
              disabled: !aiConfigured,
            },
            {
              mode: OperatingMode.SAMPLE_DEMO,
              title: 'Mode 3: Sample Demo',
              desc: 'Clearly labelled pre-written scenarios for evaluators without microphone access.',
              disabled: false,
            },
          ].map((item) => {
            const active = operatingMode === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                disabled={item.disabled}
                onClick={() => onChangeOperatingMode(item.mode)}
                className={`text-left rounded-lg border p-3.5 space-y-1 transition-colors disabled:opacity-45 cursor-pointer ${
                  active
                    ? 'border-[#DCA46B] bg-[#2C3630]'
                    : 'border-[#35413A] bg-[#19201E] hover:border-[#A5B2AA]/50'
                }`}
              >
                <p className="text-xs font-semibold text-[#F5F2EA]">{item.title}</p>
                <p className="text-xs text-[#A5B2AA] leading-relaxed">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Role & Language */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#F5F2EA]">Prototype Role & Language</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="settings-role" className="text-xs text-[#A5B2AA]">
              Active Prototype Identity
            </label>
            <select
              id="settings-role"
              value={activeRole}
              onChange={(e) => onChangeRole(e.target.value as UserRole)}
              className="w-full min-h-[42px] rounded-lg border border-[#35413A] bg-[#151A19] px-3 text-sm text-[#F5F2EA]"
            >
              {workers.map((w) => (
                <option key={w.id} value={w.role}>
                  {w.role.replace(/_/g, ' ')} — {w.name} ({w.badgeCode})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#A5B2AA]">
              Role switching is a hackathon prototype convenience and does not represent production authorization.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="settings-lang" className="text-xs text-[#A5B2AA]">
              Primary Recognition & Response Language
            </label>
            <select
              id="settings-lang"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
              className="w-full min-h-[42px] rounded-lg border border-[#35413A] bg-[#151A19] px-3 text-sm text-[#F5F2EA]"
            >
              {Object.values(SupportedLanguage).map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang].name} — {LANGUAGE_LABELS[lang].priority}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Speech Provider Architecture */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#F5F2EA]">Speech Input Provider</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SPEECH_PROVIDERS.map((p) => {
            const active = speechProvider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangeSpeechProvider(p.id)}
                className={`text-left rounded-lg border p-3.5 space-y-1 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#DCA46B] bg-[#2C3630]'
                    : 'border-[#35413A] bg-[#19201E] hover:border-[#A5B2AA]/50'
                }`}
              >
                <p className="text-xs font-semibold text-[#F5F2EA]">{p.name}</p>
                <p className="text-xs text-[#A5B2AA]">{p.description}</p>
                <p className="text-[11px] text-[#E8B96E]/90">{p.honestLimitation}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* NoiseShield Engine Controls */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#F5F2EA]">NoiseShield Engine Audio Controls</h2>
          <p className="mt-0.5 text-xs text-[#A5B2AA]">
            Uses browser MediaDevices audio constraints and Web Audio DSP filtering (85Hz rumble cut, 3.8kHz voice band, dynamic leveling). Does not claim neural speaker isolation.
          </p>
        </div>

        <div className="divide-y divide-[#35413A]">
          {(
            [
              {
                key: 'noiseSuppression',
                label: 'Browser Noise Suppression',
                desc: 'Requests native noiseSuppression constraint from navigator.mediaDevices.getUserMedia.',
              },
              {
                key: 'echoCancellation',
                label: 'Echo Cancellation',
                desc: 'Requests echoCancellation constraint to reduce room reflections and speaker bleed.',
              },
              {
                key: 'autoGainControl',
                label: 'Automatic Gain Control',
                desc: 'Requests autoGainControl to stabilize quiet or distant worker voices.',
              },
              {
                key: 'dspVoiceBandFilter',
                label: 'Web Audio DSP Voice-Band Filter',
                desc: 'Applies high-pass (85Hz), low-pass (3.8kHz), and DynamicsCompressor to recorded audio buffers.',
              },
              {
                key: 'autoSpeakResponses',
                label: 'Spoken Voice Responses (SpeechSynthesis)',
                desc: 'Automatically speaks confirmations, briefings, and V-HIP verification questions.',
              },
              {
                key: 'continuousConversation',
                label: 'Continuous Conversation Mode (Optional, Opt-In)',
                desc: 'Automatically opens the microphone for your next turn after ShiftShield finishes speaking during an active session. Always stops when a handover ends or is saved; inactive in Wispr Flow / Manual mode.',
              },
            ] as Array<{ key: keyof NoiseShieldSettings; label: string; desc: string }>
          ).map((item) => (
            <label key={item.key} className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#F5F2EA]">{item.label}</p>
                <p className="text-xs text-[#A5B2AA]">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(noiseShieldSettings[item.key])}
                onChange={() => toggleSetting(item.key)}
                className="w-5 h-5 accent-[#DCA46B] shrink-0 cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="pt-2 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="speech-rate" className="text-[#F5F2EA] font-medium">
              Spoken Response Speed
            </label>
            <span className="font-mono-tech text-[#DCA46B]">
              {noiseShieldSettings.speechRate.toFixed(2)}x
            </span>
          </div>
          <input
            id="speech-rate"
            type="range"
            min="0.7"
            max="1.2"
            step="0.05"
            value={noiseShieldSettings.speechRate}
            onChange={(e) =>
              onChangeNoiseShieldSettings({
                ...noiseShieldSettings,
                speechRate: Number(e.target.value),
              })
            }
            className="w-full accent-[#DCA46B]"
          />
        </div>
      </section>

      {/* Privacy & Audio Retention */}
      <section className="rounded-xl border border-[#35413A] bg-[#232B28] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#F5F2EA]">Audio Privacy & Local Draft Controls</h2>
        <label className="flex items-start justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-[#F5F2EA]">
              Allow temporary in-browser audio playback
            </p>
            <p className="text-xs text-[#A5B2AA]">
              Raw audio is NEVER permanently saved to the server database by default. Enabling this only keeps the latest clip in local browser memory for immediate review and clears on refresh.
            </p>
          </div>
          <input
            type="checkbox"
            checked={noiseShieldSettings.consentTemporaryAudioPlayback}
            onChange={() => toggleSetting('consentTemporaryAudioPlayback')}
            className="w-5 h-5 accent-[#DCA46B] shrink-0 mt-1 cursor-pointer"
          />
        </label>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('shiftshield_outgoing_draft_v1');
              setDraftClearedMsg('Cleared saved unfinished local draft from browser storage.');
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#EF7777]/50 text-xs font-medium text-[#EF7777] flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Unfinished Local Draft</span>
          </button>
          {draftClearedMsg && <span className="text-xs text-[#79C6A3]">{draftClearedMsg}</span>}
        </div>
      </section>
    </div>
  );
};
