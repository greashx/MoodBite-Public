/**
 * Lightweight registry allowing module-level in-memory caches (e.g., waste ledger,
 * rescue streak) to reset synchronously on `eraseAllUserData()` without introducing
 * heavy static imports into core storage services.
 */
const resetCallbacks = new Set<() => void>();

export function registerMemoryCacheReset(fn: () => void): () => void {
  resetCallbacks.add(fn);
  return () => {
    resetCallbacks.delete(fn);
  };
}

export function runMemoryCacheResets(): void {
  for (const fn of resetCallbacks) {
    try {
      fn();
    } catch {
      // Ignore individual cache reset errors
    }
  }
}
