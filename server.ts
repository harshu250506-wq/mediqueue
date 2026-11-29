import http from 'http';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { and, desc, eq, ilike, ne, or } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';

import { db } from './src/db/index.ts';
import {
  appointments,
  auditLogs,
  bills,
  consultations,
  departments,
  doctors,
  doctorSchedules,
  laboratoryOrders,
  labResults,
  medicalRecords,
  notifications,
  patients,
  payments,
  prescriptions,
  queueHistory,
  tokens,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  AuthRequest,
  optionalAuth,
  requireAuth,
  requireRole,
  signSessionToken,
} from './src/middleware/auth.ts';
import {
  assignPriority,
  computeAutoDoctorStatus,
  computeEffectivePriorityScore,
  DoctorStatus,
  estimateWaitingRange,
  evaluateCallAttempt,
  formatTokenNumber,
  generateTimeSlots,
  PriorityCategory,
  sortPriorityQueue,
  TokenStatus,
  VisitType,
} from './src/lib/queueEngine.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '2mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastEvent(type: string, payload: unknown) {
  const message = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString(),
  });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      type: 'connected',
      payload: { status: 'live' },
      timestamp: new Date().toISOString(),
    })
  );
});

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

async function logAudit(params: {
  actorUserId?: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId || '',
      details: params.details || '',
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

async function getNextDeptSequence(departmentId: number, dateStr: string): Promise<number> {
  const existing = await db
    .select({ seq: tokens.sequenceNumber })
    .from(tokens)
    .where(and(eq(tokens.departmentId, departmentId), eq(tokens.tokenDate, dateStr)))
    .orderBy(desc(tokens.sequenceNumber))
    .limit(1);
  return existing[0] ? existing[0].seq + 1 : 1;
}

function getEffectiveDoctorStatus(
  doc: typeof doctors.$inferSelect,
  schedules: Array<typeof doctorSchedules.$inferSelect>,
  hasActiveConsult: boolean
): DoctorStatus {
  if (doc.statusOverride) {
    return doc.status as DoctorStatus;
  }
  const day = new Date().getDay();
  const todaySched = schedules.find((s) => s.dayOfWeek === day && s.isActive) || null;
  return computeAutoDoctorStatus(todaySched, hasActiveConsult, currentHHMM());
}

// Seed guard middleware for API routes
app.use('/api', async (_req, res, next) => {
  try {
    await ensureSeeded();
    next();
  } catch (err) {
    console.error('Database seed/init failed:', err);
    res.status(503).json({ error: 'Database is initializing. Please retry shortly.' });
  }
});

// ==================== HEALTH ====================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'MediQueue', time: new Date().toISOString() });
});

// ==================== AUTH ====================
app.post('/api/auth/register', async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      phone,
      dateOfBirth,
      gender,
      bloodGroup,
      address,
      allergies,
      priorityCategory,
    } = req.body || {};

    if (!fullName || !email || !password || !phone) {
      return res.status(400).json({ error: 'Full name, email, phone, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const [newUser] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        passwordHash,
        fullName: String(fullName).trim(),
        phone: String(phone).trim(),
        role: 'patient',
        status: 'active',
      })
      .returning();

    const patientCode = `MQ-P-${1000 + newUser.id}`;
    const [newPatient] = await db
      .insert(patients)
      .values({
        userId: newUser.id,
        patientCode,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone || String(phone).trim(),
        dateOfBirth: dateOfBirth || '',
        gender: gender || 'Not specified',
        bloodGroup: bloodGroup || 'O+',
        address: address || '',
        allergies: allergies || 'None recorded',
        priorityCategory: priorityCategory || 'standard',
      })
      .returning();

    await db.insert(notifications).values({
      userId: newUser.id,
      patientId: newPatient.id,
      type: 'confirmation',
      title: 'Welcome to MediQueue',
      message: `Your patient profile (${patientCode}) is ready. You can now book appointments and track tokens live.`,
      channel: 'in_app',
    });

    await logAudit({
      actorUserId: newUser.id,
      actorName: newUser.fullName,
      actorRole: 'patient',
      action: 'PATIENT_REGISTERED',
      resourceType: 'patient',
      resourceId: patientCode,
    });

    const token = signSessionToken({ id: newUser.id, email: newUser.email, role: 'patient' });
    res.status(201).json({
      token,
      user: {
        id: newUser.id,
        email: newUser.email,
        fullName: newUser.fullName,
        role: newUser.role,
        phone: newUser.phone,
        notificationPrefs: JSON.parse(newUser.notificationPrefs),
      },
      patient: newPatient,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const user = rows[0];
    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: 'Account is currently inactive.' });
    }

    const valid = await bcrypt.compare(String(password), user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.userId, user.id))
      .limit(1);

    const [doctor] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.userId, user.id))
      .limit(1);

    const token = signSessionToken({ id: user.id, email: user.email, role: user.role });

    await logAudit({
      actorUserId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'USER_LOGIN',
      resourceType: 'session',
      resourceId: String(user.id),
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        phone: user.phone,
        notificationPrefs: JSON.parse(user.notificationPrefs),
      },
      patient: patient || null,
      doctor: doctor || null,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

app.post('/api/auth/firebase-sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    let [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.userId, user.id))
      .limit(1);

    if (!patient && user.role === 'patient') {
      const code = `MQ-P-${1000 + user.id}`;
      const [created] = await db
        .insert(patients)
        .values({
          userId: user.id,
          patientCode: code,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone || '+91-98000-00000',
          priorityCategory: 'standard',
        })
        .returning();
      patient = created;
    }

    const [doctor] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.userId, user.id))
      .limit(1);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        phone: user.phone,
        notificationPrefs: JSON.parse(user.notificationPrefs),
      },
      patient: patient || null,
      doctor: doctor || null,
    });
  } catch (err) {
    console.error('Firebase sync error:', err);
    res.status(500).json({ error: 'Failed to synchronize account.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.userId, user.id))
      .limit(1);
    const [doctor] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.userId, user.id))
      .limit(1);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        phone: user.phone,
        notificationPrefs: JSON.parse(user.notificationPrefs),
      },
      patient: patient || null,
      doctor: doctor || null,
    });
  } catch (err) {
    console.error('Get me error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.patch('/api/auth/notification-prefs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { inApp, email, browser, telegram, telegramChatId } = req.body || {};
    const prefs = JSON.stringify({
      inApp: Boolean(inApp),
      email: Boolean(email),
      browser: Boolean(browser),
      telegram: Boolean(telegram),
      telegramChatId: String(telegramChatId || '').slice(0, 64),
    });
    await db
      .update(users)
      .set({ notificationPrefs: prefs })
      .where(eq(users.id, req.user!.id));
    res.json({ notificationPrefs: JSON.parse(prefs) });
  } catch (err) {
    console.error('Notification prefs update error:', err);
    res.status(500).json({ error: 'Failed to update notification settings.' });
  }
});

// ==================== PUBLIC DIRECTORY ====================
app.get('/api/departments', async (_req, res) => {
  try {
    const depts = await db.select().from(departments).orderBy(departments.name);
    const allDocs = await db.select().from(doctors).where(eq(doctors.isApproved, true));
    const today = todayISO();
    const todayTokens = await db
      .select()
      .from(tokens)
      .where(eq(tokens.tokenDate, today));

    const enriched = depts.map((d) => {
      const deptDocs = allDocs.filter((doc) => doc.departmentId === d.id);
      const waitingCount = todayTokens.filter(
        (t) => t.departmentId === d.id && (t.status === 'waiting' || t.status === 'called')
      ).length;
      return {
        ...d,
        doctorCount: deptDocs.length,
        waitingCount,
      };
    });
    res.json(enriched);
  } catch (err) {
    console.error('Departments fetch error:', err);
    res.status(500).json({ error: 'Failed to load departments.' });
  }
});

app.get('/api/doctors', async (req, res) => {
  try {
    const includeAll = req.query.includeAll === '1';
    const deptFilter = req.query.departmentId ? Number(req.query.departmentId) : null;

    const allDocs = await db.select().from(doctors).orderBy(doctors.fullName);
    const allDepts = await db.select().from(departments);
    const allScheds = await db.select().from(doctorSchedules);
    const today = todayISO();
    const todayTokens = await db.select().from(tokens).where(eq(tokens.tokenDate, today));

    const deptMap = new Map(allDepts.map((d) => [d.id, d]));

    const result = allDocs
      .filter((d) => (includeAll ? true : d.isApproved))
      .filter((d) => (deptFilter ? d.departmentId === deptFilter : true))
      .map((doc) => {
        const schedules = allScheds.filter((s) => s.doctorId === doc.id);
        const docTokens = todayTokens.filter((t) => t.doctorId === doc.id);
        const hasActiveConsult = docTokens.some((t) => t.status === 'in_consultation');
        const waitingCount = docTokens.filter(
          (t) => t.status === 'waiting' || t.status === 'called'
        ).length;
        const effectiveStatus = getEffectiveDoctorStatus(doc, schedules, hasActiveConsult);
        const dept = deptMap.get(doc.departmentId);

        return {
          ...doc,
          effectiveStatus,
          departmentName: dept?.name || 'General',
          departmentCode: dept?.code || 'G',
          floor: dept?.floor || '',
          waitingCount,
          schedules,
        };
      });

    res.json(result);
  } catch (err) {
    console.error('Doctors fetch error:', err);
    res.status(500).json({ error: 'Failed to load doctors.' });
  }
});

app.get('/api/doctors/:id/slots', async (req, res) => {
  try {
    const doctorId = Number(req.params.id);
    const dateStr = String(req.query.date || todayISO());
    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      return res.status(400).json({ error: 'Invalid doctor ID.' });
    }

    const [doc] = await db.select().from(doctors).where(eq(doctors.id, doctorId)).limit(1);
    if (!doc || !doc.isApproved) {
      return res.status(404).json({ error: 'Doctor not found.' });
    }

    const parsedDate = new Date(`${dateStr}T00:00:00`);
    const dayOfWeek = isNaN(parsedDate.getTime()) ? new Date().getDay() : parsedDate.getDay();

    const scheds = await db
      .select()
      .from(doctorSchedules)
      .where(and(eq(doctorSchedules.doctorId, doctorId), eq(doctorSchedules.dayOfWeek, dayOfWeek)));

    const activeSched = scheds.find((s) => s.isActive);
    if (!activeSched) {
      return res.json({ date: dateStr, slots: [], reason: 'Doctor is off duty on this day.' });
    }

    const generated = generateTimeSlots({
      startTime: activeSched.startTime,
      endTime: activeSched.endTime,
      breakStart: activeSched.breakStart,
      breakEnd: activeSched.breakEnd,
      slotDurationMinutes: activeSched.slotDurationMinutes,
    });

    const bookedRows = await db
      .select({ time: appointments.appointmentTime })
      .from(appointments)
      .where(
        and(
          eq(appointments.doctorId, doctorId),
          eq(appointments.appointmentDate, dateStr),
          ne(appointments.status, 'cancelled')
        )
      );

    const bookedSet = new Set(bookedRows.map((r) => r.time));
    const slots = generated.map((time) => ({
      time,
      available: !bookedSet.has(time),
    }));

    res.json({ date: dateStr, slots });
  } catch (err) {
    console.error('Slots fetch error:', err);
    res.status(500).json({ error: 'Failed to compute available slots.' });
  }
});

app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }
    await logAudit({
      actorName: String(name).slice(0, 80),
      actorRole: 'public_visitor',
      action: 'CONTACT_INQUIRY_SUBMITTED',
      resourceType: 'contact',
      details: `${String(email).slice(0, 80)} — ${String(subject || 'General Inquiry').slice(0, 120)}`,
    });
    res.status(201).json({ ok: true, message: 'Thank you. Our hospital desk has received your inquiry.' });
  } catch (err) {
    console.error('Contact submit error:', err);
    res.status(500).json({ error: 'Failed to submit inquiry.' });
  }
});

// ==================== APPOINTMENTS & QR CHECK-IN ====================
app.get('/api/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const allApts = await db.select().from(appointments).orderBy(desc(appointments.id));
    const allDocs = await db.select().from(doctors);
    const allDepts = await db.select().from(departments);
    const allPatients = await db.select().from(patients);
    const allTokens = await db.select().from(tokens);

    const docMap = new Map(allDocs.map((d) => [d.id, d]));
    const deptMap = new Map(allDepts.map((d) => [d.id, d]));
    const patMap = new Map(allPatients.map((p) => [p.id, p]));
    const tokByApt = new Map(allTokens.filter((t) => t.appointmentId).map((t) => [t.appointmentId!, t]));

    let filtered = allApts;
    if (user.role === 'patient') {
      const ownPat = allPatients.find((p) => p.userId === user.id);
      filtered = ownPat ? allApts.filter((a) => a.patientId === ownPat.id) : [];
    } else if (user.role === 'doctor') {
      const ownDoc = allDocs.find((d) => d.userId === user.id);
      filtered = ownDoc ? allApts.filter((a) => a.doctorId === ownDoc.id) : [];
    }

    const enriched = filtered.map((apt) => {
      const doc = docMap.get(apt.doctorId);
      const dept = deptMap.get(apt.departmentId);
      const pat = patMap.get(apt.patientId);
      const tok = tokByApt.get(apt.id);
      return {
        ...apt,
        doctorName: doc?.fullName || 'Assigned Physician',
        doctorQualification: doc?.qualification || '',
        roomNumber: doc?.roomNumber || '',
        consultationFee: doc?.consultationFee || 0,
        departmentName: dept?.name || 'General',
        departmentCode: dept?.code || 'G',
        patientName: pat?.fullName || 'Patient',
        patientCode: pat?.patientCode || '',
        patientPhone: pat?.phone || '',
        priorityCategory: pat?.priorityCategory || 'standard',
        tokenNumber: tok?.tokenNumber || null,
        tokenId: tok?.id || null,
        tokenStatus: tok?.status || null,
        priorityLabel: tok?.priorityLabel || null,
        currentStage: tok?.currentStage || null,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Appointments fetch error:', err);
    res.status(500).json({ error: 'Failed to load appointments.' });
  }
});

app.post('/api/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const {
      doctorId,
      appointmentDate,
      appointmentTime,
      reason,
      patientId: requestedPatientId,
      visitType: requestedVisitType,
      priorityCategory: requestedPriority,
    } = req.body || {};

    if (!doctorId || !appointmentDate || !appointmentTime || !reason) {
      return res.status(400).json({ error: 'Doctor, date, time slot, and consultation reason are required.' });
    }

    const [doc] = await db.select().from(doctors).where(eq(doctors.id, Number(doctorId))).limit(1);
    if (!doc || !doc.isApproved) {
      return res.status(404).json({ error: 'Selected doctor is not available for booking.' });
    }
    if (doc.status === 'off_duty' && doc.statusOverride) {
      return res.status(400).json({ error: 'This doctor is currently marked Off Duty.' });
    }

    const [dept] = await db.select().from(departments).where(eq(departments.id, doc.departmentId)).limit(1);

    let patientRow: typeof patients.$inferSelect | undefined;
    if (user.role === 'patient') {
      const rows = await db.select().from(patients).where(eq(patients.userId, user.id)).limit(1);
      patientRow = rows[0];
    } else if (requestedPatientId) {
      const rows = await db.select().from(patients).where(eq(patients.id, Number(requestedPatientId))).limit(1);
      patientRow = rows[0];
    }

    if (!patientRow) {
      return res.status(404).json({ error: 'Patient profile not found.' });
    }

    // Prevent double booking for same doctor + date + time
    const clash = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.doctorId, doc.id),
          eq(appointments.appointmentDate, String(appointmentDate)),
          eq(appointments.appointmentTime, String(appointmentTime)),
          ne(appointments.status, 'cancelled')
        )
      )
      .limit(1);

    if (clash[0]) {
      return res.status(409).json({
        error: 'This time slot was just booked by another patient. Please select another available slot.',
      });
    }

    const visitType: VisitType =
      requestedVisitType === 'walk_in' || requestedVisitType === 'emergency'
        ? requestedVisitType
        : 'booked';

    const priorityCategory = (requestedPriority ||
      patientRow.priorityCategory ||
      'standard') as PriorityCategory;

    const aptCode = `APT-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
    const qrToken = `MQ-REF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const isImmediateWalkIn = visitType !== 'booked';

    const [createdApt] = await db
      .insert(appointments)
      .values({
        appointmentCode: aptCode,
        patientId: patientRow.id,
        doctorId: doc.id,
        departmentId: doc.departmentId,
        appointmentDate: String(appointmentDate),
        appointmentTime: String(appointmentTime),
        reason: String(reason).trim(),
        visitType,
        status: isImmediateWalkIn ? 'waiting' : 'confirmed',
        qrToken,
      })
      .returning();

    const seq = await getNextDeptSequence(doc.departmentId, String(appointmentDate));
    const tokenNumber = formatTokenNumber(dept?.code || 'G', seq);
    const prio = assignPriority(visitType, priorityCategory);

    const [createdToken] = await db
      .insert(tokens)
      .values({
        tokenNumber,
        sequenceNumber: seq,
        tokenDate: String(appointmentDate),
        appointmentId: createdApt.id,
        patientId: patientRow.id,
        doctorId: doc.id,
        departmentId: doc.departmentId,
        priorityTier: prio.priorityTier,
        priorityLabel: prio.priorityLabel,
        baseScore: prio.baseScore,
        status: 'waiting',
        callAttempts: 0,
        currentStage: 'consultation',
        labStageStatus: 'not_required',
        billingStageStatus: 'pending',
        pharmacyStageStatus: 'not_required',
      })
      .returning();

    await db.insert(queueHistory).values({
      tokenId: createdToken.id,
      action: 'issued',
      actorName: user.fullName,
      actorRole: user.role,
      notes: `Digital token ${tokenNumber} issued for ${aptCode} (${prio.priorityLabel})`,
    });

    // Generate consultation bill
    const invNum = `INV-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
    await db.insert(bills).values({
      invoiceNumber: invNum,
      appointmentId: createdApt.id,
      patientId: patientRow.id,
      consultationFee: doc.consultationFee,
      labCharges: 0,
      pharmacyCharges: 0,
      otherCharges: 0,
      totalAmount: doc.consultationFee,
      status: 'unpaid',
    });

    await db.insert(notifications).values({
      userId: patientRow.userId || user.id,
      patientId: patientRow.id,
      type: 'confirmation',
      title: 'Appointment Confirmed',
      message: `Hello ${patientRow.fullName}! Your appointment with ${doc.fullName} is confirmed for ${appointmentDate} at ${appointmentTime} (Token ${tokenNumber}).`,
      channel: 'in_app',
    });

    await logAudit({
      actorUserId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'APPOINTMENT_BOOKED',
      resourceType: 'appointment',
      resourceId: aptCode,
      details: `${doc.fullName} · ${appointmentDate} ${appointmentTime} · Token ${tokenNumber}`,
    });

    broadcastEvent('queue:updated', {
      departmentId: doc.departmentId,
      doctorId: doc.id,
      tokenNumber,
    });

    res.status(201).json({
      appointment: {
        ...createdApt,
        doctorName: doc.fullName,
        roomNumber: doc.roomNumber,
        consultationFee: doc.consultationFee,
        departmentName: dept?.name || 'General',
        departmentCode: dept?.code || 'G',
        patientName: patientRow.fullName,
        patientCode: patientRow.patientCode,
        tokenNumber: createdToken.tokenNumber,
        tokenId: createdToken.id,
        priorityLabel: createdToken.priorityLabel,
      },
      token: createdToken,
    });
  } catch (err) {
    console.error('Book appointment error:', err);
    res.status(500).json({ error: 'Could not complete appointment booking.' });
  }
});

app.patch('/api/appointments/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const aptId = Number(req.params.id);
    const user = req.user!;
    const [apt] = await db.select().from(appointments).where(eq(appointments.id, aptId)).limit(1);
    if (!apt) return res.status(404).json({ error: 'Appointment not found.' });

    if (user.role === 'patient') {
      const [pat] = await db.select().from(patients).where(eq(patients.userId, user.id)).limit(1);
      if (!pat || pat.id !== apt.patientId) {
        return res.status(403).json({ error: 'Not authorized to cancel this appointment.' });
      }
    }

    if (apt.status === 'completed' || apt.status === 'cancelled') {
      return res.status(400).json({ error: `Appointment is already ${apt.status}.` });
    }

    await db
      .update(appointments)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(appointments.id, aptId));

    const [tok] = await db.select().from(tokens).where(eq(tokens.appointmentId, aptId)).limit(1);
    if (tok) {
      await db.update(tokens).set({ status: 'cancelled' }).where(eq(tokens.id, tok.id));
      await db.insert(queueHistory).values({
        tokenId: tok.id,
        action: 'cancelled',
        actorName: user.fullName,
        actorRole: user.role,
        notes: 'Appointment cancelled',
      });
    }

    const [pat] = await db.select().from(patients).where(eq(patients.id, apt.patientId)).limit(1);
    if (pat?.userId) {
      await db.insert(notifications).values({
        userId: pat.userId,
        patientId: pat.id,
        type: 'cancellation',
        title: 'Appointment Cancelled',
        message: `Appointment ${apt.appointmentCode} on ${apt.appointmentDate} at ${apt.appointmentTime} has been cancelled.`,
        channel: 'in_app',
      });
    }

    broadcastEvent('queue:updated', { appointmentId: aptId });
    res.json({ ok: true, status: 'cancelled' });
  } catch (err) {
    console.error('Cancel appointment error:', err);
    res.status(500).json({ error: 'Failed to cancel appointment.' });
  }
});

app.patch('/api/appointments/:id/reschedule', requireAuth, async (req: AuthRequest, res) => {
  try {
    const aptId = Number(req.params.id);
    const { appointmentDate, appointmentTime } = req.body || {};
    const user = req.user!;

    if (!appointmentDate || !appointmentTime) {
      return res.status(400).json({ error: 'New date and time slot are required.' });
    }

    const [apt] = await db.select().from(appointments).where(eq(appointments.id, aptId)).limit(1);
    if (!apt) return res.status(404).json({ error: 'Appointment not found.' });

    if (user.role === 'patient') {
      const [pat] = await db.select().from(patients).where(eq(patients.userId, user.id)).limit(1);
      if (!pat || pat.id !== apt.patientId) {
        return res.status(403).json({ error: 'Not authorized to reschedule this appointment.' });
      }
    }

    const clash = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.doctorId, apt.doctorId),
          eq(appointments.appointmentDate, String(appointmentDate)),
          eq(appointments.appointmentTime, String(appointmentTime)),
          ne(appointments.status, 'cancelled'),
          ne(appointments.id, aptId)
        )
      )
      .limit(1);

    if (clash[0]) {
      return res.status(409).json({ error: 'Selected time slot is already booked.' });
    }

    await db
      .update(appointments)
      .set({
        appointmentDate: String(appointmentDate),
        appointmentTime: String(appointmentTime),
        status: 'confirmed',
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, aptId));

    await db
      .update(tokens)
      .set({ tokenDate: String(appointmentDate), status: 'waiting' })
      .where(eq(tokens.appointmentId, aptId));

    const [pat] = await db.select().from(patients).where(eq(patients.id, apt.patientId)).limit(1);
    if (pat?.userId) {
      await db.insert(notifications).values({
        userId: pat.userId,
        patientId: pat.id,
        type: 'reschedule',
        title: 'Appointment Rescheduled',
        message: `Appointment ${apt.appointmentCode} moved to ${appointmentDate} at ${appointmentTime}.`,
        channel: 'in_app',
      });
    }

    broadcastEvent('queue:updated', { appointmentId: aptId });
    res.json({ ok: true, appointmentDate, appointmentTime });
  } catch (err) {
    console.error('Reschedule error:', err);
    res.status(500).json({ error: 'Failed to reschedule appointment.' });
  }
});

// QR Check-In (Receptionist OR Kiosk)
app.post('/api/appointments/checkin', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { qrToken, appointmentCode } = req.body || {};
    const ref = String(qrToken || appointmentCode || '').trim();
    if (!ref) {
      return res.status(400).json({ error: 'Provide a QR reference or Appointment ID.' });
    }

    const [apt] = await db
      .select()
      .from(appointments)
      .where(or(eq(appointments.qrToken, ref), eq(appointments.appointmentCode, ref)))
      .limit(1);

    if (!apt) {
      return res.status(404).json({ error: 'No matching appointment found for that reference.' });
    }
    if (apt.status === 'cancelled' || apt.status === 'completed') {
      return res.status(400).json({ error: `Cannot check in an appointment that is ${apt.status}.` });
    }

    await db
      .update(appointments)
      .set({ status: 'waiting', updatedAt: new Date() })
      .where(eq(appointments.id, apt.id));

    const [pat] = await db.select().from(patients).where(eq(patients.id, apt.patientId)).limit(1);
    const [doc] = await db.select().from(doctors).where(eq(doctors.id, apt.doctorId)).limit(1);
    const [dept] = await db.select().from(departments).where(eq(departments.id, apt.departmentId)).limit(1);

    let [tok] = await db.select().from(tokens).where(eq(tokens.appointmentId, apt.id)).limit(1);
    if (!tok) {
      const seq = await getNextDeptSequence(apt.departmentId, apt.appointmentDate);
      const tokenNumber = formatTokenNumber(dept?.code || 'G', seq);
      const prio = assignPriority(apt.visitType as VisitType, (pat?.priorityCategory || 'standard') as PriorityCategory);
      const [inserted] = await db
        .insert(tokens)
        .values({
          tokenNumber,
          sequenceNumber: seq,
          tokenDate: apt.appointmentDate,
          appointmentId: apt.id,
          patientId: apt.patientId,
          doctorId: apt.doctorId,
          departmentId: apt.departmentId,
          priorityTier: prio.priorityTier,
          priorityLabel: prio.priorityLabel,
          baseScore: prio.baseScore,
          status: 'waiting',
        })
        .returning();
      tok = inserted;
    } else {
      await db
        .update(tokens)
        .set({ status: 'waiting', checkedInAt: new Date(), currentStage: 'consultation' })
        .where(eq(tokens.id, tok.id));
    }

    await db.insert(queueHistory).values({
      tokenId: tok.id,
      action: 'checked_in',
      actorName: req.user?.fullName || 'Self-Service Kiosk',
      actorRole: req.user?.role || 'kiosk',
      notes: `Checked in via QR/Ref (${apt.appointmentCode})`,
    });

    if (pat?.userId) {
      await db.insert(notifications).values({
        userId: pat.userId,
        patientId: pat.id,
        type: 'check_in',
        title: 'Check-In Confirmed',
        message: `You are checked in for ${doc?.fullName || 'your doctor'}. Token ${tok.tokenNumber} is active in the live queue.`,
        channel: 'in_app',
      });
    }

    broadcastEvent('queue:updated', { tokenNumber: tok.tokenNumber, doctorId: apt.doctorId });

    res.json({
      ok: true,
      tokenNumber: tok.tokenNumber,
      appointmentCode: apt.appointmentCode,
      doctorName: doc?.fullName || '',
      roomNumber: doc?.roomNumber || '',
      departmentName: dept?.name || '',
      status: 'waiting',
    });
  } catch (err) {
    console.error('Check-in error:', err);
    res.status(500).json({ error: 'Check-in failed.' });
  }
});

// ==================== SMART TOKEN QUEUE & LIVE BOARD ====================
async function buildQueueSnapshot(includePatientPII: boolean) {
  const today = todayISO();
  const allDocs = await db.select().from(doctors).where(eq(doctors.isApproved, true));
  const allDepts = await db.select().from(departments);
  const allScheds = await db.select().from(doctorSchedules);
  const todayTokens = await db
    .select()
    .from(tokens)
    .where(eq(tokens.tokenDate, today));
  const allPatients = includePatientPII ? await db.select().from(patients) : [];
  const allApts = await db.select().from(appointments).where(eq(appointments.appointmentDate, today));

  const docMap = new Map(allDocs.map((d) => [d.id, d]));
  const deptMap = new Map(allDepts.map((d) => [d.id, d]));
  const patMap = new Map(allPatients.map((p) => [p.id, p]));
  const aptMap = new Map(allApts.map((a) => [a.id, a]));

  const now = new Date();
  const activeTokens = todayTokens.filter(
    (t) => t.status === 'waiting' || t.status === 'called' || t.status === 'in_consultation' || t.status === 'skipped'
  );

  // Build per-doctor sorted waiting queues
  const doctorQueues = new Map<number, typeof todayTokens>();
  for (const doc of allDocs) {
    const waitingForDoc = todayTokens.filter(
      (t) => t.doctorId === doc.id && (t.status === 'waiting' || t.status === 'called')
    );
    const sorted = sortPriorityQueue(
      waitingForDoc.map((t) => ({
        ...t,
        status: t.status as TokenStatus,
      })),
      now
    );
    doctorQueues.set(doc.id, sorted as unknown as typeof todayTokens);
  }

  const enrichedItems = activeTokens.map((t) => {
    const doc = docMap.get(t.doctorId);
    const dept = deptMap.get(t.departmentId);
    const apt = t.appointmentId ? aptMap.get(t.appointmentId) : undefined;
    const scheds = allScheds.filter((s) => s.doctorId === t.doctorId);
    const hasOngoing = todayTokens.some(
      (other) => other.doctorId === t.doctorId && other.status === 'in_consultation'
    );
    const effStatus = doc
      ? getEffectiveDoctorStatus(doc, scheds, hasOngoing)
      : ('available' as DoctorStatus);

    const docSortedQueue = doctorQueues.get(t.doctorId) || [];
    const idx = docSortedQueue.findIndex((x) => x.id === t.id);
    const patientsAhead = idx >= 0 ? idx : 0;
    const hasEmergencyAhead =
      idx > 0 && docSortedQueue.slice(0, idx).some((x) => x.priorityTier === 1);

    const waitEst = estimateWaitingRange({
      patientsAhead,
      avgConsultMinutes: doc?.avgConsultMinutes || 12,
      doctorStatus: effStatus,
      doctorDelayMinutes: doc?.delayMinutes || 0,
      hasOngoingConsultation: hasOngoing,
      hasEmergencyAhead,
    });

    const effectiveScore = computeEffectivePriorityScore(t, now);

    const baseItem = {
      id: t.id,
      tokenNumber: t.tokenNumber,
      sequenceNumber: t.sequenceNumber,
      tokenDate: t.tokenDate,
      appointmentId: t.appointmentId,
      appointmentCode: apt?.appointmentCode || null,
      qrToken: apt?.qrToken || null,
      doctorId: t.doctorId,
      doctorName: doc?.fullName || 'Duty Physician',
      roomNumber: doc?.roomNumber || 'Room 1',
      departmentId: t.departmentId,
      departmentName: dept?.name || 'General',
      departmentCode: dept?.code || 'G',
      priorityTier: t.priorityTier,
      priorityLabel: t.priorityLabel,
      effectiveScore,
      status: t.status,
      callAttempts: t.callAttempts,
      currentStage: t.currentStage,
      labStageStatus: t.labStageStatus,
      billingStageStatus: t.billingStageStatus,
      pharmacyStageStatus: t.pharmacyStageStatus,
      patientsAhead,
      estimatedWaitLabel: waitEst.label,
      checkedInAt: t.checkedInAt,
    };

    if (!includePatientPII) {
      return baseItem;
    }

    const pat = patMap.get(t.patientId);
    return {
      ...baseItem,
      patientId: t.patientId,
      patientName: pat?.fullName || 'Patient',
      patientCode: pat?.patientCode || '',
      patientPhone: pat?.phone || '',
      priorityCategory: pat?.priorityCategory || 'standard',
    };
  });

  // Sort for display: in_consultation first, then called, then waiting by effectiveScore desc, then skipped
  const statusWeight: Record<string, number> = {
    in_consultation: 0,
    called: 1,
    waiting: 2,
    skipped: 3,
  };
  enrichedItems.sort((a, b) => {
    const wa = statusWeight[a.status] ?? 9;
    const wb = statusWeight[b.status] ?? 9;
    if (wa !== wb) return wa - wb;
    return b.effectiveScore - a.effectiveScore;
  });

  return {
    date: today,
    items: enrichedItems,
    stats: {
      inConsultation: enrichedItems.filter((i) => i.status === 'in_consultation').length,
      waiting: enrichedItems.filter((i) => i.status === 'waiting' || i.status === 'called').length,
      skipped: enrichedItems.filter((i) => i.status === 'skipped').length,
      completedToday: todayTokens.filter((t) => t.status === 'completed').length,
    },
  };
}

app.get('/api/queue/board', async (_req, res) => {
  try {
    const snapshot = await buildQueueSnapshot(false);
    res.json(snapshot);
  } catch (err) {
    console.error('Public queue board error:', err);
    res.status(500).json({ error: 'Failed to load live queue board.' });
  }
});

app.get(
  '/api/queue/staff',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (_req, res) => {
    try {
      const snapshot = await buildQueueSnapshot(true);
      res.json(snapshot);
    } catch (err) {
      console.error('Staff queue error:', err);
      res.status(500).json({ error: 'Failed to load staff queue.' });
    }
  }
);

app.get('/api/queue/track/:ref', async (req, res) => {
  try {
    const ref = decodeURIComponent(req.params.ref).trim();
    const today = todayISO();

    const allApts = await db.select().from(appointments);
    const matchingApt = allApts.find(
      (a) => a.appointmentCode.toUpperCase() === ref.toUpperCase() || a.qrToken.toUpperCase() === ref.toUpperCase()
    );

    const allTokens = await db.select().from(tokens).orderBy(desc(tokens.id));
    const tok = matchingApt
      ? allTokens.find((t) => t.appointmentId === matchingApt.id)
      : allTokens.find((t) => t.tokenNumber.toUpperCase() === ref.toUpperCase());

    if (!tok) {
      return res.status(404).json({ error: `No active or recent token found matching "${ref}".` });
    }

    const [doc] = await db.select().from(doctors).where(eq(doctors.id, tok.doctorId)).limit(1);
    const [dept] = await db.select().from(departments).where(eq(departments.id, tok.departmentId)).limit(1);
    const scheds = await db.select().from(doctorSchedules).where(eq(doctorSchedules.doctorId, tok.doctorId));

    const docTodayTokens = allTokens.filter(
      (t) => t.doctorId === tok.doctorId && t.tokenDate === tok.tokenDate
    );
    const nowServing =
      docTodayTokens.find((t) => t.status === 'in_consultation') ||
      docTodayTokens.find((t) => t.status === 'called') ||
      null;

    const waitingQueue = sortPriorityQueue(
      docTodayTokens
        .filter((t) => t.status === 'waiting' || t.status === 'called')
        .map((t) => ({ ...t, status: t.status as TokenStatus }))
    );

    const idx = waitingQueue.findIndex((t) => t.id === tok.id);
    const patientsAhead =
      tok.status === 'in_consultation' || tok.status === 'completed'
        ? 0
        : idx >= 0
          ? idx
          : waitingQueue.length;

    const effStatus = doc
      ? getEffectiveDoctorStatus(doc, scheds, Boolean(nowServing?.status === 'in_consultation'))
      : 'available';

    const waitEst = estimateWaitingRange({
      patientsAhead,
      avgConsultMinutes: doc?.avgConsultMinutes || 12,
      doctorStatus: effStatus,
      doctorDelayMinutes: doc?.delayMinutes || 0,
      hasOngoingConsultation: Boolean(nowServing?.status === 'in_consultation'),
      hasEmergencyAhead: idx > 0 && waitingQueue.slice(0, idx).some((x) => x.priorityTier === 1),
    });

    const nextUp = waitingQueue.find((t) => t.id !== nowServing?.id) || null;

    res.json({
      tokenNumber: tok.tokenNumber,
      tokenDate: tok.tokenDate,
      appointmentCode: matchingApt?.appointmentCode || null,
      qrToken: matchingApt?.qrToken || null,
      doctorName: doc?.fullName || 'Assigned Physician',
      roomNumber: doc?.roomNumber || 'Room 1',
      doctorDelayMinutes: doc?.delayMinutes || 0,
      departmentName: dept?.name || 'General',
      departmentCode: dept?.code || 'G',
      nowServingToken: nowServing?.tokenNumber || (today === tok.tokenDate ? 'Standby' : 'Completed'),
      nextToken: nextUp?.tokenNumber || null,
      patientsAhead,
      estimatedWaitLabel: tok.status === 'in_consultation' ? 'Now Serving' : waitEst.label,
      status: tok.status,
      priorityLabel: tok.priorityLabel,
      callAttempts: tok.callAttempts,
      currentStage: tok.currentStage,
      stages: {
        registration: 'completed',
        consultation:
          tok.status === 'completed' ||
          tok.currentStage === 'laboratory' ||
          tok.currentStage === 'billing' ||
          tok.currentStage === 'pharmacy' ||
          tok.currentStage === 'completed'
            ? 'completed'
            : tok.status === 'in_consultation'
              ? 'in_progress'
              : 'waiting',
        laboratory: tok.labStageStatus,
        billing: tok.billingStageStatus,
        pharmacy: tok.pharmacyStageStatus,
      },
    });
  } catch (err) {
    console.error('Track token error:', err);
    res.status(500).json({ error: 'Unable to track token.' });
  }
});

// Walk-in / Kiosk token generation (Public Kiosk or Staff)
app.post('/api/queue/walkin', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const {
      departmentId,
      doctorId,
      patientId,
      patientCode,
      fullName,
      phone,
      priorityCategory,
      reason,
      isEmergency,
    } = req.body || {};

    if (!departmentId) {
      return res.status(400).json({ error: 'Please select a department.' });
    }

    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, Number(departmentId)))
      .limit(1);
    if (!dept) return res.status(404).json({ error: 'Department not found.' });

    // Resolve or pick doctor
    let doc: typeof doctors.$inferSelect | undefined;
    if (doctorId) {
      const rows = await db.select().from(doctors).where(eq(doctors.id, Number(doctorId))).limit(1);
      doc = rows[0];
    } else {
      const deptDocs = await db
        .select()
        .from(doctors)
        .where(and(eq(doctors.departmentId, dept.id), eq(doctors.isApproved, true)));
      doc = deptDocs.find((d) => d.status !== 'off_duty') || deptDocs[0];
    }

    if (!doc) {
      return res.status(404).json({ error: 'No active doctors found in this department.' });
    }

    // Resolve or register patient
    let pat: typeof patients.$inferSelect | undefined;
    if (patientId) {
      const rows = await db.select().from(patients).where(eq(patients.id, Number(patientId))).limit(1);
      pat = rows[0];
    } else if (patientCode) {
      const rows = await db
        .select()
        .from(patients)
        .where(eq(patients.patientCode, String(patientCode).trim().toUpperCase()))
        .limit(1);
      pat = rows[0];
      if (!pat) {
        return res.status(404).json({ error: `Patient ID ${patientCode} not found.` });
      }
    } else {
      if (!fullName || !phone) {
        return res.status(400).json({ error: 'Full name and phone number are required for walk-in registration.' });
      }
      const nextCode = `MQ-P-${crypto.randomInt(2000, 9999)}`;
      const [created] = await db
        .insert(patients)
        .values({
          patientCode: nextCode,
          fullName: String(fullName).trim(),
          phone: String(phone).trim(),
          priorityCategory: isEmergency ? 'emergency' : priorityCategory || 'standard',
        })
        .returning();
      pat = created;
    }

    const today = todayISO();
    const visitType: VisitType = isEmergency ? 'emergency' : 'walk_in';
    const prioCat = (isEmergency
      ? 'emergency'
      : priorityCategory || pat.priorityCategory || 'standard') as PriorityCategory;

    const aptCode = `APT-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
    const qrToken = `MQ-REF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const [createdApt] = await db
      .insert(appointments)
      .values({
        appointmentCode: aptCode,
        patientId: pat.id,
        doctorId: doc.id,
        departmentId: dept.id,
        appointmentDate: today,
        appointmentTime: currentHHMM(),
        reason: String(reason || (isEmergency ? 'Emergency Triage' : 'Walk-in OPD Consultation')).trim(),
        visitType,
        status: 'waiting',
        qrToken,
      })
      .returning();

    const seq = await getNextDeptSequence(dept.id, today);
    const tokenNumber = formatTokenNumber(dept.code, seq);
    const prio = assignPriority(visitType, prioCat);

    const [createdToken] = await db
      .insert(tokens)
      .values({
        tokenNumber,
        sequenceNumber: seq,
        tokenDate: today,
        appointmentId: createdApt.id,
        patientId: pat.id,
        doctorId: doc.id,
        departmentId: dept.id,
        priorityTier: prio.priorityTier,
        priorityLabel: prio.priorityLabel,
        baseScore: prio.baseScore,
        status: 'waiting',
        currentStage: 'consultation',
      })
      .returning();

    await db.insert(queueHistory).values({
      tokenId: createdToken.id,
      action: 'issued',
      actorName: req.user?.fullName || 'Hospital Kiosk',
      actorRole: req.user?.role || 'kiosk',
      notes: `Walk-in token ${tokenNumber} issued (${prio.priorityLabel})`,
    });

    await db.insert(bills).values({
      invoiceNumber: `INV-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`,
      appointmentId: createdApt.id,
      patientId: pat.id,
      consultationFee: doc.consultationFee,
      totalAmount: doc.consultationFee,
      status: 'unpaid',
    });

    broadcastEvent('queue:updated', {
      tokenNumber,
      doctorId: doc.id,
      departmentId: dept.id,
    });

    res.status(201).json({
      tokenNumber,
      appointmentCode: aptCode,
      qrToken,
      patientCode: pat.patientCode,
      doctorName: doc.fullName,
      roomNumber: doc.roomNumber,
      departmentName: dept.name,
      priorityLabel: prio.priorityLabel,
      estimatedWaitLabel: isEmergency ? 'Immediate Priority' : '15–25 Minutes',
    });
  } catch (err) {
    console.error('Walk-in error:', err);
    res.status(500).json({ error: 'Failed to generate walk-in token.' });
  }
});

// Call Next Highest-Priority Patient
app.post(
  '/api/queue/call-next',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const { doctorId, startImmediately } = req.body || {};
      const today = todayISO();

      const waitingConditions = [
        eq(tokens.tokenDate, today),
        or(eq(tokens.status, 'waiting'), eq(tokens.status, 'called')),
      ];
      if (doctorId) {
        waitingConditions.push(eq(tokens.doctorId, Number(doctorId)));
      }

      const candidates = await db
        .select()
        .from(tokens)
        .where(and(...waitingConditions));

      if (candidates.length === 0) {
        return res.status(404).json({ error: 'No waiting patients in the selected queue.' });
      }

      const sorted = sortPriorityQueue(
        candidates.map((c) => ({ ...c, status: c.status as TokenStatus }))
      );
      const nextToken = sorted[0];

      const newStatus = startImmediately ? 'in_consultation' : 'called';
      const newAttempts = nextToken.callAttempts + 1;

      await db
        .update(tokens)
        .set({
          status: newStatus,
          callAttempts: newAttempts,
          lastCalledAt: new Date(),
          startedAt: startImmediately ? new Date() : nextToken.startedAt,
        })
        .where(eq(tokens.id, nextToken.id));

      if (nextToken.appointmentId) {
        await db
          .update(appointments)
          .set({
            status: startImmediately ? 'in_consultation' : 'checked_in',
            updatedAt: new Date(),
          })
          .where(eq(appointments.id, nextToken.appointmentId));
      }

      const [doc] = await db.select().from(doctors).where(eq(doctors.id, nextToken.doctorId)).limit(1);
      if (startImmediately && doc) {
        await db.update(doctors).set({ status: 'busy', statusOverride: true }).where(eq(doctors.id, doc.id));
      }

      await db.insert(queueHistory).values({
        tokenId: nextToken.id,
        action: startImmediately ? 'started' : 'called',
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        notes: `Call attempt #${newAttempts} for ${nextToken.tokenNumber}`,
      });

      // Notify patient & upcoming 2 patients
      const [pat] = await db.select().from(patients).where(eq(patients.id, nextToken.patientId)).limit(1);
      if (pat?.userId) {
        await db.insert(notifications).values({
          userId: pat.userId,
          patientId: pat.id,
          type: 'turn_approaching',
          title: `Token ${nextToken.tokenNumber} Called`,
          message: `Please proceed to ${doc?.roomNumber || 'consultation room'} for ${doc?.fullName || 'your consultation'}.`,
          channel: 'in_app',
        });
      }

      for (let i = 1; i <= 2 && i < sorted.length; i++) {
        const aheadTok = sorted[i];
        const [aheadPat] = await db.select().from(patients).where(eq(patients.id, aheadTok.patientId)).limit(1);
        if (aheadPat?.userId) {
          await db.insert(notifications).values({
            userId: aheadPat.userId,
            patientId: aheadPat.id,
            type: 'turn_approaching',
            title: 'Your Turn Is Approaching',
            message: `Token ${aheadTok.tokenNumber}: there ${i === 1 ? 'is 1 patient' : `are ${i} patients`} ahead of you.`,
            channel: 'in_app',
          });
        }
      }

      broadcastEvent('queue:called', {
        tokenNumber: nextToken.tokenNumber,
        doctorName: doc?.fullName || 'Duty Physician',
        roomNumber: doc?.roomNumber || 'Room 1',
        status: newStatus,
      });

      res.json({
        tokenNumber: nextToken.tokenNumber,
        status: newStatus,
        callAttempts: newAttempts,
        doctorName: doc?.fullName || '',
        roomNumber: doc?.roomNumber || '',
      });
    } catch (err) {
      console.error('Call next error:', err);
      res.status(500).json({ error: 'Failed to call next patient.' });
    }
  }
);

app.post(
  '/api/queue/tokens/:id/no-show-call',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const tokenId = Number(req.params.id);
      const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
      if (!tok) return res.status(404).json({ error: 'Token not found.' });

      const outcome = evaluateCallAttempt(tok.callAttempts, tok.priorityTier);

      await db
        .update(tokens)
        .set({
          callAttempts: outcome.nextAttempts,
          status: outcome.nextStatus,
          lastCalledAt: new Date(),
        })
        .where(eq(tokens.id, tokenId));

      await db.insert(queueHistory).values({
        tokenId: tok.id,
        action: outcome.autoSkipped ? 'skipped' : 'called',
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        notes: outcome.autoSkipped
          ? 'Auto-skipped after 3 unanswered calls'
          : `Unanswered call attempt #${outcome.nextAttempts}`,
      });

      broadcastEvent('queue:updated', { tokenId, status: outcome.nextStatus });
      res.json(outcome);
    } catch (err) {
      console.error('No-show call error:', err);
      res.status(500).json({ error: 'Failed to record call attempt.' });
    }
  }
);

app.post(
  '/api/queue/tokens/:id/start',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const tokenId = Number(req.params.id);
      const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
      if (!tok) return res.status(404).json({ error: 'Token not found.' });

      await db
        .update(tokens)
        .set({ status: 'in_consultation', startedAt: new Date(), currentStage: 'consultation' })
        .where(eq(tokens.id, tokenId));

      if (tok.appointmentId) {
        await db
          .update(appointments)
          .set({ status: 'in_consultation', updatedAt: new Date() })
          .where(eq(appointments.id, tok.appointmentId));
      }

      await db
        .update(doctors)
        .set({ status: 'busy', statusOverride: true })
        .where(eq(doctors.id, tok.doctorId));

      await db.insert(queueHistory).values({
        tokenId,
        action: 'started',
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        notes: `Consultation started for ${tok.tokenNumber}`,
      });

      broadcastEvent('queue:updated', { tokenId, status: 'in_consultation' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Start consult error:', err);
      res.status(500).json({ error: 'Failed to start consultation.' });
    }
  }
);

app.post(
  '/api/queue/tokens/:id/skip',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const tokenId = Number(req.params.id);
      const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
      if (!tok) return res.status(404).json({ error: 'Token not found.' });
      if (tok.priorityTier === 1) {
        return res.status(400).json({ error: 'Emergency patients cannot be automatically downgraded or skipped.' });
      }

      await db.update(tokens).set({ status: 'skipped' }).where(eq(tokens.id, tokenId));
      await db.insert(queueHistory).values({
        tokenId,
        action: 'skipped',
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        notes: String(req.body?.reason || 'Temporarily skipped by staff'),
      });

      broadcastEvent('queue:updated', { tokenId, status: 'skipped' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Skip token error:', err);
      res.status(500).json({ error: 'Failed to skip token.' });
    }
  }
);

app.post(
  '/api/queue/tokens/:id/restore',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const tokenId = Number(req.params.id);
      const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
      if (!tok) return res.status(404).json({ error: 'Token not found.' });

      await db
        .update(tokens)
        .set({ status: 'waiting', callAttempts: 0 })
        .where(eq(tokens.id, tokenId));
      if (tok.appointmentId) {
        await db
          .update(appointments)
          .set({ status: 'waiting', updatedAt: new Date() })
          .where(eq(appointments.id, tok.appointmentId));
      }

      await db.insert(queueHistory).values({
        tokenId,
        action: 'restored',
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        notes: 'Restored to active waiting queue',
      });

      broadcastEvent('queue:updated', { tokenId, status: 'waiting' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Restore token error:', err);
      res.status(500).json({ error: 'Failed to restore token.' });
    }
  }
);

app.patch(
  '/api/queue/tokens/:id/stage',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const tokenId = Number(req.params.id);
      const { currentStage, labStageStatus, billingStageStatus, pharmacyStageStatus } = req.body || {};

      const [tok] = await db.select().from(tokens).where(eq(tokens.id, tokenId)).limit(1);
      if (!tok) return res.status(404).json({ error: 'Token not found.' });

      const nextStage = currentStage || tok.currentStage;
      const nextStatus = nextStage === 'completed' ? 'completed' : tok.status;

      await db
        .update(tokens)
        .set({
          currentStage: nextStage,
          labStageStatus: labStageStatus || tok.labStageStatus,
          billingStageStatus: billingStageStatus || tok.billingStageStatus,
          pharmacyStageStatus: pharmacyStageStatus || tok.pharmacyStageStatus,
          status: nextStatus,
          completedAt: nextStage === 'completed' ? new Date() : tok.completedAt,
        })
        .where(eq(tokens.id, tokenId));

      await db.insert(queueHistory).values({
        tokenId,
        action: 'stage_updated',
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        notes: `Stage updated to ${nextStage}`,
      });

      broadcastEvent('queue:updated', { tokenId, currentStage: nextStage });
      res.json({ ok: true });
    } catch (err) {
      console.error('Stage update error:', err);
      res.status(500).json({ error: 'Failed to update service stage.' });
    }
  }
);

// ==================== DOCTORS & CLINICAL ====================
app.patch(
  '/api/doctors/:id/status',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const doctorId = Number(req.params.id);
      const { status, statusOverride, isSessionPaused, delayMinutes } = req.body || {};

      const [doc] = await db.select().from(doctors).where(eq(doctors.id, doctorId)).limit(1);
      if (!doc) return res.status(404).json({ error: 'Doctor not found.' });

      const nextDelay = delayMinutes !== undefined ? Math.max(0, Number(delayMinutes)) : doc.delayMinutes;
      await db
        .update(doctors)
        .set({
          status: status || doc.status,
          statusOverride: statusOverride !== undefined ? Boolean(statusOverride) : true,
          isSessionPaused: isSessionPaused !== undefined ? Boolean(isSessionPaused) : doc.isSessionPaused,
          delayMinutes: nextDelay,
        })
        .where(eq(doctors.id, doctorId));

      // Notify waiting patients if delay increased
      if (delayMinutes !== undefined && Number(delayMinutes) > doc.delayMinutes && Number(delayMinutes) > 0) {
        const waitingTokens = await db
          .select()
          .from(tokens)
          .where(
            and(
              eq(tokens.doctorId, doctorId),
              eq(tokens.tokenDate, todayISO()),
              eq(tokens.status, 'waiting')
            )
          );
        for (const wt of waitingTokens) {
          const [pat] = await db.select().from(patients).where(eq(patients.id, wt.patientId)).limit(1);
          if (pat?.userId) {
            await db.insert(notifications).values({
              userId: pat.userId,
              patientId: pat.id,
              type: 'doctor_delay',
              title: 'Doctor Schedule Delay',
              message: `${doc.fullName} is running ${nextDelay} minutes late. Your wait estimate has updated automatically.`,
              channel: 'in_app',
            });
          }
        }
      }

      broadcastEvent('doctor:updated', { doctorId, status: status || doc.status, delayMinutes: nextDelay });
      res.json({ ok: true });
    } catch (err) {
      console.error('Update doctor status error:', err);
      res.status(500).json({ error: 'Failed to update doctor status.' });
    }
  }
);

app.post(
  '/api/consultations',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthRequest, res) => {
    try {
      const {
        appointmentId,
        tokenId,
        chiefComplaint,
        vitals,
        diagnosis,
        clinicalNotes,
        followUpDate,
        requiresLab,
        labTestName,
        labCharge,
        requiresPharmacy,
        pharmacyCharge,
        medications,
        generalAdvice,
      } = req.body || {};

      if (!appointmentId || !diagnosis || !clinicalNotes) {
        return res.status(400).json({ error: 'Appointment, diagnosis, and clinical notes are required.' });
      }

      const [apt] = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, Number(appointmentId)))
        .limit(1);
      if (!apt) return res.status(404).json({ error: 'Appointment not found.' });

      const [doc] = await db.select().from(doctors).where(eq(doctors.id, apt.doctorId)).limit(1);
      const [pat] = await db.select().from(patients).where(eq(patients.id, apt.patientId)).limit(1);

      const [consult] = await db
        .insert(consultations)
        .values({
          appointmentId: apt.id,
          patientId: apt.patientId,
          doctorId: apt.doctorId,
          chiefComplaint: String(chiefComplaint || apt.reason),
          vitals: String(vitals || 'BP 120/80 mmHg · HR 74 bpm · Temp 98.4°F'),
          diagnosis: String(diagnosis),
          clinicalNotes: String(clinicalNotes),
          followUpDate: String(followUpDate || ''),
          requiresLab: Boolean(requiresLab),
          requiresPharmacy: Boolean(requiresPharmacy || (Array.isArray(medications) && medications.length > 0)),
        })
        .returning();

      let rxCode = null;
      if (Array.isArray(medications) && medications.length > 0) {
        rxCode = `RX-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
        await db.insert(prescriptions).values({
          prescriptionCode: rxCode,
          consultationId: consult.id,
          appointmentId: apt.id,
          patientId: apt.patientId,
          doctorId: apt.doctorId,
          diagnosis: String(diagnosis),
          medications: JSON.stringify(medications),
          generalAdvice: String(generalAdvice || ''),
          issuedDate: todayISO(),
        });
      }

      const addedLabCharge = requiresLab ? Number(labCharge || 750) : 0;
      if (requiresLab && labTestName) {
        await db.insert(laboratoryOrders).values({
          orderCode: `LAB-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`,
          consultationId: consult.id,
          patientId: apt.patientId,
          doctorId: apt.doctorId,
          testName: String(labTestName),
          priority: 'routine',
          status: 'ordered',
          chargeAmount: addedLabCharge,
        });
      }

      const addedPharmacyCharge =
        requiresPharmacy || (Array.isArray(medications) && medications.length > 0)
          ? Number(pharmacyCharge || 480)
          : 0;

      // Update or create bill
      const [existingBill] = await db
        .select()
        .from(bills)
        .where(eq(bills.appointmentId, apt.id))
        .limit(1);

      const consultFee = doc?.consultationFee || 600;
      if (existingBill) {
        await db
          .update(bills)
          .set({
            consultationFee: consultFee,
            labCharges: addedLabCharge,
            pharmacyCharges: addedPharmacyCharge,
            totalAmount: consultFee + addedLabCharge + addedPharmacyCharge + existingBill.otherCharges,
          })
          .where(eq(bills.id, existingBill.id));
      } else {
        await db.insert(bills).values({
          invoiceNumber: `INV-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`,
          appointmentId: apt.id,
          patientId: apt.patientId,
          consultationFee: consultFee,
          labCharges: addedLabCharge,
          pharmacyCharges: addedPharmacyCharge,
          totalAmount: consultFee + addedLabCharge + addedPharmacyCharge,
          status: 'unpaid',
        });
      }

      // Update appointment & token stages
      await db
        .update(appointments)
        .set({ status: 'completed', updatedAt: new Date() })
        .where(eq(appointments.id, apt.id));

      const nextStage = requiresLab
        ? 'laboratory'
        : addedPharmacyCharge > 0
          ? 'billing'
          : 'completed';

      const tokRows = tokenId
        ? await db.select().from(tokens).where(eq(tokens.id, Number(tokenId))).limit(1)
        : await db.select().from(tokens).where(eq(tokens.appointmentId, apt.id)).limit(1);

      if (tokRows[0]) {
        await db
          .update(tokens)
          .set({
            status: 'completed',
            completedAt: new Date(),
            currentStage: nextStage,
            labStageStatus: requiresLab ? 'pending' : 'not_required',
            pharmacyStageStatus: addedPharmacyCharge > 0 ? 'pending' : 'not_required',
          })
          .where(eq(tokens.id, tokRows[0].id));

        await db.insert(queueHistory).values({
          tokenId: tokRows[0].id,
          action: 'completed',
          actorName: req.user!.fullName,
          actorRole: req.user!.role,
          notes: `Consultation completed. Next stage: ${nextStage}`,
        });
      }

      if (doc) {
        await db
          .update(doctors)
          .set({ status: 'available', statusOverride: true })
          .where(eq(doctors.id, doc.id));
      }

      if (pat?.userId) {
        await db.insert(notifications).values({
          userId: pat.userId,
          patientId: pat.id,
          type: 'prescription_ready',
          title: rxCode ? 'Consultation & Digital Prescription Ready' : 'Consultation Completed',
          message: rxCode
            ? `${doc?.fullName || 'Your doctor'} has issued Prescription ${rxCode}. View and download your PDF from the Patient Dashboard.`
            : `Your consultation with ${doc?.fullName || 'your doctor'} is complete. View your invoice in Billing.`,
          channel: 'in_app',
        });
      }

      broadcastEvent('queue:updated', { appointmentId: apt.id, doctorId: apt.doctorId });
      res.status(201).json({ ok: true, consultation: consult, prescriptionCode: rxCode });
    } catch (err) {
      console.error('Consultation save error:', err);
      res.status(500).json({ error: 'Failed to save consultation and prescription.' });
    }
  }
);

// ==================== PATIENTS & MEDICAL RECORDS ====================
app.get(
  '/api/patients',
  requireAuth,
  requireRole('admin', 'doctor', 'receptionist'),
  async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const rows = q
        ? await db
            .select()
            .from(patients)
            .where(
              or(
                ilike(patients.fullName, `%${q}%`),
                ilike(patients.patientCode, `%${q}%`),
                ilike(patients.phone, `%${q}%`)
              )
            )
            .orderBy(desc(patients.id))
        : await db.select().from(patients).orderBy(desc(patients.id));
      res.json(rows);
    } catch (err) {
      console.error('Patients search error:', err);
      res.status(500).json({ error: 'Failed to load patients.' });
    }
  }
);

app.post(
  '/api/patients',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthRequest, res) => {
    try {
      const { fullName, phone, email, dateOfBirth, gender, bloodGroup, address, allergies, priorityCategory } =
        req.body || {};
      if (!fullName || !phone) {
        return res.status(400).json({ error: 'Patient full name and phone are required.' });
      }
      const code = `MQ-P-${crypto.randomInt(2000, 9999)}`;
      const [pat] = await db
        .insert(patients)
        .values({
          patientCode: code,
          fullName: String(fullName).trim(),
          phone: String(phone).trim(),
          email: email ? String(email).trim().toLowerCase() : '',
          dateOfBirth: dateOfBirth || '',
          gender: gender || 'Not specified',
          bloodGroup: bloodGroup || 'O+',
          address: address || '',
          allergies: allergies || 'None recorded',
          priorityCategory: priorityCategory || 'standard',
        })
        .returning();

      await logAudit({
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'PATIENT_CREATED',
        resourceType: 'patient',
        resourceId: code,
      });

      res.status(201).json(pat);
    } catch (err) {
      console.error('Create patient error:', err);
      res.status(500).json({ error: 'Failed to register patient.' });
    }
  }
);

app.get('/api/patients/:id/records', requireAuth, async (req: AuthRequest, res) => {
  try {
    const patientId = Number(req.params.id);
    const user = req.user!;

    const [pat] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!pat) return res.status(404).json({ error: 'Patient not found.' });

    if (user.role === 'patient' && pat.userId !== user.id) {
      return res.status(403).json({ error: 'Access denied to another patient’s medical records.' });
    }
    if (user.role === 'receptionist') {
      return res.status(403).json({ error: 'Clinical medical records are restricted to doctors, admins, and the patient.' });
    }

    const allDocs = await db.select().from(doctors);
    const docMap = new Map(allDocs.map((d) => [d.id, d]));

    const [recList, consultList, rxList, labOrderList, labResList, aptList] = await Promise.all([
      db.select().from(medicalRecords).where(eq(medicalRecords.patientId, patientId)).orderBy(desc(medicalRecords.id)),
      db.select().from(consultations).where(eq(consultations.patientId, patientId)).orderBy(desc(consultations.id)),
      db.select().from(prescriptions).where(eq(prescriptions.patientId, patientId)).orderBy(desc(prescriptions.id)),
      db.select().from(laboratoryOrders).where(eq(laboratoryOrders.patientId, patientId)).orderBy(desc(laboratoryOrders.id)),
      db.select().from(labResults).where(eq(labResults.patientId, patientId)).orderBy(desc(labResults.id)),
      db.select().from(appointments).where(eq(appointments.patientId, patientId)).orderBy(desc(appointments.id)),
    ]);

    // Log access for sensitive medical records compliance
    await logAudit({
      actorUserId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'MEDICAL_RECORD_ACCESSED',
      resourceType: 'patient_records',
      resourceId: pat.patientCode,
      details: `Viewed clinical history for ${pat.patientCode}`,
    });

    res.json({
      patient: pat,
      records: recList,
      consultations: consultList.map((c) => ({
        ...c,
        doctorName: docMap.get(c.doctorId)?.fullName || 'Doctor',
      })),
      prescriptions: rxList.map((r) => ({
        ...r,
        doctorName: docMap.get(r.doctorId)?.fullName || 'Doctor',
        doctorQualification: docMap.get(r.doctorId)?.qualification || '',
        medicationsParsed: JSON.parse(r.medications),
      })),
      labOrders: labOrderList.map((o) => ({
        ...o,
        doctorName: docMap.get(o.doctorId)?.fullName || 'Doctor',
        result: labResList.find((lr) => lr.labOrderId === o.id) || null,
      })),
      appointments: aptList,
    });
  } catch (err) {
    console.error('Patient records error:', err);
    res.status(500).json({ error: 'Failed to load patient medical records.' });
  }
});

app.post(
  '/api/patients/:id/records',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthRequest, res) => {
    try {
      const patientId = Number(req.params.id);
      const { recordType, title, summary, recordedDate, attachmentLabel } = req.body || {};
      if (!title || !summary) {
        return res.status(400).json({ error: 'Record title and clinical summary are required.' });
      }

      const [doc] = await db.select().from(doctors).where(eq(doctors.userId, req.user!.id)).limit(1);

      const [rec] = await db
        .insert(medicalRecords)
        .values({
          patientId,
          doctorId: doc?.id || null,
          recordType: recordType || 'report',
          title: String(title).trim(),
          summary: String(summary).trim(),
          recordedDate: recordedDate || todayISO(),
          attachmentLabel: attachmentLabel || 'Uploaded Clinical Record',
        })
        .returning();

      res.status(201).json(rec);
    } catch (err) {
      console.error('Add medical record error:', err);
      res.status(500).json({ error: 'Failed to add medical record.' });
    }
  }
);

// ==================== PRESCRIPTIONS & BILLING ====================
app.get('/api/prescriptions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const allRx = await db.select().from(prescriptions).orderBy(desc(prescriptions.id));
    const allDocs = await db.select().from(doctors);
    const allPatients = await db.select().from(patients);

    const docMap = new Map(allDocs.map((d) => [d.id, d]));
    const patMap = new Map(allPatients.map((p) => [p.id, p]));

    let filtered = allRx;
    if (user.role === 'patient') {
      const pat = allPatients.find((p) => p.userId === user.id);
      filtered = pat ? allRx.filter((r) => r.patientId === pat.id) : [];
    } else if (user.role === 'doctor') {
      const doc = allDocs.find((d) => d.userId === user.id);
      filtered = doc ? allRx.filter((r) => r.doctorId === doc.id) : [];
    } else if (user.role === 'receptionist') {
      return res.status(403).json({ error: 'Prescriptions are restricted to patients and clinicians.' });
    }

    res.json(
      filtered.map((rx) => {
        const doc = docMap.get(rx.doctorId);
        const pat = patMap.get(rx.patientId);
        return {
          ...rx,
          doctorName: doc?.fullName || 'Doctor',
          doctorQualification: doc?.qualification || '',
          patientName: pat?.fullName || 'Patient',
          patientCode: pat?.patientCode || '',
          medicationsParsed: JSON.parse(rx.medications),
        };
      })
    );
  } catch (err) {
    console.error('Prescriptions fetch error:', err);
    res.status(500).json({ error: 'Failed to load prescriptions.' });
  }
});

app.get('/api/bills', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const allBills = await db.select().from(bills).orderBy(desc(bills.id));
    const allPayments = await db.select().from(payments).orderBy(desc(payments.id));
    const allPatients = await db.select().from(patients);
    const patMap = new Map(allPatients.map((p) => [p.id, p]));

    let filtered = allBills;
    if (user.role === 'patient') {
      const pat = allPatients.find((p) => p.userId === user.id);
      filtered = pat ? allBills.filter((b) => b.patientId === pat.id) : [];
    }

    res.json(
      filtered.map((b) => {
        const pat = patMap.get(b.patientId);
        const payment = allPayments.find((p) => p.billId === b.id) || null;
        return {
          ...b,
          patientName: pat?.fullName || 'Patient',
          patientCode: pat?.patientCode || '',
          payment,
        };
      })
    );
  } catch (err) {
    console.error('Bills fetch error:', err);
    res.status(500).json({ error: 'Failed to load bills.' });
  }
});

app.post('/api/bills/:id/pay', requireAuth, async (req: AuthRequest, res) => {
  try {
    const billId = Number(req.params.id);
    const { method } = req.body || {};
    const user = req.user!;

    const [bill] = await db.select().from(bills).where(eq(bills.id, billId)).limit(1);
    if (!bill) return res.status(404).json({ error: 'Invoice not found.' });
    if (bill.status === 'paid') return res.status(400).json({ error: 'Invoice is already paid.' });

    if (user.role === 'patient') {
      const [pat] = await db.select().from(patients).where(eq(patients.userId, user.id)).limit(1);
      if (!pat || pat.id !== bill.patientId) {
        return res.status(403).json({ error: 'Not authorized to pay this invoice.' });
      }
    }

    const txRef = `SIM-TXN-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
    const [payment] = await db
      .insert(payments)
      .values({
        billId: bill.id,
        patientId: bill.patientId,
        amount: bill.totalAmount,
        method: method || 'simulated_card',
        transactionRef: txRef,
        isSimulated: true,
      })
      .returning();

    await db.update(bills).set({ status: 'paid' }).where(eq(bills.id, bill.id));

    if (bill.appointmentId) {
      await db
        .update(tokens)
        .set({ billingStageStatus: 'paid' })
        .where(eq(tokens.appointmentId, bill.appointmentId));
    }

    await logAudit({
      actorUserId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'SIMULATED_PAYMENT_RECORDED',
      resourceType: 'bill',
      resourceId: bill.invoiceNumber,
      details: `Simulated payment ${txRef} for ₹${bill.totalAmount}`,
    });

    broadcastEvent('queue:updated', { billId: bill.id });
    res.json({ ok: true, payment });
  } catch (err) {
    console.error('Pay bill error:', err);
    res.status(500).json({ error: 'Payment simulation failed.' });
  }
});

// ==================== NOTIFICATIONS ====================
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const rows =
      user.role === 'admin'
        ? await db.select().from(notifications).orderBy(desc(notifications.id)).limit(40)
        : await db
            .select()
            .from(notifications)
            .where(eq(notifications.userId, user.id))
            .orderBy(desc(notifications.id))
            .limit(30);
    res.json(rows);
  } catch (err) {
    console.error('Notifications fetch error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

app.post(
  '/api/notifications/broadcast',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const { title, message } = req.body || {};
      if (!title || !message) {
        return res.status(400).json({ error: 'Title and message are required.' });
      }
      const allUsers = await db.select().from(users);
      for (const u of allUsers) {
        await db.insert(notifications).values({
          userId: u.id,
          type: 'reminder',
          title: String(title).trim(),
          message: String(message).trim(),
          channel: 'in_app',
        });
      }
      broadcastEvent('notification:broadcast', { title, message });
      res.status(201).json({ ok: true, count: allUsers.length });
    } catch (err) {
      console.error('Broadcast notification error:', err);
      res.status(500).json({ error: 'Failed to broadcast notification.' });
    }
  }
);

// ==================== ADMIN MANAGEMENT & ANALYTICS ====================
app.get('/api/admin/overview', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const today = todayISO();
    const [allPatients, allDocs, allDepts, allApts, allTokens, allBills, logs] = await Promise.all([
      db.select().from(patients),
      db.select().from(doctors),
      db.select().from(departments),
      db.select().from(appointments),
      db.select().from(tokens),
      db.select().from(bills),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(30),
    ]);

    const todayApts = allApts.filter((a) => a.appointmentDate === today);
    const onDutyDoctors = allDocs.filter(
      (d) => d.isApproved && d.status !== 'off_duty'
    ).length;

    const totalRevenue = allBills
      .filter((b) => b.status === 'paid')
      .reduce((acc, b) => acc + b.totalAmount, 0);

    const byDept = allDepts.map((dept) => ({
      name: dept.name,
      code: dept.code,
      appointments: allApts.filter((a) => a.departmentId === dept.id).length,
      waiting: allTokens.filter(
        (t) => t.departmentId === dept.id && t.tokenDate === today && (t.status === 'waiting' || t.status === 'called')
      ).length,
    }));

    const availableSlotsEstimate = Math.max(0, onDutyDoctors * 24 - todayApts.filter((a) => a.status !== 'cancelled').length);

    res.json({
      kpis: {
        totalPatients: allPatients.length,
        totalDoctors: allDocs.length,
        onDutyDoctors,
        availableSlotsToday: availableSlotsEstimate,
        todaysAppointments: todayApts.length,
        completedConsultations: allApts.filter((a) => a.status === 'completed').length,
        pendingAppointments: allApts.filter((a) => a.status === 'confirmed' || a.status === 'waiting' || a.status === 'checked_in').length,
        cancelledAppointments: allApts.filter((a) => a.status === 'cancelled').length,
        collectedRevenue: totalRevenue,
      },
      byDepartment: byDept,
      auditLogs: logs,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

app.post('/api/admin/doctors', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const {
      fullName,
      email,
      departmentId,
      qualification,
      specialization,
      experienceYears,
      consultationFee,
      roomNumber,
      bio,
    } = req.body || {};

    if (!fullName || !email || !departmentId || !qualification || !specialization || !roomNumber) {
      return res.status(400).json({ error: 'All required doctor profile fields must be completed.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const passHash = await bcrypt.hash('MediQueue@2026', 10);

    let [docUser] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (!docUser) {
      const [created] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash: passHash,
          fullName: String(fullName).trim(),
          role: 'doctor',
          status: 'active',
        })
        .returning();
      docUser = created;
    }

    const [createdDoc] = await db
      .insert(doctors)
      .values({
        userId: docUser.id,
        departmentId: Number(departmentId),
        fullName: String(fullName).trim(),
        email: normalizedEmail,
        qualification: String(qualification).trim(),
        specialization: String(specialization).trim(),
        experienceYears: Number(experienceYears || 5),
        consultationFee: Number(consultationFee || 650),
        roomNumber: String(roomNumber).trim(),
        bio: bio ? String(bio).trim() : '',
        status: 'available',
        statusOverride: true,
        isApproved: true,
      })
      .returning();

    // Create default Mon-Sat schedules
    for (let day = 1; day <= 6; day++) {
      await db.insert(doctorSchedules).values({
        doctorId: createdDoc.id,
        dayOfWeek: day,
        startTime: '09:00',
        endTime: '17:00',
        breakStart: '13:00',
        breakEnd: '14:00',
        slotDurationMinutes: 15,
        isActive: true,
      });
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'DOCTOR_ADDED',
      resourceType: 'doctor',
      resourceId: String(createdDoc.id),
      details: `${createdDoc.fullName} (${createdDoc.specialization})`,
    });

    res.status(201).json(createdDoc);
  } catch (err) {
    console.error('Add doctor error:', err);
    res.status(500).json({ error: 'Failed to create doctor profile.' });
  }
});

app.patch('/api/admin/doctors/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { isApproved, consultationFee, roomNumber, status, avgConsultMinutes } = req.body || {};
    const [doc] = await db.select().from(doctors).where(eq(doctors.id, id)).limit(1);
    if (!doc) return res.status(404).json({ error: 'Doctor not found.' });

    const [updated] = await db
      .update(doctors)
      .set({
        isApproved: isApproved !== undefined ? Boolean(isApproved) : doc.isApproved,
        consultationFee: consultationFee !== undefined ? Number(consultationFee) : doc.consultationFee,
        roomNumber: roomNumber !== undefined ? String(roomNumber) : doc.roomNumber,
        status: status !== undefined ? String(status) : doc.status,
        avgConsultMinutes: avgConsultMinutes !== undefined ? Number(avgConsultMinutes) : doc.avgConsultMinutes,
      })
      .where(eq(doctors.id, id))
      .returning();

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'DOCTOR_UPDATED',
      resourceType: 'doctor',
      resourceId: String(id),
      details: `Approval: ${updated.isApproved}, Status: ${updated.status}`,
    });

    broadcastEvent('doctor:updated', { doctorId: id });
    res.json(updated);
  } catch (err) {
    console.error('Update doctor error:', err);
    res.status(500).json({ error: 'Failed to update doctor.' });
  }
});

app.delete('/api/admin/doctors/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db.update(doctors).set({ isApproved: false, status: 'off_duty' }).where(eq(doctors.id, id));
    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'DOCTOR_DEACTIVATED',
      resourceType: 'doctor',
      resourceId: String(id),
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete doctor error:', err);
    res.status(500).json({ error: 'Failed to deactivate doctor.' });
  }
});

app.post('/api/admin/departments', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { name, code, description, floor, headDoctorName } = req.body || {};
    if (!name || !code || !description || !floor) {
      return res.status(400).json({ error: 'Name, code, floor, and description are required.' });
    }
    const [dept] = await db
      .insert(departments)
      .values({
        name: String(name).trim(),
        code: String(code).trim().toUpperCase(),
        description: String(description).trim(),
        floor: String(floor).trim(),
        headDoctorName: String(headDoctorName || '').trim(),
      })
      .returning();
    res.status(201).json(dept);
  } catch (err) {
    console.error('Add department error:', err);
    res.status(500).json({ error: 'Failed to add department.' });
  }
});

app.get('/api/admin/staff', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const staff = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        role: users.role,
        status: users.status,
      })
      .from(users)
      .where(or(eq(users.role, 'receptionist'), eq(users.role, 'admin')));
    res.json(staff);
  } catch (err) {
    console.error('Staff list error:', err);
    res.status(500).json({ error: 'Failed to load staff.' });
  }
});

app.post('/api/admin/staff', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const { fullName, email, phone, role } = req.body || {};
    if (!fullName || !email) {
      return res.status(400).json({ error: 'Staff name and email are required.' });
    }
    const passwordHash = await bcrypt.hash('MediQueue@2026', 10);
    const [created] = await db
      .insert(users)
      .values({
        fullName: String(fullName).trim(),
        email: String(email).trim().toLowerCase(),
        phone: String(phone || '').trim(),
        role: role === 'admin' ? 'admin' : 'receptionist',
        passwordHash,
        status: 'active',
      })
      .returning();
    res.status(201).json({
      id: created.id,
      fullName: created.fullName,
      email: created.email,
      phone: created.phone,
      role: created.role,
      status: created.status,
    });
  } catch (err) {
    console.error('Create staff error:', err);
    res.status(500).json({ error: 'Failed to create staff member.' });
  }
});

// ==================== VITE / STATIC SERVING ====================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`MediQueue server listening on http://localhost:${port}`);
  });
}

startServer();
