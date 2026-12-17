
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import api from "../services/api";
import type {
  AuthResponse,
  LoginData,
  RegisterData,
  User,
} from "../types/auth";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginData) => Promise<AuthResponse>;
  register: (data: RegisterData) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

interface AuthProviderProps {
  children: ReactNode;
}

const AUTH_SYNC_KEY = "logigo:auth-session-sync";
const AUTH_CHANNEL_NAME = "logigo-auth-session";

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const requestVersionRef = useRef(0);
  const currentUserRequestRef = useRef<Promise<void> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Notify other tabs without sharing any credentials or tokens.
  const notifyOtherTabs = useCallback(() => {
    try {
      channelRef.current?.postMessage({
        type: "SESSION_CHANGED",
      });
    } catch {
      // BroadcastChannel may be unavailable.
    }

    try {
      window.localStorage.setItem(
        AUTH_SYNC_KEY,
        `${Date.now()}-${Math.random()}`
      );
    } catch {
      // Local storage may be blocked.
    }
  }, []);

  // Always obtain the authenticated user from the backend.
  const fetchCurrentUser = useCallback(async (): Promise<void> => {
    if (currentUserRequestRef.current) {
      return currentUserRequestRef.current;
    }

    const requestVersion = ++requestVersionRef.current;

    let request: Promise<void>;

    request = (async () => {
      try {
        const response = await api.get("/auth/me");

        // Ignore an old response if login/logout happened meanwhile.
        if (requestVersion !== requestVersionRef.current) {
          return;
        }

        if (response.data?.success && response.data?.user) {
          setUser(response.data.user);
        } else {
          setUser(null);
        }
      } catch {
        if (requestVersion === requestVersionRef.current) {
          setUser(null);
        }
      } finally {
        if (requestVersion === requestVersionRef.current) {
          currentUserRequestRef.current = null;
        }
      }
    })();

    currentUserRequestRef.current = request;

    return request;
  }, []);

  // Explicit refreshes after a saved profile mutation must not reuse an
  // older /auth/me request started before that mutation.
  const refreshUser = useCallback(async () => {
    if (currentUserRequestRef.current) await currentUserRequestRef.current;
    await fetchCurrentUser();
  }, [fetchCurrentUser]);

  useEffect(() => {
    let mounted = true;

    const restoreSession = async () => {
      try {
        await fetchCurrentUser();
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };

    // Initial session restoration.
    void restoreSession();

    // Account switching between browser tabs.
    const syncSession = () => {
      void fetchCurrentUser();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncSession();
      }
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (
        event.key === AUTH_SYNC_KEY &&
        event.newValue
      ) {
        syncSession();
      }
    };

    window.addEventListener("focus", syncSession);

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    window.addEventListener(
      "storage",
      handleStorageChange
    );

    // Faster synchronization between same-origin tabs.
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);

      channelRef.current = channel;

      channel.onmessage = (event) => {
        if (event.data?.type === "SESSION_CHANGED") {
          syncSession();
        }
      };
    }

    return () => {
      mounted = false;

      window.removeEventListener("focus", syncSession);

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );

      window.removeEventListener(
        "storage",
        handleStorageChange
      );

      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [fetchCurrentUser]);

  // Check that the browser actually retained its HttpOnly session cookie.
  // A successful login/register POST alone does not establish authorization
  // (for example when a browser rejects cookies).
  const confirmNewSession = async (expected: User, registration: boolean): Promise<User> => {
    try {
      const response = await api.get("/auth/me");
      const verified = response.data?.user as User | undefined;
      if (!response.data?.success || !verified || String(verified.id) !== String(expected.id)) {
        throw new Error("Session was not established.");
      }
      return verified;
    } catch {
      requestVersionRef.current += 1;
      currentUserRequestRef.current = null;
      setUser(null);
      throw new Error(registration
        ? "Account created, but the sign-in session could not be verified. Please sign in again."
        : "Sign-in session could not be verified. Please refresh the page and try signing in again.");
    }
  };

  const login = async (data: LoginData) => {
    const response = await api.post("/auth/login", data);

    if (response.data?.success && response.data?.user) {
      const verified = await confirmNewSession(response.data.user, false);
      requestVersionRef.current += 1;
      currentUserRequestRef.current = null;
      setUser(verified);
      notifyOtherTabs();
      return { ...response.data, user: verified };
    }

    return response.data;
  };

  const register = async (data: RegisterData) => {
    const response = await api.post("/auth/register", data);

    if (response.data?.success && response.data?.user) {
      const verified = await confirmNewSession(response.data.user, true);
      requestVersionRef.current += 1;
      currentUserRequestRef.current = null;
      setUser(verified);
      notifyOtherTabs();
      return { ...response.data, user: verified };
    }

    return response.data;
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      requestVersionRef.current += 1;
      currentUserRequestRef.current = null;

      setUser(null);

      notifyOtherTabs();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider"
    );
  }

  return context;
};
