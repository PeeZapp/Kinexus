import { useEffect, useState } from 'react';

/** True when the trolley extension marker is on the page (web only). */
export function hasTrolleyExtension(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.documentElement?.dataset?.kinexusTrolley);
}

export function isTrolleyPong(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { type?: unknown }).type === 'kinexus-trolley-pong';
}

/** Ping delays after mount/focus. The content script can land after the app's first render. */
const PING_DELAYS_MS = [0, 250, 1000, 3000];

/**
 * Detects the extension by its page marker or a ping/pong over postMessage.
 * Re-checks on focus/visibility; once seen it stays true for the page's life.
 */
export function useTrolleyExtension(): boolean {
  const [present, setPresent] = useState(hasTrolleyExtension);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let seen = hasTrolleyExtension();
    let timers: ReturnType<typeof setTimeout>[] = [];
    const found = () => {
      seen = true;
      setPresent(true);
      timers.forEach(clearTimeout);
      timers = [];
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source === window && isTrolleyPong(event.data)) found();
    };
    const ping = () => {
      if (hasTrolleyExtension()) return found();
      window.postMessage({ type: 'kinexus-trolley-ping' }, window.location.origin);
    };
    const check = () => {
      if (seen) return setPresent(true);
      timers.forEach(clearTimeout);
      timers = PING_DELAYS_MS.map((ms) => setTimeout(ping, ms));
    };
    window.addEventListener('message', onMessage);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    check();
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  return present;
}
