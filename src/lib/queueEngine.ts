export type PriorityCategory =
  | 'emergency'
  | 'senior'
  | 'pregnant'
  | 'disabled'
  | 'standard';

export type VisitType = 'booked' | 'walk_in' | 'emergency';

export type TokenStatus =
  | 'waiting'
  | 'called'
  | 'in_consultation'
  | 'skipped'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type DoctorStatus =
  | 'available'
  | 'busy'
  | 'on_break'
  | 'off_duty'
  | 'emergency';

export interface PriorityAssignment {
  priorityTier: 1 | 2 | 3 | 4;
  priorityLabel: string;
  baseScore: number;
}

export interface QueueCandidate {
  id: number;
  tokenNumber: string;
  sequenceNumber: number;
  doctorId: number;
  departmentId: number;
  priorityTier: number;
  baseScore: number;
  status: TokenStatus;
  callAttempts: number;
  checkedInAt: Date | string;
}

export interface WaitEstimate {
  minMinutes: number;
  maxMinutes: number;
  label: string;
  patientsAhead: number;
}

export interface DoctorScheduleSlotInput {
  startTime: string; // '09:00'
  endTime: string; // '17:00'
  breakStart?: string | null; // '13:00'
  breakEnd?: string | null; // '14:00'
  slotDurationMinutes: number;
}

/**
 * Assigns clinical priority tier and base score:
 * 1. Emergency (1000)
 * 2. Senior / Pregnant / Disabled (650)
 * 3. Confirmed Appointment (400)
 * 4. Walk-in Standard (250)
 */
export function assignPriority(
  visitType: VisitType,
  priorityCategory: PriorityCategory
): PriorityAssignment {
  if (visitType === 'emergency' || priorityCategory === 'emergency') {
    return {
      priorityTier: 1,
      priorityLabel: 'Emergency',
      baseScore: 1000,
    };
  }
  if (
    priorityCategory === 'senior' ||
    priorityCategory === 'pregnant' ||
    priorityCategory === 'disabled'
  ) {
    const labelMap: Record<'senior' | 'pregnant' | 'disabled', string> = {
      senior: 'Senior Citizen',
      pregnant: 'Maternity Priority',
      disabled: 'Accessibility Priority',
    };
    return {
      priorityTier: 2,
      priorityLabel: labelMap[priorityCategory],
      baseScore: 650,
    };
  }
  if (visitType === 'booked') {
    return {
      priorityTier: 3,
      priorityLabel: 'Confirmed Appointment',
      baseScore: 400,
    };
  }
  return {
    priorityTier: 4,
    priorityLabel: 'Walk-In Standard',
    baseScore: 250,
  };
}

/**
 * Effective score with aging mechanism so waiting patients gradually gain
 * priority (+4 points per minute waited, capped for non-emergencies below Emergency tier 1000).
 * Emergency tokens (tier 1) always remain strictly above non-emergency patients.
 */
export function computeEffectivePriorityScore(
  token: Pick<QueueCandidate, 'priorityTier' | 'baseScore' | 'checkedInAt'>,
  now: Date = new Date()
): number {
  const checkedInMs =
    token.checkedInAt instanceof Date
      ? token.checkedInAt.getTime()
      : new Date(token.checkedInAt).getTime();
  const waitedMinutes = Math.max(0, Math.floor((now.getTime() - checkedInMs) / 60000));

  if (token.priorityTier === 1) {
    return 1000 + waitedMinutes * 10;
  }

  // +4 points per minute waited, capped at 950 so routine aging never bypasses a medical emergency
  const aged = token.baseScore + waitedMinutes * 4;
  return Math.min(950, aged);
}

/**
 * Sorts active waiting/called tokens by effective priority score descending,
 * breaking ties by earlier check-in timestamp and lower sequence number.
 */
export function sortPriorityQueue<T extends QueueCandidate>(
  candidates: T[],
  now: Date = new Date()
): T[] {
  return [...candidates].sort((a, b) => {
    // Active 'called' tokens waiting at the door stay ahead of uncalled waiting unless an emergency arrives
    if (a.priorityTier !== 1 && b.priorityTier === 1) return 1;
    if (a.priorityTier === 1 && b.priorityTier !== 1) return -1;

    const scoreA = computeEffectivePriorityScore(a, now);
    const scoreB = computeEffectivePriorityScore(b, now);
    if (scoreB !== scoreA) return scoreB - scoreA;

    const timeA = new Date(a.checkedInAt).getTime();
    const timeB = new Date(b.checkedInAt).getTime();
    if (timeA !== timeB) return timeA - timeB;

    return a.sequenceNumber - b.sequenceNumber;
  });
}

/**
 * Evaluates a no-show / call attempt for a token.
 * - Emergency patients (tier 1) are never auto-downgraded or marked no-show automatically.
 * - Standard patients are called up to 3 times; on the 3rd unanswered call they are marked 'skipped'
 *   so the next patient can be served, and authorized staff can restore them later.
 */
export function evaluateCallAttempt(
  currentAttempts: number,
  priorityTier: number
): {
  nextAttempts: number;
  nextStatus: 'called' | 'skipped';
  autoSkipped: boolean;
} {
  const nextAttempts = currentAttempts + 1;
  if (priorityTier === 1) {
    return {
      nextAttempts,
      nextStatus: 'called',
      autoSkipped: false,
    };
  }
  if (nextAttempts >= 3) {
    return {
      nextAttempts,
      nextStatus: 'skipped',
      autoSkipped: true,
    };
  }
  return {
    nextAttempts,
    nextStatus: 'called',
    autoSkipped: false,
  };
}

/**
 * Smart waiting time range estimator factoring in:
 * - Doctor's recent average consultation duration
 * - Patients ahead in priority order
 * - Ongoing consultation buffer
 * - Doctor break / delay / emergency interruption overhead
 */
export function estimateWaitingRange(params: {
  patientsAhead: number;
  avgConsultMinutes: number;
  doctorStatus: DoctorStatus;
  doctorDelayMinutes?: number;
  hasOngoingConsultation?: boolean;
  hasEmergencyAhead?: boolean;
}): WaitEstimate {
  const {
    patientsAhead,
    avgConsultMinutes,
    doctorStatus,
    doctorDelayMinutes = 0,
    hasOngoingConsultation = false,
    hasEmergencyAhead = false,
  } = params;

  const avg = Math.max(5, avgConsultMinutes || 12);
  let baseWait = patientsAhead * avg;

  if (hasOngoingConsultation) {
    baseWait += Math.round(avg * 0.5);
  }
  if (doctorStatus === 'on_break') {
    baseWait += 15;
  } else if (doctorStatus === 'emergency' || hasEmergencyAhead) {
    baseWait += 12;
  }
  baseWait += Math.max(0, doctorDelayMinutes);

  if (patientsAhead === 0 && !hasOngoingConsultation && doctorStatus === 'available' && doctorDelayMinutes === 0) {
    return {
      minMinutes: 0,
      maxMinutes: 5,
      label: '0–5 Minutes',
      patientsAhead,
    };
  }

  const minMinutes = Math.max(5, Math.round(baseWait * 0.85));
  const maxMinutes = Math.max(minMinutes + 5, Math.round(baseWait * 1.2 + 5));

  return {
    minMinutes,
    maxMinutes,
    label: `${minMinutes}–${maxMinutes} Minutes`,
    patientsAhead,
  };
}

/**
 * Formats a department token e.g. ('C', 24) -> 'C-024'
 */
export function formatTokenNumber(deptCode: string, sequenceNumber: number): string {
  const padded = String(sequenceNumber).padStart(3, '0');
  return `${deptCode.toUpperCase()}-${padded}`;
}

/**
 * Generates bookable HH:MM slots for a schedule while excluding break windows.
 */
export function generateTimeSlots(schedule: DoctorScheduleSlotInput): string[] {
  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const toHHMM = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const start = toMinutes(schedule.startTime);
  const end = toMinutes(schedule.endTime);
  const breakStart = schedule.breakStart ? toMinutes(schedule.breakStart) : -1;
  const breakEnd = schedule.breakEnd ? toMinutes(schedule.breakEnd) : -1;
  const step = Math.max(10, schedule.slotDurationMinutes || 15);

  const slots: string[] = [];
  for (let t = start; t + step <= end; t += step) {
    const inBreak = breakStart >= 0 && breakEnd > breakStart && t >= breakStart && t < breakEnd;
    if (!inBreak) {
      slots.push(toHHMM(t));
    }
  }
  return slots;
}

/**
 * Automatically computes a doctor's schedule-based status for a given local time
 * when no manual override is active.
 */
export function computeAutoDoctorStatus(
  schedule: { startTime: string; endTime: string; breakStart?: string | null; breakEnd?: string | null } | null,
  hasActiveConsult: boolean,
  currentHHMM: string
): DoctorStatus {
  if (hasActiveConsult) return 'busy';
  if (!schedule) return 'off_duty';

  if (currentHHMM < schedule.startTime || currentHHMM >= schedule.endTime) {
    return 'off_duty';
  }
  if (
    schedule.breakStart &&
    schedule.breakEnd &&
    currentHHMM >= schedule.breakStart &&
    currentHHMM < schedule.breakEnd
  ) {
    return 'on_break';
  }
  return 'available';
}
