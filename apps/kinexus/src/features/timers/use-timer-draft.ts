import { useCallback, useState } from 'react';

import { formatStepDuration, type StepDurationMatch } from '@kinexus/domain';

import type { StartTimerDraft } from '@/src/features/timers/StartTimerSheet';

export function useTimerDraft() {
  const [draft, setDraft] = useState<StartTimerDraft | null>(null);

  const openDuration = useCallback((match: StepDurationMatch, label: string) => {
    setDraft({
      seconds: match.seconds,
      label: label.trim() || formatStepDuration(match.seconds),
      matchedText: match.text,
    });
  }, []);

  const close = useCallback(() => setDraft(null), []);

  return { draft, openDuration, close };
}
