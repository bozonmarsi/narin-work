-- Fix: "UPDATE requires a WHERE clause" when saving the common coefficient (pg_safeupdate).
create or replace function public.shop_set_k(p_name text, p_k numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  if p_name is null then
    update shop_settings set k_default = p_k, updated_at = now() where id;
  else
    update shop_flowers set k = p_k where name = p_name;  -- p_k null = back to common
  end if;
  perform shop_reprice(p_name);
end $$;
