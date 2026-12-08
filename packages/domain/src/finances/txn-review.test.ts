import { describe, expect, it } from 'vitest';

import {
  buildTxnReview,
  chooseTxnPrefill,
  collapseBatchDuplicates,
  matchesExistingTxn,
  merchantsLikelySame,
} from './txn-review';

const line = { id: 'groceries', kind: 'expense' as const, name: 'Groceries' };

describe('collapseBatchDuplicates', () => {
  it('collapses overlapping screenshot rows', () => {
    const rows = collapseBatchDuplicates([
      { date: '2026-11-10', description: 'COLES', amount: -42.5, merchantKey: 'COLES' },
      { date: '2026-11-10', description: 'COLES', amount: -42.5, merchantKey: 'COLES' },
      { date: '2026-11-09', description: 'COLES', amount: -12, merchantKey: 'COLES' },
    ]);
    expect(rows).toHaveLength(2);
  });
});

describe('merchantsLikelySame', () => {
  it('treats pending Uber Eats wording as the same merchant', () => {
    expect(merchantsLikelySame('EATS HELP UBER', 'UBER EATS PENDING')).toBe(true);
    expect(merchantsLikelySame('COLES', 'WOOLWORTHS')).toBe(false);
    expect(merchantsLikelySame('UBER', 'UBER EATS')).toBe(false);
  });
});

describe('matchesExistingTxn', () => {
  it('matches same amount + merchant within ±1 day', () => {
    const incoming = { date: '2026-11-10', amount: -20, merchantKey: 'UBER' };
    expect(
      matchesExistingTxn(incoming, { date: '2026-11-10', amount: -20, merchantKey: 'UBER' }),
    ).toBe(true);
    expect(
      matchesExistingTxn(incoming, { date: '2026-11-09', amount: -20, merchantKey: 'UBER' }),
    ).toBe(true);
    expect(
      matchesExistingTxn(incoming, { date: '2026-11-11', amount: -20, merchantKey: 'UBER' }),
    ).toBe(true);
    expect(
      matchesExistingTxn(incoming, { date: '2026-11-08', amount: -20, merchantKey: 'UBER' }),
    ).toBe(false);
    expect(
      matchesExistingTxn(incoming, { date: '2026-11-10', amount: -21, merchantKey: 'UBER' }),
    ).toBe(false);
  });

  it('matches posted Uber Eats against a pending budget row', () => {
    expect(
      matchesExistingTxn(
        { date: '2026-12-07', amount: -93.07, merchantKey: 'EATS HELP UBER' },
        { date: '2026-12-06', amount: -93.07, merchantKey: 'UBER EATS PENDING' },
      ),
    ).toBe(true);
  });
});

describe('chooseTxnPrefill', () => {
  it('prefers remembered merchant rule over AI', () => {
    const result = chooseTxnPrefill({
      merchantKey: 'COLES',
      existing: [
        {
          date: '2026-10-01',
          merchantKey: 'COLES',
          lineId: 'groceries',
          ignored: false,
        },
      ],
      lines: [line],
      aiGuess: { merchantKey: 'COLES', kind: 'expense', name: 'Other', confidence: 0.99 },
    });
    expect(result.prefill).toEqual({ source: 'remembered', lineId: 'groceries' });
    expect(result.assignment).toEqual({ kind: 'expense', name: 'Groceries' });
  });

  it('uses AI guess at confidence threshold', () => {
    const result = chooseTxnPrefill({
      merchantKey: 'NEW CAFE',
      existing: [],
      lines: [line],
      aiGuess: { merchantKey: 'NEW CAFE', kind: 'expense', name: 'Groceries', confidence: 0.8 },
    });
    expect(result.prefill.source).toBe('ai');
    expect(result.assignment).toEqual({ kind: 'expense', name: 'Groceries' });
  });

  it('ignores low-confidence AI', () => {
    const result = chooseTxnPrefill({
      merchantKey: 'NEW CAFE',
      existing: [],
      lines: [line],
      aiGuess: { merchantKey: 'NEW CAFE', kind: 'expense', name: 'Groceries', confidence: 0.79 },
    });
    expect(result.prefill).toEqual({ source: 'none' });
    expect(result.assignment).toBeNull();
  });

  it('does not file a refund against a remembered income category', () => {
    const income = { id: 'other-income', kind: 'income' as const, name: 'Sundry income' };
    const result = chooseTxnPrefill({
      merchantKey: 'COLES',
      amount: 20,
      description: 'COLES REFUND',
      existing: [{ date: '2026-10-01', merchantKey: 'COLES', lineId: 'other-income', ignored: false }],
      lines: [line, income],
      aiGuess: { merchantKey: 'COLES', kind: 'income', name: 'Sundry income', confidence: 0.99 },
    });
    expect(result.assignment).toBeNull();
    expect(result.prefill).toEqual({ source: 'none' });
  });
});

describe('buildTxnReview', () => {
  it('marks pending unticked and hides already-added under count', () => {
    const { rows, alreadyAddedCount } = buildTxnReview({
      incoming: [
        { date: '2026-11-10', description: 'COLES', amount: -55, merchantKey: 'COLES' },
        { date: '2026-11-10', description: 'Pending Uber', amount: -18, merchantKey: 'PENDING UBER', pending: true },
        { date: '2026-11-09', description: 'COLES', amount: -40, merchantKey: 'COLES' },
      ],
      existing: [
        {
          id: 'txn-coles',
          date: '2026-11-10',
          amount: -40,
          merchantKey: 'COLES',
          lineId: 'groceries',
          ignored: false,
          description: 'COLES',
        },
      ],
      lines: [line],
    });
    expect(alreadyAddedCount).toBe(1);
    const fresh = rows.find((row) => row.amount === -55);
    const pending = rows.find((row) => row.pending);
    const duplicate = rows.find((row) => row.alreadyAdded);
    expect(fresh?.selected).toBe(true);
    expect(pending?.selected).toBe(false);
    expect(duplicate?.selected).toBe(false);
  });

  it('flags posted bank feed Uber Eats as already added when pending is in the budget', () => {
    const { rows, alreadyAddedCount } = buildTxnReview({
      incoming: [
        {
          date: '2026-12-07',
          description: 'EATS HELP UBER',
          amount: -93.07,
          merchantKey: 'EATS HELP UBER',
          sourceId: 'feed-posted',
        },
      ],
      existing: [
        {
          id: 'txn-pending',
          date: '2026-12-06',
          amount: -93.07,
          merchantKey: 'UBER EATS PENDING',
          lineId: 'groceries',
          ignored: false,
          description: 'UBER * EATS PENDING Sydney AUS',
        },
      ],
      lines: [line],
    });
    expect(alreadyAddedCount).toBe(1);
    const row = rows[0];
    expect(row?.alreadyAdded).toBe(true);
    expect(row?.selected).toBe(false);
    expect(row?.matchedExisting?.pendingTwin).toBe(true);
    expect(row?.matchedExisting?.id).toBe('txn-pending');
  });

  it('leaves bank-feed pending unticked when the posted twin is in the same batch', () => {
    const { rows, alreadyAddedCount } = buildTxnReview({
      incoming: [
        {
          date: '2026-12-02',
          description: 'TPG Internet',
          amount: -99.99,
          merchantKey: 'TPG INTERNET NORTH',
          pending: true,
          sourceId: 'pending-row',
        },
        {
          date: '2026-12-03',
          description: 'TPG INTERNET',
          amount: -99.99,
          merchantKey: 'TPG INTERNET NORTH',
          pending: false,
          sourceId: 'posted-row',
        },
      ],
      existing: [],
      lines: [line],
    });
    expect(alreadyAddedCount).toBe(1);
    const pending = rows.find((row) => row.sourceId === 'pending-row');
    const posted = rows.find((row) => row.sourceId === 'posted-row');
    expect(pending?.possibleDuplicate).toBe(true);
    expect(pending?.selected).toBe(false);
    expect(posted?.selected).toBe(true);
  });

  it('saves ignore assignment via prefill', () => {
    const { rows } = buildTxnReview({
      incoming: [{ date: '2026-11-10', description: 'Transfer', amount: -100, merchantKey: 'TRANSFER' }],
      existing: [],
      lines: [line],
      aiGuesses: [{ merchantKey: 'TRANSFER', ignore: true, confidence: 0.95 }],
    });
    expect(rows[0]?.assignment).toEqual({ ignore: true });
    expect(rows[0]?.prefill.source).toBe('ignore');
  });
});
