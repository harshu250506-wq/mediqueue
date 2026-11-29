import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Radio, Search } from 'lucide-react';
import { apiRequest, useLiveQueueSocket } from '../../lib/api';
import { LiveTrackResponse } from '../../types/mediqueue';
import { QueueStatusLabel } from '../shared/StatusBadge';

interface LiveTrackingPageProps {
  initialRef?: string;
}

export const LiveTrackingPage: React.FC<LiveTrackingPageProps> = ({ initialRef }) => {
  const [query, setQuery] = useState(initialRef || 'C-003');
  const [activeRef, setActiveRef] = useState(initialRef || 'C-003');
  const [data, setData] = useState<LiveTrackResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchTrack = useCallback(async (ref: string) => {
    if (!ref.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<LiveTrackResponse>(
        `/api/queue/track/${encodeURIComponent(ref.trim())}`
      );
      setData(res);
    } catch (err) {
      setData(null);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialRef) {
      setQuery(initialRef);
      setActiveRef(initialRef);
    }
  }, [initialRef]);

  useEffect(() => {
    fetchTrack(activeRef);
  }, [activeRef, fetchTrack]);

  useLiveQueueSocket((msg) => {
    if (msg.type === 'queue:updated' || msg.type === 'queue:called' || msg.type === 'doctor:updated') {
      fetchTrack(activeRef);
    }
  });

  const stageSteps = data
    ? [
        { key: 'registration', label: 'Registration', state: data.stages.registration },
        { key: 'consultation', label: 'Doctor Consultation', state: data.stages.consultation },
        ...(data.stages.laboratory !== 'not_required'
          ? [{ key: 'laboratory', label: 'Laboratory', state: data.stages.laboratory }]
          : []),
        { key: 'billing', label: 'Billing', state: data.stages.billing },
        ...(data.stages.pharmacy !== 'not_required'
          ? [{ key: 'pharmacy', label: 'Pharmacy', state: data.stages.pharmacy }]
          : []),
        {
          key: 'completed',
          label: 'Completed',
          state: data.currentStage === 'completed' ? 'completed' : 'pending',
        },
      ]
    : [];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-700 inline-flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5" />
            Real-Time Queue Synchronization Active
          </p>
          <h1 className="text-3xl font-display font-bold text-slate-900 mt-1">
            Live Token Tracking
          </h1>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setActiveRef(query.trim());
        }}
        className="p-4 bg-white border border-slate-200 rounded-2xl flex flex-col sm:flex-row gap-3"
      >
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Enter Token Number or Appointment ID"
            placeholder="Enter Token (e.g. C-003) or Appointment ID (APT-2026-1001)"
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-xl cursor-pointer whitespace-nowrap"
        >
          Track Token
        </button>
      </form>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="h-64 bg-slate-200 animate-pulse rounded-2xl" />
      ) : data ? (
        <div className="space-y-6">
          {/* Primary Live Status Card */}
          <div className="p-6 sm:p-8 bg-white border border-slate-200 rounded-2xl">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-slate-100">
              <div>
                <p className="text-xs text-slate-500">Your Token</p>
                <p className="text-5xl font-mono font-bold text-slate-900 mt-1 tabular-nums">
                  {data.tokenNumber}
                </p>
                <p className="text-sm text-slate-600 mt-2">
                  {data.doctorName} <span aria-hidden="true">·</span> {data.departmentName} <span aria-hidden="true">·</span> {data.roomNumber}
                </p>
              </div>
              <div className="text-left sm:text-right space-y-2">
                <QueueStatusLabel status={data.status} />
                <p className="text-xs text-slate-500">{data.priorityLabel}</p>
                {data.doctorDelayMinutes > 0 && (
                  <p className="text-xs font-medium text-amber-700">
                    Doctor delay: +{data.doctorDelayMinutes} min
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">Now Serving</p>
                <p className="text-2xl font-mono font-bold text-teal-700 mt-1 tabular-nums">
                  {data.nowServingToken}
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">Patients Ahead</p>
                <p className="text-2xl font-mono font-bold text-slate-900 mt-1 tabular-nums">
                  {data.patientsAhead}
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Estimated Waiting Time
                </p>
                <p className="text-xl font-mono font-bold text-sky-700 mt-1 tabular-nums">
                  {data.estimatedWaitLabel}
                </p>
              </div>
            </div>
          </div>

          {/* Multi-Stage Patient Journey Stepper */}
          <div className="p-6 bg-white border border-slate-200 rounded-2xl">
            <h2 className="text-base font-display font-bold text-slate-900 mb-4">
              Multi-Stage Hospital Visit Progress
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {stageSteps.map((step, index) => {
                const isDone = step.state === 'completed' || step.state === 'paid' || step.state === 'dispensed';
                const isActive = step.state === 'in_progress' || step.state === 'pending';
                return (
                  <div
                    key={step.key}
                    className={`p-3.5 rounded-xl border ${
                      isDone
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : isActive
                          ? 'bg-sky-50/70 border-sky-200'
                          : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-500">0{index + 1}</span>
                      {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1.5">{step.label}</p>
                    <p className="text-xs text-slate-600 mt-0.5 capitalize">
                      {step.state.replace('_', ' ')}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
