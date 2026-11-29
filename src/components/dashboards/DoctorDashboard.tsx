import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  FilePlus2,
  Pause,
  Play,
  Plus,
  Stethoscope,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, useLiveQueueSocket } from '../../lib/api';
import {
  AppointmentItem,
  Doctor,
  MedicationEntry,
  PrescriptionItem,
  QueueItem,
} from '../../types/mediqueue';
import { DashboardShell } from '../layout/DashboardShell';
import { AppRoute } from '../layout/SiteLayout';
import { DoctorStatusLabel, QueueStatusLabel } from '../shared/StatusBadge';

interface DoctorDashboardProps {
  onNavigate: (route: AppRoute) => void;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ onNavigate }) => {
  const { doctor: authDoctor, token, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('queue');
  const [doctorProfile, setDoctorProfile] = useState<Doctor | null>(null);
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [feedback, setFeedback] = useState('');

  // Consultation & Prescription Form
  const [vitals, setVitals] = useState('BP 122/80 mmHg · HR 74 bpm · Temp 98.4°F · SpO2 99%');
  const [diagnosis, setDiagnosis] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [requiresLab, setRequiresLab] = useState(false);
  const [labTestName, setLabTestName] = useState('Complete Blood Count (CBC) + Lipid Panel');
  const [generalAdvice, setGeneralAdvice] = useState('');
  const [medications, setMedications] = useState<MedicationEntry[]>([
    { name: '', dosage: '1 tablet', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' },
  ]);

  // Medical history drawer/inspector
  const [selectedPatientHistory, setSelectedPatientHistory] = useState<{
    patientName: string;
    records: Array<{ id: number; title: string; summary: string; recordedDate: string }>;
    consultations: Array<{ id: number; diagnosis: string; clinicalNotes: string; vitals: string }>;
    prescriptions: Array<{ id: number; prescriptionCode: string; diagnosis: string; issuedDate: string }>;
  } | null>(null);

  const loadDoctorWorkspace = useCallback(async () => {
    if (!token) return;
    try {
      const [docs, staffQueue, apts, rxs] = await Promise.all([
        apiRequest<Doctor[]>('/api/doctors'),
        apiRequest<{ items: QueueItem[] }>('/api/queue/staff', {}, token),
        apiRequest<AppointmentItem[]>('/api/appointments', {}, token),
        apiRequest<PrescriptionItem[]>('/api/prescriptions', {}, token),
      ]);
      const me = docs.find((d) => d.id === authDoctor?.id) || docs[0] || null;
      setDoctorProfile(me);
      setQueueItems(me ? staffQueue.items.filter((i) => i.doctorId === me.id) : staffQueue.items);
      setAppointments(apts);
      setPrescriptions(rxs);
    } catch {
      // Handle quietly
    }
  }, [token, authDoctor?.id]);

  useEffect(() => {
    loadDoctorWorkspace();
  }, [loadDoctorWorkspace]);

  useLiveQueueSocket((msg) => {
    if (msg.type === 'queue:updated' || msg.type === 'queue:called' || msg.type === 'doctor:updated') {
      loadDoctorWorkspace();
    }
  });

  const currentConsulting =
    queueItems.find((q) => q.status === 'in_consultation') ||
    queueItems.find((q) => q.status === 'called') ||
    null;

  const handleStatusChange = async (newStatus: string) => {
    if (!token || !doctorProfile) return;
    await apiRequest(
      `/api/doctors/${doctorProfile.id}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: newStatus, statusOverride: true }) },
      token
    );
    await refreshProfile();
    loadDoctorWorkspace();
    setFeedback(`Doctor status updated to ${newStatus.replace('_', ' ')}.`);
  };

  const handleTogglePause = async () => {
    if (!token || !doctorProfile) return;
    await apiRequest(
      `/api/doctors/${doctorProfile.id}/status`,
      { method: 'PATCH', body: JSON.stringify({ isSessionPaused: !doctorProfile.isSessionPaused }) },
      token
    );
    loadDoctorWorkspace();
  };

  const handleDelayChange = async (mins: number) => {
    if (!token || !doctorProfile) return;
    await apiRequest(
      `/api/doctors/${doctorProfile.id}/status`,
      { method: 'PATCH', body: JSON.stringify({ delayMinutes: mins }) },
      token
    );
    setFeedback(mins > 0 ? `Waiting patients notified of +${mins} min delay.` : 'Schedule delay cleared.');
    loadDoctorWorkspace();
  };

  const handleCallNext = async () => {
    if (!token || !doctorProfile) return;
    try {
      const res = await apiRequest<{ tokenNumber: string }>(
        '/api/queue/call-next',
        { method: 'POST', body: JSON.stringify({ doctorId: doctorProfile.id, startImmediately: true }) },
        token
      );
      setFeedback(`Now consulting token ${res.tokenNumber}.`);
      loadDoctorWorkspace();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleSaveConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !currentConsulting?.appointmentId) return;
    try {
      const validMeds = medications.filter((m) => m.name.trim());
      const res = await apiRequest<{ prescriptionCode: string | null }>(
        '/api/consultations',
        {
          method: 'POST',
          body: JSON.stringify({
            appointmentId: currentConsulting.appointmentId,
            tokenId: currentConsulting.id,
            vitals,
            diagnosis,
            clinicalNotes,
            followUpDate,
            requiresLab,
            labTestName: requiresLab ? labTestName : undefined,
            requiresPharmacy: validMeds.length > 0,
            medications: validMeds,
            generalAdvice,
          }),
        },
        token
      );
      setDiagnosis('');
      setClinicalNotes('');
      setGeneralAdvice('');
      setRequiresLab(false);
      setMedications([{ name: '', dosage: '1 tablet', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' }]);
      setFeedback(
        res.prescriptionCode
          ? `Consultation completed and Prescription ${res.prescriptionCode} issued.`
          : 'Consultation completed and appointment closed.'
      );
      loadDoctorWorkspace();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const inspectPatientHistory = async (patientId?: number, patientName?: string) => {
    if (!token || !patientId) return;
    try {
      const res = await apiRequest<{
        records: Array<{ id: number; title: string; summary: string; recordedDate: string }>;
        consultations: Array<{ id: number; diagnosis: string; clinicalNotes: string; vitals: string }>;
        prescriptions: Array<{ id: number; prescriptionCode: string; diagnosis: string; issuedDate: string }>;
      }>(`/api/patients/${patientId}/records`, {}, token);
      setSelectedPatientHistory({
        patientName: patientName || 'Patient',
        ...res,
      });
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  return (
    <DashboardShell
      title={doctorProfile?.fullName || 'Doctor Desk'}
      subtitle={
        doctorProfile
          ? `${doctorProfile.departmentName} · ${doctorProfile.roomNumber} · ${doctorProfile.qualification}`
          : 'Clinical Workspace'
      }
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onNavigate={onNavigate}
      primaryAction={
        <button
          type="button"
          onClick={handleCallNext}
          className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
        >
          Call Next Patient
        </button>
      }
      navItems={[
        { id: 'queue', label: 'Active Consultation & Queue', icon: <Stethoscope className="w-4 h-4" />, badge: queueItems.filter((q) => q.status === 'waiting').length },
        { id: 'appointments', label: 'All Appointments', icon: <ClipboardList className="w-4 h-4" /> },
        { id: 'prescriptions', label: 'Issued Prescriptions', icon: <FilePlus2 className="w-4 h-4" /> },
        { id: 'schedule', label: 'Duty Schedule', icon: <Calendar className="w-4 h-4" /> },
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

      {/* Doctor Status & Session Controls */}
      {doctorProfile && (
        <div className="p-4 bg-white border border-slate-200 rounded-2xl mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <DoctorStatusLabel status={doctorProfile.effectiveStatus} />
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['available', 'busy', 'on_break', 'off_duty', 'emergency'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleStatusChange(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    doctorProfile.status === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePause}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
            >
              {doctorProfile.isSessionPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {doctorProfile.isSessionPaused ? 'Resume Session' : 'Pause Session'}
            </button>
            <select
              aria-label="Notify queue delay"
              value={doctorProfile.delayMinutes}
              onChange={(e) => handleDelayChange(Number(e.target.value))}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value={0}>On Time (0m delay)</option>
              <option value={10}>Running +10m late</option>
              <option value={15}>Running +15m late</option>
              <option value={30}>Running +30m late</option>
            </select>
          </div>
        </div>
      )}

      {activeTab === 'queue' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Current Consultation & Prescription Builder */}
          <div className="lg:col-span-7 space-y-6">
            {currentConsulting ? (
              <form
                onSubmit={handleSaveConsultation}
                className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <span className="font-mono text-xs font-bold text-teal-700">
                      CONSULTING TOKEN {currentConsulting.tokenNumber}
                    </span>
                    <h2 className="text-xl font-display font-bold text-slate-900 mt-0.5">
                      {currentConsulting.patientName} ({currentConsulting.patientCode})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Priority: {currentConsulting.priorityLabel} · {currentConsulting.appointmentCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      inspectPatientHistory(currentConsulting.patientId, currentConsulting.patientName)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg cursor-pointer"
                  >
                    View Medical History
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vitals</label>
                  <input
                    value={vitals}
                    onChange={(e) => setVitals(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Clinical Diagnosis
                  </label>
                  <input
                    required
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="e.g. Acute Viral Upper Respiratory Infection"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Consultation Notes
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    placeholder="Examination findings, clinical observations..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                {/* Medications Builder */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">Digital Prescription</h3>
                    <button
                      type="button"
                      onClick={() =>
                        setMedications([
                          ...medications,
                          { name: '', dosage: '1 tablet', frequency: 'Once daily', duration: '5 days', instructions: 'After meals' },
                        ])
                      }
                      className="text-xs font-medium text-teal-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Medicine
                    </button>
                  </div>

                  {medications.map((med, idx) => (
                    <div key={idx} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
                      <input
                        placeholder="Medicine name"
                        value={med.name}
                        onChange={(e) => {
                          const next = [...medications];
                          next[idx].name = e.target.value;
                          setMedications(next);
                        }}
                        className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                      <input
                        placeholder="Dosage"
                        value={med.dosage}
                        onChange={(e) => {
                          const next = [...medications];
                          next[idx].dosage = e.target.value;
                          setMedications(next);
                        }}
                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                      <input
                        placeholder="Frequency"
                        value={med.frequency}
                        onChange={(e) => {
                          const next = [...medications];
                          next[idx].frequency = e.target.value;
                          setMedications(next);
                        }}
                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                      <div className="flex items-center gap-1">
                        <input
                          placeholder="Days"
                          value={med.duration}
                          onChange={(e) => {
                            const next = [...medications];
                            next[idx].duration = e.target.value;
                            setMedications(next);
                          }}
                          className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                        {medications.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setMedications(medications.filter((_, i) => i !== idx))}
                            aria-label="Remove medicine"
                            className="p-1 text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Multi-stage Lab Order + Advice */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresLab}
                      onChange={(e) => setRequiresLab(e.target.checked)}
                      className="w-4 h-4 accent-teal-600"
                    />
                    Route patient to Laboratory stage
                  </label>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Follow-up Date (Optional)</label>
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                {requiresLab && (
                  <input
                    value={labTestName}
                    onChange={(e) => setLabTestName(e.target.value)}
                    placeholder="Ordered lab tests..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                )}
                <input
                  value={generalAdvice}
                  onChange={(e) => setGeneralAdvice(e.target.value)}
                  placeholder="General dietary / rest instructions..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />

                <button
                  type="submit"
                  className="w-full py-3 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer"
                >
                  Save Prescription &amp; Complete Consultation
                </button>
              </form>
            ) : (
              <div className="p-8 bg-white border border-slate-200 rounded-2xl text-center">
                <Users className="w-10 h-10 text-teal-600 mx-auto" />
                <h2 className="font-display font-bold text-slate-900 mt-3">
                  Ready for Next Consultation
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Click Call Next Patient to bring in the highest-priority patient from your queue.
                </p>
                <button
                  type="button"
                  onClick={handleCallNext}
                  className="mt-4 px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer"
                >
                  Call Next Patient
                </button>
              </div>
            )}
          </div>

          {/* Right: Waiting Queue */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-5 bg-white border border-slate-200 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-slate-900">Your Priority Queue</h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {queueItems.filter((q) => q.status === 'waiting').length} waiting
                </span>
              </div>

              {queueItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-slate-900">{item.tokenNumber}</span>
                      <span className="text-xs text-slate-600 ml-2">{item.patientName}</span>
                    </div>
                    <QueueStatusLabel status={item.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {item.priorityLabel} · Score {item.effectiveScore} · Calls {item.callAttempts}/3
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {item.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/queue/tokens/${item.id}/start`, { method: 'POST' }, token);
                          loadDoctorWorkspace();
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-white bg-teal-600 rounded cursor-pointer"
                      >
                        Start Consult
                      </button>
                    )}
                    {(item.status === 'waiting' || item.status === 'called') && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/queue/tokens/${item.id}/no-show-call`, { method: 'POST' }, token);
                          loadDoctorWorkspace();
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded cursor-pointer"
                      >
                        No-Show Call ({item.callAttempts}/3)
                      </button>
                    )}
                    {item.status === 'skipped' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/queue/tokens/${item.id}/restore`, { method: 'POST' }, token);
                          loadDoctorWorkspace();
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => inspectPatientHistory(item.patientId, item.patientName)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded cursor-pointer"
                    >
                      History
                    </button>
                  </div>
                </div>
              ))}
              {queueItems.length === 0 && (
                <p className="text-sm text-slate-500 py-4 text-center">No patients currently queued.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'appointments' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Token / Ref</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Schedule</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-teal-700">
                    {a.tokenNumber || a.appointmentCode}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{a.patientName}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                    {a.appointmentDate} · {a.appointmentTime}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.reason}</td>
                  <td className="px-4 py-3">
                    <QueueStatusLabel status={a.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'prescriptions' && (
        <div className="space-y-3">
          {prescriptions.map((rx) => (
            <div key={rx.id} className="p-4 bg-white border border-slate-200 rounded-xl">
              <div className="flex justify-between">
                <span className="font-mono text-xs font-bold text-teal-700">{rx.prescriptionCode}</span>
                <span className="text-xs font-mono text-slate-500">{rx.issuedDate}</span>
              </div>
              <p className="text-sm font-semibold text-slate-900 mt-1">
                {rx.patientName} ({rx.patientCode}) — {rx.diagnosis}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {rx.medicationsParsed.map((m) => `${m.name} (${m.dosage})`).join(', ')}
              </p>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'schedule' && doctorProfile && (
        <div className="p-6 bg-white border border-slate-200 rounded-2xl">
          <h2 className="font-display font-bold text-slate-900 mb-4">Weekly Consultation Hours</h2>
          <div className="divide-y divide-slate-100">
            {doctorProfile.schedules.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-900">{DAY_NAMES[s.dayOfWeek]}</span>
                <span className="font-mono text-slate-700 tabular-nums">
                  {s.startTime} – {s.endTime}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  Break {s.breakStart}–{s.breakEnd} ({s.slotDurationMinutes}m slots)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedPatientHistory && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display font-bold text-lg text-slate-900">
                Clinical History — {selectedPatientHistory.patientName}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPatientHistory(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <div className="space-y-3">
              {selectedPatientHistory.records.map((r) => (
                <div key={r.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <p className="font-semibold text-slate-900">
                    {r.title} ({r.recordedDate})
                  </p>
                  <p className="text-slate-600 mt-1">{r.summary}</p>
                </div>
              ))}
              {selectedPatientHistory.prescriptions.map((rx) => (
                <div key={rx.id} className="p-3 bg-teal-50/50 border border-teal-200 rounded-lg text-xs">
                  <p className="font-mono font-semibold text-teal-800">
                    {rx.prescriptionCode} ({rx.issuedDate})
                  </p>
                  <p className="text-slate-700 mt-1">Diagnosis: {rx.diagnosis}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
};
