import React, { useEffect, useState } from 'react';
import { Download, Printer, Radio, X } from 'lucide-react';
import { generateQrDataUrl, generateTokenSlipPDF } from '../../lib/pdfGenerator';

export interface DigitalTokenData {
  tokenNumber: string;
  appointmentCode?: string | null;
  qrToken: string;
  doctorName: string;
  departmentName: string;
  roomNumber: string;
  appointmentDate?: string;
  appointmentTime?: string;
  priorityLabel: string;
}

interface QrDisplayModalProps {
  tokenData: DigitalTokenData;
  onClose: () => void;
  onTrackLive?: (ref: string) => void;
}

export const QrDisplayModal: React.FC<QrDisplayModalProps> = ({
  tokenData,
  onClose,
  onTrackLive,
}) => {
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    generateQrDataUrl(tokenData.qrToken).then((url) => {
      if (active) setQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [tokenData.qrToken]);

  const handleDownloadPng = () => {
    if (!qrUrl) return;
    const link = document.createElement('a');
    link.href = qrUrl;
    link.download = `MediQueue-QR-${tokenData.tokenNumber}.png`;
    link.click();
  };

  const handleDownloadPdf = async () => {
    await generateTokenSlipPDF({
      tokenNumber: tokenData.tokenNumber,
      appointmentCode: tokenData.appointmentCode,
      departmentName: tokenData.departmentName,
      doctorName: tokenData.doctorName,
      roomNumber: tokenData.roomNumber,
      priorityLabel: tokenData.priorityLabel,
      appointmentDate: tokenData.appointmentDate,
      appointmentTime: tokenData.appointmentTime,
      qrValue: tokenData.qrToken,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digital-token-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <p className="text-xs font-medium text-teal-700">MediQueue Multispeciality Hospital</p>
            <h2 id="digital-token-title" className="text-xl font-bold text-slate-900 mt-0.5">
              Digital Queue Token
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close digital token modal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-5 text-center border-b border-slate-100">
          <p className="text-xs text-slate-500">Assigned Token Number</p>
          <p className="text-5xl font-mono font-bold tracking-tight text-slate-900 mt-1 tabular-nums">
            {tokenData.tokenNumber}
          </p>
          <p className="text-sm text-slate-600 mt-2">
            {tokenData.departmentName} <span aria-hidden="true">·</span> {tokenData.priorityLabel}
          </p>

          <div className="mt-5 inline-flex flex-col items-center p-4 bg-slate-50 border border-slate-200 rounded-xl">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`Check-in QR code for token ${tokenData.tokenNumber}`}
                className="w-44 h-44 rounded"
              />
            ) : (
              <div className="w-44 h-44 bg-slate-200 animate-pulse rounded" />
            )}
            <span className="mt-2 text-xs font-mono text-slate-500">{tokenData.qrToken}</span>
          </div>
        </div>

        <dl className="py-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Physician</dt>
            <dd className="font-medium text-slate-900 text-right">{tokenData.doctorName}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Consultation Room</dt>
            <dd className="font-medium text-slate-900">{tokenData.roomNumber}</dd>
          </div>
          {tokenData.appointmentCode && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Appointment ID</dt>
              <dd className="font-mono text-slate-900">{tokenData.appointmentCode}</dd>
            </div>
          )}
          {tokenData.appointmentDate && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Schedule</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {tokenData.appointmentDate} {tokenData.appointmentTime || ''}
              </dd>
            </div>
          )}
        </dl>

        <div className="grid grid-cols-2 gap-2.5 pt-2 no-print">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF Slip
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Save QR Image
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Slip
          </button>
          {onTrackLive && (
            <button
              type="button"
              onClick={() => {
                onTrackLive(tokenData.tokenNumber);
                onClose();
              }}
              className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5" />
              Track Live Queue
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
