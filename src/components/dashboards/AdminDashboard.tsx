import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  ShieldAlert,
  Stethoscope,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, useLiveQueueSocket } from '../../lib/api';
import { Department, Doctor, PatientProfile, QueueItem } from '../../types/mediqueue';
import { DashboardShell } from '../layout/DashboardShell';
import { AppRoute } from '../layout/SiteLayout';
import { DoctorStatusLabel, QueueStatusLabel } from '../shared/StatusBadge';

interface AdminDashboardProps {
  onNavigate: (route: AppRoute) => void;
}

interface AdminOverview {
  kpis: {
    totalPatients: number;
    totalDoctors: number;
    onDutyDoctors: number;
    availableSlotsToday: number;
    todaysAppointments: number;
    completedConsultations: number;
    pendingAppointments: number;
    cancelledAppointments: number;
    collectedRevenue: number;
  };
  byDepartment: Array<{
    name: string;
    code: string;
    appointments: number;
    waiting: number;
  }>;
  auditLogs: Array<{
    id: number;
    actorName: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    details: string;
    createdAt: string;
  }>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onNavigate }) => {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [staff, setStaff] = useState<Array<{ id: number; fullName: string; email: string; role: string; phone: string }>>([]);
  const [liveQueue, setLiveQueue] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Forms
  const [newDoc, setNewDoc] = useState({
    fullName: '',
    email: '',
    departmentId: '',
    qualification: '',
    specialization: '',
    experienceYears: '8',
    consultationFee: '750',
    roomNumber: '',
  });
  const [newDept, setNewDept] = useState({ name: '', code: '', floor: '', description: '' });
  const [newStaff, setNewStaff] = useState({ fullName: '', email: '', phone: '', role: 'receptionist' });
  const [broadcast, setBroadcast] = useState({ title: '', message: '' });

  const loadAdmin = useCallback(async () => {
    if (!token) return;
    setLoadError('');
    try {
      const [ov, docs, depts, pats, stf, q] = await Promise.all([
        apiRequest<AdminOverview>('/api/admin/overview', {}, token),
        apiRequest<Doctor[]>('/api/doctors?includeAll=1'),
        apiRequest<Department[]>('/api/departments'),
        apiRequest<PatientProfile[]>('/api/patients', {}, token),
        apiRequest<Array<{ id: number; fullName: string; email: string; role: string; phone: string }>>('/api/admin/staff', {}, token),
        apiRequest<{ items: QueueItem[] }>('/api/queue/staff', {}, token),
      ]);
      setOverview(ov);
      setDoctors(docs);
      setDepartments(depts);
      setPatients(pats);
      setStaff(stf);
      setLiveQueue(q.items);
      if (depts[0]) {
        setNewDoc((prev) => (prev.departmentId ? prev : { ...prev, departmentId: String(depts[0].id) }));
      }
    } catch (err) {
      setLoadError((err as Error).message || 'Failed to load hospital overview.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  useLiveQueueSocket((msg) => {
    if (msg.type === 'queue:updated' || msg.type === 'queue:called' || msg.type === 'doctor:updated') {
      loadAdmin();
    }
  });

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await apiRequest('/api/admin/doctors', { method: 'POST', body: JSON.stringify(newDoc) }, token);
      setFeedback(`Added ${newDoc.fullName} to hospital roster.`);
      setNewDoc({ fullName: '', email: '', departmentId: departments[0] ? String(departments[0].id) : '', qualification: '', specialization: '', experienceYears: '8', consultationFee: '750', roomNumber: '' });
      loadAdmin();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await apiRequest('/api/admin/departments', { method: 'POST', body: JSON.stringify(newDept) }, token);
      setFeedback(`Department ${newDept.name} added.`);
      setNewDept({ name: '', code: '', floor: '', description: '' });
      loadAdmin();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await apiRequest('/api/admin/staff', { method: 'POST', body: JSON.stringify(newStaff) }, token);
      setFeedback(`Staff account created for ${newStaff.fullName}.`);
      setNewStaff({ fullName: '', email: '', phone: '', role: 'receptionist' });
      loadAdmin();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await apiRequest<{ count: number }>(
        '/api/notifications/broadcast',
        { method: 'POST', body: JSON.stringify(broadcast) },
        token
      );
      setFeedback(`Notification broadcasted to ${res.count} users.`);
      setBroadcast({ title: '', message: '' });
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const maxDeptApts = Math.max(1, ...(overview?.byDepartment.map((d) => d.appointments) || [1]));

  return (
    <DashboardShell
      title="Hospital Administration Console"
      subtitle="MediQueue Multispeciality Hospital · Complete Operations & Governance"
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onNavigate={onNavigate}
      navItems={[
        { id: 'overview', label: 'Analytics & Live Queue', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'doctors', label: 'Manage Doctors', icon: <Stethoscope className="w-4 h-4" /> },
        { id: 'departments', label: 'Departments', icon: <Building2 className="w-4 h-4" /> },
        { id: 'people', label: 'Patients & Staff', icon: <Users className="w-4 h-4" /> },
        { id: 'notifications', label: 'Broadcast Alerts', icon: <Bell className="w-4 h-4" /> },
        { id: 'audit', label: 'Audit Logs', icon: <ShieldAlert className="w-4 h-4" /> },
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

      {loadError && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm flex justify-between items-center">
          <span>{loadError}</span>
          <button type="button" onClick={loadAdmin} className="text-xs font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {activeTab === 'overview' && loading && !overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="p-4 bg-white border border-slate-200 rounded-xl animate-pulse">
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="h-7 w-14 bg-slate-200 rounded mt-2" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
            <div className="lg:col-span-6 h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          </div>
        </div>
      )}

      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          {/* 8+ Admin KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              ['Registered Patients', overview.kpis.totalPatients],
              ['Total Doctors', overview.kpis.totalDoctors],
              ['Doctors On Duty', overview.kpis.onDutyDoctors],
              ['Open Slots Today', overview.kpis.availableSlotsToday],
              ["Today's Appointments", overview.kpis.todaysAppointments],
              ['Completed Consultations', overview.kpis.completedConsultations],
              ['Pending / Waiting', overview.kpis.pendingAppointments],
              ['Cancelled', overview.kpis.cancelledAppointments],
            ].map(([label, val]) => (
              <div key={String(label)} className="p-4 bg-white border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="text-2xl font-mono font-bold text-slate-900 mt-1 tabular-nums">{val}</p>
              </div>
            ))}
          </div>

          {/* Department Load Chart + Live Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 p-6 bg-white border border-slate-200 rounded-2xl">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display font-bold text-slate-900">Department Workload</h2>
                <span className="text-xs font-mono text-teal-700 tabular-nums">
                  Collected: ₹{overview.kpis.collectedRevenue}
                </span>
              </div>
              <div className="space-y-3">
                {overview.byDepartment.map((d) => {
                  const pct = Math.round((d.appointments / maxDeptApts) * 100);
                  return (
                    <div key={d.code} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-800">{d.name}</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {d.appointments} appts · {d.waiting} waiting
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600 rounded-full"
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 p-6 bg-white border border-slate-200 rounded-2xl">
              <h2 className="font-display font-bold text-slate-900 mb-4 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-teal-600" />
                Live Patient Queue Snapshot
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {liveQueue.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-900">{item.tokenNumber}</span>
                      <span className="text-slate-700 ml-2">{item.patientName}</span>
                      <p className="text-slate-500 mt-0.5">
                        {item.doctorName} · {item.departmentName}
                      </p>
                    </div>
                    <QueueStatusLabel status={item.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'doctors' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddDoctor}
            className="lg:col-span-4 p-6 bg-white border border-slate-200 rounded-2xl space-y-3 h-fit"
          >
            <h2 className="font-display font-bold text-slate-900">Add New Doctor</h2>
            <input
              required
              placeholder="Full Name (e.g. Dr. Priya Kulkarni)"
              value={newDoc.fullName}
              onChange={(e) => setNewDoc({ ...newDoc, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              type="email"
              placeholder="Hospital Email"
              value={newDoc.email}
              onChange={(e) => setNewDoc({ ...newDoc, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={newDoc.departmentId}
              onChange={(e) => setNewDoc({ ...newDoc, departmentId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Qualification (e.g. MD, DM)"
              value={newDoc.qualification}
              onChange={(e) => setNewDoc({ ...newDoc, qualification: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              placeholder="Specialization"
              value={newDoc.specialization}
              onChange={(e) => setNewDoc({ ...newDoc, specialization: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                placeholder="Exp yrs"
                value={newDoc.experienceYears}
                onChange={(e) => setNewDoc({ ...newDoc, experienceYears: e.target.value })}
                className="px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                placeholder="Fee ₹"
                value={newDoc.consultationFee}
                onChange={(e) => setNewDoc({ ...newDoc, consultationFee: e.target.value })}
                className="px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                required
                placeholder="Room"
                value={newDoc.roomNumber}
                onChange={(e) => setNewDoc({ ...newDoc, roomNumber: e.target.value })}
                className="px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold text-white bg-teal-600 rounded-xl cursor-pointer"
            >
              Add Doctor
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Fee / Room</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doctors.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{doc.fullName}</p>
                      <p className="text-xs text-slate-500">{doc.qualification}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{doc.departmentName}</td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      ₹{doc.consultationFee} · {doc.roomNumber}
                    </td>
                    <td className="px-4 py-3">
                      <DoctorStatusLabel status={doc.effectiveStatus} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(
                            `/api/admin/doctors/${doc.id}`,
                            { method: 'PATCH', body: JSON.stringify({ isApproved: !doc.isApproved }) },
                            token
                          );
                          loadAdmin();
                        }}
                        className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        {doc.isApproved ? 'Suspend' : 'Approve'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'departments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddDepartment}
            className="lg:col-span-4 p-6 bg-white border border-slate-200 rounded-2xl space-y-3 h-fit"
          >
            <h2 className="font-display font-bold text-slate-900">Add Department</h2>
            <input
              required
              placeholder="Department Name"
              value={newDept.name}
              onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              placeholder="Token Prefix Code (e.g. U)"
              value={newDept.code}
              onChange={(e) => setNewDept({ ...newDept, code: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              placeholder="Floor / Wing"
              value={newDept.floor}
              onChange={(e) => setNewDept({ ...newDept, floor: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <textarea
              required
              rows={3}
              placeholder="Description"
              value={newDept.description}
              onChange={(e) => setNewDept({ ...newDept, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button type="submit" className="w-full py-2.5 text-sm font-semibold text-white bg-teal-600 rounded-xl cursor-pointer">
              Add Department
            </button>
          </form>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {departments.map((d) => (
              <div key={d.id} className="p-4 bg-white border border-slate-200 rounded-xl">
                <div className="flex justify-between text-xs">
                  <span className="font-mono font-bold text-teal-700">{d.code}-xxx</span>
                  <span className="text-slate-500">{d.floor}</span>
                </div>
                <p className="font-display font-bold text-slate-900 mt-1">{d.name}</p>
                <p className="text-xs text-slate-600 mt-1">{d.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'people' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddStaff}
            className="lg:col-span-4 p-6 bg-white border border-slate-200 rounded-2xl space-y-3 h-fit"
          >
            <h2 className="font-display font-bold text-slate-900">Add Staff / Receptionist</h2>
            <input
              required
              placeholder="Full Name"
              value={newStaff.fullName}
              onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={newStaff.email}
              onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              placeholder="Phone"
              value={newStaff.phone}
              onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={newStaff.role}
              onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="receptionist">Receptionist</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="w-full py-2.5 text-sm font-semibold text-white bg-teal-600 rounded-xl cursor-pointer">
              Create Staff Account
            </button>
          </form>

          <div className="lg:col-span-8 space-y-6">
            <div className="p-5 bg-white border border-slate-200 rounded-2xl">
              <h2 className="font-display font-bold text-slate-900 mb-3">Staff &amp; Receptionists ({staff.length})</h2>
              <div className="divide-y divide-slate-100 text-sm">
                {staff.map((s) => (
                  <div key={s.id} className="py-2.5 flex justify-between">
                    <span>
                      <strong className="text-slate-900">{s.fullName}</strong> ·{' '}
                      <span className="font-mono text-xs text-slate-500">{s.email}</span>
                    </span>
                    <span className="text-xs capitalize text-teal-700 font-medium">{s.role}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-white border border-slate-200 rounded-2xl">
              <h2 className="font-display font-bold text-slate-900 mb-3">
                Registered Patients ({patients.length})
              </h2>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
                {patients.map((p) => (
                  <div key={p.id} className="py-2 flex justify-between">
                    <span>
                      <strong className="text-slate-900">{p.fullName}</strong> ({p.patientCode})
                    </span>
                    <span className="text-slate-500">{p.phone} · {p.priorityCategory}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'notifications' && (
        <form
          onSubmit={handleBroadcast}
          className="max-w-xl p-6 bg-white border border-slate-200 rounded-2xl space-y-4"
        >
          <h2 className="font-display font-bold text-slate-900">Hospital Broadcast Notification</h2>
          <input
            required
            placeholder="Announcement Title"
            value={broadcast.title}
            onChange={(e) => setBroadcast({ ...broadcast, title: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <textarea
            required
            rows={4}
            placeholder="Message to all active patients and hospital staff..."
            value={broadcast.message}
            onChange={(e) => setBroadcast({ ...broadcast, message: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-xl cursor-pointer"
          >
            Broadcast Hospital Alert
          </button>
        </form>
      )}

      {activeTab === 'audit' && overview && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {log.actorName} ({log.actorRole})
                  </td>
                  <td className="px-4 py-2.5 font-mono text-teal-700">{log.action}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {log.resourceType} {log.resourceId}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardShell>
  );
};
