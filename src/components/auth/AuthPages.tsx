import React, { useState } from 'react';
import { Lock, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppRoute } from '../layout/SiteLayout';

interface AuthPagesProps {
  onNavigate: (route: AppRoute) => void;
}

const DEMO_ACCOUNTS = [
  {
    role: 'Patient',
    name: 'Aarav Kulkarni',
    email: 'patient@mediqueue.demo',
    dashboard: 'patient-dashboard' as AppRoute,
  },
  {
    role: 'Doctor',
    name: 'Dr. Raj Sharma',
    email: 'sharma.cardio@mediqueue.demo',
    dashboard: 'doctor-dashboard' as AppRoute,
  },
  {
    role: 'Receptionist',
    name: 'Priya Menon',
    email: 'reception@mediqueue.demo',
    dashboard: 'receptionist-dashboard' as AppRoute,
  },
  {
    role: 'Admin',
    name: 'Dr. Ananya Deshmukh',
    email: 'admin@mediqueue.demo',
    dashboard: 'admin-dashboard' as AppRoute,
  },
];

export const LoginPage: React.FC<AuthPagesProps> = ({ onNavigate }) => {
  const { loginWithCredentials, loginWithGoogle, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const routeForRole = (role: string): AppRoute => {
    if (role === 'admin') return 'admin-dashboard';
    if (role === 'doctor') return 'doctor-dashboard';
    if (role === 'receptionist') return 'receptionist-dashboard';
    return 'patient-dashboard';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const user = await loginWithCredentials(email, password);
      onNavigate(routeForRole(user.role));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDemoLogin = async (demoEmail: string) => {
    setError('');
    try {
      const user = await loginWithCredentials(demoEmail, 'MediQueue@2026');
      onNavigate(routeForRole(user.role));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleGoogle = async () => {
    setError('');
    try {
      const user = await loginWithGoogle();
      onNavigate(routeForRole(user.role));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-6 p-6 sm:p-8 bg-white border border-slate-200 rounded-2xl">
        <div className="flex items-center gap-2 text-teal-700 text-xs font-medium">
          <Lock className="w-4 h-4" />
          MediQueue Role-Based Portal
        </div>
        <h1 className="text-2xl font-display font-bold text-slate-900 mt-2">
          Sign in to MediQueue
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Access your patient portal, doctor consultation desk, reception queue, or hospital admin console.
        </p>

        {error && (
          <div className="mt-4 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors cursor-pointer"
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            className="w-full py-2.5 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Continue with Google (Firebase Auth)
          </button>
          <p className="text-xs text-slate-600 text-center">
            New patient?{' '}
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="text-teal-700 font-semibold hover:underline cursor-pointer"
            >
              Create Patient Account
            </button>
          </p>
        </div>
      </div>

      {/* Fictional Demo Credentials Panel */}
      <div className="lg:col-span-6 p-6 sm:p-8 bg-white border border-slate-200 rounded-2xl flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2 text-sky-700 text-xs font-medium">
            <UserCheck className="w-4 h-4" />
            Demonstration Mode (Fictional Accounts)
          </div>
          <h2 className="text-xl font-display font-bold text-slate-900 mt-2">
            Quick Role Demo Sign-In
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Inspect each of the 4 role dashboards immediately. All demo profiles use password{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              MediQueue@2026
            </code>
            .
          </p>

          <div className="mt-5 space-y-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <div
                key={acc.email}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {acc.role} — {acc.name}
                  </p>
                  <p className="text-xs font-mono text-slate-500 truncate mt-0.5">{acc.email}</p>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(acc.email)}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In as {acc.role}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC<AuthPagesProps> = ({ onNavigate }) => {
  const { registerPatient, loading } = useAuth();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    dateOfBirth: '',
    gender: 'Male',
    bloodGroup: 'O+',
    priorityCategory: 'standard',
    allergies: '',
    address: '',
  });
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await registerPatient(form);
      onNavigate('patient-dashboard');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
      <div className="p-6 sm:p-8 bg-white border border-slate-200 rounded-2xl">
        <h1 className="text-2xl font-display font-bold text-slate-900">
          Patient Registration
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Create your digital MediQueue health card to book appointments and track tokens live.
        </p>

        {error && (
          <div className="mt-4 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="reg-name"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                id="reg-phone"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91-98000-00000"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password (min 6 chars)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-dob" className="block text-xs font-medium text-slate-700 mb-1">
                Date of Birth
              </label>
              <input
                id="reg-dob"
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reg-gender" className="block text-xs font-medium text-slate-700 mb-1">
                Gender
              </label>
              <select
                id="reg-gender"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="reg-blood" className="block text-xs font-medium text-slate-700 mb-1">
                Blood Group
              </label>
              <select
                id="reg-blood"
                value={form.bloodGroup}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="reg-prio" className="block text-xs font-medium text-slate-700 mb-1">
                Queue Eligibility Category
              </label>
              <select
                id="reg-prio"
                value={form.priorityCategory}
                onChange={(e) => setForm({ ...form, priorityCategory: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="standard">Standard</option>
                <option value="senior">Senior Citizen (60+)</option>
                <option value="pregnant">Maternity / Pregnant</option>
                <option value="disabled">Person with Disability</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="reg-allergies" className="block text-xs font-medium text-slate-700 mb-1">
              Known Allergies (optional)
            </label>
            <input
              id="reg-allergies"
              value={form.allergies}
              onChange={(e) => setForm({ ...form, allergies: e.target.value })}
              placeholder="e.g. Penicillin, Peanuts, None"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer"
          >
            {loading ? 'Creating Account...' : 'Complete Patient Registration'}
          </button>
          <p className="text-xs text-slate-600 text-center">
            Already registered?{' '}
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-teal-700 font-semibold hover:underline cursor-pointer"
            >
              Sign In
            </button>
          </p>
        </form>
      </div>
    </div>
  );
};
