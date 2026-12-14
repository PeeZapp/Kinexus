import { parseAmount } from '../meals/amounts';

export type FoodBaseUnit = 'g' | 'ml' | 'each';

export type FoodMacros = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type FoodCatalogEntry = {
  id: string;
  name: string;
  aliases: string[];
  /** All must appear in an ingredient name for recipe matching. */
  matchKeywords: string[];
  /** At least one must appear when set (recipe match refinements). */
  matchAny?: string[];
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  baseAmount: number;
  baseUnit: FoodBaseUnit;
  defaultServingLabel?: string;
};

function entry(
  id: string,
  name: string,
  macros: [number, number, number, number],
  opts: {
    aliases?: string[];
    matchKeywords?: string[];
    matchAny?: string[];
    baseAmount?: number;
    baseUnit?: FoodBaseUnit;
    defaultServingLabel?: string;
  } = {},
): FoodCatalogEntry {
  const baseUnit = opts.baseUnit ?? 'g';
  const baseAmount = opts.baseAmount ?? (baseUnit === 'each' ? 1 : 100);
  const matchKeywords = opts.matchKeywords ?? [name.toLowerCase()];
  const label =
    opts.defaultServingLabel ??
    (baseUnit === 'each' ? `${baseAmount === 1 ? '1' : String(baseAmount)}` : `${baseAmount}${baseUnit}`);
  return {
    id,
    name,
    aliases: opts.aliases ?? [],
    matchKeywords,
    matchAny: opts.matchAny,
    calories: macros[0],
    protein: macros[1],
    carbs: macros[2],
    fat: macros[3],
    baseAmount,
    baseUnit,
    defaultServingLabel: label,
  };
}

/** Typical USDA-style values for home cooking and everyday logging, per baseAmount. */
export const FOOD_CATALOG: readonly FoodCatalogEntry[] = [
  // Proteins
  entry('chicken-breast', 'Chicken breast', [165, 31, 0, 3.6], {
    aliases: ['chicken fillet'],
    matchKeywords: ['chicken'],
    matchAny: ['breast', 'fillet'],
  }),
  entry('chicken-thigh', 'Chicken thigh', [177, 24, 0, 8.8], {
    aliases: ['chicken drumstick', 'chicken leg'],
    matchKeywords: ['chicken'],
    matchAny: ['thigh', 'drumstick', 'leg'],
  }),
  entry('chicken-wing', 'Chicken wing', [215, 19, 0, 15], {
    matchKeywords: ['chicken'],
    matchAny: ['wing'],
  }),
  entry('chicken', 'Chicken', [239, 27, 0, 14], { matchKeywords: ['chicken'] }),
  entry('beef-mince', 'Beef mince', [250, 26, 0, 15], {
    aliases: ['ground beef', 'mince'],
    matchKeywords: ['beef'],
    matchAny: ['mince', 'ground'],
  }),
  entry('beef-steak', 'Beef steak', [271, 25, 0, 19], {
    aliases: ['sirloin', 'fillet steak'],
    matchKeywords: ['beef'],
    matchAny: ['steak', 'sirloin', 'fillet'],
  }),
  entry('beef', 'Beef', [250, 26, 0, 16], { matchKeywords: ['beef'] }),
  entry('lamb', 'Lamb', [294, 25, 0, 21]),
  entry('pork', 'Pork', [242, 27, 0, 14]),
  entry('bacon', 'Bacon', [541, 37, 1.4, 42]),
  entry('sausage', 'Sausage', [301, 12, 5, 27]),
  entry('chorizo', 'Chorizo', [455, 24, 2, 38]),
  entry('turkey', 'Turkey', [189, 29, 0, 7]),
  entry('ham', 'Ham', [145, 21, 1.5, 5.5]),
  entry('salmon', 'Salmon', [208, 20, 0, 13]),
  entry('tuna-canned', 'Tuna (canned)', [132, 29, 0, 1.3], {
    aliases: ['tinned tuna'],
    matchKeywords: ['tuna'],
    matchAny: ['canned', 'tin', 'tinned'],
  }),
  entry('tuna', 'Tuna', [144, 23, 0, 5], { matchKeywords: ['tuna'] }),
  entry('prawn', 'Prawns', [99, 24, 0.2, 0.3], { aliases: ['prawn'], matchKeywords: ['prawn'] }),
  entry('shrimp', 'Shrimp', [99, 24, 0.2, 0.3]),
  entry('cod', 'Cod', [82, 18, 0, 0.7]),
  entry('fish', 'Fish', [136, 19, 0, 6]),
  entry('tofu', 'Tofu', [76, 8, 1.9, 4.8]),
  entry('tempeh', 'Tempeh', [192, 20, 8, 11]),
  entry('egg', 'Egg', [72, 6.3, 0.4, 4.8], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 egg',
  }),
  entry('egg-white', 'Egg white', [17, 3.6, 0.2, 0.1], {
    aliases: ['egg whites'],
    matchKeywords: ['egg'],
    matchAny: ['white'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 white',
  }),

  // Dairy
  entry('butter', 'Butter', [717, 0.9, 0.1, 81]),
  entry('parmesan', 'Parmesan', [431, 38, 4, 29]),
  entry('cheddar', 'Cheddar', [402, 25, 1.3, 33]),
  entry('mozzarella', 'Mozzarella', [280, 22, 2.2, 17]),
  entry('feta', 'Feta', [264, 14, 4, 21]),
  entry('halloumi', 'Halloumi', [321, 22, 2, 26], { aliases: ['haloumi'] }),
  entry('haloumi', 'Haloumi', [321, 22, 2, 26]),
  entry('cheese', 'Cheese', [350, 22, 2.5, 28]),
  entry('cream-double', 'Double cream', [340, 2, 3, 36], {
    aliases: ['heavy cream', 'whipping cream'],
    matchKeywords: ['cream'],
    matchAny: ['double', 'heavy', 'whipping'],
    baseUnit: 'ml',
  }),
  entry('cream', 'Cream', [198, 2.4, 3, 19], { matchKeywords: ['cream'], baseUnit: 'ml' }),
  entry('milk', 'Milk', [61, 3.2, 4.8, 3.3], { baseUnit: 'ml', defaultServingLabel: '250ml' }),
  entry('milk-skim', 'Skim milk', [34, 3.4, 5, 0.1], {
    aliases: ['skimmed milk', 'low fat milk'],
    matchKeywords: ['milk'],
    matchAny: ['skim', 'skimmed', 'low fat'],
    baseUnit: 'ml',
    defaultServingLabel: '250ml',
  }),
  entry('yoghurt', 'Yoghurt', [59, 10, 3.6, 0.4], { aliases: ['yogurt', 'greek yoghurt'] }),
  entry('yogurt', 'Yogurt', [59, 10, 3.6, 0.4]),
  entry('cottage-cheese', 'Cottage cheese', [98, 11, 3.4, 4.3]),
  entry('protein-shake', 'Protein shake', [120, 24, 3, 1.5], {
    aliases: ['protein powder drink', 'whey shake'],
    matchKeywords: ['protein'],
    matchAny: ['shake', 'powder', 'whey'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 serve',
  }),

  // Veg
  entry('onion', 'Onion', [40, 1.1, 9, 0.1]),
  entry('garlic', 'Garlic', [149, 6.4, 33, 0.5]),
  entry('tomato', 'Tomato', [18, 0.9, 3.9, 0.2]),
  entry('capsicum', 'Capsicum', [31, 1, 6, 0.3], { aliases: ['bell pepper', 'pepper'] }),
  entry('bell-pepper', 'Bell pepper', [31, 1, 6, 0.3]),
  entry('carrot', 'Carrot', [41, 0.9, 10, 0.2]),
  entry('sweet-potato', 'Sweet potato', [86, 1.6, 20, 0.1], {
    matchKeywords: ['potato'],
    matchAny: ['sweet'],
  }),
  entry('potato', 'Potato', [77, 2, 17, 0.1], { matchKeywords: ['potato'] }),
  entry('mushroom', 'Mushroom', [22, 3.1, 3.3, 0.3]),
  entry('broccoli', 'Broccoli', [34, 2.8, 7, 0.4]),
  entry('spinach', 'Spinach', [23, 2.9, 3.6, 0.4]),
  entry('zucchini', 'Zucchini', [17, 1.2, 3.1, 0.3], { aliases: ['courgette'] }),
  entry('courgette', 'Courgette', [17, 1.2, 3.1, 0.3]),
  entry('lettuce', 'Lettuce', [15, 1.4, 2.9, 0.2]),
  entry('cucumber', 'Cucumber', [15, 0.7, 3.6, 0.1]),
  entry('corn', 'Corn', [96, 3.4, 21, 1.5], { aliases: ['sweetcorn'] }),
  entry('peas', 'Peas', [81, 5.4, 14, 0.4]),
  entry('green-beans', 'Green beans', [31, 1.8, 7, 0.1], { aliases: ['beans'] }),
  entry('cabbage', 'Cabbage', [25, 1.3, 6, 0.1]),
  entry('cauliflower', 'Cauliflower', [25, 1.9, 5, 0.3]),
  entry('pumpkin', 'Pumpkin', [26, 1, 7, 0.1]),
  entry('salad-mix', 'Salad mix', [20, 1.5, 3, 0.2], {
    aliases: ['mixed salad', 'garden salad'],
    matchKeywords: ['salad'],
    defaultServingLabel: '100g',
  }),

  // Fruit
  entry('avocado', 'Avocado', [240, 3, 12, 22], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 avocado',
  }),
  entry('lemon', 'Lemon', [17, 0.6, 5, 0.2], { baseAmount: 1, baseUnit: 'each' }),
  entry('lime', 'Lime', [20, 0.5, 7, 0.1], { baseAmount: 1, baseUnit: 'each' }),
  entry('apple', 'Apple', [95, 0.5, 25, 0.3], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 apple',
  }),
  entry('banana', 'Banana', [105, 1.3, 27, 0.4], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 banana',
  }),
  entry('orange', 'Orange', [62, 1.2, 15, 0.2], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 orange',
  }),
  entry('berries', 'Berries', [57, 0.7, 14, 0.3], {
    aliases: ['strawberry', 'blueberry', 'raspberry'],
    matchKeywords: ['berr'],
  }),
  entry('grapes', 'Grapes', [69, 0.7, 18, 0.2]),
  entry('mango', 'Mango', [60, 0.8, 15, 0.4]),
  entry('pear', 'Pear', [57, 0.4, 15, 0.1], { baseAmount: 1, baseUnit: 'each' }),
  entry('watermelon', 'Watermelon', [30, 0.6, 8, 0.2]),

  // Grains / carbs
  entry('pasta', 'Pasta (dry)', [371, 13, 75, 1.5], { aliases: ['dry pasta'] }),
  entry('pasta-cooked', 'Pasta (cooked)', [131, 5, 25, 1.1], {
    aliases: ['cooked pasta', 'spaghetti cooked'],
    matchKeywords: ['pasta'],
    matchAny: ['cooked', 'boiled'],
  }),
  entry('spaghetti', 'Spaghetti (dry)', [371, 13, 75, 1.5]),
  entry('rice-cooked', 'Rice (cooked)', [130, 2.7, 28, 0.3], {
    aliases: ['white rice', 'steamed rice'],
    matchKeywords: ['rice'],
  }),
  entry('brown-rice', 'Brown rice (cooked)', [112, 2.3, 24, 0.8], {
    matchKeywords: ['rice'],
    matchAny: ['brown'],
  }),
  entry('flour', 'Flour', [364, 10, 76, 1]),
  entry('oats', 'Oats', [389, 17, 66, 7], {
    aliases: ['rolled oats', 'oatmeal'],
    matchKeywords: ['oat'],
  }),
  entry('oats-cooked', 'Porridge', [71, 2.5, 12, 1.5], {
    aliases: ['cooked oats', 'oatmeal bowl'],
    matchKeywords: ['porridge'],
    defaultServingLabel: '250g',
  }),
  entry('breadcrumb', 'Breadcrumbs', [395, 13, 72, 5], { matchKeywords: ['breadcrumb'] }),
  entry('bread-roll', 'Bread roll', [150, 5, 28, 2], {
    aliases: ['bun', 'burger bun'],
    matchKeywords: ['bread'],
    matchAny: ['bun', 'roll'],
    baseAmount: 1,
    baseUnit: 'each',
  }),
  entry('bun', 'Bun', [150, 5, 28, 2], { baseAmount: 1, baseUnit: 'each' }),
  entry('roll', 'Roll', [150, 5, 28, 2], { baseAmount: 1, baseUnit: 'each' }),
  entry('bread-slice', 'Bread slice', [80, 3, 15, 1], {
    aliases: ['toast', 'slice of bread'],
    matchKeywords: ['bread'],
    matchAny: ['slice', 'toast'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 slice',
  }),
  entry('bread', 'Bread', [265, 9, 49, 3.2], { matchKeywords: ['bread'] }),
  entry('tortilla', 'Tortilla', [140, 4, 24, 3.5], {
    aliases: ['wrap'],
    baseAmount: 1,
    baseUnit: 'each',
  }),
  entry('wrap', 'Wrap', [140, 4, 24, 3.5], { baseAmount: 1, baseUnit: 'each' }),
  entry('lentil', 'Lentils (cooked)', [116, 9, 20, 0.4], { aliases: ['lentils'] }),
  entry('chickpea', 'Chickpeas', [164, 9, 27, 2.6], { aliases: ['garbanzo'] }),
  entry('quinoa', 'Quinoa (cooked)', [120, 4.4, 21, 1.9]),
  entry('couscous', 'Couscous (cooked)', [112, 3.8, 23, 0.2]),
  entry('noodle', 'Noodles (cooked)', [138, 4.5, 25, 2], { aliases: ['ramen noodles'] }),
  entry('cereal', 'Breakfast cereal', [378, 7, 84, 1.5], {
    aliases: ['cornflakes'],
    defaultServingLabel: '40g',
  }),

  // Fats / sauces / pantry
  entry('olive-oil', 'Olive oil', [119, 0, 0, 13.5], {
    baseAmount: 15,
    baseUnit: 'ml',
    defaultServingLabel: '1 tbsp',
  }),
  entry('oil', 'Oil', [120, 0, 0, 13.6], { baseAmount: 15, baseUnit: 'ml', defaultServingLabel: '1 tbsp' }),
  entry('coconut-milk', 'Coconut milk', [197, 2, 3, 21], { baseUnit: 'ml' }),
  entry('soy-sauce', 'Soy sauce', [8, 1.3, 0.8, 0], { baseAmount: 15, baseUnit: 'ml' }),
  entry('honey', 'Honey', [64, 0.1, 17, 0], { baseAmount: 15, baseUnit: 'g', defaultServingLabel: '1 tbsp' }),
  entry('sugar', 'Sugar', [387, 0, 100, 0]),
  entry('mayonnaise', 'Mayonnaise', [94, 0.1, 0.1, 10], { baseAmount: 15, baseUnit: 'g' }),
  entry('ketchup', 'Ketchup', [15, 0.2, 4, 0], { baseAmount: 15, baseUnit: 'g' }),
  entry('mustard', 'Mustard', [10, 0.6, 1, 0.5], { baseAmount: 15, baseUnit: 'g' }),
  entry('stock', 'Stock', [5, 0.5, 0.5, 0.1], { aliases: ['broth'], baseUnit: 'ml' }),
  entry('broth', 'Broth', [5, 0.5, 0.5, 0.1], { baseUnit: 'ml' }),
  entry('peanut-butter', 'Peanut butter', [94, 4, 3, 8], {
    baseAmount: 16,
    baseUnit: 'g',
    defaultServingLabel: '1 tbsp',
  }),
  entry('hummus', 'Hummus', [166, 8, 14, 10]),

  // Drinks
  entry('water', 'Water', [0, 0, 0, 0], { baseUnit: 'ml', defaultServingLabel: '250ml' }),
  entry('wine', 'Wine', [83, 0.1, 2.6, 0], {
    baseUnit: 'ml',
    defaultServingLabel: '150ml',
  }),
  entry('beer', 'Beer', [43, 0.5, 3.6, 0], {
    baseUnit: 'ml',
    defaultServingLabel: '375ml',
  }),
  entry('coffee-black', 'Coffee (black)', [2, 0.3, 0, 0], {
    aliases: ['espresso', 'americano'],
    matchKeywords: ['coffee'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 cup',
  }),
  entry('latte', 'Latte', [120, 6, 10, 5], {
    aliases: ['flat white', 'cappuccino'],
    matchKeywords: ['latte'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 cup',
  }),
  entry('orange-juice', 'Orange juice', [45, 0.7, 10, 0.2], {
    baseUnit: 'ml',
    defaultServingLabel: '250ml',
  }),
  entry('soft-drink', 'Soft drink', [42, 0, 11, 0], {
    aliases: ['soda', 'cola', 'coke'],
    matchKeywords: ['cola'],
    baseUnit: 'ml',
    defaultServingLabel: '375ml',
  }),

  // Common meals / snacks (per typical serve)
  entry('pizza-slice', 'Pizza slice', [285, 12, 36, 10], {
    aliases: ['slice of pizza'],
    matchKeywords: ['pizza'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 slice',
  }),
  entry('burger', 'Burger', [540, 25, 40, 30], {
    aliases: ['hamburger', 'cheeseburger'],
    matchKeywords: ['burger'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 burger',
  }),
  entry('fries', 'Fries', [312, 3.4, 41, 15], {
    aliases: ['chips', 'french fries', 'hot chips'],
    matchKeywords: ['fries'],
    defaultServingLabel: '100g',
  }),
  entry('sandwich', 'Sandwich', [350, 15, 40, 12], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 sandwich',
  }),
  entry('sushi-roll', 'Sushi roll', [200, 8, 30, 5], {
    aliases: ['maki', 'sushi'],
    matchKeywords: ['sushi'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 roll',
  }),
  entry('ramen-bowl', 'Ramen bowl', [450, 18, 55, 15], {
    aliases: ['ramen'],
    matchKeywords: ['ramen'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 bowl',
  }),
  entry('curry-serve', 'Curry (serve)', [350, 18, 30, 15], {
    aliases: ['curry'],
    matchKeywords: ['curry'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 serve',
  }),
  entry('stir-fry', 'Stir fry', [320, 22, 25, 12], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 serve',
  }),
  entry('salad-meal', 'Salad (meal)', [220, 12, 15, 12], {
    aliases: ['chicken salad'],
    matchKeywords: ['salad'],
    matchAny: ['meal', 'chicken', 'caesar'],
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 bowl',
  }),
  entry('protein-bar', 'Protein bar', [200, 20, 22, 7], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 bar',
  }),
  entry('nuts', 'Mixed nuts', [607, 20, 21, 54], {
    aliases: ['almonds', 'cashews'],
    matchKeywords: ['nut'],
    defaultServingLabel: '30g',
  }),
  entry('chocolate', 'Chocolate', [546, 5, 60, 31], {
    aliases: ['dark chocolate', 'milk chocolate'],
    defaultServingLabel: '30g',
  }),
  entry('ice-cream', 'Ice cream', [207, 3.5, 24, 11], {
    defaultServingLabel: '100g',
  }),
  entry('croissant', 'Croissant', [231, 5, 26, 12], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 croissant',
  }),
  entry('pancake', 'Pancake', [90, 2.5, 14, 2.5], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 pancake',
  }),
  entry('toast-avocado', 'Avocado toast', [280, 8, 28, 16], {
    baseAmount: 1,
    baseUnit: 'each',
    defaultServingLabel: '1 serve',
  }),
];

export function normalizeFoodQuery(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function toFoodBaseUnit(value: number, unit: string): { value: number; unit: FoodBaseUnit } | null {
  const u = unit.toLowerCase().trim();
  if (u === 'g' || u === 'gram' || u === 'grams') return { value, unit: 'g' };
  if (u === 'kg' || u === 'kilogram' || u === 'kilograms') return { value: value * 1000, unit: 'g' };
  if (u === 'oz' || u === 'ounce' || u === 'ounces') return { value: value * 28.35, unit: 'g' };
  if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') return { value: value * 453.6, unit: 'g' };
  if (u === 'ml' || u === 'milliliter' || u === 'millilitre' || u === 'milliliters' || u === 'millilitres') {
    return { value, unit: 'ml' };
  }
  if (u === 'l' || u === 'liter' || u === 'litre' || u === 'liters' || u === 'litres') return { value: value * 1000, unit: 'ml' };
  if (u === 'tbsp' || u === 'tablespoon' || u === 'tablespoons') return { value: value * 15, unit: 'ml' };
  if (u === 'tsp' || u === 'teaspoon' || u === 'teaspoons') return { value: value * 5, unit: 'ml' };
  if (u === 'cup' || u === 'cups') return { value: value * 240, unit: 'ml' };
  if (u === '' || u === 'each' || u === 'piece' || u === 'pieces' || u === 'unit' || u === 'units' || u === 'serve' || u === 'serves') {
    return { value, unit: 'each' };
  }
  if (u === 'clove' || u === 'cloves') return { value: value * 5, unit: 'g' };
  if (u === 'slice' || u === 'slices') return { value: value * 30, unit: 'g' };
  if (u === 'can' || u === 'tin' || u === 'cans' || u === 'tins') return { value: value * 400, unit: 'g' };
  return null;
}

/** Recipe-ingredient match: all matchKeywords in name; optional matchAny. */
export function findFoodForIngredient(ingredientName: string): FoodCatalogEntry | null {
  const name = normalizeFoodQuery(ingredientName);
  let best: FoodCatalogEntry | null = null;
  let bestScore = 0;
  for (const item of FOOD_CATALOG) {
    if (!item.matchKeywords.every((kw) => name.includes(kw))) continue;
    if (item.matchAny && !item.matchAny.some((kw) => name.includes(kw))) continue;
    const score =
      item.matchKeywords.reduce((sum, kw) => sum + kw.length, 0) +
      (item.matchAny ? item.matchAny.reduce((sum, kw) => sum + kw.length, 0) : 0);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

export function scaleFoodServing(
  entry: FoodCatalogEntry,
  amount: number,
  unit?: string,
): FoodMacros {
  const unitRaw = (unit ?? entry.baseUnit).trim();
  const converted = toFoodBaseUnit(amount, unitRaw || entry.baseUnit);
  const factor =
    converted && converted.unit === entry.baseUnit ? converted.value / entry.baseAmount : amount / entry.baseAmount;
  return {
    calories: entry.calories * factor,
    protein: entry.protein * factor,
    carbs: entry.carbs * factor,
    fat: entry.fat * factor,
  };
}

/** Scale from a free-text amount string (e.g. "200g", "2") for recipe lines. */
export function scaleFoodFromAmountString(entry: FoodCatalogEntry, amount?: string): FoodMacros {
  const parsed = parseAmount(amount);
  if (!parsed) {
    return {
      calories: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
    };
  }
  return scaleFoodServing(entry, parsed.value, parsed.unit || entry.baseUnit);
}

function searchHaystack(entry: FoodCatalogEntry): string {
  return normalizeFoodQuery([entry.name, ...entry.aliases, ...entry.matchKeywords, ...(entry.matchAny ?? [])].join(' '));
}

/**
 * Ranked catalog search. Empty query returns a short everyday starter list.
 */
export function searchFoodCatalog(query: string, limit = 40): FoodCatalogEntry[] {
  const q = normalizeFoodQuery(query);
  if (!q) {
    const starters = [
      'chicken-breast',
      'egg',
      'milk',
      'bread-slice',
      'rice-cooked',
      'banana',
      'yoghurt',
      'oats',
      'salmon',
      'pasta-cooked',
      'apple',
      'burger',
    ];
    return starters
      .map((id) => FOOD_CATALOG.find((e) => e.id === id))
      .filter((e): e is FoodCatalogEntry => Boolean(e))
      .slice(0, limit);
  }
  const terms = q.split(' ').filter(Boolean);
  const scored: { entry: FoodCatalogEntry; score: number }[] = [];
  for (const item of FOOD_CATALOG) {
    const hay = searchHaystack(item);
    const name = normalizeFoodQuery(item.name);
    if (!terms.every((t) => hay.includes(t))) continue;
    let score = 0;
    if (name === q) score += 100;
    else if (name.startsWith(q)) score += 60;
    else if (name.includes(q)) score += 40;
    for (const alias of item.aliases) {
      const a = normalizeFoodQuery(alias);
      if (a === q) score += 80;
      else if (a.startsWith(q)) score += 50;
      else if (a.includes(q)) score += 25;
    }
    for (const t of terms) {
      if (name.includes(t)) score += 10;
    }
    score += Math.min(item.name.length, 40) / 100;
    scored.push({ entry: item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  // Dedupe near-identical display names preferring higher score
  const seen = new Set<string>();
  const out: FoodCatalogEntry[] = [];
  for (const row of scored) {
    const key = normalizeFoodQuery(row.entry.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row.entry);
    if (out.length >= limit) break;
  }
  return out;
}

export function getFoodCatalogEntry(id: string): FoodCatalogEntry | null {
  return FOOD_CATALOG.find((e) => e.id === id) ?? null;
}
