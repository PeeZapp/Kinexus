import type { Href } from 'expo-router';

import type { ModuleKey, NavPrimaryModuleKey } from '@/src/features/shell/modules';
import type { SubnavTab } from '@/src/features/shell/SubnavTabs';

/** Modules that expose a multi-page subnav (Today / Calendar have none). */
export type PagedModuleKey = Extract<NavPrimaryModuleKey, 'meals' | 'lists' | 'finances' | 'nutrition' | 'train'>;

export type ModulePageDef = {
  key: string;
  label: string;
  href: Href;
  match: (path: string) => boolean;
  managersOnly?: boolean;
};

export const MODULE_PAGES: Record<PagedModuleKey, readonly ModulePageDef[]> = {
  meals: [
    { key: 'plan', label: 'Plan', href: '/meals' as Href, match: (p) => p === '/meals' },
    {
      key: 'generate',
      label: 'Generate',
      href: '/meals/generate' as Href,
      match: (p) => p.startsWith('/meals/generate'),
      managersOnly: true,
    },
    {
      key: 'shopping',
      label: 'Shopping',
      href: '/meals/shopping' as Href,
      match: (p) => p.startsWith('/meals/shopping'),
    },
    {
      key: 'pantry',
      label: 'Pantry',
      href: '/meals/pantry' as Href,
      match: (p) => p.startsWith('/meals/pantry'),
    },
    {
      key: 'setup',
      label: 'Setup',
      href: '/meals/food' as Href,
      match: (p) => p.startsWith('/meals/food'),
      managersOnly: true,
    },
    {
      key: 'recipes',
      label: 'Recipes',
      href: '/meals/recipes' as Href,
      match: (p) => p.startsWith('/meals/recipes') && !p.startsWith('/meals/recipes/import'),
    },
    {
      key: 'import',
      label: 'Import',
      href: '/meals/recipes/import' as Href,
      match: (p) => p.startsWith('/meals/recipes/import'),
    },
  ],
  lists: [
    { key: 'lists', label: 'Lists', href: '/lists' as Href, match: (p) => p === '/lists' },
    {
      key: 'wishlists',
      label: 'Wishlists',
      href: '/lists/wishlists' as Href,
      match: (p) => p.startsWith('/lists/wishlists'),
    },
    {
      key: 'watchlist',
      label: 'Watchlist',
      href: '/lists/watchlist' as Href,
      match: (p) => p.startsWith('/lists/watchlist'),
    },
    {
      key: 'readlist',
      label: 'Readlist',
      href: '/lists/readlist' as Href,
      match: (p) => p.startsWith('/lists/readlist'),
    },
    {
      key: 'saves',
      label: 'Saves',
      href: '/lists/saves' as Href,
      match: (p) => p.startsWith('/lists/saves'),
    },
    {
      key: 'reader',
      label: 'Reader',
      href: '/lists/reader' as Href,
      match: (p) => p.startsWith('/lists/reader'),
    },
  ],
  finances: [
    {
      key: 'budget',
      label: 'Budget',
      href: '/finances' as Href,
      match: (p) => p === '/finances' || p.startsWith('/finances/budget'),
    },
    {
      key: 'dashboard',
      label: 'Dashboard',
      href: '/finances/dashboard' as Href,
      match: (p) => p.startsWith('/finances/dashboard'),
    },
    {
      key: 'assets',
      label: 'Assets',
      href: '/finances/assets' as Href,
      match: (p) => p.startsWith('/finances/assets'),
    },
    {
      key: 'shares',
      label: 'Shares',
      href: '/finances/shares' as Href,
      match: (p) => p.startsWith('/finances/shares'),
    },
    {
      key: 'invest',
      label: 'Watchlist',
      href: '/finances/invest' as Href,
      match: (p) => p.startsWith('/finances/invest'),
    },
    {
      key: 'journal',
      label: 'Journal',
      href: '/finances/journal' as Href,
      match: (p) => p.startsWith('/finances/journal'),
    },
    {
      key: 'crypto',
      label: 'Crypto',
      href: '/finances/crypto' as Href,
      match: (p) => p.startsWith('/finances/crypto'),
    },
    {
      key: 'metals',
      label: 'Metals',
      href: '/finances/metals' as Href,
      match: (p) => p.startsWith('/finances/metals'),
    },
    {
      key: 'collectibles',
      label: 'Collectibles',
      href: '/finances/collectibles' as Href,
      match: (p) => p.startsWith('/finances/collectibles'),
    },
  ],
  nutrition: [
    {
      key: 'dashboard',
      label: 'Dashboard',
      href: '/nutrition' as Href,
      match: (p) => p === '/nutrition' || p.startsWith('/nutrition/dashboard'),
    },
    {
      key: 'log',
      label: 'Log',
      href: '/nutrition/log' as Href,
      match: (p) => p.startsWith('/nutrition/log'),
    },
    {
      key: 'wellbeing',
      label: 'Wellbeing',
      href: '/nutrition/wellbeing' as Href,
      match: (p) => p.startsWith('/nutrition/wellbeing'),
    },
    {
      key: 'goals',
      label: 'Goals',
      href: '/nutrition/goals' as Href,
      match: (p) => p.startsWith('/nutrition/goals'),
    },
  ],
  train: [
    {
      key: 'plan',
      label: 'Plan',
      href: '/train' as Href,
      match: (p) => p === '/train' || p.startsWith('/train/plan'),
    },
    {
      key: 'workouts',
      label: 'Workouts',
      href: '/train/workouts' as Href,
      match: (p) =>
        p === '/train/workouts' ||
        (/^\/train\/[^/]+$/.test(p) &&
          !p.startsWith('/train/remix') &&
          !p.startsWith('/train/library') &&
          !p.startsWith('/train/history') &&
          !p.startsWith('/train/buddies') &&
          !p.startsWith('/train/group') &&
          !p.startsWith('/train/plan') &&
          !p.startsWith('/train/family') &&
          !p.startsWith('/train/settings') &&
          !p.startsWith('/train/session') &&
          !p.startsWith('/train/workouts')),
    },
    {
      key: 'history',
      label: 'History',
      href: '/train/history' as Href,
      match: (p) => p.startsWith('/train/history') || p.startsWith('/train/session'),
    },
    {
      key: 'remix',
      label: 'Remix',
      href: '/train/remix' as Href,
      match: (p) => p.startsWith('/train/remix'),
    },
    {
      key: 'library',
      label: 'Exercises',
      href: '/train/library' as Href,
      match: (p) => p.startsWith('/train/library'),
    },
    {
      key: 'buddies',
      label: 'Buddies',
      href: '/train/buddies' as Href,
      match: (p) => p.startsWith('/train/buddies'),
    },
    {
      key: 'group',
      label: 'Group session',
      href: '/train/group' as Href,
      match: (p) => p.startsWith('/train/group'),
    },
    {
      key: 'settings',
      label: 'Settings',
      href: '/train/settings' as Href,
      match: (p) => p.startsWith('/train/settings'),
    },
  ],
};

export function isPagedModuleKey(value: string): value is PagedModuleKey {
  return value in MODULE_PAGES;
}

export function pagesForModule(moduleKey: PagedModuleKey): readonly ModulePageDef[] {
  return MODULE_PAGES[moduleKey];
}

export function defaultPageKeys(moduleKey: PagedModuleKey): string[] {
  return MODULE_PAGES[moduleKey].map((page) => page.key);
}

export type ModulePagePrefs = Partial<Record<PagedModuleKey, string[]>>;

export function normalizePageKeys(
  moduleKey: PagedModuleKey,
  raw: readonly string[] | null | undefined,
): string[] {
  const allowed = new Set(defaultPageKeys(moduleKey));
  const fromPrefs = (raw ?? [])
    .filter((key) => allowed.has(key))
    .filter((key, index, list) => list.indexOf(key) === index);
  if (fromPrefs.length > 0) {
    // New Dashboard home: keep it visible for existing nutrition page prefs.
    if (moduleKey === 'nutrition' && !fromPrefs.includes('dashboard')) {
      return ['dashboard', ...fromPrefs];
    }
    return fromPrefs;
  }
  return defaultPageKeys(moduleKey);
}

export function normalizeModulePagePrefs(raw: unknown): ModulePagePrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ModulePagePrefs = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isPagedModuleKey(key)) continue;
    if (!Array.isArray(value)) continue;
    out[key] = normalizePageKeys(
      key,
      value.filter((item): item is string => typeof item === 'string'),
    );
  }
  return out;
}

export function enabledPageKeys(
  moduleKey: PagedModuleKey,
  prefs: ModulePagePrefs | null | undefined,
): string[] {
  return normalizePageKeys(moduleKey, prefs?.[moduleKey]);
}

export function toSubnavTabs(
  moduleKey: PagedModuleKey,
  prefs: ModulePagePrefs | null | undefined,
  options?: { includeManagersOnly?: boolean },
): SubnavTab[] {
  const enabled = new Set(enabledPageKeys(moduleKey, prefs));
  const includeManagers = options?.includeManagersOnly ?? true;
  return MODULE_PAGES[moduleKey]
    .filter((page) => enabled.has(page.key))
    .filter((page) => includeManagers || !page.managersOnly)
    .map((page) => ({
      href: page.href,
      label: page.label,
      match: page.match,
    }));
}

/** Share targets → owning module (for soft-hide). */
export function moduleKeyForShareTarget(
  target: string,
): Extract<ModuleKey, 'meals' | 'lists' | 'finances' | 'train'> | null {
  switch (target) {
    case 'recipe':
    case 'shopping':
      return 'meals';
    case 'watchlist':
    case 'readlist':
    case 'wishlist':
    case 'saves':
    case 'list_import':
      return 'lists';
    case 'bank_transactions':
      return 'finances';
    case 'workout':
      return 'train';
    default:
      return null;
  }
}

/** Drop share destinations whose module the user has disabled. */
export function filterShareTargetsByEnabledModules<T extends string>(
  targets: readonly T[],
  enabledKeys: readonly NavPrimaryModuleKey[],
): T[] {
  const enabled = new Set(enabledKeys);
  return targets.filter((target) => {
    const moduleKey = moduleKeyForShareTarget(target);
    if (!moduleKey) return true;
    return enabled.has(moduleKey);
  });
}
