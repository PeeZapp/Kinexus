import type { NutritionSharePrefs } from '@kinexus/domain';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { OptionTiles } from '@/src/features/household/option-tiles';
import { ErrorText } from '@/src/features/household/ui';
import {
  useNutritionPerson,
  useSaveSharePrefs,
  useSharePrefs,
} from '@/src/features/nutrition/use-nutrition';
import { colors, space } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';

const SHARE_TILES: { key: keyof NutritionSharePrefs; label: string }[] = [
  { key: 'shareFoodLog', label: 'Food log' },
  { key: 'shareGoals', label: 'Goals' },
  { key: 'shareSteps', label: 'Steps' },
  { key: 'shareWeight', label: 'Weight' },
  { key: 'shareHeight', label: 'Height' },
  { key: 'shareSleep', label: 'Sleep' },
  { key: 'shareMood', label: 'Mood' },
];

const EMPTY: NutritionSharePrefs = {
  shareFoodLog: false,
  shareGoals: false,
  shareSteps: false,
  shareWeight: false,
  shareHeight: false,
  shareSleep: false,
  shareMood: false,
};

export function NutritionSharePanel({ showTitle = true }: { showTitle?: boolean }) {
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const shareQuery = useSharePrefs();
  const saveShare = useSaveSharePrefs();
  const [share, setShare] = useState<NutritionSharePrefs>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const ready = Boolean(user?.id && activeHousehold?.id && person?.id);

  useEffect(() => {
    if (!shareQuery.data) return;
    setShare(shareQuery.data);
  }, [shareQuery.data]);

  async function onToggle(key: keyof NutritionSharePrefs) {
    const next = { ...share, [key]: !share[key] };
    setShare(next);
    setError(null);
    try {
      await saveShare.mutateAsync(next);
    } catch (err) {
      setShare(share);
      setError(err instanceof Error ? err.message : 'Could not update sharing');
    }
  }

  if (!ready) return null;

  return (
    <View style={styles.root}>
      {showTitle ? <Text style={styles.title}>Share with family</Text> : null}
      <OptionTiles
        rows={SHARE_TILES.map((item) => ({
          key: item.key,
          label: item.label,
          active: share[item.key],
          onPress: () => void onToggle(item.key),
        }))}
      />
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
