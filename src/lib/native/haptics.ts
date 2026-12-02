import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { getPreferences } from "@/services/storageService";

/**
 * Checks whether tactile haptic vibrations are permitted by user settings.
 */
function isHapticsAllowed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return getPreferences()?.hapticsEnabled ?? true;
  } catch {
    return true;
  }
}

/**
 * Triggers distinct alarm haptic / vibration feedback when a cooking timer completes (reaches 0:00).
 * Uses @capacitor/haptics on native platforms with a fallback to the standard Web Vibration API.
 */
export async function triggerTimerAlarmHaptics(): Promise<void> {
  if (!isHapticsAllowed()) return;
  try {
    // Primary: Capacitor Haptics notification warning
    await Haptics.notification({ type: NotificationType.Warning });

    // Follow up with a vibration burst pattern for urgent kitchen alarm perception
    setTimeout(async () => {
      try {
        await Haptics.vibrate({ duration: 500 });
      } catch {
        // Ignore background vibration rejection
      }
    }, 250);
  } catch {
    // Fallback: standard Web Vibration API if supported
    if (typeof window !== "undefined" && "navigator" in window && "vibrate" in navigator) {
      try {
        navigator.vibrate([200, 100, 200, 100, 500]);
      } catch {
        // Silently ignore if vibrations are disallowed by browser policy
      }
    }
  }
}

/**
 * Triggers light impact haptic for key interactions (e.g. step check, tier selection).
 */
export async function triggerLightHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    if (typeof window !== "undefined" && "navigator" in window && "vibrate" in navigator) {
      try {
        navigator.vibrate(40);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Triggers medium impact haptic for action milestones (e.g. start cooking, finish recipe).
 */
export async function triggerMediumHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Medium });
  } catch {
    if (typeof window !== "undefined" && "navigator" in window && "vibrate" in navigator) {
      try {
        navigator.vibrate(80);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Triggers success notification haptic for positive milestones (e.g. recipe generated, start cooking CTA).
 */
export async function triggerSuccessHaptic(): Promise<void> {
  if (!isHapticsAllowed()) return;
  try {
    await Haptics.notification({ type: NotificationType.Success });
  } catch {
    if (typeof window !== "undefined" && "navigator" in window && "vibrate" in navigator) {
      try {
        navigator.vibrate([60, 50, 100]);
      } catch {
        // ignore
      }
    }
  }
}
