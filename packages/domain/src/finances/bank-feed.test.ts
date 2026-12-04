import { describe, expect, it } from 'vitest';

import {
  bankFeedFreshness,
  bankFeedHistoryMonthsError,
  bankFeedHistoryRange,
  bankFeedLearnStatus,
  bankFeedTrackingFloor,
  bankFeedRangeError,
  bankFeedStartDateError,
  bankFeedSyncFrom,
  defaultBankFeedStartDate,
  mapOpenFeedTxn,
  openFeedTxnDate,
} from './bank-feed';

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

  it('validates start dates and ranges', () => {
    const now = new Date('2026-12-04T00:00:00Z');
    expect(defaultBankFeedStartDate(now)).toBe('2026-11-01');
    expect(bankFeedStartDateError('2026-06-01', now)).toBeNull();
    expect(bankFeedStartDateError('2026-12-05', now)).toMatch(/future/);
    expect(bankFeedStartDateError('2026-02-30', now)).toMatch(/valid/);
    expect(bankFeedStartDateError('2018-01-01', now)).toMatch(/years ago/);
    expect(bankFeedRangeError('2026-01-01', '2026-03-31', now)).toBeNull();
    expect(bankFeedRangeError('2026-03-31', '2026-01-01', now)).toMatch(/before/);
    expect(bankFeedRangeError('2023-01-01', '2026-03-31', now)).toMatch(/2 years/);
  });

  it('never syncs earlier than the chosen start date', () => {
    const now = new Date('2026-12-04T00:00:00Z');
    expect(bankFeedSyncFrom({ syncStartDate: '2026-06-01', lastSyncedAt: null, now })).toBe('2026-06-01');
    expect(bankFeedSyncFrom({ syncStartDate: '2026-12-01', lastSyncedAt: '2026-12-03T00:00:00Z', now })).toBe(
      '2026-12-01',
    );
    expect(bankFeedSyncFrom({ syncStartDate: '2026-06-01', lastSyncedAt: '2026-12-03T00:00:00Z', now })).toBe(
      '2026-11-23',
    );
  });

  it('formats freshness', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    expect(bankFeedFreshness(null, now)).toBe('Not synced yet');
    expect(bankFeedFreshness('2026-12-03T09:00:00Z', now)).toBe('Updated 3h ago');
    expect(bankFeedFreshness('2026-12-03T11:30:00Z', now)).toBe('Updated 30m ago');
  });
});

describe('setup learning history', () => {
  const now = new Date(Date.UTC(2026, 11, 4));

  it('validates how far back', () => {
    expect(bankFeedHistoryMonthsError(3)).toBeNull();
    expect(bankFeedHistoryMonthsError('6')).toBeNull();
    expect(bankFeedHistoryMonthsError(0)).toMatch(/between 1 and 12/);
    expect(bankFeedHistoryMonthsError(13)).toMatch(/between 1 and 12/);
    expect(bankFeedHistoryMonthsError(2.5)).toMatch(/between 1 and 12/);
    expect(bankFeedHistoryMonthsError(undefined)).toMatch(/between 1 and 12/);
  });

  it('starts the window on the 1st of the month N months back', () => {
    expect(bankFeedHistoryRange(3, now)).toEqual({ from: '2026-09-01', to: '2026-12-04' });
    expect(bankFeedHistoryRange(12, now)).toEqual({ from: '2025-12-01', to: '2026-12-04' });
  });

  it('keeps rows before tracking starts out of the inbox', () => {
    expect(bankFeedTrackingFloor('2026-12-01', now)).toBe('2026-12-01');
    expect(bankFeedTrackingFloor(null, now)).toBe('2026-11-01');
    expect(bankFeedLearnStatus('2026-11-30', '2026-12-01')).toBe('history');
    expect(bankFeedLearnStatus('2026-12-01', '2026-12-01')).toBe('new');
  });
});
