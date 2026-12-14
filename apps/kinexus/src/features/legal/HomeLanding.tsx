import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { colors, radius, space } from '@/src/features/shell/theme';
import { Eyebrow, SitePage } from '@/src/features/site/SiteChrome';

const MODULES = [
  { short: 'TD', name: 'Today', detail: 'Your day at a glance: tasks, tonight’s dinner, and a private journal.' },
  { short: 'CA', name: 'Calendar', detail: 'One shared family calendar, with optional Google Calendar sync.' },
  { short: 'ME', name: 'Meals', detail: 'Plan the week, keep your recipes, and build the shopping list automatically.' },
  { short: 'LI', name: 'Lists', detail: 'Checklists, wishlists, what to watch, what to read, and saved finds.' },
  { short: 'MN', name: 'Money', detail: 'Household budget, net worth, and optional bank feeds.' },
  { short: 'NU', name: 'Nutrition', detail: 'Food log, barcode scanning, goals, sleep, and mood. Private by default.' },
  { short: 'TR', name: 'Train', detail: 'Workouts, training plans, and timers for everyone in the house.' },
] as const;

const HOW = [
  {
    title: 'Bring your people',
    detail: 'Invite partners, adults, teens, and kids. Roles decide who sees and edits what.',
  },
  {
    title: 'Use only what you need',
    detail: 'Every module is optional. Turn on meals and lists today, add the rest when you want them.',
  },
  {
    title: 'Private by default',
    detail: 'Your journal, food log, sleep, and mood stay yours unless you choose to share them.',
  },
] as const;

const PROMISES = ['No ads', 'We never sell your data', 'Delete your account anytime'] as const;

export function HomeLanding() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const mid = width >= 640;

  return (
    <SitePage>
      {/* Hero */}
      <View style={[styles.hero, wide && styles.heroWide]}>
        <View style={[styles.heroCopy, wide && styles.heroCopyWide]}>
          <Eyebrow>For busy households</Eyebrow>
          <Text style={[styles.headline, !mid && styles.headlineSmall]}>
            Run the whole house from one calm place.
          </Text>
          <Text style={styles.lede}>
            Meals, calendar, lists, money, nutrition, and training, shared with the people you live with.
          </Text>
          <View style={styles.ctaRow}>
            <Link href="/sign-in" asChild>
              <Pressable style={styles.ctaPrimary}>
                <Text style={styles.ctaPrimaryLabel}>Create a free account</Text>
              </Pressable>
            </Link>
            <Link href="/sign-in" asChild>
              <Pressable style={styles.ctaSecondary}>
                <Text style={styles.ctaSecondaryLabel}>Sign in</Text>
              </Pressable>
            </Link>
          </View>
          <Text style={styles.heroNote}>Works in your browser today. iPhone and Android apps coming soon.</Text>
        </View>
        <HeroPreview />
      </View>

      {/* Modules */}
      <View style={styles.section}>
        <Eyebrow>What’s inside</Eyebrow>
        <Text style={styles.sectionTitle}>Seven tools that talk to each other.</Text>
        <Text style={styles.sectionLede}>
          Plan dinner and it lands on Today and the shopping list. Log a workout and Nutrition knows.
        </Text>
        <View style={styles.grid}>
          {MODULES.map((mod) => (
            <View key={mod.name} style={[styles.tile, { width: wide ? '31.9%' : mid ? '48.7%' : '100%' }]}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{mod.short}</Text>
              </View>
              <Text style={styles.tileTitle}>{mod.name}</Text>
              <Text style={styles.tileDetail}>{mod.detail}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* How households work */}
      <View style={styles.section}>
        <Eyebrow>How it works</Eyebrow>
        <Text style={styles.sectionTitle}>Built around a household, not a single user.</Text>
        <View style={[styles.howRow, !mid && styles.stack]}>
          {HOW.map((item, index) => (
            <View key={item.title} style={styles.howItem}>
              <Text style={styles.howNumber}>{String(index + 1).padStart(2, '0')}</Text>
              <Text style={styles.howTitle}>{item.title}</Text>
              <Text style={styles.howDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* AI */}
      <View style={[styles.band, wide && styles.bandWide]}>
        <View style={styles.bandCopy}>
          <Eyebrow>Optional AI</Eyebrow>
          <Text style={styles.sectionTitle}>Ask your assistant to plan the week.</Text>
          <Text style={styles.sectionLede}>
            Connect Claude, ChatGPT, or another assistant and let it read your plans, add meals, or build a shopping
            list. Changes are shown to you before anything is saved. Off until you turn it on.
          </Text>
        </View>
        <View style={styles.chat}>
          <View style={[styles.bubble, styles.bubbleUser]}>
            <Text style={styles.bubbleUserText}>Plan dinners for next week. Nothing with nuts.</Text>
          </View>
          <View style={[styles.bubble, styles.bubbleBot]}>
            <Text style={styles.bubbleBotText}>Here are 7 nut-free dinners. Add them and the shopping list?</Text>
          </View>
          <View style={styles.chip}>
            <Text style={styles.chipText}>Preview · 7 meals · 34 items</Text>
          </View>
        </View>
      </View>

      {/* Promises */}
      <View style={styles.section}>
        <Eyebrow>Your data</Eyebrow>
        <Text style={styles.sectionTitle}>Your household’s business stays yours.</Text>
        <View style={[styles.promiseRow, !mid && styles.stack]}>
          {PROMISES.map((p) => (
            <View key={p} style={styles.promise}>
              <View style={styles.tick} />
              <Text style={styles.promiseText}>{p}</Text>
            </View>
          ))}
        </View>
        <Link href="/privacy">
          <Text style={styles.inlineLink}>Read the privacy policy →</Text>
        </Link>
      </View>

      {/* Get the app */}
      <View style={styles.section}>
        <Eyebrow>Get Kinexus</Eyebrow>
        <View style={[styles.platformRow, !mid && styles.stack]}>
          <Platform name="Web" status="Available now" live />
          <Platform name="iPhone & iPad" status="Coming soon" />
          <Platform name="Android" status="Coming soon" />
        </View>
      </View>

      {/* Final CTA */}
      <View style={styles.finalCta}>
        <Text style={[styles.sectionTitle, styles.center]}>Get the house in order.</Text>
        <Text style={[styles.sectionLede, styles.center]}>Free while in early access.</Text>
        <Link href="/sign-in" asChild>
          <Pressable style={styles.ctaPrimaryCentered}>
            <Text style={styles.ctaPrimaryLabel}>Create a free account</Text>
          </Pressable>
        </Link>
      </View>
    </SitePage>
  );
}

function Platform({ name, status, live = false }: { name: string; status: string; live?: boolean }) {
  return (
    <View style={[styles.platform, live && styles.platformLive]}>
      <Text style={styles.platformName}>{name}</Text>
      <Text style={[styles.platformStatus, live && styles.platformStatusLive]}>{status}</Text>
    </View>
  );
}

/** Illustrative "Today" card stack: no data, purely visual. */
function HeroPreview() {
  return (
    <View style={styles.preview} accessible={false}>
      <View style={styles.previewCard}>
        <Text style={styles.previewLabel}>TODAY · TUE</Text>
        <Text style={styles.previewTitle}>Good morning</Text>
        <PreviewRow tag="ME" text="Dinner · Lemon chicken traybake" />
        <PreviewRow tag="CA" text="4:30 pm · Swim lessons" />
        <PreviewRow tag="LI" text="Shopping · 12 items left" />
        <PreviewRow tag="TR" text="Upper body · 40 min" />
      </View>
      <View style={styles.previewStats}>
        <PreviewStat value="1,640" label="kcal" />
        <PreviewStat value="7h 20m" label="sleep" />
        <PreviewStat value="$412" label="left this week" />
      </View>
    </View>
  );
}

function PreviewRow({ tag, text }: { tag: string; text: string }) {
  return (
    <View style={styles.previewRow}>
      <View style={styles.previewTag}>
        <Text style={styles.previewTagText}>{tag}</Text>
      </View>
      <Text style={styles.previewRowText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function PreviewStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.previewStat}>
      <Text style={styles.previewStatValue}>{value}</Text>
      <Text style={styles.previewStatLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.88 },
  stack: { flexDirection: 'column' },
  center: { textAlign: 'center' },
  ctaPrimaryCentered: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 24,
    minHeight: 50,
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 18,
  },

  hero: { paddingTop: 56, paddingBottom: 24, gap: space.xl },
  heroWide: { flexDirection: 'row', alignItems: 'center', paddingTop: 88, paddingBottom: 56 },
  heroCopy: { gap: 0 },
  heroCopyWide: { flex: 1.1 },
  headline: {
    color: colors.text,
    fontSize: 52,
    lineHeight: 58,
    fontWeight: '800',
    letterSpacing: -1,
    maxWidth: 580,
  },
  headlineSmall: { fontSize: 36, lineHeight: 42, letterSpacing: -0.5 },
  lede: { marginTop: space.md, color: colors.textMuted, fontSize: 18, lineHeight: 28, maxWidth: 520 },
  ctaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: space.lg },
  ctaPrimary: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 24,
    minHeight: 50,
    justifyContent: 'center',
  },
  ctaPrimaryLabel: { color: colors.bg, fontSize: 16, fontWeight: '800' },
  ctaSecondary: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 24,
    minHeight: 50,
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
  },
  ctaSecondaryLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  heroNote: { marginTop: space.md, color: colors.textDim, fontSize: 13 },

  preview: { flex: 1, gap: 12, maxWidth: 440, width: '100%', alignSelf: 'center' },
  previewCard: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 20,
    gap: 10,
    shadowColor: colors.accent,
    shadowOpacity: 0.12,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 12 },
  },
  previewLabel: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  previewTitle: { color: colors.text, fontSize: 22, fontWeight: '700', marginBottom: 4 },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  previewTag: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTagText: { color: colors.accent, fontSize: 11, fontWeight: '800' },
  previewRowText: { color: colors.text, fontSize: 14, flex: 1 },
  previewStats: { flexDirection: 'row', gap: 10 },
  previewStat: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  previewStatValue: { color: colors.text, fontSize: 17, fontWeight: '800' },
  previewStatLabel: { color: colors.textDim, fontSize: 12, marginTop: 2 },

  section: { marginTop: 72 },
  sectionTitle: { color: colors.text, fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.5 },
  sectionLede: { marginTop: 10, color: colors.textMuted, fontSize: 16, lineHeight: 25, maxWidth: 620 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: space.lg },
  tile: {
    flexGrow: 0,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 20,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  badgeText: { color: colors.accent, fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  tileTitle: { color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: 6 },
  tileDetail: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },

  howRow: { flexDirection: 'row', gap: space.lg, marginTop: space.lg },
  howItem: { flex: 1, borderTopWidth: 2, borderTopColor: colors.accentMuted, paddingTop: 16 },
  howNumber: { color: colors.accent, fontSize: 13, fontWeight: '800', marginBottom: 8 },
  howTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  howDetail: { color: colors.textMuted, fontSize: 15, lineHeight: 23 },

  band: {
    marginTop: 72,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    padding: 28,
    gap: space.lg,
  },
  bandWide: { flexDirection: 'row', alignItems: 'center', padding: 44 },
  bandCopy: { flex: 1 },
  chat: { flex: 1, gap: 10, maxWidth: 420, width: '100%', alignSelf: 'center' },
  bubble: { borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, maxWidth: '88%' },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: colors.accent },
  bubbleUserText: { color: colors.bg, fontSize: 14, fontWeight: '600' },
  bubbleBot: { alignSelf: 'flex-start', backgroundColor: colors.bgHover },
  bubbleBotText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  chip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  chipText: { color: colors.accent, fontSize: 12, fontWeight: '700' },

  promiseRow: { flexDirection: 'row', gap: 14, marginTop: space.lg, marginBottom: space.md },
  promise: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 16,
  },
  tick: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  promiseText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  inlineLink: { color: colors.accent, fontSize: 15, fontWeight: '700' },

  platformRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  platform: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 18,
    backgroundColor: colors.bgElevated,
  },
  platformLive: { borderColor: colors.accentMuted },
  platformName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  platformStatus: { color: colors.textDim, fontSize: 13, marginTop: 4 },
  platformStatusLive: { color: colors.accent, fontWeight: '700' },

  finalCta: {
    marginTop: 88,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 48,
    borderRadius: radius.xl,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    paddingHorizontal: space.lg,
  },
});
