import {
  defaultPageKeys,
  enabledPageKeys,
  type ModulePagePrefs,
  type PagedModuleKey,
} from '@/src/features/shell/module-pages';

/** Pages a connected AI can stand in for. AI-first mode hides them. */
export const AI_FIRST_HIDDEN: Partial<Record<PagedModuleKey, readonly string[]>> = {
  meals: ['generate', 'pantry'],
  nutrition: ['log'],
  train: ['remix'],
};

export function isAiFirst(prefs: ModulePagePrefs): boolean {
  return Object.entries(AI_FIRST_HIDDEN).every(([moduleKey, hidden]) => {
    const on = new Set(enabledPageKeys(moduleKey as PagedModuleKey, prefs));
    return (hidden ?? []).every((page) => !on.has(page));
  });
}

export function applyAiFirst(prefs: ModulePagePrefs, on: boolean): ModulePagePrefs {
  const next: ModulePagePrefs = { ...prefs };
  for (const [key, hidden] of Object.entries(AI_FIRST_HIDDEN)) {
    const moduleKey = key as PagedModuleKey;
    const hide = new Set(hidden ?? []);
    const current = enabledPageKeys(moduleKey, prefs);
    const pages = on
      ? current.filter((page) => !hide.has(page))
      : defaultPageKeys(moduleKey).filter((page) => current.includes(page) || hide.has(page));
    next[moduleKey] = pages.length > 0 ? pages : current;
  }
  return next;
}
