import type { Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CreatorPanel } from '@/src/features/creators/CreatorPanel';
import { DeveloperAlertsPanel } from '@/src/features/alerts/DeveloperAlertsPanel';
import { GoogleCalendarPanel } from '@/src/features/household/GoogleCalendarPanel';
import { ConnectedAiChats } from '@/src/features/connectors/ConnectedAiChats';
import { AiKeySettings } from '@/src/features/household/AiKeySettings';
import { GrokBotSettings } from '@/src/features/household/GrokBotSettings';
import {
  LinkRowsCard,
  PreferencesFeatureLinks,
  usePreferenceLinks,
  type SettingsLink,
} from '@/src/features/household/PreferencesFeatureLinks';
import { ProfileSection, UsernameSetupPrompt } from '@/src/features/household/profile-settings';
import { RecipeImageUploadLink } from '@/src/features/household/RecipeImageUploadLink';
import { RolePreviewCard } from '@/src/features/household/RolePreview';
import { SettingsPage } from '@/src/features/household/SettingsPage';
import { AlertSettingsPanel } from '@/src/features/alerts/AlertSettingsPanel';
import { HouseholdSettingsSection } from '@/src/features/household/household-settings';
import {
  CreateJoinPanel,
  LocationPanel,
} from '@/src/features/household/sections';
import { useDeveloperSettingsAccess } from '@/src/features/household/useDeveloperSettingsAccess';
import { UnitsSettings } from '@/src/features/household/UnitsSettings';
import { TimerAlertSettingsPanel } from '@/src/features/timers/TimerAlertSettingsPanel';
import { LegalLinks } from '@/src/features/legal/LegalLinks';
import { ModulePrefsPanel, useModulePrefsSections } from '@/src/features/shell/ModulePrefsPanel';
import { CardFill } from '@/src/features/household/ui';
import { colors } from '@/src/features/shell/theme';
import { StaffSettingsLink } from '@/src/features/staff/StaffSettingsLink';
import {
  StreamingServicesLink,
  useStreamingServiceCount,
} from '@/src/features/stash/watchlist/StreamingServicesSettings';
import { NewsTopicsLink } from '@/src/features/today/NewsTopicsScreen';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';

function useSettingsReady() {
  return useHousehold();
}

export function SettingsProfileTab() {
  const { isReady, error, activeHousehold } = useSettingsReady();
  const [profileEpoch, setProfileEpoch] = useState(0);

  return (
    <SettingsPage error={error} loading={!isReady} wide>
      <UsernameSetupPrompt onChanged={() => setProfileEpoch((value) => value + 1)} />
      <ProfileSection key={profileEpoch} aside={<UnitsSettings />} />
      {!activeHousehold ? (
        <>
          <CreateJoinPanel />
          <LegalLinks />
        </>
      ) : null}
    </SettingsPage>
  );
}

export function SettingsHouseholdTab() {
  const { isReady, error, activeHousehold, members } = useSettingsReady();

  if (!isReady) return <SettingsPage loading />;

  if (!activeHousehold) {
    return (
      <SettingsPage error={error}>
        <CreateJoinPanel />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage error={error} wide>
      <HouseholdSettingsSection members={members} />
    </SettingsPage>
  );
}

export function SettingsConnectionsTab() {
  const { isReady, error, activeHousehold } = useSettingsReady();
  const { mode } = useExperienceMode();
  const wide = mode === 'desktop';

  if (!isReady) return <SettingsPage loading />;

  if (!activeHousehold) {
    return (
      <SettingsPage error={error}>
        <EmptyCard title="Join a household first" />
        <CreateJoinPanel />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage error={error} wide={wide}>
      {wide ? (
        <>
          <View style={styles.splitRow}>
            <View style={styles.splitCol}>
              <GoogleCalendarPanel fill />
            </View>
            <View style={styles.splitCol}>
              <ConnectedAiChats fill />
            </View>
          </View>
          <View style={styles.splitRow}>
            <View style={styles.splitCol}>
              <GrokBotSettings fill />
            </View>
            <View style={styles.splitCol}>
              <AiKeySettings fill />
            </View>
          </View>
        </>
      ) : (
        <>
          <GoogleCalendarPanel />
          <ConnectedAiChats />
          <GrokBotSettings />
          <AiKeySettings />
        </>
      )}
    </SettingsPage>
  );
}

/** Window width at which Preferences switches to paired rows on desktop. */
const PREFERENCES_GRID_MIN_WIDTH = 1280;

export function SettingsPreferencesTab() {
  const { isReady, error, activeHousehold } = useSettingsReady();
  const { mode } = useExperienceMode();
  const { width } = useWindowDimensions();
  const grid = mode === 'desktop' && width >= PREFERENCES_GRID_MIN_WIDTH;

  if (!isReady) return <SettingsPage loading />;

  if (grid) {
    return (
      <SettingsPage error={error} wide>
        <PreferencesGrid />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage error={error}>
      <ModulePrefsPanel />
      <PreferencesFeatureLinks />
      {activeHousehold ? <AlertSettingsPanel /> : null}
      <TimerAlertSettingsPanel />
      {activeHousehold ? <LocationPanel /> : null}
      {activeHousehold ? <RolePreviewCard /> : null}
      <NewsTopicsLink />
      <StreamingServicesLink />
      {activeHousehold ? <CreatorPanel /> : null}
      {!activeHousehold ? <CreateJoinPanel /> : null}
      <LegalLinks />
    </SettingsPage>
  );
}

function PreferencesGrid() {
  const { activeHousehold } = useHousehold();
  const { modules, pages, homeTabs } = useModulePrefsSections();
  const featureLinks = usePreferenceLinks();
  const streamingCount = useStreamingServiceCount();
  const streamingSet = (streamingCount ?? 0) > 0;
  const discoverLinks: SettingsLink[] = [
    { key: 'news', title: 'News topics', label: 'Choose topics', href: '/settings/news' as Href },
    {
      key: 'streaming',
      title: 'Streaming services',
      meta: streamingSet ? undefined : 'Not set',
      label: streamingSet ? `Change services (${streamingCount})` : 'Choose services',
      href: '/settings/streaming' as Href,
    },
  ];

  return (
    <>
      <PairRow left={modules} right={homeTabs} />
      <PairRow left={pages} right={<LinkRowsCard links={featureLinks} />} />
      <PairRow
        left={activeHousehold ? <AlertSettingsPanel /> : null}
        right={<TimerAlertSettingsPanel />}
      />
      <PairRow
        left={activeHousehold ? <LocationPanel /> : null}
        right={<LinkRowsCard links={discoverLinks} />}
      />
      {activeHousehold ? <PairRow left={<CreatorPanel />} right={<RolePreviewCard />} /> : null}
      {!activeHousehold ? <CreateJoinPanel /> : null}
      <LegalLinks />
    </>
  );
}

/** Two equal columns; cards stretch so both halves end level. Empty half stays empty. */
function PairRow({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <View style={styles.splitRow}>
      <View style={styles.splitCol}>
        <CardFill>{left}</CardFill>
      </View>
      <View style={styles.splitCol}>
        <CardFill>{right}</CardFill>
      </View>
    </View>
  );
}

export function SettingsDeveloperTab() {
  const { isReady, error } = useSettingsReady();
  const access = useDeveloperSettingsAccess();

  if (!isReady || !access.ready) return <SettingsPage loading />;

  if (!access.showTab) {
    return (
      <SettingsPage error={error}>
        <EmptyCard title="Developer tools are unavailable on this account" />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage error={error}>
      {access.isStaff ? <DeveloperAlertsPanel /> : null}
      <StaffSettingsLink />
      <RecipeImageUploadLink />
    </SettingsPage>
  );
}

function EmptyCard({ title }: { title: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
  },
  emptyTitle: {
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '600',
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 16,
    width: '100%',
  },
  splitCol: {
    flex: 1,
    minWidth: 0,
  },
});