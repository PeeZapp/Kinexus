import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'expo-router';

export type RecipeChromeActions = {
  favourite: boolean;
  favouriteDisabled?: boolean;
  onToggleFavourite: () => void;
  printing?: boolean;
  onPrint: () => void;
};

type RecipeChromeHandlers = {
  onToggleFavourite: () => void;
  onPrint: () => void;
};

type RecipeChromeValue = {
  cookMode: boolean;
  setCookMode: (next: boolean | ((current: boolean) => boolean)) => void;
  toggleCookMode: () => void;
  actions: RecipeChromeActions | null;
  publishChromeActions: (next: {
    favourite: boolean;
    favouriteDisabled?: boolean;
    printing?: boolean;
    onToggleFavourite: () => void;
    onPrint: () => void;
  } | null) => void;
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
  const [actionState, setActionState] = useState<{
    favourite: boolean;
    favouriteDisabled?: boolean;
    printing?: boolean;
  } | null>(null);
  const handlersRef = useRef<RecipeChromeHandlers | null>(null);

  useEffect(() => {
    if (!isMealsRecipeDetailPath(pathname)) {
      setCookMode(false);
      setActionState(null);
      handlersRef.current = null;
    }
  }, [pathname]);

  const toggleCookMode = useCallback(() => {
    setCookMode((on) => !on);
  }, []);

  const publishChromeActions = useCallback(
    (
      next: {
        favourite: boolean;
        favouriteDisabled?: boolean;
        printing?: boolean;
        onToggleFavourite: () => void;
        onPrint: () => void;
      } | null,
    ) => {
      if (!next) {
        handlersRef.current = null;
        setActionState((prev) => (prev == null ? prev : null));
        return;
      }
      handlersRef.current = {
        onToggleFavourite: next.onToggleFavourite,
        onPrint: next.onPrint,
      };
      setActionState((prev) => {
        if (
          prev &&
          prev.favourite === next.favourite &&
          prev.favouriteDisabled === next.favouriteDisabled &&
          prev.printing === next.printing
        ) {
          return prev;
        }
        return {
          favourite: next.favourite,
          favouriteDisabled: next.favouriteDisabled,
          printing: next.printing,
        };
      });
    },
    [],
  );

  const actions = useMemo<RecipeChromeActions | null>(() => {
    if (!actionState) return null;
    return {
      ...actionState,
      onToggleFavourite: () => handlersRef.current?.onToggleFavourite(),
      onPrint: () => handlersRef.current?.onPrint(),
    };
  }, [actionState]);

  const value = useMemo<RecipeChromeValue>(
    () => ({
      cookMode,
      setCookMode,
      toggleCookMode,
      actions,
      publishChromeActions,
    }),
    [actions, cookMode, publishChromeActions, toggleCookMode],
  );

  return <RecipeChromeContext.Provider value={value}>{children}</RecipeChromeContext.Provider>;
}

export function useRecipeChrome(): RecipeChromeValue {
  const ctx = useContext(RecipeChromeContext);
  if (!ctx) throw new Error('useRecipeChrome must be used inside RecipeChromeProvider');
  return ctx;
}
