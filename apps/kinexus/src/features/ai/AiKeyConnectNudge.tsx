import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  AI_KEY_CAPABILITY_BULLETS,
  AI_KEY_TIPS_DISMISSED_QUERY_KEY,
  aiKeyNudgeCopy,
  loadAiKeyTipsDismissed,
  setAiKeyTipsDismissed,
  type AiKeyNudgeSection,
} from '@/src/features/ai/ai-key-nudge';
import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { useAiStatus } from '@/src/lib/ai-status-context';
import { useHousehold } from '@/src/lib/household';

export function AiKeyConnectNudge({ section }: { section: AiKeyNudgeSection }) {
  const { user } = useAuth();
  const { canManageHousehold } = useHousehold();
  const { status } = useAiStatus();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [infoOpen, setInfoOpen] = useState(false);

  const dismissed = useQuery({
    queryKey: [...AI_KEY_TIPS_DISMISSED_QUERY_KEY, user?.id],
    queryFn: () => loadAiKeyTipsDismissed(user!.id),
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  });

  if (!user?.id || dismissed.isLoading || !status) return null;
  if (status.blocked) return null;
  if (status.hasKey) return null;
  if (dismissed.data) return null;

  async function onDismiss() {
    await setAiKeyTipsDismissed(user!.id, true);
    await queryClient.invalidateQueries({ queryKey: [...AI_KEY_TIPS_DISMISSED_QUERY_KEY, user!.id] });
  }

  return (
    <>
      <View style={styles.banner}>
        <Text style={styles.text}>{aiKeyNudgeCopy(section, canManageHousehold)}</Text>
        <View style={styles.actions}>
          <Pressable onPress={() => router.push('/settings/connections' as Href)} hitSlop={8}>
            <Text style={styles.action}>{canManageHousehold ? 'Add key' : 'Open settings'}</Text>
          </Pressable>
          <Pressable onPress={() => setInfoOpen(true)} hitSlop={8}>
            <Text style={styles.action}>More info</Text>
          </Pressable>
          <Pressable onPress={() => void onDismiss()} hitSlop={8}>
            <Text style={styles.dismiss}>Don't show</Text>
          </Pressable>
        </View>
      </View>
      <AiKeyConnectInfoModal visible={infoOpen} onClose={() => setInfoOpen(false)} canManage={canManageHousehold} />
    </>
  );
}

export function AiKeyConnectInfoModal({
  visible,
  onClose,
  canManage,
}: {
  visible: boolean;
  onClose: () => void;
  canManage: boolean;
}) {
  const router = useRouter();

  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable onPress={() => undefined} style={styles.sheet} accessibilityViewIsModal>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetBody}>
            <Text style={styles.sheetTitle}>Household AI key</Text>
            <Text style={styles.sheetLead}>
              Add an OpenAI, Anthropic, or other provider key so in-app AI runs on your household’s credits —
              generate, import, and photo tools work at full strength.
            </Text>

            <Text style={styles.sectionLabel}>What it unlocks</Text>
            {AI_KEY_CAPABILITY_BULLETS.map((line) => (
              <Text key={line} style={styles.bullet}>
                • {line}
              </Text>
            ))}

            {!canManage ? (
              <Text style={styles.sheetLead}>Only a household admin can add or replace the key.</Text>
            ) : null}

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => {
                  onClose();
                  router.push('/settings/connections' as Href);
                }}
                hitSlop={8}>
                <Text style={styles.action}>{canManage ? 'Add key' : 'Open settings'}</Text>
              </Pressable>
              <Pressable onPress={onClose} hitSlop={8}>
                <Text style={styles.dismiss}>Close</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

/** Settings control when key tips were turned off. */
export function AiKeyTipsRestoreRow() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const dismissed = useQuery({
    queryKey: [...AI_KEY_TIPS_DISMISSED_QUERY_KEY, user?.id],
    queryFn: () => loadAiKeyTipsDismissed(user!.id),
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  });

  if (!user?.id || !dismissed.data) return null;

  async function onRestore() {
    await setAiKeyTipsDismissed(user!.id, false);
    await queryClient.invalidateQueries({ queryKey: [...AI_KEY_TIPS_DISMISSED_QUERY_KEY, user!.id] });
  }

  return (
    <Pressable onPress={() => void onRestore()} hitSlop={8}>
      <Text style={styles.dismiss}>Show AI key tips again</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: space.md,
    marginTop: space.sm,
    marginBottom: space.xs,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  text: { color: colors.text, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  action: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  dismiss: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: space.lg,
  },
  sheet: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    maxHeight: '85%',
    overflow: 'hidden',
  },
  sheetScroll: { maxHeight: '100%' },
  sheetBody: { padding: space.lg, gap: 8 },
  sheetTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sheetLead: { color: colors.textDim, fontSize: 14, lineHeight: 20, marginBottom: 4 },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 10,
  },
  bullet: { color: colors.text, fontSize: 14, lineHeight: 20 },
  sheetActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    marginTop: 12,
  },
});
