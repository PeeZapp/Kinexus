import { describe, expect, it } from 'vitest';

import {
  detectRecurring,
  findTransferPairs,
  groupByShop,
  historyMonths,
  isKnownBiller,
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
import { billLocation, billTypeOf, typicalBillCycle } from './bill-cycles';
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

  it('nets a credit against the same shop’s spending even without refund wording', () => {
    const shops = groupByShop([
      txn('2026-11-02', 'KMART', -150, { merchantKey: 'KMART' }),
      txn('2026-11-04', 'KMART', 40, { merchantKey: 'KMART' }),
      // Money in from a shop never paid in this history stays money in.
      txn('2026-11-05', 'BUNNINGS', 25, { merchantKey: 'BUNNINGS' }),
    ]);
    expect(shops.map((shop) => [shop.merchantKey, shop.direction, shop.total])).toEqual([
      ['KMART', 'out', 110],
      ['BUNNINGS', 'in', 25],
    ]);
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

  it('suggests the spending category for money in from a shop, never auto-sorting it', () => {
    expect(suggestCategory(shop('Kmart', 'in'), LINES)).toEqual({ lineId: 'homewares', confidence: 0.7 });
    expect(suggestCategory(shop('Woolworths Metro', 'in'), LINES)).toEqual({ lineId: 'groceries', confidence: 0.7 });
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

describe('known billers', () => {
  it('recognises rates, water, insurance, phone and rego payees', () => {
    for (const text of ['CITY OF STIRLING', 'WATER CORPORATION BALCATTA', 'MEDIBANK PHI PAYMENT', 'RAC INSURANCE QB', 'BUDGET DIRECT TOOWONG', 'TPG INTERNET', 'TELSTRA', 'TRANSPORT WA']) {
      expect(isKnownBiller(text)).toBe(true);
    }
    expect(isKnownBiller('WOOLWORTHS ONLINE AU')).toBe(false);
    expect(isKnownBiller('AMPOL CARINE')).toBe(false);
  });

  it('treats rates paid in uneven instalments of different amounts as quarterly', () => {
    const bill = detectRecurring(
      [
        txn('2026-01-30', 'CITY OF STIRLING', -620),
        txn('2026-03-31', 'CITY OF STIRLING', -488),
        txn('2026-06-02', 'CITY OF STIRLING', -488),
        txn('2026-09-30', 'CITY OF STIRLING', -456),
      ],
      { biller: true, historyDays: 365 },
    );
    expect(bill).toMatchObject({ cadence: 'quarterly', varies: true, amount: 513, count: 4 });
    // The same charges from an unknown shop aren't steady enough to call a bill.
    expect(
      detectRecurring([
        txn('2026-01-30', 'X', -620),
        txn('2026-03-31', 'X', -488),
        txn('2026-06-02', 'X', -488),
        txn('2026-09-30', 'X', -456),
      ]),
    ).toBeNull();
  });

  it('keeps a water bill whose amount swings widely', () => {
    const bill = detectRecurring(
      [
        txn('2026-01-18', 'WATER CORPORATION', -150.2),
        txn('2026-03-20', 'WATER CORPORATION', -319.05),
        txn('2026-05-19', 'WATER CORPORATION', -98.4),
        txn('2026-07-18', 'WATER CORPORATION', -260),
      ],
      { biller: true, historyDays: 365 },
    );
    expect(bill).toMatchObject({ cadence: 'bimonthly', varies: true });
  });

  it('makes a single biller charge a bill to confirm, never spread over the history', () => {
    const once = [txn('2026-03-12', 'RAC INSURANCE', -1240)];
    // No usual cycle known: a year of history says yearly, less says ask (quarterly default).
    expect(detectRecurring(once, { biller: true, historyDays: 360 })).toMatchObject({
      cadence: 'yearly',
      amount: 1240,
      nextDate: '2027-03-12',
      guess: { source: 'none' },
    });
    expect(detectRecurring(once, { biller: true, historyDays: 30 })).toMatchObject({ cadence: 'quarterly', guess: { source: 'none' } });
  });

  it('uses the usual cycle where the household lives for a single bill', () => {
    const perth = billLocation({ country: 'AU', timezone: 'Australia/Perth' });
    const sydney = billLocation({ country: 'AU', timezone: 'Australia/Sydney' });
    const rates = [txn('2026-08-20', 'CITY OF STIRLING RATES', -2100)];
    // A year of history, one rates notice: WA councils send one notice a year.
    expect(
      detectRecurring(rates, { biller: true, historyDays: 360, typical: typicalBillCycle('CITY OF STIRLING RATES', perth) }),
    ).toMatchObject({ cadence: 'yearly', guess: { source: 'region', region: 'WA' } });
    const water = [txn('2026-06-02', 'BPAY WATER BILL', -310)];
    // Account changed mid-year, so only one water bill shows up: quarterly in NSW.
    expect(
      detectRecurring(water, { biller: true, historyDays: 360, typical: typicalBillCycle('BPAY WATER BILL', sydney) }),
    ).toMatchObject({ cadence: 'quarterly', amount: 310, nextDate: '2026-09-02', guess: { source: 'region', region: 'NSW' } });
  });

  it('falls back to the usual cycle when an account change breaks the pattern', () => {
    // Two water bills 7 months apart (the account between them was closed): no band fits.
    const water = [txn('2026-01-10', 'WATER CORPORATION', -180), txn('2026-08-12', 'WATER CORPORATION', -210)];
    expect(
      detectRecurring(water, { biller: true, historyDays: 360, typical: typicalBillCycle('WATER CORPORATION', { country: null, region: null }) }),
    ).toMatchObject({ cadence: 'bimonthly', guess: { source: 'biller', region: 'WA' } });
  });

  it('judges history per account, so a new card does not turn a monthly bill yearly', () => {
    const history = [
      txn('2025-12-01', 'SALARY', 4000, { accountId: 'offset' }),
      txn('2026-11-30', 'SALARY', 4000, { accountId: 'offset' }),
      txn('2026-11-12', 'MEDIBANK PHI PAYMENT', -310.43, { accountId: 'card', merchantKey: 'MEDIBANK PHI PAYMENT' }),
      txn('2026-03-12', 'RAC INSURANCE', -1240, { accountId: 'offset', merchantKey: 'RAC INSURANCE' }),
    ];
    const byKey = Object.fromEntries(sortShops({ shops: groupByShop(history), lines: LINES }).map((row) => [row.shop.merchantKey, row]));
    expect(byKey['MEDIBANK PHI PAYMENT']!.recurring).toMatchObject({ cadence: 'monthly', guess: { source: 'biller' } });
    expect(byKey['RAC INSURANCE']!.recurring).toMatchObject({ cadence: 'yearly' });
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

  it('counts money in sorted to a spending category as a refund, not income', () => {
    const rows = suggestedLineAmounts({
      txns: [txn('2026-11-02', 'KMART', -300), txn('2026-11-20', 'KMART CREDIT', 100)],
      lineIdFor: () => 'homewares',
      lines: LINES,
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(rows).toEqual([{ lineId: 'homewares', average: 200, suggested: 200 }]);
  });
});

describe('usual bill cycles', () => {
  const at = (timezone: string, country: string | null = 'AU') => billLocation({ country, timezone });

  it('reads the state from the household timezone', () => {
    expect(at('Australia/Perth')).toEqual({ country: 'AU', region: 'WA' });
    expect(at('Australia/Brisbane')).toEqual({ country: 'AU', region: 'QLD' });
    expect(at('Australia/Perth', null)).toEqual({ country: 'AU', region: 'WA' });
    expect(at('Europe/London', 'GB')).toEqual({ country: 'GB', region: null });
  });

  it('knows bill types from payee names', () => {
    expect(billTypeOf('SYDNEY WATER')).toBe('water');
    expect(billTypeOf('ORIGIN GAS')).toBe('gas');
    expect(billTypeOf('SYNERGY')).toBe('power');
    expect(billTypeOf('SHIRE OF KALAMUNDA')).toBe('rates');
    expect(billTypeOf('WOOLWORTHS')).toBeNull();
  });

  it('gives state defaults, with named billers first', () => {
    expect(typicalBillCycle('WATER BILL', at('Australia/Perth'))).toEqual({ cadence: 'bimonthly', source: 'region', region: 'WA' });
    expect(typicalBillCycle('WATER BILL', at('Australia/Melbourne'))).toEqual({ cadence: 'quarterly', source: 'region', region: 'VIC' });
    expect(typicalBillCycle('GAS BILL', at('Australia/Melbourne'))).toEqual({ cadence: 'bimonthly', source: 'region', region: 'VIC' });
    expect(typicalBillCycle('COUNCIL RATES', at('Australia/Sydney'))).toEqual({ cadence: 'quarterly', source: 'region', region: 'NSW' });
    // Sydney Water bills quarterly wherever the household says it is.
    expect(typicalBillCycle('SYDNEY WATER', at('Australia/Perth'))).toEqual({ cadence: 'quarterly', source: 'biller', region: 'NSW' });
    expect(typicalBillCycle('NBN INTERNET', at('Australia/Perth'))).toEqual({ cadence: 'monthly', source: 'default', region: null });
  });

  it('leaves location-dependent bills outside Australia to AI', () => {
    expect(typicalBillCycle('WATER BILL', at('Europe/London', 'GB'))).toBeNull();
    expect(typicalBillCycle('CAR INSURANCE', at('Europe/London', 'GB'))).toEqual({ cadence: 'yearly', source: 'default', region: null });
  });
});
