import React, { useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { EmployeeRecord, ShiftRecord, UserRole } from '../shared/types';
import {
  createAdminShiftApi,
  deleteAdminShiftApi,
  fetchAdminEmployees,
  fetchAdminShifts,
  updateAdminShiftApi,
} from '../services/apiClient';
import {
  AlertBanner,
  Button,
  EmptyState,
  inputBaseClass,
  ModalDialog,
  PageHeader,
  Surface,
  TableLoadingRows,
} from '../components/ui/Primitives';

interface ShiftManagementPageProps {
  onShiftsChanged?: () => Promise<void>;
}

/**
 * Administrator Shift Scheduling & Assignment Workspace.
 * Clean scheduling table with ModalDialog creation and inline delete confirmation.
 */
export const ShiftManagementPage: React.FC<ShiftManagementPageProps> = ({ onShiftsChanged }) => {
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'critical'; text: string } | null>(
    null
  );

  const [shiftName, setShiftName] = useState('Shift A -> Shift B');
  const [department, setDepartment] = useState('Production Operations');
  const [productionLine, setProductionLine] = useState('Production Floor — Line 2');
  const [startTime, setStartTime] = useState('06:00');
  const [endTime, setEndTime] = useState('14:00');
  const [outgoingEmployeeId, setOutgoingEmployeeId] = useState('');
  const [incomingEmployeeId, setIncomingEmployeeId] = useState('');
  const [supervisorId, setSupervisorId] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [sRes, eRes] = await Promise.all([fetchAdminShifts(), fetchAdminEmployees()]);
      setShifts(sRes.shifts);
      setEmployees(eRes.employees);
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to load shift schedules.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const employeeOptions = employees.filter(
    (e) => e.role === UserRole.EMPLOYEE && e.status === 'active'
  );
  const supervisorOptions = employees.filter(
    (e) => e.role === UserRole.SUPERVISOR && e.status === 'active'
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await createAdminShiftApi({
        shiftName: shiftName.trim(),
        department: department.trim(),
        productionLine: productionLine.trim(),
        startTime: startTime.trim(),
        endTime: endTime.trim(),
        outgoingEmployeeId: outgoingEmployeeId || null,
        incomingEmployeeId: incomingEmployeeId || null,
        supervisorId: supervisorId || null,
      });
      setFeedback({ tone: 'success', text: res.message });
      setCreateModalOpen(false);
      await loadData();
      await onShiftsChanged?.();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to create shift schedule.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAssign = async (
    shiftId: string,
    field: 'outgoingEmployeeId' | 'incomingEmployeeId' | 'supervisorId' | 'status',
    value: string
  ) => {
    setFeedback(null);
    try {
      await updateAdminShiftApi(shiftId, { [field]: value || null });
      await loadData();
      await onShiftsChanged?.();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to update shift assignment.',
      });
    }
  };

  const handleDelete = async (shiftId: string) => {
    setFeedback(null);
    try {
      await deleteAdminShiftApi(shiftId);
      setConfirmDeleteId(null);
      setFeedback({ tone: 'success', text: `Deleted shift ${shiftId}.` });
      await loadData();
      await onShiftsChanged?.();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to delete shift.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operational Roster"
        title="Shift Management"
        subtitle="Schedule shift windows and assign outgoing employees, incoming employees, and overseeing supervisors."
        actions={
          <Button variant="primary" size="md" onClick={() => setCreateModalOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>Create Shift</span>
          </Button>
        }
      />

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <Surface padding="none" className="overflow-hidden">
        {loading ? (
          <TableLoadingRows rows={4} />
        ) : shifts.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="w-5 h-5" />}
            title="No shifts scheduled yet"
            description="Create a shift schedule and assign outgoing/incoming operators and a floor supervisor."
            action={
              <Button variant="primary" size="md" onClick={() => setCreateModalOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>Create First Shift</span>
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#151E19] border-b border-[#2B3831] text-[#83948A]">
                <tr>
                  <th className="py-3 px-5 font-medium">Shift & Window</th>
                  <th className="py-3 px-3 font-medium">Outgoing</th>
                  <th className="py-3 px-3 font-medium">Incoming</th>
                  <th className="py-3 px-3 font-medium">Supervisor</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B3831]">
                {shifts.map((shift) => {
                  const isConfirming = confirmDeleteId === shift.id;
                  return (
                    <tr key={shift.id} className="hover:bg-[#212E28]/55 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-[#F4F2ED]">{shift.shiftName}</p>
                        <p className="text-[11px] text-[#83948A] font-mono-tech">
                          {shift.id} · {shift.productionLine} ({shift.startTime}–{shift.endTime})
                        </p>
                      </td>
                      <td className="py-3.5 px-3">
                        <select
                          aria-label={`Outgoing employee for ${shift.shiftName}`}
                          value={shift.outgoingEmployeeId || ''}
                          onChange={(e) =>
                            void handleQuickAssign(shift.id, 'outgoingEmployeeId', e.target.value)
                          }
                          className="h-8 px-2.5 rounded-lg bg-[#101715] border border-[#2B3831] text-[#F4F2ED] cursor-pointer"
                        >
                          <option value="">Unassigned</option>
                          {employeeOptions.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-3">
                        <select
                          aria-label={`Incoming employee for ${shift.shiftName}`}
                          value={shift.incomingEmployeeId || ''}
                          onChange={(e) =>
                            void handleQuickAssign(shift.id, 'incomingEmployeeId', e.target.value)
                          }
                          className="h-8 px-2.5 rounded-lg bg-[#101715] border border-[#2B3831] text-[#F4F2ED] cursor-pointer"
                        >
                          <option value="">Unassigned</option>
                          {employeeOptions.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-3">
                        <select
                          aria-label={`Supervisor for ${shift.shiftName}`}
                          value={shift.supervisorId || ''}
                          onChange={(e) =>
                            void handleQuickAssign(shift.id, 'supervisorId', e.target.value)
                          }
                          className="h-8 px-2.5 rounded-lg bg-[#101715] border border-[#2B3831] text-[#F4F2ED] cursor-pointer"
                        >
                          <option value="">Unassigned</option>
                          {supervisorOptions.map((sup) => (
                            <option key={sup.id} value={sup.id}>
                              {sup.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-3">
                        <select
                          aria-label={`Status for ${shift.shiftName}`}
                          value={shift.status}
                          onChange={(e) =>
                            void handleQuickAssign(shift.id, 'status', e.target.value)
                          }
                          className="h-8 px-2.5 rounded-lg bg-[#101715] border border-[#2B3831] text-[#6BC69A] font-medium cursor-pointer"
                        >
                          <option value="scheduled">Scheduled</option>
                          <option value="active">Active</option>
                          <option value="handover_in_progress">Handover In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDelete(shift.id)}
                              className="text-xs font-semibold text-[#EF7777] hover:underline cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-xs text-[#83948A] hover:text-[#F4F2ED] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(shift.id)}
                            className="p-1.5 rounded-lg text-[#83948A] hover:text-[#EF7777] hover:bg-[#151E19] transition-colors cursor-pointer"
                            aria-label={`Delete ${shift.shiftName}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Create Shift Modal */}
      <ModalDialog
        open={createModalOpen}
        onClose={() => {
          if (!saving) setCreateModalOpen(false);
        }}
        title="Create Shift Schedule"
        subtitle="Define the shift window and assign crew responsibilities."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-[#C7D2CC] font-medium">Shift Name</span>
              <input
                type="text"
                required
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                className={inputBaseClass}
              />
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
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Production Line</span>
              <input
                type="text"
                required
                value={productionLine}
                onChange={(e) => setProductionLine(e.target.value)}
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Start Time</span>
              <input
                type="text"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                placeholder="06:00"
                className={`${inputBaseClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">End Time</span>
              <input
                type="text"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                placeholder="14:00"
                className={`${inputBaseClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Outgoing Employee</span>
              <select
                value={outgoingEmployeeId}
                onChange={(e) => setOutgoingEmployeeId(e.target.value)}
                className={inputBaseClass}
              >
                <option value="">Unassigned</option>
                {employeeOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.employeeId})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Incoming Employee</span>
              <select
                value={incomingEmployeeId}
                onChange={(e) => setIncomingEmployeeId(e.target.value)}
                className={inputBaseClass}
              >
                <option value="">Unassigned</option>
                {employeeOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.employeeId})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-[#C7D2CC] font-medium">Assigned Supervisor</span>
              <select
                value={supervisorId}
                onChange={(e) => setSupervisorId(e.target.value)}
                className={inputBaseClass}
              >
                <option value="">Unassigned</option>
                {supervisorOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.employeeId})
                  </option>
                ))}
              </select>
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
              <span>{saving ? 'Saving...' : 'Save Shift Schedule'}</span>
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
