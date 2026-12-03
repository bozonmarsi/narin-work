-- Исправление: DELETE без WHERE запрещён в Supabase (pg_safeupdate).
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

