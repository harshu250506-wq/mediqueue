import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  QrCode,
  Search,
  Ticket,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, useLiveQueueSocket } from '../../lib/api';
import {
  AppointmentItem,
  Department,
  Doctor,
  PatientProfile,
  QueueItem,
} from '../../types/mediqueue';
import { DashboardShell } from '../layout/DashboardShell';
import { AppRoute } from '../layout/SiteLayout';
import { DoctorStatusLabel, QueueStatusLabel } from '../shared/StatusBadge';

interface ReceptionistDashboardProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
}

export const ReceptionistDashboard: React.FC<ReceptionistDashboardProps> = ({ onNavigate }) => {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState('queue');
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [patientQuery, setPatientQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [qrInput, setQrInput] = useState('');
  const [feedback, setFeedback] = useState('');

  // Walk-in token form
  const [walkInDeptId, setWalkInDeptId] = useState('');
  const [walkInDocId, setWalkInDocId] = useState('');
  const [walkInPatientId, setWalkInPatientId] = useState('');
  const [walkInPriority, setWalkInPriority] = useState('standard');
  const [walkInEmergency, setWalkInEmergency] = useState(false);
  const [walkInReason, setWalkInReason] = useState('');

  // New patient registration form
  const [newPat, setNewPat] = useState({
    fullName: '',
    phone: '',
    email: '',
    gender: 'Male',
    bloodGroup: 'O+',
    priorityCategory: 'standard',
  });

  const loadReceptionData = useCallback(async () => {
    if (!token) return;
    try {
      const [qRes, docRes, deptRes, patRes, aptRes] = await Promise.all([
        apiRequest<{ items: QueueItem[] }>('/api/queue/staff', {}, token),
        apiRequest<Doctor[]>('/api/doctors'),
        apiRequest<Department[]>('/api/departments'),
        apiRequest<PatientProfile[]>(
          `/api/patients${patientQuery.trim() ? `?q=${encodeURIComponent(patientQuery.trim())}` : ''}`,
          {},
          token
        ),
        apiRequest<AppointmentItem[]>('/api/appointments', {}, token),
      ]);
      setQueueItems(qRes.items);
      setDoctors(docRes);
      setDepartments(deptRes);
      setPatients(patRes);
      setAppointments(aptRes);
      if (deptRes[0]) {
        setWalkInDeptId((prev) => prev || String(deptRes[0].id));
      }
      if (patRes[0]) {
        setWalkInPatientId((prev) => prev || String(patRes[0].id));
      }
    } catch {
      // Handle quietly
    }
  }, [token, patientQuery]);

  useEffect(() => {
    loadReceptionData();
  }, [loadReceptionData]);

  useLiveQueueSocket((msg) => {
    if (msg.type === 'queue:updated' || msg.type === 'queue:called' || msg.type === 'doctor:updated') {
      loadReceptionData();
    }
  });

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !qrInput.trim()) return;
    try {
      const res = await apiRequest<{ tokenNumber: string; doctorName: string }>(
        '/api/appointments/checkin',
        {
          method: 'POST',
          body: JSON.stringify({ qrToken: qrInput.trim(), appointmentCode: qrInput.trim() }),
        },
        token
      );
      setFeedback(`Checked in Token ${res.tokenNumber} for ${res.doctorName}.`);
      setQrInput('');
      loadReceptionData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleCallNext = async (doctorId?: number) => {
    if (!token) return;
    try {
      const res = await apiRequest<{ tokenNumber: string; doctorName: string; roomNumber: string }>(
        '/api/queue/call-next',
        { method: 'POST', body: JSON.stringify({ doctorId, startImmediately: false }) },
        token
      );
      setFeedback(`Called Token ${res.tokenNumber} for ${res.doctorName} (${res.roomNumber}).`);
      loadReceptionData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleIssueWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !walkInDeptId || !walkInPatientId) return;
    try {
      const res = await apiRequest<{ tokenNumber: string; doctorName: string }>(
        '/api/queue/walkin',
        {
          method: 'POST',
          body: JSON.stringify({
            departmentId: Number(walkInDeptId),
            doctorId: walkInDocId ? Number(walkInDocId) : undefined,
            patientId: Number(walkInPatientId),
            priorityCategory: walkInPriority,
            isEmergency: walkInEmergency,
            reason: walkInReason || undefined,
          }),
        },
        token
      );
      setFeedback(`Issued walk-in Token ${res.tokenNumber} (${res.doctorName}).`);
      setWalkInReason('');
      setWalkInEmergency(false);
      setActiveTab('queue');
      loadReceptionData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleRegisterPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const created = await apiRequest<PatientProfile>(
        '/api/patients',
        { method: 'POST', body: JSON.stringify(newPat) },
        token
      );
      setFeedback(`Registered ${created.fullName} (${created.patientCode}).`);
      setNewPat({ fullName: '', phone: '', email: '', gender: 'Male', bloodGroup: 'O+', priorityCategory: 'standard' });
      setWalkInPatientId(String(created.id));
      loadReceptionData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const filteredQueue = queueItems.filter((q) =>
    deptFilter === 'all' ? true : q.departmentId === Number(deptFilter)
  );

  return (
    <DashboardShell
      title="Front Desk & Queue Control"
      subtitle="Receptionist Operations · Check-Ins, Walk-In Tokens & Live Queue"
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onNavigate={onNavigate}
      primaryAction={
        <button
          type="button"
          onClick={() => handleCallNext()}
          className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
        >
          Call Next Priority Token
        </button>
      }
      navItems={[
        { id: 'queue', label: 'Live Queue & Check-In', icon: <Activity className="w-4 h-4" />, badge: queueItems.filter((q) => q.status === 'waiting').length },
        { id: 'walkin', label: 'Issue Walk-In Token', icon: <Ticket className="w-4 h-4" /> },
        { id: 'patients', label: 'Patients & Registration', icon: <UserPlus className="w-4 h-4" /> },
        { id: 'doctors', label: 'Doctors & Dept Queues', icon: <Building2 className="w-4 h-4" /> },
      ]}
    >
      {feedback && (
        <div className="mb-4 p-3 bg-teal-50 border border-teal-200 text-teal-900 rounded-xl text-sm flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-xs font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'queue' && (
        <div className="space-y-6">
          {/* QR / Appointment Check-in Strip */}
          <form
            onSubmit={handleQrCheckIn}
            className="p-4 bg-white border border-slate-200 rounded-2xl flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
          >
            <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold shrink-0">
              <QrCode className="w-4 h-4" />
              QR / Code Check-In
            </div>
            <input
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Scan QR reference or enter Appointment ID (e.g. APT-2026-1007)"
              aria-label="Appointment ID or QR token for check-in"
              className="flex-1 px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Check In Patient
            </button>
          </form>

          {/* Pending Confirmed Appointments awaiting check-in */}
          {appointments.some((a) => a.status === 'confirmed') && (
            <div className="p-4 bg-white border border-slate-200 rounded-2xl">
              <h2 className="text-sm font-display font-bold text-slate-900 mb-3">
                Confirmed Appointments Awaiting Arrival Check-In
              </h2>
              <div className="flex flex-wrap gap-2">
                {appointments
                  .filter((a) => a.status === 'confirmed')
                  .slice(0, 6)
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={async () => {
                        await apiRequest(
                          '/api/appointments/checkin',
                          { method: 'POST', body: JSON.stringify({ appointmentCode: a.appointmentCode }) },
                          token
                        );
                        setFeedback(`Checked in ${a.patientName} (${a.appointmentCode}).`);
                        loadReceptionData();
                      }}
                      className="px-3 py-2 text-xs bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-teal-300 rounded-lg text-left cursor-pointer"
                    >
                      <span className="font-mono font-bold text-slate-900">{a.appointmentCode}</span>
                      <span className="text-slate-600 ml-1.5">· {a.patientName} ({a.doctorName})</span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Department filter + Queue Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display font-bold text-slate-900">Active Priority Queue</h2>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Filter queue by department"
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="all">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Token</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Doctor &amp; Dept</th>
                    <th className="px-4 py-3">Priority / Score</th>
                    <th className="px-4 py-3">Status &amp; Stage</th>
                    <th className="px-4 py-3 text-right">Queue Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredQueue.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 tabular-nums">
                        {item.tokenNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{item.patientName}</p>
                        <p className="text-xs font-mono text-slate-500">{item.patientCode}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-900">{item.doctorName}</p>
                        <p className="text-slate-500">
                          {item.departmentName} · {item.roomNumber}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-800">{item.priorityLabel}</p>
                        <p className="font-mono text-slate-500 tabular-nums">Score {item.effectiveScore}</p>
                      </td>
                      <td className="px-4 py-3">
                        <QueueStatusLabel status={item.status} />
                        <p className="text-xs text-slate-500 mt-1 capitalize">
                          Stage: {item.currentStage} · Calls {item.callAttempts}/3
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {(item.status === 'waiting' || item.status === 'called') && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/queue/tokens/${item.id}/start`, { method: 'POST' }, token);
                                  loadReceptionData();
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-600 rounded cursor-pointer"
                              >
                                Start
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/queue/tokens/${item.id}/no-show-call`, { method: 'POST' }, token);
                                  loadReceptionData();
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded cursor-pointer"
                              >
                                Call/No-Show
                              </button>
                              {item.priorityTier !== 1 && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiRequest(`/api/queue/tokens/${item.id}/skip`, { method: 'POST' }, token);
                                    loadReceptionData();
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded cursor-pointer"
                                >
                                  Skip
                                </button>
                              )}
                            </>
                          )}
                          {item.status === 'skipped' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/queue/tokens/${item.id}/restore`, { method: 'POST' }, token);
                                loadReceptionData();
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded cursor-pointer"
                            >
                              Restore
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'walkin' && (
        <form
          onSubmit={handleIssueWalkIn}
          className="max-w-2xl p-6 bg-white border border-slate-200 rounded-2xl space-y-4"
        >
          <h2 className="text-lg font-display font-bold text-slate-900">
            Generate Walk-In or Emergency Token
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Patient</label>
              <select
                value={walkInPatientId}
                onChange={(e) => setWalkInPatientId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.patientCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                value={walkInDeptId}
                onChange={(e) => {
                  setWalkInDeptId(e.target.value);
                  setWalkInDocId('');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Doctor (Optional)</label>
              <select
                value={walkInDocId}
                onChange={(e) => setWalkInDocId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Auto-assign available doctor</option>
                {doctors
                  .filter((d) => !walkInDeptId || d.departmentId === Number(walkInDeptId))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} ({d.effectiveStatus})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority Category</label>
              <select
                value={walkInPriority}
                onChange={(e) => setWalkInPriority(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="standard">Standard Walk-In</option>
                <option value="senior">Senior Citizen</option>
                <option value="pregnant">Maternity Priority</option>
                <option value="disabled">Accessibility Priority</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Visit</label>
            <input
              value={walkInReason}
              onChange={(e) => setWalkInReason(e.target.value)}
              placeholder="Walk-in OPD complaint..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-rose-800 cursor-pointer">
            <input
              type="checkbox"
              checked={walkInEmergency}
              onChange={(e) => setWalkInEmergency(e.target.checked)}
              className="w-4 h-4 accent-rose-600"
            />
            Immediate Medical Emergency (Highest Priority Tier 1)
          </label>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer"
          >
            Issue Token
          </button>
        </form>
      )}

      {activeTab === 'patients' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRegisterPatient}
            className="lg:col-span-5 p-6 bg-white border border-slate-200 rounded-2xl space-y-3 h-fit"
          >
            <h2 className="font-display font-bold text-slate-900">Register New Patient</h2>
            <input
              required
              placeholder="Full Name"
              value={newPat.fullName}
              onChange={(e) => setNewPat({ ...newPat, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              placeholder="Phone Number"
              value={newPat.phone}
              onChange={(e) => setNewPat({ ...newPat, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={newPat.email}
              onChange={(e) => setNewPat({ ...newPat, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newPat.gender}
                onChange={(e) => setNewPat({ ...newPat, gender: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
              <select
                value={newPat.priorityCategory}
                onChange={(e) => setNewPat({ ...newPat, priorityCategory: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="standard">Standard</option>
                <option value="senior">Senior Citizen</option>
                <option value="pregnant">Maternity</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold text-white bg-teal-600 rounded-xl cursor-pointer"
            >
              Register Patient
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                value={patientQuery}
                onChange={(e) => setPatientQuery(e.target.value)}
                placeholder="Search by patient name, ID (MQ-P-...), or phone..."
                className="flex-1 text-sm focus:outline-none"
              />
            </div>
            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {patients.map((p) => (
                <div key={p.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{p.fullName}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{p.patientCode}</span> · {p.phone} · {p.priorityCategory}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWalkInPatientId(String(p.id));
                      setActiveTab('walkin');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 rounded-lg cursor-pointer"
                  >
                    Issue Token
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'doctors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {doctors.map((doc) => (
            <div key={doc.id} className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{doc.fullName}</p>
                  <p className="text-xs text-slate-500">
                    {doc.departmentName} · {doc.roomNumber}
                  </p>
                </div>
                <DoctorStatusLabel status={doc.effectiveStatus} />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-600 tabular-nums">
                  <Users className="w-3.5 h-3.5 inline mr-1" />
                  {doc.waitingCount} waiting
                </span>
                <button
                  type="button"
                  onClick={() => handleCallNext(doc.id)}
                  className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
                >
                  Call Next
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardShell>
  );
};
