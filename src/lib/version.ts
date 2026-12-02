import { Capacitor } from "@capacitor/core";

export const APP_VERSION = "1.0.0";
export const APP_BUILD = "2026.09.21";

export interface AppDebugInfo {
  version: string;
  build: string;
  platform: string;
  isNative: boolean;
  environment: string;
}

export function getAppDebugInfo(): AppDebugInfo {
  const isNative =
    typeof Capacitor !== "undefined" && typeof Capacitor.isNativePlatform === "function"
      ? Capacitor.isNativePlatform()
      : false;
  const platform =
    typeof Capacitor !== "undefined" && typeof Capacitor.getPlatform === "function"
      ? Capacitor.getPlatform()
      : "web";

  return {
    version: APP_VERSION,
    build: APP_BUILD,
    platform: isNative ? `${platform} (native)` : "web",
    isNative,
    environment: (import.meta as { env?: { MODE?: string } })?.env?.MODE || "production",
  };
}
