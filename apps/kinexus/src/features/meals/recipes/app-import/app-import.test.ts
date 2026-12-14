import { gzipSync, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { ingredientsFromText, methodFromText, parseCsv, parseMinutes, splitIngredientLine } from './common';
import { fromPlanToEatText } from './formats';
import { readRecipeExport } from './read-export';

describe('splitIngredientLine', () => {
  it('splits amounts and units', () => {
    expect(splitIngredientLine('2 1/2 cups plain flour')).toEqual({ amount: '2 1/2 cups', name: 'plain flour' });
    expect(splitIngredientLine('½ tsp salt')).toEqual({ amount: '½ tsp', name: 'salt' });
    expect(splitIngredientLine('3-4 cloves garlic, crushed')).toEqual({ amount: '3-4 cloves', name: 'garlic, crushed' });
    expect(splitIngredientLine('200g butter')).toEqual({ amount: '200 g', name: 'butter' });
    expect(splitIngredientLine('2 eggs')).toEqual({ amount: '2', name: 'eggs' });
    expect(splitIngredientLine('Salt and pepper')).toEqual({ name: 'Salt and pepper' });
  });

  it('keeps sections from headers', () => {
    expect(ingredientsFromText('# Sauce\n1 tbsp soy\n\nTopping:\n2 spring onions')).toEqual([
      { amount: '1 tbsp', name: 'soy', section: 'Sauce' },
      { amount: '2', name: 'spring onions', section: 'Topping' },
    ]);
  });
});

describe('methodFromText', () => {
  it('splits numbered lines and paragraphs', () => {
    expect(methodFromText('1. Boil water.\n2. Add pasta.')).toEqual(['Boil water.', 'Add pasta.']);
    expect(methodFromText('Mix it\nwell.\n\nBake.')).toEqual(['Mix it well.', 'Bake.']);
  });
});

describe('parseMinutes', () => {
  it('reads common time formats', () => {
    expect(parseMinutes('1 hr 30 mins')).toBe(90);
    expect(parseMinutes('PT1H15M')).toBe(75);
    expect(parseMinutes('45')).toBe(45);
    expect(parseMinutes('1:05')).toBe(65);
    expect(parseMinutes('')).toBeUndefined();
  });
});

describe('parseCsv', () => {
  it('handles quoted newlines and escaped quotes', () => {
    expect(parseCsv('a,b\n"x\ny","say ""hi"""\n')).toEqual([
      ['a', 'b'],
      ['x\ny', 'say "hi"'],
    ]);
  });
});

describe('readRecipeExport', () => {
  it('reads a Paprika .paprikarecipes zip of gzipped JSON', () => {
    const recipe = {
      name: 'Pad Thai',
      ingredients: '200g rice noodles\n2 eggs',
      directions: 'Soak noodles.\nFry.',
      servings: '4 servings',
      prep_time: '15 mins',
      cook_time: '10 mins',
      categories: ['Thai', 'Dinner'],
      source_url: 'https://example.com/pad-thai',
      photo_data: Buffer.from([0xff, 0xd8, 0xff]).toString('base64'),
    };
    const zip = zipSync({ 'Pad Thai.paprikarecipe': gzipSync(strToU8(JSON.stringify(recipe))) });
    const out = readRecipeExport('Export.paprikarecipes', zip);
    expect(out.app).toBe('paprika');
    const draft = out.recipes[0].draft;
    expect(draft.name).toBe('Pad Thai');
    expect(draft.ingredients).toEqual([
      { amount: '200 g', name: 'rice noodles' },
      { amount: '2', name: 'eggs' },
    ]);
    expect(draft.method).toEqual(['Soak noodles.', 'Fry.']);
    expect(draft.servings).toBe(4);
    expect(draft.cookTime).toBe(25);
    expect(draft.mealSlots).toEqual(['dinner']);
    expect(draft.cuisines).toEqual(['Thai']);
    expect(draft.sourceUrl).toBe('https://example.com/pad-thai');
    expect(out.recipes[0].image?.kind).toBe('bytes');
  });

  it('reads a Mela .melarecipes zip and a single .melarecipe', () => {
    const recipe = { title: 'Pancakes', ingredients: '# Batter\n1 cup flour', instructions: 'Whisk.\nCook.', yield: '8', categories: ['Breakfast'], images: [] };
    const zip = zipSync({ 'Pancakes.melarecipe': strToU8(JSON.stringify(recipe)) });
    const many = readRecipeExport('Breakfast.melarecipes', zip);
    expect(many.app).toBe('mela');
    expect(many.recipes[0].draft.ingredients).toEqual([{ amount: '1 cup', name: 'flour', section: 'Batter' }]);
    expect(many.recipes[0].draft.mealSlots).toEqual(['breakfast']);
    const one = readRecipeExport('Pancakes.melarecipe', strToU8(JSON.stringify(recipe)));
    expect(one.recipes).toHaveLength(1);
  });

  it('reads a Plan to Eat CSV', () => {
    const csv = [
      'Title,Course,Cuisine,Description,Url,Prep Time,Cook Time,Servings,Ingredients,Directions,Tags,Photo Url',
      '"Chili","Main Course","Mexican","Hearty",https://ex.com/chili,10 min,1 hr,6,"1 lb beef\n1 can beans","Brown beef.\nSimmer.","winter",https://ex.com/c.jpg',
    ].join('\n');
    const out = readRecipeExport('recipes.csv', strToU8(csv));
    expect(out.app).toBe('plantoeat');
    const r = out.recipes[0];
    expect(r.draft.ingredients).toEqual([
      { amount: '1 lb', name: 'beef' },
      { amount: '1 can', name: 'beans' },
    ]);
    expect(r.draft.cookTime).toBe(70);
    expect(r.draft.mealSlots).toEqual(['dinner']);
    expect(r.draft.cuisines).toEqual(['Mexican']);
    expect(r.image).toEqual({ kind: 'url', url: 'https://ex.com/c.jpg' });
  });

  it('reads the Plan to Eat text export', () => {
    const txt = 'Title: Soup\nServes: 2\nIngredients:\n1 onion\n2 cups stock\nDirections:\nChop.\nSimmer.\n--------------\nTitle: Toast\nIngredients:\n1 slice bread\nDirections:\nToast it.';
    const out = fromPlanToEatText(txt);
    expect(out.map((r) => r.draft.name)).toEqual(['Soup', 'Toast']);
    expect(out[0].draft.servings).toBe(2);
    expect(out[0].draft.method).toEqual(['Chop.', 'Simmer.']);
  });

  it('reports unknown files', () => {
    expect(readRecipeExport('notes.txt', strToU8('hello')).app).toBeNull();
  });
});
