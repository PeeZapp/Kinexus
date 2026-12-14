import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, space } from '@/src/features/shell/theme';
import { SitePage } from '@/src/features/site/SiteChrome';

export type LegalSection = {
  title: string;
  paragraphs: string[];
};

export function LegalPage({
  title,
  updated,
  sections,
  otherHref,
  otherLabel,
}: {
  title: string;
  updated: string;
  sections: LegalSection[];
  otherHref: '/privacy' | '/terms' | '/data-deletion' | '/support';
  otherLabel: string;
}) {
  return (
    <SitePage maxWidth={760}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.meta}>Last updated {updated}</Text>
      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={styles.heading}>{section.title}</Text>
          {section.paragraphs.map((paragraph, index) => (
            <Text key={`${section.title}-${index}`} style={styles.body}>
              {paragraph}
            </Text>
          ))}
        </View>
      ))}
      <View style={styles.footer}>
        <Link href={otherHref}>
          <Text style={styles.link}>{otherLabel} →</Text>
        </Link>
      </View>
    </SitePage>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 56,
    marginBottom: 8,
  },
  meta: {
    color: colors.textDim,
    fontSize: 13,
    marginBottom: space.xl,
  },
  section: {
    marginBottom: space.lg,
  },
  heading: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  body: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 24,
    marginBottom: 10,
  },
  footer: {
    marginTop: space.md,
    paddingTop: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  link: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '700',
  },
});
