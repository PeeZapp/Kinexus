import type { HouseholdRole } from '@kinexus/domain';
import { canViewFinances } from '@kinexus/domain';
import type { Href } from 'expo-router';

export type ModuleKey = 'today' | 'calendar' | 'meals' | 'lists' | 'finances' | 'nutrition' | 'train';

/** Modules the user can place in the primary tab bar (Today is always pinned separately). */
export type NavPrimaryModuleKey = Exclude<ModuleKey, 'today'>;

export const SETTINGS_PATH = '/settings';
export const SETTINGS_HREF = SETTINGS_PATH as Href;

/** Max modules beside Today in the mobile primary bar. */
export const MAX_PRIMARY_MODULES = 4;

/** Default primary order when the profile has no nav_primary_modules yet. */
export const DEFAULT_PRIMARY_MODULE_KEYS: readonly NavPrimaryModuleKey[] = [
  'meals',
  'lists',
  'train',
  'finances',
];

export type AppModule = {
  key: ModuleKey;
  href: '/today' | '/calendar' | '/meals' | '/lists' | '/finances' | '/nutrition' | '/train';
  label: string;
  short: string;
  description: string;
};

export const MODULES: readonly AppModule[] = [
  {
    key: 'today',
    href: '/today',
    label: 'Today',
    short: 'TD',
    description: 'A personal daily HUD for tasks, the menu, and a private journal.',
  },
  {
    key: 'calendar',
    href: '/calendar',
    label: 'Calendar',
    short: 'CA',
    description: 'A shared household calendar for family plans and reminders.',
  },
  {
    key: 'meals',
    href: '/meals',
    label: 'Meals',
    short: 'ME',
    description: 'Weekly meal planning, recipes, and shopping.',
  },
  {
    key: 'lists',
    href: '/lists',
    label: 'Lists',
    short: 'LI',
    description: 'Household checklists, wishlists, watchlist, readlist, and saved finds.',
  },
  {
    key: 'finances',
    href: '/finances',
    label: 'Money',
    short: 'MN',
    description: 'Family assets, net worth, and monthly budget.',
  },
  {
    key: 'nutrition',
    href: '/nutrition',
    label: 'Nutrition',
    short: 'NU',
    description: 'Private calorie dashboard, food log, sleep and mood, and goals.',
  },
  {
    key: 'train',
    href: '/train',
    label: 'Train',
    short: 'TR',
    description: 'Workouts and training plans.',
  },
];

const MODULE_BY_KEY = Object.fromEntries(MODULES.map((mod) => [mod.key, mod])) as Record<
  ModuleKey,
  AppModule
>;

const NAV_PRIMARY_KEYS = new Set<string>(
  MODULES.filter((mod) => mod.key !== 'today').map((mod) => mod.key),
);

export function isNavPrimaryModuleKey(value: string): value is NavPrimaryModuleKey {
  return NAV_PRIMARY_KEYS.has(value);
}

export function isModuleKey(value: string): value is ModuleKey {
  return value in MODULE_BY_KEY;
}

export type ModuleVisibilityOptions = {
  /** @deprecated Nutrition is always in the catalog; kept for call-site compat. */
  includeNutrition?: boolean;
  /** When set, only these placeable keys (plus Today) appear. Null/undefined = all role-allowed. */
  enabledKeys?: readonly NavPrimaryModuleKey[] | null;
};

/** Role-gated modules before user enable prefs. Today is always included. */
export function roleAllowedModules(role: HouseholdRole | null): readonly AppModule[] {
  return MODULES.filter((mod) => {
    if (mod.key === 'finances') return canViewFinances(role);
    return true;
  });
}

/** Placeable keys the user can enable (excludes Today). */
export function roleAllowedPlaceableKeys(role: HouseholdRole | null): NavPrimaryModuleKey[] {
  return roleAllowedModules(role)
    .filter((mod) => mod.key !== 'today')
    .map((mod) => mod.key as NavPrimaryModuleKey);
}

export function normalizeEnabledModuleKeys(
  raw: readonly string[] | null | undefined,
  role: HouseholdRole | null,
): NavPrimaryModuleKey[] | null {
  if (raw == null) return null;
  const allowed = new Set(roleAllowedPlaceableKeys(role));
  return raw
    .filter((key): key is NavPrimaryModuleKey => isNavPrimaryModuleKey(key) && allowed.has(key))
    .filter((key, index, list) => list.indexOf(key) === index);
}

/** Effective enabled placeable keys. Null raw prefs → all role-allowed. */
export function effectiveEnabledKeys(
  raw: readonly string[] | null | undefined,
  role: HouseholdRole | null,
): NavPrimaryModuleKey[] {
  const normalized = normalizeEnabledModuleKeys(raw, role);
  if (normalized == null) return roleAllowedPlaceableKeys(role);
  return normalized;
}

export function visibleModules(
  role: HouseholdRole | null,
  options?: ModuleVisibilityOptions,
): readonly AppModule[] {
  const roleAllowed = roleAllowedModules(role);
  const enabled = options?.enabledKeys;
  if (enabled == null) return roleAllowed;
  const enabledSet = new Set<ModuleKey>(['today', ...enabled]);
  return roleAllowed.filter((mod) => enabledSet.has(mod.key));
}

/** Modules eligible for primary/more placement (excludes Today). */
export function placeableModules(
  role: HouseholdRole | null,
  options?: ModuleVisibilityOptions,
): readonly AppModule[] {
  return visibleModules(role, options).filter((mod) => mod.key !== 'today');
}

export function normalizePrimaryModuleKeys(
  raw: readonly string[] | null | undefined,
  role: HouseholdRole | null,
  options?: ModuleVisibilityOptions,
): NavPrimaryModuleKey[] {
  const allowed = new Set(placeableModules(role, options).map((mod) => mod.key));
  const fromPrefs = (raw ?? [])
    .filter((key): key is NavPrimaryModuleKey => isNavPrimaryModuleKey(key) && allowed.has(key))
    .filter((key, index, list) => list.indexOf(key) === index)
    .slice(0, MAX_PRIMARY_MODULES);

  if (fromPrefs.length > 0) return fromPrefs;

  return DEFAULT_PRIMARY_MODULE_KEYS.filter((key) => allowed.has(key)).slice(0, MAX_PRIMARY_MODULES);
}

export function primaryModules(
  role: HouseholdRole | null,
  primaryKeys: readonly NavPrimaryModuleKey[],
  options?: ModuleVisibilityOptions,
): readonly AppModule[] {
  const today = MODULE_BY_KEY.today;
  const rest = primaryKeys
    .map((key) => MODULE_BY_KEY[key])
    .filter((mod): mod is AppModule => Boolean(mod))
    .filter((mod) => visibleModules(role, options).some((visible) => visible.key === mod.key));
  return [today, ...rest];
}

export function moreModules(
  role: HouseholdRole | null,
  primaryKeys: readonly NavPrimaryModuleKey[],
  options?: ModuleVisibilityOptions,
): readonly AppModule[] {
  const primary = new Set<ModuleKey>(['today', ...primaryKeys]);
  return placeableModules(role, options).filter((mod) => !primary.has(mod.key));
}

export function moduleFromPath(pathname: string): AppModule | undefined {
  // URL import / cook / share-intent sit outside /meals but belong to Meals nav.
  if (
    pathname.startsWith('/import') ||
    pathname === '/recipes' ||
    pathname.startsWith('/recipes/') ||
    pathname.startsWith('/shareintent')
  ) {
    return MODULES.find((mod) => mod.key === 'meals');
  }
  return MODULES.find((mod) => pathname === mod.href || pathname.startsWith(`${mod.href}/`));
}

export function isModulePathActive(mod: AppModule, pathname: string): boolean {
  return moduleFromPath(pathname)?.key === mod.key;
}

export function titleFromPath(pathname: string): string {
  if (pathname === SETTINGS_PATH) return 'Profile';
  if (pathname.startsWith(`${SETTINGS_PATH}/household`)) return 'Household';
  if (pathname.startsWith(`${SETTINGS_PATH}/people`)) return 'People';
  if (pathname.startsWith(`${SETTINGS_PATH}/connections`)) return 'Connections';
  if (pathname.startsWith(`${SETTINGS_PATH}/preferences`)) return 'Preferences';
  if (pathname.startsWith(`${SETTINGS_PATH}/news`)) return 'News topics';
  if (pathname.startsWith(`${SETTINGS_PATH}/recipe-images`)) return 'Catalog images';
  if (pathname.startsWith(`${SETTINGS_PATH}/`)) return 'Settings';
  if (pathname === '/alerts' || pathname.startsWith('/alerts/')) return 'Alerts';
  if (pathname.startsWith('/invite')) return 'Invite';
  if (pathname.startsWith('/import') || pathname.startsWith('/shareintent')) return 'Import';
  if (pathname === '/recipes') return 'My Recipes';
  if (pathname.startsWith('/recipes/')) return 'Cook';
  if (pathname === '/calendar' || pathname.startsWith('/calendar/')) return 'Calendar';
  if (pathname.startsWith('/lists/wishlists')) return 'Wishlists';
  if (pathname.startsWith('/lists/watchlist')) return 'Watchlist';
  if (pathname.startsWith('/lists/readlist')) return 'Readlist';
  if (pathname.startsWith('/lists/saves')) return 'Saves';
  if (pathname.startsWith('/lists/reader')) return 'Reader';
  if (pathname.startsWith('/finances/assets')) return 'Assets';
  if (pathname.startsWith('/finances/shares')) return 'Shares';
  if (pathname.startsWith('/finances/crypto')) return 'Crypto';
  if (pathname.startsWith('/finances/metals')) return 'Metals';
  if (pathname.startsWith('/finances/collectibles')) return 'Collectibles';
  if (pathname.startsWith('/finances/dashboard')) return 'Dashboard';
  if (pathname.startsWith('/finances/invest')) return 'Watchlist';
  if (pathname.startsWith('/finances/journal')) return 'Journal';
  if (pathname === '/finances' || pathname.startsWith('/finances/budget')) return 'Budget';
  if (pathname.startsWith('/meals/generate')) return 'Generate';
  if (pathname.startsWith('/meals/shopping')) return 'Shopping';
  if (pathname.startsWith('/meals/pantry')) return 'Pantry';
  if (pathname.startsWith('/meals/recipes/import')) return 'Import';
  if (pathname.startsWith('/meals/recipes')) return 'Recipes';
  if (pathname.startsWith('/nutrition/goals')) return 'Goals';
  if (pathname.startsWith('/nutrition/log')) return 'Log';
  if (pathname.startsWith('/nutrition/wellbeing')) return 'Wellbeing';
  if (pathname === '/nutrition' || pathname.startsWith('/nutrition/')) return 'Dashboard';
  if (pathname.startsWith('/train/plan/generate')) return 'Generate';
  if (pathname === '/train' || pathname.startsWith('/train/plan')) return 'Plan';
  if (pathname === '/train/workouts') return 'Workouts';
  if (pathname.startsWith('/train/family')) return 'Family';
  if (pathname.startsWith('/train/remix')) return 'Remix';
  if (pathname.startsWith('/train/library')) return 'Library';
  if (pathname.startsWith('/train/buddies')) return 'Buddies';
  if (pathname.startsWith('/train/session')) return 'Session';
  if (/^\/train\/[^/]+$/.test(pathname)) return 'Workout';
  return moduleFromPath(pathname)?.label ?? 'Kinexus';
}
