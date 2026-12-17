/** A loaded week is reused this long; after that, needing it again reads it again. */
export const FRESH_FOR_MS = 60_000;

export type CachedRead<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; denied: boolean };
type Entry<T> = { data?: T; loadedAt: number; denied?: boolean; pending?: Promise<void> };

export function isDenied(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  return /permission-denied|unauthenticated/.test(code);
}

/**
 * Reads shared by every calendar mounted on one loader. Each key is read at most once at a time,
 * every settled read tells every subscriber, and loaded data stays shown while it refreshes and
 * when a refresh fails.
 */
export class ReadCache<T> {
  #entries = new Map<string, Entry<T>>();
  #listeners = new Set<() => void>();
  #version = 0;
  #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  version = () => this.#version;

  read(key: string): CachedRead<T> {
    const entry = this.#entries.get(key);
    if (entry?.data !== undefined) return { status: "ready", data: entry.data };
    if (entry?.denied !== undefined && !entry.pending) return { status: "error", denied: entry.denied };
    return { status: "loading" };
  }

  /** Starts a read unless one is in flight or the data is younger than `maxAge`. Failed reads are read again. */
  need(key: string, load: () => Promise<T>, maxAge = FRESH_FOR_MS) {
    const entry = this.#entries.get(key);
    if (entry?.pending || (entry?.data !== undefined && this.#now() - entry.loadedAt < maxAge)) return;
    const kept: Entry<T> | null = entry?.data !== undefined ? { data: entry.data, loadedAt: entry.loadedAt } : null;
    const pending = new Promise<T>(resolve => resolve(load())).then(
      data => { this.#entries.set(key, { data, loadedAt: this.#now() }); },
      (error: unknown) => { this.#entries.set(key, kept ?? { loadedAt: this.#now(), denied: isDenied(error) }); },
    ).finally(() => this.#notify());
    this.#entries.set(key, { ...(kept ?? { loadedAt: 0 }), pending });
    // A failed week shows its retry until now; it shows as loading again.
    if (entry?.denied !== undefined) this.#notify();
  }

  #notify() {
    this.#version++;
    for (const listener of [...this.#listeners]) listener();
  }
}

/** One cache per loader: the workspace makes a new loader for another account, organization or preview mode. */
const caches = new WeakMap<object, ReadCache<unknown>>();
export function cacheFor<T>(loader: object): ReadCache<T> {
  let cache = caches.get(loader);
  if (!cache) caches.set(loader, cache = new ReadCache<unknown>());
  return cache as ReadCache<T>;
}

/** One organization's schedule for one week, for one team or (null) every team. */
export const readKey = (organizationId: string, teamId: string | null, weekStart: string) =>
  JSON.stringify([organizationId, teamId, weekStart]);
