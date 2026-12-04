import { describe, expect, it } from 'vitest';

import { dueDirectDebits, lineMonthlyAverage, linesForMonth, missingAutoApplyTxns, plannedForMonth, variableBillExpected } from './budget';
import { carryAccrueActions } from './budget-carry';
import {
  nextRepeatDate,
  normalizeRepeatCycle,
  repeatCountInMonth,
  repeatDatesInMonth,
  repeatMonthlyAverage,
} from './repeat-cycle';
import type { FinanceBudgetLine, FinanceBudgetTxn } from './types';

function line(patch: Partial<FinanceBudgetLine> = {}): FinanceBudgetLine {
  return {
    id: 'l1',
    householdId: 'h',
    budgetId: 'b',
    kind: 'expense',
    name: 'Line',
    planned: 100,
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

describe('repeatDatesInMonth', () => {
  it('steps fortnightly from an anchor in either direction', () => {
    // Anchor 11 Dec 2026: January 2027 paydays are 8 and 22.
    expect(repeatDatesInMonth('fortnightly', '2026-12-11', '2027-01-01')).toEqual(['2027-01-08', '2027-01-22']);
    // Anchor after the month still works.
    expect(repeatDatesInMonth('fortnightly', '2027-03-05', '2027-01-01')).toEqual(['2027-01-08', '2027-01-22']);
  });

  it('gives 3 fortnightly paydays in some months', () => {
    expect(repeatCountInMonth('fortnightly', '2026-12-11', '2027-04-01')).toBe(3); // 2, 16, 30 Apr
  });

  it('counts weekly and four-weekly', () => {
    expect(repeatDatesInMonth('weekly', '2026-12-04', '2026-12-01')).toEqual([
      '2026-12-04',
      '2026-12-11',
      '2026-12-18',
      '2026-12-25',
    ]);
    expect(repeatCountInMonth('weekly', '2026-12-03', '2026-12-01')).toBe(5); // 3, 10, 17, 24, 31
    expect(repeatDatesInMonth('four_weekly', '2026-12-04', '2027-01-01')).toEqual(['2027-01-01', '2027-01-29']);
  });

  it('clamps monthly to short months', () => {
    expect(repeatDatesInMonth('monthly', '2026-01-31', '2027-02-01')).toEqual(['2027-02-28']);
    expect(repeatDatesInMonth('monthly', '2026-01-15', '2027-06-01')).toEqual(['2027-06-15']);
  });

  it('lands twice a month 15 days apart', () => {
    expect(repeatDatesInMonth('semi_monthly', '2026-12-01', '2027-01-01')).toEqual(['2027-01-01', '2027-01-16']);
    expect(repeatDatesInMonth('semi_monthly', '2026-12-15', '2027-02-01')).toEqual(['2027-02-15', '2027-02-28']);
    expect(repeatDatesInMonth('semi_monthly', '2026-12-31', '2027-02-01')).toEqual(['2027-02-16', '2027-02-28']);
  });

  it('rejects bad dates', () => {
    expect(repeatDatesInMonth('weekly', 'nope', '2027-01-01')).toEqual([]);
    expect(repeatDatesInMonth('weekly', '2027-02-30', '2027-01-01')).toEqual([]);
  });
});

describe('repeat helpers', () => {
  it('averages per month', () => {
    expect(repeatMonthlyAverage(3010, 'fortnightly')).toBe(6521.67);
    expect(repeatMonthlyAverage(100, 'weekly')).toBe(433.33);
    expect(repeatMonthlyAverage(100, 'semi_monthly')).toBe(200);
  });

  it('finds the next date', () => {
    expect(nextRepeatDate('fortnightly', '2026-12-11', '2026-12-12')).toBe('2026-12-25');
    expect(nextRepeatDate('monthly', '2026-12-31', '2027-01-31')).toBe('2027-01-31');
    expect(nextRepeatDate('monthly', '2026-12-31', '2027-02-01')).toBe('2027-02-28');
  });

  it('normalizes', () => {
    expect(normalizeRepeatCycle('fortnightly')).toBe('fortnightly');
    expect(normalizeRepeatCycle('daily')).toBeNull();
    expect(normalizeRepeatCycle(null)).toBeNull();
  });
});

describe('plannedForMonth with a repeat cycle', () => {
  const pay = line({ kind: 'income', planned: 3010, repeatCycle: 'fortnightly', repeatAnchorDate: '2026-12-11' });

  it('multiplies the amount each time by the paydays in the month', () => {
    expect(plannedForMonth(pay, '2027-01-01')).toBe(6020);
    expect(plannedForMonth(pay, '2027-04-01')).toBe(9030);
  });

  it('uses the yearly average when spreading', () => {
    expect(plannedForMonth(pay, '2027-04-01', { spreadPeriodical: true })).toBe(6521.67);
    expect(lineMonthlyAverage(pay)).toBe(6521.67);
  });

  it('ignores a cycle without an anchor date', () => {
    expect(plannedForMonth(line({ repeatCycle: 'weekly', repeatAnchorDate: null }), '2027-01-01')).toBe(100);
  });
});

describe('direct debits', () => {
  const fixed = line({ id: 'internet', autoApply: true, planned: 99.99 });
  const power = line({ id: 'power', autoApply: true, amountVaries: true, planned: 600, cadence: 'bimonthly', anchorMonth: 2 });
  const now = new Date(2026, 11, 4);

  it('posts fixed debits but never varying ones', () => {
    const drafts = missingAutoApplyTxns([fixed, power], [], '2026-12-01', now);
    expect(drafts.map((draft) => draft.lineId)).toEqual(['internet']);
  });

  it('posts nothing when a bank feed brings the real charges', () => {
    expect(missingAutoApplyTxns([fixed, power], [], '2026-12-01', now, { bankFeedActive: true })).toEqual([]);
  });

  it('shows varying debits as expected, asking for the amount without a feed', () => {
    expect(dueDirectDebits([fixed, power], [], '2026-12-01')).toEqual([
      { lineId: 'internet', expected: 99.99, paid: false, needsAmount: false },
      { lineId: 'power', expected: 600, paid: false, needsAmount: true },
    ]);
    const charged: FinanceBudgetTxn = {
      id: 't',
      householdId: 'h',
      budgetId: 'b',
      lineId: 'power',
      date: '2026-12-03',
      description: 'Synergy',
      merchantKey: 'SYNERGY',
      amount: -571.4,
      ignored: false,
    };
    const withFeed = dueDirectDebits([power], [charged], '2026-12-01', { bankFeedActive: true });
    expect(withFeed).toEqual([{ lineId: 'power', expected: 600, paid: true, needsAmount: false }]);
  });
});

describe('varying bills', () => {
  const power = line({ id: 'power', autoApply: true, amountVaries: true, planned: 600, cadence: 'bimonthly', anchorMonth: 2 });
  const fixed = line({ id: 'rates', autoApply: true, planned: 488, cadence: 'bimonthly', anchorMonth: 2 });
  const charge = (lineId: string, date: string, amount: number): FinanceBudgetTxn => ({
    id: `${lineId}-${date}`,
    householdId: 'h',
    budgetId: 'b',
    lineId,
    date,
    description: 'Charge',
    merchantKey: 'CHARGE',
    amount,
    ignored: false,
  });

  it('budgets the planned amount as an estimate until the charge lands', () => {
    const [month] = linesForMonth([power], [], '2026-12-01');
    expect(month?.planned).toBe(600);
    expect(variableBillExpected(month!)).toBe(true);
  });

  it('budgets the real charge once it lands, so it is never over or under', () => {
    const [month] = linesForMonth([power], [charge('power', '2026-12-03', -571.4)], '2026-12-01');
    expect(month).toMatchObject({ planned: 571.4, spent: 571.4 });
    expect(variableBillExpected(month!)).toBe(false);
  });

  it('still uses the charge when it lands outside the due month', () => {
    const [month] = linesForMonth([power], [charge('power', '2027-01-02', -612)], '2027-01-01');
    expect(month?.planned).toBe(612);
  });

  it('keeps fixed bills on their planned amount', () => {
    const [month] = linesForMonth([fixed], [charge('rates', '2026-12-03', -500)], '2026-12-01');
    expect(month).toMatchObject({ planned: 488, spent: 500 });
  });

  it('keeps the monthly average in the spread view', () => {
    const [month] = linesForMonth([power], [charge('power', '2026-12-03', -571.4)], '2026-12-01', { spreadPeriodical: true });
    expect(month?.planned).toBe(300);
  });

  it('never carries an over or under for a varying bill', () => {
    const txns = [charge('power', '2026-10-03', -650), charge('rates', '2026-10-03', -500)];
    const actions = carryAccrueActions({ lines: [power, fixed], txns, carries: [], asOfMonth: '2026-12-01' });
    expect(actions.map((action) => action.lineId)).toEqual(['rates']);
  });
});
