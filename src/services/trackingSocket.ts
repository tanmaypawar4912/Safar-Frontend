import api, { getSocketOrigin } from "./api";

export type LiveTrackingPoint = {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  headingDegrees?: number | null;
  speedMetersPerSecond?: number | null;
  capturedAt: string;
};

type TrackingSocketEvent = {
  bookingId?: string;
  bookingCode?: string;
  location?: LiveTrackingPoint;
  reason?: string;
  expiresAt?: string;
};

type TrackingSocketAck = {
  success: boolean;
  subscribed?: boolean;
  trackingActive?: boolean;
  code?: string;
  message?: string;
};

type SocketLike = {
  connected: boolean;
  active: boolean;
  on(event: "disconnect", listener: (reason: string) => void): SocketLike;
  on(event: "connect_error", listener: (error: Error) => void): SocketLike;
  off(event: "disconnect", listener: (reason: string) => void): SocketLike;
  off(event: "connect_error", listener: (error: Error) => void): SocketLike;
  on(event: string, listener: (payload?: TrackingSocketEvent) => void): SocketLike;
  off(event: string, listener: (payload?: TrackingSocketEvent) => void): SocketLike;
  emit(event: string, payload: unknown, acknowledge?: (response: TrackingSocketAck) => void): SocketLike;
  connect(): SocketLike;
  disconnect(): SocketLike;
};

type SocketFactory = (
  uri: string,
  options: {
    withCredentials: boolean;
    autoConnect: boolean;
    auth: (callback: (credentials: { ticket: string }) => void) => void;
    reconnection: boolean;
    reconnectionAttempts: number;
    reconnectionDelay: number;
    reconnectionDelayMax: number;
    timeout: number;
  }
) => SocketLike;

declare global {
  interface Window {
    io?: SocketFactory;
  }
}

const SOCKET_SCRIPT_ID = "logigo-socket-io-client";
let socketClientScript: Promise<boolean> | null = null;

function socketOrigin(): string {
  return getSocketOrigin();
}

const socketCleanups = new WeakMap<SocketLike, () => void>();

function createAuthenticatedSocket(): SocketLike {
  if (!window.io) throw new Error("Realtime client is unavailable.");
  let disposed = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryCount = 0;

  const socket = window.io(socketOrigin(), {
    withCredentials: false,
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Number.POSITIVE_INFINITY,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
    auth: (callback) => {
      // Never store the ticket. Request a fresh one through the authenticated
      // REST API for every handshake; existing refresh logic handles expiry.
      void api.post("/auth/socket-ticket").then((response) => {
        if (!disposed) callback({ ticket: typeof response.data?.ticket === "string" ? response.data.ticket : "" });
      }).catch(() => {
        if (!disposed) callback({ ticket: "" });
      });
    },
  });

  const clearRetry = () => {
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
  };
  const scheduleRetry = () => {
    if (disposed || retryTimer !== undefined || retryCount >= 5) return;
    const delay = Math.min(30000, 5000 * 2 ** retryCount++);
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (!disposed && !socket.connected) socket.connect();
    }, delay);
  };
  const onConnect = () => {
    clearRetry();
    retryCount = 0;
  };
  const onDisconnect = (reason: string) => {
    if (reason === "io server disconnect") scheduleRetry();
  };
  const onConnectError = () => {
    // Network failures are retried by the Socket.IO manager. A server auth
    // rejection needs an explicit reconnect, bounded to avoid request storms.
    if (!socket.active) scheduleRetry();
  };
  socket.on("connect", onConnect);
  socket.on("disconnect", onDisconnect);
  socket.on("connect_error", onConnectError);
  socketCleanups.set(socket, () => {
    disposed = true;
    clearRetry();
    socket.off("connect", onConnect);
    socket.off("disconnect", onDisconnect);
    socket.off("connect_error", onConnectError);
    socket.disconnect();
  });
  return socket;
}

function disconnectAuthenticatedSocket(socket: SocketLike): void {
  const cleanup = socketCleanups.get(socket);
  if (cleanup) {
    cleanup();
    socketCleanups.delete(socket);
  } else {
    socket.disconnect();
  }
}

function ensureSocketClient(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.io) return Promise.resolve(true);
  if (socketClientScript) return socketClientScript;

  socketClientScript = new Promise<boolean>((resolve) => {
    const existing = document.getElementById(SOCKET_SCRIPT_ID) as HTMLScriptElement | null;
    const script = existing || document.createElement("script");
    let settled = false;

    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
      resolve(ready && Boolean(window.io));
    };
    const onLoad = () => finish(true);
    const onError = () => {
      script.remove();
      finish(false);
    };

    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });

    if (!existing) {
      script.id = SOCKET_SCRIPT_ID;
      script.async = true;
      script.src = `${socketOrigin()}/socket.io/socket.io.js`;
      document.head.appendChild(script);
    } else if ((existing as HTMLScriptElement).dataset.loaded === "true") {
      finish(true);
    }

    // Handles a script which has already loaded before this subscriber mounted.
    if (window.io) finish(true);
  }).finally(() => {
    if (!window.io) socketClientScript = null;
  });

  return socketClientScript;
}

export type TrackingSocketHandlers = {
  onLocation: (location: LiveTrackingPoint) => void;
  onStopped?: (reason: string) => void;
};

/**
 * Subscribe to one booking's authenticated Socket.IO room. The REST polling
 * already present in the Customer and Admin components remains active as the
 * fallback whenever the socket script or connection is unavailable.
 */
export function subscribeToBookingTracking(
  bookingId: string,
  handlers: TrackingSocketHandlers
): () => void {
  let cancelled = false;
  let socket: SocketLike | null = null;

  const cleanup = () => {
    cancelled = true;
    if (!socket) return;
    if (socket.connected) {
      socket.emit("tracking:unsubscribe", { bookingId });
    }
    socket.off("connect", onConnect);
    socket.off("tracking:location", onLocation);
    socket.off("tracking:stopped", onStopped);
    disconnectAuthenticatedSocket(socket);
    socket = null;
  };

  const onConnect = () => {
    socket?.emit("tracking:subscribe", { bookingId }, () => {
      // Subscription failures are deliberately non-fatal; REST polling remains
      // the source-of-truth fallback and reports permission/API errors itself.
    });
  };

  const onLocation = (payload?: TrackingSocketEvent) => {
    if (payload?.bookingId !== bookingId || !payload.location) return;
    handlers.onLocation(payload.location);
  };

  const onStopped = (payload?: TrackingSocketEvent) => {
    if (payload?.bookingId !== bookingId) return;
    handlers.onStopped?.(payload.reason || "sharing_stopped");
  };

  void ensureSocketClient().then((ready) => {
    if (cancelled || !ready || !window.io) return;
    socket = createAuthenticatedSocket();
    socket.on("connect", onConnect);
    socket.on("tracking:location", onLocation);
    socket.on("tracking:stopped", onStopped);
    socket.connect();
  }).catch(() => {
    // The REST polling path remains operational when Socket.IO is unavailable.
  });

  return cleanup;
}


export type DriverDispatchSocketHandlers = {
  onOffer?: (event: { bookingId?: string; bookingCode?: string; expiresAt?: string }) => void;
  onOfferClosed?: (event: { bookingId?: string; bookingCode?: string; reason?: string }) => void;
  onJobUpdated?: (event: { bookingId?: string; bookingCode?: string; reason?: string }) => void;
  onConnected?: () => void;
};

/**
 * Listen for job-offer changes on the authenticated driver's private room.
 * REST polling in useDriverJobs remains the durable fallback and source of
 * truth, so missed socket events do not cause missed offers.
 */
export function subscribeToDriverDispatch(
  handlers: DriverDispatchSocketHandlers
): () => void {
  let cancelled = false;
  let socket: SocketLike | null = null;

  const cleanup = () => {
    cancelled = true;
    if (!socket) return;
    socket.off("connect", onConnect);
    socket.off("dispatch:offer", onOffer);
    socket.off("dispatch:offer-closed", onOfferClosed);
    socket.off("dispatch:job-updated", onJobUpdated);
    disconnectAuthenticatedSocket(socket);
    socket = null;
  };

  const onConnect = () => {
    handlers.onConnected?.();
  };

  const onOffer = (payload?: TrackingSocketEvent) => {
    handlers.onOffer?.({
      bookingId: payload?.bookingId,
      bookingCode: payload?.bookingCode,
      expiresAt: payload?.expiresAt,
    });
  };

  const onOfferClosed = (payload?: TrackingSocketEvent) => {
    handlers.onOfferClosed?.({
      bookingId: payload?.bookingId,
      bookingCode: payload?.bookingCode,
      reason: payload?.reason,
    });
  };

  const onJobUpdated = (payload?: TrackingSocketEvent) => {
    handlers.onJobUpdated?.({
      bookingId: payload?.bookingId,
      bookingCode: payload?.bookingCode,
      reason: payload?.reason,
    });
  };

  void ensureSocketClient().then((ready) => {
    if (cancelled || !ready || !window.io) return;

    socket = createAuthenticatedSocket();

    socket.on("connect", onConnect);
    socket.on("dispatch:offer", onOffer);
    socket.on("dispatch:offer-closed", onOfferClosed);
    socket.on("dispatch:job-updated", onJobUpdated);
    socket.connect();
  }).catch(() => {
    // The 8-second authenticated REST refresh remains the fallback.
  });

  return cleanup;
}

/** Private customer-room signal; the authenticated review endpoint confirms eligibility. */
export function subscribeToCustomerReviewReminders(onRefresh: () => void): () => void {
  let cancelled = false;
  let socket: SocketLike | null = null;

  void ensureSocketClient().then((ready) => {
    if (cancelled || !ready || !window.io) return;
    socket = createAuthenticatedSocket();
    socket.on("connect", onRefresh);
    socket.on("review:delivery-completed", onRefresh);
    socket.connect();
  }).catch(() => {
    // The dashboard also polls so a failed connection cannot hide a review.
  });

  return () => {
    cancelled = true;
    if (!socket) return;
    socket.off("connect", onRefresh);
    socket.off("review:delivery-completed", onRefresh);
    disconnectAuthenticatedSocket(socket);
    socket = null;
  };
}
