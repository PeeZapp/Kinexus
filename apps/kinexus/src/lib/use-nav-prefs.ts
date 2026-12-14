import { useModulePrefs } from '@/src/lib/use-module-prefs';

/** @deprecated Prefer useModulePrefs — kept for call sites that only need primary tabs. */
export function useNavPrefs(_options?: { includeNutrition?: boolean }) {
  const { ready, primaryKeys, setPrimaryKeys, togglePrimary, enabledKeys } = useModulePrefs();
  return {
    ready,
    primaryKeys,
    setPrimaryKeys,
    togglePrimary,
    enabledKeys,
  };
}
