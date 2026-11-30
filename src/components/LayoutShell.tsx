import React, { useState } from 'react';
import {
  Activity,
  ChevronUp,
  ClipboardCheck,
  Headphones,
  History,
  Mic,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DemoWorker,
  NavSectionId,
  OperatingMode,
  UserRole,
} from '../shared/types';
import { ShiftShieldLogo } from './ShiftShieldLogo';

interface LayoutShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  activeRole: UserRole;
  onChangeRole: (role: UserRole) => void;
  activeWorker: DemoWorker;
  operatingMode: OperatingMode;
  aiConfigured: boolean;
  rightPanel?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSectionId; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'voice_workspace', label: 'Voice Workspace', shortLabel: 'Voice', icon: Mic },
  { id: 'incoming_shift', label: 'Incoming Shift', shortLabel: 'Incoming', icon: Headphones },
  { id: 'integrity_review', label: 'Integrity Review', shortLabel: 'V-HIP', icon: ShieldCheck },
  { id: 'handover_history', label: 'Handover History', shortLabel: 'History', icon: History },
  { id: 'supervisor', label: 'Supervisor', shortLabel: 'Supervisor', icon: ClipboardCheck },
  { id: 'diagnostics', label: 'Diagnostics', shortLabel: 'Diag', icon: Activity },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const ROLE_OPTIONS: Array<{ role: UserRole; label: string }> = [
  { role: UserRole.OUTGOING_WORKER, label: 'Outgoing Worker' },
  { role: UserRole.INCOMING_WORKER, label: 'Incoming Worker' },
  { role: UserRole.SUPERVISOR, label: 'Supervisor' },
];

function modeLabel(mode: OperatingMode): string {
  if (mode === OperatingMode.AI_ENHANCED) return 'AI-Enhanced Mode';
  if (mode === OperatingMode.SAMPLE_DEMO) return 'Sample Demo Mode';
  return 'Standard Key-Free Mode';
}

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeSection,
  onSelectSection,
  activeRole,
  onChangeRole,
  activeWorker,
  operatingMode,
  aiConfigured,
  rightPanel,
  children,
}) => {
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-[#151A19] text-[#F5F2EA] flex flex-col lg:flex-row overflow-x-clip">
      {/* DESKTOP LEFT NAVIGATION */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 shrink-0 border-r border-[#35413A] bg-[#19201E] h-dvh sticky top-0">
        <div className="px-5 py-5 border-b border-[#35413A]">
          <ShiftShieldLogo />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#2C3630] text-[#DCA46B]'
                    : 'text-[#A5B2AA] hover:text-[#F5F2EA] hover:bg-[#232B28]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Prototype Role Switcher & Mode Summary */}
        <div className="p-4 border-t border-[#35413A] space-y-3 bg-[#151A19]/60">
          <div>
            <div className="flex items-center justify-between text-xs text-[#A5B2AA]">
              <span className="flex items-center gap-1.5 font-medium text-[#F5F2EA]">
                <UserCheck className="w-3.5 h-3.5 text-[#DCA46B]" />
                Prototype Role
              </span>
              <span className="font-mono-tech text-[11px]">{activeWorker.badgeCode}</span>
            </div>
            <select
              aria-label="Select prototype role"
              value={activeRole}
              onChange={(e) => onChangeRole(e.target.value as UserRole)}
              className="mt-1.5 w-full rounded-lg border border-[#35413A] bg-[#232B28] px-3 py-2 text-xs text-[#F5F2EA] focus:border-[#DCA46B] cursor-pointer"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.role} value={opt.role}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-snug text-[#A5B2AA]">
              {activeWorker.name} · Prototype role switch only (not production auth).
            </p>
          </div>

          <div className="pt-2 border-t border-[#35413A] text-xs text-[#A5B2AA] space-y-0.5">
            <p className="font-medium text-[#F5F2EA]">{modeLabel(operatingMode)}</p>
            <p className="text-[11px]">
              {aiConfigured
                ? 'Gemini AI available on server'
                : 'Running key-free (local rules active)'}
            </p>
          </div>
        </div>
      </aside>

      {/* MOBILE COMPACT BRANDED HEADER (strictly <= 15% viewport height with bottom nav) */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[#35413A] bg-[#19201E]">
        <div className="min-w-0 shrink">
          <ShiftShieldLogo compact />
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <select
            aria-label="Select prototype role"
            value={activeRole}
            onChange={(e) => onChangeRole(e.target.value as UserRole)}
            className="min-h-[40px] rounded-md border border-[#35413A] bg-[#232B28] px-2 py-1.5 text-xs text-[#F5F2EA] max-w-[116px] sm:max-w-[160px] truncate"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.role} value={opt.role}>
                {opt.label}
              </option>
            ))}
          </select>
          {rightPanel && (
            <button
              type="button"
              onClick={() => setMobilePanelOpen(true)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-md border border-[#35413A] bg-[#232B28] text-xs font-medium text-[#DCA46B] flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Intel</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* CENTRAL WORKSPACE */}
      <main className="flex-1 min-w-0 pb-20 lg:pb-0">
        <div className="max-w-[980px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-7">{children}</div>
      </main>

      {/* DESKTOP RIGHT INTELLIGENCE PANEL */}
      {rightPanel && (
        <aside className="hidden xl:block xl:w-88 2xl:w-96 shrink-0 border-l border-[#35413A] bg-[#19201E] h-dvh sticky top-0 overflow-y-auto p-6">
          {rightPanel}
        </aside>
      )}

      {/* TABLET/MOBILE EXPANDABLE STRUCTURED INTELLIGENCE DRAWER */}
      {rightPanel && mobilePanelOpen && (
        <div className="fixed inset-0 z-50 xl:hidden bg-black/70 flex items-end justify-center">
          <div className="w-full max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-[#35413A] bg-[#19201E] p-5">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#35413A]">
              <span className="text-sm font-semibold text-[#F5F2EA]">Structured Shift Intelligence</span>
              <button
                type="button"
                onClick={() => setMobilePanelOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#35413A] text-[#A5B2AA]"
                aria-label="Close intelligence panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {rightPanel}
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#35413A] bg-[#19201E] px-1 py-1.5 flex items-center justify-around"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1.5 py-1 rounded-md text-[10px] sm:text-[11px] font-medium whitespace-nowrap ${
                active ? 'text-[#DCA46B]' : 'text-[#A5B2AA]'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() =>
            onSelectSection(activeSection === 'diagnostics' ? 'settings' : 'diagnostics')
          }
          className={`flex flex-col items-center justify-center min-h-[44px] min-w-[44px] px-1.5 py-1 rounded-md text-[10px] sm:text-[11px] font-medium whitespace-nowrap ${
            activeSection === 'diagnostics' || activeSection === 'settings'
              ? 'text-[#DCA46B]'
              : 'text-[#A5B2AA]'
          }`}
        >
          {activeSection === 'diagnostics' ? (
            <>
              <Settings className="w-4 h-4 mb-0.5" />
              <span>Settings</span>
            </>
          ) : (
            <>
              <Activity className="w-4 h-4 mb-0.5" />
              <span>Diag</span>
            </>
          )}
        </button>
      </nav>
    </div>
  );
};
