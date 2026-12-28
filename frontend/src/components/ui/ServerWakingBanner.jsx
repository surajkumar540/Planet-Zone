import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { isWaking, subscribe } from "../../api/serverStatus";

/**
 * A slim notice while the API wakes up from sleep. It appears only when a
 * request has already been slow, and disappears by itself, so the shopper
 * sees progress instead of an error.
 */
const ServerWakingBanner = () => {
  const [waking, setWaking] = useState(isWaking());
  const [seconds, setSeconds] = useState(0);

  useEffect(() => subscribe(setWaking), []);

  useEffect(() => {
    if (!waking) {
      setSeconds(0);
      return undefined;
    }
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [waking]);

  if (!waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 top-20 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-full border border-line-subtle bg-surface px-4 py-2.5 shadow-lg"
    >
      <Loader2 size={18} className="shrink-0 animate-spin text-accent" aria-hidden="true" />
      <p className="text-sm text-content">
        <span className="font-semibold">Waking up the store…</span>{" "}
        <span className="text-content-muted">
          {seconds < 8 ? "Just a moment." : "The server was asleep; this takes up to a minute the first time."}
        </span>
      </p>
    </div>
  );
};

export default ServerWakingBanner;
