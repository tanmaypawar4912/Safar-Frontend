import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Crosshair,
  MapPin,
  Radio,
  ShieldCheck,
  Square,
  Wifi,
} from "lucide-react";

import api from "../../services/api";
import "./DriverJobWorkspace.css";

type Props = {
  bookingId: string;
  status: string;
  bookingCode?: string;
};

type GPSCoordinates = {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
};

const ACTIVE_STATUSES = new Set([
  "accepted",
  "arriving_at_pickup",
  "arrived_at_pickup",
  "picked_up",
  "in_transit",
  "arrived_at_drop",
]);

const MOVEMENT_THRESHOLD_METERS = 3;
const MIN_UPLOAD_INTERVAL_MS = 2500;
const HEARTBEAT_INTERVAL_MS = 15000;

// Remember an explicit Stop sharing choice across route changes in this tab.
// No location data is persisted. The booking ID scopes this preference.
const pausedBookings = new Set<string>();
function gpsPauseKey(bookingId: string) { return `safar:gps-paused:${bookingId}`; }
function isGpsPaused(bookingId: string) {
  if (pausedBookings.has(bookingId)) return true;
  try { return sessionStorage.getItem(gpsPauseKey(bookingId)) === "1"; }
  catch { return false; }
}
function setGpsPaused(bookingId: string, paused: boolean) {
  if (paused) pausedBookings.add(bookingId);
  else pausedBookings.delete(bookingId);
  try {
    if (paused) sessionStorage.setItem(gpsPauseKey(bookingId), "1");
    else sessionStorage.removeItem(gpsPauseKey(bookingId));
  } catch { /* The in-memory preference still covers route transitions. */ }
}


function geolocationMessage(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission was denied. Allow location access in your browser settings.";
  }

  if (error.code === error.POSITION_UNAVAILABLE) {
    return "Your device could not determine its location. Check GPS and network reception.";
  }

  if (error.code === error.TIMEOUT) {
    return "GPS took too long to respond. Keep location enabled and try again.";
  }

  return "Unable to read this device's location.";
}

function calculateDistance(
  first: GPSCoordinates,
  second: GPSCoordinates
): number {
  const earthRadius = 6371000;

  const toRadians = (degrees: number) =>
    (degrees * Math.PI) / 180;

  const lat1 = toRadians(first.latitude);
  const lat2 = toRadians(second.latitude);

  const deltaLat = toRadians(
    second.latitude - first.latitude
  );

  const deltaLon = toRadians(
    second.longitude - first.longitude
  );

  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(deltaLon / 2) ** 2;

  return (
    2 *
    earthRadius *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  );
}

export default function DriverLiveLocationControl({
  bookingId,
  status,
  bookingCode,
}: Props) {
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [lastSentAt, setLastSentAt] = useState("");
  const [accuracyMeters, setAccuracyMeters] =
    useState<number | null>(null);

  const [permissionReady, setPermissionReady] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const lastAttemptAtRef = useRef(0);
  const lastUploadedAtRef = useRef(0);

  const lastUploadedCoordinatesRef =
    useRef<GPSCoordinates | null>(null);

  const uploadPromiseRef = useRef<Promise<void> | null>(null);
  const autoStartAttemptedRef = useRef(false);

  const canShare = ACTIVE_STATUSES.has(status);

  function clearWatch() {
    activeRef.current = false;

    if (
      watchIdRef.current !== null &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(
        watchIdRef.current
      );

      watchIdRef.current = null;
    }
  }

  // Stop the previous watch if the component changes booking or unmounts.
  useEffect(() => {
    return () => {
      clearWatch();
    };
  }, [bookingId]);

  // Do not continue GPS sharing after a terminal/non-trackable status.
  useEffect(() => {
    if (!canShare && activeRef.current) {
      clearWatch();
      setSharing(false);
      setMessage("GPS sharing stopped because this delivery is no longer active.");
    }
  }, [status, canShare]);

  async function uploadPosition(
    position: GeolocationPosition
  ) {
    if (!activeRef.current) return;

    const coords = position.coords;

    if (
      !Number.isFinite(coords.latitude) ||
      !Number.isFinite(coords.longitude) ||
      coords.latitude < -90 ||
      coords.latitude > 90 ||
      coords.longitude < -180 ||
      coords.longitude > 180
    ) {
      setError("The device returned invalid GPS coordinates.");
      return;
    }

    const currentCoordinates: GPSCoordinates = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracyMeters: Number.isFinite(coords.accuracy)
        ? coords.accuracy
        : null,
    };

    // Display the latest device reading, even when it is not uploaded.
    setAccuracyMeters(currentCoordinates.accuracyMeters);

    const now = Date.now();

    const previousCoordinates =
      lastUploadedCoordinatesRef.current;

    const movedEnough =
      !previousCoordinates ||
      calculateDistance(
        previousCoordinates,
        currentCoordinates
      ) >= MOVEMENT_THRESHOLD_METERS;

    const heartbeatDue =
      !lastUploadedAtRef.current ||
      now - lastUploadedAtRef.current >=
        HEARTBEAT_INTERVAL_MS;

    // Do not upload every GPS callback.
    if (!movedEnough && !heartbeatDue) return;

    if (
      lastAttemptAtRef.current &&
      now - lastAttemptAtRef.current <
        MIN_UPLOAD_INTERVAL_MS
    ) {
      return;
    }

    if (uploadPromiseRef.current) return;

    lastAttemptAtRef.current = now;

    const payload = {
      latitude: currentCoordinates.latitude,
      longitude: currentCoordinates.longitude,
      accuracyMeters: currentCoordinates.accuracyMeters,
      headingDegrees:
        coords.heading == null ? null : coords.heading,
      speedMetersPerSecond:
        coords.speed == null ? null : coords.speed,
    };

    const uploadRequest = api
      .post(`/bookings/${bookingId}/location`, payload)
      .then(() => {
        if (!activeRef.current) return;

        lastUploadedAtRef.current = Date.now();

        lastUploadedCoordinatesRef.current =
          currentCoordinates;

        setLastSentAt(new Date().toISOString());

        setMessage(
          "Your latest GPS location is being shared with this booking's customer."
        );

        setError("");
      })
      .catch((requestError: unknown) => {
        if (!activeRef.current) return;

        const response = (
          requestError as {
            response?: {
              status?: number;
              data?: { message?: string };
            };
          }
        )?.response;

        const statusCode = response?.status;

        setError(
          response?.data?.message ||
            "Location could not be uploaded. Check your internet connection."
        );

        if (
          statusCode === 401 ||
          statusCode === 403 ||
          statusCode === 404 ||
          statusCode === 409
        ) {
          clearWatch();
          setSharing(false);

          setMessage(
            "GPS sharing stopped. Please verify your session and booking assignment."
          );
        }
      });

    uploadPromiseRef.current = uploadRequest;

    try {
      await uploadRequest;
    } finally {
      if (uploadPromiseRef.current === uploadRequest) {
        uploadPromiseRef.current = null;
      }
    }
  }

  function startSharing() {
    setError("");
    setMessage("");
    setLastSentAt("");
    setAccuracyMeters(null);

    if (!canShare) {
      setError(
        "GPS sharing is available only while handling an accepted active delivery."
      );
      return;
    }

    if (!navigator.geolocation) {
      setError(
        "This browser does not support GPS location. Try an updated browser on your phone."
      );
      return;
    }

    if (!window.isSecureContext) {
      setError(
        "GPS requires HTTPS in production. You can test locally on localhost."
      );
      return;
    }

    if (activeRef.current) return;

    if (busy) return;

    setGpsPaused(bookingId, false);
    lastAttemptAtRef.current = 0;
    lastUploadedAtRef.current = 0;
    lastUploadedCoordinatesRef.current = null;
    uploadPromiseRef.current = null;

    activeRef.current = true;

    setSharing(true);
    setPermissionReady(false);

    setMessage(
      "Waiting for device GPS permission and first accurate location..."
    );

    try {
      watchIdRef.current =
        navigator.geolocation.watchPosition(
          (position) => {
            if (!activeRef.current) return;

            setPermissionReady(true);

            void uploadPosition(position);
          },

          (geoError) => {
            if (!activeRef.current) return;

            clearWatch();

            setSharing(false);
            setPermissionReady(false);

            setError(geolocationMessage(geoError));
            setMessage("");
          },

          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 20000,
          }
        );
    } catch {
      clearWatch();
      setSharing(false);

      setError(
        "Unable to start GPS tracking. Please refresh and try again."
      );
    }
  }

  // Start GPS automatically when an accepted/active job appears. The browser
  // still controls the permission prompt; no coordinates are read or uploaded
  // unless the driver grants location access. The guard prevents re-prompting
  // on every delivery-status update while this booking remains mounted.
  useEffect(() => {
    if (!canShare || autoStartAttemptedRef.current) return;

    autoStartAttemptedRef.current = true;
    if (isGpsPaused(bookingId)) {
      setMessage("Sharing paused. Start it again when you are ready.");
    } else {
      startSharing();
    }

    // Reset during effect cleanup so React StrictMode can safely replay the
    // mount effect in development after its simulated cleanup.
    return () => {
      autoStartAttemptedRef.current = false;
    };
  }, [bookingId, canShare]);

  async function stopSharing() {
    if (busy) return;

    setBusy(true);
    setError("");

    // Stop receiving new GPS positions immediately, and do not automatically
    // resume when navigating to the other driver page.
    setGpsPaused(bookingId, true);
    clearWatch();
    setSharing(false);

    try {
      // Wait for any in-progress upload before deleting the latest point.
      if (uploadPromiseRef.current) {
        await uploadPromiseRef.current;
      }

      await api.delete(`/bookings/${bookingId}/location`);

      setMessage(
        "GPS sharing stopped. The customer can no longer see the latest point."
      );

      setLastSentAt("");
      setAccuracyMeters(null);
      setPermissionReady(false);
    } catch {
      setError(
        "Sharing stopped on this device, but the server could not be notified. The saved point will expire automatically."
      );

      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  const sharingConfirmed = sharing && permissionReady && Boolean(lastSentAt) && !error;
  return (
    <section className="sdj-gps" aria-label="Live GPS sharing">
      <div className="sdj-gps-header">
        <div className="sdj-gps-heading">
          <MapPin aria-hidden="true" />
          <h3>Live GPS{bookingCode ? ` · ${bookingCode}` : ""}</h3>
          <span className={`sdj-gps-badge ${sharingConfirmed ? "sdj-gps-sharing" : ""}`}>
            {sharingConfirmed ? "Sharing" : sharing ? (error ? "Upload issue" : "Starting") : "Off"}
          </span>
        </div>
        {!sharing ? (
          <button type="button" className="sdj-secondary" onClick={startSharing} disabled={busy || !canShare}>
            <Radio aria-hidden="true" /> {busy ? "Stopping…" : "Start GPS sharing"}
          </button>
        ) : (
          <button type="button" className="sdj-danger" onClick={() => void stopSharing()} disabled={busy}>
            <Square aria-hidden="true" /> {busy ? "Stopping…" : "Stop sharing"}
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="flex items-start gap-1.5"><AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{error}</p>}
      <details>
        <summary>GPS details and privacy</summary>
        {accuracyMeters !== null && sharing && <p className="flex items-center gap-1.5"><Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Device accuracy: ±{Math.round(accuracyMeters)} m</p>}
        {lastSentAt && <p className="flex items-center gap-1.5"><Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Last successful upload: {new Intl.DateTimeFormat("en-IN", { timeStyle: "medium" }).format(new Date(lastSentAt))}</p>}
        <p className="flex items-start gap-1.5"><ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Booking-only access. GPS requires browser permission, an active delivery and an open driver page. Updates use the existing movement and heartbeat rules. Stop sharing pauses this booking in this tab until you start it again.</p>
      </details>
    </section>
  );
}
