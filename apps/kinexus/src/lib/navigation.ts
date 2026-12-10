import { useRootNavigationState, useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';

type NavRoute = { name: string; params?: Record<string, unknown>; state?: NavState };
type NavState = { index?: number; routes: NavRoute[] };

/** Route patterns (groups and `index` stripped) → the label a Back button should show. */
const LABELS: Record<string, string> = {
  '/today': 'Today',
  '/calendar': 'Calendar',
  '/alerts': 'Alerts',
  '/shop': 'Shop',
  '/nutrition': 'Nutrition',
  '/import': 'Import',
  '/privacy': 'Privacy',
  '/terms': 'Terms',
  '/data-deletion': 'Data deletion',

  '/meals': 'Meal plan',
  '/meals/generate': 'Generate',
  '/meals/shopping': 'Shopping',
  '/meals/pantry': 'Pantry',
  '/meals/food': 'Setup',
  '/meals/recipes': 'Recipes',
  '/meals/recipes/import': 'Import',
  '/meals/recipes/[id]': 'Recipe',
  '/meals/recipes/edit/[id]': 'Edit recipe',
  '/recipes': 'Recipes',
  '/recipes/[id]': 'Recipe',

  '/train': 'Training plan',
  '/train/plan': 'Training plan',
  '/train/plan/generate': 'Generate',
  '/train/workouts': 'Workouts',
  '/train/[id]': 'Workout',
  '/train/session/[id]': 'Workout',
  '/train/session/live/[id]': 'Workout',
  '/train/history': 'History',
  '/train/remix': 'Remix',
  '/train/library': 'Exercises',
  '/train/buddies': 'Buddies',
  '/train/family': 'Family',
  '/train/group': 'Group session',
  '/train/group/[id]': 'Group workout',
  '/train/settings': 'Train settings',

  '/lists': 'Lists',
  '/lists/import': 'Import',
  '/lists/reader': 'Reader',
  '/lists/readlist': 'Readlist',
  '/lists/saves': 'Saves',
  '/lists/watchlist': 'Watchlist',
  '/lists/wishlists': 'Wishlists',
  '/stash': 'Lists',
  '/stash/readlist': 'Readlist',
  '/stash/saves': 'Saves',
  '/stash/watchlist': 'Watchlist',
  '/stash/wishlists': 'Wishlists',

  '/finances': 'Budget',
  '/finances/budget': 'Budget',
  '/finances/dashboard': 'Dashboard',
  '/finances/assets': 'Assets',
  '/finances/shares': 'Shares',
  '/finances/invest': 'Watchlist',
  '/finances/invest/[id]': 'Investment',
  '/finances/journal': 'Journal',
  '/finances/crypto': 'Crypto',
  '/finances/metals': 'Metals',
  '/finances/collectibles': 'Collectibles',

  '/settings': 'Profile',
  '/settings/household': 'Household',
  '/settings/people': 'People',
  '/settings/connections': 'Connections',
  '/settings/preferences': 'Preferences',
  '/settings/news': 'News topics',
  '/settings/streaming': 'Streaming services',
  '/settings/developer': 'Developer',
  '/settings/recipe-images': 'Recipe images',

  '/u/[key]': 'Profile',
};

function toPattern(names: string[]): string {
  const segs = names
    .flatMap((name) => name.split('/'))
    .filter((seg) => seg && seg !== 'index' && seg !== '_layout' && !/^\(.*\)$/.test(seg));
  return `/${segs.join('/')}`;
}

function focusedNames(route: NavRoute): string[] {
  const names = [route.name];
  let state = route.state;
  if (!state && typeof route.params?.screen === 'string') names.push(route.params.screen);
  while (state?.routes?.length) {
    const next = state.routes[state.index ?? state.routes.length - 1];
    names.push(next.name);
    state = next.state;
  }
  return names;
}

/**
 * Pattern of the page `router.back()` would land on: the screen below the
 * focused one in the deepest navigator that has history. Null when there is none.
 */
export function previousRoutePattern(root: NavState | undefined): string | null {
  let level = root;
  const path: string[] = [];
  let found: string | null = null;
  while (level?.routes?.length) {
    const idx = level.index ?? level.routes.length - 1;
    if (idx > 0) found = toPattern([...path, ...focusedNames(level.routes[idx - 1])]);
    const current = level.routes[idx];
    path.push(current.name);
    level = current.state;
  }
  // The root `/` entry only redirects into the app; it is not a real page to go back to.
  return found && found !== '/' ? found : null;
}

export function labelForPattern(pattern: string): string {
  return LABELS[pattern] ?? 'Back';
}

/**
 * Back that returns to whichever page opened this one, with a label naming that
 * page. Falls back to `fallback` / `fallbackLabel` when there is no history
 * (deep link, fresh tab, reload).
 */
export function useBackLink(fallback: Href, fallbackLabel: string) {
  const router = useRouter();
  const rootState = useRootNavigationState() as NavState | undefined;
  const previous = previousRoutePattern(rootState);

  const onPress = useCallback(() => {
    if (previous && router.canGoBack()) router.back();
    else router.replace(fallback);
  }, [router, fallback, previous]);

  return { label: previous ? labelForPattern(previous) : fallbackLabel, onPress, pattern: previous };
}

/** Back action only (for buttons that just say "Back"). */
export function useGoBack(fallback: Href) {
  return useBackLink(fallback, 'Back').onPress;
}
