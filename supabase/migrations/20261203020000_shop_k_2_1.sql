-- Прилавок: общий коэффициент 2.1 (владелец: начать дёшево, потом поднимать) + пересчёт цен.
update public.shop_settings set k_default = 2.1, updated_at = now() where id;
update public.shop_flowers set price = public.shop_nice_price(cost_stem * 2.1), updated_at = now() where k is null;
