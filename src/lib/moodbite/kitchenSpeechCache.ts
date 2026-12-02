/**
 * In-Memory LRU & Persistent CacheStorage Helpers for Studio Kitchen Speech Audio
 */
import { registerMemoryCacheReset } from "./memoryCacheRegistry";

export const TTS_CACHE_STORAGE_NAME = "moodbite-tts-v1";
export const MAX_PERSISTENT_TTS_CACHE_ENTRIES = 60;

export class AudioLruCache {
  private cache = new Map<string, { blob: Blob; objectUrl: string }>();
  private maxItems: number;

  constructor(maxItems = 50) {
    this.maxItems = maxItems;
  }

  get(key: string): { blob: Blob; objectUrl: string } | undefined {
    const item = this.cache.get(key);
    if (item) {
      // Re-insert to refresh LRU order
      this.cache.delete(key);
      this.cache.set(key, item);
    }
    return item;
  }

  set(key: string, blob: Blob, objectUrl: string): void {
    if (this.cache.has(key)) {
      const existing = this.cache.get(key);
      if (
        existing?.objectUrl &&
        existing.objectUrl !== objectUrl &&
        typeof URL !== "undefined" &&
        URL.revokeObjectURL
      ) {
        try {
          URL.revokeObjectURL(existing.objectUrl);
        } catch {
          // ignore URL.revokeObjectURL errors in constrained runtimes
        }
      }
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxItems) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        const oldest = this.cache.get(oldestKey);
        if (oldest?.objectUrl && typeof URL !== "undefined" && URL.revokeObjectURL) {
          try {
            URL.revokeObjectURL(oldest.objectUrl);
          } catch {
            // ignore URL.revokeObjectURL errors in constrained runtimes
          }
        }
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { blob, objectUrl });
  }

  has(key: string): boolean {
    return this.cache.has(key);
  }

  clear(): void {
    if (typeof URL !== "undefined" && URL.revokeObjectURL) {
      for (const item of this.cache.values()) {
        if (item.objectUrl) {
          try {
            URL.revokeObjectURL(item.objectUrl);
          } catch {
            // ignore URL.revokeObjectURL errors
          }
        }
      }
    }
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }
}

export const globalAudioCache = new AudioLruCache(50);

registerMemoryCacheReset(() => {
  globalAudioCache.clear();
});

export function computeTtsCacheKey(textOrSsml: string, voiceName: string, rate: number): string {
  const normRate = rate.toFixed(2);
  return `tts:${voiceName}:${normRate}:${textOrSsml.trim()}`;
}

export async function prunePersistentTtsCache(
  cache: Cache,
  maxEntries = MAX_PERSISTENT_TTS_CACHE_ENTRIES,
): Promise<void> {
  try {
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const evictCount = keys.length - maxEntries;
      const toEvict = keys.slice(0, evictCount);
      await Promise.all(toEvict.map((req) => cache.delete(req)));
    }
  } catch {
    // Ignore CacheStorage pruning errors
  }
}

export async function clearPersistentTtsCache(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    await window.caches.delete(TTS_CACHE_STORAGE_NAME);
  } catch {
    // Ignore CacheStorage delete errors
  }
}
