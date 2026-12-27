import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Loader2, ShieldCheck, AlertCircle, Clock, CheckCircle2, ArrowRight, MessageSquare } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { ImageUploadInput } from '@/components/ImageUploadInput';
import { formatPerGuestPrice, type ActiveCapacityPackage, type PricedCapacityPackage } from '@/lib/capacityPackages';

interface CapacityStatusResponse {
  weddingId: string;
  coupleNames: string;
  slug: string;
  baseMaxPax: number;
  activePackage: ActiveCapacityPackage | null;
  bonusGuests: number;
  effectiveMaxPax: number;
  currentGuestCount: number;
  remainingGuests: number;
  pendingOrder: any | null;
  packages: PricedCapacityPackage[];
  gcashQrCodeUrl: string;
  gcashAccountHolder: string;
}

interface CapacityUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  weddingId: string | null | undefined;
  coupleNames?: string;
  userEmail?: string | null;
  onOrderChanged?: () => void;
}

function generateIdempotencyKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `cap-${crypto.randomUUID().replace(/[^a-zA-Z0-9_\-]/g, '')}`;
    }
  } catch {}
  return `cap-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function CapacityUpgradeModal({
  isOpen,
  onClose,
  weddingId,
  coupleNames,
  userEmail,
  onOrderChanged,
}: CapacityUpgradeModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<CapacityStatusResponse | null>(null);
  const [selectedPkgId, setSelectedPkgId] = useState<string | null>(null);
  const [step, setStep] = useState<'select' | 'gcash'>('select');
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());

  const loadStatus = useCallback(async () => {
    if (!weddingId || !auth.currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch(`/api/capacity/status/${encodeURIComponent(weddingId)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'The capacity verification service could not be reached on this host. Please try refreshing or contact support.'
        );
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to load verified capacity options.');
      }
      if (!data || !Array.isArray(data.packages)) {
        throw new Error('Received an incomplete capacity response from the server. Please try again.');
      }
      setStatus(data);
      // Reset selection to first eligible package if current selection is ineligible
      setSelectedPkgId((prev) => {
        const stillOk = data.packages.some((p: PricedCapacityPackage) => p.id === prev && p.eligible);
        if (stillOk) return prev;
        const firstEligible = data.packages.find((p: PricedCapacityPackage) => p.eligible);
        return firstEligible ? firstEligible.id : null;
      });
    } catch (err: any) {
      setStatus(null);
      setError(err.message || 'Unable to load capacity options.');
    } finally {
      setLoading(false);
    }
  }, [weddingId]);

  useEffect(() => {
    if (isOpen && weddingId) {
      setStep('select');
      setSuccessMsg(null);
      setError(null);
      setReferenceNo('');
      setPaymentProofUrl('');
      setNotes('');
      setIdempotencyKey(generateIdempotencyKey());
      loadStatus();
    }
  }, [isOpen, weddingId, loadStatus]);

  const selectedPackage = status?.packages?.find((p) => p.id === selectedPkgId) || null;

  const submitOrder = async (paymentMethod: 'gcash' | 'messenger') => {
    if (!status || !selectedPackage || !auth.currentUser) return;

    if (paymentMethod === 'gcash') {
      if (!referenceNo.trim() || referenceNo.trim().length < 6) {
        setError('Please enter your GCash reference number (at least 6 characters).');
        return;
      }
      if (!paymentProofUrl.trim() || !paymentProofUrl.trim().startsWith('https://')) {
        setError('Please upload your GCash payment proof screenshot.');
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const payload: Record<string, any> = {
        weddingId: status.weddingId,
        packageId: selectedPackage.id,
        paymentMethod,
        idempotencyKey,
      };
      if (notes.trim()) payload.notes = notes.trim();
      if (paymentMethod === 'gcash') {
        payload.referenceNo = referenceNo.trim();
        payload.paymentProofUrl = paymentProofUrl.trim();
      }

      const res = await fetch('/api/capacity/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Capacity order service is unreachable right now. Please try again later.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit capacity package order.');
      }

      const order = data.order;
      setIdempotencyKey(generateIdempotencyKey());

      if (paymentMethod === 'messenger' && order) {
        const message = [
          `Hello SuperAdmin, I submitted a Guest Capacity Order for verification.`,
          ``,
          `Order ID: ${order.id}`,
          `Event: ${status.coupleNames} (${status.weddingId})`,
          `Package: ${order.targetPackageLabel}${order.isUpgrade ? ` (Upgrade from +${order.previousPackageGuests} Guests)` : ''}`,
          `Amount Due: ₱${order.serverCalculatedAmount} PHP`,
          `Guest Limit Change: ${order.previousMaxPax} -> ${order.newMaxPax} Guests`,
          `Email: ${userEmail || order.userEmail || 'N/A'}`,
        ].join('\n');
        const url = `https://m.me/977746092094010?text=${encodeURIComponent(message)}`;
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.click();
      }

      setSuccessMsg(
        `Order #${String(order?.id || '').slice(0, 8)} submitted and awaiting SuperAdmin payment verification. Your guest limit will update automatically once approved.`
      );
      setStep('select');
      setReferenceNo('');
      setPaymentProofUrl('');
      setNotes('');
      await loadStatus();
      onOrderChanged?.();
    } catch (err: any) {
      setError(err.message || 'Failed to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelPending = async () => {
    if (!status?.pendingOrder?.id || !auth.currentUser) return;
    setCancelling(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch(`/api/capacity/orders/${encodeURIComponent(status.pendingOrder.id)}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Unable to reach order cancellation endpoint.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to cancel pending order.');
      }
      setSuccessMsg('Pending order cancelled. You can now choose a new package.');
      await loadStatus();
      onOrderChanged?.();
    } catch (err: any) {
      setError(err.message || 'Failed to cancel order.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#1A1715]/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="bg-[#FFFEFB] border border-[#D6D0C4] max-w-lg w-full max-h-[90vh] overflow-y-auto relative z-[310] shadow-2xl font-sans rounded-sm"
          >
            {/* Header */}
            <div className="p-6 md:p-7 border-b border-[#D6D0C4] bg-[#F8F6F1] flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] uppercase font-semibold tracking-[0.2em] text-[#C55221] mb-1">
                  Per-Event Guest Capacity
                </p>
                <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] leading-tight">
                  Increase Guest Limit
                </h3>
                <p className="text-xs text-[#524C44] mt-1">
                  Event: <span className="font-semibold text-[#1A1715]">{status?.coupleNames || coupleNames || weddingId}</span>
                </p>
              </div>
              <button
                onClick={onClose}
                className="p-2 hover:bg-[#EFECE5] rounded-sm text-[#524C44] hover:text-[#1A1715] cursor-pointer"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 md:p-7 space-y-6">
              {loading && !status ? (
                <div className="py-12 flex flex-col items-center gap-3 text-[#524C44]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#C55221]" />
                  <p className="text-xs font-mono uppercase tracking-wider">Verifying event capacity...</p>
                </div>
              ) : (
                <>
                  {error && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-sm flex items-start justify-between gap-3 text-xs text-red-800">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                        <span>{error}</span>
                      </div>
                      {!status && (
                        <button
                          type="button"
                          onClick={loadStatus}
                          className="shrink-0 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#C55221] hover:underline cursor-pointer"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  )}

                  {successMsg && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-sm flex items-start gap-2.5 text-xs text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  {/* Current Verified Summary */}
                  {status && (
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3.5 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm">
                        <p className="font-mono text-[9px] uppercase tracking-wider text-[#524C44]">Base Plan</p>
                        <p className="font-display-impeccable font-bold text-lg text-[#1A1715] tabular-nums mt-0.5">
                          {status.baseMaxPax}
                        </p>
                      </div>
                      <div className="p-3.5 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm">
                        <p className="font-mono text-[9px] uppercase tracking-wider text-[#524C44]">Active Add-On</p>
                        <p className="font-display-impeccable font-bold text-lg text-[#C55221] tabular-nums mt-0.5">
                          {status.activePackage ? `+${status.activePackage.guests}` : 'None'}
                        </p>
                      </div>
                      <div className="p-3.5 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm">
                        <p className="font-mono text-[9px] uppercase tracking-wider text-[#524C44]">Total Limit</p>
                        <p className="font-display-impeccable font-bold text-lg text-[#1A1715] tabular-nums mt-0.5">
                          {status.currentGuestCount} / {status.effectiveMaxPax}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Pending Order Banner */}
                  {status?.pendingOrder && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-sm space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <div className="text-xs space-y-1">
                            <p className="font-semibold text-amber-900">
                              Pending Verification: {status.pendingOrder.targetPackageLabel}
                            </p>
                            <p className="text-amber-800 tabular-nums">
                              Order <span className="font-mono">{status.pendingOrder.id.slice(0, 10)}</span> · ₱{status.pendingOrder.serverCalculatedAmount} PHP ·{' '}
                              Limit {status.pendingOrder.previousMaxPax} → {status.pendingOrder.newMaxPax}
                            </p>
                            {status.pendingOrder.referenceNo && (
                              <p className="text-amber-800 font-mono text-[11px]">
                                Ref: {status.pendingOrder.referenceNo}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-amber-200/70">
                        <p className="text-[11px] text-amber-800">
                          Additional capacity activates only after SuperAdmin verifies payment.
                        </p>
                        <button
                          onClick={handleCancelPending}
                          disabled={cancelling}
                          className="text-[11px] font-semibold text-red-700 hover:underline whitespace-nowrap ml-3 cursor-pointer disabled:opacity-50"
                        >
                          {cancelling ? 'Cancelling...' : 'Cancel Order'}
                        </button>
                      </div>
                    </div>
                  )}

                  {step === 'select' && status && (
                    <>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-semibold">
                            Choose Capacity Package
                          </p>
                          <span className="text-[10px] text-[#524C44]">
                            1 active package per event
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {(status.packages || []).map((pkg) => {
                            const isSelected = selectedPkgId === pkg.id && pkg.eligible;
                            return (
                              <button
                                key={pkg.id}
                                type="button"
                                disabled={!pkg.eligible}
                                onClick={() => setSelectedPkgId(pkg.id)}
                                className={`p-4 border rounded-sm transition-all text-left relative ${
                                  pkg.isCurrent
                                    ? 'border-emerald-600 bg-emerald-50/70 cursor-not-allowed'
                                    : !pkg.eligible
                                    ? 'border-[#D6D0C4] bg-[#EFECE5]/60 opacity-65 cursor-not-allowed'
                                    : isSelected
                                    ? 'border-[#C55221] bg-[#C55221]/5 ring-1 ring-[#C55221] cursor-pointer'
                                    : 'border-[#D6D0C4] hover:border-[#C55221]/60 bg-[#F8F6F1] cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm font-bold text-[#1A1715] tabular-nums">{pkg.label}</p>
                                  {pkg.isCurrent && (
                                    <span className="font-mono text-[9px] uppercase font-bold text-emerald-700">Active</span>
                                  )}
                                  {pkg.disabledReason === 'downgrade_not_allowed' && (
                                    <span className="font-mono text-[9px] uppercase text-[#524C44]">Locked</span>
                                  )}
                                </div>
                                <p className="text-sm font-semibold text-[#C55221] mt-1 tabular-nums">
                                  {pkg.isUpgrade ? `₱${pkg.upgradePrice} upgrade` : `₱${pkg.price}`}
                                </p>
                                <p className="text-[11px] font-medium text-[#524C44] mt-0.5 tabular-nums">
                                  {formatPerGuestPrice(pkg.price, pkg.guests)} per guest
                                </p>
                                {pkg.isUpgrade && (
                                  <p className="text-[10px] text-[#524C44] mt-0.5 tabular-nums">
                                    Full price ₱{pkg.price} − ₱{pkg.price - pkg.upgradePrice} paid
                                  </p>
                                )}
                                <p className="text-[10px] text-[#524C44] mt-1 font-mono tabular-nums">
                                  New limit: {status.baseMaxPax + pkg.guests} guests
                                </p>
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-[#524C44] leading-relaxed">
                          Packages cannot be stacked or purchased repeatedly. When upgrading to a higher tier, you only pay the price difference. Downgrades are unavailable while a package is active.
                        </p>
                      </div>

                      {selectedPackage && selectedPackage.eligible && (
                        <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-[#1A1715]">
                              {selectedPackage.isUpgrade ? 'Upgrade Summary' : 'Order Summary'}
                            </p>
                            <p className="text-[#524C44] mt-0.5 tabular-nums">
                              Limit {status.effectiveMaxPax} <ArrowRight className="inline w-3 h-3 mx-0.5" /> {status.baseMaxPax + selectedPackage.guests} guests
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-[10px] uppercase text-[#524C44]">Server-Verified Total</p>
                            <p className="font-display-impeccable font-bold text-xl text-[#1A1715] tabular-nums">
                              ₱{selectedPackage.upgradePrice} PHP
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => setStep('gcash')}
                          disabled={!selectedPackage || !selectedPackage.eligible || submitting}
                          className="w-full bg-[#C55221] hover:bg-[#9F3E16] text-white py-3.5 rounded-sm font-mono text-[11px] uppercase font-semibold tracking-[0.15em] transition-colors flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          Submit GCash Payment Proof
                        </button>
                        <button
                          type="button"
                          onClick={() => submitOrder('messenger')}
                          disabled={!selectedPackage || !selectedPackage.eligible || submitting}
                          className="w-full bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] py-3.5 rounded-sm font-mono text-[11px] uppercase font-semibold tracking-[0.15em] transition-colors flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4 text-[#C55221]" />}
                          Create Pending Order & Message Admin
                        </button>
                        <p className="text-[10px] text-[#524C44] text-center leading-relaxed">
                          All orders start as <span className="font-semibold">Pending</span>. Capacity is granted strictly after SuperAdmin payment verification.
                        </p>
                      </div>
                    </>
                  )}

                  {step === 'gcash' && status && selectedPackage && (
                    <div className="space-y-5">
                      <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm flex flex-col sm:flex-row items-center gap-4">
                        {status.gcashQrCodeUrl ? (
                          <img
                            src={status.gcashQrCodeUrl}
                            alt="GCash QR Code"
                            className="w-28 h-28 object-contain border border-[#D6D0C4] bg-white rounded-sm shrink-0"
                          />
                        ) : null}
                        <div className="text-xs space-y-1 text-center sm:text-left">
                          <p className="font-mono text-[10px] uppercase tracking-wider text-[#524C44]">Send Exact Amount</p>
                          <p className="font-display-impeccable font-bold text-2xl text-[#C55221] tabular-nums">
                            ₱{selectedPackage.upgradePrice} PHP
                          </p>
                          <p className="text-[#1A1715] font-semibold">{status.gcashAccountHolder}</p>
                          <p className="text-[#524C44]">
                            {selectedPackage.label}{selectedPackage.isUpgrade ? ' (Upgrade difference)' : ''} · Event limit {status.effectiveMaxPax} → {status.baseMaxPax + selectedPackage.guests}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] block">
                          GCash Reference Number *
                        </label>
                        <input
                          type="text"
                          value={referenceNo}
                          onChange={(e) => setReferenceNo(e.target.value)}
                          placeholder="e.g. 1234 5678 90123"
                          maxLength={64}
                          className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-sm font-mono text-[#1A1715] focus:outline-none focus:border-[#C55221]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <ImageUploadInput
                          label="Payment Screenshot Proof *"
                          value={paymentProofUrl}
                          onChange={setPaymentProofUrl}
                          onlyUpload
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] block">
                          Optional Note
                        </label>
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Account name used for payment"
                          maxLength={300}
                          className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-sm text-[#1A1715] focus:outline-none focus:border-[#C55221]"
                        />
                      </div>

                      <div className="flex items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setStep('select')}
                          disabled={submitting}
                          className="px-4 py-3 border border-[#D6D0C4] bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] rounded-sm font-mono text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-50"
                        >
                          Back
                        </button>
                        <button
                          type="button"
                          onClick={() => submitOrder('gcash')}
                          disabled={submitting}
                          className="flex-1 bg-[#C55221] hover:bg-[#9F3E16] text-white py-3 rounded-sm font-mono text-[11px] uppercase font-semibold tracking-[0.15em] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                          Submit for Admin Verification
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
