
import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
} from "axios";

const LOOPBACK_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
]);

// Vercel serves the app and proxies /api to Render. Host-only HttpOnly cookies
// are therefore first-party in production, including incognito/mobile browsers.
const RENDER_SOCKET_ORIGIN = "https://safar-backend-yzu8.onrender.com";

function resolveApiBaseUrl(): string {
  const pageHost = window.location.hostname || "localhost";
  const pageProtocol = window.location.protocol || "http:";
  const configuredUrl = import.meta.env.VITE_API_URL?.trim();

  // Preserve local/LAN development; the deployed HTTPS build always uses the
  // same-origin rewrite, even if VITE_API_URL still contains the old Render URL.
  if ((import.meta.env.PROD && pageProtocol === "https:") || configuredUrl === "/api") {
    return "/api";
  }

  if (!configuredUrl) {
    return `${pageProtocol}//${pageHost}:5000/api`;
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(configuredUrl, window.location.origin);
  } catch {
    throw new Error(
      "Invalid VITE_API_URL. Use an absolute API URL such as http://localhost:5000/api."
    );
  }

  const pageIsNotLoopback = !LOOPBACK_HOSTS.has(pageHost);
  const apiUsesLoopback = LOOPBACK_HOSTS.has(parsedUrl.hostname);

  if (pageIsNotLoopback && apiUsesLoopback) {
    parsedUrl.hostname = pageHost;
    parsedUrl.protocol = pageProtocol;
  }

  return parsedUrl.toString().replace(/\/+$/, "");
}

const API_BASE_URL = resolveApiBaseUrl();

// Socket.IO stays on the persistent Render server, not the Vercel REST proxy.
// The short-lived, socket-only handshake ticket is fetched via the /api proxy.
export function getSocketOrigin(): string {
  if (API_BASE_URL === "/api") {
    const configuredSocket = import.meta.env.VITE_SOCKET_URL?.trim();
    if (configuredSocket) {
      const socketUrl = new URL(configuredSocket);
      if (socketUrl.protocol !== "https:" || socketUrl.username || socketUrl.password) {
        throw new Error("VITE_SOCKET_URL must be a trusted HTTPS backend origin.");
      }
      return socketUrl.origin;
    }
    return RENDER_SOCKET_ORIGIN;
  }
  return new URL(API_BASE_URL, window.location.origin).origin;
}

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
  headers: {
    Accept: "application/json",
  },
});

// Separate client prevents refresh interceptor recursion.
const refreshClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
  headers: {
    Accept: "application/json",
  },
});

let refreshPromise: Promise<boolean> | null = null;

function isPublicAuthEndpoint(url?: string) {
  const path = (url || "").split("?")[0].replace(/\/+$/, "");

  return /(?:^|\/)auth\/(login|register|refresh|logout|forgot-password|reset-password)$/.test(
    path
  );
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as
      | RetryableRequestConfig
      | undefined;

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isPublicAuthEndpoint(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    if (!refreshPromise) {
      refreshPromise = refreshClient
        .post("/auth/refresh")
        .then((response) => response.status >= 200 && response.status < 300)
        .catch(() => false)
        .finally(() => {
          refreshPromise = null;
        });
    }

    const refreshed = await refreshPromise;

    if (!refreshed) {
      return Promise.reject(error);
    }

    return api(originalRequest);
  }
);

export default api;
