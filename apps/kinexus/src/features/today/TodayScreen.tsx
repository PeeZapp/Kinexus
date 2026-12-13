import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Btn } from '@/src/features/household/ui';
import { ErrorBanner, LoadingState } from '@/src/features/shell/states';
import { colors, space } from '@/src/features/shell/theme';
import {
  jointSessionNeedsAlert,
  loadMyJointSessions,
} from '@/src/features/train/joint-sessions-api';
import { DailyHud } from '@/src/features/today/DailyHud';
import { NewsCard } from '@/src/features/today/NewsCatchup';
import { WeatherReadout, WeatherSheet } from '@/src/features/today/WeatherSheet';
import { EMPTY_OVERVIEW, loadOverviewPrefs, persistOverviewPrefs, type OverviewPrefs } from '@/src/features/today/prefs';
import { MorePuzzles, SudokuCard } from '@/src/features/today/puzzles/PuzzlesCard';
import { WordleCard } from '@/src/features/today/WordleCard';
import type { AuthUser } from '@/src/lib/auth';
import { useAuth } from '@/src/lib/auth';
import { useExperienceMode } from '@/src/lib/experience-mode';

export function TodayScreen() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['overview-prefs', user?.id],
    enabled: Boolean(user),
    queryFn: () => loadOverviewPrefs(user!),
  });

  if (!user || query.isLoading) return <LoadingState label="Opening Today…" />;
  if (query.isError) {
    return (
      <View style={styles.fallback}>
        <ErrorBanner message={query.error instanceof Error ? query.error.message : 'Could not load your overview.'} />
        <Btn label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const prefs = query.data ?? EMPTY_OVERVIEW;
  const newsKey = JSON.stringify({ interests: prefs.newsInterests, topics: prefs.topicPriorities });
  return <TodayBody key={`${user.id}:${newsKey}`} user={user} initial={prefs} />;
}

function TodayBody({ user, initial }: { user: AuthUser; initial: OverviewPrefs }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const [prefs, setPrefs] = useState(initial);
  const jointAlerts = useQuery({
    queryKey: ['train-joint-alerts', user.id],
    enabled: Boolean(user.id) && !user.isDevBypass,
    queryFn: async () => {
      const sessions = await loadMyJointSessions(user.id);
      return sessions
        .map((session) => jointSessionNeedsAlert(session, user.id))
        .filter((message): message is string => Boolean(message));
    },
    staleTime: 60_000,
  });
  const prefsRef = useRef(initial);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [pickingPlace, setPickingPlace] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newsSelectDock, setNewsSelectDock] = useState<ReactNode>(null);
  const [onToday, setOnToday] = useState(true);
  const queue = useRef(Promise.resolve());
  const revision = useRef(0);

  const commit = (update: (current: OverviewPrefs) => OverviewPrefs) => {
    const next = update(prefsRef.current);
    const rev = ++revision.current;
    prefsRef.current = next;
    setPrefs(next);
    setSaveError(null);
    setSaving(true);
    queryClient.setQueryData<OverviewPrefs>(['overview-prefs', user.id], (cached) => update(cached ?? next));
    queue.current = queue.current.catch(() => undefined).then(async () => {
      try {
        const saved = await persistOverviewPrefs(user, update);
        if (rev === revision.current) {
          queryClient.setQueryData(['overview-prefs', user.id], saved);
          setSaving(false);
        }
      } catch (err: unknown) {
        if (rev !== revision.current) return;
        setSaving(false);
        setSaveError(err instanceof Error ? err.message : 'Could not save your overview.');
      }
    });
  };

  return (
    <View style={styles.shell}>
      {newsSelectDock}
      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, desktop && styles.contentDesktop]}>
        {(jointAlerts.data ?? []).map((message, index) => (
          <Pressable
            key={`joint-${index}`}
            accessibilityRole="button"
            onPress={() => router.push('/train' as Href)}
            style={styles.trainAlert}>
            <ErrorBanner message={message} />
            <Text style={styles.trainAlertAction}>Open Train plan</Text>
          </Pressable>
        ))}
        <DailyHud
          user={user}
          desktop={desktop}
          onDayChange={(_date, isToday) => {
            setOnToday(isToday);
            if (!isToday) setNewsSelectDock(null);
          }}
          weather={
            <WeatherReadout
              place={prefs.weather}
              onPress={() => {
                setPickingPlace(prefs.weather == null);
                setWeatherOpen(true);
              }}
            />
          }
        />
        <WeatherSheet
          visible={weatherOpen}
          place={prefs.weather}
          pickingPlace={pickingPlace}
          saving={saving}
          saveError={saveError}
          onClose={() => {
            setWeatherOpen(false);
            setPickingPlace(false);
          }}
          onChangePlace={() => setPickingPlace(true)}
          onBackToForecast={() => setPickingPlace(false)}
          onPick={(weather) => {
            commit((current) => ({ ...current, weather }));
            setPickingPlace(false);
          }}
        />

        {onToday ? (
          desktop ? (
            <View style={styles.gameRow}>
              <View style={styles.gameSlot}>
                <WordleCard />
              </View>
              <View style={styles.gameSlot}>
                <SudokuCard />
              </View>
            </View>
          ) : (
            <WordleCard />
          )
        ) : null}
        {onToday ? <MorePuzzles includeSudoku={!desktop} /> : null}
        {onToday ? (
          <NewsCard
            interests={prefs.newsInterests}
            topicPriorities={prefs.topicPriorities}
            onSelectDock={setNewsSelectDock}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.md,
    paddingTop: space.lg,
    paddingBottom: 48,
    gap: 16,
  },
  contentDesktop: {
    paddingHorizontal: 40,
    paddingTop: 36,
    maxWidth: 1080,
    width: '100%',
    alignSelf: 'center',
  },
  trainAlert: {
    gap: 6,
    marginBottom: 4,
  },
  trainAlertAction: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  fallback: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: space.lg,
    gap: 12,
  },
  gameRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  gameSlot: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
  },
});
