-- Зарплата флористов: смены задним числом, выплаты, баланс (заработано - выплачено).

create table if not exists public.staff_payments (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  paid_on date not null default current_date,
  amount numeric not null check (amount > 0),
  note text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);
create index if not exists staff_payments_staff on public.staff_payments (staff_id, paid_on);
alter table public.staff_payments enable row level security;
drop policy if exists staff_payments_read on public.staff_payments;
create policy staff_payments_read on public.staff_payments for select using (is_manager());

create or replace function public.staff_shift_add(p_staff uuid, p_start timestamptz, p_end timestamptz, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_end is not null and p_end <= p_start then raise exception 'bad_time'; end if;
  insert into staff_shifts (staff_id, started_at, ended_at, note) values (p_staff, p_start, p_end, nullif(trim(p_note), '')) returning id into rid;
  return rid;
end $$;

create or replace function public.staff_payment_add(p_staff uuid, p_date date, p_amount numeric, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  insert into staff_payments (staff_id, paid_on, amount, note, created_by)
  values (p_staff, coalesce(p_date, current_date), p_amount, nullif(trim(p_note), ''), auth.uid()) returning id into rid;
  return rid;
end $$;

create or replace function public.staff_payment_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  delete from staff_payments where id = p_id;
end $$;

grant execute on function public.staff_shift_add(uuid, timestamptz, timestamptz, text), public.staff_payment_add(uuid, date, numeric, text),
  public.staff_payment_delete(uuid) to authenticated;
revoke execute on function public.staff_shift_add(uuid, timestamptz, timestamptz, text), public.staff_payment_add(uuid, date, numeric, text),
  public.staff_payment_delete(uuid) from anon, public;

-- ---------- данные владельца задним числом (время Праги) ----------
-- Марина: 17.11 13-18, 18.11 10-13, 19.11 10-11, 24.11 ~2,5 ч (время примерное) = 11,5 ч; выплачено 3000 Kč.
insert into public.staff_shifts (staff_id, started_at, ended_at, note)
select s.id, (d || ' Europe/Prague')::timestamptz, (e || ' Europe/Prague')::timestamptz, n
  from public.staff s,
       (values ('2026-11-17 13:00', '2026-11-17 18:00', 'внесено задним числом'),
               ('2026-11-18 10:00', '2026-11-18 13:00', 'внесено задним числом'),
               ('2026-11-19 10:00', '2026-11-19 11:00', 'внесено задним числом'),
               ('2026-11-24 10:00', '2026-11-24 12:30', 'внесено задним числом, время примерное')) v(d, e, n)
 where s.name = 'Марина'
   and not exists (select 1 from public.staff_shifts x where x.staff_id = s.id and x.started_at = (v.d || ' Europe/Prague')::timestamptz);

insert into public.staff_payments (staff_id, paid_on, amount, note)
select s.id, date '2026-11-24', 3000, 'выплата за 11,5 ч (внесено задним числом)'
  from public.staff s
 where s.name = 'Марина'
   and not exists (select 1 from public.staff_payments p where p.staff_id = s.id and p.paid_on = date '2026-11-24' and p.amount = 3000);

-- Анастасия: среда 2.12 10-18 (8 ч x 170 = 1360 Kč). Выплату владелец отмечает кнопкой, когда отдаст.
insert into public.staff_shifts (staff_id, started_at, ended_at, note)
select s.id, timestamptz '2026-12-02 10:00 Europe/Prague', timestamptz '2026-12-02 18:00 Europe/Prague', 'внесено задним числом'
  from public.staff s
 where s.name = 'Анастасия'
   and not exists (select 1 from public.staff_shifts x where x.staff_id = s.id and x.started_at = timestamptz '2026-12-02 10:00 Europe/Prague');
