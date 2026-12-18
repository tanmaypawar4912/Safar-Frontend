import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { isAxiosError } from "axios";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Package,
  RefreshCw,
  Truck,
  Wallet,
  Wifi,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/api";
import CustomerOrderStatus, { CustomerOrderActivity, customerOrderState, isActiveCustomerOrder } from "../../components/customer/CustomerOrderStatus";

type DashboardBooking = {
  _id: string;
  bookingCode?: string;
  status: string;
  createdAt?: string;
  pickup?: { address?: string };
  drop?: { address?: string };
  fare?: { estimatedFare?: number; finalFare?: number | null };
  vehicle?: { name?: string } | string | null;
};
type OnlineDriver = { id: string; name: string; availability?: string; vehicleType?: string; vehicleMakeModel?: string; vehicleCapacityKg?: number };

function vehicleName(vehicle: DashboardBooking["vehicle"]) {
  if (vehicle && typeof vehicle === "object" && vehicle.name) return vehicle.name;
  return typeof vehicle === "string" && vehicle ? vehicle : "—";
}
function shortPlace(address?: string) {
  if (!address) return "—";
  // Keep the first two parts of the address (e.g. "Shivajinagar, Pune") so the route reads cleanly.
  return address.split(",").map((part) => part.trim()).filter(Boolean).slice(0, 2).join(", ") || "—";
}
function formatDate(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}
function formatCurrency(value?: number | null) {
  const amount = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);
}
function getErrorMessage(error: unknown, fallback: string) {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) return "Your session may have expired. Please log in again.";
    return error.response?.data?.message || (error.code === "ERR_NETWORK" ? "Cannot connect to Safar. Check that the backend server is running." : fallback);
  }
  return error instanceof Error ? error.message : fallback;
}

export default function CustomerDashboard() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState<DashboardBooking[]>([]);
  const [totalBookings, setTotalBookings] = useState(0);
  const [deliveredCount, setDeliveredCount] = useState(0);
  const [cancelledCount, setCancelledCount] = useState(0);
  const [spending, setSpending] = useState<{
    totalSpent: number; outstanding: number; bookingValue: number; needsReview: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState("");
  const [onlineDrivers, setOnlineDrivers] = useState<OnlineDriver[]>([]);
  const [driversLoading, setDriversLoading] = useState(true);
  const [driversError, setDriversError] = useState("");

  const loadBookings = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true); else setLoading(true);
    setPageError("");
    try {
      const readList = (response: { data?: { bookings?: DashboardBooking[]; data?: { bookings?: DashboardBooking[] } } }) => {
        const list = response.data?.bookings ?? response.data?.data?.bookings ?? [];
        return Array.isArray(list) ? list : [];
      };
      const readTotal = (response: { data?: { pagination?: { total?: number }; data?: { pagination?: { total?: number } } } }, fallback: number) =>
        Number(response.data?.pagination?.total ?? response.data?.data?.pagination?.total ?? fallback);

      const [allRes, deliveredRes, cancelledRes, activeRes] = await Promise.all([
        api.get("/bookings/my", { params: { page: 1, limit: 10 } }),
        api.get("/bookings/my", { params: { page: 1, limit: 1, status: "delivered", summary: "spending" } }).catch(() => null),
        api.get("/bookings/my", { params: { page: 1, limit: 1, status: "cancelled" } }).catch(() => null),
        api.get("/bookings/my", { params: { page: 1, limit: 5, status: "active" } }).catch(() => null),
      ]);
      if (allRes.data?.success === false) throw new Error(allRes.data?.message || "Unable to load your bookings.");

      const recent = readList(allRes);
      // Keep active deliveries visible even if newer completed orders exist.
      const active = activeRes ? readList(activeRes) : [];
      setBookings([...new Map([...recent, ...active].map((item) => [item._id, item])).values()]);
      setTotalBookings(readTotal(allRes, recent.length));

      setSpending(deliveredRes?.data?.spending ?? null);
      if (deliveredRes) {
        const delivered = readList(deliveredRes);
        setDeliveredCount(readTotal(deliveredRes, delivered.length));
      } else {
        const delivered = recent.filter((item) => item.status === "delivered");
        setDeliveredCount(delivered.length);
      }
      setCancelledCount(cancelledRes ? readTotal(cancelledRes, 0) : recent.filter((item) => item.status === "cancelled").length);
    } catch (error: unknown) { setPageError(getErrorMessage(error, "Unable to load your bookings.")); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  const loadOnlineDrivers = useCallback(async () => {
    try {
      const response = await api.get("/drivers/online");
      if (response.data?.success === false) throw new Error(response.data?.message || "Unable to load driver availability.");
      const data = response.data?.drivers ?? response.data?.data?.drivers ?? [];
      setOnlineDrivers(Array.isArray(data) ? data : []); setDriversError("");
    } catch (error: unknown) { setDriversError(getErrorMessage(error, "Unable to load currently available drivers.")); }
    finally { setDriversLoading(false); }
  }, []);

  useEffect(() => { void loadBookings(); }, [loadBookings]);
  useEffect(() => {
    void loadOnlineDrivers();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void loadOnlineDrivers(); }, 15000);
    return () => window.clearInterval(interval);
  }, [loadOnlineDrivers]);

  const firstName = user?.name?.trim().split(/\s+/)[0] || "Customer";
  const recentBookings = useMemo(() => [...bookings].sort((a, b) =>
    Number(isActiveCustomerOrder(b.status)) - Number(isActiveCustomerOrder(a.status)) ||
    new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
  ).slice(0, 5), [bookings]);
  const activeCount = Math.max(0, totalBookings - deliveredCount - cancelledCount);
  const dash = (value: string | number) => (loading ? "—" : value);

  const statCards = [
    { label: "Total Orders", value: dash(totalBookings), icon: ClipboardList, tone: "orange" },
    { label: "Active Orders", value: dash(activeCount), icon: Truck, tone: "amber" },
    { label: "Completed", value: dash(deliveredCount), icon: CheckCircle2, tone: "green" },
    { label: "Total Spent", value: dash(spending ? formatCurrency(spending.totalSpent) : "—"), icon: Wallet, tone: "orange" },
  ] as const;

  return (
    <main className="lgp">
      <header className="lgp-head">
        <div>
          <h1>Welcome Back, {firstName}! <span aria-hidden="true">👋</span></h1>
          <p>Here&apos;s an overview of your deliveries</p>
        </div>
      </header>

      {pageError && (
        <div role="alert" className="lgp-alert">
          <p>{pageError}</p>
          <button type="button" onClick={() => void loadBookings(true)} disabled={refreshing}>
            <RefreshCw className={refreshing ? "lgp-spin" : ""} /> Retry
          </button>
        </div>
      )}

      <section className="lgp-stats" aria-label="Order summary">
        {statCards.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className="lgp-stat">
            <span className={`lgp-stat-icon lgp-tone-${tone}`}><Icon aria-hidden="true" /></span>
            <span className="lgp-stat-copy">
              <small>{label}</small>
              <strong className="!whitespace-normal [overflow-wrap:anywhere]">{value}</strong>
            </span>
          </article>
        ))}
      </section>

      <section className="flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Delivered order payments">
        {spending ? <>
          <span>Delivered booking value <strong>{formatCurrency(spending.bookingValue)}</strong></span>
          <span>Outstanding payment <strong>{formatCurrency(spending.outstanding)}</strong></span>
          {spending.needsReview > 0 && <span>Payments needing review · {spending.needsReview}</span>}
        </> : !loading && <span>Payment summary unavailable</span>}
      </section>

      <section className="lgp-banner" aria-label="Book a delivery">
        <div>
          <h2>Need to send something?</h2>
          <p>Book a delivery now and get instant fare estimate.</p>
          <Link to="/customer/book" className="lgp-btn lgp-btn-primary">Book Delivery</Link>
        </div>
      </section>

      <section className="lgp-card" aria-labelledby="customer-recent-bookings">
        <header className="lgp-card-head">
          <h2 id="customer-recent-bookings">Recent Orders</h2>
          <Link to="/customer/orders" className="lgp-link">View All <ChevronRight aria-hidden="true" /></Link>
        </header>

        {loading ? (
          <div className="lgp-skeletons" aria-label="Loading bookings"><span /><span /><span /></div>
        ) : recentBookings.length === 0 ? (
          <div className="lgp-empty">
            <Package aria-hidden="true" />
            <p>No bookings yet</p>
            <small>Your first booking will appear here.</small>
            <Link to="/customer/book" className="lgp-btn lgp-btn-primary">Book now <ArrowRight aria-hidden="true" /></Link>
          </div>
        ) : (
          <div className="lgp-table-wrap">
            <table className="lgp-table safar-customer-orders">
              <thead>
                <tr><th>Order ID</th><th>Pickup → Drop</th><th>Vehicle</th><th>Status</th><th>Date</th><th>Action</th></tr>
              </thead>
              <tbody>
                {recentBookings.map((booking) => {
                  const isFinal = !isActiveCustomerOrder(booking.status);
                  return (
                    <tr key={booking._id} className={`safar-order--${customerOrderState(booking.status)}`}>
                      <td data-label="Order ID"><div className="safar-order-id"><strong>#{booking.bookingCode || booking._id.slice(-6).toUpperCase()}</strong><CustomerOrderActivity status={booking.status} /></div></td>
                      <td data-label="Route">{shortPlace(booking.pickup?.address)} <span className="lgp-arrow">→</span> {shortPlace(booking.drop?.address)}</td>
                      <td data-label="Vehicle">{vehicleName(booking.vehicle)}</td>
                      <td data-label="Status"><CustomerOrderStatus status={booking.status} /></td>
                      <td data-label="Date">{formatDate(booking.createdAt)}</td>
                      <td data-label="Action"><Link to={`/customer/orders/${booking._id}`} className={`lgp-chip ${isFinal ? "safar-order-view" : "safar-order-track"}`}>{isFinal ? "View" : "Track"}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="lgp-card" aria-labelledby="customer-online-drivers">
        <header className="lgp-card-head">
          <h2 id="customer-online-drivers">Driver availability</h2>
          <span className="lgp-online"><Wifi aria-hidden="true" />{driversLoading ? "—" : onlineDrivers.length} online</span>
        </header>
        {driversError && <p role="status" className="lgp-note">{driversError}</p>}
        {driversLoading ? (
          <div className="lgp-skeletons"><span /><span /></div>
        ) : onlineDrivers.length === 0 ? (
          <div className="lgp-empty lgp-empty-sm">
            <Truck aria-hidden="true" />
            <p>No drivers shown as online</p>
            <small>Availability can change as drivers finish jobs or go offline.</small>
          </div>
        ) : (
          <ul className="lgp-drivers">
            {onlineDrivers.slice(0, 3).map((driver) => (
              <li key={driver.id}>
                <span className="lgp-stat-icon lgp-tone-green"><Truck aria-hidden="true" /></span>
                <div>
                  <strong>{driver.name} <em>Online</em></strong>
                  <small>
                    {driver.vehicleMakeModel || driver.vehicleType || "Delivery vehicle"}
                    {typeof driver.vehicleCapacityKg === "number" ? ` · Up to ${driver.vehicleCapacityKg.toLocaleString("en-IN")} kg` : ""}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        )}
        <footer className="lgp-card-foot"><Clock3 aria-hidden="true" /> Refreshes automatically while this page is open.</footer>
      </section>
    </main>
  );
}
