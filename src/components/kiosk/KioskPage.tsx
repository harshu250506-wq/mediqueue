import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, Printer, QrCode, Ticket } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { generateQrDataUrl, generateTokenSlipPDF } from '../../lib/pdfGenerator';
import { Department, Doctor } from '../../types/mediqueue';
import { AppRoute } from '../layout/SiteLayout';

interface KioskPageProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
}

interface KioskResult {
  tokenNumber: string;
  appointmentCode: string;
  qrToken: string;
  doctorName: string;
  roomNumber: string;
  departmentName: string;
  priorityLabel: string;
  estimatedWaitLabel?: string;
}

export const KioskPage: React.FC<KioskPageProps> = ({ onNavigate }) => {
  const [mode, setMode] = useState<'checkin' | 'walkin'>('checkin');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  // Check-in state
  const [checkinRef, setCheckinRef] = useState('');

  // Walk-in state
  const [deptId, setDeptId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [hasPatientId, setHasPatientId] = useState(false);
  const [patientCode, setPatientCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [priorityCategory, setPriorityCategory] = useState('standard');
  const [isEmergency, setIsEmergency] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<KioskResult | null>(null);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    Promise.all([
      apiRequest<Department[]>('/api/departments'),
      apiRequest<Doctor[]>('/api/doctors'),
    ]).then(([depts, docs]) => {
      setDepartments(depts);
      setDoctors(docs);
      if (depts[0]) setDeptId(String(depts[0].id));
    });
  }, []);

  const showResultSlip = async (res: KioskResult) => {
    setResult(res);
    const url = await generateQrDataUrl(res.qrToken || res.appointmentCode || res.tokenNumber);
    setQrUrl(url);
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<KioskResult>('/api/appointments/checkin', {
        method: 'POST',
        body: JSON.stringify({ appointmentCode: checkinRef.trim(), qrToken: checkinRef.trim() }),
      });
      await showResultSlip({
        ...res,
        qrToken: res.qrToken || checkinRef.trim(),
        priorityLabel: 'Checked-In Appointment',
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<KioskResult>('/api/queue/walkin', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: Number(deptId),
          doctorId: doctorId ? Number(doctorId) : undefined,
          patientCode: hasPatientId ? patientCode.trim() : undefined,
          fullName: hasPatientId ? undefined : fullName.trim(),
          phone: hasPatientId ? undefined : phone.trim(),
          priorityCategory,
          isEmergency,
        }),
      });
      await showResultSlip(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const deptDoctors = doctors.filter(
    (d) => (!deptId || d.departmentId === Number(deptId)) && d.effectiveStatus !== 'off_duty'
  );

  return (
    <div className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl p-5 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              aria-label="Exit Kiosk"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900">
                MediQueue Self-Service Kiosk
              </h1>
              <p className="text-xs text-slate-500">Touch-ready Check-In &amp; Walk-In Token Terminal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('board')}
            className="px-4 py-2.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-xl cursor-pointer"
          >
            View Display Board
          </button>
        </div>

        {result ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-lg mx-auto">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-2xl font-display font-bold text-slate-900 mt-3">
              Token Issued
            </h2>
            <p className="text-6xl font-mono font-bold text-teal-700 my-4 tabular-nums">
              {result.tokenNumber}
            </p>
            <p className="text-sm font-medium text-slate-700">
              {result.departmentName} · {result.priorityLabel}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {result.doctorName} · {result.roomNumber}
            </p>
            {qrUrl && (
              <div className="my-5 inline-flex flex-col items-center p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <img src={qrUrl} alt="Kiosk Token QR" className="w-40 h-40" />
                <span className="text-xs font-mono text-slate-500 mt-1">{result.appointmentCode}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 mt-4 no-print">
              <button
                type="button"
                onClick={() =>
                  generateTokenSlipPDF({
                    tokenNumber: result.tokenNumber,
                    appointmentCode: result.appointmentCode,
                    departmentName: result.departmentName,
                    doctorName: result.doctorName,
                    roomNumber: result.roomNumber,
                    priorityLabel: result.priorityLabel,
                    qrValue: result.qrToken,
                  })
                }
                className="py-3 px-4 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="py-3 px-4 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Slip
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setCheckinRef('');
                setFullName('');
                setPhone('');
              }}
              className="mt-4 w-full py-3 text-sm font-medium text-sky-700 hover:bg-sky-50 rounded-xl cursor-pointer no-print"
            >
              Start Next Patient
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode('checkin');
                  setError('');
                }}
                className={`p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                  mode === 'checkin'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <QrCode className="w-6 h-6 mb-2" />
                <p className="font-display font-bold text-lg">Appointment Check-In</p>
                <p className={`text-xs mt-1 ${mode === 'checkin' ? 'text-teal-100' : 'text-slate-500'}`}>
                  Enter Appointment ID or scan QR reference
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('walkin');
                  setError('');
                }}
                className={`p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                  mode === 'walkin'
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Ticket className="w-6 h-6 mb-2" />
                <p className="font-display font-bold text-lg">Generate Walk-In Token</p>
                <p className={`text-xs mt-1 ${mode === 'walkin' ? 'text-sky-100' : 'text-slate-500'}`}>
                  Quick OPD registration &amp; priority token
                </p>
              </button>
            </div>

            {error && (
              <div className="p-4 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl">
                {error}
              </div>
            )}

            {mode === 'checkin' ? (
              <form onSubmit={handleCheckIn} className="space-y-4">
                <div>
                  <label htmlFor="kiosk-ref" className="block text-sm font-medium text-slate-700 mb-2">
                    Appointment ID or QR Code Reference
                  </label>
                  <input
                    id="kiosk-ref"
                    required
                    value={checkinRef}
                    onChange={(e) => setCheckinRef(e.target.value)}
                    placeholder="e.g. APT-2026-1007 or MQ-REF-1007-ORTHO"
                    className="w-full px-4 py-4 text-base font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-4 text-base font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer"
                >
                  {submitting ? 'Checking In...' : 'Confirm Check-In & Print Token'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleWalkIn} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="kiosk-dept" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Select Department
                    </label>
                    <select
                      id="kiosk-dept"
                      value={deptId}
                      onChange={(e) => {
                        setDeptId(e.target.value);
                        setDoctorId('');
                      }}
                      className="w-full px-4 py-3 text-base border border-slate-300 rounded-xl bg-white"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.floor})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="kiosk-doc" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Doctor (Optional)
                    </label>
                    <select
                      id="kiosk-doc"
                      value={doctorId}
                      onChange={(e) => setDoctorId(e.target.value)}
                      className="w-full px-4 py-3 text-base border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="">First Available Specialist</option>
                      {deptDoctors.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.fullName} ({doc.roomNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setHasPatientId(false)}
                    className={`px-4 py-2 text-sm font-medium rounded-lg border cursor-pointer ${
                      !hasPatientId ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    New Walk-In Patient
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasPatientId(true)}
                    className={`px-4 py-2 text-sm font-medium rounded-lg border cursor-pointer ${
                      hasPatientId ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Existing Patient ID
                  </button>
                </div>

                {hasPatientId ? (
                  <div>
                    <label htmlFor="kiosk-pid" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Patient ID
                    </label>
                    <input
                      id="kiosk-pid"
                      required
                      value={patientCode}
                      onChange={(e) => setPatientCode(e.target.value)}
                      placeholder="e.g. MQ-P-1001"
                      className="w-full px-4 py-3 text-base font-mono border border-slate-300 rounded-xl"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="kiosk-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Patient Full Name
                      </label>
                      <input
                        id="kiosk-name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-4 py-3 text-base border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label htmlFor="kiosk-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Mobile Number
                      </label>
                      <input
                        id="kiosk-phone"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-4 py-3 text-base border border-slate-300 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div>
                    <label htmlFor="kiosk-prio" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Priority Category
                    </label>
                    <select
                      id="kiosk-prio"
                      value={priorityCategory}
                      onChange={(e) => setPriorityCategory(e.target.value)}
                      className="w-full px-4 py-3 text-base border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="standard">Standard Walk-In</option>
                      <option value="senior">Senior Citizen (60+)</option>
                      <option value="pregnant">Maternity / Pregnant</option>
                      <option value="disabled">Accessibility Priority</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-3 p-4 rounded-xl border border-rose-200 bg-rose-50 cursor-pointer mt-4 sm:mt-6">
                    <input
                      type="checkbox"
                      checked={isEmergency}
                      onChange={(e) => setIsEmergency(e.target.checked)}
                      className="w-5 h-5 accent-rose-600"
                    />
                    <span className="text-sm font-semibold text-rose-900">
                      Urgent Medical Emergency Triage
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-4 text-base font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-xl cursor-pointer"
                >
                  {submitting ? 'Generating Token...' : 'Issue Walk-In Queue Token'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
