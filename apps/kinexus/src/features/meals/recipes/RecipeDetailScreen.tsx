import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View, type TextStyle } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { formatCostPerServe, formatCostSource, formatDishCost, formatMoney, findReplacingRecipe, groupBySection, householdAllergenAlertLabel, injectAmountsIntoMethod, linkedRecipeForIngredient, MEAL_SLOTS, recipeBaseServings, recipeClassLabel, scaleRecipeToServings } from '@kinexus/domain';

import { useCreator } from '@/src/features/creators/use-creator';
import { useWakeLock } from '@/src/features/cook/use-wake-lock';
import { BackLink, Btn, Card, ErrorText, Field } from '@/src/features/household/ui';
import { useHouseholdFoodPrefs } from '@/src/features/meals/food/food-prefs';
import { IngredientSwapSlot } from '@/src/features/meals/IngredientSwapSlot';
import { creatorProfileHref } from '@/src/features/creators/creators-api';
import { useRecipeChrome } from '@/src/features/meals/RecipeChromeContext';
import { recipeEditHref, recipeHref, recipeParam } from '@/src/features/meals/recipe-href';
import { printRecipe } from '@/src/features/meals/recipes/print-recipe';
import { RecipeImageDisclaimer } from '@/src/features/meals/RecipeImageDisclaimer';
import { RecipePhoto } from '@/src/features/meals/RecipePhoto';
import { Toast } from '@/src/features/meals/Toast';
import { fetchRecipeById, useMealsSync } from '@/src/features/meals/use-meals-sync';
import { LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { StartTimerSheet } from '@/src/features/timers/StartTimerSheet';
import { TimedStepText } from '@/src/features/timers/TimedStepText';
import { useTimerDraft } from '@/src/features/timers/use-timer-draft';
import { useAuth } from '@/src/lib/auth';
import { confirmAction } from '@/src/lib/confirm';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';
import { useBackLink } from '@/src/lib/navigation';
import { isLinkOnlyRecipe, openRecipeLink, sourceHostLabel } from '@/src/features/meals/recipes/link-recipe';



const CATALOG_REMOVE_EMAIL = 'pzappft@gmail.com';

export function RecipeDetailScreen() {
  const { id, from, serves } = useLocalSearchParams<{
    id: string | string[];
    from?: string | string[];
    serves?: string | string[];
  }>();
  const recipeId = recipeParam(id);
  const servesParam = Array.isArray(serves) ? serves[0] : serves;
  const fromShopping = (Array.isArray(from) ? from[0] : from) === 'shopping';
  const router = useRouter();
  const back = useBackLink(
    (fromShopping ? '/meals/shopping' : '/meals/recipes') as Href,
    fromShopping ? 'Shopping' : 'Recipes',
  );
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const meals = useMealsSync();
  const creator = useCreator();
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const foodPrefsQuery = useHouseholdFoodPrefs(activeHousehold?.id);
  const { cookMode, publishChromeActions } = useRecipeChrome();
  const listed = recipeId ? meals.recipes.find((r) => r.id === recipeId) : undefined;
  const detailQuery = useQuery({
    queryKey: ['meals', 'recipe', recipeId, meals.market.country, meals.market.currency],
    enabled: Boolean(recipeId && !listed),
    queryFn: () => fetchRecipeById(recipeId!, meals.market.country, meals.market.currency),
  });
  const recipeRaw = listed ?? detailQuery.data ?? null;
  const recipe = recipeRaw
    ? {
        ...recipeRaw,
        excludedFromAuto: Boolean(recipeRaw.excludedFromAuto) || meals.hiddenRecipeIds.has(recipeRaw.id),
      }
    : null;
  const fav = recipe ? meals.favouriteIds.has(recipe.id) : false;
  const householdOwned = Boolean(recipe?.householdId && recipe.householdId === meals.householdId);
  const householdVersion = recipe && !householdOwned ? findReplacingRecipe(meals.recipes, recipe.id) : undefined;
  const sourceHost = recipe ? sourceHostLabel(recipe.sourceUrl) : null;
  const [notes, setNotes] = useState(recipe?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [viewServings, setViewServings] = useState<number | null>(null);
  const [showAmountsInSteps, setShowAmountsInSteps] = useState(false);
  const timerDraft = useTimerDraft();
  const [publishing, setPublishing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [addingShopping, setAddingShopping] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const publishedCatalog = Boolean(
    recipe &&
      (recipe.publishedCatalogId ||
        meals.recipes.some((r) => !r.householdId && !r.removed && r.creatorSourceRecipeId === recipe.id)),
  );
  const isOwnCreatorCatalog = Boolean(
    recipe &&
      !recipe.householdId &&
      recipe.createdBy &&
      user?.id &&
      recipe.createdBy === user.id &&
      creator.isApprovedCreator,
  );
  const canRemoveFromCatalog = Boolean(
    recipe &&
      !recipe.householdId &&
      !recipe.removed &&
      user?.email?.toLowerCase() === CATALOG_REMOVE_EMAIL,
  );

  useWakeLock(cookMode);

  useEffect(() => {
    setNotes(recipe?.notes ?? '');
  }, [recipe?.id, recipe?.notes]);

  useEffect(() => {
    const next = Number(servesParam);
    setViewServings(Number.isFinite(next) && next > 0 ? Math.round(next) : null);
  }, [recipeId, servesParam]);

  const chromeHandlersRef = useRef({
    recipeId: null as string | null,
    printable: null as ReturnType<typeof scaleRecipeToServings> | null,
    toggleFavourite: meals.toggleFavourite,
  });
  chromeHandlersRef.current.recipeId = recipe?.id ?? null;
  chromeHandlersRef.current.printable = recipe ? scaleRecipeToServings(recipe, viewServings) : null;
  chromeHandlersRef.current.toggleFavourite = meals.toggleFavourite;

  useEffect(() => {
    if (!recipeId) {
      publishChromeActions(null);
      return;
    }
    publishChromeActions({
      favourite: fav,
      favouriteDisabled: !meals.online,
      printing,
      onToggleFavourite: () => {
        const id = chromeHandlersRef.current.recipeId;
        if (!id) return;
        void chromeHandlersRef.current.toggleFavourite(id).catch((err) =>
          setError(err instanceof Error ? err.message : 'Favourite failed'),
        );
      },
      onPrint: () => {
        const printable = chromeHandlersRef.current.printable;
        if (!printable) return;
        setPrinting((busy) => {
          if (busy) return busy;
          void printRecipe(printable)
            .catch((err) => setError(err instanceof Error ? err.message : 'Print failed'))
            .finally(() => setPrinting(false));
          return true;
        });
      },
    });
  }, [fav, meals.online, printing, publishChromeActions, recipeId]);

  useEffect(() => () => publishChromeActions(null), [publishChromeActions]);

  function goToLibrary() {
    router.push('/meals/recipes' as Href);
  }


  async function removeFromCatalog() {
    if (!recipe || removing) return;
    const message = 'This hides it from the recipe library for every household.';
    const confirmed = await confirmAction(`Remove ${recipe.name} from the catalog?`, message);
    if (!confirmed) return;
    setRemoving(true);
    setError(null);
    try {
      await meals.reviewCatalogRecipe(recipe.id, 'remove');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove recipe');
    } finally {
      setRemoving(false);
    }
  }

  if (!recipe && (meals.isLoading || detailQuery.isLoading)) {
    return (
      <View style={[styles.root, desktop && styles.rootDesktop]}>
        <LoadingState label="Loading recipe…" />
      </View>
    );
  }

  if (!recipeId || !recipe) {
    return (
      <View style={[styles.root, desktop && styles.rootDesktop]}>
        <Text style={styles.title}>Recipe not found</Text>
        <BackLink label={back.label} onPress={back.onPress} />
      </View>
    );
  }

  const baseServings = recipeBaseServings(recipe);
  const shown = scaleRecipeToServings(recipe, viewServings);
  const serveCount = viewServings ?? baseServings;
  const canAddToShopping = (shown.ingredients ?? []).length > 0 && !isLinkOnlyRecipe(recipe);
  const ingredientIndexed = (shown.ingredients ?? []).map((ing, index) => ({ ing, index }));
  const ingredientGroups = groupBySection(ingredientIndexed, (item) => item.ing.section);
  const methodSteps = injectAmountsIntoMethod(recipe.method ?? [], shown.ingredients ?? [], showAmountsInSteps);
  const methodGroups = groupBySection(methodSteps, (step) => step.section);
  const allergenAlert = recipe
    ? householdAllergenAlertLabel(recipe, foodPrefsQuery.data?.allergies)
    : null;

  async function addIngredientsToShopping() {
    if (!recipe || addingShopping || !canAddToShopping) return;
    setAddingShopping(true);
    setError(null);
    try {
      const result = await meals.addRecipeToShoppingList(recipe.id, viewServings);
      const message =
        result.added === 0 && result.merged > 0
          ? `Updated ${result.merged} on this week’s shopping list`
          : result.merged > 0
            ? `Added ${result.added}, updated ${result.merged} on this week’s shopping list`
            : `Added ${result.added} to this week’s shopping list`;
      setToast(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add to shopping list');
    } finally {
      setAddingShopping(false);
    }
  }

  return (
    <>
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, desktop && styles.contentDesktop]}>
      {desktop ? <BackLink label={back.label} onPress={back.onPress} /> : null}
      <View style={[styles.hero, desktop && styles.heroDesktop]}>
        <RecipePhoto uri={recipe.imageUrl} emoji={recipe.emoji} size="fill" radius={0} />
        {canRemoveFromCatalog ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove from catalog"
            disabled={!meals.online || removing}
            onPress={() => void removeFromCatalog()}
            style={[styles.removeCatalog, (!meals.online || removing) && styles.removeCatalogDisabled]}>
            <Text style={styles.removeCatalogMark}>×</Text>
          </Pressable>
        ) : null}
      </View>
      <RecipeImageDisclaimer visible={Boolean(recipe.imageUrl)} style={styles.imageNote} />
      <Text style={[styles.title, desktop && styles.titleDesktop]}>
        {recipe.name}
      </Text>
      {allergenAlert ? <Text style={styles.allergyAlert}>{allergenAlert}</Text> : null}
      {!recipe.householdId && recipe.createdBy ? (
        <Pressable
          onPress={() => router.push(creatorProfileHref(recipe.createdBy!) as Href)}
          accessibilityRole="link">
          <Text style={styles.meta}>
            <Text style={styles.creatorLink}>Shared by a Kinexus creator</Text>
            {recipe.creatorPublishedAt
              ? ` · ${new Date(recipe.creatorPublishedAt).toLocaleDateString()}`
              : ''}
          </Text>
        </Pressable>
      ) : null}
      {isLinkOnlyRecipe(recipe) && recipe.sourceUrl ? (
        <Card>
          <Text style={styles.heading}>Full recipe not found</Text>
          <BodyText>It can be viewed at this link.</BodyText>
          <Pressable onPress={() => openRecipeLink(recipe.sourceUrl)}>
            <Text style={styles.back}>{recipe.sourceUrl}</Text>
          </Pressable>
          <Btn label="Open recipe link" onPress={() => openRecipeLink(recipe.sourceUrl)} />
        </Card>
      ) : recipe.sourceUrl ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => openRecipeLink(recipe.sourceUrl)}
          style={styles.sourceRow}>
          <Text style={styles.back}>View original{sourceHost ? ` on ${sourceHost}` : ''} →</Text>
        </Pressable>
      ) : null}
      {householdOwned && recipe.replacesSource ? (
        <Text style={styles.hiddenHint}>Your household version of this recipe.</Text>
      ) : householdVersion ? (
        <Pressable onPress={() => router.push(recipeHref(householdVersion.id))}>
          <Text style={styles.back}>Open your household version →</Text>
        </Pressable>
      ) : null}
      <Text style={styles.meta}>
        {recipe.cuisine ?? 'Recipe'} · {recipe.cookTime ?? '—'} min
        {baseServings ? '' : ` · ${recipe.servings ?? '—'} servings`}
        {formatCostPerServe(shown.cost) ? ` · ${formatCostPerServe(shown.cost)}` : ''}
      </Text>
      {baseServings && serveCount ? (
        <View style={styles.servesRow}>
          <Text style={styles.meta}>Serves</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fewer serves"
            disabled={serveCount <= 1}
            onPress={() => setViewServings(Math.max(1, serveCount - 1))}
            style={[styles.servesBtn, serveCount <= 1 && styles.servesBtnDisabled]}>
            <Text style={styles.servesBtnLabel}>−</Text>
          </Pressable>
          <Text style={styles.servesValue}>{serveCount}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More serves"
            disabled={serveCount >= 24}
            onPress={() => setViewServings(Math.min(24, serveCount + 1))}
            style={[styles.servesBtn, serveCount >= 24 && styles.servesBtnDisabled]}>
            <Text style={styles.servesBtnLabel}>+</Text>
          </Pressable>
          {viewServings != null && viewServings !== baseServings ? (
            <Text style={styles.meta}>scaled from {baseServings}</Text>
          ) : null}
        </View>
      ) : null}
      <View style={styles.macros}>
        <Macro label="kcal" value={recipe.calories} />
        <Macro label="protein" value={recipe.protein} suffix="g" />
        <Macro label="carbs" value={recipe.carbs} suffix="g" />
        <Macro label="fat" value={recipe.fat} suffix="g" />
      </View>
      <Card>
        <Text style={styles.heading}>Approx. cost</Text>
        {shown.cost ? (
          <>
            <Text style={styles.costHero}>{formatCostPerServe(shown.cost)}</Text>
            <Text style={styles.meta}>
              {formatDishCost(shown.cost)} for {shown.cost.servingsBasis} servings
            </Text>
            {shown.cost.coveredIngredients != null && shown.cost.totalIngredients != null ? (
              <Text style={styles.meta}>
                {shown.cost.coveredIngredients} of {shown.cost.totalIngredients} ingredients priced
              </Text>
            ) : null}
            <Text style={styles.hiddenHint}>{formatCostSource(shown.cost)}</Text>
          </>
        ) : (
          <Text style={styles.hiddenHint}>
            Typical {meals.market.stores.join(' and ')} prices when ingredients can be matched.
          </Text>
        )}
      </Card>
      <View style={styles.row}>
        <Btn
          label="Edit"
          disabled={!meals.online}
          onPress={() => router.push(recipeEditHref(recipe.id))}
        />
        {canAddToShopping ? (
          <Btn
            label={addingShopping ? 'Adding…' : 'Add to shopping list'}
            variant="secondary"
            disabled={!meals.online || addingShopping}
            busy={addingShopping}
            onPress={() => void addIngredientsToShopping()}
          />
        ) : null}
        <Btn
          label={recipe.excludedFromAuto ? 'Include for my family' : 'Not for my family'}
          variant={recipe.excludedFromAuto ? 'secondary' : 'ghost'}
          disabled={!meals.online}
          onPress={() =>
            void meals.toggleNotForFamily(recipe.id).catch((err) =>
              setError(err instanceof Error ? err.message : 'Could not update recipe'),
            )
          }
        />
        {householdOwned ? (
          <Btn
            label="Delete"
            variant="danger"
            disabled={!meals.online}
            onPress={() => {
              void meals.deleteHouseholdRecipe(recipe.id).then(() => goToLibrary());
            }}
          />
        ) : null}
        {householdOwned && creator.isApprovedCreator ? (
          <Btn
            label={
              publishing
                ? 'Publishing…'
                : publishedCatalog
                  ? 'Update in library'
                  : 'Publish to library'
            }
            variant="secondary"
            disabled={!meals.online || publishing}
            busy={publishing}
            onPress={() => {
              setPublishing(true);
              setError(null);
              void meals
                .publishCreatorRecipe(recipe.id)
                .then((catalogId) => router.push(recipeHref(catalogId)))
                .catch((err) => setError(err instanceof Error ? err.message : 'Publish failed'))
                .finally(() => setPublishing(false));
            }}
          />
        ) : null}
        {isOwnCreatorCatalog && recipe.createdBy ? (
          <Btn
            label="Remove from library"
            variant="ghost"
            disabled={!meals.online}
            onPress={() => {
              void meals
                .unpublishCreatorRecipe(recipe.id)
                .then(() => goToLibrary())
                .catch((err) => setError(err instanceof Error ? err.message : 'Could not unpublish'));
            }}
          />
        ) : null}
      </View>
      {cookMode ? (
        <Text style={styles.hiddenHint}>Screen stays awake while Cook mode is on.</Text>
      ) : null}
      <Text style={styles.hiddenHint}>
        {recipe.excludedFromAuto
          ? 'Hidden from plans and recommendations for this household.'
          : 'Mark not for my family to keep it in the library but skip it on plans and suggestions.'}
      </Text>
      <ErrorText message={error ?? detailQuery.error?.message ?? null} />
      <Card>
        <Text style={styles.heading}>Slots</Text>
        <BodyText>
          {[
            recipe.recipeClass ? recipeClassLabel(recipe.recipeClass) : null,
            ...(recipe.mealSlots ?? []).map((s) => MEAL_SLOTS.find((x) => x.key === s)?.label ?? s),
          ]
            .filter(Boolean)
            .join(' · ') || 'Dinner'}
        </BodyText>
      </Card>
      <View style={desktop ? styles.cols : styles.stack}>
        <View style={desktop ? styles.col : styles.stackCol}>
          <Card>
            <Text style={styles.heading}>Ingredients</Text>
            {(shown.ingredients ?? []).length === 0 ? (
              <BodyText>No ingredients listed.</BodyText>
            ) : (
              ingredientGroups.map((group) => (
                <View key={group.key} style={styles.group}>
                  {group.section ? <Text style={styles.groupLabel}>{group.section}</Text> : null}
                  {group.items.map(({ ing, index }, idxInGroup) => {
                    const line = shown.cost?.breakdown.find(
                      (item) => item.name.trim().toLowerCase() === ing.name.trim().toLowerCase(),
                    );
                    const linked = linkedRecipeForIngredient(ing.name, meals.recipes, {
                      explicitId: ing.baseRecipeId,
                      excludeIds: [recipe.id],
                    });
                    return (
                      <IngredientSwapSlot key={`${group.key}-${ing.name}-${idxInGroup}`} recipe={recipe} index={index}>
                        {(button) => (
                          <View style={styles.ingRow}>
                            <View style={styles.ingLead}>
                              <Text style={[styles.body, cookMode && styles.cookBody, wrapText, styles.ingName]}>
                                {ing.amount ? `${ing.amount} ` : ''}
                                {ing.name}
                                {linked ? (
                                  <Text style={styles.ingLink} onPress={() => router.push(recipeHref(linked.id))}>
                                    {`  · ${linked.name}`}
                                  </Text>
                                ) : null}
                              </Text>
                              {button}
                            </View>
                            {line ? (
                              <Text style={styles.ingCost}>{formatMoney(line.lineCost, shown.cost?.currency)}</Text>
                            ) : null}
                          </View>
                        )}
                      </IngredientSwapSlot>
                    );
                  })}
                </View>
              ))
            )}
          </Card>
        </View>
        <View style={desktop ? styles.col : styles.stackCol}>
          <Card>
            <View style={styles.methodHeader}>
              <Text style={styles.heading}>Method</Text>
              <View style={styles.methodToggle}>
                <Text style={styles.toggleLabel}>Show amounts</Text>
                <Switch
                  value={showAmountsInSteps}
                  onValueChange={setShowAmountsInSteps}
                  trackColor={{ false: colors.border, true: colors.accentMuted }}
                  thumbColor={showAmountsInSteps ? colors.accent : colors.textMuted}
                />
              </View>
            </View>
            {methodSteps.length === 0 ? (
              <BodyText>No method listed.</BodyText>
            ) : (
              (() => {
                let stepNo = 0;
                return methodGroups.map((group) => (
                  <View key={group.key} style={styles.group}>
                    {group.section ? <Text style={styles.groupLabel}>{group.section}</Text> : null}
                    {group.items.map((step) => {
                      stepNo += 1;
                      return (
                        <View key={`${group.key}-${stepNo}`} style={styles.step}>
                          <Text style={[styles.stepNum, cookMode && styles.cookStepNum]}>{stepNo}.</Text>
                          <TimedStepText
                            text={step.text}
                            style={[styles.stepText, cookMode && styles.cookStepText, wrapText]}
                            onDurationPress={(match) =>
                              timerDraft.openDuration(match, `${recipe.name} · Step ${stepNo}`)
                            }
                          />
                        </View>
                      );
                    })}
                  </View>
                ));
              })()
            )}
          </Card>
        </View>
      </View>
      {recipe.chefTip ? (
        <Card>
          <Text style={styles.heading}>Chef tip</Text>
          <BodyText>{recipe.chefTip}</BodyText>
        </Card>
      ) : null}
      {householdOwned ? (
        <Card>
          <Field label="Notes" value={notes} onChangeText={setNotes} multiline />
          <Btn
            label="Save notes"
            variant="secondary"
            disabled={!meals.online}
            onPress={() => void meals.updateHouseholdRecipe(recipe.id, { notes })}
          />
        </Card>
      ) : recipe.notes ? (
        <Card>
          <Text style={styles.heading}>Notes</Text>
          <BodyText>{recipe.notes}</BodyText>
        </Card>
      ) : null}
    </ScrollView>
    <StartTimerSheet draft={timerDraft.draft} onClose={timerDraft.close} />
    <Toast visible={toast !== null} message={toast ?? ''} onDismiss={() => setToast(null)} />
    </>
  );
}

function Macro({ label, value, suffix }: { label: string; value?: number; suffix?: string }) {
  return (
    <View style={styles.macro}>
      <Text style={styles.macroVal}>
        {value ?? '—'}
        {suffix ?? ''}
      </Text>
      <Text style={styles.macroLabel}>{label}</Text>
    </View>
  );
}

function BodyText({ children }: { children: ReactNode }) {
  return (
    <View style={styles.bodyWrap}>
      <Text style={[styles.body, wrapText]}>{children}</Text>
    </View>
  );
}

const wrapText = (
  Platform.OS === 'web'
    ? {
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
      }
    : undefined
) as TextStyle | undefined;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  rootDesktop: { padding: 48 },
  content: { padding: space.md, gap: 12, paddingBottom: 48 },
  contentDesktop: { paddingHorizontal: 48, maxWidth: 980, width: '100%', alignSelf: 'center' },
  back: { color: colors.accent, fontWeight: '700' },
  sourceRow: { alignSelf: 'flex-start', marginTop: -4 },
  hero: { height: 220, borderRadius: radius.lg, overflow: 'hidden', position: 'relative' },
  heroDesktop: { height: 320 },
  removeCatalog: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 16, 22, 0.72)',
    borderWidth: 1,
    borderColor: colors.danger,
  },
  removeCatalogDisabled: { opacity: 0.45 },
  removeCatalogMark: { color: colors.danger, fontSize: 22, fontWeight: '700', lineHeight: 24, marginTop: -1 },
  imageNote: { marginTop: -4 },
  title: { color: colors.text, fontSize: 28, fontWeight: '700' },
  allergyAlert: { color: colors.warning, fontSize: 14, fontWeight: '700' },
  titleDesktop: { fontSize: 40 },
  meta: { color: colors.textMuted },
  creatorLink: { color: colors.accent, fontWeight: '700' },
  costHero: { color: colors.text, fontSize: 22, fontWeight: '800' },
  ingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  ingLead: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  ingName: { flexGrow: 0, flexShrink: 1, minWidth: 0 },
  ingLink: { color: colors.accent, fontWeight: '700' },
  ingCost: { color: colors.textMuted, fontSize: 13, fontWeight: '700', flexShrink: 0 },
  macros: { flexDirection: 'row', gap: 8 },
  macro: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  macroVal: { color: colors.text, fontWeight: '800', fontSize: 16 },
  macroLabel: { color: colors.textDim, fontSize: 11, textTransform: 'uppercase' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  servesRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  servesBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  servesBtnDisabled: { opacity: 0.4 },
  servesBtnLabel: { color: colors.text, fontSize: 18, fontWeight: '700', lineHeight: 22 },
  servesValue: { minWidth: 28, textAlign: 'center', color: colors.text, fontSize: 16, fontWeight: '800' },
  hiddenHint: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: -4 },
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  bodyWrap: { width: '100%', minWidth: 0, flexShrink: 1 },
  body: { color: colors.textMuted, fontSize: 14, lineHeight: 21, flexShrink: 1 },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    width: '100%',
    minWidth: 0,
  },
  stepNum: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    minWidth: 22,
    flexShrink: 0,
  },
  stepText: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  cookBody: {
    color: colors.text,
    fontSize: 17,
    lineHeight: 26,
  },
  cookStepNum: {
    color: colors.text,
    fontSize: 17,
    lineHeight: 26,
    minWidth: 28,
  },
  cookStepText: {
    color: colors.text,
    fontSize: 17,
    lineHeight: 26,
  },
  group: { gap: 8, marginTop: 8 },
  groupLabel: { color: colors.text, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  methodHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  methodToggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  cols: { flexDirection: 'row', gap: 16, alignItems: 'flex-start', width: '100%', minWidth: 0 },
  col: { flex: 1, minWidth: 0, maxWidth: '100%' },
  stack: { gap: 12, width: '100%' },
  stackCol: { width: '100%', minWidth: 0 },
});
