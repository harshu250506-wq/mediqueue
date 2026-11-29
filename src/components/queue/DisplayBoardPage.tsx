import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { apiRequest, useLiveQueueSocket } from '../../lib/api';
import { QueueItem } from '../../types/mediqueue';
import { QueueStatusLabel } from '../shared/StatusBadge';
import { AppRoute } from '../layout/SiteLayout';

interface DisplayBoardPageProps {
  onNavigate: (route: AppRoute) => void;
}

export const DisplayBoardPage: React.FC<DisplayBoardPageProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [stats, setStats] = useState({ inConsultation: 0, waiting: 0, completedToday: 0 });
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [lastAnnouncement, setLastAnnouncement] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clock, setClock] = useState(new Date().toLocaleTimeString());

  const loadBoard = useCallback(async () => {
    try {
      const res = await apiRequest<{
        items: QueueItem[];
        stats: { inConsultation: number; waiting: number; completedToday: number };
      }>('/api/queue/board');
      setItems(res.items);
      setStats(res.stats);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    loadBoard();
    const timer = window.setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => window.clearInterval(timer);
  }, [loadBoard]);

  const speakAnnouncement = useCallback(
    (tokenNumber: string, doctorName: string, roomNumber: string) => {
      const text = `Token number ${tokenNumber.split('').join(' ')}, please proceed to ${roomNumber} for ${doctorName}.`;
      setLastAnnouncement(`Calling ${tokenNumber} → ${doctorName} (${roomNumber})`);
      if (voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 0.92;
          window.speechSynthesis.speak(utterance);
        } catch {
          // Ignore Speech API restrictions
        }
      }
    },
    [voiceEnabled]
  );

  useLiveQueueSocket((msg) => {
    if (msg.type === 'queue:called') {
      const p = msg.payload as {
        tokenNumber?: string;
        doctorName?: string;
        roomNumber?: string;
      };
      if (p.tokenNumber && p.doctorName && p.roomNumber) {
        speakAnnouncement(p.tokenNumber, p.doctorName, p.roomNumber);
      }
      loadBoard();
    } else if (msg.type === 'queue:updated' || msg.type === 'doctor:updated') {
      loadBoard();
    }
  });

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fallback if fullscreen blocked by iframe
    }
  };

  const nowServing = items.filter((i) => i.status === 'in_consultation' || i.status === 'called');
  const waiting = items.filter((i) => i.status === 'waiting');

  const deptGroups = Array.from(
    items.reduce((map, item) => {
      const list = map.get(item.departmentName) || [];
      list.push(item);
      map.set(item.departmentName, list);
      return map;
    }, new Map<string, QueueItem[]>())
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8 flex flex-col gap-6">
      {/* Display Board Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Exit Display Board"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-white">
              MEDIQUEUE – LIVE PATIENT QUEUE
            </h1>
            <p className="text-xs text-slate-400">
              MediQueue Multispeciality Hospital · Privacy-Protected Public Display (No Patient PII)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-sm text-teal-400 tabular-nums">{clock}</span>
          <button
            type="button"
            onClick={() => setVoiceEnabled(!voiceEnabled)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 cursor-pointer ${
              voiceEnabled
                ? 'bg-teal-950 border-teal-700 text-teal-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {voiceEnabled ? 'Voice On' : 'Voice Muted'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            Full Screen
          </button>
        </div>
      </div>

      {lastAnnouncement && (
        <div className="p-4 rounded-xl bg-teal-950/80 border border-teal-700 text-teal-100 flex items-center justify-between gap-4">
          <span className="font-display font-semibold text-base sm:text-lg">
            Announcement: {lastAnnouncement}
          </span>
        </div>
      )}

      {/* Now Serving Spotlight Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {nowServing.slice(0, 3).map((item) => (
          <div
            key={item.id}
            className="p-6 rounded-2xl bg-slate-900 border border-teal-700/70 flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-medium text-teal-400">
                {item.status === 'called' ? 'Please Proceed Now' : 'Now Serving'}
              </p>
              <p className="text-4xl font-mono font-bold text-white mt-1 tabular-nums">
                {item.tokenNumber}
              </p>
              <p className="text-sm text-slate-300 mt-2">
                {item.doctorName} · {item.departmentName}
              </p>
            </div>
            <div className="text-right">
              <span className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-sm font-mono font-semibold">
                {item.roomNumber}
              </span>
            </div>
          </div>
        ))}
        {nowServing.length === 0 && (
          <div className="md:col-span-3 p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-400">
            Consultation rooms are preparing for the next queue batch.
          </div>
        )}
      </div>

      {/* Main Live Queue Table + Department Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-semibold text-white">Active Outpatient Queue</h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Serving: {stats.inConsultation} · Waiting: {stats.waiting} · Done: {stats.completedToday}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3 font-medium">Token</th>
                  <th className="px-5 py-3 font-medium">Doctor</th>
                  <th className="px-5 py-3 font-medium">Department</th>
                  <th className="px-5 py-3 font-medium">Room</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {items.slice(0, 12).map((item, idx) => {
                  const displayStatus =
                    item.status === 'in_consultation'
                      ? 'Now Serving'
                      : item.status === 'called'
                        ? 'Called'
                        : idx === nowServing.length
                          ? 'Next'
                          : 'Waiting';
                  return (
                    <tr key={item.id} className="hover:bg-slate-800/50">
                      <td className="px-5 py-3.5 font-mono font-bold text-lg text-white tabular-nums">
                        {item.tokenNumber}
                      </td>
                      <td className="px-5 py-3.5 text-slate-200">{item.doctorName}</td>
                      <td className="px-5 py-3.5 text-slate-400">{item.departmentName}</td>
                      <td className="px-5 py-3.5 font-mono text-slate-200">{item.roomNumber}</td>
                      <td className="px-5 py-3.5">
                        {displayStatus === 'Now Serving' || displayStatus === 'Next' ? (
                          <span
                            className={`px-2.5 py-1 text-xs font-semibold rounded border ${
                              displayStatus === 'Now Serving'
                                ? 'bg-emerald-950 border-emerald-700 text-emerald-300'
                                : 'bg-sky-950 border-sky-700 text-sky-300'
                            }`}
                          >
                            {displayStatus}
                          </span>
                        ) : (
                          <QueueStatusLabel status={item.status} />
                        )}
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                      No active tokens in queue.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="p-5 bg-slate-900 border border-slate-800 rounded-2xl">
            <h2 className="font-display font-semibold text-white mb-3">Department Queues</h2>
            <div className="space-y-2.5">
              {deptGroups.map(([deptName, list]) => {
                const serving = list.find((x) => x.status === 'in_consultation' || x.status === 'called');
                const next = list.find((x) => x.status === 'waiting');
                return (
                  <div
                    key={deptName}
                    className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{deptName}</p>
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        {list.filter((x) => x.status === 'waiting').length} waiting
                      </p>
                    </div>
                    <div className="text-right font-mono text-xs">
                      <p className="text-teal-400">Now: {serving?.tokenNumber || '—'}</p>
                      <p className="text-sky-400 mt-0.5">Next: {next?.tokenNumber || '—'}</p>
                    </div>
                  </div>
                );
              })}
              {waiting.length === 0 && deptGroups.length === 0 && (
                <p className="text-xs text-slate-400">All departments idle.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
