import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import { downloadAuthenticatedPdf, roleHospitalApi } from '../lib/roleApi';
import type { BankPaymentConfig } from '../types/roleHospital';

export interface QrPaymentModalTarget {
  appointment_id: string;
  doctor_name: string;
  appointment_date: string;
  time_slot: string;
  queue_number?: string;
  amount: number;
  family_member_name?: string;
  payment_status?: 'Pending Payment' | 'Paid';
  transaction_ref?: string;
}

interface QrPaymentModalProps {
  target: QrPaymentModalTarget | null;
  bankConfig: BankPaymentConfig | null;
  onClose: () => void;
  onPaymentConfirmed: () => void;
}

export const QrPaymentModal: React.FC<QrPaymentModalProps> = ({
  target,
  bankConfig,
  onClose,
  onPaymentConfirmed,
}) => {
  const [config, setConfig] = useState<BankPaymentConfig | null>(bankConfig);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paidRef, setPaidRef] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setConfig(bankConfig);
  }, [bankConfig]);

  useEffect(() => {
    if (!target) return;
    setError(null);
    setTransactionRef(target.transaction_ref || '');
    setPaidRef(target.payment_status === 'Paid' ? target.transaction_ref || 'Confirmed' : null);

    let active = true;
    const load = async () => {
      let currentConfig = bankConfig;
      if (!currentConfig) {
        try {
          currentConfig = await roleHospitalApi.getPaymentConfig();
          if (active) setConfig(currentConfig);
        } catch {
          currentConfig = {
            hospital_name: 'LifePulse Smart Hospital',
            bank_account_name: 'LifePulse Hospital Care Account',
            bank_name: 'Hospital Designated Bank Account',
            bank_account_number: '',
            bank_ifsc_code: '',
            bank_upi_id: 'lifepulsehospital@upi',
            bank_qr_image_url: '',
          };
          if (active) setConfig(currentConfig);
        }
      }

      if (currentConfig.bank_qr_image_url) {
        if (active) setQrDataUrl(currentConfig.bank_qr_image_url);
        return;
      }

      const upiId = currentConfig.bank_upi_id || 'lifepulsehospital@upi';
      const payeeName = encodeURIComponent(currentConfig.bank_account_name || currentConfig.hospital_name || 'LifePulse Smart Hospital');
      const note = encodeURIComponent(`Appointment ${target.appointment_id}`);
      const amt = Math.max(0, Number(target.amount || 0)).toFixed(2);
      const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${payeeName}&am=${amt}&tn=${note}&cu=INR`;

      try {
        const url = await QRCode.toDataURL(upiUri, {
          width: 240,
          margin: 2,
          color: {
            dark: '#04395E',
            light: '#FFFFFF',
          },
        });
        if (active) setQrDataUrl(url);
      } catch {
        if (active) setQrDataUrl('');
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [target, bankConfig]);

  if (!target) return null;

  const handleCopy = async (label: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be blocked in some contexts
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const ref = transactionRef.trim();
    if (ref.length < 4) {
      setError('Please enter a valid payment transaction reference number (at least 4 characters).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await roleHospitalApi.confirmQrPayment(target.appointment_id, ref);
      setPaidRef(ref);
      onPaymentConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment confirmation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = async () => {
    setDownloading(true);
    setError(null);
    try {
      await downloadAuthenticatedPdf(
        `/api/documents/appointment/${encodeURIComponent(target.appointment_id)}/receipt.pdf`,
        `LifePulse-Receipt-${target.appointment_id}.pdf`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-payment-modal-title"
    >
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBE6F5] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#CBE6F5] bg-[#04395E] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-[#7EF0DF]">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 id="qr-payment-modal-title" className="text-lg font-bold tracking-tight">
                Hospital Bank Account QR Code Payment
              </h2>
              <p className="text-xs text-[#D5ECF7]">
                Appointment {target.appointment_id}
                {target.queue_number ? ` · Queue Token ${target.queue_number}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment window"
            className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] p-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4E6980]">Doctor</p>
              <p className="font-semibold text-[#04395E]">{target.doctor_name}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4E6980]">Schedule</p>
              <p className="font-semibold text-[#04395E]">
                {target.appointment_date} · {target.time_slot}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4E6980]">Patient</p>
              <p className="font-semibold text-[#04395E]">
                {target.family_member_name ? target.family_member_name : 'Primary Account Holder'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4E6980]">Consultation Fee</p>
              <p className="text-base font-bold text-[#0D9488]">${Number(target.amount || 0).toFixed(2)}</p>
            </div>
          </div>

          {paidRef ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h3 className="mt-2 text-lg font-bold text-emerald-900">QR Code Payment Recorded</h3>
              <p className="mt-1 text-sm text-emerald-800">
                Transaction Reference: <span className="font-mono font-semibold">{paidRef}</span>
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Payment has been linked to appointment {target.appointment_id}. You can download your official receipt below.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadReceipt}
                  disabled={downloading}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#04395E] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#075B8E] disabled:opacity-60"
                >
                  {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Download Receipt PDF
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-100"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-center">
                <div className="flex flex-col items-center rounded-2xl border border-[#CBE6F5] bg-[#EDF6FC] p-3">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Hospital bank account payment QR code"
                      className="h-48 w-48 rounded-xl border border-white bg-white object-contain p-1 shadow-sm"
                    />
                  ) : (
                    <div className="flex h-48 w-48 items-center justify-center rounded-xl border border-dashed border-[#90C5E2] bg-white text-xs text-[#4E6980]">
                      <Loader2 className="h-6 w-6 animate-spin text-[#075B8E]" />
                    </div>
                  )}
                  <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#04395E]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#0D9488]" />
                    Scan with any bank or UPI application
                  </span>
                </div>

                <div className="space-y-2.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#075B8E]">
                    Official Hospital Bank Account Details
                  </p>
                  <div className="rounded-xl border border-[#CBE6F5] bg-slate-50/80 p-3 space-y-2">
                    <div>
                      <p className="text-[11px] text-[#4E6980]">Account Holder Name</p>
                      <p className="font-semibold text-[#04395E]">
                        {config?.bank_account_name || 'LifePulse Hospital Care Account'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#4E6980]">Bank Name</p>
                      <p className="font-semibold text-[#04395E]">
                        {config?.bank_name || 'Hospital Designated Bank Account'}
                      </p>
                    </div>
                    {config?.bank_account_number && (
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] text-[#4E6980]">Account Number</p>
                          <p className="font-mono font-semibold text-[#04395E]">{config.bank_account_number}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('acct', config.bank_account_number)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBE6F5] bg-white px-2 py-1 text-[11px] font-semibold text-[#075B8E] hover:bg-[#EBF5FB]"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedKey === 'acct' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                    {config?.bank_ifsc_code && (
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] text-[#4E6980]">Branch / IFSC Code</p>
                          <p className="font-mono font-semibold text-[#04395E]">{config.bank_ifsc_code}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('ifsc', config.bank_ifsc_code)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBE6F5] bg-white px-2 py-1 text-[11px] font-semibold text-[#075B8E] hover:bg-[#EBF5FB]"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedKey === 'ifsc' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-[#4E6980]">UPI Identification</p>
                        <p className="font-mono font-semibold text-[#0D9488]">
                          {config?.bank_upi_id || 'lifepulsehospital@upi'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy('upi', config?.bank_upi_id || 'lifepulsehospital@upi')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CBE6F5] bg-white px-2 py-1 text-[11px] font-semibold text-[#075B8E] hover:bg-[#EBF5FB]"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedKey === 'upi' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#4E6980]">
                    Payment method currently enabled: <span className="font-semibold text-[#04395E]">Hospital Bank Account QR Code Only</span>.
                  </p>
                </div>
              </div>

              <form onSubmit={handleConfirm} className="space-y-3 border-t border-[#CBE6F5] pt-4">
                <div>
                  <label htmlFor="qr-transaction-ref" className="block text-sm font-semibold text-[#04395E]">
                    Enter Transaction Reference Number after Payment
                  </label>
                  <input
                    id="qr-transaction-ref"
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="Example: UTR409281736452"
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#CBE6F5] px-3.5 py-2.5 text-sm text-[#04395E] outline-none transition focus:border-[#075B8E] focus:ring-2 focus:ring-[#075B8E]/15"
                  />
                </div>
                {error && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {error}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadReceipt}
                    disabled={downloading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE6F5] bg-white px-3.5 py-2 text-xs font-semibold text-[#075B8E] transition hover:bg-[#EBF5FB]"
                  >
                    {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    Download Booking Receipt PDF
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                    >
                      Pay Later
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B7F75] disabled:opacity-60"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Confirm QR Payment
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
