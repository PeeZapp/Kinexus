import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { colors } from '@/src/features/shell/theme';

const listeners = new Set<() => void>();

/** Brief full-screen pulse when a timer finishes with flash enabled. */
export function triggerTimerScreenFlash() {
  for (const listener of listeners) listener();
}

export function TimerFlashOverlay() {
  const opacity = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const run = () => {
      setVisible(true);
      opacity.setValue(0);
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.55, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.15, duration: 220, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 320, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) setVisible(false);
      });
    };
    listeners.add(run);
    return () => {
      listeners.delete(run);
    };
  }, [opacity]);

  if (!visible) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.flash, { opacity }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  flash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.warning,
  },
});
