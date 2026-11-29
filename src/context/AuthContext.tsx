import React, { createContext, useCallback, useContext, useState } from 'react';
import { signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth';
import { auth as firebaseAuth, googleAuthProvider } from '../lib/firebase';
import { apiRequest } from '../lib/api';
import { AuthUser, Doctor, PatientProfile } from '../types/mediqueue';

interface AuthContextValue {
  user: AuthUser | null;
  patient: PatientProfile | null;
  doctor: Doctor | null;
  token: string | null;
  loading: boolean;
  loginWithCredentials: (email: string, password: string) => Promise<AuthUser>;
  registerPatient: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    dateOfBirth?: string;
    gender?: string;
    bloodGroup?: string;
    address?: string;
    allergies?: string;
    priorityCategory?: string;
  }) => Promise<AuthUser>;
  loginWithGoogle: () => Promise<AuthUser>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Hold bearer token strictly in React state memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [patient, setPatient] = useState<PatientProfile | null>(null);
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [loading, setLoading] = useState(false);

  const loginWithCredentials = useCallback(async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        patient: PatientProfile | null;
        doctor: Doctor | null;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(res.token);
      setUser(res.user);
      setPatient(res.patient);
      setDoctor(res.doctor);
      return res.user;
    } finally {
      setLoading(false);
    }
  }, []);

  const registerPatient = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      phone: string;
      dateOfBirth?: string;
      gender?: string;
      bloodGroup?: string;
      address?: string;
      allergies?: string;
      priorityCategory?: string;
    }) => {
      setLoading(true);
      try {
        const res = await apiRequest<{
          token: string;
          user: AuthUser;
          patient: PatientProfile;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setToken(res.token);
        setUser(res.user);
        setPatient(res.patient);
        setDoctor(null);
        return res.user;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loginWithGoogle = useCallback(async () => {
    setLoading(true);
    try {
      const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{
        user: AuthUser;
        patient: PatientProfile | null;
        doctor: Doctor | null;
      }>(
        '/api/auth/firebase-sync',
        { method: 'POST', body: JSON.stringify({}) },
        idToken
      );
      setToken(idToken);
      setUser(res.user);
      setPatient(res.patient);
      setDoctor(res.doctor);
      return res.user;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const res = await apiRequest<{
      user: AuthUser;
      patient: PatientProfile | null;
      doctor: Doctor | null;
    }>('/api/auth/me', {}, token);
    setUser(res.user);
    setPatient(res.patient);
    setDoctor(res.doctor);
  }, [token]);

  const logout = useCallback(async () => {
    setToken(null);
    setUser(null);
    setPatient(null);
    setDoctor(null);
    try {
      await firebaseSignOut(firebaseAuth);
    } catch {
      // Ignore if not Firebase signed in
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        patient,
        doctor,
        token,
        loading,
        loginWithCredentials,
        registerPatient,
        loginWithGoogle,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
