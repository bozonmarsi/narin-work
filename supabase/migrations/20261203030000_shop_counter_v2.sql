-- Прилавок v2:
--  * Вход флориста по PIN на компьютере магазина (поверх общей сессии склада):
--    PIN = кто работает + начало смены. 5 неверных PIN за 10 минут -> пауза 5 минут.
--  * Флорист сам придумывает PIN (менеджер добавляет только имя и ставку).
--  * Продажа с прилавка оформляется обычным заказом с кассы (tilda_orders KASSA-...),
--    shop_sales хранит ссылку на заказ и способ оплаты.

alter table public.staff alter column pin_hash drop not null;

alter table public.shop_sales add column if not exists order_id uuid references public.tilda_orders(id) on delete set null;
alter table public.shop_sales add column if not exists payment_method text;
alter table public.shop_sales add column if not exists staff_id uuid references public.staff(id) on delete set null;

create table if not exists public.staff_pin_failures (
  id bigserial primary key,
  at timestamptz not null default now()
);
alter table public.staff_pin_failures enable row level security;

-- Менеджер: добавить / изменить флориста. p_pin null = не трогать, '' = сбросить
-- (флорист придумает новый сам).
create or replace function public.staff_save(p_id uuid, p_name text, p_pin text, p_rate numeric, p_active boolean default true)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare rid uuid;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_pin is not null and p_pin <> '' and p_pin !~ '^\d{4,6}$' then raise exception 'pin_4_6_digits'; end if;
  if p_pin is not null and p_pin <> '' and exists (select 1 from staff where active and pin_hash is not null and id is distinct from p_id and pin_hash = crypt(p_pin, pin_hash)) then
    raise exception 'pin_taken';
  end if;
  if p_id is null then
    insert into staff (name, pin_hash, hourly_rate, active)
    values (trim(p_name), case when coalesce(p_pin, '') = '' then null else crypt(p_pin, gen_salt('bf')) end, coalesce(p_rate, 0), coalesce(p_active, true))
    returning id into rid;
  else
    update staff set name = coalesce(nullif(trim(p_name), ''), name),
                     pin_hash = case when p_pin is null then pin_hash when p_pin = '' then null else crypt(p_pin, gen_salt('bf')) end,
                     hourly_rate = coalesce(p_rate, hourly_rate), active = coalesce(p_active, active)
     where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

-- Флорист сам задаёт PIN - только если PIN ещё нет (новый или сброшен менеджером).
create or replace function public.staff_set_own_pin(p_staff uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform shop_staff_check();
  if p_pin !~ '^\d{4,6}$' then raise exception 'pin_4_6_digits'; end if;
  if exists (select 1 from staff where active and pin_hash is not null and pin_hash = crypt(p_pin, pin_hash)) then
    raise exception 'pin_taken';
  end if;
  update staff set pin_hash = crypt(p_pin, gen_salt('bf')) where id = p_staff and active and pin_hash is null;
  if not found then raise exception 'pin_already_set'; end if;
end $$;

-- Вход по PIN: кто это + открыть смену, если ещё не открыта.
create or replace function public.staff_identify(p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare st staff; sh staff_shifts;
begin
  perform shop_staff_check();
  if (select count(*) from staff_pin_failures where at > now() - interval '10 minutes') >= 5
     and (select max(at) from staff_pin_failures) > now() - interval '5 minutes' then
    return jsonb_build_object('error', 'pin_locked');
  end if;
  select * into st from staff where active and pin_hash is not null and pin_hash = crypt(coalesce(p_pin, ''), pin_hash) limit 1;
  if not found then
    insert into staff_pin_failures default values;
    delete from staff_pin_failures where at < now() - interval '1 day';
    -- не raise: иначе откатится и запись о неудачной попытке
    return jsonb_build_object('error', 'wrong_pin');
  end if;
  delete from staff_pin_failures where id > 0;  -- WHERE обязателен (pg_safeupdate)
  select * into sh from staff_shifts where staff_id = st.id and ended_at is null;
  if not found then
    insert into staff_shifts (staff_id) values (st.id) returning * into sh;
  end if;
  return jsonb_build_object('id', st.id, 'name', st.name, 'shift_started_at', sh.started_at);
end $$;

-- Закончить смену (кнопка у флориста после входа по PIN).
create or replace function public.staff_end_shift(p_staff uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sh staff_shifts;
begin
  perform shop_staff_check();
  update staff_shifts set ended_at = now() where staff_id = p_staff and ended_at is null returning * into sh;
  if not found then return null; end if;
  return jsonb_build_object('started_at', sh.started_at, 'ended_at', sh.ended_at);
end $$;

drop function if exists public.staff_board();
create function public.staff_board()
returns table (id uuid, name text, on_shift_since timestamptz, has_pin boolean) language sql stable security definer set search_path = public as $$
  select s.id, s.name, sh.started_at, s.pin_hash is not null
    from staff s left join staff_shifts sh on sh.staff_id = s.id and sh.ended_at is null
   where s.active and (is_manager() or is_warehouse())
   order by sh.started_at nulls last, s.name
$$;

-- Продажа оформлена заказом с кассы.
create or replace function public.shop_sale_link(p_id uuid, p_order uuid, p_payment text, p_staff uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  update shop_sales
     set status = 'sold', order_id = p_order, payment_method = p_payment,
         staff_id = coalesce(p_staff, staff_id), closed_at = coalesce(closed_at, now())
   where id = p_id;
end $$;

grant execute on function public.staff_save(uuid, text, text, numeric, boolean), public.staff_set_own_pin(uuid, text),
  public.staff_identify(text), public.staff_end_shift(uuid), public.staff_board(), public.shop_sale_link(uuid, uuid, text, uuid)
  to authenticated;
revoke execute on function public.staff_save(uuid, text, text, numeric, boolean), public.staff_set_own_pin(uuid, text),
  public.staff_identify(text), public.staff_end_shift(uuid), public.staff_board(), public.shop_sale_link(uuid, uuid, text, uuid)
  from anon, public;
