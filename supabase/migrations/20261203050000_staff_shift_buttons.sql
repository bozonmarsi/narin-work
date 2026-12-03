-- Часы флористов v3 (владелец): PIN только говорит КТО работает. Смена, перерыв (обед)
-- и конец смены - отдельные кнопки с подтверждением. Часы к оплате = смена - перерывы.
-- Включает исправление staff_identify (DELETE без WHERE запрещён, pg_safeupdate).

create table if not exists public.staff_breaks (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.staff_shifts(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists staff_breaks_one_open on public.staff_breaks (shift_id) where ended_at is null;
alter table public.staff_breaks enable row level security;
drop policy if exists staff_breaks_read on public.staff_breaks;
create policy staff_breaks_read on public.staff_breaks for select using (is_manager());

-- Состояние флориста: открыта ли смена, идёт ли перерыв.
create or replace function public.staff_status(p_staff uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sh staff_shifts; br staff_breaks; mins numeric := 0;
begin
  perform shop_staff_check();
  select * into sh from staff_shifts where staff_id = p_staff and ended_at is null;
  if not found then return jsonb_build_object('shift_started_at', null, 'break_started_at', null, 'break_minutes', 0); end if;
  select * into br from staff_breaks where shift_id = sh.id and ended_at is null;
  select coalesce(sum(extract(epoch from (coalesce(ended_at, now()) - started_at)) / 60), 0) into mins from staff_breaks where shift_id = sh.id;
  return jsonb_build_object('shift_started_at', sh.started_at, 'break_started_at', br.started_at, 'break_minutes', round(mins));
end $$;

-- Вход по PIN: только кто это (смену НЕ открывает).
create or replace function public.staff_identify(p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare st staff;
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
    return jsonb_build_object('error', 'wrong_pin');
  end if;
  delete from staff_pin_failures where id > 0;
  return jsonb_build_object('id', st.id, 'name', st.name) || staff_status(st.id);
end $$;

create or replace function public.staff_start_shift(p_staff uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  if not exists (select 1 from staff where id = p_staff and active) then raise exception 'forbidden'; end if;
  insert into staff_shifts (staff_id) select p_staff where not exists (select 1 from staff_shifts where staff_id = p_staff and ended_at is null);
  return staff_status(p_staff);
end $$;

-- Перерыв: p_on true - начать, false - закончить.
create or replace function public.staff_break(p_staff uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sh staff_shifts;
begin
  perform shop_staff_check();
  select * into sh from staff_shifts where staff_id = p_staff and ended_at is null;
  if not found then raise exception 'no_shift'; end if;
  if p_on then
    insert into staff_breaks (shift_id) select sh.id where not exists (select 1 from staff_breaks where shift_id = sh.id and ended_at is null);
  else
    update staff_breaks set ended_at = now() where shift_id = sh.id and ended_at is null;
  end if;
  return staff_status(p_staff);
end $$;

create or replace function public.staff_end_shift(p_staff uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sh staff_shifts; mins numeric;
begin
  perform shop_staff_check();
  select * into sh from staff_shifts where staff_id = p_staff and ended_at is null;
  if not found then return null; end if;
  update staff_breaks set ended_at = now() where shift_id = sh.id and ended_at is null;
  update staff_shifts set ended_at = now() where id = sh.id returning * into sh;
  select coalesce(sum(extract(epoch from (ended_at - started_at)) / 60), 0) into mins from staff_breaks where shift_id = sh.id;
  return jsonb_build_object('started_at', sh.started_at, 'ended_at', sh.ended_at, 'break_minutes', round(mins));
end $$;

-- Для менеджера: правка перерыва (забыли нажать "вернуться").
create or replace function public.staff_break_fix(p_id uuid, p_start timestamptz, p_end timestamptz, p_delete boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_delete then delete from staff_breaks where id = p_id; return; end if;
  update staff_breaks set started_at = coalesce(p_start, started_at), ended_at = p_end where id = p_id;
end $$;

-- Старый вход "PIN = отметка" больше не используется.
revoke execute on function public.staff_clock(text) from authenticated;

grant execute on function public.staff_status(uuid), public.staff_identify(text), public.staff_start_shift(uuid),
  public.staff_break(uuid, boolean), public.staff_end_shift(uuid), public.staff_break_fix(uuid, timestamptz, timestamptz, boolean)
  to authenticated;
revoke execute on function public.staff_status(uuid), public.staff_identify(text), public.staff_start_shift(uuid),
  public.staff_break(uuid, boolean), public.staff_end_shift(uuid), public.staff_break_fix(uuid, timestamptz, timestamptz, boolean)
  from anon, public;
