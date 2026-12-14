export type SectionStatus = 'done' | 'skipped';

export type OnboardingProgress = {
  sections: Record<string, SectionStatus>;
  finishedAt: string | null;
};

export const EMPTY_PROGRESS: OnboardingProgress = { sections: {}, finishedAt: null };

export function parseProgress(raw: unknown): OnboardingProgress {
  if (!raw || typeof raw !== 'object') return EMPTY_PROGRESS;
  const value = raw as Partial<OnboardingProgress>;
  const sections: Record<string, SectionStatus> = {};
  if (value.sections && typeof value.sections === 'object') {
    for (const [key, status] of Object.entries(value.sections)) {
      if (status === 'done' || status === 'skipped') sections[key] = status;
    }
  }
  return { sections, finishedAt: typeof value.finishedAt === 'string' ? value.finishedAt : null };
}
