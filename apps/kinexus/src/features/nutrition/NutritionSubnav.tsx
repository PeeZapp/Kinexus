import { toSubnavTabs } from '@/src/features/shell/module-pages';
import { SubnavTabs } from '@/src/features/shell/SubnavTabs';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export function NutritionSubnav() {
  const { pagePrefs } = useModulePrefs();
  return <SubnavTabs tabs={toSubnavTabs('nutrition', pagePrefs)} title="Nutrition" />;
}
