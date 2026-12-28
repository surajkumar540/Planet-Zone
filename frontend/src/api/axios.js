import axios from "axios";
import { clearSession, getToken } from "../utils/functions";
import { markGaveUp, markUp, markWaking } from "./serverStatus";

// Empty in development so requests go through the Vite dev proxy.
const baseURL = import.meta.env.VITE_PUBLIC_URL || "";

const instance = axios.create({
  baseURL,
  headers: { "Content-Type": "application/json" },
  timeout: 25000,
});

instance.interceptors.request.use(
  (config) => {
    const token = getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/** Gateway errors that usually mean "try again", e.g. the database waking up. */
const RETRYABLE_STATUS = [502, 503, 504];
// A sleeping free-tier server takes up to a minute to wake: keep trying for that long.
const RETRY_DELAYS_MS = [800, 2000, 4000, 6000, 8000];
const GIVE_UP_AFTER_MS = 75000;

/**
 * A read that timed out, lost its connection or got a gateway error is retried
 * a few times (the server may be waking up) before the screen shows an error.
 * Writes are never retried: repeating a POST could place an order twice.
 */
const shouldRetry = (error) => {
  const config = error?.config;
  if (!config) return false;
  if ((config.method || "get").toLowerCase() !== "get") return false;
  if (error.code === "ERR_CANCELED") return false;
  const attempt = config.__attempt || 0;
  const started = config.__started || Date.now();
  if (attempt >= RETRY_DELAYS_MS.length || Date.now() - started > GIVE_UP_AFTER_MS) return false;
  return !error.response || RETRYABLE_STATUS.includes(error.response.status);
};

/** Paths where a 401 is an expected outcome rather than an expired session. */
const AUTH_PATHS = ["/api/login", "/api/signup", "/api/otpVerify", "/api/tokenVerification"];

instance.interceptors.response.use(
  (response) => {
    markUp();
    return response;
  },
  (error) => {
    if (shouldRetry(error)) {
      const attempt = error.config.__attempt || 0;
      error.config.__attempt = attempt + 1;
      error.config.__started = error.config.__started || Date.now();
      // The first retry is quick and silent; after that the shopper is told.
      if (attempt >= 1) markWaking();
      return new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt])).then(() =>
        instance(error.config)
      );
    }
    if (!error.response) markGaveUp();

    const status = error?.response?.status;
    const url = error?.config?.url || "";

    /*
     * A 401 outside the auth endpoints means the stored token is no longer
     * accepted, so the local session is cleared and the user is sent to login.
     *
     * The previous implementation returned `undefined` here, which left the
     * caller's promise permanently pending and hung every screen that hit an
     * expired token.
     */
    if (status === 401 && !AUTH_PATHS.some((path) => url.includes(path))) {
      clearSession();
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
        window.location.replace("/login");
      }
    }

    return Promise.reject(error);
  }
);

export default instance;
