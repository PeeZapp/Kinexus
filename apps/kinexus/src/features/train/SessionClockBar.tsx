import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  clockElapsedSec,
  clockRunning,
  formatElapsed,
  pauseClock,
  resumeClock,
  startClock,
  type SessionClock,
  type WorkoutFormat,
} from '@kinexus/domain';

import { saveSessionClock, sessionClockFrom, type LiveSession } from '@/src/features/train/api';
import { TrainButton } from '@/src/features/train/ui';
import { colors, radius } from '@/src/features/shell/theme';

export type LiveTiming = Pick<LiveSession, 'startedAt' | 'clockStartedAt' | 'pausedAt' | 'pausedMs'>;

const IDLE: SessionClock = { startedAt: null, pausedAt: null, pausedMs: 0 };

/**
 * Session clock state for a live session. Persists start / pause / resume so the
 * time survives reloads; ticks once a second while running.
 */
export function useSessionClock(sessionId: string | null, timing: LiveTiming | null, format: WorkoutFormat) {
  const [clock, setClock] = useState<SessionClock>(IDLE);
  const [now, setNow] = useState(() => Date.now());
  const [countdown, setCountdown] = useState<number | null>(null);
  const clockRef = useRef(clock);
  clockRef.current = clock;

  useEffect(() => {
    setClock(timing ? sessionClockFrom(timing, format) : IDLE);
    setCountdown(null);
  }, [timing, format]);

  const running = clockRunning(clock);
  useEffect(() => {
    if (!running) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);

  const commit = useCallback(
    (next: SessionClock) => {
      if (next === clockRef.current) return;
      clockRef.current = next;
      setClock(next);
      setNow(Date.now());
      if (sessionId) void saveSessionClock(sessionId, next).catch(() => undefined);
    },
    [sessionId],
  );

  const start = useCallback(() => commit(startClock(clockRef.current, Date.now())), [commit]);
  const pause = useCallback(() => commit(pauseClock(clockRef.current, Date.now())), [commit]);
  const resume = useCallback(() => commit(resumeClock(clockRef.current, Date.now())), [commit]);

  /** 3-2-1 then start (For Time). */
  const startWithCountdown = useCallback(() => {
    if (clockRef.current.startedAt != null || countdown != null) return;
    setCountdown(3);
  }, [countdown]);

  useEffect(() => {
    if (countdown == null) return undefined;
    if (countdown === 0) {
      const timer = setTimeout(() => {
        setCountdown(null);
        start();
      }, 600);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => setCountdown((value) => (value == null ? null : value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown, start]);

  return {
    clock,
    started: clock.startedAt != null,
    running,
    paused: clock.startedAt != null && clock.pausedAt != null,
    elapsedSec: clockElapsedSec(clock, now),
    countdown,
    start,
    startWithCountdown,
    pause,
    resume,
    /** Read elapsed at this instant (not the last tick). */
    elapsedNow: () => clockElapsedSec(clockRef.current, Date.now()),
  };
}

export type SessionClockState = ReturnType<typeof useSessionClock>;

export function SessionClockBar({
  state,
  format,
  timeCapSec,
  round,
  rounds,
  bestSec,
}: {
  state: SessionClockState;
  format: WorkoutFormat;
  timeCapSec: number | null;
  round: number;
  rounds: number;
  bestSec: number | null;
}) {
  const forTime = format === 'for_time';
  const capLeft = timeCapSec != null ? Math.max(0, timeCapSec - state.elapsedSec) : null;

  if (forTime && !state.started) {
    return (
      <View style={[styles.bar, styles.forTime]}>
        <Text style={styles.kicker}>For Time</Text>
        {state.countdown != null ? (
          <Text style={styles.big} accessibilityLiveRegion="assertive">
            {state.countdown === 0 ? 'GO' : state.countdown}
          </Text>
        ) : (
          <>
            <Text style={styles.big}>0:00</Text>
            <Text style={styles.meta}>
              {[
                rounds > 1 ? `${rounds} rounds` : null,
                timeCapSec != null ? `Cap ${formatElapsed(timeCapSec)}` : null,
                bestSec != null ? `Best ${formatElapsed(bestSec)}` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Finish every exercise as fast as you can'}
            </Text>
            <TrainButton label="Start" fill onPress={state.startWithCountdown} />
          </>
        )}
      </View>
    );
  }

  if (forTime) {
    return (
      <View style={[styles.bar, styles.forTime]}>
        <View style={styles.forTimeTop}>
          <Text style={styles.kicker}>{rounds > 1 ? `Round ${round} of ${rounds}` : 'For Time'}</Text>
          {capLeft != null ? (
            <Text style={[styles.kicker, capLeft <= 60 && styles.warn]}>{formatElapsed(capLeft)} left</Text>
          ) : bestSec != null ? (
            <Text style={styles.kicker}>Best {formatElapsed(bestSec)}</Text>
          ) : null}
        </View>
        <Text style={[styles.big, state.paused && styles.dim]} accessibilityLabel={`Time ${formatElapsed(state.elapsedSec)}`}>
          {formatElapsed(state.elapsedSec)}
        </Text>
        <TrainButton
          label={state.paused ? 'Resume' : 'Pause'}
          tone="ghost"
          fill
          onPress={state.paused ? state.resume : state.pause}
        />
      </View>
    );
  }

  return (
    <View style={styles.bar}>
      <View style={styles.row}>
        <Text style={styles.label}>Time</Text>
        <Text style={[styles.small, state.paused && styles.dim]} accessibilityLabel={`Workout time ${formatElapsed(state.elapsedSec)}`}>
          {formatElapsed(state.elapsedSec)}
        </Text>
        {state.paused ? <Text style={styles.label}>Paused</Text> : null}
        <View style={styles.spacer} />
        {state.started ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={state.paused ? 'Resume workout timer' : 'Pause workout timer'}
            onPress={state.paused ? state.resume : state.pause}
            hitSlop={8}>
            <Text style={styles.action}>{state.paused ? 'Resume' : 'Pause'}</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Start workout timer" onPress={state.start} hitSlop={8}>
            <Text style={styles.action}>Start</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  forTime: { gap: 6, alignItems: 'stretch', paddingVertical: 12, borderColor: colors.accentMuted },
  forTimeTop: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  spacer: { flex: 1 },
  kicker: { color: colors.textMuted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  warn: { color: colors.warning },
  big: {
    color: colors.text,
    fontSize: 56,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  small: { color: colors.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dim: { color: colors.textMuted },
  meta: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  action: { color: colors.accent, fontWeight: '700', fontSize: 15 },
});
