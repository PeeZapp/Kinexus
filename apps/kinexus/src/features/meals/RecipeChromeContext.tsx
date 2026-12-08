import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'expo-router';

type RecipeChromeValue = {
  cookMode: boolean;
  setCookMode: (next: boolean | ((current: boolean) => boolean)) => void;
  toggleCookMode: () => void;
};

const RecipeChromeContext = createContext<RecipeChromeValue | null>(null);

export function isMealsRecipeDetailPath(pathname: string): boolean {
  if (!pathname.startsWith('/meals/recipes/')) return false;
  if (pathname.startsWith('/meals/recipes/import')) return false;
  if (pathname.startsWith('/meals/recipes/edit')) return false;
  return true;
}

export function RecipeChromeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [cookMode, setCookMode] = useState(false);

  useEffect(() => {
    if (!isMealsRecipeDetailPath(pathname)) setCookMode(false);
  }, [pathname]);

  const toggleCookMode = useCallback(() => {
    setCookMode((on) => !on);
  }, []);

  const value = useMemo<RecipeChromeValue>(
    () => ({ cookMode, setCookMode, toggleCookMode }),
    [cookMode, toggleCookMode],
  );

  return <RecipeChromeContext.Provider value={value}>{children}</RecipeChromeContext.Provider>;
}

export function useRecipeChrome(): RecipeChromeValue {
  const ctx = useContext(RecipeChromeContext);
  if (!ctx) throw new Error('useRecipeChrome must be used inside RecipeChromeProvider');
  return ctx;
}
