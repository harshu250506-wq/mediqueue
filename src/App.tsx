import { useCallback, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppRoute, PublicLayout } from './components/layout/SiteLayout';
import {
  AboutPage,
  ContactPage,
  DepartmentsPage,
  DoctorDetailsPage,
  FindDoctorsPage,
  HomePage,
} from './components/public/PublicPages';
import { BookAppointmentPage } from './components/booking/BookAppointmentPage';
import { LoginPage, RegisterPage } from './components/auth/AuthPages';
import { LiveTrackingPage } from './components/queue/LiveTrackingPage';
import { DisplayBoardPage } from './components/queue/DisplayBoardPage';
import { KioskPage } from './components/kiosk/KioskPage';
import { PatientDashboard } from './components/dashboards/PatientDashboard';
import { DoctorDashboard } from './components/dashboards/DoctorDashboard';
import { ReceptionistDashboard } from './components/dashboards/ReceptionistDashboard';
import { AdminDashboard } from './components/dashboards/AdminDashboard';

function MediQueueRouter() {
  const { user } = useAuth();
  const [route, setRoute] = useState<AppRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('board') === '1') return 'board';
    if (params.get('kiosk') === '1') return 'kiosk';
    if (params.get('track')) return 'track';
    return 'home';
  });
  const [selectedDoctorId, setSelectedDoctorId] = useState<number | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<number | null>(null);
  const [trackRef, setTrackRef] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('track') || 'C-003';
  });

  const navigate = useCallback((nextRoute: AppRoute, param?: string | number) => {
    if (nextRoute === 'doctors' && typeof param === 'number') {
      setSelectedDeptId(param);
    } else if (nextRoute === 'doctors' && param === undefined) {
      setSelectedDeptId(null);
    }
    if ((nextRoute === 'doctor-detail' || nextRoute === 'book') && typeof param === 'number') {
      setSelectedDoctorId(param);
    } else if (nextRoute === 'book' && param === undefined) {
      setSelectedDoctorId(null);
    }
    if (nextRoute === 'track' && typeof param === 'string') {
      setTrackRef(param);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Fullscreen / Dedicated Terminal Routes
  if (route === 'board') {
    return <DisplayBoardPage onNavigate={navigate} />;
  }
  if (route === 'kiosk') {
    return <KioskPage onNavigate={navigate} />;
  }

  // Protected Role Dashboards
  if (route === 'patient-dashboard') {
    return user ? <PatientDashboard onNavigate={navigate} /> : (
      <PublicLayout currentRoute="login" onNavigate={navigate}>
        <LoginPage onNavigate={navigate} />
      </PublicLayout>
    );
  }
  if (route === 'doctor-dashboard') {
    return user && (user.role === 'doctor' || user.role === 'admin') ? (
      <DoctorDashboard onNavigate={navigate} />
    ) : (
      <PublicLayout currentRoute="login" onNavigate={navigate}>
        <LoginPage onNavigate={navigate} />
      </PublicLayout>
    );
  }
  if (route === 'receptionist-dashboard') {
    return user && (user.role === 'receptionist' || user.role === 'admin') ? (
      <ReceptionistDashboard onNavigate={navigate} />
    ) : (
      <PublicLayout currentRoute="login" onNavigate={navigate}>
        <LoginPage onNavigate={navigate} />
      </PublicLayout>
    );
  }
  if (route === 'admin-dashboard') {
    return user && user.role === 'admin' ? (
      <AdminDashboard onNavigate={navigate} />
    ) : (
      <PublicLayout currentRoute="login" onNavigate={navigate}>
        <LoginPage onNavigate={navigate} />
      </PublicLayout>
    );
  }

  return (
    <PublicLayout currentRoute={route} onNavigate={navigate}>
      {route === 'home' && <HomePage onNavigate={navigate} />}
      {route === 'about' && <AboutPage onNavigate={navigate} />}
      {route === 'departments' && <DepartmentsPage onNavigate={navigate} />}
      {route === 'doctors' && (
        <FindDoctorsPage onNavigate={navigate} initialDepartmentId={selectedDeptId} />
      )}
      {route === 'doctor-detail' && (
        <DoctorDetailsPage doctorId={selectedDoctorId || 1} onNavigate={navigate} />
      )}
      {route === 'book' && (
        <BookAppointmentPage preselectedDoctorId={selectedDoctorId} onNavigate={navigate} />
      )}
      {route === 'login' && <LoginPage onNavigate={navigate} />}
      {route === 'register' && <RegisterPage onNavigate={navigate} />}
      {route === 'track' && <LiveTrackingPage initialRef={trackRef} />}
      {route === 'contact' && <ContactPage />}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MediQueueRouter />
    </AuthProvider>
  );
}
