/**
 * Utility to verify and request microphone permissions across mobile browsers,
 * Android WebViews (Capacitor), and desktop browsers.
 */
import { requestSpeechPermission } from "@/lib/native/speechRecognition";

export async function requestMicrophonePermission(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  return requestSpeechPermission();
}
