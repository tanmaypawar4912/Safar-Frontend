import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, Search, Truck } from "lucide-react";
import { Link } from "react-router";
import DriverLiveLocationControl from "../../components/driver/DriverLiveLocationControl";
import DriverJobCard, { driverJobMatches } from "../../components/driver/DriverJobCard";
import { useDriverJobActions } from "../../hooks/useDriverJobActions";
import { activeStatuses, useDriverJobs, type JobFilter } from "../../hooks/useDriverJobs";

export default function DriverJobs() {
  const { jobs, offers, loading, refreshing, error, loadJobs } = useDriverJobs();
  const actions = useDriverJobActions(loadJobs);
  const [filter, setFilter] = useState<JobFilter>("all");
  const [search, setSearch] = useState("");
  const activeJobs = useMemo(() => jobs.filter(job => activeStatuses.includes(job.status)), [jobs]);
  const assignments = useMemo(() => jobs.filter(job => job.status === "assigned"), [jobs]);

  const shownActive = filter === "action" ? [] : activeJobs.filter(job => driverJobMatches(job, search));
  const shownAssignments = filter === "active" ? [] : assignments.filter(job => driverJobMatches(job, search));
  const shownOffers = filter === "active" ? [] : offers.filter(job => driverJobMatches(job, search));
  const actionCount = assignments.length + offers.length;
  const total = activeJobs.length + actionCount;

  return (
    <main className="lgp sdj-workspace">
      <header className="lgp-head lgp-head-split">
        <div><h1>My Jobs</h1><p>Manage deliveries and respond to new requests.</p></div>
        <button className="lgp-btn lgp-btn-ghost" type="button" onClick={() => void loadJobs(true)} disabled={loading || refreshing || actions.busyJobId !== null}>
          <RefreshCw aria-hidden="true" className={refreshing ? "animate-spin" : ""} /> Refresh jobs
        </button>
      </header>

      {(error || actions.actionError) && <div className="sdj-feedback sdj-feedback-error" role="alert"><AlertCircle aria-hidden="true" /><div>{actions.actionError || error} <button type="button" className="underline font-bold" disabled={actions.busyJobId !== null} onClick={() => void loadJobs(true)}>Refresh</button></div></div>}
      {actions.successMessage && <div className="sdj-feedback sdj-feedback-success" role="status"><CheckCircle2 aria-hidden="true" />{actions.successMessage}</div>}

      <section className="sdj-toolbar" aria-label="Search and filter jobs">
        <label className="sdj-search">
          <Search aria-hidden="true" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search jobs…" aria-label="Search assigned jobs and offers" />
        </label>
        <div className="sdj-filters">
          {([
            { id: "all", label: "All jobs", count: total },
            { id: "active", label: "In progress", count: activeJobs.length },
            { id: "action", label: "Needs action", count: actionCount },
          ] as const).map(item => <button key={item.id} type="button" className="sdj-filter" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}<span>{item.count}</span></button>)}
        </div>
      </section>

      {loading ? <div className="lgp-card lgp-skeletons"><span /><span /></div> : (
        <>
          {shownActive.length > 0 && <section className="sdj-section" aria-label="In-progress deliveries">
            <div className="sdj-section-title"><h2>Active deliveries</h2><span className="sdj-count">{shownActive.length} in progress</span></div>
            {shownActive.map(job => <DriverJobCard key={job._id} job={job} actions={actions} />)}
          </section>}

          {/* Keep each active GPS watcher mounted regardless of search or filters. */}
          {activeJobs.length > 0 && <div className="sdj-gps-list">
            {activeJobs.map(job => <DriverLiveLocationControl key={job._id} bookingId={job._id} bookingCode={job.bookingCode} status={job.status} />)}
          </div>}

          {shownOffers.length + shownAssignments.length > 0 && <section className="sdj-section" aria-label="Requests needing response">
            <div className="sdj-section-title"><h2>Needs your response</h2><span className="sdj-count">{shownOffers.length + shownAssignments.length} available</span></div>
            {shownOffers.map(job => <DriverJobCard key={job._id} job={job} actions={actions} isOffer />)}
            {shownAssignments.map(job => <DriverJobCard key={job._id} job={job} actions={actions} />)}
            {shownOffers.length > 0 && <p className="text-xs text-slate-500">Automatic offers expire and can be accepted by another eligible driver.</p>}
          </section>}

          {!error && shownActive.length + shownOffers.length + shownAssignments.length === 0 && <section className="lgp-card">
            <div className="lgp-empty">
              <Truck aria-hidden="true" />
              <p>{total === 0 ? "No current jobs or offers" : "No jobs match this filter"}</p>
              <small>{total === 0 ? "New offers and deliveries will appear here." : "Try a different filter or search term."}</small>
              {total !== 0 && <button className="lgp-btn lgp-btn-ghost" type="button" onClick={() => { setSearch(""); setFilter("all"); }}>Clear filters</button>}
            </div>
          </section>}
        </>
      )}
      <Link to="/driver/completed" className="lgp-link">View completed deliveries</Link>
    </main>
  );
}
