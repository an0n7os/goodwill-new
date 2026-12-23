'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  CreditCard,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import { type getWebsiteTools } from '@/lib/websiteActions';
import { refundOnlinePayment, recheckOnlinePayment, recheckOnlineRefund } from '@/lib/paymentActions';
import { formatINR } from '@/lib/pricing';
import { toast } from '@/components/admin/Toaster';

type Data = Awaited<ReturnType<typeof getWebsiteTools>>;

const STATUS_BADGE: Record<string, string> = {
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  processed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  refunded: 'bg-slate-100 text-slate-600 border-slate-200',
  partially_refunded: 'bg-amber-50 text-amber-700 border-amber-200',
  refund_due: 'bg-rose-50 text-rose-700 border-rose-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function PaymentPanel({ data }: { data: Data }) {
  const [busy, start] = useTransition();
  const [target, setTarget] = useState('');
  const [amount, setAmount] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const keys = useRef(new Map<string, string>());
  const router = useRouter();

  const isReady = Boolean(data.readiness.paymentLive || data.readiness.paymentTest);
  const mode = data.readiness.paymentMode ?? (data.readiness.paymentTest ? 'test' : 'unconfigured');
  const webhookUrl = 'https://goodwillelectric.in/api/payments/webhook';

  const paidOrders = data.paymentOrders.filter((o) => o.paymentStatus === 'paid');
  const totalOnlineValue = paidOrders.reduce((s, o) => s + o.total, 0);
  const totalRefunded = data.refunds
    .filter((r) => r.status === 'processed')
    .reduce((s, r) => s + r.amount / 100, 0);

  const run = (job: () => Promise<{ success: boolean; error?: string }>) =>
    start(async () => {
      try {
        const r = await job();
        if (!r.success) return void toast.error(r.error || 'Could not reconcile payment.');
        toast.success('Provider record checked.');
        router.refresh();
      } catch {
        toast.error('Could not reach payment provider.');
      }
    });

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      toast.success('Webhook URL copied.');
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      toast.error('Could not copy URL.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Status Banner + KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="adm-card p-5 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Gateway Mode</span>
            <span className="text-xl font-semibold text-ink tracking-tight capitalize">
              {mode === 'live' ? 'Live' : mode === 'test' ? 'Test' : 'Setup Needed'}
            </span>
            <span className="text-[11px] text-slate-400">
              {isReady ? 'Razorpay active' : 'Keys / webhook missing'}
            </span>
          </div>
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
              isReady ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
            }`}
          >
            {isReady ? <ShieldCheck size={18} /> : <AlertCircle size={18} />}
          </div>
        </div>

        <div className="adm-card p-5 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Online Orders</span>
            <span className="text-xl font-semibold text-ink tracking-tight">{data.paymentOrders.length}</span>
            <span className="text-[11px] text-slate-400">{paidOrders.length} captured</span>
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-paper text-gold-dark">
            <CreditCard size={18} />
          </div>
        </div>

        <div className="adm-card p-5 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Captured Value</span>
            <span className="text-xl font-semibold text-ink tracking-tight">₹{formatINR(totalOnlineValue)}</span>
            <span className="text-[11px] text-slate-400">Verified by server</span>
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-emerald-50 text-emerald-600">
            <ArrowUpRight size={18} />
          </div>
        </div>

        <div className="adm-card p-5 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Refunded</span>
            <span className="text-xl font-semibold text-ink tracking-tight">₹{formatINR(totalRefunded)}</span>
            <span className="text-[11px] text-slate-400">{data.refunds.length} refund records</span>
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-slate-100 text-slate-600">
            <RotateCcw size={18} />
          </div>
        </div>
      </div>

      {/* Razorpay Integration Checklist Card */}
      <section className="adm-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-ink text-sm">Razorpay Integration Setup</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Server verifies every payment signature, captured amount, and currency before marking an order paid.
            </p>
          </div>
          <span
            className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
              mode === 'live'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : mode === 'test'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {mode === 'live' ? 'Live Active' : mode === 'test' ? 'Test Active' : 'Pending Setup'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2">
            <span className="font-mono font-medium text-slate-700 truncate">RAZORPAY_KEY_ID / SECRET</span>
            <span className={data.readiness.paymentKeys ? 'text-emerald-700 font-bold shrink-0' : 'text-amber-700 font-semibold shrink-0'}>
              {data.readiness.paymentKeys ? 'Connected' : 'Missing'}
            </span>
          </div>
          <div className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2">
            <span className="font-mono font-medium text-slate-700 truncate">RAZORPAY_WEBHOOK_SECRET</span>
            <span className={data.readiness.paymentWebhook ? 'text-emerald-700 font-bold shrink-0' : 'text-amber-700 font-semibold shrink-0'}>
              {data.readiness.paymentWebhook ? 'Connected' : 'Missing'}
            </span>
          </div>
          <div className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2">
            <span className="font-mono font-medium text-slate-700 truncate">{webhookUrl}</span>
            <button
              type="button"
              onClick={handleCopyWebhook}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-gold/50 text-ink font-semibold text-[11px] shrink-0 cursor-pointer"
              title="Copy webhook URL"
            >
              {copiedWebhook ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
              <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Online Payment Reconciliation */}
      <section className="adm-card p-5 space-y-4">
        <h2 className="font-semibold text-ink text-sm">Online payment reconciliation</h2>
        {data.paymentOrders.length ? (
          <div className="divide-y divide-slate-100">
            {data.paymentOrders.map((o) => (
              <div className="py-3.5 flex flex-wrap gap-3 items-center justify-between text-sm" key={o.id}>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-bold text-ink">{o.orderNumber}</span>
                  <span className="font-semibold text-slate-800">₹{formatINR(o.total)}</span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {o.status}
                  </span>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                      STATUS_BADGE[o.paymentStatus] ?? 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {o.paymentStatus.replaceAll('_', ' ')}
                  </span>
                </div>
                <button
                  className="adm-btn-ghost text-xs"
                  disabled={busy || !isReady}
                  onClick={() => run(() => recheckOnlinePayment(o.id))}
                >
                  <RefreshCw size={13} className={busy ? 'animate-spin' : ''} /> Check provider
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-4 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
            No online payment orders yet. Once Razorpay keys are added, customer UPI / card / netbanking orders will appear here.
          </p>
        )}
      </section>

      {/* Refund Management */}
      <section className="adm-card p-5 space-y-4">
        <div>
          <h2 className="font-semibold text-ink text-sm">Issue &amp; track refunds</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cancel the order or record a return first. Refunds are limited to money actually received and the remaining entitlement.
          </p>
        </div>
        <form
          className="grid sm:grid-cols-3 items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const [orderId, returnEntryId] = target.split(':');
            const signature = target + ':' + amount;
            let requestKey = keys.current.get(signature);
            if (!requestKey) {
              requestKey = crypto.randomUUID();
              keys.current.set(signature, requestKey);
            }
            run(() =>
              refundOnlinePayment({
                orderId,
                returnEntryId: returnEntryId || undefined,
                amount: Number(amount),
                requestKey,
              })
            );
          }}
        >
          <label className="adm-label">
            Refund target
            <select
              required
              className="adm-input mt-1 w-full"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Select cancelled order / return</option>
              {data.paymentOrders.flatMap((o) => [
                ...(o.status === 'CANCELLED' && o.paymentStatus === 'refund_due'
                  ? [
                      <option key={o.id} value={o.id + ':'}>
                        {o.orderNumber} · Cancellation
                      </option>,
                    ]
                  : []),
                ...o.returnEntries
                  .filter((r) => r.refundDue > r.refundPaid)
                  .map((r) => (
                    <option key={r.id} value={o.id + ':' + r.id}>
                      {o.orderNumber} · Return · ₹{formatINR(r.refundDue - r.refundPaid)} remaining
                    </option>
                  )),
              ])}
            </select>
          </label>
          <label className="adm-label">
            Amount ₹
            <input
              required
              className="adm-input mt-1 w-full"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <button className="adm-btn" disabled={busy || !isReady}>
            {mode === 'live' ? 'Request refund' : 'Request test refund'}
          </button>
        </form>

        {data.refunds.length > 0 && (
          <div className="divide-y divide-slate-100 pt-2">
            {data.refunds.map((r) => (
              <div key={r.id} className="text-sm flex flex-wrap gap-3 items-center justify-between py-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold text-ink">₹{formatINR(r.amount / 100)}</span>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                      STATUS_BADGE[r.status] ?? 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {r.status}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    {r.providerRefundId || 'Awaiting provider confirmation'}
                  </span>
                </div>
                {r.status !== 'processed' && (
                  <button
                    className="adm-btn-ghost text-xs"
                    disabled={busy || !isReady}
                    onClick={() =>
                      run(() =>
                        r.providerRefundId
                          ? recheckOnlineRefund(r.providerRefundId)
                          : refundOnlinePayment({
                              orderId: r.orderId,
                              returnEntryId: r.returnEntryId || undefined,
                              amount: r.amount / 100,
                              requestKey: r.requestKey,
                            })
                      )
                    }
                  >
                    Check / retry same refund
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
