import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useWakeLock } from '@/src/features/cook/use-wake-lock';
import { playTimerAlert, primeTimerAudio } from '@/src/features/timers/play-timer-alert';
import { useTimerAlertChannels } from '@/src/features/timers/use-timer-alert-prefs';

export type CookTimer = {
  id: string;
  label: string;
  totalSec: number;
  /** Epoch ms when the timer hits zero; null while paused or done. */
  endsAt: number | null;
  /** Remaining whole seconds while paused; ignored while running. */
  pausedRemainingSec: number;
  done: boolean;
  flashing: boolean;
};

type CookTimerActions = {
  start: (input: { seconds: number; label?: string }) => string;
  pause: (id: string) => void;
  resume: (id: string) => void;
  dismiss: (id: string) => void;
  acknowledge: (id: string) => void;
};

type CookTimerState = {
  timers: CookTimer[];
  remainingById: Record<string, number>;
};

const CookTimerContext = createContext<(CookTimerState & CookTimerActions) | null>(null);

function newId() {
  return `cook-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function remainingFor(timer: CookTimer, now: number): number {
  if (timer.done) return 0;
  if (timer.endsAt == null) return Math.max(0, timer.pausedRemainingSec);
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

export function CookTimerProvider({ children }: { children: ReactNode }) {
  const channels = useTimerAlertChannels('meals');
  const channelsRef = useRef(channels);
  channelsRef.current = channels;

  const [timers, setTimers] = useState<CookTimer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const completedRef = useRef(new Set<string>());

  const anyActive = timers.some((t) => !t.done && t.endsAt != null);
  useWakeLock(anyActive || timers.some((t) => t.flashing), 'kinexus-cook-timer');

  useEffect(() => {
    if (!anyActive) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [anyActive]);

  const remainingById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const timer of timers) {
      map[timer.id] = remainingFor(timer, now);
    }
    return map;
  }, [now, timers]);

  useEffect(() => {
    for (const timer of timers) {
      if (timer.done || timer.endsAt == null) continue;
      const left = remainingById[timer.id] ?? 0;
      if (left > 0) continue;
      if (completedRef.current.has(timer.id)) continue;
      completedRef.current.add(timer.id);
      const flash = playTimerAlert(channelsRef.current, 'done');
      setTimers((current) =>
        current.map((row) =>
          row.id === timer.id
            ? { ...row, done: true, endsAt: null, pausedRemainingSec: 0, flashing: flash }
            : row,
        ),
      );
    }
  }, [remainingById, timers]);

  const start = useCallback((input: { seconds: number; label?: string }) => {
    primeTimerAudio();
    const seconds = Math.max(1, Math.floor(input.seconds || 0));
    const id = newId();
    const label = (input.label ?? 'Timer').trim() || 'Timer';
    const until = Date.now() + seconds * 1000;
    setTimers((current) => [
      ...current,
      {
        id,
        label,
        totalSec: seconds,
        endsAt: until,
        pausedRemainingSec: seconds,
        done: false,
        flashing: false,
      },
    ]);
    setNow(Date.now());
    return id;
  }, []);

  const pause = useCallback((id: string) => {
    setTimers((current) =>
      current.map((row) => {
        if (row.id !== id || row.done || row.endsAt == null) return row;
        const left = Math.max(0, Math.ceil((row.endsAt - Date.now()) / 1000));
        return { ...row, endsAt: null, pausedRemainingSec: left };
      }),
    );
  }, []);

  const resume = useCallback((id: string) => {
    primeTimerAudio();
    setTimers((current) =>
      current.map((row) => {
        if (row.id !== id || row.done || row.endsAt != null) return row;
        const left = Math.max(1, row.pausedRemainingSec);
        return { ...row, endsAt: Date.now() + left * 1000, pausedRemainingSec: left };
      }),
    );
    setNow(Date.now());
  }, []);

  const dismiss = useCallback((id: string) => {
    completedRef.current.delete(id);
    setTimers((current) => current.filter((row) => row.id !== id));
  }, []);

  const acknowledge = useCallback((id: string) => {
    setTimers((current) =>
      current.map((row) => (row.id === id ? { ...row, flashing: false } : row)),
    );
  }, []);

  const sorted = useMemo(() => {
    return [...timers].sort((a, b) => {
      const ra = remainingById[a.id] ?? 0;
      const rb = remainingById[b.id] ?? 0;
      if (a.flashing !== b.flashing) return a.flashing ? -1 : 1;
      if (a.done !== b.done) return a.done ? -1 : 1;
      return ra - rb;
    });
  }, [remainingById, timers]);

  const value = useMemo(
    () => ({
      timers: sorted,
      remainingById,
      start,
      pause,
      resume,
      dismiss,
      acknowledge,
    }),
    [acknowledge, dismiss, pause, remainingById, resume, sorted, start],
  );

  return <CookTimerContext.Provider value={value}>{children}</CookTimerContext.Provider>;
}

export function useCookTimers() {
  const ctx = useContext(CookTimerContext);
  if (!ctx) throw new Error('useCookTimers must be used within CookTimerProvider');
  return ctx;
}
