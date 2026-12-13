import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, UserCheck, Users, UserX } from 'lucide-react';
import {
  AuthSessionUser,
  CanonicalRole,
  EmployeeRecord,
  UserRole,
} from '../shared/types';
import {
  createAdminEmployeeApi,
  fetchAdminEmployees,
  updateAdminEmployeeApi,
} from '../services/apiClient';
import {
  AlertBanner,
  Avatar,
  Button,
  compactInputClass,
  EmptyState,
  inputBaseClass,
  ModalDialog,
  PageHeader,
  StatusIndicator,
  Surface,
  TableLoadingRows,
} from '../components/ui/Primitives';

interface EmployeeManagementPageProps {
  authSession: AuthSessionUser;
}

/**
 * Searchable Administrator Employee Directory & Account Provisioning Workspace.
 */
export const EmployeeManagementPage: React.FC<EmployeeManagementPageProps> = ({ authSession }) => {
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | CanonicalRole>('all');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'critical'; text: string } | null>(
    null
  );

  const [employeeId, setEmployeeId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<CanonicalRole>(UserRole.EMPLOYEE);
  const [department, setDepartment] = useState('Production Operations');
  const [productionLine, setProductionLine] = useState('Production Floor — Line 2');

  const isDemo = Boolean(authSession.isDemo);

  const loadEmployees = async () => {
    setLoading(true);
    try {
      const res = await fetchAdminEmployees();
      setEmployees(res.employees);
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to load employee directory.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEmployees();
  }, []);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (roleFilter !== 'all' && emp.role !== roleFilter) return false;
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.employeeId.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.productionLine.toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, roleFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await createAdminEmployeeApi({
        employeeId: employeeId.trim(),
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        department: department.trim(),
        productionLine: productionLine.trim(),
      });
      setFeedback({ tone: 'success', text: res.message });
      setEmployeeId('');
      setName('');
      setEmail('');
      setPassword('');
      setCreateModalOpen(false);
      await loadEmployees();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to create employee account.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRoleUpdate = async (emp: EmployeeRecord, nextRole: CanonicalRole) => {
    setFeedback(null);
    try {
      const res = await updateAdminEmployeeApi(emp.id, { role: nextRole });
      setFeedback({ tone: 'success', text: res.message });
      await loadEmployees();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to update employee role.',
      });
    }
  };

  const handleStatusToggle = async (emp: EmployeeRecord) => {
    setFeedback(null);
    const nextStatus = emp.status === 'active' ? 'inactive' : 'active';
    try {
      const res = await updateAdminEmployeeApi(emp.id, { status: nextStatus });
      setFeedback({ tone: 'success', text: res.message });
      await loadEmployees();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to update account status.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Access Governance"
        title="Employee Management"
        subtitle="Provision workforce accounts and manage permanent operational roles. Outgoing and incoming assignments are scheduled per shift."
        actions={
          !isDemo ? (
            <Button variant="primary" size="md" onClick={() => setCreateModalOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>Add Employee</span>
            </Button>
          ) : undefined
        }
      />

      {isDemo && (
        <AlertBanner
          tone="warning"
          message="Demo Workspace displays isolated synthetic accounts in read-only mode. Sign in as a Live Administrator to provision live employees."
        />
      )}

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Search & Role Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#83948A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, ID, email, or production line..."
            className={`${compactInputClass} pl-10 h-10`}
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | CanonicalRole)}
            className={`${compactInputClass} h-10 w-auto cursor-pointer`}
          >
            <option value="all">All roles ({employees.length})</option>
            <option value={UserRole.EMPLOYEE}>Employees</option>
            <option value={UserRole.SUPERVISOR}>Supervisors</option>
            <option value={UserRole.ADMIN}>Administrators</option>
          </select>
        </div>
      </div>

      {/* Directory Table */}
      <Surface padding="none" className="overflow-hidden">
        {loading ? (
          <TableLoadingRows rows={5} />
        ) : filteredEmployees.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title={employees.length === 0 ? 'No employees provisioned yet' : 'No matching employees'}
            description={
              employees.length === 0
                ? 'Add your first employee or supervisor account to begin scheduling shift handovers.'
                : 'Try adjusting your search query or role filter.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#151E19] border-b border-[#2B3831] text-[#83948A]">
                <tr>
                  <th className="py-3 px-5 font-medium">Employee</th>
                  <th className="py-3 px-4 font-medium">Department & Line</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  {!isDemo && <th className="py-3 px-5 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B3831]">
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#212E28]/55 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <Avatar name={emp.name} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#F4F2ED] truncate">{emp.name}</p>
                          <p className="text-[11px] text-[#83948A] font-mono-tech truncate">
                            {emp.employeeId} · {emp.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#F4F2ED]">{emp.department}</p>
                      <p className="text-[11px] text-[#83948A]">{emp.productionLine}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      {!isDemo && emp.id !== authSession.userId ? (
                        <select
                          aria-label={`Role for ${emp.name}`}
                          value={emp.role}
                          onChange={(e) =>
                            void handleRoleUpdate(emp, e.target.value as CanonicalRole)
                          }
                          className="h-8 px-2.5 rounded-lg bg-[#101715] border border-[#2B3831] text-[#DFA76E] text-xs cursor-pointer"
                        >
                          <option value={UserRole.EMPLOYEE}>Employee</option>
                          <option value={UserRole.SUPERVISOR}>Supervisor</option>
                          <option value={UserRole.ADMIN}>Administrator</option>
                        </select>
                      ) : (
                        <span className="capitalize text-[#DFA76E] font-medium">{emp.role}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator
                        tone={emp.status === 'active' ? 'success' : 'critical'}
                        label={emp.status === 'active' ? 'Active' : 'Inactive'}
                      />
                    </td>
                    {!isDemo && (
                      <td className="py-3.5 px-5 text-right">
                        {emp.id !== authSession.userId ? (
                          <button
                            type="button"
                            onClick={() => void handleStatusToggle(emp)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A9B8B0] hover:text-[#F4F2ED] cursor-pointer whitespace-nowrap"
                          >
                            {emp.status === 'active' ? (
                              <>
                                <UserX className="w-3.5 h-3.5 text-[#EF7777]" />
                                <span>Deactivate</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-[#6BC69A]" />
                                <span>Activate</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#83948A]">Current Admin</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Provision New Employee Modal */}
      <ModalDialog
        open={createModalOpen}
        onClose={() => {
          if (!saving) setCreateModalOpen(false);
        }}
        title="Add Employee Account"
        subtitle="Credentials are hashed server-side and immediately ready for sign-in."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Employee ID</span>
              <input
                type="text"
                required
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="EMP-1042"
                className={`${inputBaseClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Full Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Anand R."
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Work Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="anand@plant.com"
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Temporary Password (8+ chars)</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Permanent Role</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as CanonicalRole)}
                className={inputBaseClass}
              >
                <option value={UserRole.EMPLOYEE}>Employee</option>
                <option value={UserRole.SUPERVISOR}>Supervisor</option>
                <option value={UserRole.ADMIN}>Administrator</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Department</span>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-[#C7D2CC] font-medium">Assigned Production Line</span>
              <input
                type="text"
                required
                value={productionLine}
                onChange={(e) => setProductionLine(e.target.value)}
                className={inputBaseClass}
              />
            </label>
          </div>

          <div className="pt-3 border-t border-[#2B3831] flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={saving}
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={saving}>
              <span>{saving ? 'Provisioning...' : 'Create Account'}</span>
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
