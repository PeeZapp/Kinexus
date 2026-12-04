import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { REPEAT_CYCLES, type SetupHousing, type SetupSpendTag } from '@kinexus/domain';

import { colors, radius, space } from '@/src/features/shell/theme';

import { newId, PAY_CYCLE_LABELS, todayIso, type SetupState } from './setup-model';
import {
  AddButton,
  Card,
  Check,
  Chip,
  Counter,
  DateStepper,
  InlineInput,
  Label,
  MoneyInput,
  Tile,
  Tiles,
  Title,
} from './wizard-ui';

export type Update = (fn: (state: SetupState) => SetupState) => void;

export function WelcomeScreen() {
  return (
    <View style={s.welcome}>
      <View style={s.art}>
        <Text style={s.artLabel}>$</Text>
      </View>
      <Text style={s.welcomeTitle}>Let’s build your budget</Text>
      <View style={s.steps}>
        {['A few quick questions', 'Pull in your spending', 'Check and finish'].map((label, index) => (
          <View key={label} style={s.stepRow}>
            <View style={s.stepNum}>
              <Text style={s.stepNumLabel}>{index + 1}</Text>
            </View>
            <Text style={s.stepLabel}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function HouseholdScreen({ state, update }: { state: SetupState; update: Update }) {
  const setHousehold = (household: 'solo' | 'couple') =>
    update((current) => {
      const payers = [...current.payers];
      if (household === 'couple' && payers.length === 1) {
        payers.push({ id: newId(), name: 'Partner', cycle: payers[0]!.cycle, nextPay: payers[0]!.nextPay, amount: '' });
      }
      if (household === 'solo' && payers.length === 2 && !payers[1]!.amount.trim()) payers.pop();
      return { ...current, answers: { ...current.answers, household }, payers };
    });
  return (
    <>
      <Title>Who’s in the household?</Title>
      <Tiles columns={2}>
        <Tile icon="🙂" label="Just me" on={state.answers.household === 'solo'} onPress={() => setHousehold('solo')} radio />
        <Tile icon="👫" label="A couple" on={state.answers.household === 'couple'} onPress={() => setHousehold('couple')} radio />
      </Tiles>
      <Label>Kids</Label>
      <Card>
        <View style={s.row}>
          <Text style={s.rowName}>Children</Text>
          <Counter
            value={state.answers.kids}
            onChange={(kids) => update((current) => ({ ...current, answers: { ...current.answers, kids } }))}
          />
        </View>
      </Card>
    </>
  );
}

const HOMES: [SetupHousing, string, string][] = [
  ['mortgage', '🏠', 'Paying a mortgage'],
  ['rent', '🔑', 'Renting'],
  ['owned', '🏡', 'Own it outright'],
  ['other', '🛋️', 'Living with family / other'],
];

export function HomeScreen({ state, update }: { state: SetupState; update: Update }) {
  return (
    <>
      <Title>Your home</Title>
      <Tiles>
        {HOMES.map(([key, icon, label]) => (
          <Tile
            key={key}
            row
            radio
            icon={icon}
            label={label}
            on={state.answers.housing === key}
            onPress={() => update((current) => ({ ...current, answers: { ...current.answers, housing: key } }))}
          />
        ))}
      </Tiles>
    </>
  );
}

const APPLIES: [SetupSpendTag, string, string][] = [
  ['car', '🚗', 'Car'],
  ['pets', '🐾', 'Pets'],
  ['health', '🩺', 'Private health'],
  ['gym', '🏋️', 'Gym'],
  ['streaming', '📺', 'Streaming'],
  ['phone', '📱', 'Phone & internet'],
  ['kids', '🧒', 'Kids activities'],
  ['eating', '🍽️', 'Eating out'],
  ['transport', '🚆', 'Public transport'],
  ['work', '💼', 'Work costs'],
];

export function AppliesScreen({ state, update }: { state: SetupState; update: Update }) {
  const toggle = (tag: SetupSpendTag) =>
    update((current) => {
      const has = current.answers.spends.includes(tag);
      const spends = has ? current.answers.spends.filter((item) => item !== tag) : [...current.answers.spends, tag];
      return { ...current, answers: { ...current.answers, spends } };
    });
  return (
    <>
      <Title sub="Tap all that apply">What do you spend on?</Title>
      <Tiles columns={2}>
        {APPLIES.filter(([key]) => key !== 'kids' || state.answers.kids > 0).map(([key, icon, label]) => (
          <Tile key={key} icon={icon} label={label} on={state.answers.spends.includes(key)} onPress={() => toggle(key)} />
        ))}
      </Tiles>
    </>
  );
}

export function PayScreen({ state, update }: { state: SetupState; update: Update }) {
  const patch = (id: string, change: Partial<SetupState['payers'][number]>) =>
    update((current) => ({
      ...current,
      payers: current.payers.map((payer) => (payer.id === id ? { ...payer, ...change } : payer)),
    }));
  return (
    <>
      <Title>How do you get paid?</Title>
      <View style={s.stack}>
        {state.payers.map((payer) => (
          <Card key={payer.id}>
            <View style={s.personHead}>
              <View style={s.avatar}>
                <Text style={s.avatarLabel}>{(payer.name.trim() || '?')[0]!.toUpperCase()}</Text>
              </View>
              <InlineInput value={payer.name} onChangeText={(name) => patch(payer.id, { name })} placeholder="Name" />
              {state.payers.length > 1 ? (
                <Pressable
                  hitSlop={8}
                  accessibilityLabel="Remove income"
                  onPress={() => update((current) => ({ ...current, payers: current.payers.filter((item) => item.id !== payer.id) }))}>
                  <Text style={s.remove}>✕</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={s.chips}>
              {REPEAT_CYCLES.map((cycle) => (
                <Chip key={cycle} small label={PAY_CYCLE_LABELS[cycle]} on={payer.cycle === cycle} onPress={() => patch(payer.id, { cycle })} />
              ))}
            </View>
            <View style={s.row}>
              <Text style={s.rowName}>Next payday</Text>
              <DateStepper value={payer.nextPay} onChange={(nextPay) => patch(payer.id, { nextPay })} />
            </View>
            <View style={s.row}>
              <Text style={s.rowName}>Take-home pay</Text>
              <MoneyInput
                value={payer.amount}
                onChangeText={(amount) => patch(payer.id, { amount })}
                placeholder={state.source === 'manual' ? '0' : 'Optional'}
                width={130}
              />
            </View>
          </Card>
        ))}
      </View>
      <AddButton
        label="Add another income"
        onPress={() =>
          update((current) => ({
            ...current,
            payers: [...current.payers, { id: newId(), name: '', cycle: 'monthly', nextPay: todayIso(), amount: '' }],
          }))
        }
      />
    </>
  );
}

export function CategoriesScreen({ state, update }: { state: SetupState; update: Update }) {
  const [adding, setAdding] = useState<{ parentId: string | null } | null>(null);
  const [draft, setDraft] = useState('');
  const parents = state.cats.filter((cat) => !cat.parentId);
  const toggle = (id: string) =>
    update((current) => ({ ...current, cats: current.cats.map((cat) => (cat.id === id ? { ...cat, on: !cat.on } : cat)) }));
  const commit = () => {
    const name = draft.trim();
    if (name && adding) {
      update((current) => ({ ...current, cats: [...current.cats, { id: newId(), name, parentId: adding.parentId, on: true }] }));
    }
    setDraft('');
    setAdding(null);
  };
  const addInput = (
    <InlineInput
      autoFocus
      value={draft}
      onChangeText={setDraft}
      placeholder="Name"
      onSubmitEditing={commit}
      onBlur={commit}
      returnKeyType="done"
      style={s.addInput}
    />
  );
  return (
    <>
      <Title sub="Untick anything you don’t need">Your categories</Title>
      <Card>
        {parents.map((parent, index) => {
          const subs = state.cats.filter((cat) => cat.parentId === parent.id);
          return (
            <View key={parent.id} style={[s.cat, index > 0 && s.catBorder]}>
              <View style={s.catRow}>
                <Check on={parent.on} onPress={() => toggle(parent.id)} label={parent.name} />
                <Text style={[s.catName, !parent.on && s.off]}>{parent.name}</Text>
              </View>
              {parent.on && !parent.captureSurplus ? (
                <View style={s.subs}>
                  {subs.map((sub) => (
                    <Pressable key={sub.id} onPress={() => toggle(sub.id)} style={[s.sub, !sub.on && s.subOff]}>
                      <Text style={[s.subLabel, !sub.on && s.subLabelOff]}>{sub.name}</Text>
                    </Pressable>
                  ))}
                  {adding?.parentId === parent.id ? (
                    <View style={[s.sub, s.subEditing]}>{addInput}</View>
                  ) : (
                    <Pressable
                      accessibilityLabel={`Add subcategory to ${parent.name}`}
                      onPress={() => setAdding({ parentId: parent.id })}
                      style={[s.sub, s.subAdd]}>
                      <Text style={s.subAddLabel}>＋</Text>
                    </Pressable>
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
        {adding?.parentId === null ? (
          <View style={[s.cat, s.catBorder]}>
            <View style={s.catRow}>
              <Check on onPress={() => setAdding(null)} label="New category" />
              {addInput}
            </View>
          </View>
        ) : null}
      </Card>
      <AddButton label="Add category" onPress={() => setAdding({ parentId: null })} />
    </>
  );
}

const s = StyleSheet.create({
  welcome: { alignItems: 'center', paddingTop: space.xl, gap: space.lg },
  art: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artLabel: { color: colors.accent, fontSize: 42, fontWeight: '800' },
  welcomeTitle: { color: colors.text, fontSize: 26, fontWeight: '700', textAlign: 'center' },
  steps: { alignSelf: 'stretch', gap: space.sm, marginTop: space.sm },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumLabel: { color: colors.accent, fontWeight: '800' },
  stepLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  stack: { gap: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  rowName: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  personHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, paddingBottom: space.xs },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentMuted, alignItems: 'center', justifyContent: 'center' },
  avatarLabel: { color: colors.text, fontWeight: '800' },
  remove: { color: colors.textDim, fontSize: 16, paddingHorizontal: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.sm },
  cat: { paddingHorizontal: space.md, paddingVertical: 12 },
  catBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  catName: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  off: { color: colors.textDim, textDecorationLine: 'line-through' },
  subs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm, marginLeft: 38 },
  sub: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
  },
  subOff: { backgroundColor: 'transparent', borderColor: colors.border, borderStyle: 'dashed' },
  subLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  subLabelOff: { color: colors.textDim, textDecorationLine: 'line-through' },
  subAdd: { backgroundColor: 'transparent', borderColor: colors.border, borderStyle: 'dashed', paddingHorizontal: 14 },
  subAddLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  subEditing: { minWidth: 120, paddingVertical: 2, backgroundColor: colors.bg },
  addInput: { fontSize: 14, minWidth: 100 },
});
