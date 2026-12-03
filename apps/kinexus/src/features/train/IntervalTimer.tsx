import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  intervalPosition,
  pauseIntervalRun,
  resumeIntervalRun,
  skipIntervalPhase,
  type IntervalPhase,
  type IntervalRun,
} from '@kinexus/domain';

import { useWakeLock } from '@/src/features/cook/use-wake-lock';
import { clock } from '@/src/features/train/format';
import { colors, radius, space } from '@/src/features/shell/theme';

export type IntervalJob = {
  id: string;
  run: IntervalRun;
  label: string;
  /** Sets to tick, in order, as each work period ends. */
  setIds: string[];
  /** 1-based rep number of the first set in this run (for "Rep 3 / 8"). */
  firstRep: number;
  totalReps: number;
  minimized: boolean;
};

const PHASE_BG: Record<IntervalPhase, string> = { work: '#15803D', rest: '#1D4ED8' };
const PHASE_SOFT: Record<IntervalPhase, string> = {
  work: 'rgba(34, 197, 94, 0.16)',
  rest: 'rgba(59, 130, 246, 0.16)',
};
const PHASE_LABEL: Record<IntervalPhase, string> = { work: 'Work', rest: 'Rest' };

let audio: AudioContext | null = null;

function beep(high: boolean) {
  if (Platform.OS !== 'web') {
    Vibration.vibrate(high ? 300 : 80);
    return;
  }
  try {
    const Ctx =
      (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
      (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio = audio ?? new Ctx();
    const ctx = audio;
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = high ? 880 : 520;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (high ? 0.45 : 0.15));
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (high ? 0.45 : 0.15));
  } catch {
    // Sound is best-effort.
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(high ? 300 : 80);
    } catch {
      // ignore
    }
  }
}

/** Call once from a user tap so browsers allow later beeps. */
export function primeIntervalAudio() {
  if (Platform.OS !== 'web') return;
  try {
    const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctx) return;
    audio = audio ?? new Ctx();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    // ignore
  }
}

export function IntervalTimer({
  job,
  onChange,
  onWorkDone,
  onFinish,
  onStop,
}: {
  job: IntervalJob;
  onChange: (job: IntervalJob) => void;
  /** Fires once per finished work period with the set to tick. */
  onWorkDone: (setId: string) => void;
  onFinish: () => void;
  onStop: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  const paused = job.run.pausedAt != null;
  const position = intervalPosition(job.run, now);
  const ticked = useRef(0);
  const lastCue = useRef<string>('');
  const finished = useRef(false);

  useWakeLock(!paused, 'kinexus-interval');

  useEffect(() => {
    if (paused) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [paused]);

  // Tick sets as work periods finish (also catches up after the tab was backgrounded).
  useEffect(() => {
    while (ticked.current < position.completedWork && ticked.current < job.setIds.length) {
      const id = job.setIds[ticked.current];
      ticked.current += 1;
      if (id) onWorkDone(id);
    }
  }, [job.setIds, onWorkDone, position.completedWork]);

  // Sounds: 3-2-1 countdown, then a long tone on each phase change.
  useEffect(() => {
    if (paused) return;
    const key = `${position.round}-${position.phase}-${position.remainingSec}`;
    if (key === lastCue.current) return;
    const previous = lastCue.current;
    lastCue.current = key;
    if (!previous) return;
    if (position.done) return;
    const [prevRound, prevPhase] = previous.split('-');
    if (prevRound !== String(position.round) || prevPhase !== position.phase) {
      beep(true);
    } else if (position.remainingSec <= 3 && position.remainingSec > 0) {
      beep(false);
    }
  }, [paused, position.done, position.phase, position.remainingSec, position.round]);

  useEffect(() => {
    if (!position.done || finished.current) return;
    finished.current = true;
    beep(true);
    onFinish();
  }, [onFinish, position.done]);

  const rep = Math.min(job.totalReps, job.firstRep + position.round);
  const phaseBg = PHASE_BG[position.phase];
  const progress = position.phaseSec > 0 ? 1 - position.remainingSec / position.phaseSec : 1;

  function togglePause() {
    const at = Date.now();
    setNow(at);
    onChange({ ...job, run: paused ? resumeIntervalRun(job.run, at) : pauseIntervalRun(job.run, at) });
  }

  function skip() {
    const at = Date.now();
    setNow(at);
    onChange({ ...job, run: skipIntervalPhase(job.run, at) });
  }

  const status = `${PHASE_LABEL[position.phase]} · Rep ${rep} / ${job.totalReps}`;

  if (job.minimized) {
    return (
      <View style={styles.barWrap}>
        <View style={[styles.bar, { backgroundColor: PHASE_SOFT[position.phase], borderColor: phaseBg }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${status}, ${clock(position.remainingSec)} left. Expand timer`}
            onPress={() => onChange({ ...job, minimized: false })}
            style={({ pressed }) => [styles.barCopy, pressed && styles.pressed]}>
            <Text style={styles.barTime}>{clock(position.remainingSec)}</Text>
            <Text style={styles.barLabel} numberOfLines={1}>
              {paused ? 'Paused · ' : ''}
              {status}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={togglePause} hitSlop={8}>
            <Text style={styles.barAction}>{paused ? 'Resume' : 'Pause'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => onChange({ ...job, minimized: false })} hitSlop={8}>
            <Text style={styles.barAction}>Expand</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <Modal visible animationType="fade" onRequestClose={() => onChange({ ...job, minimized: true })}>
      <View
        style={[
          styles.full,
          { backgroundColor: phaseBg, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md },
        ]}>
        <View style={styles.top}>
          <Text style={styles.exercise} numberOfLines={2}>
            {job.label}
          </Text>
          <Text style={styles.rep}>
            Rep {rep} / {job.totalReps}
          </Text>
        </View>
        <View style={styles.center}>
          <Text style={styles.phase}>{paused ? 'Paused' : PHASE_LABEL[position.phase]}</Text>
          <Text style={styles.time} accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1}>
            {clock(position.remainingSec)}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(0, Math.min(1, progress)) * 100}%` }]} />
          </View>
          <Text style={styles.hint}>
            {job.run.workSec}s on · {job.run.restSec}s off
          </Text>
        </View>
        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            onPress={togglePause}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
            <Text style={[styles.primaryLabel, { color: phaseBg }]}>{paused ? 'Resume' : 'Pause'}</Text>
          </Pressable>
          <View style={styles.row}>
            <ControlButton label="Skip" onPress={skip} />
            <ControlButton label="Minimise" onPress={() => onChange({ ...job, minimized: true })} />
            <ControlButton label="Stop" onPress={onStop} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ControlButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
      <Text style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'space-between' },
  top: { alignItems: 'center', gap: 4 },
  exercise: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  rep: { color: 'rgba(255,255,255,0.85)', fontSize: 16, fontWeight: '700' },
  center: { alignItems: 'center', gap: space.sm },
  phase: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: 2, textTransform: 'uppercase' },
  time: {
    color: '#FFFFFF',
    fontSize: 140,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    alignSelf: 'stretch',
  },
  track: {
    alignSelf: 'stretch',
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: '#FFFFFF' },
  hint: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontWeight: '700' },
  controls: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  primary: {
    minHeight: 64,
    borderRadius: radius.lg,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: { fontSize: 22, fontWeight: '900' },
  secondary: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  pressed: { opacity: 0.8 },
  barWrap: { paddingHorizontal: space.md, paddingTop: space.sm },
  bar: {
    minHeight: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  barCopy: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  barTime: { color: colors.text, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  barLabel: { flex: 1, minWidth: 0, color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  barAction: { color: colors.accent, fontSize: 13, fontWeight: '800' },
});
