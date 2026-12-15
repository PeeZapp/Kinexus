import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { STREAMING_SERVICE_LIMIT, tmdbImageUrl, type StreamingServiceOption } from '@kinexus/domain';

import { BackLink, Btn, Card, ErrorText, Pill } from '@/src/features/household/ui';
import { LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { listStreamingServices } from '@/src/features/stash/watchlist-api';
import {
  EMPTY_STREAMING_PREFS,
  loadWatchlistStreamingPrefs,
  saveWatchlistStreamingPrefs,
  type WatchlistStreamingPrefs,
} from '@/src/features/stash/watchlist-prefs';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useBackLink } from '@/src/lib/navigation';
import { useStepSave } from '@/src/features/onboarding/step-context';

/** Number of chosen streaming services (null while loading). */
export function useStreamingServiceCount(): number | null {
  const { user } = useAuth();
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!user) {
      setCount(0);
      return;
    }
    let cancelled = false;
    void loadWatchlistStreamingPrefs(user)
      .then((prefs) => {
        if (!cancelled) setCount(prefs.providerIds.length);
      })
      .catch(() => {
        if (!cancelled) setCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return count;
}

export function StreamingServicesLink() {
  const router = useRouter();
  const count = useStreamingServiceCount();
  const set = (count ?? 0) > 0;
  return (
    <Card>
      <Text style={styles.linkHeading}>Streaming services</Text>
      {!set ? <Text style={styles.linkMeta}>Not set</Text> : null}
      <Btn
        label={set ? `Change services (${count})` : 'Choose services'}
        onPress={() => router.push('/settings/streaming' as Href)}
      />
    </Card>
  );
}

/** `embedded`: shown inside the setup wizard, without its own back link. */
export function StreamingServicesScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const back = useBackLink('/settings/preferences' as Href, 'Preferences');
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const country = (activeHousehold?.country ?? 'AU').toUpperCase();

  const [prefs, setPrefs] = useState<WatchlistStreamingPrefs | null>(null);
  const prefsRef = useRef<WatchlistStreamingPrefs | null>(null);
  const [services, setServices] = useState<StreamingServiceOption[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const queue = useRef(Promise.resolve());
  // In setup: Next waits for the last toggle to finish saving.
  useStepSave(() => queue.current);

  useEffect(() => {
    if (!user) {
      setPrefs(EMPTY_STREAMING_PREFS);
      prefsRef.current = EMPTY_STREAMING_PREFS;
      return;
    }
    let cancelled = false;
    void loadWatchlistStreamingPrefs(user)
      .then((next) => {
        if (cancelled || prefsRef.current) return;
        prefsRef.current = next;
        setPrefs(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Could not load your streaming services');
        prefsRef.current = EMPTY_STREAMING_PREFS;
        setPrefs(EMPTY_STREAMING_PREFS);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    setLoadingServices(true);
    void listStreamingServices(country)
      .then((rows) => {
        if (!cancelled) setServices(rows);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setServices([]);
        setLoadError(err instanceof Error ? err.message : 'Could not load streaming services');
      })
      .finally(() => {
        if (!cancelled) setLoadingServices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country]);

  function commit(next: WatchlistStreamingPrefs) {
    prefsRef.current = next;
    setPrefs(next);
    if (!user) {
      setSaveError('Sign in to save your streaming services.');
      return;
    }
    const current = user;
    queue.current = queue.current.then(async () => {
      try {
        await saveWatchlistStreamingPrefs(current, next);
        setSaveError(null);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Could not save your streaming services');
      }
    });
  }

  function toggle(providerId: number) {
    if (!prefs) return;
    const selected = prefs.providerIds.includes(providerId);
    if (!selected && prefs.providerIds.length >= STREAMING_SERVICE_LIMIT) return;
    commit({
      ...prefs,
      providerIds: selected
        ? prefs.providerIds.filter((id) => id !== providerId)
        : [...prefs.providerIds, providerId],
    });
  }

  if (!prefs) {
    return (
      <View style={styles.fallback}>
        {loadError ? <ErrorText message={loadError} /> : <LoadingState label="Loading services…" />}
      </View>
    );
  }

  const known = new Set(services.map((service) => service.providerId));
  const missing = loadingServices ? [] : prefs.providerIds.filter((id) => !known.has(id));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {embedded ? null : <BackLink label={back.label} onPress={back.onPress} />}
      {embedded ? null : <Text style={styles.title}>Streaming services</Text>}

      <Text style={styles.section}>RECOMMENDATIONS</Text>
      <View style={styles.pills}>
        <Pill
          label="Only my services"
          active={prefs.recommendScope === 'subscribed'}
          onPress={() => commit({ ...prefs, recommendScope: 'subscribed' })}
        />
        <Pill
          label="Show all"
          active={prefs.recommendScope === 'all'}
          onPress={() => commit({ ...prefs, recommendScope: 'all' })}
        />
      </View>

      <Text style={styles.section}>SERVICES · {country}</Text>
      {loadingServices && services.length === 0 ? <Text style={styles.muted}>Loading…</Text> : null}
      <ErrorText message={saveError ?? loadError} />
      <View style={styles.grid}>
        {services.map((service) => {
          const selected = prefs.providerIds.includes(service.providerId);
          const logo = tmdbImageUrl(service.logoPath, 'w45');
          return (
            <Pressable
              key={service.providerId}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => toggle(service.providerId)}
              style={({ pressed }) => [styles.tile, selected && styles.tileActive, pressed && styles.tilePressed]}>
              {logo ? <Image source={{ uri: logo }} style={styles.logo} /> : <View style={styles.logo} />}
              <Text style={[styles.tileLabel, selected && styles.tileLabelActive]} numberOfLines={2}>
                {service.providerName}
              </Text>
            </Pressable>
          );
        })}
        {missing.map((id) => (
          <Pressable
            key={`missing-${id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: true }}
            onPress={() => toggle(id)}
            style={({ pressed }) => [styles.tile, styles.tileActive, pressed && styles.tilePressed]}>
            <View style={styles.logo} />
            <Text style={[styles.tileLabel, styles.tileLabelActive]} numberOfLines={2}>
              Saved service
            </Text>
          </Pressable>
        ))}
      </View>
      {!loadingServices && services.length === 0 && !loadError ? (
        <Text style={styles.muted}>No services listed for {country}.</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  linkHeading: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  linkMeta: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  fallback: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: space.lg,
    justifyContent: 'center',
  },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: 12, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  section: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 8,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { color: colors.textMuted, fontSize: 13 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '46%',
    maxWidth: '48.5%',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tileActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  tilePressed: { opacity: 0.82 },
  tileLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  tileLabelActive: { color: colors.accent },
  logo: { width: 28, height: 28, borderRadius: 6, backgroundColor: colors.bg },
});
