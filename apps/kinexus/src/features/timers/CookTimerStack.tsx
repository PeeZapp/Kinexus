import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCookTimers, type CookTimer } from '@/src/features/timers/cook-timer-context';
import { clock } from '@/src/features/train/format';
import { colors, radius, space } from '@/src/features/shell/theme';

function TimerRibbon({
  timer,
  remainingSec,
  onPause,
  onResume,
  onDone,
}: {
  timer: CookTimer;
  remainingSec: number;
  onPause: () => void;
  onResume: () => void;
  onDone: () => void;
}) {
  const pulse = useRef(new Animated.Value(1)).current;
  const [flashOn, setFlashOn] = useState(false);

  useEffect(() => {
    if (!timer.flashing) {
      pulse.setValue(1);
      setFlashOn(false);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 450, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 450, useNativeDriver: true }),
      ]),
    );
    loop.start();
    const flip = setInterval(() => setFlashOn((v) => !v), 450);
    return () => {
      loop.stop();
      clearInterval(flip);
    };
  }, [pulse, timer.flashing]);

  const paused = !timer.done && timer.endsAt == null;
  const time = timer.done ? 'Done' : clock(remainingSec);
  const danger = timer.done || timer.flashing;

  return (
    <Animated.View style={{ opacity: timer.flashing ? pulse : 1 }}>
      <View
        style={[
          styles.ribbon,
          danger && styles.ribbonDone,
          flashOn && styles.ribbonFlash,
          paused && styles.ribbonPaused,
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            timer.done
              ? `${timer.label} timer finished, dismiss`
              : paused
                ? `${timer.label} paused at ${time}, resume`
                : `${timer.label} ${time}, pause`
          }
          onPress={() => {
            if (timer.done || timer.flashing) {
              onDone();
              return;
            }
            if (paused) onResume();
            else onPause();
          }}
          style={({ pressed }) => [styles.copy, pressed && styles.pressed]}>
          <Text style={[styles.time, danger && styles.timeDone]} numberOfLines={1}>
            {time}
          </Text>
          <Text style={[styles.label, danger && styles.labelDone]} numberOfLines={1}>
            {timer.label}
          </Text>
        </Pressable>
        <View style={styles.actions}>
          {timer.done || timer.flashing ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss timer"
              onPress={onDone}
              hitSlop={8}
              style={({ pressed }) => pressed && styles.pressed}>
              <Text style={styles.actionDanger}>Done</Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={paused ? 'Resume timer' : 'Pause timer'}
                onPress={paused ? onResume : onPause}
                hitSlop={8}
                style={({ pressed }) => pressed && styles.pressed}>
                <Text style={styles.action}>{paused ? 'Resume' : 'Pause'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel timer"
                onPress={onDone}
                hitSlop={8}
                style={({ pressed }) => pressed && styles.pressed}>
                <Text style={styles.actionDanger}>Cancel</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

export function CookTimerStack({ safeTop = false }: { safeTop?: boolean }) {
  const insets = useSafeAreaInsets();
  const { timers, remainingById, pause, resume, dismiss, acknowledge } = useCookTimers();
  if (timers.length === 0) return null;

  return (
    <View
      style={[styles.wrap, safeTop ? { paddingTop: Math.max(insets.top, space.sm) } : null]}
      pointerEvents="box-none">
      {timers.map((timer) => (
        <TimerRibbon
          key={timer.id}
          timer={timer}
          remainingSec={remainingById[timer.id] ?? 0}
          onPause={() => pause(timer.id)}
          onResume={() => resume(timer.id)}
          onDone={() => {
            acknowledge(timer.id);
            dismiss(timer.id);
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    gap: 8,
  },
  ribbon: {
    minHeight: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  ribbonPaused: {
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  ribbonDone: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerBg,
  },
  ribbonFlash: {
    borderColor: colors.warning,
    backgroundColor: colors.warningBg,
  },
  pressed: { opacity: 0.9 },
  copy: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  time: { color: colors.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  timeDone: { color: colors.danger },
  label: { flex: 1, minWidth: 0, color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  labelDone: { color: colors.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14, flexShrink: 0 },
  action: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  actionDanger: { color: colors.danger, fontSize: 13, fontWeight: '800' },
});
