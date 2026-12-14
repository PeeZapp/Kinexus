import { Link, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMark } from '@/src/features/shell/AppMark';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { CONTACT_EMAIL, CONTACT_MAILTO, FOOTER_LINKS, SITE_NAV } from '@/src/features/site/site';

export const SITE_MAX_WIDTH = 1080;

/** Scrollable public page with the shared site header and footer. */
export function SitePage({ children, maxWidth = SITE_MAX_WIDTH }: { children: ReactNode; maxWidth?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 0) }}>
      <SiteHeader />
      <View style={[styles.body, { maxWidth }]}>{children}</View>
      <SiteFooter />
    </ScrollView>
  );
}

/** Signed-in visitors get "Back to app" instead of "Sign in" (no browser back button in the native app). */
export function SiteHeader() {
  const { width } = useWindowDimensions();
  const compact = width < 560;
  const { user } = useAuth();
  const router = useRouter();

  function backToApp() {
    if (router.canGoBack()) router.back();
    else router.replace('/today');
  }

  return (
    <View style={styles.headerWrap}>
      <View style={styles.header}>
        <Link href="/" asChild>
          <Pressable style={styles.brand} accessibilityRole="link" accessibilityLabel="Kinexus home">
            <AppMark size={34} />
            <Text style={styles.brandName}>Kinexus</Text>
          </Pressable>
        </Link>
        <View style={styles.nav}>
          {!compact
            ? SITE_NAV.map((item) => (
                <Link key={item.href} href={item.href}>
                  <Text style={styles.navLink}>{item.label}</Text>
                </Link>
              ))
            : null}
          {user ? (
            <Pressable style={styles.navCta} onPress={backToApp} accessibilityRole="button">
              <Text style={styles.navCtaLabel}>Back to app</Text>
            </Pressable>
          ) : (
            <Link href="/sign-in" asChild>
              <Pressable style={styles.navCta}>
                <Text style={styles.navCtaLabel}>Sign in</Text>
              </Pressable>
            </Link>
          )}
        </View>
      </View>
    </View>
  );
}

export function SiteFooter() {
  const { user } = useAuth();
  const links = user ? FOOTER_LINKS.filter((item) => item.href !== '/') : FOOTER_LINKS;
  return (
    <View style={styles.footerWrap}>
      <View style={styles.footer}>
        <View style={styles.footerBrand}>
          <View style={styles.brand}>
            <AppMark size={28} />
            <Text style={styles.footerName}>Kinexus</Text>
          </View>
          <Text style={styles.footerTag}>The household suite.</Text>
        </View>
        <View style={styles.footerLinks}>
          {links.map((item) => (
            <Link key={item.href} href={item.href}>
              <Text style={styles.footerLink}>{item.label}</Text>
            </Link>
          ))}
          <Pressable onPress={() => Linking.openURL(CONTACT_MAILTO)} accessibilityRole="link">
            <Text style={styles.footerLink}>{CONTACT_EMAIL}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={styles.copyright}>© {new Date().getFullYear()} Kinexus. Made in Australia.</Text>
    </View>
  );
}

/** Small uppercase label above a section heading. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { width: '100%', alignSelf: 'center', paddingHorizontal: space.lg },
  headerWrap: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg,
  },
  header: {
    width: '100%',
    maxWidth: SITE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandName: { color: colors.text, fontSize: 19, fontWeight: '700', letterSpacing: 0.3 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  navLink: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  navCta: {
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  navCtaLabel: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.85 },
  footerWrap: {
    marginTop: 72,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bgSidebar,
    paddingBottom: space.xl,
  },
  footer: {
    width: '100%',
    maxWidth: SITE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: space.lg,
  },
  footerBrand: { gap: 8, minWidth: 200 },
  footerName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  footerTag: { color: colors.textDim, fontSize: 13 },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'center', maxWidth: 620 },
  footerLink: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  copyright: {
    width: '100%',
    maxWidth: SITE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    marginTop: space.lg,
    color: colors.textDim,
    fontSize: 12,
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
});
