import type { NavPrimaryModuleKey } from '@/src/features/shell/modules';
import { MODULES } from '@/src/features/shell/modules';

export type GuideFeature = {
  id: string;
  title: string;
  body: string;
  /** When set, the section sheet offers a play affordance that opens this URL. */
  videoUrl?: string;
  /** Prompt for generating a short demo later; not shown in the UI. */
  videoPrompt?: string;
};

export type GuideSection = {
  key: string;
  label: string;
  summary: string;
  /** False for non-paged modules (e.g. Calendar) - learning only, no page toggle. */
  toggleable: boolean;
  features: GuideFeature[];
};

export type ModuleGuide = {
  key: NavPrimaryModuleKey;
  summary: string;
  sections: GuideSection[];
};

function feature(
  id: string,
  title: string,
  body: string,
  videoPrompt?: string,
  videoUrl?: string,
): GuideFeature {
  return { id, title, body, videoPrompt, videoUrl };
}

const GUIDES: Record<NavPrimaryModuleKey, ModuleGuide> = {
  meals: {
    key: 'meals',
    summary: MODULES.find((m) => m.key === 'meals')!.description,
    sections: [
      {
        key: 'plan',
        label: 'Plan',
        summary: 'Fill the week\'s meal slots from your recipes or quick ideas.',
        toggleable: true,
        features: [
          feature(
            'slots',
            'Weekly slots',
            'Assign breakfast, lunch, dinner, and snacks for each day so everyone sees what\'s cooking.',
            'Silent 15s screen recording of the Meals Plan week grid: tap an empty dinner slot, pick a recipe, slot fills with the dish name. No narration; soft UI highlight on the slot before and after.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/meals-plan-slots.mp4',
          ),
          feature(
            'swap',
            'Swap and clear',
            'Replace a meal or clear a slot when plans change - shopping stays in sync.',
            'Silent 12s clip: open a filled meal slot, tap swap to another recipe, then clear a different slot. Show the week updating.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/meals-plan-swap.mp4',
          ),
        ],
      },
      {
        key: 'generate',
        label: 'Generate',
        summary: 'Ask for a week of meals that fit household prefs and pantry.',
        toggleable: true,
        features: [
          feature(
            'week-gen',
            'Generate a week',
            'Produce a full plan from cuisine, diet, and equipment prefs instead of filling slots by hand.',
            'Silent 18s: Meals Generate screen, tap generate, progress, then week slots populate. Highlight the Generate control.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/meals-generate-week-gen.mp4',
          ),
          feature(
            'constraints',
            'Respect prefs',
            'Uses food settings (allergies, cuisines, appliances) so suggestions match how you actually cook.',
          ),
        ],
      },
      {
        key: 'shopping',
        label: 'Shopping',
        summary: 'A shared list of ingredients pulled from the week\'s plan.',
        toggleable: true,
        features: [
          feature(
            'from-plan',
            'From the plan',
            'Ingredients from filled slots land on shopping so you buy once for the week.',
            'Silent 12s: Shopping list with items grouped; check off a few items; remaining count updates.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/meals-shopping-from-plan.mp4',
          ),
          feature(
            'check-off',
            'Check off together',
            'Household members can tick items in the store - updates show for everyone.',
          ),
        ],
      },
      {
        key: 'pantry',
        label: 'Pantry',
        summary: 'Track what you already have so plans and shopping skip duplicates.',
        toggleable: true,
        features: [
          feature(
            'stock',
            'Stock on hand',
            'Log staples and leftovers so generate and shopping can use what you already bought.',
          ),
          feature(
            'use-first',
            'Use what you have',
            'Prefer pantry items when suggesting meals or building the shopping list.',
          ),
        ],
      },
      {
        key: 'setup',
        label: 'Setup',
        summary: 'Household food prefs: diets, allergies, cuisines, and kitchen gear.',
        toggleable: true,
        features: [
          feature(
            'diet',
            'Diet and allergies',
            'Set shared constraints so plans and recipes stay safe for everyone.',
          ),
          feature(
            'kitchen',
            'Cuisines and gear',
            'Tell Kinexus which cuisines you like and what appliances you have.',
          ),
        ],
      },
      {
        key: 'recipes',
        label: 'Recipes',
        summary: 'Your household recipe library - browse, cook, and reuse.',
        toggleable: true,
        features: [
          feature(
            'library',
            'Browse and cook',
            'Open any recipe for ingredients and steps; send it straight into a plan slot.',
            'Silent 15s: Recipes grid, open a recipe, scroll ingredients/steps, tap add to plan.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/meals-recipes-library.mp4',
          ),
          feature(
            'household',
            'Shared library',
            'Recipes belong to the household so anyone can cook from the same collection.',
          ),
        ],
      },
      {
        key: 'import',
        label: 'Import',
        summary: 'Bring recipes in from URLs, photos, or share targets.',
        toggleable: true,
        features: [
          feature(
            'url',
            'From a link',
            'Paste a recipe URL and Kinexus extracts the dish into your library.',
            'Silent 14s: Import screen, paste URL field fills, tap import, recipe appears in library.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/meals-import-url.mp4',
          ),
          feature(
            'share',
            'From share',
            'Share a recipe from another app into Kinexus on supported platforms.',
          ),
        ],
      },
    ],
  },

  lists: {
    key: 'lists',
    summary: MODULES.find((m) => m.key === 'lists')!.description,
    sections: [
      {
        key: 'lists',
        label: 'Lists',
        summary: 'Household checklists for chores, packing, and errands.',
        toggleable: true,
        features: [
          feature(
            'checklists',
            'Shared checklists',
            'Create lists anyone in the household can edit and check off.',
            'Silent 12s: Lists home, open a checklist, check two items, add a new line.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/lists-lists-checklists.mp4',
          ),
          feature(
            'assign',
            'Stay in sync',
            'Updates show for the whole household so nothing falls through the cracks.',
          ),
        ],
      },
      {
        key: 'wishlists',
        label: 'Wishlists',
        summary: 'Gifts and wants with links and notes for birthdays and holidays.',
        toggleable: true,
        features: [
          feature(
            'wants',
            'Save wants',
            'Add items with optional links so gift-givers know exactly what you mean.',
          ),
          feature(
            'share-wish',
            'Household visibility',
            'Others can browse your list when shopping for you - without spoiling surprises if you hide claimed items.',
          ),
        ],
      },
      {
        key: 'watchlist',
        label: 'Watchlist',
        summary: 'Movies and shows to watch, filtered by your streaming services.',
        toggleable: true,
        features: [
          feature(
            'queue',
            'What to watch',
            'Save titles and see which of your services carry them.',
            'Silent 14s: Watchlist, add a title, service badges appear; filter by a streaming service.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/lists-watchlist-queue.mp4',
          ),
          feature(
            'services',
            'Streaming services',
            'Set which platforms you subscribe to so availability stays relevant.',
          ),
        ],
      },
      {
        key: 'readlist',
        label: 'Readlist',
        summary: 'Books and articles you mean to get through.',
        toggleable: true,
        features: [
          feature(
            'books',
            'Reading queue',
            'Park books and long reads in one place instead of browser tabs.',
          ),
          feature(
            'progress',
            'Mark progress',
            'Track what\'s next versus finished so the pile stays honest.',
          ),
        ],
      },
      {
        key: 'saves',
        label: 'Saves',
        summary: 'Links and finds you want to keep without deciding yet.',
        toggleable: true,
        features: [
          feature(
            'catch-all',
            'Quick saves',
            'Drop a URL or note when you find something interesting; sort later.',
          ),
          feature(
            'from-share',
            'From other apps',
            'Share into Saves on supported devices so nothing gets lost in chat.',
          ),
        ],
      },
      {
        key: 'reader',
        label: 'Reader',
        summary: 'Distraction-light reading for saved articles.',
        toggleable: true,
        features: [
          feature(
            'clean',
            'Clean view',
            'Open saves in a reader layout focused on the text.',
          ),
          feature(
            'continue',
            'Pick up later',
            'Come back to the same article without hunting through history.',
          ),
        ],
      },
    ],
  },

  finances: {
    key: 'finances',
    summary: MODULES.find((m) => m.key === 'finances')!.description,
    sections: [
      {
        key: 'budget',
        label: 'Budget',
        summary: 'Monthly plan, categories, and bank-linked spending.',
        toggleable: true,
        features: [
          feature(
            'monthly',
            'Monthly budget',
            'Set envelopes or categories and see spend against the plan.',
            'Silent 16s: Budget overview with category bars; open one category; show remaining vs spent.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/finances-budget-monthly.mp4',
          ),
          feature(
            'bank',
            'Bank feed',
            'Connect accounts so transactions land automatically for categorization.',
          ),
        ],
      },
      {
        key: 'dashboard',
        label: 'Dashboard',
        summary: 'A snapshot of net worth and money at a glance.',
        toggleable: true,
        features: [
          feature(
            'net-worth',
            'Net worth',
            'Roll up cash, investments, and assets into one household picture.',
          ),
          feature(
            'trends',
            'Trends',
            'See how balances and spending move over recent periods.',
          ),
        ],
      },
      {
        key: 'assets',
        label: 'Assets',
        summary: 'Property, vehicles, and other owned value outside the markets.',
        toggleable: true,
        features: [
          feature(
            'track',
            'Track holdings',
            'Log major assets with estimated value so net worth stays complete.',
          ),
          feature(
            'update',
            'Update values',
            'Revise estimates when you refinance, sell, or reappraise.',
          ),
        ],
      },
      {
        key: 'shares',
        label: 'Shares',
        summary: 'Equity positions and lot tracking for the household.',
        toggleable: true,
        features: [
          feature(
            'positions',
            'Positions',
            'Record share holdings and see cost basis alongside market value.',
          ),
          feature(
            'lots',
            'Lots',
            'Keep purchase lots so sells can match cost correctly for tax views.',
          ),
        ],
      },
      {
        key: 'invest',
        label: 'Watchlist',
        summary: 'Tickers and ideas you are watching before you trade.',
        toggleable: true,
        features: [
          feature(
            'symbols',
            'Follow symbols',
            'Add tickers to watch price moves without logging a trade yet.',
            'Silent 12s: Invest watchlist, add a symbol, list updates with price row.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/finances-invest-symbols.mp4',
          ),
          feature(
            'ideas',
            'Trade ideas',
            'Note thesis and targets next to a symbol so journal entries stay grounded.',
          ),
        ],
      },
      {
        key: 'journal',
        label: 'Journal',
        summary: 'Log buys, sells, and notes for investment decisions.',
        toggleable: true,
        features: [
          feature(
            'trades',
            'Log trades',
            'Record entries with size, price, and notes for later review.',
            'Silent 14s: Journal list, open Log trade sheet, fill fields, save; new row appears.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/finances-journal-trades.mp4',
          ),
          feature(
            'tax',
            'Tax-oriented views',
            'Review realized activity when you need a year-end picture.',
          ),
        ],
      },
      {
        key: 'crypto',
        label: 'Crypto',
        summary: 'Wallets and crypto holdings tied into net worth.',
        toggleable: true,
        features: [
          feature(
            'wallets',
            'Wallets',
            'Add chain wallets or balances you want reflected in the household picture.',
          ),
          feature(
            'holdings',
            'Holdings',
            'Track coins and tokens alongside traditional assets.',
          ),
        ],
      },
      {
        key: 'metals',
        label: 'Metals',
        summary: 'Physical precious metals as part of household assets.',
        toggleable: true,
        features: [
          feature(
            'bullion',
            'Bullion and coins',
            'Log weight, metal type, and estimated value.',
          ),
          feature(
            'revalue',
            'Revalue',
            'Update quotes when you want metals reflected at current prices.',
          ),
        ],
      },
      {
        key: 'collectibles',
        label: 'Collectibles',
        summary: 'Art, gear, and collections that carry real value.',
        toggleable: true,
        features: [
          feature(
            'catalog',
            'Catalog pieces',
            'List items with notes and estimated worth for insurance and net worth.',
          ),
          feature(
            'photos',
            'Details that matter',
            'Keep enough context that a sale or claim isn\'t a scavenger hunt.',
          ),
        ],
      },
    ],
  },

  nutrition: {
    key: 'nutrition',
    summary: MODULES.find((m) => m.key === 'nutrition')!.description,
    sections: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        summary: 'Today\'s calories and macros against your goals.',
        toggleable: true,
        features: [
          feature(
            'today',
            'Today at a glance',
            'See remaining calories and macros without opening the full log.',
            'Silent 10s: Nutrition dashboard rings/bars for calories and macros filling as the day progresses.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/nutrition-dashboard-today.mp4',
          ),
          feature(
            'private',
            'Private to you',
            'Nutrition stays personal - not shared as a household feed.',
          ),
        ],
      },
      {
        key: 'log',
        label: 'Log',
        summary: 'Log meals and snacks with search or quick adds.',
        toggleable: true,
        features: [
          feature(
            'food-log',
            'Food log',
            'Add foods through the day; totals roll into the dashboard.',
            'Silent 14s: Food log, search a food, add a serving, day total updates.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/nutrition-log-food-log.mp4',
          ),
          feature(
            'ai-log',
            'Ask your AI',
            'With AI connected, describe a meal in chat and land it in the log.',
          ),
        ],
      },
      {
        key: 'wellbeing',
        label: 'Wellbeing',
        summary: 'Sleep, mood, and how you feel alongside intake.',
        toggleable: true,
        features: [
          feature(
            'sleep',
            'Sleep',
            'Note sleep so patterns sit next to nutrition data.',
          ),
          feature(
            'mood',
            'Mood',
            'Quick mood check-ins to spot links with food and training.',
          ),
        ],
      },
      {
        key: 'goals',
        label: 'Goals',
        summary: 'Calorie and macro targets that drive the dashboard.',
        toggleable: true,
        features: [
          feature(
            'targets',
            'Set targets',
            'Pick calorie and macro goals that match your training or cut.',
            'Silent 12s: Goals screen, adjust calorie target, save; dashboard reflects new goal.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/nutrition-goals-targets.mp4',
          ),
          feature(
            'adjust',
            'Adjust over time',
            'Revisit goals when weight or training phases change.',
          ),
        ],
      },
    ],
  },

  train: {
    key: 'train',
    summary: MODULES.find((m) => m.key === 'train')!.description,
    sections: [
      {
        key: 'plan',
        label: 'Plan',
        summary: 'Your training week - sessions laid out day by day.',
        toggleable: true,
        features: [
          feature(
            'week',
            'Week plan',
            'See scheduled workouts and open one when it\'s time to train.',
            'Silent 14s: Train Plan week, tap today\'s session, preview opens with exercises listed.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/train-plan-week.mp4',
          ),
          feature(
            'generate-plan',
            'Generate a plan',
            'Build a week from goals and equipment instead of writing every session.',
          ),
        ],
      },
      {
        key: 'workouts',
        label: 'Workouts',
        summary: 'Saved workouts you can run or drop into the plan.',
        toggleable: true,
        features: [
          feature(
            'library-wo',
            'Workout library',
            'Keep templates for upper, lower, conditioning, and more.',
          ),
          feature(
            'start',
            'Start a session',
            'Run a workout with sets, reps, and rest without leaving the app.',
            'Silent 16s: Start workout, complete a set, rest timer, mark exercise done.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/train-workouts-start.mp4',
          ),
        ],
      },
      {
        key: 'history',
        label: 'History',
        summary: 'Past sessions for progress and consistency.',
        toggleable: true,
        features: [
          feature(
            'past',
            'Past sessions',
            'Review what you lifted and when so volume isn\'t guesswork.',
          ),
          feature(
            'resume',
            'Session detail',
            'Open any session to see exercise-level results.',
          ),
        ],
      },
      {
        key: 'remix',
        label: 'Remix',
        summary: 'Tweak a workout - swap exercises, change volume, keep the structure.',
        toggleable: true,
        features: [
          feature(
            'swap-ex',
            'Swap exercises',
            'Replace a movement when equipment or preference changes.',
          ),
          feature(
            'keep-structure',
            'Keep the structure',
            'Remix volume or exercises without throwing away the whole session.',
          ),
        ],
      },
      {
        key: 'library',
        label: 'Exercises',
        summary: 'Exercise catalog with cues and substitutions.',
        toggleable: true,
        features: [
          feature(
            'browse-ex',
            'Browse exercises',
            'Find movements by pattern or equipment when building workouts.',
          ),
          feature(
            'cues',
            'Cues and swaps',
            'See form cues and alternate exercises when something isn\'t available.',
          ),
        ],
      },
      {
        key: 'buddies',
        label: 'Buddies',
        summary: 'Training partners in the household or linked friends.',
        toggleable: true,
        features: [
          feature(
            'partners',
            'Train with others',
            'See who\'s training and coordinate shared sessions.',
          ),
          feature(
            'group',
            'Group energy',
            'Jump into a group session when more than one person is lifting.',
          ),
        ],
      },
      {
        key: 'group',
        label: 'Group session',
        summary: 'Live multi-person session flow for training together.',
        toggleable: true,
        features: [
          feature(
            'live',
            'Live together',
            'Run the same workout with others so rest and sets stay aligned.',
          ),
          feature(
            'pace',
            'Shared pace',
            'Everyone sees progress through the session without shouting over music.',
          ),
        ],
      },
      {
        key: 'settings',
        label: 'Settings',
        summary: 'Equipment, level, and training prefs that shape plans.',
        toggleable: true,
        features: [
          feature(
            'gear',
            'Equipment',
            'Tell Train what gear you have so generated plans stay realistic.',
          ),
          feature(
            'level',
            'Level and focus',
            'Set experience and goals so volume and exercise choice match you.',
          ),
        ],
      },
    ],
  },

  calendar: {
    key: 'calendar',
    summary: MODULES.find((m) => m.key === 'calendar')!.description,
    sections: [
      {
        key: 'calendar',
        label: 'Calendar',
        summary: 'Shared household calendar for plans, reminders, and Google sync.',
        toggleable: false,
        features: [
          feature(
            'shared',
            'Household calendar',
            'Family events and reminders in one place everyone can see.',
            'Silent 12s: Calendar month/week view, tap a day, add a short event, event appears on the grid.',
            'https://ojiixihanistuiyfbxxp.supabase.co/storage/v1/object/public/module-guide-videos/calendar-calendar-shared.mp4',
          ),
          feature(
            'google',
            'Google Calendar',
            'Connect Google so external events show alongside household plans.',
            'Silent 14s: Google Calendar panel, connect control, then calendar view with synced events marked.',
          ),
          feature(
            'reminders',
            'Reminders',
            'Time-based nudges so school runs, appointments, and dinners don\'t sneak up.',
          ),
        ],
      },
    ],
  },
};

export function guideFor(key: NavPrimaryModuleKey): ModuleGuide {
  return GUIDES[key];
}

/** Flat list of video prompts for a module - handy for a later generation pass. */
export function videoPromptsFor(key: NavPrimaryModuleKey): { sectionKey: string; featureId: string; prompt: string }[] {
  const guide = GUIDES[key];
  const out: { sectionKey: string; featureId: string; prompt: string }[] = [];
  for (const section of guide.sections) {
    for (const feat of section.features) {
      if (feat.videoPrompt) {
        out.push({ sectionKey: section.key, featureId: feat.id, prompt: feat.videoPrompt });
      }
    }
  }
  return out;
}
