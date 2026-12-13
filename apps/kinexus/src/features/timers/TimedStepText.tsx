import { useMemo } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { findStepDurations, type StepDurationMatch } from '@kinexus/domain';

import { colors } from '@/src/features/shell/theme';

type Segment =
  | { type: 'text'; value: string }
  | { type: 'duration'; value: string; match: StepDurationMatch };

function segmentsFor(text: string): Segment[] {
  const matches = findStepDurations(text);
  if (matches.length === 0) return [{ type: 'text', value: text }];
  const parts: Segment[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start > cursor) {
      parts.push({ type: 'text', value: text.slice(cursor, match.start) });
    }
    parts.push({ type: 'duration', value: match.text, match });
    cursor = match.end;
  }
  if (cursor < text.length) parts.push({ type: 'text', value: text.slice(cursor) });
  return parts;
}

export function TimedStepText({
  text,
  style,
  onDurationPress,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  onDurationPress: (match: StepDurationMatch) => void;
}) {
  const segments = useMemo(() => segmentsFor(text), [text]);

  return (
    <Text style={style}>
      {segments.map((segment, index) => {
        if (segment.type === 'text') {
          return (
            <Text key={`t-${index}`} style={style}>
              {segment.value}
            </Text>
          );
        }
        return (
          <Text
            key={`d-${index}`}
            accessibilityRole="link"
            accessibilityLabel={`Start ${segment.value} timer`}
            onPress={() => onDurationPress(segment.match)}
            style={[style, styles.duration]}>
            {segment.value}
          </Text>
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  duration: {
    color: colors.accent,
    fontWeight: '800',
    textDecorationLine: 'underline',
    textDecorationColor: colors.accentMuted,
  },
});
