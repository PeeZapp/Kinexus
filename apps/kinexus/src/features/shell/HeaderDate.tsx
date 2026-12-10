import { useEffect, useState } from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';

import { colors } from '@/src/features/shell/theme';

function formatHeaderDate(now: Date, compact: boolean): string {
  return now.toLocaleDateString(undefined, {
    weekday: compact ? 'short' : 'long',
    day: 'numeric',
    month: compact ? 'short' : 'long',
  });
}

function msUntilNextLocalMidnight(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1_000, next.getTime() - now.getTime());
}

export function useHeaderDate(compact = false): string {
  const [label, setLabel] = useState(() => formatHeaderDate(new Date(), compact));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      setLabel(formatHeaderDate(new Date(), compact));
      timer = setTimeout(refresh, msUntilNextLocalMidnight());
    };

    setLabel(formatHeaderDate(new Date(), compact));
    timer = setTimeout(refresh, msUntilNextLocalMidnight());
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [compact]);

  return label;
}

export function HeaderDate({
  compact = false,
  style,
}: {
  compact?: boolean;
  style?: TextStyle;
}) {
  const label = useHeaderDate(compact);
  return <Text style={[styles.date, compact && styles.dateCompact, style]}>{label}</Text>;
}

const styles = StyleSheet.create({
  date: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  dateCompact: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
});
