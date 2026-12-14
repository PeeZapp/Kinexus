import type { Ingredient } from './types';
import {
  findFoodForIngredient,
  scaleFoodFromAmountString,
} from '../nutrition/food-catalog';

export type RecipeNutritionEstimate = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servings: number;
  coveredIngredients: number;
  totalIngredients: number;
};

export function nutritionKey(ingredients: readonly Ingredient[], servings?: number): string {
  const lines = ingredients
    .map((item) => `${(item.amount ?? '').trim().toLowerCase()}|${item.name.trim().toLowerCase()}`)
    .filter((line) => !line.endsWith('|'));
  return `${servings ?? ''}:${lines.join(';')}`;
}

export function estimateRecipeNutrition(
  ingredients: readonly Ingredient[],
  servings = 1,
): RecipeNutritionEstimate | null {
  const usable = ingredients.filter((item) => item.name.trim());
  if (usable.length === 0) return null;
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let covered = 0;
  for (const item of usable) {
    const entry = findFoodForIngredient(item.name);
    if (!entry) continue;
    covered += 1;
    const line = scaleFoodFromAmountString(entry, item.amount);
    calories += line.calories;
    protein += line.protein;
    carbs += line.carbs;
    fat += line.fat;
  }
  if (covered === 0) return null;
  const serves = Math.max(1, servings || 1);
  return {
    calories: Math.round(calories / serves),
    protein: Math.round(protein / serves),
    carbs: Math.round(carbs / serves),
    fat: Math.round(fat / serves),
    servings: serves,
    coveredIngredients: covered,
    totalIngredients: usable.length,
  };
}

export function nutritionCoverageLow(estimate: RecipeNutritionEstimate | null): boolean {
  if (!estimate) return true;
  return estimate.coveredIngredients / Math.max(1, estimate.totalIngredients) < 0.5;
}
