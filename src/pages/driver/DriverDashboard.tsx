import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { isAxiosError } from "axios";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  MessageSquareText,
  PackageCheck,
  Power,
  Star,
  Truck,
  Wallet,
  Wifi,
  WifiOff,
} from "lucide-react";
import api from "../../services/api";
import {
  useDriverJobs,
  getDriverError,
  formatDriverPrice,
  activeStatuses,
} from "../../hooks/useDriverJobs";
import DriverOfferNotification from "../../components/driver/DriverOfferNotification";
import DriverJobCard from "../../components/driver/DriverJobCard";
import DriverLiveLocationControl from "../../components/driver/DriverLiveLocationControl";
import { useDriverJobActions } from "../../hooks/useDriverJobActions";

type Availability = "offline" | "online" | "busy";
type ApprovalStatus = "pending" | "approved" | "rejected" | "suspended";

interface DriverProfileSummary {
  _id: string;
  approvalStatus: ApprovalStatus;
  availability: Availability;
  isActive: boolean;
  licenseExpiry: string;
  rejectionReason?: string;
  profileChangeRequest?: { status?: string; reason?: string } | null;
}

interface DriverOverviewSummary {
  totalReviews: number;
  averageRating: number;
  completedDeliveries: number;
  earningsValue: number;
}

export default function DriverDashboard() {
  const { user } = useAuth();
  const {
    jobs,
    offers,
    loading: jobsLoading,
    error: jobsError,
    loadJobs,
    refreshing,
  } = useDriverJobs();

  const [profile, setProfile] = useState<DriverProfileSummary | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileMissing, setProfileMissing] = useState(false);
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [extrasLoading, setExtrasLoading] = useState(true);

  const [overview, setOverview] = useState<DriverOverviewSummary>({
    totalReviews: 0,
    averageRating: 0,
    completedDeliveries: 0,
    earningsValue: 0,
  });

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);

    try {
      const response = await api.get("/drivers/profile");

      if (!response.data?.success) {
        throw new Error(
          response.data?.message || "Could not load driver profile."
        );
      }

      setProfile(response.data.profile as DriverProfileSummary);
      setProfileMissing(false);
      setError("");
    } catch (requestError: unknown) {
      if (
        isAxiosError(requestError) &&
        requestError.response?.status === 404
      ) {
        setProfile(null);
        setProfileMissing(true);
        setError("");
      } else {
        setError(
          getDriverError(requestError, "Could not load driver profile.")
        );
      }
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const loadOverviewExtras = useCallback(async () => {
    setExtrasLoading(true);

    const [reviewResult, completedResult, financialResult] = await Promise.allSettled([
      api.get("/reviews/driver/mine", {
        params: { page: 1, limit: 1 },
      }),
      api.get("/bookings/driver/completed", {
        params: { page: 1, limit: 50 },
      }),
      api.get("/financial-ledger/driver/summary"),
    ]);

    setOverview((current) => {
      const next = { ...current };

      if (
        reviewResult.status === "fulfilled" &&
        reviewResult.value.data?.success
      ) {
        next.totalReviews = Number(
          reviewResult.value.data?.summary?.totalReviews || 0
        );
        next.averageRating = Number(
          reviewResult.value.data?.summary?.averageRating || 0
        );
      }

      if (
        completedResult.status === "fulfilled" &&
        completedResult.value.data?.success
      ) {
        next.completedDeliveries = Number(
          completedResult.value.data?.pagination?.total || 0
        );
      }

      // Earnings must come from the commission-aware ledger, not the gross
      // customer fare total of completed bookings.
      if (
        financialResult.status === "fulfilled" &&
        financialResult.value.data?.success
      ) {
        next.earningsValue = Number(
          financialResult.value.data?.summary?.driverEarningsAccruedRupees || 0
        );
      }

      return next;
    });

    setExtrasLoading(false);
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    void loadOverviewExtras();
  }, [loadOverviewExtras]);

  const activeJobs = useMemo(() => jobs.filter(job => activeStatuses.includes(job.status)), [jobs]);
  const refreshAssignment = useCallback(async () => {
    await Promise.all([loadProfile(), loadOverviewExtras()]);
  }, [loadProfile, loadOverviewExtras]);
  const actions = useDriverJobActions(loadJobs, refreshAssignment);
  // "Upcoming" = pending offers plus jobs assigned to the driver that still need a response.
  const upcomingJobs = useMemo(() => {
    const seen = new Set<string>();
    return [...offers, ...jobs.filter((job) => job.status === "assigned")].filter((job) => {
      if (seen.has(job._id)) return false;
      seen.add(job._id);
      return true;
    });
  }, [jobs, offers]);

  const stats = useMemo(
    () => [
      { label: "Active Jobs", value: activeJobs.length, icon: Activity, tone: "blue", loading: jobsLoading },
      { label: "Upcoming", value: upcomingJobs.length, icon: Clock3, tone: "orange", loading: jobsLoading },
      { label: "Completed", value: overview.completedDeliveries, icon: CheckCircle2, tone: "green", loading: extrasLoading },
      { label: "Earnings", value: formatDriverPrice(overview.earningsValue), icon: Wallet, tone: "orange", loading: extrasLoading },
    ],
    [activeJobs.length, upcomingJobs.length, overview, jobsLoading, extrasLoading]
  );

  const canToggle = Boolean(
    profile &&
      profile.approvalStatus === "approved" &&
      profile.isActive &&
      new Date(profile.licenseExpiry) > new Date() &&
      profile.availability !== "busy" &&
      activeJobs.length === 0 &&
      !jobsLoading &&
      actions.busyJobId === null
  );

  const currentAvailability = activeJobs.length > 0 ? "busy" : profile?.availability || "offline";

  async function toggleAvailability() {
    if (!profile || !canToggle || presenceBusy) return;

    setPresenceBusy(true);
    setMessage("");
    setError("");

    const next =
      currentAvailability === "online" ? "offline" : "online";

    try {
      const response = await api.patch("/drivers/availability", {
        availability: next,
      });

      if (!response.data?.success) {
        throw new Error(
          response.data?.message || "Could not update your availability."
        );
      }

      setMessage(response.data.message || `You are now ${next}.`);

      await loadProfile();
      await loadJobs(true);
    } catch (requestError: unknown) {
      setError(
        getDriverError(requestError, "Could not update your availability.")
      );
    } finally {
      setPresenceBusy(false);
    }
  }

  const availabilityTone =
    currentAvailability === "online" ? "lgp-pill-green" : currentAvailability === "busy" ? "lgp-pill-amber" : "lgp-pill-grey";

  return (
    <main className="lgp sdj-workspace">
      {user?.role === "driver" && user.id && (
        <DriverOfferNotification key={user.id} offers={offers} />
      )}
      <header className="lgp-head lgp-head-split">
        <div>
          <h1>Welcome, Driver! <span aria-hidden="true">🚚</span></h1>
          <p>Your driving summary</p>
        </div>
        <div className="lgp-head-actions">
          <span className={`lgp-pill ${availabilityTone}`}>
            {currentAvailability === "online" ? <Wifi aria-hidden="true" /> : currentAvailability === "busy" ? <Activity aria-hidden="true" /> : <WifiOff aria-hidden="true" />}
            <span className="lgp-cap">{profileLoading ? "Loading…" : currentAvailability}</span>
          </span>
          <button
            type="button"
            onClick={() => void toggleAvailability()}
            disabled={!canToggle || presenceBusy || profileLoading}
            className={`lgp-btn ${currentAvailability === "online" ? "lgp-btn-ghost" : "lgp-btn-primary"}`}
          >
            <Power aria-hidden="true" />
            {presenceBusy ? "Updating…" : currentAvailability === "online" ? "Go offline" : currentAvailability === "busy" ? "On a job" : "Go online"}
          </button>
        </div>
      </header>

      {(error || jobsError) && (
        <div role="alert" className="lgp-alert lgp-alert-block">
          <div>
            <p>
              {error || jobsError}
              <button
                type="button"
                onClick={() => {
                  void loadProfile();
                  void loadJobs();
                  void loadOverviewExtras();
                }}
              >
                Retry
              </button>
            </p>
            {error.includes("Cannot go online yet") && (
              <div className="lgp-inline-links">
                <Link to="/driver/documents">Review documents</Link>
                <Link to="/driver/profile">Upload documents and request changes</Link>
              </div>
            )}
          </div>
        </div>
      )}

      {message && <div role="status" className="lgp-success">{message}</div>}
      {actions.actionError && <div role="alert" className="sdj-feedback sdj-feedback-error"><AlertCircle aria-hidden="true" />{actions.actionError}</div>}
      {actions.successMessage && <div role="status" className="sdj-feedback sdj-feedback-success"><CheckCircle2 aria-hidden="true" />{actions.successMessage}</div>}

      {profileMissing && (
        <section className="lgp-card lgp-callout">
          <div>
            <h2>Complete your driver profile</h2>
            <p>Submit your licence, vehicle information and required photos/documents to request administrator approval.</p>
          </div>
          <Link to="/driver/onboarding" className="lgp-btn lgp-btn-primary">Complete profile <ArrowRight aria-hidden="true" /></Link>
        </section>
      )}

      <section className="sdj-section" aria-labelledby="driver-current-job">
        <div className="sdj-section-title">
          <h2 id="driver-current-job">Current delivery{activeJobs.length > 1 ? " jobs" : ""}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="lgp-link" disabled={refreshing || jobsLoading || actions.busyJobId !== null} onClick={() => void loadJobs(true)}>Refresh jobs</button>
            <Link to="/driver/jobs" className="lgp-link">All jobs <ArrowRight aria-hidden="true" /></Link>
          </div>
        </div>
        {jobsLoading ? <div className="lgp-card lgp-skeletons"><span /><span /></div> : activeJobs.length === 0 ? (
          <div className="lgp-card lgp-empty lgp-empty-sm"><Truck aria-hidden="true" /><p>No job in progress</p><small>Accepted deliveries will appear here.</small></div>
        ) : (
          <>
            {activeJobs.map(job => <DriverJobCard key={job._id} job={job} actions={actions} />)}
            <div className="sdj-gps-list">
              {activeJobs.map(job => <DriverLiveLocationControl key={job._id} bookingId={job._id} bookingCode={job.bookingCode} status={job.status} />)}
            </div>
          </>
        )}
      </section>

      <section className="lgp-stats" aria-label="Driving summary">
        {stats.map(({ label, value, icon: Icon, tone, loading }) => (
          <article key={label} className="lgp-stat">
            <span className={`lgp-stat-icon lgp-tone-${tone}`}><Icon aria-hidden="true" /></span>
            <span className="lgp-stat-copy">
              <small>{label}</small>
              <strong>{loading ? "—" : value}</strong>
            </span>
          </article>
        ))}
      </section>

      <section className="sdj-section" aria-labelledby="driver-upcoming">
        <div className="sdj-section-title">
          <h2 id="driver-upcoming">Upcoming Jobs</h2>
          <Link to="/driver/jobs" className="lgp-link">All jobs <ArrowRight aria-hidden="true" /></Link>
        </div>
        {jobsLoading ? <div className="lgp-card lgp-skeletons"><span /><span /></div> : upcomingJobs.length === 0 ? (
          <div className="lgp-card lgp-empty lgp-empty-sm"><ClipboardList aria-hidden="true" /><p>No upcoming jobs</p><small>New requests and assignments will appear here.</small></div>
        ) : (
          <>
            {upcomingJobs.slice(0, 3).map(job => <DriverJobCard key={job._id} job={job} actions={actions} isOffer={job.status === "pending"} />)}
            {upcomingJobs.length > 3 && <Link to="/driver/jobs" className="lgp-link">View all {upcomingJobs.length} upcoming jobs <ArrowRight aria-hidden="true" /></Link>}
          </>
        )}
      </section>

      <section className="lgp-duo">
        <Link to="/driver/reviews" className="lgp-card lgp-link-card">
          <span className="lgp-stat-icon lgp-tone-amber"><MessageSquareText aria-hidden="true" /></span>
          <div>
            <h2>Customer reviews</h2>
            <p>
              <strong>{extrasLoading ? "—" : overview.totalReviews}</strong> reviews received ·{" "}
              <Star aria-hidden="true" className="lgp-star" /> {extrasLoading ? "—" : overview.averageRating.toFixed(1)}
            </p>
          </div>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link to="/driver/completed" className="lgp-card lgp-link-card">
          <span className="lgp-stat-icon lgp-tone-green"><PackageCheck aria-hidden="true" /></span>
          <div>
            <h2>Completed deliveries</h2>
            <p><strong>{extrasLoading ? "—" : overview.completedDeliveries}</strong> successfully delivered</p>
          </div>
          <ArrowRight aria-hidden="true" />
        </Link>
      </section>
      <p className="lgp-footnote">Earnings is calculated from the commission-aware financial ledger. It is separate from gross customer fares; payout eligibility and settlements are shown in My Earnings.</p>
    </main>
  );
}
