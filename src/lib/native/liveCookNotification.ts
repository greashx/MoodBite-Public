/**
 * Native Android Live Lock-Screen Cooking Controls Bridge (`KitchenLive`)
 *
 * On native Android (Capacitor), drives `KitchenLiveService` Foreground Notification
 * with live hardware countdown chronometer and Prev / Read Aloud / Start-Pause / Next
 * wet-hands lock-screen action buttons.
 *
 * On Web/PWA, gracefully degrades to MediaSession metadata/action handlers so Bluetooth
 * earbuds and desktop/mobile lock screens can still advance steps or toggle timers.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { getTranslations } from "@/lib/i18n";

export type LockScreenKitchenAction = "PREV" | "NEXT" | "REPEAT" | "TOGGLE_TIMER";

export interface LiveCookUpdatePayload {
  dishTitle: string;
  stepNumber: number;
  totalSteps: number;
  instruction: string;
  remainingSeconds: number;
  isRunning: boolean;
  stepLabel?: string | undefined;
  prevLabel?: string | undefined;
  nextLabel?: string | undefined;
  finishLabel?: string | undefined;
  pauseLabel?: string | undefined;
  startLabel?: string | undefined;
  readAloudLabel?: string | undefined;
}

export interface PartnerVoteNotificationPayload {
  title: string;
  body: string;
}

interface KitchenLivePluginInterface {
  updateLiveCook(payload: LiveCookUpdatePayload): Promise<void>;
  stopLiveCook(): Promise<void>;
  notifyPartnerVote(payload: PartnerVoteNotificationPayload): Promise<void>;
  addListener(
    eventName: "kitchenAction",
    listenerFunc: (data: { action: LockScreenKitchenAction }) => void,
  ): Promise<PluginListenerHandle>;
}

const KitchenLiveNative = registerPlugin<KitchenLivePluginInterface>("KitchenLive");

function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

export function stripNotificationMarkdown(text: string): string {
  if (!text) return "";
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .trim();
}

export async function syncLiveCookNotification(payload: LiveCookUpdatePayload): Promise<void> {
  const t = getTranslations();
  const localizedPayload: LiveCookUpdatePayload = {
    ...payload,
    stepLabel: payload.stepLabel || t.common.step,
    prevLabel: payload.prevLabel || t.cooking.previousStep,
    nextLabel: payload.nextLabel || t.cooking.nextStep,
    finishLabel: payload.finishLabel || t.cooking.finishCooking,
    pauseLabel: payload.pauseLabel || t.cooking.pauseTimer,
    startLabel: payload.startLabel || t.cooking.startTimer,
    readAloudLabel: payload.readAloudLabel || t.cooking.readAloud,
  };

  if (isAndroidNative()) {
    try {
      await KitchenLiveNative.updateLiveCook(localizedPayload);
    } catch {
      // Non-blocking native fallback
    }
    return;
  }

  // Web/PWA graceful MediaSession metadata sync
  if (
    typeof navigator !== "undefined" &&
    "mediaSession" in navigator &&
    typeof MediaMetadata !== "undefined"
  ) {
    try {
      const cleanTitle = stripNotificationMarkdown(localizedPayload.dishTitle);
      const cleanInstruction = stripNotificationMarkdown(localizedPayload.instruction);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${localizedPayload.stepLabel} ${localizedPayload.stepNumber}/${localizedPayload.totalSteps}: ${cleanTitle}`,
        artist: "MoodBite",
        album: cleanInstruction.slice(0, 120),
      });
    } catch {
      // Safe ignore
    }
  }
}

export async function clearLiveCookNotification(): Promise<void> {
  if (isAndroidNative()) {
    try {
      await KitchenLiveNative.stopLiveCook();
    } catch {
      // Safe ignore
    }
    return;
  }

  if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = null;
    } catch {
      // Safe ignore
    }
  }
}

export async function triggerPartnerVoteOsNotification(
  payload: PartnerVoteNotificationPayload,
): Promise<void> {
  const cleanTitle = stripNotificationMarkdown(payload.title);
  const cleanBody = stripNotificationMarkdown(payload.body);

  if (isAndroidNative()) {
    try {
      await KitchenLiveNative.notifyPartnerVote({
        title: cleanTitle,
        body: cleanBody,
      });
    } catch {
      // Non-blocking native fallback
    }
    return;
  }

  // Web/PWA Notification API fallback when permitted
  if (typeof window !== "undefined" && "Notification" in window) {
    try {
      if (Notification.permission === "granted") {
        new Notification(cleanTitle, { body: cleanBody });
      }
    } catch {
      // Safe ignore on environments where Notification constructor is restricted
    }
  }
}

export function subscribeToLockScreenKitchenActions(
  onAction: (action: LockScreenKitchenAction) => void,
): () => void {
  let nativeHandle: PluginListenerHandle | null = null;
  let disposed = false;

  if (isAndroidNative()) {
    void KitchenLiveNative.addListener("kitchenAction", (event) => {
      if (!disposed && event?.action) {
        onAction(event.action);
      }
    })
      .then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          nativeHandle = handle;
        }
      })
      .catch(() => {});
  } else if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("previoustrack", () => onAction("PREV"));
      navigator.mediaSession.setActionHandler("nexttrack", () => onAction("NEXT"));
      navigator.mediaSession.setActionHandler("play", () => onAction("TOGGLE_TIMER"));
      navigator.mediaSession.setActionHandler("pause", () => onAction("TOGGLE_TIMER"));
    } catch {
      // Safe ignore on browsers without MediaSession action support
    }
  }

  return () => {
    disposed = true;
    if (nativeHandle) {
      void nativeHandle.remove();
    } else if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("previoustrack", null);
        navigator.mediaSession.setActionHandler("nexttrack", null);
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
      } catch {
        // Safe ignore
      }
    }
  };
}
