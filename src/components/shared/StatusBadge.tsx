import React from 'react';

const DOCTOR_STATUS_STYLES: Record<string, { label: string; cls: string }> = {
  available: {
    label: 'Available',
    cls: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  busy: {
    label: 'Busy',
    cls: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  on_break: {
    label: 'On Break',
    cls: 'text-yellow-800 bg-yellow-50 border-yellow-200',
  },
  off_duty: {
    label: 'Off Duty',
    cls: 'text-slate-600 bg-slate-100 border-slate-200',
  },
  emergency: {
    label: 'Emergency',
    cls: 'text-rose-700 bg-rose-50 border-rose-200',
  },
};

const APPOINTMENT_STATUS_STYLES: Record<string, { label: string; cls: string }> = {
  confirmed: {
    label: 'Confirmed',
    cls: 'text-sky-700 bg-sky-50 border-sky-200',
  },
  checked_in: {
    label: 'Checked In',
    cls: 'text-teal-700 bg-teal-50 border-teal-200',
  },
  waiting: {
    label: 'Waiting',
    cls: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  called: {
    label: 'Now Called',
    cls: 'text-sky-800 bg-sky-100 border-sky-300',
  },
  in_consultation: {
    label: 'In Consultation',
    cls: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  completed: {
    label: 'Completed',
    cls: 'text-slate-700 bg-slate-100 border-slate-200',
  },
  cancelled: {
    label: 'Cancelled',
    cls: 'text-rose-700 bg-rose-50 border-rose-200',
  },
  no_show: {
    label: 'No Show',
    cls: 'text-rose-700 bg-rose-50 border-rose-200',
  },
  skipped: {
    label: 'Skipped',
    cls: 'text-amber-800 bg-amber-50 border-amber-200',
  },
};

export const DoctorStatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const cfg = DOCTOR_STATUS_STYLES[status] || DOCTOR_STATUS_STYLES.available;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
};

export const QueueStatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const cfg = APPOINTMENT_STATUS_STYLES[status] || {
    label: status.replace('_', ' '),
    cls: 'text-slate-700 bg-slate-100 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
};
