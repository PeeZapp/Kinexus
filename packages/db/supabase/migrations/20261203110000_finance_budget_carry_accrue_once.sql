-- Carry accruals were re-inserted when the client ran before carry balances had loaded:
-- events were written, then the balance insert failed on (budget_id, line_id). Balances
-- stayed correct; only the event log has duplicates. Keep the earliest accrual per
-- line+month and enforce one accrual per line+month from now on.

delete from public.finance_budget_carry_events e
using (
  select id,
         row_number() over (partition by line_id, source_month order by created_at, id) as rn
  from public.finance_budget_carry_events
  where kind = 'accrue'
) d
where e.id = d.id
  and d.rn > 1;

create unique index if not exists finance_budget_carry_events_accrue_once
  on public.finance_budget_carry_events (line_id, source_month)
  where kind = 'accrue';
