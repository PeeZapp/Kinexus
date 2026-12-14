import type { HouseholdRole } from '@kinexus/domain';

import type { NavPrimaryModuleKey } from '@/src/features/shell/modules';

export type SectionKey =
  | 'welcome'
  | 'modules'
  | 'ai'
  | 'meals'
  | 'recipes'
  | 'train'
  | 'nutrition'
  | 'money'
  | 'lists'
  | 'calendar'
  | 'alerts'
  | 'household';

export type SectionDef = {
  key: SectionKey;
  title: string;
  icon: string;
  /** Only shown when this module is enabled. */
  module?: NavPrimaryModuleKey;
  /** Household-wide setup: owners and admins only. Joining members skip it. */
  shared?: boolean;
  /** Needs an active household to make sense. */
  needsHousehold?: boolean;
};

export const SECTIONS: readonly SectionDef[] = [
  { key: 'welcome', title: 'You', icon: '👋' },
  { key: 'modules', title: 'Modules', icon: '🧩' },
  { key: 'ai', title: 'Connect your AI', icon: '✨' },
  { key: 'meals', title: 'Food', icon: '🍽️', module: 'meals', shared: true, needsHousehold: true },
  { key: 'recipes', title: 'Recipes', icon: '📖', module: 'meals', shared: true, needsHousehold: true },
  { key: 'train', title: 'Training', icon: '🏋️', module: 'train', needsHousehold: true },
  { key: 'nutrition', title: 'Nutrition', icon: '🥗', module: 'nutrition', needsHousehold: true },
  { key: 'money', title: 'Money', icon: '💰', module: 'finances', shared: true, needsHousehold: true },
  { key: 'lists', title: 'Lists', icon: '📋', module: 'lists', needsHousehold: true },
  { key: 'calendar', title: 'Calendar', icon: '📅', module: 'calendar', needsHousehold: true },
  { key: 'alerts', title: 'Alerts', icon: '🔔', needsHousehold: true },
  { key: 'household', title: 'Household', icon: '🏠', shared: true, needsHousehold: true },
];

export function canDoSharedSetup(role: HouseholdRole | null): boolean {
  return role === 'owner' || role === 'admin';
}

export function sectionsFor(opts: {
  role: HouseholdRole | null;
  enabledKeys: readonly NavPrimaryModuleKey[];
  hasHousehold: boolean;
}): SectionDef[] {
  const enabled = new Set(opts.enabledKeys);
  const shared = canDoSharedSetup(opts.role);
  return SECTIONS.filter((section) => {
    if (section.needsHousehold && !opts.hasHousehold) return false;
    if (section.shared && !shared) return false;
    if (section.module && !enabled.has(section.module)) return false;
    return true;
  });
}

export function isSectionKey(value: unknown): value is SectionKey {
  return typeof value === 'string' && SECTIONS.some((section) => section.key === value);
}
