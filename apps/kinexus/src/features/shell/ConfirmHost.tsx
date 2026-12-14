import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';
import { Btn } from '@/src/features/household/ui';
import {
  getActiveConfirm,
  settleConfirm,
  subscribeConfirm,
  type ConfirmButton,
  type ConfirmRequest,
} from '@/src/lib/confirm';
import { useExperienceMode } from '@/src/lib/experience-mode';

export function ConfirmHost() {
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const [request, setRequest] = useState<ConfirmRequest | null>(() => getActiveConfirm());

  useEffect(() => subscribeConfirm(() => setRequest(getActiveConfirm())), []);

  const visible = Boolean(request);
  const choiceButtons = request?.buttons.filter((button) => button.tone !== 'cancel') ?? [];
  const useChoiceRows = choiceButtons.some((button) => Boolean(button.detail)) || choiceButtons.length > 1;

  function close() {
    settleConfirm(null);
  }

  function choose(button: ConfirmButton) {
    settleConfirm(button.key);
  }

  return (
    <AppModal visible={visible} transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close">
        <Pressable
          onPress={() => undefined}
          accessibilityViewIsModal
          style={[styles.card, desktop ? styles.cardDesktop : styles.cardMobile]}>
          {request ? (
            <>
              <View style={styles.head}>
                <Text style={styles.title}>{request.title}</Text>
                <Pressable onPress={close} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
                  <Text style={styles.close}>Close</Text>
                </Pressable>
              </View>
              {request.message ? <Text style={styles.message}>{request.message}</Text> : null}

              {useChoiceRows ? (
                <View style={styles.list}>
                  {choiceButtons.map((button) => (
                    <Pressable
                      key={button.key}
                      accessibilityRole="button"
                      onPress={() => choose(button)}
                      style={({ pressed }) => [
                        styles.option,
                        button.tone === 'danger' && styles.optionDanger,
                        pressed && styles.optionPressed,
                      ]}>
                      <Text style={[styles.optionLabel, button.tone === 'danger' && styles.optionLabelDanger]}>
                        {button.label}
                      </Text>
                      {button.detail ? <Text style={styles.optionDetail}>{button.detail}</Text> : null}
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View style={styles.actions}>
                  {choiceButtons.map((button) => (
                    <Btn
                      key={button.key}
                      label={button.label}
                      variant={button.tone === 'danger' ? 'danger' : 'primary'}
                      onPress={() => choose(button)}
                    />
                  ))}
                </View>
              )}
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 10, 14, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderColor: colors.border,
    borderWidth: 1,
    gap: space.md,
    padding: space.lg,
  },
  cardMobile: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: space.xl,
  },
  cardDesktop: {
    maxWidth: 420,
    marginBottom: 48,
    borderRadius: radius.xl,
    alignSelf: 'center',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  close: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  message: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
  },
  actions: {
    gap: 10,
  },
  list: {
    gap: 10,
  },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 4,
  },
  optionDanger: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerBg,
  },
  optionPressed: {
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
  },
  optionLabel: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  optionLabelDanger: {
    color: colors.danger,
  },
  optionDetail: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
});
