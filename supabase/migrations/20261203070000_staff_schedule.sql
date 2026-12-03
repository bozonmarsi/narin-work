-- Расписание флористов: менеджер задаёт смены (слоты), флористы забирают их себе.
-- Отказаться флорист может сам не позже чем за 24 часа до начала, позже - только менеджер.

create table if not exists public.staff_slots (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  staff_id uuid references public.staff(id) on delete set null,
  taken_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists staff_slots_day on public.staff_slots (day);
alter table public.staff_slots enable row level security;
drop policy if exists staff_slots_read on public.staff_slots;
create policy staff_slots_read on public.staff_slots for select using (is_manager() or is_warehouse());

create or replace function public.slot_add(p_day date, p_start time, p_end time, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  insert into staff_slots (day, start_time, end_time, note) values (p_day, p_start, p_end, nullif(trim(p_note), '')) returning id into rid;
  return rid;
end $$;

-- Заполнить неделю: p_days - дни недели 1 (пн) .. 7 (вс). Уже существующие такие же слоты не дублируются.
create or replace function public.slot_fill_week(p_monday date, p_days int[], p_start time, p_end time)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  insert into staff_slots (day, start_time, end_time)
  select p_monday + (d - 1), p_start, p_end
    from unnest(p_days) d
   where not exists (select 1 from staff_slots s where s.day = p_monday + (d - 1) and s.start_time = p_start and s.end_time = p_end);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.slot_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  delete from staff_slots where id = p_id;
end $$;

-- Менеджер назначает (p_staff null - освободить).
create or replace function public.slot_assign(p_id uuid, p_staff uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  update staff_slots set staff_id = p_staff, taken_at = case when p_staff is null then null else now() end where id = p_id;
end $$;

-- Флорист забирает свободную смену.
create or replace function public.slot_claim(p_id uuid, p_staff uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  if not exists (select 1 from staff where id = p_staff and active) then raise exception 'forbidden'; end if;
  update staff_slots set staff_id = p_staff, taken_at = now()
   where id = p_id and staff_id is null and (day + start_time) > (now() at time zone 'Europe/Prague');
  if not found then raise exception 'slot_taken'; end if;
end $$;

-- Флорист отказывается от своей смены - только больше чем за 24 часа.
create or replace function public.slot_release(p_id uuid, p_staff uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s staff_slots;
begin
  perform shop_staff_check();
  select * into s from staff_slots where id = p_id and staff_id = p_staff;
  if not found then raise exception 'forbidden'; end if;
  if not is_manager() and (s.day + s.start_time) < (now() at time zone 'Europe/Prague') + interval '24 hours' then
    raise exception 'too_late';
  end if;
  update staff_slots set staff_id = null, taken_at = null where id = p_id;
end $$;

grant execute on function public.slot_add(date, time, time, text), public.slot_fill_week(date, int[], time, time), public.slot_delete(uuid),
  public.slot_assign(uuid, uuid), public.slot_claim(uuid, uuid), public.slot_release(uuid, uuid) to authenticated;
revoke execute on function public.slot_add(date, time, time, text), public.slot_fill_week(date, int[], time, time), public.slot_delete(uuid),
  public.slot_assign(uuid, uuid), public.slot_claim(uuid, uuid), public.slot_release(uuid, uuid) from anon, public;
