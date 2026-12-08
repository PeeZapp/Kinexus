import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ListsBackAction = {
  label: string;
  onPress: () => void;
};

type ListsBackEntry = ListsBackAction & { id: number };

type ListsBackRegister = (action: ListsBackAction) => () => void;

const ListsBackRegisterContext = createContext<ListsBackRegister | null>(null);
const ListsBackStateContext = createContext<ListsBackAction | null>(null);

export function ListsBackProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<ListsBackEntry[]>([]);
  const nextId = useRef(0);

  const register = useCallback<ListsBackRegister>((action) => {
    const id = ++nextId.current;
    setStack((prev) => [...prev, { id, label: action.label, onPress: action.onPress }]);
    return () => {
      setStack((prev) => prev.filter((entry) => entry.id !== id));
    };
  }, []);

  const top = stack[stack.length - 1] ?? null;
  const back = useMemo<ListsBackAction | null>(
    () => (top ? { label: top.label, onPress: top.onPress } : null),
    [top],
  );

  return (
    <ListsBackRegisterContext.Provider value={register}>
      <ListsBackStateContext.Provider value={back}>{children}</ListsBackStateContext.Provider>
    </ListsBackRegisterContext.Provider>
  );
}

export function useListsBack(): ListsBackAction | null {
  return useContext(ListsBackStateContext);
}

/** Registers a sticky subnav back while mounted. Returns true when chrome owns the control. */
export function useRegisterListsBack(label: string, onPress: () => void): boolean {
  const register = useContext(ListsBackRegisterContext);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  useEffect(() => {
    if (!register) return;
    return register({
      label,
      onPress: () => onPressRef.current(),
    });
  }, [register, label]);

  return Boolean(register);
}
