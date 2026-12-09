import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NewsHeadline, NewsSection, NewsTopicPriorities } from '@kinexus/domain';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';
import { fetchOverviewNews } from '@/src/features/today/api';
import {
  buildGrokBotNewsCatchupPrompt,
  buildNewsCatchupPrompt,
  headlineKey,
  loadNewsCatchupDestinations,
  NEWS_CATCHUP_LIMIT,
  openNewsCatchupDestination,
  stashNewsCatchup,
  summarizeNewsInApp,
  type NewsCatchupArticle,
  type NewsCatchupDestination,
} from '@/src/features/today/news-catchup';
import { useAiStatus } from '@/src/lib/ai-status-context';
import { useHousehold } from '@/src/lib/household';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

function headlineWhen(publishedAt: string | null): string | null {
  if (!publishedAt) return null;
  const then = Date.parse(publishedAt);
  if (!Number.isFinite(then)) return null;
  const hours = Math.max(0, Math.round((Date.now() - then) / 3_600_000));
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Yesterday' : `${days}d ago`;
}

type Phase = 'idle' | 'selecting' | 'destination' | 'generating' | 'report' | 'handoff';

export function NewsSelectDock({
  count,
  busy,
  onContinue,
}: {
  count: number;
  busy: boolean;
  onContinue: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={styles.selectFloatWrap}>
      <View style={styles.selectFloat}>
        <Btn
          label={busy ? 'Working…' : `Continue (${count})`}
          disabled={busy || count === 0}
          compact
          onPress={onContinue}
        />
      </View>
    </View>
  );
}

export function NewsCard({
  interests,
  topicPriorities,
  onSelectDock,
}: {
  interests: string[];
  topicPriorities: NewsTopicPriorities;
  /** Renders outside the page ScrollView so Continue can stick to the top while selecting. */
  onSelectDock?: (dock: ReactNode | null) => void;
}) {
  const router = useRouter();
  const { activeHousehold } = useHousehold();
  const { status: aiStatus } = useAiStatus();
  const householdId = activeHousehold?.id ?? null;

  const news = useQuery({
    queryKey: ['overview-news', interests.join('|'), JSON.stringify(topicPriorities)],
    enabled: interests.length > 0,
    queryFn: () => fetchOverviewNews(interests, topicPriorities),
    staleTime: 10 * 60 * 1000,
  });

  const destinationsQuery = useQuery({
    queryKey: ['news-catchup-destinations', householdId, aiStatus?.keySource, aiStatus?.hasKey, aiStatus?.blocked],
    queryFn: () => loadNewsCatchupDestinations({ householdId, aiStatus }),
    staleTime: 60_000,
  });

  const destinations = destinationsQuery.data ?? [];
  const canReport = destinations.length > 0 && (news.data?.some((s) => s.headlines.length > 0) ?? false);

  const [phase, setPhase] = useState<Phase>('idle');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [articles, setArticles] = useState<NewsCatchupArticle[]>([]);
  const [handoffNote, setHandoffNote] = useState<string | null>(null);

  const selectedHeadlines = useMemo(() => {
    const list: NewsHeadline[] = [];
    const seen = new Set<string>();
    for (const section of news.data ?? []) {
      for (const headline of section.headlines) {
        const key = headlineKey(headline);
        if (!selected.has(key) || seen.has(key)) continue;
        seen.add(key);
        list.push(headline);
      }
    }
    return list;
  }, [news.data, selected]);

  const resetCatchup = useCallback(() => {
    setPhase('idle');
    setSelected(new Set());
    setBusy(false);
    setError(null);
    setArticles([]);
    setHandoffNote(null);
  }, []);

  useEffect(() => {
    if (phase === 'idle') return;
    if (!canReport && phase === 'selecting') resetCatchup();
  }, [canReport, phase, resetCatchup]);

  const toggleHeadline = (headline: NewsHeadline) => {
    const key = headlineKey(headline);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
        return next;
      }
      if (next.size >= NEWS_CATCHUP_LIMIT) return prev;
      next.add(key);
      return next;
    });
  };

  const startReport = () => {
    setError(null);
    setSelected(new Set());
    setPhase('selecting');
  };

  const continueToDestination = () => {
    if (selectedHeadlines.length === 0) return;
    setError(null);
    if (destinations.length === 1) {
      void runDestination(destinations[0]!);
      return;
    }
    setPhase('destination');
  };

  const continueRef = useRef(continueToDestination);
  continueRef.current = continueToDestination;

  useEffect(() => {
    if (!onSelectDock) return;
    if (phase !== 'selecting') {
      onSelectDock(null);
      return;
    }
    onSelectDock(
      <NewsSelectDock
        count={selectedHeadlines.length}
        busy={busy}
        onContinue={() => continueRef.current()}
      />,
    );
    return () => onSelectDock(null);
  }, [onSelectDock, phase, selectedHeadlines.length, busy]);

  const runDestination = async (destination: NewsCatchupDestination) => {
    setError(null);
    setBusy(true);
    try {
      if (destination.kind === 'in_app') {
        if (!householdId) throw new Error('Household required');
        setPhase('generating');
        const result = await summarizeNewsInApp({ householdId, headlines: selectedHeadlines });
        setArticles(result.articles);
        setPhase('report');
        return;
      }

      await stashNewsCatchup(selectedHeadlines).catch(() => undefined);
      const prompt = buildNewsCatchupPrompt(selectedHeadlines);
      await Clipboard.setStringAsync(prompt);
      const openPrompt =
        destination.kind === 'grok_bot' ? buildGrokBotNewsCatchupPrompt(selectedHeadlines) : prompt;
      const { openedWithPrompt } = await openNewsCatchupDestination(destination, openPrompt);
      setHandoffNote(
        openedWithPrompt
          ? `Opened in ${destination.label}. Prompt is also on the clipboard if you need it.`
          : `Prompt copied. Paste it in ${destination.label}.`,
      );
      setPhase('handoff');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start that report.');
      setPhase(destinations.length === 1 ? 'selecting' : 'destination');
    } finally {
      setBusy(false);
    }
  };

  const selecting = phase === 'selecting' || phase === 'destination' || phase === 'generating' || phase === 'handoff';

  return (
    <View style={styles.card}>
      <View style={styles.newsHeader}>
        <View style={styles.newsHeaderCopy}>
          <Text style={styles.cardKicker}>News</Text>
          <Text style={styles.cardTitle}>Headlines you follow</Text>
        </View>
        <View style={styles.headerActions}>
          {canReport && phase === 'idle' ? (
            <Pressable accessibilityRole="button" onPress={startReport} style={styles.extrasBtn}>
              <Text style={styles.extrasBtnLabel}>Report</Text>
            </Pressable>
          ) : null}
          {selecting ? (
            <Pressable accessibilityRole="button" onPress={resetCatchup} style={styles.extrasBtn} disabled={busy}>
              <Text style={styles.extrasBtnLabel}>Cancel</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/settings/news' as Href)}
              style={styles.extrasBtn}>
              <Text style={styles.extrasBtnLabel}>{interests.length > 0 ? 'Topics' : 'Choose topics'}</Text>
            </Pressable>
          )}
        </View>
      </View>

      {phase === 'selecting' ? (
        <>
          <Text style={styles.cardBody}>
            Tick the articles to include ({selectedHeadlines.length}/{NEWS_CATCHUP_LIMIT}).
          </Text>
          {error ? <ErrorText message={error} /> : null}
        </>
      ) : null}

      {interests.length === 0 ? (
        <Text style={styles.cardBody}>
          Choose the topics you want here. Narrower picks, such as gaming, stay in Settings until you change them.
        </Text>
      ) : null}
      {news.isLoading ? <Text style={styles.cardBody}>Gathering headlines…</Text> : null}
      {news.isError ? (
        <ErrorText message={news.error instanceof Error ? news.error.message : 'Headlines are unavailable right now.'} />
      ) : null}

      {news.data?.map((section) => (
        <NewsSectionBlock
          key={section.interest}
          section={section}
          selecting={phase === 'selecting'}
          selected={selected}
          onToggle={toggleHeadline}
        />
      ))}

      {interests.length > 0 && phase === 'idle' ? (
        <Text style={styles.credit}>Headlines from Google News, across many outlets</Text>
      ) : null}

      <AppModal visible={phase === 'destination'} transparent animationType="fade" onRequestClose={() => setPhase('selecting')}>
        <Pressable style={styles.sheetBackdrop} onPress={() => !busy && setPhase('selecting')}>
          <Pressable onPress={() => undefined} accessibilityViewIsModal style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>Where to report</Text>
            <Text style={styles.cardBody}>{selectedHeadlines.length} articles selected</Text>
            {error ? <ErrorText message={error} /> : null}
            <View style={styles.destList}>
              {destinations.map((destination) => (
                <Pressable
                  key={`${destination.kind}:${destination.kind === 'chat' ? destination.platformId : destination.kind}`}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void runDestination(destination)}
                  style={styles.destRow}>
                  <Text style={styles.destLabel}>{destination.label}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </AppModal>

      <AppModal visible={phase === 'generating'} transparent animationType="fade" onRequestClose={() => undefined}>
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheetCard}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.sheetTitle}>Writing your report…</Text>
          </View>
        </View>
      </AppModal>

      <AppModal visible={phase === 'report'} transparent animationType="fade" onRequestClose={resetCatchup}>
        <Pressable style={styles.sheetBackdrop} onPress={resetCatchup}>
          <Pressable onPress={() => undefined} accessibilityViewIsModal style={[styles.sheetCard, styles.reportCard]}>
            <View style={styles.reportHeader}>
              <Text style={styles.sheetTitle}>Catch-up</Text>
              <Pressable onPress={resetCatchup} hitSlop={8}>
                <Text style={styles.extrasBtnLabel}>Done</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.reportScroll} contentContainerStyle={styles.reportBody}>
              {articles.map((article) => (
                <View key={article.url} style={styles.articleBlock}>
                  <Text style={styles.articleTitle}>{article.title}</Text>
                  <Text style={styles.articleSummary}>{article.summary}</Text>
                  <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(article.url)}>
                    <Text style={styles.articleLink}>Read article · {article.source}</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </AppModal>

      <AppModal visible={phase === 'handoff'} transparent animationType="fade" onRequestClose={resetCatchup}>
        <Pressable style={styles.sheetBackdrop} onPress={resetCatchup}>
          <Pressable onPress={() => undefined} accessibilityViewIsModal style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>Prompt ready</Text>
            <Text style={styles.cardBody}>{handoffNote}</Text>
            <Btn label="Done" onPress={resetCatchup} />
          </Pressable>
        </Pressable>
      </AppModal>
    </View>
  );
}

function NewsSectionBlock({
  section,
  selecting,
  selected,
  onToggle,
}: {
  section: NewsSection;
  selecting: boolean;
  selected: Set<string>;
  onToggle: (headline: NewsHeadline) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{section.interest}</Text>
      {section.error ? <Text style={styles.cardBody}>{section.error}</Text> : null}
      {section.headlines.map((headline) => {
        const when = headlineWhen(headline.publishedAt);
        const key = headlineKey(headline);
        const on = selected.has(key);
        if (selecting) {
          return (
            <View key={key} style={[styles.headline, styles.headlineSelect, on && styles.headlineSelected]}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => onToggle(headline)}
                style={styles.selectMain}>
                <View style={[styles.tick, on && styles.tickOn]}>
                  {on ? <Text style={styles.tickMark}>✓</Text> : null}
                </View>
                <View style={styles.selectCopy}>
                  <Text style={styles.headlineTitle}>{headline.title}</Text>
                  <Text style={styles.cardBody}>
                    {headline.source}
                    {when ? ` · ${when}` : ''}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="Open article"
                onPress={() => void Linking.openURL(headline.url)}
                hitSlop={8}
                style={styles.openLink}>
                <Text style={styles.openLinkLabel}>Open</Text>
              </Pressable>
            </View>
          );
        }
        return (
          <Pressable
            key={key}
            onPress={() => void Linking.openURL(headline.url)}
            accessibilityRole="link"
            style={styles.headline}>
            <Text style={styles.headlineTitle}>{headline.title}</Text>
            <Text style={styles.cardBody}>
              {headline.source}
              {when ? ` · ${when}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 12,
  },
  cardKicker: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  cardTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  cardBody: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  newsHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  newsHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'flex-end',
  },
  extrasBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extrasBtnLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  selectFloatWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    alignItems: 'center',
    paddingTop: 8,
    paddingHorizontal: space.md,
  },
  selectFloat: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.sm,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  section: {
    gap: 8,
    paddingTop: 4,
  },
  sectionLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  headline: {
    gap: 2,
    paddingVertical: 4,
  },
  headlineSelect: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    backgroundColor: colors.bgElevated,
  },
  headlineSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  selectMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  selectCopy: {
    flex: 1,
    gap: 2,
  },
  tick: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  tickOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  tickMark: {
    color: colors.bg,
    fontSize: 13,
    fontWeight: '800',
  },
  openLink: {
    paddingTop: 2,
    paddingHorizontal: 4,
  },
  openLinkLabel: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  headlineTitle: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  credit: {
    color: colors.textDim,
    fontSize: 12,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: space.lg,
  },
  sheetCard: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: 12,
  },
  reportCard: {
    maxHeight: '85%',
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  destList: {
    gap: 8,
  },
  destRow: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  destLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  reportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reportScroll: {
    flexGrow: 0,
  },
  reportBody: {
    gap: 16,
    paddingBottom: 8,
  },
  articleBlock: {
    gap: 8,
  },
  articleTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  articleSummary: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  articleLink: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '700',
  },
});
