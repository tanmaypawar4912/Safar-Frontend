import { useState } from "react";
import { ArrowRight, Banknote, CheckCircle2, Clock3, MapPin, Package, Phone, RefreshCw, Route, Truck, XCircle } from "lucide-react";
import { type DriverJob, activeStatuses, formatDriverPrice, statusLabel } from "../../hooks/useDriverJobs";
import { nextDeliveryAction, type DriverJobActions } from "../../hooks/useDriverJobActions";
import "./DriverJobWorkspace.css";

export function driverJobMatches(job: DriverJob, query: string) {
  const customer = typeof job.customer === "object" && job.customer ? job.customer.name : "";
  return [job.bookingCode, job.pickup?.address, job.drop?.address, job.package?.description, customer]
    .some(value => String(value || "").toLowerCase().includes(query.trim().toLowerCase()));
}

function vehicleName(job: DriverJob) {
  return typeof job.vehicle === "object" && job.vehicle
    ? job.vehicle.name || "Vehicle"
    : typeof job.vehicle === "string" ? job.vehicle : "Vehicle not specified";
}

function dateLabel(date?: string) {
  if (!date || Number.isNaN(new Date(date).getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date));
}

type Props = { job: DriverJob; actions: DriverJobActions; isOffer?: boolean };

export default function DriverJobCard({ job, actions, isOffer = false }: Props) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const active = activeStatuses.includes(job.status);
  const needsResponse = isOffer || job.status === "assigned";
  const next = active ? nextDeliveryAction[job.status] : undefined;
  const busy = actions.busyJobId === job._id;
  const disabled = actions.busyJobId !== null;
  const customer = typeof job.customer === "object" && job.customer ? job.customer : null;
  const expiry = isOffer ? job.dispatch?.offers?.find(offer => offer.status === "offered")?.expiresAt : undefined;
  const fare = job.fare?.finalFare ?? job.fare?.estimatedFare;
  const hasDistance = typeof job.route?.distanceKm === "number";
  const hasTime = typeof job.route?.durationMinutes === "number";

  async function decline() {
    const succeeded = await actions.respond(job, "reject", reason);
    if (succeeded) { setDeclining(false); setReason(""); }
  }

  return (
    <article className={`sdj-job-card ${active ? "sdj-job-active" : "sdj-job-offer"}`} aria-label={`Booking ${job.bookingCode || job._id}`}>
      <div className="sdj-job-heading">
        <div className="sdj-job-identity">
          <span className="sdj-job-symbol"><Truck aria-hidden="true" /></span>
          <div>
            <h3>{job.bookingCode || `Booking ${job._id.slice(-6).toUpperCase()}`}</h3>
            <p>{isOffer ? "Offered" : "Updated"} {dateLabel(isOffer ? job.createdAt : job.updatedAt || job.createdAt)}</p>
          </div>
        </div>
        <div className="sdj-job-heading-meta">
          <span className={`sdj-job-status ${active ? "sdj-job-status-active" : "sdj-job-status-offer"}`}>
            <span aria-hidden="true" />{isOffer ? "New offer" : statusLabel(job.status)}
          </span>
          <div className="sdj-job-fare"><span><Banknote aria-hidden="true" /> Booking fare</span><strong>{formatDriverPrice(fare)}</strong></div>
        </div>
      </div>
      <div className="sdj-job-grid">
        <div className="sdj-job-actions">
          {next && (
            <>
              <p className="sdj-next-label">Next delivery step</p>
              <button type="button" className="sdj-primary" disabled={disabled} onClick={() => void actions.advance(job)}>
                {busy ? <RefreshCw className="sdj-spin" aria-hidden="true" /> : next.status === "delivered" ? <CheckCircle2 aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
                {busy ? "Updating…" : next.label}
              </button>
              <p className="sdj-action-helper">{next.helper}</p>
            </>
          )}
          {needsResponse && (
            <>
              <p className="sdj-next-label">{isOffer ? "Respond to offer" : "Assignment needs your response"}</p>
              {expiry && <p className="sdj-action-helper sdj-expiry"><Clock3 aria-hidden="true" /> Respond by {dateLabel(expiry)}</p>}
              {declining ? (
                <div className="sdj-decline">
                  <label htmlFor={`decline-${job._id}`}>Reason for declining</label>
                  <textarea id={`decline-${job._id}`} rows={2} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={disabled} placeholder="Enter a brief reason" />
                  <button type="button" className="sdj-danger" disabled={disabled || reason.trim().length < 3} onClick={() => void decline()}>{busy ? "Submitting…" : "Confirm decline"}</button>
                  <button type="button" className="sdj-secondary" disabled={disabled} onClick={() => { setDeclining(false); setReason(""); }}>Cancel</button>
                </div>
              ) : (
                <div className="sdj-response-buttons">
                  <button type="button" className="sdj-primary" disabled={disabled} onClick={() => void actions.respond(job, "accept")}><CheckCircle2 aria-hidden="true" />{busy ? "Submitting…" : "Accept job"}</button>
                  <button type="button" className="sdj-danger" disabled={disabled} onClick={() => setDeclining(true)}><XCircle aria-hidden="true" />Decline</button>
                </div>
              )}
            </>
          )}
        </div>
        <div className="sdj-job-info">
          <div className="sdj-job-route">
            <div className="sdj-stop"><span className="sdj-pin sdj-pin-pickup"><MapPin aria-hidden="true" /></span><div><small>Pickup</small><p>{job.pickup?.address || "Pickup unavailable"}</p></div></div>
            <div className="sdj-stop"><span className="sdj-pin sdj-pin-drop"><MapPin aria-hidden="true" /></span><div><small>Destination</small><p>{job.drop?.address || "Drop unavailable"}</p></div></div>
          </div>
          <div className="sdj-job-metrics">
            <span><Package aria-hidden="true" /> {job.package?.description || "Package not specified"} · {job.package?.weightKg ?? "—"} kg</span>
            <span><Truck aria-hidden="true" /> {vehicleName(job)}</span>
            {(hasDistance || hasTime) && <span><Route aria-hidden="true" /> {hasDistance ? `${job.route!.distanceKm!.toFixed(1)} km` : ""}{hasDistance && hasTime ? " · " : ""}{hasTime ? `${job.route!.durationMinutes} min est.` : ""}</span>}
          </div>
          {!isOffer && (
            <div className="sdj-job-contact">
              <span><small>Customer</small><strong>{customer?.name || "Details unavailable"}</strong></span>
              {customer?.phone && <a href={`tel:${customer.phone}`} className="sdj-secondary"><Phone aria-hidden="true" />Call customer</a>}
            </div>
          )}
          {!isOffer && job.package?.specialInstructions && <p className="sdj-instructions"><strong>Special instructions:</strong> {job.package.specialInstructions}</p>}
        </div>
      </div>
    </article>
  );
}
