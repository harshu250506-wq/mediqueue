import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Radio, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { generateQrDataUrl, generateTokenSlipPDF } from '../../lib/pdfGenerator';
import { AppointmentItem, Department, Doctor } from '../../types/mediqueue';
import { DoctorAvatar } from '../shared/DoctorAvatar';
import { DoctorStatusLabel } from '../shared/StatusBadge';
import { AppRoute } from '../layout/SiteLayout';

interface BookAppointmentPageProps {
  preselectedDoctorId?: number | null;
  onNavigate: (route: AppRoute, param?: string | number) => void;
}

export const BookAppointmentPage: React.FC<BookAppointmentPageProps> = ({
  preselectedDoctorId,
  onNavigate,
}) => {
  const { user, patient, token, loginWithCredentials } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    preselectedDoctorId ? String(preselectedDoctorId) : ''
  );
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [slotReasonMsg, setSlotReasonMsg] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [priorityCategory, setPriorityCategory] = useState<string>(
    patient?.priorityCategory || 'standard'
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>('');
  const [confirmation, setConfirmation] = useState<AppointmentItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    Promise.all([
      apiRequest<Department[]>('/api/departments'),
      apiRequest<Doctor[]>('/api/doctors'),
    ]).then(([depts, docs]) => {
      setDepartments(depts);
      setDoctors(docs);
      if (preselectedDoctorId) {
        const doc = docs.find((d) => d.id === preselectedDoctorId);
        if (doc) {
          setSelectedDeptId(String(doc.departmentId));
          setSelectedDoctorId(String(doc.id));
        }
      } else if (depts[0]) {
        setSelectedDeptId(String(depts[0].id));
      }
    });
  }, [preselectedDoctorId]);

  useEffect(() => {
    if (patient?.priorityCategory) {
      setPriorityCategory(patient.priorityCategory);
    }
  }, [patient]);

  useEffect(() => {
    if (!selectedDoctorId || !date) {
      setSlots([]);
      return;
    }
    setSelectedTime('');
    setSlotReasonMsg('');
    apiRequest<{ slots: Array<{ time: string; available: boolean }>; reason?: string }>(
      `/api/doctors/${selectedDoctorId}/slots?date=${date}`
    )
      .then((res) => {
        setSlots(res.slots);
        if (res.reason) setSlotReasonMsg(res.reason);
      })
      .catch(() => setSlots([]));
  }, [selectedDoctorId, date]);

  const deptDoctors = doctors.filter((d) =>
    selectedDeptId ? d.departmentId === Number(selectedDeptId) : true
  );
  const activeDoctor = doctors.find((d) => d.id === Number(selectedDoctorId)) || null;

  const handleQuickDemoPatientLogin = async () => {
    setError('');
    try {
      await loginWithCredentials('patient@mediqueue.demo', 'MediQueue@2026');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!user || !token) {
      setError('Please sign in as a patient before confirming your booking.');
      return;
    }
    if (!selectedDoctorId || !selectedTime || !reason.trim()) {
      setError('Please select a doctor, an available time slot, and enter your consultation reason.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ appointment: AppointmentItem }>(
        '/api/appointments',
        {
          method: 'POST',
          body: JSON.stringify({
            doctorId: Number(selectedDoctorId),
            appointmentDate: date,
            appointmentTime: selectedTime,
            reason: reason.trim(),
            priorityCategory,
          }),
        },
        token
      );
      setConfirmation(res.appointment);
      const qr = await generateQrDataUrl(res.appointment.qrToken);
      setQrDataUrl(qr);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="p-6 sm:p-8 bg-white border border-slate-200 rounded-2xl text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-display font-bold text-slate-900 mt-4">
            Appointment Confirmed
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Your digital token and check-in QR code have been issued automatically.
          </p>

          <div className="my-6 p-5 bg-slate-50 border border-slate-200 rounded-xl">
            <p className="text-xs text-slate-500">Digital Queue Token</p>
            <p className="text-5xl font-mono font-bold text-teal-700 mt-1 tabular-nums">
              {confirmation.tokenNumber}
            </p>
            <p className="text-xs text-slate-600 mt-2">
              {confirmation.departmentName} <span aria-hidden="true">·</span> {confirmation.priorityLabel}
            </p>
            {qrDataUrl && (
              <div className="mt-4 inline-flex flex-col items-center bg-white p-3 border border-slate-200 rounded-lg">
                <img src={qrDataUrl} alt="Appointment Check-In QR" className="w-36 h-36" />
                <span className="text-xs font-mono text-slate-500 mt-1">{confirmation.qrToken}</span>
              </div>
            )}
          </div>

          <dl className="text-left text-sm space-y-2 border-t border-slate-100 pt-4">
            <div className="flex justify-between">
              <dt className="text-slate-500">Appointment ID</dt>
              <dd className="font-mono font-semibold text-slate-900">{confirmation.appointmentCode}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Patient</dt>
              <dd className="font-medium text-slate-900">{confirmation.patientName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Doctor &amp; Room</dt>
              <dd className="font-medium text-slate-900">
                {confirmation.doctorName} ({confirmation.roomNumber})
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Date &amp; Time</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {confirmation.appointmentDate} · {confirmation.appointmentTime}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={() =>
                generateTokenSlipPDF({
                  tokenNumber: confirmation.tokenNumber || '',
                  appointmentCode: confirmation.appointmentCode,
                  departmentName: confirmation.departmentName,
                  doctorName: confirmation.doctorName,
                  roomNumber: confirmation.roomNumber,
                  priorityLabel: confirmation.priorityLabel || 'Confirmed Appointment',
                  appointmentDate: confirmation.appointmentDate,
                  appointmentTime: confirmation.appointmentTime,
                  qrValue: confirmation.qrToken,
                })
              }
              className="px-4 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer"
            >
              Download Confirmation PDF
            </button>
            <button
              type="button"
              onClick={() => onNavigate('track', confirmation.tokenNumber || confirmation.appointmentCode)}
              className="px-4 py-2.5 text-sm font-medium text-sky-700 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              Track Live Queue
            </button>
            <button
              type="button"
              onClick={() => onNavigate('patient-dashboard')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
            >
              Go to Patient Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold text-slate-900">Book an Appointment</h1>
        <p className="text-sm text-slate-600 mt-1">
          Select a department, choose an available doctor and time slot, and receive an instant QR token.
        </p>
      </div>

      {!user && (
        <div className="mb-6 p-4 bg-sky-50 border border-sky-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-sky-700 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Sign in to confirm your booking</p>
              <p className="text-xs text-slate-600">
                Use your patient account, register in seconds, or sign in with the demo patient profile.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickDemoPatientLogin}
              className="px-3.5 py-2 text-xs font-medium text-white bg-sky-700 hover:bg-sky-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Demo Patient Sign In
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Register
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleConfirm} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Step 1 & 2: Department & Doctor */}
          <div className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
            <h2 className="text-base font-display font-bold text-slate-900">
              1. Department &amp; Specialist
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="book-dept" className="block text-xs font-medium text-slate-700 mb-1">
                  Department
                </label>
                <select
                  id="book-dept"
                  value={selectedDeptId}
                  onChange={(e) => {
                    setSelectedDeptId(e.target.value);
                    setSelectedDoctorId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.floor})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="book-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Appointment Date
                </label>
                <input
                  id="book-date"
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {deptDoctors.map((doc) => {
                const isSelected = Number(selectedDoctorId) === doc.id;
                const isOffDuty = doc.effectiveStatus === 'off_duty';
                return (
                  <button
                    key={doc.id}
                    type="button"
                    disabled={isOffDuty}
                    onClick={() => setSelectedDoctorId(String(doc.id))}
                    className={`p-3.5 text-left rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/60 ring-1 ring-teal-600'
                        : isOffDuty
                          ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                          : 'border-slate-200 bg-white hover:border-teal-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <DoctorAvatar name={doc.fullName} avatarUrl={doc.avatarUrl} size="sm" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {doc.fullName}
                          </span>
                          <DoctorStatusLabel status={doc.effectiveStatus} />
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{doc.specialization}</p>
                        <p className="text-xs text-slate-700 font-mono mt-1 tabular-nums">
                          ₹{doc.consultationFee} · {doc.roomNumber}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Time Slot Picker */}
          <div className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-600" />
                2. Available Time Slots
              </h2>
              {selectedDoctorId && (
                <span className="text-xs text-slate-500 tabular-nums">
                  {slots.filter((s) => s.available).length} slots open
                </span>
              )}
            </div>

            {!selectedDoctorId ? (
              <p className="text-sm text-slate-500">Select a specialist above to load available slots.</p>
            ) : slotReasonMsg ? (
              <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 p-3.5 rounded-lg flex flex-wrap items-center justify-between gap-3">
                <span>{slotReasonMsg}</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = new Date(date);
                    next.setDate(next.getDate() + 1);
                    setDate(next.toISOString().slice(0, 10));
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer"
                >
                  Check Next Day
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setSelectedTime(slot.time)}
                    className={`py-2 px-3 text-xs font-mono font-medium rounded-lg border tabular-nums transition-colors ${
                      selectedTime === slot.time
                        ? 'bg-teal-600 text-white border-teal-600'
                        : slot.available
                          ? 'bg-white text-slate-800 border-slate-200 hover:border-teal-400 cursor-pointer'
                          : 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                    }`}
                  >
                    {slot.time}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Step 4: Reason & Priority */}
          <div className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
            <h2 className="text-base font-display font-bold text-slate-900">
              3. Consultation Details
            </h2>
            <div>
              <label htmlFor="book-priority" className="block text-xs font-medium text-slate-700 mb-1">
                Priority Category
              </label>
              <select
                id="book-priority"
                value={priorityCategory}
                onChange={(e) => setPriorityCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="standard">Standard Appointment</option>
                <option value="senior">Senior Citizen (60+ Priority)</option>
                <option value="pregnant">Maternity / Prenatal Priority</option>
                <option value="disabled">Accessibility Priority</option>
              </select>
            </div>
            <div>
              <label htmlFor="book-reason" className="block text-xs font-medium text-slate-700 mb-1">
                Reason for Consultation / Symptoms
              </label>
              <textarea
                id="book-reason"
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe symptoms, follow-up need, or checkup purpose..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>
        </div>

        {/* Summary Card */}
        <div className="lg:col-span-4">
          <div className="p-6 bg-white border border-slate-200 rounded-2xl sticky top-24 space-y-4">
            <h2 className="text-base font-display font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              Booking Summary
            </h2>

            {error && (
              <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                {error}
              </div>
            )}

            <dl className="space-y-2.5 text-sm border-y border-slate-100 py-4">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Doctor</dt>
                <dd className="font-medium text-slate-900 text-right">
                  {activeDoctor?.fullName || 'Not selected'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Department</dt>
                <dd className="text-slate-900">{activeDoctor?.departmentName || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Date</dt>
                <dd className="font-mono text-slate-900 tabular-nums">{date}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Time Slot</dt>
                <dd className="font-mono font-semibold text-teal-700 tabular-nums">
                  {selectedTime || 'Select slot'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Consultation Fee</dt>
                <dd className="font-mono font-bold text-slate-900 tabular-nums">
                  {activeDoctor ? `₹${activeDoctor.consultationFee}` : '—'}
                </dd>
              </div>
            </dl>

            <button
              type="submit"
              disabled={submitting || !user || !selectedDoctorId || !selectedTime}
              className="w-full py-3 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
            >
              {submitting ? 'Confirming & Issuing Token...' : 'Confirm & Generate Digital Token'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
