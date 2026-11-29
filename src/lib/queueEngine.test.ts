import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignPriority,
  computeAutoDoctorStatus,
  computeEffectivePriorityScore,
  estimateWaitingRange,
  evaluateCallAttempt,
  formatTokenNumber,
  generateTimeSlots,
  sortPriorityQueue,
} from './queueEngine';

test('assignPriority ranks emergency > senior/pregnant/disabled > booked > walk-in', () => {
  const emergency = assignPriority('emergency', 'standard');
  const senior = assignPriority('walk_in', 'senior');
  const pregnant = assignPriority('booked', 'pregnant');
  const booked = assignPriority('booked', 'standard');
  const walkIn = assignPriority('walk_in', 'standard');

  assert.equal(emergency.priorityTier, 1);
  assert.equal(senior.priorityTier, 2);
  assert.equal(pregnant.priorityTier, 2);
  assert.equal(booked.priorityTier, 3);
  assert.equal(walkIn.priorityTier, 4);
  assert.ok(emergency.baseScore > senior.baseScore);
  assert.ok(senior.baseScore > booked.baseScore);
  assert.ok(booked.baseScore > walkIn.baseScore);
});

test('aging increases walk-in priority over time without bypassing a medical emergency', () => {
  const now = new Date('2026-11-27T12:00:00Z');
  const freshBooked = {
    id: 1,
    tokenNumber: 'C-002',
    sequenceNumber: 2,
    doctorId: 1,
    departmentId: 1,
    priorityTier: 3,
    baseScore: 400,
    status: 'waiting' as const,
    callAttempts: 0,
    checkedInAt: new Date('2026-11-27T11:55:00Z'), // waited 5 min => 420
  };
  const longWaitingWalkIn = {
    id: 2,
    tokenNumber: 'C-001',
    sequenceNumber: 1,
    doctorId: 1,
    departmentId: 1,
    priorityTier: 4,
    baseScore: 250,
    status: 'waiting' as const,
    callAttempts: 0,
    checkedInAt: new Date('2026-11-27T10:30:00Z'), // waited 90 min => 610
  };
  const emergency = {
    id: 3,
    tokenNumber: 'C-003',
    sequenceNumber: 3,
    doctorId: 1,
    departmentId: 1,
    priorityTier: 1,
    baseScore: 1000,
    status: 'waiting' as const,
    callAttempts: 0,
    checkedInAt: new Date('2026-11-27T11:59:00Z'), // waited 1 min => 1010
  };

  const sorted = sortPriorityQueue([freshBooked, longWaitingWalkIn, emergency], now);
  assert.deepEqual(
    sorted.map((t) => t.tokenNumber),
    ['C-003', 'C-001', 'C-002']
  );

  // Even after 500 minutes, non-emergency caps at 950 and never overtakes emergency
  const ancientWalkInScore = computeEffectivePriorityScore(
    {
      priorityTier: 4,
      baseScore: 250,
      checkedInAt: new Date('2026-11-27T01:00:00Z'),
    },
    now
  );
  assert.equal(ancientWalkInScore, 950);
});

test('evaluateCallAttempt skips after 3 unanswered calls unless emergency', () => {
  assert.deepEqual(evaluateCallAttempt(0, 3), {
    nextAttempts: 1,
    nextStatus: 'called',
    autoSkipped: false,
  });
  assert.deepEqual(evaluateCallAttempt(1, 3), {
    nextAttempts: 2,
    nextStatus: 'called',
    autoSkipped: false,
  });
  assert.deepEqual(evaluateCallAttempt(2, 3), {
    nextAttempts: 3,
    nextStatus: 'skipped',
    autoSkipped: true,
  });
  assert.deepEqual(evaluateCallAttempt(3, 1), {
    nextAttempts: 4,
    nextStatus: 'called',
    autoSkipped: false,
  });
});

test('estimateWaitingRange returns a sensible range factoring breaks and delays', () => {
  const immediate = estimateWaitingRange({
    patientsAhead: 0,
    avgConsultMinutes: 12,
    doctorStatus: 'available',
    doctorDelayMinutes: 0,
    hasOngoingConsultation: false,
  });
  assert.equal(immediate.label, '0–5 Minutes');

  const queued = estimateWaitingRange({
    patientsAhead: 3,
    avgConsultMinutes: 10,
    doctorStatus: 'on_break',
    doctorDelayMinutes: 10,
    hasOngoingConsultation: true,
  });
  assert.ok(queued.minMinutes >= 40);
  assert.ok(queued.maxMinutes > queued.minMinutes);
});

test('formatTokenNumber, generateTimeSlots, and computeAutoDoctorStatus work accurately', () => {
  assert.equal(formatTokenNumber('c', 24), 'C-024');
  const slots = generateTimeSlots({
    startTime: '09:00',
    endTime: '11:00',
    breakStart: '10:00',
    breakEnd: '10:30',
    slotDurationMinutes: 30,
  });
  assert.deepEqual(slots, ['09:00', '09:30', '10:30']);

  assert.equal(
    computeAutoDoctorStatus(
      { startTime: '09:00', endTime: '17:00', breakStart: '13:00', breakEnd: '14:00' },
      false,
      '13:15'
    ),
    'on_break'
  );
  assert.equal(
    computeAutoDoctorStatus(
      { startTime: '09:00', endTime: '17:00', breakStart: '13:00', breakEnd: '14:00' },
      true,
      '10:00'
    ),
    'busy'
  );
});
