export type UserRole = 'admin' | 'doctor' | 'receptionist' | 'patient';

export interface NotificationPrefs {
  inApp: boolean;
  email: boolean;
  browser: boolean;
  telegram: boolean;
  telegramChatId: string;
}

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  phone: string | null;
  notificationPrefs: NotificationPrefs;
}

export interface PatientProfile {
  id: number;
  userId: number | null;
  patientCode: string;
  fullName: string;
  email: string | null;
  phone: string;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  address: string | null;
  emergencyContact: string | null;
  allergies: string | null;
  chronicConditions: string | null;
  priorityCategory: string;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  description: string;
  floor: string;
  headDoctorName: string | null;
  isActive: boolean;
  doctorCount?: number;
  waitingCount?: number;
}

export interface DoctorSchedule {
  id: number;
  doctorId: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakStart: string | null;
  breakEnd: string | null;
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface Doctor {
  id: number;
  userId: number | null;
  departmentId: number;
  fullName: string;
  email: string;
  qualification: string;
  specialization: string;
  experienceYears: number;
  consultationFee: number;
  roomNumber: string;
  avatarUrl: string | null;
  bio: string | null;
  status: string;
  effectiveStatus: string;
  statusOverride: boolean;
  avgConsultMinutes: number;
  isApproved: boolean;
  isSessionPaused: boolean;
  delayMinutes: number;
  departmentName: string;
  departmentCode: string;
  floor: string;
  waitingCount: number;
  schedules: DoctorSchedule[];
}

export interface AppointmentItem {
  id: number;
  appointmentCode: string;
  patientId: number;
  doctorId: number;
  departmentId: number;
  appointmentDate: string;
  appointmentTime: string;
  reason: string;
  visitType: string;
  status: string;
  qrToken: string;
  doctorName: string;
  doctorQualification?: string;
  roomNumber: string;
  consultationFee: number;
  departmentName: string;
  departmentCode: string;
  patientName: string;
  patientCode: string;
  patientPhone?: string;
  priorityCategory?: string;
  tokenNumber: string | null;
  tokenId: number | null;
  tokenStatus?: string | null;
  priorityLabel: string | null;
  currentStage?: string | null;
}

export interface QueueItem {
  id: number;
  tokenNumber: string;
  sequenceNumber: number;
  tokenDate: string;
  appointmentId: number | null;
  appointmentCode: string | null;
  qrToken: string | null;
  doctorId: number;
  doctorName: string;
  roomNumber: string;
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  priorityTier: number;
  priorityLabel: string;
  effectiveScore: number;
  status: string;
  callAttempts: number;
  currentStage: string;
  labStageStatus: string;
  billingStageStatus: string;
  pharmacyStageStatus: string;
  patientsAhead: number;
  estimatedWaitLabel: string;
  checkedInAt: string;
  patientId?: number;
  patientName?: string;
  patientCode?: string;
  patientPhone?: string;
  priorityCategory?: string;
}

export interface LiveTrackResponse {
  tokenNumber: string;
  tokenDate: string;
  appointmentCode: string | null;
  qrToken: string | null;
  doctorName: string;
  roomNumber: string;
  doctorDelayMinutes: number;
  departmentName: string;
  departmentCode: string;
  nowServingToken: string;
  nextToken: string | null;
  patientsAhead: number;
  estimatedWaitLabel: string;
  status: string;
  priorityLabel: string;
  callAttempts: number;
  currentStage: string;
  stages: {
    registration: string;
    consultation: string;
    laboratory: string;
    billing: string;
    pharmacy: string;
  };
}

export interface MedicationEntry {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface PrescriptionItem {
  id: number;
  prescriptionCode: string;
  patientId: number;
  doctorId: number;
  doctorName: string;
  doctorQualification: string;
  patientName: string;
  patientCode: string;
  diagnosis: string;
  medicationsParsed: MedicationEntry[];
  generalAdvice: string | null;
  issuedDate: string;
}

export interface BillItem {
  id: number;
  invoiceNumber: string;
  appointmentId: number | null;
  patientId: number;
  patientName: string;
  patientCode: string;
  consultationFee: number;
  labCharges: number;
  pharmacyCharges: number;
  otherCharges: number;
  totalAmount: number;
  status: string;
  createdAt: string;
  payment: {
    id: number;
    amount: number;
    method: string;
    transactionRef: string;
    isSimulated: boolean;
    paidAt: string;
  } | null;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  channel: string;
  isRead: boolean;
  createdAt: string;
}
