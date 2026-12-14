import { type Href } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { BackLink, Card } from '@/src/features/household/ui';
import { NutritionSharePanel } from '@/src/features/nutrition/NutritionSharePanel';
import { useNutritionPerson } from '@/src/features/nutrition/use-nutrition';
import { colors, space } from '@/src/features/shell/theme';
import { JournalPinSettings } from '@/src/features/today/JournalPinSettings';
import { useHousehold } from '@/src/lib/household';
import { useBackLink } from '@/src/lib/navigation';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export function PrivacySettingsScreen() {
  const back = useBackLink('/settings/preferences' as Href, 'Preferences');
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const { isModuleEnabled } = useModulePrefs();
  const showNutrition =
    Boolean(activeHousehold) && Boolean(person?.id) && isModuleEnabled('nutrition');

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <BackLink label={back.label} onPress={back.onPress} />
      <Text style={styles.title}>Privacy</Text>

      {showNutrition ? (
        <Card>
          <NutritionSharePanel />
        </Card>
      ) : null}

      <Card>
        <JournalPinSettings />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
});
