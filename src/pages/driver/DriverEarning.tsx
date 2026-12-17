import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Banknote, CalendarDays, Clock3, RefreshCw, Wallet } from "lucide-react";
import api from "../../services/api";

type FinancialSummary = {
  driverEarningsAccruedRupees?: number;
  driverEarningsPayableRupees?: number;
  driverEarningsRetainedCodRupees?: number;
  codCashCollectedByDriversRupees?: number;
  driverEarningsEligibleForSettlementRupees?: number;
  driverEarningsAwaitingCustomerPaymentRupees?: number;
  pendingPayoutRupees?: number;
  paidPayoutRupees?: number;
  platformCommissionEarnedRupees?: number;
  codCommissionOutstandingRupees?: number;
  onlinePaymentsReceivedRupees?: number;
};
type Settlement = {
  _id: string;
  settlementDate: string;
  status: "pending_payout" | "paid" | "no_payout";
  netPayoutRupees?: number;
  paidAmountRupees?: number;
  codCommissionOffsetRupees?: number;
  paidAt?: string;
};

const money = (value?: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value)
    : "—";
const dateLabel = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const statusLabel = (status: Settlement["status"]) =>
  status === "paid" ? "Paid" : status === "pending_payout" ? "Pending payout" : "No payout";

export default function DriverEarning() {
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [financialResult, settlementResult] = await Promise.all([
        api.get("/financial-ledger/driver/summary"),
        api.get("/settlements/driver", { params: { page: 1, limit: 50 } }),
      ]);
      if (!financialResult.data?.success) throw new Error("Unable to load your earnings summary.");

      // Keep the main earnings view available even when the optional settlement
      // summary endpoint is temporarily unavailable.
      let settlementSummary: Pick<FinancialSummary,
        "pendingPayoutRupees" | "paidPayoutRupees" | "codCommissionOutstandingRupees"> = {};
      try {
        const result = await api.get("/settlements/driver/summary");
        if (result.data?.success) {
          const value = result.data.summary || {};
          settlementSummary = {
            pendingPayoutRupees: value.pendingPayoutRupees,
            paidPayoutRupees: value.paidPayoutRupees,
            codCommissionOutstandingRupees: value.codCommissionOutstandingRupees,
          };
        }
      } catch {
        // Unknown settlement balances must not be presented as zero.
      }

      setSummary({
        ...(financialResult.data.summary || {}),
        ...settlementSummary,
      });
      setSettlements(Array.isArray(settlementResult.data?.settlements) ? settlementResult.data.settlements : []);
    } catch (requestError: unknown) {
      const message = (requestError as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
        || (requestError as { message?: string })?.message
        || "Unable to load earnings. Please try again.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // The raw ledger allocations are available on both the old and new APIs.
  // Sum integer paise to avoid rounding errors or adding COD twice after deployment.
  const totalEarned = typeof summary?.driverEarningsPayableRupees === "number"
    && typeof summary?.driverEarningsRetainedCodRupees === "number"
    ? (Math.round(summary.driverEarningsPayableRupees * 100)
      + Math.round(summary.driverEarningsRetainedCodRupees * 100)) / 100
    : summary?.driverEarningsAccruedRupees;

  const cards = [
    { label: "Total earned", value: money(totalEarned), icon: Wallet, tone: "blue" },
    { label: "COD earnings", value: money(summary?.driverEarningsRetainedCodRupees), icon: Banknote, tone: "green" },
    { label: "Awaiting online payment", value: money(summary?.driverEarningsAwaitingCustomerPaymentRupees), icon: Clock3, tone: "amber" },
    { label: "Pending payout", value: money(summary?.pendingPayoutRupees), icon: CalendarDays, tone: "orange" },
  ];

  return (
    <main className="lgp space-y-6">
      <header className="lgp-head lgp-head-split">
        <div><h1>My Earnings</h1><p>Your earnings, payment eligibility and daily settlement history</p></div>
        <button type="button" onClick={() => void load()} disabled={loading} className="lgp-btn lgp-btn-ghost">
          <RefreshCw aria-hidden="true" className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </header>

      {error && <div role="alert" className="lgp-alert lgp-alert-block"><AlertCircle aria-hidden="true" />{error}</div>}

      {!loading && summary && typeof summary.pendingPayoutRupees !== "number" && (
        <p role="status" className="text-sm text-slate-500">Settlement balances are temporarily unavailable. Refresh to check pending payouts and COD commission.</p>
      )}

      <section className="lgp-stats" aria-label="Earnings summary">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className="lgp-stat">
            <span className={`lgp-stat-icon lgp-tone-${tone}`}><Icon aria-hidden="true" /></span>
            <span className="lgp-stat-copy"><small>{label}</small><strong>{loading ? "—" : value}</strong></span>
          </article>
        ))}
      </section>

      <section className="lgp-card">
        <header className="lgp-card-head"><div><h2>Financial breakdown</h2><p>Values are sourced from your server-side financial ledger, not gross booking fares.</p></div></header>
        {loading ? <p className="p-5 text-sm text-slate-500">Loading financial summary…</p> : (
          <dl className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-sm text-slate-500">Online earnings (all time)</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.driverEarningsPayableRupees)}</dd></div>
            <div><dt className="text-sm text-slate-500">Online earnings with captured payment</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.driverEarningsEligibleForSettlementRupees)}</dd><p className="text-xs text-slate-500">Lifetime total, includes prior settlements</p></div>
            <div><dt className="text-sm text-slate-500">Gross online payments received</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.onlinePaymentsReceivedRupees)}</dd></div>
            <div><dt className="text-sm text-slate-500">Gross COD cash collected</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.codCashCollectedByDriversRupees)}</dd></div>
            <div><dt className="text-sm text-slate-500">Platform commission recorded</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.platformCommissionEarnedRupees)}</dd></div>
            <div><dt className="text-sm text-slate-500">Outstanding COD commission</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.codCommissionOutstandingRupees)}</dd></div>
            <div><dt className="text-sm text-slate-500">Paid payouts</dt><dd className="mt-1 text-xl font-extrabold">{money(summary?.paidPayoutRupees)}</dd></div>
          </dl>
        )}
        <p className="border-t border-slate-100 px-5 py-4 text-xs leading-5 text-slate-500">
          Total earned includes online and COD delivery earnings recorded after commission. COD earnings are the delivery allocation; actual cash collection is shown separately. Pending payout is the net amount in generated settlement batches awaiting payment, not lifetime online earnings. Older bookings without ledger entries are not automatically included.
        </p>
      </section>

      <section className="lgp-card overflow-hidden">
        <header className="lgp-card-head"><div><h2>Daily settlement history</h2><p>Settlement batches and payout status recorded by the administrator</p></div></header>
        {loading ? <p className="p-8 text-center text-sm text-slate-500">Loading settlements…</p> : settlements.length === 0 ? (
          <div className="lgp-empty"><CalendarDays aria-hidden="true" /><p>No settlements yet</p><small>Your daily settlement records will appear here once generated.</small></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Settlement date</th><th className="px-5 py-3">Net payout</th><th className="px-5 py-3">COD adjustment</th><th className="px-5 py-3">Paid amount</th><th className="px-5 py-3">Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{settlements.map((item) => (
                <tr key={item._id}>
                  <td className="px-5 py-4 font-semibold">{dateLabel(item.settlementDate)}</td>
                  <td className="px-5 py-4 font-bold">{money(item.netPayoutRupees)}</td>
                  <td className="px-5 py-4">{money(item.codCommissionOffsetRupees)}</td>
                  <td className="px-5 py-4">{money(item.paidAmountRupees)}</td>
                  <td className="px-5 py-4"><span className={`rounded-full px-3 py-1 text-xs font-bold ${item.status === "paid" ? "bg-emerald-50 text-emerald-700" : item.status === "pending_payout" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{statusLabel(item.status)}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
