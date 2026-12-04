-- Marks budget lines that are regular bills (shown in Edit budget › Bills), including
-- manually paid ones that would otherwise look like any other monthly category.
alter table public.finance_budget_lines
  add column if not exists is_bill boolean not null default false;

-- Existing direct debits and non-monthly lines were bills in all but name.
update public.finance_budget_lines
set is_bill = true
where kind = 'expense'
  and capture_surplus = false
  and (auto_apply or amount_varies or cadence <> 'monthly' or repeat_cycle is not null);
