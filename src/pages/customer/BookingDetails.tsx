import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { isAxiosError } from "axios";
import {
  ArrowLeft,
  AlertTriangle,
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Route,
  ShieldCheck,
  Truck,
  UserRound,
  Weight,
  X,
  XCircle,
} from "lucide-react";

import api from "../../services/api";
import BookingPaymentAction from "../../components/booking/BookingPaymentAction";
import BookingLiveTracking from "../../components/booking/BookingLiveTracking";
import "./BookingDetails.css";

type BookingStatus =
  | "pending"
  | "assigned"
  | "accepted"
  | "arriving_at_pickup"
  | "arrived_at_pickup"
  | "picked_up"
  | "in_transit"
  | "arrived_at_drop"
  | "delivered"
  | "cancelled";

interface BookingParty {
  _id?: string;
  name: string;
  phone?: string;
}

interface BookingStatusHistoryEntry {
  status: BookingStatus;
  changedBy?: { _id?: string; name?: string; role?: string } | string | null;
  note?: string;
  createdAt?: string;
}

interface Booking {
  _id: string;
  bookingCode: string;
  status: BookingStatus;
  paymentStatus: string;
  canResumePayment?: boolean;
  createdAt: string;
  updatedAt?: string;
  cancelledAt?: string | null;
  cancellationReason?: string;
  statusHistory?: BookingStatusHistoryEntry[];
  customer: BookingParty | string | null;
  driver: BookingParty | string | null;
  vehicle:
    | {
        _id?: string;
        name: string;
        capacityKg?: number;
      }
    | string
    | null;
  pickup: { address: string };
  drop: { address: string };
  package: {
    description: string;
    weightKg: number;
    specialInstructions?: string;
  };
  route: {
    distanceKm: number;
    durationMinutes: number;
  };
  fare: {
    currency?: string;
    estimatedFare: number;
    finalFare: number | null;
  };
}

const deliverySteps: BookingStatus[] = [
  "pending",
  "assigned",
  "accepted",
  "arriving_at_pickup",
  "arrived_at_pickup",
  "picked_up",
  "in_transit",
  "arrived_at_drop",
  "delivered",
];

const stepDescriptions: Record<string, string> = {
  pending: "Your booking is awaiting driver assignment.",
  assigned: "A driver has been assigned to your delivery.",
  accepted: "The driver has accepted the delivery job.",
  arriving_at_pickup: "The driver is travelling to the pickup location.",
  arrived_at_pickup: "The driver has arrived at the pickup location.",
  picked_up: "Your package has been picked up.",
  in_transit: "Your package is on its way to the destination.",
  arrived_at_drop: "The driver has arrived at the destination.",
  delivered: "Your delivery has been completed.",
  cancelled: "This booking has been cancelled.",
};

const formatStatus = (status: string) =>
  status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatPrice = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);

const formatDate = (value?: string) => {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

function getErrorMessage(error: unknown) {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 429) return "Too many requests. Automatic refresh is paused. Wait a moment, then retry manually.";
    if (status === 401) return "Your session may have expired. Please log in again.";
    if (status === 403) return "You do not have permission to view this booking.";
    if (status === 404) return "This booking was not found. Check the booking link and try again.";
    return error.response?.data?.message || (error.code === "ERR_NETWORK" ? "Cannot connect to Safar API. Check that the backend is running." : "Unable to load booking details.");
  }
  return error instanceof Error ? error.message : "Unable to load booking details.";
}

function BookingDetails() {
  const { id } = useParams();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [pollingPaused, setPollingPaused] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [cancelNotice, setCancelNotice] = useState("");
  const [showAllUpdates, setShowAllUpdates] = useState(false);
  const [showStageDetails, setShowStageDetails] = useState(false);
  const requestInProgress = useRef(false);
  const bookingRef = useRef<Booking | null>(null);

  // Stable callback: it depends on the booking ID only, not booking state.
  // This prevents a state update from recreating the polling callback and
  // accidentally triggering a rapid repeat-request loop.
  const loadBooking = useCallback(async (silent = false) => {
    if (!id) {
      setError("Booking ID is missing.");
      setLoading(false);
      return;
    }
    if (requestInProgress.current) return;

    requestInProgress.current = true;
    if (silent) setRefreshing(true);
    else {
      setLoading(true);
      setError("");
    }

    try {
      const response = await api.get(`/bookings/${id}`);
      if (!response.data.success || !response.data.booking) {
        throw new Error(response.data.message || "Unable to load booking details.");
      }

      const loadedBooking = response.data.booking as Booking;
      bookingRef.current = loadedBooking;
      setBooking(loadedBooking);
      setLastUpdated(new Date().toISOString());
      setSyncError("");
      setError("");
      setPollingPaused(false);
    } catch (requestError: unknown) {
      const message = getErrorMessage(requestError);
      if (silent && bookingRef.current !== null) {
        setSyncError(message);
      } else {
        setError(message);
      }
      if (isAxiosError(requestError) && requestError.response?.status === 429) {
        setPollingPaused(true);
      }
    } finally {
      requestInProgress.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  const submitCancellation = useCallback(async () => {
    if (!id || cancelling) return;

    setCancelling(true);
    setCancelError("");
    setCancelNotice("");

    try {
      const response = await api.patch(`/bookings/${id}/cancel`, {
        cancellationReason: cancellationReason.trim(),
      });

      if (!response.data?.success) {
        throw new Error(response.data?.message || "Unable to cancel this booking.");
      }

      setShowCancelDialog(false);
      setCancellationReason("");
      setCancelNotice(response.data.message || "Your booking has been cancelled.");
      await loadBooking(false);
    } catch (requestError: unknown) {
      setCancelError(getErrorMessage(requestError));
      // A driver may have accepted while the dialog was open. Refresh the
      // booking so the customer sees the authoritative current status.
      void loadBooking(true);
    } finally {
      setCancelling(false);
    }
  }, [id, cancelling, cancellationReason, loadBooking]);

  useEffect(() => {
    setShowAllUpdates(false);
    setShowStageDetails(false);
    void loadBooking(false);
  }, [loadBooking]);

  // Poll only while a booking is active. Pause automatic requests after a 429
  // so the page never continues hammering the rate limiter.
  useEffect(() => {
    if (!booking || booking.status === "delivered" || booking.status === "cancelled" || pollingPaused) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (!requestInProgress.current) void loadBooking(true);
    }, 15000);

    return () => window.clearInterval(intervalId);
  }, [booking?.status, pollingPaused, loadBooking]);

  const isCancelled = booking?.status === "cancelled";
  const canCancelBooking = Boolean(
    booking &&
      ["pending", "assigned"].includes(booking.status) &&
      ["unpaid", "failed"].includes(booking.paymentStatus)
  );
  const currentStepIndex = booking ? deliverySteps.indexOf(booking.status) : -1;
  const progress = currentStepIndex < 0 ? 0 : (currentStepIndex / (deliverySteps.length - 1)) * 100;
  const driver = booking && typeof booking.driver === "object" ? booking.driver : null;
  const vehicle = booking && typeof booking.vehicle === "object" ? booking.vehicle : null;

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-slate-50 px-5 py-10 text-slate-900">
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
            <RefreshCw className="h-7 w-7 animate-spin" />
          </span>
          <p className="mt-4 text-sm font-semibold text-slate-600">Loading delivery tracking...</p>
        </div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-slate-50 px-4 py-10 text-slate-900">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-9">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
            <Package className="h-7 w-7" />
          </span>
          <h1 className="mt-5 text-2xl font-black tracking-tight sm:text-3xl">Booking unavailable</h1>
          <p role="alert" className="mt-3 text-sm leading-6 text-slate-600">{error || "Booking details could not be loaded."}</p>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadBooking(false)}
            className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Try again
          </button>
          <Link to="/customer/orders" className="mt-4 block text-sm font-semibold text-slate-500 hover:text-orange-600">Back to My Orders</Link>
        </div>
      </div>
    );
  }

  const history = [...(booking.statusHistory ?? [])].sort(
    (left, right) => new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime()
  );
  const visibleHistory = showAllUpdates ? history : history.slice(0, 3);
  const finished = isCancelled || booking.status === "delivered";
  const fareLabel = booking.fare.finalFare == null ? "Estimated fare" : "Final fare";
  const fareAmount = formatPrice(booking.fare.finalFare ?? booking.fare.estimatedFare);
  const vehicleName = vehicle?.name || "Not available";

  return (
    <div className="safar-booking-page">
      <main className="safar-booking-main">
        <header className="safar-booking-header">
          <div className="safar-booking-heading">
            <Link to="/customer/orders" className="safar-booking-back">
              <ArrowLeft aria-hidden="true" /> My Orders
            </Link>
            <h1>{booking.bookingCode}</h1>
            <p className="safar-booking-date">
              <CalendarDays aria-hidden="true" /> {formatDate(booking.createdAt)}
            </p>
          </div>
          <div className="safar-booking-actions">
            {!isCancelled && booking.status !== "delivered" && !canCancelBooking && (
              <Link to="/customer/complaints" className="safar-booking-button safar-booking-button-help">
                Cancellation help <ArrowRight aria-hidden="true" />
              </Link>
            )}
            {canCancelBooking && (
              <button
                type="button"
                onClick={() => { setCancelError(""); setCancelNotice(""); setShowCancelDialog(true); }}
                className="safar-booking-button safar-booking-button-danger"
              >
                <Ban aria-hidden="true" /> Cancel booking
              </button>
            )}
            <button type="button" onClick={() => void loadBooking(true)} disabled={refreshing} className="safar-booking-button">
              <RefreshCw aria-hidden="true" className={refreshing ? "animate-spin" : ""} /> Refresh status
            </button>
          </div>
        </header>

        {syncError && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <span>{syncError}</span>
            {pollingPaused && <span className="font-bold">Automatic refresh paused</span>}
          </div>
        )}

        {cancelNotice && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            {cancelNotice}
          </div>
        )}

        <section className="safar-booking-card safar-booking-current" aria-label="Current booking status">
          <div className="safar-booking-current-copy">
            <span className={`safar-booking-icon safar-booking-icon--large ${isCancelled ? "safar-booking-icon--danger" : booking.status === "delivered" ? "safar-booking-icon--done" : "safar-booking-icon--active"}`}>
              {isCancelled ? <XCircle aria-hidden="true" /> : booking.status === "delivered" ? <CheckCircle2 aria-hidden="true" /> : <Truck aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="safar-booking-kicker">Current status</p>
              <h2>{formatStatus(booking.status)}</h2>
              <p className="safar-booking-muted">{stepDescriptions[booking.status] || "Your booking status has been updated."}</p>
            </div>
          </div>
          <div className="safar-booking-fare">
            <div>
              <p>{fareLabel}</p>
              <strong>{fareAmount}</strong>
            </div>
            <span className={`safar-booking-payment ${booking.paymentStatus === "paid" ? "safar-booking-payment--paid" : ""}`}>
              Payment: {formatStatus(booking.paymentStatus)}
            </span>
          </div>
        </section>

        {booking.canResumePayment && (
          <BookingPaymentAction bookingId={booking._id} bookingCode={booking.bookingCode}
            paymentMethod="online" paymentStatus={booking.paymentStatus}
            amount={booking.fare.finalFare ?? booking.fare.estimatedFare}
            onPaid={() => loadBooking(false)} />
        )}

        <div className={finished ? "safar-booking-finished" : "safar-booking-pair safar-booking-tracking-pair"}>
          {!finished && <BookingLiveTracking bookingId={booking._id} status={booking.status} />}

          <div className="safar-booking-route-column">
            <section className="safar-booking-card safar-booking-route" aria-labelledby="safar-route-title">
              <div className="safar-booking-card-heading">
                <span className="safar-booking-icon"><Route aria-hidden="true" /></span>
                <div>
                  <h2 id="safar-route-title">Delivery route</h2>
                  <p>Pickup to destination</p>
                </div>
              </div>
              <div className="safar-booking-route-metrics">
                <span><Route aria-hidden="true" /> {booking.route.distanceKm} km</span>
                <span><Clock3 aria-hidden="true" /> {booking.route.durationMinutes} min estimate</span>
              </div>

              <div className="safar-booking-addresses">
                <div className="safar-booking-stop safar-booking-stop--pickup">
                  <span className="safar-booking-stop-icon"><MapPin aria-hidden="true" /></span>
                  <div><small>Pickup</small><p>{booking.pickup.address}</p></div>
                </div>
                <div className="safar-booking-stop safar-booking-stop--drop">
                  <span className="safar-booking-stop-icon"><MapPin aria-hidden="true" /></span>
                  <div><small>Destination</small><p>{booking.drop.address}</p></div>
                </div>
              </div>

              <div className="safar-booking-route-progress">
                <div className="safar-booking-progress-label">
                  <span>Booking progress</span>
                  <strong>{formatStatus(booking.status)}</strong>
                </div>
                <div className="safar-booking-progress-track" aria-label="Booking stage progress (not live GPS)">
                  <div className={`safar-booking-progress-fill ${isCancelled ? "is-cancelled" : ""}`} style={{ width: `${isCancelled ? 0 : progress}%` }} />
                  {!isCancelled && (
                    <span className="safar-booking-progress-truck" style={{ left: `clamp(15px, ${progress}%, calc(100% - 15px))` }}>
                      <Truck aria-hidden="true" />
                    </span>
                  )}
                </div>
                <p className="safar-booking-fine-print">Shows booking stage, not the truck's live GPS position.</p>
              </div>
            </section>

            <section className="safar-booking-card" aria-labelledby="safar-driver-title">
              <div className="safar-booking-card-heading">
                <span className="safar-booking-icon"><UserRound aria-hidden="true" /></span>
                <div>
                  <h2 id="safar-driver-title">Driver information</h2>
                  <p>Your assigned delivery partner</p>
                </div>
              </div>
              {driver ? (
                <div className="safar-booking-driver">
                  <div className="min-w-0">
                    <strong>{driver.name}</strong>
                    <p>{vehicle?.name || "Delivery vehicle"}</p>
                  </div>
                  {driver.phone ? (
                    <a href={`tel:${driver.phone}`} className="safar-booking-button safar-booking-call"><Phone aria-hidden="true" /> {driver.phone}</a>
                  ) : (
                    <p className="safar-booking-fine-print">Driver phone number is not available.</p>
                  )}
                </div>
              ) : (
                <div className="safar-booking-driver-pending">
                  <strong>Driver not assigned yet</strong>
                  <p>Driver details will appear after assignment.</p>
                </div>
              )}
              <p className="safar-booking-fine-print safar-booking-privacy-inline"><ShieldCheck aria-hidden="true" /> Contact details are shown when supplied by the booking API.</p>
            </section>
          </div>
        </div>

        {/* Second row: timestamped updates and the complete delivery stages. */}
        <div className="safar-booking-pair safar-booking-history-pair">
          <section className="safar-booking-card" aria-labelledby="safar-updates-title">
            <div className="safar-booking-card-heading">
              <span className="safar-booking-icon"><Clock3 aria-hidden="true" /></span>
              <div>
                <h2 id="safar-updates-title">Booking updates</h2>
                <p>{history.length ? `${history.length} recorded update${history.length === 1 ? "" : "s"} · Latest first` : "Timestamped booking history"}</p>
              </div>
            </div>
            {history.length ? (
              <>
                <ol className="safar-booking-events" id="safar-booking-events">
                  {visibleHistory.map((event, index) => {
                    const actor = typeof event.changedBy === "object" && event.changedBy
                      ? event.changedBy.name || (event.changedBy.role ? formatStatus(event.changedBy.role) : "")
                      : "";
                    const cancelledEvent = event.status === "cancelled";
                    const deliveredEvent = event.status === "delivered";
                    return (
                      <li key={`${event.status}-${event.createdAt || index}-${index}`}>
                        <span className={`safar-booking-event-icon ${cancelledEvent ? "is-cancelled" : deliveredEvent ? "is-delivered" : ""}`}>
                          {cancelledEvent ? <XCircle aria-hidden="true" /> : deliveredEvent ? <CheckCircle2 aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
                        </span>
                        <div className="safar-booking-event-copy">
                          <div className="safar-booking-event-heading">
                            <h3>{formatStatus(event.status)}</h3>
                            <time>{formatDate(event.createdAt)}</time>
                          </div>
                          {event.note && <p>{event.note}</p>}
                          {actor && <small>Recorded by {actor}</small>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {history.length > 3 && (
                  <button type="button" className="safar-booking-disclosure"
                    aria-expanded={showAllUpdates} aria-controls="safar-booking-events"
                    onClick={() => setShowAllUpdates((value) => !value)}>
                    {showAllUpdates ? "Show fewer updates" : `Show all ${history.length} updates`}
                    <ChevronDown aria-hidden="true" className={showAllUpdates ? "is-expanded" : ""} />
                  </button>
                )}
              </>
            ) : (
              <p className="safar-booking-empty">Detailed history is not available for this older booking yet. The current booking status above is the latest saved status.</p>
            )}
          </section>

          <section className="safar-booking-card" aria-labelledby="safar-timeline-title">
            <div className="safar-booking-card-heading">
              <span className="safar-booking-icon"><CheckCircle2 aria-hidden="true" /></span>
              <div>
                <h2 id="safar-timeline-title">Delivery timeline</h2>
                <p>{isCancelled ? "Booking cancelled" : `Stage ${Math.max(0, currentStepIndex + 1)} of ${deliverySteps.length}`}</p>
              </div>
            </div>
            {isCancelled ? (
              <div className="safar-booking-cancelled">
                <strong><XCircle aria-hidden="true" /> Booking cancelled</strong>
                {booking.cancellationReason && <p>Reason: {booking.cancellationReason}</p>}
              </div>
            ) : (
              <>
                <ol className="safar-booking-timeline" id="safar-booking-stages">
                  {deliverySteps.map((step, index) => {
                    const complete = index <= currentStepIndex;
                    const current = index === currentStepIndex;
                    return (
                      <li key={step} className={`safar-booking-stage ${current ? "is-current" : complete ? "is-complete" : "is-upcoming"}`}
                        aria-current={current ? "step" : undefined}>
                        <span className="safar-booking-stage-icon">
                          {complete ? <CheckCircle2 aria-hidden="true" /> : <span>{index + 1}</span>}
                        </span>
                        <div className="safar-booking-stage-copy">
                          <div className="safar-booking-stage-name">
                            <h3>{formatStatus(step)}</h3>
                            {current && <span>Current</span>}
                          </div>
                          {(current || showStageDetails) && <p>{stepDescriptions[step]}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <button type="button" className="safar-booking-disclosure"
                  aria-expanded={showStageDetails} aria-controls="safar-booking-stages"
                  onClick={() => setShowStageDetails((value) => !value)}>
                  {showStageDetails ? "Hide stage descriptions" : "Show stage descriptions"}
                  <ChevronDown aria-hidden="true" className={showStageDetails ? "is-expanded" : ""} />
                </button>
              </>
            )}
          </section>
        </div>

        {/* Other order information remains available, without a long single column. */}
        <div className="safar-booking-pair">
          <section className="safar-booking-card" aria-labelledby="safar-package-title">
            <div className="safar-booking-card-heading">
              <span className="safar-booking-icon"><Package aria-hidden="true" /></span>
              <div><h2 id="safar-package-title">Package details</h2></div>
            </div>
            <dl className="safar-booking-package-data">
              <div><dt>Description</dt><dd>{booking.package.description}</dd></div>
              <div><dt><Weight aria-hidden="true" /> Weight</dt><dd>{booking.package.weightKg} kg</dd></div>
            </dl>
            {booking.package.specialInstructions && (
              <div className="safar-booking-instructions">
                <strong>Special instructions</strong><p>{booking.package.specialInstructions}</p>
              </div>
            )}
          </section>

          <section className="safar-booking-card" aria-labelledby="safar-summary-title">
            <div className="safar-booking-card-heading">
              <span className="safar-booking-icon"><Package aria-hidden="true" /></span>
              <div><h2 id="safar-summary-title">Booking summary</h2></div>
            </div>
            <dl className="safar-booking-summary">
              <div><dt>Vehicle</dt><dd>{vehicleName}</dd></div>
              <div><dt>Distance</dt><dd>{booking.route.distanceKm} km</dd></div>
              <div><dt>Estimated time</dt><dd>{booking.route.durationMinutes} min</dd></div>
              <div><dt>Created</dt><dd>{formatDate(booking.createdAt)}</dd></div>
              <div><dt>{fareLabel}</dt><dd>{fareAmount}</dd></div>
              <div><dt>Payment status</dt><dd>{formatStatus(booking.paymentStatus)}</dd></div>
            </dl>
          </section>
        </div>

        <footer className="safar-booking-footer">
          <div className="safar-booking-actions">
            <Link to="/customer/orders" className="safar-booking-button"><ArrowLeft aria-hidden="true" /> Back to My Orders</Link>
            <Link to="/customer/book" className="safar-booking-button safar-booking-button-primary">Book another delivery <ArrowRight aria-hidden="true" /></Link>
          </div>
          <p>Last checked: {formatDate(lastUpdated)} · Booking status refreshes every 15 seconds while active; GPS updates automatically when available.</p>
        </footer>

        {showCancelDialog && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-5"
            role="presentation"
            onMouseDown={(event) => { if (event.target === event.currentTarget && !cancelling) setShowCancelDialog(false); }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="cancel-booking-title"
              className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600"><AlertTriangle className="h-5 w-5" /></span>
                  <div>
                    <h2 id="cancel-booking-title" className="text-xl font-black tracking-tight text-slate-900">Cancel this booking?</h2>
                    <p className="mt-1 text-sm leading-6 text-slate-500">{booking.bookingCode}</p>
                  </div>
                </div>
                <button type="button" aria-label="Close cancellation dialog" disabled={cancelling} onClick={() => setShowCancelDialog(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:opacity-50"><X className="h-5 w-5" /></button>
              </div>

              <div className="mt-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <p>You can cancel before a driver accepts. If a driver has already accepted or payment is in progress, contact support so the team can help safely.</p>
              </div>

              <label htmlFor="cancellation-reason" className="mt-5 block text-sm font-bold text-slate-800">Reason <span className="font-medium text-slate-400">(optional)</span></label>
              <textarea
                id="cancellation-reason"
                value={cancellationReason}
                onChange={(event) => setCancellationReason(event.target.value.slice(0, 500))}
                maxLength={500}
                rows={3}
                placeholder="Tell us why you are cancelling (optional)"
                disabled={cancelling}
                className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-100 disabled:bg-slate-50"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400">{cancellationReason.length}/500 characters</p>

              {cancelError && <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm leading-5 text-rose-800">{cancelError}</p>}

              <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" disabled={cancelling} onClick={() => setShowCancelDialog(false)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">Keep booking</button>
                <button type="button" disabled={cancelling} onClick={() => void submitCancellation()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60">
                  {cancelling ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
                  {cancelling ? "Cancelling…" : "Confirm cancellation"}
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export default BookingDetails;
