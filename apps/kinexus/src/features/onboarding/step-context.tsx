import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { isSectionKey, type SectionKey } from './sections';

type Saver = () => Promise<unknown> | unknown;

type StepContextValue = {
  section: SectionKey;
  register: (saver: Saver) => () => void;
};

const StepContext = createContext<StepContextValue | null>(null);

/**
 * Wraps one wizard section. Reused screens inside it can:
 * - register a save that runs when the user leaves the step (Next/Back/rail/Exit)
 * - tell they are inside setup (e.g. return here after an OAuth/bank redirect)
 */
export function useStepScope(section: SectionKey) {
  const savers = useRef(new Set<Saver>());
  const register = useCallback((saver: Saver) => {
    savers.current.add(saver);
    return () => {
      savers.current.delete(saver);
    };
  }, []);
  const value = useMemo<StepContextValue>(() => ({ section, register }), [register, section]);

  /** Runs every registered save; resolves false if any failed (the screen shows its own error). */
  const flush = useCallback(async () => {
    const results = await Promise.allSettled([...savers.current].map((save) => Promise.resolve(save())));
    return results.every((result) => result.status === 'fulfilled');
  }, []);

  return { value, flush };
}

export function StepScopeProvider({ value, children }: { value: StepContextValue; children: ReactNode }) {
  return <StepContext.Provider value={value}>{children}</StepContext.Provider>;
}

/** The wizard section this screen is shown in, or null outside setup. */
export function useSetupSection(): SectionKey | null {
  return useContext(StepContext)?.section ?? null;
}

/** Save this screen's unsaved edits when the user moves to another wizard step. No-op outside setup. */
export function useStepSave(save: Saver) {
  const ctx = useContext(StepContext);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    if (!ctx) return;
    return ctx.register(() => latest.current());
  }, [ctx]);
}

// ---------------------------------------------------------------------------
// Coming back to setup after leaving the app (Google OAuth, bank consent)
// ---------------------------------------------------------------------------

const RETURN_KEY = 'kinexus.setupReturn';
const RETURN_TTL_MS = 30 * 60 * 1000;
/** Query params the external flows land with. */
const RETURN_PARAMS = ['google', 'bankFeed'] as const;

export async function markSetupReturn(section: SectionKey): Promise<void> {
  await AsyncStorage.setItem(RETURN_KEY, JSON.stringify({ section, at: Date.now() })).catch(() => undefined);
}

async function takeSetupReturn(): Promise<SectionKey | null> {
  try {
    const raw = await AsyncStorage.getItem(RETURN_KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(RETURN_KEY);
    const parsed = JSON.parse(raw) as { section?: unknown; at?: unknown };
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > RETURN_TTL_MS) return null;
    return isSectionKey(parsed.section) ? parsed.section : null;
  } catch {
    return null;
  }
}

let returnChecked = false;

/** Mounted once in the app shell: sends an OAuth/bank return back into the wizard step it started from. */

export function SetupReturnRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  // Read on first render: screens below strip these params in their own effects.
  const landing = useRef(
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? { path: pathname, search: window.location.search }
      : null,
  );

  useEffect(() => {
    if (returnChecked || !landing.current) return;
    returnChecked = true;
    const { path, search } = landing.current;
    if (path.startsWith('/setup')) return;
    const params = new URLSearchParams(search);
    if (!RETURN_PARAMS.some((key) => params.has(key))) return;
    void takeSetupReturn().then((section) => {
      if (!section) return;
      params.set('section', section);
      router.replace(`/setup?${params.toString()}` as Href);
    });
  }, [router]);

  return null;
}
