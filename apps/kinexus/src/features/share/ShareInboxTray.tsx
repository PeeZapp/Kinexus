import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useShareInbox, type ShareInboxItem, type ShareInboxKind } from '@/src/features/share/use-share-inbox';
import { colors, space } from '@/src/features/shell/theme';

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** "To sort" tray: links shared into Kinexus that still need a real title picked. */
export function ShareInboxTray({
  kind,
  onFind,
}: {
  kind: ShareInboxKind;
  onFind: (item: ShareInboxItem) => void;
}) {
  const inbox = useShareInbox(kind);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  if (inbox.items.length === 0) return null;

  return (
    <View style={styles.box}>
      <Pressable onPress={() => setOpen((value) => !value)} style={styles.header} hitSlop={6}>
        <Text style={styles.heading}>To sort ({inbox.items.length})</Text>
        <Text style={styles.toggle}>{open ? 'Hide' : 'Show'}</Text>
      </Pressable>
      {open
        ? inbox.items.map((item) => {
            const host = hostOf(item.url);
            const label = item.title || host || item.url || item.note || 'Shared link';
            return (
              <View key={item.id} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.title} numberOfLines={1}>
                    {label}
                  </Text>
                  {item.url && label !== item.url ? (
                    <Text style={styles.meta} numberOfLines={1}>
                      {item.url}
                    </Text>
                  ) : null}
                  {item.note ? (
                    <Text style={styles.meta} numberOfLines={2}>
                      {item.note}
                    </Text>
                  ) : null}
                </View>
                <Pressable onPress={() => onFind(item)} hitSlop={6}>
                  <Text style={styles.action}>Find</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setError(null);
                    void inbox.remove(item.id).catch((err) => {
                      setError(err instanceof Error ? err.message : 'Could not remove that');
                    });
                  }}
                  hitSlop={6}>
                  <Text style={styles.dismiss}>Remove</Text>
                </Pressable>
              </View>
            );
          })
        : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: space.md,
    marginTop: space.sm,
    padding: space.md,
    gap: space.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.bg,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { color: colors.text, fontSize: 15, fontWeight: '700' },
  toggle: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowText: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.textMuted, fontSize: 13 },
  action: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  dismiss: { color: colors.textMuted, fontSize: 14 },
  error: { color: colors.danger, fontSize: 13 },
});
