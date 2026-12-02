import { useEffect, useRef } from "react";

function setNativeKeepScreenOn(keepOn: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const win = window as Window & {
      MoodBiteNativeWakeLock?: { setKeepScreenOn?: (keepOn: boolean) => void };
    };
    win.MoodBiteNativeWakeLock?.setKeepScreenOn?.(keepOn);
  } catch {
    // Non-blocking fallback when native bridge is unavailable
  }
}

/**
 * Hook to keep the device screen awake during active cooking mode.
 * Combines the standard Screen Wake Lock API (web/PWA) with the native Android
 * `MoodBiteNativeWakeLock` (`FLAG_KEEP_SCREEN_ON`) bridge for Android WebView reliability.
 * Automatically re-acquires the lock on document visibility change.
 */
export function useScreenWakeLock(enabled: boolean = true) {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled) {
      setNativeKeepScreenOn(false);
      if (sentinelRef.current) {
        sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
      return;
    }

    let isMounted = true;

    async function requestLock() {
      setNativeKeepScreenOn(true);

      if (typeof window === "undefined" || !("wakeLock" in navigator) || !navigator.wakeLock) {
        return;
      }

      try {
        if (sentinelRef.current && !sentinelRef.current.released) {
          return;
        }

        const sentinel = await navigator.wakeLock.request("screen");
        if (!isMounted) {
          sentinel.release().catch(() => {});
          return;
        }

        sentinelRef.current = sentinel;
        sentinel.addEventListener("release", () => {
          sentinelRef.current = null;
        });
      } catch (err) {
        // Can be rejected due to low battery mode or document not in view
        console.warn("[WakeLock] Screen wake lock request failed:", err);
      }
    }

    void requestLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && enabled) {
        void requestLock();
      } else if (document.visibilityState === "hidden") {
        setNativeKeepScreenOn(false);
        if (sentinelRef.current) {
          sentinelRef.current.release().catch(() => {});
          sentinelRef.current = null;
        }
      }
    };

    const handleLifecycleRelease = () => {
      setNativeKeepScreenOn(false);
      if (sentinelRef.current) {
        sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handleLifecycleRelease);
    window.addEventListener("freeze", handleLifecycleRelease);
    window.addEventListener("beforeunload", handleLifecycleRelease);

    return () => {
      isMounted = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handleLifecycleRelease);
      window.removeEventListener("freeze", handleLifecycleRelease);
      window.removeEventListener("beforeunload", handleLifecycleRelease);
      handleLifecycleRelease();
    };
  }, [enabled]);
}
