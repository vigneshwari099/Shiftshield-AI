import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { ShiftShieldLogo } from '../components/ShiftShieldLogo';
import {
  AlertBanner,
  Avatar,
  Button,
  inputBaseClass,
  ModalDialog,
} from '../components/ui/Primitives';
import { AuthSessionUser, ShiftRecord } from '../shared/types';
import {
  createDemoSessionApi,
  loginApi,
  setupInitialAdminApi,
  startDemoScenarioApi,
} from '../services/apiClient';

interface LoginPageProps {
  adminSetupRequired: boolean;
  onAuthenticated: (payload: {
    token: string;
    session: AuthSessionUser;
    assignedShifts: ShiftRecord[];
    initialHandoverId?: string;
  }) => Promise<void>;
}

const DEMO_IDENTITIES: Array<{
  workerId: 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01';
  name: string;
  roleLabel: string;
  summary: string;
  recommended?: boolean;
}> = [
  {
    workerId: 'worker-out-01',
    name: 'Murugan K.',
    roleLabel: 'Outgoing Employee',
    summary: 'Start live voice handover and reconcile spoken claims against SOPs.',
    recommended: true,
  },
  {
    workerId: 'worker-in-01',
    name: 'Priya S.',
    roleLabel: 'Incoming Employee',
    summary: 'Verify safety understanding and prepare transfer acknowledgement.',
  },
  {
    workerId: 'worker-sup-01',
    name: 'Demo Supervisor',
    roleLabel: 'Supervisor',
    summary: 'Inspect escalations, compare evidence, and sign off transfers.',
  },
  {
    workerId: 'worker-admin-01',
    name: 'Demo Administrator',
    roleLabel: 'Administrator',
    summary: 'Manage employees, shifts, enterprise knowledge, and diagnostics.',
  },
];

const PRODUCT_BENEFITS = [
  'Evidence-grounded intelligence',
  'Human-authorized decisions',
  'Verified responsibility transfer',
];

const BrandStoryIllustration: React.FC = () => (
  <div className="relative rounded-2xl border border-[#2B3831] bg-[#151E19] p-5 sm:p-6 overflow-hidden">
    <svg
      viewBox="0 0 540 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-auto block"
      role="img"
      aria-label="ShiftShield AI connects live voice intelligence, enterprise knowledge, and verified shift decisions through a protective shield"
    >
      <defs>
        <radialGradient id="copperHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#DFA76E" stopOpacity="0.24" />
          <stop offset="65%" stopColor="#DFA76E" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#DFA76E" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="shieldFace" x1="270" y1="54" x2="270" y2="176" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#24312B" />
          <stop offset="100%" stopColor="#16201B" />
        </linearGradient>
        <linearGradient id="copperEdge" x1="218" y1="56" x2="322" y2="174" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EBC295" />
          <stop offset="55%" stopColor="#DFA76E" />
          <stop offset="100%" stopColor="#9E7144" />
        </linearGradient>
      </defs>

      {/* Subtle architectural coordinate grid */}
      <g stroke="#24302A" strokeWidth="1" opacity="0.6">
        <line x1="28" y1="115" x2="512" y2="115" strokeDasharray="3 6" />
        <line x1="145" y1="24" x2="145" y2="206" strokeDasharray="3 6" />
        <line x1="395" y1="24" x2="395" y2="206" strokeDasharray="3 6" />
      </g>

      {/* Left-to-center voice flow path */}
      <path
        d="M 118 82 C 166 82, 174 115, 214 115"
        stroke="#DFA76E"
        strokeOpacity="0.45"
        strokeWidth="1.6"
        strokeDasharray="6 6"
        className="signal-flow-animate"
      />
      <path
        d="M 118 148 C 166 148, 174 115, 214 115"
        stroke="#6BC69A"
        strokeOpacity="0.4"
        strokeWidth="1.4"
        strokeDasharray="5 6"
        className="signal-flow-animate"
      />

      {/* Center-to-right verified decision flow path */}
      <path
        d="M 326 115 C 366 115, 374 82, 422 82"
        stroke="#DFA76E"
        strokeOpacity="0.45"
        strokeWidth="1.6"
        strokeDasharray="6 6"
        className="signal-flow-animate"
      />
      <path
        d="M 326 115 C 366 115, 374 148, 422 148"
        stroke="#6BC69A"
        strokeOpacity="0.5"
        strokeWidth="1.5"
        strokeDasharray="5 6"
        className="signal-flow-animate"
      />

      {/* Left Node 1: Voice Intelligence */}
      <g>
        <rect x="24" y="54" width="96" height="54" rx="12" fill="#1B2520" stroke="#34443B" />
        <g stroke="#DFA76E" strokeWidth="2.2" strokeLinecap="round">
          <line x1="42" y1="77" x2="42" y2="85" />
          <line x1="49" y1="71" x2="49" y2="91" />
          <line x1="56" y1="67" x2="56" y2="95" />
          <line x1="63" y1="73" x2="63" y2="89" />
          <line x1="70" y1="78" x2="70" y2="84" />
        </g>
        <text x="80" y="79" fill="#F4F2ED" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
          Voice
        </text>
        <text x="80" y="92" fill="#83948A" fontSize="8.5" fontFamily="IBM Plex Mono, monospace">
          LIVE
        </text>
      </g>

      {/* Left Node 2: Enterprise Knowledge */}
      <g>
        <rect x="24" y="122" width="96" height="54" rx="12" fill="#1B2520" stroke="#34443B" />
        <rect x="38" y="138" width="22" height="4" rx="2" fill="#6BC69A" opacity="0.85" />
        <rect x="38" y="147" width="30" height="3" rx="1.5" fill="#83948A" opacity="0.7" />
        <rect x="38" y="155" width="25" height="3" rx="1.5" fill="#83948A" opacity="0.5" />
        <text x="75" y="147" fill="#F4F2ED" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
          SOPs
        </text>
        <text x="75" y="160" fill="#83948A" fontSize="8.5" fontFamily="IBM Plex Mono, monospace">
          LOGS
        </text>
      </g>

      {/* Center Protective Shield & Copper Halo */}
      <circle
        cx="270"
        cy="115"
        r="76"
        fill="url(#copperHalo)"
        className="shield-halo-animate"
      />
      <circle
        cx="270"
        cy="115"
        r="58"
        stroke="#DFA76E"
        strokeOpacity="0.22"
        strokeWidth="1"
        strokeDasharray="4 4"
      />

      <path
        d="M270 54L316 71V111C316 141.5 296.8 164.6 270 176C243.2 164.6 224 141.5 224 111V71L270 54Z"
        fill="url(#shieldFace)"
        stroke="url(#copperEdge)"
        strokeWidth="2"
      />
      <path
        d="M270 67L305 80V110C305 133.4 290.6 151.3 270 160.8C249.4 151.3 235 133.4 235 110V80L270 67Z"
        stroke="#34443B"
        strokeWidth="1"
      />

      {/* Inner verification pulse & check */}
      <path
        d="M255 116L265.5 126.5L287 104"
        stroke="#DFA76E"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="270"
        y="198"
        textAnchor="middle"
        fill="#A9B8B0"
        fontSize="9.5"
        fontFamily="IBM Plex Mono, monospace"
        letterSpacing="1.1"
      >
        HANDOVER INTEGRITY PROTOCOL
      </text>

      {/* Right Node 1: Connected Responsibilities */}
      <g>
        <rect x="420" y="54" width="96" height="54" rx="12" fill="#1B2520" stroke="#34443B" />
        <circle cx="441" cy="81" r="9" fill="#DFA76E" fillOpacity="0.16" stroke="#DFA76E" strokeWidth="1.4" />
        <circle cx="441" cy="81" r="3" fill="#DFA76E" />
        <text x="457" y="79" fill="#F4F2ED" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
          Shift
        </text>
        <text x="457" y="92" fill="#83948A" fontSize="8.5" fontFamily="IBM Plex Mono, monospace">
          ALIGNED
        </text>
      </g>

      {/* Right Node 2: Verified Decisions */}
      <g>
        <rect x="420" y="122" width="96" height="54" rx="12" fill="#1B2520" stroke="#34443B" />
        <circle cx="441" cy="149" r="9" fill="#6BC69A" fillOpacity="0.16" stroke="#6BC69A" strokeWidth="1.4" />
        <path
          d="M437.5 149L440 151.5L445 146.5"
          stroke="#6BC69A"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x="457" y="147" fill="#F4F2ED" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
          Sign-off
        </text>
        <text x="457" y="160" fill="#6BC69A" fontSize="8.5" fontFamily="IBM Plex Mono, monospace">
          VERIFIED
        </text>
      </g>
    </svg>
  </div>
);

/**
 * Refined Split-Layout Obsidian Copper Login Experience + Dedicated Explore Live Demo Modal.
 */
export const LoginPage: React.FC<LoginPageProps> = ({ adminSetupRequired, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'setup_admin'>(
    adminSetupRequired ? 'setup_admin' : 'login'
  );
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run live Administrator setup fields
  const [adminName, setAdminName] = useState('');
  const [adminEmployeeId, setAdminEmployeeId] = useState('EMP-ADM-001');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [demoBusyId, setDemoBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await loginApi({ identifier: identifier.trim(), password });
      await onAuthenticated({
        token: res.token,
        session: res.session,
        assignedShifts: res.assignedShifts,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Check your credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminPassword.length < 8) {
      setError('Administrator password must be at least 8 characters.');
      return;
    }
    if (adminPassword !== adminConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await setupInitialAdminApi({
        employeeId: adminEmployeeId.trim() || 'EMP-ADM-001',
        name: adminName.trim(),
        email: adminEmail.trim(),
        password: adminPassword,
      });
      await onAuthenticated({
        token: res.token,
        session: res.session,
        assignedShifts: res.assignedShifts,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize Administrator account.');
    } finally {
      setBusy(false);
    }
  };

  const handleLaunchDemo = async (
    workerId: 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01'
  ) => {
    setError(null);
    setDemoBusyId(workerId);
    try {
      const res = await createDemoSessionApi(workerId);
      let initialHandoverId: string | undefined;
      try {
        const scenario = await startDemoScenarioApi();
        initialHandoverId = scenario.handover.id;
      } catch {
        // Ignore if scenario already exists
      }
      await onAuthenticated({
        token: res.token,
        session: res.session,
        assignedShifts: res.assignedShifts,
        initialHandoverId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch Live Demo.');
      setDemoModalOpen(false);
    } finally {
      setDemoBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#101715] text-[#F4F2ED] flex flex-col justify-between">
      {/* Minimal Top Brand Header (single wordmark) */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-2 flex items-center justify-between">
        <ShiftShieldLogo compact />
        {adminSetupRequired && (
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'setup_admin' ? 'login' : 'setup_admin');
              setError(null);
            }}
            className="text-xs font-medium text-[#DFA76E] hover:text-[#E7B683] transition-colors cursor-pointer"
          >
            {mode === 'setup_admin' ? 'Back to Sign In' : 'First-Run Admin Setup'}
          </button>
        )}
      </header>

      {/* Balanced Split-Layout Main Content */}
      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-8">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Column: Refined Brand Storytelling */}
          <section className="lg:col-span-7 space-y-6 order-2 lg:order-1">
            <div className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#DFA76E]">
                Intelligent Shift Operations
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight text-[#F4F2ED] leading-[1.12] [text-wrap:balance]">
                Every shift. Every responsibility. Verified.
              </h1>
              <p className="text-sm sm:text-[15px] text-[#A9B8B0] max-w-xl leading-relaxed">
                Transform operational handovers into evidence-grounded, accountable responsibility
                transfers.
              </p>
            </div>

            <BrandStoryIllustration />

            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {PRODUCT_BENEFITS.map((benefit) => (
                <li
                  key={benefit}
                  className="flex items-start gap-2.5 text-xs text-[#C7D2CC] leading-snug"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#DFA76E] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Right Column: Compact Authentication Card */}
          <section className="lg:col-span-5 order-1 lg:order-2">
            <div className="rounded-2xl border border-[#2B3831] bg-[#1B2520] p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#F4F2ED]">
                  {mode === 'setup_admin' ? 'Initialize Administrator' : 'Welcome back'}
                </h2>
                <p className="text-sm text-[#A9B8B0]">
                  {mode === 'setup_admin'
                    ? 'Create the first live administrator account for this workspace.'
                    : 'Sign in to your workspace.'}
                </p>
              </div>

              {error && <AlertBanner tone="critical" message={error} />}

              {mode === 'login' ? (
                <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-medium text-[#C7D2CC]"
                    >
                      Employee ID or work email
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="EMP-1042 or name@company.com"
                      className={inputBaseClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-[#C7D2CC]"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={`${inputBaseClass} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-[#83948A] hover:text-[#F4F2ED] transition-colors cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={busy}
                    disabled={Boolean(demoBusyId)}
                    className="w-full"
                  >
                    <span>{busy ? 'Signing in...' : 'Sign In'}</span>
                    {!busy && <ArrowRight className="w-4 h-4" />}
                  </Button>

                  <p className="text-xs text-[#83948A] leading-relaxed">
                    Contact your workspace administrator for account access or password resets.
                  </p>
                </form>
              ) : (
                <form onSubmit={(e) => void handleAdminSetup(e)} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-[#C7D2CC]">Full name</label>
                      <input
                        type="text"
                        required
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Operations Lead"
                        className={inputBaseClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-[#C7D2CC]">
                        Employee ID
                      </label>
                      <input
                        type="text"
                        required
                        value={adminEmployeeId}
                        onChange={(e) => setAdminEmployeeId(e.target.value)}
                        className={`${inputBaseClass} font-mono-tech`}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#C7D2CC]">Work email</label>
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@company.com"
                      className={inputBaseClass}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-[#C7D2CC]">
                        Password (8+ chars)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Strong password"
                        className={inputBaseClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-[#C7D2CC]">
                        Confirm password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={adminConfirmPassword}
                        onChange={(e) => setAdminConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className={inputBaseClass}
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={busy}
                    disabled={Boolean(demoBusyId)}
                    className="w-full"
                  >
                    {!busy && <KeyRound className="w-4 h-4" />}
                    <span>{busy ? 'Creating Administrator...' : 'Create Administrator Account'}</span>
                  </Button>
                </form>
              )}

              {/* Secondary Action: Dedicated Explore Live Demo Entry */}
              <div className="pt-5 border-t border-[#2B3831] space-y-3">
                <p className="text-xs text-[#A9B8B0]">
                  Experience ShiftShield AI without an account.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={busy || Boolean(demoBusyId)}
                  onClick={() => setDemoModalOpen(true)}
                  className="w-full"
                >
                  <Sparkles className="w-4 h-4 text-[#DFA76E]" />
                  <span>Explore Live Demo</span>
                </Button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 border-t border-[#2B3831]/70 flex flex-wrap items-center justify-between gap-2 text-xs text-[#83948A]">
        <span>An INNOVEXERA product</span>
        <span>Powered by Google Gemini</span>
      </footer>

      {/* Dedicated Demo Persona Selection Modal */}
      <ModalDialog
        open={demoModalOpen}
        onClose={() => {
          if (!demoBusyId) setDemoModalOpen(false);
        }}
        title="Experience ShiftShield AI"
        subtitle="Choose a role to explore the operational handover workflow."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="space-y-2.5">
            {DEMO_IDENTITIES.map((persona) => {
              const isLoading = demoBusyId === persona.workerId;
              return (
                <button
                  key={persona.workerId}
                  type="button"
                  disabled={Boolean(demoBusyId)}
                  onClick={() => void handleLaunchDemo(persona.workerId)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3.5 cursor-pointer disabled:opacity-55 ${
                    persona.recommended
                      ? 'border-[#DFA76E]/55 bg-[#151E19] hover:bg-[#212E28]'
                      : 'border-[#2B3831] bg-[#151E19] hover:border-[#34443B] hover:bg-[#212E28]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={persona.name} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#F4F2ED] truncate">
                          {persona.name}
                        </span>
                        <span className="text-xs font-medium text-[#DFA76E] shrink-0">
                          {persona.roleLabel}
                        </span>
                        {persona.recommended && (
                          <span className="text-[11px] font-medium text-[#6BC69A] shrink-0">
                            · Recommended start
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#A9B8B0] mt-0.5 line-clamp-1">
                        {persona.summary}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium text-[#DFA76E]">
                    <span>{isLoading ? 'Opening...' : 'Enter'}</span>
                    <UserCheck className="w-4 h-4" />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#2B3831] flex items-start gap-2.5 text-xs text-[#83948A]">
            <ShieldCheck className="w-4 h-4 text-[#6BC69A] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Demo sessions run in an isolated synthetic sandbox and expire automatically. Live
              workspace accounts, shifts, and handover records are never accessed or modified.
            </p>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
