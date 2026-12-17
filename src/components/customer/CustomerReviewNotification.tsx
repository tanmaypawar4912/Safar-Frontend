import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router";
import { ArrowRight, PackageCheck, Star, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/api";
import { subscribeToCustomerReviewReminders } from "../../services/trackingSocket";
import "./CustomerReviewNotification.css";

type Reminder = {
  bookingId: string;
  bookingCode: string;
  deliveredAt: number;
};

const POLL_MS = 20_000;

function ReviewReminder({ customerId }: { customerId: string }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const storageKey = `safar:review-reminders:${customerId}`;
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
      return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
    } catch {
      return new Set<string>();
    }
  });
  const submitted = useRef(new Set<string>());
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    let pending = false;
    const controller = new AbortController();

    async function refresh() {
      if (cancelled || document.hidden) return;
      if (busy) {
        pending = true;
        return;
      }
      busy = true;
      try {
        const response = await api.get("/reviews/reminders", { signal: controller.signal });
        if (cancelled || response.data?.success !== true) return;
        const values: unknown = response.data.reminders;
        if (Array.isArray(values)) {
          setReminders(values.filter((item): item is Reminder =>
            typeof item?.bookingId === "string" &&
            /^[a-f\d]{24}$/i.test(item.bookingId) &&
            typeof item.bookingCode === "string" &&
            !submitted.current.has(item.bookingId)
          ));
        }
      } catch {
        // A failed notification request must not disrupt the booking workflow.
      } finally {
        busy = false;
        if (pending && !cancelled) {
          pending = false;
          void refresh();
        }
      }
    }

    function onReviewSubmitted(event: Event) {
      const id = (event as CustomEvent<{ bookingId?: string }>).detail?.bookingId;
      if (id) {
        submitted.current.add(id);
        setReminders((previous) => previous.filter((item) => item.bookingId !== id));
      }
      void refresh();
    }

    const disconnect = subscribeToCustomerReviewReminders(() => void refresh());
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("safar:review-submitted", onReviewSubmitted);
    void refresh();
    return () => {
      cancelled = true;
      controller.abort();
      disconnect();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("safar:review-submitted", onReviewSubmitted);
    };
  }, []);

  function dismiss(bookingId: string) {
    const next = new Set(dismissed);
    next.add(bookingId);
    setDismissed(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      // The current session still works without browser storage.
    }
  }

  const reviewingId = location.pathname === "/customer/reviews"
    ? new URLSearchParams(location.search).get("bookingId")
    : null;
  const reminder = reminders.find((item) => !dismissed.has(item.bookingId) && item.bookingId !== reviewingId);
  if (!reminder) return null;

  return createPortal(
    <aside className="safar-review-notification" aria-label="Delivery review notification">
      <button type="button" className="safar-review-dismiss" aria-label="Dismiss review notification" onClick={() => dismiss(reminder.bookingId)}><X size={18} /></button>
      <div className="safar-review-head" role="status" aria-live="polite">
        <span className="safar-review-icon"><PackageCheck size={24} /></span>
        <div className="safar-review-copy">
          <span className="safar-review-kicker">Delivery completed</span>
          <h2>How was your delivery?</h2>
          <p className="safar-review-booking">{reminder.bookingCode}</p>
        </div>
      </div>
      <p className="safar-review-description">Your order has been delivered. Share your experience with Safar.</p>
      <div className="safar-review-actions">
        <Link className="safar-review-link" to={`/customer/reviews?bookingId=${encodeURIComponent(reminder.bookingId)}`} onClick={() => dismiss(reminder.bookingId)}>
          <Star size={16} aria-hidden="true" /> Write a review <ArrowRight className="safar-review-arrow" size={16} aria-hidden="true" />
        </Link>
        <button type="button" className="safar-review-later" onClick={() => dismiss(reminder.bookingId)}>Later</button>
      </div>
    </aside>,
    document.body,
  );
}

export default function CustomerReviewNotification() {
  const { user, isLoading } = useAuth();
  const { pathname } = useLocation();
  if (isLoading || !user?.id || user.role !== "customer" || !user.isActive ||
      !(pathname === "/customer" || pathname.startsWith("/customer/"))) return null;
  return <ReviewReminder key={user.id} customerId={user.id} />;
}
