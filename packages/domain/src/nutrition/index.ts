export type {
  BarcodeFoodProduct,
  DayMacroProgress,
  DayMacroTotals,
  FoodLogDraft,
  FoodLogEntry,
  FoodLogSource,
  NutritionActivity,
  NutritionBodyMetrics,
  NutritionDailyMood,
  NutritionDailySleep,
  NutritionDailySteps,
  NutritionSex,
  NutritionSharePrefs,
} from './types';

export type { FoodBaseUnit, FoodCatalogEntry, FoodMacros } from './food-catalog';

export {
  FOOD_CATALOG,
  findFoodForIngredient,
  getFoodCatalogEntry,
  normalizeFoodQuery,
  scaleFoodFromAmountString,
  scaleFoodServing,
  searchFoodCatalog,
  toFoodBaseUnit,
} from './food-catalog';

export {
  clampMacro,
  dayMacroProgress,
  draftFromMacros,
  emptyMacros,
  normalizeMacros,
  pctOfGoal,
  remainingToGoal,
  sumFoodLogMacros,
} from './totals';

export type {
  BodyMetricsInput,
  DayEnergySnapshot,
  EnergyBalance,
  WeekEnergyRollup,
} from './energy';

export {
  NUTRITION_WELLNESS_DISCLAIMER,
  ageYearsFromBirthday,
  buildDayEnergySnapshot,
  energyBalance,
  estimateBmr,
  estimateStepsBurn,
  estimateTdee,
  guidedGoalPresets,
  resolveBodyKg,
  weekEnergyRollup,
} from './energy';
