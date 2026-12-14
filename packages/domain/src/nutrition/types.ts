import type { NutritionGoals } from '../meals/types';

export type FoodLogSource =
  | 'manual'
  | 'catalog'
  | 'barcode'
  | 'ai_text'
  | 'ai_photo'
  | 'plan_meal'
  | 'mcp';

export type BarcodeFoodProduct = {
  barcode: string;
  name: string;
  brands: string | null;
  calories100g: number;
  protein100g: number;
  carbs100g: number;
  fat100g: number;
  servingQtyG: number | null;
  servingLabel: string | null;
  cached: boolean;
};

export type FoodLogEntry = {
  id: string;
  householdId: string;
  personId: string;
  loggedOn: string;
  slotKey: string | null;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  source: FoodLogSource;
  recipeId: string | null;
  note: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type FoodLogDraft = {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  slotKey?: string | null;
  note?: string | null;
  recipeId?: string | null;
  source: FoodLogSource;
};

export type DayMacroTotals = NutritionGoals;

export type DayMacroProgress = {
  totals: DayMacroTotals;
  goals: NutritionGoals;
  remaining: DayMacroTotals;
  burnedCalories: number;
};

export type NutritionSex = 'male' | 'female' | 'other';

export type NutritionActivity =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export type NutritionSharePrefs = {
  shareFoodLog: boolean;
  shareGoals: boolean;
  shareSteps: boolean;
  shareWeight: boolean;
  shareHeight: boolean;
  shareSleep: boolean;
  shareMood: boolean;
};

export type NutritionDailySleep = {
  loggedOn: string;
  hours: number;
  /** 1–5, null when not rated. */
  quality: number | null;
};

export type NutritionDailyMood = {
  loggedOn: string;
  /** 1 (low) – 5 (great). */
  score: number;
  note: string | null;
};

export type NutritionBodyMetrics = {
  weightKg: number | null;
  heightCm: number | null;
  sex: NutritionSex | null;
  activity: NutritionActivity;
};

export type NutritionDailySteps = {
  loggedOn: string;
  steps: number;
};
