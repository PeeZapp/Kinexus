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
  reconcilePendingFeedTxns,
  type MappedFeedTxn,
  financeKindForFeedAccount,
  financeValueFromFeedBalance,
  isCardAccount,
  mapOpenFeedTxn,
  openFeedTxnDate,
  ownTransferIds,
  type TransferCandidate,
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

  it('keeps pending charges, flagged, with their execution time', () => {
    const mapped = mapOpenFeedTxn({
      transactionId: 'p1',
      accountId: 'a',
      amount: '-340.00',
      executionDateTime: '2026-12-03T01:34:32Z',
      description: 'ANTHROPIC* CLAUDE SUB',
      status: 'PENDING',
    });
    expect(mapped).toMatchObject({ date: '2026-12-03', amount: -340, pending: true, executedAt: '2026-12-03T01:34:32Z' });
  });

  it('skips undated and zero transactions', () => {
    const base = { transactionId: 't', accountId: 'a', postedDateTime: '2026-11-05T00:00:00Z' };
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

describe('own transfers', () => {
  const row = (id: string, accountId: string, date: string, amount: number, description = 'Transfer'): TransferCandidate => ({
    id,
    accountId,
    date,
    amount,
    description,
  });

  it('pairs money out of one account with the same amount into another', () => {
    const rows = [
      row('out', 'offset', '2026-12-02', -3600, 'Transfer to xx1266'),
      row('in', 'savings', '2026-12-02', 3600, 'Transfer from xx9003'),
      row('shop', 'offset', '2026-12-02', -40, 'Craigie Leisure'),
    ];
    expect(ownTransferIds(rows).sort()).toEqual(['in', 'out']);
  });

  it('pairs a card repayment a day apart', () => {
    const rows = [row('pay', 'offset', '2026-12-02', -2852), row('card', 'card', '2026-12-01', 2852, 'PAYMENT RECEIVED, THANK YOU')];
    expect(ownTransferIds(rows).sort()).toEqual(['card', 'pay']);
  });

  it('ignores same-account, different amounts and far-apart dates', () => {
    const rows = [
      row('a', 'offset', '2026-12-02', -100),
      row('b', 'offset', '2026-12-02', 100),
      row('c', 'offset', '2026-12-02', -50),
      row('d', 'savings', '2026-12-02', 50.01),
      row('e', 'offset', '2026-12-01', -75),
      row('f', 'savings', '2026-12-09', 75),
    ];
    expect(ownTransferIds(rows)).toEqual([]);
  });

  it('uses each row once, closest dates first', () => {
    const rows = [
      row('out1', 'offset', '2026-12-01', -500),
      row('out2', 'offset', '2026-12-03', -500),
      row('in', 'savings', '2026-12-03', 500),
    ];
    expect(ownTransferIds(rows).sort()).toEqual(['in', 'out2']);
  });

  it('clears a card repayment even when the paying account is not connected', () => {
    const rows = [
      row('card', 'card', '2026-12-01', 300, 'PAYMENT RECEIVED, THANK YOU'),
      row('refund', 'card', '2026-12-01', 25, 'UNIQLO REFUND'),
    ];
    expect(ownTransferIds(rows, new Set(['card']))).toEqual(['card']);
  });

  it('spots card accounts', () => {
    expect(isCardAccount('CRED_AND_CHRG_CARDS')).toBe(true);
    expect(isCardAccount('TRANS_AND_SAVINGS_ACCOUNTS')).toBe(false);
    expect(financeKindForFeedAccount('CRED_AND_CHRG_CARDS')).toBe('credit');
    expect(financeKindForFeedAccount('TRANS_AND_SAVINGS_ACCOUNTS')).toBe('bank');
    expect(financeValueFromFeedBalance(-412.5)).toBe(412.5);
    expect(financeValueFromFeedBalance(1500)).toBe(1500);
  });
});

describe('reconcilePendingFeedTxns', () => {
  const txn = (externalId: string, amount: number, executedAt: string | null, pending: boolean, date = '2026-12-02'): MappedFeedTxn => ({
    externalId,
    accountId: 'card',
    date,
    description: externalId,
    merchantKey: externalId,
    amount,
    pending,
    executedAt,
  });

  it('drops a stale pending copy sitting next to its posted version', () => {
    const result = reconcilePendingFeedTxns(
      [txn('mecca-pending', -128, '2026-12-02T05:24:45Z', true), txn('mecca', -128, '2026-12-02T05:24:45Z', false)],
      [],
    );
    expect(result.rows.map((r) => r.externalId)).toEqual(['mecca']);
  });

  it('keeps pending charges that have not posted', () => {
    const result = reconcilePendingFeedTxns([txn('claude', -340, '2026-12-03T01:34:32Z', true)], []);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.pending).toBe(true);
  });

  it('swaps a stored pending row for its posted version, even when a tip changed the amount', () => {
    const result = reconcilePendingFeedTxns(
      [txn('lucy', -243.65, '2026-12-03T11:53:31Z', false, '2026-12-04')],
      [{ id: 'row1', externalId: 'lucy-pending', accountId: 'card', date: '2026-12-03', amount: -221.5, executedAt: '2026-12-03T11:53:31Z' }],
    );
    expect(result.posted).toEqual([{ pendingId: 'row1', externalId: 'lucy' }]);
    expect(result.vanished).toEqual([]);
  });

  it('prefers the equal amount when two charges share a moment', () => {
    const result = reconcilePendingFeedTxns(
      [txn('a', -20, '2026-12-02T05:00:00Z', false), txn('b', -15, '2026-12-02T05:00:30Z', false)],
      [{ id: 'row1', externalId: 'p', accountId: 'card', date: '2026-12-02', amount: -15, executedAt: '2026-12-02T05:00:00Z' }],
    );
    expect(result.posted[0]!.externalId).toBe('b');
  });

  it('removes stored pending rows the bank no longer lists', () => {
    const result = reconcilePendingFeedTxns(
      [txn('other', -5, '2026-12-02T09:00:00Z', false)],
      [{ id: 'row1', externalId: 'hold', accountId: 'card', date: '2026-12-02', amount: -50, executedAt: '2026-12-02T01:00:00Z' }],
    );
    expect(result.vanished).toEqual(['row1']);
    expect(result.posted).toEqual([]);
  });

  it('leaves stored pending rows that are still pending', () => {
    const result = reconcilePendingFeedTxns(
      [txn('hold', -50, '2026-12-02T01:00:00Z', true)],
      [{ id: 'row1', externalId: 'hold', accountId: 'card', date: '2026-12-02', amount: -50, executedAt: '2026-12-02T01:00:00Z' }],
    );
    expect(result.vanished).toEqual([]);
    expect(result.posted).toEqual([]);
  });

  it('matches a direct debit when pending and posted execution times diverge by a day', () => {
    // OpenFeed / banks often keep different executionDateTime for BPAY / DD (TPG case).
    const pending = {
      ...txn('tpg-pending', -99.99, '2026-12-02T20:04:01Z', true, '2026-12-02'),
      merchantKey: 'TPG INTERNET NORTH',
      description: 'TPG Internet',
    };
    const posted = {
      ...txn('tpg', -99.99, '2026-12-01T20:04:01Z', false, '2026-12-03'),
      merchantKey: 'TPG INTERNET NORTH',
      description: 'TPG INTERNET',
    };
    const result = reconcilePendingFeedTxns([pending, posted], []);
    expect(result.rows.map((r) => r.externalId)).toEqual(['tpg']);
    expect(result.posted).toEqual([]);
  });

  it('swaps a stored pending DD whose posted twin has a different execution time', () => {
    const posted = {
      ...txn('tpg', -99.99, '2026-12-01T20:04:01Z', false, '2026-12-03'),
      merchantKey: 'TPG INTERNET NORTH',
    };
    const result = reconcilePendingFeedTxns(
      [posted],
      [
        {
          id: 'row1',
          externalId: 'tpg-pending',
          accountId: 'card',
          date: '2026-12-02',
          amount: -99.99,
          executedAt: '2026-12-02T20:04:01Z',
          merchantKey: 'TPG INTERNET NORTH',
        },
      ],
    );
    expect(result.posted).toEqual([{ pendingId: 'row1', externalId: 'tpg' }]);
    expect(result.rows.map((r) => r.externalId)).toEqual(['tpg']);
  });
});
