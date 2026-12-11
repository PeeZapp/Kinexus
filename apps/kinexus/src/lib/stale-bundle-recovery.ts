import { Platform } from 'react-native';

/**
 * After a deploy, a PWA left open keeps running the previous build. Its lazily
 * loaded chunks no longer exist on the server (404), and Metro then fails with
 * "Requiring unknown module N". One reload picks up the new build.
 */
const STALE_BUNDLE_PATTERN =
  /Requiring unknown module|Loading module .+ failed|Loading chunk|ChunkLoadError|Failed to load bundle|Failed to fetch dynamically imported module|error loading dynamically imported module/i;

const RELOAD_GUARD_KEY = 'kinexus-stale-bundle-reload-at';
/** Don't reload again within this window — avoids a loop if the error is real. */
const RELOAD_GUARD_MS = 30_000;
/** Build cache owned by public/sw.js; recipe and share-file caches are kept. */
const BUILD_CACHE_PREFIX = 'kinexus-pwa-';

export function isStaleBundleError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : `${(error as { name?: string }).name ?? ''} ${(error as { message?: string }).message ?? ''}`;
  return STALE_BUNDLE_PATTERN.test(message);
}

/** Reloads once onto the current deploy. Returns false when it chose not to reload. */
export function reloadForStaleBundle(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Storage blocked: still reload once; the guard just can't persist.
  }
  let done = false;
  const reload = () => {
    if (done) return;
    done = true;
    window.location.reload();
  };
  try {
    if (typeof caches === 'undefined') {
      reload();
      return true;
    }
    // Drop the service worker's build cache so the reload can't be served the same stale files.
    void caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(BUILD_CACHE_PREFIX)).map((key) => caches.delete(key))))
      .catch(() => undefined)
      .finally(reload);
    // Never hang on a stuck Cache API.
    window.setTimeout(reload, 1500);
  } catch {
    reload();
  }
  return true;
}

/** Reload when `error` is a stale-bundle failure. */
export function recoverFromStaleBundle(error: unknown): boolean {
  return isStaleBundleError(error) && reloadForStaleBundle();
}

let installed = false;

/** Window-level net for chunk failures that escape React (event handlers, timers, promises). */
export function installStaleBundleRecovery(): void {
  if (installed || Platform.OS !== 'web' || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => {
    if (recoverFromStaleBundle(event.error ?? event.message)) event.preventDefault();
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (recoverFromStaleBundle(event.reason)) event.preventDefault();
  });
}
