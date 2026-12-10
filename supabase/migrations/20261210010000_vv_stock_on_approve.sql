-- Наличие у Van Vliet пересчитывается СРАЗУ, когда владелец ставит или снимает
-- зелёную галочку (или блокирует сорт) на экране «Цветы и цены», а не только
-- в следующий скан (7, 9, 11, 18 ч). Берутся данные последнего скана из
-- vv_catalog - ровно та же логика, что в edge-функции vanvliet-stock-scan:
--   в наличии = есть сорт из подтверждённых связей со stock > 0 в последнем
--   скане и он не заблокирован для этого цветка; цена = самая низкая из них.
-- Проверено 2026-12-10: на всех 51 цветке результат совпал со сканом.

create or replace function public.vv_core(p text)
returns text language sql immutable as $$
  select lower(trim(regexp_replace(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      coalesce(p, ''),
      '\(\s*imp\s*\)', ' ', 'gi'),
      '\(\s*\d+\s*\)', ' ', 'g'),
      '\m\d+([.,]\d+)?\s*cm\M', ' ', 'gi'),
      '\m\d+([.,]\d+)?\s*gram\M', ' ', 'gi'),
      '\m\d+\s*st\M', ' ', 'gi'),
    '\s+', ' ', 'g')))
$$;

create or replace function public.vv_recompute_stock(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_supplier uuid := (select id from suppliers where name = 'Van Vliet');
  v_last timestamptz := (select max(last_seen) from vv_catalog);
  v_in boolean;
  v_price numeric;
begin
  if p_id is null or v_last is null then return; end if;
  if not exists (select 1 from product_stickers where id = p_id and category = 'ohapka' and not archived) then return; end if;

  if not exists (select 1 from product_name_aliases a
                  where a.product_sticker_id = p_id and a.supplier_id = v_supplier and a.status = 'approved') then
    update product_stickers set vanvliet_in_stock = null, vanvliet_stock_checked_at = null, vanvliet_cheapest_price = null
     where id = p_id and (vanvliet_in_stock is not null or vanvliet_cheapest_price is not null);
    return;
  end if;

  select count(*) > 0, min(c.price) filter (where c.price > 0)
    into v_in, v_price
    from vv_catalog c
   where c.last_seen = v_last and c.stock > 0
     and c.core in (select vv_core(a.alias) from product_name_aliases a
                     where a.product_sticker_id = p_id and a.supplier_id = v_supplier and a.status = 'approved')
     and not exists (select 1 from vv_variant_blocks b where b.product_sticker_id = p_id and b.sig = c.sig);

  update product_stickers
     set vanvliet_in_stock = v_in,
         vanvliet_stock_checked_at = v_last,
         vanvliet_cheapest_price = coalesce(v_price, vanvliet_cheapest_price)
   where id = p_id
     and (vanvliet_in_stock is distinct from v_in or (v_price is not null and vanvliet_cheapest_price is distinct from v_price));
end $$;

revoke all on function public.vv_recompute_stock(uuid) from public, anon, authenticated;

create or replace function public.tg_vv_recompute_after_link()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform vv_recompute_stock(old.product_sticker_id); end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.product_sticker_id is distinct from old.product_sticker_id) then
    perform vv_recompute_stock(new.product_sticker_id);
  end if;
  return null;
end $$;

drop trigger if exists trg_vv_recompute_alias on public.product_name_aliases;
create trigger trg_vv_recompute_alias
  after insert or delete or update of status, alias, product_sticker_id on public.product_name_aliases
  for each row execute function public.tg_vv_recompute_after_link();

drop trigger if exists trg_vv_recompute_block on public.vv_variant_blocks;
create trigger trg_vv_recompute_block
  after insert or delete or update on public.vv_variant_blocks
  for each row execute function public.tg_vv_recompute_after_link();
