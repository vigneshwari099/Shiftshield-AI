import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  Database,
  History,
  Home,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AuthSessionUser,
  NavSectionId,
  normalizeUserRole,
  ShiftRecord,
  UserRole,
} from '../shared/types';
import { ShiftShieldLogo } from './ShiftShieldLogo';
import { Avatar } from './ui/Primitives';

interface LayoutShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  authSession: AuthSessionUser;
  assignedShifts: ShiftRecord[];
  onSignOut: () => Promise<void>;
  onSwitchDemoPersona?: (
    workerId: 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01'
  ) => Promise<void>;
  onResetDemo?: () => Promise<void>;
  demoBusy?: boolean;
  children: React.ReactNode;
}

interface NavItem {
  id: NavSectionId;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const EMPLOYEE_NAV: NavItem[] = [
  { id: 'home', label: 'Home', mobileLabel: 'Home', icon: Home },
  { id: 'my_shift', label: 'My Shift', mobileLabel: 'Shift', icon: CalendarClock },
  { id: 'handover', label: 'Live Handover', mobileLabel: 'Handover', icon: Mic },
  { id: 'responsibilities', label: 'My Responsibilities', mobileLabel: 'Tasks', icon: CheckSquare },
  { id: 'history', label: 'Handover History', mobileLabel: 'History', icon: History },
  { id: 'how_it_works', label: 'How It Works', mobileLabel: 'Guide', icon: BookOpen },
  { id: 'profile', label: 'Profile & Settings', mobileLabel: 'Settings', icon: Settings },
];

const SUPERVISOR_NAV: NavItem[] = [
  { id: 'home', label: 'Dashboard', mobileLabel: 'Home', icon: Home },
  { id: 'shift_monitoring', label: 'Shift Monitoring', mobileLabel: 'Shifts', icon: CalendarClock },
  { id: 'escalations', label: 'Escalations', mobileLabel: 'Alerts', icon: AlertTriangle },
  { id: 'review', label: 'Approvals', mobileLabel: 'Approvals', icon: ClipboardCheck },
  { id: 'history', label: 'Handover History', mobileLabel: 'History', icon: History },
  { id: 'analytics', label: 'Analytics & ROI', mobileLabel: 'Analytics', icon: BarChart3 },
  { id: 'profile', label: 'Profile & Settings', mobileLabel: 'Settings', icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { id: 'home', label: 'Overview', mobileLabel: 'Home', icon: Home },
  { id: 'employees', label: 'Employee Management', mobileLabel: 'Staff', icon: Users },
  { id: 'shifts', label: 'Shift Management', mobileLabel: 'Shifts', icon: CalendarClock },
  { id: 'knowledge', label: 'Enterprise Knowledge', mobileLabel: 'Docs', icon: Database },
  { id: 'diagnostics', label: 'System Diagnostics', mobileLabel: 'System', icon: Activity },
  { id: 'profile', label: 'Profile & Settings', mobileLabel: 'Settings', icon: Settings },
];

const DEMO_PERSONA_BUTTONS: Array<{
  workerId: 'worker-out-01' | 'worker-in-01' | 'worker-sup-01' | 'worker-admin-01';
  label: string;
}> = [
  { workerId: 'worker-out-01', label: 'Murugan K.' },
  { workerId: 'worker-in-01', label: 'Priya S.' },
  { workerId: 'worker-sup-01', label: 'Supervisor' },
  { workerId: 'worker-admin-01', label: 'Admin' },
];

function getRoleDisplayLabel(role: UserRole): string {
  const canonical = normalizeUserRole(role);
  if (canonical === UserRole.ADMIN) return 'Administrator';
  if (canonical === UserRole.SUPERVISOR) return 'Supervisor';
  return 'Employee';
}

/**
 * Refined Obsidian Copper Application Shell.
 * - Collapsible desktop sidebar (248px expanded / 72px collapsed) with single wordmark.
 * - Strictly role-scoped navigation.
 * - Clean top bar with active section title, shift context, profile access, and Sign Out.
 * - Explicit isolated Demo Workspace bar rendered ONLY during demo sessions.
 */
export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeSection,
  onSelectSection,
  authSession,
  assignedShifts,
  onSignOut,
  onSwitchDemoPersona,
  onResetDemo,
  demoBusy = false,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const canonicalRole = normalizeUserRole(authSession.role);
  const isDemo = Boolean(authSession.isDemo);

  const navItems =
    canonicalRole === UserRole.ADMIN
      ? ADMIN_NAV
      : canonicalRole === UserRole.SUPERVISOR
        ? SUPERVISOR_NAV
        : EMPLOYEE_NAV;

  const activeNavItem = navItems.find((item) => item.id === activeSection) ?? navItems[0];
  const primaryShift = assignedShifts[0] ?? null;
  const shiftSummaryText = primaryShift
    ? `${primaryShift.shiftName} · ${primaryShift.startTime}–${primaryShift.endTime}`
    : authSession.shiftLabel || authSession.department || 'Operations';

  const navigateAndClose = (section: NavSectionId) => {
    onSelectSection(section);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#101715] text-[#F4F2ED] flex flex-col lg:flex-row">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-[#2B3831] bg-[#151E19] transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[248px]'
        }`}
      >
        <div
          className={`h-14 px-4 border-b border-[#2B3831] flex items-center ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          } gap-2`}
        >
          <button
            type="button"
            onClick={() => onSelectSection('home')}
            className="flex items-center text-left cursor-pointer min-w-0"
            title="ShiftShield AI"
          >
            <ShiftShieldLogo compact iconOnly={sidebarCollapsed} />
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="p-1.5 rounded-lg text-[#83948A] hover:text-[#F4F2ED] hover:bg-[#1B2520] transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Role-Scoped Navigation */}
        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {!sidebarCollapsed && (
            <p className="px-2.5 pb-2 text-[11px] font-medium text-[#83948A]">
              {getRoleDisplayLabel(authSession.role)} workspace
            </p>
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
                } h-10 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                    : 'text-[#A9B8B0] hover:text-[#F4F2ED] hover:bg-[#1B2520] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Collapse Expand + Account Identity + Sign Out */}
        <div className="p-3 border-t border-[#2B3831] space-y-2">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full h-9 rounded-xl text-[#83948A] hover:text-[#F4F2ED] hover:bg-[#1B2520] flex items-center justify-center transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectSection('profile')}
            title={`${authSession.name} · Profile & Settings`}
            className={`w-full rounded-xl border border-[#2B3831] bg-[#101715]/80 hover:border-[#34443B] transition-colors flex items-center ${
              sidebarCollapsed ? 'justify-center p-2' : 'gap-2.5 px-2.5 py-2'
            } text-left cursor-pointer`}
          >
            <Avatar name={authSession.name} size="sm" />
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#F4F2ED] truncate">{authSession.name}</p>
                <p className="text-[11px] text-[#83948A] truncate">
                  {authSession.employeeId || authSession.badgeCode} ·{' '}
                  {getRoleDisplayLabel(authSession.role)}
                </p>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            title={isDemo ? 'Exit Demo & Sign Out' : 'Sign Out'}
            className={`w-full h-9 rounded-xl border border-[#2B3831] hover:border-[#EF7777]/45 text-xs font-medium text-[#A9B8B0] hover:text-[#EF7777] flex items-center justify-center ${
              sidebarCollapsed ? 'px-0' : 'gap-2 px-3'
            } transition-colors cursor-pointer`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!sidebarCollapsed && <span>{isDemo ? 'Exit Demo' : 'Sign Out'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Application Header */}
        <header className="sticky top-0 z-30 border-b border-[#2B3831] bg-[#101715]/95 backdrop-blur-sm">
          <div className="px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-[#A9B8B0] hover:text-[#F4F2ED] hover:bg-[#1B2520] cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="lg:hidden shrink-0">
                <ShiftShieldLogo compact iconOnly />
              </div>

              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F2ED] truncate">
                  {activeNavItem?.label ?? 'Workspace'}
                </p>
                <p className="text-[11px] text-[#83948A] truncate hidden sm:block">
                  {shiftSummaryText}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-[#83948A]">
                <ShieldCheck
                  className={`w-3.5 h-3.5 ${isDemo ? 'text-[#DFA76E]' : 'text-[#6BC69A]'}`}
                />
                <span>{isDemo ? 'Demo sandbox' : 'Live workspace'}</span>
              </span>

              <button
                type="button"
                onClick={() => onSelectSection('profile')}
                className="hidden sm:inline-flex items-center gap-2 text-xs text-[#C7D2CC] hover:text-[#F4F2ED] transition-colors cursor-pointer"
              >
                <Avatar name={authSession.name} size="sm" />
                <span className="max-w-[140px] truncate font-medium">{authSession.name}</span>
              </button>

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="lg:hidden text-xs font-medium text-[#A9B8B0] hover:text-[#EF7777] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Explicit Isolated Demo Workspace Bar — ONLY in Demo Sessions */}
          {isDemo && (
            <div className="px-4 sm:px-6 lg:px-8 py-2 border-t border-[#DFA76E]/25 bg-[#1B1914] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#DFA76E]">Demo Workspace</span>
                <span className="text-[#83948A] hidden md:inline">Isolated synthetic session ·</span>
                <div className="flex flex-wrap items-center gap-1">
                  {DEMO_PERSONA_BUTTONS.map((p) => {
                    const isCurrent = authSession.userId === p.workerId;
                    return (
                      <button
                        key={p.workerId}
                        type="button"
                        disabled={demoBusy || isCurrent}
                        onClick={() => void onSwitchDemoPersona?.(p.workerId)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap ${
                          isCurrent
                            ? 'bg-[#DFA76E] text-[#101715]'
                            : 'bg-[#151E19] text-[#A9B8B0] hover:text-[#F4F2ED] border border-[#2B3831]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {onResetDemo && (
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => void onResetDemo()}
                  className="text-[11px] font-medium text-[#A9B8B0] hover:text-[#DFA76E] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Demo</span>
                </button>
              )}
            </div>
          )}
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-7 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Bar (first 4 role destinations) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-[#2B3831] bg-[#151E19]/95 backdrop-blur-sm grid grid-cols-4"
      >
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#DFA76E]' : 'text-[#83948A]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-1">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-[#151E19] border-r border-[#2B3831] flex flex-col z-10">
            <div className="px-4 h-14 border-b border-[#2B3831] flex items-center justify-between">
              <ShiftShieldLogo compact />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#83948A] hover:text-[#F4F2ED] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-[#2B3831] flex items-center gap-2.5">
              <Avatar name={authSession.name} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F4F2ED] truncate">{authSession.name}</p>
                <p className="text-[11px] text-[#83948A] truncate">
                  {getRoleDisplayLabel(authSession.role)} · {shiftSummaryText}
                </p>
              </div>
            </div>

            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateAndClose(item.id)}
                    className={`w-full flex items-center gap-3 px-3 h-10 rounded-xl text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                        : 'text-[#A9B8B0] hover:bg-[#1B2520] hover:text-[#F4F2ED] border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-[#2B3831]">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void onSignOut();
                }}
                className="w-full h-10 rounded-xl border border-[#2B3831] hover:border-[#EF7777]/45 text-xs font-medium text-[#EF7777] flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isDemo ? 'Exit Demo & Sign Out' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
