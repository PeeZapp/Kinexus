export type SectionStatus = 'done' | 'skipped';

/**
 * null = never asked (new sign-up → first-run prompt).
 * 'existing' = account predates the wizard: never prompted or nudged.
 */
export type SetupChoice = 'wizard' | 'skipped' | 'existing' | null;

export type OnboardingProgress = {
  choice: SetupChoice;
  sections: Record<string, SectionStatus>;
  finishedAt: string | null;
  /** Sections whose module nudge the user hid. */
  dismissed: string[];
};

export const EMPTY_PROGRESS: OnboardingProgress = { choice: null, sections: {}, finishedAt: null, dismissed: [] };

function parseChoice(value: unknown): SetupChoice {
  return value === 'wizard' || value === 'skipped' || value === 'existing' ? value : null;
}

export function parseProgress(raw: unknown): OnboardingProgress {
  if (!raw || typeof raw !== 'object') return EMPTY_PROGRESS;
  const value = raw as Record<string, unknown>;
  const sections: Record<string, SectionStatus> = {};
  if (value.sections && typeof value.sections === 'object') {
    for (const [key, status] of Object.entries(value.sections)) {
      if (status === 'done' || status === 'skipped') sections[key] = status;
    }
  }
  return {
    choice: parseChoice(value.choice),
    sections,
    finishedAt: typeof value.finishedAt === 'string' ? value.finishedAt : null,
    dismissed: Array.isArray(value.dismissed)
      ? value.dismissed.filter((item): item is string => typeof item === 'string')
      : [],
  };
}

/** Fold old device-only progress into the server copy (server wins per section). */
export function mergeLocalProgress(server: OnboardingProgress, local: OnboardingProgress): OnboardingProgress {
  return {
    ...server,
    sections: { ...local.sections, ...server.sections },
    finishedAt: server.finishedAt ?? local.finishedAt,
  };
}

/** Nudge only people who opted out (or skipped that section), never pre-wizard accounts. */
export function shouldNudge(progress: OnboardingProgress, section: string): boolean {
  if (progress.choice !== 'wizard' && progress.choice !== 'skipped') return false;
  if (progress.sections[section] === 'done') return false;
  return !progress.dismissed.includes(section);
}
