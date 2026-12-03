import { describe, expect, it } from 'vitest';

import { bankFeedFreshness, mapOpenFeedTxn, openFeedTxnDate } from './bank-feed';

describe('bank feed mapping', () => {
  it('uses the first available date field', () => {
    expect(openFeedTxnDate({ transactionId: 't', accountId: 'a', executionDateTime: '2026-11-02T10:00:00+11:00' })).toBe(
      '2026-11-02',
    );
    expect(openFeedTxnDate({ transactionId: 't', accountId: 'a', valueDate: '2026-11-03' })).toBe('2026-11-03');
    expect(openFeedTxnDate({ transactionId: 't', accountId: 'a' })).toBeNull();
  });

  it('maps a posted debit with merchant key and keeps the sign', () => {
    const mapped = mapOpenFeedTxn({
      transactionId: 'tx1',
      accountId: 'acc=',
      amount: '-42.50',
      postedDateTime: '2026-11-05T01:00:00Z',
      description: 'WOOLWORTHS 1234 SYDNEY',
      merchantName: 'Woolworths',
      status: 'POSTED',
    });
    expect(mapped).toMatchObject({
      externalId: 'tx1',
      accountId: 'acc=',
      date: '2026-11-05',
      amount: -42.5,
      description: 'WOOLWORTHS 1234 SYDNEY',
      merchantKey: 'WOOLWORTHS',
    });
  });

  it('skips pending, undated and zero transactions', () => {
    const base = { transactionId: 't', accountId: 'a', postedDateTime: '2026-11-05T00:00:00Z' };
    expect(mapOpenFeedTxn({ ...base, amount: '-5', status: 'PENDING' })).toBeNull();
    expect(mapOpenFeedTxn({ transactionId: 't', accountId: 'a', amount: '-5' })).toBeNull();
    expect(mapOpenFeedTxn({ ...base, amount: '0.00' })).toBeNull();
    expect(mapOpenFeedTxn({ ...base, amount: 'abc' })).toBeNull();
  });

  it('formats freshness', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    expect(bankFeedFreshness(null, now)).toBe('Not synced yet');
    expect(bankFeedFreshness('2026-12-03T09:00:00Z', now)).toBe('Updated 3h ago');
    expect(bankFeedFreshness('2026-12-03T11:30:00Z', now)).toBe('Updated 30m ago');
  });
});
