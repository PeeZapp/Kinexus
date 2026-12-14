import { useRouter, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Btn, Card } from '@/src/features/household/ui';
import { canManageMealPlan } from '@/src/features/meals/picker-access';
import { colors, space } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export type SettingsLink = { key: string; title: string; label: string; href: Href; meta?: string };

function LinkCard({ title, label, href }: SettingsLink) {
  const router = useRouter();
  return (
    <Card>
      <Text style={styles.heading}>{title}</Text>
      <Btn label={label} onPress={() => router.push(href)} />
    </Card>
  );
}

/** Several settings links in one card (desktop paired layout). */
export function LinkRowsCard({ links }: { links: SettingsLink[] }) {
  const router = useRouter();
  return (
    <Card style={styles.rowsCard}>
      {links.map((link, index) => (
        <View
          key={link.key}
          style={[
            styles.row,
            index === 0 ? styles.rowFirst : styles.rowDivider,
            index === links.length - 1 && styles.rowLast,
          ]}>
          <Text style={styles.heading}>{link.title}</Text>
          {link.meta ? <Text style={styles.meta}>{link.meta}</Text> : null}
          <Btn label={link.label} onPress={() => router.push(link.href)} />
        </View>
      ))}
    </Card>
  );
}

export function usePreferenceLinks(): SettingsLink[] {
  const { activeHousehold, role } = useHousehold();
  const { isModuleEnabled } = useModulePrefs();
  const showMeals = Boolean(activeHousehold) && canManageMealPlan(role) && isModuleEnabled('meals');
  const showTrain = isModuleEnabled('train');

  const links: SettingsLink[] = [
    { key: 'privacy', title: 'Privacy', label: 'Manage', href: '/settings/privacy' as Href },
  ];
  if (showMeals) {
    links.push({ key: 'meals', title: 'Meals setup', label: 'Open setup', href: '/meals/food' as Href });
  }
  if (showTrain) {
    links.push({
      key: 'train',
      title: 'Train settings',
      label: 'Open settings',
      href: '/train/settings' as Href,
    });
  }
  return links;
}

export function PreferencesFeatureLinks() {
  const links = usePreferenceLinks();
  return (
    <View style={styles.root}>
      {links.map((link) => (
        <LinkCard {...link} key={link.key} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 8 },
  meta: { color: colors.textMuted, fontSize: 13, fontWeight: '600', marginBottom: 8 },
  rowsCard: { gap: 0 },
  row: { paddingVertical: 12 },
  rowFirst: { paddingTop: 0 },
  rowLast: { paddingBottom: 0 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
});
