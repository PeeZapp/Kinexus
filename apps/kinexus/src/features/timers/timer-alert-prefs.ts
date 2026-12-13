import AsyncStorage from '@react-native-async-storage/async-storage';

export type TimerAlertSection = 'meals' | 'train';

export type TimerAlertChannels = {
  flash: boolean;
  sound: boolean;
  haptic: boolean;
};

export type TimerAlertPrefs = Record<TimerAlertSection, TimerAlertChannels>;

export const DEFAULT_TIMER_ALERT_PREFS: TimerAlertPrefs = {
  meals: { flash: true, sound: true, haptic: true },
  train: { flash: false, sound: true, haptic: true },
};

function storageKey(userId: string) {
  return `kinexus.timerAlertPrefs.${userId}`;
}

function channelsFrom(value: unknown, fallback: TimerAlertChannels): TimerAlertChannels {
  if (!value || typeof value !== 'object') return fallback;
  const row = value as Record<string, unknown>;
  return {
    flash: typeof row.flash === 'boolean' ? row.flash : fallback.flash,
    sound: typeof row.sound === 'boolean' ? row.sound : fallback.sound,
    haptic: typeof row.haptic === 'boolean' ? row.haptic : fallback.haptic,
  };
}

export function sanitizeTimerAlertPrefs(value: unknown): TimerAlertPrefs {
  if (!value || typeof value !== 'object') return { ...DEFAULT_TIMER_ALERT_PREFS, meals: { ...DEFAULT_TIMER_ALERT_PREFS.meals }, train: { ...DEFAULT_TIMER_ALERT_PREFS.train } };
  const row = value as Record<string, unknown>;
  return {
    meals: channelsFrom(row.meals, DEFAULT_TIMER_ALERT_PREFS.meals),
    train: channelsFrom(row.train, DEFAULT_TIMER_ALERT_PREFS.train),
  };
}

export async function loadTimerAlertPrefs(userId: string): Promise<TimerAlertPrefs> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return sanitizeTimerAlertPrefs(null);
    return sanitizeTimerAlertPrefs(JSON.parse(raw));
  } catch {
    return sanitizeTimerAlertPrefs(null);
  }
}

export async function saveTimerAlertPrefs(userId: string, prefs: TimerAlertPrefs): Promise<TimerAlertPrefs> {
  const next = sanitizeTimerAlertPrefs(prefs);
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next));
  return next;
}
