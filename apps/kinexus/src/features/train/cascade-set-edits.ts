/** Apply a value patch to one set and every unfinished set below it in the same exercise. */

export type CascadeSetRow = {
  id: string;
  position: number;
  setIndex: number;
  done: boolean;
};

export type PrefillableSetRow = CascadeSetRow & {
  weight: string;
  reps: string;
  durationSec: number | null;
  distanceKm: number | null;
};

export function cascadeSetEdits<T extends CascadeSetRow>(
  sets: readonly T[],
  editedId: string,
  patch: Partial<T>,
): T[] {
  const edited = sets.find((set) => set.id === editedId);
  if (!edited) return [...sets];

  return sets.map((item) => {
    if (item.id === editedId) return { ...item, ...patch };
    if (item.done) return item;
    if (item.position !== edited.position) return item;
    if (item.setIndex <= edited.setIndex) return item;
    return { ...item, ...patch };
  });
}

/** Copy the latest completed set's values onto every unfinished set below it per exercise. */
export function prefillOpenSetsFromCompleted<T extends PrefillableSetRow>(sets: readonly T[]): T[] {
  const lastDoneByPosition = new Map<number, T>();
  for (const set of sets) {
    if (!set.done) continue;
    const prev = lastDoneByPosition.get(set.position);
    if (!prev || set.setIndex > prev.setIndex) lastDoneByPosition.set(set.position, set);
  }
  if (lastDoneByPosition.size === 0) return [...sets];

  return sets.map((item) => {
    if (item.done) return item;
    const source = lastDoneByPosition.get(item.position);
    if (!source || item.setIndex <= source.setIndex) return item;
    return {
      ...item,
      weight: source.weight,
      reps: source.reps,
      durationSec: source.durationSec,
      distanceKm: source.distanceKm,
    };
  });
}
