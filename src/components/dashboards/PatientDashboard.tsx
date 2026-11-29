import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CreditCard,
  Download,
  FileText,
  FlaskConical,
  QrCode,
  Radio,
  Settings,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, useLiveQueueSocket } from '../../lib/api';
import { generateInvoicePDF, generatePrescriptionPDF } from '../../lib/pdfGenerator';
import {
  AppointmentItem,
  BillItem,
  LiveTrackResponse,
  NotificationItem,
  NotificationPrefs,
  PrescriptionItem,
} from '../../types/mediqueue';
import { DashboardShell } from '../layout/DashboardShell';
import { AppRoute } from '../layout/SiteLayout';
import { DigitalTokenData, QrDisplayModal } from '../shared/QrDisplayModal';
import { QueueStatusLabel } from '../shared/StatusBadge';

interface PatientDashboardProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
}

interface PatientRecordsPayload {
  records: Array<{
    id: number;
    recordType: string;
    title: string;
    summary: string;
    recordedDate: string;
    attachmentLabel: string;
  }>;
  consultations: Array<{
    id: number;
    doctorName: string;
    diagnosis: string;
    clinicalNotes: string;
    vitals: string;
    createdAt: string;
  }>;
  labOrders: Array<{
    id: number;
    orderCode: string;
    testName: string;
    status: string;
    doctorName: string;
    result: {
      resultSummary: string;
      referenceRange: string;
      flag: string;
      verifiedBy: string;
    } | null;
  }>;
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ onNavigate }) => {
  const { user, patient, token, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [bills, setBills] = useState<BillItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [recordsData, setRecordsData] = useState<PatientRecordsPayload | null>(null);
  const [liveTrack, setLiveTrack] = useState<LiveTrackResponse | null>(null);
  const [qrModal, setQrModal] = useState<DigitalTokenData | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentItem | null>(null);
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('');
  const [availableSlots, setAvailableSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [payingBill, setPayingBill] = useState<BillItem | null>(null);
  const [payMethod, setPayMethod] = useState<'simulated_card' | 'simulated_upi'>('simulated_upi');
  const [feedback, setFeedback] = useState('');
  const [prefs, setPrefs] = useState<NotificationPrefs>(
    user?.notificationPrefs || {
      inApp: true,
      email: true,
      browser: true,
      telegram: false,
      telegramChatId: '',
    }
  );

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const [apts, rxList, billList, notifList] = await Promise.all([
        apiRequest<AppointmentItem[]>('/api/appointments', {}, token),
        apiRequest<PrescriptionItem[]>('/api/prescriptions', {}, token),
        apiRequest<BillItem[]>('/api/bills', {}, token),
        apiRequest<NotificationItem[]>('/api/notifications', {}, token),
      ]);
      setAppointments(apts);
      setPrescriptions(rxList);
      setBills(billList);
      setNotifications(notifList);

      const activeApt =
        apts.find((a) => a.status === 'waiting' || a.status === 'in_consultation' || a.status === 'confirmed') ||
        null;
      if (activeApt?.tokenNumber) {
        apiRequest<LiveTrackResponse>(`/api/queue/track/${activeApt.tokenNumber}`)
          .then(setLiveTrack)
          .catch(() => {});
      }

      if (patient?.id) {
        apiRequest<PatientRecordsPayload>(`/api/patients/${patient.id}/records`, {}, token)
          .then(setRecordsData)
          .catch(() => {});
      }
    } catch {
      // Handle quietly
    }
  }, [token, patient?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveQueueSocket((msg) => {
    if (msg.type === 'queue:updated' || msg.type === 'queue:called' || msg.type === 'notification:broadcast') {
      loadData();
    }
  });

  useEffect(() => {
    if (!rescheduleTarget || !reschedDate) return;
    apiRequest<{ slots: Array<{ time: string; available: boolean }> }>(
      `/api/doctors/${rescheduleTarget.doctorId}/slots?date=${reschedDate}`
    )
      .then((res) => setAvailableSlots(res.slots))
      .catch(() => setAvailableSlots([]));
  }, [rescheduleTarget, reschedDate]);

  const handleCancel = async (aptId: number) => {
    if (!token) return;
    try {
      await apiRequest(`/api/appointments/${aptId}/cancel`, { method: 'PATCH' }, token);
      setFeedback('Appointment cancelled and queue updated.');
      loadData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !rescheduleTarget || !reschedDate || !reschedTime) return;
    try {
      await apiRequest(
        `/api/appointments/${rescheduleTarget.id}/reschedule`,
        {
          method: 'PATCH',
          body: JSON.stringify({ appointmentDate: reschedDate, appointmentTime: reschedTime }),
        },
        token
      );
      setRescheduleTarget(null);
      setFeedback('Appointment rescheduled successfully.');
      loadData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handlePaySimulated = async () => {
    if (!token || !payingBill) return;
    try {
      await apiRequest(
        `/api/bills/${payingBill.id}/pay`,
        {
          method: 'POST',
          body: JSON.stringify({ method: payMethod }),
        },
        token
      );
      setPayingBill(null);
      setFeedback('Simulated payment recorded. Invoice updated to Paid.');
      loadData();
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await apiRequest(
        '/api/auth/notification-prefs',
        { method: 'PATCH', body: JSON.stringify(prefs) },
        token
      );
      await refreshProfile();
      setFeedback('Notification preferences saved.');
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <DashboardShell
      title="Patient Portal"
      subtitle={patient ? `${patient.patientCode} · ${patient.bloodGroup} · ${patient.priorityCategory}` : 'Personal Care & Live Queue'}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onNavigate={onNavigate}
      primaryAction={
        <button
          type="button"
          onClick={() => onNavigate('book')}
          className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
        >
          Book Appointment
        </button>
      }
      navItems={[
        { id: 'overview', label: 'Overview & Live Token', icon: <Radio className="w-4 h-4" /> },
        { id: 'appointments', label: 'Appointments', icon: <Calendar className="w-4 h-4" />, badge: appointments.filter((a) => a.status !== 'cancelled' && a.status !== 'completed').length },
        { id: 'records', label: 'Medical Records & Labs', icon: <FlaskConical className="w-4 h-4" /> },
        { id: 'prescriptions', label: 'Prescriptions', icon: <FileText className="w-4 h-4" /> },
        { id: 'billing', label: 'Bills & Invoices', icon: <CreditCard className="w-4 h-4" />, badge: bills.filter((b) => b.status === 'unpaid').length },
        { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badge: unreadCount },
        { id: 'profile', label: 'Profile & Settings', icon: <Settings className="w-4 h-4" /> },
      ]}
    >
      {feedback && (
        <div className="mb-4 p-3 bg-teal-50 border border-teal-200 text-teal-900 rounded-xl text-sm flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-xs font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Live Token Spotlight */}
          {liveTrack ? (
            <div className="p-6 bg-white border border-slate-200 rounded-2xl">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-teal-700">Live Queue Status</p>
                  <div className="flex items-baseline gap-4 mt-1">
                    <span className="text-4xl font-mono font-bold text-slate-900 tabular-nums">
                      {liveTrack.tokenNumber}
                    </span>
                    <QueueStatusLabel status={liveTrack.status} />
                  </div>
                  <p className="text-sm text-slate-600 mt-1">
                    {liveTrack.doctorName} · {liveTrack.departmentName} · {liveTrack.roomNumber}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('track', liveTrack.tokenNumber)}
                    className="px-4 py-2 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg cursor-pointer"
                  >
                    Open Full Tracker
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5 pt-5 border-t border-slate-100">
                <div>
                  <p className="text-xs text-slate-500">Now Serving</p>
                  <p className="text-xl font-mono font-bold text-teal-700 tabular-nums mt-0.5">
                    {liveTrack.nowServingToken}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Patients Ahead</p>
                  <p className="text-xl font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                    {liveTrack.patientsAhead}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Estimated Waiting Time</p>
                  <p className="text-xl font-mono font-bold text-sky-700 tabular-nums mt-0.5">
                    {liveTrack.estimatedWaitLabel}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 bg-white border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-slate-900">No Active Queue Token Today</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Book an appointment with a specialist to receive your digital queue token.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('book')}
                className="px-4 py-2.5 text-sm font-medium text-white bg-teal-600 rounded-xl cursor-pointer"
              >
                Find a Doctor &amp; Book
              </button>
            </div>
          )}

          {/* Quick Summary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white border border-slate-200 rounded-xl">
              <p className="text-xs text-slate-500">Total Appointments</p>
              <p className="text-2xl font-mono font-bold text-slate-900 mt-1 tabular-nums">
                {appointments.length}
              </p>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-xl">
              <p className="text-xs text-slate-500">Prescriptions</p>
              <p className="text-2xl font-mono font-bold text-slate-900 mt-1 tabular-nums">
                {prescriptions.length}
              </p>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-xl">
              <p className="text-xs text-slate-500">Unpaid Invoices</p>
              <p className="text-2xl font-mono font-bold text-amber-700 mt-1 tabular-nums">
                {bills.filter((b) => b.status === 'unpaid').length}
              </p>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-xl">
              <p className="text-xs text-slate-500">Unread Alerts</p>
              <p className="text-2xl font-mono font-bold text-sky-700 mt-1 tabular-nums">
                {unreadCount}
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'appointments' && (
        <div className="space-y-4">
          {appointments.length === 0 ? (
            <div className="p-10 bg-white border border-slate-200 rounded-2xl text-center">
              <p className="font-semibold text-slate-900">No appointments yet</p>
              <button
                type="button"
                onClick={() => onNavigate('book')}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-teal-600 rounded-lg cursor-pointer"
              >
                Book Your First Appointment
              </button>
            </div>
          ) : (
            appointments.map((apt) => (
              <div
                key={apt.id}
                className="p-5 bg-white border border-slate-200 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-teal-700">
                      {apt.tokenNumber || apt.appointmentCode}
                    </span>
                    <QueueStatusLabel status={apt.status} />
                    <span className="text-xs font-mono text-slate-500">{apt.appointmentCode}</span>
                  </div>
                  <p className="text-base font-semibold text-slate-900 mt-1">
                    {apt.doctorName} · {apt.departmentName}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    {apt.appointmentDate} at {apt.appointmentTime} · {apt.roomNumber} · Reason: {apt.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {apt.tokenNumber && (
                    <button
                      type="button"
                      onClick={() =>
                        setQrModal({
                          tokenNumber: apt.tokenNumber!,
                          appointmentCode: apt.appointmentCode,
                          qrToken: apt.qrToken,
                          doctorName: apt.doctorName,
                          departmentName: apt.departmentName,
                          roomNumber: apt.roomNumber,
                          appointmentDate: apt.appointmentDate,
                          appointmentTime: apt.appointmentTime,
                          priorityLabel: apt.priorityLabel || 'Confirmed',
                        })
                      }
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Digital Token &amp; QR
                    </button>
                  )}
                  {(apt.status === 'confirmed' || apt.status === 'waiting') && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(apt);
                          setReschedDate(apt.appointmentDate);
                          setReschedTime('');
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg cursor-pointer"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(apt.id)}
                        className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'records' && (
        <div className="space-y-6">
          <div className="p-5 bg-white border border-slate-200 rounded-xl">
            <h2 className="font-display font-bold text-slate-900">Allergies &amp; Medical Profile</h2>
            <p className="text-sm text-slate-600 mt-1">
              Allergies: <span className="font-medium text-rose-700">{patient?.allergies || 'None recorded'}</span> ·
              Chronic Conditions: <span className="font-medium text-slate-900">{patient?.chronicConditions || 'None recorded'}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-3">
              <h2 className="font-display font-bold text-slate-900">Medical Reports &amp; History</h2>
              {(recordsData?.records || []).map((rec) => (
                <div key={rec.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span className="uppercase font-medium text-teal-700">{rec.recordType}</span>
                    <span className="font-mono tabular-nums">{rec.recordedDate}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 mt-1">{rec.title}</p>
                  <p className="text-xs text-slate-600 mt-1">{rec.summary}</p>
                </div>
              ))}
              {(recordsData?.consultations || []).map((c) => (
                <div key={c.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-xs text-slate-500">Consultation · {c.doctorName}</p>
                  <p className="text-sm font-semibold text-slate-900 mt-1">{c.diagnosis}</p>
                  <p className="text-xs text-slate-600 mt-1">{c.clinicalNotes}</p>
                  <p className="text-xs font-mono text-slate-500 mt-1">{c.vitals}</p>
                </div>
              ))}
            </div>

            <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-3">
              <h2 className="font-display font-bold text-slate-900">Laboratory Orders &amp; Results</h2>
              {(recordsData?.labOrders || []).length === 0 ? (
                <p className="text-sm text-slate-500">No laboratory tests ordered yet.</p>
              ) : (
                recordsData!.labOrders.map((order) => (
                  <div key={order.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-900">{order.orderCode}</span>
                      <QueueStatusLabel status={order.status} />
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1">{order.testName}</p>
                    {order.result && (
                      <div className="mt-2 pt-2 border-t border-slate-200 text-xs">
                        <p className="text-slate-800 font-medium">{order.result.resultSummary}</p>
                        <p className="text-slate-500 mt-0.5">
                          Reference: {order.result.referenceRange} · Verified by {order.result.verifiedBy}
                        </p>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'prescriptions' && (
        <div className="space-y-4">
          {prescriptions.length === 0 ? (
            <div className="p-8 bg-white border border-slate-200 rounded-xl text-center text-slate-500">
              No digital prescriptions available yet.
            </div>
          ) : (
            prescriptions.map((rx) => (
              <div key={rx.id} className="p-6 bg-white border border-slate-200 rounded-xl space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-100">
                  <div>
                    <span className="font-mono text-xs font-bold text-teal-700">{rx.prescriptionCode}</span>
                    <h3 className="text-base font-display font-bold text-slate-900 mt-0.5">
                      Diagnosis: {rx.diagnosis}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rx.doctorName} ({rx.doctorQualification}) · Issued {rx.issuedDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => generatePrescriptionPDF(rx)}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {rx.medicationsParsed.map((m, i) => (
                    <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                      <p className="font-semibold text-slate-900">
                        {m.name} — {m.dosage}
                      </p>
                      <p className="text-slate-600 mt-1">
                        {m.frequency} · {m.duration}
                      </p>
                      {m.instructions && <p className="text-slate-500 mt-0.5">{m.instructions}</p>}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'billing' && (
        <div className="space-y-4">
          <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900">
            Demonstration Billing Notice: Online payments in MediQueue use simulated payment confirmation for demonstration. No real money is charged.
          </div>
          {bills.map((b) => (
            <div
              key={b.id}
              className="p-5 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-slate-900">{b.invoiceNumber}</span>
                  <span
                    className={`px-2 py-0.5 text-xs font-medium rounded border ${
                      b.status === 'paid'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                    }`}
                  >
                    {b.status === 'paid' ? 'Paid' : 'Unpaid'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1 tabular-nums">
                  Consult: ₹{b.consultationFee} · Lab: ₹{b.labCharges} · Pharmacy: ₹{b.pharmacyCharges} · Other: ₹{b.otherCharges}
                </p>
                {b.payment && (
                  <p className="text-xs font-mono text-emerald-700 mt-1">
                    Simulated Txn: {b.payment.transactionRef}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xl font-mono font-bold text-slate-900 tabular-nums">
                  ₹{b.totalAmount}
                </span>
                {b.status !== 'paid' && (
                  <button
                    type="button"
                    onClick={() => setPayingBill(b)}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg cursor-pointer"
                  >
                    Simulate Pay
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => generateInvoicePDF(b)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF Invoice
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-xl border flex items-start justify-between gap-4 ${
                n.isRead ? 'bg-white border-slate-200' : 'bg-sky-50/60 border-sky-200'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/notifications/${n.id}/read`, { method: 'PATCH' }, token);
                    loadData();
                  }}
                  className="text-xs font-medium text-sky-700 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 bg-white border border-slate-200 rounded-2xl space-y-3">
            <h2 className="font-display font-bold text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-teal-600" />
              Patient Profile
            </h2>
            <dl className="text-sm space-y-2 pt-2">
              <div className="flex justify-between">
                <dt className="text-slate-500">Patient ID</dt>
                <dd className="font-mono font-semibold text-slate-900">{patient?.patientCode}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Full Name</dt>
                <dd className="font-medium text-slate-900">{patient?.fullName || user?.fullName}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Phone</dt>
                <dd className="font-mono text-slate-900">{patient?.phone || user?.phone}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Blood Group</dt>
                <dd className="font-semibold text-rose-700">{patient?.bloodGroup}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Queue Category</dt>
                <dd className="capitalize text-slate-900">{patient?.priorityCategory}</dd>
              </div>
            </dl>
          </div>

          <form onSubmit={handleSavePrefs} className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
            <h2 className="font-display font-bold text-slate-900">Notification Settings</h2>
            {[
              ['inApp', 'In-App Queue & Appointment Alerts'],
              ['email', 'Email Confirmations & Prescription Notices'],
              ['browser', 'Browser Push Notifications'],
              ['telegram', 'Telegram Bot Notifications (Optional)'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span className="text-slate-700">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[key as keyof NotificationPrefs])}
                  onChange={(e) =>
                    setPrefs({ ...prefs, [key]: e.target.checked })
                  }
                  className="w-4 h-4 accent-teal-600"
                />
              </label>
            ))}
            {prefs.telegram && (
              <div>
                <label htmlFor="tg-chat" className="block text-xs font-medium text-slate-700 mb-1">
                  Telegram Chat ID / Handle
                </label>
                <input
                  id="tg-chat"
                  value={prefs.telegramChatId}
                  onChange={(e) => setPrefs({ ...prefs, telegramChatId: e.target.value })}
                  placeholder="@username or chat ID"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            )}
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
            >
              Save Notification Preferences
            </button>
          </form>
        </div>
      )}

      {qrModal && (
        <QrDisplayModal
          tokenData={qrModal}
          onClose={() => setQrModal(null)}
          onTrackLive={(ref) => onNavigate('track', ref)}
        />
      )}

      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRescheduleSubmit}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="font-display font-bold text-lg text-slate-900">
              Reschedule {rescheduleTarget.appointmentCode}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Date</label>
              <input
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={reschedDate}
                onChange={(e) => setReschedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Available Slots</label>
              <div className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto">
                {availableSlots.map((s) => (
                  <button
                    key={s.time}
                    type="button"
                    disabled={!s.available}
                    onClick={() => setReschedTime(s.time)}
                    className={`py-1.5 text-xs font-mono rounded border ${
                      reschedTime === s.time
                        ? 'bg-teal-600 text-white border-teal-600'
                        : s.available
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-100 text-slate-400 line-through'
                    }`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-4 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!reschedTime}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg"
              >
                Confirm Reschedule
              </button>
            </div>
          </form>
        </div>
      )}

      {payingBill && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display font-bold text-lg text-slate-900">
              Simulated Payment — {payingBill.invoiceNumber}
            </h3>
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-lg">
              Demonstration only: This simulated checkout records a test payment without processing real money.
            </p>
            <p className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
              Total: ₹{payingBill.totalAmount}
            </p>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  checked={payMethod === 'simulated_upi'}
                  onChange={() => setPayMethod('simulated_upi')}
                />
                Simulated UPI Transfer
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  checked={payMethod === 'simulated_card'}
                  onChange={() => setPayMethod('simulated_card')}
                />
                Simulated Debit / Credit Card
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingBill(null)}
                className="px-4 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePaySimulated}
                className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg cursor-pointer"
              >
                Complete Simulated Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
};
