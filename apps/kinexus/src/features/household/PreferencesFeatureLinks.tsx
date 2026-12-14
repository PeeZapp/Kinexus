import { useRouter, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Btn, Card } from '@/src/features/household/ui';
import { canManageMealPlan } from '@/src/features/meals/picker-access';
import { colors, space } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

function LinkCard({ title, label, href }: { title: string; label: string; href: Href }) {
  const router = useRouter();
  return (
    <Card>
      <Text style={styles.heading}>{title}</Text>
      <Btn label={label} onPress={() => router.push(href)} />
    </Card>
  );
}

export function PreferencesFeatureLinks() {
  const { activeHousehold, role } = useHousehold();
  const { isModuleEnabled } = useModulePrefs();
  const showMeals = Boolean(activeHousehold) && canManageMealPlan(role) && isModuleEnabled('meals');
  const showTrain = isModuleEnabled('train');

  return (
    <View style={styles.root}>
      <LinkCard title="Privacy" label="Manage" href={'/settings/privacy' as Href} />
      {showMeals ? (
        <LinkCard title="Meals setup" label="Open setup" href={'/meals/food' as Href} />
      ) : null}
      {showTrain ? (
        <LinkCard title="Train settings" label="Open settings" href={'/train/settings' as Href} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 8 },
});
