import bcrypt from 'bcryptjs';
import { count } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';
import { assignPriority, formatTokenNumber } from '../lib/queueEngine.ts';

let seedPromise: Promise<void> | null = null;

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ value: deptCount }] = await db
    .select({ value: count() })
    .from(departments);

  if (Number(deptCount) > 0) {
    return;
  }

  const today = todayISO();
  const tomorrow = addDaysISO(1);
  const yesterday = addDaysISO(-1);
  const demoPassHash = await bcrypt.hash('MediQueue@2026', 10);

  // 1. Seed 8 Departments
  const deptData = [
    {
      name: 'Cardiology',
      code: 'C',
      description: 'Interventional cardiology, non-invasive diagnostics, preventive heart care, and arrhythmia clinics.',
      floor: '2nd Floor · East Wing',
      headDoctorName: 'Dr. Raj Sharma',
    },
    {
      name: 'Orthopedics',
      code: 'O',
      description: 'Joint replacement, sports injury rehabilitation, spine care, and trauma orthopedics.',
      floor: '3rd Floor · West Wing',
      headDoctorName: 'Dr. David Evans',
    },
    {
      name: 'General Medicine',
      code: 'G',
      description: 'Primary internal medicine, chronic disease management, fever clinic, and preventive screenings.',
      floor: '1st Floor · Central Atrium',
      headDoctorName: 'Dr. Vikram Verma',
    },
    {
      name: 'Pediatrics',
      code: 'P',
      description: 'Child wellness, pediatric immunizations, neonatal follow-up, and adolescent medicine.',
      floor: '2nd Floor · North Wing',
      headDoctorName: 'Dr. Sarah Jenkins',
    },
    {
      name: 'Dermatology',
      code: 'D',
      description: 'Clinical dermatology, allergy testing, pediatric skin care, and dermatologic procedures.',
      floor: '1st Floor · East Wing',
      headDoctorName: 'Dr. Meera Nair',
    },
    {
      name: 'Neurology',
      code: 'N',
      description: 'Stroke rehabilitation, migraine clinic, epilepsy monitoring, and neuromuscular care.',
      floor: '4th Floor · East Wing',
      headDoctorName: 'Dr. Evelyn Reed',
    },
    {
      name: 'Gynecology',
      code: 'GY',
      description: 'Maternity care, prenatal monitoring, women’s wellness, and minimally invasive gynecology.',
      floor: '3rd Floor · North Wing',
      headDoctorName: 'Dr. Kavita Rao',
    },
    {
      name: 'ENT',
      code: 'E',
      description: 'Ear, nose, and throat microsurgery, audiology, sinus clinics, and voice therapy.',
      floor: '1st Floor · West Wing',
      headDoctorName: 'Dr. Arjun Malhotra',
    },
  ];

  const insertedDepts = await db.insert(departments).values(deptData).returning();
  const deptByCode = new Map(insertedDepts.map((d) => [d.code, d]));

  // 2. Seed Core Users (Admin, Receptionist, Demo Doctor, Demo Patient)
  const insertedUsers = await db
    .insert(users)
    .values([
      {
        email: 'admin@mediqueue.demo',
        passwordHash: demoPassHash,
        fullName: 'Dr. Ananya Deshmukh (Admin)',
        phone: '+91-98000-10001',
        role: 'admin',
        status: 'active',
      },
      {
        email: 'reception@mediqueue.demo',
        passwordHash: demoPassHash,
        fullName: 'Priya Menon (Front Desk)',
        phone: '+91-98000-10002',
        role: 'receptionist',
        status: 'active',
      },
      {
        email: 'sharma.cardio@mediqueue.demo',
        passwordHash: demoPassHash,
        fullName: 'Dr. Raj Sharma',
        phone: '+91-98000-20001',
        role: 'doctor',
        status: 'active',
      },
      {
        email: 'patient@mediqueue.demo',
        passwordHash: demoPassHash,
        fullName: 'Aarav Kulkarni',
        phone: '+91-98111-30001',
        role: 'patient',
        status: 'active',
      },
    ])
    .returning();

  const doctorPrimaryUser = insertedUsers.find((u) => u.email === 'sharma.cardio@mediqueue.demo')!;
  const demoPatientUser = insertedUsers.find((u) => u.email === 'patient@mediqueue.demo')!;

  // 3. Seed 12 Fictional Doctors + Doctor Users for login
  const doctorProfiles = [
    {
      userId: doctorPrimaryUser.id,
      deptCode: 'C',
      fullName: 'Dr. Raj Sharma',
      email: 'sharma.cardio@mediqueue.demo',
      qualification: 'MD, DM (Cardiology)',
      specialization: 'Interventional Cardiology',
      experienceYears: 18,
      consultationFee: 900,
      roomNumber: 'Room 201',
      avatarUrl: '/src/assets/images/doctor_cardiology_1795849372798.jpg',
      bio: 'Senior Consultant Cardiologist specializing in preventive heart care, echocardiography, and hypertension clinics.',
      status: 'busy',
      statusOverride: true,
      avgConsultMinutes: 14,
      delayMinutes: 0,
    },
    {
      deptCode: 'C',
      fullName: 'Dr. Neha Kapoor',
      email: 'kapoor.cardio@mediqueue.demo',
      qualification: 'MD, DNB (Cardiology)',
      specialization: 'Non-Invasive Cardiology',
      experienceYears: 11,
      consultationFee: 800,
      roomNumber: 'Room 204',
      avatarUrl: '',
      bio: 'Specializes in cardiac imaging, stress testing, and women’s cardiovascular wellness.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 12,
      delayMinutes: 0,
    },
    {
      deptCode: 'O',
      fullName: 'Dr. David Evans',
      email: 'evans.ortho@mediqueue.demo',
      qualification: 'MS (Orthopedics), FRCS',
      specialization: 'Joint Replacement & Sports Injury',
      experienceYears: 20,
      consultationFee: 850,
      roomNumber: 'Room 302',
      avatarUrl: '/src/assets/images/doctor_orthopedics_1795849371927.jpg',
      bio: 'Chief of Orthopedics focusing on arthroscopy, knee rehabilitation, and complex fracture care.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 15,
      delayMinutes: 0,
    },
    {
      deptCode: 'O',
      fullName: 'Dr. Rohan Iyer',
      email: 'iyer.ortho@mediqueue.demo',
      qualification: 'MS (Ortho), Fellowship Spine',
      specialization: 'Spine & Trauma Care',
      experienceYears: 9,
      consultationFee: 700,
      roomNumber: 'Room 305',
      avatarUrl: '',
      bio: 'Focuses on minimally invasive spine management and ergonomic posture clinics.',
      status: 'on_break',
      statusOverride: true,
      avgConsultMinutes: 12,
      delayMinutes: 0,
    },
    {
      deptCode: 'G',
      fullName: 'Dr. Vikram Verma',
      email: 'verma.med@mediqueue.demo',
      qualification: 'MD (Internal Medicine)',
      specialization: 'Internal Medicine & Diabetology',
      experienceYears: 15,
      consultationFee: 500,
      roomNumber: 'Room 101',
      avatarUrl: '',
      bio: 'Comprehensive adult primary care, metabolic disorders, and seasonal acute illness clinic.',
      status: 'busy',
      statusOverride: true,
      avgConsultMinutes: 10,
      delayMinutes: 10,
    },
    {
      deptCode: 'G',
      fullName: 'Dr. Farah Siddiqui',
      email: 'siddiqui.med@mediqueue.demo',
      qualification: 'MBBS, MD (General Medicine)',
      specialization: 'Preventive & Family Medicine',
      experienceYears: 8,
      consultationFee: 450,
      roomNumber: 'Room 104',
      avatarUrl: '',
      bio: 'Dedicated to preventive health checks, thyroid management, and acute outpatient triage.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 10,
      delayMinutes: 0,
    },
    {
      deptCode: 'P',
      fullName: 'Dr. Sarah Jenkins',
      email: 'jenkins.peds@mediqueue.demo',
      qualification: 'MD (Pediatrics), FAAP',
      specialization: 'Pediatric & Adolescent Care',
      experienceYears: 12,
      consultationFee: 650,
      roomNumber: 'Room 210',
      avatarUrl: '/src/assets/images/doctor_pediatrics_1795849372595.jpg',
      bio: 'Lead Pediatrician providing child growth tracking, immunizations, and respiratory care.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 12,
      delayMinutes: 0,
    },
    {
      deptCode: 'D',
      fullName: 'Dr. Meera Nair',
      email: 'nair.derm@mediqueue.demo',
      qualification: 'MD (Dermatology, Venereology)',
      specialization: 'Clinical Dermatology',
      experienceYears: 10,
      consultationFee: 600,
      roomNumber: 'Room 112',
      avatarUrl: '',
      bio: 'Focuses on eczema, dermatologic allergies, and evidence-based skin therapeutics.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 10,
      delayMinutes: 0,
    },
    {
      deptCode: 'N',
      fullName: 'Dr. Evelyn Reed',
      email: 'reed.neuro@mediqueue.demo',
      qualification: 'MD, DM (Neurology)',
      specialization: 'Neurology & Headache Clinic',
      experienceYears: 14,
      consultationFee: 950,
      roomNumber: 'Room 401',
      avatarUrl: '/src/assets/images/doctor_neurology_1795849372705.jpg',
      bio: 'Consultant Neurologist managing stroke follow-ups, migraine protocols, and neuropathies.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 16,
      delayMinutes: 0,
    },
    {
      deptCode: 'GY',
      fullName: 'Dr. Kavita Rao',
      email: 'rao.gyn@mediqueue.demo',
      qualification: 'MS (OB-GYN), FICOG',
      specialization: 'Obstetrics & Maternity Care',
      experienceYears: 16,
      consultationFee: 750,
      roomNumber: 'Room 312',
      avatarUrl: '',
      bio: 'High-risk pregnancy care, antenatal wellness, and comprehensive women’s health.',
      status: 'emergency',
      statusOverride: true,
      avgConsultMinutes: 15,
      delayMinutes: 15,
    },
    {
      deptCode: 'E',
      fullName: 'Dr. Arjun Malhotra',
      email: 'malhotra.ent@mediqueue.demo',
      qualification: 'MS (ENT), DLO',
      specialization: 'Otology & Sinus Care',
      experienceYears: 13,
      consultationFee: 600,
      roomNumber: 'Room 118',
      avatarUrl: '',
      bio: 'Endoscopic sinus diagnostics, vertigo management, and pediatric ENT care.',
      status: 'available',
      statusOverride: true,
      avgConsultMinutes: 11,
      delayMinutes: 0,
    },
    {
      deptCode: 'G',
      fullName: 'Dr. Sanjay Gupta',
      email: 'gupta.med@mediqueue.demo',
      qualification: 'MD (Medicine), FICP',
      specialization: 'Geriatric & Chronic Care',
      experienceYears: 22,
      consultationFee: 550,
      roomNumber: 'Room 108',
      avatarUrl: '',
      bio: 'Senior physician focused on geriatric medicine, polypharmacy review, and cardiac risk reduction.',
      status: 'off_duty',
      statusOverride: true,
      avgConsultMinutes: 12,
      delayMinutes: 0,
    },
  ];

  const insertedDoctors: Array<typeof doctors.$inferSelect> = [];
  for (const doc of doctorProfiles) {
    let uid = doc.userId;
    if (!uid) {
      const [docUser] = await db
        .insert(users)
        .values({
          email: doc.email,
          passwordHash: demoPassHash,
          fullName: doc.fullName,
          phone: '+91-98000-20099',
          role: 'doctor',
          status: 'active',
        })
        .returning();
      uid = docUser.id;
    }

    const dept = deptByCode.get(doc.deptCode)!;
    const [createdDoc] = await db
      .insert(doctors)
      .values({
        userId: uid,
        departmentId: dept.id,
        fullName: doc.fullName,
        email: doc.email,
        qualification: doc.qualification,
        specialization: doc.specialization,
        experienceYears: doc.experienceYears,
        consultationFee: doc.consultationFee,
        roomNumber: doc.roomNumber,
        avatarUrl: doc.avatarUrl,
        bio: doc.bio,
        status: doc.status,
        statusOverride: doc.statusOverride,
        avgConsultMinutes: doc.avgConsultMinutes,
        isApproved: true,
        isSessionPaused: false,
        delayMinutes: doc.delayMinutes,
      })
      .returning();
    insertedDoctors.push(createdDoc);
  }

  // 4. Seed Weekly Doctor Schedules (Mon-Sat for all doctors, Sun for emergency/general)
  const scheduleRows: Array<typeof doctorSchedules.$inferInsert> = [];
  for (const doc of insertedDoctors) {
    for (let day = 0; day <= 6; day++) {
      if (day === 0 && doc.fullName !== 'Dr. Vikram Verma' && doc.fullName !== 'Dr. Kavita Rao') {
        continue;
      }
      scheduleRows.push({
        doctorId: doc.id,
        dayOfWeek: day,
        startTime: doc.fullName === 'Dr. Sanjay Gupta' ? '16:00' : '09:00',
        endTime: doc.fullName === 'Dr. Sanjay Gupta' ? '20:00' : '17:30',
        breakStart: '13:00',
        breakEnd: '14:00',
        slotDurationMinutes: 15,
        isActive: true,
      });
    }
  }
  await db.insert(doctorSchedules).values(scheduleRows);

  // 5. Seed 26 Fictional Patients
  const fictionalPatients = [
    { userId: demoPatientUser.id, patientCode: 'MQ-P-1001', fullName: 'Aarav Kulkarni', email: 'patient@mediqueue.demo', phone: '+91-98111-30001', dateOfBirth: '1991-04-12', gender: 'Male', bloodGroup: 'B+', address: '42 Indiranagar 2nd Stage, Bengaluru', emergencyContact: 'Rhea Kulkarni (+91-98111-30099)', allergies: 'Penicillin (mild rash)', chronicConditions: 'Mild Hypertension', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1002', fullName: 'Rameshwar Joshi', email: 'ramesh.joshi@fictional.demo', phone: '+91-98111-30002', dateOfBirth: '1954-09-18', gender: 'Male', bloodGroup: 'O+', address: '18 Jayanagar Block 4, Bengaluru', emergencyContact: 'Sunita Joshi', allergies: 'None recorded', chronicConditions: 'Atrial Fibrillation', priorityCategory: 'senior' },
    { patientCode: 'MQ-P-1003', fullName: 'Nandini Krishnan', email: 'nandini.k@fictional.demo', phone: '+91-98111-30003', dateOfBirth: '1995-02-22', gender: 'Female', bloodGroup: 'A+', address: '12 Koramangala, Bengaluru', emergencyContact: 'Karthik Krishnan', allergies: 'Sulfa drugs', chronicConditions: 'Prenatal 2nd Trimester', priorityCategory: 'pregnant' },
    { patientCode: 'MQ-P-1004', fullName: 'Kabir Mehta', email: 'kabir.m@fictional.demo', phone: '+91-98111-30004', dateOfBirth: '1986-07-04', gender: 'Male', bloodGroup: 'AB+', address: '77 HSR Layout, Bengaluru', emergencyContact: 'Simran Mehta', allergies: 'None recorded', chronicConditions: 'Asthma', priorityCategory: 'emergency' },
    { patientCode: 'MQ-P-1005', fullName: 'Lakshmi Venkatesh', email: 'lakshmi.v@fictional.demo', phone: '+91-98111-30005', dateOfBirth: '1950-11-30', gender: 'Female', bloodGroup: 'O-', address: '9 Malleswaram, Bengaluru', emergencyContact: 'Prakash V', allergies: 'Aspirin', chronicConditions: 'Osteoarthritis', priorityCategory: 'senior' },
    { patientCode: 'MQ-P-1006', fullName: 'Siddharth Bose', email: 'siddharth.b@fictional.demo', phone: '+91-98111-30006', dateOfBirth: '1989-03-14', gender: 'Male', bloodGroup: 'B-', address: '21 Whitefield, Bengaluru', emergencyContact: 'Ankita Bose', allergies: 'None recorded', chronicConditions: 'None', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1007', fullName: 'Zoya Khan', email: 'zoya.k@fictional.demo', phone: '+91-98111-30007', dateOfBirth: '2018-06-19', gender: 'Female', bloodGroup: 'A+', address: '55 Frazer Town, Bengaluru', emergencyContact: 'Imran Khan', allergies: 'Peanuts', chronicConditions: 'None', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1008', fullName: 'Harishankar Patel', email: 'hari.p@fictional.demo', phone: '+91-98111-30008', dateOfBirth: '1978-12-08', gender: 'Male', bloodGroup: 'O+', address: '104 Sadashivanagar, Bengaluru', emergencyContact: 'Meena Patel', allergies: 'None recorded', chronicConditions: 'Type 2 Diabetes', priorityCategory: 'disabled' },
    { patientCode: 'MQ-P-1009', fullName: 'Ishita Banerjee', email: 'ishita.b@fictional.demo', phone: '+91-98111-30009', dateOfBirth: '1993-08-25', gender: 'Female', bloodGroup: 'B+', address: '31 BTM Layout, Bengaluru', emergencyContact: 'Arnab Banerjee', allergies: 'Latex', chronicConditions: 'Migraine', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1010', fullName: 'Devendra Chauhan', email: 'dev.c@fictional.demo', phone: '+91-98111-30010', dateOfBirth: '1982-01-11', gender: 'Male', bloodGroup: 'A-', address: '88 Hebbal, Bengaluru', emergencyContact: 'Pooja Chauhan', allergies: 'None recorded', chronicConditions: 'Lower back disc bulge', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1011', fullName: 'Anjali Deshpande', email: 'anjali.d@fictional.demo', phone: '+91-98111-30011', dateOfBirth: '1957-05-03', gender: 'Female', bloodGroup: 'O+', address: '14 Basavanagudi, Bengaluru', emergencyContact: 'Milind Deshpande', allergies: 'Iodine contrast', chronicConditions: 'Hypothyroidism', priorityCategory: 'senior' },
    { patientCode: 'MQ-P-1012', fullName: 'Tarun Aggarwal', email: 'tarun.a@fictional.demo', phone: '+91-98111-30012', dateOfBirth: '1997-10-16', gender: 'Male', bloodGroup: 'AB-', address: '65 Bellandur, Bengaluru', emergencyContact: 'Nidhi Aggarwal', allergies: 'None recorded', chronicConditions: 'Seasonal allergic rhinitis', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1013', fullName: 'Maya Subramanian', email: 'maya.s@fictional.demo', phone: '+91-98111-30013', dateOfBirth: '1990-09-09', gender: 'Female', bloodGroup: 'A+', address: '28 JP Nagar, Bengaluru', emergencyContact: 'Vivek Subramanian', allergies: 'None recorded', chronicConditions: 'Gestational monitoring', priorityCategory: 'pregnant' },
    { patientCode: 'MQ-P-1014', fullName: 'Pranav Nambiar', email: 'pranav.n@fictional.demo', phone: '+91-98111-30014', dateOfBirth: '1985-04-28', gender: 'Male', bloodGroup: 'B+', address: '49 Marathahalli, Bengaluru', emergencyContact: 'Deepa Nambiar', allergies: 'None recorded', chronicConditions: 'None', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1015', fullName: 'Gaurav Saxena', email: 'gaurav.s@fictional.demo', phone: '+91-98111-30015', dateOfBirth: '1975-03-17', gender: 'Male', bloodGroup: 'O+', address: '71 Rajajinagar, Bengaluru', emergencyContact: 'Kavya Saxena', allergies: 'Dust mites', chronicConditions: 'Chronic Sinusitis', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1016', fullName: 'Shruti Hegde', email: 'shruti.h@fictional.demo', phone: '+91-98111-30016', dateOfBirth: '2001-12-01', gender: 'Female', bloodGroup: 'A+', address: '16 Yelahanka, Bengaluru', emergencyContact: 'Mohan Hegde', allergies: 'None recorded', chronicConditions: 'Eczema', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1017', fullName: 'Vikrant Bedi', email: 'vikrant.b@fictional.demo', phone: '+91-98111-30017', dateOfBirth: '1952-08-14', gender: 'Male', bloodGroup: 'B+', address: '83 Richmond Town, Bengaluru', emergencyContact: 'Sonia Bedi', allergies: 'None recorded', chronicConditions: 'Hypertension', priorityCategory: 'senior' },
    { patientCode: 'MQ-P-1018', fullName: 'Aditi Kulkarni', email: 'aditi.k@fictional.demo', phone: '+91-98111-30018', dateOfBirth: '2016-01-20', gender: 'Female', bloodGroup: 'O+', address: '42 Indiranagar 2nd Stage, Bengaluru', emergencyContact: 'Aarav Kulkarni', allergies: 'None recorded', chronicConditions: 'None', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1019', fullName: 'Manoj Tiwari', email: 'manoj.t@fictional.demo', phone: '+91-98111-30019', dateOfBirth: '1980-06-27', gender: 'Male', bloodGroup: 'A+', address: '91 Electronic City, Bengaluru', emergencyContact: 'Rekha Tiwari', allergies: 'None recorded', chronicConditions: 'Rotator cuff tendinitis', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1020', fullName: 'Niharika Sen', email: 'niharika.s@fictional.demo', phone: '+91-98111-30020', dateOfBirth: '1994-11-05', gender: 'Female', bloodGroup: 'AB+', address: '11 Domlur, Bengaluru', emergencyContact: 'Rohan Sen', allergies: 'None recorded', chronicConditions: 'Vertigo', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1021', fullName: 'Farooq Ahmed', email: 'farooq.a@fictional.demo', phone: '+91-98111-30021', dateOfBirth: '1969-07-12', gender: 'Male', bloodGroup: 'O-', address: '37 Shivajinagar, Bengaluru', emergencyContact: 'Salma Ahmed', allergies: 'Ibuprofen', chronicConditions: 'Coronary Artery Disease', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1022', fullName: 'Pallavi Gokhale', email: 'pallavi.g@fictional.demo', phone: '+91-98111-30022', dateOfBirth: '1988-02-15', gender: 'Female', bloodGroup: 'B+', address: '23 Banashankari, Bengaluru', emergencyContact: 'Nikhil Gokhale', allergies: 'None recorded', chronicConditions: 'None', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1023', fullName: 'Yashwant Rao', email: 'yashwant.r@fictional.demo', phone: '+91-98111-30023', dateOfBirth: '1948-10-08', gender: 'Male', bloodGroup: 'A+', address: '62 Vijayanagar, Bengaluru', emergencyContact: 'Geeta Rao', allergies: 'None recorded', chronicConditions: 'Mobility assistance', priorityCategory: 'disabled' },
    { patientCode: 'MQ-P-1024', fullName: 'Tanya Verghese', email: 'tanya.v@fictional.demo', phone: '+91-98111-30024', dateOfBirth: '1992-05-29', gender: 'Female', bloodGroup: 'O+', address: '15 Cooke Town, Bengaluru', emergencyContact: 'Samuel Verghese', allergies: 'None recorded', chronicConditions: 'None', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1025', fullName: 'Kiran Shetty', email: 'kiran.s@fictional.demo', phone: '+91-98111-30025', dateOfBirth: '1984-09-21', gender: 'Male', bloodGroup: 'B-', address: '48 Kalyan Nagar, Bengaluru', emergencyContact: 'Divya Shetty', allergies: 'None recorded', chronicConditions: 'Cervical spondylosis', priorityCategory: 'standard' },
    { patientCode: 'MQ-P-1026', fullName: 'Suhani Verma', email: 'suhani.v@fictional.demo', phone: '+91-98111-30026', dateOfBirth: '1996-03-11', gender: 'Female', bloodGroup: 'A+', address: '50 Koramangala 4th Block, Bengaluru', emergencyContact: 'Amit Verma', allergies: 'None recorded', chronicConditions: 'None', priorityCategory: 'standard' },
  ];

  const insertedPatients = await db
    .insert(patients)
    .values(fictionalPatients)
    .returning();

  // 6. Seed Today's Live Appointments & Tokens (demonstrating all priority tiers, stages, and statuses)
  const docSharma = insertedDoctors[0]; // Cardiology
  const docKapoor = insertedDoctors[1]; // Cardiology
  const docEvans = insertedDoctors[2]; // Orthopedics
  const docVerma = insertedDoctors[4]; // General Medicine
  const docJenkins = insertedDoctors[6]; // Pediatrics
  const docReed = insertedDoctors[8]; // Neurology
  const docRao = insertedDoctors[9]; // Gynecology

  const seedAppointments = [
    // Completed yesterday for demo patient Aarav Kulkarni (shows rich history, prescription, medical record, bill)
    {
      appointmentCode: 'APT-2026-0901',
      patientId: insertedPatients[0].id,
      doctorId: docSharma.id,
      departmentId: docSharma.departmentId,
      appointmentDate: yesterday,
      appointmentTime: '10:30',
      reason: 'Annual cardiac wellness check & ECG review',
      visitType: 'booked',
      status: 'completed',
      qrToken: 'MQ-REF-0901-CARDIO',
    },
    // Active today for demo patient Aarav Kulkarni (Confirmed & ready for QR check-in OR live tracking!)
    {
      appointmentCode: 'APT-2026-1001',
      patientId: insertedPatients[0].id,
      doctorId: docSharma.id,
      departmentId: docSharma.departmentId,
      appointmentDate: today,
      appointmentTime: '11:30',
      reason: 'Follow-up blood pressure & lipid profile evaluation',
      visitType: 'booked',
      status: 'waiting',
      qrToken: 'MQ-REF-1001-CARDIO',
    },
    // Currently In Consultation with Dr. Sharma (Cardiology C-001)
    {
      appointmentCode: 'APT-2026-1002',
      patientId: insertedPatients[1].id,
      doctorId: docSharma.id,
      departmentId: docSharma.departmentId,
      appointmentDate: today,
      appointmentTime: '10:00',
      reason: 'Senior cardiology rhythm monitoring',
      visitType: 'booked',
      status: 'in_consultation',
      qrToken: 'MQ-REF-1002-CARDIO',
    },
    // Waiting Cardiology (C-002) - Standard booked
    {
      appointmentCode: 'APT-2026-1003',
      patientId: insertedPatients[5].id,
      doctorId: docSharma.id,
      departmentId: docSharma.departmentId,
      appointmentDate: today,
      appointmentTime: '10:45',
      reason: 'Chest tightness on exertion evaluation',
      visitType: 'booked',
      status: 'waiting',
      qrToken: 'MQ-REF-1003-CARDIO',
    },
    // Waiting General Medicine (G-001) - In Consultation
    {
      appointmentCode: 'APT-2026-1004',
      patientId: insertedPatients[7].id,
      doctorId: docVerma.id,
      departmentId: docVerma.departmentId,
      appointmentDate: today,
      appointmentTime: '10:15',
      reason: 'HbA1c diabetes quarterly review',
      visitType: 'booked',
      status: 'in_consultation',
      qrToken: 'MQ-REF-1004-GENMED',
    },
    // Waiting General Medicine (G-002) - Emergency walk-in
    {
      appointmentCode: 'APT-2026-1005',
      patientId: insertedPatients[3].id,
      doctorId: docVerma.id,
      departmentId: docVerma.departmentId,
      appointmentDate: today,
      appointmentTime: '10:30',
      reason: 'Acute wheezing & shortness of breath',
      visitType: 'emergency',
      status: 'waiting',
      qrToken: 'MQ-REF-1005-EMERG',
    },
    // Waiting Orthopedics (O-001) - Confirmed
    {
      appointmentCode: 'APT-2026-1006',
      patientId: insertedPatients[9].id,
      doctorId: docEvans.id,
      departmentId: docEvans.departmentId,
      appointmentDate: today,
      appointmentTime: '11:00',
      reason: 'Lower back pain physiotherapy review',
      visitType: 'booked',
      status: 'waiting',
      qrToken: 'MQ-REF-1006-ORTHO',
    },
    // Confirmed (not checked in yet) for Receptionist QR Check-in testing!
    {
      appointmentCode: 'APT-2026-1007',
      patientId: insertedPatients[13].id,
      doctorId: docEvans.id,
      departmentId: docEvans.departmentId,
      appointmentDate: today,
      appointmentTime: '14:15',
      reason: 'Right knee sports injury assessment',
      visitType: 'booked',
      status: 'confirmed',
      qrToken: 'MQ-REF-1007-ORTHO',
    },
    // Pediatrics waiting (P-001)
    {
      appointmentCode: 'APT-2026-1008',
      patientId: insertedPatients[6].id,
      doctorId: docJenkins.id,
      departmentId: docJenkins.departmentId,
      appointmentDate: today,
      appointmentTime: '11:15',
      reason: 'Pediatric seasonal immunization & wellness check',
      visitType: 'booked',
      status: 'waiting',
      qrToken: 'MQ-REF-1008-PEDS',
    },
    // Neurology waiting (N-001)
    {
      appointmentCode: 'APT-2026-1009',
      patientId: insertedPatients[8].id,
      doctorId: docReed.id,
      departmentId: docReed.departmentId,
      appointmentDate: today,
      appointmentTime: '11:45',
      reason: 'Recurrent migraine aura consultation',
      visitType: 'booked',
      status: 'waiting',
      qrToken: 'MQ-REF-1009-NEURO',
    },
    // Gynecology emergency (GY-001)
    {
      appointmentCode: 'APT-2026-1010',
      patientId: insertedPatients[2].id,
      doctorId: docRao.id,
      departmentId: docRao.departmentId,
      appointmentDate: today,
      appointmentTime: '10:30',
      reason: 'Urgent prenatal monitoring check',
      visitType: 'booked',
      status: 'in_consultation',
      qrToken: 'MQ-REF-1010-GYN',
    },
    // Tomorrow upcoming appointment for demo patient Aarav Kulkarni
    {
      appointmentCode: 'APT-2026-1011',
      patientId: insertedPatients[0].id,
      doctorId: docKapoor.id,
      departmentId: docKapoor.departmentId,
      appointmentDate: tomorrow,
      appointmentTime: '10:00',
      reason: '2D Echocardiography follow-up',
      visitType: 'booked',
      status: 'confirmed',
      qrToken: 'MQ-REF-1011-CARDIO',
    },
    // Cancelled appointment example
    {
      appointmentCode: 'APT-2026-1012',
      patientId: insertedPatients[11].id,
      doctorId: docVerma.id,
      departmentId: docVerma.departmentId,
      appointmentDate: today,
      appointmentTime: '09:30',
      reason: 'Routine checkup (rescheduled by patient)',
      visitType: 'booked',
      status: 'cancelled',
      qrToken: 'MQ-REF-1012-CANCEL',
    },
  ];

  const insertedApts = await db
    .insert(appointments)
    .values(seedAppointments)
    .returning();

  // 7. Seed Tokens matching active today appointments
  const now = Date.now();
  const tokenSeeds: Array<{
    aptIdx: number;
    seq: number;
    deptCode: string;
    priorityCategory: 'emergency' | 'senior' | 'pregnant' | 'disabled' | 'standard';
    visitType: 'booked' | 'walk_in' | 'emergency';
    status: string;
    minutesAgo: number;
    stage: string;
    calls: number;
  }> = [
    { aptIdx: 2, seq: 1, deptCode: 'C', priorityCategory: 'senior', visitType: 'booked', status: 'in_consultation', minutesAgo: 35, stage: 'consultation', calls: 1 },
    { aptIdx: 3, seq: 2, deptCode: 'C', priorityCategory: 'standard', visitType: 'booked', status: 'waiting', minutesAgo: 25, stage: 'consultation', calls: 0 },
    { aptIdx: 1, seq: 3, deptCode: 'C', priorityCategory: 'standard', visitType: 'booked', status: 'waiting', minutesAgo: 12, stage: 'consultation', calls: 0 },
    { aptIdx: 4, seq: 1, deptCode: 'G', priorityCategory: 'disabled', visitType: 'booked', status: 'in_consultation', minutesAgo: 28, stage: 'consultation', calls: 1 },
    { aptIdx: 5, seq: 2, deptCode: 'G', priorityCategory: 'emergency', visitType: 'emergency', status: 'waiting', minutesAgo: 4, stage: 'consultation', calls: 0 },
    { aptIdx: 6, seq: 1, deptCode: 'O', priorityCategory: 'standard', visitType: 'booked', status: 'waiting', minutesAgo: 18, stage: 'consultation', calls: 0 },
    { aptIdx: 8, seq: 1, deptCode: 'P', priorityCategory: 'standard', visitType: 'booked', status: 'waiting', minutesAgo: 10, stage: 'consultation', calls: 0 },
    { aptIdx: 9, seq: 1, deptCode: 'N', priorityCategory: 'standard', visitType: 'booked', status: 'waiting', minutesAgo: 8, stage: 'consultation', calls: 0 },
    { aptIdx: 10, seq: 1, deptCode: 'GY', priorityCategory: 'pregnant', visitType: 'booked', status: 'in_consultation', minutesAgo: 22, stage: 'consultation', calls: 1 },
  ];

  const insertedTokens = [];
  for (const ts of tokenSeeds) {
    const apt = insertedApts[ts.aptIdx];
    const prio = assignPriority(ts.visitType, ts.priorityCategory);
    const [tok] = await db
      .insert(tokens)
      .values({
        tokenNumber: formatTokenNumber(ts.deptCode, ts.seq),
        sequenceNumber: ts.seq,
        tokenDate: today,
        appointmentId: apt.id,
        patientId: apt.patientId,
        doctorId: apt.doctorId,
        departmentId: apt.departmentId,
        priorityTier: prio.priorityTier,
        priorityLabel: prio.priorityLabel,
        baseScore: prio.baseScore,
        status: ts.status,
        callAttempts: ts.calls,
        lastCalledAt: ts.calls > 0 ? new Date(now - 5 * 60000) : null,
        currentStage: ts.stage,
        labStageStatus: 'not_required',
        billingStageStatus: 'pending',
        pharmacyStageStatus: 'not_required',
        checkedInAt: new Date(now - ts.minutesAgo * 60000),
        startedAt: ts.status === 'in_consultation' ? new Date(now - 6 * 60000) : null,
      })
      .returning();
    insertedTokens.push(tok);

    await db.insert(queueHistory).values({
      tokenId: tok.id,
      action: 'issued',
      actorName: 'MediQueue Auto-Queue',
      actorRole: 'system',
      notes: `Token ${tok.tokenNumber} issued (${prio.priorityLabel})`,
    });
  }

  // 8. Seed Yesterday's Completed Consultation, Prescription, Medical Records, Lab Order/Result, and Bill/Payment for Aarav Kulkarni
  const [pastConsult] = await db
    .insert(consultations)
    .values({
      appointmentId: insertedApts[0].id,
      patientId: insertedPatients[0].id,
      doctorId: docSharma.id,
      chiefComplaint: 'Annual preventive cardiac screening and mild afternoon fatigue',
      vitals: 'BP 132/84 mmHg · HR 76 bpm · SpO2 99% · Temp 98.4°F',
      diagnosis: 'Essential Hypertension (Stage 1), Borderline Dyslipidemia',
      clinicalNotes:
        '12-lead ECG shows normal sinus rhythm. Advised low-sodium DASH diet, 30 min brisk daily walk, and fasting lipid + CBC blood panel.',
      followUpDate: addDaysISO(14),
      requiresLab: true,
      requiresPharmacy: true,
    })
    .returning();

  await db.insert(prescriptions).values({
    prescriptionCode: 'RX-2026-0901',
    consultationId: pastConsult.id,
    appointmentId: insertedApts[0].id,
    patientId: insertedPatients[0].id,
    doctorId: docSharma.id,
    diagnosis: 'Essential Hypertension (Stage 1), Borderline Dyslipidemia',
    medications: JSON.stringify([
      {
        name: 'Telmisartan 40 mg',
        dosage: '1 tablet',
        frequency: 'Once daily (Morning)',
        duration: '30 days',
        instructions: 'Take after breakfast; monitor home BP twice weekly.',
      },
      {
        name: 'Rosuvastatin 10 mg',
        dosage: '1 tablet',
        frequency: 'Once daily (Bedtime)',
        duration: '30 days',
        instructions: 'Take after dinner.',
      },
    ]),
    generalAdvice: 'Limit dietary sodium under 2g/day. Schedule follow-up after lab panel review.',
    issuedDate: yesterday,
  });

  await db.insert(medicalRecords).values([
    {
      patientId: insertedPatients[0].id,
      doctorId: docSharma.id,
      recordType: 'allergy',
      title: 'Drug Allergy — Penicillin Class',
      summary: 'Mild urticarial rash documented in 2021. Avoid amoxicillin/penicillin derivatives.',
      recordedDate: '2021-08-14',
      attachmentLabel: 'Allergy Alert Verified',
    },
    {
      patientId: insertedPatients[0].id,
      doctorId: docSharma.id,
      recordType: 'report',
      title: '12-Lead Resting Electrocardiogram (ECG)',
      summary: 'Normal sinus rhythm at 74 bpm. No ST-T segment abnormalities or conduction delay.',
      recordedDate: yesterday,
      attachmentLabel: 'ECG-2026-0901.pdf',
    },
  ]);

  const [labOrder] = await db
    .insert(laboratoryOrders)
    .values({
      orderCode: 'LAB-2026-0901',
      consultationId: pastConsult.id,
      patientId: insertedPatients[0].id,
      doctorId: docSharma.id,
      testName: 'Fasting Lipid Profile + HbA1c',
      priority: 'routine',
      status: 'completed',
      chargeAmount: 850,
    })
    .returning();

  await db.insert(labResults).values({
    labOrderId: labOrder.id,
    patientId: insertedPatients[0].id,
    resultSummary: 'Total Cholesterol: 208 mg/dL · LDL: 132 mg/dL · HDL: 46 mg/dL · HbA1c: 5.5%',
    referenceRange: 'Total Chol < 200 mg/dL · LDL < 100 mg/dL · HbA1c < 5.7%',
    flag: 'abnormal',
    verifiedBy: 'Dr. S. Raghavan, MD (Pathology)',
  });

  const [pastBill] = await db
    .insert(bills)
    .values({
      invoiceNumber: 'INV-2026-0901',
      appointmentId: insertedApts[0].id,
      patientId: insertedPatients[0].id,
      consultationFee: 900,
      labCharges: 850,
      pharmacyCharges: 420,
      otherCharges: 0,
      totalAmount: 2170,
      status: 'paid',
    })
    .returning();

  await db.insert(payments).values({
    billId: pastBill.id,
    patientId: insertedPatients[0].id,
    amount: 2170,
    method: 'simulated_upi',
    transactionRef: 'SIM-TXN-20260901-8821',
    isSimulated: true,
  });

  // Unpaid active bill for today's follow-up consultation
  await db.insert(bills).values({
    invoiceNumber: 'INV-2026-1001',
    appointmentId: insertedApts[1].id,
    patientId: insertedPatients[0].id,
    consultationFee: 900,
    labCharges: 0,
    pharmacyCharges: 0,
    otherCharges: 100,
    totalAmount: 1000,
    status: 'unpaid',
  });

  // 9. Seed Notifications for Demo Patient
  await db.insert(notifications).values([
    {
      userId: demoPatientUser.id,
      patientId: insertedPatients[0].id,
      type: 'confirmation',
      title: 'Appointment Confirmed',
      message: `Hello Aarav! Your appointment with Dr. Raj Sharma is confirmed for ${today} at 11:30 AM (Token C-003).`,
      channel: 'in_app',
      isRead: false,
    },
    {
      userId: demoPatientUser.id,
      patientId: insertedPatients[0].id,
      type: 'turn_approaching',
      title: 'Your Turn Is Approaching',
      message: 'Token C-001 is now serving in Room 201. There are 2 patients ahead of you.',
      channel: 'in_app',
      isRead: false,
    },
    {
      userId: demoPatientUser.id,
      patientId: insertedPatients[0].id,
      type: 'prescription_ready',
      title: 'Digital Prescription & Lab Report Ready',
      message: 'Dr. Raj Sharma has uploaded Prescription RX-2026-0901 and Lipid Profile results.',
      channel: 'in_app',
      isRead: true,
    },
  ]);

  // 10. Seed Initial Audit Logs
  await db.insert(auditLogs).values([
    {
      actorUserId: insertedUsers[0].id,
      actorName: insertedUsers[0].fullName,
      actorRole: 'admin',
      action: 'SYSTEM_INITIALIZED',
      resourceType: 'hospital',
      resourceId: 'MQ-HOSP-01',
      details: 'MediQueue Multispeciality Hospital catalog, schedules, and priority queue seeded.',
    },
    {
      actorUserId: doctorPrimaryUser.id,
      actorName: doctorPrimaryUser.fullName,
      actorRole: 'doctor',
      action: 'MEDICAL_RECORD_ACCESSED',
      resourceType: 'patient',
      resourceId: 'MQ-P-1001',
      details: 'Reviewed ECG and Fasting Lipid Profile during follow-up preparation.',
    },
  ]);
}
