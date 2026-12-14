import { Link } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/src/features/shell/theme';
import { CONTACT_EMAIL, CONTACT_MAILTO } from '@/src/features/site/site';
import { Eyebrow, SitePage } from '@/src/features/site/SiteChrome';

const FAQ: readonly { q: string; a: string }[] = [
  {
    q: 'How do I invite someone to my household?',
    a: 'Go to Settings → Household and create an invite link. You choose their role (admin, adult, teen, or child) before they join.',
  },
  {
    q: 'Can I hide modules I don’t use?',
    a: 'Yes. Settings → Preferences lets each person turn modules on or off. Hidden modules keep their data and come back when you turn them on again.',
  },
  {
    q: 'Who can see my food log, sleep, and mood?',
    a: 'Only you, by default. Settings → Preferences → Privacy lets you share individual items, like steps or your food log, with your household.',
  },
  {
    q: 'How do I connect Google Calendar?',
    a: 'Settings → Connections → Google Calendar. Pick the calendars to sync. Disconnecting deletes the stored access tokens.',
  },
  {
    q: 'How do I connect an AI assistant?',
    a: 'Settings → Connections. Follow the steps for Claude, ChatGPT, or another supported assistant. AI features are off until you turn them on.',
  },
  {
    q: 'How do I delete my account?',
    a: 'Settings → Household → Delete my account. This is immediate and cannot be undone. You can also email us. Full details are on the data deletion page.',
  },
  {
    q: 'Is Kinexus free?',
    a: 'Yes, Kinexus is free while in early access.',
  },
];

export default function SupportScreen() {
  return (
    <SitePage maxWidth={760}>
      <View style={styles.head}>
        <Eyebrow>Support</Eyebrow>
        <Text style={styles.title}>How can we help?</Text>
        <Text style={styles.lede}>Email us and a real person will reply, usually within two business days.</Text>
      </View>

      <Pressable
        onPress={() => Linking.openURL(`${CONTACT_MAILTO}?subject=${encodeURIComponent('Kinexus support')}`)}
        style={({ pressed }) => [styles.contactCard, pressed && styles.pressed]}
        accessibilityRole="link">
        <Text style={styles.contactLabel}>Email support</Text>
        <Text style={styles.contactEmail}>{CONTACT_EMAIL}</Text>
        <Text style={styles.contactHint}>
          For bugs, include your device, browser or app version, and what you were doing.
        </Text>
      </Pressable>

      <Text style={styles.sectionTitle}>Common questions</Text>
      <View style={styles.faq}>
        {FAQ.map((item) => (
          <FaqItem key={item.q} q={item.q} a={item.a} />
        ))}
      </View>

      <Text style={styles.sectionTitle}>Policies</Text>
      <View style={styles.links}>
        <Link href="/privacy">
          <Text style={styles.link}>Privacy Policy →</Text>
        </Link>
        <Link href="/terms">
          <Text style={styles.link}>Terms of Service →</Text>
        </Link>
        <Link href="/data-deletion">
          <Text style={styles.link}>Delete your account and data →</Text>
        </Link>
      </View>
    </SitePage>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.faqItem}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={styles.faqQ}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}>
        <Text style={styles.faqQText}>{q}</Text>
        <Text style={styles.faqToggle}>{open ? '–' : '+'}</Text>
      </Pressable>
      {open ? <Text style={styles.faqA}>{a}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.88 },
  head: { marginTop: 56, marginBottom: space.lg },
  title: { color: colors.text, fontSize: 36, fontWeight: '800', letterSpacing: -0.5 },
  lede: { marginTop: 10, color: colors.textMuted, fontSize: 16, lineHeight: 25 },
  contactCard: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.lg,
    padding: 22,
    gap: 4,
  },
  contactLabel: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  contactEmail: { color: colors.text, fontSize: 22, fontWeight: '700' },
  contactHint: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: 4 },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 48, marginBottom: 14 },
  faq: { borderTopWidth: 1, borderTopColor: colors.border },
  faqItem: { borderBottomWidth: 1, borderBottomColor: colors.border },
  faqQ: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, gap: 16 },
  faqQText: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  faqToggle: { color: colors.accent, fontSize: 22, fontWeight: '600', width: 20, textAlign: 'center' },
  faqA: { color: colors.textMuted, fontSize: 15, lineHeight: 23, paddingBottom: 16, paddingRight: 36 },
  links: { gap: 12 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
