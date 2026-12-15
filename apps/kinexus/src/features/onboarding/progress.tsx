import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/src/lib/auth';
import { supabase } from '@/src/lib/supabase';

import {
  EMPTY_PROGRESS as EMPTY,
  mergeLocalProgress,
  parseProgress,
  type OnboardingProgress,
  type SectionStatus,
  type SetupChoice,
} from './progress-model';

export type { OnboardingProgress, SectionStatus, SetupChoice };

/** Device-only store: dev bypass, plus the pre-server copy we fold in once. */
function localKey(userId: string) {
  return `kinexus.onboarding.${userId}`;
}

async function readLocal(userId: string): Promise<OnboardingProgress | null> {
  try {
    const raw = await AsyncStorage.getItem(localKey(userId));
    return raw ? parseProgress(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

type Loaded = { progress: OnboardingProgress; remote: boolean };

async function load(userId: string, isDevBypass: boolean): Promise<Loaded> {
  const local = await readLocal(userId);
  if (isDevBypass || !supabase) return { progress: local ?? EMPTY, remote: false };

  const { data, error } = await supabase.from('profiles').select('setup_state').eq('id', userId).maybeSingle();
  // Column missing (migration not applied) or offline: behave like a pre-wizard account.
  if (error || !data) return { progress: { ...EMPTY, choice: 'existing' }, remote: false };

  const server = data.setup_state == null ? EMPTY : parseProgress(data.setup_state);
  if (!local) return { progress: server, remote: true };

  const merged = mergeLocalProgress(server, local);
  const { error: writeError } = await supabase.from('profiles').update({ setup_state: merged }).eq('id', userId);
  if (!writeError) await AsyncStorage.removeItem(localKey(userId)).catch(() => undefined);
  return { progress: merged, remote: true };
}

type OnboardingValue = {
  ready: boolean;
  progress: OnboardingProgress;
  choose: (choice: Exclude<SetupChoice, null | 'existing'>) => void;
  mark: (key: string, status: SectionStatus) => void;
  dismissNudge: (key: string) => void;
  finish: () => void;
  reset: () => void;
};

const OnboardingContext = createContext<OnboardingValue | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [progress, setProgress] = useState<OnboardingProgress>(EMPTY);
  const [ready, setReady] = useState(false);
  const current = useRef<OnboardingProgress>(EMPTY);
  const remote = useRef(false);

  useEffect(() => {
    current.current = EMPTY;
    setProgress(EMPTY);
    remote.current = false;
    if (!user) {
      setReady(true);
      return;
    }
    setReady(false);
    let cancelled = false;
    void load(user.id, user.isDevBypass)
      .then((result) => {
        if (cancelled) return;
        current.current = result.progress;
        remote.current = result.remote;
        setProgress(result.progress);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const save = useCallback(
    (update: (prev: OnboardingProgress) => OnboardingProgress) => {
      const next = update(current.current);
      current.current = next;
      setProgress(next);
      if (!user) return;
      if (remote.current && supabase) {
        void supabase.from('profiles').update({ setup_state: next }).eq('id', user.id).then(() => undefined);
      } else if (user.isDevBypass || !supabase) {
        void AsyncStorage.setItem(localKey(user.id), JSON.stringify(next)).catch(() => undefined);
      }
    },
    [user],
  );

  const value = useMemo<OnboardingValue>(
    () => ({
      ready,
      progress,
      choose: (choice) => save((prev) => ({ ...prev, choice })),
      mark: (key, status) => save((prev) => ({ ...prev, sections: { ...prev.sections, [key]: status } })),
      dismissNudge: (key) =>
        save((prev) => (prev.dismissed.includes(key) ? prev : { ...prev, dismissed: [...prev.dismissed, key] })),
      finish: () => save((prev) => ({ ...prev, finishedAt: prev.finishedAt ?? new Date().toISOString() })),
      // Keeps the first-run choice so reset never re-opens the welcome prompt.
      reset: () => save((prev) => ({ ...EMPTY, choice: prev.choice })),
    }),
    [progress, ready, save],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboardingProgress(): OnboardingValue {
  const value = useContext(OnboardingContext);
  if (!value) throw new Error('useOnboardingProgress needs OnboardingProvider');
  return value;
}
