import React, { useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export type AppRoute =
  | 'home'
  | 'about'
  | 'departments'
  | 'doctors'
  | 'doctor-detail'
  | 'book'
  | 'login'
  | 'register'
  | 'track'
  | 'board'
  | 'kiosk'
  | 'contact'
  | 'patient-dashboard'
  | 'doctor-dashboard'
  | 'receptionist-dashboard'
  | 'admin-dashboard';

interface PublicLayoutProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, param?: string | number) => void;
  children: React.ReactNode;
}

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  currentRoute,
  onNavigate,
  children,
}) => {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardRoute: AppRoute =
    user?.role === 'admin'
      ? 'admin-dashboard'
      : user?.role === 'doctor'
        ? 'doctor-dashboard'
        : user?.role === 'receptionist'
          ? 'receptionist-dashboard'
          : 'patient-dashboard';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="text-xl font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            MediQueue
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => onNavigate('doctors')}
              className={`hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentRoute === 'doctors' || currentRoute === 'doctor-detail'
                  ? 'text-teal-700 underline underline-offset-4'
                  : ''
              }`}
            >
              Doctors
            </button>
            <button
              type="button"
              onClick={() => onNavigate('departments')}
              className={`hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentRoute === 'departments' ? 'text-teal-700 underline underline-offset-4' : ''
              }`}
            >
              Departments
            </button>
            <button
              type="button"
              onClick={() => onNavigate('track')}
              className={`hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentRoute === 'track' ? 'text-teal-700 underline underline-offset-4' : ''
              }`}
            >
              Live Queue
            </button>
            <button
              type="button"
              onClick={() => onNavigate('kiosk')}
              className={`hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentRoute === 'kiosk' ? 'text-teal-700 underline underline-offset-4' : ''
              }`}
            >
              Kiosk
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate(dashboardRoute)}
                className="hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer text-sky-700 font-semibold"
              >
                Dashboard
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className={`hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentRoute === 'login' || currentRoute === 'register'
                    ? 'text-teal-700 underline underline-offset-4'
                    : ''
                }`}
              >
                Sign In
              </button>
            )}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('book')}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Book Appointment
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {[
              ['doctors', 'Find a Doctor'],
              ['departments', 'Departments'],
              ['track', 'Live Token Queue'],
              ['board', 'Hospital Display Board'],
              ['kiosk', 'Self-Service Kiosk'],
              ['about', 'About Hospital'],
              ['contact', 'Contact Us'],
              user ? [dashboardRoute, 'Open Dashboard'] : ['login', 'Sign In / Register'],
            ].map(([r, label]) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  onNavigate(r as AppRoute);
                  setMobileOpen(false);
                }}
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-white border-t border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
          <div>
            <p className="font-display font-bold text-lg text-slate-900">MediQueue</p>
            <p className="text-slate-600 mt-2 leading-relaxed">
              MediQueue Multispeciality Hospital · Smart outpatient scheduling, priority digital queues, and integrated clinical care.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 mb-3">Hospital Care</p>
            <ul className="space-y-2 text-slate-600">
              <li>
                <button type="button" onClick={() => onNavigate('departments')} className="hover:text-teal-700">
                  Departments
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('doctors')} className="hover:text-teal-700">
                  Find a Doctor
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('book')} className="hover:text-teal-700">
                  Book Appointment
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-teal-700">
                  About Hospital
                </button>
              </li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900 mb-3">Queue & Check-In</p>
            <ul className="space-y-2 text-slate-600">
              <li>
                <button type="button" onClick={() => onNavigate('track')} className="hover:text-teal-700">
                  Live Token Tracking
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('board')} className="hover:text-teal-700">
                  Live Display Board
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('kiosk')} className="hover:text-teal-700">
                  Hospital Kiosk
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('contact')} className="hover:text-teal-700">
                  Contact Us
                </button>
              </li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900 mb-3">Portals</p>
            <ul className="space-y-2 text-slate-600">
              <li>
                <button type="button" onClick={() => onNavigate('login')} className="hover:text-teal-700">
                  Patient & Staff Login
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('register')} className="hover:text-teal-700">
                  New Patient Registration
                </button>
              </li>
              {user && (
                <li>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="inline-flex items-center gap-1.5 text-rose-700 hover:underline"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out ({user.role})
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-100 py-4 px-4 sm:px-6 text-xs text-slate-500 max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>MediQueue Multispeciality Hospital · Demonstration Project Data (Fictional)</span>
          <span>24/7 Emergency Triage · Outpatient OPD 09:00 – 20:00</span>
        </div>
      </footer>
    </div>
  );
};
