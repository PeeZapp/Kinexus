import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/src/lib/auth';

import {
  EMPTY_PROGRESS as EMPTY,
  parseProgress,
  type OnboardingProgress,
  type SectionStatus,
} from './progress-model';

export type { OnboardingProgress, SectionStatus };

/**
 * Local-only while the wizard is under test. Moves to a profiles column
 * (and gains auto-open for new sign-ups) once the flow is approved.
 */
function storageKey(userId: string) {
  return `kinexus.onboarding.${userId}`;
}

export function useOnboardingProgress() {
  const { user } = useAuth();
  const [progress, setProgress] = useState<OnboardingProgress>(EMPTY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!user) {
      setProgress(EMPTY);
      setReady(true);
      return;
    }
    let cancelled = false;
    void AsyncStorage.getItem(storageKey(user.id))
      .then((raw) => {
        if (!cancelled) setProgress(raw ? parseProgress(JSON.parse(raw)) : EMPTY);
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
      setProgress((prev) => {
        const next = update(prev);
        if (user) void AsyncStorage.setItem(storageKey(user.id), JSON.stringify(next));
        return next;
      });
    },
    [user],
  );

  const mark = useCallback(
    (key: string, status: SectionStatus) =>
      save((prev) => ({ ...prev, sections: { ...prev.sections, [key]: status } })),
    [save],
  );

  const finish = useCallback(
    () => save((prev) => ({ ...prev, finishedAt: prev.finishedAt ?? new Date().toISOString() })),
    [save],
  );

  const reset = useCallback(() => save(() => EMPTY), [save]);

  return { ready, progress, mark, finish, reset };
}
