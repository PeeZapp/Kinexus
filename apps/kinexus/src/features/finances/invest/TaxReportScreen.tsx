import type { Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  allocateTradeLots,
  cgtReport,
  financialYearLabel,
  financialYearOf,
  formatMoney,
  parseMoney,
  type CgtReport,
  type FinanceInvestmentItem,
  type TradeParcel,
} from '@kinexus/domain';

import { FinancesChrome, StatCard } from '@/src/features/finances/FinancesShared';
import { ideaLabel, investStyles } from '@/src/features/finances/invest/invest-ui';
import { useInvestSync } from '@/src/features/finances/invest/use-invest-sync';
import { actionErrorMessage } from '@/src/features/finances/use-finances-sync';
import { BackLink, Btn, ErrorText, Field } from '@/src/features/household/ui';
import { shareOrDownloadExport } from '@/src/features/lists/list-file-io';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { EmptyState, LoadingState } from '@/src/features/shell/states';
import { colors } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';
import { useBackLink } from '@/src/lib/navigation';

const JOURNAL_HREF = '/finances/journal' as Href;

function shortDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
}

function csvCell(value: string | number): string {
  const raw = String(value);
  return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

function buildCsv(report: CgtReport, label: (parcel: TradeParcel) => string) {
  const header = ['symbol', 'bought_on', 'sold_on', 'qty', 'cost_base', 'proceeds', 'gain', 'days_held', 'discount_eligible', 'matched'];
  const rows = report.parcels.map((p) =>
    [label(p), p.boughtOn, p.soldOn, p.qty, p.costBase.toFixed(2), p.proceeds.toFixed(2), p.gain.toFixed(2), p.daysHeld, p.discountEligible ? 'yes' : 'no', p.picked ? 'picked' : 'fifo']
      .map(csvCell)
      .join(','),
  );
  const summary = [
    '',
    `financial_year,${financialYearLabel(report.fyStart)}`,
    `gains_12m_or_less,${report.shortGains.toFixed(2)}`,
    `gains_over_12m,${report.longGains.toFixed(2)}`,
    `losses,${report.losses.toFixed(2)}`,
    `prior_year_losses,${report.priorLosses.toFixed(2)}`,
    `discount,${report.discount.toFixed(2)}`,
    `net_capital_gain,${report.netCapitalGain.toFixed(2)}`,
    `loss_carried_forward,${report.lossCarriedForward.toFixed(2)}`,
  ];
  return {
    fileName: `kinexus-cgt-${report.fyStart}-${report.fyStart + 1}.csv`,
    mimeType: 'text/csv',
    text: `${[header.join(','), ...rows, ...summary].join('\n')}\n`,
    bytes: null,
  };
}

export function TaxReportScreen() {
  const { mode } = useExperienceMode();
  const { activeHousehold } = useHousehold();
  const invest = useInvestSync();
  const desktop = mode === 'desktop';
  const currency = activeHousehold?.currency || 'AUD';
  const back = useBackLink(JOURNAL_HREF, 'Journal');
  const { openMenu, toggleMenu, pick } = useFilterMenus();
  const [priorLosses, setPriorLosses] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);

  const years = useMemo(() => {
    const set = new Set(invest.trades.filter((t) => t.side === 'sell').map((t) => financialYearOf(t.tradedOn)));
    set.add(financialYearOf(new Date().toISOString().slice(0, 10)));
    return [...set].sort((a, b) => b - a);
  }, [invest.trades]);
  const latestWithSales = useMemo(() => {
    const sold = invest.trades.filter((t) => t.side === 'sell').map((t) => financialYearOf(t.tradedOn));
    return sold.length ? Math.max(...sold) : years[0];
  }, [invest.trades, years]);
  const [fy, setFy] = useState<number | null>(null);
  useEffect(() => {
    if (fy == null && latestWithSales != null) setFy(latestWithSales);
  }, [fy, latestWithSales]);
  const fyStart = fy ?? latestWithSales;

  const itemsById = useMemo(() => new Map<string, FinanceInvestmentItem>(invest.items.map((item) => [item.id, item])), [invest.items]);
  const label = (parcel: TradeParcel) => {
    const idea = parcel.itemId ? itemsById.get(parcel.itemId) : null;
    return parcel.symbol || (idea ? ideaLabel(idea) : parcel.key);
  };

  const report = useMemo(
    () => cgtReport(invest.trades, fyStart, { priorLosses: parseMoney(priorLosses) ?? 0 }),
    [invest.trades, fyStart, priorLosses],
  );
  const unmatchedInYear = useMemo(() => {
    const from = `${fyStart}-07-01`;
    const to = `${fyStart + 1}-06-30`;
    const sellDates = new Map(invest.trades.map((t) => [t.id, t.tradedOn]));
    return allocateTradeLots(invest.trades).unmatched.filter((u) => {
      const on = sellDates.get(u.sellId) ?? '';
      return on >= from && on <= to;
    }).length;
  }, [invest.trades, fyStart]);

  if (invest.loading && invest.trades.length === 0) return <LoadingState label="Loading trades…" />;

  const money = (value: number) => formatMoney(value, currency);

  return (
    <FinancesChrome desktop={desktop} kicker="Trades" title="Tax report">
      <BackLink label={back.label} onPress={back.onPress} />
      <ErrorText message={invest.error ? actionErrorMessage(invest.error) : exportError} />
      <FilterBar>
        <FilterDropdown<number>
          id="fy"
          label="Financial year"
          value={fyStart}
          valueLabel={financialYearLabel(fyStart)}
          open={openMenu === 'fy'}
          options={years.map((value) => ({ value, label: financialYearLabel(value) }))}
          onToggle={toggleMenu}
          onSelect={pick(setFy)}
        />
      </FilterBar>
      <View style={styles.stats}>
        <StatCard label="Net capital gain" value={money(report.netCapitalGain)} />
        <StatCard label="Gains ≤12m" value={money(report.shortGains)} />
        <StatCard label="Gains >12m" value={money(report.longGains)} hint={report.discount > 0 ? `−${money(report.discount)} discount` : undefined} />
        <StatCard label="Losses" value={money(report.losses)} />
        {report.lossCarriedForward > 0 ? <StatCard label="Loss to carry" value={money(report.lossCarriedForward)} /> : null}
      </View>
      <View style={styles.inputRow}>
        <View style={styles.input}>
          <Field label="Losses from earlier years" value={priorLosses} onChangeText={setPriorLosses} placeholder="0.00" keyboardType="decimal-pad" />
        </View>
        <Btn
          label="Export CSV"
          disabled={report.parcels.length === 0}
          onPress={() => {
            setExportError(null);
            shareOrDownloadExport(buildCsv(report, label)).catch((err) => setExportError(actionErrorMessage(err)));
          }}
        />
      </View>
      {unmatchedInYear > 0 ? (
        <Text style={styles.warn}>
          {unmatchedInYear === 1 ? '1 sell has' : `${unmatchedInYear} sells have`} no matching buy
        </Text>
      ) : null}
      {report.parcels.length === 0 ? (
        <EmptyState title="No sales this year" body={`Nothing sold in ${financialYearLabel(fyStart)}.`} />
      ) : (
        <View style={investStyles.card}>
          {report.parcels.map((parcel, index) => (
            <View key={`${parcel.sellId}:${parcel.buyId}`} style={[investStyles.rowItem, index === 0 && styles.rowFirst]}>
              <View style={investStyles.rowCopy}>
                <View style={styles.titleLine}>
                  <Text style={investStyles.symbol} numberOfLines={1}>
                    {label(parcel)}
                  </Text>
                  {parcel.discountEligible ? <Text style={styles.tag}>12m+</Text> : null}
                  {parcel.picked ? null : <Text style={styles.tagDim}>FIFO</Text>}
                </View>
                <Text style={investStyles.meta} numberOfLines={1}>
                  {shortDate(parcel.boughtOn)} → {shortDate(parcel.soldOn)} · {parcel.qty}
                </Text>
                <Text style={investStyles.meta} numberOfLines={1}>
                  Cost {money(parcel.costBase)} · Proceeds {money(parcel.proceeds)}
                </Text>
              </View>
              <Text style={[investStyles.value, parcel.gain >= 0 ? investStyles.gain : investStyles.loss]}>
                {parcel.gain >= 0 ? '+' : ''}
                {money(parcel.gain)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </FinancesChrome>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  inputRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 },
  input: { flexGrow: 1, flexBasis: 220, maxWidth: 320 },
  warn: { color: colors.warning, fontSize: 13, fontWeight: '700' },
  rowFirst: { borderTopWidth: 0, paddingTop: 4 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  tag: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  tagDim: { color: colors.textDim, fontSize: 11, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
});
