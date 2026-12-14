import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  defaultPageKeys,
  enabledPageKeys,
  isPagedModuleKey,
  normalizeModulePagePrefs,
  type ModulePagePrefs,
  type PagedModuleKey,
} from '@/src/features/shell/module-pages';
import {
  effectiveEnabledKeys,
  MAX_PRIMARY_MODULES,
  normalizeEnabledModuleKeys,
  normalizePrimaryModuleKeys,
  roleAllowedPlaceableKeys,
  type NavPrimaryModuleKey,
} from '@/src/features/shell/modules';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { supabase } from '@/src/lib/supabase';

type CachedPrefs = {
  primary: string[] | null;
  enabled: string[] | null;
  pages: ModulePagePrefs;
};

function storageKey(userId: string) {
  return `kinexus.modulePrefs.${userId}`;
}

function legacyPrimaryStorageKey(userId: string) {
  return `kinexus.navPrimaryModules.${userId}`;
}

function parseKeys(value: unknown): string[] | null {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  return value.filter((item): item is string => typeof item === 'string');
}

async function readLegacyPrimary(userId: string): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(legacyPrimaryStorageKey(userId));
    if (!raw) return null;
    return parseKeys(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function readCached(userId: string): Promise<CachedPrefs | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CachedPrefs>;
      return {
        primary: parseKeys(parsed.primary),
        enabled: parseKeys(parsed.enabled),
        pages: normalizeModulePagePrefs(parsed.pages ?? {}),
      };
    }
    const legacyPrimary = await readLegacyPrimary(userId);
    if (!legacyPrimary) return null;
    return { primary: legacyPrimary, enabled: null, pages: {} };
  } catch {
    return null;
  }
}

async function writeCached(userId: string, prefs: CachedPrefs): Promise<void> {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(prefs));
}

async function loadPrefs(userId: string, isDevBypass: boolean): Promise<CachedPrefs> {
  const cached = (await readCached(userId)) ?? { primary: null, enabled: null, pages: {} };
  if (isDevBypass || !supabase) return cached;

  const { data, error } = await supabase
    .from('profiles')
    .select('nav_primary_modules, enabled_modules, module_page_prefs')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;

  const next: CachedPrefs = {
    primary: parseKeys(data?.nav_primary_modules) ?? cached.primary,
    enabled: parseKeys(data?.enabled_modules) ?? cached.enabled,
    pages: normalizeModulePagePrefs(data?.module_page_prefs ?? cached.pages),
  };
  await writeCached(userId, next);
  return next;
}

async function persistPrefs(
  userId: string,
  isDevBypass: boolean,
  prefs: {
    primary: NavPrimaryModuleKey[];
    enabled: NavPrimaryModuleKey[] | null;
    pages: ModulePagePrefs;
  },
): Promise<void> {
  const cache: CachedPrefs = {
    primary: prefs.primary,
    enabled: prefs.enabled,
    pages: prefs.pages,
  };
  await writeCached(userId, cache);
  if (isDevBypass || !supabase) return;
  const { error } = await supabase
    .from('profiles')
    .update({
      nav_primary_modules: prefs.primary,
      enabled_modules: prefs.enabled,
      module_page_prefs: prefs.pages,
    })
    .eq('id', userId);
  if (error) throw error;
}

export function useModulePrefs() {
  const { user } = useAuth();
  const { role } = useHousehold();
  const [rawPrimary, setRawPrimary] = useState<string[] | null>(null);
  const [rawEnabled, setRawEnabled] = useState<string[] | null>(null);
  const [pagePrefs, setPagePrefs] = useState<ModulePagePrefs>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!user) {
      setRawPrimary(null);
      setRawEnabled(null);
      setPagePrefs({});
      setReady(true);
      return;
    }
    let cancelled = false;
    setReady(false);
    void loadPrefs(user.id, user.isDevBypass)
      .then((next) => {
        if (!cancelled) {
          setRawPrimary(next.primary);
          setRawEnabled(next.enabled);
          setPagePrefs(next.pages);
          setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRawPrimary(null);
          setRawEnabled(null);
          setPagePrefs({});
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const enabledKeys = useMemo(() => effectiveEnabledKeys(rawEnabled, role), [rawEnabled, role]);

  const primaryKeys = useMemo(
    () => normalizePrimaryModuleKeys(rawPrimary, role, { enabledKeys }),
    [enabledKeys, rawPrimary, role],
  );

  const persist = useCallback(
    async (next: {
      primary?: NavPrimaryModuleKey[];
      enabled?: NavPrimaryModuleKey[] | null;
      pages?: ModulePagePrefs;
    }) => {
      const nextEnabled =
        next.enabled !== undefined
          ? next.enabled == null
            ? null
            : normalizeEnabledModuleKeys(next.enabled, role)
          : normalizeEnabledModuleKeys(rawEnabled, role);
      const effective =
        nextEnabled == null ? roleAllowedPlaceableKeys(role) : (nextEnabled ?? enabledKeys);
      const nextPrimary = normalizePrimaryModuleKeys(
        next.primary ?? primaryKeys,
        role,
        { enabledKeys: effective },
      ).slice(0, MAX_PRIMARY_MODULES);
      const nextPages = next.pages ?? pagePrefs;

      setRawPrimary(nextPrimary);
      setRawEnabled(nextEnabled);
      setPagePrefs(nextPages);

      if (!user) return;
      await persistPrefs(user.id, user.isDevBypass, {
        primary: nextPrimary,
        enabled: nextEnabled,
        pages: nextPages,
      });
    },
    [enabledKeys, pagePrefs, primaryKeys, rawEnabled, role, user],
  );

  const toggleModule = useCallback(
    async (key: NavPrimaryModuleKey) => {
      const current = new Set(enabledKeys);
      if (current.has(key)) {
        current.delete(key);
        const nextEnabled = [...current];
        await persist({
          enabled: nextEnabled,
          primary: primaryKeys.filter((item) => item !== key),
        });
        return;
      }
      current.add(key);
      await persist({ enabled: [...current] });
    },
    [enabledKeys, persist, primaryKeys],
  );

  const isModuleEnabled = useCallback(
    (key: NavPrimaryModuleKey) => enabledKeys.includes(key),
    [enabledKeys],
  );

  const pageKeys = useCallback(
    (moduleKey: PagedModuleKey) => enabledPageKeys(moduleKey, pagePrefs),
    [pagePrefs],
  );

  const togglePage = useCallback(
    async (moduleKey: PagedModuleKey, pageKey: string) => {
      const current = pageKeys(moduleKey);
      const next = current.includes(pageKey)
        ? current.filter((item) => item !== pageKey)
        : [...current, pageKey];
      if (next.length === 0) return;
      const allowed = new Set(defaultPageKeys(moduleKey));
      if (!allowed.has(pageKey)) return;
      await persist({
        pages: {
          ...pagePrefs,
          [moduleKey]: next,
        },
      });
    },
    [pageKeys, pagePrefs, persist],
  );

  const togglePrimary = useCallback(
    async (key: NavPrimaryModuleKey) => {
      if (!enabledKeys.includes(key)) return;
      if (primaryKeys.includes(key)) {
        await persist({ primary: primaryKeys.filter((item) => item !== key) });
        return;
      }
      if (primaryKeys.length >= MAX_PRIMARY_MODULES) return;
      await persist({ primary: [...primaryKeys, key] });
    },
    [enabledKeys, persist, primaryKeys],
  );

  const setPagePrefsAll = useCallback(
    async (pages: ModulePagePrefs) => {
      await persist({ pages });
    },
    [persist],
  );

  const setPrimaryKeys = useCallback(
    async (next: NavPrimaryModuleKey[]) => {
      await persist({ primary: next });
    },
    [persist],
  );

  return {
    ready,
    enabledKeys,
    isModuleEnabled,
    toggleModule,
    pagePrefs,
    pageKeys,
    togglePage,
    setPagePrefs: setPagePrefsAll,
    isPagedModuleKey,
    primaryKeys,
    setPrimaryKeys,
    togglePrimary,
  };
}
