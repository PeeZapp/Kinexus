import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  applyCataloguePick,
  formatMoney,
  lookupChainsForCountry,
  type CatalogueChoice,
  type StoredGroceryQuote,
} from '@kinexus/domain';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import {
  pickRecipePhotos,
  prepareBankScreenshots,
  releaseRecipePhotoPreview,
} from '@/src/features/meals/recipes/recipe-photo-import';
import { colors, radius } from '@/src/features/shell/theme';
import { readShoppingListFromImages, searchGroceryCatalog } from '@/src/lib/meals-api';

const MAX_SUGGESTIONS = 6;
const MAX_PHOTOS = 6;

type Suggestions = { chainId: string; chainName: string; choices: CatalogueChoice[] };
type PhotoRow = { key: string; name: string; amount: string | null; on: boolean; onList: boolean };

/** Prefer the household's shop, then Woolworths, then whichever chain returned products. */
export function pickSuggestionChain(
  chains: readonly { chainId: string; chainName: string; choices: CatalogueChoice[] }[],
  preferredChainId: string | null | undefined,
): Suggestions | null {
  const withChoices = chains.filter((chain) => chain.choices.length > 0);
  return (
    withChoices.find((chain) => chain.chainId === preferredChainId) ??
    withChoices.find((chain) => /woolworths/i.test(chain.chainId) || /woolworths/i.test(chain.chainName)) ??
    withChoices[0] ??
    null
  );
}

export function ShoppingAddBar({
  online,
  country,
  householdId,
  preferredChainId,
  existingNames,
  onAdd,
  onPin,
}: {
  online: boolean;
  country: string | null | undefined;
  householdId: string | null | undefined;
  preferredChainId: string | null | undefined;
  existingNames: readonly string[];
  onAdd: (name: string, amount?: string) => Promise<string>;
  onPin: (id: string, quote: StoredGroceryQuote) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [photoRows, setPhotoRows] = useState<PhotoRow[] | null>(null);
  const [photoAdding, setPhotoAdding] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const canSearch = online && lookupChainsForCountry(country).length > 0;
  const currency = lookupChainsForCountry(country)[0]?.currency ?? 'AUD';
  const query = text.trim();

  useEffect(() => {
    if (!canSearch || query.length < 2) {
      setSuggestions(null);
      setSearching(false);
      return;
    }
    let cancel = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchGroceryCatalog({
        country: country ?? null,
        householdId: householdId ?? null,
        name: query,
        amount: null,
        query,
      })
        .then((result) => {
          if (!cancel) setSuggestions(pickSuggestionChain(result.chains, preferredChainId));
        })
        .catch(() => {
          if (!cancel) setSuggestions(null);
        })
        .finally(() => {
          if (!cancel) setSearching(false);
        });
    }, 350);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [canSearch, country, householdId, preferredChainId, query]);

  function reset() {
    setText('');
    setSuggestions(null);
    inputRef.current?.focus();
  }

  async function addPlain() {
    if (!query || adding || !online) return;
    setAdding(true);
    setError(null);
    try {
      await onAdd(query);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that item.');
    } finally {
      setAdding(false);
    }
  }

  async function addProduct(chain: Suggestions, choice: CatalogueChoice) {
    if (adding || !online) return;
    setAdding(true);
    setError(null);
    try {
      const name = choice.productName;
      const id = await onAdd(name);
      reset();
      const quote = applyCataloguePick(null, { name, amount: null }, {
        chainId: chain.chainId,
        chainName: chain.chainName,
        storeId: chain.chainId,
        storeName: chain.chainName,
        productId: choice.productId,
        productName: choice.productName,
        price: choice.price,
        packs: choice.packs,
      });
      // Pinning is a nice-to-have; the item is already on the list.
      await onPin(id, quote).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that item.');
    } finally {
      setAdding(false);
    }
  }

  async function readPhotos() {
    if (!householdId || reading) return;
    setError(null);
    let picked: Awaited<ReturnType<typeof pickRecipePhotos>> = [];
    try {
      picked = await pickRecipePhotos(MAX_PHOTOS);
      if (picked.length === 0) return;
      setReading(true);
      const images = await prepareBankScreenshots(picked);
      const read = await readShoppingListFromImages({ householdId, images });
      if (read.items.length === 0) {
        setError('No list items found in that image.');
        return;
      }
      const have = new Set(existingNames.map((name) => name.trim().toLowerCase()));
      setPhotoRows(
        read.items.map((item, index) => {
          const onList = have.has(item.name.toLowerCase());
          return { key: `${index}`, name: item.name, amount: item.amount, on: !onList, onList };
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that image.');
    } finally {
      for (const file of picked) releaseRecipePhotoPreview(file);
      setReading(false);
    }
  }

  async function addPhotoRows() {
    if (!photoRows) return;
    const rows = photoRows.filter((row) => row.on && row.name.trim());
    setPhotoAdding(true);
    setError(null);
    let added = 0;
    try {
      for (const row of rows) {
        await onAdd(row.name.trim(), row.amount ?? undefined);
        added += 1;
      }
      setPhotoRows(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not add those items.';
      setError(added > 0 ? `Added ${added} of ${rows.length}. ${message}` : message);
      setPhotoRows((current) => current?.map((row, index) => (index < added ? { ...row, on: false, onList: true } : row)) ?? null);
    } finally {
      setPhotoAdding(false);
    }
  }

  const selectedCount = photoRows?.filter((row) => row.on && row.name.trim()).length ?? 0;
  const showDropdown = query.length > 0 && online;
  const choices = suggestions?.choices.slice(0, MAX_SUGGESTIONS) ?? [];

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Text style={styles.plus}>＋</Text>
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void addPlain()}
          placeholder={online ? 'Add an item…' : 'Adding items needs a connection'}
          placeholderTextColor={colors.textDim}
          editable={online && !adding}
          returnKeyType="done"
          blurOnSubmit={false}
          autoCapitalize="sentences"
          accessibilityLabel="Add an item to the shopping list"
          style={styles.input}
        />
        {adding || searching ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
        <Pressable
          onPress={() => void readPhotos()}
          disabled={!online || reading || !householdId}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Add items from a photo or screenshot of a list"
          style={({ pressed }) => [styles.camera, (!online || reading) && styles.disabled, pressed && styles.pressed]}>
          {reading ? <ActivityIndicator size="small" color={colors.accent} /> : <Text style={styles.cameraIcon}>📷</Text>}
        </Pressable>
      </View>
      <ErrorText message={error} />
      {showDropdown ? (
        <View style={styles.dropdown}>
          <Pressable
            onPress={() => void addPlain()}
            disabled={adding}
            style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}>
            <Text style={styles.optionName} numberOfLines={1}>
              Add “{query}”
            </Text>
            <Text style={styles.optionHint}>↵</Text>
          </Pressable>
          {choices.length > 0 && suggestions ? (
            <>
              <Text style={styles.chainLabel}>{suggestions.chainName}</Text>
              {choices.map((choice) => (
                <Pressable
                  key={choice.productId}
                  onPress={() => void addProduct(suggestions, choice)}
                  disabled={adding}
                  style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}>
                  <Text style={[styles.optionName, !choice.matches && styles.optionMuted]} numberOfLines={1}>
                    {choice.productName}
                  </Text>
                  <Text style={styles.optionPrice}>{formatMoney(choice.shelfPrice, currency)}</Text>
                </Pressable>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
      <Sheet visible={photoRows != null} title="Items from your photo" onClose={() => setPhotoRows(null)}>
        <View style={styles.sheetBody}>
          <Text style={styles.sheetLead}>Untick anything you don't want, or fix a name before adding.</Text>
          {photoRows?.map((row) => (
            <View key={row.key} style={styles.photoRow}>
              <Pressable
                onPress={() =>
                  setPhotoRows((current) => current?.map((r) => (r.key === row.key ? { ...r, on: !r.on } : r)) ?? null)
                }
                hitSlop={8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: row.on }}
                style={[styles.check, row.on && styles.checkOn]}>
                {row.on ? <Text style={styles.checkMark}>✓</Text> : null}
              </Pressable>
              <TextInput
                value={row.name}
                onChangeText={(name) =>
                  setPhotoRows((current) => current?.map((r) => (r.key === row.key ? { ...r, name } : r)) ?? null)
                }
                style={[styles.photoName, !row.on && styles.optionMuted]}
              />
              {row.amount ? <Text style={styles.photoAmount}>{row.amount}</Text> : null}
              {row.onList ? <Text style={styles.onList}>on list</Text> : null}
            </View>
          ))}
          <Btn
            label={selectedCount === 1 ? 'Add 1 item' : `Add ${selectedCount} items`}
            onPress={() => void addPhotoRows()}
            disabled={selectedCount === 0 || !online}
            busy={photoAdding}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, zIndex: 10 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 48,
  },
  plus: { color: colors.accent, fontSize: 18, fontWeight: '800' },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 12, minWidth: 0 },
  camera: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  cameraIcon: { fontSize: 18 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  dropdown: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 4,
  },
  chainLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 2,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  optionPressed: { backgroundColor: colors.bgHover },
  optionName: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  optionMuted: { color: colors.textMuted, fontWeight: '500' },
  optionHint: { color: colors.textDim, fontSize: 13 },
  optionPrice: { color: colors.text, fontSize: 14, fontWeight: '800' },
  sheetBody: { gap: 10, paddingBottom: 8 },
  sheetLead: { color: colors.textMuted, fontSize: 14 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { color: colors.bg, fontWeight: '800', fontSize: 12 },
  photoName: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 6,
    minWidth: 0,
  },
  photoAmount: { color: colors.textMuted, fontSize: 13 },
  onList: { color: colors.warning, fontSize: 11, fontWeight: '700' },
});
