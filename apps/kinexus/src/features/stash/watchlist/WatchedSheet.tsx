import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  familyReviewAverage,
  mediaTypeLabel,
  normalizeWatchedPlacement,
  tmdbImageUrl,
  type WatchedContext,
  type WatchedVisibility,
  type WatchlistReview,
  type WatchlistSearchHit,
} from '@kinexus/domain';

import { Btn, Field } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import { colors, radius } from '@/src/features/shell/theme';

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function WatchedSheet({
  visible,
  hit,
  savedItemId,
  initialContext,
  initialVisibility,
  myReview,
  otherScores,
  onClose,
  onSave,
  onRemove,
  busy,
  error,
}: {
  visible: boolean;
  hit: WatchlistSearchHit | null;
  savedItemId: string | null;
  initialContext: WatchedContext;
  initialVisibility: WatchedVisibility;
  myReview: WatchlistReview | null;
  otherScores: readonly number[];
  onClose: () => void;
  onSave: (
    placement: { context: WatchedContext; visibility: WatchedVisibility },
    review: { score: number | null; body: string },
  ) => Promise<void>;
  onRemove: (itemId: string) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [context, setContext] = useState<WatchedContext>(initialContext);
  const [visibility, setVisibility] = useState<WatchedVisibility>(initialVisibility);
  const [score, setScore] = useState<number | null>(myReview?.score ?? null);
  const [body, setBody] = useState(myReview?.body ?? '');

  useEffect(() => {
    if (!visible) return;
    const next = normalizeWatchedPlacement({ context: initialContext, visibility: initialVisibility });
    setContext(next.context);
    setVisibility(next.visibility);
    setScore(myReview?.score ?? null);
    setBody(myReview?.body ?? '');
  }, [
    hit?.mediaType,
    hit?.tmdbId,
    initialContext,
    initialVisibility,
    myReview?.body,
    myReview?.score,
    myReview?.updatedAt,
    visible,
  ]);

  if (!hit) return null;
  const placement = normalizeWatchedPlacement({ context, visibility });
  const poster = tmdbImageUrl(hit.posterPath, 'w185');
  const previewScores = score == null ? otherScores : [...otherScores, score];
  const average = placement.context === 'family' ? familyReviewAverage(previewScores) : null;

  function pickContext(next: WatchedContext) {
    const normalized = normalizeWatchedPlacement({ context: next, visibility });
    setContext(normalized.context);
    setVisibility(normalized.visibility);
  }

  function pickVisibility(next: WatchedVisibility) {
    const normalized = normalizeWatchedPlacement({ context, visibility: next });
    setContext(normalized.context);
    setVisibility(normalized.visibility);
  }

  return (
    <Sheet visible={visible} title={savedItemId ? 'Watched' : 'Add to watched'} onClose={onClose}>
      <View style={styles.stack}>
        <View style={styles.hero}>
          {poster ? <Image source={{ uri: poster }} style={styles.poster} /> : <View style={styles.poster} />}
          <View style={styles.heroCopy}>
            <Text style={styles.title}>{hit.title}</Text>
            <Text style={styles.hint}>
              {hit.year ? `${hit.year} · ` : ''}
              {mediaTypeLabel(hit.mediaType)}
            </Text>
          </View>
        </View>

        <Text style={styles.label}>With whom</Text>
        <View style={styles.choices}>
          <Choice title="Alone" active={placement.context === 'alone'} onPress={() => pickContext('alone')} />
          <Choice
            title="With family"
            active={placement.context === 'family'}
            onPress={() => pickContext('family')}
          />
        </View>
        {average != null ? <Text style={styles.average}>Family score {average}</Text> : null}

        <Text style={styles.label}>Visibility</Text>
        <View style={styles.choices}>
          <Choice
            title="Only me"
            active={placement.visibility === 'only_me'}
            onPress={() => pickVisibility('only_me')}
            disabled={placement.context === 'family'}
          />
          <Choice
            title="Family"
            active={placement.visibility === 'family'}
            onPress={() => pickVisibility('family')}
          />
          <Choice
            title="Profile"
            active={placement.visibility === 'public'}
            onPress={() => pickVisibility('public')}
          />
        </View>

        <Text style={styles.label}>Review · optional</Text>
        <View style={styles.scores}>
          {SCORES.map((value) => {
            const on = score === value;
            return (
              <Pressable
                key={value}
                onPress={() => setScore((current) => (current === value ? null : value))}
                style={[styles.score, on && styles.scoreOn]}>
                <Text style={[styles.scoreText, on && styles.scoreTextOn]}>{value}</Text>
              </Pressable>
            );
          })}
        </View>
        <Field
          label="Note"
          value={body}
          onChangeText={setBody}
          placeholder="What did you think?"
          multiline
          autoCapitalize="sentences"
          autoCorrect
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <View style={styles.action}>
            <Btn label="Cancel" variant="secondary" onPress={onClose} disabled={busy} />
          </View>
          <View style={styles.action}>
            <Btn
              label={savedItemId ? 'Save' : 'Add to watched'}
              onPress={() =>
                void onSave(
                  { context: placement.context, visibility: placement.visibility },
                  { score, body },
                )
              }
              busy={busy}
              disabled={busy}
            />
          </View>
        </View>
        {savedItemId ? (
          <Btn label="Remove from watched" variant="ghost" onPress={() => void onRemove(savedItemId)} disabled={busy} />
        ) : null}
      </View>
    </Sheet>
  );
}

function Choice({
  title,
  active,
  onPress,
  disabled,
}: {
  title: string;
  active: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.choice, active && styles.choiceOn, disabled && styles.choiceDisabled]}>
      <Text style={[styles.choiceTitle, active && styles.choiceTitleOn, disabled && styles.choiceTitleDisabled]}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12, paddingBottom: 8 },
  hero: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  poster: { width: 54, height: 80, borderRadius: radius.sm, backgroundColor: colors.bgHover },
  heroCopy: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  choiceOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  choiceDisabled: { opacity: 0.45 },
  choiceTitle: { color: colors.text, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  choiceTitleOn: { color: colors.accent },
  choiceTitleDisabled: { color: colors.textMuted },
  average: { color: colors.text, fontSize: 15, fontWeight: '800' },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  score: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  scoreText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  scoreTextOn: { color: colors.bg },
  error: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});
