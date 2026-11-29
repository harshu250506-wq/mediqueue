import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Search,
  Stethoscope,
  Tv,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { Department, Doctor } from '../../types/mediqueue';
import { DoctorAvatar } from '../shared/DoctorAvatar';
import { DoctorStatusLabel } from '../shared/StatusBadge';
import { AppRoute } from '../layout/SiteLayout';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface NavProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
}

export const HomePage: React.FC<NavProps> = ({ onNavigate }) => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [boardStats, setBoardStats] = useState({
    inConsultation: 0,
    waiting: 0,
    completedToday: 0,
  });
  const [loading, setLoading] = useState(true);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [labImgFailed, setLabImgFailed] = useState(false);
  const [quickToken, setQuickToken] = useState('');

  useEffect(() => {
    Promise.all([
      apiRequest<Department[]>('/api/departments').then(setDepartments).catch(() => {}),
      apiRequest<Doctor[]>('/api/doctors').then(setDoctors).catch(() => {}),
      apiRequest<{ stats: typeof boardStats }>('/api/queue/board')
        .then((res) => setBoardStats(res.stats))
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, []);

  const onDutyCount = doctors.filter((d) => d.effectiveStatus !== 'off_duty').length;
  const featuredDoctors = [...doctors]
    .sort((a, b) => Number(Boolean(b.avatarUrl)) - Number(Boolean(a.avatarUrl)))
    .slice(0, 4);

  return (
    <div>
      {/* Hero Split Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium text-teal-700 tracking-wide">
                MediQueue Multispeciality Hospital · Outpatient &amp; Queue Network
              </p>
              <h1 className="text-4xl lg:text-5xl font-display font-bold tracking-tight text-slate-900 mt-3 text-balance">
                Zero-wait hospital visits with live, priority-guided digital tokens.
              </h1>
              <p className="text-base text-slate-600 mt-4 max-w-2xl leading-relaxed">
                Book specialist consultations online, receive an instant QR digital token, check in at reception or lobby kiosks, and track your real-time queue position from anywhere.
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-7">
                <button
                  type="button"
                  onClick={() => onNavigate('book')}
                  className="px-5 py-3 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  Book Online Appointment
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('board')}
                  className="px-5 py-3 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Tv className="w-4 h-4 text-sky-700" />
                  Live Display Board
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="px-5 py-3 text-sm font-medium text-sky-700 border border-sky-200 bg-sky-50 hover:bg-sky-100 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Role Portals &amp; Demo Sign In
                </button>
              </div>

              {/* Quick Token Tracker */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (quickToken.trim()) {
                    onNavigate('track', quickToken.trim());
                  }
                }}
                className="mt-7 flex flex-col sm:flex-row gap-2 max-w-lg"
              >
                <label htmlFor="hero-token-input" className="sr-only">
                  Enter Token Number or Appointment ID
                </label>
                <input
                  id="hero-token-input"
                  type="text"
                  value={quickToken}
                  onChange={(e) => setQuickToken(e.target.value)}
                  placeholder="Track token (e.g. C-003 or APT-2026-1001)"
                  className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  Track Position
                </button>
              </form>
            </div>

            <div className="lg:col-span-5">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hospital_hero_atrium_1795849372498.jpg"
                  alt="MediQueue Multispeciality Hospital sunlit reception atrium"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-72 lg:h-full object-cover rounded-2xl border border-slate-200"
                />
              ) : (
                <div className="w-full h-72 lg:h-full rounded-2xl border border-slate-200 bg-gradient-to-br from-teal-50 to-sky-50 flex flex-col items-center justify-center p-8 text-center">
                  <Stethoscope className="w-12 h-12 text-teal-600 mb-3" />
                  <p className="font-display font-semibold text-slate-900">
                    MediQueue Multispeciality Hospital
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* 4-Column Live Hospital Snapshot Strip below Hero */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-10 pt-8 border-t border-slate-100">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500">Doctors Currently On Duty</p>
              <p className="text-2xl font-mono font-bold text-slate-900 mt-1 tabular-nums">
                {onDutyCount} / {doctors.length || 12}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500">Active Consultations</p>
              <p className="text-2xl font-mono font-bold text-teal-700 mt-1 tabular-nums">
                {boardStats.inConsultation}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500">Patients in Live Queue</p>
              <p className="text-2xl font-mono font-bold text-sky-700 mt-1 tabular-nums">
                {boardStats.waiting}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500">Consultations Completed Today</p>
              <p className="text-2xl font-mono font-bold text-slate-900 mt-1 tabular-nums">
                {boardStats.completedToday}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Clinical Departments */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl lg:text-3xl font-display font-bold text-slate-900">
              Speciality Departments &amp; Live Queues
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Every department assigns prefixed priority tokens and real-time wait estimates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('departments')}
            className="text-sm font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
          >
            View all departments <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {loading && departments.length === 0
            ? Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="p-5 bg-white border border-slate-200 rounded-xl animate-pulse h-28" />
              ))
            : departments.slice(0, 8).map((dept) => (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => onNavigate('doctors', dept.id)}
                  className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-teal-300 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-teal-700">
                      Prefix {dept.code}-001
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {dept.waitingCount ?? 0} waiting
                    </span>
                  </div>
                  <h3 className="text-lg font-display font-semibold text-slate-900 mt-2">
                    {dept.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {dept.floor} <span aria-hidden="true">·</span> {dept.doctorCount ?? 0} specialists
                  </p>
                </button>
              ))}
        </div>
      </section>

      {/* Featured Specialists */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl lg:text-3xl font-display font-bold text-slate-900">
                Available Specialists
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Live duty availability synchronized with clinic schedules and active consultations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('doctors')}
              className="text-sm font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Browse full directory <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {featuredDoctors.map((doc) => (
              <div
                key={doc.id}
                className="p-5 bg-slate-50/60 border border-slate-200 rounded-xl flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <DoctorAvatar name={doc.fullName} avatarUrl={doc.avatarUrl} size="lg" />
                    <DoctorStatusLabel status={doc.effectiveStatus} />
                  </div>
                  <h3 className="text-base font-display font-bold text-slate-900 mt-4">
                    {doc.fullName}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {doc.departmentName} <span aria-hidden="true">·</span> {doc.qualification}
                  </p>
                  <p className="text-xs text-slate-500 mt-2 tabular-nums">
                    {doc.roomNumber} <span aria-hidden="true">·</span> ₹{doc.consultationFee} <span aria-hidden="true">·</span> {doc.waitingCount} in queue
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-5 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => onNavigate('doctor-detail', doc.id)}
                    className="flex-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('book', doc.id)}
                    className="flex-1 px-3 py-2 text-xs font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                  >
                    Book Slot
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Multi-Stage Patient Journey & Diagnostics */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            {!labImgFailed ? (
              <img
                src="/src/assets/images/hospital_diagnostics_lab_1795849373980.jpg"
                alt="MediQueue outpatient diagnostics and consultation corridor"
                referrerPolicy="no-referrer"
                onError={() => setLabImgFailed(true)}
                className="w-full aspect-[4/3] object-cover rounded-2xl border border-slate-200"
              />
            ) : (
              <div className="w-full aspect-[4/3] rounded-2xl border border-slate-200 bg-slate-100 flex items-center justify-center">
                <Users className="w-10 h-10 text-teal-600" />
              </div>
            )}
          </div>
          <div className="lg:col-span-7">
            <h2 className="text-2xl lg:text-3xl font-display font-bold text-slate-900">
              End-to-End Multi-Stage Patient Journey
            </h2>
            <p className="text-sm text-slate-600 mt-2 max-w-2xl">
              From online registration and priority-aware token allocation to digital prescriptions, laboratory routing, and PDF invoices — all synchronized in real time.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
              {[
                ['01. Priority Queue Engine', 'Emergency, senior citizens, maternity, and accessibility patients are triaged safely with anti-starvation aging.'],
                ['02. QR Check-In & Kiosk', 'Scan your appointment QR code at reception or lobby kiosks for instant arrival confirmation.'],
                ['03. Connected Care Stages', 'Track Registration, Consultation, Laboratory, Billing, and Pharmacy stages from one screen.'],
                ['04. Instant PDF Records', 'Download digital prescriptions, lab reports, and itemized tax invoices anytime.'],
              ].map(([title, desc]) => (
                <div key={title} className="p-4 bg-white border border-slate-200 rounded-xl">
                  <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export const AboutPage: React.FC<NavProps> = ({ onNavigate }) => (
  <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
    <div>
      <p className="text-xs font-medium text-teal-700">About MediQueue Multispeciality Hospital</p>
      <h1 className="text-3xl lg:text-4xl font-display font-bold text-slate-900 mt-2">
        Hospital operations engineered around patient dignity and clinical clarity.
      </h1>
      <p className="text-base text-slate-600 mt-4 leading-relaxed">
        MediQueue Multispeciality Hospital integrates outpatient booking, dynamic priority queuing, electronic medical records, and transparent billing into one unified clinical platform.
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
      {[
        ['8 Clinical Wings', 'Cardiology, Orthopedics, General Medicine, Pediatrics, Dermatology, Neurology, Gynecology, and ENT.'],
        ['Priority-Aware Triage', 'Genuine medical emergencies never wait behind routine appointments, while aging prevents indefinite delays.'],
        ['Zero-PII Public Screens', 'Lobby display boards announce token numbers and consultation rooms without exposing patient names or clinical notes.'],
      ].map(([title, body]) => (
        <div key={title} className="p-6 bg-white border border-slate-200 rounded-xl">
          <h2 className="font-display font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{body}</p>
        </div>
      ))}
    </div>

    <div className="p-6 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="text-lg font-display font-bold text-slate-900">Ready to schedule a visit?</h2>
        <p className="text-sm text-slate-600 mt-0.5">Browse on-duty specialists and receive your digital token immediately.</p>
      </div>
      <button
        type="button"
        onClick={() => onNavigate('book')}
        className="px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
      >
        Book Appointment
      </button>
    </div>
  </div>
);

export const DepartmentsPage: React.FC<NavProps> = ({ onNavigate }) => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<Department[]>('/api/departments')
      .then(setDepartments)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold text-slate-900">Hospital Departments</h1>
        <p className="text-sm text-slate-600 mt-1">
          Select a department to view specialists, duty hours, and live queue counts.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {departments.map((d) => (
            <div
              key={d.id}
              className="p-6 bg-white border border-slate-200 rounded-xl flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono font-semibold text-teal-700">Token {d.code}-xxx</span>
                  <span className="tabular-nums">{d.waitingCount ?? 0} waiting</span>
                </div>
                <h2 className="text-lg font-display font-bold text-slate-900 mt-2">{d.name}</h2>
                <p className="text-xs text-slate-500 mt-1">{d.floor}</p>
                <p className="text-sm text-slate-600 mt-3 leading-relaxed">{d.description}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('doctors', d.id)}
                className="mt-5 w-full py-2 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
              >
                View {d.doctorCount ?? 0} Doctors
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const FindDoctorsPage: React.FC<
  NavProps & { initialDepartmentId?: number | null }
> = ({ onNavigate, initialDepartmentId }) => {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [deptId, setDeptId] = useState<string>(initialDepartmentId ? String(initialDepartmentId) : 'all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (initialDepartmentId) setDeptId(String(initialDepartmentId));
  }, [initialDepartmentId]);

  useEffect(() => {
    Promise.all([
      apiRequest<Doctor[]>('/api/doctors'),
      apiRequest<Department[]>('/api/departments'),
    ])
      .then(([docs, depts]) => {
        setDoctors(docs);
        setDepartments(depts);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = doctors.filter((doc) => {
    if (deptId !== 'all' && doc.departmentId !== Number(deptId)) return false;
    if (statusFilter !== 'all' && doc.effectiveStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        doc.fullName.toLowerCase().includes(q) ||
        doc.specialization.toLowerCase().includes(q) ||
        doc.departmentName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-display font-bold text-slate-900">Find a Doctor</h1>
          <p className="text-sm text-slate-600 mt-1">
            Search specialists by department, clinical focus, and real-time duty status.
          </p>
        </div>
      </div>

      <div className="p-4 bg-white border border-slate-200 rounded-xl mb-8 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doctor name, specialization, or department..."
            aria-label="Search doctors"
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <select
          value={deptId}
          onChange={(e) => setDeptId(e.target.value)}
          aria-label="Filter by department"
          className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by availability"
          className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="all">All Statuses</option>
          <option value="available">Available</option>
          <option value="busy">Busy</option>
          <option value="on_break">On Break</option>
          <option value="emergency">Emergency</option>
          <option value="off_duty">Off Duty</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-56 rounded-xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-white border border-slate-200 rounded-xl">
          <p className="text-slate-900 font-semibold">No doctors match your filters</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setDeptId('all');
              setStatusFilter('all');
            }}
            className="mt-3 px-4 py-2 text-xs font-medium text-teal-700 bg-teal-50 rounded-lg cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              className="p-5 bg-white border border-slate-200 rounded-xl flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start gap-4">
                  <DoctorAvatar name={doc.fullName} avatarUrl={doc.avatarUrl} size="lg" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-display font-bold text-slate-900 truncate">
                        {doc.fullName}
                      </h2>
                      <DoctorStatusLabel status={doc.effectiveStatus} />
                    </div>
                    <p className="text-xs text-teal-700 font-medium mt-0.5">{doc.specialization}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {doc.departmentName} <span aria-hidden="true">·</span> {doc.qualification}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block">Experience</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {doc.experienceYears} yrs
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Consult Fee</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      ₹{doc.consultationFee}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Location</span>
                    <span className="font-semibold text-slate-900">{doc.roomNumber}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onNavigate('doctor-detail', doc.id)}
                  className="flex-1 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Schedule &amp; Details
                </button>
                <button
                  type="button"
                  disabled={doc.effectiveStatus === 'off_duty'}
                  onClick={() => onNavigate('book', doc.id)}
                  className="flex-1 py-2 text-xs font-medium text-white bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {doc.effectiveStatus === 'off_duty' ? 'Off Duty' : 'Book Appointment'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const DoctorDetailsPage: React.FC<NavProps & { doctorId: number }> = ({
  doctorId,
  onNavigate,
}) => {
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [slots, setSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    apiRequest<Doctor[]>('/api/doctors').then((docs) => {
      const found = docs.find((d) => d.id === doctorId) || docs[0] || null;
      setDoctor(found);
      if (found) {
        apiRequest<{ slots: Array<{ time: string; available: boolean }> }>(
          `/api/doctors/${found.id}/slots?date=${today}`
        )
          .then((res) => setSlots(res.slots))
          .catch(() => {});
      }
    });
  }, [doctorId, today]);

  if (!doctor) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center text-slate-500">
        Loading specialist profile...
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('doctors')}
        className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        ← Back to Find a Doctor
      </button>

      <div className="p-6 sm:p-8 bg-white border border-slate-200 rounded-2xl">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
          <div className="flex items-start gap-5">
            <DoctorAvatar name={doctor.fullName} avatarUrl={doctor.avatarUrl} size="xl" />
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-display font-bold text-slate-900">{doctor.fullName}</h1>
                <DoctorStatusLabel status={doctor.effectiveStatus} />
              </div>
              <p className="text-sm font-medium text-teal-700 mt-1">{doctor.specialization}</p>
              <p className="text-sm text-slate-600 mt-1">
                {doctor.qualification} <span aria-hidden="true">·</span> {doctor.departmentName} ({doctor.floor})
              </p>
              <p className="text-sm text-slate-600 mt-3 max-w-2xl leading-relaxed">{doctor.bio}</p>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="text-xs text-slate-500">Consultation Fee</p>
            <p className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
              ₹{doctor.consultationFee}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {doctor.roomNumber} <span aria-hidden="true">·</span> {doctor.experienceYears} yrs exp
            </p>
            <button
              type="button"
              onClick={() => onNavigate('book', doctor.id)}
              className="mt-4 px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer whitespace-nowrap"
            >
              Book Appointment
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8 pt-6 border-t border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              Weekly Duty &amp; Break Timings
            </h2>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
              {doctor.schedules.map((s) => (
                <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between bg-slate-50/50">
                  <span className="font-medium text-slate-900">{DAY_NAMES[s.dayOfWeek]}</span>
                  <span className="font-mono text-slate-700 tabular-nums">
                    {s.startTime} – {s.endTime}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    Break {s.breakStart}–{s.breakEnd}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-600" />
              Today&apos;s Available Slots ({today})
            </h2>
            <div className="flex flex-wrap gap-2">
              {slots.slice(0, 18).map((slot) => (
                <button
                  key={slot.time}
                  type="button"
                  disabled={!slot.available}
                  onClick={() => onNavigate('book', doctor.id)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-lg border tabular-nums ${
                    slot.available
                      ? 'bg-white border-teal-200 text-teal-800 hover:bg-teal-50 cursor-pointer'
                      : 'bg-slate-100 border-slate-200 text-slate-400 line-through cursor-not-allowed'
                  }`}
                >
                  {slot.time}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, subject, message }),
      });
      setStatusMsg({ ok: true, text: res.message });
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
      <div className="md:col-span-5 space-y-5">
        <h1 className="text-3xl font-display font-bold text-slate-900">Contact Us</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Reach our central helpdesk for outpatient scheduling assistance, medical records inquiries, or emergency coordination.
        </p>
        <div className="space-y-3 text-sm text-slate-700 pt-2">
          <p className="flex items-center gap-2.5">
            <MapPin className="w-4 h-4 text-teal-600 shrink-0" />
            120 HealthTech Avenue, Indiranagar, Bengaluru 560038
          </p>
          <p className="flex items-center gap-2.5">
            <Phone className="w-4 h-4 text-teal-600 shrink-0" />
            <span className="font-mono">+91 80 4400 9000</span> (24/7 Emergency Desk)
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="md:col-span-7 p-6 bg-white border border-slate-200 rounded-2xl space-y-4"
      >
        <h2 className="text-lg font-display font-bold text-slate-900">Send a Message</h2>
        {statusMsg && (
          <div
            className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
              statusMsg.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            {statusMsg.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="contact-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
          <div>
            <label htmlFor="contact-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email Address
            </label>
            <input
              id="contact-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>
        <div>
          <label htmlFor="contact-subject" className="block text-xs font-medium text-slate-700 mb-1">
            Subject
          </label>
          <input
            id="contact-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Appointment inquiry, medical records, billing..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <div>
          <label htmlFor="contact-message" className="block text-xs font-medium text-slate-700 mb-1">
            Message
          </label>
          <textarea
            id="contact-message"
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
        >
          {submitting ? 'Sending...' : 'Submit Inquiry'}
        </button>
      </form>
    </div>
  );
};
