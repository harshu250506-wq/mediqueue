import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { BillItem, PrescriptionItem } from '../types/mediqueue';

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 240,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export function generatePrescriptionPDF(rx: PrescriptionItem) {
  const doc = new jsPDF();

  // Header
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('MediQueue Multispeciality Hospital', 16, 14);
  doc.setFontSize(10);
  doc.text('Digital Clinical Prescription · Outpatient Care Wing', 16, 21);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(`Prescription ID: ${rx.prescriptionCode}`, 16, 40);
  doc.text(`Issued Date: ${rx.issuedDate}`, 140, 40);

  doc.setDrawColor(226, 232, 240);
  doc.line(16, 45, 194, 45);

  doc.setFontSize(10);
  doc.text(`Patient: ${rx.patientName} (${rx.patientCode})`, 16, 54);
  doc.text(`Physician: ${rx.doctorName} — ${rx.doctorQualification}`, 16, 61);
  doc.text(`Diagnosis: ${rx.diagnosis}`, 16, 68);

  doc.line(16, 74, 194, 74);
  doc.setFontSize(12);
  doc.text('Prescribed Medications', 16, 84);

  let y = 94;
  rx.medicationsParsed.forEach((med, idx) => {
    if (y > 260) {
      doc.addPage();
      y = 24;
    }
    doc.setFontSize(10.5);
    doc.text(`${idx + 1}. ${med.name} — ${med.dosage}`, 16, y);
    y += 6;
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Frequency: ${med.frequency}  |  Duration: ${med.duration}`, 22, y);
    y += 5;
    if (med.instructions) {
      doc.text(`Instructions: ${med.instructions}`, 22, y);
      y += 6;
    }
    doc.setTextColor(15, 23, 42);
    y += 3;
  });

  if (rx.generalAdvice) {
    y += 4;
    doc.setDrawColor(226, 232, 240);
    doc.line(16, y, 194, y);
    y += 8;
    doc.setFontSize(10);
    doc.text('General Clinical Advice:', 16, y);
    y += 6;
    doc.setFontSize(9.5);
    doc.text(doc.splitTextToSize(rx.generalAdvice, 175), 16, y);
  }

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Generated electronically by MediQueue HMS. Demonstration hospital record.', 16, 285);
  doc.save(`${rx.prescriptionCode}.pdf`);
}

export function generateInvoicePDF(bill: BillItem) {
  const doc = new jsPDF();

  doc.setFillColor(2, 132, 199);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('MediQueue Multispeciality Hospital', 16, 14);
  doc.setFontSize(10);
  doc.text('Official Patient Billing Statement & Tax Invoice', 16, 21);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(`Invoice Number: ${bill.invoiceNumber}`, 16, 40);
  doc.text(`Status: ${bill.status.toUpperCase()}`, 150, 40);

  doc.setFontSize(10);
  doc.text(`Patient: ${bill.patientName} (${bill.patientCode})`, 16, 50);
  doc.text(`Date: ${new Date(bill.createdAt).toLocaleDateString()}`, 16, 57);

  doc.setDrawColor(226, 232, 240);
  doc.line(16, 64, 194, 64);

  const items = [
    ['Consultation Fee', `INR ${bill.consultationFee.toFixed(2)}`],
    ['Laboratory & Diagnostics Charges', `INR ${bill.labCharges.toFixed(2)}`],
    ['Pharmacy & Medication Charges', `INR ${bill.pharmacyCharges.toFixed(2)}`],
    ['Other Hospital Service Charges', `INR ${bill.otherCharges.toFixed(2)}`],
  ];

  let y = 75;
  doc.setFontSize(10.5);
  items.forEach(([label, val]) => {
    doc.text(label, 18, y);
    doc.text(val, 190, y, { align: 'right' });
    y += 10;
  });

  doc.line(16, y, 194, y);
  y += 10;
  doc.setFontSize(12);
  doc.text('Total Payable Amount', 18, y);
  doc.text(`INR ${bill.totalAmount.toFixed(2)}`, 190, y, { align: 'right' });

  if (bill.payment) {
    y += 14;
    doc.setFontSize(9.5);
    doc.setTextColor(22, 163, 74);
    doc.text(
      `Payment Recorded (Simulated Demo): ${bill.payment.transactionRef} via ${bill.payment.method.replace('_', ' ').toUpperCase()}`,
      18,
      y
    );
  }

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Note: Payments shown in this demonstration use simulated billing workflows; no real money is processed.',
    16,
    285
  );
  doc.save(`${bill.invoiceNumber}.pdf`);
}

export async function generateTokenSlipPDF(data: {
  tokenNumber: string;
  appointmentCode?: string | null;
  departmentName: string;
  doctorName: string;
  roomNumber: string;
  priorityLabel: string;
  appointmentDate?: string;
  appointmentTime?: string;
  qrValue: string;
}) {
  const qrDataUrl = await generateQrDataUrl(data.qrValue);
  const doc = new jsPDF({ unit: 'mm', format: [105, 148] });

  doc.setFillColor(13, 148, 136);
  doc.rect(0, 0, 105, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text('MediQueue Digital Token', 10, 11);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(26);
  doc.text(data.tokenNumber, 52.5, 34, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text(`${data.departmentName} · ${data.priorityLabel}`, 52.5, 42, { align: 'center' });

  doc.addImage(qrDataUrl, 'PNG', 32.5, 47, 40, 40);

  doc.setFontSize(9);
  doc.text(`Doctor: ${data.doctorName}`, 12, 96);
  doc.text(`Room: ${data.roomNumber}`, 12, 103);
  if (data.appointmentCode) {
    doc.text(`Booking Ref: ${data.appointmentCode}`, 12, 110);
  }
  if (data.appointmentDate) {
    doc.text(`Schedule: ${data.appointmentDate} ${data.appointmentTime || ''}`, 12, 117);
  }

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan QR at Hospital Reception or Self-Service Kiosk to check in.', 52.5, 134, {
    align: 'center',
  });

  doc.save(`Token-${data.tokenNumber}.pdf`);
}
