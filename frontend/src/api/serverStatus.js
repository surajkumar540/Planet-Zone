/**
 * Whether the API is still waking up.
 *
 * On a free host the server sleeps when idle, and the first requests can take
 * 30 to 60 seconds. Reads retry on their own (see axios.js); this tiny store
 * lets the UI say so ("waking up…") instead of showing an error, and lets
 * screens that did fail reload themselves the moment the server answers.
 */
const baseURL = import.meta.env.VITE_PUBLIC_URL || "";

let waking = false;
const listeners = new Set();
const upListeners = new Set();

const emit = () => listeners.forEach((listener) => listener(waking));

export const isWaking = () => waking;

export const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Called once when the server answers after having been slow or down. */
export const onServerUp = (listener) => {
  upListeners.add(listener);
  return () => upListeners.delete(listener);
};

export const markWaking = () => {
  if (waking) return;
  waking = true;
  emit();
};

export const markUp = () => {
  if (!waking) return;
  waking = false;
  emit();
  upListeners.forEach((listener) => listener());
};

/** Gives up waiting: hides the banner, and the screens show their own error. */
export const markGaveUp = () => {
  if (!waking) return;
  waking = false;
  emit();
};

/**
 * Wakes the server (and its database) while the page is still loading, so the
 * real requests meet a warm server. Fire and forget; `no-cors` because only
 * the side effect matters.
 */
export const warmServer = () => {
  if (!baseURL || typeof fetch !== "function") return;
  fetch(`${baseURL}/health`, { mode: "no-cors", cache: "no-store" }).catch(() => {});
};
