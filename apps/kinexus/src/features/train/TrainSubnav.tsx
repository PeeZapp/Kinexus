import { usePathname } from 'expo-router';
import { mondayWeekStart } from '@kinexus/domain';

import { WeekSwitcher } from '@/src/features/meals/plan/PlanShared';
import { toSubnavTabs } from '@/src/features/shell/module-pages';
import { SubnavTabs } from '@/src/features/shell/SubnavTabs';
import { useTrainWeek } from '@/src/features/train/TrainWeekContext';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export function TrainSubnav() {
  const pathname = usePathname();
  const { weekStart, setWeek, shiftWeek } = useTrainWeek();
  const { pagePrefs } = useModulePrefs();
  const showWeek = pathname === '/train' || pathname.startsWith('/train/plan');
  const tabs = toSubnavTabs('train', pagePrefs);

  return (
    <SubnavTabs
      title="Train"
      tabs={tabs}
      accessory={
        showWeek ? (
          <WeekSwitcher
            compact
            weekStart={weekStart}
            onPrev={() => shiftWeek(-1)}
            onNext={() => shiftWeek(1)}
            onJumpCurrent={() => setWeek(mondayWeekStart())}
          />
        ) : null
      }
    />
  );
}
