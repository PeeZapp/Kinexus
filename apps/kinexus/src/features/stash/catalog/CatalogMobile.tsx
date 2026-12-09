import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '@kinexus/domain';

import { Pill } from '@/src/features/household/ui';
import {
  ListBackLink,
  PrimaryActions,
  ProductCard,
  SearchField,
  StashChrome,
  WishlistListCard,
} from '@/src/features/stash/StashShared';
import {
  CatalogListActions,
  PriceCheckBanner,
  type CatalogLayoutProps,
} from '@/src/features/stash/catalog/CatalogDesktop';
import { PrivateSplit } from '@/src/features/shell/PrivateSection';
import { EmptyState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';

export function CatalogMobile(props: CatalogLayoutProps) {
  if (!props.selectedListId) {
    return (
      <StashChrome desktop={false}>
        <PrimaryActions
          addLabel={props.onAddList ? 'New wishlist' : props.addItemLabel}
          onAdd={props.onAddList ?? props.onAddProduct}
          extraLabel={props.onAddList ? props.addItemLabel : undefined}
          onExtra={props.onAddList ? props.onAddProduct : undefined}
          onImport={props.onImport}
          onExport={props.onExport}
          disabled={!props.online}
        />
        {props.listCards.length === 0 ? (
          <EmptyState title="No wishlists yet" body={props.emptyLists} />
        ) : (
          <PrivateSplit
            items={props.listCards}
            render={(cards) => (
              <View style={styles.listStack}>
                {cards.map((list) => (
                  <WishlistListCard
                    key={list.id}
                    list={list}
                    currency={props.currency}
                    onPress={() => props.onOpenList(list.id)}
                    onSettings={props.onRenameList ? () => props.onRenameList?.(list.id) : undefined}
                  />
                ))}
              </View>
            )}
          />
        )}
      </StashChrome>
    );
  }

  return (
    <StashChrome desktop={false} title={props.selectedListName}>
      <ListBackLink
        label={props.parentListName ? props.parentListName : 'Wishlists'}
        onPress={props.onBack}
      />
      <Text style={styles.meta}>
        {props.subListCards.length > 0
          ? `${props.subListCards.length} sub-list${props.subListCards.length === 1 ? '' : 's'} · `
          : ''}
        {props.totals.count} item{props.totals.count === 1 ? '' : 's'}
        {props.totals.totalCost > 0 ? ` · ${formatMoney(props.totals.totalCost, props.currency)}` : ''}
        {props.hasSale ? ' · Items on sale' : ''}
      </Text>
      <CatalogListActions
        addItemLabel={props.addItemLabel}
        onAddProduct={props.onAddProduct}
        onAddSublist={props.onAddSublist}
        onImport={props.onImport}
        onExport={props.onExport}
        onOptions={
          props.onRenameList && props.selectedListId
            ? () => props.onRenameList?.(props.selectedListId!)
            : undefined
        }
        disabled={!props.online || props.checkingPrices}
      />
      <View style={styles.detailActions}>
        {props.canCheckPrices ? (
          <Pill
            label={props.checkingPrices ? props.priceCheckProgress ?? 'Checking…' : 'Check prices'}
            onPress={props.checkingPrices ? undefined : props.onCheckPrices}
          />
        ) : null}
        {props.onShareList ? (
          <Pill label={props.shareBusy ? 'Sharing…' : 'Share list'} onPress={props.shareBusy ? undefined : props.onShareList} />
        ) : null}
      </View>
      {props.shareStatus ? (
        <View style={styles.shareBanner}>
          <Text style={styles.shareBannerText}>{props.shareStatus}</Text>
          {props.onDismissShareStatus ? (
            <Pressable onPress={props.onDismissShareStatus}>
              <Text style={styles.dismiss}>Dismiss</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <PriceCheckBanner
        checking={props.checkingPrices}
        progress={props.priceCheckProgress}
        summary={props.priceCheckSummary}
        alerts={props.priceCheckAlerts}
        onDismiss={props.onDismissPriceCheck}
      />
      <SearchField value={props.query} onChange={props.setQuery} placeholder="Search items" />

      {props.subListCards.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Sub-lists</Text>
          <View style={styles.listStack}>
            {props.subListCards.map((list) => (
              <WishlistListCard
                key={list.id}
                list={list}
                currency={props.currency}
                onPress={() => props.onOpenList(list.id)}
                onSettings={props.onRenameList ? () => props.onRenameList?.(list.id) : undefined}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        {props.subListCards.length > 0 ? <Text style={styles.sectionTitle}>Items in this list</Text> : null}
        {props.products.length === 0 ? (
          <EmptyState title="Nothing here yet" body={props.emptyItems} />
        ) : (
          <View style={styles.productStack}>
            {props.products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                currency={props.currency}
                onPress={() => props.onOpenProduct(product)}
              />
            ))}
          </View>
        )}
      </View>
    </StashChrome>
  );
}

const styles = StyleSheet.create({
  meta: { color: colors.textMuted, fontSize: 14, marginTop: -8 },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  section: { gap: 12 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  listStack: { gap: space.md },
  productStack: { gap: 10 },
  shareBanner: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.lg,
    padding: space.md,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  shareBannerText: { color: colors.text, fontSize: 13, fontWeight: '600', flex: 1, lineHeight: 18 },
  dismiss: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
});
