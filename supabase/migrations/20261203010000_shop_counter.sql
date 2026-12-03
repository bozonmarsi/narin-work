-- Прилавок (офлайн-магазин NARIN): цветы в холодильнике с ценой за стебель,
-- партии из накладных Van Vliet, букеты флориста, продажи, списания, часы флористов.
-- Охапки сайта сюда не входят: они собираются под заказ на следующий день.
--
-- Цена за стебель = закупка за стебель (накладная, без DPH) x 1,21 x коэффициент,
-- округлённая "красиво" (на 9: 39, 49, 59 ...; от 500 - 549, 599 ...).
-- Коэффициент общий (shop_settings.k_default), у цветка может быть свой (shop_flowers.k).
-- Новая партия меняет цену, только если новая отличается больше чем на 10 %.
-- Цена букета = сумма цен стеблей (работа и упаковка уже внутри), округлённая так же.

create table if not exists public.shop_settings (
  id boolean primary key default true check (id),
  k_default numeric not null default 2.7 check (k_default between 1 and 5),
  updated_at timestamptz not null default now()
);
insert into public.shop_settings (id) values (true) on conflict do nothing;

create table if not exists public.shop_flowers (
  name text primary key,                 -- точно как в накладной Van Vliet
  display_name text not null,            -- обычное название для флориста
  k numeric check (k is null or k between 1 and 5),
  cost_stem numeric not null default 0,  -- закупка за стебель с DPH (последняя партия)
  price integer not null default 0,      -- цена продажи за стебель
  photo text,
  hidden boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.shop_lots (
  id uuid primary key default gen_random_uuid(),
  name text not null references public.shop_flowers(name) on update cascade,
  received_on date not null default current_date,
  qty_in integer not null check (qty_in > 0),
  qty_left integer not null check (qty_left >= 0),
  cost_stem numeric not null,
  invoice_draft_id uuid references public.invoice_drafts(id) on delete set null,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);
create index if not exists shop_lots_open on public.shop_lots (name, received_on) where qty_left > 0;

-- Продажи и букеты: витринный букет, букет для клиента у прилавка, просто стебли.
create table if not exists public.shop_sales (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('vitrina', 'client', 'stems')),
  status text not null check (status in ('vitrina', 'sold', 'written_off')),
  items jsonb not null,                  -- [{name, display_name, qty, price}]
  price integer not null,
  cost numeric not null,
  photo_url text,
  staff_name text,
  note text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists shop_sales_created on public.shop_sales (created_at desc);

create table if not exists public.shop_moves (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.shop_lots(id) on delete cascade,
  qty integer not null,                  -- минус = ушло из холодильника
  reason text not null check (reason in ('sale', 'writeoff', 'correction')),
  sale_id uuid references public.shop_sales(id) on delete set null,
  note text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

-- Флористы и их смены (вход по своему PIN на общем компьютере магазина).
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pin_hash text not null,
  hourly_rate numeric not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  note text
);
create index if not exists staff_shifts_staff on public.staff_shifts (staff_id, started_at desc);
create unique index if not exists staff_shifts_one_open on public.staff_shifts (staff_id) where ended_at is null;

alter table public.shop_settings enable row level security;
alter table public.shop_flowers enable row level security;
alter table public.shop_lots enable row level security;
alter table public.shop_sales enable row level security;
alter table public.shop_moves enable row level security;
alter table public.staff enable row level security;
alter table public.staff_shifts enable row level security;

drop policy if exists shop_settings_read on public.shop_settings;
create policy shop_settings_read on public.shop_settings for select using (is_manager() or is_warehouse());
drop policy if exists shop_flowers_read on public.shop_flowers;
create policy shop_flowers_read on public.shop_flowers for select using (is_manager() or is_warehouse());
drop policy if exists shop_lots_read on public.shop_lots;
create policy shop_lots_read on public.shop_lots for select using (is_manager() or is_warehouse());
drop policy if exists shop_sales_read on public.shop_sales;
create policy shop_sales_read on public.shop_sales for select using (is_manager() or is_warehouse());
drop policy if exists shop_moves_read on public.shop_moves;
create policy shop_moves_read on public.shop_moves for select using (is_manager() or is_warehouse());
-- PIN-хэши и ставки видит только менеджер; флористам - функция staff_board().
drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select using (is_manager());
drop policy if exists staff_shifts_read on public.staff_shifts;
create policy staff_shifts_read on public.staff_shifts for select using (is_manager());

-- ---------- цены ----------
create or replace function public.shop_nice_price(x numeric)
returns integer language sql immutable as $$
  select case
    when x is null or x <= 0 then 0
    when x < 500 then (ceil((x + 1) / 10.0) * 10 - 1)::int
    else (ceil((x + 1) / 50.0) * 50 - 1)::int
  end
$$;

create or replace function public.shop_staff_check()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_manager() or is_warehouse()) then raise exception 'forbidden'; end if;
end $$;

-- Пересчитать цену цветка (или всех без своего k, если p_name null).
create or replace function public.shop_reprice(p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
declare kdef numeric;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  select k_default into kdef from shop_settings;
  update shop_flowers f
     set price = shop_nice_price(f.cost_stem * coalesce(f.k, kdef)), updated_at = now()
   where (p_name is null and f.k is null) or f.name = p_name;
end $$;

create or replace function public.shop_set_k(p_name text, p_k numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_name is null then
    update shop_settings set k_default = p_k, updated_at = now();
  else
    update shop_flowers set k = p_k where name = p_name;  -- p_k null = снова общий
  end if;
  perform shop_reprice(p_name);
end $$;

create or replace function public.shop_rename(p_name text, p_display text, p_hidden boolean default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  update shop_flowers
     set display_name = coalesce(nullif(trim(p_display), ''), display_name),
         hidden = coalesce(p_hidden, hidden), updated_at = now()
   where name = p_name;
end $$;

-- ---------- приход ----------
-- p_lines: [{name, display_name, qty, unit_price}] - unit_price из накладной (без DPH).
create or replace function public.shop_receive(p_draft uuid, p_lines jsonb, p_date date default current_date)
returns integer language plpgsql security definer set search_path = public as $$
declare
  l jsonb; kdef numeric; v_cost numeric; newp int; f shop_flowers; n int := 0; q int;
begin
  perform shop_staff_check();
  select k_default into kdef from shop_settings;
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    q := coalesce((l->>'qty')::numeric, 0)::int;
    continue when q <= 0 or coalesce(l->>'name', '') = '';
    v_cost := round(coalesce((l->>'unit_price')::numeric, 0) * 1.21, 2);
    select * into f from shop_flowers where name = l->>'name';
    if not found then
      insert into shop_flowers (name, display_name, cost_stem, price, photo)
      values (
        l->>'name',
        coalesce(nullif(trim(l->>'display_name'), ''), l->>'name'),
        v_cost,
        shop_nice_price(v_cost * kdef),
        (select v.photo from vv_catalog v where v.photo is not null and lower(v.product) like lower(l->>'name') || '%' order by v.last_seen desc nulls last limit 1)
      );
    else
      newp := shop_nice_price(v_cost * coalesce(f.k, kdef));
      update shop_flowers
         set cost_stem = v_cost,
             price = case when f.price = 0 or abs(newp - f.price) > f.price * 0.10 then newp else f.price end,
             display_name = coalesce(nullif(trim(l->>'display_name'), ''), f.display_name),
             hidden = false, updated_at = now()
       where name = f.name;
    end if;
    insert into shop_lots (name, received_on, qty_in, qty_left, cost_stem, invoice_draft_id, created_by)
    values (l->>'name', coalesce(p_date, current_date), q, q, v_cost, p_draft, auth.uid());
    n := n + 1;
  end loop;
  if p_draft is not null then
    update invoice_drafts set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_draft;
  end if;
  return n;
end $$;

-- Накладная не про цветы магазина (перчатки, Google и т. п.) - убрать из прихода.
create or replace function public.shop_skip_invoice(p_draft uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  update invoice_drafts set status = 'rejected', confirmed_by = auth.uid(), confirmed_at = now() where id = p_draft and status <> 'confirmed';
end $$;

-- Снять стебли с партий, старые первыми. Возвращает себестоимость снятого.
create or replace function public.shop_take(p_name text, p_qty int, p_reason text, p_sale uuid, p_note text)
returns numeric language plpgsql security definer set search_path = public as $$
declare lot shop_lots; left_q int := p_qty; take int; total numeric := 0; last_cost numeric;
begin
  for lot in select * from shop_lots where name = p_name and qty_left > 0 order by received_on, created_at for update loop
    exit when left_q <= 0;
    take := least(lot.qty_left, left_q);
    update shop_lots set qty_left = qty_left - take where id = lot.id;
    insert into shop_moves (lot_id, qty, reason, sale_id, note, created_by) values (lot.id, -take, p_reason, p_sale, p_note, auth.uid());
    total := total + take * lot.cost_stem;
    left_q := left_q - take;
  end loop;
  -- Стеблей в учёте меньше, чем взяли (не оприходовали) - себестоимость по последней цене.
  if left_q > 0 then
    select cost_stem into last_cost from shop_flowers where name = p_name;
    total := total + left_q * coalesce(last_cost, 0);
  end if;
  return total;
end $$;

-- Букет / продажа. p_items: [{name, qty}]; p_kind: vitrina | client | stems.
create or replace function public.shop_sell(p_kind text, p_items jsonb, p_photo text default null, p_staff text default null, p_note text default null)
returns public.shop_sales language plpgsql security definer set search_path = public as $$
declare
  it jsonb; f shop_flowers; v_items jsonb := '[]'::jsonb; sum_price numeric := 0; s shop_sales; v_cost numeric := 0; q int;
begin
  perform shop_staff_check();
  if p_kind not in ('vitrina', 'client', 'stems') then raise exception 'bad_kind'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    q := coalesce((it->>'qty')::numeric, 0)::int;
    continue when q <= 0;
    select * into f from shop_flowers where name = it->>'name';
    if not found then raise exception 'unknown_flower %', it->>'name'; end if;
    v_items := v_items || jsonb_build_object('name', f.name, 'display_name', f.display_name, 'qty', q, 'price', f.price);
    sum_price := sum_price + f.price * q;
  end loop;
  if jsonb_array_length(v_items) = 0 then raise exception 'empty'; end if;
  insert into shop_sales (kind, status, items, price, cost, photo_url, staff_name, note, created_by, closed_at)
  values (p_kind, case when p_kind = 'vitrina' then 'vitrina' else 'sold' end, v_items,
          case when p_kind = 'stems' then sum_price::int else shop_nice_price(sum_price) end,
          0, p_photo, nullif(trim(p_staff), ''), p_note, auth.uid(),
          case when p_kind = 'vitrina' then null else now() end)
  returning * into s;
  for it in select * from jsonb_array_elements(v_items) loop
    v_cost := v_cost + shop_take(it->>'name', (it->>'qty')::int, 'sale', s.id, null);
  end loop;
  update shop_sales set cost = round(v_cost, 2) where id = s.id returning * into s;
  return s;
end $$;

create or replace function public.shop_sale_status(p_id uuid, p_status text, p_photo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  if p_status not in ('vitrina', 'sold', 'written_off') then raise exception 'bad_status'; end if;
  update shop_sales
     set status = p_status, photo_url = coalesce(p_photo, photo_url),
         closed_at = case when p_status = 'vitrina' then null else now() end
   where id = p_id;
end $$;

create or replace function public.shop_writeoff(p_name text, p_qty int, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform shop_staff_check();
  if p_qty <= 0 then raise exception 'bad_qty'; end if;
  perform shop_take(p_name, p_qty, 'writeoff', null, p_note);
end $$;

-- Пересчёт: в холодильнике на самом деле N стеблей этого цветка.
create or replace function public.shop_recount(p_name text, p_actual int)
returns void language plpgsql security definer set search_path = public as $$
declare cur int; lot shop_lots;
begin
  perform shop_staff_check();
  select coalesce(sum(qty_left), 0) into cur from shop_lots where name = p_name;
  if p_actual < cur then
    perform shop_take(p_name, cur - p_actual, 'correction', null, 'пересчёт');
  elsif p_actual > cur then
    select * into lot from shop_lots where name = p_name order by received_on desc, created_at desc limit 1;
    if found then
      update shop_lots set qty_left = qty_left + (p_actual - cur), qty_in = greatest(qty_in, qty_left + (p_actual - cur)) where id = lot.id;
      insert into shop_moves (lot_id, qty, reason, note, created_by) values (lot.id, p_actual - cur, 'correction', 'пересчёт', auth.uid());
    end if;
  end if;
end $$;

-- ---------- флористы и часы ----------
create or replace function public.staff_save(p_id uuid, p_name text, p_pin text, p_rate numeric, p_active boolean default true)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare rid uuid;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_pin is not null and p_pin !~ '^\d{4,6}$' then raise exception 'pin_4_6_digits'; end if;
  if p_pin is not null and exists (select 1 from staff where active and id is distinct from p_id and pin_hash = crypt(p_pin, pin_hash)) then
    raise exception 'pin_taken';
  end if;
  if p_id is null then
    if p_pin is null then raise exception 'pin_required'; end if;
    insert into staff (name, pin_hash, hourly_rate, active) values (trim(p_name), crypt(p_pin, gen_salt('bf')), coalesce(p_rate, 0), coalesce(p_active, true)) returning id into rid;
  else
    update staff set name = coalesce(nullif(trim(p_name), ''), name),
                     pin_hash = case when p_pin is null then pin_hash else crypt(p_pin, gen_salt('bf')) end,
                     hourly_rate = coalesce(p_rate, hourly_rate), active = coalesce(p_active, active)
     where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

-- Пришла / ушла: по PIN открывает или закрывает смену.
create or replace function public.staff_clock(p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare st staff; sh staff_shifts;
begin
  perform shop_staff_check();
  select * into st from staff where active and pin_hash = crypt(p_pin, pin_hash) limit 1;
  if not found then raise exception 'wrong_pin'; end if;
  select * into sh from staff_shifts where staff_id = st.id and ended_at is null;
  if found then
    update staff_shifts set ended_at = now() where id = sh.id;
    return jsonb_build_object('name', st.name, 'action', 'out', 'started_at', sh.started_at, 'at', now());
  end if;
  insert into staff_shifts (staff_id) values (st.id);
  return jsonb_build_object('name', st.name, 'action', 'in', 'at', now());
end $$;

-- Табло для общего компьютера: кто сейчас на смене (без ставок и PIN).
create or replace function public.staff_board()
returns table (name text, on_shift_since timestamptz) language sql stable security definer set search_path = public as $$
  select s.name, sh.started_at
    from staff s left join staff_shifts sh on sh.staff_id = s.id and sh.ended_at is null
   where s.active and (is_manager() or is_warehouse())
   order by sh.started_at nulls last, s.name
$$;

-- Менеджер правит смену (забыли отметиться).
create or replace function public.staff_shift_fix(p_id uuid, p_start timestamptz, p_end timestamptz, p_delete boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_delete then delete from staff_shifts where id = p_id; return; end if;
  update staff_shifts set started_at = coalesce(p_start, started_at), ended_at = p_end where id = p_id;
end $$;

revoke all on function public.shop_take(text, int, text, uuid, text) from public, anon, authenticated;
grant execute on function public.shop_reprice(text), public.shop_set_k(text, numeric), public.shop_rename(text, text, boolean),
  public.shop_receive(uuid, jsonb, date), public.shop_skip_invoice(uuid), public.shop_sell(text, jsonb, text, text, text),
  public.shop_sale_status(uuid, text, text), public.shop_writeoff(text, int, text), public.shop_recount(text, int),
  public.staff_save(uuid, text, text, numeric, boolean), public.staff_clock(text), public.staff_board(),
  public.staff_shift_fix(uuid, timestamptz, timestamptz, boolean), public.shop_nice_price(numeric)
  to authenticated;
revoke execute on function public.shop_reprice(text), public.shop_set_k(text, numeric), public.shop_rename(text, text, boolean),
  public.shop_receive(uuid, jsonb, date), public.shop_skip_invoice(uuid), public.shop_sell(text, jsonb, text, text, text),
  public.shop_sale_status(uuid, text, text), public.shop_writeoff(text, int, text), public.shop_recount(text, int),
  public.staff_save(uuid, text, text, numeric, boolean), public.staff_clock(text), public.staff_board(),
  public.staff_shift_fix(uuid, timestamptz, timestamptz, boolean)
  from anon, public;
