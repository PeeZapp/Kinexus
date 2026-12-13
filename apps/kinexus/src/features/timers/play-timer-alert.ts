import { Platform, Vibration } from 'react-native';

import type { TimerAlertChannels } from '@/src/features/timers/timer-alert-prefs';
import { triggerTimerScreenFlash } from '@/src/features/timers/TimerFlashOverlay';

let audio: AudioContext | null = null;

function ensureAudio(): AudioContext | null {
  if (Platform.OS !== 'web') return null;
  try {
    const Ctx =
      (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
      (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audio = audio ?? new Ctx();
    return audio;
  } catch {
    return null;
  }
}

/** Call from a user gesture so browsers allow later beeps. */
export function primeTimerAudio() {
  const ctx = ensureAudio();
  if (ctx?.state === 'suspended') void ctx.resume();
}

function beep(high: boolean) {
  if (Platform.OS !== 'web') return;
  try {
    const ctx = ensureAudio();
    if (!ctx) return;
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
}

function vibrate(ms: number) {
  try {
    Vibration.vibrate(ms);
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore
    }
  }
}

export function playTimerAlert(
  channels: TimerAlertChannels,
  kind: 'tick' | 'done' = 'done',
  options?: { flash?: boolean },
) {
  const high = kind === 'done';
  if (channels.sound) beep(high);
  if (channels.haptic) vibrate(high ? 300 : 80);
  const shouldFlash = channels.flash && kind === 'done' && options?.flash !== false;
  if (shouldFlash) triggerTimerScreenFlash();
  return shouldFlash;
}
