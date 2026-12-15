-- Sells record which buy parcels they close: [{ "buyId": uuid, "qty": number }].
-- null = not picked; the app matches those sells first-in-first-out.

alter table public.finance_trade_journal
  add column lot_matches jsonb;

alter table public.finance_trade_journal
  add constraint finance_trade_journal_lot_matches_shape check (
    lot_matches is null
    or (side = 'sell' and jsonb_typeof(lot_matches) = 'array' and jsonb_array_length(lot_matches) <= 200)
  );

create index finance_trade_journal_lot_matches_idx
  on public.finance_trade_journal using gin (lot_matches jsonb_path_ops)
  where lot_matches is not null;
