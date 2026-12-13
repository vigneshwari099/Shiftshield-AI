import React, { useState } from 'react';
import {
  Activity,
  Cloud,
  Database,
  KeyRound,
  Lock,
  LogOut,
  Mic,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  AuthSessionUser,
  HealthResponse,
  LANGUAGE_LABELS,
  NoiseShieldSettings,
  normalizeUserRole,
  SupportedLanguage,
  ToolExecutionRecord,
  UserRole,
} from '../shared/types';
import { validateDiscoveryEngineApi } from '../services/apiClient';
import {
  AlertBanner,
  Avatar,
  Button,
  inputBaseClass,
  PageHeader,
  StatusIndicator,
  Surface,
} from '../components/ui/Primitives';

interface ProfileSettingsPageProps {
  mode: 'profile' | 'diagnostics';
  authSession: AuthSessionUser;
  health: HealthResponse | null;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  noiseShield: NoiseShieldSettings;
  onChangeNoiseShield: (next: NoiseShieldSettings) => void;
  toolExecutions: ToolExecutionRecord[];
  onRefreshHealth: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

/**
 * Minimal Profile & Voice Settings (all roles) + Exclusive Administrator System Diagnostics
 * organized cleanly into 8 operational sections with zero secret exposure.
 */
export const ProfileSettingsPage: React.FC<ProfileSettingsPageProps> = ({
  mode,
  authSession,
  health,
  language,
  onChangeLanguage,
  noiseShield,
  onChangeNoiseShield,
  toolExecutions,
  onRefreshHealth,
  onSignOut,
}) => {
  const [validating, setValidating] = useState(false);
  const [refreshingHealth, setRefreshingHealth] = useState(false);
  const [probeFeedback, setProbeFeedback] = useState<{
    tone: 'success' | 'warning' | 'critical';
    text: string;
  } | null>(null);
  const role = normalizeUserRole(authSession.role);

  const handleValidateDiscovery = async () => {
    setValidating(true);
    setProbeFeedback(null);
    try {
      const res = await validateDiscoveryEngineApi();
      setProbeFeedback({
        tone: res.report.connected ? 'success' : 'warning',
        text: res.report.connected
          ? `Discovery Engine connected (${res.report.latencyMs} ms · ${res.report.documentsListedCount ?? res.report.sampleQueryResultCount} documents verified).`
          : `${res.report.providerLabel}: ${res.report.errorDetail || 'Local repository fallback remains active.'}`,
      });
      await onRefreshHealth();
    } catch (err) {
      setProbeFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Discovery Engine validation failed.',
      });
    } finally {
      setValidating(false);
    }
  };

  const handleRefreshHealth = async () => {
    setRefreshingHealth(true);
    try {
      await onRefreshHealth();
      setProbeFeedback({ tone: 'success', text: 'Live system health snapshot refreshed.' });
    } catch {
      setProbeFeedback({ tone: 'critical', text: 'Unable to refresh system health.' });
    } finally {
      setRefreshingHealth(false);
    }
  };

  // ==================== ADMIN-ONLY SYSTEM DIAGNOSTICS (8 ORGANIZED SECTIONS) ====================
  if (mode === 'diagnostics' && role === UserRole.ADMIN) {
    const ek = health?.enterpriseKnowledge;
    const isDiscoveryLive = ek?.providerLabel === 'Discovery Engine — Connected';

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Administrator Infrastructure"
          title="System Diagnostics"
          subtitle="Structured runtime diagnostics for Gemini Live, Discovery Engine, cloud indexing, keyless ADC, authentication, and fallback storage. Secret values are never exposed."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={refreshingHealth}
                onClick={() => void handleRefreshHealth()}
              >
                {!refreshingHealth && <Activity className="w-4 h-4 text-[#DFA76E]" />}
                <span>Refresh Health</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                loading={validating}
                onClick={() => void handleValidateDiscovery()}
              >
                {!validating && <RefreshCw className="w-4 h-4" />}
                <span>Validate Discovery Engine</span>
              </Button>
            </div>
          }
        />

        {probeFeedback && (
          <AlertBanner
            tone={probeFeedback.tone}
            message={probeFeedback.text}
            onDismiss={() => setProbeFeedback(null)}
          />
        )}

        {/* 7 Organized Diagnostic Cards + Section 8 Validation & Tool Log */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {/* 1. Gemini Live */}
          <Surface padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F2ED] inline-flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#DFA76E]" />
                1. Gemini Live
              </span>
              <StatusIndicator
                tone={health?.geminiLive.configured ? 'success' : 'warning'}
                label={health?.geminiLive.configured ? 'Configured' : 'Offline'}
              />
            </div>
            <dl className="space-y-1 text-[#A9B8B0] pt-1">
              <div className="flex justify-between gap-2">
                <dt>Model</dt>
                <dd className="font-mono-tech text-[#F4F2ED]">
                  {health?.geminiLive.model ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Provider / API</dt>
                <dd className="font-mono-tech text-[#F4F2ED]">
                  {health?.geminiLive.provider ?? '—'} ({health?.geminiLive.apiVersion ?? '—'})
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>WebSocket Path</dt>
                <dd className="font-mono-tech text-[#F4F2ED]">
                  {health?.geminiLive.websocketPath ?? '/ws/live'}
                </dd>
              </div>
            </dl>
          </Surface>

          {/* 2. Discovery Engine */}
          <Surface padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F2ED] inline-flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#DFA76E]" />
                2. Discovery Engine
              </span>
              <StatusIndicator
                tone={isDiscoveryLive ? 'success' : 'warning'}
                label={isDiscoveryLive ? 'Connected' : 'Fallback'}
              />
            </div>
            <dl className="space-y-1 text-[#A9B8B0] pt-1">
              <div className="flex justify-between gap-2">
                <dt>Status</dt>
                <dd className="text-[#F4F2ED] text-right truncate max-w-[160px]">
                  {ek?.providerLabel ?? 'Checking...'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Adapter Mode</dt>
                <dd className="font-mono-tech text-[#F4F2ED]">
                  {ek?.discoveryEngineConfigured ? 'Cloud configured' : 'Local only'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Serving Config</dt>
                <dd className="font-mono-tech text-[#F4F2ED] truncate max-w-[160px]">
                  {ek?.servingConfigStatus ?? 'Local fallback'}
                </dd>
              </div>
            </dl>
          </Surface>

          {/* 3. Cloud Document Indexing */}
          <Surface padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F2ED] inline-flex items-center gap-2">
                <Database className="w-4 h-4 text-[#DFA76E]" />
                3. Cloud Indexing
              </span>
              <StatusIndicator
                tone={ek?.documentsIndexedCount ? 'success' : 'neutral'}
                label={
                  ek?.documentsIndexedCount != null
                    ? `${ek.documentsIndexedCount} docs`
                    : 'Unverified'
                }
              />
            </div>
            <dl className="space-y-1 text-[#A9B8B0] pt-1">
              <div className="flex justify-between gap-2">
                <dt>Indexed Documents</dt>
                <dd className="font-mono-tech text-[#F4F2ED] tabular-nums">
                  {ek?.documentsIndexedCount ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Local Records</dt>
                <dd className="font-mono-tech text-[#F4F2ED] tabular-nums">
                  {ek?.recordCount ?? 0}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Provenance Label</dt>
                <dd className="text-[#F4F2ED]">Explicitly tagged</dd>
              </div>
            </dl>
          </Surface>

          {/* 4. Runtime ADC */}
          <Surface padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F2ED] inline-flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#DFA76E]" />
                4. Runtime ADC
              </span>
              <StatusIndicator tone="success" label="Keyless" />
            </div>
            <dl className="space-y-1 text-[#A9B8B0] pt-1">
              <div className="flex justify-between gap-2">
                <dt>Credential Mode</dt>
                <dd className="font-mono-tech text-[#F4F2ED]">{ek?.authMethod ?? 'runtime_adc'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Token Refresh</dt>
                <dd className="text-[#6BC69A]">Automatic (google-auth-library)</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Secrets Exposure</dt>
                <dd className="text-[#6BC69A]">None (server-only)</dd>
              </div>
            </dl>
          </Surface>

          {/* 5. Authentication */}
          <Surface padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F2ED] inline-flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#DFA76E]" />
                5. Authentication
              </span>
              <StatusIndicator tone="success" label="Enforced" />
            </div>
            <dl className="space-y-1 text-[#A9B8B0] pt-1">
              <div className="flex justify-between gap-2">
                <dt>Session Store</dt>
                <dd className="text-[#F4F2ED]">SQLite HttpOnly + Bearer</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Password Hashing</dt>
                <dd className="font-mono-tech text-[#F4F2ED]">scrypt (salted)</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Active Scope</dt>
                <dd className="text-[#DFA76E]">
                  {authSession.isDemo ? 'Isolated Demo' : 'Live Workspace'}
                </dd>
              </div>
            </dl>
          </Surface>

          {/* 6 & 7. Knowledge Provenance & Local Fallback */}
          <Surface padding="md" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F2ED] inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#6BC69A]" />
                6–7. Provenance & Fallback
              </span>
              <StatusIndicator
                tone={health?.database.connected ? 'success' : 'critical'}
                label={health?.database.connected ? 'SQLite WAL' : 'Unavailable'}
              />
            </div>
            <dl className="space-y-1 text-[#A9B8B0] pt-1">
              <div className="flex justify-between gap-2">
                <dt>Fallback Storage</dt>
                <dd className="text-[#F4F2ED]">
                  {health?.database.connected ? 'Ready (local SQLite)' : 'Offline'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Persisted Handovers</dt>
                <dd className="font-mono-tech text-[#F4F2ED] tabular-nums">
                  {health?.database.handoverCount ?? 0}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Fallback Honesty</dt>
                <dd className="text-[#6BC69A]">Never disguised as live cloud</dd>
              </div>
            </dl>
          </Surface>
        </div>

        {/* 8. Validation Actions & Recent Gemini Function Calls */}
        <Surface padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#DFA76E]" />
              <h2 className="text-sm font-semibold text-[#F4F2ED]">
                8. Validation Actions & Recent Function Call Audit
              </h2>
            </div>
            <span className="text-xs text-[#83948A] tabular-nums">
              {toolExecutions.length} recorded
            </span>
          </div>

          {toolExecutions.length === 0 ? (
            <p className="text-xs text-[#83948A] py-4 border-t border-[#2B3831]">
              No Gemini function calls recorded in this session yet. Use Validate Discovery Engine
              above or run a live voice handover to inspect execution latencies.
            </p>
          ) : (
            <div className="divide-y divide-[#2B3831] border-t border-[#2B3831] text-xs">
              {toolExecutions.slice(0, 12).map((exec) => (
                <div key={exec.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono-tech text-[#F4F2ED] truncate">{exec.toolName}</p>
                    <p className="text-[#83948A]">
                      {exec.actorName} ({exec.actorRole}) · {exec.status}
                    </p>
                  </div>
                  <span className="font-mono-tech text-[#DFA76E] shrink-0 tabular-nums">
                    {exec.latencyMs} ms
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    );
  }

  // ==================== PROFILE & SETTINGS (ALL ROLES) ====================
  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader
        eyebrow="Account & Audio"
        title="Profile & Settings"
        subtitle="Manage your verified account details, preferred handover language, and industrial noise shield."
      />

      {/* Account Identity Card */}
      <Surface padding="md" className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#2B3831]">
          <div className="flex items-center gap-3">
            <Avatar name={authSession.name} size="lg" />
            <div>
              <h2 className="text-sm font-semibold text-[#F4F2ED]">{authSession.name}</h2>
              <p className="text-xs text-[#A9B8B0] capitalize">
                {role} · {authSession.department || 'Operations'}
              </p>
            </div>
          </div>
          <StatusIndicator
            tone={authSession.isDemo ? 'copper' : 'success'}
            label={authSession.isDemo ? 'Isolated demo session' : 'Verified live account'}
          />
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <dt className="text-[#83948A]">Employee ID</dt>
            <dd className="text-[#F4F2ED] font-mono-tech font-medium mt-0.5">
              {authSession.employeeId || authSession.badgeCode}
            </dd>
          </div>
          <div>
            <dt className="text-[#83948A]">Work Email</dt>
            <dd className="text-[#F4F2ED] mt-0.5">{authSession.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-[#83948A]">Assigned Area</dt>
            <dd className="text-[#F4F2ED] mt-0.5">{authSession.facilityArea || 'Production Floor'}</dd>
          </div>
          <div>
            <dt className="text-[#83948A]">Session Expires</dt>
            <dd className="text-[#F4F2ED] font-mono-tech mt-0.5 tabular-nums">
              {new Date(authSession.expiresAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </dd>
          </div>
        </dl>
      </Surface>

      {/* Voice & Noise Shield Preferences */}
      <Surface padding="md" className="space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-[#F4F2ED]">Voice & Noise Shield Preferences</h2>

        <label className="block space-y-1.5">
          <span className="text-[#C7D2CC] font-medium">Preferred Spoken Language</span>
          <select
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
            className={`${inputBaseClass} cursor-pointer`}
          >
            {Object.values(SupportedLanguage).map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang].name} ({LANGUAGE_LABELS[lang].nativeLabel})
              </option>
            ))}
          </select>
        </label>

        <div className="divide-y divide-[#2B3831] border-t border-[#2B3831] pt-1">
          {(
            [
              ['noiseSuppression', 'Industrial Noise Suppression', 'Reduces floor machinery hum'],
              ['echoCancellation', 'Acoustic Echo Cancellation', 'Prevents speaker feedback loops'],
              ['autoGainControl', 'Automatic Microphone Gain', 'Normalizes speech volume'],
            ] as const
          ).map(([key, label, desc]) => (
            <label
              key={key}
              className="py-3 flex items-center justify-between gap-3 cursor-pointer"
            >
              <div>
                <p className="text-[#F4F2ED] font-medium">{label}</p>
                <p className="text-[11px] text-[#83948A]">{desc}</p>
              </div>
              <input
                type="checkbox"
                checked={noiseShield[key]}
                onChange={(e) =>
                  onChangeNoiseShield({ ...noiseShield, [key]: e.target.checked })
                }
                className="accent-[#DFA76E] w-4 h-4 cursor-pointer"
              />
            </label>
          ))}
        </div>
      </Surface>

      <div className="flex justify-end">
        <Button variant="danger" size="md" onClick={() => void onSignOut()}>
          <LogOut className="w-4 h-4" />
          <span>{authSession.isDemo ? 'Exit Demo & Sign Out' : 'Sign Out'}</span>
        </Button>
      </div>
    </div>
  );
};
