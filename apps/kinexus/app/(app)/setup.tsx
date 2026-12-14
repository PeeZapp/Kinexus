import { useLocalSearchParams } from 'expo-router';

import { isSectionKey } from '@/src/features/onboarding/sections';
import { SetupWizard } from '@/src/features/onboarding/SetupWizard';

export default function SetupRoute() {
  const params = useLocalSearchParams<{ section?: string; single?: string }>();
  const section = isSectionKey(params.section) ? params.section : undefined;
  return <SetupWizard key={`${section ?? ''}-${params.single ?? ''}`} startAt={section} single={params.single === '1'} />;
}
