import { useRef, useState } from "react";
import api from "../services/api";
import { type BookingStatus, type DriverJob, getDriverError, statusLabel } from "./useDriverJobs";

export const nextDeliveryAction: Partial<Record<BookingStatus, { status: BookingStatus; label: string; helper: string }>> = {
  accepted: { status: "arriving_at_pickup", label: "Start heading to pickup", helper: "When you start travelling to the pickup location." },
  arriving_at_pickup: { status: "arrived_at_pickup", label: "I've reached pickup", helper: "When you arrive at the pickup location." },
  arrived_at_pickup: { status: "picked_up", label: "Package picked up", helper: "After collecting the package." },
  picked_up: { status: "in_transit", label: "Start delivery trip", helper: "When the package is on its way." },
  in_transit: { status: "arrived_at_drop", label: "I've reached destination", helper: "When you arrive at the drop-off location." },
  arrived_at_drop: { status: "delivered", label: "Confirm delivery", helper: "Only after handing the package to the recipient." },
};

type Reload = (silent?: boolean, afterMutation?: boolean) => Promise<void>;

// Shared by Overview and My Jobs. The authenticated server continues to
// validate the assignment, offer expiry and next permitted status.
export function useDriverJobActions(loadJobs: Reload, onAssignmentChanged?: () => Promise<unknown>) {
  const lock = useRef(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  async function run(job: DriverJob, request: () => Promise<string>, assignmentChanged: boolean, fallback: string) {
    if (lock.current) return false;
    lock.current = true;
    setBusyJobId(job._id);
    setActionError("");
    setSuccessMessage("");

    try {
      const message = await request();
      setSuccessMessage(message);
      // Refresh from the server, invalidating any poll that began before the write.
      // Do not manufacture an accepted/offered job or advance multiple stages locally.
      await Promise.all([
        loadJobs(true, true),
        ...(assignmentChanged && onAssignmentChanged ? [onAssignmentChanged()] : []),
      ]);
      return true;
    } catch (error: unknown) {
      setActionError(getDriverError(error, fallback));
      // A raced offer or a lost response may already have changed the booking.
      await loadJobs(true, true);
      if (assignmentChanged && onAssignmentChanged) await onAssignmentChanged();
      return false;
    } finally {
      lock.current = false;
      setBusyJobId(null);
    }
  }

  async function respond(job: DriverJob, action: "accept" | "reject", rejectionReason = "") {
    if (!["assigned", "pending"].includes(job.status)) return false;
    const reason = rejectionReason.trim();
    if (action === "reject" && reason.length < 3) {
      setActionError("Please enter at least three characters before declining.");
      return false;
    }
    return run(job, async () => {
      const response = await api.patch(`/bookings/${job._id}/respond`,
        action === "accept" ? { action } : { action, rejectionReason: reason });
      if (response.data?.success !== true) throw new Error(response.data?.message || `Could not ${action} this job.`);
      return action === "accept"
        ? "Job accepted. You can update delivery progress now."
        : "Job declined.";
    }, true, `Could not ${action} this job.`);
  }

  async function advance(job: DriverJob) {
    const next = nextDeliveryAction[job.status];
    if (!next || lock.current) return false;
    // The last step is irreversible and can create financial ledger entries.
    if (next.status === "delivered" && !window.confirm(
      "Confirm that you have handed the package to the recipient. This marks the delivery complete."
    )) return false;
    return run(job, async () => {
      const response = await api.patch(`/bookings/${job._id}/status`, { status: next.status });
      if (response.data?.success !== true) throw new Error(response.data?.message || "Could not update delivery status.");
      if (next.status === "delivered") {
        // Same booking-scoped cleanup as the original My Jobs action.
        // Backend status checks/TTL cover a failed or timed-out deletion.
        await api.delete(`/bookings/${job._id}/location`, { timeout: 5000 }).catch(() => undefined);
        return response.data?.financialLedger?.status === "pending_reconciliation"
          ? "Delivery completed. The financial ledger needs admin reconciliation."
          : "Delivery completed. Check Completed for payment and delivery history.";
      }
      return `Delivery updated: ${statusLabel(next.status)}.`;
    }, next.status === "delivered", "Could not update delivery status.");
  }

  return { busyJobId, actionError, successMessage, respond, advance };
}

export type DriverJobActions = ReturnType<typeof useDriverJobActions>;
