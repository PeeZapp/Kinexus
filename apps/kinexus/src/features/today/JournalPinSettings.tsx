import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { colors, radius, space } from '@/src/features/shell/theme';
import {
  clearJournalPin,
  isJournalPin,
  loadJournalLock,
  normalizeJournalPin,
  saveJournalPin,
  verifyJournalPin,
} from '@/src/features/today/journal-lock';
import { useAuth } from '@/src/lib/auth';

type Mode = 'idle' | 'setup' | 'change' | 'clear';

export function JournalPinSettings() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const lockQuery = useQuery({
    queryKey: ['journal-lock', user?.id],
    enabled: Boolean(user),
    queryFn: () => loadJournalLock(user!),
  });
  const [mode, setMode] = useState<Mode>('idle');
  const [step, setStep] = useState<'current' | 'create' | 'confirm'>('create');
  const [pin, setPin] = useState('');
  const [pending, setPending] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const hasPin = Boolean(lockQuery.data);

  function reset() {
    setMode('idle');
    setStep('create');
    setPin('');
    setPending('');
    setBusy(false);
    setError(null);
  }

  function start(next: Mode) {
    setMode(next);
    setStep(next === 'setup' ? 'create' : 'current');
    setPin('');
    setPending('');
    setError(null);
  }

  async function submit(value: string) {
    if (!user || busy || !isJournalPin(value)) return;
    setBusy(true);
    setError(null);
    try {
      if (step === 'current') {
        const ok = await verifyJournalPin(user, value, lockQuery.data);
        if (!ok) {
          setError('That PIN is incorrect.');
          setPin('');
          return;
        }
        if (mode === 'clear') {
          await clearJournalPin(user, value);
          await queryClient.invalidateQueries({ queryKey: ['journal-lock', user.id] });
          reset();
          return;
        }
        setPending('');
        setStep('create');
        setPin('');
        return;
      }

      if (step === 'create') {
        setPending(value);
        setStep('confirm');
        setPin('');
        return;
      }

      if (value !== pending) {
        setStep('create');
        setPending('');
        setPin('');
        setError('Those PINs did not match.');
        return;
      }

      await saveJournalPin(user, value);
      await queryClient.invalidateQueries({ queryKey: ['journal-lock', user.id] });
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your PIN.');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  const prompt =
    step === 'current' ? 'Current PIN' : step === 'create' ? (mode === 'change' ? 'New PIN' : 'Choose PIN') : 'Confirm PIN';

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Journal PIN</Text>
      <Text style={styles.meta}>{hasPin ? 'On' : 'Off'}</Text>

      {mode === 'idle' ? (
        <View style={styles.actions}>
          {hasPin ? (
            <>
              <Btn label="Change" variant="secondary" onPress={() => start('change')} />
              <Btn label="Remove" variant="danger" onPress={() => start('clear')} />
            </>
          ) : (
            <Btn label="Set PIN" onPress={() => start('setup')} />
          )}
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.label}>{prompt}</Text>
          <TextInput
            value={pin}
            onChangeText={(text) => {
              const next = normalizeJournalPin(text);
              setPin(next);
              setError(null);
              if (next.length === 6) void submit(next);
            }}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            editable={!busy}
            style={styles.input}
            autoFocus
          />
          <ErrorText message={error} />
          <Btn label="Cancel" variant="ghost" disabled={busy} onPress={reset} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  form: { gap: space.sm },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlign: 'center',
  },
});
