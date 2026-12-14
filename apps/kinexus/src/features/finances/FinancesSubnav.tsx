import { toSubnavTabs } from '@/src/features/shell/module-pages';
import { SubnavTabs } from '@/src/features/shell/SubnavTabs';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export function FinancesSubnav() {
  const { pagePrefs } = useModulePrefs();
  return <SubnavTabs title="Money" tabs={toSubnavTabs('finances', pagePrefs)} />;
}
