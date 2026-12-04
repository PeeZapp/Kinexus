import { describe, expect, it } from 'vitest';

import {
  detectRecurring,
  findTransferPairs,
  groupByShop,
  historyMonths,
  looksLikeTransferText,
  merchantRuleDraft,
  merchantRuleFor,
  roundBudgetAmount,
  sortShops,
  sortedPercent,
  standardCategories,
  suggestCategory,
  suggestedLineAmounts,
  type HistoryTxn,
} from './budget-setup';
import type { FinanceBudgetLine } from './types';

let seq = 0;
function txn(date: string, description: string, amount: number, extra: Partial<HistoryTxn> = {}): HistoryTxn {
  seq += 1;
  return { id: `t${seq}`, date, description, amount, ...extra };
}

function line(id: string, name: string, patch: Partial<FinanceBudgetLine> = {}): FinanceBudgetLine {
  return {
    id,
    householdId: 'h',
    budgetId: 'b',
    kind: 'expense',
    name,
    planned: 0,
    spent: 0,
    position: 0,
    cadence: 'monthly',
    anchorMonth: 1,
    parentId: null,
    autoApply: false,
    autoAppliedMonth: null,
    captureSurplus: false,
    ...patch,
  };
}

const LINES: FinanceBudgetLine[] = [
  line('pay', 'Paul wages', { kind: 'income' }),
  line('mortgage', 'Mortgage'),
  line('groceries', 'Groceries'),
  line('utilities', 'Utilities'),
  line('power', 'Power', { parentId: 'utilities' }),
  line('water', 'Water', { parentId: 'utilities' }),
  line('subs', 'Subscriptions'),
  line('streaming', 'Streaming', { parentId: 'subs' }),
  line('household', 'Household'),
  line('homewares', 'Homewares', { parentId: 'household' }),
  line('health', 'Healthcare'),
];

describe('standardCategories', () => {
  it('builds categories from the answers', () => {
    const cats = standardCategories({ household: 'couple', kids: 2, housing: 'mortgage', spends: ['car', 'streaming', 'health'] });
    const names = cats.map((cat) => cat.name);
    expect(names[0]).toBe('Mortgage');
    expect(names).toContain('Car');
    expect(names).toContain('Kids');
    expect(names).not.toContain('Rent');
    expect(names).not.toContain('Pets');
    expect(cats.find((cat) => cat.name === 'Insurance')?.children).toEqual(['Home & contents', 'Car', 'Health']);
    expect(cats.at(-1)).toMatchObject({ name: 'Savings & Investments', captureSurplus: true });
  });

  it('renters get rent, contents and no rates', () => {
    const cats = standardCategories({ household: 'solo', kids: 0, housing: 'rent', spends: [] });
    expect(cats.map((cat) => cat.name)).toContain('Rent');
    expect(cats.find((cat) => cat.name === 'Utilities')?.children).not.toContain('Rates');
    expect(cats.find((cat) => cat.name === 'Insurance')?.children).toEqual(['Contents']);
    expect(cats.map((cat) => cat.name)).not.toContain('Kids');
  });
});

describe('groupByShop', () => {
  it('groups by merchant, splits money in from money out, biggest first', () => {
    const shops = groupByShop([
      txn('2026-11-02', 'WOOLWORTHS 1234 PERTH', -120),
      txn('2026-11-09', 'WOOLWORTHS 1234 PERTH', -80),
      // A refund is money in but stays with the shop's spending.
      txn('2026-11-10', 'WOOLWORTHS REFUND', 20, { merchantKey: 'WOOLWORTHS PERTH' }),
      txn('2026-11-03', 'NETFLIX.COM', -20.99),
      txn('2026-11-15', 'SALARY ACME PTY LTD', 3000),
    ]);
    expect(shops.map((shop) => [shop.direction, shop.total])).toEqual([
      ['in', 3000],
      ['out', 180],
      ['out', 20.99],
    ]);
    const woolies = shops[1]!;
    expect(woolies.count).toBe(3);
    expect(woolies.firstDate).toBe('2026-11-02');
    expect(woolies.lastDate).toBe('2026-11-10');
  });
});

describe('merchant rules', () => {
  const rules = [
    { merchantKey: 'WOOLWORTHS', action: 'assign' as const, lineId: 'groceries' },
    { merchantKey: 'TRANSFER TO SAVER', action: 'ignore' as const, lineId: null },
  ];

  it('looks up a rule', () => {
    expect(merchantRuleFor(rules, ' WOOLWORTHS ')).toEqual({ action: 'assign', lineId: 'groceries' });
    expect(merchantRuleFor(rules, 'TRANSFER TO SAVER')).toEqual({ action: 'ignore' });
    expect(merchantRuleFor(rules, 'COLES')).toBeNull();
  });

  it('drafts a rule', () => {
    expect(merchantRuleDraft('KMART ', { lineId: 'homewares' })).toEqual({ merchantKey: 'KMART', action: 'assign', lineId: 'homewares' });
    expect(merchantRuleDraft('X', 'ignore')).toEqual({ merchantKey: 'X', action: 'ignore', lineId: null });
  });
});

describe('suggestCategory', () => {
  const shop = (sample: string, direction: 'in' | 'out' = 'out') => ({ merchantKey: sample.toUpperCase(), sample, direction });

  it('goes straight to a matching subcategory with high confidence', () => {
    expect(suggestCategory(shop('Synergy energy bill'), LINES)).toEqual({ lineId: 'power', confidence: 0.92 });
    expect(suggestCategory(shop('NETFLIX.COM'), LINES)).toEqual({ lineId: 'streaming', confidence: 0.92 });
    expect(suggestCategory(shop('Woolworths Metro'), LINES)).toEqual({ lineId: 'groceries', confidence: 0.9 });
  });

  it('understands other names for a category', () => {
    // "Healthcare" counts as Health; with no matching subcategory it's only a suggestion.
    expect(suggestCategory(shop('Chemist Warehouse'), LINES)).toEqual({ lineId: 'health', confidence: 0.7 });
    const withSub = [...LINES, line('pharm', 'Doctor & pharmacy', { parentId: 'health' })];
    expect(suggestCategory(shop('Chemist Warehouse'), withSub)?.lineId).toBe('pharm');
  });

  it('falls back to the parent with lower confidence', () => {
    // Gas has no subcategory here, so it lands on Utilities as a suggestion.
    expect(suggestCategory(shop('Kleenheat gas'), LINES)).toEqual({ lineId: 'utilities', confidence: 0.7 });
  });

  it('suggests income for pay and nothing for unknown shops', () => {
    expect(suggestCategory(shop('Salary ACME', 'in'), LINES)).toEqual({ lineId: 'pay', confidence: 0.8 });
    expect(suggestCategory(shop('SQ *JUNGLE GYM PLAY'), LINES)).toBeNull();
  });
});

describe('transfers', () => {
  it('spots transfer wording and card repayments', () => {
    expect(looksLikeTransferText('Transfer to Savings Acct')).toBe(true);
    expect(looksLikeTransferText('PAYMENT RECEIVED THANK YOU')).toBe(true);
    expect(looksLikeTransferText('Woolworths')).toBe(false);
  });

  it('pairs equal amounts moving between own accounts', () => {
    const out = txn('2026-11-05', 'Sent to J', -500, { accountId: 'everyday' });
    const into = txn('2026-11-06', 'Received', 500, { accountId: 'saver' });
    const sameAccount = txn('2026-11-06', 'Refund', 500, { accountId: 'everyday' });
    const late = txn('2026-11-20', 'Late', 500, { accountId: 'saver' });
    const ids = findTransferPairs([out, sameAccount, into, late]);
    expect([...ids].sort()).toEqual([out.id, into.id].sort());
  });
});

describe('detectRecurring', () => {
  it('finds a fixed monthly subscription', () => {
    const bill = detectRecurring([
      txn('2026-09-03', 'NETFLIX', -18.99),
      txn('2026-10-03', 'NETFLIX', -20.99),
      txn('2026-11-03', 'NETFLIX', -20.99),
    ]);
    // Price went up once: still counts, amount is the latest charge.
    expect(bill).toMatchObject({
      cadence: 'monthly',
      repeatCycle: null,
      amount: 20.99,
      varies: false,
      count: 3,
      anchorMonth: 11,
      nextDate: '2026-12-03',
    });
  });

  it('finds a varying bimonthly bill', () => {
    const bill = detectRecurring([
      txn('2026-06-10', 'SYNERGY', -612.4),
      txn('2026-08-11', 'SYNERGY', -540.1),
      txn('2026-10-09', 'SYNERGY', -630.2),
    ]);
    expect(bill).toMatchObject({ cadence: 'bimonthly', varies: true, amount: 594.23, anchorMonth: 10 });
  });

  it('finds a fortnightly charge and four-weekly exactness', () => {
    expect(
      detectRecurring([txn('2026-10-01', 'REVO', -30.98), txn('2026-10-15', 'REVO', -30.98), txn('2026-10-29', 'REVO', -30.98)]),
    ).toMatchObject({ repeatCycle: 'fortnightly', cadence: null, varies: false, amount: 30.98 });
    expect(
      detectRecurring([txn('2026-09-03', 'GYM', -40), txn('2026-10-01', 'GYM', -40), txn('2026-10-29', 'GYM', -40)]),
    ).toMatchObject({ repeatCycle: 'four_weekly', cadence: null });
  });

  it('ignores ordinary shopping', () => {
    expect(
      detectRecurring([
        txn('2026-09-02', 'KMART', -45),
        txn('2026-09-20', 'KMART', -180),
        txn('2026-10-30', 'KMART', -12),
      ]),
    ).toBeNull();
    // Two visits a month apart with very different totals.
    expect(detectRecurring([txn('2026-09-02', 'BUNNINGS', -60), txn('2026-10-02', 'BUNNINGS', -95)])).toBeNull();
    // One charge alone can't be called a bill.
    expect(detectRecurring([txn('2026-09-02', 'DISNEY PLUS', -179.99)])).toBeNull();
  });
});

describe('sortShops', () => {
  it('uses rules first, then transfers, then suggestions', () => {
    const history = [
      txn('2026-11-02', 'WOOLWORTHS', -100, { merchantKey: 'WOOLWORTHS' }),
      txn('2026-11-02', 'KMART', -60, { merchantKey: 'KMART' }),
      txn('2026-11-04', 'Transfer to saver', -500, { merchantKey: 'TRANSFER TO SAVER' }),
      txn('2026-11-06', 'MYSTERY SHOP', -40, { merchantKey: 'MYSTERY SHOP' }),
      txn('2026-11-07', 'KLEENHEAT', -90, { merchantKey: 'KLEENHEAT' }),
      txn('2026-11-08', 'TAB BET', -25, { merchantKey: 'TAB BET' }),
    ];
    const sorted = sortShops({
      shops: groupByShop(history),
      lines: LINES,
      rules: [
        { merchantKey: 'KMART', action: 'assign', lineId: 'homewares' },
        { merchantKey: 'TAB BET', action: 'ignore', lineId: null },
      ],
    });
    const byKey = Object.fromEntries(sorted.map((row) => [row.shop.merchantKey, row]));
    expect(byKey.WOOLWORTHS).toMatchObject({ status: 'auto', lineId: 'groceries' });
    expect(byKey.KMART).toMatchObject({ status: 'auto', lineId: 'homewares' });
    expect(byKey['TAB BET']).toMatchObject({ status: 'auto', ignored: true });
    expect(byKey['TRANSFER TO SAVER']).toMatchObject({ status: 'transfer', lineId: null });
    expect(byKey.KLEENHEAT).toMatchObject({ status: 'suggest', lineId: 'utilities' });
    expect(byKey['MYSTERY SHOP']).toMatchObject({ status: 'unknown', lineId: null });
  });

  it('skips a rule whose category was deleted', () => {
    const [row] = sortShops({
      shops: groupByShop([txn('2026-11-02', 'KMART', -60, { merchantKey: 'KMART' })]),
      lines: LINES,
      rules: [{ merchantKey: 'KMART', action: 'assign', lineId: 'gone' }],
    });
    expect(row).toMatchObject({ status: 'auto', lineId: 'homewares' });
  });
});

describe('progress and amounts', () => {
  it('weights progress by dollars', () => {
    const shops = [
      { id: 'a', total: 900 },
      { id: 'b', total: 100 },
    ];
    expect(sortedPercent(shops, new Set(['a']))).toBe(90);
    expect(sortedPercent(shops, new Set())).toBe(0);
    expect(sortedPercent([], new Set())).toBe(0);
  });

  it('rounds to friendly figures', () => {
    expect(roundBudgetAmount(1738.4)).toBe(1750);
    expect(roundBudgetAmount(812)).toBe(810);
    expect(roundBudgetAmount(87)).toBe(85);
    expect(roundBudgetAmount(16.4)).toBe(16);
    expect(roundBudgetAmount(0.4)).toBe(1);
    expect(roundBudgetAmount(0)).toBe(0);
  });

  it('measures the history window in months', () => {
    expect(historyMonths('2026-09-01', '2026-11-30')).toBeCloseTo(2.99, 1);
    expect(historyMonths('2026-11-01', '2026-11-05')).toBe(1);
  });

  it('averages sorted spend per category', () => {
    const history = [
      txn('2026-09-05', 'WOOLWORTHS', -600),
      txn('2026-10-05', 'WOOLWORTHS', -580),
      txn('2026-11-05', 'WOOLWORTHS', -640),
      txn('2026-11-06', 'WOOLWORTHS REFUND', 20),
      txn('2026-11-15', 'SALARY', 6000),
      txn('2026-11-16', 'UNSORTED', -50),
    ];
    const rows = suggestedLineAmounts({
      txns: history,
      lineIdFor: (row) => (row.description.startsWith('WOOLWORTHS') ? 'groceries' : row.description === 'SALARY' ? 'pay' : null),
      lines: LINES,
      from: '2026-09-01',
      to: '2026-11-30',
    });
    const groceries = rows.find((row) => row.lineId === 'groceries')!;
    expect(groceries.average).toBeCloseTo(600, -1);
    expect(groceries.suggested).toBe(600);
    expect(rows.find((row) => row.lineId === 'pay')?.average).toBeCloseTo(2006, -1);
  });
});
