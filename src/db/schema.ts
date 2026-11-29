import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  role: text('role').notNull().default('patient'), // 'admin' | 'doctor' | 'receptionist' | 'patient'
  status: text('status').notNull().default('active'), // 'active' | 'inactive'
  notificationPrefs: text('notification_prefs').notNull().default('{"inApp":true,"email":true,"browser":true,"telegram":false,"telegramChatId":""}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Departments
export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(), // e.g., C, O, G, P, D, N, GY, E
  description: text('description').notNull(),
  floor: text('floor').notNull(),
  headDoctorName: text('head_doctor_name').default(''),
  isActive: boolean('is_active').notNull().default(true),
});

// 3. Patients
export const patients = pgTable('patients', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  patientCode: text('patient_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').default(''),
  phone: text('phone').notNull(),
  dateOfBirth: text('date_of_birth').default(''),
  gender: text('gender').default('Not specified'),
  bloodGroup: text('blood_group').default('O+'),
  address: text('address').default(''),
  emergencyContact: text('emergency_contact').default(''),
  allergies: text('allergies').default('None recorded'),
  chronicConditions: text('chronic_conditions').default('None recorded'),
  priorityCategory: text('priority_category').notNull().default('standard'), // 'emergency' | 'senior' | 'pregnant' | 'disabled' | 'standard'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Doctors
export const doctors = pgTable('doctors', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().unique(),
  qualification: text('qualification').notNull(),
  specialization: text('specialization').notNull(),
  experienceYears: integer('experience_years').notNull().default(5),
  consultationFee: integer('consultation_fee').notNull().default(600),
  roomNumber: text('room_number').notNull(),
  avatarUrl: text('avatar_url').default(''),
  bio: text('bio').default(''),
  status: text('status').notNull().default('available'), // 'available' | 'busy' | 'on_break' | 'off_duty' | 'emergency'
  statusOverride: boolean('status_override').notNull().default(false),
  avgConsultMinutes: integer('avg_consult_minutes').notNull().default(12),
  isApproved: boolean('is_approved').notNull().default(true),
  isSessionPaused: boolean('is_session_paused').notNull().default(false),
  delayMinutes: integer('delay_minutes').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. DoctorSchedules
export const doctorSchedules = pgTable('doctor_schedules', {
  id: serial('id').primaryKey(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id)
    .notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0 (Sun) - 6 (Sat)
  startTime: text('start_time').notNull(), // '09:00'
  endTime: text('end_time').notNull(), // '17:00'
  breakStart: text('break_start').default('13:00'),
  breakEnd: text('break_end').default('14:00'),
  slotDurationMinutes: integer('slot_duration_minutes').notNull().default(15),
  isActive: boolean('is_active').notNull().default(true),
});

// 6. Appointments
export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  appointmentCode: text('appointment_code').notNull().unique(),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id)
    .notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD
  appointmentTime: text('appointment_time').notNull(), // HH:MM
  reason: text('reason').notNull(),
  visitType: text('visit_type').notNull().default('booked'), // 'booked' | 'walk_in' | 'emergency'
  status: text('status').notNull().default('confirmed'), // 'confirmed' | 'checked_in' | 'waiting' | 'in_consultation' | 'completed' | 'cancelled' | 'no_show'
  qrToken: text('qr_token').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 7. Tokens
export const tokens = pgTable('tokens', {
  id: serial('id').primaryKey(),
  tokenNumber: text('token_number').notNull(), // e.g., C-001
  sequenceNumber: integer('sequence_number').notNull(),
  tokenDate: text('token_date').notNull(), // YYYY-MM-DD
  appointmentId: integer('appointment_id').references(() => appointments.id),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id)
    .notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  priorityTier: integer('priority_tier').notNull().default(3), // 1=Emergency, 2=Priority (Senior/Pregnant/Disabled), 3=Confirmed, 4=Walk-in
  priorityLabel: text('priority_label').notNull().default('Confirmed Appointment'),
  baseScore: integer('base_score').notNull().default(300),
  status: text('status').notNull().default('waiting'), // 'waiting' | 'called' | 'in_consultation' | 'skipped' | 'completed' | 'cancelled' | 'no_show'
  callAttempts: integer('call_attempts').notNull().default(0),
  lastCalledAt: timestamp('last_called_at'),
  currentStage: text('current_stage').notNull().default('consultation'), // 'registration' | 'consultation' | 'laboratory' | 'billing' | 'pharmacy' | 'completed'
  labStageStatus: text('lab_stage_status').notNull().default('not_required'), // 'not_required' | 'pending' | 'completed'
  billingStageStatus: text('billing_stage_status').notNull().default('pending'), // 'pending' | 'paid'
  pharmacyStageStatus: text('pharmacy_stage_status').notNull().default('not_required'), // 'not_required' | 'pending' | 'dispensed'
  checkedInAt: timestamp('checked_in_at').defaultNow().notNull(),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
});

// 8. QueueHistory
export const queueHistory = pgTable('queue_history', {
  id: serial('id').primaryKey(),
  tokenId: integer('token_id')
    .references(() => tokens.id)
    .notNull(),
  action: text('action').notNull(),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Consultations
export const consultations = pgTable('consultations', {
  id: serial('id').primaryKey(),
  appointmentId: integer('appointment_id')
    .references(() => appointments.id)
    .notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id)
    .notNull(),
  chiefComplaint: text('chief_complaint').notNull(),
  vitals: text('vitals').default('BP 120/80 mmHg · HR 74 bpm · Temp 98.4°F'),
  diagnosis: text('diagnosis').notNull(),
  clinicalNotes: text('clinical_notes').notNull(),
  followUpDate: text('follow_up_date').default(''),
  requiresLab: boolean('requires_lab').notNull().default(false),
  requiresPharmacy: boolean('requires_pharmacy').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. MedicalRecords
export const medicalRecords = pgTable('medical_records', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  doctorId: integer('doctor_id').references(() => doctors.id),
  recordType: text('record_type').notNull().default('history'),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  recordedDate: text('recorded_date').notNull(),
  attachmentLabel: text('attachment_label').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. Prescriptions
export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  prescriptionCode: text('prescription_code').notNull().unique(),
  consultationId: integer('consultation_id').references(() => consultations.id),
  appointmentId: integer('appointment_id').references(() => appointments.id),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id)
    .notNull(),
  diagnosis: text('diagnosis').notNull(),
  medications: text('medications').notNull(), // JSON array
  generalAdvice: text('general_advice').default(''),
  issuedDate: text('issued_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. LaboratoryOrders
export const laboratoryOrders = pgTable('laboratory_orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  consultationId: integer('consultation_id').references(() => consultations.id),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => doctors.id)
    .notNull(),
  testName: text('test_name').notNull(),
  priority: text('priority').notNull().default('routine'),
  status: text('status').notNull().default('ordered'), // 'ordered' | 'sample_collected' | 'completed'
  chargeAmount: integer('charge_amount').notNull().default(650),
  orderedAt: timestamp('ordered_at').defaultNow().notNull(),
});

// 13. LabResults
export const labResults = pgTable('lab_results', {
  id: serial('id').primaryKey(),
  labOrderId: integer('lab_order_id')
    .references(() => laboratoryOrders.id)
    .notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  resultSummary: text('result_summary').notNull(),
  referenceRange: text('reference_range').default('Within normal clinical range'),
  flag: text('flag').notNull().default('normal'), // 'normal' | 'abnormal' | 'critical'
  verifiedBy: text('verified_by').notNull(),
  reportedAt: timestamp('reported_at').defaultNow().notNull(),
});

// 14. Bills
export const bills = pgTable('bills', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  appointmentId: integer('appointment_id').references(() => appointments.id),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  consultationFee: integer('consultation_fee').notNull().default(0),
  labCharges: integer('lab_charges').notNull().default(0),
  pharmacyCharges: integer('pharmacy_charges').notNull().default(0),
  otherCharges: integer('other_charges').notNull().default(0),
  totalAmount: integer('total_amount').notNull().default(0),
  status: text('status').notNull().default('unpaid'), // 'unpaid' | 'paid'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Payments
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  billId: integer('bill_id')
    .references(() => bills.id)
    .notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  amount: integer('amount').notNull(),
  method: text('method').notNull(), // 'simulated_card' | 'simulated_upi' | 'cash_desk'
  transactionRef: text('transaction_ref').notNull().unique(),
  isSimulated: boolean('is_simulated').notNull().default(true),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

// 16. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  patientId: integer('patient_id').references(() => patients.id),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  channel: text('channel').notNull().default('in_app'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 17. AuditLogs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').default(''),
  details: text('details').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const departmentsRelations = relations(departments, ({ many }) => ({
  doctors: many(doctors),
  appointments: many(appointments),
}));

export const doctorsRelations = relations(doctors, ({ one, many }) => ({
  department: one(departments, {
    fields: [doctors.departmentId],
    references: [departments.id],
  }),
  schedules: many(doctorSchedules),
  appointments: many(appointments),
}));

export const doctorSchedulesRelations = relations(doctorSchedules, ({ one }) => ({
  doctor: one(doctors, {
    fields: [doctorSchedules.doctorId],
    references: [doctors.id],
  }),
}));

export const patientsRelations = relations(patients, ({ one, many }) => ({
  user: one(users, {
    fields: [patients.userId],
    references: [users.id],
  }),
  appointments: many(appointments),
  prescriptions: many(prescriptions),
  bills: many(bills),
}));

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  patient: one(patients, {
    fields: [appointments.patientId],
    references: [patients.id],
  }),
  doctor: one(doctors, {
    fields: [appointments.doctorId],
    references: [doctors.id],
  }),
  department: one(departments, {
    fields: [appointments.departmentId],
    references: [departments.id],
  }),
}));

export const tokensRelations = relations(tokens, ({ one, many }) => ({
  appointment: one(appointments, {
    fields: [tokens.appointmentId],
    references: [appointments.id],
  }),
  patient: one(patients, {
    fields: [tokens.patientId],
    references: [patients.id],
  }),
  doctor: one(doctors, {
    fields: [tokens.doctorId],
    references: [doctors.id],
  }),
  department: one(departments, {
    fields: [tokens.departmentId],
    references: [departments.id],
  }),
  history: many(queueHistory),
}));
