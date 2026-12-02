import { useEffect, useRef } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

export type BackButtonHandler = () => boolean | void;

interface HandlerRegistration {
  id: number;
  priority: number;
  handler: BackButtonHandler;
}

let nextId = 1;
const handlers: HandlerRegistration[] = [];
let isListenerInitialized = false;

/**
 * Dispatches a back-button event through all registered handlers in priority order.
 * Handlers with higher priority run first.
 * If multiple handlers have the same priority, the most recently registered runs first.
 * A handler returning `false` passes control to the next handler.
 * A handler returning `true` or `undefined` consumes the event.
 *
 * @returns `true` if a handler consumed the event, `false` otherwise.
 */
export function dispatchBackButton(): boolean {
  // Sort handlers descending by priority, then by id descending (most recently registered first)
  const sorted = [...handlers].sort((a, b) => {
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }
    return b.id - a.id;
  });

  for (const reg of sorted) {
    try {
      const handled = reg.handler();
      // If handler returns false explicitly, continue to next handler; otherwise consider it consumed
      if (handled !== false) {
        return true;
      }
    } catch (err) {
      console.error("[BackButton] Handler error:", err);
    }
  }

  return false;
}

function initGlobalBackListener() {
  if (isListenerInitialized) return;
  if (typeof window === "undefined") return;

  isListenerInitialized = true;

  try {
    App.addListener("backButton", ({ canGoBack }) => {
      const handled = dispatchBackButton();

      // If no handler consumed the back button event and canGoBack is false on native Android, exit app
      if (!handled && Capacitor.isNativePlatform() && !canGoBack) {
        App.exitApp().catch(() => {});
      }
    });
  } catch (err) {
    console.warn("[BackButton] Failed to initialize App backButton listener:", err);
  }
}

/**
 * Register a hardware back button handler.
 * @param handler Callback invoked on back button. Return `true` or `undefined` to consume, `false` to pass through.
 * @param priority Higher priority executes first (e.g. 30 for modals, 10 for screens).
 * @returns Unregister function.
 */
export function registerBackButtonHandler(
  handler: BackButtonHandler,
  priority: number = 0,
): () => void {
  initGlobalBackListener();

  const id = nextId++;
  handlers.push({ id, priority, handler });

  return () => {
    const index = handlers.findIndex((h) => h.id === id);
    if (index !== -1) {
      handlers.splice(index, 1);
    }
  };
}

/**
 * React hook to bind a back button handler during the lifecycle of a component or state.
 *
 * @param handler Function to run when back button is pressed.
 * @param enabled Whether this handler is currently active. Defaults to true.
 * @param priority Handler priority (modals: 30+, pages: 10, default: 0).
 */
export function useHardwareBackButton(
  handler: BackButtonHandler,
  enabled: boolean = true,
  priority: number = 0,
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;

    const unregister = registerBackButtonHandler(() => {
      return handlerRef.current();
    }, priority);

    return unregister;
  }, [enabled, priority]);
}
