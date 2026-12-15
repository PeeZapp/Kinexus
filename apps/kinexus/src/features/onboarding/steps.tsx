import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { AlertSettingsPanel } from '@/src/features/alerts/AlertSettingsPanel';
import { ConnectedAiChats } from '@/src/features/connectors/ConnectedAiChats';
import { listMcpConnections } from '@/src/features/connectors/connections-api';
import { aiChatPlatformById, AI_CHAT_PLATFORMS, chatOpenUrlForPlatform } from '@/src/features/connectors/platforms';
import { GoogleCalendarPanel } from '@/src/features/household/GoogleCalendarPanel';
import { HouseholdSettingsSection } from '@/src/features/household/household-settings';
import { ProfileSection } from '@/src/features/household/profile-settings';
import { setupStateFromLines } from '@/src/features/finances/budget/edit/edit-model';
import { BudgetSetupWizard } from '@/src/features/finances/budget/setup/BudgetSetupWizard';
import { useBankFeed } from '@/src/features/finances/budget/use-bank-feed';
import { useFinancesSync } from '@/src/features/finances/use-finances-sync';
import { CreateJoinPanel } from '@/src/features/household/sections';
import { Btn, Card } from '@/src/features/household/ui';
import { UnitsSettings } from '@/src/features/household/UnitsSettings';
import { FoodSettingsScreen } from '@/src/features/meals/food/FoodSettingsScreen';
import { MealsWeekProvider } from '@/src/features/meals/MealsWeekContext';
import { AppImportScreen } from '@/src/features/meals/recipes/app-import/AppImportScreen';
import { GoalsScreen } from '@/src/features/nutrition/GoalsScreen';
import { isPagedModuleKey, pagesForModule } from '@/src/features/shell/module-pages';
import { MODULES, roleAllowedPlaceableKeys, type NavPrimaryModuleKey } from '@/src/features/shell/modules';
import { colors, radius, space } from '@/src/features/shell/theme';
import { StreamingServicesScreen } from '@/src/features/stash/watchlist/StreamingServicesSettings';
import { TimerAlertSettingsPanel } from '@/src/features/timers/TimerAlertSettingsPanel';
import { TrainSettingsScreen } from '@/src/features/train/TrainSettingsScreen';
import { useHousehold } from '@/src/lib/household';
import type { useModulePrefs } from '@/src/lib/use-module-prefs';

import { applyAiFirst, isAiFirst } from './ai-first';
import { ModuleGuideSheet } from './ModuleGuideSheet';
import { RecipeLibraryPicker } from './RecipeLibraryPicker';
import type { SectionKey } from './sections';
import { markSetupReturn } from './step-context';

export type ModulePrefsApi = ReturnType<typeof useModulePrefs>;

function Scroll({ children }: { children: ReactNode }) {
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

function WelcomeStep() {
  const { activeHousehold } = useHousehold();
  return (
    <Scroll>
      <ProfileSection aside={<UnitsSettings />} />
      {!activeHousehold ? <CreateJoinPanel /> : null}
    </Scroll>
  );
}

function ModulesStep({ prefs }: { prefs: ModulePrefsApi }) {
  const { role } = useHousehold();
  const keys = roleAllowedPlaceableKeys(role);
  const [openKey, setOpenKey] = useState<NavPrimaryModuleKey | null>(null);
  return (
    <>
      <Scroll>
        {keys.map((key) => {
          const mod = MODULES.find((item) => item.key === key)!;
          const on = prefs.enabledKeys.includes(key);
          const pages = on && isPagedModuleKey(key) ? pagesForModule(key) : [];
          const pageOn = isPagedModuleKey(key) ? new Set(prefs.pageKeys(key)) : new Set<string>();
          return (
            <Card key={key} style={[styles.moduleCard, on && styles.moduleCardOn]}>
              <View style={styles.row}>
                <Pressable
                  onPress={() => setOpenKey(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${mod.label} details`}
                  style={({ pressed }) => [styles.fill, pressed && styles.pressed]}>
                  <Text style={styles.moduleTitle}>{mod.label}</Text>
                  <Text style={styles.muted}>{mod.description}</Text>
                </Pressable>
                <Switch
                  value={on}
                  onValueChange={() => void prefs.toggleModule(key)}
                  trackColor={{ true: colors.accentMuted, false: colors.border }}
                  thumbColor={on ? colors.accent : colors.textMuted}
                  accessibilityLabel={mod.label}
                />
              </View>
              {pages.length > 0 ? (
                <View style={styles.chips}>
                  {pages.map((page) => (
                    <Chip
                      key={page.key}
                      label={page.label}
                      on={pageOn.has(page.key)}
                      onPress={() => void prefs.togglePage(key, page.key)}
                    />
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })}
      </Scroll>
      <ModuleGuideSheet moduleKey={openKey} prefs={prefs} onClose={() => setOpenKey(null)} />
    </>
  );
}

const TRY_PROMPTS: { module: NavPrimaryModuleKey | 'today'; prompt: string }[] = [
  { module: 'today', prompt: "What's on for me today?" },
  { module: 'meals', prompt: 'Plan dinners this week from our Kinexus recipes and add what we need to the shopping list.' },
  { module: 'train', prompt: 'Build me a 30 minute upper-body workout in Kinexus.' },
  { module: 'nutrition', prompt: 'Log a chicken salad for lunch in Kinexus.' },
  { module: 'finances', prompt: 'How much have we spent on groceries this month in Kinexus?' },
  { module: 'lists', prompt: 'Add Dune to my Kinexus readlist.' },
  { module: 'calendar', prompt: "What's on the Kinexus calendar this weekend?" },
];

function AiStep({ prefs }: { prefs: ModulePrefsApi }) {
  const [platformId, setPlatformId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      void listMcpConnections()
        .then((rows) => {
          if (cancelled) return;
          const live = rows.find((row) => !row.revokedAt && aiChatPlatformById(row.platform));
          setPlatformId(live?.platform ?? null);
        })
        .catch(() => undefined);
    load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const platform = (platformId && aiChatPlatformById(platformId)) || AI_CHAT_PLATFORMS[0];
  const enabled = new Set<string>(['today', ...prefs.enabledKeys]);
  const prompts = TRY_PROMPTS.filter((item) => enabled.has(item.module));
  const aiFirst = isAiFirst(prefs.pagePrefs);

  return (
    <Scroll>
      <ConnectedAiChats />
      <Card style={styles.gap}>
        <Text style={styles.moduleTitle}>{platformId ? `Try it in ${platform.name}` : 'Try it'}</Text>
        <View style={styles.chips}>
          {prompts.map((item) => (
            <Chip
              key={item.prompt}
              label={item.prompt}
              onPress={() => void Linking.openURL(chatOpenUrlForPlatform(platform, item.prompt))}
            />
          ))}
        </View>
      </Card>
      <Card style={styles.row}>
        <View style={styles.fill}>
          <Text style={styles.moduleTitle}>AI-first</Text>
          <Text style={styles.muted}>Hide Generate, Pantry, Food log and Remix — ask your AI instead.</Text>
        </View>
        <Switch
          value={aiFirst}
          onValueChange={(on) => void prefs.setPagePrefs(applyAiFirst(prefs.pagePrefs, on))}
          trackColor={{ true: colors.accentMuted, false: colors.border }}
          thumbColor={aiFirst ? colors.accent : colors.textMuted}
          accessibilityLabel="AI-first"
        />
      </Card>
    </Scroll>
  );
}

function RecipesStep() {
  const [importing, setImporting] = useState(false);
  if (importing) {
    return (
      <View style={styles.fill}>
        <View style={styles.stepBar}>
          <Btn label="Back to recipes" variant="ghost" compact onPress={() => setImporting(false)} />
        </View>
        <AppImportScreen embedded />
      </View>
    );
  }
  return <RecipeLibraryPicker onImport={() => setImporting(true)} />;
}

/** Budget setup runs right here; its last button hands back to the next wizard step. */
function MoneyStep({ onComplete }: { onComplete: () => void }) {
  const finances = useFinancesSync();
  const bankFeedApi = useBankFeed();
  const params = useLocalSearchParams<{ bankFeed?: string }>();
  const [open, setOpen] = useState(false);
  const done = Boolean(finances.budget?.setupCompletedAt);

  // Bank consent comes back to this step (?bankFeed=…): carry on where the budget setup left off.
  const returnedFromBank = Boolean(params.bankFeed);
  useEffect(() => {
    if (returnedFromBank && finances.budget) setOpen(true);
  }, [finances.budget, returnedFromBank]);

  // Leaving for the bank: remember to come back to this step, not the Money page.
  const bankFeed = useMemo(
    () => ({
      ...bankFeedApi,
      connect: async (...args: Parameters<typeof bankFeedApi.connect>) => {
        await markSetupReturn('money');
        return bankFeedApi.connect(...args);
      },
    }),
    [bankFeedApi],
  );

  return (
    <Scroll>
      <Card style={styles.gap}>
        <Text style={styles.moduleTitle}>Budget</Text>
        {done ? <Text style={styles.muted}>✓ Set up</Text> : null}
        <Btn
          label={done ? 'Redo budget setup' : 'Set up budget'}
          variant={done ? 'secondary' : 'primary'}
          disabled={!finances.budget}
          onPress={() => setOpen(true)}
        />
      </Card>
      {finances.budget ? (
        <BudgetSetupWizard
          visible={open}
          finances={finances}
          bankFeed={bankFeed}
          seed={open && done && finances.lines.length > 0 ? setupStateFromLines(finances.lines) : null}
          finishLabel="Continue"
          onClose={() => setOpen(false)}
          onFinished={() => {
            setOpen(false);
            onComplete();
          }}
        />
      ) : null}
    </Scroll>
  );
}

function HouseholdStep() {
  const { members } = useHousehold();
  return (
    <Scroll>
      <HouseholdSettingsSection members={members} />
    </Scroll>
  );
}

export function SectionBody({
  section,
  prefs,
  onComplete,
}: {
  section: SectionKey;
  prefs: ModulePrefsApi;
  /** A step that ends in its own "done" (budget) moves the wizard on. */
  onComplete: () => void;
}) {
  switch (section) {
    case 'welcome':
      return <WelcomeStep />;
    case 'modules':
      return <ModulesStep prefs={prefs} />;
    case 'ai':
      return <AiStep prefs={prefs} />;
    case 'meals':
      return <FoodSettingsScreen />;
    case 'recipes':
      return (
        <MealsWeekProvider>
          <RecipesStep />
        </MealsWeekProvider>
      );
    case 'train':
      return <TrainSettingsScreen />;
    case 'nutrition':
      return <GoalsScreen />;
    case 'money':
      return <MoneyStep onComplete={onComplete} />;
    case 'lists':
      return <StreamingServicesScreen embedded />;
    case 'calendar':
      return (
        <Scroll>
          <GoogleCalendarPanel />
        </Scroll>
      );
    case 'alerts':
      return (
        <Scroll>
          <AlertSettingsPanel />
          <TimerAlertSettingsPanel />
        </Scroll>
      );
    case 'household':
      return <HouseholdStep />;
  }
}

function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
      <Text style={[styles.chipLabel, on && styles.chipLabelOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  scroll: {
    padding: space.md,
    gap: space.md,
    paddingBottom: space.xl,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
  },
  gap: { gap: space.sm },
  stepBar: { flexDirection: 'row', paddingHorizontal: space.md, paddingTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  moduleCard: { gap: space.sm, opacity: 0.75 },
  moduleCardOn: { opacity: 1, borderColor: colors.accentMuted },
  moduleTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    maxWidth: '100%',
    flexShrink: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: colors.bgElevated,
  },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  chipLabelOn: { color: colors.accent },
  pressed: { opacity: 0.7 },
});
