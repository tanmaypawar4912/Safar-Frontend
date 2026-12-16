import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import {
  ArrowRight,
  BellRing,
  Clock3,
  MapPin,
  Truck,
  Weight,
  X,
} from "lucide-react";
import { formatDriverPrice, type DriverJob } from "../../hooks/useDriverJobs";

type DriverOfferNotificationProps = {
  offers: DriverJob[];
};

function vehicleName(job: DriverJob) {
  if (job.vehicle && typeof job.vehicle === "object") {
    return job.vehicle.name || "—";
  }
  return typeof job.vehicle === "string" && job.vehicle ? job.vehicle : "—";
}

export default function DriverOfferNotification({ offers }: DriverOfferNotificationProps) {
  // The authenticated jobs hook remains the source of truth.
  // Dismissal is UI-only: it never accepts or rejects a booking.
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const pending = offers.filter((item) => !dismissed.has(item._id));
  const offer = pending[0];

  if (!offer) return null;

  function dismiss(bookingId: string) {
    setDismissed((previous) => new Set([...previous, bookingId]));
  }

  const weight = offer.package?.weightKg;

  return createPortal(
    <aside
      className="fixed inset-x-3 top-3 z-[1000] mx-auto max-h-[calc(100dvh-1.5rem)] w-auto max-w-[420px] overflow-y-auto overscroll-contain rounded-3xl border border-[#d9d0bf] bg-[#faf7ed] text-slate-900 shadow-[0_20px_65px_rgba(28,43,32,0.24)] sm:inset-x-auto sm:right-5 sm:top-5 sm:mx-0 sm:w-[420px]"
      aria-label="New delivery notification"
    >
      <div className="h-1.5 bg-gradient-to-r from-[#23452f] via-[#56765c] to-[#b76a3d]" aria-hidden="true" />
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#fff2dc] to-[#f3d6ac] text-[#943f28] shadow-sm">
            <BellRing className="h-6 w-6 motion-safe:animate-[pulse_1.6s_ease-in-out_2]" aria-hidden="true" />
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#faf7ed] bg-[#943f28] px-1 text-[10px] font-bold text-white" aria-hidden="true">
              {pending.length > 9 ? "9+" : pending.length}
            </span>
          </span>
          <div className="min-w-0 flex-1" role="status" aria-live="polite" aria-atomic="true">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#943f28]">Safar · Delivery alerts</p>
            <h2 className="text-base font-extrabold leading-tight text-[#23452f]">New delivery request!</h2>
            <p className="mt-1 break-words text-xs text-slate-600">{offer.bookingCode || "New booking"}</p>
          </div>
          <button type="button" onClick={() => dismiss(offer._id)} aria-label="Dismiss delivery notification" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-[#eeeadd] focus-visible:outline-2 focus-visible:outline-offset-2">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d2e4d6] bg-[#eef7ef] px-3 py-2 text-xs font-semibold text-[#23452f]">
          <span className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" /> Available for you</span>
          {pending.length > 1 && <span>{pending.length} new offers</span>}
        </div>

        <div className="mt-3 rounded-2xl border border-[#e8dfcf] bg-white/70 p-3">
          <div className="flex gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e8f3e9] text-[#2d7650]"><MapPin className="h-4 w-4" aria-hidden="true" /></span>
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Pickup</p><p className="mt-1 break-words text-sm font-semibold leading-5">{offer.pickup?.address || "Pickup unavailable"}</p></div>
          </div>
          <div className="my-2 ml-[15px] h-4 border-l-2 border-dashed border-[#b9c8ba]" aria-hidden="true" />
          <div className="flex gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f9e8da] text-[#943f28]"><MapPin className="h-4 w-4" aria-hidden="true" /></span>
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Drop-off</p><p className="mt-1 break-words text-sm font-semibold leading-5">{offer.drop?.address || "Drop-off unavailable"}</p></div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="min-w-0 rounded-xl bg-[#eeeadd] p-3">
            <p className="flex items-center gap-1.5 text-xs text-slate-600"><Truck className="h-4 w-4 shrink-0" aria-hidden="true" />Vehicle</p>
            <p className="mt-1 break-words text-sm font-bold text-[#23452f]">{vehicleName(offer)}</p>
          </div>
          <div className="min-w-0 rounded-xl bg-[#eeeadd] p-3">
            <p className="flex items-center gap-1.5 text-xs text-slate-600"><Weight className="h-4 w-4 shrink-0" aria-hidden="true" />Cargo weight</p>
            <p className="mt-1 break-words text-sm font-bold text-[#23452f]">{typeof weight === "number" && Number.isFinite(weight) ? `${weight} kg` : "—"}</p>
          </div>
        </div>

        <div className="mt-3 rounded-2xl border border-[#cde6d4] bg-gradient-to-br from-[#e4f4e8] to-[#f3faf3] p-3 text-[#23452f]">
          <p className="text-xs font-semibold">Estimated booking fare</p>
          <p className="mt-1 break-words text-2xl font-extrabold tracking-tight">{formatDriverPrice(offer.fare?.estimatedFare)}</p>
        </div>
        <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#943f28]"><Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Offers can expire or be accepted by another driver.</p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => dismiss(offer._id)} className="min-h-11 rounded-xl border border-[#cfc9bb] px-2 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-[#eeeadd] focus-visible:outline-2 focus-visible:outline-offset-2">Dismiss</button>
          <Link to="/driver/jobs" onClick={() => dismiss(offer._id)} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-[#23452f] px-2 py-2 text-center text-sm font-semibold text-white transition-colors hover:bg-[#183323] focus-visible:outline-2 focus-visible:outline-offset-2">View request <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" /></Link>
        </div>
      </div>
    </aside>,
    document.body
  );
}
