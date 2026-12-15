import { describe, expect, it } from 'vitest';

import { tradeJournalSummary, type FinanceTradeJournalEntry } from './investments';
import { allocateTradeLots, buildLotMatches, cgtReport, financialYearOf, heldOverTwelveMonths } from './trade-lots';

let seq = 0;
function trade(partial: Partial<FinanceTradeJournalEntry>): FinanceTradeJournalEntry {
  seq += 1;
  return {
    id: partial.id ?? `t${seq}`,
    householdId: 'h',
    createdBy: 'u',
    visibility: 'household',
    itemId: null,
    symbol: 'CBA',
    side: 'buy',
    qty: 1,
    price: 1,
    fees: 0,
    tradedOn: '2026-01-01',
    thesis: '',
    emotions: '',
    notes: '',
    lotMatches: null,
    createdAt: `2026-01-01T00:00:${String(seq % 60).padStart(2, '0')}Z`,
    updatedAt: '',
    ...partial,
  };
}

describe('allocateTradeLots', () => {
  it('matches unpicked sells first-in-first-out and leaves later buys open', () => {
    const { parcels, openLots } = allocateTradeLots([
      trade({ id: 'b1', qty: 10, price: 100, tradedOn: '2025-01-01' }),
      trade({ id: 'b2', qty: 10, price: 120, tradedOn: '2025-02-01' }),
      trade({ id: 's1', side: 'sell', qty: 15, price: 130, tradedOn: '2025-03-01' }),
    ]);
    expect(parcels.map((p) => [p.buyId, p.qty])).toEqual([
      ['b1', 10],
      ['b2', 5],
    ]);
    expect(parcels[0]!.gain).toBe(300);
    expect(openLots).toHaveLength(1);
    expect(openLots[0]!).toMatchObject({ remaining: 5 });
    expect(openLots[0]!.buy.id).toBe('b2');
  });

  it('honours picked parcels before FIFO and spreads fees per unit', () => {
    const { parcels, openLots } = allocateTradeLots([
      trade({ id: 'b1', qty: 10, price: 100, fees: 10, tradedOn: '2025-01-01' }),
      trade({ id: 'b2', qty: 10, price: 120, tradedOn: '2025-02-01' }),
      trade({ id: 's1', side: 'sell', qty: 4, price: 130, fees: 8, tradedOn: '2025-03-01', lotMatches: [{ buyId: 'b2', qty: 4 }] }),
      trade({ id: 's2', side: 'sell', qty: 2, price: 130, tradedOn: '2025-04-01' }),
    ]);
    expect(parcels).toHaveLength(2);
    expect(parcels[0]).toMatchObject({ sellId: 's1', buyId: 'b2', picked: true, costBase: 480, proceeds: 512, gain: 32 });
    expect(parcels[1]).toMatchObject({ sellId: 's2', buyId: 'b1', picked: false, costBase: 202 });
    expect(openLots.map((lot) => [lot.buy.id, lot.remaining])).toEqual([
      ['b1', 8],
      ['b2', 6],
    ]);
  });

  it('ignores buys dated after the sell and reports unmatched quantity', () => {
    const { parcels, unmatched } = allocateTradeLots([
      trade({ id: 's1', side: 'sell', qty: 3, price: 10, tradedOn: '2025-01-01' }),
      trade({ id: 'b1', qty: 5, price: 8, tradedOn: '2025-02-01' }),
    ]);
    expect(parcels).toHaveLength(0);
    expect(unmatched).toEqual([{ sellId: 's1', qty: 3 }]);
  });
});

describe('buildLotMatches', () => {
  it('fills oldest chosen lots first and rejects too much', () => {
    const { openLots } = allocateTradeLots([
      trade({ id: 'b1', qty: 5, tradedOn: '2025-01-01' }),
      trade({ id: 'b2', qty: 5, tradedOn: '2025-02-01' }),
    ]);
    expect(buildLotMatches([openLots[1]!, openLots[0]!], 7)).toEqual([
      { buyId: 'b1', qty: 5 },
      { buyId: 'b2', qty: 2 },
    ]);
    expect(() => buildLotMatches(openLots, 11)).toThrow();
  });
});

describe('CGT helpers', () => {
  it('needs a sale after the first anniversary for the discount', () => {
    expect(heldOverTwelveMonths('2024-07-01', '2025-07-01')).toBe(false);
    expect(heldOverTwelveMonths('2024-07-01', '2025-07-02')).toBe(true);
  });

  it('maps dates to the July–June financial year', () => {
    expect(financialYearOf('2025-06-30')).toBe(2024);
    expect(financialYearOf('2025-07-01')).toBe(2025);
  });

  it('offsets losses against short gains first, then discounts long gains', () => {
    const entries = [
      trade({ id: 'b1', symbol: 'AAA', qty: 1, price: 100, tradedOn: '2023-01-01' }),
      trade({ id: 's1', symbol: 'AAA', side: 'sell', qty: 1, price: 1100, tradedOn: '2024-09-01' }), // long +1000
      trade({ id: 'b2', symbol: 'BBB', qty: 1, price: 100, tradedOn: '2024-08-01' }),
      trade({ id: 's2', symbol: 'BBB', side: 'sell', qty: 1, price: 400, tradedOn: '2024-10-01' }), // short +300
      trade({ id: 'b3', symbol: 'CCC', qty: 1, price: 500, tradedOn: '2024-08-01' }),
      trade({ id: 's3', symbol: 'CCC', side: 'sell', qty: 1, price: 100, tradedOn: '2024-11-01' }), // loss 400
      trade({ id: 's4', symbol: 'AAA', side: 'sell', qty: 1, price: 50, tradedOn: '2025-08-01' }), // other FY, unmatched
    ];
    const report = cgtReport(entries, 2024, { priorLosses: 50 });
    expect(report).toMatchObject({
      shortGains: 300,
      longGains: 1000,
      losses: 400,
      discount: 425,
      netCapitalGain: 425,
      lossCarriedForward: 0,
    });
    expect(report.parcels).toHaveLength(3);
    expect(cgtReport(entries, 2024, { priorLosses: 2000 }).lossCarriedForward).toBe(1100);
  });
});

describe('tradeJournalSummary', () => {
  it('reports realized P/L from matched parcels', () => {
    const summary = tradeJournalSummary([
      trade({ qty: 10, price: 100, tradedOn: '2025-01-01' }),
      trade({ side: 'sell', qty: 5, price: 110, fees: 5, tradedOn: '2025-02-01' }),
    ]);
    expect(summary.realizedPnl).toBe(45);
  });
});
