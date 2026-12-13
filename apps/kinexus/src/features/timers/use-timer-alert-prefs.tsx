import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  DEFAULT_TIMER_ALERT_PREFS,
  loadTimerAlertPrefs,
  saveTimerAlertPrefs,
  type TimerAlertChannels,
  type TimerAlertPrefs,
  type TimerAlertSection,
} from '@/src/features/timers/timer-alert-prefs';
import { useAuth } from '@/src/lib/auth';

type TimerAlertPrefsContextValue = {
  ready: boolean;
  prefs: TimerAlertPrefs;
  setChannel: (section: TimerAlertSection, channel: keyof TimerAlertChannels, value: boolean) => Promise<void>;
};

const TimerAlertPrefsContext = createContext<TimerAlertPrefsContextValue | null>(null);

export function TimerAlertPrefsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? 'anon';
  const [ready, setReady] = useState(false);
  const [prefs, setPrefs] = useState<TimerAlertPrefs>(DEFAULT_TIMER_ALERT_PREFS);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    void loadTimerAlertPrefs(userId).then((next) => {
      if (cancelled) return;
      setPrefs(next);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setChannel = useCallback(
    async (section: TimerAlertSection, channel: keyof TimerAlertChannels, value: boolean) => {
      setPrefs((current) => {
        const next: TimerAlertPrefs = {
          ...current,
          [section]: { ...current[section], [channel]: value },
        };
        void saveTimerAlertPrefs(userId, next);
        return next;
      });
    },
    [userId],
  );

  const value = useMemo(() => ({ ready, prefs, setChannel }), [prefs, ready, setChannel]);

  return <TimerAlertPrefsContext.Provider value={value}>{children}</TimerAlertPrefsContext.Provider>;
}

export function useTimerAlertPrefs() {
  const ctx = useContext(TimerAlertPrefsContext);
  if (!ctx) throw new Error('useTimerAlertPrefs must be used within TimerAlertPrefsProvider');
  return ctx;
}

export function useTimerAlertChannels(section: TimerAlertSection): TimerAlertChannels {
  const { prefs } = useTimerAlertPrefs();
  return prefs[section];
}
